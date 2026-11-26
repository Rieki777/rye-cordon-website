/*
 * Small HTTP policies for the Express app: security headers, the www to apex
 * redirect, static cache lifetimes, and the real 404 for unknown pages.
 * Pure helpers are exported on their own so they can be unit tested.
 */

import type { NextFunction, Request, Response } from "express";
import { KNOWN_ROUTES, isWeddingPage, type MetaLookups } from "../../shared/pageMeta";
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
 * page loads (images, styles, fonts, YouTube frames) is left as it was.
 */
export function pagePolicy(html: string): string {
  // browsers read CRLF as LF before they hash an inline script, so hash what they see
  const sha = (code: string) => `'sha256-${createHash("sha256").update(code.replace(/\r\n?/g, "\n"), "utf8").digest("base64")}'`;
  const inline = Array.from(html.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g))
    .filter((m) => !/type="application\/ld\+json"/.test(m[0]))
    .map((m) => sha(m[1]));
  const handlers = Array.from(html.matchAll(/\son[a-z]+="([^"]*)"/g)).map((m) => sha(m[1].replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&")));
  const script = ["'self'", ...Array.from(new Set(inline)), ...(handlers.length ? ["'unsafe-hashes'", ...Array.from(new Set(handlers))] : [])].join(" ");
  return `script-src ${script}; object-src 'none'; base-uri 'self'; frame-ancestors 'self'`;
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
    .replace(/<\/title>/, `</title>
    <meta name="robots" content="noindex, nofollow, noarchive" />
    <meta name="referrer" content="no-referrer" />`);
}

export { isWeddingPage };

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

/** Cache-Control for a file served from the built client folder. */
/** Types the static server's mime table doesn't know (it sends AVIF as octet-stream). */
export function staticContentType(filePath: string): string | undefined {
  if (/\.avif$/i.test(filePath)) return "image/avif";
  if (/\.webmanifest$/i.test(filePath)) return "application/manifest+json";
  return undefined;
}

export function staticCacheControl(filePath: string): string {
  const p = filePath.replace(/\\/g, "/");
  if (/\.html?$/i.test(p)) return "no-cache";
  // Vite fingerprints everything under /assets, so it never changes in place.
  if (/\/assets\//.test(p)) return "public, max-age=31536000, immutable";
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
