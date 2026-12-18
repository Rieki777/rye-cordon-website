// The monthly digest (WP 0.7): one JSON file per month that the scheduled
// Evolve review reads (docs/plans/2026-11-17-the-studio.md section 10.4).
// pnpm evolve:digest [YYYY-MM] writes docs/evolve/inputs/YYYY-MM.json. It
// reads inside a read-only transaction and never migrates, so it is safe to
// point at the production database from Rye's machine.
//
// A month is a calendar month in the Studio's time zone, as the ledger counts it.
import { and, asc, count, eq, gte, lt } from "drizzle-orm";
import type { MySqlColumn } from "drizzle-orm/mysql-core";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { backlogSince } from "./backlog.ts";
import type { Db, Tx } from "./db/client.ts";
import { feedback, feedbackEvents, lessonOps, lessons } from "./db/schema.ts";
import { monthBreakdown, monthOf, type Month } from "./ledger.ts";
import { stageMetricsFor } from "./metrics.ts";

/** A note's text in the digest is cut to this many characters. */
export const TEXT_CHARS = 400;

const trimmed = (text: string): string => (text.length > TEXT_CHARS ? `${text.slice(0, TEXT_CHARS)}…` : text);

const Iso = z.string().datetime();
const Usd = z.number();

export const Digest = z.object({
  version: z.literal(1),
  month: z.string().regex(/^\d{4}-\d{2}$/),
  timeZone: z.string(),
  range: z.object({ from: Iso, to: Iso }),
  generatedAt: Iso,
  feedbackEvents: z.array(
    z.object({
      id: z.number().int(),
      lane: z.string(),
      platform: z.string().nullable(),
      stage: z.string().nullable(),
      kind: z.enum(["taste", "process", "bug", "unsorted"]),
      target: z.string().nullable(),
      text: z.string(),
      summary: z.string().nullable(),
      reviewId: z.number().int().nullable(),
      via: z.string(),
      at: Iso,
    }),
  ),
  /** Rye's verdicts on cards, counted per lane. */
  reviews: z.array(z.object({ lane: z.string(), verdict: z.string(), count: z.number().int() })),
  lessonChanges: z.array(
    z.object({
      lessonId: z.number().int(),
      lane: z.string(),
      op: z.string(),
      by: z.string(),
      /** The text an add or edit wrote. */
      text: z.string().nullable(),
      /** The lesson's text now. */
      lessonText: z.string().nullable(),
      reviewIds: z.array(z.number().int()),
      eventIds: z.array(z.number().int()),
      at: Iso,
    }),
  ),
  stageMetrics: z.array(
    z.object({
      lane: z.string(),
      stage: z.string(),
      decisions: z.number().int(),
      pieces: z.number().int(),
      firstPassApproved: z.number().int(),
      approved: z.number().int(),
      redos: z.number().int(),
      killed: z.number().int(),
      firstPassApproveRate: z.number().nullable(),
      redoRate: z.number().nullable(),
      medianDecisionSec: z.number().nullable(),
      meanDecisionSec: z.number().nullable(),
    }),
  ),
  ledger: z.object({
    totalUsd: Usd,
    byLane: z.record(z.string(), Usd),
    byProvider: z.record(z.string(), Usd),
    byLaneAndProvider: z.array(z.object({ lane: z.string(), provider: z.string(), usd: Usd })),
  }),
  /** Open and planned items, and any that changed this month. */
  backlog: z.array(
    z.object({
      id: z.number().int(),
      lane: z.string(),
      kind: z.string(),
      summary: z.string(),
      status: z.string(),
      eventId: z.number().int(),
      createdAt: Iso,
      updatedAt: Iso,
    }),
  ),
});
export type Digest = z.infer<typeof Digest>;

/** "2026-11" as a Month in timeZone; without one, the month before the one `now` falls in. */
export function monthArg(arg: string | undefined, timeZone: string, now = new Date()): Month {
  if (arg === undefined || arg === "") {
    const current = monthOf(now, timeZone);
    return monthOf(new Date(current.start.getTime() - 24 * 60 * 60_000), timeZone);
  }
  const m = /^(\d{4})-(\d{2})$/.exec(arg);
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) throw new Error(`The month must be YYYY-MM, not "${arg}"`);
  return monthOf(new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, 15, 12)), timeZone);
}

