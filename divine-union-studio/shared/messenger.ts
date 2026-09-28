import type { Readable } from "node:stream";

export type Button = { text: string; data: string };

export type SendOptions = {
  buttons?: Button[][];
  replyTo?: number;
  /** Opens Telegram's reply box, so Rye's answer comes back as a reply. */
  forceReply?: boolean;
};

/** Telegram's limit on a video's or a file's caption. */
export const MAX_CAPTION = 1024;

/** A file on this machine to send, such as a render fetched from R2. filename is the name Rye sees. */
export type LocalFile = { path: string; filename?: string };

export type VideoOptions = SendOptions & { caption: string; width?: number; height?: number; durationSec?: number };

/**
 * Telegram refused the message itself (a bad or oversized file), so sending
 * it again won't help. A network or server error stays a plain Error.
 */
export class MessageRejected extends Error {}

/** Everything the system says. Acks, cards, and alerts all go to Rye's chat. */
export interface Messenger {
  /** To Rye. Returns the Telegram message id. */
  send(text: string, opts?: SendOptions): Promise<number>;
  /** A video Rye can watch in place, such as a review card. Returns the Telegram message id. */
  sendVideo(file: LocalFile, opts: VideoOptions): Promise<number>;
  /** A file, such as a long-form's captions. Returns the Telegram message id. */
  sendDocument(file: LocalFile, opts?: { caption?: string }): Promise<number>;
  /** The biggest file the bot can send: 50 MB through Telegram's cloud server, 2000 MB in big-file mode. */
  readonly maxUploadBytes: number;
  /** A one-line receipt in someone else's chat, such as Rye's partner's. */
  sendTo(chatId: number, text: string): Promise<void>;
  answerButton(callbackId: string, text?: string): Promise<void>;
}

/** Downloads a file sent to the bot: up to 20 MB from Telegram's cloud server, up to 2 GB in big-file mode. */
export interface TelegramFiles {
  download(fileId: string): Promise<Readable>;
  /** Called once the file is safely in R2. Big-file mode deletes its local copy. */
  release?(fileId: string): Promise<void>;
}
