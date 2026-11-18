// WP 1.3: the paid voice tiers (stations/13-enhance/route.ts and
// enhanceVoiceRemoteWindow) over the real provider layer, fake adapters and
// MySQL. Scores route to B; no Auphonic key leaves tier A with a flag and no
// ledger row; B worse than before keeps the original; C only after B; never
// two AI cleaners; a retry never pays twice.
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import type { Db } from "../../shared/db/client.ts";
import { enhanceWindows, providerCalls, spendLedger } from "../../shared/db/schema.ts";
import type { VoiceScores } from "../../stations/09-normalize/voice-scores.ts";
import { MediaTools } from "../../stations/09-normalize/tools.ts";
import { DEFAULT_THRESHOLDS, VOICE_PRESETS } from "../../stations/13-enhance/recipes.ts";
import { runRemoteTiers, type RemoteInput } from "../../stations/13-enhance/route.ts";
import { enhanceVoiceRemoteWindow } from "../../stations/13-enhance/station.ts";
import { ensureWindows, getWindow, updateWindow } from "../../stations/13-enhance/windows.ts";
import { chooseTier } from "../../stations/09-normalize/voice-scores.ts";
import { createTestDb } from "../helpers/db.ts";
import { makeTestLayer } from "../helpers/fake-providers.ts";
import { MemoryBlobStore } from "../helpers/fake-storage.ts";

let db: Db;
let drop: () => Promise<void>;
beforeAll(async () => ({ db, drop } = await createTestDb()));
afterAll(() => drop());
beforeEach(async () => {
  await db.delete(spendLedger);
  await db.delete(providerCalls);
  await db.delete(enhanceWindows);
});

const S = (snrDb: number, extra: Partial<VoiceScores> = {}): VoiceScores => ({
  snrDb, wind: 0.05, reverb: 0.01, clipping: 0, music: 0, speechSec: 20, durationSec: 30, speechShare: 0.6, ...extra,
});
const NOISY = S(8);

/** Scores by which provider made the file: providers/<lane>/<callId>/0.wav. */
function scoresBy(byProvider: Partial<Record<string, VoiceScores>>) {
  return async (key: string): Promise<VoiceScores> => {
    const callId = key.split("/")[2] ?? "";
    const [row] = await db.select().from(providerCalls).where(eq(providerCalls.id, callId));
    const s = row ? byProvider[row.provider] : undefined;
    if (!s) throw new Error(`no scores for ${key}`);
    return s;
  };
}

let n = 0;
function input(over: Partial<RemoteInput> = {}): RemoteInput {
  return {
    lane: "seeds",
    orderId: "ORDER1",
    windowId: `W${n}`,
    originalKey: "enhanced/ORDER1/S1/0.000-30.000-orig-abc.flac",
    tierA: { key: "enhanced/ORDER1/S1/0.000-30.000-a-abc.flac", scores: S(9) },
    before: NOISY,
    durationSec: 30,
    musicLikely: false,
    preset: VOICE_PRESETS.seeds,
    thresholds: DEFAULT_THRESHOLDS,
    job: { idempotencyKey: `enhance_voice_remote:W${n++}` },
    signal: new AbortController().signal,
    ...over,
  };
}

const audioDone = (name: string) => ({ state: "done" as const, providerJobId: name, outputs: [{ data: Buffer.from(`wav:${name}`), contentType: "audio/wav" }] });

