/*
 * Small HTTP policies for the Express app: security headers, the www to apex
 * redirect, static cache lifetimes, and the real 404 for unknown pages.
 * Pure helpers are exported on their own so they can be unit tested.
 */

import type { NextFunction, Request, Response } from "express";
import { KNOWN_ROUTES, LISTED_SETTLEMENT, SHARED_DESIGN, isWeddingPage, type MetaLookups } from "../../shared/pageMeta";
import { createHash } from "crypto";

/** Headers every response carries. */
export const SECURITY_HEADERS: Record<string, string> = {
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Frame-Options": "SAMEORIGIN",
  "Content-Security-Policy": "frame-ancestors 'self'; object-src 'none'; base-uri 'self'",
  // the voice quest and the narration studio use the mic; Space of Love may ask where your land is, and only when you tap for it
  "Permissions-Policy": "camera=(), geolocation=(self), payment=(), usb=(), microphone=(self)",
  "Cross-Origin-Opener-Policy": "same-origin-allow-popups",
};

/**
 * How many proxies stand in front of the app: one, Railway's edge. Express
 * then takes req.ip from the last X-Forwarded-For entry (the one that proxy
 * added) and ignores whatever a client wrote before it.
 */
export const TRUST_PROXY_HOPS = 1;

/** The wedding rite and the commons read their own request bodies (their own limits, their own error answers). */
export function ownsItsBody(pathname: string): boolean {
  return /^\/api\/(w|space)(\/|$)/.test(pathname);
}

/**
 * What /health answers: 200 only once the wedding store has been written to,
 * read back and cleaned up; 503 while it is being checked or when it cannot
 * be used, with a plain reason, so a broken store never looks healthy.
 */
export function healthAnswer(store: { ok: boolean | null; store: string; error?: string } | undefined): { status: number; body: Record<string, unknown> } {
  const ok = store?.ok === true;
  return {
    status: ok ? 200 : 503,
    body: { ok, store: store?.store ?? "starting", ...(store?.ok === null ? { checking: true } : {}), ...(store?.error ? { error: store.error } : {}) },
  };
}

/**
 * The script policy for the app's pages: scripts only from this site, plus
 * the exact inline scripts and inline handlers the built index.html carries
 * (by hash, worked out from the file itself, so a rebuild can't drift from
 * it). An injected script anywhere else does not run. Everything else the
 * page loads (images, styles, fonts) is left as it was.
 */
export function pagePolicy(html: string): string {
  // browsers read CRLF as LF before they hash an inline script, so hash what they see
  const sha = (code: string) => `'sha256-${createHash("sha256").update(code.replace(/\r\n?/g, "\n"), "utf8").digest("base64")}'`;
  const inline = Array.from(html.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g))
    .filter((m) => !/type="application\/ld\+json"/.test(m[0]))
    .map((m) => sha(m[1]));
  const handlers = Array.from(html.matchAll(/\son[a-z]+="([^"]*)"/g)).map((m) => sha(m[1].replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&")));
  const script = ["'self'", ...Array.from(new Set(inline)), ...(handlers.length ? ["'unsafe-hashes'", ...Array.from(new Set(handlers))] : [])].join(" ");
  // the only frames are films and a LinkedIn post, and nothing a page sends goes anywhere but here
  return `script-src ${script}; object-src 'none'; base-uri 'self'; frame-ancestors 'self'; frame-src 'self' https://www.youtube-nocookie.com https://www.linkedin.com; form-action 'self'; connect-src 'self' blob: data:`;
}

export function securityHeaders(_req: Request, res: Response, next: NextFunction) {
  res.set(SECURITY_HEADERS);
  next();
}

/**
 * A private wedding page (/w and under) is never indexed, never cached, and
 * never passes its address on to another site.
 */
export const WEDDING_PAGE_HEADERS: Record<string, string> = {
  "X-Robots-Tag": "noindex, nofollow, noarchive",
  "Referrer-Policy": "no-referrer",
  "Cache-Control": "no-store",
};

/** Mark a private wedding page for crawlers in the HTML too. */
export function weddingHead(html: string): string {
  return html
    .replace(/\s*<link rel="canonical"[^>]*>/g, "")
    // the site's manifest starts at the home page: without it, "Add to home screen" keeps this page's own address
    .replace(/\s*<link rel="manifest"[^>]*>/g, "")
    .replace(/<\/title>/, `</title>
    <meta name="robots" content="noindex, nofollow, noarchive" />
    <meta name="referrer" content="no-referrer" />`);
}

