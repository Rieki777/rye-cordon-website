// Job runners. One spec per job kind: how its jobs get made, the station it
// runs, and what a dead job means. The runner claims a job from the jobs
// table, heartbeats while it runs, and settles it. A stage still catches its
// own errors and fails loudly to Telegram with /retry, exactly as before; the
// job's own retries are for errors that escape it (the database down, say),
// and a job that runs out of them is told to Rye once.
import { eq, sql } from "drizzle-orm";
import { directReviseSpec, directSpec, mineSpec } from "./direct-jobs.ts";
import { isNoRetry } from "../shared/agent.ts";
import { budgetWait, isBudgetWait } from "./budget-wait.ts";
import { deleteState, getState, setState } from "../shared/app-state.ts";
import { jobs } from "../shared/db/schema.ts";
import { BudgetExceeded } from "../shared/budget.ts";
import type { Db } from "../shared/db/client.ts";
import {
  claim,
  claimDeadAlert,
  complete,
  deadToAlert,
  defer,
  ensureJob,
  fail,
  getJob,
  heartbeat,
  reclaimExpired,
  hasRole,
  kindsOf,
  release,
  rerun,
  waitForChildren,
  setDeadNote,
  unclaimDeadAlert,
  type Job,
  type JobKind,
  type Role,
} from "../shared/jobs.ts";
import { emergencyNote } from "../shared/kayfabe.ts";
import { LANE_IDS, laneOf, resolveLane, type LaneId } from "../shared/lanes.ts";
import { errorText, failLoudly } from "../shared/notify.ts";
import { holdClip, holdUpload, releaseClip, releaseUpload, scheduleRedoJobs, scheduleUploadJobs, type Hold } from "../shared/queue.ts";
import { clipsOf, getBrief, getClip, getUpload } from "../shared/repo.ts";
import { report, scrubText, secretsIn } from "../shared/sentry.ts";
import { HEAVY_KINDS, mediaSlots } from "../shared/media-slots.ts";
import { deadAlertLine, placeOf, plainReason, type Place } from "./dead-alerts.ts";
import { tellOrderProgress } from "./order-progress.ts";
import { flushOutbox } from "../shared/outbox.ts";
import { NO_SUCH_KEY_PLAIN, mentionsNoSuchKey } from "../shared/storage-rules.ts";
import { IllegalTransition, failUpload, transitionClip, transitionUpload, type Stage, type UploadStatus } from "../shared/status.ts";
import { reopenAfterFailedRedo } from "../shared/gates.ts";
import { captureStation } from "../stations/01-capture/capture.ts";
import { transcribeStation } from "../stations/02-transcribe/station.ts";
import { redoStation } from "../stations/03-story-brain/redo.ts";
import { storeBrief, storyBrainStation, type StoryBrainResult } from "../stations/03-story-brain/station.ts";
import { cutRedo, cutStation } from "../stations/04-cut/station.ts";
import { learn, type LearnResult } from "../stations/05-review/learn.ts";
import { sortFeedback, unsortedLanes } from "../stations/05-review/sort.ts";
import { heardLine } from "../shared/feedback-events.ts";
import { sendCard, sendCards } from "../stations/05-review/review.ts";
import type { Ctx } from "./context.ts";
import { warnBudgets } from "./costs.ts";
import { providerPollSpec } from "./provider-jobs.ts";
import { offerTrial, trialSpec } from "./trials.ts";
// M1 1.1: drop
import { multipartSweepSpec } from "./drop-jobs.ts";
import { orderAdvanceSpec, orderPlanSpec, orderReplanSpec, pieceAdvanceSpec } from "./order-jobs.ts";
// M1 1.3: normalize, sync and enhance
import { MEDIA_SPECS } from "./media-jobs.ts";
// M1 1.7: review
import { noteTranscribeSpec, reviewPingSpec } from "./review-jobs.ts";
// M1 1.5: render
import { RENDER_SPECS } from "./render-jobs.ts";
// M1 1.8: QC and the vision critic
import { QC_SPECS } from "./qc-jobs.ts";
// M1 1.6b: package
import { PACKAGE_SPECS } from "./package-jobs.ts";
// C1: backups
import { dbBackupSpec } from "./backup-jobs.ts";
// Upgrades v2 item 6: music beds
import { BED_SPECS } from "./bed-jobs.ts";
// The Resolve room
import { RESOLVE_SPECS } from "./resolve-jobs.ts";
import { BLENDER_SPECS } from "./blender-jobs.ts";
// Upgrades v2 item 9: the weekly numbers digest
import { numbersDigestSpec } from "./numbers-jobs.ts";

const MINUTE = 60_000;
/** How often the live loop looks for reviews to learn from. */
export const LESSONS_CHECK_MS = MINUTE;
/** After a failed lessons run, the next one waits this long, unless Rye asks with /lessons refresh. */
const LESSONS_RETRY_HOURS = 6;
/** The lessons run's key in ctx.inflight, so shutdown can stop it. */
const LESSONS = "lessons";
/**
 * A running job's lease. Heartbeats renew it every HEARTBEAT_MS, so a long
 * render holds no fixed lease, and a crash frees its job within this long.
 * Shutdown hands jobs back at once.
 */
