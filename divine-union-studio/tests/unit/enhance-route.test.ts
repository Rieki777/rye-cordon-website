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
import { BudgetExceeded } from "../../shared/budget.ts";
import { jobs } from "../../shared/db/schema.ts";
import { runRemoteTiers, type RemoteInput } from "../../stations/13-enhance/route.ts";
import { enhanceVoiceRemoteWindow, enhanceVoiceWindow, settleFromSaved } from "../../stations/13-enhance/station.ts";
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
  await db.delete(jobs);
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
    lane: "regen-civics",
    orderId: "ORDER1",
    windowId: `W${n}`,
    originalKey: "enhanced/ORDER1/S1/0.000-30.000-orig-abc.flac",
    tierA: { key: "enhanced/ORDER1/S1/0.000-30.000-a-abc.flac", scores: S(9) },
    before: NOISY,
    durationSec: 30,
    musicLikely: false,
    preset: VOICE_PRESETS["regen-civics"],
    thresholds: DEFAULT_THRESHOLDS,
    job: { idempotencyKey: `enhance_voice_remote:W${n++}` },
    signal: new AbortController().signal,
    ...over,
  };
}

/** The conform step as a pass-through: these tests are about routing, not media. */
const passThrough = async (k: string) => k;

const audioDone = (name: string) => ({ state: "done" as const, providerJobId: name, outputs: [{ data: Buffer.from(`wav:${name}`), contentType: "audio/wav" }] });

describe("routing", () => {
  test("a noisy window's scores route to B", () => {
    expect(chooseTier(NOISY, DEFAULT_THRESHOLDS)).toMatchObject({ tier: "B", reasons: ["noisy"] });
  });

  test("B runs on the original, scores better, and is kept as a taste item; C is never called when B is clean", async () => {
    const { layer, adapters } = makeTestLayer(db);
    adapters.auphonic.pollScript = [{ state: "done", providerJobId: "p1", outputs: [{ url: "https://auphonic.com/out.wav", contentType: "audio/wav" }] }];
    const out = await runRemoteTiers({ providers: layer, score: scoresBy({ auphonic: S(28) }), conform: passThrough, presign: async (k) => `https://r2.test/${k}` }, input());
    expect(adapters.auphonic.submits).toHaveLength(1);
    expect(adapters.auphonic.submits[0]!.input.audio).toContain("-orig-abc.flac");
    expect(adapters.elevenlabs.submits).toHaveLength(0);
    expect(out.chosen.tier).toBe("B");
    expect(out.taste).toBe(true);
    expect(await db.select().from(spendLedger)).not.toHaveLength(0);
  });

  test("no Auphonic key: tier A stays, flagged, with no ledger row and no call row", async () => {
    const { layer, adapters } = makeTestLayer(db, { without: ["auphonic"] });
    const out = await runRemoteTiers({ providers: layer, score: scoresBy({}), conform: passThrough, presign: async (k) => k }, input());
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
      { providers: layer, score: scoresBy({ auphonic: S(5) }), conform: passThrough, presign: async (k) => k },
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
    const out = await runRemoteTiers({ providers: layer, score: scoresBy({ auphonic: S(10), elevenlabs: S(24) }), conform: passThrough, presign: async (k) => k }, input());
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
      { providers: layer, score: scoresBy({ auphonic: S(9), elevenlabs: S(10), modal: S(22) }), conform: passThrough, presign: async (k) => `https://r2.test/${k}?signed` },
      input(),
    );
    expect(adapters.modal.submits).toHaveLength(1);
    expect(adapters.modal.submits[0]!.input).toMatchObject({ app: "voice-enhance", fn: "enhance", input: { audio_url: expect.stringContaining("-orig-abc.flac?signed") } });
    expect(out.chosen.tier).toBe("D");
    expect(out.taste).toBe(true);
  });

  test("without Auphonic, C never runs, even on a bad window", async () => {
    const { layer, adapters } = makeTestLayer(db, { without: ["auphonic"] });
    await runRemoteTiers({ providers: layer, score: scoresBy({}), conform: passThrough, presign: async (k) => k }, input({ tierA: { key: "a", scores: S(4) } }));
    expect(adapters.elevenlabs.submits).toHaveLength(0);
  });

  test("a music-likely window gets no AI cleaner at all", async () => {
    const { layer, adapters } = makeTestLayer(db);
    const out = await runRemoteTiers({ providers: layer, score: scoresBy({}), conform: passThrough, presign: async (k) => k }, input({ musicLikely: true }));
    expect(adapters.auphonic.submits).toHaveLength(0);
    expect(out.flags).toContain("music_likely_no_ai");
  });

  test("a retry never pays twice: the same job key finds the saved result", async () => {
    const { layer, adapters } = makeTestLayer(db, { without: ["elevenlabs"] });
    adapters.auphonic.pollScript = [{ state: "done", providerJobId: "p1", outputs: [{ url: "https://auphonic.com/out.wav", contentType: "audio/wav" }] }];
    const same = input();
    const deps = { providers: layer, score: scoresBy({ auphonic: S(26) }), conform: passThrough, presign: async (k: string) => k };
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
      { lane: "regen-civics", job: { idempotencyKey: `enhance_voice_remote:${w!.id}` }, signal: new AbortController().signal, score: scoresBy({ auphonic: S(27) }), conform: passThrough },
    );
    expect(row).toMatchObject({ status: "done", voiceTier: "B", taste: true, originalVoiceKey: "enhanced/ORDER2/S2/orig.flac" });
    expect(row.voiceKey).toMatch(/^providers\/regen-civics\//);
    expect(row.providerCallId).toBeTruthy();
    expect(row.flags).toEqual(expect.arrayContaining(["denoiser_afftdn", "noisy"]));
    // A second run of a done window does nothing.
    const again = await enhanceVoiceRemoteWindow(
      { db, blobs: new MemoryBlobStore(), tools: new MediaTools(), providers: layer },
      w!.id,
      { lane: "regen-civics", job: { idempotencyKey: "other" }, signal: new AbortController().signal, score: scoresBy({}), conform: passThrough },
    );
    expect(again.outcome).toBeNull();
    expect((await getWindow(db, w!.id)).voiceKey).toBe(row.voiceKey);
  });
});

