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

const PARTNER = 555;

/** A bot wired to the ear, and every event the ear hands on. */
function ear() {
  const bot = new Bot("123:test", { botInfo: { id: 1, is_bot: true, first_name: "DU", username: "DivineUnionBot", can_join_groups: false, can_read_all_group_messages: false, supports_inline_queries: false, can_connect_to_business: false, has_main_web_app: false } as never });
  bot.api.config.use(async () => ({ ok: true, result: true }) as never);
  const seen: Inbound[] = [];
  registerTelegramEar(bot, { ownerChatId: OWNER, senderIds: [PARTNER] }, async (i) => void seen.push(i));
  return { bot, seen };
}

let nextUpdate = 1;
function message(chat: { id: number; type: "private" | "group" }, from: { first_name: string; username?: string }): Update {
  return {
    update_id: nextUpdate++,
    message: { ...base, chat: { ...chat, first_name: from.first_name }, from: { id: chat.id, is_bot: false, ...from }, text: "hello" },
  } as unknown as Update;
}

test("Rye's chat comes through untouched", async () => {
  const { bot, seen } = ear();
  await bot.handleUpdate(message({ id: OWNER, type: "private" }, { first_name: "Rye" }));
  expect(seen).toEqual([{ type: "text", messageId: 10, text: "hello", replyTo: null }]);
});

test("a listed sender's messages come through tagged with who sent them", async () => {
  const { bot, seen } = ear();
  await bot.handleUpdate(message({ id: PARTNER, type: "private" }, { first_name: "Jess" }));
  expect(seen).toEqual([{ type: "text", messageId: 10, text: "hello", replyTo: null, from: { chatId: PARTNER, name: "Jess" } }]);
});

test("anyone else in a private chat is reported by name and ID, and nothing they sent is read", async () => {
  const { bot, seen } = ear();
  await bot.handleUpdate(message({ id: 999, type: "private" }, { first_name: "Sam", username: "sam" }));
  expect(seen).toEqual([{ type: "stranger", chatId: 999, name: "Sam", username: "sam" }]);
});

test("groups never reach a handler", async () => {
  const { bot, seen } = ear();
  await bot.handleUpdate(message({ id: -100, type: "group" }, { first_name: "Sam" }));
  expect(seen).toEqual([]);
});