export const JOB_LEASE_MS = 3 * MINUTE;
export const HEARTBEAT_MS = 30_000;
/** Claims of a stage job before it is dead. A stage handles its own errors, so these are mostly crashes. */
const STAGE_MAX_ATTEMPTS = 5;
/** A row a pre-0.2 process still holds (a deploy overlap) is tried again after this. */
const BUSY_WAIT_MS = MINUTE;

/**
 * How a run ended. done: finished (worked false when there was nothing to
 * do). release: hand it back now (shutdown). defer: run it again at `until`
 * without counting the attempt. rerun: a recurring job's next round.
 */
export type Outcome =
  | { done: true; worked?: boolean }
  | { release: true }
  | { defer: Date }
  | { rerun: Date; worked: boolean }
  // M1 1.2: a flow driver that started child jobs hands itself back until they have all ended (fan-in).
  | { waitForChildren: true };

const DONE: Outcome = { done: true };
const RELEASE: Outcome = { release: true };
const later = (ms: number): Date => new Date(Date.now() + ms);

export type JobSpec = {
  kind: JobKind;
  /** Makes this kind's jobs for work waiting in the station tables. Runs before every claim. */
  schedule(ctx: Ctx): Promise<unknown>;
  /** signal aborts if this worker loses the job's lease. */
  run(ctx: Ctx, job: Job, signal: AbortSignal): Promise<Outcome>;
  /** On each heartbeat, renews whatever else the job holds (its row lease). */
  heartbeat?(ctx: Ctx, job: Job, until: Date): Promise<unknown>;
  /** After every run, however it ended. */
  cleanup?(ctx: Ctx, job: Job): Promise<unknown>;
  /** A dead job's consequences. Returns words to add to its alert. */
  onDead?(ctx: Ctx, job: Job): Promise<string>;
};

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Stopping for a deploy, or this worker lost the job: hand it back, say nothing. */
const stopping = (ctx: Ctx, signal: AbortSignal): boolean => ctx.shuttingDown || signal.aborted;

/** An AbortController for /kill and shutdown, under ctx.inflight[key], that also aborts with signal. */
function inflight(ctx: Ctx, key: string, signal: AbortSignal): { controller: AbortController; done(): void } {
  const controller = new AbortController();
  const onLost = () => controller.abort();
  signal.addEventListener("abort", onLost, { once: true });
  ctx.inflight.set(key, controller);
  return {
    controller,
    done: () => {
      signal.removeEventListener("abort", onLost);
      if (ctx.inflight.get(key) === controller) ctx.inflight.delete(key);
    },
  };
}

/** A budget stop (the day's Claude ceiling, or a monthly budget in the ledger): one alert a day for each. */
const budgetAlert = (ctx: Ctx, err: BudgetExceeded) => ctx.alerter.alert(err.alertKey, err.message, 24 * 60 * MINUTE);

/**
 * The token a job holds its row with: its lease token, which changes on every
 * claim, so a worker that lost the job can't hold the row too.
 */
const tokenOf = (job: Job): string => {
  if (!job.leaseToken) throw new Error(`${job.kind} job ${job.id} has no lease token; only a claimed job can hold a row`);
  return job.leaseToken;
};

/** What to do with a job whose row is moved, held, or ours. */
function holdOutcome(hold: Hold): Outcome | null {
  // Moved on (killed, retried, briefed) since the job was made: nothing to do.
  if (hold === "moved") return { done: true, worked: false };
  // A pre-0.2 process is still running it during a deploy.
  if (hold === "busy") return { defer: later(BUSY_WAIT_MS) };
  return null;
}

/** A job for one upload stage: runs while the upload sits in `from`, fails loudly at `stage`. */
function uploadStage(
  kind: JobKind,
  from: UploadStatus,
  stage: Stage,
  body: (ctx: Ctx, sourceId: string, job: Job, signal: AbortSignal) => Promise<void>,
): JobSpec {
  return {
    kind,
    schedule: (ctx) => scheduleUploadJobs(ctx.deps.db, { kind, status: from, maxAttempts: STAGE_MAX_ATTEMPTS }),
    heartbeat: (ctx, job, until) => holdUpload(ctx.deps.db, job.subject, from, tokenOf(job), until),
    cleanup: (ctx, job) => releaseUpload(ctx.deps.db, job.subject, tokenOf(job)),
    run: async (ctx, job, signal) => {
      const sourceId = job.subject;
      const held = holdOutcome(await holdUpload(ctx.deps.db, sourceId, from, tokenOf(job), later(JOB_LEASE_MS)));
      if (held) return held;
      try {
        await body(ctx, sourceId, job, signal);
      } catch (err) {
        // Stopped for a deploy. The next process picks it up at once.
        if (stopping(ctx, signal)) return RELEASE;
        if (isBudgetWait(err)) return budgetWait(ctx, err);
        if (!(await failLoudly(ctx.deps, sourceId, stage, err))) await laterStepFailed(ctx, sourceId, err);
      }
      return DONE;
    },
    // The upload can't stay waiting with no job, so it fails at its stage and
    // /retry works. Safe to run twice: the hint comes from where the upload is.
    onDead: async (ctx, job) => {
      const { db } = ctx.deps;
      await failUpload(db, job.subject, stage, job.lastError ?? "the job died", { onlyFrom: from });
      const up = await getUpload(db, job.subject);
      return up.status === "failed" && up.failedStage === stage ? ` /retry ${up.seq}` : "";
    },
  };
}

