// WP 1.6b review finding 4: an empty field is a lint error (so a missing
// platform retries), and the trim drops a whole sentence that names the joke
// or Rye, never a word out of its middle. A field left empty or broken falls
// back to the caption's first line, else it stays a lint error.
import { expect, test } from "vitest";
import { dropTellSentences, isBroken } from "../../shared/kayfabe.ts";
import { laneOf, type Lane, type LaneId } from "../../shared/lanes.ts";
import type { PlatformId } from "../../shared/platforms.ts";
import { hasLintErrors, lintEntries, lintPackage, trimPackage, type LintContext, type PackageText } from "../../stations/16-package/lint.ts";

const DU = laneOf("divine-union");
// A sincere lane outside the search rule (the Rye lane was one until it folded into Regen Civics, 2026-11-22).
const RYE: Lane = { ...laneOf("regen-civics"), id: "plain-sincere" as LaneId };
const text = (over: Partial<PackageText> = {}): PackageText => ({ title: null, description: "Your aura has been assessed.", hashtags: [], first_comment: null, alt_text: null, ...over });
const ctx = (platform: PlatformId, lane = DU): LintContext => ({ lane, platform, searchPhrase: null });
const codes = (t: PackageText, c: LintContext) => lintPackage(t, c).errors.map((e) => `${e.code}:${e.field}`);

test("an empty or whitespace title (where the platform has one) or caption is an error", () => {
  expect(codes(text({ title: "" }), ctx("youtube_short", RYE))).toEqual(["no_field:title"]);
  expect(codes(text({ title: "   " }), ctx("youtube_short", RYE))).toEqual(["no_field:title"]);
  expect(codes(text({ description: " \n " }), ctx("tiktok", RYE))).toEqual(["no_field:description"]);
  // Stories take no caption: an empty one is right.
  expect(codes(text({ description: "" }), ctx("instagram_story", RYE))).toEqual([]);
});

test("a sentence that names the joke goes whole; the rest reads as written", () => {
  expect(dropTellSentences("A satirical look at auras. Your aura is overdue.")).toBe("Your aura is overdue.");
  expect(dropTellSentences("Your aura is overdue! Brought to you by Rye Cordon. Pay at once.")).toBe("Your aura is overdue! Pay at once.");
  expect(dropTellSentences("Line one\nA comedy line\nLine three")).toBe("Line one\nLine three");
  expect(dropTellSentences("Nothing to drop here.")).toBe("Nothing to drop here.");
  expect(isBroken(".")).toBe(true);
  expect(isBroken("A")).toBe(true);
  expect(isBroken("A About Auras")).toBe(false);
});

test("a title that is all tell falls back to the caption's first line, which is itself clean", () => {
  const c = ctx("youtube_short");
  const { text: fixed, notes } = trimPackage(text({ title: "A Comedy About Auras", description: "A parody of auras. Your aura is overdue. More soon." }), c);
  expect(fixed.title).toBe("Your aura is overdue.");
  expect(fixed.description).toBe("Your aura is overdue. More soon.");
  expect(lintPackage(fixed, c).errors).toEqual([]);
  expect(notes).toContain("lint: trimmed the title: it named the joke or Rye, so it is the caption's first line");
});

test("nothing clean left: the error stays, and the package isn't ready", () => {
  const c = ctx("tiktok");
  const { text: fixed, notes } = trimPackage(text({ description: "A comedy about auras." }), c);
  expect(fixed.description).toBe("");
  expect(hasLintErrors(notes)).toBe(true);
  expect(lintEntries(fixed, c)).toEqual(["lint: the caption is empty"]);
  // A first comment or alt text with nothing left goes.
  const fc = trimPackage(text({ first_comment: "Satire, obviously.", alt_text: "A spoof." }), c).text;
  expect([fc.first_comment, fc.alt_text]).toEqual([null, null]);
});

test("trim notes aren't errors; leftover lint is", () => {
  expect(hasLintErrors(["lint: trimmed the title to 100 characters", "price_too_plausible: '$40' in the title"])).toBe(false);
  expect(hasLintErrors(["lint: the caption is empty"])).toBe(true);
});
