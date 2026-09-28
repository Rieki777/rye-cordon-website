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

/** Downloads a file sent to the bot: up to 20 MB from Telegram's cloud server, up to 2 GB in big-file mode. */
export interface TelegramFiles {
  download(fileId: string): Promise<Readable>;
  /** Called once the file is safely in R2. Big-file mode deletes its local copy. */
  release?(fileId: string): Promise<void>;
}
