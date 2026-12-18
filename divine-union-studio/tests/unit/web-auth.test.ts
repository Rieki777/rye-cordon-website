// M1 1.1: the drop page's login. A one-time link from the bot works once and
// for 10 minutes, a bad signature fails, `next` stays on the Studio's pages,
// and anything that changes something needs the CSRF value.
import { SignJWT } from "jose";
import type { AddressInfo } from "node:net";
import type { IncomingMessage, Server } from "node:http";
import { afterEach, beforeEach, expect, test } from "vitest";
import { closeHttpServer, listen, makeHttpServer, sendJson } from "../../app/http.ts";
import {
  CSRF_COOKIE,
  CSRF_HEADER,
  RateLimiter,
  SESSION_COOKIE,
  bumpSessionEpoch,
  clientIp,
  cookieNames,
  createLoginLink,
  createSession,
  enterRoute,
  guarded,
  safeNext,
  type AuthDeps,
} from "../../app/web/auth.ts";
import { webLogins } from "../../shared/db/schema.ts";
import { createTestDb } from "../helpers/db.ts";

const SECRET = "a-test-secret-that-is-at-least-32-characters";
/** On https the cookies carry the __Host- prefix. */
const C = cookieNames(true);
let db: Awaited<ReturnType<typeof createTestDb>>;
let server: Server | null = null;
let clock: { now: Date };
let deps: AuthDeps;
let base: string;

beforeEach(async () => {
  db = await createTestDb();
  clock = { now: new Date("2026-11-17T18:00:00.000Z") };
  deps = { db: db.db, secret: SECRET, publicUrl: "https://studio.test", now: () => clock.now };
  server = makeHttpServer({ role: "api", sha: null, pingDb: async () => undefined }, [
    enterRoute(deps, new RateLimiter(10, 10 * 60_000, () => clock.now.getTime())),
    guarded(deps, "GET", "/api/me", (_req, res, c) => sendJson(res, 200, { sub: c.session.sub })),
    guarded(deps, "POST", "/api/thing", (_req, res) => sendJson(res, 200, { ok: true })),
  ]);
  base = `http://127.0.0.1:${((await listen(server, 0)) as AddressInfo).port}`;
});
afterEach(async () => {
  if (server) await closeHttpServer(server);
  server = null;
  await db.drop();
});

/** The link's path and query on this test server. */
const local = (link: string) => link.replace("https://studio.test", base);

function cookiesOf(res: Response): Record<string, string> {
  const out: Record<string, string> = {};
  for (const c of res.headers.getSetCookie()) {
    const [pair = ""] = c.split(";");
    const at = pair.indexOf("=");
    out[pair.slice(0, at)] = decodeURIComponent(pair.slice(at + 1));
  }
  return out;
}

