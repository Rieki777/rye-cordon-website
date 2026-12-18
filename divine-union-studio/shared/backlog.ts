// The build list: every process and bug note Rye makes, one item per note
// (WP 0.7). The sorter and /feedback's "bug:" and "process:" file them;
// /backlog lists them and moves them along. The monthly Evolve review reads
// them from the digest. Nothing here changes the live Studio by itself.
import { and, asc, eq, inArray, or, gte } from "drizzle-orm";
import type { Conn, Db } from "./db/client.ts";
import { backlog, BACKLOG_STATUSES } from "./db/schema.ts";
import { SUMMARY_CHARS, type FeedbackEvent } from "./feedback-events.ts";
import type { LaneId } from "./lanes.ts";

export type BacklogItem = typeof backlog.$inferSelect;
export type BacklogStatus = (typeof BACKLOG_STATUSES)[number];

/** What /backlog lists. */
export const OPEN_STATUSES: readonly BacklogStatus[] = ["open", "planned"];

/** A process or bug note becomes one backlog item. A note already filed keeps its item. Null for a taste note. */
export async function fileBacklog(conn: Conn, e: FeedbackEvent, now = new Date()): Promise<BacklogItem | null> {
  if (e.kind !== "process" && e.kind !== "bug") return null;
  const [have] = await conn.select().from(backlog).where(eq(backlog.eventId, e.id));
  if (have) return have;
  const row = {
    lane: e.lane,
    kind: e.kind,
    eventId: e.id,
    summary: (e.summary ?? e.text).slice(0, SUMMARY_CHARS),
    status: "open" as const,
    createdAt: now,
    updatedAt: now,
  };
  // The unique key on event_id stops a second item if two sorters race.
  await conn.insert(backlog).values(row).onDuplicateKeyUpdate({ set: { eventId: e.id } });
  const [saved] = await conn.select().from(backlog).where(eq(backlog.eventId, e.id));
  return saved ?? null;
}

/** Open and planned items, oldest first; one lane's, or every lane's. */
export async function openBacklog(db: Db, lane: LaneId | null = null): Promise<BacklogItem[]> {
  return db
    .select()
    .from(backlog)
    .where(and(inArray(backlog.status, [...OPEN_STATUSES]), lane ? eq(backlog.lane, lane) : undefined))
    .orderBy(asc(backlog.id));
}

/** For the digest: what is still open or planned, and anything that changed since `since`. */
export async function backlogSince(conn: Conn, since: Date): Promise<BacklogItem[]> {
  return conn
    .select()
    .from(backlog)
    .where(or(inArray(backlog.status, [...OPEN_STATUSES]), gte(backlog.updatedAt, since)))
    .orderBy(asc(backlog.id));
}

/** Moves one item. False if there is no such item. */
export async function setBacklogStatus(db: Db, id: number, status: BacklogStatus): Promise<BacklogItem | null> {
  await db.update(backlog).set({ status }).where(eq(backlog.id, id));
  const [row] = await db.select().from(backlog).where(eq(backlog.id, id));
  return row ?? null;
}

export const isBacklogStatus = (s: string): s is BacklogStatus => (BACKLOG_STATUSES as readonly string[]).includes(s);
