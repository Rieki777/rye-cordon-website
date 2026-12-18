// Upgrades v2 item 9: the read-only YouTube adapter against a fake Google.
// OAuth with a refresh token (refreshed once, again only when it stops
// working), the Analytics API's per-video numbers, the Data API's statistics
// as the fallback, retries, typed errors, and no secret in any message.
import { describe, expect, test } from "vitest";
import { ProviderRefused } from "../../shared/providers/errors.ts";
import { YouTubeAuthFailed, YouTubeClient, YouTubeScopeMissing, readYouTube } from "../../stations/08-analytics/youtube.ts";
import { ANALYTICS_SCOPE, FAKE_CLIENT, FakeGoogle, READONLY_SCOPE } from "../helpers/fake-google.ts";

const REFRESH = "1//fake-refresh-token-civics-WXYZ";
const SHORT = "aaaaaaaaaaa";
const LONG = "bbbbbbbbbbb";
const NOW = new Date("2026-11-22T19:00:00Z"); // 9:00 in Honolulu, 11:00 in Los Angeles
const signal = new AbortController().signal;

function client(google: FakeGoogle, over: Partial<ConstructorParameters<typeof YouTubeClient>[0]> = {}) {
  const sleeps: number[] = [];
  const c = new YouTubeClient({
    auth: { ...FAKE_CLIENT, refreshToken: REFRESH },
    fetchImpl: google.fetch,
    sleep: async (ms) => void sleeps.push(ms),
    now: () => NOW,
    ...over,
  });
  return { c, sleeps };
}

const lifetime = { views: 1200, averageViewDuration: 41, averageViewPercentage: 78.5, likes: 90, comments: 12, shares: 7, subscribersGained: 4 };

function google() {
  return new FakeGoogle()
    .channel("UC-civics", "Regen Civics")
    .grant(REFRESH, "UC-civics")
    .video(SHORT, { channelId: "UC-civics", analytics: lifetime, views7d: 950, stats: { viewCount: "1300", likeCount: "95", commentCount: "13" } })
    .video(LONG, { channelId: "UC-civics", stats: { viewCount: "40", likeCount: "3" } });
}

describe("the token", () => {
  test("one refresh serves every call until Google stops taking it, then one more", async () => {
    const g = google();
    const { c } = client(g);
    await c.analytics(SHORT, { start: "2026-11-01", end: "2026-11-22" }, ["views"], signal);
    await c.videoStats([SHORT], signal);
    expect(g.tokenRequests("refresh_token")).toHaveLength(1);
    const form = new URLSearchParams(g.tokenRequests()[0]!.body);
    expect(Object.fromEntries(form)).toEqual({ client_id: FAKE_CLIENT.clientId, client_secret: FAKE_CLIENT.clientSecret, refresh_token: REFRESH, grant_type: "refresh_token" });
    // An hour later Google answers 401: one fresh token, and the call goes through.
    g.expireAccessTokens();
    expect(await c.analytics(SHORT, { start: "2026-11-01", end: "2026-11-22" }, ["views"], signal)).toEqual({ views: 1200 });
    expect(g.tokenRequests("refresh_token")).toHaveLength(2);
  });

  test("a refresh token Google no longer takes is YouTubeAuthFailed, with no secret in the message", async () => {
    const g = google();
    g.grants.clear();
    const { c } = client(g);
    const err = await c.videoStats([SHORT], signal).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(YouTubeAuthFailed);
    expect(err).toBeInstanceOf(ProviderRefused);
    const message = (err as Error).message;
    expect(message).toMatch(/invalid_grant/);
    for (const secret of [REFRESH, FAKE_CLIENT.clientSecret]) expect(message).not.toContain(secret);
    expect(g.tokenRequests()).toHaveLength(1);
  });

  test("a 5xx from the token endpoint is retried", async () => {
    const g = google();
    g.failures.push({ path: /^\/token$/, status: 503 });
    const { c, sleeps } = client(g);
    expect(await c.videoStats([SHORT], signal)).toEqual(new Map([[SHORT, { views: 1300, likes: 95, comments: 13 }]]));
    expect(sleeps).toEqual([1000]);
  });
});

