// WP 1.6b: the package lint against the platform profiles and the lanes' rules.
import { expect, test } from "vitest";
import { lintPackageFields } from "../../shared/kayfabe.ts";
import { laneOf, type Lane, type LaneId } from "../../shared/lanes.ts";
import type { PlatformId } from "../../shared/platforms.ts";
import { fitWords, lintEntries, lintPackage, postText, trimPackage, type LintContext, type PackageText } from "../../stations/16-package/lint.ts";

const DU = laneOf("divine-union");
const RC = laneOf("regen-civics");
// A sincere lane outside the search rule and with no flags opted in. The Rye lane was one until it
// folded into Regen Civics (2026-11-22); the lint still serves such a lane.
const RYE: Lane = { ...laneOf("regen-civics"), id: "plain-sincere" as LaneId };

const text = (over: Partial<PackageText> = {}): PackageText => ({
  title: null,
  description: "Your aura has been assessed.",
  hashtags: ["#aura"],
  first_comment: null,
  alt_text: null,
  ...over,
});
const ctx = (platform: PlatformId, over: Partial<LintContext> = {}): LintContext => ({ lane: RYE, platform, searchPhrase: null, ...over });
const codes = (t: PackageText, c: LintContext) => lintPackage(t, c).errors.map((e) => `${e.code}:${e.field}`);

test("a clean package passes on every surface it fits", () => {
  expect(codes(text(), ctx("tiktok"))).toEqual([]);
  expect(codes(text({ title: "The aura tax" }), ctx("youtube_short"))).toEqual([]);
  expect(codes(text({ hashtags: ["#a", "#b"] }), ctx("x"))).toEqual([]);
});

test("titles: YouTube's 100, its forbidden < and >, a title where there is none, none where one is needed", () => {
  expect(codes(text({ title: "x".repeat(100) }), ctx("youtube_long"))).toEqual([]);
  expect(codes(text({ title: "x".repeat(101) }), ctx("youtube_long"))).toEqual(["too_long:title"]);
  expect(codes(text({ title: "Aura <3" }), ctx("youtube_short"))).toEqual(["forbidden_char:title"]);
  expect(codes(text({ title: "A title" }), ctx("tiktok"))).toEqual(["no_field:title"]);
  expect(codes(text(), ctx("youtube_long"))).toEqual(["no_field:title"]);
});

test("YouTube counts description bytes: an emoji is 4, so 1,250 emoji fill it and one more is over", () => {
  const full = text({ title: "t", description: "🌙".repeat(1250), hashtags: [] });
  expect(codes(full, ctx("youtube_long"))).toEqual([]);
  expect(codes({ ...full, description: "🌙".repeat(1251) }, ctx("youtube_long"))).toEqual(["too_long:description"]);
  // The same text counted in characters is far under Instagram's 2,200.
  expect(codes({ ...full, title: null, description: "🌙".repeat(1251) }, ctx("instagram_reel"))).toEqual([]);
});

test("X's 280 counts the hashtags inside the post; its 2 hashtags; Instagram's 5; YouTube's 3", () => {
  const post = text({ description: "x".repeat(270), hashtags: ["#aura", "#tax"] });
  expect(postText(post)).toHaveLength(270 + 2 + 10);
  expect(codes(post, ctx("x"))).toEqual(["too_long:description"]);
  expect(codes(text({ hashtags: ["#a", "#b", "#c"] }), ctx("x"))).toEqual(["too_many_hashtags:hashtags"]);
  expect(codes(text({ hashtags: ["#a", "#b", "#c", "#d", "#e"] }), ctx("instagram_reel"))).toEqual([]);
  expect(codes(text({ hashtags: ["#a", "#b", "#c", "#d", "#e", "#f"] }), ctx("instagram_reel"))).toEqual(["too_many_hashtags:hashtags"]);
  expect(codes(text({ title: "t", hashtags: ["#a", "#b", "#c", "#d"] }), ctx("youtube_short"))).toEqual(["too_many_hashtags:hashtags"]);
  expect(codes(text({ hashtags: ["aura", "#two words"] }), ctx("tiktok"))).toEqual(["bad_hashtag:hashtags", "bad_hashtag:hashtags"]);
});

test("first comments only where the platform takes one; no em-dash anywhere", () => {
  expect(codes(text({ title: "Pins", first_comment: "More soon." }), ctx("pinterest", { lane: RYE }))).toEqual(["no_field:first_comment"]);
  expect(codes(text({ description: "The aura — assessed." }), ctx("tiktok"))).toEqual(["em_dash:description"]);
});

test("search lanes: the search phrase in the first 50 characters of the title, or the caption without one", () => {
  const c = ctx("youtube_long", { lane: RC, searchPhrase: "living fence" });
  expect(codes(text({ title: "Living Fence: how we planted 200 feet of hedge" }), c)).toEqual([]);
  expect(codes(text({ title: `${"x".repeat(45)} living fence` }), c)).toEqual(["search_phrase:title"]);
  expect(codes(text({ description: "How a living fence grows." }), { ...c, platform: "tiktok" })).toEqual([]);
  expect(codes(text({ description: "How it grows." }), { ...c, platform: "tiktok" })).toEqual(["search_phrase:description"]);
  expect(codes(text({ title: "Living fence" }), { ...c, searchPhrase: null })).toEqual(["search_phrase:title"]);
  // Not a search lane: no phrase needed.
  expect(codes(text({ title: "A day" }), ctx("youtube_long", { lane: RYE }))).toEqual([]);
});

