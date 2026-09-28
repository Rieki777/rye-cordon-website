import { Readable } from "node:stream";
import type { Messenger, SendOptions, TelegramFiles } from "../../shared/messenger.ts";

export type SentMessage = { id: number; text: string; opts: SendOptions };

export class FakeMessenger implements Messenger {
  readonly sent: SentMessage[] = [];
  /** Receipts sent to chats other than Rye's. */
  readonly sentTo: { chatId: number; text: string }[] = [];
  readonly answers: { callbackId: string; text?: string }[] = [];
  private nextId = 1000;
  private failing: RegExp | null = null;

  /** The next send whose text matches throws, as Telegram does on a network error. */
  failNext(pattern: RegExp): void {
    this.failing = pattern;
  }

  async send(text: string, opts: SendOptions = {}): Promise<number> {
    if (this.failing?.test(text)) {
      this.failing = null;
      throw new Error("Telegram: 502 Bad Gateway");
    }
    const id = this.nextId++;
    this.sent.push({ id, text, opts });
    return id;
  }

  async sendTo(chatId: number, text: string): Promise<void> {
    this.sentTo.push({ chatId, text });
  }

  async answerButton(callbackId: string, text?: string): Promise<void> {
    this.answers.push({ callbackId, text });
  }

  texts(): string[] {
    return this.sent.map((m) => m.text);
  }

  find(pattern: RegExp): SentMessage | undefined {
    return this.sent.find((m) => pattern.test(m.text));
  }

  cards(): SentMessage[] {
    return this.sent.filter((m) => m.opts.buttons !== undefined);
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
