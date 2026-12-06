// Check C06 to C10 (WP 1.4): caption reading time, no early punchline,
// everything inside the safe zone of every aspect, one moving thing at a
// time, and licensed assets only.
import { beforeAll, describe, expect, test } from "vitest";
import { captionBox, safeZoneFor, type BrandKit } from "../../../shared/brand.ts";
import { checkEdl, textFits } from "../../../stations/12-direct/check.ts";
import { codes, kitOf, lintContext } from "../../helpers/check.ts";
import { edlFixture, sixBySix, wordsOf } from "../../helpers/edl.ts";

const words = wordsOf(sixBySix());
let du: BrandKit;
beforeAll(async () => {
  du = await kitOf("divine-union");
});
const errorsOf = (edl: ReturnType<typeof edlFixture>, kit = du) => checkEdl(edl, lintContext(words, kit)).errors;

describe("C06: reading time", () => {
  test("pass: calm six-word phrases", () => {
    expect(codes(errorsOf(edlFixture(words)))).not.toContain("C06");
  });
  test("warn: one word at a time, up as long as each word is spoken, is as slow as the speech allows", () => {
    // F7: quick phrases join a neighbour (up to max_words plus 2) or take time from the next.
    // What still reads too fast is up for its whole spoken span, so no edit can slow it: a warning.
    const result = checkEdl(edlFixture(words, { captions: { mode: "calm", emphasis: [], max_words: 1, lead_frames: 0 } }), lintContext(words, du));
    expect(codes(result.errors)).not.toContain("C06");
    expect(result.warnings.filter((w) => w.startsWith("C06"))).toEqual([
      'C06 h1/full: "assessed" is on screen 0.40 s; it needs 0.72 s (the words go by that fast)',
      'C06 h1/full: "this" is on screen 0.40 s; it needs 0.70 s (the words go by that fast)',
      'C06 h1/full: "morning." is on screen 0.45 s; it needs 0.72 s (the words go by that fast)',
    ]);
  });
});

describe("C07: no caption before its word", () => {
  test("pass: two frames", () => {
    expect(codes(errorsOf(edlFixture(words)))).not.toContain("C07");
  });
  test("fail: four frames early shows a punchline early", () => {
    expect(errorsOf(edlFixture(words, { captions: { mode: "calm", emphasis: [], max_words: 6, lead_frames: 4 } }))).toContain(
      "C07: captions fade in 4 frames early; at most 2, so no punchline shows early",
    );
  });
});

describe("C08: inside the safe zone of every aspect", () => {
  test("pass: vertical and wide renders of the kit's layouts", () => {
    const edl = edlFixture(words, { variants: { hooks: [{ id: "h1", hook_card: null, open_segment: null }], lengths: [{ id: "full", drop_segments: [] }], aspects: ["9:16", "16:9", "4:5"] } });
    expect(errorsOf(edl).filter((e) => e.startsWith("C08"))).toEqual([]);
  });
  test("fail: a caption band moved into the platform's buttons", () => {
    const low: BrandKit = { ...du, layouts: { ...du.layouts, default: { ...du.layouts.default, caption: { x: 0.112, y: 0.7, w: 0.7, h: 0.083 } } } };
    expect(errorsOf(edlFixture(words), low)).toContain("C08 9:16: the caption box is outside the safe zone");
  });
  // M1 1.8: the critic's caption_band fix moves the band; Check measures the banded box.
  test("pass: a caption band moved up or down stays inside the safe zone", () => {
    for (const band of ["kit", "upper", "lower"] as const) {
      const edl = edlFixture(words, { captions: { mode: "calm", emphasis: [], max_words: 6, lead_frames: 2, band } });
      expect(errorsOf(edl).filter((e) => e.startsWith("C08")), band).toEqual([]);
    }
  });
  test("captionBox: upper mirrors the kit's box, lower sits on the safe zone's floor, both inside it", () => {
    const kitBox = captionBox(du, "9:16", undefined);
    const up = captionBox(du, "9:16", "upper");
    const low = captionBox(du, "9:16", "lower");
    expect(captionBox(du, "9:16", "kit")).toEqual(kitBox);
    expect(up.y).toBeLessThan(0.5);
    expect(up.y + up.h).toBeLessThanOrEqual(0.5 + 1e-6);
    const floor = 1 - safeZoneFor(du, "9:16").bottom / 1920;
    expect(low.y + low.h).toBeCloseTo(floor, 5);
    expect([up.w, up.h, low.w, low.h]).toEqual([kitBox.w, kitBox.h, kitBox.w, kitBox.h]);
  });
  test("fail: a band whose box can't fit the safe zone", () => {
    const tall: BrandKit = { ...du, layouts: { ...du.layouts, default: { ...du.layouts.default, caption: { x: 0.112, y: 0.05, w: 0.7, h: 0.9 } } } };
    const edl = edlFixture(words, { captions: { mode: "calm", emphasis: [], max_words: 6, lead_frames: 2, band: "upper" } });
    expect(errorsOf(edl, tall)).toContain("C08 9:16: the caption box (band upper) is outside the safe zone");
  });
  test("fail: a hook card that can't fit its box", () => {
    const long = "Your aura has been assessed and found overdue by eleven thousand lifetimes of interest";
    const edl = edlFixture(words, { beats: [{ id: "b1", kind: "hook_card", at: "s1:w1", text: long, who: null, cta: null, motion: "fade", duration: 0.7, hold_sec: 1.4 }] });
    expect(errorsOf(edl)).toContain(`C08 9:16: beat b1's "${long}" overflows its box`);
  });
  test("a beat kind the kit has no box for", () => {
    const edl = edlFixture(words, { beats: [{ id: "b9", kind: "lower_third", at: "s1:w1", text: "Divine Father", who: "father", cta: null, motion: "fade", duration: 0.7, hold_sec: 1 }] });
    const noBox: BrandKit = { ...du, layouts: { default: { ...du.layouts.default, beats: {} } } };
    expect(errorsOf(edl, noBox)).toContain("C08 9:16: beat b9 (lower_third) has no box in the kit");
  });
  test("textFits wraps by words", () => {
    const box = { x: 0, y: 0, w: 0.5, h: 0.1 };
    expect(textFits("Per aura.", box, 90, { width: 1080, height: 1920 })).toBe(true);
    expect(textFits("one two three four five six seven eight nine ten eleven twelve thirteen", box, 90, { width: 1080, height: 1920 })).toBe(false);
  });
});

