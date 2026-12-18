// The hand-posting bridge's pure parts (upgrades v2 item 5): the post today
// list builder, the Divine Union pre-post checklist, /bio's check, and a
// post link's host against its platform.
import { describe, expect, test } from "vitest";
import { DEFAULT_BIO_TELL } from "../../shared/absurdity.ts";
import { laneOf } from "../../shared/lanes.ts";
import type { PackageFields } from "../../shared/packages.ts";
import { DEFAULT_POSTING } from "../../shared/posting.ts";
import { checkPostUrl, parsePostUrl, platformsForUrl } from "../../shared/posts.ts";
import { checkBio, divineUnionIn, tellParts } from "../../stations/17-handpost/bio.ts";
import { checklistText, divineUnionChecklist } from "../../stations/17-handpost/checklist.ts";
import { dayOf, markPostedData, parseMarkPosted, selectToday, todayMessages, type TodayItem, type TodayPackage } from "../../stations/17-handpost/today.ts";

const HST = "Pacific/Honolulu";
// 9:00 in Hawaii on Sunday, November 22.
const NOW = new Date("2026-11-22T19:00:00Z");

const fields = (over: Partial<PackageFields> = {}): PackageFields => ({
  title: null,
  description: "Rent is due, and the soil does not care.",
  hashtags: ["#regen", "#civics"],
  first_comment: "Which part of your street could hold water?",
  alt_text: null,
  search_phrase: null,
  chapters: [],
  localizations: {},
  ai_label: false,
  made_for_kids: false,
  paid_placement: false,
  post_at: "2026-11-22T21:30:00.000Z",
  cover_key: null,
  thumb_keys: [],
  captions_srt_key: null,
  captions_vtt_key: null,
  cover_timestamp_ms: null,
  ...over,
});

const pkg = (id: string, over: Partial<TodayPackage> = {}, f: Partial<PackageFields> = {}): TodayPackage => ({
  id,
  pieceId: `piece-${id}`,
  orderId: "order-1",
  lane: "regen-civics",
  platform: "tiktok",
  fields: fields(f),
  lint: [],
  code: "14-2",
  ...over,
});

const item = (p: TodayPackage, over: Partial<TodayItem> = {}): TodayItem => ({ ...p, postAt: new Date(p.fields.post_at!), posted: null, zipUrl: "https://r2.test/zip", checklist: null, ...over });

describe("the day and which packages are on it", () => {
  test("today is Rye's day in Hawaii: midnight to midnight HST", () => {
    const day = dayOf(NOW, HST);
    expect(day.key).toBe("2026-11-22");
    expect(day.start.toISOString()).toBe("2026-11-22T10:00:00.000Z");
    expect(day.end.toISOString()).toBe("2026-11-23T10:00:00.000Z");
    // 11 pm HST on the 22nd is still the 22nd, though it is the 23rd in UTC.
    expect(dayOf(new Date("2026-11-23T09:00:00Z"), HST).key).toBe("2026-11-22");
  });

  test("lists today's packages in lanes that are on, soonest first; counts what a lane that is off holds back", () => {
    const packages = [
      pkg("late", { platform: "youtube_short" }, { post_at: "2026-11-23T04:00:00.000Z" }),
      pkg("early", {}, { post_at: "2026-11-22T21:30:00.000Z" }),
      pkg("tomorrow", {}, { post_at: "2026-11-23T21:30:00.000Z" }),
      pkg("yesterday", {}, { post_at: "2026-11-22T09:59:00.000Z" }),
      pkg("unscheduled", {}, { post_at: null }),
      pkg("du", { lane: "divine-union" }),
    ];
    const sel = selectToday(packages, dayOf(NOW, HST), DEFAULT_POSTING);
    expect(sel.packages.map((p) => p.id)).toEqual(["early", "late"]);
    expect(sel.held).toEqual({ "divine-union": 1 });
    // Divine Union on: its package is listed (at the same time as "early": by lane, then platform).
    expect(selectToday(packages, dayOf(NOW, HST), { ...DEFAULT_POSTING, "divine-union": true }).packages.map((p) => p.id)).toEqual(["du", "early", "late"]);
  });

  test("the switch starts with Regen Civics on and Divine Union off (Rye, 2026-11-22)", () => {
    expect(DEFAULT_POSTING).toEqual({ "regen-civics": true, "divine-union": false });
  });
});

