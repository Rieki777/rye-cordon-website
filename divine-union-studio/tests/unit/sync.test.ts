// WP 1.3: GCC-PHAT sound sync (shared/sync.ts) on synthetic audio.
import { describe, expect, test } from "vitest";
import { buildGroups, candidatePairs, driftPpm, fft, gccPhat, lateWindowOffset, syncLate, syncPair, type PairResult, type SyncSource } from "../../shared/sync.ts";
import { bandLimit, delayed, mix, noise, resample, speechLike } from "../helpers/signals.ts";

const R8 = 8000;

describe("fft", () => {
  test("a forward and inverse transform give the input back", () => {
    const re = new Float64Array([1, 2, 3, 4, 0, -1, 0.5, 2]);
    const im = new Float64Array(8);
    const copy = re.slice();
    fft(re, im);
    fft(re, im, true);
    for (let i = 0; i < 8; i++) expect(re[i]).toBeCloseTo(copy[i] as number, 9);
  });
  test("refuses a length that isn't a power of two", () => {
    expect(() => fft(new Float64Array(6), new Float64Array(6))).toThrow(/power of two/);
  });
});

describe("syncPair", () => {
  test("finds a 2.345 s offset exactly between a 48 kHz master and a noisy, band-limited 44.1 kHz copy", { timeout: 120_000 }, () => {
    const { samples: master } = speechLike(70, 48_000, 7);
    const copy48 = mix(bandLimit(delayed(master, 2.345, 48_000), 48_000, 150, 3400), noise(master.length, 0.04, 99));
    const copy441 = resample(copy48, 48_000, 44_100);
    const a = resample(master, 48_000, R8);
    const b = resample(copy441, 44_100, R8);
    const r = syncPair(a, b, { sampleRate: R8 });
    expect(r.synced).toBe(true);
    expect(Math.abs(r.offsetSec - 2.345)).toBeLessThan(0.001);
    expect(r.confidence).toBeGreaterThan(15);
  });

  test("a source that started earlier gives a negative offset", () => {
    const { samples: src } = speechLike(80, R8, 3);
    const a = delayed(src, 4, R8);
    const b = mix(src, noise(src.length, 0.02, 4));
    const r = syncPair(a, b, { sampleRate: R8 });
    expect(r.synced).toBe(true);
    expect(r.offsetSec).toBeCloseTo(-4, 2);
  });

  test("a start-time hint limits the search and still lands on the offset", () => {
    const { samples: src } = speechLike(200, R8, 11);
    const b = mix(delayed(src, 95.5, R8, src.length + 96 * R8), noise(src.length + 96 * R8, 0.03, 12));
    const r = syncPair(src, b, { sampleRate: R8, hintSec: 94 });
    expect(r.synced).toBe(true);
    expect(r.offsetSec).toBeCloseTo(95.5, 2);
  });

  test("two unrelated recordings score low, are not synced, and are flagged", () => {
    const a = speechLike(70, R8, 21).samples;
    const b = speechLike(70, R8, 22).samples;
    const r = syncPair(a, b, { sampleRate: R8 });
    expect(r.synced).toBe(false);
    expect(r.confidence).toBeLessThan(15);
  });

  test("a loud repeated beat does not fool it: PHAT whitening lets the unique sound decide", () => {
    const n = 75 * R8;
    const beat = new Float32Array(n);
    // A click every half second, much louder than anything else.
    for (let i = 0; i < n; i += R8 / 2) for (let k = 0; k < 40; k++) beat[i + k] = 0.9 * Math.exp(-k / 8) * (k % 2 ? -1 : 1);
    const quiet = speechLike(75, R8, 5, 0.04).samples;
    const room = mix(beat, quiet);
    const a = room;
    const b = mix(delayed(room, 3.1, R8), noise(n, 0.01, 6));
    const r = syncPair(a, b, { sampleRate: R8 });
    expect(r.synced).toBe(true);
    expect(r.offsetSec).toBeCloseTo(3.1, 2);
  });
});

describe("weak and edge peaks (review fixes)", () => {
  test("a match on only a few seconds at the window's edge is not taken: placements need 20 s of overlap", () => {
    // B ends with A's first 8 s, and is otherwise unrelated: a real but thin match.
    const a = speechLike(70, R8, 51).samples;
    const other = speechLike(70, R8, 52).samples;
    const b = new Float32Array(70 * R8);
    b.set(other.subarray(0, 62 * R8));
    b.set(a.subarray(0, 8 * R8), 62 * R8);
    const r = syncPair(a, b, { sampleRate: R8, tries: 1 });
    expect(r.synced).toBe(false);
  });

  test("the late window takes no weak peak: unrelated audio there gives no drift reading", () => {
    const a = speechLike(60, R8, 61).samples;
    const b = speechLike(64, R8, 62).samples;
    expect(lateWindowOffset(a, b, { bAtSec: 100, lateAtSec: 102, sampleRate: R8, minConfidence: 15 })).toBeNull();
    // The same audio, 1.5 s later in B: read.
    const bb = delayed(a, 2 + 1.5, R8, 64 * R8);
    const got = lateWindowOffset(a, mix(bb, noise(bb.length, 0.01, 63)), { bAtSec: 100, lateAtSec: 102, sampleRate: R8, minConfidence: 15 });
    expect(got).not.toBeNull();
    expect(got!).toBeCloseTo(1.5, 2);
  });
});

