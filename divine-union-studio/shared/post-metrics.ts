// A post's numbers (upgrades v2 item 9): the post_metrics table, one row per
// post and day they were read (schema.ts has the column notes). The weekly
// digest (stations/08-analytics/) is the only writer; it reads them back for
// the lane's medians and for trends.
//
// A number nobody reported is left out of PostMetrics. It is never zero:
// a missing number is unknown, and every reader treats it so.
import { and, desc, eq, gte, inArray } from "drizzle-orm";
import { z } from "zod";
import type { Conn } from "./db/client.ts";
import { postMetrics } from "./db/schema.ts";

export const PostMetrics = z
  .object({
    /** Views to date. */
    views: z.number().nonnegative(),
    /** Views in the post's first 7 days (from its posting day through day 7). */
    views_7d: z.number().nonnegative(),
    /** Average view duration, in seconds. */
    avg_view_sec: z.number().nonnegative(),
    /** Average percentage of the video viewed (a Short that loops can pass 100). */
    avg_view_pct: z.number().nonnegative(),
    likes: z.number().nonnegative(),
    comments: z.number().nonnegative(),
    shares: z.number().nonnegative(),
    subscribers_gained: z.number(),
    /** Thumbnail impressions and their click-through rate (percent). TODO: the YouTube Reporting API. */
    impressions: z.number().nonnegative(),
    ctr_pct: z.number().nonnegative(),
  })
  .partial();
export type PostMetrics = z.infer<typeof PostMetrics>;
export type MetricKey = keyof PostMetrics;

export const METRIC_SOURCES = ["youtube_analytics", "youtube_data"] as const;
export type MetricSource = (typeof METRIC_SOURCES)[number];

export type PostMetricsRow = typeof postMetrics.$inferSelect;

/** The number if it was reported; undefined (never 0) if not. */
export function known(m: PostMetrics | null | undefined, key: MetricKey): number | undefined {
  const v = m?.[key];
  return typeof v === "number" && Number.isFinite(v) ? v : undefined;
}

/** Only the numbers that are real: NaN, null and undefined are dropped, never turned into 0. */
export function cleanMetrics(raw: Record<string, unknown>): PostMetrics {
  const out: Record<string, number> = {};
  for (const key of Object.keys(PostMetrics.shape) as MetricKey[]) {
    const v = raw[key];
    if (typeof v === "number" && Number.isFinite(v)) out[key] = v;
  }
  return PostMetrics.parse(out);
}

export type MetricsSnapshot = { postId: number; lane: string; platform: string; asOf: string; ageDays: number; metrics: PostMetrics; source: MetricSource };

/** Saves a post's numbers for a day. A second read the same day replaces the first. */
export async function saveSnapshot(conn: Conn, s: MetricsSnapshot): Promise<void> {
  const metrics = cleanMetrics(s.metrics);
  await conn
    .insert(postMetrics)
    .values({ postId: s.postId, lane: s.lane, platform: s.platform, asOf: s.asOf, ageDays: s.ageDays, metrics, source: s.source })
    .onDuplicateKeyUpdate({ set: { ageDays: s.ageDays, metrics, source: s.source, updatedAt: new Date() } });
}

/** Each post's newest numbers, by post id. */
export async function latestSnapshots(conn: Conn, postIds: readonly number[]): Promise<Map<number, PostMetricsRow>> {
  if (postIds.length === 0) return new Map();
  const rows = await conn.select().from(postMetrics).where(inArray(postMetrics.postId, [...postIds])).orderBy(desc(postMetrics.asOf), desc(postMetrics.id));
  const out = new Map<number, PostMetricsRow>();
  for (const r of rows) if (!out.has(r.postId)) out.set(r.postId, r);
  return out;
}

/** A lane's snapshots read on or after a day ("2026-11-01"), newest first: the history trends come from. */
export async function laneSnapshotsSince(conn: Conn, lane: string, sinceDay: string): Promise<PostMetricsRow[]> {
  return conn
    .select()
    .from(postMetrics)
    .where(and(eq(postMetrics.lane, lane), gte(postMetrics.asOf, sinceDay)))
    .orderBy(desc(postMetrics.asOf), desc(postMetrics.id));
}
