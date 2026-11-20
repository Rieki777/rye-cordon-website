// Acceptance test 11: Rye's partner, listed in DU_TELEGRAM_SENDER_IDS, sends
// material to the bot. They get a short receipt; Rye gets the ack naming them
// and, later, the cards. Only Rye runs commands. Anyone not on the list is
// reported to Rye once, and nothing they send is kept.
import { afterEach, beforeEach, expect, test } from "vitest";
import { uploads } from "../../shared/db/schema.ts";
import type { Sender } from "../../stations/01-capture/telegram.ts";
import { modelOutput } from "../helpers/builders.ts";
import { telegramConfig } from "../helpers/config.ts";
import { command, text, video } from "../helpers/events.ts";
import { success } from "../helpers/fake-agent.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

const JESS: Sender = { chatId: 555, name: "Jess" };

let t: TestApp;
beforeEach(async () => {
  t = await makeTestApp({ config: telegramConfig({ senderIds: [JESS.chatId] }) });
});
afterEach(() => t.cleanup());

test("the partner's video gets a receipt, Rye's ack names them, and it is briefed", async () => {
  t.agent.enqueue(success(modelOutput()));
  await t.app.handle(video({ caption: "the late fee bit", from: JESS }));
  expect(t.messenger.sentTo).toEqual([{ chatId: 555, text: "Got it. #1. Rye gets the cards." }]);
  expect(t.messenger.find(/^Got it\. #1 \([0-9A-Z]{26}\) from Jess for Divine Union \(no lane tag, so the default; tag #civics, #rye or #du to choose\)\. Transcribing\.$/)).toBeDefined();
  await t.app.drain();
  const [up] = await t.db.select().from(uploads);
  expect(up?.status).toBe("cut");
  expect(up?.note).toBe("From Jess: the late fee bit");
  expect(t.agent.requests[0]?.prompt).toContain("From Jess: the late fee bit");
});

test("the partner's text is always an idea, never a note on Rye's latest upload", async () => {
  await t.app.handle(video());
  await t.app.handle(text("tighter", 2, null, JESS));
  const rows = await t.db.select().from(uploads);
  expect(rows.map((r) => [r.kind, r.note])).toEqual([
    ["media", null],
    ["idea", null],
  ]);
  expect(t.messenger.sentTo).toEqual([{ chatId: 555, text: "Saved as idea #2." }]);
  expect(t.messenger.find(/^Got it\. #2 \([0-9A-Z]{26}\) from Jess for Divine Union \(no lane tag, so the default; tag #civics, #rye or #du to choose\)\. Saved as an idea\.$/)).toBeDefined();
});

test("the same message id in two chats makes two ideas", async () => {
  await t.app.handle(text("Rye's idea", 7));
  await t.app.handle(text("Jess's idea", 7, null, JESS));
  expect(await t.db.select().from(uploads)).toHaveLength(2);
});

test("a video Rye already sent is caught, and only the partner hears about it", async () => {
  await t.app.handle(video());
  t.messenger.clear();
  await t.app.handle(video({ messageId: 40, fileId: "other-id", from: JESS }));
  expect(await t.db.select().from(uploads)).toHaveLength(1);
  expect(t.messenger.sent).toEqual([]);
  expect(t.messenger.sentTo).toEqual([{ chatId: 555, text: "Already have that one: #1." }]);
});

test("only Rye runs commands", async () => {
  await t.app.handle(command("reel", "", null, JESS));
  expect(t.messenger.sent).toEqual([]);
  expect(t.messenger.sentTo).toEqual([{ chatId: 555, text: "Commands are Rye's. Send video, voice notes, audio, or text." }]);
});

test("someone not on the list is reported to Rye once, and nothing they sent is kept", async () => {
  const sam = { type: "stranger" as const, chatId: 777, name: "Sam", username: "sam" };
  await t.app.handle(sam);
  await t.app.handle(sam);
  expect(t.messenger.texts()).toEqual([
    "Sam (@sam) messaged the bot. Their Telegram ID is 777. To let them send material, add it to DU_TELEGRAM_SENDER_IDS in Railway.",
  ]);
  expect(await t.db.select().from(uploads)).toHaveLength(0);
});

test("a burst of strangers gets five notes, then one line that more came", async () => {
  for (let id = 1; id <= 8; id++) await t.app.handle({ type: "stranger", chatId: 900 + id, name: `S${id}`, username: null });
  const texts = t.messenger.texts();
  expect(texts).toHaveLength(6);
  expect(texts[4]).toBe(
    "S5 messaged the bot. Their Telegram ID is 905. To let them send material, add it to DU_TELEGRAM_SENDER_IDS in Railway.",
  );
  expect(texts[5]).toBe("More people are messaging the bot. No more notes about them today.");
});
