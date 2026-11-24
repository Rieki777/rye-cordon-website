// The Resolve room's jobs (stations/18-resolve, docs/plans/wp-resolve-export.md):
//   resolve_export  (render) a piece's "Open in Resolve" bundle: media from R2
//                   to a zip on disk to R2, then the link to Rye
//   final_capture   (api) a #final video from Telegram to R2 (the api's Bot
//                   API server holds the file in big-file mode, as for capture)
//   final_check     (render) the final probed, QC'd, put on its packages, and
//                   its review card sent (stations/18-resolve/final.ts)
// /resolve and the Open in Resolve button queue the first; the #final intake
// the other two. None schedules itself.
import { errorText } from "../shared/notify.ts";
import { getPiece } from "../shared/pieces.ts";
import { defaultKits, type RenderKits } from "../stations/14-render/graphics/kit.ts";
import { ResolveRefused, buildResolveBundle } from "../stations/18-resolve/bundle.ts";
import { bundleLink, bundleMessage, requestBundle, resolveCommand, saveBundle, type ResolveDeps } from "../stations/18-resolve/command.ts";
import { codeOfPiece } from "../stations/18-resolve/refs.ts";
import type { Ctx } from "./context.ts";
import type { JobSpec, Outcome } from "./worker.ts";

let kits: RenderKits | null = null;
const kitsOf = (ctx: Ctx): RenderKits => ctx.deps.brandKits ?? (kits ??= defaultKits(ctx.deps.config.docsDir));

export const resolveDeps = (ctx: Ctx): ResolveDeps => ({
  db: ctx.deps.db,
  blobs: ctx.deps.blobs,
  send: (text) => ctx.deps.messenger.send(text),
  timeZone: ctx.deps.config.posting.timeZone,
});

/** /resolve 14-2 [new]. */
export const resolve = (ctx: Ctx, args: string): Promise<void> => resolveCommand(resolveDeps(ctx), args);

/** The Open in Resolve button: the same as /resolve for its piece. */
export async function onResolveButton(ctx: Ctx, callbackId: string, pieceId: string): Promise<void> {
  await ctx.deps.messenger.answerButton(callbackId);
  await requestBundle(resolveDeps(ctx), pieceId);
}

const pieceOf = (payload: Record<string, unknown>): string => String(payload.pieceId ?? "");

export const resolveExportSpec: JobSpec = {
  kind: "resolve_export",
  schedule: async () => undefined,
  run: async (ctx, job, signal): Promise<Outcome> => {
    const { db, blobs, messenger, config } = ctx.deps;
    const pieceId = pieceOf(job.payload);
    try {
      const made = await buildResolveBundle({ db, blobs, kits: kitsOf(ctx) }, pieceId, { signal });
      await saveBundle(db, made);
      const { url, expires } = await bundleLink(blobs, made);
      await messenger.send(bundleMessage(made, url, expires, config.posting.timeZone));
      return { done: true };
    } catch (err) {
      if (ctx.shuttingDown || signal.aborted) return { release: true };
      if (err instanceof ResolveRefused) {
        await messenger.send(`No Resolve bundle: ${err.message}.`);
        return { done: true, worked: false };
      }
      throw err;
    }
  },
  onDead: async (ctx, job) => {
    const piece = await getPiece(ctx.deps.db, pieceOf(job.payload));
    const code = piece ? await codeOfPiece(ctx.deps.db, piece) : pieceOf(job.payload);
    await ctx.deps.messenger.send(`The Resolve bundle for piece ${code} failed: ${errorText(job.lastError ?? "no reason given")}. /resolve ${code} tries again.`).catch(() => undefined);
    return "";
  },
};

export const RESOLVE_SPECS: readonly JobSpec[] = [resolveExportSpec];
