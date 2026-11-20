// WP 1.6b on 1.5's renders table: finished renders only (newest attempt per
// variant, master first), each render's cues.json, and stills scored for
// covers from ffmpeg's frames (sharpness from the Laplacian, the face model's
// largest face).
import { writeFile } from "node:fs/promises";
import { expect, test } from "vitest";
import { putJson } from "../../shared/blob.ts";
import type { FaceDetector } from "../../stations/09-normalize/faces.ts";
import type { MediaTools } from "../../stations/09-normalize/tools.ts";
import type { RenderRow } from "../../stations/14-render/station.ts";
import { RendersTableSource, finishedRenders, sharpnessOf } from "../../stations/16-package/renders.ts";
import { MemoryBlobStore } from "../helpers/fake-storage.ts";

const row = (over: Partial<RenderRow>): RenderRow =>
  ({
    id: "R1",
    pieceId: "O-p01",
    orderId: "O",
    edlVersion: 1,
    variantKey: "9x16-full-h1",
    aspect: "9:16",
    lengthId: "full",
    hookId: "h1",
    role: "master",
    recipeHash: "x".repeat(64),
    attempt: 1,
    tries: 1,
    status: "done",
    platforms: ["tiktok", "youtube_shorts"],
    finalKey: "final/O/O-p01/9x16-full-h1-e1-r1.mp4",
    cuesKey: "review/O/O-p01/9x16-full-h1-e1-r1/cues.json",
    width: 1080,
    height: 1920,
    fps: 30,
    durationSec: 12,
    flags: [],
    createdAt: new Date("2026-11-18T10:00:00Z"),
    updatedAt: new Date("2026-11-18T10:00:00Z"),
    ...over,
  }) as RenderRow;

test("only finished renders, the newest attempt of each variant, the master first; old names resolve", () => {
  const out = finishedRenders([
    row({ id: "V1", role: "variant", variantKey: "16x9-full-h1", platforms: ["youtube_long"] }),
    row({ id: "R1" }),
    row({ id: "R2", attempt: 2 }),
    row({ id: "Q", variantKey: "1x1-full-h1", status: "running", finalKey: null }),
    row({ id: "F", variantKey: "4x5-full-h1", status: "failed" }),
  ]);
  expect(out.map((r) => [r.id, r.role])).toEqual([
    ["R2", "master"],
    ["V1", "variant"],
  ]);
  expect(out[0]!.platforms).toEqual(["tiktok", "youtube_short"]);
  expect(out[0]).toMatchObject({ pieceId: "O-p01", orderId: "O", hookId: "h1", lengthId: "full", width: 1080, height: 1920 });
});

test("sharpness: a flat frame is 0, a checkerboard near 1", () => {
  const w = 16;
  const h = 16;
  const flat = Buffer.alloc(w * h * 3, 128);
  const checks = Buffer.alloc(w * h * 3);
  for (let i = 0; i < w * h; i++) checks.fill(((i % w) + Math.floor(i / w)) % 2 ? 255 : 0, 3 * i, 3 * i + 3);
  expect(sharpnessOf(flat, w, h)).toBe(0);
  expect(sharpnessOf(checks, w, h)).toBeGreaterThan(0.99);
  expect(sharpnessOf(Buffer.from("fake"), w, h)).toBe(0);
});

test("cues come from the render's cues.json; stills are a JPEG in R2 with their sharpness and largest face", async () => {
  const blobs = new MemoryBlobStore();
  const r = finishedRenders([row({})])[0]!;
  await putJson(blobs, r.cuesKey!, { schema: "cues/1", fps: 30, cues: [{ words: [], text: "There is a tax", emphasis: [], start: 0, end: 1, segment: "g1" }] });
  const calls: string[][] = [];
  // One ffmpeg call per time writes both: a JPEG for the still and a 360x640 bgr24 frame (the detector's size for 9:16).
  const tools = {
    ffmpeg: async (args: readonly string[]) => {
      calls.push([...args]);
      await writeFile(args.find((a) => a.endsWith(".bgr"))!, Buffer.alloc(360 * 640 * 3, 90));
      await writeFile(args.at(-1)!, Buffer.from("jpeg"));
      return "";
    },
  } as unknown as MediaTools;
  let loads = 0;
  const detector: FaceDetector = {
    name: "fake",
    frame: { width: 360, height: 640 },
    detect: async (_bgr, t) => [
      { t, x: 0.1, y: 0.1, w: 0.1, h: 0.1, score: 0.9, luma: 0.5, speaker: null },
      { t, x: 0.4, y: 0.3, w: 0.25, h: 0.2, score: 0.8, luma: 0.5, speaker: null },
    ],
  };
  const src = new RendersTableSource({ db: null as never, blobs, tools, resolve: async () => "/in/master.mp4", faces: async () => (loads++, detector) });
  expect((await src.cuesOf(r)).map((c) => c.text)).toEqual(["There is a tax"]);
  const frames = await src.framesAt(r, [1.25, 99]);
  expect(frames.map((f) => [f.timeSec, f.sharpness, f.face])).toEqual([
    [1.25, 0, { x: 0.4, y: 0.3, w: 0.25, h: 0.2 }],
    // A time past the end is held to the last frame.
    [11.967, 0, { x: 0.4, y: 0.3, w: 0.25, h: 0.2 }],
  ]);
  expect(frames[0]!.key).toBe("packages/O/O-p01/e1/stills/R1-1250.jpg");
  expect((await blobs.get(frames[0]!.key)).toString()).toBe("jpeg");
  // One call per time, both outputs; the face model loaded once for the job.
  expect(calls).toHaveLength(2);
  expect(calls[0]!.slice(0, 8)).toEqual(["-ss", "1.250", "-i", "/in/master.mp4", "-map", "0:v:0", "-frames:v", "1"]);
  expect(calls[0]!.at(-1)).toMatch(/1\.250\.jpg$/);
  expect(calls[0]).toContain("scale=360:640");
  await src.framesAt(r, [2]);
  expect(loads).toBe(1);
});
