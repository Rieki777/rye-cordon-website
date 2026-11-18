// WP 1.3: voice scores and the tier they pick, on synthetic 16 kHz audio.
import { describe, expect, test } from "vitest";
import { betterThan, chooseTier, scoreSamples, stillBad, SCORE_RATE } from "../../stations/09-normalize/voice-scores.ts";
import { DEFAULT_THRESHOLDS } from "../../stations/13-enhance/recipes.ts";
import { bandLimit, mix, noise, speechLike, tone } from "../helpers/signals.ts";

const R = SCORE_RATE;
const { samples: dry, words } = speechLike(20, R, 77);
const n = dry.length;

function reverberate(x: Float32Array, rt60: number): Float32Array {
  // An exponentially decaying noise tail: a small room's impulse response.
  const len = Math.round(rt60 * R);
  const ir = noise(len, 1, 5);
  for (let i = 0; i < len; i++) ir[i] = (ir[i] as number) * Math.exp((-6.9 * i) / len) * 0.25;
  ir[0] = 1;
  const out = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) {
    const v = x[i] as number;
    if (v === 0) continue;
    for (let k = 0; k < len && i + k < x.length; k += 2) out[i + k] = (out[i + k] as number) + v * (ir[k] as number);
  }
  return out;
}

describe("scores", () => {
  test("clean speech in a quiet room: high SNR, no wind, echo, clipping or music; tier A", () => {
    const s = scoreSamples(mix(dry, noise(n, 0.002, 1)), words);
    expect(s.snrDb).toBeGreaterThan(30);
    expect(s.wind).toBeLessThan(0.1);
    expect(s.reverb).toBeLessThan(0.05);
    expect(s.clipping).toBe(0);
    expect(s.music).toBeLessThan(0.1);
    expect(s.speechShare).toBeGreaterThan(0.3);
    expect(chooseTier(s, DEFAULT_THRESHOLDS)).toEqual({ tier: "A", reasons: [], musicLikely: false });
  });

  test("a noisy room: low SNR, tier B for noise", () => {
    const s = scoreSamples(mix(dry, noise(n, 0.12, 2)), words);
    expect(s.snrDb).toBeLessThan(15);
    const t = chooseTier(s, DEFAULT_THRESHOLDS);
    expect(t.tier).toBe("B");
    expect(t.reasons).toContain("noisy");
  });

  test("wind rumble under 80 Hz", () => {
    const rumble = bandLimit(noise(n, 3, 3), R, 5, 40);
    const s = scoreSamples(mix(dry, mix(rumble, tone(n, 25, R, 0.2))), words);
    expect(s.wind).toBeGreaterThan(DEFAULT_THRESHOLDS.maxWind);
    expect(chooseTier(s, DEFAULT_THRESHOLDS).reasons).toContain("wind");
  });

  test("echo: an RV-sized tail after every word scores far above the dry take", () => {
    const wet = scoreSamples(reverberate(dry, 0.6), words);
    const clean = scoreSamples(dry, words);
    expect(wet.reverb).toBeGreaterThan(clean.reverb + 0.03);
    expect(chooseTier(wet, DEFAULT_THRESHOLDS).reasons).toContain("echo");
  });

  test("clipping", () => {
    const hot = dry.map((x) => Math.max(-1, Math.min(1, x * 6)));
    expect(scoreSamples(hot, words).clipping).toBeGreaterThan(DEFAULT_THRESHOLDS.maxClipping);
  });

  test("a music bed under the talk is music-likely: tier A, no AI cleaner", () => {
    const chord = mix(mix(tone(n, 220, R, 0.06), tone(n, 277, R, 0.05)), tone(n, 330, R, 0.05));
    const s = scoreSamples(mix(dry, mix(chord, noise(n, 0.01, 4))), words);
    expect(s.music).toBeGreaterThan(DEFAULT_THRESHOLDS.musicLikely);
    expect(chooseTier(s, DEFAULT_THRESHOLDS)).toMatchObject({ tier: "A", musicLikely: true, reasons: ["music_likely"] });
  });

  test("without word times, speech is found by energy", () => {
    const s = scoreSamples(mix(dry, noise(n, 0.002, 6)), null);
    expect(s.speechShare).toBeGreaterThan(0.2);
    expect(s.snrDb).toBeGreaterThan(20);
  });
});

describe("before and after", () => {
  const noisy = scoreSamples(mix(dry, noise(n, 0.1, 8)), words);
  const cleaner = scoreSamples(mix(dry, noise(n, 0.01, 9)), words);
  test("a cleaner that cut the noise is better; the same scores are not", () => {
    expect(betterThan(cleaner, noisy)).toBe(true);
    expect(betterThan(noisy, cleaner)).toBe(false);
    expect(betterThan(noisy, noisy)).toBe(false);
  });
  test("still bad after a cleaner sends it on; a clean result does not", () => {
    expect(stillBad(noisy, DEFAULT_THRESHOLDS)).toBe(true);
    expect(stillBad(cleaner, DEFAULT_THRESHOLDS)).toBe(false);
  });
});
