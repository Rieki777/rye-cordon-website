// The spend ledger: one record of every paid call, Claude's and every
// provider's. The only writer of `spend_ledger`.
//
// Every paid call does three things (estimate, reserve, reconcile):
//
//   const r = await reserve(deps, { lane, provider: "fal", estimateUsd: 0.4, key });
//   let out;
//   try {
//     out = await callTheProvider();
//   } catch (err) {
//     // A clear refusal before any work (a 4xx): give the reservation back.
//     // Anything else may have cost money: keep it at the estimate.
//     await recordSafely("fal", () => (refused(err) ? release(db, r.key) : settle(db, r.key, r.estimateUsd)));
//     throw err;
//   }
//   await recordSafely("fal", () => settle(db, r.key, out.costUsd));
//
// - reserve() refuses with BudgetExceeded when the call would take the lane
//   past its monthly budget, or the Studio past its monthly cap. Running
//   costs (RUNNING_COST_PROVIDERS: Claude, Deepgram) are booked under their
//   lane and count toward the cap, but are not drawn from the lane's budget,
//   which is for generation (docs/plans/2026-11-17-the-studio.md section 9).
// - key: paidCallKey(job, step) from shared/jobs.ts, the same on every retry
//   of the job. A retry that finds its key still open (the run that held it
//   crashed) settles that one at its estimate, provisionally, and books
//   itself as `key#2` (then #3). A key that already ended does the same. So
//   always settle or release `r.key`, not the key you passed in.
// - settle() always records: a second actual under one key is a second run,
//   and both count. A real actual replaces a provisional one. release() is
//   once, and never undoes a settled cost.
// - A settle is never refused, even past the cap: it is money already spent.
//   The next reserve refuses, and housekeeping tells Rye once.
// - Ledger writes after a paid call go through recordSafely(): a failed
//   write is logged, never thrown over the call's result or its own error.
// - Amounts are DECIMAL(12,6) and summed in millionths of a dollar.
// - A month is a calendar month in TZ; a call counts in the month it was reserved.
// - estimate() records a quote (an order plan, say) that never counts.
// - daily: the day's ceiling for the call's provider (Claude's
//   DAILY_CLAUDE_BUDGET_USD, from runAgent), checked under the same lock as
//   every budget: the day's settled spend plus every open reservation at its
//   cap, plus this call's own cap, must fit.
import { and, desc, eq, gte, inArray, like, lt, or, type SQL } from "drizzle-orm";
import { BudgetExceeded, DailyBudgetExceeded, startOfLocalDay, startOfNextLocalDay } from "./budget.ts";
import { BUDGET_LANES, type BudgetLane, type MonthlyBudgets } from "./config.ts";
import type { Db } from "./db/client.ts";
import { appState, orders, spendLedger } from "./db/schema.ts";
import { holdOrderBudget } from "./status.ts";
import { LANES, resolveLane } from "./lanes.ts";

export type LedgerDeps = { db: Db; timeZone: string; budgets: MonthlyBudgets };

/** The plan's running costs: under the cap, never drawn from a lane's budget. */
export const RUNNING_COST_PROVIDERS: ReadonlySet<string> = new Set(["anthropic", "deepgram"]);

/** How Rye sees a provider. One not listed shows its id, capitalized. */
const PROVIDER_LABELS: Record<string, string> = {
  anthropic: "Claude",
  deepgram: "Deepgram",
  elevenlabs: "ElevenLabs",
  fal: "fal",
  gemini: "Gemini",
  replicate: "Replicate",
  auphonic: "Auphonic",
  modal: "Modal",
};
export const providerLabel = (p: string): string => PROVIDER_LABELS[p] ?? p.charAt(0).toUpperCase() + p.slice(1);

export type PaidCall = {
  /** Null for spend outside every lane, booked under the reserve. */
  lane: BudgetLane | null;
  provider: string;
  estimateUsd: number;
  key: string;
  /** What the call was for: an upload's source_id, a clip id. */
  subject?: string | null;
  jobId?: string | null;
  agentRunId?: number | null;
  /** A few words for /costs: "story brain", "transcription, 4.2 min". */
  note?: string | null;
  /** A shadow trial's candidate call (WP 0.8): tagged with the trial, and refused past the trial's own cap. */
  trial?: TrialTag | null;
  /** The day's ceiling for this provider, checked under the lock (Claude's, from runAgent). */
  daily?: { limitUsd: number } | null;
  /** The order the call works for: tagged on its rows, and held to the order's budget under the same lock (red team H5). */
  orderId?: string | null;
};

/**
 * The call would take an order past its budget, or the order is already
 * paused at it (held) or stopped there by Rye. The first refusal holds the
 * order, in the same transaction; the job layer sends Rye the Raise / Stop
 * here card (shared/order-budget.ts) and the work waits.
 */