test("Divine Union: a word that names the joke and Rye's real identity are errors; a plausible price and a health claim are flags", () => {
  const c = ctx("tiktok", { lane: DU });
  for (const word of ["comedy", "satirical", "parodies", "comedic"]) expect(codes(text({ description: `A ${word} assessment.` }), c)).toEqual(["kayfabe:description"]);
  expect(codes(text({ hashtags: ["#aura", "#satire"] }), c)).toEqual(["kayfabe:hashtags"]);
  expect(codes(text({ description: "Brad Gardens, also known as Rye Cordon." }), c)).toEqual(["kayfabe:description"]);
  expect(codes(text({ description: "Find us at multiplayer.earth" }), c)).toEqual(["kayfabe:description", "kayfabe:description"]); // Rye's site, and a link (red-team H1)
  // A rye field and rye bread are fine.
  expect(codes(text({ description: "We assessed the rye field. And the rye bread." }), c)).toEqual([]);
  const r = lintPackage(text({ description: "Field Adjacency, $40. It cures anxiety disorder." }), c);
  expect(r.errors).toEqual([]);
  expect(r.flags).toEqual([expect.stringMatching(/^price_too_plausible: '\$40' in the description/), expect.stringMatching(/^health_claim: 'cures' in the description/)]);
  // Sincere lanes say "comedy" if they like, and run only their bible's flags.
  expect(codes(text({ description: "No comedy here." }), ctx("tiktok", { lane: RC, searchPhrase: "comedy" }))).toEqual([]);
  expect(lintPackage(text({ description: "Soil that cures cancer." }), ctx("tiktok", { lane: RYE })).flags).toEqual([]);
  expect(lintPackage(text({ description: "Soil that cures cancer, see it." }), ctx("tiktok", { lane: RC, searchPhrase: "soil", flagTriggers: ["health_claim"] })).flags).toEqual([
    "health_claim: 'cures' in the description",
  ]);
});

test("Divine Union first comments: no price, no booking word, no link", () => {
  const c = ctx("tiktok", { lane: DU });
  expect(codes(text({ first_comment: "The Ministry has noted your attendance." }), c)).toEqual([]);
  expect(codes(text({ first_comment: "Sessions $111,111 per lifetime." }), c)).toEqual(["kayfabe:first_comment"]);
  expect(codes(text({ first_comment: "Book your assessment." }), c)).toEqual(["kayfabe:first_comment"]);
  expect(codes(text({ first_comment: "Link in bio." }), c)).toEqual(["kayfabe:first_comment"]);
  expect(codes(text({ first_comment: "divineunion.com/field" }), c)).toEqual(["kayfabe:first_comment"]);
  // The rules are the first comment's: a price in the caption clears the floor and passes.
  expect(codes(text({ description: "Field Adjacency from $111,111." }), c)).toEqual([]);
  // Rye's own lane can link in its first comment (LinkedIn's link lives there).
  expect(codes(text({ first_comment: "Read more: example.org" }), ctx("linkedin", { lane: RYE }))).toEqual([]);
});

test("the room's lint (lintPackageFields) refuses every EXPLICIT_TELL word and names the field", () => {
  const r = lintPackageFields({ title: "A parody", first_comment: "Book now at $40" });
  expect(r.refused).toEqual([
    'the title says "parody"',
    "the first comment names a price ('$40')",
    'the first comment asks people to book ("Book")',
  ]);
  expect(r.flags).toEqual([expect.stringMatching(/^price_too_plausible: '\$40' in the first comment/)]);
});

test("trim is the last resort: every error fixed in code, each change noted", () => {
  const c = ctx("youtube_short", { lane: DU });
  const t = text({
    title: `The <assessment> of your aura, ${"and its paperwork ".repeat(6)}`,
    description: "A comedy ministry. The findings — in full.",
    hashtags: ["#aura", "#satire", "#tax", "#ministry", "#field"],
    first_comment: "Book now.",
  });
  const { text: fixed, notes } = trimPackage(t, c);
  expect(lintPackage(fixed, c).errors).toEqual([]);
  expect(fixed.title!.length).toBeLessThanOrEqual(100);
  expect(fixed.title).not.toMatch(/[<>]/);
  // The sentence that names the joke goes whole; the em-dash in the rest becomes a comma.
  expect(fixed.description).toBe("The findings, in full.");
  expect(fixed.hashtags).toEqual(["#aura", "#tax", "#ministry"]);
  expect(fixed.first_comment).toBeNull();
  expect(notes.every((n) => n.startsWith("lint: trimmed "))).toBe(true);
  expect(notes).toEqual(
    expect.arrayContaining([
      "lint: trimmed the first comment: it sold something (Divine Union sells nothing)",
      "lint: trimmed the hashtags to YouTube Shorts's 3, the caption's included",
      "lint: trimmed the title to 100 characters",
    ]),
  );
  // A clean package is left exactly as it was.
  expect(trimPackage(text(), ctx("tiktok"))).toEqual({ text: text(), notes: [] });
});

test("trim on a search lane puts the phrase first; on X the hashtags go before the words do", () => {
  const rc = ctx("youtube_long", { lane: RC, searchPhrase: "forest garden" });
  const { text: fixed } = trimPackage(text({ title: "How we planted ours" }), rc);
  expect(fixed.title).toBe("forest garden: How we planted ours");
  const x = trimPackage(text({ description: `${"word ".repeat(60)}end`, hashtags: ["#a", "#b"] }), ctx("x"));
  expect(postText(x.text).length).toBeLessThanOrEqual(280);
  expect(x.text.hashtags).toEqual(["#a", "#b"]);
  expect(lintEntries(x.text, ctx("x"))).toEqual([]);
});

test("fitWords keeps whole words as the platform counts them", () => {
  expect(fitWords("one two three", 9, "chars")).toBe("one two");
  expect(fitWords("🌙🌙 moon", 9, "bytes")).toBe("🌙🌙");
  expect(fitWords("abcdefghij", 4, "chars")).toBe("abcd");
});
