// The routing table: every route names a provider, a model and a price; a
// route serves only its ops; estimates follow the price's unit; the
// per-provider semaphore caps how many calls run at once.
import { expect, test } from "vitest";
import { ProviderRefused, ProviderTimedOut, ProviderRateLimited, ProviderFailed, ProviderError } from "../../shared/providers/errors.ts";
import { DEFAULT_ROUTES, ROUTE_NAMES, PROVIDER_CONCURRENCY, estimateUsd, targetFor, unitsOf } from "../../shared/providers/routes.ts";
import { Semaphore } from "../../shared/providers/semaphore.ts";
import { PROVIDERS } from "../../shared/providers/types.ts";

test("every route names a known provider, a model, a positive price with a unit, and the date it was checked", () => {
  expect(Object.keys(DEFAULT_ROUTES).sort()).toEqual([...ROUTE_NAMES].sort());
  for (const name of ROUTE_NAMES) {
    const r = DEFAULT_ROUTES[name];
    expect(PROVIDERS).toContain(r.provider);
    expect(r.model.length).toBeGreaterThan(0);
    expect(r.price.usd).toBeGreaterThan(0);
    expect(["second", "image", "1k_chars", "minute", "1m_tokens", "gpu_second"]).toContain(r.price.per);
    expect(r.checkedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(r.serves.length).toBeGreaterThan(0);
    expect(r.maxWaitMs).toBeGreaterThan(0);
  }
});

test("the brief's ten routes are all there, and no route has a shadow candidate yet", () => {
  for (const name of ["cheap", "general", "performance", "transform", "wide", "stills", "voice", "music", "sfx", "enhance"]) {
    expect(ROUTE_NAMES).toContain(name);
  }
  expect(ROUTE_NAMES.filter((n) => DEFAULT_ROUTES[n].candidate)).toEqual([]);
});

test("the starting routes follow the November 8 table", () => {
  expect(DEFAULT_ROUTES.cheap).toMatchObject({ provider: "gemini", model: "gemini-omni-1.2-flash", price: { usd: 0.023, per: "second" } });
  expect(DEFAULT_ROUTES.general).toMatchObject({ provider: "fal", model: "alibaba/wan-3.0/text-to-video" });
  expect(DEFAULT_ROUTES.performance).toMatchObject({ provider: "replicate", model: "bytedance/seedance-2.5" });
  expect(DEFAULT_ROUTES.wide).toMatchObject({ provider: "replicate", model: "luma/ray-3.2" });
  expect(DEFAULT_ROUTES.voice).toMatchObject({ provider: "elevenlabs", price: { usd: 0.08, per: "1k_chars" } });
  expect(DEFAULT_ROUTES.enhance.provider).toBe("auphonic");
});

test("an op override swaps the model, merges params and inputs; an op the route doesn't serve is refused", () => {
  const t = targetFor(DEFAULT_ROUTES.general, "video.imageToVideo");
  expect(t.model).toBe("alibaba/wan-3.0/image-to-video");
  expect(t.inputs.image).toBe("start_image_url");
  expect(t.inputs.prompt).toBe("prompt");
  expect(t.params.resolution).toBe("720p");
  expect(targetFor(DEFAULT_ROUTES.general, "video.generate").model).toBe("alibaba/wan-3.0/text-to-video");
  expect(() => targetFor(DEFAULT_ROUTES.general, "video.extend")).toThrow(ProviderRefused);
  expect(() => targetFor(DEFAULT_ROUTES.voice, "video.generate", "voice")).toThrow(/voice route can't do video.generate/);
});

test("units and estimates follow each price's unit", () => {
  expect(unitsOf("second", { durationSec: 8 })).toBe(8);
  expect(unitsOf("second", {})).toBe(5);
  expect(unitsOf("image", { count: 3 })).toBe(3);
  expect(unitsOf("image", {})).toBe(1);
  expect(unitsOf("1k_chars", { text: "x".repeat(2500) })).toBe(2.5);
  expect(unitsOf("minute", { durationSec: 90 })).toBe(1.5);
  expect(unitsOf("1m_tokens", { texts: ["x".repeat(4000)] })).toBeCloseTo(0.001);
  expect(unitsOf("gpu_second", { estimateSec: 120 })).toBe(120);
  expect(estimateUsd({ usd: 0.2312, per: "second" }, { durationSec: 10 })).toBeCloseTo(2.312);
  expect(estimateUsd({ usd: 0.08, per: "1k_chars" }, { text: "x".repeat(500) })).toBeCloseTo(0.04);
});

test("every provider has a concurrency limit", () => {
  for (const p of PROVIDERS) expect(PROVIDER_CONCURRENCY[p]).toBeGreaterThan(0);
});

test("the error types carry the provider and say what kind they are", () => {
  const errs = [
    new ProviderRefused("fal", "no", 422),
    new ProviderRateLimited("fal", "slow down", 5000),
    new ProviderFailed("fal", "boom", 500),
    new ProviderTimedOut("fal", "late"),
  ];
  expect(errs.map((e) => e.kind)).toEqual(["refused", "rate_limited", "failed", "timed_out"]);
  for (const e of errs) {
    expect(e).toBeInstanceOf(ProviderError);
    expect(e.provider).toBe("fal");
  }
  expect((errs[1] as ProviderRateLimited).retryAfterMs).toBe(5000);
});

test("the semaphore lets limit holders in at once and queues the rest in order", async () => {
  const sem = new Semaphore();
  const order: string[] = [];
  const r1 = await sem.acquire("fal", 2);
  const r2 = await sem.acquire("fal", 2);
  const third = sem.acquire("fal", 2).then((r) => (order.push("third"), r));
  const fourth = sem.acquire("fal", 2).then((r) => (order.push("fourth"), r));
  // Another provider isn't held up.
  const other = await sem.acquire("replicate", 1);
  expect(sem.active("fal")).toBe(2);
  expect(sem.waiting("fal")).toBe(2);
  r1();
  const r3 = await third;
  expect(order).toEqual(["third"]);
  r2();
  r3();
  (await fourth)();
  other();
  expect(order).toEqual(["third", "fourth"]);
  expect(sem.active("fal")).toBe(0);
});

test("a wait on the semaphore stops when its signal aborts, and gives up its place", async () => {
  const sem = new Semaphore();
  const held = await sem.acquire("fal", 1);
  const ac = new AbortController();
  const waiting = sem.acquire("fal", 1, ac.signal);
  ac.abort(new Error("stop"));
  await expect(waiting).rejects.toThrow("stop");
  expect(sem.waiting("fal")).toBe(0);
  held();
  const again = await sem.acquire("fal", 1);
  again();
  // Releasing twice does nothing.
  again();
  expect(sem.active("fal")).toBe(0);
});
