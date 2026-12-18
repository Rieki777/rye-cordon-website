// WP 1.3: the real Modal adapter (tier D) on a fake fetch, and the stub it
// replaces only when every key is set.
import { afterAll, beforeAll, expect, test } from "vitest";
import { spendLedger } from "../../shared/db/schema.ts";
import type { Db } from "../../shared/db/client.ts";
import { createTestDb } from "../helpers/db.ts";
import { makeTestLayer } from "../helpers/fake-providers.ts";
import { ModalAdapter, ModalStub } from "../../shared/providers/adapters/modal.ts";
import type { AdapterRequest } from "../../shared/providers/adapter.ts";
import { ProviderRefused } from "../../shared/providers/errors.ts";
import { buildAdapters, providerKeysFrom, secretsOf } from "../../shared/providers/index.ts";

const signal = () => new AbortController().signal;
const req = (over: Partial<AdapterRequest["input"]> = {}): AdapterRequest => ({
  op: "gpu.run",
  model: "l4",
  params: {},
  inputs: {},
  input: { app: "voice-enhance", fn: "enhance", input: { audio_url: "https://acct.r2.cloudflarestorage.com/a.flac" }, estimateSec: 40, ...over },
  pricePer: "gpu_second",
});

function fakeFetch(answers: ((url: string, init: RequestInit) => Response)[]) {
  const calls: { url: string; init: RequestInit }[] = [];
  const f = (async (url: string | URL, init: RequestInit = {}) => {
    calls.push({ url: String(url), init });
    const next = answers[Math.min(calls.length - 1, answers.length - 1)]!;
    return next(String(url), init);
  }) as typeof fetch;
  return { f, calls };
}

test("without the workspace and proxy token, Modal stays the stub and refuses before any money moves", async () => {
  const keys = providerKeysFrom({ MODAL_TOKEN_ID: "a", MODAL_TOKEN_SECRET: "b" });
  expect(buildAdapters(keys).modal).toBeInstanceOf(ModalStub);
  await expect(new ModalStub().submit()).rejects.toBeInstanceOf(ProviderRefused);
  const all = providerKeysFrom({ MODAL_TOKEN_ID: "a", MODAL_TOKEN_SECRET: "b", MODAL_WORKSPACE: "rye", MODAL_PROXY_TOKEN_ID: "wk-1234", MODAL_PROXY_TOKEN_SECRET: "ws-5678" });
  expect(buildAdapters(all).modal).toBeInstanceOf(ModalAdapter);
  expect(secretsOf(all)).toEqual(expect.arrayContaining(["wk-1234", "ws-5678"]));
});

test("submit posts the function and input with the proxy auth headers; poll waits on 202, then takes the audio and its GPU seconds", async () => {
  const { f, calls } = fakeFetch([
    () => Response.json({ call_id: "fc-01" }),
    () => new Response(JSON.stringify({ state: "running" }), { status: 202, headers: { "content-type": "application/json" } }),
    () => new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { "content-type": "audio/flac", "x-gpu-seconds": "37.5" } }),
  ]);
  const m = new ModalAdapter({ workspace: "rye", proxyTokenId: "wk-1234", proxyTokenSecret: "ws-5678", fetchImpl: f });
  const sub = await m.submit(req(), signal());
  expect(sub).toMatchObject({ state: "running", providerJobId: "fc-01" });
  expect(calls[0]!.url).toBe("https://rye--voice-enhance.modal.run/submit");
  expect(calls[0]!.init.headers).toMatchObject({ "Modal-Key": "wk-1234", "Modal-Secret": "ws-5678" });
  expect(JSON.parse(String(calls[0]!.init.body))).toEqual({ fn: "enhance", input: { audio_url: "https://acct.r2.cloudflarestorage.com/a.flac" } });
  expect((await m.poll(sub.handle, signal())).state).toBe("running");
  const done = await m.poll(sub.handle, signal());
  expect(done).toMatchObject({ state: "done", providerJobId: "fc-01", units: 37.5 });
  expect(calls[2]!.url).toBe("https://rye--voice-enhance.modal.run/result/fc-01");
});

test("input links go only to R2, https; a result over the size cap is failed, not read", async () => {
  const { f, calls } = fakeFetch([() => new Response(new Uint8Array(10), { status: 200, headers: { "content-type": "audio/flac", "content-length": "999999999" } })]);
  const m = new ModalAdapter({ workspace: "rye", proxyTokenId: "wk-1234", proxyTokenSecret: "ws-5678", fetchImpl: f, maxBytes: 1000 });
  await expect(m.submit(req({ input: { audio_url: "https://evil.example/a.flac" } }), signal())).rejects.toThrow("on R2 only");
  await expect(m.submit(req({ input: { audio_url: "http://acct.r2.cloudflarestorage.com/a.flac" } }), signal())).rejects.toThrow("on R2 only");
  expect(calls).toHaveLength(0);
  const polled = await m.poll({ app: "voice-enhance", callId: "fc-9" }, signal());
  expect(polled).toMatchObject({ state: "failed" });
  expect((polled as { message: string }).message).toMatch(/over the 1000 cap/);
});

