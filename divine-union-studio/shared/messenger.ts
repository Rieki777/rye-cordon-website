import type { Readable } from "node:stream";

export type Button = { text: string; data: string };

export type SendOptions = {
  buttons?: Button[][];
  replyTo?: number;
  /** Opens Telegram's reply box, so Rye's answer comes back as a reply. */
  forceReply?: boolean;
};

/** Everything the system says. Acks, cards, and alerts all go to Rye's chat. */
export interface Messenger {
  /** To Rye. Returns the Telegram message id. */
  send(text: string, opts?: SendOptions): Promise<number>;
  /** A one-line receipt in someone else's chat, such as Rye's partner's. */
  sendTo(chatId: number, text: string): Promise<void>;
  answerButton(callbackId: string, text?: string): Promise<void>;
}

/** Downloads a file Rye sent to the bot (Telegram caps these at 20 MB). */
export interface TelegramFiles {
  download(fileId: string): Promise<Readable>;
}
