// Acceptance test 12 (v2): a landscape video is briefed, then cut: one
// 1080x1920 file per clip in R2, the upload is cut, and /rush sends one video
// card per clip with Approve, Redo and Kill.
import { afterEach, beforeEach, expect, test } from "vitest";
import { clipsOf, getBrief, getUpload } from "../../shared/repo.ts";
import { modelClip, modelOutput } from "../helpers/builders.ts";
import { command, video } from "../helpers/events.ts";
import { success } from "../helpers/fake-agent.ts";
import { LANDSCAPE } from "../helpers/fake-renderer.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

let t: TestApp;
beforeEach(async () => {
  t = await makeTestApp();
});
afterEach(() => t.cleanup());

test("a landscape video is cut into one vertical short per clip, and /rush sends each as a video card", async () => {
  const units = modelClip({ start: 20.0, end: 28.95, hook_line: "We accept gratitude units.", risk_flags: [], flag_notes: [] });
  t.agent.enqueue(success(modelOutput({ clips: [modelClip(), units] })));
  expect(t.renderer.probeResult).toEqual(LANDSCAPE);

  await t.app.handle(video());
  await t.app.drain();

  const sourceId = t.agent.requests[0]?.sourceId ?? "";
  expect((await getUpload(t.db, sourceId)).status).toBe("cut");
  // One download and probe of the source, then one render per clip.
  expect(t.renderer.probes).toHaveLength(1);
  expect(t.renderer.shorts.map((s) => [s.start, s.end])).toEqual([
    [12.4, 21.15],
    [20.0, 28.95],
  ]);
  const brief = await getBrief(t.db, sourceId);
  expect(brief.clips.map((c) => [c.render?.path, c.render?.width, c.render?.height])).toEqual([
    [`cuts/${sourceId}/${sourceId}-c01-r0.mp4`, 1080, 1920],
    [`cuts/${sourceId}/${sourceId}-c02-r0.mp4`, 1080, 1920],
  ]);
  for (const clip of brief.clips) expect(t.blobs.objects.get(clip.render?.path ?? "")?.contentType).toBe("video/mp4");
  expect(t.messenger.texts().at(-1)).toBe("#1 ready: 2 cards. They go out Saturday 9:00, or now with /rush 1.");
  expect(t.messenger.cards()).toEqual([]);

  await t.app.handle(command("rush", "1"));

  const cards = t.messenger.videos();
  expect(cards).toHaveLength(2);
  expect(t.messenger.cards()).toEqual(cards);
  expect(cards.map((c) => c.text.split("\n")[0])).toEqual(["#1-1  Divine Union  0:12.4 to 0:21.1 (8.7s), deadpan", "#1-2  Divine Union  0:20.0 to 0:28.9 (8.9s)"]);
  for (const card of cards) expect(card.opts.buttons?.[0]?.map((b) => b.text)).toEqual(["Approve", "Redo", "Kill"]);
  // Each card carries its own render.
  expect(cards.map((c) => c.file?.bytes)).toEqual(brief.clips.map((c) => c.render?.bytes));
  expect(cards.map((c) => [c.video?.width, c.video?.height])).toEqual([
    [1080, 1920],
    [1080, 1920],
  ]);
  const rows = await clipsOf(t.db, sourceId);
  expect(rows.map((r) => [r.state, r.cardMessageId])).toEqual(cards.map((c) => ["in_review", c.id]));
});
