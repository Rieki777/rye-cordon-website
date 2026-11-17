// Station 5: review cards, the Saturday batch, and the three buttons.
import { and, eq } from "drizzle-orm";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { BlobStore } from "../../shared/blob.ts";
import type { Brief, Clip, Render } from "../../shared/contract.ts";
import type { Db } from "../../shared/db/client.ts";
import { clips, uploads } from "../../shared/db/schema.ts";
import { askedWhy, recordFeedback } from "../../shared/feedback.ts";
import { clipCode } from "../../shared/ids.ts";
import { MessageRejected, type LocalFile, type Messenger } from "../../shared/messenger.ts";
import { errorText } from "../../shared/notify.ts";
import { clipsOf, getBrief, getClip, getUpload, type ClipRow } from "../../shared/repo.ts";
import { IllegalTransition, transitionClip } from "../../shared/status.ts";
import {
  copyHeader,
  copyParts,
  longformParts,
  renderClipCard,
  renderClipVideoCard,
  renderLongformCard,
  renderLongformVideoCard,
  type Card,
} from "./card.ts";

export type ReviewDeps = { db: Db; messenger: Messenger; blobs: BlobStore };

/** The longest an R2 link can last. */
const LINK_TTL_SEC = 7 * 24 * 60 * 60;

function clipOf(brief: Brief, clipId: string): Clip {
  const clip = brief.clips.find((c) => c.clip_id === clipId);
  if (!clip) throw new Error(`Clip ${clipId} is not in brief ${brief.source_id}`);
  return clip;
}

/** A local copy of an R2 object for as long as run takes. Renders can be big, so it never outlives the call. */
async function withLocalCopy<T>(blobs: BlobStore, key: string, filename: string, run: (file: LocalFile) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(path.join(tmpdir(), "du-send-"));
  try {
    const file = path.join(dir, filename);
    await blobs.download(key, file);
    return await run({ path: file, filename });
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 3 }).catch((err) =>
      console.warn(`Couldn't delete the temp folder ${dir}: ${errorText(err)}`),
    );
  }
}

/** The text card with a link to the render in R2, for a video Telegram can't carry. */
async function sendLinkCard(deps: ReviewDeps, card: Card, render: Render, why: string): Promise<number> {
  const url = await deps.blobs.presignGet(render.path, LINK_TTL_SEC);
  return deps.messenger.send(`${card.text}\n\n${why}. Watch it here for 7 days: ${url}`, { buttons: card.buttons });
}

/**
 * The card as the video itself. A render too big for Telegram, or one
 * Telegram refuses, goes out as a text card with a link instead, so the card
 * never gets stuck.
 */
async function sendVideoCard(deps: ReviewDeps, card: Card, render: Render, filename: string): Promise<number> {
  if (render.bytes > deps.messenger.maxUploadBytes) {
    return sendLinkCard(deps, card, render, `Too big to send in Telegram (${Math.round(render.bytes / 1_000_000)} MB)`);
  }
  try {
    return await withLocalCopy(deps.blobs, render.path, filename, (file) =>
      deps.messenger.sendVideo(file, {
        caption: card.text,
        buttons: card.buttons,
        width: render.width,
        height: render.height,
        durationSec: render.duration_sec,
      }),
    );
  } catch (err) {
    if (!(err instanceof MessageRejected)) throw err;
    return sendLinkCard(deps, card, render, `Telegram wouldn't take the video (${err.message})`);
  }
}

/** What Rye's saved copy is called, after its lane: divine-union-42-1.mp4, seeds-42-1.mp4. */
const fileName = (brief: Brief, seq: number, n: number, ext: string): string => `${brief.lane}-${clipCode(seq, n).slice(1)}.${ext}`;

/** A clip or long-form with a render gets a video card; without one (audio, v1), the text card. */
async function deliverCard(deps: ReviewDeps, seq: number, brief: Brief, row: ClipRow): Promise<number> {
  if (row.n === 0) {
    const lf = brief.longform ?? missingLongform(brief);
    if (lf.render) {
      return sendVideoCard(deps, renderLongformVideoCard(seq, row.clipId, lf, lf.render, brief), lf.render, fileName(brief, seq, 0, "mp4"));
    }
    const card = renderLongformCard(seq, row.clipId, lf, brief);
    return deps.messenger.send(card.text, { buttons: card.buttons });
  }
  const clip = clipOf(brief, row.clipId);
  if (clip.render) {
    return sendVideoCard(deps, renderClipVideoCard(seq, row.n, clip, brief, row.redoCount), clip.render, fileName(brief, seq, row.n, "mp4"));
  }
  const card = renderClipCard(seq, row.n, clip, brief, row.redoCount);
  return deps.messenger.send(card.text, { buttons: card.buttons });
}

export async function sendCard(deps: ReviewDeps, seq: number, brief: Brief, row: ClipRow): Promise<void> {
  const messageId = await deliverCard(deps, seq, brief, row);
  await transitionClip(deps.db, row.clipId, "in_review", { cardMessageId: messageId });
}