describe("the messages", () => {
  const day = dayOf(NOW, HST);

  test("a header, then per item a card with the zip and Mark posted, then each text to copy on its own", () => {
    const yt = item(pkg("p2", { platform: "youtube_short", code: "14-3" }, { title: "Who owns the rain?", ai_label: true }), { zipUrl: null });
    const msgs = todayMessages({ day, timeZone: HST, items: [item(pkg("p1")), yt], held: { "divine-union": 2 } });
    expect(msgs.map((m) => m.key)).toEqual(["header", "p1:card", "p1:caption", "p1:comment", "p2:card", "p2:title", "p2:caption", "p2:comment"]);
    expect(msgs[0]!.text).toBe(
      [
        "Post today, Sun, Nov 22: 2 (Regen Civics 2).",
        "Each one: download the zip, post it, then tap Mark posted.",
        "Divine Union posting is off: 2 packages not listed. /posting du on",
      ].join("\n"),
    );
    expect(msgs[1]!.text).toBe(
      [
        "Regen Civics, TikTok, 11:30 AM",
        "Piece 14-2. The texts to copy follow, one message each.",
        "AI label: off, nothing in it is generated",
        "Made for kids: no",
        "Zip: tap Download zip.",
      ].join("\n"),
    );
    expect(msgs[1]!.buttons).toEqual([[{ text: "Download zip", data: "", url: "https://r2.test/zip" }], [{ text: "Mark posted", data: "mp:p1" }, { text: "Open in Resolve", data: "rx:piece-p1" }]]);
    expect(msgs[2]!.text).toBe("Rent is due, and the soil does not care.\n\n#regen #civics");
    expect(msgs[3]!.text).toBe("Which part of your street could hold water?");
    // No zip yet: no download button, and the card says how to get it.
    expect(msgs[4]!.text).toContain("AI label: ON (Altered or synthetic content: Yes)");
    expect(msgs[4]!.text).toContain("Zip: being made. Send /today in a few minutes for the link.");
    expect(msgs[4]!.buttons).toEqual([[{ text: "Mark posted", data: "mp:p2" }, { text: "Open in Resolve", data: "rx:piece-p2" }]]);
    expect(msgs[5]!.text).toBe("Who owns the rain?");
  });

  test("a posted item gets no card, only a line in the header", () => {
    const done = item(pkg("p1"), { posted: { url: null, postedAt: NOW }, zipUrl: null });
    const msgs = todayMessages({ day, timeZone: HST, items: [done], held: {} });
    expect(msgs).toEqual([{ key: "header", text: "All posted for Sun, Nov 22.\nPosted: 14-2 TikTok (no link yet)." }]);
    expect(todayMessages({ day, timeZone: HST, items: [], held: {} })[0]!.text).toBe("Nothing to post today (Sun, Nov 22).");
  });

  test("a Divine Union card carries the checklist", () => {
    const du = pkg("d1", { lane: "divine-union" }, { description: "We have been together 11,111 lifetimes.", hashtags: ["#fieldadjacency"], first_comment: null });
    const checklist = divineUnionChecklist({ fields: du.fields, lint: [], bio: null, tell: DEFAULT_BIO_TELL, account: "TikTok", timeZone: HST });
    const card = todayMessages({ day, timeZone: HST, items: [item(du, { checklist })], held: {} })[1]!;
    expect(card.text).toContain("Divine Union, TikTok, 11:30 AM");
    expect(card.text).toContain(checklistText(checklist));
  });

  test("Mark posted's button data round-trips", () => {
    expect(parseMarkPosted(markPostedData("01JPKG0000000000000000000A"))).toBe("01JPKG0000000000000000000A");
    expect(parseMarkPosted("mp:")).toBeNull();
    expect(parseMarkPosted("g:abc:a")).toBeNull();
  });
});

