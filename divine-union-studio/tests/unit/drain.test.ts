// M11: a deploy mid-run. Every kind's run is in ctx.inflight, so shutdown
// waits out the drain window, then stops what is left; each hands its job
// back without counting the attempt. /status says whether a deploy now is safe.
import { eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { drainAndRelease } from "../../app/build.ts";
import { shutdownGraceMs } from "../../app/lifecycle.ts";
import { runOne, type JobSpec } from "../../app/worker.ts";
import { jobs } from "../../shared/db/schema.ts";
import { claim, enqueue } from "../../shared/jobs.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { command } from "../helpers/events.ts";

let t: TestApp | undefined;
afterEach(async () => {
  await t?.cleanup();
  t = undefined;
});

/** A render that runs until stopped, then hands its job back as the real ones do. */
const blockingRender = (started: () => void): JobSpec => ({
  kind: "render_variant",
  schedule: async () => 0,
  run: (_ctx, _job, signal) =>
    new Promise((resolve) => {
      started();
      signal.addEventListener("abort", () => resolve({ release: true }), { once: true });
    }),
});

test("a render still running when the drain window ends is stopped and handed back, its attempt not counted", async () => {
  t = await makeTestApp();
  const { id } = await enqueue(t!.db, { kind: "render_variant", subject: "R1", idempotencyKey: "render_variant:R1:a1", maxAttempts: 2 });
  let up!: () => void;
  const running = new Promise<void>((r) => (up = r));
  const loop = runOne(t!.app.ctx, blockingRender(up));
  await running;
  // Its run is in flight, under its job, like a Claude run under its upload.
  expect([...t!.app.ctx.inflight.keys()]).toEqual([`job:${id}`]);
  await drainAndRelease(t!.app.ctx, [loop], 50, 2000);
  expect(t!.app.ctx.inflight.size).toBe(0);
  const [row] = await t!.db.select().from(jobs).where(eq(jobs.id, id));
  expect(row).toMatchObject({ status: "queued", attempts: 0, leaseToken: null });
  expect(row!.interruptedAt).toBeInstanceOf(Date);
});

test("work that finishes inside the drain window is left to finish", async () => {
  t = await makeTestApp();
  await enqueue(t!.db, { kind: "render_variant", subject: "R2", idempotencyKey: "render_variant:R2:a1" });
  const quick: JobSpec = { kind: "render_variant", schedule: async () => 0, run: async () => ({ done: true }) };
  const loop = runOne(t!.app.ctx, quick);
  await drainAndRelease(t!.app.ctx, [loop], 5000);
  expect((await t!.db.select().from(jobs))[0]!.status).toBe("done");
});

test("the grace is the drain window less 30 s: 570 s by default, never under 30 s", () => {
  expect(shutdownGraceMs({})).toBe(570_000);
  expect(shutdownGraceMs({ RAILWAY_DEPLOYMENT_DRAINING_SECONDS: "120" })).toBe(90_000);
  expect(shutdownGraceMs({ RAILWAY_DEPLOYMENT_DRAINING_SECONDS: "20" })).toBe(30_000);
});

test("/status says whether a deploy now would cut anything short, across every service", async () => {
  t = await makeTestApp();
  await t!.app.handle(command("status"));
  expect(t!.messenger.texts().at(-1)).toContain("Safe to deploy: nothing running.");
  for (const s of ["A", "B"]) await enqueue(t!.db, { kind: "render_variant", subject: s, idempotencyKey: `rv:${s}` });
  await enqueue(t!.db, { kind: "mezz", subject: "M", idempotencyKey: "mezz:M" });
  for (let i = 0; i < 3; i++) await claim(t!.db, { kinds: ["render_variant", "mezz"], leaseMs: 60_000 });
  await t!.app.handle(command("status"));
  expect(t!.messenger.texts().at(-1)).toContain("Not safe to deploy yet: 3 running (render_variant x2, mezz). A deploy now waits up to 10 minutes for them, then hands the rest back.");
});
