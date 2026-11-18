// WP 1.3: per-camera color match (stations/13-enhance/color-match.ts).
import { describe, expect, test } from "vitest";
import {
  IDENTITY, applyMatrix, blend, colorDelta, colorFitOf, compose, fitColorMatrix, gains, mixerFilter, pairsFromFrames,
  type ColorPair, type Matrix34, type Rgb,
} from "../../stations/13-enhance/color-match.ts";
import { rng } from "../helpers/signals.ts";

const KNOWN: Matrix34 = [
  [0.92, 0.06, 0.01, 0.02],
  [0.03, 1.04, -0.02, -0.01],
  [-0.01, 0.05, 1.1, 0.015],
];

function synthPairs(M: Matrix34, n: number, seed: number, jitter = 0): ColorPair[] {
  const r = rng(seed);
  return Array.from({ length: n }, () => {
    const src: Rgb = [0.1 + 0.8 * r(), 0.1 + 0.8 * r(), 0.1 + 0.8 * r()];
    const d = applyMatrix(M, src);
    return { src, dst: d.map((v) => v + (r() - 0.5) * jitter) as Rgb };
  });
}

describe("fit", () => {
  test("a known matrix is recovered from synthetic frame pairs", () => {
    const M = fitColorMatrix(synthPairs(KNOWN, 500, 1), 1e-7);
    for (let c = 0; c < 3; c++) for (let i = 0; i < 4; i++) expect(M[c]![i]).toBeCloseTo(KNOWN[c]![i]!, 3);
  });

  test("with noisy pairs it still lands close", () => {
    const M = fitColorMatrix(synthPairs(KNOWN, 1500, 2, 0.02));
    for (let c = 0; c < 3; c++) for (let i = 0; i < 4; i++) expect(Math.abs(M[c]![i]! - KNOWN[c]![i]!)).toBeLessThan(0.03);
  });

  test("too few pairs leave the identity", () => {
    expect(fitColorMatrix(synthPairs(KNOWN, 3, 3))).toEqual(IDENTITY);
  });
});

describe("strength and flags", () => {
  test("blending at 70% moves 70% of the way", () => {
    const B = blend(KNOWN, 0.7);
    expect(B[0]![0]).toBeCloseTo(0.3 + 0.7 * 0.92, 9);
    expect(B[1]![3]).toBeCloseTo(0.7 * -0.01, 9);
    expect(blend(KNOWN, 0)).toEqual(IDENTITY);
  });

  test("a small camera difference passes; a large one is flagged", () => {
    const small = colorFitOf(synthPairs(KNOWN, 400, 4), { strength: 0.7, flagDelta: 0.08 });
    expect(small.flagged).toBe(false);
    const wild: Matrix34 = [[0.6, 0.3, 0, 0.1], [0, 0.7, 0.2, 0.05], [0.2, 0, 0.5, 0.2]];
    const big = colorFitOf(synthPairs(wild, 400, 5), { strength: 0.7, flagDelta: 0.08 });
    expect(big.flagged).toBe(true);
    expect(big.delta).toBeGreaterThan(small.delta);
  });

  test("delta is 0 for the identity", () => {
    expect(colorDelta(IDENTITY, [[0.2, 0.4, 0.6]])).toBe(0);
  });
});

describe("filters and frames", () => {
  test("composition applies the right side first", () => {
    const C = compose(KNOWN, gains(1.1, 1, 0.9));
    const p: Rgb = [0.4, 0.5, 0.6];
    const direct = applyMatrix(KNOWN, applyMatrix(gains(1.1, 1, 0.9), p));
    applyMatrix(C, p).forEach((v, i) => expect(v).toBeCloseTo(direct[i]!, 9));
  });

  test("the mixer carries the offset in the alpha column, on rgba", () => {
    const f = mixerFilter(KNOWN);
    expect(f.startsWith("format=rgba,colorchannelmixer=")).toBe(true);
    expect(f).toContain("rr=0.92:rg=0.06:rb=0.01:ra=0.02");
    expect(f).toContain("ar=0:ag=0:ab=0:aa=1");
  });

  test("pairs from two tiny frames skip clipped blocks", () => {
    const ref = Buffer.from([100, 120, 140, 255, 255, 255, 50, 60, 70]);
    const other = Buffer.from([90, 118, 150, 250, 250, 250, 45, 62, 80]);
    const pairs = pairsFromFrames(ref, other);
    expect(pairs).toHaveLength(2);
    expect(pairs[0]!.dst[0]).toBeCloseTo(100 / 255, 6);
  });
});
