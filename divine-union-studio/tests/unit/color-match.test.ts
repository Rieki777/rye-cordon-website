// WP 1.3: per-camera color match (stations/13-enhance/color-match.ts), after
// review: distributions, not pixel pairs; diagonal gains; no contrast or
// brightness change; a doubtful fit is flagged and never applied.
import { describe, expect, test } from "vitest";
import {
  IDENTITY, applyMatrix, blend, colorDelta, compose, fitCameraMatch, gains, mixerFilter, statsOfFrames,
  type Matrix34, type Rgb,
} from "../../stations/13-enhance/color-match.ts";
import { rng } from "../helpers/signals.ts";

const OPTS = { strength: 0.7, flagDelta: 0.08, maxGain: 1.25 };

/** An rgb24 frame of n pixels from a generator. */
function frame(n: number, pixel: (i: number) => Rgb): Buffer {
  const b = Buffer.alloc(n * 3);
  for (let i = 0; i < n; i++) {
    const p = pixel(i);
    for (let c = 0; c < 3; c++) b[i * 3 + c] = Math.round(Math.min(1, Math.max(0, p[c]!)) * 255);
  }
  return b;
}
const lumaStd = (b: Buffer, M: Matrix34 = IDENTITY) => {
  const ys: number[] = [];
  for (let k = 0; k < b.length; k += 3) {
    const p = applyMatrix(M, [b[k]! / 255, b[k + 1]! / 255, b[k + 2]! / 255]);
    ys.push(0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2]);
  }
  const m = ys.reduce((s, y) => s + y, 0) / ys.length;
  return { mean: m, std: Math.sqrt(ys.reduce((s, y) => s + (y - m) ** 2, 0) / ys.length) };
};

describe("fit", () => {
  test("a camera's color rendition is matched: the channel balance comes to the reference's", () => {
    const r = rng(1);
    const scene = Array.from({ length: 4000 }, () => [0.15 + 0.7 * r(), 0.15 + 0.7 * r(), 0.15 + 0.7 * r()] as Rgb);
    const ref = frame(4000, (i) => scene[i]!);
    // The other phone: a warmer, slightly lifted rendition of the same scene.
    const cam = frame(4000, (i) => [scene[i]![0] * 1.12 + 0.01, scene[i]![1] * 1.0, scene[i]![2] * 0.9 - 0.01]);
    const fit = fitCameraMatch(statsOfFrames([{ rgb: cam }]), statsOfFrames([{ rgb: ref }]), OPTS);
    expect(fit.flagged).toBe(false);
    // Diagonal only.
    expect(fit.matrix[0]![1]).toBe(0);
    expect(fit.matrix[1]![2]).toBe(0);
    const after = statsOfFrames([{ rgb: cam, transform: fit.matrix }]);
    const refS = statsOfFrames([{ rgb: ref }]);
    expect(after.std[0]! / after.std[1]!).toBeCloseTo(refS.std[0]! / refS.std[1]!, 2);
    expect(after.std[2]! / after.std[1]!).toBeCloseTo(refS.std[2]! / refS.std[1]!, 2);
    expect(after.mean[0]! - after.mean[1]!).toBeCloseTo(refS.mean[0]! - refS.mean[1]!, 2);
  });

  test("a wide shot matched to a close-up keeps its contrast and brightness (std and mean luma, before and after)", () => {
    const r = rng(2);
    // Wide: busy, high contrast. Close-up: a smooth face, low contrast, darker.
    const wide = frame(4000, () => { const v = 0.1 + 0.8 * r(); return [v * 1.05, v, v * 0.95]; });
    const close = frame(4000, () => { const v = 0.35 + 0.15 * r(); return [v * 1.1, v, v * 0.85]; });
    const fit = fitCameraMatch(statsOfFrames([{ rgb: wide }]), statsOfFrames([{ rgb: close }]), OPTS);
    const before = lumaStd(wide);
    for (const M of [fit.matrix, fit.applied]) {
      const after = lumaStd(wide, M);
      expect(after.std / before.std).toBeGreaterThan(0.97);
      expect(after.std / before.std).toBeLessThan(1.03);
      expect(Math.abs(after.mean - before.mean)).toBeLessThan(0.01);
    }
  });

  test("a gain past the limit flags the fit, and a flagged fit is never applied", () => {
    const r = rng(3);
    const ref = frame(3000, () => [0.3 + 0.4 * r(), 0.3 + 0.4 * r(), 0.3 + 0.4 * r()]);
    // Red barely varies on this camera: matching would need a red gain of about 3.
    const cam = frame(3000, () => [0.5 + 0.13 * (r() - 0.5), 0.3 + 0.4 * r(), 0.3 + 0.4 * r()]);
    const fit = fitCameraMatch(statsOfFrames([{ rgb: cam }]), statsOfFrames([{ rgb: ref }]), OPTS);
    expect(fit.flagged).toBe(true);
    expect(fit.reasons).toContain("gain_out_of_range");
    expect(fit.applied).toEqual(IDENTITY);
  });

  test("too few or flat pixels: no match", () => {
    const flat = frame(3000, () => [0.5, 0.5, 0.5]);
    const fit = fitCameraMatch(statsOfFrames([{ rgb: flat }]), statsOfFrames([{ rgb: flat }]), OPTS);
    expect(fit).toMatchObject({ flagged: true, applied: IDENTITY, reasons: ["flat_frames"] });
    expect(fitCameraMatch(statsOfFrames([{ rgb: frame(10, () => [0.4, 0.5, 0.6]) }]), statsOfFrames([{ rgb: flat }]), OPTS).reasons).toEqual(["too_few_pixels"]);
  });

  test("clipped pixels are left out of the stats; a transform is applied first", () => {
    const s = statsOfFrames([{ rgb: Buffer.from([255, 255, 255, 100, 100, 100]) }]);
    expect(s.n).toBe(1);
    const t = statsOfFrames([{ rgb: Buffer.from([100, 100, 100]), transform: gains(2, 1, 1) }]);
    expect(t.mean[0]).toBeCloseTo((2 * 100) / 255, 6);
  });
});

describe("strength and filters", () => {
  const KNOWN: Matrix34 = [[0.92, 0, 0, 0.02], [0, 1.04, 0, -0.01], [0, 0, 1.1, 0.015]];
  test("blending at 70% moves 70% of the way", () => {
    const B = blend(KNOWN, 0.7);
    expect(B[0]![0]).toBeCloseTo(0.3 + 0.7 * 0.92, 9);
    expect(B[1]![3]).toBeCloseTo(0.7 * -0.01, 9);
    expect(blend(KNOWN, 0)).toEqual(IDENTITY);
  });
  test("delta is 0 for the identity", () => {
    expect(colorDelta(IDENTITY, [[0.2, 0.4, 0.6]])).toBe(0);
  });
  test("composition applies the right side first", () => {
    const C = compose(KNOWN, gains(1.1, 1, 0.9));
    const p: Rgb = [0.4, 0.5, 0.6];
    const direct = applyMatrix(KNOWN, applyMatrix(gains(1.1, 1, 0.9), p));
    applyMatrix(C, p).forEach((v, i) => expect(v).toBeCloseTo(direct[i]!, 9));
  });
  test("the mixer carries the offset in the alpha column, on rgba", () => {
    const f = mixerFilter(KNOWN);
    expect(f.startsWith("format=rgba,colorchannelmixer=")).toBe(true);
    expect(f).toContain("rr=0.92:rg=0:rb=0:ra=0.02");
    expect(f).toContain("ar=0:ag=0:ab=0:aa=1");
  });
});
