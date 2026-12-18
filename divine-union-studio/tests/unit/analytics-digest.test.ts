// Upgrades v2 item 9: the digest builder and the outlier rule, pure. One
// lane's lines (counts, two headline numbers per format, best and worst with
// links, missing links), and which numbers are clear outliers. A missing
// number is never zero.
import { describe, expect, test } from "vitest";
import type { PostMetrics } from "../../shared/post-metrics.ts";
import { digestMessage, duration, formatOf, headline, laneDigest, rangeLabel, weeksOf, type DigestPost, type LaneDigestInput } from "../../stations/08-analytics/digest.ts";
import { MIN_PEERS, median, outlierText, outliersOf } from "../../stations/08-analytics/outliers.ts";

const HST = "Pacific/Honolulu";
// Sunday Nov 22, 9:00 in Honolulu.
const NOW = new Date("2026-11-22T19:00:00Z");
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 24 * 3_600_000);

let nextId = 1;
const post = (over: Partial<DigestPost>): DigestPost => ({
  id: nextId++,
  code: `14-${nextId}`,
  platform: "youtube_short",
  account: "youtube",
  title: null,
  url: `https://youtube.com/shorts/${String(nextId).padStart(11, "x")}`,
  postedAt: daysAgo(10),
  metrics: null,
  ...over,
});

const input = (over: Partial<LaneDigestInput>): LaneDigestInput => ({
  lane: "regen-civics",
  now: NOW,
  timeZone: HST,
  thisWeek: [],
  judged: [],
  total: 0,
  noLink: [],
  youtube: { state: "connected" },
  ...over,
});

describe("small pieces", () => {
  test("formats, ranges and durations", () => {
    expect(formatOf("youtube_short")).toBe("short");
    expect(formatOf("tiktok")).toBe("short");
    expect(formatOf("youtube_long")).toBe("long");
    // From one local midnight to another: the last day is the one before `to`.
    expect(rangeLabel(new Date("2026-11-08T10:00:00Z"), new Date("2026-11-15T10:00:00Z"), HST)).toBe("Nov 8 to 14");
    expect(rangeLabel(new Date("2026-11-30T10:00:00Z"), new Date("2026-12-07T10:00:00Z"), HST)).toBe("Nov 30 to Dec 6");
    expect(weeksOf(NOW, HST)).toEqual({
      thisWeek: { from: new Date("2026-11-15T10:00:00Z"), to: new Date("2026-11-22T10:00:00Z") },
      judged: { from: new Date("2026-11-08T10:00:00Z"), to: new Date("2026-11-15T10:00:00Z") },
    });
    expect(duration(192)).toBe("3:12");
    expect(duration(59.6)).toBe("1:00");
  });

  test("a headline number is the average of the posts that have it; none at all says so", () => {
    const posts = [post({ metrics: { avg_view_pct: 60, views_7d: 1000 } }), post({ metrics: { avg_view_pct: 80 } }), post({ metrics: null })];
    // views_7d is the one post's, not (1000 + 0 + 0) / 3.
    expect(headline("short", posts)).toBe("70% viewed, 1,000 views at 7 days");
    expect(headline("short", [post({ metrics: {} })])).toBe("percent viewed not in yet, views at 7 days not in yet");
    expect(headline("long", [post({ platform: "youtube_long", metrics: { avg_view_sec: 192 } })])).toBe("3:12 average view, click-through not connected yet");
    expect(headline("long", [post({ platform: "youtube_long", metrics: { avg_view_sec: 192, ctr_pct: 4.15 } })])).toBe("3:12 average view, 4.2% click-through");
  });
});

