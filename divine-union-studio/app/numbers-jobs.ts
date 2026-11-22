// Upgrades v2 item 9: the weekly numbers digest (stations/08-analytics/), a
// worker job like the nightly backup (app/backup-jobs.ts). The recurring row
// sleeps until Sunday 9:00 of Rye's day (POST_TODAY_TZ, Pacific/Honolulu, the
// post today list's time zone), the morning after the Saturday reel. /numbers
// queues a one-off that runs next. A failed weekly run tells Rye and tries
// again in an hour.
import { Cron } from "croner";
import type { Db } from "../shared/db/client.ts";
import { ensureJob } from "../shared/jobs.ts";
import { LANE_IDS, type LaneId } from "../shared/lanes.ts";
import { errorText } from "../shared/notify.ts";
import { runNumbers } from "../stations/08-analytics/station.ts";
import type { JobSpec, Outcome } from "./worker.ts";

/** Sundays at 9:00. */
export const DIGEST_CRON = "0 9 * * 0";
const WEEKLY = "weekly";
const HOUR = 60 * 60_000;

/** The next Sunday 9:00 after `now` in Rye's time zone. */
export function nextDigestAt(now: Date, timeZone: string): Date {
  const next = new Cron(DIGEST_CRON, { timezone: timeZone }).nextRun(now);
  if (!next) throw new Error(`No next run for ${DIGEST_CRON} in ${timeZone}`);
  return next;
}

/** /numbers [lane]: one digest next in line. One waiting request covers any number of taps. */
export async function requestNumbers(db: Db, lane: LaneId | null): Promise<void> {
  await ensureJob(db, { kind: "numbers_digest", subject: `now:${lane ?? "all"}`, payload: { now: true, lane }, priority: 1, maxAttempts: 1 }, { reuse: ["queued", "running"] });
}

export const numbersDigestSpec: JobSpec = {
  kind: "numbers_digest",
  schedule: (ctx) =>
    ensureJob(ctx.deps.db, { kind: "numbers_digest", subject: WEEKLY, runAfter: nextDigestAt(new Date(), ctx.deps.config.posting.timeZone) }),
  run: async (ctx, job, signal): Promise<Outcome> => {
    const { config, messenger } = ctx.deps;
    const manual = job.payload.now === true;
    const lane = (LANE_IDS as readonly string[]).includes(String(job.payload.lane)) ? (job.payload.lane as LaneId) : null;
    try {
      await runNumbers(ctx.deps, { lane, signal });
      return manual ? { done: true } : { rerun: nextDigestAt(new Date(), config.posting.timeZone), worked: true };
    } catch (err) {
      if (ctx.shuttingDown || signal.aborted) return { release: true };
      if (manual) {
        await messenger.send(`The numbers failed: ${errorText(err)}`);
        return { done: true };
      }
      await ctx.alerter.alert("numbers_digest", `The weekly numbers failed: ${errorText(err)}. They try again in an hour, or now with /numbers.`, 24 * HOUR);
      return { rerun: new Date(Date.now() + HOUR), worked: true };
    }
  },
};
