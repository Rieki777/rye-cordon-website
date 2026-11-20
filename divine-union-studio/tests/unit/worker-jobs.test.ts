// The stations on the jobs table: dead letters, paid-call keys, per-kind
// concurrency, the deploy overlap and shutdown.
import { eq } from "drizzle-orm";
import { setTimeout as sleep } from "node:timers/promises";
import { afterEach, expect, test, vi } from "vitest";
import { jobs, orders, pieces, uploads } from "../../shared/db/schema.ts";
import { flushOutbox } from "../../shared/outbox.ts";
import { FREE_RECLAIMS, claim, enqueue, reclaimExpired } from "../../shared/jobs.ts";
import { scheduleUploadJobs } from "../../shared/queue.ts";
import { getUpload } from "../../shared/repo.ts";
import type { Transcript } from "../../shared/transcript.ts";
import { AURA_TAX, modelOutput } from "../helpers/builders.ts";
import { command, video } from "../helpers/events.ts";
import { success } from "../helpers/fake-agent.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { seedTranscribed, seedUpload } from "../helpers/seed.ts";
import { DEAD_GROUP_WAIT_MS, alertDead, runOne, transcribeSpec, type JobSpec } from "../../app/worker.ts";

let t: TestApp;
afterEach(() => t.cleanup());

const HOUR = 3_600_000;
const jobsOf = (subject: string) => t.db.select().from(jobs).where(eq(jobs.subject, subject));

/** A worker claims the upload's job, then its process dies before finishing. */
async function crashMidRun(kind: "transcribe" | "story_brain", subject: string, maxAttempts: number): Promise<void> {
  await enqueue(t.db, { kind, subject, idempotencyKey: `${kind}:${subject}:0`, maxAttempts });
  // H7: the first FREE_RECLAIMS lost leases don't count; the crash after them does.
  for (let i = 0; i <= FREE_RECLAIMS; i++) {
    expect((await claim(t.db, { kinds: [kind], leaseMs: 60_000 }))?.subject).toBe(subject);
    await reclaimExpired(t.db, new Date(Date.now() + HOUR));
  }
}

/** A received recording with its file in R2, so it can go all the way to the cut. */
async function received(over: Parameters<typeof seedUpload>[1] = {}): Promise<string> {
  const id = await seedUpload(t.db, { status: "received", ...over });
  await t.blobs.put(`inbox/${id}/take.mp4`, Buffer.from("fake mp4 bytes"), "video/mp4");
  return id;
}

test("a dead stage job tells Rye once, in one line, and /retry still works", async () => {
  t = await makeTestApp();
  const id = await received();
  await crashMidRun("transcribe", id, 1);

  await t.app.tick();
  // QA M8: in Rye's words, no kind or id: where, what stopped, why, the next step.
  expect(t.messenger.texts()).toEqual([
    "#1: transcription stopped working: the service stopped under it each time (a restart, or it ran out of memory). /retry 1",
  ]);
  expect(await getUpload(t.db, id)).toMatchObject({ status: "failed", failedStage: "transcribe" });
  await t.app.drain();
  expect(t.messenger.texts()).toHaveLength(1);

  t.agent.enqueue(success(modelOutput()));
  await t.app.handle(command("retry", "1"));
  expect(t.messenger.texts().at(-1)).toBe("Retrying #1 from the transcription.");
  await t.app.drain();
  expect((await getUpload(t.db, id)).status).toBe("cut");
  expect(t.messenger.texts().at(-1)).toBe("#1 ready: 1 card. They go out Saturday 9:00, or now with /rush 1.");
});

test("a dead alert that can't be sent goes out on the next pass, still once", async () => {
  t = await makeTestApp();
  const id = await seedUpload(t.db, { status: "received" });
  await crashMidRun("transcribe", id, 1);
  t.messenger.failNext(/stopped working/);
  await t.app.tick();
  expect(t.messenger.find(/stopped working/)).toBeUndefined();
  await t.app.tick();
  await t.app.tick();
  expect(t.messenger.texts().filter((m) => m.includes("stopped working"))).toHaveLength(1);
  // The resend still tells Rye how to retry, though the upload was failed on the first pass.
  expect(t.messenger.find(/stopped working/)?.text).toMatch(/\/retry 1$/);
});

