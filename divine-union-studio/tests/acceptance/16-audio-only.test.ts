// Acceptance test 16 (v2): a voice note has no picture, so nothing is
// rendered. It still passes through the cut, and /rush sends its text cards.
import { afterEach, beforeEach, expect, test } from "vitest";
import { clipsOf, getBrief, getUpload } from "../../shared/repo.ts";
import { longformOf, modelOutput } from "../helpers/builders.ts";
import { command, video } from "../helpers/events.ts";
import { success } from "../helpers/fake-agent.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

let t: TestApp;
beforeEach(async () => {
  t = await makeTestApp();
});
afterEach(() => t.cleanup());

test("a voice note gets text cards and no render", async () => {
  t.agent.enqueue(success(modelOutput({ longform: longformOf() })));

  await t.app.handle(video({ mime: "audio/ogg", fileName: null }));
  await t.app.drain();

  const sourceId = t.agent.requests[0]?.sourceId ?? "";
  expect((await getUpload(t.db, sourceId)).status).toBe("cut");
  expect([t.renderer.probes, t.renderer.shorts, t.renderer.longforms]).toEqual([[], [], []]);
  expect([...t.blobs.objects.keys()].filter((key) => key.startsWith("cuts/"))).toEqual([]);
  const brief = await getBrief(t.db, sourceId);
  expect(brief.clips[0]).not.toHaveProperty("render");
  expect(brief.longform).not.toHaveProperty("render");
  expect(t.messenger.texts()).toContain("#1 ready: 2 cards. They go out Saturday 9:00, or now with /rush 1.");

  await t.app.handle(command("rush", "1"));

  expect(t.messenger.videos()).toEqual([]);
  const cards = t.messenger.cards();
  expect(cards.map((c) => [c.kind, c.text.split("\n")[0]])).toEqual([
    ["text", "#1-long  Divine Union  long-form, about 8 min"],
    ["text", "#1-1  Divine Union  0:12.4 to 0:21.1 (8.7s), deadpan"],
  ]);
  // The v1 card, with the captions to post.
  expect(cards[1]?.text).toContain("TikTok: You have been avoiding this video for four lifetimes. #satire");
  expect((await clipsOf(t.db, sourceId)).map((c) => c.state)).toEqual(["in_review", "in_review"]);
});
