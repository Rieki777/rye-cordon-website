// pnpm youtube:auth <lane> (upgrades v2 item 9): the one-time OAuth consent
// that gives a lane's YouTube channel a refresh token for the weekly digest.
// The script (scripts/youtube-auth.ts) prints the consent URL, waits for
// Google's redirect on this machine's loopback address, and trades the code
// for a refresh token here. It shows only the token's last 4 characters; the
// full token goes in a local file (git ignores it) for Rye to paste into
// Railway Variables.
import { youtubeTokenVar } from "../../shared/config.ts";
import { laneOf, type LaneId } from "../../shared/lanes.ts";
import { ProviderRefused } from "../../shared/providers/errors.ts";
import { excerpt, scrub } from "../../shared/providers/http.ts";
import { ANALYTICS_SCOPE, TOKEN_URL, YOUTUBE_SCOPES, YouTubeClient } from "./youtube.ts";

export const CONSENT_URL = "https://accounts.google.com/o/oauth2/v2/auth";

/** YOUTUBE_REFRESH_TOKEN_REGEN_CIVICS: the variable that holds a lane channel's refresh token. */
export const refreshTokenVar = youtubeTokenVar;

/** Where the script leaves the full token, next to package.json. */
export const tokenFile = (lane: LaneId): string => `.youtube-token-${lane}.txt`;

/** Google's consent screen: read-only scopes, a refresh token (offline), asked fresh so one always comes back. */
export function consentUrl(opts: { clientId: string; redirectUri: string; state: string }): string {
  const q = new URLSearchParams({
    client_id: opts.clientId,
    redirect_uri: opts.redirectUri,
    response_type: "code",
    scope: YOUTUBE_SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state: opts.state,
  });
  return `${CONSENT_URL}?${q}`;
}

/** What Google's redirect carried: the code, or why there is none. Null for any other request (a favicon). */
export function codeFromCallback(pathAndQuery: string, state: string): { code: string } | { error: string } | null {
  const url = new URL(pathAndQuery, "http://127.0.0.1");
  const q = url.searchParams;
  if (!q.has("code") && !q.has("error")) return null;
  if (q.get("state") !== state) return { error: "the state didn't match, so this isn't the consent you started" };
  if (q.get("error")) return { error: `Google said ${q.get("error")}` };
  return { code: q.get("code")! };
}

export type Exchanged = { refreshToken: string; scopes: string[]; channel: { id: string; title: string } | null };

/** Trades the consent code for tokens, then asks which channel they are for. */
export async function exchangeCode(opts: { clientId: string; clientSecret: string; code: string; redirectUri: string; fetchImpl?: typeof fetch }): Promise<Exchanged> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const form = new URLSearchParams({ code: opts.code, client_id: opts.clientId, client_secret: opts.clientSecret, redirect_uri: opts.redirectUri, grant_type: "authorization_code" });
  const res = await fetchImpl(TOKEN_URL, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: form.toString(), redirect: "manual" });
  const text = await res.text();
  const secrets = [opts.clientSecret, opts.code];
  if (!res.ok) throw new ProviderRefused("youtube", scrub(`Google token ${res.status}: ${excerpt(text)}`, secrets), res.status);
  const body = JSON.parse(text) as { refresh_token?: string; scope?: string };
  if (!body.refresh_token) {
    throw new ProviderRefused("youtube", "Google sent no refresh token. Remove the app's access at myaccount.google.com/permissions, then run this again.");
  }
  const client = new YouTubeClient({ auth: { clientId: opts.clientId, clientSecret: opts.clientSecret, refreshToken: body.refresh_token }, fetchImpl });
  const channel = await client.channel(new AbortController().signal).catch(() => null);
  return { refreshToken: body.refresh_token, scopes: (body.scope ?? "").split(" ").filter(Boolean), channel };
}

/** What the script prints: the channel, the token's last 4 characters, and where the full one goes. */
export function tokenReport(r: Exchanged & { lane: LaneId }): string[] {
  const lane = laneOf(r.lane).label;
  const lines = [
    r.channel ? `Connected ${lane} to the YouTube channel ${r.channel.title}.` : `Got a token for ${lane}, but Google named no YouTube channel for it. Check you picked the lane's channel.`,
    `Refresh token: ...${r.refreshToken.slice(-4)}`,
  ];
  if (!r.scopes.includes(ANALYTICS_SCOPE)) lines.push(`Google left out ${ANALYTICS_SCOPE}, so the digest gets view counts only. Run it again and tick every box.`);
  lines.push(`Paste the full token into Railway Variables as ${refreshTokenVar(r.lane)}. It is in the file this script wrote: ${tokenFile(r.lane)}. Delete that file once it's in Railway.`);
  return lines;
}
