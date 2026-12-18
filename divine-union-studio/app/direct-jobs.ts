// The mining and Director jobs (M1 1.4, worker role). mine runs per order
// and lane as the child of the first piece driver that needs it; direct per
// piece; direct_revise when a Redo (1.7) or the critic (1.8) asks, with
// reviseJob() building the job. A revise that makes no new version puts the
// piece back in review with the reason (reopenAfterRevise), and tells Rye.
import { and, eq, inArray, isNotNull, ne } from "drizzle-orm";
import { createHash } from "node:crypto";
import { jobs, orders, pieces } from "../shared/db/schema.ts";
import type { PieceRow } from "../shared/pieces.ts";
import { enqueue, recordRecipe, wakeJobs, type Job, type NewJob } from "../shared/jobs.ts";
import { isLaneId } from "../shared/lanes.ts";
import { currentRecipe } from "../shared/stations.ts";
import { MiningCeiling, mineLane } from "../stations/11-mine/mine.ts";
import { errorText } from "../shared/notify.ts";
import { OrderBudgetReached } from "../shared/ledger.ts";
import { getPiece } from "../shared/pieces.ts";
import { noMaterials } from "../shared/review-source.ts";
import { movePiece } from "../shared/status.ts";
import { pingOrder, reopenAfterRevise } from "../stations/05-review/piece-review.ts";
import { pieceCode, stuckOf } from "../stations/10-plan/recovery.ts";
import { plainReason } from "./dead-alerts.ts";
import { DirectStopped, directPiece, plainStop, reviseEdl, type DirectDeps, type FramePin } from "../stations/12-direct/director.ts";
import { FINAL_STOPS } from "../shared/agent.ts";
import { parseMineSubject } from "../stations/12-direct/steps.ts";
import type { Ctx } from "./context.ts";
import type { JobSpec, Outcome } from "./worker.ts";

const directDeps = (ctx: Ctx): DirectDeps => ({ db: ctx.deps.db, blobs: ctx.deps.blobs, agent: ctx.deps.agent, config: ctx.deps.config, messenger: ctx.deps.messenger, ...(ctx.deps.brandKits ? { kits: ctx.deps.brandKits } : {}) });

/** A run stopped by shutdown or a lost lease hands its job back; anything else is the job's failure. */
async function guarded(ctx: Ctx, signal: AbortSignal, fn: () => Promise<Outcome>): Promise<Outcome> {
  try {
    return await fn();
  } catch (err) {
    if (ctx.shuttingDown || signal.aborted) return { release: true };
    throw err;
  }
}

export const mineSpec: JobSpec = {
  kind: "mine",
  schedule: async () => undefined,
  run: (ctx, job: Job, signal) =>
    guarded(ctx, signal, async () => {
      const { orderId, lane } = parseMineSubject(job.subject);
      if (!isLaneId(lane)) throw new Error(`mine job for unknown lane ${lane}`);
      const recipe = await currentRecipe(ctx.deps.db, ctx.deps.config, "mine");
      await recordRecipe(ctx.deps.db, job.id, recipe);
      const lanePieces = await ctx.deps.db.select({ id: pieces.id }).from(pieces).where(and(eq(pieces.orderId, orderId), eq(pieces.lane, lane), inArray(pieces.status, ["queued", "making"])));
      try {
        await mineLane(ctx.deps, orderId, lane, { jobKey: job.idempotencyKey, signal });
      } catch (err) {
        if (!(err instanceof MiningCeiling)) throw err;
        // The ceiling is a decision, not a glitch: no retry. Rye hears it once, and the lane's pieces stop at mine.
        for (const p of lanePieces) await movePiece(ctx.deps.db, p.id, "failed", { failedStage: "mine", lastError: err.message });
        await ctx.deps.messenger.send(err.message).catch((e) => console.error(`Couldn't tell Rye: ${errorText(e)}`));
        return { done: true };
      }
      // The lane's other pieces were told to look again in 30 s: they go on now.
      await wakeJobs(ctx.deps.db, "piece_advance", lanePieces.map((p) => p.id));
      return { done: true };
    }),
};

export const directSpec: JobSpec = {
  kind: "direct",
  schedule: async () => undefined,
  run: (ctx, job, signal) =>
    guarded(ctx, signal, async () => {
      const recipe = await currentRecipe(ctx.deps.db, ctx.deps.config, "direct");
      await recordRecipe(ctx.deps.db, job.id, recipe);
      await directPiece(directDeps(ctx), job.subject, { jobKey: job.idempotencyKey, signal });
      return { done: true };
    }),
  // F9: a dead Director run never leaves its piece in making: it fails at direct, where Retry and /retry work.
  onDead: async (ctx, job) => failStuck(ctx, job.subject, "direct", job.lastError),
};

