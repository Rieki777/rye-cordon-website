// "Maybe spent" is never "spent nothing". Once a request may have reached a
// provider, a stop, a timeout, a crash or a lost job id keeps the call at its
// estimate and it never submits again under its key. Only a call that never
// left (refused, rate limited, stopped before sending) is released. Plus: no
// paid call goes out at a $0 estimate, outputs are capped and media-only,
// the deadline comes after the last poll, and a lost same-key race books nothing.
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { DEFAULT_MONTHLY_BUDGETS } from "../../shared/config.ts";
import type { Db } from "../../shared/db/client.ts";
import { appState, providerCalls, spendLedger } from "../../shared/db/schema.ts";
import { reserve } from "../../shared/ledger.ts";
import { ProviderFailed, ProviderRateLimited, ProviderRefused } from "../../shared/providers/errors.ts";
import { DEFAULT_ROUTES, STALE_SUBMIT_MS, type Routes } from "../../shared/providers/routes.ts";
import type { CallContext } from "../../shared/providers/types.ts";
import { createTestDb } from "../helpers/db.ts";
import { doneWith, makeTestLayer } from "../helpers/fake-providers.ts";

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
  lane: "regen-civics",
  purpose: "shot 1",
  key: `money-${n++}:shot`,
  signal: new AbortController().signal,
  ...over,
});
const ledger = async (key: string) =>
  (await db.select().from(spendLedger))
    .filter((r) => r.idempotencyKey.startsWith(key))
    .map((r) => `${r.kind} ${r.idempotencyKey === key ? "key" : r.idempotencyKey.slice(key.length)} ${r.amountUsd}${r.provisional ? " provisional" : ""}`);
const rowOf = async (key: string) => (await db.select().from(providerCalls)).find((r) => r.idempotencyKey === key);

// ---- 1. A request that may have reached the provider ----------------------

test("a shutdown mid-submit doesn't stop a synchronous call: it finishes on its own timeout and is saved", async () => {
  const { layer, adapters } = makeTestLayer(db);
  const stop = new AbortController();
  adapters.elevenlabs.submitScript = [
    async () => {
      stop.abort(new Error("SIGTERM"));
      return { state: "done", providerJobId: "req-1", outputs: [{ data: Buffer.from("mp3"), contentType: "audio/mpeg" }] };
    },
  ];
  const c = call({ signal: stop.signal });
  const res = await layer.sfx.generate({ prompt: "temple wind", durationSec: 10 }, c);
  expect(res.assets[0]?.r2Key).toMatch(/\/0\.mp3$/);
  // The adapter's own signal never followed the shutdown.
  expect(adapters.elevenlabs.signals[0]?.aborted).toBe(false);
  expect(await ledger(c.key)).toEqual(["reserve key 0.02", "actual key 0.02"]);
});

test("a submit that times out once sent is failed at its estimate, and its key never submits again", async () => {
  const routes: Routes = { ...DEFAULT_ROUTES, sfx: { ...DEFAULT_ROUTES.sfx, submitTimeoutMs: 20 } };
  const { layer, adapters } = makeTestLayer(db, { routes });
  adapters.elevenlabs.submitScript = [
    () =>
      new Promise((_, reject) => {
        const s = adapters.elevenlabs.signals.at(-1);
        s?.addEventListener("abort", () => reject(s.reason), { once: true });
      }),
  ];
  const c = call();
  const err = await layer.sfx.generate({ prompt: "p", durationSec: 30 }, c).catch((e: unknown) => e);
  expect(err).toBeInstanceOf(ProviderFailed);
  expect((err as Error).message).toContain("may have run");
  expect((await rowOf(c.key))?.status).toBe("failed");
  expect(await ledger(c.key)).toEqual(["reserve key 0.06", "actual key 0.06"]);
  await expect(layer.sfx.generate({ prompt: "p", durationSec: 30 }, c)).rejects.toBeInstanceOf(ProviderFailed);
  expect(adapters.elevenlabs.submits).toHaveLength(1);
});

test("a call stopped before anything was sent spends nothing", async () => {
  const { layer, adapters } = makeTestLayer(db);
  const stop = new AbortController();
  stop.abort(new Error("SIGTERM"));
  const c = call({ signal: stop.signal });
  await expect(layer.sfx.generate({ prompt: "p", durationSec: 5 }, c)).rejects.toThrow("SIGTERM");
  expect(adapters.elevenlabs.submits).toHaveLength(0);
  expect(await ledger(c.key)).toEqual([]);
});

// ---- 2. A run that died mid-submit -------------------------------------------