export { isWeddingPage };

/**
 * A page that is private to one person and is never indexed, cached or shared on: a
 * private Space of Love page, the page where somebody says yes to the letters, and Rye's voice inbox (robots.txt keeps
 * crawlers away from it, but a link to it would still be followed, and it answered with a canonical).
 */
export function isPrivatePage(pathname: string): boolean {
  return isWeddingPage(pathname) || pathname === "/inbox" || pathname === "/letters" || pathname === "/gift" || pathname === "/gift1";
}

/** The apex URL a www host should be sent to, or null when no redirect is needed. */
export function wwwRedirectTarget(host: string | undefined, originalUrl: string, proto = "https"): string | null {
  if (!host) return null;
  const h = host.trim().toLowerCase();
  if (!h.startsWith("www.")) return null;
  const apex = h.slice(4);
  if (!apex) return null;
  return `${proto}://${apex}${originalUrl.startsWith("/") ? originalUrl : `/${originalUrl}`}`;
}

export function wwwRedirect(req: Request, res: Response, next: NextFunction) {
  const target = wwwRedirectTarget(req.headers.host, req.originalUrl);
  if (target) {
    res.redirect(301, target);
    return;
  }
  next();
}

/** Types the static server's mime table doesn't know (it sends AVIF as octet-stream). */
export function staticContentType(filePath: string): string | undefined {
  if (/\.avif$/i.test(filePath)) return "image/avif";
  if (/\.webmanifest$/i.test(filePath)) return "application/manifest+json";
  return undefined;
}