/** The stage finished, then something after it failed (say, sending the cards). */
async function laterStepFailed(ctx: Ctx, sourceId: string, err: unknown): Promise<void> {
  const up = await getUpload(ctx.deps.db, sourceId);
  if (up.status === "killed") return; // /kill stopped it on purpose.
  await ctx.deps.messenger.send(
    `#${up.seq} is ${up.status}, but a step after that failed: ${errorText(err)}. The cards are saved; /rush ${up.seq} sends them now.`,
  );
}

async function afterBrief(ctx: Ctx, sourceId: string, { brief, noteChanged }: StoryBrainResult): Promise<void> {
  const { db, messenger } = ctx.deps;
  const up = await getUpload(db, sourceId);
  // A note that arrived mid-run missed the prompt. The upload is still with the story brain, which runs again with it.
  if (noteChanged) {
    await messenger.send(`Your note on #${up.seq} came in mid-run. Running the story brain again with it.`);
    return;
  }
  const notShow = brief.shoot_gaps.find((g) => g.need.startsWith("NOT_SHOW_MATERIAL:"));
  if (notShow) {
    await messenger.send(`#${up.seq} is not show material: ${notShow.need.slice("NOT_SHOW_MATERIAL:".length).trim()}`);
    return;
  }
  const cards = brief.clips.length + (brief.longform?.worth_it ? 1 : 0);
  if (cards === 0) {
    await messenger.send(`#${up.seq} briefed: no clips, ${plural(brief.shoot_gaps.length, "shoot gap")} saved.`);
  }
  // Otherwise the cut comes next, and says when the cards are ready.
}

async function afterCut(ctx: Ctx, sourceId: string): Promise<void> {
  const { db, messenger } = ctx.deps;
  const up = await getUpload(db, sourceId);
  const brief = await getBrief(db, sourceId);
  const rows = await clipsOf(db, sourceId);
  // A note that arrived mid-cut missed the brief. If no card is out yet, run the story brain again with it.
  if (up.note !== brief.rye_note && rows.every((c) => c.state === "drafted")) {
    await transitionUpload(db, sourceId, "transcribed");
    await messenger.send(`Your note on #${up.seq} came in mid-cut. Running the story brain again with it.`);
    return;
  }
  const cards = rows.filter((c) => c.state === "drafted").length;
  if (cards === 0) return;
  if (up.rush) {
    await sendCards(ctx.deps, sourceId);
    return;
  }
  await messenger.send(`#${up.seq} ready: ${plural(cards, "card")}. They go out Saturday 9:00, or now with /rush ${up.seq}.`);
}

export const captureSpec = uploadStage("capture", "receiving", "capture", (ctx, id, _job, signal) =>
  captureStation(ctx.deps, id, { signal }),
);

export const transcribeSpec = uploadStage("transcribe", "received", "transcribe", async (ctx, id, job, signal) => {
  const transcript = await transcribeStation(ctx.deps, id, { jobKey: job.idempotencyKey, jobId: job.id, signal });
  // docs/lanes/divine-union/kayfabe.md: an emergency goes to Rye at once, before any brief.
  const emergency = emergencyNote(transcript);
  if (emergency) {
    const up = await getUpload(ctx.deps.db, id);
    await ctx.deps.messenger.send(`Emergency flag in #${up.seq}: ${emergency}. Look at this one yourself.`);
  }
  // A shadow trial on transcribe (WP 0.8) gets its sample now. Never throws.
  await offerTrial(ctx, "transcribe", id);
});

export const storyBrainSpec = uploadStage("story_brain", "transcribed", "story_brain", async (ctx, id, job, signal) => {
  const run = inflight(ctx, id, signal);
  try {
    const result = await storyBrainStation(ctx.deps, id, { signal: run.controller.signal, jobKey: job.idempotencyKey, jobId: job.id });
    // A shadow trial on the story brain (WP 0.8) gets its sample once the brief is saved. Never throws.
    if (!result.noteChanged) await offerTrial(ctx, "story_brain", id);
    await afterBrief(ctx, id, result);
  } finally {
    run.done();
  }
});

export const cutSpec = uploadStage("cut", "briefed", "cut", async (ctx, id, _job, signal) => {
  const run = inflight(ctx, id, signal);
  try {
    await cutStation(ctx.deps, id, { signal: run.controller.signal });
    await afterCut(ctx, id);
  } finally {
    run.done();
  }
});

