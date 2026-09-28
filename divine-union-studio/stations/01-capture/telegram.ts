// The Telegram ear: turns grammY updates into plain Inbound events.
import type { Bot } from "grammy";
import type { Message } from "grammy/types";
import type { Config } from "../../shared/config.ts";

/** The cloud Bot API's getFile cap. Big-file mode has none (Telegram itself caps files at 2 GB). */
export const TELEGRAM_BOT_FILE_LIMIT = 20 * 1024 * 1024;

/** Why the bot can't take a file this size, or null if it can. */
export function sizeRefusal(config: Config, fileSize: number | null): string | null {
  if (config.telegram.localServer || fileSize === null || fileSize <= TELEGRAM_BOT_FILE_LIMIT) return null;
  const mb = Math.round(fileSize / (1024 * 1024));
  return config.drive
    ? `That file is ${mb} MB. Telegram bots can only fetch 20 MB, so drop this one in the Drive folder.`
    : `That file is ${mb} MB. The bot can only fetch 20 MB until big-file mode is on.`;
}

/** How to send big files in this setup, for the help text and the "I take..." reply. */
export function captureHint(config: Config): string {
  if (config.telegram.localServer) return "Send videos as a file (paperclip, then File) to keep full quality. Up to 2 GB.";
  if (config.drive) return "Files over 20 MB go in the Drive folder.";
  return "Files over 20 MB need big-file mode.";
}

export type Inbound =
  | {
      type: "media";
      messageId: number;
      fileId: string;
      fileUniqueId: string;
      fileSize: number | null;
      mime: string;
      fileName: string | null;
      caption: string | null;
    }
  | { type: "text"; messageId: number; text: string; replyTo: number | null }
  | { type: "command"; messageId: number; name: string; args: string; replyTo: number | null }
  | { type: "button"; callbackId: string; data: string }
  | { type: "unsupported"; messageId: number };

type FileLike = { file_id: string; file_unique_id: string; file_size?: number; mime_type?: string; file_name?: string };

function mediaOf(msg: Message): { file: FileLike; defaultMime: string } | null {
  if (msg.video) return { file: msg.video, defaultMime: "video/mp4" };
  if (msg.video_note) return { file: msg.video_note, defaultMime: "video/mp4" };
  if (msg.voice) return { file: msg.voice, defaultMime: "audio/ogg" };
  if (msg.audio) return { file: msg.audio, defaultMime: "audio/mpeg" };
  const doc = msg.document;
  if (doc && /^(video|audio|text)\//.test(doc.mime_type ?? "")) return { file: doc, defaultMime: "application/octet-stream" };
  return null;
}

export function toInbound(msg: Message): Inbound {
  const replyTo = msg.reply_to_message?.message_id ?? null;
  const media = mediaOf(msg);
  if (media) {
    return {
      type: "media",
      messageId: msg.message_id,
      fileId: media.file.file_id,
      fileUniqueId: media.file.file_unique_id,
      fileSize: media.file.file_size ?? null,
      mime: media.file.mime_type ?? media.defaultMime,
      fileName: media.file.file_name ?? null,
      caption: msg.caption ?? null,
    };
  }
  if (msg.text?.startsWith("/")) {
    const head = msg.text.split(/\s+/, 1)[0] ?? "";
    const name = (head.slice(1).split("@")[0] ?? "").toLowerCase();
    return { type: "command", messageId: msg.message_id, name, args: msg.text.slice(head.length).trim(), replyTo };
  }
  if (msg.text) return { type: "text", messageId: msg.message_id, text: msg.text, replyTo };
  return { type: "unsupported", messageId: msg.message_id };
}

/** Owner only: every update from any other chat is dropped before it is read. */
export function registerTelegramEar(bot: Bot, ownerChatId: number, handle: (i: Inbound) => Promise<void>): void {
  bot.use(async (ctx, next) => {
    if (ctx.chat?.id === ownerChatId) await next();
  });
  bot.on("message", (ctx) => handle(toInbound(ctx.message)));
  bot.on("callback_query:data", (ctx) =>
    handle({ type: "button", callbackId: ctx.callbackQuery.id, data: ctx.callbackQuery.data }),
  );
}
