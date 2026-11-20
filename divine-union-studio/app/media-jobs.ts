// The job specs of WP 1.3 (normalize, sync and enhance). They schedule
// nothing on their own: 1.2's order flow enqueues them through the step
// definitions (stations/09-normalize/steps.ts, stations/13-enhance/steps.ts),
// so merging them changes nothing in today's pipeline. Each run is a thin
// call into its station. Render runs everything that decodes or encodes
// media; the worker runs the paid voice tiers and the per-order parent.
import { BudgetExceeded } from "../shared/budget.ts";
import { enqueue, type Job, type JobKind } from "../shared/jobs.ts";
import { isLaneId, type LaneId } from "../shared/lanes.ts";
import { errorText } from "../shared/notify.ts";
import { analyzeSource } from "../stations/09-normalize/analyze.ts";
import { makeMezz } from "../stations/09-normalize/mezz.ts";
import { normalizeSource } from "../stations/09-normalize/normalize.ts";
import { colorFitKey } from "../stations/09-normalize/steps.ts";
import { syncOrder } from "../stations/09-normalize/sync-order.ts";
import { MediaTools } from "../stations/09-normalize/tools.ts";
import { colorFitOrder, enhancePictureWindow, enhanceVoiceRemoteWindow, enhanceVoiceWindow, finishOrder, settleFromSaved } from "../stations/13-enhance/station.ts";
import { isMediaTimeout } from "../stations/09-normalize/sdr.ts";
import { UnreadableSource } from "../stations/09-normalize/normalize.ts";
import { deepFilterFrom } from "../stations/13-enhance/voice.ts";
import { getWindow, updateWindow } from "../stations/13-enhance/windows.ts";
import type { Ctx } from "./context.ts";
import type { JobSpec, Outcome } from "./worker.ts";

const DONE: Outcome = { done: true };
let defaultTools: MediaTools | null = null;

export const mediaTools = (ctx: Ctx): MediaTools => ctx.deps.media ?? (defaultTools ??= new MediaTools());
const deepFilter = (ctx: Ctx) => ctx.deps.deepFilter ?? deepFilterFrom();
const laneOf = (job: Job): LaneId => (job.laneId && isLaneId(job.laneId) ? job.laneId : "divine-union");
const orderOf = (job: Job): string => String((job.payload as { orderId?: string }).orderId ?? "");
const stopping = (ctx: Ctx, signal: AbortSignal) => ctx.shuttingDown || signal.aborted;

/**
 * A spec whose jobs the order flow makes. Shutdown hands the job back. A run
 * past its time limit (sized to the work, stations/09-normalize/sdr.ts) would
 * only time out again, so it is not retried: onTimeout settles it (a window
 * fails to the raw source) and Rye hears once.
 */
function spec(
  kind: JobKind,
  run: (ctx: Ctx, job: Job, signal: AbortSignal) => Promise<Outcome>,
  onDead?: JobSpec["onDead"],
  onTimeout?: (ctx: Ctx, job: Job, err: Error) => Promise<void>,
): JobSpec {
  return {
    kind,
    schedule: async () => 0,
    run: async (ctx, job, signal) => {
      try {
        return await run(ctx, job, signal);
      } catch (err) {
        if (stopping(ctx, signal)) return { release: true };
        // M12: a source ffprobe read and refused fails the same way every time: no retry, Rye hears once.
        if (err instanceof UnreadableSource) {
          await onTimeout?.(ctx, job, err);
          await ctx.alerter.alert(`unreadable:${job.subject}`, `${err.message} The ${kind} step skips it, not retried; the rest of the order goes on.`);
          return DONE;
        }
        if (isMediaTimeout(err)) {
          await onTimeout?.(ctx, job, err as Error);
          await ctx.alerter.alert(`media-timeout:${kind}:${job.subject}`, `${kind} on ${job.subject} ran past its time limit and was stopped, not retried. ${errorText(err).slice(0, 200)}`);
          return DONE;
        }
        throw err;
      }
    },
    ...(onDead ? { onDead } : {}),
  };
}

/** A window that timed out fails to the raw source, with the reason. */
const windowTimedOut = async (ctx: Ctx, job: Job, err: Error) => {
  const w = await getWindow(ctx.deps.db, job.subject).catch(() => null);
  if (w?.status === "queued") await updateWindow(ctx.deps.db, w.id, { status: "failed", flags: [...(w.flags ?? []), "timeout"], lastError: errorText(err).slice(0, 2000) });
};

/** A window whose job died is failed, so the piece's enhance step can finish and render uses the raw source there. */
const failWindow: JobSpec["onDead"] = async (ctx, job) => {
  const w = await getWindow(ctx.deps.db, job.subject).catch(() => null);
  if (!w || w.status !== "queued") return "";
  await updateWindow(ctx.deps.db, w.id, { status: "failed", lastError: job.lastError ?? "the job died" });
  return " The window uses the raw source.";
};

