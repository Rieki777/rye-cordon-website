// The provider_poll job (worker role): polls one async provider call, the
// kind ProviderLayer.submit() leaves running, to the end. Each run polls
// once; while the job runs at the provider it hands itself back to run again
// after the route's poll interval, without counting an attempt. The
// scheduler also adopts inline calls whose poller went quiet (a crash with
// no retry), so no reservation stays open forever.
import { ensureJob, type Job } from "../shared/jobs.ts";
import { isLaneId } from "../shared/lanes.ts";
import { callsToPoll } from "../shared/providers/calls.ts";
import { ProviderError } from "../shared/providers/errors.ts";
import type { Ctx } from "./context.ts";
import type { JobSpec, Outcome } from "./worker.ts";

/** Tries of a poll job before it is dead. Transient poll errors don't count: the layer looks again. */
export const POLL_MAX_ATTEMPTS = 10;

/**
 * Makes a poll job for every call that needs one, and fails calls left
 * mid-submit by a run that died (at their estimate). Safe to run on every pass.
 */
export async function schedulePolls(ctx: Ctx, now = new Date()): Promise<number> {
  const { db } = ctx.deps;
  await ctx.deps.providers.failStaleSubmits(now);
  let made = 0;
  for (const row of await callsToPoll(db, now)) {
    const { created } = await ensureJob(db, {
      kind: "provider_poll",
      subject: row.id,
      laneId: isLaneId(row.laneId) ? row.laneId : null,
      maxAttempts: POLL_MAX_ATTEMPTS,
    });
    if (created) made++;
  }
  return made;
}

export const providerPollSpec: JobSpec = {
  kind: "provider_poll",
  schedule: (ctx) => schedulePolls(ctx),
  run: async (ctx: Ctx, job: Job, signal: AbortSignal): Promise<Outcome> => {
    try {
      const step = await ctx.deps.providers.pollOnce(job.subject, signal);
      if (step.state === "running") return { defer: new Date(Date.now() + step.retryMs) };
      return { done: true, worked: step.state === "done" };
    } catch (err) {
      if (ctx.shuttingDown || signal.aborted) return { release: true };
      // The call ended badly (failed, timed out) and is settled; its caller reads the error with resultOf().
      if (err instanceof ProviderError) return { done: true };
      throw err;
    }
  },
  // Nobody can poll it now: the call fails, settled at its estimate.
  onDead: async (ctx, job) => {
    const failed = await ctx.deps.providers.failCall(job.subject, `polling stopped after ${job.attempts} tries: ${job.lastError ?? "no error recorded"}`);
    return failed ? " The call was settled at its estimate." : "";
  },
};
