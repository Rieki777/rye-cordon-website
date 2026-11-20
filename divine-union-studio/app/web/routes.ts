// The api role's web routes (M1 1.1): /enter, the drop page's API, and the
// built page itself (web/dist) with its security headers. Off until
// STUDIO_SESSION_SECRET is set. The review room (1.7) adds its routes here.
import { fileURLToPath } from "node:url";
import type { Config } from "../../shared/config.ts";
import type { Deps } from "../context.ts";
import { securityHeaders, type Route, type WebOptions } from "../http.ts";
import { RateLimiter, enterRoute, linkRoute } from "./auth.ts";
import { dropRoutes } from "./drop.ts";
import { reviewRoutes } from "./review.ts";
// M1 1.6b: package
import { packageRoutes } from "./packages.ts";
import { orderSheetRoutes } from "./order-sheet.ts";

/** Where `pnpm web:build` puts the page. */
export const WEB_DIST = fileURLToPath(new URL("../../web/dist/", import.meta.url));
/** The page's own paths: each gets index.html, with everything under it. */
export const SPA_ROUTES = ["/drop", "/review", "/order"] as const;

/** The origins presigned R2 URLs use: the S3 API host, path style and virtual-hosted. */
export function r2Origins(r2: Pick<Config["r2"], "endpoint" | "bucket">): string[] {
  const url = new URL(r2.endpoint);
  return [url.origin, `${url.protocol}//${r2.bucket}.${url.host}`];
}

export type WebDeps = Pick<Deps, "db" | "blobs" | "multipart" | "messenger" | "review" | "pieceRetry" | "uploadProbe"> & { config: Pick<Config, "studio" | "r2" | "defaultLane"> & Partial<Pick<Config, "kayfabe" | "docsDir" | "timezone">> };

/**
 * The routes and the static page for makeHttpServer, or null with the
 * secret unset. partSize, now and staticDir are for tests.
 */
export function webRoutes(
  deps: WebDeps,
  opts: { partSize?: number; now?: () => Date; staticDir?: string | null; limiter?: RateLimiter } = {},
): { routes: Route[]; web: WebOptions } | null {
  const { studio, r2 } = deps.config;
  if (!studio.sessionSecret) return null;
  const auth = { db: deps.db, secret: studio.sessionSecret, publicUrl: studio.publicUrl, ...(opts.now ? { now: opts.now } : {}) };
  const routes = [
    enterRoute(auth, opts.limiter),
    // QA M5: "Copy a link for Safari" from Telegram's in-app browser.
    linkRoute(auth),
    ...dropRoutes({
      db: deps.db,
      blobs: deps.blobs,
      multipart: deps.multipart,
      messenger: deps.messenger,
      // M12: each finished upload probed once (production: ffprobe over a link; tests pass a fake or none).
      ...(deps.uploadProbe ? { probe: deps.uploadProbe } : {}),
      auth,
      config: deps.config,
      ...(opts.partSize ? { partSize: opts.partSize } : {}),
      ...(opts.now ? { now: opts.now } : {}),
    }),
    // M1 1.7: review
    ...reviewRoutes({
      db: deps.db,
      blobs: deps.blobs,
      multipart: deps.multipart,
      auth,
      config: deps.config,
      ...(deps.review ? { review: deps.review } : {}),
      // QA M7: read when Retry is tapped, so wiring it after the routes are built still counts.
      retry: () => deps.pieceRetry,
    }),
    // M1 1.6b: a package's zip on demand
    ...packageRoutes({ db: deps.db, blobs: deps.blobs, auth }),
    // QA M6: the order sheet, G0 on the web.
    ...orderSheetRoutes({ db: deps.db, blobs: deps.blobs, messenger: deps.messenger, auth, config: deps.config }),
  ];
  return {
    routes,
    web: {
      staticDir: opts.staticDir === undefined ? WEB_DIST : opts.staticDir,
      spaRoutes: SPA_ROUTES,
      headers: securityHeaders({ r2Origins: r2Origins(r2), https: studio.publicUrl.startsWith("https://") }),
    },
  };
}
