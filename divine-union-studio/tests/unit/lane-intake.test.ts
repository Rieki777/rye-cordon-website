// Choosing a lane at intake: a hashtag in the caption, note or idea picks
// it; without one, DEFAULT_LANE does, so untagged uploads go where they
// always went. The lane then rides on the brief to the review card.
import { afterEach, expect, test } from "vitest";
import { feedback, uploads } from "../../shared/db/schema.ts";
import type { Sender } from "../../stations/01-capture/telegram.ts";
import { modelOutput } from "../helpers/builders.ts";
import { telegramConfig } from "../helpers/config.ts";
import { button, command, text, video } from "../helpers/events.ts";
import { success } from "../helpers/fake-agent.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

let t: TestApp;
afterEach(() => t.cleanup());

// G6 (2026-12-06): a captioned video is an order now (acceptance 38); a captioned voice memo still lands as an upload, so these use one.
const memo = (over: Parameters<typeof video>[0] = {}) => video({ mime: "audio/mp4", fileName: "memo.m4a", ...over });
const lanes = async () => (await t.db.select().from(uploads)).map((u) => [u.kind, u.lane, u.series]);

test("each hashtag in a caption picks its lane, and the ack says which", async () => {
  t = await makeTestApp();
  const captions = ["forest walk #seeds", "#ship deck day", "#civics town hall", "just me #rye", "#du the aura tax", "no tag at all"];
  for (const [i, caption] of captions.entries()) {
    await t.app.handle(memo({ caption, messageId: 10 + i, fileId: `file-${i}`, fileUniqueId: `uniq-${i}` }));
  }
  expect(await lanes()).toEqual([
    ["media", "regen-civics", null],
    ["media", "regen-civics", "ReGen Ship"],
    ["media", "regen-civics", null],
    ["media", "regen-civics", null],
    ["media", "divine-union", null],
    ["media", "divine-union", null],
  ]);
  const acks = t.messenger.texts().map((m) => m.replace(/\([0-9A-Z]{26}\)/, "(id)"));
  expect(acks).toEqual([
    "Got it. #1 (id) for Regen Civics. Transcribing.",
    "Got it. #2 (id) for Regen Civics: ReGen Ship. Transcribing.",
    "Got it. #3 (id) for Regen Civics. Transcribing.",
    "Got it. #4 (id) for Regen Civics. Transcribing.",
    "Got it. #5 (id) for Divine Union. Transcribing.",
    "Got it. #6 (id) for Divine Union (no lane tag, so the default; tag #civics or #du to choose). Transcribing.",
  ]);
});

test("with no hashtag, DEFAULT_LANE picks the lane", async () => {
  t = await makeTestApp({ config: { defaultLane: "regen-civics" } });
  await t.app.handle(video());
  await t.app.handle(command("idea", "a hedge film"));
  await t.app.handle(video({ caption: "#du", fileId: "file-2", fileUniqueId: "uniq-2", messageId: 5 }));
  expect(await lanes()).toEqual([
    ["media", "regen-civics", null],
    ["idea", "regen-civics", null],
    ["media", "divine-union", null],
  ]);
  expect(t.messenger.texts().at(-1)).toMatch(/^Got it\. #3 \([0-9A-Z]{26}\) for Divine Union\. Transcribing\.$/);
});

test("an idea and a partner's caption pick their lane the same way", async () => {
  const jess: Sender = { chatId: 555, name: "Jess" };
  t = await makeTestApp({ config: telegramConfig({ senderIds: [jess.chatId] }) });
  await t.app.handle(text("#civics an explainer on the land trust", 2));
  await t.app.handle(video({ caption: "#ship the mast", from: jess }));
  expect(await lanes()).toEqual([
    ["idea", "regen-civics", null],
    ["media", "regen-civics", "ReGen Ship"],
  ]);
  expect(t.messenger.find(/^Got it\. #2 \([0-9A-Z]{26}\) from Jess for Regen Civics: ReGen Ship\. Transcribing\.$/)).toBeDefined();
});

test("a later note with a hashtag moves the upload while no card is out", async () => {
  t = await makeTestApp();
  await t.app.handle(video());
  await t.app.handle(text("this one is for #seeds", 2));
  expect(await lanes()).toEqual([["media", "regen-civics", null]]);
  expect(t.messenger.texts().at(-1)).toBe("Added that note to #1. It's in Regen Civics now.");
});

test("the lane rides on the brief to the story brain and the review card", async () => {
  t = await makeTestApp();
  t.agent.enqueue(success(modelOutput({ gold: [] })));
  // A video with no caption, then its line as a note: the clip path (a caption would make it an order).
  await t.app.handle(video());
  await t.app.handle(text("#ship deck day", 2));
  await t.app.drain();
  expect(t.agent.requests[0]?.lane).toBe("regen-civics");
  await t.app.handle(command("rush", "1"));
  const [card] = t.messenger.cards();
  expect(card?.text.split("\n")[0]).toBe("#1-1  Regen Civics: ReGen Ship  0:12.4 to 0:21.1 (8.7s)");
  // Rye's verdict on a Regen Civics card is a Regen Civics review, for Regen Civics lessons only.
  const [clipButton] = card?.opts.buttons?.[0] ?? [];
  await t.app.handle(button(clipButton?.data ?? ""));
  expect((await t.db.select().from(feedback)).map((f) => [f.verdict, f.lane])).toEqual([["approve", "regen-civics"]]);
  t.messenger.clear();
  await t.app.handle(command("orders"));
  expect(t.messenger.texts()[0]?.split("\n")[3]).toBe("#1 video (Regen Civics: ReGen Ship): cut, clips 1 approved");
});

test("when tags pick different lanes, the ack says which won and which was ignored", async () => {
  t = await makeTestApp();
  await t.app.handle(memo({ caption: "#seeds the hedge, not #du" }));
  await t.app.handle(memo({ caption: "#du first, then #civics #rye", fileId: "file-2", fileUniqueId: "uniq-2", messageId: 5 }));
  await t.app.handle(memo({ caption: "link: site.com/#seeds", fileId: "file-3", fileUniqueId: "uniq-3", messageId: 6 }));
  expect(await lanes()).toEqual([
    ["media", "regen-civics", null],
    ["media", "divine-union", null],
    ["media", "divine-union", null],
  ]);
  expect(t.messenger.texts().map((m) => m.replace(/\([0-9A-Z]{26}\)/, "(id)"))).toEqual([
    "Got it. #1 (id) for Regen Civics. Transcribing. Two lanes tagged: went with #seeds, ignored #du.",
    "Got it. #2 (id) for Divine Union. Transcribing. Two lanes tagged: went with #du, ignored #civics and #rye.",
    "Got it. #3 (id) for Divine Union (no lane tag, so the default; tag #civics or #du to choose). Transcribing.",
  ]);
});

test("a note with a lane tag after the cards are out says the lane stays", async () => {
  t = await makeTestApp();
  t.agent.enqueue(success(modelOutput()));
  await t.app.handle(video());
  await t.app.drain();
  await t.app.handle(command("rush", "1"));
  t.messenger.clear();
  await t.app.handle(text("actually #seeds", 20));
  expect(await lanes()).toEqual([["media", "divine-union", null]]);
  expect(t.messenger.texts()).toEqual([
    "Saved the note on #1, but its cards are already out. Use Redo on a card to apply it. The lane stays Divine Union.",
  ]);
});
