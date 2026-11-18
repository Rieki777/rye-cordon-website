// The drop page's login (M1 1.1). One identity, Rye. /drop and /review in
// Telegram send a one-time link; /enter spends it and sets a 60-day session.
// Pattern copied, not imported, from the site's server/voiceQuest.ts.
//
//   link     {STUDIO_PUBLIC_URL}/enter?t=<jose HS256 { jti, next }, 10 minutes>, its jti in web_logins
//   /enter   signature + expiry, then the jti spent in one UPDATE (single use), then
//            studio_session (HttpOnly) and studio_csrf (readable) cookies, 303 to next
//   /api/*   the session; POST, PUT and DELETE also need x-studio-csrf equal to the
//            studio_csrf cookie and to the session's csrf claim (double submit)
import { and, eq, gt, isNull } from "drizzle-orm";
import { SignJWT, jwtVerify } from "jose";
import { randomBytes, timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { ulid } from "ulid";
import type { Db } from "../../shared/db/client.ts";
import { webLogins } from "../../shared/db/schema.ts";
import { HttpError, parseCookies, type Route, type RouteCtx } from "../http.ts";

export const SESSION_COOKIE = "studio_session";
export const CSRF_COOKIE = "studio_csrf";
export const CSRF_HEADER = "x-studio-csrf";
export const LINK_TTL_MS = 10 * 60_000;
export const SESSION_DAYS = 60;
/** The pages a link may open. */
export const NEXT_ROOTS = ["/drop", "/review", "/order"] as const;
/** /enter tries per IP per window. */
export const ENTER_LIMIT = 10;
export const ENTER_WINDOW_MS = 10 * 60_000;

const LINK_AUDIENCE = "studio-enter";
const SESSION_AUDIENCE = "studio-session";
const ISSUER = "divine-union-studio";
/** The one person the Studio's web pages are for (the owner chat). */
export const OWNER = "rye";

export type AuthDeps = {
  db: Db;
  /** STUDIO_SESSION_SECRET. */
  secret: string;
  /** STUDIO_PUBLIC_URL, no trailing slash. */
  publicUrl: string;
  now?: () => Date;
};

export type Session = { sub: string; csrf: string };

const key = (secret: string): Uint8Array => new TextEncoder().encode(secret);
const nowOf = (deps: Pick<AuthDeps, "now">): Date => (deps.now ?? (() => new Date()))();
const seconds = (d: Date): number => Math.floor(d.getTime() / 1000);

/**
 * A `next` a link may send Rye to: /drop, /review or /order, or a path under
 * one, with an optional plain query. No scheme, no host, no `//`, no `\`.
 */
export function safeNext(next: unknown): string | null {
  if (typeof next !== "string" || next.length > 128) return null;
  const m = /^(\/[A-Za-z0-9/_-]*)(\?[A-Za-z0-9=&_.%-]*)?$/.exec(next);
  if (!m || next.includes("//")) return null;
  const p = m[1]!;
  return NEXT_ROOTS.some((root) => p === root || p.startsWith(`${root}/`)) ? next : null;
}

/** A one-time link to `next`, good for 10 minutes. */
export async function createLoginLink(deps: AuthDeps, next = "/drop"): Promise<string> {
  const to = safeNext(next);
  if (!to) throw new Error(`A login link can't go to ${next}`);
  const now = nowOf(deps);
  const jti = ulid(now.getTime());
  const expires = new Date(now.getTime() + LINK_TTL_MS);
  await deps.db.insert(webLogins).values({ jti, next: to, expiresAt: expires, createdAt: now });
  const token = await new SignJWT({ next: to })
    .setProtectedHeader({ alg: "HS256" })
    .setJti(jti)
    .setIssuer(ISSUER)
    .setAudience(LINK_AUDIENCE)
    .setIssuedAt(seconds(now))
    .setExpirationTime(seconds(expires))
    .sign(key(deps.secret));
  return `${deps.publicUrl}/enter?t=${encodeURIComponent(token)}`;
}

/** A 60-day session token with its CSRF value. */
export async function createSession(deps: Pick<AuthDeps, "secret" | "now">): Promise<{ token: string; csrf: string }> {
  const now = nowOf(deps);
  const csrf = randomBytes(24).toString("base64url");
  const token = await new SignJWT({ csrf })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(OWNER)
    .setIssuer(ISSUER)
    .setAudience(SESSION_AUDIENCE)
    .setIssuedAt(seconds(now))
    .setExpirationTime(seconds(now) + SESSION_DAYS * 86_400)
    .sign(key(deps.secret));
  return { token, csrf };
}

export type Entered = { ok: true; next: string; session: { token: string; csrf: string } } | { ok: false; reason: "bad" | "used" };

/** Spends a link: a good signature, not expired, its jti unused. Only one caller ever gets ok. */
export async function spendLink(deps: AuthDeps, token: string): Promise<Entered> {
  const now = nowOf(deps);
  let jti: string;
  let next: string | null;
  try {
    const { payload } = await jwtVerify(token, key(deps.secret), {
      algorithms: ["HS256"],
      issuer: ISSUER,
      audience: LINK_AUDIENCE,
      currentDate: now,
      clockTolerance: 0,
    });
    jti = String(payload.jti ?? "");
    next = safeNext(payload.next);
  } catch {
    return { ok: false, reason: "bad" };
  }
  if (!jti || !next) return { ok: false, reason: "bad" };
  const [res] = await deps.db
    .update(webLogins)
    .set({ usedAt: now })
    .where(and(eq(webLogins.jti, jti), isNull(webLogins.usedAt), gt(webLogins.expiresAt, now)));
  if (res.affectedRows !== 1) return { ok: false, reason: "used" };
  // The row's own next wins: it was checked when the link was made.
  const [row] = await deps.db.select({ next: webLogins.next }).from(webLogins).where(eq(webLogins.jti, jti));
  const to = safeNext(row?.next) ?? next;
  return { ok: true, next: to, session: await createSession(deps) };
}

/** The session in the request's cookie, or null. */
export async function sessionOf(deps: Pick<AuthDeps, "secret" | "now">, req: IncomingMessage): Promise<Session | null> {
  const token = parseCookies(req)[SESSION_COOKIE];
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key(deps.secret), {
      algorithms: ["HS256"],
      issuer: ISSUER,
      audience: SESSION_AUDIENCE,
      currentDate: nowOf(deps),
    });
    if (payload.sub !== OWNER || typeof payload.csrf !== "string") return null;
    return { sub: payload.sub, csrf: payload.csrf };
  } catch {
    return null;
  }
}