test("a failed job is failed with its reason, keys scrubbed; an unknown app or op is refused before a request", async () => {
  const { f, calls } = fakeFetch([() => Response.json({ state: "failed", error: "CUDA out of memory with wk-1234" })]);
  const m = new ModalAdapter({ workspace: "rye", proxyTokenId: "wk-1234", proxyTokenSecret: "ws-5678", fetchImpl: f });
  const failed = await m.poll({ app: "voice-enhance", callId: "fc-02" }, signal());
  expect(failed).toEqual({ state: "failed", message: "Modal: CUDA out of memory with [key]" });
  await expect(m.submit(req({ app: "mattes" }), signal())).rejects.toThrow('no deployed app "mattes"');
  await expect(m.submit({ ...req(), op: "voice.tts" }, signal())).rejects.toBeInstanceOf(ProviderRefused);
  expect(calls).toHaveLength(1);
});

test("the Blender station: a failed call's GPU seconds come back as units; a call is cancelled through /cancel, voice-enhance's isn't", async () => {
  const { f, calls } = fakeFetch([
    () => Response.json({ state: "failed", error: "scene error: no color 'teal'", gpu_seconds: 12.5 }),
    () => Response.json({ state: "failed", error: "lost" }),
    () => Response.json({ ok: true }),
  ]);
  const m = new ModalAdapter({ workspace: "rye", proxyTokenId: "wk-1234", proxyTokenSecret: "ws-5678", fetchImpl: f });
  expect(await m.poll({ app: "blender-render", callId: "fc-7", per: "gpu_second" }, signal())).toEqual({ state: "failed", message: "Modal: scene error: no color 'teal'", units: 12.5 });
  expect(await m.poll({ app: "blender-render", callId: "fc-8", per: "gpu_second" }, signal())).toEqual({ state: "failed", message: "Modal: lost" });
  await m.cancel({ app: "voice-enhance", callId: "fc-1" }, signal());
  await m.cancel({ app: "blender-render", callId: "fc-8" }, signal());
  expect(calls.map((c) => [c.init.method ?? "GET", c.url])).toEqual([
    ["GET", "https://rye--blender-render.modal.run/result/fc-7"],
    ["GET", "https://rye--blender-render.modal.run/result/fc-8"],
    ["POST", "https://rye--blender-render.modal.run/cancel/fc-8"],
  ]);
});

let db: Db;
let drop: () => Promise<void>;
beforeAll(async () => ({ db, drop } = await createTestDb()));
afterAll(() => drop());

test("the ledger settles a GPU job on the GPU seconds Modal reports, not the estimate", async () => {
  const { layer, adapters } = makeTestLayer(db);
  adapters.modal.pollScript = [{ state: "done", providerJobId: "fc-3", outputs: [{ data: Buffer.from("flac"), contentType: "audio/flac" }], units: 37.5 }];
  const res = await layer.gpu.run(
    { app: "voice-enhance", fn: "enhance", input: { audio_url: "https://acct.r2.cloudflarestorage.com/a.flac" }, estimateSec: 120 },
    { lane: "regen-civics", purpose: "voice tier D", key: "job-x:voice-D", signal: signal() },
  );
  expect(res.estimateUsd).toBeCloseTo(120 * 0.000222, 9);
  expect(res.costUsd).toBeCloseTo(37.5 * 0.000222, 9);
});

test("the ledger settles a failed GPU job at the seconds it reports, and at the reservation when it reports none", async () => {
  const { layer, adapters } = makeTestLayer(db);
  const call = (key: string) => ({ lane: "divine-union" as const, purpose: "blender still", key, signal: signal() });
  const input = { app: "blender-render", fn: "still", input: {}, estimateSec: 90 };
  adapters.modal.pollScript = [{ state: "failed", message: "Modal: scene error: x", units: 14 }];
  await expect(layer.gpu.run(input, call("job-y:still-a"), "blender")).rejects.toThrow("scene error: x");
  adapters.modal.pollScript = [{ state: "failed", message: "Modal: lost" }];
  await expect(layer.gpu.run(input, call("job-y:still-b"), "blender")).rejects.toThrow("lost");
  const rows = (await db.select().from(spendLedger)).filter((r) => r.kind === "actual" && r.idempotencyKey.startsWith("job-y:"));
  expect(Object.fromEntries(rows.map((r) => [r.idempotencyKey, r.amountUsd]))).toEqual({
    "job-y:still-a": Math.round(14 * 0.00062992 * 1e6) / 1e6,
    "job-y:still-b": Math.round(90 * 0.00062992 * 1e6) / 1e6,
  });
});
