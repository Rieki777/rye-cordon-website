// The jobs table: claims, leases, retries, dead letters, fan-in, idempotency.
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, inject, test } from "vitest";
import { makeDb, type Db } from "../../shared/db/client.ts";
import { jobs } from "../../shared/db/schema.ts";
import {
  backoffMs,
  childrenOf,
  claim,
  claimDeadAlert,
  complete,
  deadToAlert,
  defer,
  enqueue,
  enqueueFamily,
  ensureJob,
  fail,
  getJob,
  heartbeat,
  jobStats,
  paidCallKey,
  prioritize,
  FREE_RECLAIMS,
  reclaimExpired,
  release,
  rerun,
  setDeadNote,
  unclaimDeadAlert,
  waitForChildren,
  type NewJob,
} from "../../shared/jobs.ts";
import { createTestDb } from "../helpers/db.ts";

let db: Db;
let drop: () => Promise<void>;
beforeAll(async () => ({ db, drop } = await createTestDb()));
afterAll(() => drop());
beforeEach(async () => {
  await db.delete(jobs);
});

const T0 = new Date("2026-11-17T12:00:00Z");
const at = (ms: number) => new Date(T0.getTime() + ms);
const MINUTE = 60_000;

let n = 0;
const job = (over: Partial<NewJob> = {}): NewJob => {
  n++;
  return { kind: "transcribe", subject: `s${n}`, idempotencyKey: `transcribe:s${n}:0`, ...over };
};

test("enqueue is idempotent on the key", async () => {
  const first = await enqueue(db, job({ idempotencyKey: "render:d1:abc" }), T0);
  const again = await enqueue(db, job({ idempotencyKey: "render:d1:abc", subject: "other" }), T0);
  expect(first.created).toBe(true);
  expect(again).toEqual({ id: first.id, created: false });
  expect(await db.select().from(jobs)).toHaveLength(1);
});

test("ensureJob makes one live job per kind and subject, and a fresh key after the last one ends", async () => {
  const a = await ensureJob(db, { kind: "cut", subject: "u1" }, {}, T0);
  const b = await ensureJob(db, { kind: "cut", subject: "u1" }, {}, T0);
  expect(b).toEqual({ id: a.id, created: false });
  const claimed = await claim(db, { kinds: ["cut"], leaseMs: MINUTE, now: T0 });
  // Still live while it runs.
  expect((await ensureJob(db, { kind: "cut", subject: "u1" }, {}, T0)).created).toBe(false);
  await complete(db, claimed!, T0);
  const c = await ensureJob(db, { kind: "cut", subject: "u1" }, {}, T0);
  expect(c.created).toBe(true);
  expect((await getJob(db, c.id))?.idempotencyKey).toBe("cut:u1:1");
  expect((await getJob(db, a.id))?.idempotencyKey).toBe("cut:u1:0");
});

test("ensureJob can reuse only a queued job, so a request that comes in mid-run gets its own", async () => {
  const a = await ensureJob(db, { kind: "lessons", subject: "refresh" }, { reuse: ["queued"] }, T0);
  await claim(db, { kinds: ["lessons"], leaseMs: MINUTE, now: T0 });
  const b = await ensureJob(db, { kind: "lessons", subject: "refresh" }, { reuse: ["queued"] }, T0);
  expect(b.created).toBe(true);
  expect((await ensureJob(db, { kind: "lessons", subject: "refresh" }, { reuse: ["queued"] }, T0)).id).toBe(b.id);
  expect(a.id).not.toBe(b.id);
});

test("two workers claiming at once never get the same job", async () => {
  for (let i = 0; i < 12; i++) await enqueue(db, job(), T0);
  // 16 claims at once over the pool's 5 connections: real concurrent transactions.
  const claims = await Promise.all(Array.from({ length: 16 }, () => claim(db, { kinds: ["transcribe"], leaseMs: MINUTE, now: T0 })));
  const ids = claims.filter((c) => c !== null).map((c) => c.id);
  expect(ids).toHaveLength(12);
  expect(new Set(ids).size).toBe(12);
  expect(claims.filter((c) => c === null)).toHaveLength(4);
});

