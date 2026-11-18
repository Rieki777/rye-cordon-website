// provider_poll jobs: submit() leaves a running call with a poll job; the
// job polls once a run, hands itself back while the provider works, and
// finishes the call; a parent waits for it through fan-in; the scheduler
// adopts inline calls whose poller went quiet; a dead poll job fails its call.
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { jobs, providerCalls, spendLedger } from "../../shared/db/schema.ts";
import { enqueue, getJob, ROLE_OF_KIND } from "../../shared/jobs.ts";
import { ProviderFailed } from "../../shared/providers/errors.ts";
import type { CallContext } from "../../shared/providers/types.ts";
import { providerPollSpec } from "../../app/provider-jobs.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { doneWith } from "../helpers/fake-providers.ts";

let t: TestApp;
beforeEach(async () => {
  t = await makeTestApp();
});
afterEach(() => t.cleanup());

let n = 0;
const call = (over: Partial<CallContext> = {}): CallContext => ({
  lane: "regen-civics",
  purpose: "shot 2",
  key: `order-${n++}:shot-2`,
  signal: new AbortController().signal,
  ...over,
});

const pollJobs = () => t.db.select().from(jobs).where(eq(jobs.kind, "provider_poll"));

test("provider_poll runs on the worker", () => {
  expect(ROLE_OF_KIND.provider_poll).toBe("worker");
});

test("submit returns at once with a poll job, which finishes the call; resultOf then has it", async () => {
  const { layer, adapters } = t.providers;
  adapters.fal.pollScript = [
    { state: "running", providerJobId: "fal-job-1", handle: { id: "fal-job-1" } },
    doneWith(["https://fal.test/shot.mp4"], { providerJobId: "fal-job-1" }),
  ];
  const c = call();
  const sub = await layer.video.submit("general", "video.generate", { prompt: "a wide of the homestead" }, c);
  expect(sub.state).toBe("running");
  if (sub.state !== "running") return;
  expect(await layer.resultOf(c.key)).toBeNull();
  expect(adapters.fal.polls).toHaveLength(0);

  // First run: still working, so the job hands itself back to run after the route's poll interval.
  await t.app.tick();
  const waiting = await getJob(t.db, sub.pollJobId);
  expect(waiting).toMatchObject({ status: "queued", attempts: 0 });
  expect(waiting!.runAfter.getTime()).toBeGreaterThan(Date.now() + 3000);

  // Due again: done, saved, settled.
  await t.db.update(jobs).set({ runAfter: new Date(Date.now() - 1000) }).where(eq(jobs.id, sub.pollJobId));
  await t.app.tick();
  expect((await getJob(t.db, sub.pollJobId))?.status).toBe("done");
  const res = await layer.resultOf(c.key);
  expect(res).toMatchObject({ providerJobId: "fal-job-1", costUsd: 0.5 });
  expect(t.blobs.objects.has(res!.assets[0]!.r2Key!)).toBe(true);
  expect(adapters.fal.submits).toHaveLength(1);
  // Submitting again under the key is free: the saved result.
  expect(await layer.video.submit("general", "video.generate", { prompt: "a wide of the homestead" }, c)).toMatchObject({ state: "done" });
  expect(adapters.fal.submits).toHaveLength(1);
});

test("a parent job waits for its poll job, then is claimable again", async () => {
  const { layer } = t.providers;
  const parent = await enqueue(t.db, { kind: "lessons", subject: "parent-test", idempotencyKey: "parent-test" });
  const sub = await layer.video.submit("general", "video.generate", { prompt: "p" }, { ...call(), parentJobId: parent.id });
  expect(sub.state).toBe("running");
  expect((await getJob(t.db, parent.id))?.pendingChildren).toBe(1);
  await t.app.tick();
  expect((await getJob(t.db, parent.id))?.pendingChildren).toBe(0);
});

test("a call that fails at the provider ends its poll job, and resultOf throws its error", async () => {
  const { layer, adapters } = t.providers;
  adapters.fal.pollScript = [{ state: "failed", message: "runner crashed", chargedUsd: 0 }];
  const c = call();
  const sub = await layer.video.submit("general", "video.generate", { prompt: "p" }, c);
  await t.app.tick();
  if (sub.state !== "running") throw new Error("expected running");
  expect((await getJob(t.db, sub.pollJobId))?.status).toBe("done");
  await expect(layer.resultOf(c.key)).rejects.toBeInstanceOf(ProviderFailed);
});

test("an inline call whose poller went quiet is adopted by a poll job and finished", async () => {
  const { layer, adapters } = t.providers;
  const stop = new AbortController();
  adapters.fal.pollScript = [
    () => {
      stop.abort(new Error("crashed"));
      return { state: "running", providerJobId: "fal-job-1", handle: { id: "fal-job-1" } };
    },
    doneWith(["https://fal.test/late.mp4"]),
  ];
  const c = call();
  await expect(layer.video.generate("general", { prompt: "p" }, { ...c, signal: stop.signal })).rejects.toThrow("crashed");
  // A minute later nothing adopts it: its poller may still be alive.
  await t.app.tick();
  expect(await pollJobs()).toHaveLength(0);
  // Eleven minutes quiet: adopted.
  await t.db.update(providerCalls).set({ updatedAt: new Date(Date.now() - 11 * 60_000) }).where(eq(providerCalls.idempotencyKey, c.key));
  await t.app.tick();
  await t.app.tick();
  expect((await layer.resultOf(c.key))?.assets[0]?.url).toBe("https://fal.test/late.mp4");
  const ledger = await t.db.select().from(spendLedger);
  expect(ledger.map((r) => r.kind)).toEqual(["reserve", "actual"]);
});

test("a dead poll job fails its call at the estimate", async () => {
  const { layer } = t.providers;
  const c = call();
  const sub = await layer.video.submit("general", "video.generate", { prompt: "p" }, c);
  if (sub.state !== "running") throw new Error("expected running");
  const job = (await getJob(t.db, sub.pollJobId))!;
  const note = await providerPollSpec.onDead!(t.app.ctx, { ...job, attempts: 10, lastError: "database down" });
  expect(note).toBe(" The call was settled at its estimate.");
  await expect(layer.resultOf(c.key)).rejects.toThrow("polling stopped after 10 tries: database down");
  expect((await t.db.select().from(spendLedger)).map((r) => [r.kind, r.amountUsd])).toEqual([
    ["reserve", 0.5],
    ["actual", 0.5],
  ]);
  // Safe to run twice.
  expect(await providerPollSpec.onDead!(t.app.ctx, job)).toBe("");
});
