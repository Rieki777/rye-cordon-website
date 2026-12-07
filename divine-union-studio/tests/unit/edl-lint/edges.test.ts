// Check C01 to C05 (WP 1.4): edges on word or silence boundaries (with IT
// Reelsmaker's dip pitfall), pads per lane, fades, pace, and pauses that are
// never shortened.
import { beforeAll, describe, expect, test } from "vitest";
import type { BrandKit } from "../../../shared/brand.ts";
import { checkEdl } from "../../../stations/12-direct/check.ts";
import type { Transcript } from "../../../shared/transcript.ts";
import { codes, kitOf, lintContext } from "../../helpers/check.ts";
import { edlFixture, seg, sixBySix, wordsOf } from "../../helpers/edl.ts";

const words = wordsOf(sixBySix());
let du: BrandKit;
let civics: BrandKit;
beforeAll(async () => {
  du = await kitOf("divine-union");
  civics = await kitOf("regen-civics");
});

test("the fixture passes every rule, with only warnings", () => {
  const res = checkEdl(edlFixture(words), lintContext(words, du));
  expect(res.errors).toEqual([]);
  expect(res.ok).toBe(true);
  expect(res.rules).toBe("check@1");
  expect(codes(res.warnings)).toEqual(["C12", "C18"]);
});

describe("C01: edges on a word or silence boundary", () => {
  test("pass: an edge in the silence before the word", () => {
    expect(codes(checkEdl(edlFixture(words), lintContext(words, du)).errors)).not.toContain("C01");
  });

  test("fail: a pad that reaches back into the word before", () => {
    const edl = edlFixture(words, { segments: [seg("g1", "s1:w2", "s1:w12", { pad_in_ms: 200 }), seg("g2", "s1:w13", "s1:w18", { hold_after_ms: 900 })] });
    const res = checkEdl(edl, lintContext(words, du));
    expect(res.errors.find((e) => e.startsWith("C01"))).toBe('C01 g1: the in edge at 1.200 s is inside s1:w1 "There"');
  });

  test("fail: an edge in a 40 ms dip inside a word (a word heard twice)", () => {
    // Deepgram split "aura" into "au" and "ra." with a 40 ms dip between them.
    const t: Transcript = {
      engine: "deepgram",
      duration_sec: 6,
      speakers: 1,
      utterances: [
        {
          start: 1,
          end: 2.6,
          speaker: 0,
          text: "Four hundred per au ra.",
          words: [
            { word: "Four", start: 1.0, end: 1.3 },
            { word: "hundred", start: 1.4, end: 1.7 },
            { word: "per", start: 1.8, end: 2.0 },
            { word: "au", start: 2.1, end: 2.3 },
            { word: "ra.", start: 2.34, end: 2.6 },
          ],
        },
      ],
    };
    const w = wordsOf(t);
    const edl = edlFixture(w, { segments: [seg("g1", "s1:w1", "s1:w4", { pad_out_ms: 20 })], beats: [] });
    const res = checkEdl(edl, lintContext(w, du, { moments: [{ src: "s1", in_word: "s1:w1", out_word: "s1:w5", end_hold_ms: 0 }] }));
    expect(res.errors).toContain("C01 g1: the out edge sits in a 40 ms dip between s1:w4 and s1:w5, inside a word");
  });

  test("warn: an edge between two touching words in connected speech (order 2, live)", () => {
    // Rye's run-on lines: every word ends where the next begins, so there's no clean edge near.
    const t: Transcript = {
      engine: "deepgram",
      duration_sec: 6,
      speakers: 1,
      utterances: [
        {
          start: 1,
          end: 2.6,
          speaker: 0,
          text: "And all these isms and these cults",
          words: [
            { word: "And", start: 1.0, end: 1.2 },
            { word: "all", start: 1.2, end: 1.4 },
            { word: "these", start: 1.4, end: 1.6 },
            { word: "isms", start: 1.6, end: 1.9 },
            { word: "and", start: 1.9, end: 2.0 },
            { word: "these", start: 2.0, end: 2.2 },
            { word: "cults", start: 2.2, end: 2.6 },
          ],
        },
      ],
    };
    const w = wordsOf(t);
    const edl = edlFixture(w, { segments: [seg("g1", "s1:w3", "s1:w7", { pad_in_ms: 0 })], beats: [] });
    const res = checkEdl(edl, lintContext(w, du, { moments: [{ src: "s1", in_word: "s1:w1", out_word: "s1:w7", end_hold_ms: 0 }] }));
    expect(res.errors.filter((e) => e.includes("dip"))).toEqual([]);
    expect(res.warnings).toContain("C01 g1: the in edge sits in a 0 ms dip between s1:w2 and s1:w3 (connected speech, no pause near)");
  });
});

