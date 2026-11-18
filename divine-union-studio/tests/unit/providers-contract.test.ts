// Each real adapter against recorded HTTP exchanges (tests/fixtures/providers),
// through a fetch that only replays them: no network. Checks the URLs,
// methods, auth headers and bodies we send, how answers are read, polling,
// error mapping, and that no key ever shows in a URL or an error.
import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import { DEFAULT_MONTHLY_BUDGETS } from "../../shared/config.ts";
import type { Db } from "../../shared/db/client.ts";
import { spendLedger } from "../../shared/db/schema.ts";
import type { AdapterRequest, ResolvedInput } from "../../shared/providers/adapter.ts";
import { AuphonicAdapter } from "../../shared/providers/adapters/auphonic.ts";
import { ElevenLabsAdapter } from "../../shared/providers/adapters/elevenlabs.ts";
import { FalAdapter } from "../../shared/providers/adapters/fal.ts";
import { GeminiAdapter, fileIdOf } from "../../shared/providers/adapters/gemini.ts";
import { ModalStub } from "../../shared/providers/adapters/modal.ts";
import { ReplicateAdapter } from "../../shared/providers/adapters/replicate.ts";
import { ProviderFailed, ProviderRateLimited, ProviderRefused } from "../../shared/providers/errors.ts";
import { buildAdapters, providerChecks, providerKeysFrom } from "../../shared/providers/index.ts";
import { ProviderLayer } from "../../shared/providers/layer.ts";
import { findMediaUrls, mapInputs } from "../../shared/providers/map.ts";
import { DEFAULT_ROUTES, resolveTarget } from "../../shared/providers/routes.ts";
import type { Op } from "../../shared/providers/types.ts";
import { runChecks } from "../../shared/checks.ts";
import { createTestDb } from "../helpers/db.ts";
import { MemoryBlobStore } from "../helpers/fake-storage.ts";
import { ReplayFetch, loadFixtures, replayMismatches } from "../helpers/replay-fetch.ts";

const signal = () => new AbortController().signal;
/** DNS for the recorded hosts: a public address, so the download guard lets them through without the network. */
const PUBLIC = async () => ["93.184.216.34"];

// A request sent wrong fails its test, even when the adapter wrapped the error.
afterEach(() => {
  expect(replayMismatches.splice(0)).toEqual([]);
});

function req(route: keyof typeof DEFAULT_ROUTES, op: Op, input: ResolvedInput, over: Partial<AdapterRequest> = {}): AdapterRequest {
  const t = resolveTarget(DEFAULT_ROUTES[route], op);
  return { op, model: t.model, params: t.params, inputs: t.inputs, input, pricePer: t.price.per, ...over };
}

/** Every URL a test sent, so none of them carries a key. */
function noKeyInUrls(replay: ReplayFetch, key: string): void {
  for (const s of replay.seen) {
    expect(s.url).not.toContain(key);
    expect(s.url).not.toMatch(/[?&]key=/);
  }
}

describe("mapping", () => {
  test("our inputs land under the model's names, written the way it wants them", () => {
    const out = mapInputs(
      { prompt: "p", durationSec: 5.4, image: "https://i", refs: ["https://a"] },
      { prompt: "prompt", durationSec: { name: "duration", as: "s" }, image: { name: "image_urls", as: "array" }, refs: "reference_images" },
      { resolution: "720p" },
    );
    expect(out).toEqual({ resolution: "720p", prompt: "p", duration: "5.4s", image_urls: ["https://i"], reference_images: ["https://a"] });
    expect(mapInputs({ durationSec: 8 }, { durationSec: { name: "d", as: "string" } }, {})).toEqual({ d: "8" });
  });

  test("media links are found in any shape of answer", () => {
    expect(findMediaUrls("https://x/a.mp4")).toEqual([{ url: "https://x/a.mp4" }]);
    expect(findMediaUrls(["https://x/1.png", "https://x/2.png"])).toHaveLength(2);
    expect(findMediaUrls({ video: { url: "https://x/v.mp4", content_type: "video/mp4" }, seed: 4, actual_prompt: "a dog" })).toEqual([
      { url: "https://x/v.mp4", contentType: "video/mp4" },
    ]);
  });
});

