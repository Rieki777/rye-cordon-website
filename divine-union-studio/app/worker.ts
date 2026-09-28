// Stage runners. Each claims one row with a lease, runs its station, and
// fails loudly to Telegram on any error.
import { DailyBudgetExceeded } from "../shared/budget.ts";
import { emergencyNote } from "../shared/kayfabe.ts";
import { errorText, failLoudly } from "../shared/notify.ts";
import { claimRedoClip, claimUpload, deferUpload, releaseClip, releaseUpload } from "../shared/queue.ts";
import { clipsOf, getBrief, getClip, getUpload } from "../shared/repo.ts";
import { transitionClip, transitionUpload, type Stage, type UploadStatus } from "../shared/status.ts";
import { captureStation } from "../stations/01-capture/capture.ts";
import { transcribeStation } from "../stations/02-transcribe/station.ts";
import { redoStation } from "../stations/03-story-brain/redo.ts";
import { storeBrief, storyBrainStation, type StoryBrainResult } from "../stations/03-story-brain/station.ts";
import { cutRedo, cutStation } from "../stations/04-cut/station.ts";
import { learn } from "../stations/05-review/learn.ts";
import { sendCard, sendCards } from "../stations/05-review/review.ts";
import type { Ctx } from "./context.ts";

const MINUTE = 60_000;
/** How often the live loop looks for reviews to learn from. */
export const LESSONS_CHECK_MS = MINUTE;
/** After a failed lessons run, the next one waits this long, unless Rye asks with /lessons refresh. */
const LESSONS_RETRY_HOURS = 6;
/** The lessons run's key in ctx.inflight, so shutdown can stop it. */
const LESSONS = "lessons";
// How long a claim lasts. Shutdown hands claims back, so a lease only runs
// out after a crash. Each is longer than its stage's slowest normal run.
const LEASE_MS: Record<Stage | "redo", number> = {
  // Big-file mode: Telegram's server fetches up to 2 GB (getFile allows 25 minutes), then it streams to R2.
  capture: 30 * MINUTE,
  transcribe: 30 * MINUTE,
  // Two attempts, each capped at AGENT_TIMEOUT_MS (15 minutes).
  story_brain: 35 * MINUTE,
  // One download of the source, then every clip and the long-form rendered and uploaded.
  cut: 60 * MINUTE,
  // A story-brain run on one clip, then that clip cut again from the source.
  redo: 45 * MINUTE,
};

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? "" : "s"}`;

async function runUploadStage(
  ctx: Ctx,
  from: UploadStatus,
  stage: Stage,
  run: (sourceId: string) => Promise<void>,
): Promise<boolean> {
  const { db } = ctx.deps;
  const sourceId = await claimUpload(db, from, LEASE_MS[stage]);
  if (!sourceId) return false;
  ctx.claimed.uploads.add(sourceId);
  try {
    await run(sourceId);
  } catch (err) {
    if (ctx.shuttingDown) {
      // Stopped for a deploy. The next process picks it up at once.
      await releaseUpload(db, sourceId);
    } else if (err instanceof DailyBudgetExceeded) {
      await deferUpload(db, sourceId, 15 * MINUTE);
      await ctx.alerter.alert(`daily-budget:${new Date().toDateString()}`, err.message, 24 * 60 * MINUTE);
    } else if (!(await failLoudly(ctx.deps, sourceId, stage, err))) {
      await laterStepFailed(ctx, sourceId, err);
    }
  } finally {
    ctx.claimed.uploads.delete(sourceId);
  }
  return true;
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

export const runCapture = (ctx: Ctx) =>
  runUploadStage(ctx, "receiving", "capture", (id) => captureStation(ctx.deps, id));

export const runTranscribe = (ctx: Ctx) =>
  runUploadStage(ctx, "received", "transcribe", async (id) => {
    const transcript = await transcribeStation(ctx.deps, id);
    // docs/kayfabe.md: an emergency goes to Rye at once, before any brief.
    const emergency = emergencyNote(transcript);
    if (emergency) {
      const up = await getUpload(ctx.deps.db, id);
      await ctx.deps.messenger.send(`Emergency flag in #${up.seq}: ${emergency}. Look at this one yourself.`);
    }
  });

export const runStoryBrain = (ctx: Ctx) =>
  runUploadStage(ctx, "transcribed", "story_brain", async (id) => {
    const controller = new AbortController();
    ctx.inflight.set(id, controller);
    try {
      const result = await storyBrainStation(ctx.deps, id, { signal: controller.signal });
      await afterBrief(ctx, id, result);
    } finally {
      ctx.inflight.delete(id);
    }
  });

