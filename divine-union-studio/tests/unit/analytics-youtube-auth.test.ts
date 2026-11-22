// Upgrades v2 item 9: pnpm youtube:auth <lane>, the one-time helper. It
// prints Google's consent URL, trades the code for a refresh token, names the
// channel the token is for, and shows only the token's last 4 characters.
import { describe, expect, test } from "vitest";
import { loadConfig } from "../../shared/config.ts";
import { YOUTUBE_SCOPES } from "../../stations/08-analytics/youtube.ts";
import { codeFromCallback, consentUrl, exchangeCode, refreshTokenVar, tokenReport } from "../../stations/08-analytics/youtube-auth.ts";
import { FAKE_CLIENT, FakeGoogle } from "../helpers/fake-google.ts";

const REDIRECT = "http://127.0.0.1:8765/";

describe("the consent URL", () => {
  test("read-only scopes, offline access, a fresh consent, the loopback redirect and the state", () => {
    const url = new URL(consentUrl({ clientId: FAKE_CLIENT.clientId, redirectUri: REDIRECT, state: "s-1" }));
    expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: FAKE_CLIENT.clientId,
      redirect_uri: REDIRECT,
      response_type: "code",
      scope: YOUTUBE_SCOPES.join(" "),
      access_type: "offline",
      prompt: "consent",
      include_granted_scopes: "true",
      state: "s-1",
    });
  });

  test("the callback's code, only with the right state", () => {
    expect(codeFromCallback("/?state=s-1&code=4%2F0abc&scope=x", "s-1")).toEqual({ code: "4/0abc" });
    expect(codeFromCallback("/?state=other&code=4%2F0abc", "s-1")).toEqual({ error: "the state didn't match, so this isn't the consent you started" });
    expect(codeFromCallback("/?state=s-1&error=access_denied", "s-1")).toEqual({ error: "Google said access_denied" });
    expect(codeFromCallback("/favicon.ico", "s-1")).toBeNull();
  });
});

describe("the code exchange", () => {
  test("gives the refresh token; the report shows its last 4 and where to paste it", async () => {
    const google = new FakeGoogle().channel("UC-civics", "Regen Civics");
    google.codes.set("4/0abc", { channelId: "UC-civics", scopes: [...YOUTUBE_SCOPES], redirectUri: REDIRECT });
    const r = await exchangeCode({ ...FAKE_CLIENT, code: "4/0abc", redirectUri: REDIRECT, fetchImpl: google.fetch });
    expect(r.refreshToken).toBe("1//fake-refresh-UC-civics-abcd");
    expect(r.channel).toEqual({ id: "UC-civics", title: "Regen Civics" });
    const lines = tokenReport({ lane: "regen-civics", ...r });
    expect(lines.join("\n")).not.toContain(r.refreshToken);
    expect(lines).toEqual([
      "Connected Regen Civics to the YouTube channel Regen Civics.",
      "Refresh token: ...abcd",
      "Paste the full token into Railway Variables as YOUTUBE_REFRESH_TOKEN_REGEN_CIVICS. It is in the file this script wrote: .youtube-token-regen-civics.txt. Delete that file once it's in Railway.",
    ]);
  });

  test("a token without the Analytics scope is named in the report", async () => {
    const google = new FakeGoogle().channel("UC-du", "The Most Divine Union");
    google.codes.set("c2", { channelId: "UC-du", scopes: ["https://www.googleapis.com/auth/youtube.readonly"], redirectUri: REDIRECT });
    const r = await exchangeCode({ ...FAKE_CLIENT, code: "c2", redirectUri: REDIRECT, fetchImpl: google.fetch });
    expect(tokenReport({ lane: "divine-union", ...r })).toContain(
      "Google left out https://www.googleapis.com/auth/yt-analytics.readonly, so the digest gets view counts only. Run it again and tick every box.",
    );
  });

  test("a bad code fails without echoing the secret", async () => {
    const err = await exchangeCode({ ...FAKE_CLIENT, code: "nope", redirectUri: REDIRECT, fetchImpl: new FakeGoogle().fetch }).catch((e: unknown) => e);
    expect((err as Error).message).toMatch(/invalid_grant/);
    expect((err as Error).message).not.toContain(FAKE_CLIENT.clientSecret);
  });
});

describe("config", () => {
  const base = {
    DATABASE_URL: "mysql://u:p@h/db",
    R2_ACCOUNT_ID: "a",
    R2_ACCESS_KEY_ID: "b",
    R2_SECRET_ACCESS_KEY: "c",
    DU_TELEGRAM_BOT_TOKEN: "t",
    DU_TELEGRAM_OWNER_CHAT_ID: "1",
    DEEPGRAM_API_KEY: "d",
    ANTHROPIC_API_KEY: "e",
    STORY_BRAIN_MODEL: "m",
    STORY_BRAIN_MODEL_LONG: "m",
  };

  test("one refresh token variable per lane", () => {
    expect(refreshTokenVar("regen-civics")).toBe("YOUTUBE_REFRESH_TOKEN_REGEN_CIVICS");
    expect(refreshTokenVar("divine-union")).toBe("YOUTUBE_REFRESH_TOKEN_DIVINE_UNION");
    expect(refreshTokenVar("rye")).toBe("YOUTUBE_REFRESH_TOKEN_RYE");
  });

  test("all optional: none set is YouTube off; the client and the lanes' tokens when set", () => {
    expect(loadConfig(base).youtube).toBeNull();
    const c = loadConfig({ ...base, YOUTUBE_OAUTH_CLIENT_ID: "id", YOUTUBE_OAUTH_CLIENT_SECRET: "secret", YOUTUBE_REFRESH_TOKEN_REGEN_CIVICS: "1//r", YOUTUBE_REFRESH_TOKEN_DIVINE_UNION: " " });
    expect(c.youtube).toEqual({ clientId: "id", clientSecret: "secret", refreshTokens: { "regen-civics": "1//r" } });
    expect(() => loadConfig({ ...base, YOUTUBE_OAUTH_CLIENT_ID: "id" })).toThrow(/YOUTUBE_OAUTH_CLIENT_SECRET/);
  });
});
