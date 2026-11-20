// The job specs of WP 1.5 (render role): render_piece, render_variant and
// graphics. They schedule nothing on their own: 1.2's order flow enqueues
// render_piece through the render_master and render_variants steps
// (stations/14-render/steps.ts). Each kind runs one job at a time per
// process unless JOB_CONCURRENCY says otherwise (docs/deploy-roles.md).
import { enqueue, recordRecipe, type Job } from "../shared/jobs.ts";
import { errorText } from "../shared/notify.ts";
import { x264ThreadsOf } from "../shared/config.ts";
import { isMediaTimeout } from "../stations/09-normalize/sdr.ts";
import { defaultKits, type RenderKits } from "../stations/14-render/graphics/kit.ts";
import { HyperframesCli, hyperframesInstalled } from "../stations/14-render/graphics/render.ts";
import {
  EdlRefused,
  FfmpegVariantRenderer,
  failRender,
  getRender,
  graphicsGate,
  noteGraphicsFailure,
  planPieceRenders,
  readPlan,
  renderGraphics,
  renderRecipe,
  renderVariant,
  type RenderDeps,
  type RenderRole,
} from "../stations/14-render/station.ts";
import type { VariantPlan } from "../stations/14-render/plan.ts";
import { getJson } from "../shared/blob.ts";
import type { Ctx } from "./context.ts";
import { mediaTools } from "./media-jobs.ts";
import type { JobSpec, Outcome } from "./worker.ts";

const DONE: Outcome = { done: true };
const LOOK_AGAIN_MS = 30_000;
const later = (ms: number) => new Date(Date.now() + ms);
const stopping = (ctx: Ctx, signal: AbortSignal) => ctx.shuttingDown || signal.aborted;

let kits: RenderKits | null = null;
let defaultGraphics: HyperframesCli | null = null;
let defaultRenderer: FfmpegVariantRenderer | null = null;

export function renderDeps(ctx: Ctx): RenderDeps {
  const d = ctx.deps;
  return {
    db: d.db,
    blobs: d.blobs,
    tools: d.renderTools ?? mediaTools(ctx),
    kits: d.brandKits ?? (kits ??= defaultKits(d.config.docsDir)),
    graphics: d.graphics ?? (defaultGraphics ??= new HyperframesCli()),
    ...(d.renderResolve ? { resolve: d.renderResolve } : {}),
    // H7: x264 threads by role (X264_THREADS).
    maxThreads: x264ThreadsOf(d.config),
  };
}
const renderer = (ctx: Ctx) => ctx.deps.variantRenderer ?? (defaultRenderer ??= new FfmpegVariantRenderer());

/** render_piece: the role's variants planned, their rows made, the ones not done started as children. */
export const renderPieceSpec: JobSpec = {
  kind: "render_piece",
  schedule: async () => 0,
  run: async (ctx, job, signal) => {
    const p = job.payload as { role?: RenderRole; edlVersion?: number };
    const role: RenderRole = p.role === "variants" ? "variants" : "master";
    try {
      await recordRecipe(ctx.deps.db, job.id, await renderRecipe(ctx.deps.db, "render"));
      const { children } = await planPieceRenders(renderDeps(ctx), job.subject, Number(p.edlVersion ?? 0), role, job.id);
      let created = 0;
      for (const child of children) if ((await enqueue(ctx.deps.db, { ...child, parentId: job.id })).created) created++;
      return created ? { waitForChildren: true } : DONE;
    } catch (err) {
      if (stopping(ctx, signal)) return { release: true };
      // The step fails the piece with Check's errors; retrying would only refuse again.
      if (err instanceof EdlRefused) return DONE;
      throw err;
    }
  },
};

/** render_variant: its graphics child once, then the render. */
export const renderVariantSpec: JobSpec = {
  kind: "render_variant",
  schedule: async () => 0,
  run: async (ctx, job, signal) => {
    const deps = renderDeps(ctx);
    try {
      const row = await getRender(deps.db, job.subject);
      if (!row || row.status === "done") return { done: true, worked: false };
      const plan = await readPlan(deps.blobs, row);
      const gate = await graphicsGate(deps.db, row, plan);
      if (gate.need) {
        if (gate.job && (await enqueue(deps.db, { ...gate.job, laneId: job.laneId, parentId: job.id })).created) return { waitForChildren: true };
        return { defer: later(LOOK_AGAIN_MS) };
      }
      await renderVariant(deps, renderer(ctx), job.subject, signal);
      return DONE;
    } catch (err) {
      if (stopping(ctx, signal)) return { release: true };
      if (isMediaTimeout(err)) {
        await failRender(deps.db, job.subject, errorText(err));
        await ctx.alerter.alert(`render-timeout:${job.subject}`, `A render ran past its time limit and was stopped, not retried. ${errorText(err).slice(0, 200)}`);
        return DONE;
      }
      throw err;
    }
  },
  onDead: async (ctx, job: Job) => {
    await failRender(ctx.deps.db, job.subject, job.lastError ?? "the render job died");
    return " The piece's render step fails with it.";
  },
};

/** graphics: the HyperFrames overlay. Any failure leaves the variant to the libass fallback. */
export const graphicsSpec: JobSpec = {
  kind: "graphics",
  schedule: async () => 0,
  run: async (ctx, job, signal) => {
    const deps = renderDeps(ctx);
    if (!ctx.deps.graphics && !hyperframesInstalled()) {
      await noteGraphicsFailure(deps.db, job.subject, "hyperframes is not installed");
      return DONE;
    }
    try {
      await recordRecipe(deps.db, job.id, await renderRecipe(deps.db, "graphics"));
      await renderGraphics(deps, job.subject, signal);
      return DONE;
    } catch (err) {
      if (stopping(ctx, signal)) return { release: true };
      if (isMediaTimeout(err)) {
        await noteGraphicsFailure(deps.db, job.subject, "timed out");
        return DONE;
      }
      throw err;
    }
  },
  onDead: async (ctx, job: Job) => {
    await noteGraphicsFailure(ctx.deps.db, job.subject, errorText(job.lastError ?? "the job died"));
    return " The variant renders with libass captions instead.";
  },
};

export const RENDER_SPECS: readonly JobSpec[] = [renderPieceSpec, renderVariantSpec, graphicsSpec];