test("two processes on separate connection pools never double-claim", async () => {
  const [rows] = (await db.execute(sql`SELECT DATABASE() AS name`)) as unknown as [{ name: string }[]];
  const name = rows[0]!.name;
  const other = makeDb(`mysql://${inject("mysqlUser")}@127.0.0.1:${inject("mysqlPort")}/${name}`);
  try {
    for (let i = 0; i < 20; i++) await enqueue(db, job(), T0);
    const runWorker = async (w: Db) => {
      const got: string[] = [];
      for (;;) {
        const c = await claim(w, { kinds: ["transcribe"], leaseMs: MINUTE, now: T0 });
        if (!c) return got;
        got.push(c.id);
      }
    };
    const [a, b] = await Promise.all([runWorker(db), runWorker(other.db)]);
    expect(a.length + b.length).toBe(20);
    expect(new Set([...a, ...b]).size).toBe(20);
  } finally {
    await other.pool.end();
  }
});

test("a serial kind runs one job at a time across every worker, even from two pools at once", async () => {
  const [rows] = (await db.execute(sql`SELECT DATABASE() AS name`)) as unknown as [{ name: string }[]];
  const other = makeDb(`mysql://${inject("mysqlUser")}@127.0.0.1:${inject("mysqlPort")}/${rows[0]!.name}`);
  try {
    for (let round = 0; round < 5; round++) {
      await db.delete(jobs);
      await enqueue(db, job({ kind: "lessons", subject: "all" }), T0);
      await enqueue(db, job({ kind: "lessons", subject: "refresh", priority: 1 }), T0);
      const both = await Promise.all([
        claim(db, { kinds: ["lessons"], leaseMs: MINUTE, now: T0 }),
        claim(other.db, { kinds: ["lessons"], leaseMs: MINUTE, now: T0 }),
      ]);
      expect(both.filter((c) => c !== null)).toHaveLength(1);
      // The next one waits for it to finish, then runs.
      expect(await claim(db, { kinds: ["lessons"], leaseMs: MINUTE, now: T0 })).toBeNull();
      await complete(db, both.find((c) => c !== null)!, T0);
      expect(await claim(db, { kinds: ["lessons"], leaseMs: MINUTE, now: T0 })).not.toBeNull();
    }
  } finally {
    await other.pool.end();
  }
});

test("a non-serial kind runs side by side", async () => {
  await enqueue(db, job({ kind: "cut" }), T0);
  await enqueue(db, job({ kind: "cut" }), T0);
  expect(await claim(db, { kinds: ["cut"], leaseMs: MINUTE, now: T0 })).not.toBeNull();
  expect(await claim(db, { kinds: ["cut"], leaseMs: MINUTE, now: T0 })).not.toBeNull();
});

test("a dead job's note is saved once, so a resent alert says the same thing", async () => {
  await enqueue(db, job({ maxAttempts: 1 }), T0);
  const c = (await claim(db, { kinds: ["transcribe"], leaseMs: MINUTE, now: T0 }))!;
  await fail(db, c, "boom", { now: T0 });
  expect(await setDeadNote(db, c.id, " /retry 4")).toBe(true);
  expect(await setDeadNote(db, c.id, "")).toBe(false);
  expect((await getJob(db, c.id))?.deadNote).toBe(" /retry 4");
});

test("claim filters by kind, so each worker role takes only its own", async () => {
  await enqueue(db, job({ kind: "cut" }), T0);
  await enqueue(db, job({ kind: "transcribe" }), T0);
  expect(await claim(db, { kinds: ["story_brain"], leaseMs: MINUTE, now: T0 })).toBeNull();
  expect((await claim(db, { kinds: ["cut"], leaseMs: MINUTE, now: T0 }))?.kind).toBe("cut");
  expect((await claim(db, { kinds: ["cut", "transcribe"], leaseMs: MINUTE, now: T0 }))?.kind).toBe("transcribe");
});

test("claim takes higher priority first, then the oldest; and waits for run_after", async () => {
  const a = await enqueue(db, job(), T0);
  const b = await enqueue(db, job(), T0);
  const rushed = await enqueue(db, job({ subject: "rushed" }), T0);
  const later = await enqueue(db, job({ runAfter: at(5 * MINUTE) }), T0);
  await prioritize(db, "rushed", 1);
  const order: string[] = [];
  for (let c; (c = await claim(db, { kinds: ["transcribe"], leaseMs: MINUTE, now: T0 })); ) order.push(c.id);
  expect(order).toEqual([rushed.id, a.id, b.id]);
  expect((await claim(db, { kinds: ["transcribe"], leaseMs: MINUTE, now: at(5 * MINUTE) }))?.id).toBe(later.id);
});

