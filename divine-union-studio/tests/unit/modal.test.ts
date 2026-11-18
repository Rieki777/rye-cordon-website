// WP 1.3: the real Modal adapter (tier D) on a fake fetch, and the stub it
// replaces only when every key is set.
import { expect, test } from "vitest";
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
  input: { app: "voice-enhance", fn: "enhance", input: { audio_url: "https://r2.test/a.flac" }, estimateSec: 40, ...over },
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
  expect(JSON.parse(String(calls[0]!.init.body))).toEqual({ fn: "enhance", input: { audio_url: "https://r2.test/a.flac" } });
  expect((await m.poll(sub.handle, signal())).state).toBe("running");
  const done = await m.poll(sub.handle, signal());
  expect(done).toMatchObject({ state: "done", providerJobId: "fc-01", units: 37.5 });
  expect(calls[2]!.url).toBe("https://rye--voice-enhance.modal.run/result/fc-01");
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
