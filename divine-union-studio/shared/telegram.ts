// grammY implementations of the Messenger and TelegramFiles interfaces.
import { type Api, InlineKeyboard } from "grammy";
import { Readable } from "node:stream";
import type { ReadableStream as WebReadableStream } from "node:stream/web";
import type { Button, Messenger, SendOptions, TelegramFiles } from "./messenger.ts";

const MAX_TEXT = 4000;

function keyboard(rows: Button[][]): InlineKeyboard {
  const kb = new InlineKeyboard();
  rows.forEach((row, i) => {
    if (i > 0) kb.row();
    for (const b of row) kb.text(b.text, b.data);
  });
  return kb;
}

export class GrammyMessenger implements Messenger {
  private readonly api: Api;
  private readonly chatId: number;

  constructor(api: Api, chatId: number) {
    this.api = api;
    this.chatId = chatId;
  }

  async send(text: string, opts: SendOptions = {}): Promise<number> {
    const body = text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}\n(cut for length)` : text;
    const reply_markup = opts.forceReply
      ? { force_reply: true as const }
      : opts.buttons
        ? keyboard(opts.buttons)
        : undefined;
    const msg = await this.api.sendMessage(this.chatId, body, {
      reply_markup,
      reply_parameters: opts.replyTo ? { message_id: opts.replyTo, allow_sending_without_reply: true } : undefined,
      link_preview_options: { is_disabled: true },
    });
    return msg.message_id;
  }

  async sendTo(chatId: number, text: string): Promise<void> {
    await this.api.sendMessage(chatId, text, { link_preview_options: { is_disabled: true } });
  }

  async answerButton(callbackId: string, text?: string): Promise<void> {
    await this.api.answerCallbackQuery(callbackId, text ? { text } : undefined);
  }
}

export class TelegramFileDownloader implements TelegramFiles {
  private readonly api: Api;
  private readonly token: string;

  constructor(api: Api, token: string) {
    this.api = api;
    this.token = token;
  }

  async download(fileId: string): Promise<Readable> {
    const file = await this.api.getFile(fileId);
    if (!file.file_path) throw new Error("Telegram returned no file_path");
    const res = await fetch(`https://api.telegram.org/file/bot${this.token}/${file.file_path}`);
    if (!res.ok || !res.body) throw new Error(`Telegram file download failed: ${res.status}`);
    return Readable.fromWeb(res.body as unknown as WebReadableStream);
  }
}
