// Check C11 to C15 (WP 1.4): anchors are word ids in the cut (with IT
// Reelsmaker's earlier-occurrence pitfall), lengths, the tone ceiling, the
// Divine Union text rules (the absurdity is the tell) and no em-dash anywhere.
import { beforeAll, describe, expect, test } from "vitest";
import type { BrandKit } from "../../../shared/brand.ts";
import type { Beat } from "../../../shared/edl.ts";
import { checkEdl } from "../../../stations/12-direct/check.ts";
import { codes, kitOf, lintContext } from "../../helpers/check.ts";
import { edlFixture, seg, sixBySix, wordsOf } from "../../helpers/edl.ts";

const words = wordsOf(sixBySix());
let du: BrandKit;
let civics: BrandKit;
let ship: BrandKit;
beforeAll(async () => {
  du = await kitOf("divine-union");
  civics = await kitOf("regen-civics");
  ship = await kitOf("regen-civics", "ReGen Ship");
});
const beat = (over: Partial<Beat>): Beat => ({ id: "b1", kind: "hook_card", at: "s1:w1", text: "Your aura has been assessed.", who: null, cta: null, motion: "fade", duration: 0.7, hold_sec: 1.4, ...over });

describe("C11: anchors are word ids inside the cut", () => {
  test("pass: the fixture", () => {
    expect(codes(checkEdl(edlFixture(words), lintContext(words, du)).errors)).not.toContain("C11");
  });

  test("fail: an anchor on an earlier occurrence of the word the cut keeps", () => {
    // "is" is w2 and w14; only the second sentence group is kept.
    const edl = edlFixture(words, { segments: [seg("g2", "s1:w13", "s1:w18", { hold_after_ms: 900 })], beats: [beat({ at: "s1:w2" })], captions: { mode: "calm", emphasis: [], max_words: 6, lead_frames: 2 } });
    expect(checkEdl(edl, lintContext(words, du)).errors).toContain('C11 beat b1: s1:w2 "is" is not in the cut; the cut has the same word at s1:w14');
  });

  test("fail: a word nobody said, a word of another source, and a segment that runs backwards", () => {
    const edl = edlFixture(words, { segments: [seg("g1", "s1:w12", "s1:w1"), seg("g2", "s1:w13", "s1:w18", { hold_after_ms: 900 })], beats: [beat({ at: "s1:w99" })] });
    const errors = checkEdl(edl, lintContext(words, du)).errors;
    expect(errors).toContain("C11 g1: in_word s1:w12 comes after out_word s1:w1");
    expect(errors).toContain("C11 beat b1: s1:w99 is not a word in the transcripts");
    const other = edlFixture(words, { segments: [seg("g1", "s1:w1", "s1:w12", { src: "s2", audio_from: "s1" })] });
    expect(checkEdl({ ...other, segments: other.segments }, lintContext(words, du)).errors).toContain("C11 g1: in_word s1:w1 is not a word of s2");
  });
});

describe("C11 per version: every hook and length variant plays something, and its beats are on words it plays", () => {
  const variants = (lengths: { id: string; drop_segments: string[] }[]) => ({ hooks: [{ id: "h1", hook_card: null, open_segment: null }], lengths, aspects: ["9:16" as const] });

  test("fail: an end card on a segment the short version drops", () => {
    const edl = edlFixture(words, {
      variants: variants([{ id: "full", drop_segments: [] }, { id: "L6", drop_segments: ["g2"] }]),
      beats: [beat({}), beat({ id: "e", kind: "end_card", at: "s1:w15", text: "Now booking.", duration: 0.7 })],
      versions: [{ ...edlFixture(words).versions[0]!, length: "L6" }],
    });
    const errors = checkEdl(edl, lintContext(words, du)).errors;
    expect(errors).toContain("C11 h1/L6: beat e is on s1:w15, which this version drops");
    expect(errors.some((e) => e.startsWith("C11 h1/full"))).toBe(false);
  });

  test("fail: a length variant nobody uses that plays nothing", () => {
    const edl = edlFixture(words, { variants: variants([{ id: "full", drop_segments: [] }, { id: "L0", drop_segments: ["g1", "g2"] }]) });
    expect(checkEdl(edl, lintContext(words, du)).errors).toContain("C11 h1/L0: plays nothing");
  });
});

describe("C12: lengths", () => {
  test("fail: outside the piece's range, and under TikTok's 3 s", () => {
    const res = checkEdl(edlFixture(words), lintContext(words, du, { piece: { length_sec: { min: 20, max: 45 }, platforms: ["tiktok"], fills: [], protect: [] } }));
    expect(res.errors).toContain("C12 tiktok: 9.3 s is outside the piece's 20 to 45 s");
    const short = edlFixture(words, { segments: [seg("g1", "s1:w1", "s1:w3")] });
    const ctx = lintContext(words, du, { piece: { length_sec: { min: 1, max: 15 }, platforms: ["tiktok"], fills: [], protect: [] } });
    expect(checkEdl(short, ctx).errors).toContain("C12 tiktok: 1.4 s is outside TikTok's 3 to 600 s");
  });
  test("outside the platform's sweet spot is a warning", () => {
    expect(checkEdl(edlFixture(words), lintContext(words, du)).warnings).toContain("C12 tiktok: 9.3 s is outside the 21 to 90 s that works there");
  });
});

