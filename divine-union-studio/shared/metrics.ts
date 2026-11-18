// Stage metrics (WP 0.7): per lane and stage, how the Studio's work fares
// at Rye's gates. The stage_metrics view (migration 0008_memory) has one row per
// decided gate; this file adds them up over any range, so a month here is
// the ledger's month in the Studio's time zone.
//
//   first-pass approve rate  pieces Rye approved on their first decided gate / pieces
//   redo rate                Redos / decisions
//   time to decide           median and mean seconds from a gate opening to its decision
//   cost per piece           the lane's spend / its approved pieces (costPerPiece)
//
// A stage is a gate kind: clip_review and longform_review today, order_plan,
// bible, fine_cut and the rest as they come. approve_odds stays in
// shared/feedback.ts reviewStats.
import { and, asc, eq, gte, lt } from "drizzle-orm";
import type { Conn } from "./db/client.ts";
import { stageMetrics } from "./db/schema.ts";
import type { LaneId } from "./lanes.ts";

export type StageDecision = typeof stageMetrics.$inferSelect;

export type StageSummary = {
  lane: string;
  stage: string;
  decisions: number;
  /** Subjects whose first decided gate falls in the range. */
  pieces: number;
  firstPassApproved: number;
  approved: number;
  redos: number;
  killed: number;
  /** Null when there are no pieces or decisions to divide by. */
  firstPassApproveRate: number | null;
  redoRate: number | null;
  medianDecisionSec: number | null;
  meanDecisionSec: number | null;
};

function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

/** Adds decisions up per lane and stage, sorted by lane then stage. */
export function summarize(rows: readonly StageDecision[]): StageSummary[] {
  const groups = new Map<string, StageDecision[]>();
  for (const r of rows) {
    const key = `${r.lane}\u0000${r.stage}`;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  return [...groups.values()]
    .map((g) => {
      const first = g.filter((r) => Number(r.firstPass) === 1);
      const secs = g.map((r) => Number(r.decisionSec));
      const firstPassApproved = first.filter((r) => r.status === "approved").length;
      const redos = g.filter((r) => r.status === "redo").length;
      return {
        lane: g[0]!.lane,
        stage: g[0]!.stage,
        decisions: g.length,
        pieces: first.length,
        firstPassApproved,
        approved: g.filter((r) => r.status === "approved").length,
        redos,
        killed: g.filter((r) => r.status === "killed").length,
        firstPassApproveRate: first.length ? firstPassApproved / first.length : null,
        redoRate: g.length ? redos / g.length : null,
        medianDecisionSec: median(secs),
        meanDecisionSec: secs.length ? secs.reduce((a, b) => a + b, 0) / secs.length : null,
      };
    })
    .sort((a, b) => a.lane.localeCompare(b.lane) || a.stage.localeCompare(b.stage));
}

export type MetricsRange = { lane?: LaneId; from: Date; to: Date };

/** The decisions made in [from, to), one lane's or every lane's. */
export async function stageDecisions(db: Conn, q: MetricsRange): Promise<StageDecision[]> {
  return db
    .select()
    .from(stageMetrics)
    .where(and(gte(stageMetrics.decidedAt, q.from), lt(stageMetrics.decidedAt, q.to), q.lane ? eq(stageMetrics.lane, q.lane) : undefined))
    .orderBy(asc(stageMetrics.decidedAt));
}

/** Per lane and stage, over [from, to). */
export async function stageMetricsFor(db: Conn, q: MetricsRange): Promise<StageSummary[]> {
  return summarize(await stageDecisions(db, q));
}

/** Spend over approved pieces; null with none approved. */
export function costPerPiece(spendUsd: number, approvedPieces: number): number | null {
  return approvedPieces > 0 ? spendUsd / approvedPieces : null;
}
