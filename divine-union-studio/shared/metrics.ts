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
import { and, asc, desc, eq, gte, inArray, lt, lte } from "drizzle-orm";
import type { Conn } from "./db/client.ts";
import { gates, qcResults, stageMetrics } from "./db/schema.ts";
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

// M1 1.8: "critic agreed with Rye". A piece's review (piece_review, 1.7)
// agrees with the critic when Rye approves a piece the critic passed in its
// last round before his call, or redoes or kills one it failed. The critic's
// own verdict (metrics.critic_pass), never the round's pass, which technical
// QC can fail; a round the critic never judged is left out.
export type CriticAgreement = { lane: string; decisions: number; agreed: number; rate: number | null };

export async function criticAgreement(db: Conn, q: MetricsRange): Promise<CriticAgreement[]> {
  const decided = await db
    .select({ lane: gates.laneId, subject: gates.subjectRef, status: gates.status, decidedAt: gates.decidedAt })
    .from(gates)
    .where(and(eq(gates.kind, "piece_review"), inArray(gates.status, ["approved", "redo", "killed"]), gte(gates.decidedAt, q.from), lt(gates.decidedAt, q.to), q.lane ? eq(gates.laneId, q.lane) : undefined));
  const out = new Map<string, CriticAgreement>();
  for (const g of decided) {
    const [row] = await db
      .select({ metrics: qcResults.metrics })
      .from(qcResults)
      .where(and(eq(qcResults.pieceId, g.subject), eq(qcResults.layer, "critic"), lte(qcResults.createdAt, g.decidedAt!)))
      .orderBy(desc(qcResults.createdAt))
      .limit(1);
    // The critic's own call, not the round's (which technical QC can fail); a round it never judged is no call.
    const judged = (row?.metrics as { critic_pass?: boolean | null } | undefined)?.critic_pass;
    if (typeof judged !== "boolean") continue;
    const a = out.get(g.lane) ?? { lane: g.lane, decisions: 0, agreed: 0, rate: null };
    a.decisions++;
    if ((g.status === "approved") === judged) a.agreed++;
    a.rate = a.agreed / a.decisions;
    out.set(g.lane, a);
  }
  return [...out.values()].sort((a, b) => a.lane.localeCompare(b.lane));
}

/** Spend over approved pieces; null with none approved. */
export function costPerPiece(spendUsd: number, approvedPieces: number): number | null {
  return approvedPieces > 0 ? spendUsd / approvedPieces : null;
}
