import { eq } from "drizzle-orm";
import { uploads } from "../shared/db/schema.ts";
import { clipCode } from "../shared/ids.ts";
import { clipsOf, findClipByRedoPrompt, findUploadByAck, latestMediaSince, type UploadRow } from "../shared/repo.ts";
import { transitionUpload } from "../shared/status.ts";
import { ingest, ingestIdea } from "../stations/01-capture/ingest.ts";
import { TELEGRAM_BOT_FILE_LIMIT, type Inbound } from "../stations/01-capture/telegram.ts";
import { onButton, setRedoNote } from "../stations/05-review/review.ts";
import { runCommand } from "./commands.ts";
import type { Ctx } from "./context.ts";

const NOTE_WINDOW_MS = 60 * 60_000;

async function attachNote(ctx: Ctx, up: UploadRow, text: string): Promise<void> {
  const { db, messenger } = ctx.deps;
  await db
    .update(uploads)
    .set({ note: up.note ? `${up.note}\n${text}` : text })
    .where(eq(uploads.sourceId, up.sourceId));
  if (up.status !== "briefed") {
    await messenger.send(`Added that note to #${up.seq}.`);
    return;
  }
  const unreviewed = (await clipsOf(db, up.sourceId)).every((c) => c.state === "drafted");
  if (unreviewed) {
    await transitionUpload(db, up.sourceId, "transcribed");
    await messenger.send(`Added that note to #${up.seq}. Re-running the story brain with it.`);
  } else {
    await messenger.send(`Saved the note on #${up.seq}, but its cards are already out. Use Redo on a card to apply it.`);
  }
}

async function onText(ctx: Ctx, i: Extract<Inbound, { type: "text" }>): Promise<void> {
  const { db, messenger } = ctx.deps;
  if (i.replyTo !== null) {
    const redo = await findClipByRedoPrompt(db, i.replyTo);
    if (redo) {
      const upload = (await db.select().from(uploads).where(eq(uploads.sourceId, redo.sourceId)))[0];
      const code = upload ? clipCode(upload.seq, redo.n) : redo.clipId;
      const ok = await setRedoNote(db, redo.clipId, i.text);
      await messenger.send(ok ? `Redoing ${code}.` : `${code} is no longer waiting for a redo note.`);
      return;
    }
    const acked = await findUploadByAck(db, i.replyTo);
    if (acked) return attachNote(ctx, acked, i.text);
  }
  const recent = await latestMediaSince(db, new Date(Date.now() - NOTE_WINDOW_MS));
  if (recent) return attachNote(ctx, recent, i.text);
  await ingestIdea(ctx.deps, i.messageId, i.text);
}

function extensionFor(mime: string): string {
  const sub = mime.split("/")[1] ?? "bin";
  return sub === "quicktime" ? "mov" : sub === "mpeg" ? "mp3" : sub.replace(/[^a-z0-9]/g, "") || "bin";
}

export async function handleInbound(ctx: Ctx, i: Inbound): Promise<void> {
  const { messenger } = ctx.deps;
  switch (i.type) {
    case "media": {
      if (i.fileSize !== null && i.fileSize > TELEGRAM_BOT_FILE_LIMIT) {
        const mb = Math.round(i.fileSize / (1024 * 1024));
        await messenger.send(`That file is ${mb} MB. Telegram bots can only fetch 20 MB, so drop this one in the Drive folder.`);
        return;
      }
      await ingest(ctx.deps, {
        origin: "telegram",
        originRef: i.fileId,
        contentHash: `tg:${i.fileUniqueId}`,
        kind: "media",
        filename: i.fileName ?? `telegram-${i.messageId}.${extensionFor(i.mime)}`,
        mime: i.mime,
        bytes: i.fileSize ?? 0,
        note: i.caption,
      });
      return;
    }
    case "text":
      return onText(ctx, i);
    case "command":
      return runCommand(ctx, i);
    case "button":
      return onButton(ctx.deps, i.callbackId, i.data);
    case "unsupported":
      await messenger.send("I take video, voice notes, audio, and text. Big files go in the Drive folder.");
  }
}
