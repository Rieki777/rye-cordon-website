// The bridge from station rows to jobs: which uploads and clips get a job,
// in what order, and how a job keeps a pre-0.2 process off its row.
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import type { Db } from "../../shared/db/client.ts";
import { clips, jobs, uploads } from "../../shared/db/schema.ts";
import { claim, claimDeadAlert, complete, fail, reclaimExpired } from "../../shared/jobs.ts";
import { holdClip, holdUpload, releaseClip, releaseUpload, scheduleRedoJobs, scheduleUploadJobs } from "../../shared/queue.ts";
import { getClip, getUpload } from "../../shared/repo.ts";
import { createTestDb } from "../helpers/db.ts";

let db: Db;
let drop: () => Promise<void>;
beforeAll(async () => ({ db, drop } = await createTestDb()));
afterAll(() => drop());

const upload = (sourceId: string, createdAt: Date, rush = false) => ({
  sourceId,
  origin: "telegram" as const,
  originRef: sourceId,
  kind: "media" as const,
  r2Key: "k",
  mime: "video/mp4",
  status: "received" as const,
  rush,
  createdAt,
});

beforeEach(async () => {
  await db.delete(uploads);
  await db.delete(clips);
  await db.delete(jobs);
});

const TRANSCRIBE = { kind: "transcribe", status: "received", maxAttempts: 5 } as const;
const MINUTE = 60_000;

async function claimSubject(leaseMs = MINUTE, now = new Date()): Promise<string | null> {
  return (await claim(db, { kinds: ["transcribe"], leaseMs, now }))?.subject ?? null;
}

test("claims the oldest row in the status, rush first", async () => {
  await db.insert(uploads).values([
    upload("A".padEnd(26, "0"), new Date("2026-01-01T00:00:00Z")),
    upload("B".padEnd(26, "0"), new Date("2026-01-02T00:00:00Z"), true),
  ]);
  expect(await scheduleUploadJobs(db, TRANSCRIBE)).toBe(2);
  expect(await claimSubject()).toBe("B".padEnd(26, "0"));
  expect(await claimSubject()).toBe("A".padEnd(26, "0"));
  expect(await claimSubject()).toBeNull();
});

test("an expired lease can be claimed again, which is how a crash recovers", async () => {
  await db.insert(uploads).values(upload("C".padEnd(26, "0"), new Date()));
  const t0 = new Date("2026-05-01T12:00:00Z");
  await scheduleUploadJobs(db, TRANSCRIBE, t0);
  expect(await claimSubject(60_000, t0)).not.toBeNull();
  expect(await claimSubject(60_000, new Date(t0.getTime() + 30_000))).toBeNull();
  await reclaimExpired(db, new Date(t0.getTime() + 61_000));
  expect(await claimSubject(60_000, new Date(t0.getTime() + 61_000))).not.toBeNull();
});

test("redo claims only clips that have their note", async () => {
  await db.insert(clips).values([
    { clipId: "c-waiting", sourceId: "s", n: 1, state: "redo" },
    { clipId: "c-ready", sourceId: "s", n: 2, state: "redo", redoNote: "tighter" },
  ]);
  expect(await scheduleRedoJobs(db, { maxAttempts: 5 })).toBe(1);
  expect((await claim(db, { kinds: ["redo"], leaseMs: MINUTE }))?.subject).toBe("c-ready");
  expect(await claim(db, { kinds: ["redo"], leaseMs: MINUTE })).toBeNull();
});

test("scheduling twice makes one job; a row that comes back to the status gets a fresh one", async () => {
  const id = "D".padEnd(26, "0");
  await db.insert(uploads).values(upload(id, new Date()));
  expect(await scheduleUploadJobs(db, TRANSCRIBE)).toBe(1);
  expect(await scheduleUploadJobs(db, TRANSCRIBE)).toBe(0);
  const c = (await claim(db, { kinds: ["transcribe"], leaseMs: MINUTE }))!;
  expect(await scheduleUploadJobs(db, TRANSCRIBE)).toBe(0);
  await complete(db, c);
  // Still received after its job ended (say, /retry put it back): it needs another run.
  expect(await scheduleUploadJobs(db, TRANSCRIBE)).toBe(1);
  expect((await db.select().from(jobs)).map((j) => j.idempotencyKey).sort()).toEqual([`transcribe:${id}:0`, `transcribe:${id}:1`]);
});

