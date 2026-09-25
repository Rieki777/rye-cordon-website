// Leases let one worker own a row while it runs a stage. A crash just lets
// the lease expire, and the next tick picks the row up again.
import { and, asc, desc, eq, isNotNull, isNull, lt, or } from "drizzle-orm";
import { ulid } from "ulid";
import type { Db } from "./db/client.ts";
import { clips, uploads } from "./db/schema.ts";
import type { UploadStatus } from "./status.ts";

export async function claimUpload(db: Db, status: UploadStatus, leaseMs: number, now = new Date()): Promise<string | null> {
  const token = ulid();
  await db
    .update(uploads)
    .set({ leaseUntil: new Date(now.getTime() + leaseMs), leaseToken: token })
    .where(and(eq(uploads.status, status), or(isNull(uploads.leaseUntil), lt(uploads.leaseUntil, now))))
    .orderBy(desc(uploads.rush), asc(uploads.createdAt))
    .limit(1);
  const [row] = await db.select({ sourceId: uploads.sourceId }).from(uploads).where(eq(uploads.leaseToken, token));
  return row?.sourceId ?? null;
}

/** Pushes a claimed upload back without changing its status, for work that should wait. */
export async function deferUpload(db: Db, sourceId: string, forMs: number, now = new Date()): Promise<void> {
  await db
    .update(uploads)
    .set({ leaseUntil: new Date(now.getTime() + forMs), leaseToken: null })
    .where(eq(uploads.sourceId, sourceId));
}

/** Hands a claimed upload back at once, for a process that is shutting down. */
export async function releaseUpload(db: Db, sourceId: string): Promise<void> {
  await db.update(uploads).set({ leaseUntil: null, leaseToken: null }).where(eq(uploads.sourceId, sourceId));
}

/** The same, for a clip waiting on a Redo run. */
export async function releaseClip(db: Db, clipId: string): Promise<void> {
  await db.update(clips).set({ leaseUntil: null, leaseToken: null }).where(eq(clips.clipId, clipId));
}

export async function claimRedoClip(db: Db, leaseMs: number, now = new Date()): Promise<string | null> {
  const token = ulid();
  await db
    .update(clips)
    .set({ leaseUntil: new Date(now.getTime() + leaseMs), leaseToken: token })
    .where(
      and(
        eq(clips.state, "redo"),
        isNotNull(clips.redoNote),
        or(isNull(clips.leaseUntil), lt(clips.leaseUntil, now)),
      ),
    )
    .orderBy(asc(clips.updatedAt))
    .limit(1);
  const [row] = await db.select({ clipId: clips.clipId }).from(clips).where(eq(clips.leaseToken, token));
  return row?.clipId ?? null;
}
