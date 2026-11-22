// A fake Google for the weekly digest (upgrades v2 item 9): its OAuth token
// endpoint, the YouTube Analytics API's reports, and the Data API's videos
// and channels, all in memory. It answers only the hosts and paths the
// YouTube adapter uses and fails the test on anything else, so no test can
// reach the network. Each refresh token belongs to one channel and carries
// its scopes; an access token works until expireAccessTokens().
export const ANALYTICS_SCOPE = "https://www.googleapis.com/auth/yt-analytics.readonly";
export const READONLY_SCOPE = "https://www.googleapis.com/auth/youtube.readonly";

export const FAKE_CLIENT = { clientId: "client-123.apps.googleusercontent.com", clientSecret: "fake-client-secret-xyz" };

type Grant = { channelId: string; scopes: string[] };
/** One video's numbers. analytics: lifetime numbers by Analytics metric name; views7d: views in its first 7 days. */
export type FakeVideo = {
  channelId: string;
  analytics?: Record<string, number>;
  views7d?: number;
  stats?: { viewCount?: string; likeCount?: string; commentCount?: string };
};

export type Seen = { method: string; url: URL; headers: Record<string, string>; body: string };

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

const googleError = (code: number, status: string, message: string, reason: string) => json(code, { error: { code, message, status, errors: [{ message, domain: "global", reason }] } });

const DAY = 24 * 3_600_000;

export class FakeGoogle {
  readonly seen: Seen[] = [];
  readonly channels = new Map<string, string>();
  readonly videos = new Map<string, FakeVideo>();
  /** Refresh tokens Google would honor. */
  readonly grants = new Map<string, Grant>();
  /** Codes from the consent screen, waiting to be exchanged. */
  readonly codes = new Map<string, Grant & { redirectUri: string }>();
  /** Statuses to answer before anything else, one per request, for matching paths. */
  readonly failures: { path: RegExp; status: number; retryAfter?: string }[] = [];
  private readonly access = new Map<string, Grant>();
  private issued = 0;

  channel(id: string, title: string): this {
    this.channels.set(id, title);
    return this;
  }

  grant(refreshToken: string, channelId: string, scopes: string[] = [ANALYTICS_SCOPE, READONLY_SCOPE]): this {
    this.grants.set(refreshToken, { channelId, scopes });
    return this;
  }

  video(id: string, v: FakeVideo): this {
    this.videos.set(id, v);
    return this;
  }

  /** Every access token handed out so far stops working, as an hour going by would do. */
  expireAccessTokens(): void {
    this.access.clear();
  }

  /** How many times the token endpoint was asked, and for what. */
  tokenRequests(grantType?: string): Seen[] {
    return this.seen.filter((s) => s.url.pathname === "/token" && (!grantType || new URLSearchParams(s.body).get("grant_type") === grantType));
  }

  apiRequests(host: string): Seen[] {
    return this.seen.filter((s) => s.url.hostname === host);
  }

