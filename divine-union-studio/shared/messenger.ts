import type { Readable } from "node:stream";

export type Button = { text: string; data: string };

export type SendOptions = {
  buttons?: Button[][];
  replyTo?: number;
  /** Opens Telegram's reply box, so Rye's answer comes back as a reply. */
  forceReply?: boolean;
};

/** Everything the system says to Rye. There is only one chat: the owner's. */
export interface Messenger {
  /** Returns the Telegram message id. */
  send(text: string, opts?: SendOptions): Promise<number>;
  answerButton(callbackId: string, text?: string): Promise<void>;
}

/** Downloads a file Rye sent to the bot (Telegram caps these at 20 MB). */
export interface TelegramFiles {
  download(fileId: string): Promise<Readable>;
}