async function staleSubmitting(key: string, minutesAgo: number) {
  const { layer, adapters, clock } = makeTestLayer(db);
  const r = await reserve({ db, timeZone: "America/Los_Angeles", budgets: DEFAULT_MONTHLY_BUDGETS }, { lane: "regen-civics", provider: "fal", estimateUsd: 0.5, key }, clock.now);
  const then = new Date(clock.now.getTime() - minutesAgo * 60_000);
  await db.insert(providerCalls).values({
    id: `01STALE${String(n++).padStart(19, "0")}`,
    idempotencyKey: key,
    laneId: "regen-civics",
    purpose: "shot 1",
    route: "general",
    provider: "fal",
    model: "alibaba/wan-3.0/text-to-video",
    op: "video.generate",
    mode: "inline",
    status: "submitting",
    ledgerKey: r.key,
    estimateUsd: 0.5,
    createdAt: then,
    updatedAt: then,
  });
  return { layer, adapters, clock };
}

test("a row left submitting by a run that died is failed at its estimate, never resubmitted", async () => {
  const c = call();
  const { layer, adapters } = await staleSubmitting(c.key, STALE_SUBMIT_MS / 60_000 + 1);
  const err = await layer.video.generate("general", { prompt: "p" }, c).catch((e: unknown) => e);
  expect(err).toBeInstanceOf(ProviderFailed);
  expect((err as Error).message).toContain("may have reached fal");
  expect(adapters.fal.submits).toHaveLength(0);
  expect(await ledger(c.key)).toEqual(["reserve key 0.5", "actual key 0.5"]);
  await expect(layer.video.generate("general", { prompt: "p" }, c)).rejects.toBeInstanceOf(ProviderFailed);
  expect(await ledger(c.key)).toHaveLength(2);
});

test("the sweep fails stale submitting rows too, so no reservation stays open", async () => {
  const c = call();
  const { layer, clock } = await staleSubmitting(c.key, STALE_SUBMIT_MS / 60_000 + 1);
  expect(await layer.failStaleSubmits(clock.now)).toBe(1);
  expect((await rowOf(c.key))?.status).toBe("failed");
  expect(await ledger(c.key)).toEqual(["reserve key 0.5", "actual key 0.5"]);
  expect(await layer.failStaleSubmits(clock.now)).toBe(0);
});

test("the stale window is longer than any route's submit timeout", () => {
  for (const [name, r] of Object.entries(DEFAULT_ROUTES)) expect(r.submitTimeoutMs, name).toBeLessThan(STALE_SUBMIT_MS);
});

test("a job id that can't be saved is retried, then the call fails at its estimate and Rye hears once", async () => {
  const alerts: [string, string][] = [];
  const { layer, adapters } = makeTestLayer(db, { alert: async (key, text) => void alerts.push([key, text]) });
  // Too long for its column, so every write of it fails.
  adapters.fal.submitScript = [{ state: "running", providerJobId: "x".repeat(300), handle: { id: "x" } }];
  const c = call();
  const err = await layer.video.generate("general", { prompt: "p" }, c).catch((e: unknown) => e);
  expect(err).toBeInstanceOf(ProviderFailed);
  expect((err as Error).message).toContain("couldn't be saved");
  expect((await rowOf(c.key))?.status).toBe("failed");
  expect(await ledger(c.key)).toEqual(["reserve key 0.5", "actual key 0.5"]);
  expect(alerts).toHaveLength(1);
  expect(alerts[0]?.[1]).toContain("kept at its estimate");
  expect(adapters.fal.polls).toHaveLength(0);
});

// ---- 3. Zero estimates ----------------------------------------------------------

