// WP 1.3: the picture plan of a window (stations/13-enhance/picture.ts): the
// per-shot corrections, the stabilize decision and its 10% crop limit, the
// sizes, and a graph that uses only 5.1-era filters.
import { describe, expect, test } from "vitest";
import type { MediaProbe } from "../../shared/media.ts";
import { exposureStops, grayWorld, pictureGraph, planPicture, stabilizeCrop, type PictureParams } from "../../stations/13-enhance/picture.ts";
import { DEFAULT_RECIPES } from "../../stations/13-enhance/recipes.ts";

const PARAMS = DEFAULT_RECIPES["enhance.picture"].params as unknown as PictureParams;
const FILTERS = new Set(["zscale", "tonemap", "vidstabdetect", "vidstabtransform"]);
const probe = (over: Partial<MediaProbe> = {}): MediaProbe => ({
  durationSec: 60, width: 1920, height: 1080, rotation: 0, videoCodec: "hevc", profile: null, pixFmt: "yuv420p10le", bitDepth: 10,
  transfer: "arib-std-b67", primaries: "bt2020", hdr: "hlg", dolbyVision: true, fps: 30, baseFps: 30, vfr: false,
  audio: null, audioStreams: 0, recordedAt: null, make: null, model: null, camera: "unknown camera", ...over,
});
const shot = (start: number, end: number, over = {}) => ({ start, end, r: 0.55, g: 0.5, b: 0.42, luma: 0.5, centerLuma: 0.3, noise: 1, shake: 0.001, ...over });
const motion = (dx: number[], dy: number[]) => ({ fps: 10, width: 128, height: 64, t0: 0, dx, dy });

describe("corrections", () => {
  test("gray world at 50% pulls a warm shot halfway to neutral", () => {
    const [r, g, b] = grayWorld({ r: 0.6, g: 0.5, b: 0.4 }, 0.5);
    expect(r).toBeCloseTo(1 + 0.5 * (0.5 / 0.6 - 1), 4);
    expect(g).toBe(1);
    expect(b).toBeCloseTo(1.125, 4);
  });
  test("exposure is capped at 0.7 stop either way", () => {
    expect(exposureStops(0.1, 0.45, 0.7)).toBe(0.7);
    expect(exposureStops(0.9, 0.45, 0.7)).toBe(-0.7);
    expect(exposureStops(0.4, 0.45, 0.7)).toBeCloseTo(Math.log2(0.45 / 0.4), 3);
  });
});

describe("stabilize", () => {
  test("a steady camera needs no crop; a wild sway needs more than 10%", () => {
    expect(stabilizeCrop(new Array(40).fill(1), new Array(40).fill(0), 128, 64, 7)).toBeLessThan(0.02);
    const sway = Array.from({ length: 40 }, (_, i) => Math.round(12 * Math.sin(i / 2)));
    expect(stabilizeCrop(sway, sway.map((v) => -v), 128, 64, 7)).toBeGreaterThan(0.1);
  });

  test("a shaky window over the crop limit is refused and flagged; one under it is stabilized; a steady one is left alone", () => {
    const w = { sourceId: "S", inSec: 0, outSec: 4 };
    const wild = Array.from({ length: 40 }, (_, i) => Math.round(12 * Math.sin(i / 2)));
    const refused = planPicture({ probe: probe(), window: w, shots: [shot(0, 60, { shake: 0.03 })], motion: motion(wild, wild), match: null, filters: FILTERS, params: PARAMS });
    expect(refused.stabilize).toMatchObject({ apply: false, reason: "crop_over_limit" });
    expect(refused.flags).toContain("stabilize_refused_crop");
    const jitter = Array.from({ length: 40 }, (_, i) => (i % 2 ? 1 : -1));
    const ok = planPicture({ probe: probe(), window: w, shots: [shot(0, 60, { shake: 0.01 })], motion: motion(jitter, jitter), match: null, filters: FILTERS, params: PARAMS });
    expect(ok.stabilize).toMatchObject({ apply: true, reason: "shaky" });
    const steady = planPicture({ probe: probe(), window: w, shots: [shot(0, 60)], motion: motion(jitter, jitter), match: null, filters: FILTERS, params: PARAMS });
    expect(steady.stabilize.reason).toBe("steady");
    const noVidstab = planPicture({ probe: probe(), window: w, shots: [shot(0, 60, { shake: 0.01 })], motion: motion(jitter, jitter), match: null, filters: new Set(["zscale", "tonemap"]), params: PARAMS });
    expect(noVidstab.stabilize).toMatchObject({ apply: false, reason: "no_vidstab" });
  });
});

describe("plan and graph", () => {
  test("shots inside the window become segments in window time; dark noisy shots get hqdn3d", () => {
    const plan = planPicture({
      probe: probe(), window: { sourceId: "S", inSec: 10, outSec: 30 },
      shots: [shot(0, 15), shot(15, 40, { luma: 0.15, noise: 6 })], motion: null, match: null, filters: FILTERS, params: PARAMS,
    });
    expect(plan.segments.map((s) => [s.start, s.end, s.denoise])).toEqual([[0, 5, false], [5, 20, true]]);
    expect(plan.toneMapped).toBe(true);
    expect(plan.size).toEqual({ width: 1920, height: 1080 });
    const g = pictureGraph(plan, PARAMS, null);
    expect(g).toContain("zscale=w=1920:h=1080");
    expect(g).toContain("split=2[p0][p1]");
    expect(g).toContain("trim=start=5:end=20");
    expect(g).toContain("normalize=smoothing=30:independence=0:strength=0.4");
    expect(g).toContain("hqdn3d=4:3:6:4.5");
    expect(g).toContain("concat=n=2:v=1:a=0");
    expect(g).not.toMatch(/vidstabtransform|libplacebo|colorcorrect|grayworld|adynamicequalizer/);
  });

  test("a 720p friend's clip is lanczos-upscaled to 1080; 8K comes down to 3840", () => {
    const small = planPicture({ probe: probe({ width: 1280, height: 720, hdr: null }), window: { sourceId: "S", inSec: 0, outSec: 5 }, shots: [], motion: null, match: null, filters: FILTERS, params: PARAMS });
    expect(small).toMatchObject({ upscaled: true, size: { width: 1920, height: 1080 }, toneMapped: false });
    expect(pictureGraph(small, PARAMS, null)).toContain("flags=lanczos");
    const big = planPicture({ probe: probe({ width: 7680, height: 4320 }), window: { sourceId: "S", inSec: 0, outSec: 5 }, shots: [], motion: null, match: null, filters: FILTERS, params: PARAMS });
    expect(big.size).toEqual({ width: 3840, height: 2160 });
  });

  test("HDR without zscale is flagged, never silently washed out", () => {
    const p = planPicture({ probe: probe(), window: { sourceId: "S", inSec: 0, outSec: 5 }, shots: [], motion: null, match: null, filters: new Set(), params: PARAMS });
    expect(p.flags).toContain("hdr_untonemapped");
  });
});
