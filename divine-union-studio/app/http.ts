// The small HTTP server every role runs, on Node's own http. Every role serves
// /health; the api also serves the drop page and its API (M1 1.1, app/web/),
// and later /review and /mcp, as routes.
//
// Routes match on method and path: an exact path, `:name` segments
// (/api/orders/:id), or a prefix ending in `/*`. HEAD answers as GET, with no
// body. With a static folder (web/dist), other GETs are files from it, and
// the single-page app's paths (/drop, /review, /order and anything under
// them) get its index.html. Every answer carries the security headers.
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import type { Role } from "../shared/jobs.ts";

export type RouteCtx = {
  /** The `:name` segments of the path, decoded. For a prefix route, `*` is the rest. */
  params: Record<string, string>;
  query: URLSearchParams;
  path: string;
};

export type Route = {
  method: "GET" | "POST" | "PUT" | "DELETE";
  /** "/health", "/api/orders/:id", or "/assets/*". */
  path: string;
  handle(req: IncomingMessage, res: ServerResponse, ctx: RouteCtx): void | Promise<void>;
};

/** An answer other than 200, with a code the page can act on. Thrown from a handler; the server sends it. */
export class HttpError extends Error {
  readonly status: number;
  readonly code: string;
  readonly detail: Record<string, unknown> | undefined;

  constructor(status: number, code: string, message: string, detail?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.code = code;
    this.detail = detail;
  }
}

export type HealthDeps = {
  role: Role;
  /** The git commit Railway built (RAILWAY_GIT_COMMIT_SHA), or null. */
  sha: string | null;
  /** Resolves if the database answers (SELECT 1). */
  pingDb: () => Promise<unknown>;
  /** A database slower than this counts as down. */
  dbTimeoutMs?: number;
  /** How long one database check answers every probe. */
  cacheMs?: number;
  now?: () => number;
};

export type WebOptions = {
  /** The built page (web/dist). Null or unset: no static files. */
  staticDir?: string | null;
  /** Paths that get the page's index.html, with everything under them. */
  spaRoutes?: readonly string[];
  /** Headers on every answer (securityHeaders()). */
  headers?: Readonly<Record<string, string>>;
  /** H8: an answer that became a 500, with the route's pattern ("/api/orders/:id"), never the real path or query. */
  onError?: (err: unknown, route: string) => void;
};

/** The database check, run at most once per cacheMs however often /health is asked. */
function dbCheck(deps: HealthDeps): () => Promise<boolean> {
  const { cacheMs = 5000, dbTimeoutMs = 3000, now = Date.now } = deps;
  let last: { up: boolean; at: number } | null = null;
  let running: Promise<boolean> | null = null;
  return () => {
    if (last && now() - last.at < cacheMs) return Promise.resolve(last.up);
    running ??= Promise.race([
      deps.pingDb().then(
        () => true,
        () => false,
      ),
      sleep(dbTimeoutMs, false, { ref: false }),
    ]).then((up) => {
      last = { up, at: now() };
      running = null;
      return up;
    });
    return running;
  };
}

/** A JSON answer, never cached. HEAD gets the headers only. */
export function sendJson(res: ServerResponse, status: number, body: unknown, head = false, extra: Record<string, string> = {}): void {
  const text = JSON.stringify(body);
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extra });
  res.end(head ? undefined : text);
}

/** JSON bodies stop here (413). */
export const MAX_JSON_BYTES = 1024 * 1024;

/** The request body as text, refused past max bytes. */
export async function readBody(req: IncomingMessage, max = MAX_JSON_BYTES): Promise<string> {
  const declared = Number(req.headers["content-length"] ?? 0);
  if (declared > max) throw new HttpError(413, "too_big", `The body is over ${max} bytes`);
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string);
    size += buf.length;
    if (size > max) throw new HttpError(413, "too_big", `The body is over ${max} bytes`);
    chunks.push(buf);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/** The request body as JSON: an empty body is {}. */
export async function readJson(req: IncomingMessage, max = MAX_JSON_BYTES): Promise<Record<string, unknown>> {
  const text = await readBody(req, max);
  if (!text.trim()) return {};
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new HttpError(400, "bad_json", "The body isn't JSON");
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new HttpError(400, "bad_json", "The body must be a JSON object");
  return value as Record<string, unknown>;
}

/** The request's cookies, by name. */
export function parseCookies(req: IncomingMessage): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (req.headers.cookie ?? "").split(";")) {
    const at = part.indexOf("=");
    if (at < 1) continue;
    const name = part.slice(0, at).trim();
    const raw = part.slice(at + 1).trim();
    try {
      out[name] = decodeURIComponent(raw);
    } catch {
      out[name] = raw;
    }
  }
  return out;
}

/**
 * The headers every answer carries. The page loads only its own files; media,
 * images and uploads may also reach R2's S3 API host (presigned URLs work
 * only there). No framing, no referrer (a login link's token never leaks),
 * the microphone for the voice brief only.
 */
