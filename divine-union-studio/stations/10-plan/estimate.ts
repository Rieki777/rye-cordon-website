// The G0 estimate (M1 1.2): what an order will cost and how long it will
// take, priced from the per-run caps in the M1 plan (section 2.3), the share
// of its cap each kind of run really spends (the ledger's own history), and
// the Deepgram and Auphonic rates, written to the ledger as estimate rows
// (never counted toward a total) so /costs order 14 can set the spend beside
// it. At G0's Approve the order's budget is this times ORDER_BUDGET_MARGIN
// (shared/order-budget.ts). Red team H5 (2026-11-19): every run the order
// pays for is priced, the planning and transcription it already paid too.
import type { Db } from "../../shared/db/client.ts";
import type { LaneId } from "../../shared/lanes.ts";
import { estimate as ledgerEstimate, runAverages } from "../../shared/ledger.ts";
import { pieceCount, type OrderSource, type Plan, type PlanPiece } from "../../shared/order-contract.ts";
import { DEFAULT_ROUTES } from "../../shared/providers/routes.ts";
import { DEEPGRAM_USD_PER_MINUTE } from "../02-transcribe/deepgram.ts";

/** The caps per Claude run (M1 plan 2.3, and each station's own caps). */
export const RUN_CAPS_USD = {
  order_route: 0.15,
  order_plan: 0.4,
  mine_chunk: 0.25,
  mine_judge: 0.15,
  mine_select: 0.2,
  /** The blind stranger test: a mine_select run of its own, once per lane. */
  stranger: 0.2,
  /** F8: the Director's own caps (stations/12-direct/director.ts DIRECT_CAPS and DIRECT_LONG_CAPS). */
  direct: 1.0,
  direct_long: 2.5,
  critic: 0.1,
  package: 0.2,
} as const;
export type RunKind = keyof typeof RUN_CAPS_USD;

/**
 * Without history, a run is priced at this share of its cap. The first
 * guess (35%) was tuned to the M1 plan's quote, not to what runs spend; 60%
 * is the red team's floor until the ledger knows better (runShares).
 */
export const TYPICAL_SHARE = 0.6;
/** The share of its cap each kind of run spends, from the ledger where it has enough history (shared/ledger.ts runShares). */
export type Shares = Partial<Record<RunKind, number>>;
/** How the ledger names each kind of run (shared/agent.ts PURPOSE_NOTE). */
const LEDGER_NOTE: Record<RunKind, string> = {
  order_route: "order router",
  order_plan: "order planner",
  mine_chunk: "miner",
  mine_judge: "mining judge",
  mine_select: "mining select",
  stranger: "mining select",
  direct: "director",
  direct_long: "director",
  critic: "critic",
  package: "packager",
};
const priced = (kind: RunKind, shares: Shares): number => RUN_CAPS_USD[kind] * (shares[kind] ?? TYPICAL_SHARE);

/**
 * Each kind of run's share of its cap as it is now, from what such runs spent
 * on average over the last 60 days of the ledger; a kind with too little
 * history is left out (TYPICAL_SHARE). F8: measured against today's cap, so
 * raising a cap doesn't raise the price of runs that never needed it.
 */
export async function sharesFromLedger(db: Db, now = new Date()): Promise<Shares> {
  const byNote = await runAverages(db, now);
  const out: Shares = {};
  for (const [kind, note] of Object.entries(LEDGER_NOTE) as [RunKind, string][]) {
    const avg = byNote.get(note);
    if (avg !== undefined) out[kind] = Math.min(1, avg / RUN_CAPS_USD[kind]);
  }
  return out;
}

/** The critic's rounds a piece is priced for (the fix loop runs at most 2). */
export const CRITIC_ROUNDS = 2;
/** Candidates per blind-judge batch. */
export const JUDGE_BATCH = 7;
/** Candidates a mining chunk is priced as finding (it keeps at most 12). */
export const CANDIDATES_PER_CHUNK = 6;
/** Minutes of source per mining chunk (8 to 10 minute chunks). */
export const CHUNK_MINUTES = 9;
/** Auphonic, the voice tier B cleaner (shared/providers/routes.ts enhance). */
export const AUPHONIC_USD_PER_MINUTE = DEFAULT_ROUTES.enhance.price.usd;