test("a dead job Rye hasn't been told about still holds its row, so the row gets no fresh job", async () => {
  const id = "G".padEnd(26, "0");
  await db.insert(uploads).values(upload(id, new Date()));
  await scheduleUploadJobs(db, { ...TRANSCRIBE, maxAttempts: 1 });
  const c = (await claim(db, { kinds: ["transcribe"], leaseMs: MINUTE }))!;
  expect(await fail(db, c, "boom")).toBe("dead");
  // The upload still says received until the dead job's consequences run, and that is no reason to start over.
  expect(await scheduleUploadJobs(db, TRANSCRIBE)).toBe(0);
  expect(await claimDeadAlert(db, c.id)).toBe(true);
  expect(await scheduleUploadJobs(db, TRANSCRIBE)).toBe(1);
});

test("deploy overlap: a row a pre-0.2 process holds gets no job until its lease runs out", async () => {
  const id = "E".padEnd(26, "0");
  const now = new Date("2026-11-17T12:00:00Z");
  await db.insert(uploads).values({ ...upload(id, now), leaseUntil: new Date(now.getTime() + MINUTE), leaseToken: "OLDPROCESS0000000000000000" });
  expect(await scheduleUploadJobs(db, TRANSCRIBE, now)).toBe(0);
  expect(await scheduleUploadJobs(db, TRANSCRIBE, new Date(now.getTime() + MINUTE + 1))).toBe(1);
});

test("a running job holds its upload's row lease, so a pre-0.2 process can't claim it, and lets go when done", async () => {
  const id = "F".padEnd(26, "0");
  const now = new Date("2026-11-17T12:00:00Z");
  const until = new Date(now.getTime() + 3 * MINUTE);
  await db.insert(uploads).values(upload(id, now));
  // The token is the job's lease token, not its id: a worker that lost the job can't hold the row.
  const job = "LEASETOKEN000000000000000A";
  expect(await holdUpload(db, id, "received", job, until, now)).toBe("held");
  expect(await getUpload(db, id)).toMatchObject({ leaseUntil: until, leaseToken: job });
  // Another job, or an old process, is kept off while the lease is live.
  expect(await holdUpload(db, id, "received", "JOB0000000000000000000000B", until, now)).toBe("busy");
  // The same job again (a heartbeat, or the job reclaimed after a crash) keeps it.
  expect(await holdUpload(db, id, "received", job, new Date(until.getTime() + MINUTE), now)).toBe("held");
  expect(await holdUpload(db, id, "transcribed", job, until, now)).toBe("moved");
  // Only the holder lets go.
  await releaseUpload(db, id, "JOB0000000000000000000000B");
  expect((await getUpload(db, id)).leaseToken).toBe(job);
  await releaseUpload(db, id, job);
  expect(await getUpload(db, id)).toMatchObject({ leaseUntil: null, leaseToken: null });
});

test("a Redo job holds its clip's row lease the same way", async () => {
  const now = new Date("2026-11-17T12:00:00Z");
  const until = new Date(now.getTime() + 3 * MINUTE);
  await db.insert(clips).values({ clipId: "c-1", sourceId: "s", n: 1, state: "redo", redoNote: "tighter" });
  const job = "JOB0000000000000000000000C";
  expect(await holdClip(db, "c-1", job, until, now)).toBe("held");
  expect(await holdClip(db, "c-1", "JOB0000000000000000000000D", until, now)).toBe("busy");
  await releaseClip(db, "c-1", job);
  expect(await getClip(db, "c-1")).toMatchObject({ leaseUntil: null, leaseToken: null });
  await db.update(clips).set({ state: "in_review" });
  expect(await holdClip(db, "c-1", job, until, now)).toBe("moved");
});

test("upload and Redo jobs carry their upload's lane", async () => {
  await db.insert(uploads).values([
    { ...upload("S-Regen Civics", new Date(1000)), lane: "regen-civics" },
    upload("S-DU", new Date(2000)),
  ]);
  await db.insert(clips).values([
    { clipId: "c-seeds", sourceId: "S-Regen Civics", n: 1, state: "redo", redoNote: "tighter" },
    { clipId: "c-orphan", sourceId: "gone", n: 1, state: "redo", redoNote: "tighter" },
  ]);
  expect(await scheduleUploadJobs(db, TRANSCRIBE)).toBe(2);
  expect(await scheduleRedoJobs(db, { maxAttempts: 5 })).toBe(2);
  const lanes = Object.fromEntries((await db.select().from(jobs)).map((j) => [j.subject, j.laneId]));
  expect(lanes).toEqual({ "S-Regen Civics": "regen-civics", "S-DU": "divine-union", "c-seeds": "regen-civics", "c-orphan": null });
});
