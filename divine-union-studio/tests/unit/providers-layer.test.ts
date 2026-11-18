// The provider layer over fake adapters: spend is reserved before every
// submit and settled after; a retry polls the saved job id and never pays
// twice; errors come out as the four types; outputs land in R2; the
// semaphore caps a provider; shadow mode runs both; no Auphonic key is a no-op.
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { BudgetExceeded } from "../../shared/budget.ts";
import type { Db } from "../../shared/db/client.ts";
import { appState, providerCalls, spendLedger } from "../../shared/db/schema.ts";
import { setBudget } from "../../shared/ledger.ts";
import { ProviderFailed, ProviderRateLimited, ProviderRefused, ProviderTimedOut } from "../../shared/providers/errors.ts";
import { DEFAULT_ROUTES, type Routes } from "../../shared/providers/routes.ts";
import type { CallContext } from "../../shared/providers/types.ts";
import { createTestDb } from "../helpers/db.ts";
import { doneWith, makeTestLayer } from "../helpers/fake-providers.ts";
import { DEFAULT_MONTHLY_BUDGETS } from "../../shared/config.ts";

let db: Db;
let drop: () => Promise<void>;
beforeAll(async () => {
  ({ db, drop } = await createTestDb());
});
afterAll(() => drop());
beforeEach(async () => {
  await db.delete(spendLedger);
  await db.delete(providerCalls);
  await db.delete(appState);
});

let n = 0;
const call = (over: Partial<CallContext> = {}): CallContext => ({
  lane: "seeds",
  purpose: "shot 1",
  key: `job-${n++}:shot-1`,
  signal: new AbortController().signal,
  subject: "src-1",
  ...over,
});

const ledger = async (key?: string) => {
  const rows = await db.select().from(spendLedger);
  return rows
    .filter((r) => !key || r.idempotencyKey.startsWith(key))
    .map((r) => ({ kind: r.kind, key: r.idempotencyKey, usd: r.amountUsd, provisional: r.provisional }));
};

test("a video call reserves its estimate before submitting, polls the job, copies the output to R2 and settles", async () => {
  const { layer, adapters, blobs } = makeTestLayer(db);
  const c = call();
  const atSubmit: unknown[] = [];
  adapters.replicate.submitScript = [
    async () => {
      atSubmit.push(await ledger(c.key));
      return { state: "running", providerJobId: "pred-1", handle: { id: "pred-1" } };
    },
  ];
  adapters.replicate.pollScript = [{ state: "running", providerJobId: "pred-1", handle: { id: "pred-1" } }, doneWith(["https://replicate.test/out.mp4"], { providerJobId: "pred-1" })];
  const res = await layer.video.generate("performance", { prompt: "the RV at dawn", durationSec: 10 }, c);
  // Reserved at Seedance's $0.2312/s for 10 s, before the submit.
  expect(atSubmit).toEqual([[{ kind: "reserve", key: c.key, usd: 2.312, provisional: false }]]);
  expect(adapters.replicate.submits).toHaveLength(1);
  expect(adapters.replicate.submits[0]).toMatchObject({ op: "video.generate", model: "bytedance/seedance-2.5", input: { prompt: "the RV at dawn", durationSec: 10 } });
  expect(adapters.replicate.polls).toHaveLength(2);
  expect(res).toMatchObject({ route: "performance", provider: "replicate", model: "bytedance/seedance-2.5", providerJobId: "pred-1", costUsd: 2.312, estimateUsd: 2.312 });
  expect(res.assets).toEqual([{ r2Key: `providers/seeds/${res.callId}/0.mp4`, url: "https://replicate.test/out.mp4", contentType: "video/mp4" }]);
  expect(blobs.objects.get(`providers/seeds/${res.callId}/0.mp4`)?.body.toString()).toBe("media:https://replicate.test/out.mp4");
  // Replicate reports no cost: settled at the estimate.
  expect(await ledger(c.key)).toEqual([
    { kind: "reserve", key: c.key, usd: 2.312, provisional: false },
    { kind: "actual", key: c.key, usd: 2.312, provisional: false },
  ]);
});