export class OrderBudgetReached extends BudgetExceeded {
  readonly orderId: string;
  readonly spentUsd: number;
  readonly budgetUsd: number;
  readonly needUsd: number;
  /** Rye chose Stop here: the work ends instead of waiting. */
  readonly stopped: boolean;

  constructor(message: string, o: { orderId: string; spentUsd: number; budgetUsd: number; needUsd: number; stopped: boolean }, retryAt: Date) {
    super(message, `order-budget:${o.orderId}`, retryAt);
    this.orderId = o.orderId;
    this.spentUsd = o.spentUsd;
    this.budgetUsd = o.budgetUsd;
    this.needUsd = o.needUsd;
    this.stopped = o.stopped;
  }
}

/** A call refused at its order's budget looks again this soon; Rye's Raise wakes it at once. */
export const ORDER_RECHECK_MS = 15 * 60_000;

/** What an order's calls add up to, over its whole life: settled at their actuals, open ones at their reservation. */
export async function orderSpendUsd(c: Conn, orderId: string): Promise<number> {
  const items = await itemsWhere(c, eq(spendLedger.orderId, orderId));
  return fromMicros(items.reduce((n, i) => n + micros(i.amountUsd), 0));
}

/** What every call on one subject adds up to (a Blender take, blender:<id>): settled at their actuals, open ones at their reservation. */
export async function subjectSpendUsd(c: Conn, subject: string): Promise<number> {
  const items = await itemsWhere(c, eq(spendLedger.subject, subject));
  return fromMicros(items.reduce((n, i) => n + micros(i.amountUsd), 0));
}

/** Which trial a candidate's paid call belongs to, and that trial's spend cap. */
export type TrialTag = { id: number; capUsd: number };

/** A trial's candidate call would take the trial past its own cap. The trial stops; the real work never sees this. */
export class TrialCapReached extends BudgetExceeded {
  readonly trialId: number;

  constructor(message: string, trialId: number) {
    super(message, `trial-cap:${trialId}`);
    this.trialId = trialId;
  }
}

/**
 * A trial's call would take its lane's budget, the Studio cap or the day's
 * Claude budget past TRIAL_HEADROOM: trials keep the last fifth for real
 * work. The sample is skipped; the real job never sees this.
 */
export class TrialHeadroom extends BudgetExceeded {
  readonly trialId: number;

  constructor(message: string, alertKey: string, trialId: number) {
    super(message, alertKey);
    this.trialId = trialId;
  }
}

/** A trial may use a budget only up to this share of it. */
export const TRIAL_HEADROOM = 0.8;

/** A call refused only because of runs still in flight looks again this soon: they settle below their caps. */
export const DAILY_RECHECK_MS = 15 * 60_000;

export type Reservation = {
  /** The key to settle or release: the one passed in, or key#2 for a call made again. */
  key: string;
  estimateUsd: number;
};

export type Month = { key: string; label: string; start: Date; end: Date };

const usd = (n: number): string => `$${n.toFixed(2)}`;
/** Money is added up in millionths of a dollar, the column's precision. */
const micros = (n: number): number => Math.round(n * 1e6);
const fromMicros = (n: number): number => n / 1e6;

// ---- Failures after a paid call ------------------------------------------

type ErrorReporter = (err: unknown, context: string) => void;
let reporter: ErrorReporter | null = null;

/** Where ledger failures go besides the log. app/main.ts sends them to Sentry (shared/sentry.ts). */
export function onLedgerError(report: ErrorReporter | null): void {
  reporter = report;
}

/**
 * Runs a ledger (or run-log) write after a paid call. A failure is logged
 * and reported, never thrown: the call's result, or its own error, matters more.
 */
export async function recordSafely(what: string, write: () => Promise<unknown>): Promise<void> {
  try {
    await write();
  } catch (err) {
    console.error(`Couldn't record a paid call (${what}):`, err);
    try {
      reporter?.(err, `ledger: ${what}`);
    } catch {
      // The reporter failing too changes nothing.
    }
  }
}

// ---- Months and names -----------------------------------------------------

function localParts(now: Date, timeZone: string): { year: number; month: number } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "numeric" }).formatToParts(now).map((p) => [p.type, p.value]),
  );
  return { year: Number(parts.year), month: Number(parts.month) };
}

/** The calendar month `now` falls in, in timeZone, as UTC instants. */
export function monthOf(now: Date, timeZone: string): Month {
  const { year, month } = localParts(now, timeZone);
  // Noon UTC on the 1st is still the 1st in any time zone within 11 hours of
  // UTC. The second pass takes the offset at midnight itself, not at noon, for
  // a clock change on the 1st (November 1, 2026 in Los Angeles).
  const first = (y: number, m: number) =>
    startOfLocalDay(startOfLocalDay(new Date(Date.UTC(y, m - 1, 1, 12)), timeZone), timeZone);
  const start = first(year, month);
  const end = month === 12 ? first(year + 1, 1) : first(year, month + 1);
  const label = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long", year: "numeric" }).format(
    new Date(Date.UTC(year, month - 1, 15)),
  );
  return { key: `${year}-${String(month).padStart(2, "0")}`, label, start, end };
}

