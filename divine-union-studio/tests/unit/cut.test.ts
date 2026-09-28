import { eq } from "drizzle-orm";
import { existsSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { getJson } from "../../shared/blob.ts";
import { Brief, DEFAULT_EDIT } from "../../shared/contract.ts";
import type { Db } from "../../shared/db/client.ts";
import { briefs, clips, uploads } from "../../shared/db/schema.ts";
import { getBrief, getUpload } from "../../shared/repo.ts";
import { cutRedo, cutStation } from "../../stations/04-cut/station.ts";
import { AURA_TAX, briefOf, ideaOutput, longformOf, modelClip } from "../helpers/builders.ts";
import { createTestDb } from "../helpers/db.ts";
import { FakeRenderer, LANDSCAPE } from "../helpers/fake-renderer.ts";
import { MemoryBlobStore } from "../helpers/fake-storage.ts";
import { seedBriefed } from "../helpers/seed-brief.ts";

let db: Db;
let drop: () => Promise<void>;
beforeAll(async () => ({ db, drop } = await createTestDb()));
afterAll(() => drop());

let blobs: MemoryBlobStore;
let renderer: FakeRenderer;
beforeEach(async () => {
  for (const table of [uploads, clips, briefs]) await db.delete(table);
  blobs = new MemoryBlobStore();
  renderer = new FakeRenderer();
});
const deps = () => ({ db, blobs, renderer });

const RENDER = { duration_sec: 8.75, width: 1080, height: 1920, bytes: 21, rendered_at: "2026-09-28T20:11:02Z" };

/** The aura-tax clip, a second clip on the gratitude units, and a worthwhile long-form. */
function twoClips(sourceId: string): Brief {
  const brief = briefOf(sourceId, { longform: longformOf() });
  const second = modelClip({ start: 20.0, end: 28.95, hook_line: "We accept gratitude units.", risk_flags: [], flag_notes: [] });
  return { ...brief, clips: [...brief.clips, { ...second, clip_id: `${sourceId}-c02`, ext: {} }] };
}

/** A briefed video with its source in R2. */
async function seedVideo(make: (sourceId: string) => Brief = twoClips) {
  const { sourceId } = await seedBriefed(db, blobs, make);
  const up = await getUpload(db, sourceId);
  await blobs.put(up.r2Key, Buffer.from("source video"), up.mime);
  return sourceId;
}

test("a video's clips and long-form are cut from one download, saved in R2 and the brief, and the upload is cut", async () => {
  const sourceId = await seedVideo();

  expect(await cutStation(deps(), sourceId)).toEqual({ rendered: 3 });

  expect(renderer.probes).toHaveLength(1);
  const [first, second] = renderer.shorts;
  const temp = path.dirname(first?.out ?? "");
  expect(first?.source).toBe(path.join(temp, "take.mp4"));
  expect(first).toMatchObject({ start: 12.4, end: 21.15, edit: DEFAULT_EDIT, hook: { line: "There is a tax on your aura.", mode: "spoken" }, probe: LANDSCAPE });
  expect(first?.words).toEqual(AURA_TAX.utterances.flatMap((u) => u.words));
  expect([second?.start, second?.end]).toEqual([20.0, 28.95]);
  expect(renderer.longforms[0]?.segments).toEqual(longformOf().segments);
  expect(existsSync(temp)).toBe(false);

  const brief = await getBrief(db, sourceId);
  expect(brief.clips.map((c) => c.render?.path)).toEqual([`cuts/${sourceId}/${sourceId}-c01-r0.mp4`, `cuts/${sourceId}/${sourceId}-c02-r0.mp4`]);
  for (const clip of brief.clips) {
    const file = blobs.objects.get(clip.render?.path ?? "");
    expect(file?.contentType).toBe("video/mp4");
    expect(clip.render).toMatchObject({ width: 1080, height: 1920, bytes: file?.body.length });
  }
  expect(brief.longform?.render).toMatchObject({
    path: `cuts/${sourceId}/${sourceId}-longform-r0.mp4`,
    srt_path: `cuts/${sourceId}/${sourceId}-longform-r0.srt`,
    width: 1920,
    height: 1080,
  });
  expect(brief.longform?.render?.duration_sec).toBeCloseTo(18);
  expect(blobs.objects.get(brief.longform?.render?.srt_path ?? "")?.contentType).toBe("application/x-subrip");
  expect(Brief.parse(await getJson(blobs, `briefs/${sourceId}.json`))).toEqual(brief);
  expect((await getUpload(db, sourceId)).status).toBe("cut");
});

test("a cut that stopped partway picks up after the last saved file", async () => {
  const sourceId = await seedVideo((id) => {
    const brief = twoClips(id);
    return { ...brief, clips: brief.clips.map((c, i) => (i === 0 ? { ...c, render: { path: `cuts/${id}/${id}-c01-r0.mp4`, ...RENDER } } : c)) };
  });

  expect(await cutStation(deps(), sourceId)).toEqual({ rendered: 2 });

  expect(renderer.shorts.map((s) => s.start)).toEqual([20.0]);
  expect((await getBrief(db, sourceId)).clips[0]?.render).toEqual({ path: `cuts/${sourceId}/${sourceId}-c01-r0.mp4`, ...RENDER });
});

test("a failed render keeps the files already cut, removes the temp folder, and leaves the upload briefed", async () => {
  const sourceId = await seedVideo();
  renderer.failNext(/-c02-/);

  await expect(cutStation(deps(), sourceId)).rejects.toThrow("ffmpeg exited with code 1");

  expect(existsSync(path.dirname(renderer.shorts[1]?.out ?? ""))).toBe(false);
  const brief = await getBrief(db, sourceId);
  expect(brief.clips.map((c) => c.render?.path)).toEqual([`cuts/${sourceId}/${sourceId}-c01-r0.mp4`, undefined]);
  expect((await getUpload(db, sourceId)).status).toBe("briefed");
});

test("a card already out keeps what it has; only waiting cards are cut", async () => {
  const sourceId = await seedVideo();
  // A v1 upload, briefed before the cut existed: Rye already has the text card for clip 1.
  await db.update(clips).set({ state: "in_review", cardMessageId: 7 }).where(eq(clips.clipId, `${sourceId}-c01`));

  expect(await cutStation(deps(), sourceId)).toEqual({ rendered: 2 });
  expect(renderer.shorts.map((s) => s.start)).toEqual([20.0]);
});

test("a v1 long-form with no segments gets no rough cut", async () => {
  const sourceId = await seedVideo((id) => ({ ...twoClips(id), longform: longformOf({ segments: [] }) }));
  expect(await cutStation(deps(), sourceId)).toEqual({ rendered: 2 });
  expect(renderer.longforms).toEqual([]);
  expect((await getBrief(db, sourceId)).longform).not.toHaveProperty("render");
});

test("voice notes, audio files and ideas have no picture: nothing is cut, and the upload is cut", async () => {
  // No source in R2: a download would throw.
  const { sourceId: voice } = await seedBriefed(db, blobs, twoClips, { mime: "audio/ogg", r2Key: "inbox/v/voice.ogg" });
  const { sourceId: idea } = await seedBriefed(db, blobs, (id) => briefOf(id, { ...ideaOutput(), clips: [], duration_sec: 0 }), {
    kind: "idea",
    mime: "text/plain",
    r2Key: "inbox/i/note.txt",
  });

  for (const id of [voice, idea]) {
    expect(await cutStation(deps(), id)).toEqual({ rendered: 0 });
    expect((await getUpload(db, id)).status).toBe("cut");
  }
  expect([renderer.probes, renderer.shorts, renderer.longforms]).toEqual([[], [], []]);
  const brief = await getBrief(db, voice);
  expect(brief.clips.some((c) => c.render)).toBe(false);
  expect(brief.longform).not.toHaveProperty("render");
});

test("a Redo's new clip is cut under the next number and handed back unsaved; with no picture, nothing is cut", async () => {
  const sourceId = await seedVideo();
  const brief = await getBrief(db, sourceId);

  const next = await cutRedo(deps(), await getUpload(db, sourceId), brief, `${sourceId}-c02`, 1);

  expect(renderer.shorts.map((s) => s.start)).toEqual([20.0]);
  expect(existsSync(path.dirname(renderer.shorts[0]?.out ?? ""))).toBe(false);
  expect(next.clips.map((c) => c.render?.path)).toEqual([undefined, `cuts/${sourceId}/${sourceId}-c02-r1.mp4`]);
  expect(blobs.objects.has(`cuts/${sourceId}/${sourceId}-c02-r1.mp4`)).toBe(true);
  expect(await getBrief(db, sourceId)).toEqual(brief);

  const { sourceId: voice } = await seedBriefed(db, blobs, twoClips, { mime: "audio/ogg", r2Key: "inbox/v/voice.ogg" });
  const voiceBrief = await getBrief(db, voice);
  expect(await cutRedo(deps(), await getUpload(db, voice), voiceBrief, `${voice}-c01`, 1)).toEqual(voiceBrief);
  expect(renderer.shorts).toHaveLength(1);
});

test("an abort stops the cut and removes the temp folder", async () => {
  const sourceId = await seedVideo();
  const controller = new AbortController();
  const renderShort = renderer.renderShort.bind(renderer);
  renderer.renderShort = async (req) => {
    const done = await renderShort(req);
    controller.abort(new Error("killed"));
    return done;
  };

  await expect(cutStation(deps(), sourceId, { signal: controller.signal })).rejects.toThrow("killed");

  expect(renderer.shorts).toHaveLength(1);
  expect(existsSync(path.dirname(renderer.shorts[0]?.out ?? ""))).toBe(false);
  expect((await getUpload(db, sourceId)).status).toBe("briefed");
});