describe("the Divine Union pre-post checklist", () => {
  const base = { lint: [], tell: DEFAULT_BIO_TELL, account: "TikTok", timeZone: HST };
  const clean = fields({ description: "Field Adjacency begins at $111,111.", hashtags: ["#fieldadjacency"], first_comment: "Proximity is the service.", ai_label: true });

  test("all clear: the bio passed against today's tell, label on, no tell, no Rye, nothing for sale", () => {
    const lines = divineUnionChecklist({ ...base, fields: clean, bio: { at: "2026-11-22T18:00:00.000Z", tell: DEFAULT_BIO_TELL } });
    expect(lines).toEqual([
      { ok: true, text: "Bio carries the tell (checked Nov 22)" },
      { ok: true, text: "AI label on" },
      { ok: true, text: "No caption tell (the package lint passed)" },
      { ok: true, text: "No link to Rye" },
      { ok: true, text: "Nothing for sale" },
    ]);
    expect(checklistText(lines).split("\n")[1]).toBe("OK  Bio carries the tell (checked Nov 22)");
  });

  test("each check fails on its own", () => {
    const bad = fields({ description: "A comedy about Rye Cordon. Book a session.", hashtags: [], first_comment: "Venmo us.", ai_label: false });
    const lines = divineUnionChecklist({ ...base, fields: bad, bio: null });
    expect(lines.map((l) => l.ok)).toEqual([false, true, false, false, false]);
    expect(lines[0]!.text).toBe("Bio not checked yet. Paste the TikTok bio: /bio du tiktok <bio>");
    expect(lines[1]!.text).toBe("AI label off: nothing in it is generated");
    expect(lines[2]!.text).toContain('"comedy"');
    expect(lines[3]!.text).toContain("Names Rye");
    expect(lines[4]!.text).toMatch(/^Offers something: it asks people to book/);
  });

  test("a bio checked against an old tell is stale; a link fails even with nothing else wrong", () => {
    const linked = fields({ description: "Abundance by proximity.", hashtags: [], first_comment: "bradgardens.tv", ai_label: true });
    const lines = divineUnionChecklist({ ...base, fields: linked, bio: { at: "2026-11-01T00:00:00.000Z", tell: "11 lifetimes." } });
    expect(lines[0]).toEqual({ ok: false, text: "Bio was checked against an old tell. Paste it again: /bio du tiktok <bio>" });
    expect(lines[4]!.ok).toBe(false);
    expect(lines[4]!.text).toContain("carries a link");
  });

  test("a lint error on the package fails the tell line", () => {
    const lines = divineUnionChecklist({ ...base, fields: clean, lint: ["lint: the caption is over 2200 characters"], bio: null });
    expect(lines[2]).toEqual({ ok: false, text: "The package lint has an error: fix it in the review room" });
  });
});

