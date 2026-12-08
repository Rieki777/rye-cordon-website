// The bridge from station rows to jobs. uploads.status and clips.state say
// where work is; these schedulers make sure each row waiting for a stage has
// one live job for it. They run before every claim, so a fixture, an old row,
// or a status set by /retry or a late note all get picked up the same way,
// and at the first boot after the jobs table lands every in-flight upload
// gets its job with no backfill.
//
// The row leases (lease_until, lease_token) are kept only for the deploy that
// introduces the jobs table, when a pre-0.2 process may still be claiming by
// them: a scheduler skips a row an old process holds, and a running job holds
// its row so an old process can't start it too. The row's token is the job's
// lease token, not its id, so a worker that lost the job's lease can't hold
// the row either. Once no pre-0.2 process can be alive, they can go.
import { and, asc, desc, eq, exists, isNotNull, isNull, lt, ne, notExists, or } from "drizzle-orm";
import type { Db } from "./db/client.ts";
import { clips, jobs, orderFiles, sourceMedia, uploads } from "./db/schema.ts";
import { ensureJob, holdsSubject, type JobKind } from "./jobs.ts";
import type { UploadStatus } from "./status.ts";

/** At most this many rows get a job per pass; the rest get theirs on the next one. */
const BATCH = 50;

/**
 * M1 1.1: drop. An upload that came with an order (the drop page) is
 * transcribed as any other, but the v2 story brain and cut never take it:
 * the order planner (1.2) does.
 */
const NOT_FOR_ORDERS: ReadonlySet<JobKind> = new Set<JobKind>(["story_brain", "cut"]);

// A dead job Rye hasn't heard about still counts: its row may still look
// like it is waiting, because failing it is part of the dead job's handling.
const liveJob = (kind: JobKind, subject: typeof uploads.sourceId | typeof clips.clipId) =>
  and(eq(jobs.kind, kind), eq(jobs.subject, subject), holdsSubject());

/**
 * Gives each upload waiting in `status` a `kind` job in the upload's lane,
 * rushed ones at priority 1, oldest first. Returns how many jobs it added.
 */
export async function scheduleUploadJobs(
  db: Db,
  stage: { kind: JobKind; status: UploadStatus; maxAttempts: number },
  now = new Date(),
): Promise<number> {
  const rows = await db
    .select({ sourceId: uploads.sourceId, rush: uploads.rush, lane: uploads.lane })
    .from(uploads)
    .where(
      and(
        eq(uploads.status, stage.status),
        NOT_FOR_ORDERS.has(stage.kind) ? isNull(uploads.orderId) : undefined,
        // M1 1.3: an order's source video is transcribed from its 48 kHz FLAC, so it waits for normalize.
        // Everything else (Telegram uploads, an order's voice brief) goes at once, as before.
        stage.kind === "transcribe"
          ? or(
              // G6: a bot order's video Rye sent to quick clips instead (its file aborted) is transcribed as before.
              notExists(db.select({ id: orderFiles.id }).from(orderFiles).where(and(eq(orderFiles.sourceId, uploads.sourceId), eq(orderFiles.role, "source"), ne(orderFiles.status, "aborted")))),
              exists(db.select({ id: sourceMedia.sourceId }).from(sourceMedia).where(and(eq(sourceMedia.sourceId, uploads.sourceId), isNotNull(sourceMedia.audioKey)))),
            )
          : undefined,
        or(isNull(uploads.leaseUntil), lt(uploads.leaseUntil, now)),
        notExists(db.select({ id: jobs.id }).from(jobs).where(liveJob(stage.kind, uploads.sourceId))),
      ),
    )
    .orderBy(desc(uploads.rush), asc(uploads.createdAt))
    .limit(BATCH);
  let added = 0;
  for (const row of rows) {
    const { created } = await ensureJob(
      db,
      { kind: stage.kind, subject: row.sourceId, laneId: row.lane, priority: row.rush ? 1 : 0, maxAttempts: stage.maxAttempts },
      {},
      now,
    );
    if (created) added++;
  }
  return added;
}

/** Gives each clip waiting for a Redo, with its note in, a redo job in its upload's lane. Returns how many it added. */
export async function scheduleRedoJobs(db: Db, opts: { maxAttempts: number }, now = new Date()): Promise<number> {
  const rows = await db
    .select({ clipId: clips.clipId, lane: uploads.lane })
    .from(clips)
    .leftJoin(uploads, eq(uploads.sourceId, clips.sourceId))
    .where(
      and(
        eq(clips.state, "redo"),
        isNotNull(clips.redoNote),
        or(isNull(clips.leaseUntil), lt(clips.leaseUntil, now)),
        notExists(db.select({ id: jobs.id }).from(jobs).where(liveJob("redo", clips.clipId))),
      ),
    )
    .orderBy(asc(clips.updatedAt))
    .limit(BATCH);
  let added = 0;
  for (const row of rows) {
    const job = { kind: "redo" as const, subject: row.clipId, laneId: row.lane, maxAttempts: opts.maxAttempts };
    if ((await ensureJob(db, job, {}, now)).created) added++;
  }
  return added;
}

/** held: this job has the row. busy: someone else does. moved: the row is no longer waiting for this stage. */
export type Hold = "held" | "busy" | "moved";

const affected = (res: unknown): number => (res as [{ affectedRows: number }])[0].affectedRows;

/** Takes (or renews) the upload's row lease for a job, while the upload is still in `status`. */
export async function holdUpload(db: Db, sourceId: string, status: UploadStatus, token: string, until: Date, now = new Date()): Promise<Hold> {
  const res = await db
    .update(uploads)
    .set({ leaseUntil: until, leaseToken: token })
    .where(
      and(
        eq(uploads.sourceId, sourceId),
        eq(uploads.status, status),
        or(isNull(uploads.leaseUntil), lt(uploads.leaseUntil, now), eq(uploads.leaseToken, token)),
      ),
    );
  if (affected(res) === 1) return "held";
  const [row] = await db.select({ status: uploads.status }).from(uploads).where(eq(uploads.sourceId, sourceId));
  return row?.status === status ? "busy" : "moved";
}

/** Lets go of the upload's row lease, if this job still holds it. */
export async function releaseUpload(db: Db, sourceId: string, token: string): Promise<void> {
  await db
    .update(uploads)
    .set({ leaseUntil: null, leaseToken: null })
    .where(and(eq(uploads.sourceId, sourceId), eq(uploads.leaseToken, token)));
}

/** The same for a clip waiting on a Redo run. */
export async function holdClip(db: Db, clipId: string, token: string, until: Date, now = new Date()): Promise<Hold> {
  const res = await db
    .update(clips)
    .set({ leaseUntil: until, leaseToken: token })
    .where(
      and(
        eq(clips.clipId, clipId),
        eq(clips.state, "redo"),
        isNotNull(clips.redoNote),
        or(isNull(clips.leaseUntil), lt(clips.leaseUntil, now), eq(clips.leaseToken, token)),
      ),
    );
  if (affected(res) === 1) return "held";
  const [row] = await db.select({ state: clips.state, redoNote: clips.redoNote }).from(clips).where(eq(clips.clipId, clipId));
  return row?.state === "redo" && row.redoNote !== null ? "busy" : "moved";
}

export async function releaseClip(db: Db, clipId: string, token: string): Promise<void> {
  await db
    .update(clips)
    .set({ leaseUntil: null, leaseToken: null })
    .where(and(eq(clips.clipId, clipId), eq(clips.leaseToken, token)));
}
