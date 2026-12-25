/*
 * The keys to Rye's inbox: only a sign-in link opens it on a device, once and
 * within a day, and keys of an earlier version open nothing.
 */

import express from "express";
import type { AddressInfo } from "net";
import { SignJWT } from "jose";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ENV } from "./_core/env";
import { isInboxToken, makeInboxToken, makeSignInKey, signInLimit, useSignInKey } from "./inboxKey";
import { questMail, registerVoiceQuestRoutes, type StoredMessage } from "./voiceQuest";
import { signingSecret } from "./wedding/secret";

const msg: StoredMessage = {
  id: "2026-12-23-abc",
  createdAt: "2026-12-23T10:00:00.000Z",
  path: "village",
  pathLabel: "The Village Game Designer: design your village's infinite game",
  name: "Marisol <b>",
  email: "marisol@example.com",
  answers: [{ prompt: "Tell me about your land.", text: "Forty hectares & a river.", clip: 1 }],
  clips: [{ n: 1, key: "inbox/2026-12-23-abc/clip-1.webm", mime: "audio/webm", seconds: 42, bytes: 1000 }],
};

/** a key as version 1 made it */
const firstKey = () =>
  new SignJWT({ scope: "inbox" }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("60d").sign(new TextEncoder().encode(signingSecret()));

describe("the email about a message", () => {
  it("links to the inbox page and holds no key, in both its versions", () => {
    for (const attached of [true, false]) {
      const mail = questMail(msg, attached);
      for (const part of [mail.html, mail.text]) {
        expect(part).toContain("https://multiplayer.earth/inbox#2026-12-23-abc");
        expect(part).not.toMatch(/inbox\/enter|[?&#](?:t|key)=|eyJ/);
      }
      expect(mail.replyTo).toBe("marisol@example.com");
    }
  });
  it("says where the recording is, and writes a visitor's words as words", () => {
    expect(questMail(msg, true).html).toContain("Voice note attached (0:42)");
    expect(questMail(msg, false).html).toContain("Voice note waiting in your inbox (0:42)");
    expect(questMail(msg, true).html).toContain("Marisol &lt;b&gt;");
    expect(questMail(msg, true).html).not.toContain("<b>:");
  });
  it("mentions messages that are held, so none waits unseen, and has one name however often it is sent", () => {
    for (const part of [questMail(msg, true, 2).html, questMail(msg, true, 2).text]) expect(part).toContain("2 messages are held at the end of the inbox");
    expect(questMail(msg, true, 1).text).toContain("One message is held");
    expect(questMail(msg, true).text).not.toContain("held");
    expect(questMail(msg, true).once).not.toBe(questMail(msg, false).once);
    expect(questMail(msg, false, 3).once).toBe(questMail(msg, false).once);
  });
});

describe("signing in to the inbox", () => {
  it("trades a link for a device's cookie, once", async () => {
    const key = await makeSignInKey();
    const cookie = await useSignInKey(key);
    expect(await isInboxToken(cookie!)).toBe(true);
    expect(await useSignInKey(key)).toBeNull();
  });
  it("never takes one kind of key for the other", async () => {
    expect(await isInboxToken(await makeSignInKey())).toBe(false);
    expect(await useSignInKey(await makeInboxToken())).toBeNull();
    for (const x of ["nonsense", "", undefined, null, 7, { key: 1 }]) expect(await useSignInKey(x)).toBeNull();
  });
  it("opens nothing with a key of an earlier version", async () => {
    const old = await firstKey();
    expect(await isInboxToken(old)).toBe(false);
    expect(await useSignInKey(old)).toBeNull();
  });
  it("runs out, and is refused when it is older than the server", async () => {
    expect(await useSignInKey(await makeSignInKey(-1))).toBeNull();
    const before = await new SignJWT({ scope: "inbox-sign-in.v2", jti: "x" })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuedAt(Math.floor(Date.now() / 1000) - 600)
      .setExpirationTime("15m")
      .sign(new TextEncoder().encode(signingSecret()));
    expect(await useSignInKey(before)).toBeNull();
  });
  it("sends a few emails at most, however often the button is pressed and from wherever", () => {
    const may = signInLimit(2, 3);
    const hour = 3_600_000;
    expect([may("a", 0), may("a", 10), may("a", 20)]).toEqual([true, true, false]);
    expect([may("b", 30), may("c", 40)]).toEqual([true, false]);
    expect(may("a", hour + 11)).toBe(false); // the day's share is spent
    expect(may("a", 24 * hour + 31)).toBe(true);
  });
  it("a link that never went out doesn't count", () => {
    const may = signInLimit(1, 2);
    expect(may("a", 0)).toBe(true);
    may.giveBack("b"); // never asked
    expect(may("a", 1)).toBe(false);
    may.giveBack("a");
    expect([may("a", 2), may("b", 3), may("c", 4)]).toEqual([true, true, false]);
  });
});

describe("the inbox's addresses", () => {
  const mails: Array<{ to: string[]; reply_to?: string; html: string }> = [];
  const real = globalThis.fetch;
  const wasKey = ENV.resendApiKey;
  let base = "";
  let server: ReturnType<ReturnType<typeof express>["listen"]>;
  beforeAll(async () => {
    ENV.resendApiKey = "made-up-for-this-test";
    vi.stubGlobal("fetch", (url: string, init?: RequestInit) => {
      if (!String(url).startsWith("https://api.resend.com")) return real(url, init);
      mails.push(JSON.parse(String(init!.body)));
      return Promise.resolve(new Response("{}", { status: 200 }));
    });
    const app = express();
    app.use(express.json());
    registerVoiceQuestRoutes(app);
    await new Promise<void>((done) => (server = app.listen(0, () => done())));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterEach(() => void (mails.length = 0));
  afterAll(async () => {
    ENV.resendApiKey = wasKey;
    vi.unstubAllGlobals();
    await new Promise<void>((done) => server.close(() => done()));
  });
  const post = (path: string, body?: unknown, headers: Record<string, string> = {}) =>
    fetch(`${base}${path}`, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: body ? JSON.stringify(body) : undefined });
  const until = async (ok: () => boolean) => {
    for (let i = 0; i < 100 && !ok(); i++) await new Promise((r) => setTimeout(r, 10));
  };

  it("mails the link to Rye alone, and it opens the inbox once", async () => {
    const asked = await post("/api/inbox/link");
    expect(await asked.json()).toEqual({ ok: true });
    await until(() => mails.length > 0);
    expect(mails).toHaveLength(1);
    expect(mails[0].to).toEqual([ENV.ownerEmail]);
    expect(mails[0].reply_to).toBeUndefined();
    const key = decodeURIComponent(mails[0].html.match(/\/inbox#key=([^"]+)"/)![1]);
    const first = await post("/api/inbox/enter", { key });
    const cookie = first.headers.get("set-cookie") ?? "";
    expect(first.status).toBe(200);
    expect(cookie).toMatch(/^mpe_inbox=.+HttpOnly.*SameSite=Lax/i);
    const again = await post("/api/inbox/enter", { key });
    expect(again.status).toBe(401);
    expect(again.headers.get("set-cookie")).toBeNull();
  });
  it("sends a link only when the inbox page itself asks, and always answers the same", async () => {
    const r = await post("/api/inbox/link", undefined, { "Sec-Fetch-Site": "cross-site" });
    expect(await r.json()).toEqual({ ok: true });
    await new Promise((d) => setTimeout(d, 60));
    expect(mails).toHaveLength(0);
  });
  it("answers 401 at every address without a cookie of this version", async () => {
    for (const cookie of ["", `mpe_inbox=${await firstKey()}`]) {
      expect((await fetch(`${base}/api/inbox`, { headers: { cookie } })).status).toBe(401);
      expect((await fetch(`${base}/api/inbox/clip/2026-12-23-abc/1`, { headers: { cookie } })).status).toBe(401);
      expect((await fetch(`${base}/api/inbox/2026-12-23-abc/heard`, { method: "POST", headers: { cookie } })).status).toBe(401);
    }
  });
  it("sends the address earlier emails used to the message it was about", async () => {
    const r = await fetch(`${base}/inbox/enter?t=${await firstKey()}&m=2026-12-23-abc`, { redirect: "manual" });
    expect(r.status).toBe(302);
    expect(r.headers.get("location")).toBe("/inbox#2026-12-23-abc");
    expect(r.headers.get("set-cookie")).toBeNull();
  });
});