export function securityHeaders(opts: { r2Origins: readonly string[]; https: boolean }): Record<string, string> {
  const r2 = opts.r2Origins.join(" ");
  const csp = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "font-src 'self'",
    `img-src 'self' blob: data: ${r2}`,
    `media-src 'self' blob: ${r2}`,
    `connect-src 'self' ${r2}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
  return {
    "content-security-policy": csp,
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    "x-frame-options": "DENY",
    "permissions-policy": "microphone=(self), camera=(), geolocation=()",
    "cross-origin-opener-policy": "same-origin",
    ...(opts.https ? { "strict-transport-security": "max-age=31536000" } : {}),
  };
}

type Matcher = { route: Route; match(segments: string[]): Record<string, string> | null };

function decode(segment: string): string | null {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}

function matcherOf(route: Route): Matcher {
  const prefix = route.path.endsWith("/*");
  const pattern = (prefix ? route.path.slice(0, -2) : route.path).split("/").filter(Boolean);
  return {
    route,
    match(segments) {
      if (prefix ? segments.length < pattern.length : segments.length !== pattern.length) return null;
      const params: Record<string, string> = {};
      for (let i = 0; i < pattern.length; i++) {
        const want = pattern[i]!;
        const got = segments[i]!;
        if (want.startsWith(":")) {
          const value = decode(got);
          if (value === null || value === "") return null;
          params[want.slice(1)] = value;
        } else if (want !== got) return null;
      }
      if (prefix) params["*"] = segments.slice(pattern.length).join("/");
      return params;
    },
  };
}

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".txt": "text/plain; charset=utf-8",
  ".map": "application/json; charset=utf-8",
};

/** A file under root for this URL path, or null. Never leaves root. */
async function fileUnder(root: string, urlPath: string): Promise<string | null> {
  const rel = decode(urlPath);
  if (rel === null || rel.includes("\0") || rel.split(/[\\/]/).includes("..")) return null;
  const full = path.resolve(root, `.${rel}`);
  if (full !== root && !full.startsWith(root + path.sep)) return null;
  try {
    return (await stat(full)).isFile() ? full : null;
  } catch {
    return null;
  }
}

function sendFile(res: ServerResponse, file: string, head: boolean, cache: string): void {
  res.writeHead(200, { "content-type": TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream", "cache-control": cache });
  if (head) return void res.end();
  createReadStream(file)
    .on("error", () => res.destroy())
    .pipe(res);
}

/** The server, not yet listening. */
export function makeHttpServer(deps: HealthDeps, routes: readonly Route[] = [], web: WebOptions = {}): Server {
  const dbUp = dbCheck(deps);
  const healthRoute: Route = {
    method: "GET",
    path: "/health",
    handle: async (req, res) => {
      // LOW: only up or down goes out publicly; the role and the sha are on /version and /status.
      const up = await dbUp();
      sendJson(res, up ? 200 : 503, { ok: up }, req.method === "HEAD");
    },
  };
  // LOW: the build, for the deploy watcher: the sha alone, never the role or the setup. No database check.
  const versionRoute: Route = {
    method: "GET",
    path: "/version",
    handle: (req, res) => sendJson(res, 200, { sha: deps.sha }, req.method === "HEAD"),
  };
  const matchers = [healthRoute, versionRoute, ...routes].map(matcherOf);
  const root = web.staticDir ? path.resolve(web.staticDir) : null;
  const spa = web.spaRoutes ?? [];
  const isSpa = (p: string) => spa.some((r) => p === r || p.startsWith(`${r}/`));

  const fallback = async (req: IncomingMessage, res: ServerResponse, urlPath: string, head: boolean): Promise<void> => {
    if (root && (req.method === "GET" || req.method === "HEAD")) {
      if (isSpa(urlPath)) {
        const index = await fileUnder(root, "/index.html");
        if (index) return sendFile(res, index, head, "no-cache");
        return sendJson(res, 503, { ok: false, error: "the web app isn't built: run pnpm web:build" }, head);
      }
      const file = urlPath === "/" ? null : await fileUnder(root, urlPath);
      if (file) return sendFile(res, file, head, urlPath.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache");
    }
    sendJson(res, 404, { ok: false, error: "not found" }, head);
  };

  return createServer((req, res) => {
    for (const [name, value] of Object.entries(web.headers ?? {})) res.setHeader(name, value);
    const url = new URL(req.url ?? "/", "http://localhost");
    const urlPath = url.pathname;
    const head = req.method === "HEAD";
    const method = head ? "GET" : req.method;
    const segments = urlPath.split("/").filter(Boolean);
    const onPath = matchers.flatMap((m) => {
      const params = m.match(segments);
      return params ? [{ route: m.route, params }] : [];
    });
    const hit = onPath.find((m) => m.route.method === method);
    const run = async (): Promise<void> => {
      if (hit) return hit.route.handle(req, res, { params: hit.params, query: url.searchParams, path: urlPath });
      if (onPath.length) return sendJson(res, 405, { ok: false, error: "method not allowed" }, head);
      return fallback(req, res, urlPath, head);
    };
    run().catch((err: unknown) => {
      if (err instanceof HttpError) {
        if (res.headersSent) return void res.end();
        // A body cut off part way (413) leaves bytes unread: close rather than read them.
        const close: Record<string, string> = err.status === 413 ? { connection: "close" } : {};
        sendJson(res, err.status, { ok: false, error: err.message, code: err.code, ...err.detail }, head, close);
        return;
      }
      console.error(`HTTP ${req.method} ${urlPath} failed:`, err);
      try {
        web.onError?.(err, `${req.method} ${hit ? hit.route.path : "(static)"}`);
      } catch {
        // Reporting never breaks the answer.
      }
      if (!res.headersSent) sendJson(res, 500, { ok: false, error: "internal error" }, head);
      else res.end();
    });
  });
}

/**
 * Listens on port (0 picks a free one, for tests) and resolves with the
 * address: every interface, unless host names one (a dev server binds to 127.0.0.1).
 */
export function listen(server: Server, port: number, host?: string): Promise<AddressInfo | string | null> {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    const ready = () => {
      server.off("error", reject);
      resolve(server.address());
    };
    if (host === undefined) server.listen(port, ready);
    else server.listen(port, host, ready);
  });
}

/** Stops taking connections and drops idle keep-alive ones, so shutdown isn't held up. */
export function closeHttpServer(server: Server): Promise<void> {
  return new Promise((resolve) => {
    server.close(() => resolve());
    server.closeIdleConnections();
  });
}