  readonly fetch: typeof fetch = async (input, init) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    const method = (init?.method ?? "GET").toUpperCase();
    const headers = Object.fromEntries(Object.entries((init?.headers ?? {}) as Record<string, string>).map(([k, v]) => [k.toLowerCase(), v]));
    const body = typeof init?.body === "string" ? init.body : init?.body instanceof URLSearchParams ? init.body.toString() : "";
    init?.signal?.throwIfAborted();
    this.seen.push({ method, url, headers, body });
    const fail = this.failures.findIndex((f) => f.path.test(url.pathname));
    if (fail >= 0) {
      const [f] = this.failures.splice(fail, 1);
      return new Response("backend error", { status: f!.status, headers: f!.retryAfter ? { "retry-after": f!.retryAfter } : {} });
    }
    if (url.origin === "https://oauth2.googleapis.com" && url.pathname === "/token" && method === "POST") return this.token(new URLSearchParams(body));
    if (url.origin === "https://youtubeanalytics.googleapis.com" && url.pathname === "/v2/reports" && method === "GET") return this.reports(url, headers);
    if (url.origin === "https://www.googleapis.com" && url.pathname === "/youtube/v3/videos" && method === "GET") return this.videoList(url, headers);
    if (url.origin === "https://www.googleapis.com" && url.pathname === "/youtube/v3/channels" && method === "GET") return this.channelList(url, headers);
    throw new Error(`FakeGoogle: nothing answers ${method} ${url.href}`);
  };

  private issue(grant: Grant): string {
    const token = `ya29.fake-access-${++this.issued}`;
    this.access.set(token, grant);
    return token;
  }

  private token(form: URLSearchParams): Response {
    if (form.get("client_id") !== FAKE_CLIENT.clientId || form.get("client_secret") !== FAKE_CLIENT.clientSecret) {
      return json(401, { error: "invalid_client", error_description: "The OAuth client was not found." });
    }
    const type = form.get("grant_type");
    if (type === "refresh_token") {
      const grant = this.grants.get(form.get("refresh_token") ?? "");
      if (!grant) return json(400, { error: "invalid_grant", error_description: "Token has been expired or revoked." });
      return json(200, { access_token: this.issue(grant), expires_in: 3599, scope: grant.scopes.join(" "), token_type: "Bearer" });
    }
    if (type === "authorization_code") {
      const code = this.codes.get(form.get("code") ?? "");
      if (!code || code.redirectUri !== form.get("redirect_uri")) return json(400, { error: "invalid_grant", error_description: "Malformed auth code." });
      this.codes.delete(form.get("code")!);
      const refresh = `1//fake-refresh-${code.channelId}-abcd`;
      this.grants.set(refresh, { channelId: code.channelId, scopes: code.scopes });
      return json(200, { access_token: this.issue(code), refresh_token: refresh, expires_in: 3599, scope: code.scopes.join(" "), token_type: "Bearer" });
    }
    return json(400, { error: "unsupported_grant_type" });
  }

  /** The grant behind the request's bearer token, or the error Google would answer. */
  private authorize(headers: Record<string, string>, scope: string): Grant | Response {
    const token = /^Bearer (.+)$/.exec(headers.authorization ?? "")?.[1];
    const grant = token ? this.access.get(token) : undefined;
    if (!grant) return googleError(401, "UNAUTHENTICATED", "Request had invalid authentication credentials.", "authError");
    if (!grant.scopes.includes(scope)) return googleError(403, "PERMISSION_DENIED", "Request had insufficient authentication scopes.", "insufficientPermissions");
    return grant;
  }

  private reports(url: URL, headers: Record<string, string>): Response {
    const grant = this.authorize(headers, ANALYTICS_SCOPE);
    if (grant instanceof Response) return grant;
    const p = url.searchParams;
    if (p.get("ids") !== "channel==MINE") return googleError(400, "INVALID_ARGUMENT", "ids", "badRequest");
    const start = p.get("startDate") ?? "";
    const end = p.get("endDate") ?? "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end) || end < start) return googleError(400, "INVALID_ARGUMENT", "dates", "badRequest");
    const id = /^video==([A-Za-z0-9_-]{11})$/.exec(p.get("filters") ?? "")?.[1];
    if (!id) return googleError(400, "INVALID_ARGUMENT", "filters", "badRequest");
    const metrics = (p.get("metrics") ?? "").split(",");
    const columnHeaders = metrics.map((name) => ({ name, columnType: "METRIC", dataType: "INTEGER" }));
    const v = this.videos.get(id);
    // Another channel's video, or one with no data yet: Google answers with no rows.
    if (!v || v.channelId !== grant.channelId) return json(200, { kind: "youtubeAnalytics#resultTable", columnHeaders });
    const firstWeek = Date.parse(end) - Date.parse(start) === 6 * DAY;
    const values = metrics.map((m) => (firstWeek && m === "views" ? v.views7d : v.analytics?.[m]));
    if (values.some((x) => x === undefined)) return json(200, { kind: "youtubeAnalytics#resultTable", columnHeaders });
    return json(200, { kind: "youtubeAnalytics#resultTable", columnHeaders, rows: [values] });
  }

  private videoList(url: URL, headers: Record<string, string>): Response {
    const grant = this.authorize(headers, READONLY_SCOPE);
    if (grant instanceof Response) return grant;
    if (url.searchParams.get("part") !== "statistics") return googleError(400, "INVALID_ARGUMENT", "part", "badRequest");
    const ids = (url.searchParams.get("id") ?? "").split(",").filter(Boolean);
    const items = ids.flatMap((id) => {
      const v = this.videos.get(id);
      return v?.stats ? [{ kind: "youtube#video", id, statistics: v.stats }] : [];
    });
    return json(200, { kind: "youtube#videoListResponse", items });
  }

  private channelList(url: URL, headers: Record<string, string>): Response {
    const grant = this.authorize(headers, READONLY_SCOPE);
    if (grant instanceof Response) return grant;
    if (url.searchParams.get("mine") !== "true") return googleError(400, "INVALID_ARGUMENT", "mine", "badRequest");
    const title = this.channels.get(grant.channelId);
    return json(200, { kind: "youtube#channelListResponse", items: title ? [{ id: grant.channelId, snippet: { title } }] : [] });
  }
}
