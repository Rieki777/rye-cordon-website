// The spend ledger: one record of every paid call, Claude's and every
// provider's. The only writer of `spend_ledger`.
//
// Every paid call does three things (estimate, reserve, reconcile):
//
//   const r = await reserve(deps, { lane, provider: "fal", estimateUsd: 0.4, key });
//   try {
//     const out = await callTheProvider();
//     await settle(db, r.key, out.costUsd);
//   } catch (err) {
//     // Nothing was spent (the provider refused the request): give it back.
//     await release(db, r.key);
//     // Otherwise, settle at the reservation: a call that may have cost money keeps it.
//     throw err;
//   }
//
// - reserve() refuses with BudgetExceeded when the call would take the lane
//   past its monthly budget, or the Studio past its monthly cap. Running
//   costs (RUNNING_COST_PROVIDERS: Claude, Deepgram) are booked under their
//   lane and count toward the cap, but are not drawn from the lane's budget,
//   which is for generation (docs/plans/2026-11-17-the-studio.md section 9).
// - key: paidCallKey(job, step) from shared/jobs.ts, the same on every retry
//   of the job. While a reservation is open, reserving its key again is a
//   no-op (a retry after a crash). Once it is settled or released the call
//   is over, so calling again is a new attempt, booked under `key#2` (then
//   #3): always settle or release `r.key`, not the key you passed in.
// - A month is a calendar month in TZ; a call counts in the month it was reserved.
// - estimate() records a quote (an order plan, say) that never counts.
import { and, desc, eq, gte, inArray, like, lt } from "drizzle-orm";
import { BudgetExceeded, startOfLocalDay } from "./budget.ts";
import { BUDGET_LANES, type BudgetLane, type MonthlyBudgets } from "./config.ts";
import type { Db } from "./db/client.ts";
import { appState, spendLedger } from "./db/schema.ts";
import { LANES } from "./lanes.ts";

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
};

export type Reservation = {
  /** The key to settle or release: the one passed in, or key#2 for a call made again. */
  key: string;
  /** True when an open reservation under this key already existed. */
  reused: boolean;
  estimateUsd: number;
};

export type Month = { key: string; label: string; start: Date; end: Date };

const usd = (n: number): string => `$${n.toFixed(2)}`;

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

/** "SEEDS", "Reserve". */
export function budgetLaneLabel(lane: BudgetLane): string {
  return LANES.find((l) => l.id === lane)?.label ?? "Reserve";
}

/** How /budget names a lane: its first tag ("du", "seeds"), or "reserve". */
export function budgetLaneArg(lane: BudgetLane): string {
  return LANES.find((l) => l.id === lane)?.tags[0] ?? lane;
}

/** A round number above the budget, for "/budget seeds 200 raises it". */
export const raisedBudget = (b: number): number => (b < 50 ? b + 20 : Math.ceil((b + 1) / 50) * 50);

// Overrides from /budget, in app_state.
const BUDGET_KEY = "monthly-budget:";
const WARNED_KEY = "budget-warned:";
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

/** /budget <lane> <usd>: a lane's monthly budget, or the cap, from now on. */
export async function setBudget(db: Db, target: BudgetLane | "cap", amountUsd: number): Promise<void> {
  if (!Number.isFinite(amountUsd) || amountUsd < 0) throw new Error(`A budget is a dollar amount of 0 or more, not ${amountUsd}`);
  await db
    .insert(appState)
    .values({ key: `${BUDGET_KEY}${target}`, value: String(amountUsd) })
    .onDuplicateKeyUpdate({ set: { value: String(amountUsd) } });
}

type Conn = Db | Parameters<Parameters<Db["transaction"]>[0]>[0];

/** One reserved call this month and what it counts for now. */
type Item = {
  key: string;
  lane: BudgetLane;
  provider: string;
  note: string | null;
  createdAt: Date;
  /** The actual cost once settled, 0 once released, the reservation while open. */
  amountUsd: number;
  open: boolean;
};