test("a reported cost or usage settles the call at the real amount", async () => {
  const { layer, adapters } = makeTestLayer(db);
  adapters.elevenlabs.submitScript = [{ state: "done", providerJobId: "req-1", outputs: [{ data: Buffer.from("mp3"), contentType: "audio/mpeg" }], units: 0.5 }];
  const c = call({ lane: "rye" });
  await setBudget({ db, budgets: DEFAULT_MONTHLY_BUDGETS }, "rye", 5);
  const res = await layer.voice.tts({ text: "x".repeat(1000), voiceId: "v1" }, c);
  // 1,000 characters estimated at $0.08; 500 reported, so $0.04.
  expect(res.costUsd).toBeCloseTo(0.04);
  expect(res.assets[0]).toMatchObject({ r2Key: `providers/rye/${res.callId}/0.mp3`, url: null, contentType: "audio/mpeg" });
  adapters.gemini.submitScript = [{ state: "done", providerJobId: null, outputs: [], data: [[0.1, 0.2]], costUsd: 0.000123 }];
  const e = await layer.embed.embed({ texts: ["hello"] }, call());
  expect(e.data).toEqual([[0.1, 0.2]]);
  expect(e.costUsd).toBeCloseTo(0.000123);
});

test("a retry after a crash polls the saved job id and never submits or reserves again", async () => {
  const { layer, adapters } = makeTestLayer(db);
  const c = call();
  const stop = new AbortController();
  adapters.fal.pollScript = [
    () => {
      stop.abort(new Error("shutdown"));
      return { state: "running", providerJobId: "fal-job-1", handle: { id: "fal-job-1" } };
    },
  ];
  await expect(layer.video.generate("general", { prompt: "a forest garden" }, { ...c, signal: stop.signal })).rejects.toThrow("shutdown");
  const [row] = await db.select().from(providerCalls);
  expect(row).toMatchObject({ status: "running", providerJobId: "fal-job-1", idempotencyKey: c.key });
  // The reservation stays open while the job runs on.
  expect((await ledger(c.key)).map((r) => r.kind)).toEqual(["reserve"]);

  adapters.fal.pollScript = [doneWith(["https://fal.test/v.mp4"], { providerJobId: "fal-job-1" })];
  const res = await layer.video.generate("general", { prompt: "a forest garden" }, c);
  expect(adapters.fal.submits).toHaveLength(1);
  expect(res.providerJobId).toBe("fal-job-1");
  expect((await ledger(c.key)).map((r) => r.kind)).toEqual(["reserve", "actual"]);

  // Done is done: the same key hands back the saved result, free.
  const again = await layer.video.generate("general", { prompt: "a forest garden" }, c);
  expect(again).toEqual(res);
  expect(adapters.fal.submits).toHaveLength(1);
  expect(await ledger(c.key)).toHaveLength(2);
});

test("a refusal releases the reservation, and the same key may submit again", async () => {
  const { layer, adapters } = makeTestLayer(db);
  const c = call();
  adapters.fal.submitScript = [new ProviderRefused("fal", "fal 422: prompt too long", 422), { state: "running", providerJobId: "fal-2", handle: { id: "fal-2" } }];
  await expect(layer.video.generate("general", { prompt: "p" }, c)).rejects.toBeInstanceOf(ProviderRefused);
  expect((await ledger(c.key)).map((r) => r.kind)).toEqual(["reserve", "release"]);
  expect((await db.select().from(providerCalls))[0]).toMatchObject({ status: "refused", errorKind: "refused", errorStatus: 422 });
  await layer.video.generate("general", { prompt: "p" }, c);
  expect(adapters.fal.submits).toHaveLength(2);
  // The second try is booked as key#2.
  expect((await ledger(c.key)).map((r) => `${r.kind} ${r.key}`)).toEqual([
    `reserve ${c.key}`,
    `release ${c.key}`,
    `reserve ${c.key}#2`,
    `actual ${c.key}#2`,
  ]);
});

