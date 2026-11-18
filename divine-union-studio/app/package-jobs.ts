// The packaging jobs (M1 1.6b): `package` (worker, the copy run) and `cover`
// (render) are made by the package step (stations/16-package/steps.ts) as
// the piece driver's children; `package_zip` (render) on demand, from the
// review room's zip route. None has a scheduler of its own.
import { recordRecipe, type Job } from "../shared/jobs.ts";
import { currentRecipe } from "../shared/stations.ts";
import { coverPiece, packagePiece, zipPackage } from "../stations/16-package/station.ts";
import type { CoverRenderer } from "../stations/16-package/render-source.ts";
import type { Ctx } from "./context.ts";
import type { JobSpec, Outcome } from "./worker.ts";

/** A run stopped by shutdown or a lost lease hands its job back; anything else is the job's failure. */
async function guarded(ctx: Ctx, signal: AbortSignal, fn: () => Promise<Outcome>): Promise<Outcome> {
  try {
    return await fn();
  } catch (err) {
    if (ctx.shuttingDown || signal.aborted) return { release: true };
    throw err;
  }
}

function rendersOf(ctx: Ctx) {
  const r = ctx.deps.packageRenders;
  if (!r) throw new Error("packaging needs a render source (Deps.packageRenders), which the 1.5 merge sets");
  return r;
}

/** No cover renderer here: every cover is left to Rye, with a note on the package. */
const NO_COVERS: CoverRenderer = {
  renderCover: async () => {
    throw new Error("no cover renderer on this service yet");
  },
};

export const packageSpec: JobSpec = {
  kind: "package",
  schedule: async () => undefined,
  run: (ctx, job: Job, signal) =>
    guarded(ctx, signal, async () => {
      const recipe = await currentRecipe(ctx.deps.db, ctx.deps.config, "package");
      await recordRecipe(ctx.deps.db, job.id, recipe);
      const d = ctx.deps;
      await packagePiece({ db: d.db, blobs: d.blobs, agent: d.agent, config: d.config, renders: rendersOf(ctx) }, job.subject, { jobKey: job.idempotencyKey, signal });
      return { done: true };
    }),
};

export const coverSpec: JobSpec = {
  kind: "cover",
  schedule: async () => undefined,
  run: (ctx, job, signal) =>
    guarded(ctx, signal, async () => {
      const d = ctx.deps;
      await coverPiece({ db: d.db, blobs: d.blobs, config: d.config, renders: rendersOf(ctx), covers: d.covers ?? NO_COVERS }, job.subject, signal);
      return { done: true };
    }),
};

export const packageZipSpec: JobSpec = {
  kind: "package_zip",
  schedule: async () => undefined,
  run: (ctx, job, signal) =>
    guarded(ctx, signal, async () => {
      await zipPackage({ db: ctx.deps.db, blobs: ctx.deps.blobs, renders: rendersOf(ctx) }, job.subject);
      return { done: true };
    }),
};

export const PACKAGE_SPECS: readonly JobSpec[] = [packageSpec, coverSpec, packageZipSpec];
