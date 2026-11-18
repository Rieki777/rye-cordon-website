// WP 1.3: picture statistics for analyze (picture-stats.ts) and the faces fallback.
import { describe, expect, test } from "vitest";
import { speakerAt, withSpeakers } from "../../stations/09-normalize/faces.ts";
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
  });

  test("shots split at scene cuts and take their frames' medians", () => {
    const stats = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5].map((t) => ({ t, r: t < 2 ? 0.6 : 0.3, g: 0.5, b: 0.4, luma: t < 2 ? 0.6 : 0.2, centerLuma: 0.5, noise: t < 2 ? 2 : 9 }));
    const shots = shotsOf(4, [2], stats, [{ t: 0.1, dx: 0, dy: 0 }]);
    expect(shots.map((s) => [s.start, s.end, s.luma, s.noise])).toEqual([[0, 2, 0.6, 2], [2, 4, 0.2, 9]]);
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
    const one = withSpeakers([{ t: 1, x: 0.4, y: 0.3, w: 0.2, h: 0.3, score: 0.9, speaker: null }], utt);
    expect(one[0]!.speaker).toBe(0);
    const two = withSpeakers([
      { t: 3, x: 0.1, y: 0.3, w: 0.2, h: 0.3, score: 0.9, speaker: null },
      { t: 3, x: 0.6, y: 0.3, w: 0.2, h: 0.3, score: 0.9, speaker: null },
    ], utt);
    expect(two.map((f) => f.speaker)).toEqual([null, null]);
  });
});
