/*
 * Light limits, kept only in memory, per address (or per wedding for steps).
 * Each bucket allows so many hits in an hour. The numbers come from the
 * contract: 5 new weddings, 60 claims plus offers plus rhymes, 5 sign-in
 * emails, 600 steps per wedding, 20 ground pictures per wedding, 120 open plant library lookups per design, 20 place lookups per design, 30 wild neighbor lookups per design.
 */

import type { Request } from "express";

export type Bucket = "create" | "give" | "image" | "library" | "mail" | "neighbors" | "open" | "photo" | "place" | "report" | "share" | "spaceRead" | "spaceReport" | "steps";

export const DEFAULT_LIMITS: Record<Bucket, number> = {
  create: 5,
  give: 60,
  image: 20,
  library: 120,
  mail: 5,
  neighbors: 30,
  open: 240,
  photo: 30,
  place: 20,
  report: 5,
  share: 10,
  spaceRead: 300,
  spaceReport: 5,
  steps: 600,
};

const HOUR = 60 * 60 * 1000;

export interface Limiter {
  /** count one hit; true when this hit is over the limit */
  over(bucket: Bucket, who: string): boolean;
}

export function createLimiter(max: Partial<Record<Bucket, number>> = {}, now: () => number = Date.now): Limiter {
  const caps = { ...DEFAULT_LIMITS, ...max };
  const hits = new Map<string, number[]>();
  let lastClean = now();
  return {
    over(bucket, who) {
      const t = now();
      if (t - lastClean > HOUR) {
        // forget quiet addresses
        for (const [k, v] of Array.from(hits)) if (!v.length || t - v[v.length - 1] > HOUR) hits.delete(k);
        lastClean = t;
      }
      const k = `${bucket}|${who}`;
      const recent = (hits.get(k) ?? []).filter((x) => t - x < HOUR);
      recent.push(t);
      hits.set(k, recent);
      return recent.length > caps[bucket];
    },
  };
}

/** The address of the caller, the way trail.ts reads it. */
export function addressOf(req: Request): string {
  return (req.headers["x-forwarded-for"] as string | undefined)?.split(",")[0]?.trim() || req.ip || "?";
}