export const redoSpec: JobSpec = {
  kind: "redo",
  schedule: (ctx) => scheduleRedoJobs(ctx.deps.db, { maxAttempts: STAGE_MAX_ATTEMPTS }),
  heartbeat: (ctx, job, until) => holdClip(ctx.deps.db, job.subject, tokenOf(job), until),
  cleanup: (ctx, job) => releaseClip(ctx.deps.db, job.subject, tokenOf(job)),
  run: async (ctx, job, signal) => {
    const { db, messenger } = ctx.deps;
    const clipId = job.subject;
    const held = holdOutcome(await holdClip(db, clipId, tokenOf(job), later(JOB_LEASE_MS)));
    if (held) return held;
    const row = await getClip(db, clipId);
    const up = await getUpload(db, row.sourceId);
    const run = inflight(ctx, row.sourceId, signal);
    const opts = { signal: run.controller.signal };
    try {
      const redone = await redoStation(ctx.deps, clipId, { ...opts, jobKey: job.idempotencyKey });
      // Cut before anything is saved: if the render fails, the card that is out still matches the brief.
      const brief = await cutRedo(ctx.deps, up, redone.brief, clipId, row.redoCount + 1, opts);
      await storeBrief(ctx.deps, brief);
      await transitionClip(db, clipId, "drafted", { redoNote: null, redoPromptMessageId: null, incrementRedo: true });
      await sendCard(ctx.deps, up.seq, brief, await getClip(db, clipId));
    } catch (err) {
      if (stopping(ctx, signal)) return RELEASE;
      if ((await getClip(db, clipId)).state === "killed") return DONE;
      // Out of budget: the Redo waits for its window instead of failing (red team M3).
      if (isBudgetWait(err)) return budgetWait(ctx, err);
      if (err instanceof BudgetExceeded) await budgetAlert(ctx, err);
      await reopenAfterFailedRedo(db, clipId);
      await messenger.send(`Redo failed for #${up.seq}-${row.n}: ${errorText(err)}. The original card still works.`);
    } finally {
      run.done();
    }
    return DONE;
  },
  // Put the card back, as a failed Redo does. Safe to run twice.
  onDead: async (ctx, job) => {
    try {
      await reopenAfterFailedRedo(ctx.deps.db, job.subject);
    } catch (err) {
      if (!(err instanceof IllegalTransition)) throw err;
    }
    return (await getClip(ctx.deps.db, job.subject)).state === "in_review" ? " The original card still works." : "";
  },
};

/** The recurring lessons job's subject; a /lessons refresh is a one-off job under "refresh". */
const LESSONS_EVERY = "all";
const LESSONS_REFRESH = "refresh";

/**
 * /lessons refresh: a forced run, next in line, for every lane or one. One
 * waiting refresh per lane (or for all) covers any number of taps.
 */
export async function requestLessonsRefresh(db: Db, lane: LaneId | null = null): Promise<void> {
  await ensureJob(
    db,
    {
      kind: "lessons",
      subject: lane ? `${LESSONS_REFRESH}:${lane}` : LESSONS_REFRESH,
      laneId: lane,
      payload: lane ? { forced: true, lane } : { forced: true },
      priority: 1,
      maxAttempts: 1,
    },
    { reuse: ["queued"] },
  );
}

/** "5 reviews", "5 Regen Civics reviews" outside the default lane, "5 reviews and 2 notes", "2 notes". */
function reviewsIn(ctx: Ctx, lane: LaneId, n: number, notes = 0): string {
  const label = lane === ctx.deps.config.defaultLane ? "" : `${laneOf(lane).label} `;
  const parts: string[] = [];
  if (n > 0 || notes === 0) parts.push(`${n} ${label}${n === 1 ? "review" : "reviews"}`);
  if (notes > 0) parts.push(`${notes} ${parts.length ? "" : label}${notes === 1 ? "note" : "notes"}`);
  return parts.join(" and ");
}

/** "/lessons", or "/lessons civics" outside the default lane. */
const lessonsCommand = (ctx: Ctx, lane: LaneId): string =>
  lane === ctx.deps.config.defaultLane ? "/lessons" : `/lessons ${laneOf(lane).tags[0] ?? lane}`;

/**
 * Folds Rye's waiting reviews into the lessons: one capped run per lane
 * that is due, each on that lane's reviews and lessons only, one job at a
 * time (both kinds of lessons job share the kind, so its concurrency of 1
 * keeps them apart). A refresh can name one lane. Rye hears only when a
 * lesson changed, or the answer to a /lessons refresh. One lane's broken run
 * doesn't hold back the others; a failed run tells Rye and waits hours
 * before the next try, so a broken run can't spend the day's Claude budget.
 */