describe("never silently worse (review fixes)", () => {
  const okB = { state: "done" as const, providerJobId: "p1", outputs: [{ url: "https://auphonic.com/out.wav", contentType: "audio/wav" }] };

  test("a result whose length is off by more than a frame is rejected, flagged, and never used", async () => {
    const { layer, adapters } = makeTestLayer(db, { without: ["elevenlabs", "modal"] });
    adapters.auphonic.pollScript = [okB];
    const out = await runRemoteTiers(
      { providers: layer, score: scoresBy({ auphonic: S(30) }), conform: async () => null, presign: async (k) => k },
      input({ tierA: { key: "a", scores: NOISY } }),
    );
    expect(out.flags).toContain("tier_b_bad_length");
    expect(out.tried.map((t) => t.tier)).toEqual(["A"]);
    expect(out.chosen.tier).toBe("original");
  });

  // QA (fix-flow): in QA 26 a provider's file that wasn't audio killed the window's remote job.
  test("a result that can't be read at all is that tier's flag, never the job's failure", async () => {
    const { layer, adapters } = makeTestLayer(db, { without: ["elevenlabs", "modal"] });
    adapters.auphonic.pollScript = [okB];
    const out = await runRemoteTiers(
      {
        providers: layer,
        score: scoresBy({ auphonic: S(30) }),
        conform: async () => {
          throw new Error("ffprobe exited with code 1: moov atom not found");
        },
        presign: async (k) => k,
      },
      input({ tierA: { key: "a", scores: NOISY } }),
    );
    expect(out.flags).toContain("tier_b_unreadable");
    expect(out.tried.map((t) => t.tier)).toEqual(["A"]);
  });

  test("each scored result is handed over as it lands; a budget stop after B keeps B, the best already paid for", async () => {
    const { layer, adapters } = makeTestLayer(db);
    adapters.auphonic.pollScript = [okB];
    const landed: string[] = [];
    const broke = {
      ...layer,
      enhance: layer.enhance,
      gpu: layer.gpu,
      configured: (p: Parameters<typeof layer.configured>[0]) => layer.configured(p),
      voice: { ...layer.voice, isolate: async () => { throw new BudgetExceeded("The regen-civics budget is spent", "budget:regen-civics"); } },
    };
    const out = await runRemoteTiers(
      { providers: broke, score: scoresBy({ auphonic: S(11) }), conform: passThrough, presign: async (k) => k, onTried: async (c) => void landed.push(c.tier) },
      input(),
    );
    expect(landed).toEqual(["B"]);
    expect(out.flags).toContain("budget_stop");
    expect(out.chosen.tier).toBe("B");
    expect(adapters.modal.submits).toHaveLength(0);
  });

  test("a dead remote job settles the window on the best saved take, done, never failed", async () => {
    const [w] = await ensureWindows(db, "ORD3", [{ sourceId: "S3", inSec: 0, outSec: 30 }], "voice", "enhance@1#x");
    const base = { voiceTier: "A" as const, originalVoiceKey: "o.flac", voiceKey: "a.flac", scoreBefore: NOISY, scoreAfter: S(9) };
    await updateWindow(db, w!.id, { ...base, detail: { tierA: { key: "a.flac", scores: S(9) }, tried: [{ tier: "B", key: "b.flac", scores: S(25), callId: "c1" }] } });
    const settled = await settleFromSaved(db, w!.id, "remote_job_died");
    expect(settled).toMatchObject({ status: "done", voiceTier: "B", voiceKey: "b.flac", taste: true });
    expect(settled!.flags).toContain("remote_job_died");
    const [w2] = await ensureWindows(db, "ORD3", [{ sourceId: "S3", inSec: 40, outSec: 60 }], "voice", "enhance@1#x");
    await updateWindow(db, w2!.id, { ...base, detail: { tierA: { key: "a.flac", scores: S(9) } } });
    expect(await settleFromSaved(db, w2!.id, "remote_job_died")).toMatchObject({ status: "done", voiceTier: "A", voiceKey: "a.flac", taste: false });
    expect(await settleFromSaved(db, w2!.id, "again")).toBeNull();
  });

  test("a voice job rerun after tier A was saved queues the remote job again, once", async () => {
    const [w] = await ensureWindows(db, "ORD4", [{ sourceId: "S4", inSec: 0, outSec: 30 }], "voice", "enhance@1#x");
    await updateWindow(db, w!.id, { voiceTier: "A", originalVoiceKey: "o.flac", voiceKey: "a.flac", scoreBefore: NOISY });
    const deps = { db, blobs: new MemoryBlobStore(), tools: new MediaTools(), deepFilter: { bin: null, attenFlag: "--atten-lim-db" } };
    for (let i = 0; i < 2; i++) expect((await enhanceVoiceWindow(deps, w!.id, { lane: "regen-civics" })).remote).toBe(true);
    const queued = await db.select().from(jobs).where(eq(jobs.kind, "enhance_voice_remote"));
    expect(queued.map((j) => j.idempotencyKey)).toEqual([`enhance_voice_remote:${w!.id}`]);
  });
});