function same(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

const MUTATING = new Set(["POST", "PUT", "DELETE", "PATCH"]);

/**
 * Checks the session (401 without one) and, on a mutating request, the
 * double-submit CSRF value (403). Returns the session.
 */
export async function requireSession(deps: Pick<AuthDeps, "secret" | "now">, req: IncomingMessage): Promise<Session> {
  const session = await sessionOf(deps, req);
  if (!session) throw new HttpError(401, "no_session", "Not signed in. Send /drop in Telegram for a link.");
  if (MUTATING.has(req.method ?? "")) {
    const header = req.headers[CSRF_HEADER];
    const sent = Array.isArray(header) ? header[0] : header;
    const cookie = parseCookies(req)[CSRF_COOKIE];
    if (!sent || !cookie || !same(sent, cookie) || !same(sent, session.csrf)) throw new HttpError(403, "bad_csrf", "The page's CSRF value is missing or wrong. Reload it.");
  }
  return session;
}

/** A route that needs Rye's session (and CSRF when it changes something). */
export function guarded(
  deps: Pick<AuthDeps, "secret" | "now">,
  method: Route["method"],
  path: string,
  handle: (req: IncomingMessage, res: ServerResponse, ctx: RouteCtx & { session: Session }) => void | Promise<void>,
): Route {
  return {
    method,
    path,
    handle: async (req, res, ctx) => {
      const session = await requireSession(deps, req);
      await handle(req, res, { ...ctx, session });
    },
  };
}

/** Counts tries per key in a sliding window. In memory: the api runs one replica. */
export class RateLimiter {
  private readonly hits = new Map<string, number[]>();
  private readonly limit: number;
  private readonly windowMs: number;
  private readonly now: () => number;

  constructor(limit = ENTER_LIMIT, windowMs = ENTER_WINDOW_MS, now: () => number = Date.now) {
    this.limit = limit;
    this.windowMs = windowMs;
    this.now = now;
  }

  /** True if this try is allowed (and counts it). */
  take(key: string): boolean {
    const now = this.now();
    const recent = (this.hits.get(key) ?? []).filter((t) => now - t < this.windowMs);
    if (recent.length >= this.limit) {
      this.hits.set(key, recent);
      return false;
    }
    recent.push(now);
    this.hits.set(key, recent);
    if (this.hits.size > 10_000) for (const [k, v] of this.hits) if (v.every((t) => now - t >= this.windowMs)) this.hits.delete(k);
    return true;
  }
}

/** The caller's address: the first X-Forwarded-For hop (Railway's proxy), else the socket's. */
export function clientIp(req: IncomingMessage): string {
  const fwd = req.headers["x-forwarded-for"];
  const first = (Array.isArray(fwd) ? fwd[0] : fwd)?.split(",")[0]?.trim();
  return first || req.socket.remoteAddress || "unknown";
}

function cookie(name: string, value: string, opts: { httpOnly: boolean; secure: boolean; maxAge: number }): string {
  return [
    `${name}=${encodeURIComponent(value)}`,
    "Path=/",
    `Max-Age=${opts.maxAge}`,
    "SameSite=Lax",
    ...(opts.httpOnly ? ["HttpOnly"] : []),
    ...(opts.secure ? ["Secure"] : []),
  ].join("; ");
}

function page(res: ServerResponse, status: number, text: string): void {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Divine Union Studio</title></head><body><p>${text}</p></body></html>`;
  res.writeHead(status, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
  res.end(html);
}

/** GET /enter?t=...: spends a one-time link and sets the session. */
export function enterRoute(deps: AuthDeps, limiter = new RateLimiter()): Route {
  const secure = deps.publicUrl.startsWith("https://");
  return {
    method: "GET",
    path: "/enter",
    handle: async (req, res, ctx) => {
      if (!limiter.take(clientIp(req))) return page(res, 429, "Too many tries. Wait ten minutes, then send /drop in Telegram for a new link.");
      const token = ctx.query.get("t") ?? "";
      const entered = await spendLink(deps, token);
      if (!entered.ok) {
        const why = entered.reason === "used" ? "This link was already used or has expired." : "This link doesn't work.";
        return page(res, 401, `${why} Send /drop in Telegram for a new one.`);
      }
      const maxAge = SESSION_DAYS * 86_400;
      res.writeHead(303, {
        location: entered.next,
        "cache-control": "no-store",
        "set-cookie": [
          cookie(SESSION_COOKIE, entered.session.token, { httpOnly: true, secure, maxAge }),
          cookie(CSRF_COOKIE, entered.session.csrf, { httpOnly: false, secure, maxAge }),
        ],
      });
      res.end();
    },
  };
}
