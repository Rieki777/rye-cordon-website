import { eq } from "drizzle-orm";
import type { Db } from "../shared/db/client.ts";
import { uploads } from "../shared/db/schema.ts";
import { recordFeedback, targetRef } from "../shared/feedback-events.ts";
import { recordVerdict } from "../shared/feedback.ts";
import { clipCode } from "../shared/ids.ts";
import { laneFromText, laneLabel, laneOf } from "../shared/lanes.ts";
import {
  clipsOf,
  findClipByCard,
  findClipByRedoPrompt,
  findUploadByAck,
  latestMediaSince,
  type ClipRow,
  type UploadRow,
} from "../shared/repo.ts";
import { transitionUpload } from "../shared/status.ts";
import { ingest, ingestIdea, type NewUpload } from "../stations/01-capture/ingest.ts";
import { dropFromBot, isQuickClipsButton, onQuickClips } from "../stations/01-capture/bot-order.ts";
import { isBedCaption } from "../shared/beds.ts";
import { receiveBed } from "../stations/01-capture/beds.ts";
import { captureHint, sizeRefusal, type Inbound, type MessageInbound, type Sender } from "../stations/01-capture/telegram.ts";
import { answerWhy, onButton, setRedoNote } from "../stations/05-review/review.ts";
import { findOrderByEditPrompt, setOrderEditNote } from "../stations/10-plan/card.ts";
import { loadPlan } from "../stations/10-plan/plan.ts";
import { applyEditNote, holdVoiceEditNote, orderAwaitingEditNote } from "../stations/10-plan/edit-note.ts";
import { runCommand } from "./commands.ts";
import type { Ctx } from "./context.ts";
import { answerCompareNote, isCompareButton, onCompareButton } from "./trials.ts";
// M1 1.7: review
import { onOrderButton } from "../stations/05-review/order-card.ts";
// Upgrades v2 item 3: decision cards.
import { answerDecisionNote, onDecisionButton } from "./decisions.ts";
// Upgrades v2 item 5: Mark posted and its link
import { answerPostPrompt, onMarkPosted } from "../stations/17-handpost/station.ts";
import { parseMarkPosted } from "../stations/17-handpost/today.ts";
// The Resolve room: Open in Resolve, and finished cuts coming back with #final
import { parseResolveButton } from "../stations/18-resolve/command.ts";
import { isFinalCaption } from "../stations/18-resolve/final.ts";
import { onFinalButton, onFinalVideo, onResolveButton } from "./resolve-jobs.ts";
import { onBlenderCard } from "./blender-jobs.ts";

const NOTE_WINDOW_MS = 60 * 60_000;

async function attachNote(ctx: Ctx, up: UploadRow, text: string): Promise<void> {
  const { db, messenger } = ctx.deps;
  const unreviewed = (await clipsOf(db, up.sourceId)).every((c) => c.state === "drafted");
  // A lane hashtag in the note moves the upload, but only while no card is out:
  // the story brain then runs again in the new lane, as it does for any note.
  const tag = laneFromText(text);
  const moved = tag && unreviewed && (tag.lane !== up.lane || tag.series !== up.series) ? tag : null;
  await db
    .update(uploads)
    .set({ note: up.note ? `${up.note}\n${text}` : text, ...(moved ? { lane: moved.lane, series: moved.series } : {}) })
    .where(eq(uploads.sourceId, up.sourceId));
  const send = (line: string) => messenger.send(moved ? `${line} It's in ${laneLabel(moved)} now.` : line);
  if (up.status !== "briefed" && up.status !== "cut") {
    await send(`Added that note to #${up.seq}.`);
    return;
  }
  if (!unreviewed) {
    // A lane tag can't move an upload whose cards are out, so Rye hears that it didn't.
    const stays = tag && (tag.lane !== up.lane || tag.series !== up.series) ? ` The lane stays ${laneLabel({ lane: laneOf(up.lane).id, series: up.series })}.` : "";
    await send(`Saved the note on #${up.seq}, but its cards are already out. Use Redo on a card to apply it.${stays}`);
  } else if (up.status === "briefed") {
    // The cut is running. When it finishes, it sees the note and runs the story brain again.
    await send(`Added that note to #${up.seq}. Re-running the story brain with it once the cut finishes.`);
  } else {
    await transitionUpload(db, up.sourceId, "transcribed");
    await send(`Added that note to #${up.seq}. Re-running the story brain with it.`);
  }
}

/** "#3-2", or the clip id if its upload is gone. */
async function codeOf(db: Db, row: ClipRow): Promise<string> {
  const [upload] = await db.select({ seq: uploads.seq }).from(uploads).where(eq(uploads.sourceId, row.sourceId));
  return upload ? clipCode(upload.seq, row.n) : row.clipId;
}