test("a paid call with nothing to price is refused before any money moves", async () => {
  const { layer, adapters } = makeTestLayer(db);
  const c = call();
  await expect(layer.sfx.generate({ prompt: "p", durationSec: 0 }, c)).rejects.toThrow(/can't price/);
  await expect(layer.image.generate({ prompt: "p", count: 0 }, call())).rejects.toBeInstanceOf(ProviderRefused);
  expect(adapters.elevenlabs.submits).toHaveLength(0);
  expect(await ledger(c.key)).toEqual([]);
});

test("music with no length is priced and made at 30 seconds", async () => {
  const { layer, adapters } = makeTestLayer(db);
  adapters.elevenlabs.submitScript = [{ state: "done", providerJobId: "s", outputs: [{ data: Buffer.from("mp3"), contentType: "audio/mpeg" }] }];
  const c = call();
  const res = await layer.music.compose({ prompt: "harp bed" }, c);
  expect(res.estimateUsd).toBeCloseTo(0.075);
  expect(adapters.elevenlabs.submits[0]?.input.durationSec).toBe(30);
});

test("isolation is priced at the input's real length from ffprobe; with no length to be had it is refused", async () => {
  const probed: string[] = [];
  const { layer, adapters } = makeTestLayer(db, {
    probeDurationSec: async (url) => {
      probed.push(url);
      return 150;
    },
  });
  adapters.elevenlabs.submitScript = [{ state: "done", providerJobId: "i", outputs: [{ data: Buffer.from("mp3"), contentType: "audio/mpeg" }] }];
  // The caller said 10 s; the file is 150 s, and that is what it costs.
  const res = await layer.voice.isolate({ audio: { r2Key: "inbox/raw.wav" }, durationSec: 10 }, call());
  expect(probed).toEqual(["https://r2.test/inbox/raw.wav?ttl=43200"]);
  expect(res.estimateUsd).toBeCloseTo(0.3);

  const blind = makeTestLayer(db, { probeDurationSec: async () => Promise.reject(new Error("no ffprobe")) });
  await expect(blind.layer.voice.isolate({ audio: { r2Key: "inbox/raw.wav" } }, call())).rejects.toThrow(/can't price/);
  // A link we don't hold isn't probed: its length must be given.
  await expect(blind.layer.voice.isolate({ audio: { url: "https://x.test/a.wav" } }, call())).rejects.toThrow(/can't price/);
  const given = await blind.layer.voice.isolate({ audio: { url: "https://x.test/a.wav" }, durationSec: 60 }, call()).catch((e: unknown) => e);
  expect(given).not.toBeInstanceOf(ProviderRefused);
  expect(blind.adapters.elevenlabs.submits).toHaveLength(1);
});

test("a tiny but real estimate is booked at a millionth of a dollar, not at zero", async () => {
  const { layer, adapters } = makeTestLayer(db);
  adapters.gemini.submitScript = [{ state: "done", providerJobId: null, outputs: [], data: [[0.1]] }];
  const c = call();
  const res = await layer.embed.embed({ texts: ["hi"] }, c);
  expect(res.estimateUsd).toBe(0.000001);
  expect(await ledger(c.key)).toEqual(["reserve key 0.000001", "actual key 0.000001"]);
});

// ---- 4. Outputs -------------------------------------------------------------------

test("an output over the cap, or that isn't media, fails the call at its cost", async () => {
  const { layer, adapters } = makeTestLayer(db, { downloadCaps: { video: 10, audio: 10, image: 10 } });
  adapters.fal.files.set("https://fal.test/big.mp4", { body: Buffer.alloc(64), contentType: "video/mp4" });
  adapters.fal.pollScript = [doneWith(["https://fal.test/big.mp4"])];
  const c = call();
  await expect(layer.video.generate("general", { prompt: "p" }, c)).rejects.toThrow("cap");
  expect((await rowOf(c.key))?.status).toBe("failed");
  expect(await ledger(c.key)).toEqual(["reserve key 0.5", "actual key 0.5"]);

  const page = makeTestLayer(db);
  page.adapters.fal.files.set("https://fal.test/oops", { body: Buffer.from("<html>"), contentType: "text/html" });
  page.adapters.fal.pollScript = [doneWith(["https://fal.test/oops"])];
  await expect(page.layer.video.generate("general", { prompt: "p" }, call())).rejects.toThrow("isn't media");
});

// ---- 5. The deadline comes after the last poll -------------------------------

test("a job that finishes on the poll at its deadline is kept, not cancelled", async () => {
  const { layer, adapters } = makeTestLayer(db);
  const running = { state: "running" as const, providerJobId: "fal-job-1", handle: { id: "fal-job-1" } };
  // 240 polls at 5 s reach the 20-minute deadline; the 241st finds it done.
  adapters.fal.pollScript = [...Array.from({ length: 240 }, () => running), doneWith(["https://fal.test/late.mp4"])];
  const res = await layer.video.generate("general", { prompt: "p" }, call());
  expect(res.assets[0]?.url).toBe("https://fal.test/late.mp4");
  expect(adapters.fal.cancels).toHaveLength(0);
});

// ---- 7. Same-key race ----------------------------------------------------------------

test("the loser of a same-key race books nothing; when the winner is refused, the key is released clean", async () => {
  const { layer, adapters } = makeTestLayer(db);
  let open!: () => void;
  const gate = new Promise<void>((r) => (open = r));
  adapters.fal.submitScript = [
    async () => {
      await gate;
      throw new ProviderRefused("fal", "fal 422: no", 422);
    },
  ];
  const c = call();
  const runs = [1, 2].map(() => layer.video.generate("general", { prompt: "p" }, c).catch((e: unknown) => e));
  // The winner waits at the gate, so whichever settles first lost the race.
  const loser = await Promise.race(runs);
  open();
  const both = await Promise.all(runs);
  expect(loser).toBeInstanceOf(ProviderRateLimited);
  expect(both.filter((e) => e instanceof ProviderRefused)).toHaveLength(1);
  expect(adapters.fal.submits).toHaveLength(1);
  expect(await ledger(c.key)).toEqual(["reserve key 0.5", "release key 0.5"]);
});