describe("C13: the tone ceiling", () => {
  test("fail: a lower third Divine Union doesn't use, a whip, and an off-scale duration", () => {
    const edl = edlFixture(words, { beats: [beat({ kind: "lower_third", text: "Divine Father", motion: "whip", duration: 0.5 })] });
    const errors = checkEdl(edl, lintContext(words, du)).errors.filter((e) => e.startsWith("C13"));
    expect(errors).toEqual([
      "C13 beat b1: lower_third is not one of this lane's beats (hook_card, chapter_card, title, signature, disclosure, end_card)",
      "C13 beat b1: whip is over the premium ceiling (cut, fade, rise, draw, settle)",
      "C13 beat b1: 0.5 s is not one of the kit's durations (0.35, 0.7, 1.4)",
    ]);
  });
  test("pass: the ReGen Ship's playful ceiling takes a whip", () => {
    const edl = edlFixture(words, { lane: "regen-civics", series: "ReGen Ship", segments: [seg("g1", "s1:w1", "s1:w12", { pad_in_ms: 100, pad_out_ms: 100 }), seg("g2", "s1:w13", "s1:w18", { pad_in_ms: 100, pad_out_ms: 100, hold_after_ms: 900 })], beats: [beat({ motion: "whip" })] });
    expect(codes(checkEdl(edl, lintContext(words, ship)).errors)).not.toContain("C13");
    expect(checkEdl(edl, lintContext(words, civics)).errors).toContain("C13 beat b1: whip is over the warm ceiling (cut, fade, rise, draw, settle, grow)");
  });
});

describe("C14: Divine Union's text rules", () => {
  test("fail: a text that names the joke", () => {
    const edl = edlFixture(words, { beats: [beat({}), beat({ id: "e", kind: "end_card", at: null, text: "A comedy ministry.", cta: null, duration: 0.7 })] });
    expect(checkEdl(edl, lintContext(words, du)).errors).toContain('C14 beat e: "comedy" names the joke; in Divine Union the absurdity is the tell');
    const tagged = edlFixture(words, { versions: [{ ...edlFixture(words).versions[0]!, onscreen_text: "Your aura, assessed #satire" }] });
    expect(codes(checkEdl(tagged, lintContext(words, du)).errors)).toContain("C14");
  });

  test("a plausible price is a flag for Rye, never an error; an absurd one passes", () => {
    const cheap = edlFixture(words, { beats: [beat({}), beat({ id: "e", kind: "end_card", at: null, text: "Now booking.", cta: "Sessions from $40.", duration: 0.7 })] });
    const res = checkEdl(cheap, lintContext(words, du));
    expect(codes(res.errors)).not.toContain("C14");
    expect(res.flags).toEqual([expect.objectContaining({ flag: "money_mention" }), { flag: "price_too_plausible", note: "price_too_plausible: '$40' in beat e call to action, under the $11,111 floor" }]);
    expect(res.warnings.some((w) => w.startsWith("C14 price_too_plausible"))).toBe(true);
    const absurd = edlFixture(words, { beats: [beat({}), beat({ id: "e", kind: "end_card", at: null, text: "Now booking.", cta: "Field Adjacency from $111,111.", duration: 0.7 })] });
    expect(checkEdl(absurd, lintContext(words, du)).flags.map((f) => f.flag)).not.toContain("price_too_plausible");
  });

  test("lane wall: a sincere lane runs no kayfabe rule", () => {
    const edl = edlFixture(words, { lane: "regen-civics", segments: [seg("g1", "s1:w1", "s1:w12", { pad_in_ms: 100, pad_out_ms: 100 }), seg("g2", "s1:w13", "s1:w18", { pad_in_ms: 100, pad_out_ms: 100, hold_after_ms: 900 })], beats: [beat({ text: "A comedy night at the farm, $40 a seat." })] });
    const res = checkEdl(edl, lintContext(words, civics));
    expect(codes(res.errors)).not.toContain("C14");
    expect(res.flags).toEqual([]);
  });
});

describe("C15: no em-dash, every lane", () => {
  test("fail in Divine Union and in Regen Civics", () => {
    const dash = beat({ text: "Your aura — assessed." });
    expect(checkEdl(edlFixture(words, { beats: [dash] }), lintContext(words, du)).errors).toContain('C15 beat b1: no em-dash ("Your aura — assessed.")');
    const civicsEdl = edlFixture(words, { lane: "regen-civics", segments: [seg("g1", "s1:w1", "s1:w12", { pad_in_ms: 100, pad_out_ms: 100 })], beats: [dash] });
    expect(codes(checkEdl(civicsEdl, lintContext(words, civics)).errors)).toContain("C15");
  });
});
