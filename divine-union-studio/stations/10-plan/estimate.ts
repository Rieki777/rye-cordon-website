// The G0 estimate (M1 1.2): what an order's plan will cost and how long it
// will take, priced from the per-run caps in the M1 plan (section 2.3) and
// the Auphonic rate, written to the ledger as estimate rows (never counted
// toward a total) so /costs order 14 can set the spend beside it.
import type { Db } from "../../shared/db/client.ts";
import type { LaneId } from "../../shared/lanes.ts";
import { estimate as ledgerEstimate } from "../../shared/ledger.ts";
import { pieceCount, type OrderSource, type Plan, type PlanPiece } from "../../shared/order-contract.ts";
import { DEFAULT_ROUTES } from "../../shared/providers/routes.ts";

/** The caps per Claude run (M1 plan 2.3). */
export const RUN_CAPS_USD = {
  mine_chunk: 0.25,
  mine_judge: 0.15,
  mine_select: 0.2,
  direct: 0.4,
  direct_long: 1.0,
  critic: 0.1,
  package: 0.2,
} as const;

/**
 * Runs rarely spend their whole cap: a run costs about this share of it.
 * Tuned so a 6-video, 1-hour order of about 25 pieces lands in the $7 to $10
 * the M1 plan quotes. /costs order <n> beside the estimate is how it gets retuned.
 */
export const TYPICAL_SHARE = 0.35;
/** The critic's rounds a piece is priced for (the fix loop runs at most 2). */
export const CRITIC_ROUNDS = 2;
/** Pieces per blind-judge batch. */
export const JUDGE_BATCH = 7;
/** Minutes of source per mining chunk (8 to 10 minute chunks). */
export const CHUNK_MINUTES = 9;
/** Auphonic, the voice tier B cleaner (shared/providers/routes.ts enhance). */
export const AUPHONIC_USD_PER_MINUTE = DEFAULT_ROUTES.enhance.price.usd;

const longFormat = (p: Pick<PlanPiece, "format">): boolean => p.format !== "short";

/**
 * The package runs a piece is priced for (M1 1.6b review): the copy, and its
 * one lint retry about half the time (a guess /costs order <n> retunes; at
 * two full runs the plan's 25-piece hour would pass its $10 quote).
 */
export const PACKAGE_RUNS = 1.5;

/** One made piece's Claude spend: direct, the critic's rounds, packaging (with its retry) and its share of a judge batch. */
export function pieceUsd(p: Pick<PlanPiece, "format">): number {
  const direct = longFormat(p) ? RUN_CAPS_USD.direct_long : RUN_CAPS_USD.direct;
  const caps = direct + CRITIC_ROUNDS * RUN_CAPS_USD.critic + PACKAGE_RUNS * RUN_CAPS_USD.package + RUN_CAPS_USD.mine_judge / JUDGE_BATCH;
  return round(caps * TYPICAL_SHARE);
}

/** Mining one lane's sources: a chunk run per CHUNK_MINUTES of each, and one select run. */
export function miningUsd(sources: readonly Pick<OrderSource, "duration_sec">[]): number {
  const chunks = sources.reduce((n, s) => n + Math.max(1, Math.ceil(s.duration_sec / 60 / CHUNK_MINUTES)), 0);
  return round((chunks * RUN_CAPS_USD.mine_chunk + RUN_CAPS_USD.mine_select) * TYPICAL_SHARE);
}

/** Voice cleanup a piece needs: its longest length, per made piece, at Auphonic's rate, when any of its sources is voice tier B. */
export function enhanceUsd(p: Pick<PlanPiece, "length_sec" | "count" | "sources">, sources: readonly OrderSource[]): number {
  const tierB = p.sources.some((s) => sources.find((o) => o.source_id === s.source_id)?.voice_tier === "B");
  return tierB ? round((p.length_sec.max / 60) * p.count * AUPHONIC_USD_PER_MINUTE) : 0;
}

const round = (n: number): number => Math.round(n * 10_000) / 10_000;

export type Priced = {
  plan: Plan;
  /** Claude and Auphonic spend by lane, for the ledger. */
  byLane: Map<LaneId, { claudeUsd: number; enhanceUsd: number }>;
};

/**
 * Prices a plan: each piece's est_usd (its Claude spend, plus its voice
 * cleanup unless tier A only), the total with mining, and the ready time.
 * remaining: each lane's generation budget left this month. A piece whose
 * voice cleanup would pass what is left of its lane's is tier A only, not dropped.
 */
export function pricePlan(plan: Plan, sources: readonly OrderSource[], remaining: Partial<Record<LaneId, number>>, rush = false): Priced {
  const left = new Map<LaneId, number>(Object.entries(remaining) as [LaneId, number][]);
  const byLane = new Map<LaneId, { claudeUsd: number; enhanceUsd: number }>();
  const lanes = (lane: LaneId) => {
    const v = byLane.get(lane) ?? { claudeUsd: 0, enhanceUsd: 0 };
    byLane.set(lane, v);
    return v;
  };
  const pieces = plan.pieces.map((p) => {
    if (p.status === "dropped") return { ...p, est_usd: 0, tier_a_only: false };
    const claude = round(pieceUsd(p) * p.count);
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
    v.claudeUsd = round(v.claudeUsd + miningUsd(sources.filter((s) => ids.has(s.source_id))));
  }
  const total = round([...byLane.values()].reduce((n, v) => n + v.claudeUsd + v.enhanceUsd, 0));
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
