import { setTimeout as sleep } from "node:timers/promises";
import { concurrencyOf, mediaSlotsOf } from "../shared/config.ts";
import { mediaSlots } from "../shared/media-slots.ts";
import { Alerter, errorText } from "../shared/notify.ts";
import { report } from "../shared/sentry.ts";
import { pollDrive } from "../stations/01-capture/drive.ts";
import type { Inbound } from "../stations/01-capture/telegram.ts";
import { saturdayBatch } from "../stations/05-review/review.ts";
import { sendScheduledToday, type ScheduledOutcome } from "../stations/17-handpost/station.ts";
import type { Ctx, Deps } from "./context.ts";
import { handleInbound } from "./inbound.ts";
import { LESSONS_CHECK_MS, housekeeping, releaseClaims, runOne, specsOf, tick } from "./worker.ts";

export type App = {
  ctx: Ctx;
  /** Handles one Telegram event. Never throws: errors go to Telegram. */
  handle(i: Inbound): Promise<void>;
  /** One pass over this role's job kinds (every kind for ROLE=all). True if any did work. */
  tick(): Promise<boolean>;
  /** Ticks until nothing is left to do. For tests and scripts. */
  drain(maxTicks?: number): Promise<void>;
  /**
   * Runs JOB_CONCURRENCY loops per job kind (one by default), plus one that
   * reclaims jobs from dead workers and reports dead jobs.
   */
  start(idleMs?: number): void;
  /**
   * Stops claiming work and gives running jobs graceMs to finish. Then it
   * aborts Claude runs and renders, and hands every job it still holds to the next process.
   */
  stop(graceMs: number): Promise<void>;
  pollDrive(): Promise<number>;
  saturdayBatch(): Promise<number>;
  /**
   * The daily "post today" list (upgrades v2 item 5): due at POST_TODAY_HOUR
   * of Rye's day, sent once; the cron calls it every 15 minutes, so a send
   * Telegram refuses goes again on the next pass. Rye hears (through the
   * outbox) when a pass fails.
   */
  postToday(now?: Date): Promise<ScheduledOutcome | "failed">;
  /** Tells Rye at boot if the Drive folder can't be read. */
  checkDrive(): Promise<boolean>;
};

/** True if the promise settles within ms. The timer never keeps the process alive. */
async function within(p: Promise<unknown>, ms: number): Promise<boolean> {
  return Promise.race([p.then(() => true), sleep(ms, false, { ref: false })]);
}

/**
 * M11: shutdown. Stops claiming, gives running work graceMs (the drain
 * window) to finish, then stops every run still going (each hands its job
 * back, the attempt not counted), waits up to abortWaitMs for them, and
 * releases whatever this process still holds.
 */
export async function drainAndRelease(ctx: Ctx, loops: readonly Promise<unknown>[], graceMs: number, abortWaitMs = 10_000): Promise<void> {
  ctx.shuttingDown = true;
  const settled = Promise.allSettled(loops);
  if (await within(settled, graceMs)) return;
  console.log(`Drain window up with ${ctx.running.size} job(s) still running: stopping them and handing them back.`);
  for (const run of ctx.inflight.values()) run.abort();
  await within(settled, abortWaitMs);
  await releaseClaims(ctx);
}

export function buildApp(deps: Deps): App {
  const ctx: Ctx = {
    deps,
    inflight: new Map(),
    running: new Map(),
    shuttingDown: false,
    // M10: an alert Telegram refuses is kept in the outbox and sent again.
    alerter: new Alerter(deps.messenger, deps.db),
    strangers: { day: "", told: new Set(), capped: false },
    lessons: { everyMs: 0 },
  };
  /** Runs one step until shutdown, sleeping idleMs whenever it found nothing to do. */
  const loop = async (name: string, idleMs: number, step: () => Promise<boolean>): Promise<void> => {
    while (!ctx.shuttingDown) {
      let worked = false;
      try {
        worked = await step();
      } catch (err) {
        report.error(err, { where: name });
        await ctx.alerter
          .alert(name, `Worker error: ${errorText(err)}`)
          .catch((alertErr) => console.error("Worker error, and the alert failed too:", err, alertErr));
      }
      if (!worked && !ctx.shuttingDown) await sleep(idleMs);
    }
  };
  let loops: Promise<void>[] = [];
  return {
    ctx,
    handle: async (i) => {
      try {
        await handleInbound(ctx, i);
      } catch (err) {
        report.error(err, { where: "inbound" });
        await ctx.alerter.alert(`inbound:${errorText(err)}`, `Something broke handling your message: ${errorText(err)}`);
      }
    },
    tick: () => tick(ctx),
    drain: async (maxTicks = 50) => {
      for (let i = 0; i < maxTicks; i++) if (!(await tick(ctx))) return;
      throw new Error(`drain: still busy after ${maxTicks} ticks`);
    },
    start: (idleMs = 2000) => {
      // Live, the lessons stage looks for new reviews once a minute (a /lessons refresh at once).
      ctx.lessons.everyMs = LESSONS_CHECK_MS;
      // H7: this process's media slots, and the restart count (told once, after the window).
      mediaSlots.resize(mediaSlotsOf(deps.config));
      ctx.restart = { bootAt: Date.now(), picked: 0, told: false };
      // JOB_CONCURRENCY loops per kind (1 unless set), so a long story-brain run never holds up a new download.
      // Only this role's kinds (every kind for ROLE=all, the single service).
      loops = specsOf(deps.config.role).flatMap((spec) =>
        Array.from({ length: concurrencyOf(deps.config, spec.kind) }, () =>
          loop(`job-${spec.kind}`, idleMs, () => runOne(ctx, spec)),
        ),
      );
      loops.push(loop("jobs-housekeeping", idleMs, async () => (await housekeeping(ctx), false)));
    },
    stop: (graceMs) => drainAndRelease(ctx, loops, graceMs),
    pollDrive: async () => {
      const { drive, config } = deps;
      if (!drive || !config.drive) return 0;
      return pollDrive({ ...deps, drive, alerter: ctx.alerter, folderId: config.drive.folderId });
    },
    saturdayBatch: () => saturdayBatch(deps),
    postToday: async (now = new Date()) => {
      try {
        return await sendScheduledToday(deps, now);
      } catch (err) {
        report.error(err, { where: "post-today" });
        await ctx.alerter.alert("post-today", `The post today list didn't all send (${errorText(err)}). It tries again in 15 minutes; /today sends it now.`);
        return "failed";
      }
    },
    checkDrive: async () => {
      const { drive, config } = deps;
      if (!drive || !config.drive) return true;
      try {
        await drive.checkFolder(config.drive.folderId);
        return true;
      } catch (err) {
        await ctx.alerter.alert("drive-folder", `Can't read the Drive folder, so Drive uploads won't arrive: ${errorText(err)}`);
        return false;
      }
    },
  };
}
