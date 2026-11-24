// The Resolve room's jobs (stations/18-resolve, docs/plans/wp-resolve-export.md):
//   resolve_export  (render) a piece's "Open in Resolve" bundle: media from R2
//                   to a zip on disk to R2, then the link to Rye
//   final_capture   (api) a #final video from Telegram to R2 (the api's Bot
//                   API server holds the file in big-file mode, as for capture)
//   final_check     (render) the final probed, QC'd, put on its packages, and
//                   its review card sent (stations/18-resolve/final.ts)
// /resolve and the Open in Resolve button queue the first; the #final intake
// the other two. None schedules itself.
import { eq } from "drizzle-orm";
import { renders } from "../shared/db/schema.ts";
import { decideGate, getGate } from "../shared/gates.ts";
import { errorText } from "../shared/notify.ts";
import { getPiece } from "../shared/pieces.ts";
import type { Sender } from "../stations/01-capture/telegram.ts";
import type { QcIssue } from "../stations/15-qc/detectors.ts";
import { runQcJob } from "../stations/15-qc/loop.ts";
import { NotAFinal, captureFinal, checkFinal, failFinal, parseFinalButton, receiveFinal, type FinalFile, type FinalQc } from "../stations/18-resolve/final.ts";
import { mediaTools } from "./media-jobs.ts";
import { qcDeps } from "./qc-jobs.ts";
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

// ---- Finals: #final in, the card out -------------------------------------------------

/** A #final video from Rye (from: null) or his partner: the row and its capture job, or a one-line refusal. */
export async function onFinalVideo(ctx: Ctx, file: FinalFile, from: Sender | null): Promise<void> {
  const res = await receiveFinal({ db: ctx.deps.db }, file, from?.name ?? "Rye");
  if (!from) return void (await ctx.deps.messenger.send(res.reply));
  // The partner gets the receipt; Rye hears that a final came in, and gets its card once it's checked.
  await ctx.deps.messenger.sendTo(from.chatId, res.ok ? `Got it: the final for piece ${res.code}. Rye gets the card.` : res.reply);
  if (res.ok) await ctx.deps.messenger.send(`${from.name} sent a final for piece ${res.code}. Its card comes here once it's checked.`);
}

/** A final card's button: Approve final or Keep Studio cut, through decideGate(). */
export async function onFinalButton(ctx: Ctx, callbackId: string, data: string): Promise<boolean> {
  const parsed = parseFinalButton(data);
  if (!parsed) return false;
  const { db, messenger } = ctx.deps;
  const gate = await getGate(db, parsed.gateId);
  if (!gate || gate.kind !== "fine_cut") {
    await messenger.answerButton(callbackId, "That final is gone.");
    return true;
  }
  const res = await decideGate(db, gate.id, parsed.decision, null, "rye", "telegram", gate.version);
  const [render] = await db.select().from(renders).where(eq(renders.id, gate.subjectRef));
  const piece = render ? await getPiece(db, render.pieceId) : null;
  const code = piece ? await codeOfPiece(db, piece) : "";
  if (res.ok) {
    await messenger.answerButton(callbackId, parsed.decision === "approve" ? "Approved." : "Kept the Studio cut.");
    await messenger.send(
      parsed.decision === "approve"
        ? `Approved the hand-finished final for piece ${code}. The post today list and its zip use it now.`
        : `Kept the Studio cut for piece ${code}. The hand-finished final is set aside.`,
    );
  } else if (res.reason === "not_allowed") {
    await messenger.answerButton(callbackId, `Can't: ${res.why}.`);
  } else {
    await messenger.answerButton(callbackId, "Already decided.");
  }
  return true;
}

const renderOf = (payload: Record<string, unknown>): string => String(payload.renderId ?? "");

export const finalCaptureSpec: JobSpec = {
  kind: "final_capture",
  schedule: async () => undefined,
  run: async (ctx, job, signal): Promise<Outcome> => {
    try {
      await captureFinal(ctx.deps, renderOf(job.payload), String(job.payload.fileId ?? ""), { signal });
      return { done: true };
    } catch (err) {
      if (ctx.shuttingDown || signal.aborted) return { release: true };
      throw err;
    }
  },
  onDead: async (ctx, job) => {
    await failFinal(ctx.deps, renderOf(job.payload), `the download from Telegram failed (${job.lastError ?? "no reason given"})`).catch(() => undefined);
    return "";
  },
};

/** QC on a final through the existing technical QC, when this process has QC's render source (production does). */
async function finalQc(ctx: Ctx, renderId: string, signal: AbortSignal): Promise<FinalQc> {
  if (!ctx.deps.qcRenders) return null;
  const row = await runQcJob(qcDeps(ctx, signal), renderId, { signal });
  return { pass: row.pass, issues: (row.issues as unknown as QcIssue[]).map((i) => ({ message: i.message, fail: i.fail })) };
}

export const finalCheckSpec: JobSpec = {
  kind: "final_check",
  schedule: async () => undefined,
  run: async (ctx, job, signal): Promise<Outcome> => {
    const id = renderOf(job.payload);
    const d = ctx.deps;
    try {
      await checkFinal({ db: d.db, blobs: d.blobs, tools: mediaTools(ctx), messenger: d.messenger, config: d.config, qc: (renderId) => finalQc(ctx, renderId, signal) }, id, { signal });
      return { done: true };
    } catch (err) {
      if (ctx.shuttingDown || signal.aborted) return { release: true };
      if (err instanceof NotAFinal) {
        await failFinal(d, id, err.message);
        return { done: true, worked: false };
      }
      throw err;
    }
  },
  onDead: async (ctx, job) => {
    await failFinal(ctx.deps, renderOf(job.payload), `its check failed (${job.lastError ?? "no reason given"})`).catch(() => undefined);
    return "";
  },
};

export const RESOLVE_SPECS: readonly JobSpec[] = [resolveExportSpec, finalCaptureSpec, finalCheckSpec];
