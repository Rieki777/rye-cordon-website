import { Bot } from "grammy";
import type { Message, Update } from "grammy/types";
import { expect, test } from "vitest";
import { registerTelegramEar, toInbound, type Inbound } from "../../stations/01-capture/telegram.ts";

const OWNER = 4242;
const base = { message_id: 10, date: 0, chat: { id: OWNER, type: "private" as const, first_name: "Rye" } };
const msg = (extra: Partial<Message>): Message => ({ ...base, ...extra }) as Message;

test("video, round video, voice, and audio become media", () => {
  expect(toInbound(msg({ video: { file_id: "v", file_unique_id: "vu", width: 1, height: 1, duration: 30, file_size: 9, mime_type: "video/mp4" }, caption: "cut it hard" }))).toEqual({
    type: "media", messageId: 10, fileId: "v", fileUniqueId: "vu", fileSize: 9, mime: "video/mp4", fileName: null, caption: "cut it hard",
  });
  expect(toInbound(msg({ video_note: { file_id: "n", file_unique_id: "nu", length: 1, duration: 5 } }))).toMatchObject({ type: "media", mime: "video/mp4" });
  expect(toInbound(msg({ voice: { file_id: "o", file_unique_id: "ou", duration: 5, mime_type: "audio/ogg" } }))).toMatchObject({ type: "media", mime: "audio/ogg" });
});

test("a video sent as a file counts; a photo does not", () => {
  expect(toInbound(msg({ document: { file_id: "d", file_unique_id: "du", mime_type: "video/quicktime", file_name: "take.mov" } }))).toMatchObject({ type: "media", fileName: "take.mov" });
  expect(toInbound(msg({ photo: [{ file_id: "p", file_unique_id: "pu", width: 1, height: 1 }] }))).toEqual({ type: "unsupported", messageId: 10 });
});

test("commands drop the bot mention; replies keep the replied-to id", () => {
  const reply = msg({ message_id: 5 });
  expect(toInbound(msg({ text: "/rush@DivineUnionBot 42", reply_to_message: reply as never }))).toEqual({
    type: "command", messageId: 10, name: "rush", args: "42", replyTo: 5,
  });
  expect(toInbound(msg({ text: "the aura tax bit" }))).toEqual({ type: "text", messageId: 10, text: "the aura tax bit", replyTo: null });
});

test("updates from anyone but the owner never reach a handler", async () => {
  const bot = new Bot("123:test", { botInfo: { id: 1, is_bot: true, first_name: "DU", username: "DivineUnionBot", can_join_groups: false, can_read_all_group_messages: false, supports_inline_queries: false, can_connect_to_business: false, has_main_web_app: false } as never });
  bot.api.config.use(async () => ({ ok: true, result: true }) as never);
  const seen: Inbound[] = [];
  registerTelegramEar(bot, OWNER, async (i) => void seen.push(i));
  const update = (chatId: number, id: number) =>
    ({ update_id: id, message: { ...base, chat: { ...base.chat, id: chatId }, text: "hello" } }) as unknown as Update;
  await bot.handleUpdate(update(999, 1));
  await bot.handleUpdate(update(OWNER, 2));
  expect(seen).toEqual([{ type: "text", messageId: 10, text: "hello", replyTo: null }]);
});