describe("Replicate", () => {
  const fx = loadFixtures("replicate");
  const make = (name: string) => {
    const replay = new ReplayFetch(fx[name] ?? []);
    return { replay, a: new ReplicateAdapter({ token: "test-replicate-token", fetchImpl: replay.fetch, resolve: PUBLIC }) };
  };

  test("submits to the model's predictions endpoint with mapped inputs, polls the id, downloads the output", async () => {
    const { replay, a } = make("generate");
    const sub = await a.submit(req("performance", "video.imageToVideo", { prompt: "the RV at dawn", durationSec: 8, aspectRatio: "9:16", image: "https://r2.test/frame.png" }), signal());
    expect(sub).toEqual({ state: "running", providerJobId: "q1w2e3r4t5", handle: { id: "q1w2e3r4t5", per: "second" } });
    if (sub.state !== "running") throw new Error("expected running");
    expect((await a.poll(sub.handle, signal())).state).toBe("running");
    const done = await a.poll(sub.handle, signal());
    expect(done).toEqual({ state: "done", providerJobId: "q1w2e3r4t5", outputs: [{ url: "https://replicate.delivery/xezq/abc123/output.mp4" }] });
    const file = await a.download("https://replicate.delivery/xezq/abc123/output.mp4", signal());
    expect(file.headers.get("content-type")).toBe("video/mp4");
    // The public delivery link never gets the token.
    expect(replay.seen.at(-1)?.headers.authorization).toBeUndefined();
    replay.done();
    noKeyInUrls(replay, "test-replicate-token");
  });

  test("a failed prediction says why", async () => {
    const { replay, a } = make("failed");
    const sub = await a.submit(req("wide", "video.generate", { prompt: "p" }), signal());
    if (sub.state !== "running") throw new Error("expected running");
    expect(await a.poll(sub.handle, signal())).toEqual({ state: "failed", message: "The input image was flagged as sensitive (E005)" });
    replay.done();
  });

  test("422 is refused, 429 is rate limited with its wait, 502 failed", async () => {
    const refused = await make("refused").a.submit(req("performance", "video.generate", { prompt: "p" }), signal()).catch((e: unknown) => e);
    expect(refused).toBeInstanceOf(ProviderRefused);
    expect((refused as Error).message).toContain("Must be between 4 and 30");
    const limited = await make("rate-limited").a.submit(req("performance", "video.generate", { prompt: "p" }), signal()).catch((e: unknown) => e);
    expect(limited).toBeInstanceOf(ProviderRateLimited);
    expect((limited as ProviderRateLimited).retryAfterMs).toBe(7000);
    const failed = await make("server-error").a.submit(req("performance", "video.generate", { prompt: "p" }), signal()).catch((e: unknown) => e);
    expect(failed).toBeInstanceOf(ProviderFailed);
    expect((failed as Error).message).toBe("Replicate bytedance/seedance-2.5 502: <html><body>Bad gateway</body></html>");
  });

  test("the free check reads the account; a key echoed back in an error is scrubbed", async () => {
    const ok = make("check");
    await ok.a.check(signal());
    ok.replay.done();
    const bad = await make("bad-key-echoed").a.check(signal()).catch((e: unknown) => e);
    expect(bad).toBeInstanceOf(ProviderRefused);
    expect((bad as Error).message).not.toContain("test-replicate-token");
    expect((bad as Error).message).toContain("[key]");
  });

  test("cancel posts to the prediction's cancel endpoint", async () => {
    const { replay, a } = make("cancel");
    await a.cancel({ id: "q1w2e3r4t5" }, signal());
    replay.done();
  });
});