describe("the Analytics API", () => {
  test("asks for one video's numbers on MINE, by name, and reads the row by its headers", async () => {
    const g = google();
    const { c } = client(g);
    const row = await c.analytics(SHORT, { start: "2026-11-01", end: "2026-11-22" }, ["views", "averageViewPercentage", "shares"], signal);
    expect(row).toEqual({ views: 1200, averageViewPercentage: 78.5, shares: 7 });
    const [req] = g.apiRequests("youtubeanalytics.googleapis.com");
    expect(Object.fromEntries(req!.url.searchParams)).toEqual({
      ids: "channel==MINE",
      startDate: "2026-11-01",
      endDate: "2026-11-22",
      metrics: "views,averageViewPercentage,shares",
      filters: `video==${SHORT}`,
    });
    expect(req!.headers.authorization).toMatch(/^Bearer ya29\.fake-access-/);
  });

  test("no rows is null: nothing known, not zero", async () => {
    const { c } = client(google());
    expect(await c.analytics(LONG, { start: "2026-11-01", end: "2026-11-22" }, ["views"], signal)).toBeNull();
  });

  test("a 403 for a missing scope is YouTubeScopeMissing and isn't retried", async () => {
    const g = google().grant(REFRESH, "UC-civics", [READONLY_SCOPE]);
    const { c, sleeps } = client(g);
    const err = await c.analytics(SHORT, { start: "2026-11-01", end: "2026-11-22" }, ["views"], signal).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(YouTubeScopeMissing);
    expect((err as YouTubeScopeMissing).scope).toBe(ANALYTICS_SCOPE);
    expect((err as Error).message).toMatch(/insufficient authentication scopes/);
    expect(g.apiRequests("youtubeanalytics.googleapis.com")).toHaveLength(1);
    expect(sleeps).toEqual([]);
  });

  test("429 waits its Retry-After and 5xx backs off, up to three tries", async () => {
    const g = google();
    g.failures.push({ path: /^\/v2\/reports$/, status: 429, retryAfter: "2" }, { path: /^\/v2\/reports$/, status: 500 });
    const { c, sleeps } = client(g);
    expect(await c.analytics(SHORT, { start: "2026-11-01", end: "2026-11-22" }, ["views"], signal)).toEqual({ views: 1200 });
    expect(sleeps).toEqual([2000, 2000]);
    g.failures.push(...[1, 2, 3].map(() => ({ path: /^\/v2\/reports$/, status: 503 })));
    await expect(c.analytics(SHORT, { start: "2026-11-01", end: "2026-11-22" }, ["views"], signal)).rejects.toThrow(/YouTube Analytics 503/);
  });
});

describe("readYouTube", () => {
  const posted = (days: number) => new Date(NOW.getTime() - days * 24 * 3_600_000);

  test("a Short past 7 days: its lifetime numbers, its first-week views, and the Data API only for what's missing", async () => {
    const g = google();
    const { c } = client(g);
    const r = await readYouTube(c, [{ videoId: SHORT, postedAt: posted(10) }, { videoId: LONG, postedAt: posted(3) }], NOW, signal);
    expect(r.problem).toBeNull();
    expect(r.videos.get(SHORT)).toEqual({
      source: "youtube_analytics",
      metrics: { views: 1200, views_7d: 950, avg_view_sec: 41, avg_view_pct: 78.5, likes: 90, comments: 12, shares: 7, subscribers_gained: 4 },
    });
    // No Analytics rows yet: the Data API's counts, and nothing else (no zeros).
    expect(r.videos.get(LONG)).toEqual({ source: "youtube_data", metrics: { views: 40, likes: 3 } });
    const ranges = g.apiRequests("youtubeanalytics.googleapis.com").map((s) => `${s.url.searchParams.get("filters")} ${s.url.searchParams.get("startDate")}..${s.url.searchParams.get("endDate")}`);
    // Dates are YouTube's own days, in Pacific time. The 3-day-old one gets no first-week ask.
    expect(ranges).toEqual([`video==${SHORT} 2026-11-12..2026-11-22`, `video==${SHORT} 2026-11-12..2026-11-18`, `video==${LONG} 2026-11-19..2026-11-22`]);
    expect(g.apiRequests("www.googleapis.com")).toHaveLength(1);
  });

  test("without the Analytics scope it falls back to the Data API and says which permission is missing", async () => {
    const g = google().grant(REFRESH, "UC-civics", [READONLY_SCOPE]);
    const { c } = client(g);
    const r = await readYouTube(c, [{ videoId: SHORT, postedAt: posted(10) }], NOW, signal);
    expect(r.problem).toEqual({ kind: "scope", scope: ANALYTICS_SCOPE });
    expect(r.videos.get(SHORT)).toEqual({ source: "youtube_data", metrics: { views: 1300, likes: 95, comments: 13 } });
    // One refused Analytics call, not one per video.
    expect(g.apiRequests("youtubeanalytics.googleapis.com")).toHaveLength(1);
  });

  test("a revoked token reads nothing and says so", async () => {
    const g = google();
    g.grants.clear();
    const { c } = client(g);
    const r = await readYouTube(c, [{ videoId: SHORT, postedAt: posted(10) }], NOW, signal);
    expect(r.problem).toMatchObject({ kind: "auth" });
    expect(r.videos.size).toBe(0);
  });
});
