// Red-team H2 (2026-11-19): what the characters say is burned in as captions
// and written to SRT and VTT, and Check (C14) read only the cards. Now every
// version's spoken words are scanned in a kayfabe lane (C27): a tell or Rye's
// identity that would be captioned is an error the Director fixes (cut it, or
// mask it in the captions); a masked or uncaptioned one is a "bleep or cut"
// item for Rye; a cheap price or a health claim said aloud is a flag.
import { expect, test } from "vitest";
import { captionCues, type Edl } from "../../shared/edl.ts";
import { spokenScan } from "../../shared/caption-scan.ts";
import { fallbackModel } from "../../stations/12-direct/fallback.ts";
import { checkEdl } from "../../stations/12-direct/check.ts";
import { toSrt, toVtt } from "../../stations/16-package/captions-files.ts";
import { FIXTURE_MOMENTS, kitOf, lintContext } from "../helpers/check.ts";
import { edlFixture, timedTranscript, wordsOf } from "../helpers/edl.ts";

// Six words a sentence: w11 is "comedy", w13-w18 says a cheap price, w19-w24 a health claim.
const SAID = [
  "There is a tax on auras.",
  "This is not a comedy show.",
  "It is forty dollars an hour.",
  "It cures your cancer by Tuesday.",
  "Nobody pays it in this lifetime.",
  "The Ministry will be in touch.",
];
const words = wordsOf(timedTranscript(SAID));
const c27 = (edl: Edl, ctx = {}) => checkEdl(edl, { ...lintContext(words, ctxKit), ...ctx }).errors.filter((e) => e.startsWith("C27"));
let ctxKit: Awaited<ReturnType<typeof kitOf>>;

test("a tell said on camera and captioned is a Check error", async () => {
  ctxKit = await kitOf();
  const edl = edlFixture(words);
  const errors = c27(edl);
  expect(errors).toEqual([expect.stringMatching(/^C27 tiktok: the audio says "comedy" \(s1:w11\) and the captions show it/)]);
  expect(checkEdl(edl, lintContext(words, ctxKit)).ok).toBe(false);
});

test("masking the word in the captions clears the error, draws [ ] in its place, and leaves a bleep-or-cut item for Rye", async () => {
  ctxKit = await kitOf();
  const edl = edlFixture(words, { captions: { mode: "calm", emphasis: [], max_words: 6, lead_frames: 2, mask: ["s1:w11"] } });
  expect(c27(edl)).toEqual([]);
  const out = checkEdl(edl, lintContext(words, ctxKit));
  expect(out.flags).toContainEqual({ flag: "bleep_or_cut", note: expect.stringMatching(/^bleep_or_cut: "comedy" \(s1:w11\) is masked in the tiktok captions; the audio still says it/) });
  const cues = captionCues(edl, words);
  const text = cues.map((c) => c.text).join(" ");
  expect(text).toContain("not a [ ] show.");
  expect(text).not.toMatch(/comedy/i);
  expect(toSrt(cues)).not.toMatch(/comedy/i);
  expect(toVtt(cues)).not.toMatch(/comedy/i);
  // The word ids are kept, so the renderer still times the cue on the word.
  expect(cues.flatMap((c) => c.words)).toContain("s1:w11");
});

test("cutting the word clears the error too", async () => {
  ctxKit = await kitOf();
  const edl = edlFixture(words, { segments: [
    { id: "g1", src: "s1", in_word: "s1:w1", out_word: "s1:w6", pad_in_ms: 150, pad_out_ms: 150, fade_ms: 30, audio_from: "s1", hold_after_ms: 0, protected_pauses: [] },
    { id: "g2", src: "s1", in_word: "s1:w13", out_word: "s1:w18", pad_in_ms: 150, pad_out_ms: 150, fade_ms: 30, audio_from: "s1", hold_after_ms: 900, protected_pauses: [{ after_word: "s1:w18", ms: 900 }] },
  ] });
  expect(c27(edl)).toEqual([]);
});

test("with captions off the word isn't shown, so it's a bleep-or-cut item, not an error", async () => {
  ctxKit = await kitOf();
  const edl = edlFixture(words, { captions: { mode: "none", emphasis: [], max_words: 6, lead_frames: 2 } });
  expect(c27(edl)).toEqual([]);
  expect(checkEdl(edl, lintContext(words, ctxKit)).flags.map((f) => f.flag)).toContain("bleep_or_cut");
});

test("Rye's identity said aloud is caught the same way", async () => {
  ctxKit = await kitOf();
  // A capital Rye is the name by itself; a lowercase one only with what makes it a name.
  for (const [line, said, ids] of [
    ["And Rye says it is overdue.", "Rye", "s1:w8"],
    ["And rye says it is overdue.", "rye says", "s1:w8-s1:w9"],
  ] as const) {
    const w = wordsOf(timedTranscript(["There is a tax on auras.", line, ...SAID.slice(2)]));
    const errors = checkEdl(edlFixture(w), lintContext(w, ctxKit)).errors.filter((e) => e.startsWith("C27"));
    expect(errors).toEqual([expect.stringContaining(`the audio says "${said}" (${ids}) and the captions show it; it names Rye's real identity`)]);
  }
  // Rye bread on camera is just bread.
  const bread = wordsOf(timedTranscript(["There is a tax on auras.", "Have some rye bread with it.", ...SAID.slice(2)]));
  expect(checkEdl(edlFixture(bread), lintContext(bread, ctxKit)).errors.filter((e) => e.startsWith("C27"))).toEqual([]);
});

test("a cheap price and a health claim said aloud are flags, never errors", async () => {
  ctxKit = await kitOf();
  const edl = edlFixture(words, { segments: [
    { id: "g1", src: "s1", in_word: "s1:w13", out_word: "s1:w24", pad_in_ms: 150, pad_out_ms: 150, fade_ms: 30, audio_from: "s1", hold_after_ms: 0, protected_pauses: [] },
  ] });
  const out = spokenScan(edl, words, { priceFloorUsd: 11111 });
  expect(out.errors).toEqual([]);
  const flags = out.flags.map((f) => f.note);
  expect(flags).toContainEqual(expect.stringMatching(/^price_too_plausible: 'forty dollars' said in the tiktok version at [\d.]+ s, under the \$11,111 floor/));
  expect(flags).toContainEqual(expect.stringMatching(/^health_claim: 'cures' said in the tiktok version/));
});

test("a sincere lane's spoken words aren't held to kayfabe", async () => {
  const kit = await kitOf("regen-civics");
  const edl = edlFixture(words, { lane: "regen-civics", recipe: { direct: "direct@1", brand: "regen-civics@1", check: "check@1", mine: "mine@1" } });
  expect(checkEdl(edl, lintContext(words, kit)).errors.filter((e) => e.startsWith("C27"))).toEqual([]);
});

test("a masked word must be one of the EDL's words (C11)", async () => {
  ctxKit = await kitOf();
  const edl = edlFixture(words, { captions: { mode: "calm", emphasis: [], max_words: 6, lead_frames: 2, mask: ["s1:w11", "s1:w999"] } });
  expect(checkEdl(edl, lintContext(words, ctxKit)).errors).toContainEqual(expect.stringMatching(/^C11: the caption mask names s1:w999/));
});

test("the fallback edit masks what it can't cut, so a piece still arrives", async () => {
  ctxKit = await kitOf();
  const fb = fallbackModel({ lane: "divine-union", platforms: ["tiktok"], moments: FIXTURE_MOMENTS, kit: ctxKit, words });
  expect(fb.model.captions.mask).toEqual(["s1:w11"]);
  expect(fb.warnings.join("\n")).toContain("masked");
});