describe("fal", () => {
  const fx = loadFixtures("fal");
  const make = (name: string) => {
    const replay = new ReplayFetch(fx[name] ?? []);
    return { replay, a: new FalAdapter({ key: "test-fal-key", fetchImpl: replay.fetch, resolve: PUBLIC }) };
  };

  test("submits to the queue, polls the saved status link, reads the result link", async () => {
    const { replay, a } = make("generate");
    const sub = await a.submit(req("general", "video.generate", { prompt: "a forest garden at noon", durationSec: 5 }), signal());
    expect(sub.providerJobId).toBe("764cabcf-b745-4b3e-ae38-1200304cf45b");
    // Status and result use owner/app only, as fal returned them.
    expect(sub.handle.statusUrl).toBe("https://queue.fal.run/alibaba/wan-3.0/requests/764cabcf-b745-4b3e-ae38-1200304cf45b/status");
    expect((await a.poll(sub.handle, signal())).state).toBe("running");
    expect((await a.poll(sub.handle, signal())).state).toBe("running");
    const done = await a.poll(sub.handle, signal());
    expect(done).toEqual({
      state: "done",
      providerJobId: "764cabcf-b745-4b3e-ae38-1200304cf45b",
      outputs: [{ url: "https://v3b.fal.media/files/b/zebra/wan_out.mp4", contentType: "video/mp4" }],
    });
    await a.download("https://v3b.fal.media/files/b/zebra/wan_out.mp4", signal());
    expect(replay.seen.at(-1)?.headers.authorization).toBeUndefined();
    replay.done();
    noKeyInUrls(replay, "test-fal-key");
  });

  test("image-to-video takes the op's endpoint and sends the first frame as start_image_url", async () => {
    const { replay, a } = make("image-to-video");
    await a.submit(req("general", "video.imageToVideo", { prompt: "the camera drifts in", image: "https://r2.test/plate.png", aspectRatio: "9:16" }), signal());
    replay.done();
  });

  test("stills with refs go to the edit model, and every image comes back", async () => {
    const { replay, a } = make("images");
    const sub = await a.submit(req("stills", "image.withRefs", { prompt: "the priestess, full figure", refs: ["https://r2.test/ref1.png", "https://r2.test/ref2.png"], count: 2 }), signal());
    const done = await a.poll(sub.handle, signal());
    expect(done.state === "done" && done.outputs.map((o) => ("url" in o ? o.url : ""))).toEqual(["https://v3b.fal.media/files/b/x/1.png", "https://v3b.fal.media/files/b/x/2.png"]);
    replay.done();
  });

  test("a request that completed with an error, or whose result is refused, failed and cost nothing", async () => {
    const handle = (id: string) => ({
      requestId: id,
      statusUrl: `https://queue.fal.run/alibaba/wan-3.0/requests/${id}/status`,
      responseUrl: `https://queue.fal.run/alibaba/wan-3.0/requests/${id}`,
    });
    expect(await make("completed-with-error").a.poll(handle("bb22"), signal())).toEqual({
      state: "failed",
      message: "runner_error: Runner ran out of memory",
      chargedUsd: 0,
    });
    const refused = await make("result-refused").a.poll(handle("cc33"), signal());
    expect(refused).toMatchObject({ state: "failed", chargedUsd: 0 });
    expect(refused.state === "failed" && refused.message).toContain("content checker");
  });

  test("a saved link outside queue.fal.run never gets the key", async () => {
    const { replay, a } = make("none");
    await expect(a.poll({ requestId: "x", statusUrl: "https://evil.test/status" }, signal())).rejects.toBeInstanceOf(ProviderRefused);
    expect(replay.seen).toHaveLength(0);
  });

  test("cancel PUTs the cancel link; the check reads the model list; a bad key is refused and scrubbed", async () => {
    const c = make("cancel");
    await c.a.cancel({ cancelUrl: "https://queue.fal.run/alibaba/wan-3.0/requests/764cabcf-b745-4b3e-ae38-1200304cf45b/cancel" }, signal());
    c.replay.done();
    const ok = make("check");
    await ok.a.check(signal());
    ok.replay.done();
    const bad = await make("check-bad-key").a.check(signal()).catch((e: unknown) => e);
    expect(bad).toBeInstanceOf(ProviderRefused);
    expect((bad as Error).message).toBe('fal 401: {"detail":"Invalid key: [key]"}');
  });
});

