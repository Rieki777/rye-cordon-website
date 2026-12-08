// The critic's fix ops (WP 1.8): each of the six compiles to one of 1.4's EDL
// ops, what can't apply is rejected with its reason, and the caption band
// goes through applyEdlOps and Check like every other change.
import { beforeAll, describe, expect, test } from "vitest";
import type { BrandKit } from "../../shared/brand.ts";
import type { Edl } from "../../shared/edl.ts";
import { checkEdl } from "../../stations/12-direct/check.ts";
import { applyEdlOps } from "../../stations/12-direct/ops.ts";
import { buildEdl, toModel } from "../../stations/12-direct/times.ts";
import type { QcIssue } from "../../stations/15-qc/detectors.ts";
import { compileFixes, fixesForIssues } from "../../stations/15-qc/fixes.ts";
import { kitOf, lintContext } from "../helpers/check.ts";
import { edlFixture, sixBySix, wordsOf } from "../helpers/edl.ts";

const words = wordsOf(sixBySix());
let du: BrandKit;
beforeAll(async () => {
  du = await kitOf("divine-union");
});
const edl = () => edlFixture(words);
const one = (fix: unknown, e: Edl = edl()) => compileFixes(e, words, du, [fix], { hook: "h1", length: "full" });

describe("each of the six", () => {
  test("move_beat: the time becomes the word under it", () => {
    const { compiled } = one({ op: "move_beat", beat: "b1", to_sec: 1.7 });
    expect(compiled[0]!.op).toMatchObject({ op: "set_beat", beat: "b1", set: { at: expect.stringMatching(/^s1:w\d+$/) } });
    expect((compiled[0]!.op as { set: { at: string } }).set.at).not.toBe("s1:w1");
  });
  test("shorten_text: a beat, a hook card or a platform's on-screen text, only shorter", () => {
    expect(one({ op: "shorten_text", target: "beat", id: "b1", text: "Aura assessed." }).compiled[0]!.op).toEqual({ op: "set_beat", beat: "b1", set: { text: "Aura assessed." } });
    expect(one({ op: "shorten_text", target: "onscreen", id: "tiktok", text: "Assessed." }).compiled[0]!.op).toEqual({ op: "set_version", platform: "tiktok", set: { onscreen_text: "Assessed." } });
    const hooked = edlFixture(words, { variants: { hooks: [{ id: "h1", hook_card: "Your aura is overdue.", open_segment: null }], lengths: [{ id: "full", drop_segments: [] }], aspects: ["9:16"] } });
    expect(one({ op: "shorten_text", target: "hook", id: "h1", text: "Overdue." }, hooked).compiled[0]!.op).toEqual({ op: "set_hook", hook: "h1", hook_card: "Overdue.", open_segment: null });
    expect(one({ op: "shorten_text", target: "beat", id: "b1", text: "Your aura has been assessed, at length." }).rejected[0]!.why).toMatch(/not shorter/);
  });
  test("caption_band, framing, swap_template, drop_beat", () => {
    expect(one({ op: "caption_band", band: "upper" }).compiled[0]!.op).toEqual({ op: "set_captions", set: { band: "upper" } });
    expect(one({ op: "framing", segment: "g2", mode: "speaker" }).compiled[0]!.op).toEqual({ op: "set_framing", segment: "g2", mode: "speaker" });
    expect(one({ op: "swap_template", beat: "b1", kind: "title" }).compiled[0]!.op).toEqual({ op: "set_beat", beat: "b1", set: { kind: "title" } });
    expect(one({ op: "drop_beat", beat: "b1" }).compiled[0]!.op).toEqual({ op: "remove_beat", beat: "b1" });
  });
});

describe("move_beat in Divine Union", () => {
  test("never onto a punchline or over a reaction hold; the setup is fine", () => {
    // Output times: w1 near 0.15 s; the second sentence (moment 1's punchline, w7-w12) from about 3.45 s.
    const onPunch = one({ op: "move_beat", beat: "b1", to_sec: 3.6 });
    expect(onPunch.compiled).toEqual([]);
    expect(onPunch.rejected[0]!.why).toMatch(/moving beat b1 to 3\.60 s: it lands on a punchline/);
    expect(one({ op: "move_beat", beat: "b1", to_sec: 0.6 }).compiled.length).toBe(1);
  });
});

