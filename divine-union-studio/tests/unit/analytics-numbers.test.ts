// Upgrades v2 item 9 through the app: the weekly numbers digest on the posts
// table alone (no YouTube), with YouTube from a fake Google (numbers saved
// per post and day), outliers into feedback_events for the lessons run (and
// never into lessons), the Sunday schedule, and /numbers.
import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { nextDigestAt } from "../../app/numbers-jobs.ts";
import type { Config } from "../../shared/config.ts";
import { feedbackEvents, jobs, lessonOps, lessons, orders, postMetrics, posts } from "../../shared/db/schema.ts";
import { unfoldedTaste } from "../../shared/feedback-events.ts";
import { weeksOf } from "../../stations/08-analytics/digest.ts";
import { runNumbers } from "../../stations/08-analytics/station.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { command } from "../helpers/events.ts";
import { seedPackagePiece } from "../helpers/fake-package.ts";
import { ANALYTICS_SCOPE, FAKE_CLIENT, READONLY_SCOPE } from "../helpers/fake-google.ts";
import { P01, P02A, P02B } from "../helpers/mining.ts";
import { ORDER_ID } from "../helpers/order-plans.ts";

const HST = "Pacific/Honolulu";
const DAY = 24 * 3_600_000;
const REFRESH = "1//fake-refresh-civics-QRST";
const YOUTUBE: Config["youtube"] = { ...FAKE_CLIENT, refreshTokens: { "regen-civics": REFRESH } };

let t: TestApp;
let seq: number;
let n = 0;
afterEach(() => t.cleanup());

async function start(config: Partial<Config> = {}) {
  t = await makeTestApp({ config });
  await seedPackagePiece(t.db, t.blobs, "regen-civics", ["youtube_short"]);
  seq = (await t.db.select({ seq: orders.seq }).from(orders))[0]!.seq;
}

const videoId = (i: number) => `vid${String(i).padStart(8, "0")}`;

/** A post Rye marked: a YouTube Short by default, with a link carrying videoId(id) unless url is given. */
async function addPost(postedAt: Date, over: Partial<typeof posts.$inferInsert> = {}): Promise<number> {
  n++;
  const [row] = await t.db
    .insert(posts)
    .values({ pieceId: P01, packageId: `01JPKGPOST${String(n).padStart(16, "0")}`, orderId: ORDER_ID, lane: "regen-civics", platform: "youtube_short", account: "youtube", url: null, postedAt, markedBy: "rye", markedVia: "telegram", ...over })
    .$returningId();
  if (over.url === undefined) await t.db.update(posts).set({ url: `https://youtube.com/shorts/${videoId(row!.id)}` }).where(eq(posts.id, row!.id));
  return row!.id;
}

const metricsRows = () => t.db.select().from(postMetrics);
const numbersEvents = () => t.db.select().from(feedbackEvents).where(eq(feedbackEvents.via, "metrics"));