describe("Gemini", () => {
  const fx = loadFixtures("gemini");
  const make = (name: string) => {
    const replay = new ReplayFetch(fx[name] ?? []);
    return { replay, a: new GeminiAdapter({ key: "test-gemini-key", fetchImpl: replay.fetch, resolve: PUBLIC }) };
  };
  const imageReq = (input: ResolvedInput, op: Op = "image.generate"): AdapterRequest => ({
    op,
    model: "gemini-3-pro-image",
    params: {},
    inputs: {},
    input,
    pricePer: "image",
  });

  test("image generation sends the key in the header, never the URL, and reads the inline image", async () => {
    const { replay, a } = make("image");
    const done = await a.submit(imageReq({ prompt: "a temple courtyard at dusk", aspectRatio: "16:9" }), signal());
    expect(done.state).toBe("done");
    if (done.state !== "done") return;
    expect(done.units).toBe(1);
    const [out] = done.outputs;
    expect(out && "data" in out && out.contentType).toBe("image/png");
    expect(out && "data" in out && out.data.toString("base64")).toBe("iVBORw0KGgo=");
    replay.done();
    noKeyInUrls(replay, "test-gemini-key");
  });

  test("refs go inline after the prompt; text parts in the answer are skipped", async () => {
    const { replay, a } = make("image-with-ref");
    const done = await a.submit(imageReq({ prompt: "same priestess, side view", refs: ["https://r2.test/ref.png"] }, "image.withRefs"), signal());
    expect(done.state === "done" && done.outputs).toHaveLength(1);
    // The input link was fetched without the key.
    expect(replay.seen[0]?.headers["x-goog-api-key"]).toBeUndefined();
    replay.done();
  });

  test("a blocked prompt is refused", async () => {
    await expect(make("image-blocked").a.submit(imageReq({ prompt: "x" }), signal())).rejects.toThrow("PROHIBITED_CONTENT");
  });

  test("embeddings come back one vector per text, in order", async () => {
    const { replay, a } = make("embed");
    const done = await a.submit(req("embed", "embed.text", { texts: ["RV at dawn", "aura passport"] }), signal());
    expect(done.state === "done" && done.data).toEqual([
      [0.01, -0.2, 0.3],
      [0.4, 0.5, -0.6],
    ]);
    replay.done();
  });

  test("Omni video: an interaction, then the file polled until active, downloaded with the key header", async () => {
    const { replay, a } = make("omni");
    const sub = await a.submit(req("cheap", "video.generate", { prompt: "a marble rolling down a chain reaction track", durationSec: 6, aspectRatio: "9:16" }), signal());
    expect(sub).toEqual({ state: "running", providerJobId: "int_7f3a9c", handle: { file: "abc123", interaction: "int_7f3a9c", mime: "video/mp4" } });
    if (sub.state !== "running") return;
    expect((await a.poll(sub.handle, signal())).state).toBe("running");
    const done = await a.poll(sub.handle, signal());
    expect(done).toEqual({
      state: "done",
      providerJobId: "int_7f3a9c",
      outputs: [{ url: "https://generativelanguage.googleapis.com/v1beta/files/abc123:download?alt=media", contentType: "video/mp4" }],
    });
    const file = await a.download("https://generativelanguage.googleapis.com/v1beta/files/abc123:download?alt=media", signal());
    expect(Buffer.from(await file.arrayBuffer()).toString("base64")).toBe("AAAAIGZ0eXBpc29t");
    replay.done();
    noKeyInUrls(replay, "test-gemini-key");
  });

  test("Omni extend sends the earlier video inline; an inline answer is done at once", async () => {
    const { replay, a } = make("omni-extend");
    const done = await a.submit(req("cheap", "video.extend", { prompt: "keep going as the sun rises", video: "https://r2.test/clip.mp4" }), signal());
    expect(done).toMatchObject({ state: "done", providerJobId: "int_ext1" });
    replay.done();
  });

  test("an invalid argument is refused; a bad key is refused; the check lists one model", async () => {
    await expect(make("omni-too-long").a.submit(req("cheap", "video.generate", { prompt: "p", durationSec: 30 }), signal())).rejects.toBeInstanceOf(ProviderRefused);
    await expect(make("check-bad-key").a.check(signal())).rejects.toThrow("API key not valid");
    const ok = make("check");
    await ok.a.check(signal());
    ok.replay.done();
    expect(fileIdOf("files/abc")).toBe("abc");
    expect(fileIdOf("https://generativelanguage.googleapis.com/v1beta/files/x9:download?alt=media")).toBe("x9");
  });
});

