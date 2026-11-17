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

const lanes = async () => (await t.db.select().from(uploads)).map((u) => [u.kind, u.lane, u.series]);

test("each hashtag in a caption picks its lane, and the ack says which", async () => {
  t = await makeTestApp();
  const captions = ["forest walk #seeds", "#ship deck day", "#civics town hall", "just me #rye", "#du the aura tax", "no tag at all"];
  for (const [i, caption] of captions.entries()) {
    await t.app.handle(video({ caption, messageId: 10 + i, fileId: `file-${i}`, fileUniqueId: `uniq-${i}` }));
  }
  expect(await lanes()).toEqual([
    ["media", "seeds", null],
    ["media", "seeds", "ReGen Ship"],
    ["media", "regen-civics", null],
    ["media", "rye", null],
    ["media", "divine-union", null],
    ["media", "divine-union", null],
  ]);
  const acks = t.messenger.texts().map((m) => m.replace(/\([0-9A-Z]{26}\)/, "(id)"));
  expect(acks).toEqual([
    "Got it. #1 (id) for SEEDS. Transcribing.",
    "Got it. #2 (id) for SEEDS: ReGen Ship. Transcribing.",
    "Got it. #3 (id) for Regen Civics. Transcribing.",
    "Got it. #4 (id) for Rye. Transcribing.",
    "Got it. #5 (id). Transcribing.",
    "Got it. #6 (id). Transcribing.",
  ]);
});

test("with no hashtag, DEFAULT_LANE picks the lane", async () => {
  t = await makeTestApp({ config: { defaultLane: "seeds" } });
  await t.app.handle(video());
  await t.app.handle(command("idea", "a hedge film"));
  await t.app.handle(video({ caption: "#du", fileId: "file-2", fileUniqueId: "uniq-2", messageId: 5 }));
  expect(await lanes()).toEqual([
    ["media", "seeds", null],
    ["idea", "seeds", null],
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
    ["media", "seeds", "ReGen Ship"],
  ]);
  expect(t.messenger.find(/^Got it\. #2 \([0-9A-Z]{26}\) from Jess for SEEDS: ReGen Ship\. Transcribing\.$/)).toBeDefined();
});

test("a later note with a hashtag moves the upload while no card is out", async () => {
  t = await makeTestApp();
  await t.app.handle(video());
  await t.app.handle(text("this one is for #seeds", 2));
  expect(await lanes()).toEqual([["media", "seeds", null]]);
  expect(t.messenger.texts().at(-1)).toBe("Added that note to #1. It's in SEEDS now.");
});

test("the lane rides on the brief to the story brain and the review card", async () => {
  t = await makeTestApp();
  t.agent.enqueue(success(modelOutput({ gold: [] })));
  await t.app.handle(video({ caption: "#ship deck day" }));
  await t.app.drain();
  expect(t.agent.requests[0]?.lane).toBe("seeds");
  await t.app.handle(command("rush", "1"));
  const [card] = t.messenger.cards();
  expect(card?.text.split("\n")[0]).toBe("#1-1  SEEDS: ReGen Ship  0:12.4 to 0:21.1 (8.7s)");
  // Rye's verdict on a SEEDS card is a SEEDS review, for SEEDS lessons only.
  const [clipButton] = card?.opts.buttons?.[0] ?? [];
  await t.app.handle(button(clipButton?.data ?? ""));
  expect((await t.db.select().from(feedback)).map((f) => [f.verdict, f.lane])).toEqual([["approve", "seeds"]]);
  t.messenger.clear();
  await t.app.handle(command("status"));
  expect(t.messenger.texts()[0]?.split("\n")[1]).toBe("#1 video (SEEDS: ReGen Ship): cut, clips 1 approved");
});