const budgetLane = (lane: BudgetLane | null): BudgetLane => lane ?? "reserve";

/** A stored lane_id as a budget lane: a merged lane's name (seeds) counts for the lane it joined. */
const storedBudgetLane = (laneId: string): BudgetLane => (laneId === "reserve" ? "reserve" : (resolveLane(laneId) ?? (laneId as BudgetLane)));

/** "Regen Civics", "Reserve". */
export function budgetLaneLabel(lane: BudgetLane): string {
  return LANES.find((l) => l.id === lane)?.label ?? "Reserve";
}

/** How /budget names a lane: its first tag ("du", "civics"), or "reserve". */
export function budgetLaneArg(lane: BudgetLane): string {
  return LANES.find((l) => l.id === lane)?.tags[0] ?? lane;
}

/** A round number above the budget, for "/budget civics 200 raises it". */
export const raisedBudget = (b: number): number => (b < 50 ? b + 20 : Math.ceil((b + 1) / 50) * 50);

// ---- Budgets --------------------------------------------------------------

// Overrides from /budget, and the warnings already sent, in app_state.
const BUDGET_KEY = "monthly-budget:";
const WARNED_KEY = "budget-warned:";
const OVER_KEY = "budget-over:";
// The row every reservation locks, so two can't both fit in the same last dollars.
const LOCK_KEY = "spend-ledger-lock";

/** The budgets in force: config's defaults, with /budget's overrides on top. */
export async function budgetsNow(deps: Pick<LedgerDeps, "db" | "budgets">): Promise<MonthlyBudgets> {
  const rows = await deps.db.select().from(appState).where(like(appState.key, `${BUDGET_KEY}%`));
  const lanes = { ...deps.budgets.lanes };
  let capUsd = deps.budgets.capUsd;
  for (const row of rows) {
    const target = row.key.slice(BUDGET_KEY.length);
    const value = Number(row.value);
    if (!Number.isFinite(value) || value < 0) continue;
    if (target === "cap") capUsd = value;
    else if ((BUDGET_LANES as readonly string[]).includes(target)) lanes[target as BudgetLane] = value;
  }
  return { lanes, capUsd };
}

/**
 * /budget <lane> <usd>: a lane's monthly budget, or the cap, from now on.
 * Raising it re-arms its warnings, so Rye hears again at the new 80%.
 */
export async function setBudget(deps: Pick<LedgerDeps, "db" | "budgets">, target: BudgetLane | "cap", amountUsd: number): Promise<void> {
  if (!Number.isFinite(amountUsd) || amountUsd < 0) throw new Error(`A budget is a dollar amount of 0 or more, not ${amountUsd}`);
  const before = await budgetsNow(deps);
  const old = target === "cap" ? before.capUsd : before.lanes[target];
  await deps.db
    .insert(appState)
    .values({ key: `${BUDGET_KEY}${target}`, value: String(amountUsd) })
    .onDuplicateKeyUpdate({ set: { value: String(amountUsd) } });
  if (amountUsd > old) {
    await deps.db
      .delete(appState)
      .where(or(like(appState.key, `${WARNED_KEY}${target}:%`), like(appState.key, `${OVER_KEY}${target}:%`)));
  }
}

// ---- What the month adds up to ---------------------------------------------

type Conn = Db | Parameters<Parameters<Db["transaction"]>[0]>[0];

/** One reserved call this month and what it counts for now. */
type Item = {
  key: string;
  lane: BudgetLane;
  provider: string;
  note: string | null;
  createdAt: Date;
  /** Settled: its real actuals (or the provisional one). Released: 0. Open: the reservation. */
  amountUsd: number;
  open: boolean;
};

async function monthItems(c: Conn, month: Month): Promise<Item[]> {
  return itemsWhere(c, and(gte(spendLedger.createdAt, month.start), lt(spendLedger.createdAt, month.end)));
}

/** Every reserved call matching `where`, and what each counts for now. */
async function itemsWhere(c: Conn, where: SQL | undefined): Promise<Item[]> {
  const reserved = await c
    .select()
    .from(spendLedger)
    .where(and(eq(spendLedger.kind, "reserve"), where));
  if (reserved.length === 0) return [];
  const ends = await c
    .select({ key: spendLedger.idempotencyKey, kind: spendLedger.kind, amountUsd: spendLedger.amountUsd, provisional: spendLedger.provisional })
    .from(spendLedger)
    .where(and(inArray(spendLedger.kind, ["actual", "release"]), inArray(spendLedger.idempotencyKey, reserved.map((r) => r.idempotencyKey))));
  return reserved.map((r) => {
    const mine = ends.filter((e) => e.key === r.idempotencyKey);
    const real = mine.filter((e) => e.kind === "actual" && !e.provisional);
    const provisional = mine.filter((e) => e.kind === "actual" && e.provisional);
    const released = mine.some((e) => e.kind === "release");
    const sum = (rows: typeof mine) => fromMicros(rows.reduce((n, e) => n + micros(e.amountUsd), 0));
    const amountUsd = real.length ? sum(real) : provisional.length ? sum(provisional) : released ? 0 : r.amountUsd;
    return {
      key: r.idempotencyKey,
      lane: storedBudgetLane(r.laneId),
      provider: r.provider,
      note: r.note,
      createdAt: r.createdAt,
      amountUsd,
      open: mine.length === 0,
    };
  });
}