export const lessonsSpec: JobSpec = {
  kind: "lessons",
  schedule: (ctx) => ensureJob(ctx.deps.db, { kind: "lessons", subject: LESSONS_EVERY }),
  run: async (ctx, job, signal) => {
    const forced = job.payload.forced === true;
    // A merged lane's name in an older job (seeds) means the lane it joined.
    const only = typeof job.payload.lane === "string" ? resolveLane(job.payload.lane) : null;
    const next = (ms: number, worked: boolean): Outcome => (forced ? { done: true, worked } : { rerun: later(ms), worked });
    const { messenger } = ctx.deps;
    const run = inflight(ctx, LESSONS, signal);
    try {
      const results: LearnResult[] = [];
      let failure: unknown = null;
      for (const lane of only ? [only] : LANE_IDS) {
        try {
          const result = await learn(ctx.deps, { lane, forced, signal: run.controller.signal, jobKey: job.idempotencyKey });
          if (result) results.push(result);
        } catch (err) {
          failure ??= err;
          if (err instanceof BudgetExceeded || stopping(ctx, signal)) break;
        }
      }
      for (const result of results.filter((r) => r.changed > 0)) {
        const summary = result.summary ? `: ${result.summary}` : ".";
        await messenger.send(
          `Learned from ${reviewsIn(ctx, result.lane, result.reviews, result.notes)}${summary}\n${lessonsCommand(ctx, result.lane)} shows them all.`,
        );
      }
      if (failure) throw failure;
      if (forced && !results.some((r) => r.changed > 0)) await messenger.send("Nothing new to learn.");
      return next(ctx.lessons.everyMs, results.length > 0 || forced);
    } catch (err) {
      // Stopped for a deploy: the reviews wait for the next process.
      if (stopping(ctx, signal)) return RELEASE;
      // Rye asked, so Rye always hears back; otherwise the usual alerts, muted as usual.
      const tell = (key: string, text: string, muteMs?: number) => (forced ? messenger.send(text) : ctx.alerter.alert(key, text, muteMs));
      if (err instanceof BudgetExceeded) {
        await tell(err.alertKey, err.message, 24 * 60 * MINUTE);
        return next(15 * MINUTE, true);
      }
      await tell(
        "lessons",
        `Lessons run failed: ${errorText(err)}. It tries again in ${LESSONS_RETRY_HOURS} hours, or now with /lessons refresh.`,
      );
      return next(LESSONS_RETRY_HOURS * 60 * MINUTE, true);
    } finally {
      run.done();
    }
  },
};

/** The recurring sorter's subject; /feedback asks for a one-off run under "now". */
const SORT_EVERY = "all";
const SORT_NOW = "now";
/** The sorter's key in ctx.inflight, so shutdown can stop it. */
const SORTING = "sort";
/** After a failed sorter run, the next one waits this long, and so does every new note. */
const SORT_RETRY_MINUTES = 60;
/** app_state: until when the sorter is paused after a failure (ISO time). Gone once a run works. */
export const SORT_PAUSE_KEY = "sort:paused_until";

/** The end of the sorter's wait after a failure, or null when it isn't paused. */
async function sortPausedUntil(db: Db, now = new Date()): Promise<Date | null> {
  const until = await getState(db, SORT_PAUSE_KEY);
  const at = until ? new Date(until) : null;
  return at && at.getTime() > now.getTime() ? at : null;
}

/**
 * /feedback: sort the new note now, next in line. One waiting request covers
 * any number of notes. False, and no run, while the sorter waits after a
 * failure: the note is saved and sorted on the next try, so a broken sorter
 * fails and alerts once, not once per note.
 */
export async function requestSort(db: Db): Promise<boolean> {
  if (await sortPausedUntil(db)) return false;
  await ensureJob(db, { kind: "sort", subject: SORT_NOW, payload: { now: true }, priority: 1, maxAttempts: 1 }, { reuse: ["queued"] });
  return true;
}

/**
 * Sorts Rye's unsorted notes (stations/05-review/sort.ts): one capped run per
 * lane with notes waiting, then the one-line confirmation for each note Rye
 * asked to hear back about. It looks as often as the lessons job, and at once
 * after /feedback. A failed run tells Rye (muted as usual) and waits an hour,
 * so a broken run can't spend the day's budget; the notes stay unsorted.
 */
export const sortSpec: JobSpec = {
  kind: "sort",
  schedule: (ctx) => ensureJob(ctx.deps.db, { kind: "sort", subject: SORT_EVERY }),
  run: async (ctx, job, signal) => {
    const oneOff = job.payload.now === true;
    const next = (ms: number, worked: boolean): Outcome => (oneOff ? { done: true, worked } : { rerun: later(ms), worked });
    // Paused after a failure: this job waits out the pause too, so no second run pays or alerts.
    const pausedUntil = await getState(ctx.deps.db, SORT_PAUSE_KEY);
    const waitMs = pausedUntil ? new Date(pausedUntil).getTime() - Date.now() : 0;
    if (waitMs > 0) return next(waitMs, false);
    const pause = async (ms: number) => setState(ctx.deps.db, SORT_PAUSE_KEY, new Date(Date.now() + ms).toISOString());
    const run = inflight(ctx, SORTING, signal);
    try {
      let worked = false;
      let failure: unknown = null;
      for (const lane of await unsortedLanes(ctx.deps.db)) {
        try {
          const result = await sortFeedback(ctx.deps, { lane, signal: run.controller.signal, jobKey: job.idempotencyKey });
          if (!result) continue;
          worked = true;
          for (const e of result.confirm) await ctx.deps.messenger.send(heardLine(e, ctx.deps.config.defaultLane));
        } catch (err) {
          failure ??= err;
          if (err instanceof BudgetExceeded || stopping(ctx, signal)) break;
        }
      }
      if (failure) throw failure;
      // A run that works lifts an old pause.
      if (pausedUntil) await deleteState(ctx.deps.db, SORT_PAUSE_KEY);
      return next(ctx.lessons.everyMs, worked);
    } catch (err) {
      if (stopping(ctx, signal)) return RELEASE;
      if (err instanceof BudgetExceeded) {
        await pause(15 * MINUTE);
        await budgetAlert(ctx, err);
        return next(15 * MINUTE, true);
      }
      await pause(SORT_RETRY_MINUTES * MINUTE);
      await ctx.alerter.alert(
        "sort",
        `Sorting your notes failed: ${errorText(err)}. They are saved and get sorted on the next try, in ${SORT_RETRY_MINUTES} minutes.`,
      );
      return next(SORT_RETRY_MINUTES * MINUTE, true);
    } finally {
      run.done();
    }
  },
};