test("a rate limit releases the reservation and says how long to wait", async () => {
  const { layer, adapters } = makeTestLayer(db);
  const c = call();
  adapters.fal.submitScript = [new ProviderRateLimited("fal", "fal 429: slow down", 12_000)];
  const err = await layer.video.generate("general", { prompt: "p" }, c).catch((e: unknown) => e);
  expect(err).toBeInstanceOf(ProviderRateLimited);
  expect((err as ProviderRateLimited).retryAfterMs).toBe(12_000);
  expect((await ledger(c.key)).map((r) => r.kind)).toEqual(["reserve", "release"]);
});

test("a 5xx at submit keeps the estimate, and the same key never pays again: it rethrows", async () => {
  const { layer, adapters } = makeTestLayer(db);
  const c = call();
  adapters.replicate.submitScript = [new ProviderFailed("replicate", "replicate 502: bad gateway", 502)];
  await expect(layer.video.generate("wide", { prompt: "p", durationSec: 5 }, c)).rejects.toThrow("replicate 502");
  expect(await ledger(c.key)).toEqual([
    { kind: "reserve", key: c.key, usd: 0.3, provisional: false },
    { kind: "actual", key: c.key, usd: 0.3, provisional: false },
  ]);
  const again = await layer.video.generate("wide", { prompt: "p", durationSec: 5 }, c).catch((e: unknown) => e);
  expect(again).toBeInstanceOf(ProviderFailed);
  expect((again as ProviderFailed).message).toContain("replicate 502");
  expect(adapters.replicate.submits).toHaveLength(1);
  expect(await ledger(c.key)).toHaveLength(2);
});

test("a job that fails at the provider settles at the estimate (fal: at nothing) and names the job", async () => {
  const { layer, adapters } = makeTestLayer(db);
  const r = call();
  adapters.replicate.pollScript = [{ state: "failed", message: "NSFW content detected" }];
  const err = await layer.video.generate("wide", { prompt: "p" }, r).catch((e: unknown) => e);
  expect(err).toBeInstanceOf(ProviderFailed);
  expect((err as ProviderFailed).providerJobId).toBe("replicate-job-1");
  expect((err as ProviderFailed).message).toContain("NSFW");
  expect((await ledger(r.key)).at(-1)).toMatchObject({ kind: "actual", usd: 0.3 });

  const f = call();
  adapters.fal.pollScript = [{ state: "failed", message: "runner crashed", chargedUsd: 0 }];
  await expect(layer.video.generate("general", { prompt: "p" }, f)).rejects.toBeInstanceOf(ProviderFailed);
  expect((await ledger(f.key)).at(-1)).toMatchObject({ kind: "actual", usd: 0 });
});

test("past the route's deadline the job is cancelled, settled at its estimate and timed out", async () => {
  const { layer, adapters } = makeTestLayer(db);
  const c = call();
  adapters.fal.pollScript = [{ state: "running", providerJobId: "fal-job-1", handle: { id: "fal-job-1" } }];
  const err = await layer.video.generate("general", { prompt: "p" }, c).catch((e: unknown) => e);
  expect(err).toBeInstanceOf(ProviderTimedOut);
  expect(adapters.fal.cancels).toEqual([{ id: "fal-job-1" }]);
  // 20 minutes at 5-second polls.
  expect(adapters.fal.polls.length).toBe(240);
  expect((await db.select().from(providerCalls))[0]).toMatchObject({ status: "timed_out", costUsd: 0.5 });
  expect((await ledger(c.key)).map((r) => r.kind)).toEqual(["reserve", "actual"]);
  // A timed-out call never submits again under its key.
  await expect(layer.video.generate("general", { prompt: "p" }, c)).rejects.toBeInstanceOf(ProviderTimedOut);
  expect(adapters.fal.submits).toHaveLength(1);
});