/** Where a month's digest goes: docs/evolve/inputs/YYYY-MM.json. */
export const digestPath = (docsDir: string, month: string): string => path.join(docsDir, "evolve", "inputs", `${month}.json`);

/** Runs fn in a read-only transaction, on one consistent snapshot: any write inside it is refused. */
export function readOnly<T>(db: Db, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(fn, { accessMode: "read only", isolationLevel: "repeatable read" });
}

const round6 = (n: number): number => Math.round(n * 1e6) / 1e6;

export type DigestOptions = { month?: string; timeZone: string; now?: Date };

/** The month's digest, read in one read-only transaction. */
export async function buildDigest(db: Db, opts: DigestOptions): Promise<Digest> {
  const now = opts.now ?? new Date();
  const month = monthArg(opts.month, opts.timeZone, now);
  const inMonth = (col: MySqlColumn) => and(gte(col, month.start), lt(col, month.end));
  return readOnly(db, async (tx) => {
    const events = await tx.select().from(feedbackEvents).where(inMonth(feedbackEvents.createdAt)).orderBy(asc(feedbackEvents.id));
    const reviews = await tx
      .select({ lane: feedback.lane, verdict: feedback.verdict, count: count() })
      .from(feedback)
      .where(inMonth(feedback.createdAt))
      .groupBy(feedback.lane, feedback.verdict)
      .orderBy(asc(feedback.lane), asc(feedback.verdict));
    const ops = await tx
      .select({ op: lessonOps, lessonText: lessons.text })
      .from(lessonOps)
      .leftJoin(lessons, eq(lessons.id, lessonOps.lessonId))
      .where(inMonth(lessonOps.createdAt))
      .orderBy(asc(lessonOps.id));
    const stages = await stageMetricsFor(tx, { from: month.start, to: month.end });
    const { spend, byLaneAndProvider } = await monthBreakdown(tx, month);
    const items = await backlogSince(tx, month.start);
    return {
      version: 1 as const,
      month: month.key,
      timeZone: opts.timeZone,
      range: { from: month.start.toISOString(), to: month.end.toISOString() },
      generatedAt: now.toISOString(),
      feedbackEvents: events.map((e) => ({
        id: e.id,
        lane: e.lane,
        platform: e.platform,
        stage: e.stage,
        kind: e.kind,
        target: e.target,
        text: trimmed(e.text),
        summary: e.summary,
        reviewId: e.reviewId,
        via: e.via,
        at: e.createdAt.toISOString(),
      })),
      reviews: reviews.map((r) => ({ lane: r.lane, verdict: r.verdict, count: Number(r.count) })),
      lessonChanges: ops.map(({ op, lessonText }) => ({
        lessonId: op.lessonId,
        lane: op.lane,
        op: op.op,
        by: op.by,
        text: op.text,
        lessonText,
        reviewIds: op.reviewIds,
        eventIds: op.eventIds,
        at: op.createdAt.toISOString(),
      })),
      stageMetrics: stages,
      ledger: {
        totalUsd: round6(spend.totalUsd),
        byLane: Object.fromEntries(
          Object.entries(spend.lanes)
            .map(([lane, v]) => [lane, round6(v.budgetedUsd + v.runningUsd)] as const)
            .filter(([, usd]) => usd !== 0),
        ),
        byProvider: Object.fromEntries(Object.entries(spend.providers).map(([p, usd]) => [p, round6(usd)])),
        byLaneAndProvider: byLaneAndProvider.map((x) => ({ ...x, usd: round6(x.usd) })),
      },
      backlog: items.map((b) => ({
        id: b.id,
        lane: b.lane,
        kind: b.kind,
        summary: b.summary,
        status: b.status,
        eventId: b.eventId,
        createdAt: b.createdAt.toISOString(),
        updatedAt: b.updatedAt.toISOString(),
      })),
    };
  });
}

/** Builds the month's digest, checks its shape, and writes it under docsDir. Returns the file's path. */
export async function writeDigest(db: Db, opts: DigestOptions & { docsDir: string }): Promise<string> {
  const digest = Digest.parse(await buildDigest(db, opts));
  const file = digestPath(opts.docsDir, digest.month);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(digest, null, 2)}\n`);
  return file;
}