const longFormat = (p: Pick<PlanPiece, "format">): boolean => p.format !== "short";

/**
 * The package runs a piece is priced for (M1 1.6b review): the copy, and its
 * one lint retry about half the time. The packager's share from the ledger
 * corrects the guess as orders come in.
 */
export const PACKAGE_RUNS = 1.5;

/** One made piece's Claude spend: direct, the critic's rounds, packaging with its retry. */
export function pieceUsd(p: Pick<PlanPiece, "format">, shares: Shares = {}): number {
  const direct = priced(longFormat(p) ? "direct_long" : "direct", shares);
  return round(direct + CRITIC_ROUNDS * priced("critic", shares) + PACKAGE_RUNS * priced("package", shares));
}

/** Mining one lane's sources: a chunk run per CHUNK_MINUTES of each, the blind judge's batches, one select run and the stranger test. */
export function miningUsd(sources: readonly Pick<OrderSource, "duration_sec">[], shares: Shares = {}): number {
  const chunks = sources.reduce((n, s) => n + Math.max(1, Math.ceil(s.duration_sec / 60 / CHUNK_MINUTES)), 0);
  const batches = Math.max(1, Math.ceil((chunks * CANDIDATES_PER_CHUNK) / JUDGE_BATCH));
  return round(chunks * priced("mine_chunk", shares) + batches * priced("mine_judge", shares) + priced("mine_select", shares) + priced("stranger", shares));
}

/** Planning the order: the router once, and one planner run per lane. Spent before G0, so the order's budget counts it. */
export function planningUsd(lanes: number, shares: Shares = {}): number {
  return round(priced("order_route", shares) + Math.max(1, lanes) * priced("order_plan", shares));
}

/** Transcribing the order's sources with Deepgram, at its rate per minute. Spent before G0 too. */
export function transcriptionUsd(sources: readonly Pick<OrderSource, "duration_sec">[]): number {
  return round(sources.reduce((n, s) => n + s.duration_sec, 0) / 60 * DEEPGRAM_USD_PER_MINUTE);
}

/** Voice cleanup a piece needs: its longest length, per made piece, at Auphonic's rate, when any of its sources is voice tier B. */
export function enhanceUsd(p: Pick<PlanPiece, "length_sec" | "count" | "sources">, sources: readonly OrderSource[]): number {
  const tierB = p.sources.some((s) => sources.find((o) => o.source_id === s.source_id)?.voice_tier === "B");
  return tierB ? round((p.length_sec.max / 60) * p.count * AUPHONIC_USD_PER_MINUTE) : 0;
}

const round = (n: number): number => Math.round(n * 10_000) / 10_000;

export type LaneSpend = { claudeUsd: number; enhanceUsd: number; deepgramUsd?: number };
export type Priced = {
  plan: Plan;
  /** Claude, Auphonic and Deepgram spend by lane, for the ledger. */
  byLane: Map<LaneId, LaneSpend>;
};

/**
 * Prices a plan: each piece's est_usd (its Claude spend, plus its voice
 * cleanup unless tier A only), the total with mining, planning and
 * transcription, and the ready time. remaining: each lane's generation
 * budget left this month. A piece whose voice cleanup would pass what is
 * left of its lane's is tier A only, not dropped. shares: what each kind of
 * run really spends (sharesFromLedger), TYPICAL_SHARE where unknown.
 */
