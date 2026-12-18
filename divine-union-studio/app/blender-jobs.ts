// The Blender station's jobs (stations/19-blender, docs/plans/wp-blender.md):
//   blender_scene   (worker) a take's scene (one capped Claude run, checked)
//                   and its preview still on Modal, then the card
//   blender_render  (worker) the clip on Modal, into blender/<lane>/, back to Rye
// /blender queues the first and Render it the second; Redo queues the first
// again for the next version. Neither schedules itself. Both are paid calls,
// so the worker's: render never calls a paid API, and the GPUs are Modal's.
import { FileBrandKits, type BrandKits } from "../shared/brand.ts";
import { recordRecipe, type Job } from "../shared/jobs.ts";
import { errorText } from "../shared/notify.ts";
import { currentRecipe } from "../shared/stations.ts";
import { blenderCommand, onBlenderButton, previewTake, renderTake, type BlenderDeps } from "../stations/19-blender/station.ts";
import { getTake, saveTake } from "../stations/19-blender/take.ts";
import type { Ctx } from "./context.ts";
import type { JobSpec, Outcome } from "./worker.ts";

let kits: BrandKits | null = null;

export const blenderDeps = (ctx: Ctx): BlenderDeps => ({
  db: ctx.deps.db,
  blobs: ctx.deps.blobs,
  messenger: ctx.deps.messenger,
  config: ctx.deps.config,
  agent: ctx.deps.agent,
  providers: ctx.deps.providers,
  kits: ctx.deps.brandKits ?? (kits ??= new FileBrandKits(ctx.deps.config.docsDir)),
});

/** /blender du <brief>. */
export const blender = async (ctx: Ctx, args: string): Promise<void> => void (await blenderCommand(blenderDeps(ctx), args));

/** A preview card's Render it, Redo or Drop. False when the button isn't the station's. */
export const onBlenderCard = (ctx: Ctx, callbackId: string, data: string): Promise<boolean> => onBlenderButton(blenderDeps(ctx), callbackId, data);

const stopping = (ctx: Ctx, signal: AbortSignal): boolean => ctx.shuttingDown || signal.aborted;

/** A job that died: its take fails, so Redo can start the next one. The dead-job alert (app/dead-alerts.ts) tells Rye. */
async function deadTake(ctx: Ctx, job: Job, what: string): Promise<string> {
  const take = await getTake(ctx.deps.db, String(job.payload.takeId ?? "")).catch(() => null);
  if (take && take.version === Number(job.payload.version) && (take.status === "writing" || take.status === "rendering")) {
    const note = `the ${what} failed: ${errorText(job.lastError ?? "no reason given")}`;
    await saveTake(ctx.deps.db, { ...take, status: "failed", note }).catch(() => undefined);
  }
  return "";
}

function spec(kind: "blender_scene" | "blender_render", step: typeof previewTake, what: string): JobSpec {
  return {
    kind,
    schedule: async () => undefined,
    run: async (ctx, job, signal): Promise<Outcome> => {
      const deps = blenderDeps(ctx);
      await recordRecipe(deps.db, job.id, await currentRecipe(deps.db, deps.config, "blender"));
      try {
        const out = await step(deps, job, signal);
        return { done: true, worked: out === "done" };
      } catch (err) {
        if (stopping(ctx, signal)) return { release: true };
        // A budget stop goes up: the worker defers the job until there's room, and nothing is paid twice.
        throw err;
      }
    },
    onDead: (ctx, job) => deadTake(ctx, job, what),
  };
}

export const blenderSceneSpec = spec("blender_scene", previewTake, "preview");
export const blenderRenderSpec = spec("blender_render", renderTake, "render");
export const BLENDER_SPECS: readonly JobSpec[] = [blenderSceneSpec, blenderRenderSpec];
