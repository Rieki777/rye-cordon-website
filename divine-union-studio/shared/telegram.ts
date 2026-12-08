// grammY implementations of the Messenger and TelegramFiles interfaces.
import { type Api, GrammyError, InlineKeyboard, InputFile } from "grammy";
import { open, rm } from "node:fs/promises";
import { basename } from "node:path";
import { Readable } from "node:stream";
import { setTimeout as sleep } from "node:timers/promises";
import type { ReadableStream as WebReadableStream } from "node:stream/web";
import {
  MAX_CAPTION,
  MessageGone,
  MessageRejected,
  type Button,
  type LocalFile,
  type Messenger,
  type SendOptions,
  type TelegramFiles,
  type VideoOptions,
} from "./messenger.ts";
import { errorText } from "./notify.ts";

const MAX_TEXT = 4000;
const CUT_NOTE = "\n(cut for length)";

/**
 * What a bot may send: 50 MB through Telegram's cloud server, 2000 MB through
 * its own Bot API server (big-file mode). Decimal megabytes, the smaller
 * reading, so a file near the line gets a link instead of an error.
 */
export const CLOUD_UPLOAD_BYTES = 50_000_000;
export const BIG_FILE_UPLOAD_BYTES = 2_000_000_000;

/** Telegram's 400 and 413 mean it refused the message itself, not that it was unreachable. */
async function refusedAsRejected<T>(call: Promise<T>): Promise<T> {
  try {
    return await call;
  } catch (err) {
    if (err instanceof GrammyError && (err.error_code === 400 || err.error_code === 413)) throw new MessageRejected(err.description);
    throw err;
  }
}

function keyboard(rows: Button[][]): InlineKeyboard {
  const kb = new InlineKeyboard();
  rows.forEach((row, i) => {
    if (i > 0) kb.row();
    for (const b of row) {
      if (b.url !== undefined) kb.url(b.text, b.url);
      else kb.text(b.text, b.data);
    }
  });
  return kb;
}

function replyMarkup(opts: SendOptions) {
  return opts.forceReply ? { force_reply: true as const } : opts.buttons ? keyboard(opts.buttons) : undefined;
}

function replyParameters(opts: SendOptions) {
  return opts.replyTo ? { message_id: opts.replyTo, allow_sending_without_reply: true } : undefined;
}

const caption = (text: string): string =>
  text.length > MAX_CAPTION ? `${text.slice(0, MAX_CAPTION - CUT_NOTE.length)}${CUT_NOTE}` : text;

export class GrammyMessenger implements Messenger {
  private readonly api: Api;
  private readonly chatId: number;
  readonly maxUploadBytes: number;

  constructor(api: Api, chatId: number, maxUploadBytes = CLOUD_UPLOAD_BYTES) {
    this.api = api;
    this.chatId = chatId;
    this.maxUploadBytes = maxUploadBytes;
  }