/** Every kind, in pipeline order: one tick() moves an upload as far as it can go. Notes are sorted before the lessons stage reads them. */
export const SPECS: readonly JobSpec[] = [
  captureSpec,
  transcribeSpec,
  // M1 1.2: orders. The order driver right after transcription, so an order moves on in the same tick.
  orderAdvanceSpec,
  orderPlanSpec,
  orderReplanSpec,
  pieceAdvanceSpec,
  // M1 1.4: mining, the Director and its revise, right after the piece driver that makes them.
  mineSpec,
  directSpec,
  directReviseSpec,
  storyBrainSpec,
  cutSpec,
  redoSpec,
  sortSpec,
  lessonsSpec,
  providerPollSpec,
  trialSpec,
  // M1 1.1: drop
  multipartSweepSpec,
  // M1 1.3: normalize, sync and enhance (the order flow enqueues them).
  ...MEDIA_SPECS,
  // M1 1.7: review
  reviewPingSpec,
  noteTranscribeSpec,
  // M1 1.5: render (the order flow's render steps enqueue render_piece).
  ...RENDER_SPECS,
  // M1 1.8: QC and the vision critic
  ...QC_SPECS,
  // M1 1.6b: package (the package step enqueues package and cover; the room's zip route package_zip).
  ...PACKAGE_SPECS,
  // C1: the nightly MySQL backup and /backup.
  dbBackupSpec,
  // Upgrades v2 item 6: music beds (a #bed file to R2, its measure, the Eleven Music fallback).
  ...BED_SPECS,
  // Upgrades v2 item 9: the weekly numbers digest and /numbers.
  numbersDigestSpec,
  // The Resolve room: bundles, and finished cuts coming back with #final.
  ...RESOLVE_SPECS,
  // The Blender station: a take's scene and preview still, and its clip.
  ...BLENDER_SPECS,
];
const SPEC_OF = new Map<string, JobSpec>(SPECS.map((s) => [s.kind, s]));

/** The specs a role runs (shared/jobs.ts ROLE_OF_KIND), in pipeline order. It makes and claims only these kinds. */
export function specsOf(role: Role): JobSpec[] {
  const kinds = new Set(kindsOf(role));
  return SPECS.filter((s) => kinds.has(s.kind));
}

async function settle(db: Db, job: Job, outcome: Outcome): Promise<boolean> {
  if ("release" in outcome) {
    await release(db, job);
    return true;
  }
  if ("defer" in outcome) {
    await defer(db, job, outcome.defer);
    return true;
  }
  if ("waitForChildren" in outcome) {
    await waitForChildren(db, job);
    return true;
  }
  if ("rerun" in outcome) {
    await rerun(db, job, outcome.rerun);
    return outcome.worked;
  }
  await complete(db, job);
  return outcome.worked ?? true;
}

/** Keeps the lease while the job runs. If another worker has it now, this run stops. */
function keepAlive(ctx: Ctx, spec: JobSpec, job: Job, lost: AbortController): NodeJS.Timeout {
  const timer = setInterval(() => {
    const until = later(JOB_LEASE_MS);
    void heartbeat(ctx.deps.db, job, JOB_LEASE_MS)
      .then(async (ok) => {
        if (!ok) {
          clearInterval(timer);
          console.error(`Lost the lease on ${job.kind} job ${job.id} (${job.subject}); stopping this run.`);
          lost.abort();
          return;
        }
        await spec.heartbeat?.(ctx, job, until);
      })
      .catch((err) => console.error(`Heartbeat failed for ${job.kind} job ${job.id}:`, err));
  }, HEARTBEAT_MS);
  timer.unref();
  return timer;
}

/** This attempt is the job's last: its failure makes it dead, with no retry that could pay again. */
export async function lastAttempt(db: Db, jobId: string): Promise<void> {
  await db.update(jobs).set({ attempts: sql`${jobs.maxAttempts}` }).where(eq(jobs.id, jobId));
}

