// F7 (live order 2, 2026-12-06): two mechanical misses no longer fail an
// edit. A cut edge in connected speech (Check C01, "a cut lands in the middle
// of a word") snaps to the nearest clean word boundary when the EDL is built
// (stations/12-direct/times.ts snapToWords), and a speech caption phrase too
// quick to read (Check C06) joins a neighbour or gets time from the next
// phrase (shared/edl.ts captionCues). Holds and protected pauses never move.
import { beforeAll, describe, expect, test } from "vitest";
import type { BrandKit } from "../../../shared/brand.ts";
import { captionCues } from "../../../shared/edl.ts";
import type { Transcript } from "../../../shared/transcript.ts";
import { checkEdl } from "../../../stations/12-direct/check.ts";
import { buildEdl, snapToWords, toModel } from "../../../stations/12-direct/times.ts";
import { codes, kitOf, lintContext } from "../../helpers/check.ts";
import { edlFixture, seg, sixBySix, timedTranscript, wordsOf } from "../../helpers/edl.ts";

let du: BrandKit;
beforeAll(async () => {
  du = await kitOf("divine-union");
});

describe("C01: edges snap to clean word boundaries", () => {
  // Connected speech: 30 ms between words, a full second between sentences.
  const words = wordsOf(sixBySix({ gapSec: 0.03 }));

  test("an in and an out edge in connected speech move to the sentence's edges, and the edit passes C01", () => {
    const raw = edlFixture(words, { segments: [seg("g1", "s1:w3", "s1:w4"), seg("g2", "s1:w13", "s1:w18", { hold_after_ms: 900, protected_pauses: [{ after_word: "s1:w18", ms: 900 }] })] });
    // As the Director wrote it, Check finds the cut inside the words.
    expect(codes(checkEdl(raw, lintContext(words, du)).errors)).toContain("C01");
    const built = buildEdl(toModel(raw), raw, words);
    expect(built.segments.map((s) => [s.id, s.in_word, s.out_word])).toEqual([
      ["g1", "s1:w1", "s1:w6"],
      ["g2", "s1:w13", "s1:w18"],
    ]);
    expect(codes(checkEdl(built, lintContext(words, du)).errors)).not.toContain("C01");
  });

  test("an out edge with a hold after it never moves", () => {
    const s = seg("g1", "s1:w1", "s1:w4", { hold_after_ms: 900 });
    expect(snapToWords(s, words)).toMatchObject({ in_word: "s1:w1", out_word: "s1:w4" });
  });

  test("a word heard twice (a 40 ms dip) takes its second half", () => {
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
    expect(snapToWords(seg("g1", "s1:w1", "s1:w4", { pad_out_ms: 20 }), w)).toMatchObject({ in_word: "s1:w1", out_word: "s1:w5" });
  });

  test("a pad longer than the gap before the word is cut to the room there is", () => {
    const w = wordsOf(sixBySix());
    // 100 ms between w1 and w2: a 200 ms pad would start the cut inside "There".
    expect(snapToWords(seg("g1", "s1:w2", "s1:w12", { pad_in_ms: 200 }), w)).toMatchObject({ in_word: "s1:w2", pad_in_ms: 80 });
    expect(snapToWords(seg("g1", "s1:w2", "s1:w12", { pad_in_ms: 60 }), w)).toMatchObject({ pad_in_ms: 60 });
  });
});

describe("C06: speech captions too quick to read are repaired", () => {
  test("a phrase cut at max words in quick speech joins the next, and the edit passes C06 (order 2's Short)", () => {
    const words = wordsOf(timedTranscript(["Twin Ray, is... Isn't that a cult, really?", "We have held it for lifetimes."], { wordSec: 0.24, gapSec: 0.04 }));
    const edl = edlFixture(words, { segments: [seg("g1", "s1:w1", "s1:w14", { hold_after_ms: 900, protected_pauses: [{ after_word: "s1:w14", ms: 900 }] })], beats: [], captions: { mode: "calm", emphasis: [], max_words: 6, lead_frames: 2 } });
    const cues = captionCues(edl, words, { hook: "h1", length: "full" });
    expect(cues.map((c) => c.text)).toEqual(["Twin Ray, is... Isn't that a cult, really?", "We have held it for lifetimes."]);
    expect(codes(checkEdl(edl, lintContext(words, du)).errors)).not.toContain("C06");
  });

  test("when a join won't fit, the next phrase comes up a little late to give the first its time", () => {
    const words = wordsOf(sixBySix({ wordSec: 0.22, gapSec: 0.04 }));
    const edl = edlFixture(words, { captions: { mode: "calm", emphasis: [], max_words: 2, lead_frames: 0 } });
    const cues = captionCues(edl, words, { hook: "h1", length: "full" });
    const errors = checkEdl(edl, lintContext(words, du)).errors.filter((e) => e.startsWith("C06"));
    expect(cues[0]!.text).toBe("There is");
    expect(errors.some((e) => e.includes('"There is"'))).toBe(false);
    // "a" is said at 1.52 s; its phrase comes up later, never more than half a second.
    const said = words.get(cues[1]!.words[0]!)!.start - edl.segments[0]!.in;
    expect(cues[1]!.start).toBeGreaterThan(said);
    expect(cues[1]!.start - said).toBeLessThanOrEqual(0.5 + 1e-6);
  });
});
