// Read queries shared by the stations. Writes to status live in status.ts.
import { and, asc, desc, eq, gte, or } from "drizzle-orm";
import { Brief } from "./contract.ts";
import { laneOf } from "./lanes.ts";
import type { Conn, Db } from "./db/client.ts";
import { briefs, clips, uploads } from "./db/schema.ts";

export type UploadRow = typeof uploads.$inferSelect;
export type ClipRow = typeof clips.$inferSelect;

export async function getUpload(db: Conn, sourceId: string): Promise<UploadRow> {
  const [row] = await db.select().from(uploads).where(eq(uploads.sourceId, sourceId));
  if (!row) throw new Error(`No upload ${sourceId}`);
  return row;
}

export async function findUploadBySeq(db: Db, seq: number): Promise<UploadRow | null> {
  const [row] = await db.select().from(uploads).where(eq(uploads.seq, seq));
  return row ?? null;
}

export async function findUploadByAck(db: Db, messageId: number): Promise<UploadRow | null> {
  const [row] = await db.select().from(uploads).where(eq(uploads.ackMessageId, messageId));
  return row ?? null;
}

export async function findDuplicate(
  db: Db,
  origin: "telegram" | "drive",
  originRef: string,
  contentHash: string | null,
): Promise<UploadRow | null> {
  const sameRef = and(eq(uploads.origin, origin), eq(uploads.originRef, originRef));
  const [row] = await db
    .select()
    .from(uploads)
    .where(contentHash ? or(sameRef, eq(uploads.contentHash, contentHash)) : sameRef)
    .limit(1);
  return row ?? null;
}

export async function latestMediaSince(db: Db, since: Date): Promise<UploadRow | null> {
  const [row] = await db
    .select()
    .from(uploads)
    .where(and(eq(uploads.kind, "media"), gte(uploads.createdAt, since)))
    .orderBy(desc(uploads.createdAt))
    .limit(1);
  return row ?? null;
}

export async function recentUploads(db: Db, limit: number): Promise<UploadRow[]> {
  return db.select().from(uploads).orderBy(desc(uploads.createdAt)).limit(limit);
}

export async function getClip(db: Conn, clipId: string): Promise<ClipRow> {
  const [row] = await db.select().from(clips).where(eq(clips.clipId, clipId));
  if (!row) throw new Error(`No clip ${clipId}`);
  return row;
}

export async function clipsOf(db: Db, sourceId: string): Promise<ClipRow[]> {
  return db.select().from(clips).where(eq(clips.sourceId, sourceId)).orderBy(asc(clips.n));
}

export async function findClipByRedoPrompt(db: Db, messageId: number): Promise<ClipRow | null> {
  const [row] = await db.select().from(clips).where(eq(clips.redoPromptMessageId, messageId));
  return row ?? null;
}

/** The clip whose review card is this message. */
export async function findClipByCard(db: Db, messageId: number): Promise<ClipRow | null> {
  const [row] = await db.select().from(clips).where(eq(clips.cardMessageId, messageId));
  return row ?? null;
}

/**
 * Validates on read, as the contract requires. The row's lane and series win
 * over the JSON's: pre-lanes code running during a deploy overlap rewrites
 * the JSON without them and leaves the columns alone.
 */
export async function getBrief(db: Conn, sourceId: string): Promise<Brief> {
  const [row] = await db
    .select({ brief: briefs.brief, lane: briefs.lane, series: briefs.series })
    .from(briefs)
    .where(eq(briefs.sourceId, sourceId));
  if (!row) throw new Error(`No brief for ${sourceId}`);
  const brief = Brief.parse(row.brief);
  return { ...brief, lane: laneOf(row.lane).id, series: row.series };
}