export const normalizeSpec = spec("normalize", async (ctx, job, signal) => {
  // QA M9: two normalize loops (shared/config.ts DEFAULT_CONCURRENCY). Each holds one of MEDIA_SLOTS
  // (shared/media-slots.ts): normalize is a heavy kind, so its loop takes the slot before it claims.
  // No withMediaSlot here: a second slot inside the job could leave two jobs each waiting on the other's.
  await normalizeSource({ db: ctx.deps.db, blobs: ctx.deps.blobs, tools: mediaTools(ctx) }, job.subject, { orderId: orderOf(job) || null, signal });
  return DONE;
});

export const analyzeSpec = spec("analyze", async (ctx, job, signal) => {
  await analyzeSource({ db: ctx.deps.db, blobs: ctx.deps.blobs, tools: mediaTools(ctx) }, job.subject, { signal });
  return DONE;
});

export const syncSpec = spec("sync", async (ctx, job, signal) => {
  const ids = ((job.payload as { sourceIds?: string[] }).sourceIds ?? []).map(String);
  const { groups, pairs } = await syncOrder({ db: ctx.deps.db, blobs: ctx.deps.blobs, tools: mediaTools(ctx) }, job.subject, ids, signal);
  if (groups.length) await enqueue(ctx.deps.db, { kind: "color_fit", subject: job.subject, idempotencyKey: await colorFitKey(ctx.deps.db, job.subject), laneId: job.laneId, payload: { orderId: job.subject } });
  const weak = pairs.filter((p) => p.byTime && !p.synced).length;
  if (weak) await ctx.alerter.alert(`sync-weak:${job.subject}`, `Order ${job.subject}: ${weak} pair${weak === 1 ? "" : "s"} of angles not synced. They stay separate.`);
  return DONE;
});

export const colorFitSpec = spec("color_fit", async (ctx, job, signal) => {
  await colorFitOrder({ db: ctx.deps.db, blobs: ctx.deps.blobs, tools: mediaTools(ctx) }, job.subject, signal);
  return DONE;
});

export const enhancePictureSpec = spec(
  "enhance_picture",
  async (ctx, job, signal) => {
    await enhancePictureWindow({ db: ctx.deps.db, blobs: ctx.deps.blobs, tools: mediaTools(ctx) }, job.subject, signal);
    return DONE;
  },
  failWindow,
  windowTimedOut,
);

export const enhanceVoiceSpec = spec(
  "enhance_voice",
  async (ctx, job, signal) => {
    await enhanceVoiceWindow({ db: ctx.deps.db, blobs: ctx.deps.blobs, tools: mediaTools(ctx), deepFilter: deepFilter(ctx) }, job.subject, {
      lane: laneOf(job),
      parentJobId: job.parentId,
      signal,
    });
    return DONE;
  },
  failWindow,
  windowTimedOut,
);

export const enhanceVoiceRemoteSpec = spec(
  "enhance_voice_remote",
  async (ctx, job, signal) => {
    try {
      await enhanceVoiceRemoteWindow({ db: ctx.deps.db, blobs: ctx.deps.blobs, tools: mediaTools(ctx), providers: ctx.deps.providers }, job.subject, {
        lane: laneOf(job),
        job,
        signal,
      });
    } catch (err) {
      if (!(err instanceof BudgetExceeded)) throw err;
      // Out of budget: the window settles on the best take already paid for and scored, else tier A.
      await settleFromSaved(ctx.deps.db, job.subject, "budget_stop");
      await ctx.alerter.alert(err.alertKey, err.message, 24 * 3_600_000);
    }
    return DONE;
  },
  // A dead remote job never fails the window: it already has tier A, and maybe a paid take.
  async (ctx, job) => ((await settleFromSaved(ctx.deps.db, job.subject, "remote_job_died")) ? " The window kept the best take it already had." : ""),
);

export const mezzSpec = spec("mezz", async (ctx, job, signal) => {
  await makeMezz({ db: ctx.deps.db, blobs: ctx.deps.blobs, tools: mediaTools(ctx) }, job.subject, signal);
  return DONE;
});

/** The parent, after every window's jobs ended: fails loudly on the ones that failed. */
export const enhanceOrderSpec = spec("enhance_order", async (ctx, job) => {
  const { failed } = await finishOrder(ctx.deps.db, job.subject);
  if (failed.length) {
    const why = failed.slice(0, 3).map((w) => `${w.kind} ${w.inSec.toFixed(1)}-${w.outSec.toFixed(1)} s: ${errorText(w.lastError ?? "failed").slice(0, 80)}`);
    await ctx.alerter.alert(`enhance-failed:${job.subject}`, `Order ${job.subject}: ${failed.length} enhance window${failed.length === 1 ? "" : "s"} failed, so those parts use the raw source.\n${why.join("\n")}`);
  }
  return DONE;
});

export const MEDIA_SPECS: readonly JobSpec[] = [
  normalizeSpec,
  analyzeSpec,
  syncSpec,
  colorFitSpec,
  enhancePictureSpec,
  enhanceVoiceSpec,
  enhanceVoiceRemoteSpec,
  enhanceOrderSpec,
  mezzSpec,
];