describe("/bio's check", () => {
  const du = laneOf("divine-union");
  const civics = laneOf("regen-civics");

  test("the tell's parts", () => {
    expect(tellParts(DEFAULT_BIO_TELL)).toEqual(["11,111 lifetimes together.", "Field Adjacency from $111,111."]);
  });

  test("a Divine Union bio with the tell passes; without it, the line says what's missing", () => {
    expect(checkBio(du, `Brad and his beloved. ${DEFAULT_BIO_TELL}`, DEFAULT_BIO_TELL)).toEqual({ ok: true, line: "Bio OK: it carries the tell." });
    expect(checkBio(du, "11,111 lifetimes together. Abundance by proximity.", DEFAULT_BIO_TELL)).toEqual({ ok: false, line: 'Bio not ready: missing "Field Adjacency from $111,111.".' });
    expect(checkBio(du, "Field Adjacency from $111,111. Also: 11,111 lifetimes together.", DEFAULT_BIO_TELL).line).toBe(`Bio not ready: the tell is split up; paste it as one line: "${DEFAULT_BIO_TELL}".`);
  });

  test("a Divine Union bio never names the joke or Rye", () => {
    const res = checkBio(du, `A comedy by Rye. ${DEFAULT_BIO_TELL}`, DEFAULT_BIO_TELL);
    expect(res.ok).toBe(false);
    expect(res.line).toContain('it names the joke ("comedy")');
    expect(res.line).toContain('it names Rye ("Rye"); he is Brad Gardens here');
  });

  test("a Regen Civics bio carries nothing of Divine Union: no tell, no character, no show name", () => {
    expect(checkBio(civics, "Regenerative civics, one street at a time.", DEFAULT_BIO_TELL)).toEqual({ ok: true, line: "Bio OK for Regen Civics: nothing from Divine Union in it." });
    expect(checkBio(civics, "Rye Cordon. Also @BradGardens.", DEFAULT_BIO_TELL)).toEqual({ ok: false, line: 'Take out "Brad Gardens": nothing from Divine Union goes in a Regen Civics bio.' });
    expect(divineUnionIn("Soil first. 11,111 lifetimes together.", DEFAULT_BIO_TELL)).toEqual(["11,111 lifetimes together."]);
    expect(divineUnionIn("Watch The Most Divine Union", DEFAULT_BIO_TELL)).toEqual(["Divine Union"]);
  });

  test("an empty bio asks for one", () => {
    expect(checkBio(du, "  ", DEFAULT_BIO_TELL).ok).toBe(false);
  });
});

describe("a post's link against its platform", () => {
  test("the host has to be the platform's", () => {
    expect(checkPostUrl("tiktok", "https://www.tiktok.com/@regencivics/video/123")).toEqual({ ok: true, url: "https://www.tiktok.com/@regencivics/video/123" });
    expect(checkPostUrl("tiktok", "vm.tiktok.com/ZMabc/")).toEqual({ ok: true, url: "https://vm.tiktok.com/ZMabc/" });
    expect(checkPostUrl("youtube_short", "https://youtube.com/shorts/abc")).toMatchObject({ ok: true });
    expect(checkPostUrl("youtube_long", "https://youtu.be/abc")).toMatchObject({ ok: true });
    expect(checkPostUrl("instagram_reel", "https://www.instagram.com/reel/abc/")).toMatchObject({ ok: true });
    expect(checkPostUrl("tiktok", "https://www.instagram.com/reel/abc/")).toEqual({ ok: false, why: "www.instagram.com is not a TikTok link" });
    // A look-alike host is not the platform's.
    expect(checkPostUrl("tiktok", "https://tiktok.com.evil.example/x")).toMatchObject({ ok: false });
    expect(checkPostUrl("tiktok", "nottiktok.com/x")).toMatchObject({ ok: false });
    expect(checkPostUrl("tiktok", "just a note")).toEqual({ ok: false, why: "that isn't a link" });
    expect(checkPostUrl("tiktok", "ftp://tiktok.com/x")).toEqual({ ok: false, why: "that isn't a link" });
  });

  test("which of a piece's platforms a link is for", () => {
    const u = (s: string) => parsePostUrl(s)!;
    expect(platformsForUrl(u("https://youtube.com/shorts/abc"), ["youtube_long", "youtube_short", "tiktok"])).toEqual(["youtube_short"]);
    expect(platformsForUrl(u("https://www.youtube.com/watch?v=abc"), ["youtube_long", "youtube_short"])).toEqual(["youtube_long"]);
    expect(platformsForUrl(u("https://www.instagram.com/p/abc/"), ["instagram_reel", "instagram_feed"])).toEqual(["instagram_feed"]);
    expect(platformsForUrl(u("https://www.instagram.com/abc/"), ["instagram_reel", "instagram_feed"])).toEqual(["instagram_reel", "instagram_feed"]);
    expect(platformsForUrl(u("https://www.tiktok.com/@x/video/1"), ["tiktok", "youtube_short"])).toEqual(["tiktok"]);
    expect(platformsForUrl(u("https://x.com/a/status/1"), ["tiktok"])).toEqual([]);
  });
});