export type MonthSpend = {
  month: Month;
  /** budgetedUsd draws from the lane's budget; runningUsd is Claude and Deepgram. */
  lanes: Record<BudgetLane, { budgetedUsd: number; runningUsd: number }>;
  providers: Record<string, number>;
  totalUsd: number;
};

function sumSpend(items: Item[], month: Month): MonthSpend {
  const lanes = Object.fromEntries(BUDGET_LANES.map((l) => [l, { budgeted: 0, running: 0 }])) as Record<
    BudgetLane,
    { budgeted: number; running: number }
  >;
  const providers: Record<string, number> = {};
  let total = 0;
  for (const item of items) {
    const n = micros(item.amountUsd);
    const lane = (lanes[item.lane] ??= { budgeted: 0, running: 0 });
    if (RUNNING_COST_PROVIDERS.has(item.provider)) lane.running += n;
    else lane.budgeted += n;
    providers[item.provider] = (providers[item.provider] ?? 0) + n;
    total += n;
  }
  return {
    month,
    lanes: Object.fromEntries(
      Object.entries(lanes).map(([l, v]) => [l, { budgetedUsd: fromMicros(v.budgeted), runningUsd: fromMicros(v.running) }]),
    ) as MonthSpend["lanes"],
    providers: Object.fromEntries(Object.entries(providers).map(([p, n]) => [p, fromMicros(n)])),
    totalUsd: fromMicros(total),
  };
}

/** The month's spend by lane and by provider. */
export async function monthSpend(deps: Pick<LedgerDeps, "db" | "timeZone">, now = new Date()): Promise<MonthSpend> {
  const month = monthOf(now, deps.timeZone);
  return sumSpend(await monthItems(deps.db, month), month);
}

export type LaneProviderSpend = { lane: BudgetLane; provider: string; usd: number };

/**
 * The month's spend by lane, by provider, and by both (the monthly digest,
 * WP 0.7). Takes a transaction too, so the digest reads it read-only.
 */
export async function monthBreakdown(c: Conn, month: Month): Promise<{ spend: MonthSpend; byLaneAndProvider: LaneProviderSpend[] }> {
  const items = await monthItems(c, month);
  const pairs = new Map<string, LaneProviderSpend & { n: number }>();
  for (const item of items) {
    const key = `${item.lane}\u0000${item.provider}`;
    const p = pairs.get(key) ?? { lane: item.lane, provider: item.provider, usd: 0, n: 0 };
    p.n += micros(item.amountUsd);
    pairs.set(key, p);
  }
  const byLaneAndProvider = [...pairs.values()]
    .map(({ lane, provider, n }) => ({ lane, provider, usd: fromMicros(n) }))
    .sort((a, b) => a.lane.localeCompare(b.lane) || a.provider.localeCompare(b.provider));
  return { spend: sumSpend(items, month), byLaneAndProvider };
}

/** What a trial's candidate calls add up to, over its whole life: settled at their actuals, open ones at their reservation. */
export async function trialSpendUsd(c: Conn, trialId: number): Promise<number> {
  const items = await itemsWhere(c, eq(spendLedger.trialId, trialId));
  return fromMicros(items.reduce((n, i) => n + micros(i.amountUsd), 0));
}

/** A provider's calls reserved since local midnight: settled at their actuals, open ones at their reservation. */
async function dayItems(c: Conn, provider: string, timeZone: string, now: Date): Promise<Item[]> {
  return itemsWhere(c, and(eq(spendLedger.provider, provider), gte(spendLedger.createdAt, startOfLocalDay(now, timeZone))));
}

/** The day's Claude spend: settled runs at their actuals, runs in flight at their caps. */
export async function spentTodayUsd(db: Db, timeZone: string, now = new Date()): Promise<number> {
  const items = await dayItems(db, "anthropic", timeZone, now);
  return fromMicros(items.reduce((n, i) => n + micros(i.amountUsd), 0));
}

/** Settled runs a kind needs before runShares trusts its share. */
export const SHARE_MIN_RUNS = 5;
const SHARE_WINDOW_MS = 60 * 24 * 3_600_000;