describe("ElevenLabs", () => {
  const fx = loadFixtures("elevenlabs");
  const make = (name: string) => {
    const replay = new ReplayFetch(fx[name] ?? []);
    return { replay, a: new ElevenLabsAdapter({ key: "test-eleven-key", fetchImpl: replay.fetch, resolve: PUBLIC }) };
  };

  test("TTS posts the text to the voice, answers with the audio, the request id and the characters used", async () => {
    const { replay, a } = make("tts");
    const done = await a.submit(req("voice", "voice.tts", { text: "Welcome, seeker.", voiceId: "voice-priestess" }), signal());
    expect(done).toMatchObject({ state: "done", providerJobId: "req-tts-1", units: 0.016 });
    expect(done.outputs[0]).toMatchObject({ contentType: "audio/mpeg" });
    replay.done();
    noKeyInUrls(replay, "test-eleven-key");
  });

  test("isolation uploads the audio as multipart", async () => {
    const { replay, a } = make("isolate");
    const done = await a.submit(req("isolate", "voice.isolate", { audio: "https://r2.test/raw.wav", durationSec: 30 }), signal());
    expect(done).toMatchObject({ state: "done", providerJobId: "req-iso-1" });
    replay.done();
  });

  test("SFX and music send their prompts and lengths", async () => {
    const s = make("sfx");
    await s.a.submit(req("sfx", "sfx.generate", { prompt: "wind through temple columns", durationSec: 4 }), signal());
    s.replay.done();
    const m = make("music");
    const done = await m.a.submit(req("music", "music.compose", { prompt: "solemn harp bed, slow", durationSec: 30, instrumental: true }), signal());
    expect(done.providerJobId).toBe("song-9");
    m.replay.done();
  });

  test("an empty quota is refused, too many at once is rate limited, a missing voice is refused before any call", async () => {
    await expect(make("quota").a.submit(req("voice", "voice.tts", { text: "x", voiceId: "voice-priestess" }), signal())).rejects.toThrow("exceeds your quota");
    await expect(make("busy").a.submit(req("sfx", "sfx.generate", { prompt: "x", durationSec: 1 }), signal())).rejects.toBeInstanceOf(ProviderRateLimited);
    const none = make("none");
    await expect(none.a.submit(req("voice", "voice.tts", { text: "x" }), signal())).rejects.toThrow("needs a voice id");
    expect(none.replay.seen).toHaveLength(0);
  });

  test("the check reads the subscription", async () => {
    const { replay, a } = make("check");
    await a.check(signal());
    replay.done();
  });
});

describe("Auphonic", () => {
  const fx = loadFixtures("auphonic");
  const make = (name: string) => {
    const replay = new ReplayFetch(fx[name] ?? []);
    return { replay, a: new AuphonicAdapter({ key: "test-auphonic-key", fetchImpl: replay.fetch, resolve: PUBLIC }) };
  };

  test("makes a production from the link, starts it, polls to Done, reads the credits used, downloads with the key", async () => {
    const { replay, a } = make("clean");
    const sub = await a.submit(req("enhance", "enhance.clean", { audio: "https://r2.test/raw.wav", durationSec: 60 }), signal());
    expect(sub).toEqual({ state: "running", providerJobId: "KKw7AxpLrDBQKLVnQCBtCh", handle: { uuid: "KKw7AxpLrDBQKLVnQCBtCh", per: "minute", format: "wav" } });
    expect((await a.poll(sub.handle, signal())).state).toBe("running");
    const done = await a.poll(sub.handle, signal());
    expect(done).toMatchObject({
      state: "done",
      outputs: [{ url: "https://auphonic.com/api/download/audio-result/KKw7AxpLrDBQKLVnQCBtCh/raw.wav", contentType: "audio/wav" }],
    });
    expect(done.state === "done" && done.units).toBeCloseTo(1.002);
    await a.download("https://auphonic.com/api/download/audio-result/KKw7AxpLrDBQKLVnQCBtCh/raw.wav", signal());
    replay.done();
  });

  test("an error status fails with Auphonic's message; the check reads the user", async () => {
    expect(await make("error").a.poll({ uuid: "BAD1" }, signal())).toEqual({ state: "failed", message: "Input file could not be decoded" });
    const ok = make("check");
    await ok.a.check(signal());
    ok.replay.done();
  });
});