test("over the lane's budget nothing is submitted and nothing is written", async () => {
  const { layer, adapters } = makeTestLayer(db);
  const c = call({ lane: "rye" });
  await expect(layer.video.generate("performance", { prompt: "p", durationSec: 10 }, c)).rejects.toBeInstanceOf(BudgetExceeded);
  expect(adapters.replicate.submits).toHaveLength(0);
  expect(await db.select().from(providerCalls)).toHaveLength(0);
  expect(await ledger()).toHaveLength(0);
});

test("a provider with no key, or an op the route can't do, is refused before any money moves", async () => {
  const { layer } = makeTestLayer(db, { without: ["fal"] });
  await expect(layer.video.generate("general", { prompt: "p" }, call())).rejects.toThrow("fal isn't set up: set FAL_KEY");
  await expect(layer.video.extend("general", { prompt: "p" }, call())).rejects.toThrow("The general route can't do video.extend");
  await expect(layer.video.generate("nowhere", { prompt: "p" }, call())).rejects.toThrow('No route "nowhere"');
  expect(await ledger()).toHaveLength(0);
  expect(layer.configured("fal")).toBe(false);
  expect(layer.configured("replicate")).toBe(true);
});

test("with no Auphonic key, enhance hands the input back, free and unrecorded", async () => {
  const { layer } = makeTestLayer(db, { without: ["auphonic"] });
  const res = await layer.enhance.clean({ audio: { r2Key: "inbox/a.wav" }, durationSec: 60 }, call());
  expect(res).toMatchObject({ skipped: true, provider: "auphonic", costUsd: 0, assets: [{ r2Key: "inbox/a.wav", url: null, contentType: null }] });
  expect(await ledger()).toHaveLength(0);
  expect(await db.select().from(providerCalls)).toHaveLength(0);
});

test("with a key, enhance runs through Auphonic like any other call", async () => {
  const { layer, adapters } = makeTestLayer(db);
  adapters.auphonic.pollScript = [doneWith(["https://auphonic.test/out.wav"], { units: 1.2 })];
  const res = await layer.enhance.clean({ audio: { r2Key: "inbox/a.wav" }, durationSec: 60 }, call());
  expect(adapters.auphonic.submits[0]?.input.audio).toBe("https://r2.test/inbox/a.wav?ttl=43200");
  expect(res.skipped).toBeUndefined();
  expect(res.costUsd).toBeCloseTo((1.2 * 1.22) / 60);
});

test("an image with refs runs the route's edit model, with the refs as presigned R2 links", async () => {
  const { layer, adapters } = makeTestLayer(db);
  adapters.fal.submitScript = [{ state: "done", providerJobId: "r1", outputs: [{ url: "https://fal.test/a.png", contentType: "image/png" }] }];
  const res = await layer.image.generate({ prompt: "the priestess", refs: [{ r2Key: "bible/p.png" }, { url: "https://x.test/y.png" }] }, call());
  expect(adapters.fal.submits[0]).toMatchObject({
    op: "image.withRefs",
    model: "bytedance/seedream/v5/pro/edit",
    input: { refs: ["https://r2.test/bible/p.png?ttl=43200", "https://x.test/y.png"] },
    inputs: { prompt: "prompt", refs: "image_urls" },
  });
  expect(res.assets[0]?.r2Key).toMatch(/\/0\.png$/);
  expect(res.costUsd).toBeCloseTo(0.04);
});