describe("no YouTube configured", () => {
  beforeEach(() => start());

  test("/numbers runs on the posts table alone and says YouTube isn't connected", async () => {
    const { thisWeek, judged } = weeksOf(new Date(), HST);
    await addPost(new Date(thisWeek.from.getTime() + 3_600_000));
    await addPost(new Date(thisWeek.from.getTime() + 2 * 3_600_000), { url: null, pieceId: P02A });
    await addPost(new Date(judged.from.getTime() + 3_600_000), { pieceId: P02B, platform: "tiktok", account: "tiktok", url: "https://www.tiktok.com/@r/video/1" });
    await t.app.handle(command("numbers"));
    expect(t.messenger.texts().at(-1)).toBe("Getting the numbers. They come in a minute.");
    await t.app.drain();
    const digest = t.messenger.texts().at(-1)!;
    expect(digest).toMatch(/^Numbers, week of [A-Z][a-z]{2} \d+ to (?:[A-Z][a-z]{2} )?\d+\.\nYouTube isn't connected yet, so this is the post history only\.\n\n/);
    expect(digest).toContain(
      [
        "Regen Civics: 2 posts this week, 3 in all.",
        "YouTube isn't connected for this lane yet.",
        "TikTok numbers come with Upload-Post.",
        `1 post has no link: ${seq}-2a. Add links with /posted.`,
      ].join("\n"),
    );
    // Lanes with no posts stay out; nothing was asked of Google; nothing saved or judged.
    expect(digest).not.toContain("Divine Union");
    expect(t.google.seen).toEqual([]);
    expect(await metricsRows()).toEqual([]);
    expect(await numbersEvents()).toEqual([]);
  });
});

describe("with YouTube", () => {
  beforeEach(() => start({ youtube: YOUTUBE }));
  const NOW = new Date("2026-11-22T19:00:00Z"); // Sunday 9:00 in Honolulu
  const ago = (days: number) => new Date(NOW.getTime() - days * DAY);
  const deps = () => ({ ...t.app.ctx.deps, googleFetch: t.google.fetch });

  test("reads each recent post's numbers, saves them per post and day, and the digest shows them", async () => {
    t.google.channel("UC-civics", "Regen Civics").grant(REFRESH, "UC-civics");
    const a = await addPost(ago(9), { pieceId: P02A });
    const b = await addPost(ago(11));
    const fresh = await addPost(ago(2));
    t.google
      .video(videoId(a), { channelId: "UC-civics", analytics: { views: 3000, averageViewDuration: 30, averageViewPercentage: 80, likes: 50, comments: 4, shares: 2, subscribersGained: 3 }, views7d: 2100 })
      .video(videoId(b), { channelId: "UC-civics", analytics: { views: 500, averageViewDuration: 20, averageViewPercentage: 40, likes: 5, comments: 0, shares: 0, subscribersGained: 0 }, views7d: 300 })
      .video(videoId(fresh), { channelId: "UC-civics", stats: { viewCount: "120" } });
    const { text } = await runNumbers(deps(), { now: NOW });
    expect(text).toBe(
      [
        "Numbers, week of Nov 15 to 21.",
        "",
        "Regen Civics: 1 post this week, 3 in all.",
        "Shorts from Nov 8 to 14 (2): 60% viewed, 1,200 views at 7 days.",
        `Best: ${seq}-2a, 2,100 views at 7 days. https://youtube.com/shorts/${videoId(a)}`,
        `Worst: ${seq}-1, 300 views at 7 days. https://youtube.com/shorts/${videoId(b)}`,
        "This week's post is too new to judge (under 7 days).",
      ].join("\n"),
    );
    const rows = await metricsRows();
    expect(rows.map((r) => [r.postId, r.asOf, r.ageDays, r.source]).sort()).toEqual(
      [
        [a, "2026-11-22", 9, "youtube_analytics"],
        [b, "2026-11-22", 11, "youtube_analytics"],
        [fresh, "2026-11-22", 2, "youtube_data"],
      ].sort(),
    );
    // A shares count of 0 is a real 0; the fresh one's unknowns are left out, not zeros.
    expect(rows.find((r) => r.postId === b)!.metrics).toMatchObject({ shares: 0, views_7d: 300 });
    expect(rows.find((r) => r.postId === fresh)!.metrics).toEqual({ views: 120 });
    // A second run the same day replaces the day's rows.
    await runNumbers(deps(), { now: NOW });
    expect(await metricsRows()).toHaveLength(3);
  });

  test("a token without the Analytics scope: views only, and the line says how to fix it", async () => {
    t.google.channel("UC-civics", "Regen Civics").grant(REFRESH, "UC-civics", [READONLY_SCOPE]);
    const a = await addPost(ago(9));
    t.google.video(videoId(a), { channelId: "UC-civics", analytics: { views: 1 }, stats: { viewCount: "900" } });
    const { text } = await runNumbers(deps(), { now: NOW });
    expect(text).toContain("YouTube Analytics isn't allowed for this channel, so views only. Run pnpm youtube:auth civics again and tick every box.");
    expect(text).toContain(`Only one with numbers: ${seq}-1, 900 views. https://youtube.com/shorts/${videoId(a)}`);
  });

  test("a revoked token: the digest still comes, and says to reconnect", async () => {
    await addPost(ago(9));
    const { text } = await runNumbers(deps(), { now: NOW });
    expect(text).toContain("YouTube turned down this lane's token. Run pnpm youtube:auth civics, then paste the new one into YOUTUBE_REFRESH_TOKEN_REGEN_CIVICS.");
    for (const secret of [REFRESH, FAKE_CLIENT.clientSecret]) expect(text).not.toContain(secret);
  });

  describe("outliers into the learning loop", () => {
    async function lane() {
      t.google.channel("UC-civics", "Regen Civics").grant(REFRESH, "UC-civics", [ANALYTICS_SCOPE, READONLY_SCOPE]);
      const pct = async (days: number, avgPct: number | null, views7d = 1000) => {
        const id = await addPost(ago(days));
        const analytics = avgPct === null ? undefined : { views: views7d, averageViewDuration: 20, averageViewPercentage: avgPct, likes: 1, comments: 1, shares: 1, subscribersGained: 0 };
        t.google.video(videoId(id), { channelId: "UC-civics", analytics, views7d, stats: { viewCount: String(views7d) } });
        return id;
      };
      const peers = [await pct(20, 50), await pct(22, 55), await pct(25, 45), await pct(28, 52), await pct(30, 50)];
      return { peers, star: await pct(12, 90), tooNew: await pct(8, 95), unknown: await pct(14, null, 1000) };
    }

    test("a clear outlier old enough to judge becomes one taste note from the numbers, once; nothing writes lessons", async () => {
      const { star, tooNew } = await lane();
      const first = await runNumbers(deps(), { now: NOW });
      expect(first.notes).toBe(1);
      const events = await numbersEvents();
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({
        lane: "regen-civics",
        kind: "taste",
        via: "metrics",
        by: "metrics",
        platform: "youtube_short",
        target: `post:${star}`,
        reviewId: null,
        foldedAt: null,
        stage: null,
        // The median is over the lane's Shorts past their first week (the 8-day one too) that have the number: 45, 50, 50, 52, 55, 95.
        text: `The numbers on piece ${seq}-1 on YouTube Shorts, at 12 days: 90% viewed, well above the lane's median of 51% viewed.`,
      });
      // The lessons run reads it like any other taste note.
      expect((await unfoldedTaste(t.db, "regen-civics")).map((e) => e.id)).toEqual([events[0]!.id]);
      // Judged once: a second run adds nothing.
      expect((await runNumbers(deps(), { now: NOW })).notes).toBe(0);
      expect(await numbersEvents()).toHaveLength(1);
      // Next week the 8-day-old one is old enough and gets its own note; the first one still has one.
      expect((await runNumbers(deps(), { now: new Date(NOW.getTime() + 7 * DAY) })).notes).toBe(1);
      expect((await numbersEvents()).map((e) => e.target)).toEqual([`post:${star}`, `post:${tooNew}`]);
      expect(await t.db.select().from(lessons)).toEqual([]);
      expect(await t.db.select().from(lessonOps)).toEqual([]);
    });

    test("under 10 days is too new to judge, and a missing number is never a low one", async () => {
      const { tooNew, unknown } = await lane();
      await runNumbers(deps(), { now: NOW });
      const targets = (await numbersEvents()).map((e) => e.target);
      expect(targets).not.toContain(`post:${tooNew}`);
      expect(targets).not.toContain(`post:${unknown}`);
      // The unknown post's numbers are saved without the missing ones, not as zeros.
      const [row] = await t.db.select().from(postMetrics).where(eq(postMetrics.postId, unknown));
      expect(row!.metrics).toEqual({ views: 1000, views_7d: 1000 });
    });
  });
});

describe("the weekly schedule", () => {
  beforeEach(() => start());

  test("Sundays at 9:00 in Rye's time zone", () => {
    // Saturday 9:00 in Honolulu: tomorrow 9:00, 19:00 UTC.
    expect(nextDigestAt(new Date("2026-11-21T19:00:00Z"), HST).toISOString()).toBe("2026-11-22T19:00:00.000Z");
    // Sunday 9:30: next Sunday.
    expect(nextDigestAt(new Date("2026-11-22T19:30:00Z"), HST).toISOString()).toBe("2026-11-29T19:00:00.000Z");
  });

  test("the weekly job waits for Sunday, sends the digest, and books the next one", async () => {
    await t.app.tick();
    const weekly = async () => (await t.db.select().from(jobs).where(and(eq(jobs.kind, "numbers_digest"), eq(jobs.subject, "weekly"))))[0]!;
    const before = await weekly();
    expect(before.status).toBe("queued");
    expect(before.runAfter.toISOString()).toBe(nextDigestAt(new Date(), HST).toISOString());
    expect(t.messenger.texts().some((s) => s.startsWith("Numbers"))).toBe(false);
    // Sunday comes.
    await t.db.update(jobs).set({ runAfter: new Date(Date.now() - 1000) }).where(eq(jobs.id, before.id));
    await t.app.tick();
    expect(t.messenger.texts().filter((s) => s.startsWith("Numbers, week of"))).toHaveLength(1);
    const after = await weekly();
    expect(after.id).toBe(before.id);
    expect(after.status).toBe("queued");
    expect(after.runAfter.getTime()).toBeGreaterThan(Date.now());
    // Woken early again (a restart, say): no second digest that week.
    await t.db.update(jobs).set({ runAfter: new Date(Date.now() - 1000) }).where(eq(jobs.id, before.id));
    await t.app.tick();
    expect(t.messenger.texts().filter((s) => s.startsWith("Numbers, week of"))).toHaveLength(1);
    expect((await weekly()).runAfter.getTime()).toBeGreaterThan(Date.now());
  });
});

describe("/numbers", () => {
  beforeEach(() => start());

  test("one lane by name, even with nothing in it; a word that isn't a lane gets the usage", async () => {
    await t.app.handle(command("numbers", "du"));
    expect(t.messenger.texts().at(-1)).toBe("Getting the numbers for Divine Union. They come in a minute.");
    await t.app.drain();
    expect(t.messenger.texts().at(-1)).toMatch(/\n\nDivine Union: no posts marked yet\.$/);
    await t.app.handle(command("numbers", "bogus"));
    expect(t.messenger.texts().at(-1)).toBe("Usage: /numbers, or /numbers du|civics|rye");
  });

  test("/numbers civics shows only that lane", async () => {
    await addPost(new Date(Date.now() - DAY));
    await t.db.insert(posts).values({ pieceId: P01, packageId: "01JPKGDUPOST0000000000000A", orderId: ORDER_ID, lane: "divine-union", platform: "tiktok", account: "tiktok", url: null, postedAt: new Date(), markedBy: "rye", markedVia: "telegram" });
    await t.app.handle(command("numbers", "civics"));
    await t.app.drain();
    const digest = t.messenger.texts().at(-1)!;
    expect(digest).toContain("Regen Civics: ");
    expect(digest).not.toContain("Divine Union");
  });
});