/**
 * What share of its cap each kind of Claude run really spent, by its note
 * ("director", "critic"), over the last 60 days: its real actuals over its
 * reservations, for kinds with at least SHARE_MIN_RUNS settled runs. The G0
 * estimate prices runs with it (stations/10-plan/estimate.ts). Trials and
 * manual runs are left out.
 */
export async function runShares(c: Conn, now = new Date()): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  for (const [note, s] of await runSpend(c, now)) if (s.capped > 0) out.set(note, s.spent / s.capped);
  return out;
}

/**
 * F8: what each kind of Claude run spent on average, by its note, over the
 * same window and runs as runShares. A share is only as good as the cap it
 * was measured against; when a cap changes, the average still holds, so the
 * G0 estimate prices from it (stations/10-plan/estimate.ts sharesFromLedger).
 */
export async function runAverages(c: Conn, now = new Date()): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  for (const [note, s] of await runSpend(c, now)) out.set(note, s.spent / s.n);
  return out;
}

/** Each kind's settled runs in the window (at least SHARE_MIN_RUNS of them): how many, their caps and their spend, in dollars. */
async function runSpend(c: Conn, now: Date): Promise<Map<string, { n: number; capped: number; spent: number }>> {
  const reserved = await c
    .select({ key: spendLedger.idempotencyKey, note: spendLedger.note, amountUsd: spendLedger.amountUsd, trialId: spendLedger.trialId })
    .from(spendLedger)
    .where(and(eq(spendLedger.kind, "reserve"), eq(spendLedger.provider, "anthropic"), gte(spendLedger.createdAt, new Date(now.getTime() - SHARE_WINDOW_MS))));
  const runs = reserved.filter((r) => r.note && r.trialId === null && !r.note.endsWith("(manual)") && r.amountUsd > 0);
  if (runs.length === 0) return new Map();
  const actuals = await c
    .select({ key: spendLedger.idempotencyKey, amountUsd: spendLedger.amountUsd })
    .from(spendLedger)
    .where(and(eq(spendLedger.kind, "actual"), eq(spendLedger.provisional, false), inArray(spendLedger.idempotencyKey, runs.map((r) => r.key))));
  const spentOf = new Map<string, number>();
  for (const a of actuals) spentOf.set(a.key, (spentOf.get(a.key) ?? 0) + micros(a.amountUsd));
  const byNote = new Map<string, { n: number; capped: number; spent: number }>();
  for (const r of runs) {
    const spent = spentOf.get(r.key);
    if (spent === undefined) continue;
    const s = byNote.get(r.note!) ?? { n: 0, capped: 0, spent: 0 };
    s.n++;
    s.capped += micros(r.amountUsd);
    s.spent += spent;
    byNote.set(r.note!, s);
  }
  const out = new Map<string, { n: number; capped: number; spent: number }>();
  for (const [note, s] of byNote) if (s.n >= SHARE_MIN_RUNS) out.set(note, { n: s.n, capped: s.capped / 1_000_000, spent: s.spent / 1_000_000 });
  return out;
}

/** The month's n biggest single calls, biggest first. */
export async function biggestItems(deps: Pick<LedgerDeps, "db" | "timeZone">, n = 5, now = new Date()): Promise<Item[]> {
  const items = await monthItems(deps.db, monthOf(now, deps.timeZone));
  return items
    .filter((i) => i.amountUsd > 0)
    .sort((a, b) => b.amountUsd - a.amountUsd || a.createdAt.getTime() - b.createdAt.getTime())
    .slice(0, n);
}

// ---- Reserve, settle, release ----------------------------------------------

/** Where a key stands: never reserved, open, or ended (settled or released). */
async function keyState(c: Conn, key: string): Promise<"none" | "open" | "ended"> {
  const kinds = (
    await c.select({ kind: spendLedger.kind }).from(spendLedger).where(eq(spendLedger.idempotencyKey, key))
  ).map((r) => r.kind);
  if (!kinds.includes("reserve")) return "none";
  return kinds.includes("actual") || kinds.includes("release") ? "ended" : "open";
}

function isDuplicateKey(err: unknown): boolean {
  const e = err as { code?: string; cause?: { code?: string } } | null;
  return e?.code === "ER_DUP_ENTRY" || e?.cause?.code === "ER_DUP_ENTRY";
}

const row = (call: PaidCall, lane: BudgetLane) => ({
  laneId: lane,
  provider: call.provider,
  subject: call.subject ?? null,
  jobId: call.jobId ?? null,
  agentRunId: call.agentRunId ?? null,
  // A trial's calls say so in /costs too.
  note: (call.trial ? `${call.note ?? "call"} (trial ${call.trial.id})` : call.note)?.slice(0, 255) ?? null,
  trialId: call.trial?.id ?? null,
  orderId: call.orderId ?? null,
});

const STALE_NOTE = "settled at its estimate: a retry found it still open";

