// H7: the process-wide limit on heavy media work, x264 threads by role, leases
// lost to a restart that don't count as attempts, and the one restart line.
import { eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { RESTART_WINDOW_MS, runOne, tellRestart, type JobSpec } from "../../app/worker.ts";
import { mediaSlotsOf, x264ThreadsOf } from "../../shared/config.ts";
import { jobs } from "../../shared/db/schema.ts";
import { FREE_RECLAIMS, claim, enqueue, getJob, reclaimExpired, release } from "../../shared/jobs.ts";
import { HEAVY_KINDS, MediaSlots, mediaSlots, withMediaSlot } from "../../shared/media-slots.ts";
import { RENDER_DEFAULTS } from "../../shared/stations.ts";
import { encodeOf } from "../../stations/14-render/station.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { testConfig } from "../helpers/config.ts";

let t: TestApp | null = null;
afterEach(async () => {
  mediaSlots.resize(2);
  await t?.cleanup();
  t = null;
});

test("slots: taken in arrival order, given back once, and a wait can be aborted", async () => {
  const s = new MediaSlots(1);
  const first = s.tryAcquire("mezz")!;
  expect(s.tryAcquire("normalize")).toBeNull();
  const order: string[] = [];
  const a = s.acquire("a").then((r) => (order.push("a"), r));
  const ctl = new AbortController();
  const b = s.acquire("b", ctl.signal);
  const c = s.acquire("c").then((r) => (order.push("c"), r));
  ctl.abort(new Error("stopped"));
  await expect(b).rejects.toThrow("stopped");
  first();
  first();
  (await a)();
  (await c)();
  expect(order).toEqual(["a", "c"]);
  expect([s.inUse, s.waiting]).toEqual([0, 0]);
  await expect(withMediaSlot("x", async () => {
    throw new Error("boom");
  })).rejects.toThrow("boom");
  expect(mediaSlots.inUse).toBe(0);
});

test("every heavy kind the red-team named takes a slot", () => {
  for (const k of ["mezz", "normalize", "enhance_picture", "enhance_voice", "render_variant", "graphics", "cover", "qc", "package_zip", "analyze"] as const) {
    expect(HEAVY_KINDS.has(k)).toBe(true);
  }
  expect(HEAVY_KINDS.has("story_brain")).toBe(false);
});

test("MEDIA_SLOTS and X264_THREADS default by role; the recipe's threads are a ceiling", () => {
  expect(mediaSlotsOf(testConfig({ role: "all" }))).toBe(2);
  expect(mediaSlotsOf(testConfig({ role: "render" }))).toBe(4);
  expect(mediaSlotsOf(testConfig({ role: "all", ops: { ...testConfig().ops, mediaSlots: 3 } }))).toBe(3);
  expect(x264ThreadsOf(testConfig({ role: "all" }))).toBe(4);
  expect(x264ThreadsOf(testConfig({ role: "render" }))).toBe(8);
  expect(encodeOf(RENDER_DEFAULTS.render, 4).threads).toBe(4);
  expect(encodeOf(RENDER_DEFAULTS.render, 16).threads).toBe(8);
  expect(encodeOf(RENDER_DEFAULTS.render).threads).toBe(8);
});

const spec = (kind: JobSpec["kind"], ran: string[]): JobSpec => ({
  kind,
  schedule: async () => 0,
  run: async (_ctx, job) => {
    ran.push(job.subject);
    return { done: true };
  },
});

test("a heavy job waits for a free slot and is never claimed while every slot is taken", async () => {
  t = await makeTestApp();
  mediaSlots.resize(1);
  const ran: string[] = [];
  await enqueue(t.db, { kind: "mezz", subject: "S1", idempotencyKey: "mezz:S1" });
  const held = mediaSlots.tryAcquire("render_variant")!;
  expect(await runOne(t.app.ctx, spec("mezz", ran))).toBe(false);
  expect((await t.db.select().from(jobs).where(eq(jobs.subject, "S1")))[0]).toMatchObject({ status: "queued", attempts: 0 });
  held();
  expect(await runOne(t.app.ctx, spec("mezz", ran))).toBe(true);
  expect(ran).toEqual(["S1"]);
  expect(mediaSlots.inUse).toBe(0);
});

test("a lease lost to a restart doesn't count; the third does, so a job that keeps killing its process still dies", async () => {
  t = await makeTestApp();
  const { id } = await enqueue(t.db, { kind: "transcribe", subject: "X", idempotencyKey: "tx:X", maxAttempts: 1 });
  let at = Date.now();
  for (let i = 0; i < FREE_RECLAIMS; i++) {
    await claim(t.db, { kinds: ["transcribe"], leaseMs: 1000, now: new Date(at) });
    at += 2000;
    expect(await reclaimExpired(t.db, new Date(at))).toEqual({ requeued: 1, dead: 0 });
    expect(await getJob(t.db, id)).toMatchObject({ status: "queued", attempts: 0, leaseLosses: i + 1 });
  }
  await claim(t.db, { kinds: ["transcribe"], leaseMs: 1000, now: new Date(at) });
  expect(await reclaimExpired(t.db, new Date(at + 2000))).toEqual({ requeued: 0, dead: 1 });
});

test("after a restart, one line: how many cut-short runs this process picked up again", async () => {
  t = await makeTestApp();
  const ran: string[] = [];
  await enqueue(t.db, { kind: "transcribe", subject: "A", idempotencyKey: "tx:A" });
  await enqueue(t.db, { kind: "transcribe", subject: "B", idempotencyKey: "tx:B" });
  await enqueue(t.db, { kind: "transcribe", subject: "C", idempotencyKey: "tx:C" });
  // The old process: one run handed back at shutdown, one cut off by a crash; C never started.
  const a = (await claim(t.db, { kinds: ["transcribe"], leaseMs: 60_000 }))!;
  await claim(t.db, { kinds: ["transcribe"], leaseMs: 1 });
  await release(t.db, a);
  await reclaimExpired(t.db, new Date(Date.now() + 10));
  const boot = Date.now();
  t.app.ctx.restart = { bootAt: boot, picked: 0, told: false };
  for (let i = 0; i < 3; i++) await runOne(t.app.ctx, spec("transcribe", ran));
  expect(ran.sort()).toEqual(["A", "B", "C"]);
  await tellRestart(t.app.ctx, boot + 1000);
  expect(t.messenger.texts()).toEqual([]);
  await tellRestart(t.app.ctx, boot + RESTART_WINDOW_MS + 1);
  await tellRestart(t.app.ctx, boot + RESTART_WINDOW_MS + 2);
  expect(t.messenger.texts()).toEqual(["Restarted; 2 jobs picked up again."]);
});
