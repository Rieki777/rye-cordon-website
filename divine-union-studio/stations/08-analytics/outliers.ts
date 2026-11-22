// Into the learning loop (upgrades v2 item 9): a post whose headline numbers
// sit far from its lane's median becomes one taste note in feedback_events,
// via and by "metrics", for the lessons run to learn from like any other
// note (stations/05-review/learn.ts reads it as numbers, not as Rye's words).
// Nothing here writes lessons; only a lessons run does.
//
// A post is judged once it is JUDGE_AFTER_DAYS old (its first week in, plus
// YouTube Analytics' couple of days of delay), at most once, against the
// lane's other posts of the same format that are past their first week. A
// number is judged only when the post has it and at least MIN_PEERS others
// do: a missing number is never zero, and a thin median judges nothing.
import { and, eq, inArray } from "drizzle-orm";
import type { Conn } from "../../shared/db/client.ts";
import { feedbackEvents } from "../../shared/db/schema.ts";
import { METRICS_SOURCE, recordFeedback, targetRef } from "../../shared/feedback-events.ts";
import type { LaneId } from "../../shared/lanes.ts";
import { known, type MetricKey, type PostMetrics } from "../../shared/post-metrics.ts";
import { PROFILES, resolvePlatform, type PlatformId } from "../../shared/platforms.ts";
import { HEADLINE, metricPhrase, type Format } from "./digest.ts";

/** A clear outlier: at least this many times the median, or at most its inverse. */
export const OUTLIER_RATIO = 1.5;
/** A median needs this many other posts with the number. */
export const MIN_PEERS = 4;
/** First week, plus the Analytics delay. */
export const JUDGE_AFTER_DAYS = 10;

export type Outlier = { key: MetricKey; value: number; median: number; direction: "high" | "low" };

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

/** The post's headline numbers that are clear outliers against its peers' median. */
export function outliersOf(format: Format, metrics: PostMetrics, peers: readonly PostMetrics[]): Outlier[] {
  const out: Outlier[] = [];
  for (const key of HEADLINE[format]) {
    const value = known(metrics, key);
    if (value === undefined) continue;
    const others = peers.flatMap((p) => {
      const v = known(p, key);
      return v === undefined ? [] : [v];
    });
    if (others.length < MIN_PEERS) continue;
    const m = median(others)!;
    if (m <= 0) continue;
    if (value >= m * OUTLIER_RATIO) out.push({ key, value, median: m, direction: "high" });
    else if (value <= m / OUTLIER_RATIO) out.push({ key, value, median: m, direction: "low" });
  }
  return out;
}

export type JudgedPost = { id: number; code: string; platform: string; title: string | null; ageDays: number };

/** The note: what the post was, and each outlier against the median, in plain words. */
export function outlierText(post: JudgedPost, outliers: readonly Outlier[]): string {
  const where = PROFILES[post.platform as PlatformId]?.label ?? post.platform;
  const title = post.title ? ` ("${post.title}")` : "";
  const parts = outliers.map((o) => `${metricPhrase(o.key, o.value)}, ${o.direction === "high" ? "well above" : "well below"} the lane's median of ${metricPhrase(o.key, o.median)}`);
  return `The numbers on piece ${post.code} on ${where}${title}, at ${post.ageDays} days: ${parts.join("; ")}.`;
}

/** Posts that already have a note from the numbers. */
export async function judgedPostIds(conn: Conn, postIds: readonly number[]): Promise<Set<number>> {
  if (postIds.length === 0) return new Set();
  const rows = await conn
    .select({ target: feedbackEvents.target })
    .from(feedbackEvents)
    .where(and(eq(feedbackEvents.via, METRICS_SOURCE), inArray(feedbackEvents.target, postIds.map((id) => targetRef("post", String(id))))));
  return new Set(rows.map((r) => Number(r.target!.slice("post:".length))));
}

/** One taste note for the lessons run. Returns its id. */
export async function recordOutliers(conn: Conn, lane: LaneId, post: JudgedPost, outliers: readonly Outlier[], now = new Date()): Promise<number> {
  const text = outlierText(post, outliers);
  const e = await recordFeedback(
    conn,
    {
      lane,
      text,
      summary: text,
      kind: "taste",
      via: METRICS_SOURCE,
      by: METRICS_SOURCE,
      platform: resolvePlatform(post.platform),
      target: targetRef("post", String(post.id)),
    },
    now,
  );
  return e.id;
}