describe("routing", () => {
  test("a noisy window's scores route to B", () => {
    expect(chooseTier(NOISY, DEFAULT_THRESHOLDS)).toMatchObject({ tier: "B", reasons: ["noisy"] });
  });

  test("B runs on the original, scores better, and is kept as a taste item; C is never called when B is clean", async () => {
    const { layer, adapters } = makeTestLayer(db);
    adapters.auphonic.pollScript = [{ state: "done", providerJobId: "p1", outputs: [{ url: "https://auphonic.com/out.wav", contentType: "audio/wav" }] }];
    const out = await runRemoteTiers({ providers: layer, score: scoresBy({ auphonic: S(28) }), presign: async (k) => `https://r2.test/${k}` }, input());
    expect(adapters.auphonic.submits).toHaveLength(1);
    expect(adapters.auphonic.submits[0]!.input.audio).toContain("-orig-abc.flac");
    expect(adapters.elevenlabs.submits).toHaveLength(0);
    expect(out.chosen.tier).toBe("B");
    expect(out.taste).toBe(true);
    expect(await db.select().from(spendLedger)).not.toHaveLength(0);
  });

  test("no Auphonic key: tier A stays, flagged, with no ledger row and no call row", async () => {
    const { layer, adapters } = makeTestLayer(db, { without: ["auphonic"] });
    const out = await runRemoteTiers({ providers: layer, score: scoresBy({}), presign: async (k) => k }, input());
    expect(out.flags).toContain("no_auphonic");
    expect(out.chosen.tier).toBe("A");
    expect(out.taste).toBe(false);
    expect(adapters.elevenlabs.submits).toHaveLength(0);
    expect(await db.select().from(spendLedger)).toHaveLength(0);
    expect(await db.select().from(providerCalls)).toHaveLength(0);
  });

  test("B worse than before keeps the original, flagged", async () => {
    const { layer, adapters } = makeTestLayer(db, { without: ["elevenlabs", "modal"] });
    adapters.auphonic.pollScript = [{ state: "done", providerJobId: "p1", outputs: [{ url: "https://auphonic.com/out.wav", contentType: "audio/wav" }] }];
    const out = await runRemoteTiers(
      { providers: layer, score: scoresBy({ auphonic: S(5) }), presign: async (k) => k },
      input({ tierA: { key: "a.flac", scores: NOISY } }),
    );
    expect(out.chosen.tier).toBe("original");
    expect(out.chosen.key).toContain("-orig-");
    expect(out.flags).toContain("worse_kept_original");
  });

  test("C only after B still scores badly, on the original; one result kept, never stacked", async () => {
    const { layer, adapters } = makeTestLayer(db);
    adapters.auphonic.pollScript = [{ state: "done", providerJobId: "p1", outputs: [{ url: "https://auphonic.com/out.wav", contentType: "audio/wav" }] }];
    adapters.elevenlabs.submitScript = [audioDone("iso-1")];
    const out = await runRemoteTiers({ providers: layer, score: scoresBy({ auphonic: S(10), elevenlabs: S(24) }), presign: async (k) => k }, input());
    expect(adapters.elevenlabs.submits).toHaveLength(1);
    // The isolator got the original, not Auphonic's output.
    expect(adapters.elevenlabs.submits[0]!.input.audio).toContain("-orig-abc.flac");
    expect(out.tried.map((t) => t.tier)).toEqual(["A", "B", "C"]);
    expect(out.chosen.tier).toBe("C");
    // C came out clean, so tier D is never asked for.
    expect(adapters.modal.submits).toHaveLength(0);
  });

  test("D only when Modal is set up and C still scores badly, on a presigned link to the original", async () => {
    const { layer, adapters } = makeTestLayer(db);
    adapters.auphonic.pollScript = [{ state: "done", providerJobId: "p1", outputs: [{ url: "https://auphonic.com/out.wav", contentType: "audio/wav" }] }];
    adapters.elevenlabs.submitScript = [audioDone("iso-2")];
    const out = await runRemoteTiers(
      { providers: layer, score: scoresBy({ auphonic: S(9), elevenlabs: S(10), modal: S(22) }), presign: async (k) => `https://r2.test/${k}?signed` },
      input(),
    );
    expect(adapters.modal.submits).toHaveLength(1);
    expect(adapters.modal.submits[0]!.input).toMatchObject({ app: "voice-enhance", fn: "enhance", input: { audio_url: expect.stringContaining("-orig-abc.flac?signed") } });
    expect(out.chosen.tier).toBe("D");
    expect(out.taste).toBe(true);
  });

  test("without Auphonic, C never runs, even on a bad window", async () => {
    const { layer, adapters } = makeTestLayer(db, { without: ["auphonic"] });
    await runRemoteTiers({ providers: layer, score: scoresBy({}), presign: async (k) => k }, input({ tierA: { key: "a", scores: S(4) } }));
    expect(adapters.elevenlabs.submits).toHaveLength(0);
  });

  test("a music-likely window gets no AI cleaner at all", async () => {
    const { layer, adapters } = makeTestLayer(db);
    const out = await runRemoteTiers({ providers: layer, score: scoresBy({}), presign: async (k) => k }, input({ musicLikely: true }));
    expect(adapters.auphonic.submits).toHaveLength(0);
    expect(out.flags).toContain("music_likely_no_ai");
  });

  test("a retry never pays twice: the same job key finds the saved result", async () => {
    const { layer, adapters } = makeTestLayer(db, { without: ["elevenlabs"] });
    adapters.auphonic.pollScript = [{ state: "done", providerJobId: "p1", outputs: [{ url: "https://auphonic.com/out.wav", contentType: "audio/wav" }] }];
    const same = input();
    const deps = { providers: layer, score: scoresBy({ auphonic: S(26) }), presign: async (k: string) => k };
    const first = await runRemoteTiers(deps, same);
    const again = await runRemoteTiers(deps, { ...same, signal: new AbortController().signal });
    expect(adapters.auphonic.submits).toHaveLength(1);
    expect(again.chosen.key).toBe(first.chosen.key);
    const reserves = (await db.select().from(spendLedger)).filter((r) => r.kind === "reserve");
    expect(reserves).toHaveLength(1);
  });
});