describe("what never applies", () => {
  test("unknown beats and segments, a kind the lane has no box for, a band already set", () => {
    expect(one({ op: "drop_beat", beat: "b9" }).rejected[0]!.why).toBe("no beat b9");
    expect(one({ op: "framing", segment: "g9", mode: "fit" }).rejected[0]!.why).toBe("no segment g9");
    expect(one({ op: "swap_template", beat: "b1", kind: "lower_third" }).rejected[0]!.why).toMatch(/not one of this lane's beats/);
    expect(one({ op: "caption_band", band: "kit" }).rejected[0]!.why).toMatch(/already/);
    // Past the end is the last word: the punchline, so Divine Union refuses it.
    expect(one({ op: "move_beat", beat: "b1", to_sec: 999 }).rejected[0]!.why).toMatch(/punchline/);
  });
  test("Divine Union: a shorter text that names the genre, or carries an em-dash, never lands", () => {
    expect(one({ op: "shorten_text", target: "beat", id: "b1", text: "A parody notice." }).rejected[0]!.why).toMatch(/absurdity is the tell/);
    expect(one({ op: "shorten_text", target: "beat", id: "b1", text: "Aura — assessed." }).rejected[0]!.why).toBe("no em-dash");
  });
  test("the disclosure stays as it is: no op touches it", () => {
    const e = edlFixture(words, { beats: [{ id: "d1", kind: "disclosure", at: "s1:w2", text: "Animated with AI tools from Rye's original story.", who: null, cta: null, motion: "fade", duration: 0.7, hold_sec: 1 }] });
    for (const fix of [
      { op: "drop_beat", beat: "d1" },
      { op: "swap_template", beat: "d1", kind: "title" },
      { op: "move_beat", beat: "d1", to_sec: 3 },
      { op: "shorten_text", target: "beat", id: "d1", text: "AI." },
    ]) {
      const out = one(fix, e);
      expect(out.compiled, fix.op).toEqual([]);
      expect(out.rejected[0]!.why).toBe("the disclosure stays as it is");
    }
  });
  test("the end card stays while the kit requires one or a version ends on it", () => {
    const card = { id: "e1", kind: "end_card" as const, at: null, text: "Now booking.", who: null, cta: null, motion: "fade" as const, duration: 0.7, hold_sec: 2 };
    const e = edlFixture(words, { beats: [card] });
    // Divine Union's kit requires end cards.
    expect(one({ op: "drop_beat", beat: "e1" }, e).rejected[0]!.why).toBe("the end card stays: the kit requires one, or a version ends on it");
    expect(one({ op: "swap_template", beat: "e1", kind: "title" }, e).rejected[0]!.why).toMatch(/the end card stays/);
    // A kit that doesn't, with no version ending on it: the critic may drop it; with a version ending on it, not.
    const optional: BrandKit = { ...du, end_card: { ...du.end_card, required: false } };
    expect(compileFixes(e, words, optional, [{ op: "drop_beat", beat: "e1" }]).compiled.length).toBe(1);
    const ends = { ...e, versions: e.versions.map((v) => ({ ...v, ending: { kind: "end_card" as const, text: null } })) };
    expect(compileFixes(ends, words, optional, [{ op: "drop_beat", beat: "e1" }]).compiled).toEqual([]);
    // Shortening its text is fine.
    expect(one({ op: "shorten_text", target: "beat", id: "e1", text: "Booking." }, e).compiled.length).toBe(1);
  });
});

describe("through applyEdlOps and Check", () => {
  test("a caption band fix is a new model that passes Check C08", () => {
    const e = edl();
    const { compiled } = one({ op: "caption_band", band: "lower" }, e);
    const applied = applyEdlOps(toModel(e), compiled.map((c) => c.op));
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    expect(applied.model.captions.band).toBe("lower");
    const next = buildEdl(applied.model, { ...e, version: 2, made_by: "critic_fix" }, words);
    const check = checkEdl(next, lintContext(words, du));
    expect(check.errors.filter((x) => x.startsWith("C08"))).toEqual([]);
  });
});

describe("technical QC's Director-fixable failures", () => {
  const issue = (code: QcIssue["code"], data: Record<string, string>, kind = "caption"): QcIssue => ({ code, class: "director", fail: true, at: 1, message: "", target: { item: "c1", kind }, data });
  test("code always moves the caption away: off the bottom, up; off the top, down; off a face, to the other half", () => {
    expect(fixesForIssues([issue("text_outside_safe", { side: "bottom" })], edl())).toEqual([{ op: "caption_band", band: "upper" }]);
    expect(fixesForIssues([issue("text_outside_safe", { side: "top" })], edl())).toEqual([{ op: "caption_band", band: "lower" }]);
    expect(fixesForIssues([issue("text_on_face", { face_side: "top" })], edl())).toEqual([{ op: "caption_band", band: "lower" }]);
    expect(fixesForIssues([issue("text_on_face", { face_side: "bottom" })], edl())).toEqual([{ op: "caption_band", band: "upper" }]);
  });
  test("one band move at most; a beat's problem is left to the critic", () => {
    expect(fixesForIssues([issue("text_outside_safe", { side: "bottom" }), issue("text_on_face", { face_side: "bottom" })], edl()).length).toBe(1);
    expect(fixesForIssues([issue("text_on_face", { face_side: "top" }, "hook_card")], edl())).toEqual([]);
  });
});