/** The piece's code and its order's seq, for a /retry line. */
async function retryLine(ctx: Ctx, piece: PieceRow): Promise<string> {
  const [order] = await ctx.deps.db.select({ seq: orders.seq }).from(orders).where(eq(orders.id, piece.orderId));
  return order ? ` /retry piece ${order.seq} ${pieceCode(piece)} tries again, or Kill it in the review room.` : "";
}

/** A piece still making goes to failed at this step with this error; the order card and driver hear. Returns the /retry line. */
async function failStuck(ctx: Ctx, pieceId: string, step: string, error: string | null): Promise<string> {
  const db = ctx.deps.db;
  const piece = await getPiece(db, pieceId);
  if (!piece || piece.status !== "making") return "";
  if (!(await movePiece(db, piece.id, "failed", { failedStage: step, lastError: error ?? "its job stopped" }))) return "";
  await pingOrder(db, piece.orderId, piece.lane).catch((err) => console.warn(`order card ping for ${piece.orderId}: ${errorText(err)}`));
  await wakeJobs(db, "order_advance", [piece.orderId]);
  return retryLine(ctx, piece);
}

/** F9: a Redo whose revise died goes back to review on its current version, with Redo and Kill (and Approve with a video). */
async function reopenDeadRevise(ctx: Ctx, pieceId: string, error: string | null): Promise<boolean> {
  // A plain reason when there is one (a spending cap, a time limit); a run's own technical stop is left out.
  const reason = plainReason(error);
  const why = /[$_]|turns?/.test(reason) ? "its job kept failing" : `its job stopped (${reason})`;
  const gate = await reopenAfterRevise(ctx.deps.db, pieceId, { kind: "stopped", why }, new Date(), { video: await hasVideo(ctx, pieceId) });
  return gate !== null;
}

/** Which flow step a dead job of this kind belongs to, for a stuck piece's failed stage. */
const STEP_OF_KIND: Record<string, string> = { direct: "direct", render_piece: "render_master", render_variant: "render_master", graphics: "render_master", qc: "qc_master", critic: "critic", package: "package", cover: "package" };

/**
 * F9: an order's pieces left where Rye can't act (stations/10-plan/recovery.ts
 * stuckOf): a Redo whose revise died goes back to review with Redo and Kill;
 * a piece in making whose last job died, with nothing running, fails at its
 * step with that job's error, so Retry and /retry work. The order driver and
 * the review room call this. Returns how many it moved.
 */
export async function healStuckPieces(ctx: Ctx, orderId: string): Promise<number> {
  const db = ctx.deps.db;
  const rows = await db.select().from(pieces).where(and(eq(pieces.orderId, orderId), inArray(pieces.status, ["redo", "making"])));
  let moved = 0;
  for (const piece of rows) {
    const stuck = await stuckOf(db, piece);
    if (!stuck) continue;
    if (stuck.status === "redo") {
      if (await reopenDeadRevise(ctx, piece.id, stuck.error)) {
        moved++;
        await tellReopened(ctx, piece.id);
      }
    } else if (await failStuck(ctx, piece.id, piece.step && piece.step !== "end" ? piece.step : (STEP_OF_KIND[stuck.kind] ?? "direct"), stuck.error)) moved++;
  }
  return moved;
}

/** A revise waiting on another one of the same piece looks again this often. */
export const REVISE_WAIT_MS = 15_000;

/** critic: the critic's fixes (1.8) as a note, not Rye's Redo. */
export type RevisePayload = { note: string; pins?: FramePin[]; critic?: boolean };

/**
 * The job a Redo makes (1.7): keyed by the piece, the version it revises, the note and the
 * Redo's round (the piece's redo count), so a double tap revises once, and a second Redo
 * with the same words after a dead revise is a new job, never skipped as the old one.
 */
export const reviseJob = (pieceId: string, fromVersion: number, payload: RevisePayload, laneId: string, round = 0): NewJob => ({
  kind: "direct_revise",
  subject: pieceId,
  idempotencyKey: `direct_revise:${pieceId}:v${fromVersion}:${createHash("sha256").update(payload.note).digest("hex").slice(0, 12)}${round > 0 ? `:r${round}` : ""}`,
  laneId,
  payload: payload as unknown as Record<string, unknown>,
});

/** Rye hears why a Redo made no new version: the reason the card and the room show too. Never throws. */
async function tellReopened(ctx: Ctx, pieceId: string): Promise<void> {
  const db = ctx.deps.db;
  const piece = await getPiece(db, pieceId);
  if (!piece?.lastError) return;
  const [order] = await db.select({ seq: orders.seq }).from(orders).where(eq(orders.id, piece.orderId));
  await ctx.deps.messenger.send(`Piece ${piece.n} of order ${order?.seq ?? piece.orderId}: ${piece.lastError}`).catch((err) => console.error(`Couldn't tell Rye: ${errorText(err)}`));
}