test("a claim sets the lease, a new token and counts the attempt", async () => {
  await enqueue(db, job(), T0);
  const c = await claim(db, { kinds: ["transcribe"], leaseMs: MINUTE, now: T0 });
  expect(c).toMatchObject({ status: "running", attempts: 1, leaseUntil: at(MINUTE), heartbeatAt: T0 });
  expect(c?.leaseToken).toHaveLength(26);
});

test("a heartbeat keeps a long job's lease alive; without one it expires and is reclaimed", async () => {
  await enqueue(db, job(), T0);
  const c = (await claim(db, { kinds: ["transcribe"], leaseMs: MINUTE, now: T0 }))!;
  // Heartbeats every 30 s carry it well past its first lease.
  for (let s = 30; s <= 300; s += 30) expect(await heartbeat(db, c, MINUTE, at(s * 1000))).toBe(true);
  expect(await reclaimExpired(db, at(330_000))).toEqual({ requeued: 0, dead: 0 });
  // The heartbeat stops (a crash): one lease later it is claimable again.
  expect(await reclaimExpired(db, at(361_000))).toEqual({ requeued: 1, dead: 0 });
  // H7: a lease lost to a stopped process doesn't count as an attempt.
  const again = await claim(db, { kinds: ["transcribe"], leaseMs: MINUTE, now: at(361_000) });
  expect(again).toMatchObject({ id: c.id, attempts: 1, leaseLosses: 1 });
  expect(again?.leaseToken).not.toBe(c.leaseToken);
  // The crashed run lost its lease: it can't heartbeat, complete, or fail the new one.
  expect(await heartbeat(db, c, MINUTE, at(362_000))).toBe(false);
  expect(await complete(db, c, at(362_000))).toBe(false);
  expect(await fail(db, c, "late", { now: at(362_000) })).toBe("lost");
  expect((await getJob(db, c.id))?.status).toBe("running");
});

test("an expired lease on the last attempt makes the job dead, once its free reclaims are used", async () => {
  await enqueue(db, job({ maxAttempts: 1 }), T0);
  let c = (await claim(db, { kinds: ["transcribe"], leaseMs: MINUTE, now: T0 }))!;
  // H7: the first FREE_RECLAIMS lost leases are restarts, not the job's fault.
  for (let i = 1; i <= FREE_RECLAIMS; i++) {
    expect(await reclaimExpired(db, at(2 * i * MINUTE))).toEqual({ requeued: 1, dead: 0 });
    c = (await claim(db, { kinds: ["transcribe"], leaseMs: MINUTE, now: at(2 * i * MINUTE) }))!;
  }
  expect(await reclaimExpired(db, at(2 * (FREE_RECLAIMS + 1) * MINUTE))).toEqual({ requeued: 0, dead: 1 });
  expect(await getJob(db, c.id)).toMatchObject({ status: "dead", lastError: "lease expired: the worker stopped heartbeating" });
});

test("backoff doubles per attempt with jitter, and stops at the cap", () => {
  const opts = { baseMs: 30_000, maxMs: 3_600_000 };
  expect(backoffMs(1, { ...opts, random: () => 0 })).toBe(15_000);
  expect(backoffMs(1, { ...opts, random: () => 1 })).toBe(30_000);
  expect(backoffMs(2, { ...opts, random: () => 1 })).toBe(60_000);
  expect(backoffMs(3, { ...opts, random: () => 0.5 })).toBe(90_000);
  expect(backoffMs(20, { ...opts, random: () => 1 })).toBe(3_600_000);
  for (let i = 0; i < 50; i++) {
    const d = backoffMs(4, opts);
    expect(d).toBeGreaterThanOrEqual(120_000);
    expect(d).toBeLessThanOrEqual(240_000);
  }
});

