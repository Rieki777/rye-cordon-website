// The read-only YouTube adapter (upgrades v2 item 9): each lane channel's
// numbers for the weekly digest, over OAuth with that channel's refresh token.
// It never writes anything to YouTube.
//
//   token     POST https://oauth2.googleapis.com/token (grant_type=refresh_token).
//             One access token serves every call until Google answers 401,
//             then one fresh one. invalid_grant (revoked, or a consent screen
//             left in Testing, whose tokens die after 7 days) is YouTubeAuthFailed.
//   Analytics GET https://youtubeanalytics.googleapis.com/v2/reports, one video
//             at a time (ids=channel==MINE, filters=video==ID): views, average
//             view duration and percentage, likes, comments, shares and
//             subscribers gained to date, and views in the first 7 days.
//             Scope yt-analytics.readonly. No rows means nothing is known yet.
//   Data API  GET https://www.googleapis.com/youtube/v3/videos?part=statistics,
//             50 ids a call, for whatever Analytics didn't give (new videos,
//             or a token without the Analytics scope). Scope youtube.readonly.
//
// TODO (Reporting API): thumbnail impressions and click-through come only from
// the YouTube Reporting API, report type channel_reach_basic_a1 (columns
// video_thumbnail_impressions and video_thumbnail_impressions_ctr). It is a
// daily bulk report: create a reporting job once per channel (jobs.create),
// then download each day's CSV (jobs.reports.list, downloadUrl) and sum it per
// video. Reports start about two days after the job is made. Until then
// PostMetrics.impressions and ctr_pct stay unknown and the digest says
// click-through isn't connected yet.
//
// Like the provider adapters (shared/providers): typed errors (refused, rate
// limited, failed), retries for 429 and 5xx, and every secret scrubbed from
// anything that could reach a log or Telegram.
import { setTimeout as delay } from "node:timers/promises";
import { cleanMetrics, type MetricSource, type PostMetrics } from "../../shared/post-metrics.ts";
import { ProviderError, ProviderFailed, ProviderRateLimited, ProviderRefused, errorForStatus } from "../../shared/providers/errors.ts";
import { excerpt, scrub } from "../../shared/providers/http.ts";
import { fromLocal, localParts } from "../16-package/schedule.ts";

export const TOKEN_URL = "https://oauth2.googleapis.com/token";
export const ANALYTICS_URL = "https://youtubeanalytics.googleapis.com/v2/reports";
export const DATA_API = "https://www.googleapis.com/youtube/v3";
export const ANALYTICS_SCOPE = "https://www.googleapis.com/auth/yt-analytics.readonly";
export const READONLY_SCOPE = "https://www.googleapis.com/auth/youtube.readonly";
/** What pnpm youtube:auth asks for: read-only, both APIs. */
export const YOUTUBE_SCOPES = [ANALYTICS_SCOPE, READONLY_SCOPE] as const;

/** YouTube Analytics counts days in Pacific time. */
export const YOUTUBE_DAY_TZ = "America/Los_Angeles";
/** Tries per call, the first included. */
export const MAX_ATTEMPTS = 3;
/** The longest a Retry-After is waited. */
const MAX_WAIT_MS = 30_000;
const PROVIDER = "youtube";
const DAY_MS = 24 * 3_600_000;

/** Google turned the token or the client away: run pnpm youtube:auth again. */
export class YouTubeAuthFailed extends ProviderRefused {}

/** The token works but lacks a scope this call needs (403 insufficientPermissions). */
export class YouTubeScopeMissing extends ProviderRefused {
  readonly scope: string;
  constructor(message: string, scope: string) {
    super(PROVIDER, message, 403);
    this.scope = scope;
  }
}

export type YouTubeAuth = { clientId: string; clientSecret: string; refreshToken: string };

export type ClientOptions = {
  auth: YouTubeAuth;
  fetchImpl?: typeof fetch;
  /** How a retry waits. Tests pass one that only records. */
  sleep?: (ms: number) => Promise<void>;
  now?: () => Date;
};

type GoogleError = { error?: string | { message?: string; status?: string; errors?: { reason?: string }[] }; error_description?: string };

const isRetryable = (err: unknown): err is ProviderError => err instanceof ProviderRateLimited || err instanceof ProviderFailed;

export class YouTubeClient {
  private readonly auth: YouTubeAuth;
  private readonly fetchImpl: typeof fetch;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly now: () => Date;
  private token: { value: string; until: number } | null = null;
  private secrets: string[];

  constructor(opts: ClientOptions) {
    this.auth = opts.auth;
    this.fetchImpl = opts.fetchImpl ?? fetch;
    this.sleep = opts.sleep ?? ((ms) => delay(ms));
    this.now = opts.now ?? (() => new Date());
    this.secrets = [opts.auth.clientSecret, opts.auth.refreshToken];
  }

  private scrub(text: string): string {
    return scrub(text, this.secrets);
  }