  async send(text: string, opts: SendOptions = {}): Promise<number> {
    const body = text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}${CUT_NOTE}` : text;
    const msg = await this.api.sendMessage(this.chatId, body, {
      reply_markup: replyMarkup(opts),
      reply_parameters: replyParameters(opts),
      link_preview_options: { is_disabled: true },
    });
    return msg.message_id;
  }

  async sendVideo(file: LocalFile, opts: VideoOptions): Promise<number> {
    const msg = await refusedAsRejected(
      this.api.sendVideo(this.chatId, new InputFile(file.path, file.filename), {
        caption: caption(opts.caption),
        width: opts.width,
        height: opts.height,
        duration: opts.durationSec === undefined ? undefined : Math.round(opts.durationSec),
        // Starts playing before the whole file has loaded.
        supports_streaming: true,
        reply_markup: replyMarkup(opts),
        reply_parameters: replyParameters(opts),
      }),
    );
    return msg.message_id;
  }

  async sendDocument(file: LocalFile, opts: { caption?: string } = {}): Promise<number> {
    const msg = await refusedAsRejected(
      this.api.sendDocument(this.chatId, new InputFile(file.path, file.filename), {
        caption: opts.caption === undefined ? undefined : caption(opts.caption),
      }),
    );
    return msg.message_id;
  }

  async sendPhoto(file: LocalFile, opts: SendOptions & { caption: string }): Promise<number> {
    const msg = await refusedAsRejected(
      this.api.sendPhoto(this.chatId, new InputFile(file.path, file.filename), {
        caption: caption(opts.caption),
        reply_markup: replyMarkup(opts),
        reply_parameters: replyParameters(opts),
      }),
    );
    return msg.message_id;
  }

  async sendTo(chatId: number, text: string): Promise<void> {
    await this.api.sendMessage(chatId, text, { link_preview_options: { is_disabled: true } });
  }

  async answerButton(callbackId: string, text?: string): Promise<void> {
    await this.api.answerCallbackQuery(callbackId, text ? { text } : undefined);
  }

  // M1 1.7: the order card, edited in place.
  async edit(messageId: number, text: string, opts: Pick<SendOptions, "buttons"> = {}): Promise<void> {
    const body = text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}${CUT_NOTE}` : text;
    try {
      await this.api.editMessageText(this.chatId, messageId, body, {
        reply_markup: opts.buttons ? keyboard(opts.buttons) : undefined,
        link_preview_options: { is_disabled: true },
      });
    } catch (err) {
      if (err instanceof GrammyError && /message is not modified/i.test(err.description)) return;
      if (err instanceof GrammyError && /message (to edit )?not found|message can't be edited/i.test(err.description)) throw new MessageGone(err.description);
      throw err;
    }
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

type GetFileReply = { ok: boolean; description?: string; result?: { file_path?: string } };

export type LocalFilesOptions = {
  fetchFn?: typeof fetch;
  /** One getFile call. Under Node's 5-minute wait for a reply and the server's 500-second idle limit. */
  attemptMs?: number;
  /** How long a file may take in all. Inside the capture stage's 30-minute lease. */
  deadlineMs?: number;
  retryDelayMs?: number;
};

/**
 * Big-file mode. Telegram's Bot API server (--local) fetches the file itself
 * and answers getFile with a path on this machine, so the file is read
 * straight off disk. getFile answers only once the whole file is there, which
 * for a big file can outlast one HTTP request, so it asks again every few
 * minutes: each ask joins the same download, which keeps going in between.
 */
export class LocalTelegramFiles implements TelegramFiles {
  private readonly apiRoot: string;
  private readonly token: string;
  private readonly fetchFn: typeof fetch;
  private readonly attemptMs: number;
  private readonly deadlineMs: number;
  private readonly retryDelayMs: number;
  private readonly paths = new Map<string, string>();

  constructor(apiRoot: string, token: string, opts: LocalFilesOptions = {}) {
    this.apiRoot = apiRoot;
    this.token = token;
    this.fetchFn = opts.fetchFn ?? fetch;
    this.attemptMs = opts.attemptMs ?? 4 * 60_000;
    this.deadlineMs = opts.deadlineMs ?? 25 * 60_000;
    this.retryDelayMs = opts.retryDelayMs ?? 1000;
  }

  async download(fileId: string): Promise<Readable> {
    const path = await this.localPath(fileId);
    this.paths.set(fileId, path);
    try {
      return (await open(path)).createReadStream();
    } catch (err) {
      // The server names the bot's folder after its token, so the path never goes in an error.
      throw new Error(`can't read the downloaded file ${basename(path)}: ${(err as NodeJS.ErrnoException).code ?? errorText(err)}`);
    }
  }

  private async localPath(fileId: string): Promise<string> {
    const url = `${this.apiRoot}/bot${this.token}/getFile?file_id=${encodeURIComponent(fileId)}`;
    const deadline = Date.now() + this.deadlineMs;
    for (;;) {
      let body: GetFileReply;
      try {
        const res = await this.fetchFn(url, { signal: AbortSignal.timeout(this.attemptMs) });
        body = (await res.json()) as GetFileReply;
      } catch (err) {
        // Timed out or dropped: the server is still downloading. Asking again joins that download.
        if (Date.now() >= deadline) {
          throw new Error(`Telegram's server still didn't have the file after ${Math.round(this.deadlineMs / 60_000)} minutes (${errorText(err)})`);
        }
        await sleep(this.retryDelayMs);
        continue;
      }
      const path = body.result?.file_path;
      if (!body.ok || !path) throw new Error(`Telegram getFile failed: ${body.description ?? "no file_path"}`);
      return path;
    }
  }

  async release(fileId: string): Promise<void> {
    const path = this.paths.get(fileId);
    if (!path) return;
    this.paths.delete(fileId);
    // The upload already worked; a file left behind only costs disk until the next deploy.
    await rm(path, { force: true }).catch((err) =>
      console.warn(`Couldn't delete the downloaded file ${basename(path)}: ${(err as NodeJS.ErrnoException).code ?? errorText(err)}`),
    );
  }
}