test("a failed attempt waits out its backoff, then runs again", async () => {
  await enqueue(db, job({ maxAttempts: 3 }), T0);
  const c = (await claim(db, { kinds: ["transcribe"], leaseMs: MINUTE, now: T0 }))!;
  expect(await fail(db, c, "Deepgram 503", { now: T0, baseMs: 30_000, random: () => 1 })).toBe("failed");
  expect(await getJob(db, c.id)).toMatchObject({ status: "failed", lastError: "Deepgram 503", runAfter: at(30_000), leaseToken: null });
  expect(await claim(db, { kinds: ["transcribe"], leaseMs: MINUTE, now: at(29_000) })).toBeNull();
  const second = (await claim(db, { kinds: ["transcribe"], leaseMs: MINUTE, now: at(30_000) }))!;
  expect(second.attempts).toBe(2);
  expect(await fail(db, second, "Deepgram 503", { now: at(30_000), baseMs: 30_000, random: () => 1 })).toBe("failed");
  expect((await getJob(db, c.id))?.runAfter).toEqual(at(90_000));
});

test("after max attempts the job is dead, and its alert is claimed exactly once", async () => {
  await enqueue(db, job({ maxAttempts: 2 }), T0);
  let c = (await claim(db, { kinds: ["transcribe"], leaseMs: MINUTE, now: T0 }))!;
  expect(await fail(db, c, "one", { now: T0, random: () => 0 })).toBe("failed");
  c = (await claim(db, { kinds: ["transcribe"], leaseMs: MINUTE, now: at(10 * MINUTE) }))!;
  expect(await fail(db, c, "two", { now: at(10 * MINUTE) })).toBe("dead");
  expect(await getJob(db, c.id)).toMatchObject({ status: "dead", lastError: "two", finishedAt: at(10 * MINUTE) });
  expect(await claim(db, { kinds: ["transcribe"], leaseMs: MINUTE, now: at(99 * MINUTE) })).toBeNull();

  expect((await deadToAlert(db)).map((j) => j.id)).toEqual([c.id]);
  const claims = await Promise.all([claimDeadAlert(db, c.id, T0), claimDeadAlert(db, c.id, T0)]);
  expect(claims.filter(Boolean)).toHaveLength(1);
  expect(await deadToAlert(db)).toEqual([]);
  // A send that failed hands the alert back, so it goes out on the next pass.
  await unclaimDeadAlert(db, c.id);
  expect(await deadToAlert(db)).toHaveLength(1);
});

test("release and defer hand a job back without counting the attempt", async () => {
  await enqueue(db, job({ maxAttempts: 1 }), T0);
  let c = (await claim(db, { kinds: ["transcribe"], leaseMs: MINUTE, now: T0 }))!;
  expect(await release(db, c)).toBe(true);
  expect(await getJob(db, c.id)).toMatchObject({ status: "queued", attempts: 0, leaseUntil: null, leaseToken: null });
  c = (await claim(db, { kinds: ["transcribe"], leaseMs: MINUTE, now: T0 }))!;
  expect(await defer(db, c, at(15 * MINUTE))).toBe(true);
  expect(await getJob(db, c.id)).toMatchObject({ status: "queued", attempts: 0, runAfter: at(15 * MINUTE) });
  expect(await claim(db, { kinds: ["transcribe"], leaseMs: MINUTE, now: at(14 * MINUTE) })).toBeNull();
  expect(await claim(db, { kinds: ["transcribe"], leaseMs: MINUTE, now: at(15 * MINUTE) })).not.toBeNull();
});

test("a recurring job runs again on its schedule, one row forever", async () => {
  await enqueue(db, job({ kind: "lessons", maxAttempts: 2 }), T0);
  for (let i = 0; i < 3; i++) {
    const c = (await claim(db, { kinds: ["lessons"], leaseMs: MINUTE, now: at(i * MINUTE) }))!;
    expect(c.attempts).toBe(1);
    expect(await rerun(db, c, at((i + 1) * MINUTE))).toBe(true);
  }
  expect(await db.select().from(jobs)).toHaveLength(1);
});

