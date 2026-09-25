import type { Inbound } from "../../stations/01-capture/telegram.ts";

export function video(over: Partial<Extract<Inbound, { type: "media" }>> = {}): Inbound {
  return {
    type: "media",
    messageId: 1,
    fileId: "file-1",
    fileUniqueId: "uniq-1",
    fileSize: 3_000_000,
    mime: "video/mp4",
    fileName: "take1.mp4",
    caption: null,
    ...over,
  };
}

export const text = (body: string, messageId = 2, replyTo: number | null = null): Inbound => ({
  type: "text",
  messageId,
  text: body,
  replyTo,
});

export const command = (name: string, args = "", replyTo: number | null = null): Inbound => ({
  type: "command",
  messageId: 3,
  name,
  args,
  replyTo,
});

export const button = (data: string): Inbound => ({ type: "button", callbackId: "cb-1", data });