export const runCut = (ctx: Ctx) =>
  runUploadStage(ctx, "briefed", "cut", async (id) => {
    const controller = new AbortController();
    ctx.inflight.set(id, controller);
    try {
      await cutStation(ctx.deps, id, { signal: controller.signal });
      await afterCut(ctx, id);
    } finally {
      ctx.inflight.delete(id);
    }
  });

export async function runRedo(ctx: Ctx): Promise<boolean> {
  const { db, messenger } = ctx.deps;
  const clipId = await claimRedoClip(db, LEASE_MS.redo);
  if (!clipId) return false;
  ctx.claimed.clips.add(clipId);
  const row = await getClip(db, clipId);
  const up = await getUpload(db, row.sourceId);
  const controller = new AbortController();
  ctx.inflight.set(row.sourceId, controller);
  try {
    const redone = await redoStation(ctx.deps, clipId, { signal: controller.signal });
    // Cut before anything is saved: if the render fails, the card that is out still matches the brief.
    const brief = await cutRedo(ctx.deps, up, redone.brief, clipId, row.redoCount + 1, { signal: controller.signal });
    await storeBrief(ctx.deps, brief);
    await transitionClip(db, clipId, "drafted", { redoNote: null, redoPromptMessageId: null, incrementRedo: true });
    await sendCard(ctx.deps, up.seq, brief, await getClip(db, clipId));
  } catch (err) {
    if (ctx.shuttingDown) {
      await releaseClip(db, clipId);
      return true;
    }
    if ((await getClip(db, clipId)).state === "killed") return true;
    if (err instanceof DailyBudgetExceeded) {
      await ctx.alerter.alert(`daily-budget:${new Date().toDateString()}`, err.message, 24 * 60 * MINUTE);
    }
    await transitionClip(db, clipId, "in_review", { redoNote: null, redoPromptMessageId: null });
    await messenger.send(`Redo failed for #${up.seq}-${row.n}: ${errorText(err)}. The original card still works.`);
  } finally {
    ctx.inflight.delete(row.sourceId);
    ctx.claimed.clips.delete(clipId);
  }
  return true;
}

/**
 * Folds Rye's waiting reviews into the lessons, one run at a time. Rye hears
 * only when a lesson changed, or the answer to a /lessons refresh. A failed
 * run tells Rye and waits hours before the next try, so a broken run can't
 * spend the day's Claude budget.
 */
export async function runLessons(ctx: Ctx): Promise<boolean> {
  const state = ctx.lessons;
  if (state.running || (!state.forced && Date.now() < state.nextCheck)) return false;
  const forced = state.forced;
  state.forced = false;
  state.running = true;
  state.nextCheck = Date.now() + state.everyMs;
  const { messenger } = ctx.deps;
  const controller = new AbortController();
  ctx.inflight.set(LESSONS, controller);
  try {
    const result = await learn(ctx.deps, { forced, signal: controller.signal });
    if (result && result.changed > 0) {
      const summary = result.summary ? `: ${result.summary}` : ".";
      await messenger.send(`Learned from ${plural(result.reviews, "review")}${summary}\n/lessons shows them all.`);
    } else if (forced) {
      await messenger.send("Nothing new to learn.");
    }
    return result !== null || forced;
  } catch (err) {
    // Stopped for a deploy: the reviews wait for the next process.
    if (ctx.shuttingDown) return true;
    // Rye asked, so Rye always hears back; otherwise the usual alerts, muted as usual.
    const tell = (key: string, text: string, muteMs?: number) => (forced ? messenger.send(text) : ctx.alerter.alert(key, text, muteMs));
    if (err instanceof DailyBudgetExceeded) {
      state.nextCheck = Date.now() + 15 * MINUTE;
      await tell(`daily-budget:${new Date().toDateString()}`, err.message, 24 * 60 * MINUTE);
    } else {
      state.nextCheck = Date.now() + LESSONS_RETRY_HOURS * 60 * MINUTE;
      await tell(
        "lessons",
        `Lessons run failed: ${errorText(err)}. It tries again in ${LESSONS_RETRY_HOURS} hours, or now with /lessons refresh.`,
      );
    }
    return true;
  } finally {
    ctx.inflight.delete(LESSONS);
    state.running = false;
  }
}

export const STAGES = [runCapture, runTranscribe, runStoryBrain, runCut, runRedo, runLessons] as const;

/** One pass over every stage. True if any stage did work. */
export async function tick(ctx: Ctx): Promise<boolean> {
  let worked = false;
  for (const stage of STAGES) worked = (await stage(ctx)) || worked;
  return worked;
}

/** On shutdown: hands every row this process still holds to the next process. */
export async function releaseClaims(ctx: Ctx): Promise<void> {
  for (const id of ctx.claimed.uploads) await releaseUpload(ctx.deps.db, id);
  for (const id of ctx.claimed.clips) await releaseClip(ctx.deps.db, id);
}