describe("laneDigest", () => {
  test("a full lane: counts, both formats, best and worst with links, too new, and links to add", () => {
    const best = post({ code: "14-2", title: "Who owns the rain?", url: "https://youtube.com/shorts/aaaaaaaaaaa", metrics: { avg_view_pct: 82, views_7d: 2100 } });
    const worst = post({ code: "14-3", url: "https://youtube.com/shorts/bbbbbbbbbbb", metrics: { avg_view_pct: 41, views_7d: 300 } });
    const mid = post({ code: "13-1", metrics: { avg_view_pct: 62, views_7d: 900 } });
    const long = post({ code: "12-1", platform: "youtube_long", url: "https://www.youtube.com/watch?v=ccccccccccc", metrics: { avg_view_sec: 192, views_7d: 400 } });
    const tiktok = post({ code: "14-2", platform: "tiktok", account: "tiktok", url: "https://www.tiktok.com/@r/video/1" });
    const fresh = [post({ postedAt: daysAgo(2) }), post({ postedAt: daysAgo(1) })];
    const unlinked = post({ code: "15-1", url: null, postedAt: daysAgo(1) });
    const lines = laneDigest(input({ thisWeek: [...fresh, unlinked], judged: [best, worst, mid, long, tiktok], total: 14, noLink: [unlinked] }));
    expect(lines).toEqual([
      "Regen Civics: 3 posts this week, 14 in all.",
      "Shorts from Nov 8 to 14 (3): 62% viewed, 1,100 views at 7 days.",
      "Long-form from Nov 8 to 14 (1): 3:12 average view, click-through not connected yet.",
      "Best: 14-2 Who owns the rain?, 2,100 views at 7 days. https://youtube.com/shorts/aaaaaaaaaaa",
      "Worst: 14-3, 300 views at 7 days. https://youtube.com/shorts/bbbbbbbbbbb",
      "This week's 3 are too new to judge (under 7 days).",
      "TikTok numbers come with Upload-Post.",
      "1 post has no link: 15-1. Add links with /posted.",
    ]);
    for (const line of lines) expect(line).not.toMatch(/—/);
  });

  test("a post Rye's partner finished by hand in Resolve says so, so the numbers can tell", () => {
    const hand = post({ code: "14-2", handFinished: true, url: "https://youtube.com/shorts/aaaaaaaaaaa", metrics: { avg_view_pct: 82, views_7d: 2100 } });
    const studio = post({ code: "14-3", url: "https://youtube.com/shorts/bbbbbbbbbbb", metrics: { avg_view_pct: 41, views_7d: 300 } });
    const lines = laneDigest(input({ judged: [hand, studio], total: 2 }));
    expect(lines).toContain("Best: 14-2 (hand-finished), 2,100 views at 7 days. https://youtube.com/shorts/aaaaaaaaaaa");
    expect(lines).toContain("Worst: 14-3, 300 views at 7 days. https://youtube.com/shorts/bbbbbbbbbbb");
  });

  test("YouTube not connected: the post history only, and nothing judged", () => {
    const lines = laneDigest(input({ youtube: { state: "not_connected" }, thisWeek: [post({ postedAt: daysAgo(2) })], judged: [post({ metrics: null })], total: 2 }));
    expect(lines).toEqual(["Regen Civics: 1 post this week, 2 in all.", "YouTube isn't connected for this lane yet."]);
  });

  test("a problem is said once, and stored numbers still show", () => {
    const p = post({ metrics: { views: 500 } });
    const lines = laneDigest(input({ youtube: { state: "problem", line: "YouTube turned the token down. Run pnpm youtube:auth civics again." }, judged: [p], total: 1 }));
    expect(lines).toEqual([
      "Regen Civics: 0 posts this week, 1 in all.",
      "YouTube turned the token down. Run pnpm youtube:auth civics again.",
      "Shorts from Nov 8 to 14 (1): percent viewed not in yet, views at 7 days not in yet.",
      `Only one with numbers: ${p.code}, 500 views. ${p.url}`,
    ]);
  });

  test("a quiet lane says so, and more than three missing links are summed up", () => {
    const missing = [1, 2, 3, 4, 5].map((n) => post({ code: `9-${n}`, url: null, postedAt: daysAgo(40) }));
    expect(laneDigest(input({ total: 5, noLink: missing }))).toEqual([
      "Regen Civics: 0 posts this week, 5 in all.",
      "No posts in the last two weeks.",
      "5 posts have no link: 9-1, 9-2, 9-3 and 2 more. Add links with /posted.",
    ]);
  });
});

describe("digestMessage", () => {
  test("no YouTube configured: says so up top, then the lanes", () => {
    const msg = digestMessage({ now: NOW, timeZone: HST, youtubeConfigured: false, lanes: [["Regen Civics: 2 posts this week, 9 in all."]] });
    expect(msg).toBe("Numbers, week of Nov 15 to 21.\nYouTube isn't connected yet, so this is the post history only.\n\nRegen Civics: 2 posts this week, 9 in all.");
  });

  test("no posts at all", () => {
    expect(digestMessage({ now: NOW, timeZone: HST, youtubeConfigured: true, lanes: [] })).toBe(
      "Numbers, week of Nov 15 to 21.\nNo posts marked yet. Mark posted on the post today list starts them.",
    );
  });
});

describe("outliers", () => {
  const peers = (pcts: (number | undefined)[]): PostMetrics[] => pcts.map((p) => (p === undefined ? {} : { avg_view_pct: p, views_7d: 1000 }));

  test("well above or below the median is an outlier; near it is not", () => {
    expect(median([1, 3, 2])).toBe(2);
    expect(median([1, 2, 3, 4])).toBe(2.5);
    const others = peers([50, 55, 60, 45, 52]);
    expect(outliersOf("short", { avg_view_pct: 90, views_7d: 1000 }, others)).toEqual([{ key: "avg_view_pct", value: 90, median: 52, direction: "high" }]);
    expect(outliersOf("short", { avg_view_pct: 30, views_7d: 400 }, others)).toEqual([
      { key: "avg_view_pct", value: 30, median: 52, direction: "low" },
      { key: "views_7d", value: 400, median: 1000, direction: "low" },
    ]);
    expect(outliersOf("short", { avg_view_pct: 60, views_7d: 1200 }, others)).toEqual([]);
  });

  test("a missing number is never zero: not judged on the post, not counted among the peers", () => {
    // No views_7d on the post: it isn't a low outlier for it.
    expect(outliersOf("short", { avg_view_pct: 52 }, peers([50, 55, 60, 45, 52]))).toEqual([]);
    // Peers without the number don't make the median: three known is too few.
    expect(MIN_PEERS).toBe(4);
    expect(outliersOf("short", { avg_view_pct: 90 }, peers([50, 55, 60, undefined, undefined]))).toEqual([]);
  });

  test("the note says what the post was and how far off it is", () => {
    const text = outlierText({ id: 7, code: "14-2", platform: "youtube_short", title: "Who owns the rain?", ageDays: 11 }, [
      { key: "avg_view_pct", value: 82, median: 55, direction: "high" },
      { key: "views_7d", value: 300, median: 900, direction: "low" },
    ]);
    expect(text).toBe(
      'The numbers on piece 14-2 on YouTube Shorts ("Who owns the rain?"), at 11 days: 82% viewed, well above the lane\'s median of 55% viewed; 300 views at 7 days, well below the lane\'s median of 900 views at 7 days.',
    );
  });
});