/** Reserves the estimate before a paid call, or refuses with BudgetExceeded. */
export async function reserve(deps: LedgerDeps, call: PaidCall, now = new Date()): Promise<Reservation> {
  if (!Number.isFinite(call.estimateUsd) || call.estimateUsd < 0) {
    throw new Error(`reserve: the estimate must be 0 or more dollars, not ${call.estimateUsd}`);
  }
  const lane = budgetLane(call.lane);
  const month = monthOf(now, deps.timeZone);
  const budgets = await budgetsNow(deps);
  // Every refusal rolls the transaction back, except an order's: its hold commits with it, under the same lock.
  const out = await deps.db.transaction(async (tx): Promise<{ reservation: Reservation } | { refused: OrderBudgetReached }> => {
    // This upsert must stay the transaction's first statement. It takes the
    // lock row's exclusive lock and holds it until commit, so every read
    // below sees every reservation committed before it, and no other
    // reserve can check the same last dollars until this one is written.
    // Read anything first and the budget check can miss a concurrent reserve.
    await tx.insert(appState).values({ key: LOCK_KEY, value: "" }).onDuplicateKeyUpdate({ set: { value: "" } });
    let key = call.key;
    for (let attempt = 2; ; attempt++) {
      const state = await keyState(tx, key);
      if (state === "none") break;
      if (state === "open") {
        // The run that held it is gone (this is its retry). What it may have
        // spent stays counted, at its estimate, until it reports after all.
        const [stale] = await tx
          .select()
          .from(spendLedger)
          .where(and(eq(spendLedger.idempotencyKey, key), eq(spendLedger.kind, "reserve")));
        if (stale) {
          const { id: _id, ...held } = stale;
          await tx.insert(spendLedger).values({
            ...held,
            kind: "actual",
            provisional: true,
            note: STALE_NOTE,
            createdAt: now,
          });
        }
      }
      key = `${call.key}#${attempt}`;
    }
    const needs = `this call needs about ${usd(call.estimateUsd)}`;
    if (call.daily) {
      // The day's ceiling, under the lock: what settled, what is in flight at its cap, and this call's cap.
      const limit = call.daily.limitUsd;
      const items = await dayItems(tx, call.provider, deps.timeZone, now);
      const settled = items.filter((i) => !i.open).reduce((n, i) => n + micros(i.amountUsd), 0);
      const inFlight = items.filter((i) => i.open).reduce((n, i) => n + micros(i.amountUsd), 0);
      const est = micros(call.estimateUsd);
      const label = providerLabel(call.provider);
      if (call.trial && settled + inFlight + est > micros(limit * TRIAL_HEADROOM)) {
        throw new TrialHeadroom(
          `The day's ${label} budget would pass 80% (${usd(fromMicros(settled + inFlight))} of ${usd(limit)} spent, and the run needs up to ${usd(call.estimateUsd)}).`,
          `trial-headroom:${call.trial.id}:daily:${startOfLocalDay(now, deps.timeZone).toISOString()}`,
          call.trial.id,
        );
      }
      if (settled + inFlight + est > micros(limit)) {
        // Settled spend alone leaves no room: nothing fits until tomorrow. Otherwise room opens as the runs in flight settle.
        const full = settled + est > micros(limit);
        throw new DailyBudgetExceeded(
          full
            ? `Daily ${label} budget reached: ${usd(fromMicros(settled))} of ${usd(limit)} spent, and the next run needs up to ${usd(call.estimateUsd)}. Unattended runs wait until midnight.`
            : `Daily ${label} budget is full for now: ${usd(fromMicros(settled))} of ${usd(limit)} spent and ${usd(fromMicros(inFlight))} in flight, and the next run needs up to ${usd(call.estimateUsd)}. Work waits for the runs in flight.`,
          now,
          full ? startOfNextLocalDay(now, deps.timeZone) : new Date(now.getTime() + DAILY_RECHECK_MS),
        );
      }
    }
    const spend = sumSpend(await monthItems(tx, month), month);
    if (call.trial) {
      // A trial's own cap, over its whole life, under the same lock as every budget.
      const spent = await trialSpendUsd(tx, call.trial.id);
      if (micros(spent) + micros(call.estimateUsd) > micros(call.trial.capUsd)) {
        throw new TrialCapReached(
          `Trial ${call.trial.id} reached its ${usd(call.trial.capUsd)} cap: ${usd(spent)} spent, and ${needs}.`,
          call.trial.id,
        );
      }
      // Trials stay out of the last fifth of every budget, so they never crowd out real work.
      const would = (spent: number, budget: number) => micros(spent) + micros(call.estimateUsd) > micros(budget * TRIAL_HEADROOM);
      const detail = (spent: number, budget: number) =>
        `(${usd(spent)} of ${usd(budget)} spent, and the call needs about ${usd(call.estimateUsd)}).`;
      if (!RUNNING_COST_PROVIDERS.has(call.provider)) {
        const budget = budgets.lanes[lane];
        const spent = spend.lanes[lane].budgetedUsd;
        if (would(spent, budget)) {
          throw new TrialHeadroom(
            `${budgetLaneLabel(lane)}'s monthly budget would pass 80% ${detail(spent, budget)}`,
            `trial-headroom:${call.trial.id}:${lane}:${month.key}`,
            call.trial.id,
          );
        }
      }
      if (would(spend.totalUsd, budgets.capUsd)) {
        throw new TrialHeadroom(
          `The Studio's monthly cap would pass 80% ${detail(spend.totalUsd, budgets.capUsd)}`,
          `trial-headroom:${call.trial.id}:cap:${month.key}`,
          call.trial.id,
        );
      }
    }
    if (!RUNNING_COST_PROVIDERS.has(call.provider)) {
      const budget = budgets.lanes[lane];
      const spent = spend.lanes[lane].budgetedUsd;
      if (micros(spent) + micros(call.estimateUsd) > micros(budget)) {
        throw new BudgetExceeded(
          `${budgetLaneLabel(lane)} monthly budget reached: ${usd(spent)} of ${usd(budget)} spent, and ${needs}. /budget ${budgetLaneArg(lane)} ${raisedBudget(budget)} raises it.`,
          `budget:${lane}:${month.key}`,
        );
      }
    }
    // Over the cap already (a settle can go past it), even a free call waits.
    const total = micros(spend.totalUsd);
    if (total + micros(call.estimateUsd) > micros(budgets.capUsd) || total > micros(budgets.capUsd)) {
      throw new BudgetExceeded(
        `The Studio's monthly cap is reached: ${usd(spend.totalUsd)} of ${usd(budgets.capUsd)} spent, and ${needs}. /budget cap ${raisedBudget(budgets.capUsd)} raises it.`,
        `budget:cap:${month.key}`,
      );
    }
    if (call.orderId) {
      // The order's budget (red team H5), over its whole life: settled spend and open reservations, plus this call.
      const [o] = await tx.select({ seq: orders.seq, budgetUsd: orders.budgetUsd, hold: orders.budgetHold }).from(orders).where(eq(orders.id, call.orderId));
      if (o && (o.hold !== null || o.budgetUsd !== null)) {
        const spent = await orderSpendUsd(tx, call.orderId);
        const budget = o.budgetUsd ?? 0;
        const facts = { orderId: call.orderId, spentUsd: spent, budgetUsd: budget, needUsd: call.estimateUsd, stopped: o.hold === "stopped" };
        const retryAt = new Date(now.getTime() + ORDER_RECHECK_MS);
        if (o.hold === "stopped") {
          throw new OrderBudgetReached(`Order ${o.seq} was stopped at its budget: ${usd(spent)} spent of ${usd(budget)}. It spends nothing more.`, facts, retryAt);
        }
        if (o.hold === "held" || micros(spent) + micros(call.estimateUsd) > micros(budget)) {
          if (o.hold === null) await holdOrderBudget(tx, call.orderId);
          return {
            refused: new OrderBudgetReached(`Order ${o.seq} paused at its budget: ${usd(spent)} spent of ${usd(budget)}, and ${needs}.`, facts, retryAt),
          };
        }
      }
    }
    await tx.insert(spendLedger).values({ ...row(call, lane), kind: "reserve", amountUsd: call.estimateUsd, idempotencyKey: key, createdAt: now });
    return { reservation: { key, estimateUsd: call.estimateUsd } };
  });
  if ("refused" in out) throw out.refused;
  return out.reservation;
}

