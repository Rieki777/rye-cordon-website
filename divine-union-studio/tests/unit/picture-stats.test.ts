// WP 1.3: picture statistics for analyze (picture-stats.ts) and the faces fallback.
import { describe, expect, test } from "vitest";
import { YunetDetector, boxLuma, decodeYunet, detectorFrame, loadFaceDetector, nms, speakerAt, withSpeakers, yunetTensor } from "../../stations/09-normalize/faces.ts";
import { parseIntegrated, parseMetadataPrint, parseSilences } from "../../stations/09-normalize/analyze.ts";
import { MOTION_H, MOTION_W, frameStat, motionPlane, noiseSigma, phaseShift, shakeOf, shotsOf } from "../../stations/09-normalize/picture-stats.ts";
import { rng } from "../helpers/signals.ts";

/** A textured gray image, shifted by (sx, sy). */
function texture(w: number, h: number, sx: number, sy: number): Buffer {
  const b = Buffer.alloc(w * h);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const x = i - sx;
      const y = j - sy;
      b[j * w + i] = Math.round(128 + 50 * Math.sin(x * 0.31 + y * 0.17) + 40 * Math.cos(x * 0.13 - y * 0.29) + 20 * Math.sin(x * y * 0.003));
    }
  }
  return b;
}

describe("motion", () => {
  test("phase correlation recovers a known shift", () => {
    const w = MOTION_W;
    const h = MOTION_H + 8;
    const a = motionPlane(texture(w, h, 0, 0), w, h);
    const b = motionPlane(texture(w, h, 3, -2), w, h);
    const s = phaseShift(a, b);
    expect([s.dx, s.dy]).toEqual([3, -2]);
  });

  test("shake: a steady pan is 0, jitter is not", () => {
    const pan = Array.from({ length: 60 }, () => ({ dx: 2, dy: 0 }));
    const r = rng(3);
    const jitter = Array.from({ length: 60 }, () => ({ dx: Math.round((r() - 0.5) * 8), dy: Math.round((r() - 0.5) * 6) }));
    expect(shakeOf(pan)).toBe(0);
    expect(shakeOf(jitter)).toBeGreaterThan(0.01);
  });
});

describe("frames and shots", () => {
  test("noise: a flat frame is 0, a noisy one is about its sigma", () => {
    const w = 160, h = 90;
    const flat = new Float32Array(w * h).fill(100);
    expect(noiseSigma(flat, w, h)).toBe(0);
    const r = rng(9);
    const noisy = flat.map(() => 100 + (r() + r() + r() + r() + r() + r() - 3) * 10 * Math.SQRT2);
    expect(noiseSigma(noisy, w, h)).toBeGreaterThan(6);
    expect(noiseSigma(noisy, w, h)).toBeLessThan(14);
  });

  test("a warm frame's means and center luma", () => {
    const w = 8, h = 4;
    const rgb = Buffer.alloc(w * h * 3);
    for (let k = 0; k < w * h; k++) rgb.set([200, 150, 100], k * 3);
    const s = frameStat(rgb, w, h, 1.5);
    expect(s).toMatchObject({ t: 1.5, r: 0.7843, g: 0.5882, b: 0.3922 });
    expect(s.centerLuma).toBeCloseTo(s.luma, 3);
    expect(s.p99).toBeCloseTo(s.luma, 1);
  });

  test("p99: the luma only 1% of the pixels pass", () => {
    const w = 10, h = 10;
    const rgb = Buffer.alloc(w * h * 3, 50);
    // One pixel in a hundred is white: p99 lands on it.
    rgb.fill(255, 0, 3);
    expect(frameStat(rgb, w, h, 0).p99).toBe(1);
    rgb.fill(50, 0, 3);
    expect(frameStat(rgb, w, h, 0).p99).toBeCloseTo(50 / 255, 3);
  });

  test("shots split at scene cuts and take their frames' medians", () => {
    const stats = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5].map((t) => ({ t, r: t < 2 ? 0.6 : 0.3, g: 0.5, b: 0.4, luma: t < 2 ? 0.6 : 0.2, centerLuma: 0.5, p99: t < 2 ? 0.9 : 0.5, noise: t < 2 ? 2 : 9 }));
    const shots = shotsOf(4, [2], stats, [{ t: 0.1, dx: 0, dy: 0 }], [{ t: 2.5, luma: 0.31 }, { t: 3, luma: 0.35 }, { t: 3.5, luma: 0.33 }]);
    expect(shots.map((s) => [s.start, s.end, s.luma, s.noise, s.p99, s.faceLuma])).toEqual([[0, 2, 0.6, 2, 0.9, null], [2, 4, 0.2, 9, 0.5, 0.33]]);
  });
});

describe("parsers", () => {
  test("metadata print, silences, integrated loudness", () => {
    const meta = "frame:0    pts:0       pts_time:0\nlavfi.r128.M=-23.5\nframe:1    pts:4800    pts_time:0.1\nlavfi.r128.M=-21\n";
    expect(parseMetadataPrint(meta, "lavfi.r128.M")).toEqual([{ t: 0, value: -23.5 }, { t: 0.1, value: -21 }]);
    const log = "[silencedetect @ 0x1] silence_start: -0.01\n[silencedetect @ 0x1] silence_end: 1.2 | silence_duration: 1.2\n[silencedetect @ 0x1] silence_start: 4\n";
    expect(parseSilences(log)).toEqual([{ start: 0, end: 1.2 }]);
    expect(parseIntegrated("t: 1 ...\n  Integrated loudness:\n    I:         -19.4 LUFS\n    Threshold: -29.6 LUFS")).toBe(-19.4);
  });
});