export function pricePlan(plan: Plan, sources: readonly OrderSource[], remaining: Partial<Record<LaneId, number>>, rush = false, shares: Shares = {}): Priced {
  const left = new Map<LaneId, number>(Object.entries(remaining) as [LaneId, number][]);
  const byLane = new Map<LaneId, LaneSpend>();
  const lanes = (lane: LaneId) => {
    const v = byLane.get(lane) ?? { claudeUsd: 0, enhanceUsd: 0 };
    byLane.set(lane, v);
    return v;
  };
  const pieces = plan.pieces.map((p) => {
    if (p.status === "dropped") return { ...p, est_usd: 0, tier_a_only: false };
    const claude = round(pieceUsd(p, shares) * p.count);
    const enhance = enhanceUsd(p, sources);
    const budget = left.get(p.lane) ?? Infinity;
    const tierA = enhance > 0 && enhance > budget;
    if (enhance > 0 && !tierA) left.set(p.lane, budget - enhance);
    const lane = lanes(p.lane);
    lane.claudeUsd += claude;
    if (!tierA) lane.enhanceUsd += enhance;
    return { ...p, est_usd: round(claude + (tierA ? 0 : enhance)), tier_a_only: tierA };
  });
  // Mining: per lane, over the sources its live pieces use.
  for (const [lane, v] of byLane) {
    const ids = new Set(pieces.filter((p) => p.lane === lane && p.status === "planned").flatMap((p) => p.sources.map((s) => s.source_id)));
    v.claudeUsd = round(v.claudeUsd + miningUsd(sources.filter((s) => ids.has(s.source_id)), shares));
  }
  // Planning and transcription, already paid by G0, go with the first lane: the order's budget counts all it spends.
  const first = byLane.values().next().value;
  if (first) {
    first.claudeUsd = round(first.claudeUsd + planningUsd(byLane.size, shares));
    first.deepgramUsd = transcriptionUsd(sources);
  }
  const total = round([...byLane.values()].reduce((n, v) => n + v.claudeUsd + v.enhanceUsd + (v.deepgramUsd ?? 0), 0));
  const priced = { ...plan, pieces };
  return { plan: { ...priced, est_usd_total: total, est_ready_minutes: readyMinutes(priced, rush) }, byLane };
}

/**
 * How long until the whole order is in review: understanding is done by now,
 * so mining and directing (in parallel per lane), then about 5 render minutes a
 * piece on one render replica at 2 jobs [heuristic; retune from real orders].
 */
export function readyMinutes(plan: Pick<Plan, "pieces">, rush = false): number {
  const n = pieceCount(plan);
  if (n === 0) return 0;
  const minutes = 20 + Math.ceil(n * 2.5);
  return rush ? Math.ceil(minutes * 0.75) : minutes;
}

/** "about 45 min", "about 2 h". */
export function readyText(minutes: number): string {
  if (minutes < 90) return `about ${Math.max(5, Math.round(minutes / 5) * 5)} min`;
  return `about ${Math.round(minutes / 60)} h`;
}

/**
 * A priced plan's spend by lane, read back from the plan itself (a web edit's
 * version): each lane's live pieces, plus its share of what is not a piece
 * (mining), in proportion to its pieces.
 */
export function byLaneOf(plan: Plan): Priced["byLane"] {
  const live = plan.pieces.filter((p) => p.status === "planned");
  const pieces = new Map<LaneId, number>();
  for (const p of live) pieces.set(p.lane, (pieces.get(p.lane) ?? 0) + p.est_usd);
  const sum = [...pieces.values()].reduce((n, v) => n + v, 0);
  const overhead = Math.max(0, plan.est_usd_total - sum);
  const out: Priced["byLane"] = new Map();
  for (const [lane, v] of pieces) out.set(lane, { claudeUsd: round(v + (sum > 0 ? (overhead * v) / sum : overhead / pieces.size)), enhanceUsd: 0 });
  return out;
}

/** The estimate rows: one per lane and provider, keyed by order and version, so a resent card never doubles them. */
export async function writeEstimate(db: Db, orderId: string, version: number, priced: Pick<Priced, "byLane">, now = new Date()): Promise<void> {
  for (const [lane, v] of priced.byLane) {
    const rows = [
      { provider: "anthropic", usd: v.claudeUsd },
      { provider: "auphonic", usd: v.enhanceUsd },
      { provider: "deepgram", usd: v.deepgramUsd ?? 0 },
    ];
    for (const r of rows) {
      if (r.usd <= 0) continue;
      await ledgerEstimate(
        db,
        { lane, provider: r.provider, estimateUsd: r.usd, key: `estimate:${orderId}:v${version}:${lane}:${r.provider}`, subject: orderId, note: `order plan v${version}` },
        now,
      );
    }
  }
}
