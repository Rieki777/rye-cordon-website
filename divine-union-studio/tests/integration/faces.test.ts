// WP 1.3, spike S5: YuNet through onnxruntime-node on 540p proxy frames at
// 5 fps, timed. The image's verify stage has the model (Dockerfile, pinned
// by SHA-256), so there it must run; elsewhere it skips without the model.
// No face images ship with the repo: this checks the runtime, the decoding
// path end to end and the speed on a picture with no faces (none found);
// face accuracy on a real two-person clip waits for Rye's footage.
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, test } from "vitest";
import { DEFAULT_FACE_MODEL, loadFaceDetector } from "../../stations/09-normalize/faces.ts";
import { MediaTools } from "../../stations/09-normalize/tools.ts";
import { makeSource, mediaTools } from "./media.ts";

const tools = mediaTools();
const model = process.env.FACE_MODEL_PATH?.trim() || DEFAULT_FACE_MODEL;
const required = process.env.DU_REQUIRE_MEDIA_TOOLS === "1";
if (required && !existsSync(model)) throw new Error(`DU_REQUIRE_MEDIA_TOOLS is set, but the face model is not at ${model}`);
const dir = mkdtempSync(path.join(tmpdir(), "faces-it-"));
afterAll(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }));

describe.skipIf(!tools.ffmpeg || !existsSync(model))("faces: YuNet on the CPU (spike S5)", () => {
  test("loads, runs at 5 fps on a 540p proxy, finds no face where there is none, and is fast enough", { timeout: 180_000 }, async () => {
    const src = makeSource(path.join(dir, "noface.mp4"), { width: 960, height: 540, seconds: 6 });
    const { detector, why } = await loadFaceDetector({ width: 960, height: 540 }, model);
    expect(why).toBeNull();
    expect(detector.name).toBe("yunet-2023mar");
    expect(detector.frame).toEqual({ width: 640, height: 360 });
    const media = new MediaTools();
    const times: number[] = [];
    let faces = 0;
    const frames: { f: Buffer; t: number }[] = [];
    await media.frames(src, { fps: 5, ...detector.frame, pixFmt: "bgr24" }, (f, t) => frames.push({ f, t }));
    for (const { f, t } of frames) {
      const started = performance.now();
      faces += (await detector.detect(f, t)).length;
      times.push(performance.now() - started);
    }
    expect(frames.length).toBeGreaterThanOrEqual(29);
    expect(faces).toBe(0);
    const sorted = times.slice(1).sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
    console.log(`YuNet: ${frames.length} frames, median ${median.toFixed(1)} ms a frame (${(1000 / 5 / Math.max(median, 0.01)).toFixed(1)}x real time at 5 fps)`);
    // At 5 fps a frame may take at most 200 ms to keep up with real time.
    expect(median).toBeLessThan(200);
  });
});