describe("the window row", () => {
  test("the remote job settles the window: tier, key, scores, taste, the call", async () => {
    const { layer, adapters } = makeTestLayer(db, { without: ["elevenlabs"] });
    adapters.auphonic.pollScript = [{ state: "done", providerJobId: "p1", outputs: [{ url: "https://auphonic.com/out.wav", contentType: "audio/wav" }] }];
    const [w] = await ensureWindows(db, "ORDER2", [{ sourceId: "S2", inSec: 10, outSec: 40 }], "voice", "enhance.voice@1#x");
    await updateWindow(db, w!.id, {
      voiceTier: "A",
      originalVoiceKey: "enhanced/ORDER2/S2/orig.flac",
      voiceKey: "enhanced/ORDER2/S2/a.flac",
      scoreBefore: NOISY,
      scoreAfter: S(9),
      flags: ["denoiser_afftdn", "noisy"],
      detail: { tierA: { key: "enhanced/ORDER2/S2/a.flac", scores: S(9) } },
    });
    const { row } = await enhanceVoiceRemoteWindow(
      { db, blobs: new MemoryBlobStore(), tools: new MediaTools(), providers: layer },
      w!.id,
      { lane: "seeds", job: { idempotencyKey: `enhance_voice_remote:${w!.id}` }, signal: new AbortController().signal, score: scoresBy({ auphonic: S(27) }) },
    );
    expect(row).toMatchObject({ status: "done", voiceTier: "B", taste: true, originalVoiceKey: "enhanced/ORDER2/S2/orig.flac" });
    expect(row.voiceKey).toMatch(/^providers\/seeds\//);
    expect(row.providerCallId).toBeTruthy();
    expect(row.flags).toEqual(expect.arrayContaining(["denoiser_afftdn", "noisy"]));
    // A second run of a done window does nothing.
    const again = await enhanceVoiceRemoteWindow(
      { db, blobs: new MemoryBlobStore(), tools: new MediaTools(), providers: layer },
      w!.id,
      { lane: "seeds", job: { idempotencyKey: "other" }, signal: new AbortController().signal, score: scoresBy({}) },
    );
    expect(again.outcome).toBeNull();
    expect((await getWindow(db, w!.id)).voiceKey).toBe(row.voiceKey);
  });
});