/** Schedules, claims and runs one job of this kind. True if it did work. */
export async function runOne(ctx: Ctx, spec: JobSpec): Promise<boolean> {
  if (ctx.shuttingDown) return false;
  const { db } = ctx.deps;
  await spec.schedule(ctx);
  // H7: a heavy kind takes one of this process's media slots before it claims, so a full process leaves the job queued.
  const heavy = HEAVY_KINDS.has(spec.kind);
  const slot = heavy ? mediaSlots.tryAcquire(spec.kind) : null;
  if (heavy && !slot) return false;
  let job: Job | null;
  try {
    job = await claim(db, { kinds: [spec.kind], leaseMs: JOB_LEASE_MS });
  } catch (err) {
    slot?.();
    throw err;
  }
  if (!job) {
    slot?.();
    return false;
  }
  try {
    return await runClaimed(ctx, spec, job);
  } finally {
    slot?.();
  }
}

/** Runs a claimed job to its outcome: heartbeats, settles, hands back on shutdown. */
async function runClaimed(ctx: Ctx, spec: JobSpec, job: Job): Promise<boolean> {
  const { db } = ctx.deps;
  // H7: a run a restart cut short, picked up again; the restart line counts these.
  if (job.interruptedAt && ctx.restart && !ctx.restart.told) ctx.restart.picked++;
  const lost = new AbortController();
  ctx.running.set(job.id, { job, release: async () => (await release(db, job), await spec.cleanup?.(ctx, job)) });
  // M11: every kind's run, renders and the order flow included, so shutdown stops it
  // once the drain window is up (the run hands its job back; the attempt doesn't count).
  const flight = `job:${job.id}`;
  ctx.inflight.set(flight, lost);
  const timer = keepAlive(ctx, spec, job, lost);
  try {
    let outcome: Outcome;
    try {
      outcome = await spec.run(ctx, job, lost.signal);
    } catch (err) {
      if (ctx.shuttingDown) {
        await release(db, job);
      } else if (isBudgetWait(err)) {
        // Refused for money (red team M3): the job waits for its window and the attempt doesn't count.
        await settle(db, job, await budgetWait(ctx, err));
      } else {
        // A Claude run that ran out of turns or budget (or anything marked no-retry) would only pay again for the same end.
        if (isNoRetry(err)) await lastAttempt(db, job.id);
        const result = await fail(db, job, errorText(err));
        // An error that escaped its stage is a bug or an outage, worth a record.
        report.error(err, { kind: job.kind, jobId: job.id, attempt: job.attempts });
        console.error(`${job.kind} job ${job.id} (${job.subject}) attempt ${job.attempts} failed, now ${result}:`, err);
        // Handle it now, before this loop's next pass schedules anything: the
        // scheduler leaves the subject alone until Rye has been told.
        if (result === "dead") await tellDeadById(ctx, job.id);
      }
      return true;
    }
    return await settle(db, job, outcome);
  } finally {
    clearInterval(timer);
    if (ctx.inflight.get(flight) === lost) ctx.inflight.delete(flight);
    ctx.running.delete(job.id);
    await spec.cleanup?.(ctx, job);
  }
}

/**
 * LOW: an error as it may go to Telegram: every link (a presigned R2 URL, a
 * provider's) becomes "[link]", a bare query string goes, and any secret in
 * this environment is filtered, as Sentry's events are.
 */
export function withoutLinks(text: string): string {
  const noLinks = text.replace(/\b(?:https?|wss?|s3|mysql):\/\/[^\s"'<>)]+/gi, "[link]").replace(/\?[^\s"'?]*(?:X-Amz-|Signature=|token=|key=)[^\s"']*/gi, "");
  return scrubText(noLinks, secretsIn(process.env));
}

/** The technical line for one dead job (kind, subject, the last error), for the log. Rye gets deadAlertLine. */
export function deadLine(job: Job): string {
  // H6: R2's NoSuchKey in plain words: a stored file it needed is gone.
  const raw = job.lastError ?? "no error recorded";
  const error = (mentionsNoSuchKey(raw) ? NO_SUCH_KEY_PLAIN : withoutLinks(raw)).replace(/\s+/g, " ").slice(0, 200);
  const tries = `${job.attempts} ${job.attempts === 1 ? "try" : "tries"}`;
  return `Dead job: ${job.kind} on ${job.subject} after ${tries}: ${error.replace(/\.$/, "")}.`;
}

/**
 * QA M8: a dead job in an order waits this long before Rye hears, so the
 * same failure on its siblings (one per variant) arrives as one line.
 */
export const DEAD_GROUP_WAIT_MS = 60_000;

/**
 * A dead job's first step, done once: its consequences (onDead: fail the
 * upload, put the card back), whose words for the alert are saved on the job.
 * Sentry and the log get the technical record here.
 */