async function onText(ctx: Ctx, i: Extract<Inbound, { type: "text" }>): Promise<void> {
  const { db, messenger } = ctx.deps;
  // A reply answers, in this order: a Redo prompt, the "why?" after a Kill, a trial pick's note line, a card, an upload's ack.
  if (i.replyTo !== null) {
    // The link (or "skip") for a Mark posted tap on the post today list.
    if (await answerPostPrompt(ctx.deps, i.replyTo, i.text)) return;
    // M1 1.2: the answer to G0's "What should change?" replans the order.
    const edited = await findOrderByEditPrompt(db, i.replyTo);
    if (edited) {
      const planDeps = { db, messenger, loadPlan: (orderId: string, version: number) => loadPlan(db, ctx.deps.blobs, orderId, version) };
      const ok = await setOrderEditNote(planDeps, edited.orderId, i.text);
      await messenger.send(ok ? `Replanning order ${edited.seq} with that.` : `Order ${edited.seq} is no longer waiting for an edit note.`);
      return;
    }
    const redo = await findClipByRedoPrompt(db, i.replyTo);
    if (redo) {
      const code = await codeOf(db, redo);
      const ok = await setRedoNote(db, redo.clipId, i.text);
      await messenger.send(ok ? `Redoing ${code}.` : `${code} is no longer waiting for a redo note.`);
      return;
    }
    if (await answerWhy(db, i.replyTo, i.text)) {
      await messenger.send("Got it. That goes into the lessons.");
      return;
    }
    if (await answerCompareNote(ctx, i.replyTo, i.text)) return;
    // A decision's Something else: the reply is the answer.
    if (await answerDecisionNote(ctx, i.replyTo, i.text)) return;
    const carded = await findClipByCard(db, i.replyTo);
    if (carded) {
      const reviewId = await recordVerdict(db, carded, "note", i.text);
      // The memory engine: the note is a taste note about the clip, read by the lessons stage as its review.
      const [up] = await db.select({ lane: uploads.lane }).from(uploads).where(eq(uploads.sourceId, carded.sourceId));
      await recordFeedback(db, {
        lane: laneOf(up?.lane ?? ctx.deps.config.defaultLane).id,
        kind: "taste",
        target: targetRef("clip", carded.clipId),
        text: i.text,
        via: "telegram",
        reviewId,
      });
      await messenger.send(`Noted for ${await codeOf(db, carded)}.`);
      return;
    }
    const acked = await findUploadByAck(db, i.replyTo);
    if (acked) return attachNote(ctx, acked, i.text);
  } else {
    // QA B4: after an Edit tap, the next plain message is its note, ahead of any upload note.
    const waiting = await orderAwaitingEditNote(db);
    if (waiting) return void (await applyEditNote(ctx.deps, waiting.orderId, waiting.seq, i.text));
  }
  const recent = await latestMediaSince(db, new Date(Date.now() - NOTE_WINDOW_MS));
  if (recent) return attachNote(ctx, recent, i.text);
  await ingestIdea(ctx.deps, i.messageId, i.text);
}

function extensionFor(mime: string): string {
  const sub = mime.split("/")[1] ?? "bin";
  return sub === "quicktime" ? "mov" : sub === "mpeg" ? "mp3" : sub.replace(/[^a-z0-9]/g, "") || "bin";
}

type Media = Extract<MessageInbound, { type: "media" }>;

function mediaUpload(i: Media, note: string | null, from?: string): NewUpload {
  return {
    origin: "telegram",
    originRef: i.fileId,
    contentHash: `tg:${i.fileUniqueId}`,
    kind: "media",
    filename: i.fileName ?? `telegram-${i.messageId}.${extensionFor(i.mime)}`,
    mime: i.mime,
    bytes: i.fileSize ?? 0,
    note,
    from,
  };
}

/** Rye's partner: material goes in, they get a one-line receipt, and Rye keeps the controls. */
async function fromPartner(ctx: Ctx, i: MessageInbound, from: Sender): Promise<void> {
  const reply = (text: string) => ctx.deps.messenger.sendTo(from.chatId, text);
  switch (i.type) {
    case "media": {
      const refusal = sizeRefusal(ctx.deps.config, i.fileSize);
      if (refusal) return reply(refusal);
      // The Resolve room: a cut she finished by hand comes back with #final 14-2; Rye still approves it on its card.
      if (isFinalCaption(i.caption)) return onFinalVideo(ctx, i, from);
      const note = i.caption ? `From ${from.name}: ${i.caption}` : `From ${from.name}.`;
      const res = await ingest(ctx.deps, mediaUpload(i, note, from.name));
      return reply(res.created ? `Got it. #${res.seq}. Rye gets the cards.` : `Already have that one: #${res.seq}.`);
    }
    case "text": {
      // Never a note on the latest upload, which may be Rye's.
      const res = await ingestIdea(ctx.deps, i.messageId, i.text, from);
      return reply(res.created ? `Saved as idea #${res.seq}.` : `Already have that one: #${res.seq}.`);
    }
    case "command":
      return reply("Commands are Rye's. Send video, voice notes, audio, or text.");
    case "unsupported":
      return reply(`I take video, voice notes, audio, and text. ${captureHint(ctx.deps.config)}`);
  }
}