  /** One HTTP call; a non-2xx becomes the right error, with Google's own reason kept. */
  private async call(label: string, url: string, init: RequestInit, signal: AbortSignal, scope?: string): Promise<unknown> {
    let res: Response;
    try {
      res = await this.fetchImpl(url, { ...init, redirect: "manual", signal });
    } catch (err) {
      if (signal.aborted) throw signal.reason ?? err;
      throw new ProviderFailed(PROVIDER, this.scrub(`${label}: ${err instanceof Error ? err.message : String(err)}`));
    }
    const text = await res.text().catch(() => "");
    if (res.ok) {
      try {
        return text ? JSON.parse(text) : {};
      } catch {
        throw new ProviderFailed(PROVIDER, this.scrub(`${label}: an answer that isn't JSON: ${excerpt(text, 80)}`));
      }
    }
    let body: GoogleError = {};
    try {
      body = JSON.parse(text) as GoogleError;
    } catch {
      // Not JSON: the status says enough.
    }
    const err = typeof body.error === "object" ? body.error : null;
    const reason = err?.errors?.[0]?.reason ?? (typeof body.error === "string" ? body.error : null);
    const detail = err?.message ?? body.error_description ?? excerpt(text);
    const message = this.scrub(`${label} ${res.status}${reason ? ` ${reason}` : ""}: ${detail}`.trim());
    if (res.status === 403 && (reason === "insufficientPermissions" || err?.status === "PERMISSION_DENIED") && scope) throw new YouTubeScopeMissing(message, scope);
    if (label === "Google token" && (res.status === 400 || res.status === 401)) throw new YouTubeAuthFailed(PROVIDER, message, res.status);
    if (res.status === 401) throw new YouTubeAuthFailed(PROVIDER, message, 401);
    throw errorForStatus(PROVIDER, res.status, message, res.headers.get("retry-after"));
  }

  /** A call with retries: 429 waits its Retry-After, 5xx and network errors back off 1 s, then 2 s. */
  private async withRetries<T>(run: () => Promise<T>, signal: AbortSignal): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await run();
      } catch (err) {
        if (!isRetryable(err) || attempt >= MAX_ATTEMPTS || signal.aborted) throw err;
        const wait = err instanceof ProviderRateLimited ? Math.min(err.retryAfterMs, MAX_WAIT_MS) : 1000 * 2 ** (attempt - 1);
        await this.sleep(wait);
      }
    }
  }

  private async accessToken(signal: AbortSignal): Promise<string> {
    if (this.token && this.token.until > this.now().getTime()) return this.token.value;
    const form = new URLSearchParams({ client_id: this.auth.clientId, client_secret: this.auth.clientSecret, refresh_token: this.auth.refreshToken, grant_type: "refresh_token" });
    const body = (await this.withRetries(
      () => this.call("Google token", TOKEN_URL, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: form.toString() }, signal),
      signal,
    )) as { access_token?: string; expires_in?: number };
    if (!body.access_token) throw new ProviderFailed(PROVIDER, "Google token: no access token in the answer");
    this.secrets = [...this.secrets, body.access_token];
    // A minute early, so a token never runs out mid-call.
    this.token = { value: body.access_token, until: this.now().getTime() + Math.max(0, (body.expires_in ?? 3600) - 60) * 1000 };
    return body.access_token;
  }

  /** A GET with the bearer token: a 401 gets one fresh token and one more try. */
  private async get(label: string, url: string, scope: string, signal: AbortSignal): Promise<unknown> {
    const once = async () => this.call(label, url, { headers: { Authorization: `Bearer ${await this.accessToken(signal)}` } }, signal, scope);
    try {
      return await this.withRetries(once, signal);
    } catch (err) {
      if (!(err instanceof YouTubeAuthFailed) || err.status !== 401 || this.token === null) throw err;
      this.token = null;
      return this.withRetries(once, signal);
    }
  }

  /**
   * One video's numbers over a range of YouTube days ("2026-11-01"), by
   * Analytics metric name. Null when Google has no rows for it (no data yet,
   * or not this channel's video): nothing known, never zero.
   */
  async analytics(videoId: string, range: { start: string; end: string }, metrics: readonly string[], signal: AbortSignal): Promise<Record<string, number> | null> {
    const q = new URLSearchParams({ ids: "channel==MINE", startDate: range.start, endDate: range.end, metrics: metrics.join(","), filters: `video==${videoId}` });
    const body = (await this.get("YouTube Analytics", `${ANALYTICS_URL}?${q}`, ANALYTICS_SCOPE, signal)) as {
      columnHeaders?: { name?: string }[];
      rows?: unknown[][];
    };
    const row = body.rows?.[0];
    if (!row) return null;
    const out: Record<string, number> = {};
    (body.columnHeaders ?? []).forEach((h, i) => {
      const v = row[i];
      if (h.name && typeof v === "number" && Number.isFinite(v)) out[h.name] = v;
    });
    return out;
  }

  /** The Data API's public counts, by video id. A count YouTube hides (likes, say) is left out. */
  async videoStats(ids: readonly string[], signal: AbortSignal): Promise<Map<string, PostMetrics>> {
    const out = new Map<string, PostMetrics>();
    for (let i = 0; i < ids.length; i += 50) {
      const q = new URLSearchParams({ part: "statistics", id: ids.slice(i, i + 50).join(",") });
      const body = (await this.get("YouTube Data API", `${DATA_API}/videos?${q}`, READONLY_SCOPE, signal)) as {
        items?: { id?: string; statistics?: Record<string, string | undefined> }[];
      };
      for (const item of body.items ?? []) {
        if (!item.id) continue;
        const s = item.statistics ?? {};
        const n = (v: string | undefined) => (v === undefined || v === "" ? undefined : Number(v));
        out.set(item.id, cleanMetrics({ views: n(s.viewCount), likes: n(s.likeCount), comments: n(s.commentCount) }));
      }
    }
    return out;
  }

  /** The channel the token belongs to, for pnpm youtube:auth to name. */
  async channel(signal: AbortSignal): Promise<{ id: string; title: string } | null> {
    const body = (await this.get("YouTube Data API", `${DATA_API}/channels?part=snippet&mine=true`, READONLY_SCOPE, signal)) as {
      items?: { id?: string; snippet?: { title?: string } }[];
    };
    const c = body.items?.[0];
    return c?.id ? { id: c.id, title: c.snippet?.title ?? c.id } : null;
  }
}