export type SettleRefs = { agentRunId?: number | null; note?: string | null };

/** Writes an actual or a release for a reserved key, with the reservation's lane and refs. */
async function end(
  db: Db,
  key: string,
  kind: "actual" | "release",
  amount: (reservedUsd: number) => number,
  refs: SettleRefs,
  now: Date,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [reserved] = await tx
      .select()
      .from(spendLedger)
      .where(and(eq(spendLedger.idempotencyKey, key), eq(spendLedger.kind, "reserve")))
      .for("update");
    if (!reserved) throw new Error(`No reservation under ${key}`);
    if (kind === "release" && (await keyState(tx, key)) === "ended") return false;
    try {
      await tx.insert(spendLedger).values({
        laneId: reserved.laneId,
        provider: reserved.provider,
        subject: reserved.subject,
        jobId: reserved.jobId,
        agentRunId: refs.agentRunId ?? reserved.agentRunId,
        note: refs.note?.slice(0, 255) ?? reserved.note,
        trialId: reserved.trialId,
        orderId: reserved.orderId,
        kind,
        amountUsd: amount(reserved.amountUsd),
        idempotencyKey: key,
        createdAt: now,
      });
    } catch (err) {
      if (isDuplicateKey(err)) return false;
      throw err;
    }
    return true;
  });
}

/**
 * The call ran and cost actualUsd. It replaces the reservation (or a
 * provisional settle) in every total. Always recorded: a second actual under
 * one key is a second run, and counts too. Never refused, even past the cap.
 */
