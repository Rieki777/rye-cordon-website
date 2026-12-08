// Acceptance test 15 (v2): a worthwhile long-form with segments gets a
// 1920x1080 rough cut; its card is a video; Approve sends the copy-ready text
// and the SRT file. Nothing publishes without that Approve (CLAUDE.md rule 3).
import { afterEach, beforeEach, expect, test } from "vitest";
import { getBrief } from "../../shared/repo.ts";
import { longformOf, modelOutput } from "../helpers/builders.ts";
import { button, command, video } from "../helpers/events.ts";
import { success } from "../helpers/fake-agent.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

let t: TestApp;
beforeEach(async () => {
  t = await makeTestApp();
});
afterEach(() => t.cleanup());

test("a worthwhile long-form gets a rough cut and a video card, and Approve sends its text and the SRT", async () => {
  t.agent.enqueue(success(modelOutput({ longform: longformOf() })));
  await t.app.handle(video());
  await t.app.drain();

  const sourceId = t.agent.requests[0]?.sourceId ?? "";
  expect(t.renderer.longforms.map((l) => l.segments)).toEqual([longformOf().segments]);
  const render = (await getBrief(t.db, sourceId)).longform?.render;
  expect(render).toMatchObject({
    path: `cuts/${sourceId}/${sourceId}-longform-r0.mp4`,
    srt_path: `cuts/${sourceId}/${sourceId}-longform-r0.srt`,
    width: 1920,
    height: 1080,
  });
  expect(t.blobs.objects.get(render?.srt_path ?? "")?.contentType).toBe("application/x-subrip");
  expect(t.messenger.texts().at(-1)).toBe("#1 ready: 2 cards. They go out Saturday 9:00, or now with /rush 1.");

  await t.app.handle(command("rush", "1"));

  const card = t.messenger.videos().find((c) => c.text.startsWith("#1-long"));
  expect(card?.text.split("\n").slice(0, 6)).toEqual(["#1-long  Divine Union  rough cut, 0:18", "Titles:", "1. A", "2. B", "3. C", "Edit notes: e"]);
  expect(card?.opts.buttons?.[0]?.map((b) => b.text)).toEqual(["Approve", "Kill"]);
  expect([card?.video?.width, card?.video?.height, card?.file?.bytes]).toEqual([1920, 1080, render?.bytes]);

  t.messenger.clear();
  await t.app.handle(button(`a:${sourceId}-long`));

  expect(t.messenger.texts()).toEqual([
    "Approved #1-long. Copy-ready, one message each: title option 1, title option 2, title option 3, description. Then the thumbnail ideas.",
    "A",
    "B",
    "C",
    "d. Field Adjacency from $111,111.",
    "Thumbnail ideas:\n- t",
    "Captions for YouTube: upload this .srt",
  ]);
  const [srt] = t.messenger.documents();
  expect(srt?.file).toMatchObject({ filename: "divine-union-1-long.srt", bytes: t.blobs.objects.get(render?.srt_path ?? "")?.body.length });
});