describe("drift", () => {
  test("a clock 100 ppm slow over seven minutes is measured by the late window", { timeout: 180_000 }, () => {
    const { samples: src } = speechLike(420, R8, 31);
    const a = src;
    const b = mix(resample(delayed(src, 1.5, R8), R8, R8, 1 + 100e-6), noise(src.length, 0.02, 32));
    const first = syncPair(a, b, { sampleRate: R8 });
    expect(first.synced).toBe(true);
    const lateAt = 340;
    const late = syncLate(a, b, lateAt, first.offsetSec, { sampleRate: R8 });
    expect(late.synced).toBe(true);
    const ppm = driftPpm(first.offsetSec, late.offsetSec, lateAt - first.atSec);
    expect(ppm).toBeGreaterThan(85);
    expect(ppm).toBeLessThan(115);
  });

  test("under half a frame of difference is no drift", () => {
    expect(driftPpm(1.5, 1.51, 600)).toBe(0);
    expect(driftPpm(1.5, 1.53, 600)).toBeCloseTo(50, 0);
  });

  test("gccPhat reports a sub-sample lag", () => {
    const { samples: x } = speechLike(10, R8, 41);
    const y = resample(x, R8, R8 * 2);
    const y2 = resample(delayed(y, 0.0003125 * 3, R8 * 2), R8 * 2, R8);
    const c = gccPhat(x, y2, -100, 100, 400);
    expect(c.lag).toBeCloseTo(7.5, 0);
  });
});

describe("candidates and groups", () => {
  const at = (s: string) => new Date(`2026-11-12T16:${s}Z`);
  const sources: SyncSource[] = [
    { sourceId: "A", durationSec: 600, recordedAt: at("00:00"), cleanSpeechSec: 300 },
    { sourceId: "B", durationSec: 400, recordedAt: at("02:00"), cleanSpeechSec: 350 },
    { sourceId: "C", durationSec: 100, recordedAt: at("55:00"), cleanSpeechSec: 80 },
  ];

  test("pairs whose recorded times overlap carry a hint; a pair far apart is skipped", () => {
    const c = candidatePairs(sources);
    expect(c).toEqual([{ a: "A", b: "B", hintSec: -120, byTime: true }]);
  });

  test("with a time missing, every pair is a candidate with no hint", () => {
    const c = candidatePairs([...sources.slice(0, 2), { ...sources[2]!, recordedAt: null }]);
    expect(c.map((p) => `${p.a}${p.b}:${p.hintSec === null ? "-" : p.hintSec}`)).toEqual(["AB:-120", "AC:-", "BC:-"]);
  });

  const pair = (a: string, b: string, offsetSec: number, synced: boolean, byTime = true): PairResult => ({
    a, b, offsetSec, synced, byTime, hintSec: null, confidence: synced ? 40 : 6, driftPpm: 0,
  });

  test("the reference is the cleanest speaker; offsets chain through synced pairs", () => {
    const g = buildGroups(sources, [pair("A", "B", -120.25, true), pair("B", "C", 10, true)]);
    expect(g).toHaveLength(1);
    expect(g[0]!.referenceId).toBe("B");
    const m = Object.fromEntries(g[0]!.members.map((x) => [x.sourceId, x]));
    expect(m.B!.offsetSec).toBe(0);
    expect(m.A!.offsetSec).toBeCloseTo(120.25);
    expect(m.C!.offsetSec).toBeCloseTo(10);
    expect(Object.values(m).every((x) => !x.flagged)).toBe(true);
  });

  test("a pair below the threshold is flagged and never used", () => {
    const g = buildGroups(sources.slice(0, 2), [pair("A", "B", -3, false)]);
    expect(g).toHaveLength(1);
    const a = g[0]!.members.find((x) => x.sourceId === "A")!;
    expect(a.flagged).toBe(true);
  });

  test("a source tried only because a time was missing, and synced with nobody, is left out", () => {
    const g = buildGroups(sources, [pair("A", "B", -120, true), pair("A", "C", 0, false, false), pair("B", "C", 0, false, false)]);
    expect(g).toHaveLength(1);
    expect(g[0]!.members.map((x) => x.sourceId).sort()).toEqual(["A", "B"]);
  });
});
