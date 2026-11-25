/*
 * The wedding rite on the server. registerWeddingRoutes(app) is called once
 * from server/_core/index.ts. The routes live in routes.ts; the HTTP
 * contract is in docs/plans/vedic-wedding-rite-contract.md.
 */

import type { Express } from "express";
import { mountWedding, type WeddingHandle, type WeddingOptions } from "./routes";

const HOUR = 60 * 60 * 1000;

export function registerWeddingRoutes(app: Express, opts?: WeddingOptions): WeddingHandle {
  const handle = mountWedding(app, opts);
  // Housekeeping runs hourly in the real server, never in tests.
  if (!opts && !process.env.VITEST && process.env.NODE_ENV !== "test") {
    const t = setInterval(() => {
      handle.sweep().catch(() => console.warn("[Wedding] sweep failed"));
    }, HOUR);
    t.unref();
  }
  return handle;
}

export type { WeddingHandle, WeddingOptions };