/** A bot's username can be found, so a burst of strangers must not flood Rye's chat. */
export const STRANGER_NOTES_PER_DAY = 5;

/**
 * Tells Rye who it was, once a day per person, so they can be added to
 * DU_TELEGRAM_SENDER_IDS. After five people in a day, one line says more came.
 */
function stranger(ctx: Ctx, s: Extract<Inbound, { type: "stranger" }>): void {
  const today = new Date().toISOString().slice(0, 10);
  if (ctx.strangers.day !== today) ctx.strangers = { day: today, told: new Set(), capped: false };
  const seen = ctx.strangers;
  if (seen.told.has(s.chatId)) return;
  let text: string;
  if (seen.told.size < STRANGER_NOTES_PER_DAY) {
    seen.told.add(s.chatId);
    const who = s.username ? `${s.name} (@${s.username})` : s.name;
    text = `${who} messaged the bot. Their Telegram ID is ${s.chatId}. To let them send material, add it to DU_TELEGRAM_SENDER_IDS in Railway.`;
  } else if (!seen.capped) {
    seen.capped = true;
    text = "More people are messaging the bot. No more notes about them today.";
  } else {
    return;
  }
  // Not awaited: the bot handles one update at a time, and a slow send would hold up real acks.
  ctx.deps.messenger.send(text).catch((err) => console.error("Couldn't tell Rye about a stranger:", err));
}

export async function handleInbound(ctx: Ctx, i: Inbound): Promise<void> {
  const { messenger } = ctx.deps;
  if (i.type === "stranger") return stranger(ctx, i);
  if (i.type !== "button" && i.from) return fromPartner(ctx, i, i.from);
  switch (i.type) {
    case "media": {
      const refusal = sizeRefusal(ctx.deps.config, i.fileSize);
      if (refusal) return void (await messenger.send(refusal));
      // The Resolve room: a video with #final 14-2 is that piece's hand-finished master, not an upload.
      if (isFinalCaption(i.caption)) return onFinalVideo(ctx, i, null);
      // Upgrades v2 item 6: an audio file with #bed is a music bed for the library, not an upload.
      if (isBedCaption(i.caption)) {
        const res = await receiveBed({ db: ctx.deps.db, defaultLane: ctx.deps.config.defaultLane }, i);
        if (res.reply) await messenger.send(res.reply);
        return;
      }
      // G6, one door: a captioned video (and the videos sent within a minute of it) is an order, as a drop is.
      if (await dropFromBot(ctx.deps, mediaUpload(i, i.caption), i.caption)) return;
      // QA B4: a voice note (no caption) right after an Edit tap is the Edit's note.
      const waiting = i.mime.startsWith("audio/") && !i.caption ? await orderAwaitingEditNote(ctx.deps.db) : null;
      const res = await ingest(ctx.deps, mediaUpload(i, i.caption));
      if (waiting && res.created) await holdVoiceEditNote(ctx.deps, waiting, res.sourceId);
      return;
    }
    case "text":
      return onText(ctx, i);
    case "command":
      return runCommand(ctx, i);
    case "button":
      // G6: a bot order's first message, "Quick clips instead".
      if (isQuickClipsButton(i.data)) return onQuickClips(ctx.deps, i.callbackId, i.data);
      // A trial's compare card (WP 0.8), or a clip's card.
      if (isCompareButton(i.data)) return onCompareButton(ctx, i.callbackId, i.data);
      // The post today list's Mark posted.
      const posted = parseMarkPosted(i.data);
      if (posted) return onMarkPosted(ctx.deps, i.callbackId, posted);
      // The Resolve room: a post today card's Open in Resolve.
      const resolvePiece = parseResolveButton(i.data);
      if (resolvePiece) return onResolveButton(ctx, i.callbackId, resolvePiece);
      // A hand-finished final's card: Approve final or Keep Studio cut.
      if (await onFinalButton(ctx, i.callbackId, i.data)) return;
      // The Blender station's preview card: Render it, Redo or Drop.
      if (await onBlenderCard(ctx, i.callbackId, i.data)) return;
      // M1 1.7: an order card's "Approve the 19".
      if (await onOrderButton(ctx.deps, i.callbackId, i.data)) return;
      // A decision card's answer.
      if (await onDecisionButton(ctx, i.callbackId, i.data)) return;
      return onButton(ctx.deps, i.callbackId, i.data);
    case "unsupported":
      await messenger.send(`I take video, voice notes, audio, and text. ${captureHint(ctx.deps.config)}`);
  }
}