/** F5: whether the piece's current version has a video the room can approve (its master rendered). */
async function hasVideo(ctx: Ctx, pieceId: string): Promise<boolean> {
  const piece = await getPiece(ctx.deps.db, pieceId);
  if (!piece) return false;
  const m = await (ctx.deps.review ?? noMaterials).materials(ctx.deps.db, piece).catch(() => null);
  return m ? m.master !== null : true;
}

export const directReviseSpec: JobSpec = {
  kind: "direct_revise",
  // M1 1.7: a piece in redo whose note is written gets its revise. A Redo still waiting on a voice
  // note's words has no note yet (shared/piece-gate.ts), so it never starts on a placeholder.
  schedule: async (ctx) => {
    const rows = await ctx.deps.db
      .select({ id: pieces.id, lane: pieces.lane, edlVersion: pieces.edlVersion, redoNote: pieces.redoNote, redoCount: pieces.redoCount })
      .from(pieces)
      .where(and(eq(pieces.status, "redo"), isNotNull(pieces.redoNote)));
    for (const r of rows) await enqueue(ctx.deps.db, reviseJob(r.id, r.edlVersion, { note: r.redoNote! }, r.lane, r.redoCount));
  },
  run: (ctx, job, signal) =>
    guarded(ctx, signal, async () => {
      // One revise of a piece at a time: a second waits for the first, then revises the version it made.
      const running = await ctx.deps.db
        .select({ id: jobs.id })
        .from(jobs)
        .where(and(eq(jobs.kind, "direct_revise"), eq(jobs.subject, job.subject), eq(jobs.status, "running"), ne(jobs.id, job.id)));
      if (running.length) return { defer: new Date(Date.now() + REVISE_WAIT_MS) };
      const db = ctx.deps.db;
      // Killed meanwhile, or already back in review (a retry after the reopen): nothing to revise.
      if ((await getPiece(db, job.subject))?.status !== "redo") return { done: true, worked: false };
      const payload = job.payload as unknown as RevisePayload;
      let res: Awaited<ReturnType<typeof reviseEdl>>;
      try {
        res = await reviseEdl(directDeps(ctx), job.subject, { note: payload.note, pins: payload.pins ?? [], ...(payload.critic ? { from: "critic" as const } : {}) }, { jobKey: job.idempotencyKey, signal });
      } catch (err) {
        // Red team H5: Rye stopped the order at its budget, so his Redo isn't made; review reopens on the current version.
        if (err instanceof OrderBudgetReached && err.stopped && !payload.critic) {
          await reopenAfterRevise(db, job.subject, { kind: "stopped", why: "the order was stopped at its budget, so this Redo was not made" }, new Date(), { video: await hasVideo(ctx, job.subject) });
          return { done: true };
        }
        // F8: a revise that stopped for good (its cap, its turns) would only repeat: review reopens and Rye hears why, once.
        if (err instanceof DirectStopped && FINAL_STOPS.has(err.outcome) && !payload.critic) {
          const gate = await reopenAfterRevise(db, job.subject, { kind: "stopped", why: plainStop(err.outcome) }, new Date(), { video: await hasVideo(ctx, job.subject) });
          if (gate) await tellReopened(ctx, job.subject);
          return { done: true };
        }
        throw err;
      }
      // The new version goes back through the flow (render, QC, package), which opens its review (1.7).
      // The step starts over: the walk that opened the review left the piece on the end step, and the
      // piece driver skips a making piece there, so the new version would never render or reach review.
      // M1 1.8: a critic's revise runs on a piece still making, mid-flow: no Redo to clear, no review to reopen.
      if (payload.critic) return { done: true };
      if (res.ok) await movePiece(db, job.subject, "making", { redoNote: null, step: null });
      else {
        // No new version: review reopens on the current one, and Rye hears why (the card and the room show it too).
        const gate = await reopenAfterRevise(db, job.subject, res.taken ? { kind: "taken" } : { kind: "failed", error: res.errors[0] ?? "no reason given" }, new Date(), {
          video: await hasVideo(ctx, job.subject),
        });
        if (gate) await tellReopened(ctx, job.subject);
      }
      return { done: true };
    }),
  // F9: a revise that died (out of tries) never leaves the piece in redo: review reopens with Redo and Kill.
  onDead: async (ctx, job) => {
    if ((job.payload as unknown as RevisePayload | null)?.critic) return "";
    return (await reopenDeadRevise(ctx, job.subject, job.lastError)) ? " It's back in the review room on its last version." : "";
  },
};