describe("C02: pads in the lane's range", () => {
  test("pass: 150 ms in Divine Union, and a pad shrunk to a tight gap", () => {
    const tight = edlFixture(words, { segments: [seg("g1", "s1:w2", "s1:w12", { pad_in_ms: 80 }), seg("g2", "s1:w13", "s1:w18", { hold_after_ms: 900 })] });
    expect(codes(checkEdl(tight, lintContext(words, du)).errors)).not.toContain("C02");
  });

  test("fail: over 200 ms, or under the lane's floor with room to spare", () => {
    const edl = edlFixture(words, { segments: [seg("g1", "s1:w1", "s1:w12", { pad_out_ms: 250 }), seg("g2", "s1:w13", "s1:w18", { pad_in_ms: 100, hold_after_ms: 900 })] });
    const errors = checkEdl(edl, lintContext(words, du)).errors.filter((e) => e.startsWith("C02"));
    expect(errors).toEqual(["C02 g1: pad_out_ms 250 is outside 120 to 200 ms", "C02 g2: pad_in_ms 100 is outside 120 to 200 ms"]);
  });

  test("fail: the same 150 ms pad is too loose for Regen Civics (30 to 120)", () => {
    const edl = edlFixture(words, { lane: "regen-civics" });
    expect(checkEdl(edl, lintContext(words, civics)).errors).toContain("C02 g1: pad_in_ms 150 is outside 30 to 120 ms");
  });
});

describe("C03: a 20 to 40 ms fade at every boundary", () => {
  test("pass: 30 ms", () => {
    expect(codes(checkEdl(edlFixture(words), lintContext(words, du)).errors)).not.toContain("C03");
  });
  test("fail: 50 ms and none", () => {
    const edl = edlFixture(words, { segments: [seg("g1", "s1:w1", "s1:w12", { fade_ms: 50 }), seg("g2", "s1:w13", "s1:w18", { fade_ms: 0, hold_after_ms: 900 })] });
    expect(checkEdl(edl, lintContext(words, du)).errors.filter((e) => e.startsWith("C03"))).toEqual(["C03 g1: fade_ms 50 is outside 20 to 40 ms", "C03 g2: fade_ms 0 is outside 20 to 40 ms"]);
  });
});

describe("C04: the lane's cut floor", () => {
  const three = (pad: number) => [seg("g1", "s1:w1", "s1:w6", { pad_in_ms: pad, pad_out_ms: pad }), seg("g2", "s1:w7", "s1:w12", { pad_in_ms: pad, pad_out_ms: pad }), seg("g3", "s1:w13", "s1:w18", { pad_in_ms: pad, pad_out_ms: pad, hold_after_ms: 900 })];
  test("fail: three shots averaging under 3 s in Divine Union", () => {
    const res = checkEdl(edlFixture(words, { segments: three(150) }), lintContext(words, du));
    expect(res.errors.find((e) => e.startsWith("C04"))).toMatch(/^C04 tiktok: shots average 2\.\d\d s, under the 3 s floor$/);
  });
  test("pass: the same pace clears Regen Civics' 2.5 s floor", () => {
    const res = checkEdl(edlFixture(words, { lane: "regen-civics", segments: three(100) }), lintContext(words, civics));
    expect(codes(res.errors)).not.toContain("C04");
  });
});

describe("C05: holds and protected pauses never shortened", () => {
  test("fail: the reaction hold cut to 500 ms, and pause compression in Divine Union", () => {
    const edl = edlFixture(words, { pause_policy: "natural", segments: [seg("g1", "s1:w1", "s1:w12"), seg("g2", "s1:w13", "s1:w18", { hold_after_ms: 500 })] });
    const errors = checkEdl(edl, lintContext(words, du)).errors.filter((e) => e.startsWith("C05"));
    expect(errors).toContain("C05: Divine Union never compresses a pause (pause_policy keep)");
    expect(errors).toContain("C05 g2: the moment's hold after s1:w18 is 900 ms; the segment keeps 500 ms");
  });

  test("a sincere lane compressing pauses must protect a moment's hold inside a segment", () => {
    const one = (pauses: { after_word: string; ms: number }[]) =>
      edlFixture(words, { lane: "regen-civics", pause_policy: "natural", segments: [seg("g1", "s1:w1", "s1:w18", { pad_in_ms: 100, pad_out_ms: 100, protected_pauses: pauses })] });
    const ctx = lintContext(words, civics, { moments: [{ src: "s1", in_word: "s1:w1", out_word: "s1:w12", end_hold_ms: 500 }, { src: "s1", in_word: "s1:w13", out_word: "s1:w18", end_hold_ms: 0 }] });
    expect(checkEdl(one([]), ctx).errors).toContain("C05 g1: the moment's hold after s1:w12 (500 ms) would be compressed; protect it");
    expect(codes(checkEdl(one([{ after_word: "s1:w12", ms: 500 }]), ctx).errors)).not.toContain("C05");
  });
});