test("Modal is a stub that refuses before any money moves", async () => {
  const m = new ModalStub();
  await expect(m.submit()).rejects.toBeInstanceOf(ProviderRefused);
  await expect(m.check()).rejects.toThrow("aren't built yet");
});

test("adapters exist only for keys that are set; blank is unset", () => {
  const keys = providerKeysFrom({ FAL_KEY: "f", GEMINI_API_KEY: "  ", REPLICATE_API_TOKEN: "r", MODAL_TOKEN_ID: "id" });
  expect(keys).toEqual({ fal: "f", replicate: "r" });
  expect(Object.keys(buildAdapters(keys)).sort()).toEqual(["fal", "replicate"]);
  expect(Object.keys(buildAdapters(providerKeysFrom({ MODAL_TOKEN_ID: "a", MODAL_TOKEN_SECRET: "b" })))).toEqual(["modal"]);
});

test("the live checks print the provider and OK, or the error with keys scrubbed, and skip Modal", async () => {
  const good = new ReplayFetch(loadFixtures("fal").check ?? []);
  const bad = new ReplayFetch(loadFixtures("replicate")["bad-key-echoed"] ?? []);
  const checks = providerChecks(
    [new FalAdapter({ key: "test-fal-key", fetchImpl: good.fetch }), new ReplicateAdapter({ token: "test-replicate-token", fetchImpl: bad.fetch }), new ModalStub()],
    ["test-fal-key", "test-replicate-token"],
  );
  const results = await runChecks(checks);
  expect(results.map((r) => [r.name, r.ok, r.detail])).toEqual([
    ["fal", true, "OK"],
    ["replicate", false, 'Replicate 401: {"title":"Unauthenticated","detail":"Invalid token: [key]","status":401}'],
  ]);
});

describe("through the layer", () => {
  let db: Db;
  let drop: () => Promise<void>;
  beforeAll(async () => {
    ({ db, drop } = await createTestDb());
  });
  afterAll(() => drop());

  test("the real fal adapter, replayed: reserved, polled, saved to R2, settled at Wan's price", async () => {
    const replay = new ReplayFetch(loadFixtures("fal").generate ?? []);
    const blobs = new MemoryBlobStore();
    const layer = new ProviderLayer({
      db,
      timeZone: "America/Los_Angeles",
      budgets: DEFAULT_MONTHLY_BUDGETS,
      blobs,
      adapters: buildAdapters({ fal: "test-fal-key" }, replay.fetch, PUBLIC),
      sleep: async () => undefined,
    });
    const res = await layer.video.generate("general", { prompt: "a forest garden at noon", durationSec: 5 }, { lane: "regen-civics", purpose: "insert", key: "contract:fal:1", signal: signal() });
    replay.done();
    expect(res.assets[0]?.r2Key).toBe(`providers/regen-civics/${res.callId}/0.mp4`);
    expect(blobs.objects.get(res.assets[0]?.r2Key ?? "")?.body.toString("base64")).toBe("AAAAIGZ0eXBpc29t");
    const rows = await db.select().from(spendLedger);
    expect(rows.map((r) => [r.kind, r.amountUsd, r.provider])).toEqual([
      ["reserve", 0.5, "fal"],
      ["actual", 0.5, "fal"],
    ]);
  });
});