test("a link works once: it sets the session and the CSRF cookie and sends Rye to next", async () => {
  const link = await createLoginLink(deps, "/drop?lane=regen-civics");
  expect(link).toMatch(/^https:\/\/studio\.test\/enter\?t=[\w.-]+$/);
  const res = await fetch(local(link), { redirect: "manual" });
  expect(res.status).toBe(303);
  expect(res.headers.get("location")).toBe("/drop?lane=regen-civics");
  const raw = res.headers.getSetCookie();
  const session = raw.find((c) => c.startsWith(`${C.session}=`)) ?? "";
  expect(C).toEqual({ session: `__Host-${SESSION_COOKIE}`, csrf: `__Host-${CSRF_COOKIE}` });
  expect(session).not.toMatch(/Domain=/i);
  expect(session).toMatch(/Path=\//);
  expect(session).toMatch(/Max-Age=5184000/);
  expect(session).toMatch(/HttpOnly/);
  expect(session).toMatch(/Secure/);
  expect(session).toMatch(/SameSite=Lax/);
  const csrf = raw.find((c) => c.startsWith(`${C.csrf}=`)) ?? "";
  expect(csrf).not.toMatch(/HttpOnly/);

  const cookies = cookiesOf(res);
  const me = await fetch(`${base}/api/me`, { headers: { cookie: `${C.session}=${cookies[C.session]}` } });
  expect(await me.json()).toEqual({ sub: "rye" });

  const again = await fetch(local(link), { redirect: "manual" });
  expect(again.status).toBe(401);
  expect(await again.text()).toContain("already used");
  const [row] = await db.db.select().from(webLogins);
  expect(row?.usedAt).toEqual(clock.now);
});

test("a link expires at 10 minutes", async () => {
  const early = await createLoginLink(deps);
  const late = await createLoginLink(deps);
  clock.now = new Date(clock.now.getTime() + 10 * 60_000 - 1000);
  expect((await fetch(local(early), { redirect: "manual" })).status).toBe(303);
  clock.now = new Date(clock.now.getTime() + 1000);
  expect((await fetch(local(late), { redirect: "manual" })).status).toBe(401);
});

test("a bad signature, a session token used as a link, or no token fails", async () => {
  const link = await createLoginLink(deps);
  const token = new URL(link).searchParams.get("t") ?? "";
  const [h, p, s] = token.split(".");
  const tampered = `${h}.${p}.${s?.slice(0, -2)}${s?.endsWith("AA") ? "BB" : "AA"}`;
  expect((await fetch(`${base}/enter?t=${tampered}`, { redirect: "manual" })).status).toBe(401);
  const forged = await new SignJWT({ next: "/drop" })
    .setProtectedHeader({ alg: "HS256" })
    .setJti("01J8X0000000000000000000J1")
    .setIssuer("divine-union-studio")
    .setAudience("studio-enter")
    .setExpirationTime("5m")
    .sign(new TextEncoder().encode("another-secret-of-at-least-32-characters!"));
  expect((await fetch(`${base}/enter?t=${forged}`, { redirect: "manual" })).status).toBe(401);
  const { token: session } = await createSession(deps);
  expect((await fetch(`${base}/enter?t=${session}`, { redirect: "manual" })).status).toBe(401);
  expect((await fetch(`${base}/enter`, { redirect: "manual" })).status).toBe(401);
  // The real link still works: failures don't spend it.
  expect((await fetch(local(link), { redirect: "manual" })).status).toBe(303);
});

test("next must be one of the Studio's pages", async () => {
  for (const ok of ["/drop", "/review", "/order", "/order/14", "/drop?lane=regen-civics"]) expect(safeNext(ok), ok).toBe(ok);
  for (const bad of ["https://evil.test", "//evil.test", "/\\evil.test", "/dropx", "/", "/api/orders", "/drop//x", "/drop?x=<script>", "drop", "/review@evil.test"]) {
    expect(safeNext(bad), bad).toBeNull();
  }
  await expect(createLoginLink(deps, "https://evil.test/drop")).rejects.toThrow();
  // A link signed with the right key but a bad next (a leaked key, say) is still refused.
  const forged = await new SignJWT({ next: "https://evil.test" })
    .setProtectedHeader({ alg: "HS256" })
    .setJti("01J8X0000000000000000000J2")
    .setIssuer("divine-union-studio")
    .setAudience("studio-enter")
    .setExpirationTime(Math.floor(clock.now.getTime() / 1000) + 300)
    .sign(new TextEncoder().encode(SECRET));
  await db.db.insert(webLogins).values({ jti: "01J8X0000000000000000000J2", next: "/drop", expiresAt: new Date(clock.now.getTime() + 60_000) });
  expect((await fetch(`${base}/enter?t=${forged}`, { redirect: "manual" })).status).toBe(401);
});

test("API routes need the session; changing something also needs the CSRF header, cookie and claim to agree", async () => {
  expect((await fetch(`${base}/api/me`)).status).toBe(401);
  const { token, csrf } = await createSession(deps);
  const jar = `${C.session}=${token}; ${C.csrf}=${csrf}`;
  expect((await fetch(`${base}/api/me`, { headers: { cookie: jar } })).status).toBe(200);
  const post = (headers: Record<string, string>) => fetch(`${base}/api/thing`, { method: "POST", headers });
  expect((await post({ cookie: jar })).status).toBe(403);
  expect((await post({ cookie: jar, [CSRF_HEADER]: "wrong" })).status).toBe(403);
  expect((await post({ cookie: `${C.session}=${token}`, [CSRF_HEADER]: csrf })).status).toBe(403);
  const other = await createSession(deps);
  expect((await post({ cookie: `${C.session}=${token}; ${C.csrf}=${other.csrf}`, [CSRF_HEADER]: other.csrf })).status).toBe(403);
  expect((await post({ cookie: jar, [CSRF_HEADER]: csrf })).status).toBe(200);
  // A session expires after 60 days.
  clock.now = new Date(clock.now.getTime() + 61 * 86_400_000);
  expect((await fetch(`${base}/api/me`, { headers: { cookie: jar } })).status).toBe(401);
});

test("/enter is rate limited per IP", async () => {
  for (let i = 0; i < 10; i++) expect((await fetch(`${base}/enter?t=nope`, { redirect: "manual", headers: { "x-forwarded-for": "1.2.3.4" } })).status).toBe(401);
  expect((await fetch(`${base}/enter?t=nope`, { redirect: "manual", headers: { "x-forwarded-for": "1.2.3.4" } })).status).toBe(429);
  expect((await fetch(`${base}/enter?t=nope`, { redirect: "manual", headers: { "x-forwarded-for": "5.6.7.8" } })).status).toBe(401);
  clock.now = new Date(clock.now.getTime() + 10 * 60_000);
  expect((await fetch(`${base}/enter?t=nope`, { redirect: "manual", headers: { "x-forwarded-for": "1.2.3.4" } })).status).toBe(401);
});

test("on plain http (local tests) the cookies drop Secure", async () => {
  const localDeps = { ...deps, publicUrl: "http://localhost:3000" };
  const route = enterRoute(localDeps);
  if (server) await closeHttpServer(server);
  server = makeHttpServer({ role: "api", sha: null, pingDb: async () => undefined }, [route]);
  base = `http://127.0.0.1:${((await listen(server, 0)) as AddressInfo).port}`;
  const link = await createLoginLink(localDeps);
  const res = await fetch(link.replace("http://localhost:3000", base), { redirect: "manual" });
  expect(res.status).toBe(303);
  for (const c of res.headers.getSetCookie()) expect(c).not.toMatch(/Secure/);
  // No __Host- prefix without Secure: browsers would refuse the cookie.
  expect(Object.keys(cookiesOf(res)).sort()).toEqual([CSRF_COOKIE, SESSION_COOKIE]);
});

// Security review, 2026-11-17.
test("/drop logout-all's epoch signs out every session made before it", async () => {
  const before = await createSession(deps);
  const jar = (s: { token: string; csrf: string }) => `${C.session}=${s.token}; ${C.csrf}=${s.csrf}`;
  expect((await fetch(`${base}/api/me`, { headers: { cookie: jar(before) } })).status).toBe(200);
  await bumpSessionEpoch(db.db);
  expect((await fetch(`${base}/api/me`, { headers: { cookie: jar(before) } })).status).toBe(401);
  const after = await createSession(deps);
  expect((await fetch(`${base}/api/me`, { headers: { cookie: jar(after) } })).status).toBe(200);
  // A token with no epoch (forged with the right key, or from before epochs) is refused too.
  const old = await new SignJWT({ csrf: "x" })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject("rye")
    .setIssuer("divine-union-studio")
    .setAudience("studio-session")
    .setExpirationTime(Math.floor(clock.now.getTime() / 1000) + 300)
    .sign(new TextEncoder().encode(SECRET));
  expect((await fetch(`${base}/api/me`, { headers: { cookie: `${C.session}=${old}` } })).status).toBe(401);
});

test("the client's address is the rightmost X-Forwarded-For hop (Railway's edge appends it), then X-Real-IP", () => {
  const req = (headers: Record<string, string>) => ({ headers, socket: { remoteAddress: "10.0.0.9" } }) as unknown as IncomingMessage;
  expect(clientIp(req({ "x-forwarded-for": "6.6.6.6, 1.2.3.4" }))).toBe("1.2.3.4");
  expect(clientIp(req({ "x-forwarded-for": "1.2.3.4" }))).toBe("1.2.3.4");
  expect(clientIp(req({ "x-real-ip": "5.5.5.5" }))).toBe("5.5.5.5");
  expect(clientIp(req({}))).toBe("10.0.0.9");
});

test("a spoofed leftmost hop doesn't dodge the limit", async () => {
  for (let i = 0; i < 10; i++) {
    const res = await fetch(`${base}/enter?t=nope`, { redirect: "manual", headers: { "x-forwarded-for": `9.9.9.${i}, 1.2.3.4` } });
    expect(res.status).toBe(401);
  }
  expect((await fetch(`${base}/enter?t=nope`, { redirect: "manual", headers: { "x-forwarded-for": "7.7.7.7, 1.2.3.4" } })).status).toBe(429);
});

test("the rate limiter holds at most maxKeys addresses, dropping the least recently seen", () => {
  let now = 0;
  const limiter = new RateLimiter(2, 60_000, () => now, 3);
  expect(limiter.take("a")).toBe(true);
  expect(limiter.take("a")).toBe(true);
  expect(limiter.take("a")).toBe(false);
  limiter.take("b");
  limiter.take("c");
  expect(limiter.size).toBe(3);
  now = 1;
  limiter.take("d");
  expect(limiter.size).toBe(3);
  // "a" was the least recently seen, so it went, and starts over.
  expect(limiter.take("a")).toBe(true);
  expect(limiter.size).toBe(3);
});