async function monthItems(c: Conn, month: Month): Promise<Item[]> {
  const reserved = await c
    .select()
    .from(spendLedger)
    .where(and(eq(spendLedger.kind, "reserve"), gte(spendLedger.createdAt, month.start), lt(spendLedger.createdAt, month.end)));
  if (reserved.length === 0) return [];
  const ends = await c
    .select({ key: spendLedger.idempotencyKey, kind: spendLedger.kind, amountUsd: spendLedger.amountUsd })
    .from(spendLedger)
    .where(and(inArray(spendLedger.kind, ["actual", "release"]), inArray(spendLedger.idempotencyKey, reserved.map((r) => r.idempotencyKey))));
  const endOf = new Map(ends.map((e) => [e.key, e]));
  return reserved.map((r) => {
    const end = endOf.get(r.idempotencyKey);
    const amountUsd = !end ? r.amountUsd : end.kind === "actual" ? end.amountUsd : 0;
    return {
      key: r.idempotencyKey,
      lane: r.laneId as BudgetLane,
      provider: r.provider,
      note: r.note,
      createdAt: r.createdAt,
      amountUsd,
      open: !end,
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
  const lanes = Object.fromEntries(BUDGET_LANES.map((l) => [l, { budgetedUsd: 0, runningUsd: 0 }])) as MonthSpend["lanes"];
  const providers: Record<string, number> = {};
  let totalUsd = 0;
  for (const item of items) {
    const lane = (lanes[item.lane] ??= { budgetedUsd: 0, runningUsd: 0 });
    if (RUNNING_COST_PROVIDERS.has(item.provider)) lane.runningUsd += item.amountUsd;
    else lane.budgetedUsd += item.amountUsd;
    providers[item.provider] = (providers[item.provider] ?? 0) + item.amountUsd;
    totalUsd += item.amountUsd;
  }
  return { month, lanes, providers, totalUsd };
}

/** The month's spend by lane and by provider. */
export async function monthSpend(deps: Pick<LedgerDeps, "db" | "timeZone">, now = new Date()): Promise<MonthSpend> {
  const month = monthOf(now, deps.timeZone);
  return sumSpend(await monthItems(deps.db, month), month);
}

/** The month's n biggest single calls, biggest first. */
export async function biggestItems(deps: Pick<LedgerDeps, "db" | "timeZone">, n = 5, now = new Date()): Promise<Item[]> {
  const items = await monthItems(deps.db, monthOf(now, deps.timeZone));
  return items
    .filter((i) => i.amountUsd > 0)
    .sort((a, b) => b.amountUsd - a.amountUsd || a.createdAt.getTime() - b.createdAt.getTime())
    .slice(0, n);
}

/** Where a key stands: open, ended (settled or released), or never reserved. */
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

/** Reserves the estimate before a paid call, or refuses with BudgetExceeded. */
export async function reserve(deps: LedgerDeps, call: PaidCall, now = new Date()): Promise<Reservation> {
  if (!Number.isFinite(call.estimateUsd) || call.estimateUsd < 0) {
    throw new Error(`reserve: the estimate must be 0 or more dollars, not ${call.estimateUsd}`);
  }
  const lane = budgetLane(call.lane);
  const month = monthOf(now, deps.timeZone);
  const budgets = await budgetsNow(deps);
  return deps.db.transaction(async (tx) => {
    // Locks the ledger until this transaction ends, so the check and the insert are one step.
    await tx.insert(appState).values({ key: LOCK_KEY, value: "" }).onDuplicateKeyUpdate({ set: { value: "" } });
    let key = call.key;
    for (let attempt = 2; ; attempt++) {
      const state = await keyState(tx, key);
      if (state === "open") return { key, reused: true, estimateUsd: call.estimateUsd };
      if (state === "none") break;
      key = `${call.key}#${attempt}`;
    }
    const spend = sumSpend(await monthItems(tx, month), month);
    const needs = `this call needs about ${usd(call.estimateUsd)}`;
    if (!RUNNING_COST_PROVIDERS.has(call.provider)) {
      const budget = budgets.lanes[lane];
      const spent = spend.lanes[lane].budgetedUsd;
      if (spent + call.estimateUsd > budget + 1e-9) {
        throw new BudgetExceeded(
          `${budgetLaneLabel(lane)} monthly budget reached: ${usd(spent)} of ${usd(budget)} spent, and ${needs}. /budget ${budgetLaneArg(lane)} ${raisedBudget(budget)} raises it.`,
          `budget:${lane}:${month.key}`,
        );
      }
    }
    if (spend.totalUsd + call.estimateUsd > budgets.capUsd + 1e-9) {
      throw new BudgetExceeded(
        `The Studio's monthly cap is reached: ${usd(spend.totalUsd)} of ${usd(budgets.capUsd)} spent, and ${needs}. /budget cap ${raisedBudget(budgets.capUsd)} raises it.`,
        `budget:cap:${month.key}`,
      );
    }
    await tx.insert(spendLedger).values({ ...row(call, lane), kind: "reserve", amountUsd: call.estimateUsd, idempotencyKey: key, createdAt: now });
    return { key, reused: false, estimateUsd: call.estimateUsd };
  });
}

const row = (call: PaidCall, lane: BudgetLane) => ({
  laneId: lane,
  provider: call.provider,
  subject: call.subject ?? null,
  jobId: call.jobId ?? null,
  agentRunId: call.agentRunId ?? null,
  note: call.note?.slice(0, 255) ?? null,
});

/** Ends a reservation one way. False when it had already ended. */
async function end(
  db: Db,
  key: string,
  kind: "actual" | "release",
  amount: (reservedUsd: number) => number,
  refs: { agentRunId?: number | null; note?: string | null },
  now: Date,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [reserved] = await tx
      .select()
      .from(spendLedger)
      .where(and(eq(spendLedger.idempotencyKey, key), eq(spendLedger.kind, "reserve")))
      .for("update");
    if (!reserved) throw new Error(`No reservation under ${key}`);
    if ((await keyState(tx, key)) === "ended") return false;
    try {
      await tx.insert(spendLedger).values({
        laneId: reserved.laneId,
        provider: reserved.provider,
        subject: reserved.subject,
        jobId: reserved.jobId,
        agentRunId: refs.agentRunId ?? reserved.agentRunId,
        note: refs.note?.slice(0, 255) ?? reserved.note,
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

export type SettleRefs = { agentRunId?: number | null; note?: string | null };

/** The call ran and cost actualUsd. Replaces its reservation in every total. Idempotent. */
export function settle(db: Db, key: string, actualUsd: number, refs: SettleRefs = {}, now = new Date()): Promise<boolean> {
  if (!Number.isFinite(actualUsd) || actualUsd < 0) throw new Error(`settle: the actual cost must be 0 or more dollars, not ${actualUsd}`);
  return end(db, key, "actual", () => actualUsd, refs, now);
}

/** The call never ran (or was refused before it spent anything): its reservation counts for nothing. Idempotent. */
export function release(db: Db, key: string, refs: SettleRefs = {}, now = new Date()): Promise<boolean> {
  return end(db, key, "release", (reserved) => reserved, refs, now);
}

/** Records a quote, such as an order plan's cost. It never counts toward any total. */
export async function estimate(db: Db, call: PaidCall, now = new Date()): Promise<void> {
  await db
    .insert(spendLedger)
    .values({ ...row(call, budgetLane(call.lane)), kind: "estimate", amountUsd: call.estimateUsd, idempotencyKey: call.key, createdAt: now })
    .onDuplicateKeyUpdate({ set: { amountUsd: call.estimateUsd } });
}

/** The newest ledger row's id, so housekeeping looks at the budgets only when something changed. */
export async function lastLedgerId(db: Db): Promise<number> {
  const [r] = await db.select({ id: spendLedger.id }).from(spendLedger).orderBy(desc(spendLedger.id)).limit(1);
  return r?.id ?? 0;
}

export type BudgetWarning = { key: string; text: string };

const WARN_AT = 0.8;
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
 * Lanes (and the cap) at 80% or more of this month's budget that Rye hasn't
 * been told about this month. Each is claimed, so it is returned once a
 * month; if its message can't be sent, unclaimBudgetWarning(key).
 */
export async function claimBudgetWarnings(deps: LedgerDeps, now = new Date()): Promise<BudgetWarning[]> {
  const spend = await monthSpend(deps, now);
  const budgets = await budgetsNow(deps);
  const month = spend.month;
  const out: BudgetWarning[] = [];
  for (const lane of BUDGET_LANES) {
    const budget = budgets.lanes[lane];
    const spent = spend.lanes[lane].budgetedUsd;
    if (budget <= 0 || spent < budget * WARN_AT) continue;
    const key = `${WARNED_KEY}${lane}:${month.key}`;
    if (!(await claimKey(deps.db, key))) continue;
    out.push({
      key,
      text: `${budgetLaneLabel(lane)} has spent ${usd(spent)} of its ${usd(budget)} budget for ${monthName(month)} (${percentOf(spent, budget)}). /budget ${budgetLaneArg(lane)} ${raisedBudget(budget)} raises it.`,
    });
  }
  if (budgets.capUsd > 0 && spend.totalUsd >= budgets.capUsd * WARN_AT) {
    const key = `${WARNED_KEY}cap:${month.key}`;
    if (await claimKey(deps.db, key)) {
      out.push({
        key,
        text: `The Studio has spent ${usd(spend.totalUsd)} of its ${usd(budgets.capUsd)} monthly cap for ${monthName(month)} (${percentOf(spend.totalUsd, budgets.capUsd)}). /budget cap ${raisedBudget(budgets.capUsd)} raises it.`,
      });
    }
  }
  return out;
}

export async function unclaimBudgetWarning(db: Db, key: string): Promise<void> {
  await db.delete(appState).where(eq(appState.key, key));
}

// Re-exported so a paid call needs one import.
export { BudgetExceeded } from "./budget.ts";