// ---- One channel's videos ---------------------------------------------------------------

/** A YouTube day, "2026-11-22", in Pacific time. */
export function youtubeDay(at: Date): string {
  const p = localParts(at, YOUTUBE_DAY_TZ);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

/** The day `days` after a YouTube day. */
export function addDays(day: string, days: number): string {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  return youtubeDay(new Date(fromLocal(y, m, d, 12, 0, YOUTUBE_DAY_TZ).getTime() + days * DAY_MS));
}

const LIFETIME: Record<string, keyof PostMetrics> = {
  views: "views",
  averageViewDuration: "avg_view_sec",
  averageViewPercentage: "avg_view_pct",
  likes: "likes",
  comments: "comments",
  shares: "shares",
  subscribersGained: "subscribers_gained",
};

/** A post's first-week views are asked for once it is this many days old. */
export const FIRST_WEEK_DAYS = 7;

export type VideoToRead = { videoId: string; postedAt: Date };
export type VideoNumbers = { metrics: PostMetrics; source: MetricSource };
/** Why some numbers are missing: a scope the token lacks, a token Google refused, or YouTube failing. */
export type YouTubeProblem = { kind: "scope"; scope: string } | { kind: "auth"; message: string } | { kind: "failed"; message: string };
export type YouTubeRead = { videos: Map<string, VideoNumbers>; problem: YouTubeProblem | null };

const problemOf = (err: unknown): YouTubeProblem | null => {
  if (err instanceof YouTubeScopeMissing) return { kind: "scope", scope: err.scope };
  if (err instanceof YouTubeAuthFailed) return { kind: "auth", message: err.message };
  if (err instanceof ProviderError) return { kind: "failed", message: err.message };
  return null;
};

/**
 * One channel's videos: Analytics for each (lifetime numbers, and first-week
 * views once a video is 7 days old), then the Data API for the counts
 * Analytics didn't give. A refused token stops everything; a missing
 * Analytics scope skips Analytics and keeps the Data API. Other errors are
 * thrown (a stop, a bug).
 */
export async function readYouTube(client: YouTubeClient, videos: readonly VideoToRead[], now: Date, signal: AbortSignal): Promise<YouTubeRead> {
  const out = new Map<string, VideoNumbers>();
  let problem: YouTubeProblem | null = null;
  const today = youtubeDay(now);
  let analyticsOn = true;
  for (const v of videos) {
    if (!analyticsOn) break;
    const start = youtubeDay(v.postedAt);
    if (start > today) continue;
    try {
      const life = await client.analytics(v.videoId, { start, end: today }, Object.keys(LIFETIME), signal);
      const metrics: Record<string, number> = {};
      for (const [name, key] of Object.entries(LIFETIME)) if (life?.[name] !== undefined) metrics[key] = life[name];
      if (now.getTime() - v.postedAt.getTime() >= FIRST_WEEK_DAYS * DAY_MS) {
        const week = await client.analytics(v.videoId, { start, end: addDays(start, FIRST_WEEK_DAYS - 1) }, ["views"], signal);
        if (week?.views !== undefined) metrics.views_7d = week.views;
      }
      const clean = cleanMetrics(metrics);
      if (Object.keys(clean).length) out.set(v.videoId, { metrics: clean, source: "youtube_analytics" });
    } catch (err) {
      const p = problemOf(err);
      if (!p) throw err;
      problem = p;
      if (p.kind === "auth") return { videos: out, problem };
      // A missing scope is the same for every video: stop asking Analytics.
      if (p.kind === "scope") analyticsOn = false;
    }
  }
  try {
    const stats = await client.videoStats(videos.map((v) => v.videoId), signal);
    for (const [id, counts] of stats) {
      const have = out.get(id);
      out.set(id, have ? { ...have, metrics: { ...counts, ...have.metrics } } : { metrics: counts, source: "youtube_data" });
    }
  } catch (err) {
    const p = problemOf(err);
    if (!p) throw err;
    problem ??= p;
  }
  return { videos: out, problem };
}
