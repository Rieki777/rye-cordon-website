// PLAN.md acceptance test 7 (v1): Approve marks the clip approved and replies
// with copy-ready text: a header naming each field, then one bare message per
// field, so a long-press copies only the text. Rye posts by hand.
import { afterEach, beforeEach, expect, test } from "vitest";
import { clipsOf } from "../../shared/repo.ts";
import { modelOutput } from "../helpers/builders.ts";
import { button, command, video } from "../helpers/events.ts";
import { success } from "../helpers/fake-agent.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

let t: TestApp;
let clipId: string;
beforeEach(async () => {
  t = await makeTestApp();
  t.agent.enqueue(success(modelOutput()));
  await t.app.handle(video());
  await t.app.drain();
  await t.app.handle(command("rush", "1"));
  clipId = (await clipsOf(t.db, t.agent.requests[0]?.sourceId ?? ""))[0]?.clipId ?? "";
  t.messenger.clear();
});
afterEach(() => t.cleanup());

test("Approve replies with bare copy-ready messages, one per field", async () => {
  await t.app.handle(button(`a:${clipId}`));

  expect((await clipsOf(t.db, clipId.slice(0, 26)))[0]?.state).toBe("approved");
  expect(t.messenger.answers).toEqual([{ callbackId: "cb-1", text: "Approved" }]);
  expect(t.messenger.texts()).toEqual([
    "Approved #1-1. Copy-ready, one message each: YouTube Shorts title, YouTube Shorts caption, TikTok caption, Instagram caption.",
    "A Gentle Transmission on the Aura Tax",
    "The aura tax, explained. a comedy ministry",
    "You have been avoiding this video for four lifetimes. #satire",
    "The aura tax is four hundred.\nPer aura.\n#satire",
  ]);
});

test("a second tap on Approve changes nothing", async () => {
  await t.app.handle(button(`a:${clipId}`));
  t.messenger.clear();

  await t.app.handle(button(`a:${clipId}`));

  expect(t.messenger.sent).toHaveLength(0);
  expect(t.messenger.answers).toEqual([{ callbackId: "cb-1", text: "#1-1 is approved; nothing changed." }]);
});
