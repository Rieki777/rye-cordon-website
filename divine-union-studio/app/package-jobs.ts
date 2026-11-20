// The packaging jobs (M1 1.6b): `package` (worker, the copy run) and `cover`
// (render) are made by the package step (stations/16-package/steps.ts) as
// the piece driver's children; `package_zip` (render) on demand, from the
// review room's zip route. None has a scheduler of its own. All read 1.5's
// renders through stations/16-package/sources.ts.
import { eq, sql } from "drizzle-orm";
import { BudgetExceeded } from "../shared/budget.ts";
import { jobs } from "../shared/db/schema.ts";
import { recordRecipe, type Job } from "../shared/jobs.ts";
import { currentRecipe } from "../shared/stations.ts";
import { coversOf, packageRendersOf } from "../stations/16-package/sources.ts";
import { PackageSettingsMissing, coverPiece, packagePiece, zipPackage } from "../stations/16-package/station.ts";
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

export const packageSpec: JobSpec = {
  kind: "package",
  schedule: async () => undefined,
  run: (ctx, job: Job, signal) =>
    guarded(ctx, signal, async () => {
      const recipe = await currentRecipe(ctx.deps.db, ctx.deps.config, "package");
      await recordRecipe(ctx.deps.db, job.id, recipe);
      const d = ctx.deps;
      try {
        await packagePiece({ db: d.db, blobs: d.blobs, agent: d.agent, config: d.config, renders: packageRendersOf(ctx) }, job.subject, { jobKey: job.idempotencyKey, signal });
      } catch (err) {
        // A budget stop is a decision, not a glitch: the job fails now, with no retry that could reserve again.
        // So is a lane bible that can't be read or lists no platforms: no retry until Rye fixes it.
        if (err instanceof PackageSettingsMissing) await d.db.update(jobs).set({ attempts: sql`${jobs.maxAttempts}` }).where(eq(jobs.id, job.id));
        if (err instanceof BudgetExceeded) {
          await d.db.update(jobs).set({ attempts: sql`${jobs.maxAttempts}` }).where(eq(jobs.id, job.id));
          await ctx.alerter.alert(err.alertKey, err.message, 24 * 3_600_000);
        }
        throw err;
      }
      return { done: true };
    }),
};

export const coverSpec: JobSpec = {
  kind: "cover",
  schedule: async () => undefined,
  run: (ctx, job, signal) =>
    guarded(ctx, signal, async () => {
      const d = ctx.deps;
      await coverPiece({ db: d.db, blobs: d.blobs, config: d.config, renders: packageRendersOf(ctx), covers: coversOf(ctx) }, job.subject, signal);
      return { done: true };
    }),
};

export const packageZipSpec: JobSpec = {
  kind: "package_zip",
  schedule: async () => undefined,
  run: (ctx, job, signal) =>
    guarded(ctx, signal, async () => {
      await zipPackage({ db: ctx.deps.db, blobs: ctx.deps.blobs, renders: packageRendersOf(ctx) }, job.subject);
      return { done: true };
    }),
};

export const PACKAGE_SPECS: readonly JobSpec[] = [packageSpec, coverSpec, packageZipSpec];