test("fan-in: a parent waits for its children, then becomes claimable", async () => {
  const { parentId, childIds } = await enqueueFamily(
    db,
    job({ kind: "story_brain", subject: "order-12" }),
    [job({ kind: "cut" }), job({ kind: "cut" }), job({ kind: "cut", maxAttempts: 1 })],
    T0,
  );
  expect(childIds).toHaveLength(3);
  expect((await getJob(db, parentId))?.pendingChildren).toBe(3);
  expect(await claim(db, { kinds: ["story_brain"], leaseMs: MINUTE, now: T0 })).toBeNull();

  const a = (await claim(db, { kinds: ["cut"], leaseMs: MINUTE, now: T0 }))!;
  const b = (await claim(db, { kinds: ["cut"], leaseMs: MINUTE, now: T0 }))!;
  const c = (await claim(db, { kinds: ["cut"], leaseMs: MINUTE, now: T0 }))!;
  await complete(db, a, T0);
  // A failed attempt that will retry hasn't finished, so the parent still waits.
  expect(await fail(db, b, "flaky", { now: T0, random: () => 0 })).toBe("failed");
  // A dead child has finished: the parent decides what that means.
  expect(await fail(db, c, "broken", { now: T0 })).toBe("dead");
  expect((await getJob(db, parentId))?.pendingChildren).toBe(1);
  expect(await claim(db, { kinds: ["story_brain"], leaseMs: MINUTE, now: T0 })).toBeNull();

  const b2 = (await claim(db, { kinds: ["cut"], leaseMs: MINUTE, now: at(MINUTE) }))!;
  await complete(db, b2, at(MINUTE));
  const parent = await claim(db, { kinds: ["story_brain"], leaseMs: MINUTE, now: at(MINUTE) });
  expect(parent?.id).toBe(parentId);
  expect((await childrenOf(db, parentId)).map((j) => j.status).sort()).toEqual(["dead", "done", "done"]);
});

test("fan-in: a running parent can add children and wait for them", async () => {
  const p = await enqueue(db, job({ kind: "story_brain" }), T0);
  const parent = (await claim(db, { kinds: ["story_brain"], leaseMs: MINUTE, now: T0 }))!;
  const child = await enqueue(db, job({ kind: "cut", parentId: p.id }), T0);
  // The same child again (a retry of the parent) doesn't count twice.
  await enqueue(db, job({ kind: "cut", parentId: p.id, idempotencyKey: (await getJob(db, child.id))!.idempotencyKey }), T0);
  expect((await getJob(db, p.id))?.pendingChildren).toBe(1);
  expect(await waitForChildren(db, parent)).toBe(true);
  expect(await getJob(db, p.id)).toMatchObject({ status: "queued", attempts: 0 });
  expect(await claim(db, { kinds: ["story_brain"], leaseMs: MINUTE, now: T0 })).toBeNull();
  await complete(db, (await claim(db, { kinds: ["cut"], leaseMs: MINUTE, now: T0 }))!, T0);
  expect((await claim(db, { kinds: ["story_brain"], leaseMs: MINUTE, now: T0 }))?.id).toBe(p.id);
});

test("jobStats counts by status, names the oldest queued job, the dead, and leases that ran out", async () => {
  await enqueue(db, job({ kind: "cut", subject: "old" }), T0);
  await enqueue(db, job(), at(MINUTE));
  await enqueue(db, job({ kind: "story_brain" }), T0);
  expect(await claim(db, { kinds: ["story_brain"], leaseMs: MINUTE, now: T0 })).not.toBeNull();
  await enqueue(db, job({ kind: "redo", subject: "c9", maxAttempts: 1 }), T0);
  const r = (await claim(db, { kinds: ["redo"], leaseMs: MINUTE, now: T0 }))!;
  await fail(db, r, "boom", { now: T0 });
  const s = await jobStats(db, at(2 * MINUTE));
  expect(s.counts).toEqual({ queued: 2, running: 1, done: 0, failed: 0, dead: 1 });
  expect(s.oldestQueued).toMatchObject({ kind: "cut", subject: "old", createdAt: T0 });
  expect(s.dead.map((j) => [j.kind, j.subject, j.lastError])).toEqual([["redo", "c9", "boom"]]);
  expect(s.expired).toBe(1);
});

test("paidCallKey is stable across retries of the same job and differs per step", async () => {
  await enqueue(db, job({ idempotencyKey: "story_brain:u7:0" }), T0);
  const first = (await claim(db, { kinds: ["transcribe"], leaseMs: MINUTE, now: T0 }))!;
  await fail(db, first, "x", { now: T0, random: () => 0 });
  const second = (await claim(db, { kinds: ["transcribe"], leaseMs: MINUTE, now: at(MINUTE) }))!;
  expect(paidCallKey(first, "claude-1")).toBe("story_brain:u7:0:claude-1");
  expect(paidCallKey(second, "claude-1")).toBe(paidCallKey(first, "claude-1"));
  expect(paidCallKey(second, "claude-2")).not.toBe(paidCallKey(first, "claude-1"));
});
