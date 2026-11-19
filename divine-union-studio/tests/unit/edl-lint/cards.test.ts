// Check C24 and C25 (WP 1.8 review): the cards no edit may lose. C24: when
// the lane or series carries a disclosure line (Regen Civics' Priestess:
// "Animated with AI tools from Rye's original story."), the EDL has a
// disclosure beat with exactly that text. C25: a version that ends on an end
// card has one: an end_card beat (always, when the kit requires end cards),
// or card text from the version or the kit. The Director, its revise, the
// critic's fixes and the fallback are all held to them.
import { beforeAll, describe, expect, test } from "vitest";
import type { BrandKit } from "../../../shared/brand.ts";
import type { Beat, Edl } from "../../../shared/edl.ts";
import { checkEdl } from "../../../stations/12-direct/check.ts";
import { fallbackModel } from "../../../stations/12-direct/fallback.ts";
import { buildEdl } from "../../../stations/12-direct/times.ts";
import { FIXTURE_MOMENTS, kitOf, lintContext } from "../../helpers/check.ts";
import { edlFixture, sixBySix, wordsOf } from "../../helpers/edl.ts";

const words = wordsOf(sixBySix());
let du: BrandKit;
let civics: BrandKit;
let priestess: BrandKit;
beforeAll(async () => {
  du = await kitOf("divine-union");
  civics = await kitOf("regen-civics");
  priestess = await kitOf("regen-civics", "Priestess");
});

const LINE = "Animated with AI tools from Rye's original story.";
const disclosure = (text = LINE): Beat => ({ id: "d1", kind: "disclosure", at: null, text, who: null, cta: null, motion: "fade", duration: 0.7, hold_sec: 2 });
const endCard = (): Beat => ({ id: "e1", kind: "end_card", at: null, text: "Now booking.", who: null, cta: null, motion: "fade", duration: 0.7, hold_sec: 2 });
const errorsOf = (edl: Edl, kit: BrandKit) => checkEdl(edl, lintContext(words, kit)).errors.filter((e) => /^C2[45]/.test(e));
const civicsEdl = (over: Partial<Edl> = {}) => edlFixture(words, { lane: "regen-civics", series: "Priestess", beats: [], ...over });

describe("C24: the disclosure", () => {
  test("pass: the Priestess piece carries the line, exactly", () => {
    expect(errorsOf(civicsEdl({ beats: [disclosure()] }), priestess)).toEqual([]);
  });
  test("fail: dropped, or reworded", () => {
    expect(errorsOf(civicsEdl(), priestess)).toEqual([`C24: this series carries the disclosure "${LINE}"; the edit has no disclosure beat`]);
    expect(errorsOf(civicsEdl({ beats: [disclosure("Made with AI.")] }), priestess)).toEqual([`C24 beat d1: the disclosure reads "Made with AI."; it must read "${LINE}"`]);
  });
  test("a lane with no disclosure line needs none", () => {
    expect(errorsOf(edlFixture(words, { lane: "regen-civics", beats: [] }), civics)).toEqual([]);
  });
});

describe("C25: the end card", () => {
  const ending = (e: Edl, kind: "end_card" | "loop", text: string | null = null): Edl => ({ ...e, versions: e.versions.map((v) => ({ ...v, ending: { kind, text } })) });
  test("pass: an end_card ending with its beat; a loop needs none", () => {
    expect(errorsOf(ending(edlFixture(words, { beats: [endCard()] }), "end_card"), du)).toEqual([]);
    expect(errorsOf(ending(edlFixture(words, { beats: [] }), "loop"), du)).toEqual([]);
  });
  test("fail: the kit requires end cards (Divine Union) and the end_card ending has no beat", () => {
    expect(errorsOf(ending(edlFixture(words, { beats: [] }), "end_card"), du)).toEqual(["C25 tiktok: it ends on an end card and the kit requires one; the edit has no end_card beat"]);
  });
  test("a kit that doesn't require one takes the card's text instead", () => {
    const optional: BrandKit = { ...civics, end_card: { ...civics.end_card, required: false, text: null } };
    const e = edlFixture(words, { lane: "regen-civics", beats: [] });
    expect(errorsOf(ending(e, "end_card", "See you at the grove."), optional)).toEqual([]);
    expect(errorsOf(ending(e, "end_card"), optional)).toEqual(["C25 tiktok: it ends on an end card with no card: add an end_card beat or the card's text"]);
  });
});

describe("C26: Divine Union's payoff stays clear of beats", () => {
  const titleAt = (at: string): Beat => ({ id: "t1", kind: "title", at, text: "Notice.", who: null, cta: null, motion: "fade", duration: 0.7, hold_sec: 0.5 });
  const c26 = (edl: Edl, kit: BrandKit) => checkEdl(edl, lintContext(words, kit)).errors.filter((e) => e.startsWith("C26"));
  test("fail: a beat landing on a punchline word", () => {
    expect(c26(edlFixture(words, { beats: [titleAt("s1:w8")] }), du)).toEqual(["C26 beat t1: it lands on a punchline (s1:w7-s1:w12); in Divine Union a beat never covers the payoff"]);
  });
  test("fail: a beat showing over the reaction hold", () => {
    // g2 is w13-w18 with its 900 ms hold; a title at w12's segment end runs into nothing, one late in g2 runs over the hold.
    const errors = c26(edlFixture(words, { beats: [{ ...titleAt("s1:w18"), hold_sec: 2 }] }), du);
    expect(errors.join(" ")).toMatch(/C26 beat t1: it (lands on a punchline|shows over the reaction hold after s1:w18)/);
  });
  test("pass: the setup is free; other lanes don't run it; end cards are placed at the end", () => {
    expect(c26(edlFixture(words, { beats: [titleAt("s1:w2")] }), du)).toEqual([]);
    expect(c26(edlFixture(words, { lane: "regen-civics", beats: [titleAt("s1:w8")] }), civics)).toEqual([]);
    expect(c26(edlFixture(words, { beats: [endCard()] }), du)).toEqual([]);
  });
});

describe("today's edits still pass", () => {
  test("the Director fixtures, and the fallback, carry no C24 or C25 error", () => {
    expect(errorsOf(edlFixture(words), du)).toEqual([]);
    for (const [lane, kit] of [["divine-union", du], ["regen-civics", civics], ["regen-civics", priestess]] as const) {
      const fb = fallbackModel({ lane, platforms: ["tiktok", "instagram_reel", "youtube_short"], moments: FIXTURE_MOMENTS, kit, words });
      const edl = buildEdl(fb.model, { ...edlFixture(words), lane, series: kit.series }, words, FIXTURE_MOMENTS);
      expect(errorsOf(edl, kit), `${lane} ${kit.series ?? ""}`).toEqual([]);
    }
  });
});
