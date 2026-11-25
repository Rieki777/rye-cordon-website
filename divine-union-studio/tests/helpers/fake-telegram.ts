import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { MessageGone, MessageRejected, type LocalFile, type Messenger, type SendOptions, type TelegramFiles, type VideoOptions } from "../../shared/messenger.ts";

/** A file as it was when sent. Cards delete their temp files right after, so its size is read at once. */
export type SentFile = LocalFile & { bytes: number };

export type SentMessage = {
  id: number;
  kind: "text" | "video" | "document" | "photo";
  /** The message, or a video's or document's caption. */
  text: string;
  opts: SendOptions;
  file?: SentFile;
  video?: { width?: number; height?: number; durationSec?: number };
};

export class FakeMessenger implements Messenger {
  readonly sent: SentMessage[] = [];
  /** Receipts sent to chats other than Rye's. */
  readonly sentTo: { chatId: number; text: string }[] = [];
  readonly answers: { callbackId: string; text?: string }[] = [];
  /** Telegram's cloud server. Lower it to see what happens to a file too big to send. */
  maxUploadBytes = 50_000_000;
  private nextId = 1000;
  private failing: RegExp | null = null;
  private refusal: string | null = null;

  /** The next send whose text (or caption) matches throws, as Telegram does on a network error. */
  failNext(pattern: RegExp): void {
    this.failing = pattern;
  }

  /** The next video is refused, as Telegram refuses a bad or oversized file. */
  rejectNextVideo(description: string): void {
    this.refusal = description;
  }

  private record(message: Omit<SentMessage, "id">): number {
    if (this.failing?.test(message.text)) {
      this.failing = null;
      throw new Error("Telegram: 502 Bad Gateway");
    }
    const id = this.nextId++;
    this.sent.push({ id, ...message });
    return id;
  }

  async send(text: string, opts: SendOptions = {}): Promise<number> {
    return this.record({ kind: "text", text, opts });
  }

  async sendVideo(file: LocalFile, opts: VideoOptions): Promise<number> {
    if (this.refusal !== null) {
      const description = this.refusal;
      this.refusal = null;
      throw new MessageRejected(description);
    }
    const { caption, width, height, durationSec, ...rest } = opts;
    const { size } = await stat(file.path);
    return this.record({ kind: "video", text: caption, opts: rest, file: { ...file, bytes: size }, video: { width, height, durationSec } });
  }

  async sendDocument(file: LocalFile, opts: { caption?: string } = {}): Promise<number> {
    const { size } = await stat(file.path);
    return this.record({ kind: "document", text: opts.caption ?? "", opts: {}, file: { ...file, bytes: size } });
  }

  async sendPhoto(file: LocalFile, opts: SendOptions & { caption: string }): Promise<number> {
    const { caption, ...rest } = opts;
    const { size } = await stat(file.path);
    return this.record({ kind: "photo", text: caption, opts: rest, file: { ...file, bytes: size } });
  }

  async sendTo(chatId: number, text: string): Promise<void> {
    this.sentTo.push({ chatId, text });
  }

  async answerButton(callbackId: string, text?: string): Promise<void> {
    this.answers.push({ callbackId, text });
  }

  /** Every edit, in order (M1 1.7: the order card). The message itself changes in sent too. */
  readonly edits: { id: number; text: string }[] = [];
  /** Message ids that are gone: editing one throws MessageGone. */
  readonly gone = new Set<number>();

  async edit(messageId: number, text: string, opts: Pick<SendOptions, "buttons"> = {}): Promise<void> {
    const msg = this.sent.find((m) => m.id === messageId);
    if (!msg || this.gone.has(messageId)) throw new MessageGone(`message ${messageId} to edit not found`);
    this.edits.push({ id: messageId, text });
    msg.text = text;
    msg.opts = { ...msg.opts, buttons: opts.buttons };
  }

  texts(): string[] {
    return this.sent.map((m) => m.text);
  }

  find(pattern: RegExp): SentMessage | undefined {
    return this.sent.find((m) => pattern.test(m.text));
  }

  /** Everything sent with buttons: text cards and video cards. */
  cards(): SentMessage[] {
    return this.sent.filter((m) => m.opts.buttons !== undefined);
  }

  videos(): SentMessage[] {
    return this.sent.filter((m) => m.kind === "video");
  }

  documents(): SentMessage[] {
    return this.sent.filter((m) => m.kind === "document");
  }

  clear(): void {
    this.sent.length = 0;
    this.sentTo.length = 0;
    this.answers.length = 0;
  }
}

export class FakeTelegramFiles implements TelegramFiles {
  readonly files = new Map<string, Buffer>();
  /** Files too big to hold in memory, made on demand. */
  readonly streams = new Map<string, () => Readable>();
  readonly released: string[] = [];

  async download(fileId: string): Promise<Readable> {
    const make = this.streams.get(fileId);
    if (make) return make();
    const file = this.files.get(fileId);
    if (!file) throw new Error(`FakeTelegramFiles: no file ${fileId}`);
    return Readable.from([file]);
  }

  async release(fileId: string): Promise<void> {
    this.released.push(fileId);
  }
}