async function deadConsequences(ctx: Ctx, job: Job): Promise<void> {
  const { db } = ctx.deps;
  if (job.deadNote === null) {
    let note = "";
    try {
      note = (await SPEC_OF.get(job.kind)?.onDead?.(ctx, job)) ?? "";
    } catch (err) {
      // Rye still hears about the job; the line says the cleanup didn't happen.
      console.error(`The dead ${job.kind} job ${job.id} couldn't be cleaned up:`, err);
      note = ` Cleaning up after it failed too: ${errorText(err).slice(0, 120)}`;
    }
    // Only the first save counts, so Sentry hears of each dead job once, whichever process saw it.
    if (await setDeadNote(db, job.id, note)) {
      report.deadJob(job);
      console.error(deadLine(job));
    }
  }
}

async function tellDeadById(ctx: Ctx, id: string): Promise<void> {
  const job = await getJob(ctx.deps.db, id);
  // Housekeeping tries again if this throws.
  if (job?.status === "dead") await alertDead(ctx).catch((err) => console.error(`Dead job ${id}:`, err));
}

/**
 * Tells Rye about every dead job he hasn't heard about, in his words
 * (app/dead-alerts.ts): one line per order, kind and reason, so a failure
 * on five variants is one message. A job in an order waits DEAD_GROUP_WAIT_MS
 * for its siblings first. Each alert is claimed before it is sent, and handed
 * back if the send fails, so the next pass sends it with the saved words.
 * Returns the messages sent.
 */
export async function alertDead(ctx: Ctx, now = Date.now()): Promise<number> {
  const { db, messenger } = ctx.deps;
  const due = await deadToAlert(db, 50);
  for (const job of due) await deadConsequences(ctx, job);
  const groups = new Map<string, { kind: JobKind; reason: string; places: Place[]; notes: string[]; ids: string[] }>();
  for (const stale of due) {
    const job = (await getJob(db, stale.id)) ?? stale;
    const place = await placeOf(db, job);
    if (place.orderId && job.finishedAt && now - job.finishedAt.getTime() < DEAD_GROUP_WAIT_MS) continue;
    const reason = plainReason(job.lastError, withoutLinks);
    const key = `${place.orderId ?? `${job.subject}:${job.id}`}|${job.kind}|${reason}`;
    const g = groups.get(key) ?? { kind: job.kind as JobKind, reason, places: [], notes: [], ids: [] };
    g.places.push(place);
    g.notes.push(job.deadNote ?? "");
    g.ids.push(job.id);
    groups.set(key, g);
  }
  let sent = 0;
  for (const g of groups.values()) {
    const claimed: string[] = [];
    for (const id of g.ids) if (await claimDeadAlert(db, id)) claimed.push(id);
    if (!claimed.length) continue;
    const line = deadAlertLine({ kind: g.kind, reason: g.reason, places: g.places, note: g.notes.find((n) => n.trim()) ?? "", count: claimed.length });
    try {
      await messenger.send(line);
      sent++;
    } catch (err) {
      for (const id of claimed) await unclaimDeadAlert(db, id);
      console.error(`Couldn't send the dead-job alert for ${claimed.join(", ")}:`, err);
    }
  }
  return sent;
}

/**
 * Reclaims jobs whose worker died, and handles and reports the ones that
 * died with it. Then the budget warnings: a lane at 80% hears once a month.
 */
export async function housekeeping(ctx: Ctx): Promise<void> {
  await reclaimExpired(ctx.deps.db);
  // M10: Rye's messages Telegram refused, sent again once due.
  await flushOutbox(ctx.deps.db, ctx.deps.messenger).catch((err) => console.error("The outbox couldn't be sent:", err));
  await tellRestart(ctx);
  // QA M12: an order's milestones, edited into its ack, on the roles that drive orders.
  if (hasRole(ctx.deps.config.role, "worker")) {
    await tellOrderProgress(ctx).catch((err) => console.error("Order progress failed:", err));
  }
  await alertDead(ctx);
  await warnBudgets(ctx);
}

/**
 * H7: how long after boot a process counts the runs it picks up again: a
 * crashed process's leases run out within JOB_LEASE_MS, so this covers them.
 */
export const RESTART_WINDOW_MS = JOB_LEASE_MS + 2 * MINUTE;

/** After a restart, one line once the window closes: how many cut-short runs this process picked up again. */
export async function tellRestart(ctx: Ctx, now = Date.now()): Promise<void> {
  const r = ctx.restart;
  if (!r || r.told || now - r.bootAt < RESTART_WINDOW_MS) return;
  r.told = true;
  if (r.picked === 0) return;
  const as = ctx.deps.config.role === "all" ? "" : ` (${ctx.deps.config.role})`;
  await ctx.deps.messenger
    .send(`Restarted${as}; ${plural(r.picked, "job")} picked up again.`)
    .catch((err) => console.error("Couldn't send the restart line:", err));
}

/** One pass over every kind this process's role runs (every kind for `all`). True if any did work. */
export async function tick(ctx: Ctx): Promise<boolean> {
  await housekeeping(ctx);
  let worked = false;
  for (const spec of specsOf(ctx.deps.config.role)) worked = (await runOne(ctx, spec)) || worked;
  return worked;
}

/** On shutdown: hands every job this process still holds to the next process. */
export async function releaseClaims(ctx: Ctx): Promise<void> {
  for (const { release: hand } of ctx.running.values()) await hand();
}