describe("C09: one moving thing at a time", () => {
  test("fail: two beats entering together", () => {
    const edl = edlFixture(words, {
      beats: [
        { id: "b1", kind: "hook_card", at: "s1:w1", text: "Your aura.", who: null, cta: null, motion: "fade", duration: 0.7, hold_sec: 1.4 },
        { id: "b2", kind: "signature", at: "s1:w2", text: null, who: null, cta: null, motion: "settle", duration: 0.7, hold_sec: 1 },
      ],
    });
    expect(errorsOf(edl)).toContain("C09 h1/full: beats b1 and b2 move at the same time");
  });
  test("pass: one settles while the other holds still", () => {
    const edl = edlFixture(words, {
      beats: [
        { id: "b1", kind: "hook_card", at: "s1:w1", text: "Your aura.", who: null, cta: null, motion: "fade", duration: 0.7, hold_sec: 1.4 },
        { id: "b2", kind: "signature", at: "s1:w8", text: null, who: null, cta: null, motion: "settle", duration: 0.7, hold_sec: 1 },
      ],
    });
    expect(codes(errorsOf(edl))).not.toContain("C09");
  });
});

describe("C10: licensed assets only", () => {
  test("pass: an OFL font", () => {
    expect(codes(errorsOf(edlFixture(words)))).not.toContain("C10");
  });
  test("fail: an unknown license, generated without rights, and a bed nobody listed", () => {
    const edl = edlFixture(words, {
      sound: { voice: "lane", bed: "bowl_slow_01", bed_db: -13, hits: [] },
      assets: [
        { id: "track", kind: "music", license: "other", ai_generated: false, commercial_rights: false },
        { id: "halo", kind: "image", license: "generated", ai_generated: true, commercial_rights: false },
      ],
    });
    expect(errorsOf(edl).filter((e) => e.startsWith("C10"))).toEqual([
      "C10: asset track has license other; only own, CC0, OFL, Apache-2.0 or generated with commercial rights",
      "C10: asset halo is generated without commercial rights",
      "C10: sound bowl_slow_01 is not a listed asset",
    ]);
  });

  // Upgrades v2 item 6: music beds from the lane's library.
  const sunoBed = (rights: boolean) => ({ id: "bed-12", kind: "music" as const, license: "generated" as const, ai_generated: true, commercial_rights: rights });
  const withBed = (rights: boolean) => edlFixture(words, { sound: { voice: "lane", bed: "bed-12", bed_db: -13, hits: [] }, assets: [sunoBed(rights)] });

  test("pass: a bed that is in the lane's library, made on a paid plan", () => {
    const r = checkEdl(withBed(true), lintContext(words, du, { beds: ["bed-12", "bed-13"] }));
    expect(codes(r.errors)).not.toContain("C10");
    expect(r.warnings.filter((w) => w.startsWith("C10"))).toEqual([]);
  });

  test("warn, never block: a library bed with no paid-plan licence on record is bed_licence_unknown", () => {
    const r = checkEdl(withBed(false), lintContext(words, du, { beds: ["bed-12"] }));
    expect(codes(r.errors)).not.toContain("C10");
    expect(r.warnings.filter((w) => w.startsWith("C10"))).toEqual([expect.stringMatching(/^C10 bed_licence_unknown: bed-12's music has no paid-plan licence on record/)]);
  });

  test("fail: a bed that is not in the lane's library", () => {
    const r = checkEdl(withBed(true), lintContext(words, du, { beds: ["bed-13"] }));
    expect(r.errors.filter((e) => e.startsWith("C10"))).toEqual(["C10: bed bed-12 is not in Divine Union's bed library (bed-13)"]);
    expect(checkEdl(withBed(true), lintContext(words, du, { beds: [] })).errors).toContain("C10: bed bed-12 is not in Divine Union's bed library (it has none yet)");
  });
});