describe("faces fallback", () => {
  const utt = [{ start: 0, end: 2, speaker: 0 }, { start: 2, end: 4, speaker: 1 }];
  test("the speaker at a time comes from diarization", () => {
    expect(speakerAt(utt, 2.5)).toBe(1);
    expect(speakerAt(utt, 9)).toBeNull();
  });
  test("one face gets the speaker; two faces at once get none (fit framing)", () => {
    const one = withSpeakers([{ t: 1, x: 0.4, y: 0.3, w: 0.2, h: 0.3, score: 0.9, luma: 0.4, speaker: null }], utt);
    expect(one[0]!.speaker).toBe(0);
    const two = withSpeakers([
      { t: 3, x: 0.1, y: 0.3, w: 0.2, h: 0.3, score: 0.9, luma: 0.4, speaker: null },
      { t: 3, x: 0.6, y: 0.3, w: 0.2, h: 0.3, score: 0.9, luma: 0.4, speaker: null },
    ], utt);
    expect(two.map((f) => f.speaker)).toEqual([null, null]);
  });
});

describe("YuNet (spike S5)", () => {
  /** YuNet's outputs with one strong anchor: stride 16, grid cell (col 10, row 5), a 64 x 80 box centered there. */
  function outputs(score = 0.95): Record<string, { data: Float32Array }> {
    const out: Record<string, { data: Float32Array }> = {};
    for (const s of [8, 16, 32]) {
      const n = (640 / s) ** 2;
      out[`cls_${s}`] = { data: new Float32Array(n) };
      out[`obj_${s}`] = { data: new Float32Array(n) };
      out[`bbox_${s}`] = { data: new Float32Array(n * 4) };
      out[`kps_${s}`] = { data: new Float32Array(n * 10) };
    }
    const i = 5 * 40 + 10;
    out.cls_16!.data[i] = score;
    out.obj_16!.data[i] = score;
    out.bbox_16!.data.set([0.5, 0.5, Math.log(4), Math.log(5)], i * 4);
    // A weaker near-duplicate in the next cell: NMS drops it.
    out.cls_16!.data[i + 1] = 0.8;
    out.obj_16!.data[i + 1] = 0.8;
    out.bbox_16!.data.set([-0.4, 0.5, Math.log(4), Math.log(5)], (i + 1) * 4);
    return out;
  }

  test("decoding follows OpenCV's FaceDetectorYN: score sqrt(cls*obj), center (col + dx) * stride, size exp(dw) * stride", () => {
    const boxes = decodeYunet(outputs());
    expect(boxes).toHaveLength(1);
    const b = boxes[0]!;
    expect(b.score).toBeCloseTo(0.95, 5);
    expect([b.x1, b.y1, b.x2, b.y2].map((v) => Math.round(v))).toEqual([136, 48, 200, 128]);
    // Under the 0.6 line the strong anchor drops out; the 0.8 one alone is left.
    expect(decodeYunet(outputs(0.5)).map((x) => Math.round(x.score * 10) / 10)).toEqual([0.8]);
  });

  test("NMS keeps the strongest of overlapping boxes and every separate one", () => {
    const kept = nms([{ x1: 0, y1: 0, x2: 10, y2: 10, score: 0.7 }, { x1: 1, y1: 1, x2: 11, y2: 11, score: 0.9 }, { x1: 50, y1: 50, x2: 60, y2: 60, score: 0.6 }], 0.3);
    expect(kept.map((k) => k.score)).toEqual([0.9, 0.6]);
  });

  test("the tensor is BGR planes in 0-255 at the top left of 640 x 640; a box's luma; the frame size", () => {
    const bgr = Buffer.from([10, 20, 30, 40, 50, 60]);
    const t = yunetTensor(bgr, 2, 1);
    expect([t[0], t[1], t[640 * 640], t[2 * 640 * 640 + 1]]).toEqual([10, 40, 20, 60]);
    expect(boxLuma(Buffer.from([0, 0, 255]), 1, 1, { x1: 0, y1: 0, x2: 1, y2: 1 })).toBeCloseTo(0.2126, 3);
    expect(detectorFrame(960, 540)).toEqual({ width: 640, height: 360 });
    expect(detectorFrame(540, 960)).toEqual({ width: 360, height: 640 });
  });

  test("the detector maps boxes back to 0-1 of the frame and measures each face's luma", async () => {
    const frame = { width: 640, height: 360 };
    const d = new YunetDetector({ run: async () => outputs() }, frame);
    const bgr = Buffer.alloc(640 * 360 * 3, 128);
    const [face] = await d.detect(bgr, 2.4);
    expect(face).toMatchObject({ t: 2.4, x: 0.2125, y: 0.1333, w: 0.1, h: 0.2222, score: 0.95, speaker: null });
    expect(face!.luma).toBeCloseTo(128 / 255, 3);
  });

  test("without the model, analyze falls back to no detector and says why", async () => {
    const r = await loadFaceDetector({ width: 960, height: 540 }, "/nowhere/face.onnx");
    expect(r.detector.name).toBe("none");
    expect(r.why).toMatch(/no face model/);
  });
});