export function settle(db: Db, key: string, actualUsd: number, refs: SettleRefs = {}, now = new Date()): Promise<boolean> {
  if (!Number.isFinite(actualUsd) || actualUsd < 0) throw new Error(`settle: the actual cost must be 0 or more dollars, not ${actualUsd}`);
  return end(db, key, "actual", () => actualUsd, refs, now);
}

/**
 * The call never ran, or was refused before it did any work: its
 * reservation counts for nothing. Once only, and false for a call that was settled.
 */
export function release(db: Db, key: string, refs: SettleRefs = {}, now = new Date()): Promise<boolean> {
  return end(db, key, "release", (reserved) => reserved, refs, now);
}

/** Records a quote, such as an order plan's cost. It never counts toward any total. */
export async function estimate(db: Db, call: PaidCall, now = new Date()): Promise<void> {
  await db
    .insert(spendLedger)
    .values({ ...row(call, budgetLane(call.lane)), kind: "estimate", amountUsd: call.estimateUsd, idempotencyKey: call.key, createdAt: now });
}

/** The newest ledger row's id, so housekeeping looks at the budgets only when something changed. */
export async function lastLedgerId(db: Db): Promise<number> {
  const [r] = await db.select({ id: spendLedger.id }).from(spendLedger).orderBy(desc(spendLedger.id)).limit(1);
  return r?.id ?? 0;
}

// ---- Warnings ---------------------------------------------------------------

export type BudgetWarning = { key: string; text: string };

const WARN_AT = 0.8;
/** An open reservation older than this is a run that never came back: the warnings leave it out. */
const STALE_OPEN_MS = 24 * 3_600_000;
const monthName = (m: Month): string => m.label.split(" ")[0] ?? m.label;
const percentOf = (part: number, whole: number): string => `${Math.floor((part / whole) * 100)}%`;

/** Claims an app_state key; true for exactly one caller. */
async function claimKey(db: Db, key: string): Promise<boolean> {
  try {
    await db.insert(appState).values({ key, value: new Date().toISOString() });
    return true;
  } catch (err) {
    if (isDuplicateKey(err)) return false;
    throw err;
  }
}

/**
 * What Rye hasn't been told this month: a lane (or the cap) at 80% of its
 * budget, and one that is over it (a settle can go past). The warnings count
 * settled spend and open reservations under a day old. Each is claimed, so
 * it is returned once a month (raising the budget re-arms it); if its
 * message can't be sent, unclaimBudgetWarning(key).
 */
export async function claimBudgetWarnings(deps: LedgerDeps, now = new Date()): Promise<BudgetWarning[]> {
  const month = monthOf(now, deps.timeZone);
  const items = (await monthItems(deps.db, month)).filter((i) => !i.open || now.getTime() - i.createdAt.getTime() < STALE_OPEN_MS);
  const spend = sumSpend(items, month);
  const budgets = await budgetsNow(deps);
  const out: BudgetWarning[] = [];
  const check = async (target: BudgetLane | "cap", spent: number, budget: number) => {
    if (budget <= 0) return;
    const arg = target === "cap" ? "cap" : budgetLaneArg(target);
    const raise = `/budget ${arg} ${raisedBudget(budget)}`;
    const name = monthName(month);
    if (spent >= budget * WARN_AT) {
      const key = `${WARNED_KEY}${target}:${month.key}`;
      if (await claimKey(deps.db, key)) {
        out.push({
          key,
          text:
            target === "cap"
              ? `The Studio has spent ${usd(spent)} of its ${usd(budget)} monthly cap for ${name} (${percentOf(spent, budget)}). ${raise} raises it.`
              : `${budgetLaneLabel(target)} has spent ${usd(spent)} of its ${usd(budget)} budget for ${name} (${percentOf(spent, budget)}). ${raise} raises it.`,
        });
      }
    }
    if (micros(spent) > micros(budget)) {
      const key = `${OVER_KEY}${target}:${month.key}`;
      if (await claimKey(deps.db, key)) {
        out.push({
          key,
          text:
            target === "cap"
              ? `The Studio is over its ${usd(budget)} monthly cap for ${name}: ${usd(spent)} spent. Paid calls wait until next month, or ${raise}.`
              : `${budgetLaneLabel(target)} is over its ${usd(budget)} budget for ${name}: ${usd(spent)} spent. Its paid calls wait until next month, or ${raise}.`,
        });
      }
    }
  };
  for (const lane of BUDGET_LANES) await check(lane, spend.lanes[lane].budgetedUsd, budgets.lanes[lane]);
  await check("cap", spend.totalUsd, budgets.capUsd);
  return out;
}

export async function unclaimBudgetWarning(db: Db, key: string): Promise<void> {
  await db.delete(appState).where(eq(appState.key, key));
}

// Re-exported so a paid call needs one import.
export { BudgetExceeded } from "./budget.ts";
