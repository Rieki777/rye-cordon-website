// The piece steps WP 1.4 registers in the flow (stations/10-plan/flow.ts):
// mine (one job per order and lane, shared by the lane's pieces) and direct
// (one job per piece). enhance, beside direct, is 1.3's.
import { and, desc, eq } from "drizzle-orm";
import { jobs } from "../../shared/db/schema.ts";
import type { NewJob } from "../../shared/jobs.ts";
import { getPiece } from "../../shared/pieces.ts";
import { momentsOfPiece } from "../11-mine/mine.ts";
import { registerStep, type StepCtx, type StepDef, type StepRegistry } from "../10-plan/flow.ts";

/** The mine job's subject: one per order and lane. */
export const mineSubject = (orderId: string, lane: string): string => `${orderId}:${lane}`;

export function parseMineSubject(subject: string): { orderId: string; lane: string } {
  const at = subject.indexOf(":");
  return { orderId: subject.slice(0, at), lane: subject.slice(at + 1) };
}

const LIVE = new Set(["queued", "running", "failed"]);

async function jobsOf(s: StepCtx, kind: "mine" | "direct", subject: string) {
  return s.ctx.deps.db
    .select({ key: jobs.idempotencyKey, status: jobs.status, lastError: jobs.lastError })
    .from(jobs)
    .where(and(eq(jobs.kind, kind), eq(jobs.subject, subject)))
    .orderBy(desc(jobs.id));
}

/** The one live job of a kind on a subject, or a new attempt's job; none once one is done. */
async function oneJob(s: StepCtx, kind: "mine" | "direct", subject: string, laneId: string, payload: Record<string, unknown>): Promise<NewJob[]> {
  const mine = await jobsOf(s, kind, subject);
  if (mine.some((j) => j.status === "done")) return [];
  const live = mine.find((j) => LIVE.has(j.status));
  return [{ kind, subject, idempotencyKey: live?.key ?? `${kind}:${subject}:${mine.length}`, laneId, payload }];
}

const laneOfPiece = async (s: StepCtx) => {
  const piece = s.pieceId ? await getPiece(s.ctx.deps.db, s.pieceId) : null;
  if (!piece) throw new Error(`step on a piece that is gone (${s.pieceId})`);
  return piece;
};

/** mine: the lane's mining, made by the first of its pieces to get here; the rest wait and are woken when it ends. */
export const mineStep: StepDef = {
  kind: "mine",
  enqueue: async (s) => {
    const piece = await laneOfPiece(s);
    return oneJob(s, "mine", mineSubject(piece.orderId, piece.lane), piece.lane, { order_id: piece.orderId, lane: piece.lane });
  },
  done: async (s) => {
    const piece = await laneOfPiece(s);
    const mine = await jobsOf(s, "mine", mineSubject(piece.orderId, piece.lane));
    return mine.some((j) => j.status === "done") && (await momentsOfPiece(s.ctx.deps.db, piece.id)).length > 0;
  },
  failed: async (s) => {
    const piece = await laneOfPiece(s);
    const mine = await jobsOf(s, "mine", mineSubject(piece.orderId, piece.lane));
    if (mine.some((j) => j.status === "done")) return (await momentsOfPiece(s.ctx.deps.db, piece.id)).length ? null : "no moment in the footage fits this piece";
    const last = mine[0];
    return last?.status === "dead" ? `mining failed: ${last.lastError ?? "no reason given"}` : null;
  },
};

/** direct: the Director's EDL v1 for the piece. Done once the piece has an EDL. */
export const directStep: StepDef = {
  kind: "direct",
  enqueue: async (s) => {
    const piece = await laneOfPiece(s);
    return oneJob(s, "direct", piece.id, piece.lane, {});
  },
  // F9: a retry's fresh Director pass (stations/10-plan/recovery.ts) runs on a piece that has an edit
  // already; the step waits for it, so the walk goes on with the new edit, not the one that failed Check.
  done: async (s) => {
    const piece = await laneOfPiece(s);
    if (piece.edlVersion === 0) return false;
    return !(await jobsOf(s, "direct", piece.id)).some((j) => LIVE.has(j.status));
  },
  failed: async (s) => {
    const piece = await laneOfPiece(s);
    const last = (await jobsOf(s, "direct", piece.id))[0];
    return last?.status === "dead" ? `the Director failed: ${last.lastError ?? "no reason given"}` : null;
  },
};

/** Registers 1.4's steps in a registry: the app's FLOW once at load, or a test's own. */
export function registerDirectSteps(registry?: StepRegistry): void {
  const add = registry ? (step: Parameters<typeof registerStep>[0], def: StepDef) => registry.register(step, def) : registerStep;
  // M1 1.4: mining, the Director and Check
  add("mine", mineStep);
  add("direct", directStep);
}
