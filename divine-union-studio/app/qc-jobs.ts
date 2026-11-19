// The QC jobs (M1 1.8): qc (render role) runs technical QC on one render;
// critic (worker role) runs one critic round on a piece's master and its
// fixes. Neither schedules anything: the flow's qc_master, critic and
// qc_variants steps make them (stations/15-qc/loop.ts).
import { BudgetExceeded } from "../shared/budget.ts";
import { enqueue, recordRecipe } from "../shared/jobs.ts";
import { currentRecipe } from "../shared/stations.ts";
import { loadFaceDetector, type FaceDetector } from "../stations/09-normalize/faces.ts";
import { runCriticJob, runQcJob, type QcDeps } from "../stations/15-qc/loop.ts";
import { technicalQc } from "../stations/15-qc/technical.ts";
import type { Ctx } from "./context.ts";
import { reviseJob } from "./direct-jobs.ts";
import { mediaTools } from "./media-jobs.ts";
import type { JobSpec, Outcome } from "./worker.ts";

const DONE: Outcome = { done: true };
const stopping = (ctx: Ctx, signal: AbortSignal) => ctx.shuttingDown || signal.aborted;

/** One face model per frame size, loaded once (YuNet when the image has it, else none). */
const detectors = new Map<string, Promise<FaceDetector>>();
function facesFor(ctx: Ctx, width: number, height: number): Promise<FaceDetector> {
  if (ctx.deps.faces) return Promise.resolve(ctx.deps.faces);
  const key = `${width}x${height}`;
  let d = detectors.get(key);
  if (!d) {
    d = loadFaceDetector({ width, height }).then((x) => x.detector);
    detectors.set(key, d);
  }
  return d;
}

export function qcDeps(ctx: Ctx, signal?: AbortSignal): QcDeps {
  const renders = ctx.deps.qcRenders;
  if (!renders) throw new Error("QC has no render source: the 1.5 merge sets deps.qcRenders");
  return {
    db: ctx.deps.db,
    blobs: ctx.deps.blobs,
    config: ctx.deps.config,
    agent: ctx.deps.agent,
    renders,
    messenger: ctx.deps.messenger,
    ...(ctx.deps.brandKits ? { kits: ctx.deps.brandKits } : {}),
    technical: ctx.deps.qcTechnical ?? (async (input) => technicalQc({ tools: mediaTools(ctx), faces: await facesFor(ctx, input.profile.width, input.profile.height), ...(signal ? { signal } : {}) }, input)),
    enqueue: (job) => enqueue(ctx.deps.db, job),
    reviseJob: (pieceId, fromVersion, note, laneId) => reviseJob(pieceId, fromVersion, { note, critic: true }, laneId),
  };
}

export const qcSpec: JobSpec = {
  kind: "qc",
  schedule: async () => undefined,
  run: async (ctx, job, signal) => {
    try {
      await recordRecipe(ctx.deps.db, job.id, await currentRecipe(ctx.deps.db, ctx.deps.config, "qc"));
      await runQcJob(qcDeps(ctx, signal), job.subject, { signal });
      return DONE;
    } catch (err) {
      if (stopping(ctx, signal)) return { release: true };
      throw err;
    }
  },
};

export const criticSpec: JobSpec = {
  kind: "critic",
  schedule: async () => undefined,
  run: async (ctx, job, signal) => {
    try {
      await recordRecipe(ctx.deps.db, job.id, await currentRecipe(ctx.deps.db, ctx.deps.config, "critic"));
      const renderId = (job.payload as { renderId?: string }).renderId;
      await runCriticJob(qcDeps(ctx, signal), job.subject, { jobKey: job.idempotencyKey, signal, ...(renderId ? { renderId } : {}) });
      return DONE;
    } catch (err) {
      if (stopping(ctx, signal)) return { release: true };
      if (err instanceof BudgetExceeded) {
        await ctx.alerter.alert(err.alertKey, err.message, 24 * 3_600_000);
        return { defer: new Date(Date.now() + 15 * 60_000) };
      }
      throw err;
    }
  },
};

export const QC_SPECS: readonly JobSpec[] = [qcSpec, criticSpec];