/** Cache-Control for a file served from the built client folder. `url` is the address it was asked for by: one with a version in it (?v=lum1) never changes in place */
export function staticCacheControl(filePath: string, url = ""): string {
  const p = filePath.replace(/\\/g, "/");
  if (/\.html?$/i.test(p)) return "no-cache";
  // Vite fingerprints everything under /assets, and a changed font gets a new name, so neither changes in place.
  if (/\/(?:assets|fonts)\//.test(p) || /[?&]v=[\w.-]+/.test(url)) return "public, max-age=31536000, immutable";
  return "public, max-age=604800";
}

/**
 * Whether a pathname is a page the app really renders. A known route shape is
 * not enough for /blog/<slug> and /book/<slug>: the slug has to exist too.
 */
export function isRealPage(pathname: string, lookups: MetaLookups): boolean {
  if (!KNOWN_ROUTES.test(pathname)) return false;
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  const blog = path.match(/^\/blog\/([^/]+)$/);
  if (blog) return !!lookups.blogPost?.(safeDecode(blog[1]));
  const book = path.match(/^\/book\/([^/]+)$/);
  if (book) return !!lookups.bookEdition?.(safeDecode(book[1]));
  return true;
}

function safeDecode(s: string) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/** The not-found page: tell crawlers not to index it, and claim no canonical. */
export function notFoundHead(html: string): string {
  return html
    .replace(/\s*<link rel="canonical"[^>]*>/g, "")
    .replace(/<\/title>/, `</title>\n    <meta name="robots" content="noindex" />`);
}

/**
 * A route typed or autocapitalised with a capital ("/Games", "/Blog/greatest-gift")
 * is the same page to the app (wouter ignores case), but the server only knows the
 * lower-case address, so it wrote a "Page not found" head over a page that draws.
 * This is the lower-case address to send such a visit to (a 301), or null.
 * Only the fixed segments are lowered. A slug (a blog post, a book), a design,
 * settlement or wedding id, and everything after a wedding's id stay exactly as
 * written: those are case-sensitive keys, and a redirect must never touch them.
 */
const FIXED_FIRST = new Set(["space", "games", "journey", "blog", "book", "resources", "work-with-me", "contact", "speaking", "inbox", "letters", "reel", "roles", "sources", "anastasia", "gift", "gift1", "w"]);

export function caseRedirectTarget(pathname: string, lookups: MetaLookups): string | null {
  const parts = pathname.split("/");
  // parts[0] is "" (the path starts with a slash); the rest are segments, the last possibly "" (a trailing slash)
  const seg = parts.slice(1);
  if (!seg.length || !FIXED_FIRST.has(seg[0].toLowerCase())) return null;
  const out = [...seg];
  out[0] = seg[0].toLowerCase();
  const lower = (i: number, allowed: string[]) => {
    if (i < out.length && allowed.includes(out[i].toLowerCase())) out[i] = out[i].toLowerCase();
  };
  switch (out[0]) {
    case "space":
      lower(1, ["library", "d", "settlement", "s"]);
      if (out[1] === "settlement") lower(2, ["new"]);
      break;
    case "games":
      lower(1, ["wedding"]);
      if (out[1] === "wedding") lower(2, ["sample"]);
      if (out[2] === "sample" && /^[A-Za-z]+$/.test(out[3] ?? "")) out[3] = out[3].toLowerCase(); // a stage name, not a key
      break;
    case "speaking":
      lower(1, ["one-sheet"]);
      break;
  }
  const rebuilt = `/${out.join("/")}`;
  if (rebuilt === pathname) return null;
  // only when the lower-case address is a real page and the typed one is not
  if (isRealPage(pathname, lookups) || !isRealPage(rebuilt, lookups)) return null;
  return rebuilt;
}


/**
 * Names people type or say for a page that lives at another address: the menu
 * says Story, the address says /journey. Whole addresses only.
 */
const ALIASES: Record<string, string> = {
  "/story": "/journey", "/about": "/journey", "/media": "/reel", "/videos": "/reel", "/writings": "/blog",
  "/toolkit": "/resources", "/wedding": "/games/wedding", "/amora": "/games#amora", "/ship": "/games#ship",
  "/press": "/speaking#speaker-kit", "/home": "/", "/trail": "/", "/library": "/space/library", "/hire": "/work-with-me",
};

/**
 * The one tidy address for a page, or null when the visit is already there: a
 * menu name, a capital, a slash at the end and a letter written as a code
 * ("/bo%6fk") each used to draw the page at a second address. A private Space
 * of Love (/w) is never touched: its address is a key.
 */
export function tidyTarget(pathname: string, lookups: MetaLookups): string | null {
  if (/^\/w(\/|$)/i.test(pathname)) return caseRedirectTarget(pathname, lookups);
  const bare = safeDecode(pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname);
  const alias = Object.hasOwn(ALIASES, bare.toLowerCase()) ? ALIASES[bare.toLowerCase()] : undefined;
  if (alias) return alias;
  const to = caseRedirectTarget(bare, lookups) ?? bare;
  return to && to !== pathname && isRealPage(to, lookups) ? to : null;
}


/** What the store knows about the shared pages, asked straight (never over HTTP): is this design, this listed settlement, really there? */
export interface SharedLookups {
  design(id: string): Promise<boolean>;
  settlement(pid: string): Promise<boolean>;
  /** a shared design's own name and words, for its head; null when it is not there */
  head?(id: string): Promise<{ title: string; about?: string } | null>;
}

/**
 * A made-up /space/d/<id> or /space/s/<id> has the shape of a page, so it was answered 200 with
 * an indexable card for a design that is not there (the page itself then says "not here"). False
 * only when the address is one of those two shapes and the store says nothing is there. If the
 * store cannot be asked, the answer is true: a real design must never lose its card to a hiccup.
 */
export async function isKnownSharedPage(pathname: string, known: SharedLookups | undefined): Promise<boolean> {
  if (!known) return true;
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  try {
    const d = path.match(SHARED_DESIGN);
    if (d) return await known.design(d[1]);
    const s = path.match(LISTED_SETTLEMENT);
    if (s) return await known.settlement(s[1]);
  } catch {
    /* fail open */
  }
  return true;
}

export interface SharedGateOptions {
  /** how long the page waits for the store before keeping the page (default 1500 ms) */
  timeoutMs?: number;
  /** how long a "yes, it is there" is remembered (default 60 s) and a "no" (default 15 s) */
  yesTtlMs?: number;
  noTtlMs?: number;
  /** most answers remembered (default 500; the oldest go first) */
  maxEntries?: number;
  /** at most this many store lookups per window, for every address together (default 120 per 60 s); over it, the page is kept */
  budget?: number;
  windowMs?: number;
  now?: () => number;
}

/**
 * isKnownSharedPage with a limit on what it can cost the store. Answers are remembered per id; two
 * requests for the same id at once share one lookup; the lookups of every address together are held
 * to a budget (a bot cannot drive unbounded store reads: over the budget the page is simply kept, so
 * a real page is never refused); and the store is given a short time to answer, after which the page
 * is kept too (the R2 client has no request timeout of its own). A kept page is a 200 with its card,
 * as before this check existed, and is not remembered.
 */
export function sharedGate(known: SharedLookups, o: SharedGateOptions = {}): (pathname: string) => Promise<boolean> {
  const timeoutMs = o.timeoutMs ?? 1500;
  const yesTtl = o.yesTtlMs ?? 60_000;
  const noTtl = o.noTtlMs ?? 15_000;
  const maxEntries = o.maxEntries ?? 500;
  const budget = o.budget ?? 120;
  const windowMs = o.windowMs ?? 60_000;
  const now = o.now ?? Date.now;
  const seen = new Map<string, { ok: boolean; until: number }>();
  const flying = new Map<string, Promise<boolean>>();
  let windowStart = 0;
  let spent = 0;

  const ask = (key: string, pathname: string): Promise<boolean> => {
    const t = now();
    if (t - windowStart >= windowMs) {
      windowStart = t;
      spent = 0;
    }
    if (spent >= budget) return Promise.resolve(true);
    spent++;
    const lookup = isKnownSharedPage(pathname, known);
    const timer = new Promise<"late">((resolve) => {
      const id = setTimeout(() => resolve("late"), timeoutMs);
      void lookup.finally(() => clearTimeout(id));
    });
    return Promise.race([lookup, timer]).then((r) => {
      if (r === "late") return true;
      seen.delete(key);
      seen.set(key, { ok: r, until: now() + (r ? yesTtl : noTtl) });
      while (seen.size > maxEntries) seen.delete(seen.keys().next().value as string);
      return r;
    });
  };

  return async (pathname) => {
    const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
    const d = path.match(SHARED_DESIGN);
    const s = d ? null : path.match(LISTED_SETTLEMENT);
    if (!d && !s) return true;
    const key = d ? `d:${d[1]}` : `s:${s![1]}`;
    const hit = seen.get(key);
    if (hit && hit.until > now()) return hit.ok;
    let p = flying.get(key);
    if (!p) {
      p = ask(key, path).finally(() => flying.delete(key));
      flying.set(key, p);
    }
    return p;
  };
}

/**
 * A shared design's own name and words, for the head of its page, held to the
 * same wait and budget as sharedGate: when the store is late, fails, or has
 * been asked too often, the answer is null and the page keeps its plain words.
 * Unlike the gate it remembers nothing: a name taken back is gone from the
 * very next page.
 */
export function sharedHead(known: SharedLookups, o: SharedGateOptions = {}): (pathname: string) => Promise<{ title: string; about?: string } | null> {
  const timeoutMs = o.timeoutMs ?? 1500;
  const budget = o.budget ?? 120;
  const windowMs = o.windowMs ?? 60_000;
  const now = o.now ?? Date.now;
  let windowStart = 0;
  let spent = 0;
  return async (pathname) => {
    const id = pathname.replace(/\/+$/, "").match(SHARED_DESIGN)?.[1];
    if (!id || !known.head) return null;
    const t = now();
    if (t - windowStart >= windowMs) {
      windowStart = t;
      spent = 0;
    }
    if (spent >= budget) return null;
    spent++;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), timeoutMs);
    });
    try {
      return await Promise.race([known.head(id), late]);
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  };
}

/**
 * An address under /api that no handler claimed. The page fallback used to answer these with the
 * site's 13 KB HTML page and a 404, so a caller's res.json() failed on "<". The routers already
 * answer {"error":"not-found"} with no-store (/api/w/nope, /api/space/nope); this makes every
 * unclaimed /api address, whatever the method, answer the same.
 */
export const isApiPath = (pathname: string) => {
  const p = pathname.toLowerCase(); // Express ignores case: /API/reel reaches the real endpoint, so /API/nope is an API address too
  return p === "/api" || p.startsWith("/api/");
};

export function apiNotFound(res: Response) {
  res.status(404).set("Cache-Control", "no-store").json({ error: "not-found" });
}
