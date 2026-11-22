// WP 1.6b review findings 10 and 11: X counts by weight (emoji and CJK 2,
// URLs 23), hashtags written into the caption count toward the platform's
// limit, YouTube's description refuses < and > like its title, and the
// chapters block is linted as its own field.
import { expect, test } from "vitest";
import { laneOf, type Lane, type LaneId } from "../../shared/lanes.ts";
import { PROFILES, textLength, xWeightedLength } from "../../shared/platforms.ts";
import { cleanChapters, hashtagsIn, lintPackage, trimPackage, type LintContext, type PackageText } from "../../stations/16-package/lint.ts";

const DU = laneOf("divine-union");
// A sincere lane outside the search rule (the Rye lane was one until it folded into Regen Civics, 2026-11-22).
const RYE: Lane = { ...laneOf("regen-civics"), id: "plain-sincere" as LaneId };
const text = (over: Partial<PackageText> = {}): PackageText => ({ title: null, description: "Your aura has been assessed.", hashtags: [], first_comment: null, alt_text: null, ...over });
const codes = (t: PackageText, c: LintContext) => lintPackage(t, c).errors.map((e) => `${e.code}:${e.field}`);
const ctx = (platform: LintContext["platform"], over: Partial<LintContext> = {}): LintContext => ({ lane: RYE, platform, searchPhrase: null, ...over });

test("X's weighted length: Latin 1, CJK and emoji 2, any URL 23", () => {
  expect(xWeightedLength("hello")).toBe(5);
  expect(xWeightedLength("こんにちは")).toBe(10);
  expect(xWeightedLength("🌙")).toBe(2);
  expect(xWeightedLength("👨‍👩‍👧")).toBe(2);
  expect(xWeightedLength("see https://example.com/a/very/long/path?with=query")).toBe(4 + 23);
  expect(xWeightedLength("see example.org")).toBe(4 + 23);
  expect(PROFILES.x.text.descriptionUnit).toBe("weighted");
  expect(textLength("🌙🌙", "weighted")).toBe(4);
});

test("X: 140 emoji fill 280; one more is over; the trim keeps the post inside the weight", () => {
  expect(codes(text({ description: "🌙".repeat(140) }), ctx("x"))).toEqual([]);
  expect(codes(text({ description: "🌙".repeat(141) }), ctx("x"))).toEqual(["too_long:description"]);
  const fixed = trimPackage(text({ description: `${"🌙 ".repeat(150)}end` }), ctx("x")).text;
  expect(xWeightedLength(fixed.description)).toBeLessThanOrEqual(280);
});

test("hashtags in the caption count toward the limit: Instagram 5, X 2, Threads 1", () => {
  expect(hashtagsIn("Planting day #garden #seeds, more #soon")).toEqual(["#garden", "#seeds", "#soon"]);
  expect(codes(text({ description: "Day #a #b #c", hashtags: ["#d", "#e"] }), ctx("instagram_reel"))).toEqual([]);
  expect(codes(text({ description: "Day #a #b #c", hashtags: ["#d", "#e", "#f"] }), ctx("instagram_reel"))).toEqual(["too_many_hashtags:hashtags"]);
  expect(codes(text({ description: "Day #a #b #c" }), ctx("x"))).toEqual(["too_many_hashtags:description"]);
  expect(codes(text({ description: "Day #a", hashtags: ["#b"] }), ctx("threads"))).toEqual(["too_many_hashtags:hashtags"]);
  // The trim drops the list's tags first, then makes the caption's extra tags plain words.
  const fixed = trimPackage(text({ description: "Day #a #b #c", hashtags: ["#d"] }), ctx("x")).text;
  expect([fixed.description, fixed.hashtags]).toEqual(["Day #a #b c", []]);
});

test("YouTube's description refuses < and > as its title does (YouTube Data API, videos#snippet.description)", () => {
  expect(PROFILES.youtube_long.text.descriptionForbidden).toEqual(["<", ">"]);
  expect(codes(text({ title: "t", description: "Aura <3" }), ctx("youtube_long"))).toEqual(["forbidden_char:description"]);
  const fixed = trimPackage(text({ title: "t", description: "Aura <3 > all" }), ctx("youtube_short")).text;
  expect(fixed.description).toBe("Aura 3  all".replace("  ", " "));
});

test("the chapters are linted as their own field: the joke, Rye, em-dashes, YouTube's < and >", () => {
  const c = ctx("youtube_long", { lane: DU });
  const ok = [
    { at_sec: 0, title: "The assessment" },
    { at_sec: 40, title: "The findings" },
    { at_sec: 80, title: "What you owe" },
  ];
  expect(codes(text({ title: "Your aura" }), { ...c, chapters: ok })).toEqual([]);
  for (const bad of ["A comedy break", "Rye explains", "The fee — paid", "Fees <today>"]) {
    const chapters = [...ok.slice(0, 2), { at_sec: 80, title: bad }];
    expect([bad, codes(text({ title: "Your aura" }), { ...c, chapters }).some((x) => x.endsWith(":chapters"))]).toEqual([bad, true]);
  }
  // What the station keeps: fixed in place where it can be, else no chapters, with a note.
  expect(cleanChapters([...ok.slice(0, 2), { at_sec: 80, title: "The fee — paid <now>" }], DU, "youtube_long")).toEqual({
    chapters: [...ok.slice(0, 2), { at_sec: 80, title: "The fee, paid now" }],
    note: "lint: trimmed the chapters: em-dashes and refused characters",
  });
  expect(cleanChapters([...ok.slice(0, 2), { at_sec: 80, title: "A comedy break" }], DU, "youtube_long")).toEqual({ chapters: [], note: "lint: trimmed the chapters: one named the joke or Rye, so there are none" });
  expect(cleanChapters(ok, DU, "youtube_long")).toEqual({ chapters: ok, note: null });
});