test("the semaphore holds a provider to its limit across concurrent calls", async () => {
  const { layer, adapters } = makeTestLayer(db, { concurrency: { fal: 1 } });
  let inFlight = 0;
  let most = 0;
  adapters.fal.submitScript = [
    async () => {
      inFlight++;
      most = Math.max(most, inFlight);
      await new Promise((r) => setTimeout(r, 30));
      inFlight--;
      return { state: "done", providerJobId: "x", outputs: [] };
    },
  ];
  await Promise.all([1, 2, 3].map(() => layer.video.generate("general", { prompt: "p" }, call())));
  expect(adapters.fal.submits).toHaveLength(3);
  expect(most).toBe(1);
});

test("a stop mid-submit leaves the reservation open; the retry books it provisionally and submits again", async () => {
  const { layer, adapters } = makeTestLayer(db);
  const c = call();
  const stop = new AbortController();
  adapters.fal.submitScript = [
    () => {
      stop.abort(new Error("lost the lease"));
      throw stop.signal.reason;
    },
    { state: "done", providerJobId: "y", outputs: [] },
  ];
  await expect(layer.video.generate("general", { prompt: "p" }, { ...c, signal: stop.signal })).rejects.toThrow("lost the lease");
  expect((await db.select().from(providerCalls))[0]?.status).toBe("interrupted");
  await layer.video.generate("general", { prompt: "p" }, c);
  expect(await ledger(c.key)).toEqual([
    { kind: "reserve", key: c.key, usd: 0.5, provisional: false },
    { kind: "actual", key: c.key, usd: 0.5, provisional: true },
    { kind: "reserve", key: `${c.key}#2`, usd: 0.5, provisional: false },
    { kind: "actual", key: `${c.key}#2`, usd: 0.5, provisional: false },
  ]);
});

test("a call another run is submitting right now is not submitted twice", async () => {
  const { layer, adapters, clock } = makeTestLayer(db);
  const c = call();
  await db.insert(providerCalls).values({
    id: "01JTESTSUBMITTING000000000",
    idempotencyKey: c.key,
    laneId: "seeds",
    purpose: "shot 1",
    route: "general",
    provider: "fal",
    model: "alibaba/wan-3.0/text-to-video",
    op: "video.generate",
    mode: "inline",
    status: "submitting",
    estimateUsd: 0.5,
    createdAt: clock.now,
    updatedAt: clock.now,
  });
  await expect(layer.video.generate("general", { prompt: "p" }, c)).rejects.toBeInstanceOf(ProviderRateLimited);
  expect(adapters.fal.submits).toHaveLength(0);
});

test("shadow mode runs the route and its candidate, both through the ledger, and tags each result", async () => {
  const routes: Routes = {
    ...DEFAULT_ROUTES,
    performance: {
      ...DEFAULT_ROUTES.performance,
      candidate: { provider: "fal", model: "kling/v4/text-to-video", inputs: { prompt: "prompt" }, price: { usd: 0.157, per: "second" } },
    },
  };
  const { layer, adapters } = makeTestLayer(db, { routes });
  adapters.fal.pollScript = [{ state: "failed", message: "candidate broke", chargedUsd: 0 }];
  const c = call();
  const out = await layer.runWithShadow("performance", "video.generate", { prompt: "p", durationSec: 5 }, c);
  expect(out.primary).toMatchObject({ role: "primary", provider: "replicate", model: "bytedance/seedance-2.5", ok: true });
  expect(out.candidate).toMatchObject({ role: "candidate", provider: "fal", model: "kling/v4/text-to-video", ok: false });
  expect(out.candidate && !out.candidate.ok && out.candidate.error).toBeInstanceOf(ProviderFailed);
  const keys = (await ledger(c.key)).filter((r) => r.kind === "reserve").map((r) => `${r.key} ${r.usd}`);
  expect(keys.sort()).toEqual([`${c.key} 1.156`, `${c.key}:shadow 0.785`]);
  // No candidate: just the route.
  const plain = await makeTestLayer(db).layer.runWithShadow("wide", "video.generate", { prompt: "p" }, call());
  expect(plain.candidate).toBeNull();
  expect(plain.primary.ok).toBe(true);
});