function missingLongform(brief: Brief): never {
  throw new Error(`Brief ${brief.source_id} has a long-form clip row but no longform`);
}

/** Sends every drafted card for one upload. Returns how many went out. */
export async function sendCards(deps: ReviewDeps, sourceId: string): Promise<number> {
  const up = await getUpload(deps.db, sourceId);
  if (up.status !== "cut") return 0;
  const drafted = (await clipsOf(deps.db, sourceId)).filter((r) => r.state === "drafted");
  if (drafted.length === 0) return 0;
  const brief = await getBrief(deps.db, sourceId);
  for (const row of drafted) await sendCard(deps, up.seq, brief, row);
  return drafted.length;
}

export async function saturdayBatch(deps: ReviewDeps): Promise<number> {
  const ready = await deps.db
    .selectDistinct({ sourceId: clips.sourceId })
    .from(clips)
    .innerJoin(uploads, eq(uploads.sourceId, clips.sourceId))
    .where(and(eq(clips.state, "drafted"), eq(uploads.status, "cut")));
  if (ready.length === 0) {
    await deps.messenger.send("Review reel: no cards waiting.");
    return 0;
  }
  await deps.messenger.send("Review reel. One card per clip: Approve, Redo, or Kill.");
  let sent = 0;
  for (const { sourceId } of ready) sent += await sendCards(deps, sourceId);
  return sent;
}

export type ButtonAction = { action: "approve" | "redo" | "kill"; clipId: string };

export function parseButton(data: string): ButtonAction | null {
  const m = /^([ark]):(.+)$/.exec(data);
  if (!m || !m[2]) return null;
  const action = m[1] === "a" ? "approve" : m[1] === "r" ? "redo" : "kill";
  return { action, clipId: m[2] };
}

async function sendApproval(deps: ReviewDeps, seq: number, row: ClipRow): Promise<void> {
  const brief = await getBrief(deps.db, row.sourceId);
  const code = clipCode(seq, row.n);
  if (row.n !== 0) {
    const parts = copyParts(clipOf(brief, row.clipId));
    await deps.messenger.send(copyHeader(code, parts));
    for (const part of parts) await deps.messenger.send(part.text);
    return;
  }
  const lf = brief.longform ?? missingLongform(brief);
  const parts = longformParts(lf);
  await deps.messenger.send(`${copyHeader(code, parts)} Then the thumbnail ideas.`);
  for (const part of parts) await deps.messenger.send(part.text);
  await deps.messenger.send(`Thumbnail ideas:\n${lf.thumbnail_concepts.map((t) => `- ${t}`).join("\n")}`);
  if (lf.render) {
    await withLocalCopy(deps.blobs, lf.render.srt_path, fileName(brief, seq, 0, "srt"), (file) =>
      deps.messenger.sendDocument(file, { caption: "Captions for YouTube: upload this .srt" }),
    );
  }
}

export async function onButton(deps: ReviewDeps, callbackId: string, data: string): Promise<void> {
  const parsed = parseButton(data);
  if (!parsed) {
    await deps.messenger.answerButton(callbackId, "Unknown button");
    return;
  }
  const row = await getClip(deps.db, parsed.clipId);
  const up = await getUpload(deps.db, row.sourceId);
  const code = clipCode(up.seq, row.n);
  try {
    // Each verdict is saved before anything else is sent, so a failed send never loses it.
    if (parsed.action === "approve") {
      await transitionClip(deps.db, row.clipId, "approved");
      await deps.messenger.answerButton(callbackId, "Approved");
      await recordFeedback(deps.db, row, "approve");
      await sendApproval(deps, up.seq, row);
    } else if (parsed.action === "kill") {
      await transitionClip(deps.db, row.clipId, "killed");
      await deps.messenger.answerButton(callbackId, "Killed");
      const id = await recordFeedback(deps.db, row, "kill");
      const why = await deps.messenger.send(`Killed ${code}. Why? One line teaches the system. Or skip it.`, { forceReply: true });
      await askedWhy(deps.db, id, why);
    } else {
      if (row.state !== "in_review" || row.n === 0) throw new IllegalTransition(`clip ${row.clipId} cannot be redone`);
      const promptId = await deps.messenger.send(`One line for ${code}: what should change?`, { forceReply: true });
      await transitionClip(deps.db, row.clipId, "redo", { redoPromptMessageId: promptId, redoNote: null });
      await deps.messenger.answerButton(callbackId, "Redo");
    }
  } catch (err) {
    if (!(err instanceof IllegalTransition)) throw err;
    await deps.messenger.answerButton(callbackId, `${code} is ${row.state}; nothing changed.`);
  }
}

/** Rye's reply to the Redo prompt, saved as a review of the clip it replaces. The redo worker picks it up. */
export async function setRedoNote(db: Db, clipId: string, note: string): Promise<boolean> {
  const [res] = await db
    .update(clips)
    .set({ redoNote: note })
    .where(and(eq(clips.clipId, clipId), eq(clips.state, "redo")));
  if (res.affectedRows !== 1) return false;
  await recordFeedback(db, await getClip(db, clipId), "redo", note);
  return true;
}