test("in the live loop's order, a dead stage job isn't replaced before Rye hears, and its cap holds", async () => {
  t = await makeTestApp();
  const id = await received();
  // One attempt left, then an error that escapes the stage (the database blinked, say).
  await enqueue(t.db, { kind: "transcribe", subject: id, idempotencyKey: `transcribe:${id}:0`, maxAttempts: 1 });
  const broken: JobSpec = { ...transcribeSpec, run: async () => Promise.reject(new Error("Lost connection to MySQL server")) };
  // A stage loop runs runOne back to back, with no housekeeping in between.
  expect(await runOne(t.app.ctx, broken)).toBe(true);
  expect(await runOne(t.app.ctx, broken)).toBe(false);
  expect((await jobsOf(id)).map((j) => [j.idempotencyKey, j.status])).toEqual([[`transcribe:${id}:0`, "dead"]]);
  expect(await getUpload(t.db, id)).toMatchObject({ status: "failed", failedStage: "transcribe" });
  expect(t.messenger.texts()).toEqual(["#1: transcription stopped working: Lost connection to MySQL server. /retry 1"]);
  await t.app.tick();
  expect(t.messenger.texts()).toHaveLength(1);
});

test("a worker that lost its job can't hold the upload's row: the row lease is the job's lease token", async () => {
  t = await makeTestApp();
  const id = await received();
  await scheduleUploadJobs(t.db, { kind: "transcribe", status: "received", maxAttempts: 5 });
  const mine = (await claim(t.db, { kinds: ["transcribe"], leaseMs: 60_000 }))!;
  const until = new Date(Date.now() + 60_000);
  expect(await transcribeSpec.heartbeat!(t.app.ctx, mine, until)).toBe("held");
  // The same job id, reclaimed by another worker with a new lease token.
  const theirs = { ...mine, leaseToken: "SOMEONEELSE000000000000000" };
  expect(await transcribeSpec.heartbeat!(t.app.ctx, theirs, until)).toBe("busy");
});

test("a lost lease stops a transcription, and the job is handed back quietly", async () => {
  t = await makeTestApp();
  const id = await received();
  t.transcriber.transcribeUrl = (url, opts = {}) =>
    new Promise((_resolve, reject) => {
      t.transcriber.calls.push(url);
      opts.signal?.addEventListener("abort", () => reject(new Error("The operation was aborted")));
    });
  await scheduleUploadJobs(t.db, { kind: "transcribe", status: "received", maxAttempts: 5 });
  const job = (await claim(t.db, { kinds: ["transcribe"], leaseMs: 60_000 }))!;
  const lost = new AbortController();
  const running = transcribeSpec.run(t.app.ctx, job, lost.signal);
  await vi.waitFor(() => expect(t.transcriber.calls).toHaveLength(1));
  lost.abort();
  expect(await running).toEqual({ release: true });
  expect((await getUpload(t.db, id)).status).toBe("received");
  expect(t.messenger.texts()).toEqual([]);
});

test("M10: a failure notice Telegram refuses is kept and sent later; the job doesn't fail for it", async () => {
  t = await makeTestApp();
  const id = await seedUpload(t.db, { status: "received" });
  t.transcriber.result = new Error("Deepgram 503");
  t.messenger.failNext(/^Failed: #1/);
  await t.app.drain();
  const [job] = await jobsOf(id);
  expect(job).toMatchObject({ kind: "transcribe", status: "done" });
  // The upload was failed before the send broke, so /retry works as usual.
  expect((await getUpload(t.db, id)).status).toBe("failed");
  expect(t.messenger.find(/^Failed: #1/)).toBeUndefined();
  // The kept line goes out once it is due.
  expect(await flushOutbox(t.db, t.messenger, new Date(Date.now() + 60_000))).toBe(1);
  expect(t.messenger.find(/^Failed: #1/)?.text).toMatch(/\/retry 1$/);
});

test("QA M8: the same failure on several variants of one order is one line, with the order and piece numbers", async () => {
  t = await makeTestApp();
  const { db } = t;
  await db.insert(orders).values({ id: "01ORDERDEADGROUP0000000000", lane: "divine-union", status: "submitted", toggles: { shorts: true, longform: false, rush: false }, createdBy: "rye" });
  const orderRow = (await db.select().from(orders).where(eq(orders.id, "01ORDERDEADGROUP0000000000")))[0]!;
  for (const [pid, n] of [["01ORDERDEADGROUP0000000000-p02", 2], ["01ORDERDEADGROUP0000000000-p03", 3]] as const) {
    await db.insert(pieces).values({ id: pid, orderId: orderRow.id, n, lane: "divine-union", series: null, format: "short", status: "making", spec: {}, planVersion: 1, edlVersion: 1 });
  }
  const old = new Date(Date.now() - 2 * 60_000);
  for (const [i, pid] of ["01ORDERDEADGROUP0000000000-p02", "01ORDERDEADGROUP0000000000-p03", "01ORDERDEADGROUP0000000000-p03"].entries()) {
    const { id } = await enqueue(db, { kind: "graphics", subject: `R${i}`, idempotencyKey: `graphics:R${i}`, payload: { pieceId: pid, orderId: orderRow.id }, maxAttempts: 1 });
    await db.update(jobs).set({ status: "dead", attempts: 2, finishedAt: old, deadNote: " The variant renders with libass captions instead.", lastError: "hyperframes exited with code 1\nChrome crashed at https://r2.test/x?X-Amz-Signature=abc" }).where(eq(jobs.id, id));
  }
  expect(await alertDead(t.app.ctx)).toBe(1);
  expect(t.messenger.texts()).toEqual([
    `Order ${orderRow.seq}, pieces 2 and 3: drawing the on-screen text stopped working (3 times): hyperframes exited with code 1. Those versions render with plain captions instead. Redo on the piece in the review room tries again.`,
  ]);
  expect(await alertDead(t.app.ctx)).toBe(0);
});

test("QA M8: a dead job in an order waits a minute for its siblings before Rye hears", async () => {
  t = await makeTestApp();
  await t.db.insert(orders).values({ id: "01ORDERDEADWAIT00000000000", lane: "divine-union", status: "submitted", toggles: { shorts: true, longform: false, rush: false }, createdBy: "rye" });
  const { id } = await enqueue(t.db, { kind: "mezz", subject: "S1", idempotencyKey: "mezz:S1", payload: { orderId: "01ORDERDEADWAIT00000000000" } });
  await t.db.update(jobs).set({ status: "dead", finishedAt: new Date(), lastError: "ffmpeg exited with code 1" }).where(eq(jobs.id, id));
  expect(await alertDead(t.app.ctx)).toBe(0);
  expect(await alertDead(t.app.ctx, Date.now() + DEAD_GROUP_WAIT_MS + 1000)).toBe(1);
  expect(t.messenger.texts()[0]).toMatch(/^Order \d+: making the library copy stopped working: ffmpeg exited with code 1\. Nothing waits on it\. \/order \d+ shows where it stopped\.$/);
});

test("every paid call carries a key from its job", async () => {
  t = await makeTestApp();
  t.agent.enqueue(success(modelOutput()));
  await t.app.handle(video());
  await t.app.drain();
  const id = t.agent.requests[0]?.sourceId ?? "";
  expect(t.transcriber.keys).toEqual([`transcribe:${id}:0:transcribe`]);
  expect(t.agent.requests.map((r) => r.idempotencyKey)).toEqual([`story_brain:${id}:0:claude-1`]);
});

test("a paid call's key is the same when its job runs again after a crash, and new after /retry", async () => {
  t = await makeTestApp();
  const id = await seedTranscribed(t.db, t.blobs);
  await scheduleUploadJobs(t.db, { kind: "story_brain", status: "transcribed", maxAttempts: 5 });
  // A worker takes the story brain's job and dies before it pays.
  expect((await claim(t.db, { kinds: ["story_brain"], leaseMs: 60_000 }))?.subject).toBe(id);
  await reclaimExpired(t.db, new Date(Date.now() + HOUR));

  t.agent.enqueue({ outcome: "error_max_turns", output: null, costUsd: 0.3, turns: 12 });
  await t.app.drain();
  // H7: the crash didn't count as an attempt.
  expect((await jobsOf(id)).map((j) => [j.idempotencyKey, j.attempts])).toEqual([[`story_brain:${id}:0`, 1]]);
  expect(t.agent.requests.map((r) => r.idempotencyKey)).toEqual([`story_brain:${id}:0:claude-1`]);

  // /retry is Rye asking to pay again: a new job, a new key.
  t.agent.enqueue(success(modelOutput()));
  await t.app.handle(command("retry", "1"));
  await t.app.drain();
  expect(t.agent.requests.map((r) => r.idempotencyKey)).toEqual([`story_brain:${id}:0:claude-1`, `story_brain:${id}:1:claude-1`]);
});

/** A transcriber that holds every call until released, counting how many run at once. */
function gatedTranscriber(t: TestApp) {
  let open = 0;
  let peak = 0;
  let releaseAll!: () => void;
  const gate = new Promise<void>((resolve) => (releaseAll = resolve));
  t.transcriber.transcribeUrl = async (url: string): Promise<Transcript> => {
    t.transcriber.calls.push(url);
    open++;
    peak = Math.max(peak, open);
    await gate;
    open--;
    return structuredClone(AURA_TAX);
  };
  return { peak: () => peak, releaseAll };
}

test("JOB_CONCURRENCY runs that many jobs of a kind at once", async () => {
  t = await makeTestApp({ config: { jobConcurrency: { transcribe: 3 } } });
  for (let i = 0; i < 3; i++) await seedUpload(t.db, { status: "received" });
  const g = gatedTranscriber(t);
  t.app.start(5);
  try {
    await vi.waitFor(() => expect(g.peak()).toBe(3));
  } finally {
    g.releaseAll();
    await t.app.stop(5000);
  }
});

test("by default a kind runs one job at a time, as the stage loops did", async () => {
  t = await makeTestApp();
  for (let i = 0; i < 2; i++) await seedUpload(t.db, { status: "received" });
  const g = gatedTranscriber(t);
  t.app.start(5);
  try {
    await vi.waitFor(() => expect(t.transcriber.calls).toHaveLength(1));
    await sleep(100);
    expect(g.peak()).toBe(1);
  } finally {
    g.releaseAll();
    await t.app.stop(5000);
  }
});

test("deploy overlap: an upload a pre-0.2 process holds is left to it", async () => {
  t = await makeTestApp();
  const id = await received({
    leaseUntil: new Date(Date.now() + HOUR),
    leaseToken: "OLDPROCESS0000000000000000",
  });
  await t.app.drain();
  expect(t.transcriber.calls).toEqual([]);
  // The old process hands it back on SIGTERM; the new one takes it from there.
  await t.db.update(uploads).set({ leaseUntil: null, leaseToken: null }).where(eq(uploads.sourceId, id));
  t.agent.enqueue(success(modelOutput()));
  await t.app.drain();
  expect((await getUpload(t.db, id)).status).toBe("cut");
});

test("a deploy mid-run hands the job back without counting the attempt", async () => {
  t = await makeTestApp();
  let started!: () => void;
  const running = new Promise<void>((resolve) => (started = resolve));
  t.agent.enqueue(
    (req) =>
      new Promise((resolve) => {
        started();
        req.signal?.addEventListener("abort", () => resolve({ outcome: "aborted", output: null, costUsd: 0, turns: 0 }));
      }),
  );
  await t.app.handle(video());
  t.app.start(10);
  await running;
  await t.app.stop(50);
  const id = t.agent.requests[0]?.sourceId ?? "";
  const brain = (await jobsOf(id)).find((j) => j.kind === "story_brain");
  expect(brain).toMatchObject({ status: "queued", attempts: 0, leaseToken: null });
  expect((await jobsOf(id)).filter((j) => j.kind !== "story_brain").map((j) => j.status)).toEqual(["done", "done"]);
});

test("/rush moves an upload's waiting jobs to the front of the line", async () => {
  t = await makeTestApp();
  await t.app.handle(video({ messageId: 10 }));
  await t.app.handle(video({ messageId: 11, fileId: "file-2", fileUniqueId: "uniq-2" }));
  await scheduleUploadJobs(t.db, { kind: "capture", status: "receiving", maxAttempts: 5 });
  await t.app.handle(command("rush", "2"));
  const [second] = await t.db.select().from(uploads).where(eq(uploads.seq, 2));
  expect((await jobsOf(second!.sourceId)).map((j) => j.priority)).toEqual([1]);
  expect((await claim(t.db, { kinds: ["capture"], leaseMs: 60_000 }))?.subject).toBe(second!.sourceId);
});

test("/lessons refresh taps pile up into one waiting run", async () => {
  t = await makeTestApp();
  await t.app.handle(command("lessons", "refresh"));
  await t.app.handle(command("lessons", "refresh"));
  expect(await jobsOf("refresh")).toHaveLength(1);
});
