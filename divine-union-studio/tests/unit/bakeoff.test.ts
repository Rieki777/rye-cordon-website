// WP 1.3: the bake-off harness (stations/13-enhance/bakeoff.ts) on WP 0.8's
// trials: blind pairs of tier A as the lane runs it against tier A at 18 dB,
// tier B and the original, each a trial sample with a compare gate; Rye's
// picks through decideGate; the next recipe from his verdicts, adopted only
// on his word. The media part runs real ffmpeg and skips without it.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { getJson } from "../../shared/blob.ts";
import type { Db } from "../../shared/db/client.ts";
import { feedbackEvents, sourceMedia, spendLedger, trialSamples } from "../../shared/db/schema.ts";
import { MEDIA_DEFAULTS } from "../../shared/stations.ts";
import { startTrial } from "../../shared/trials.ts";
import { MediaTools } from "../../stations/09-normalize/tools.ts";
import {
  adoptBakeoff, bestSnippet, challengerRecipe, recordBakeoffPick, runBakeoff, suggestedVoiceRecipe, type BakeoffSide,
} from "../../stations/13-enhance/bakeoff.ts";
import { mediaRecipe, voicePreset } from "../../stations/13-enhance/recipes.ts";
import { createTestDb } from "../helpers/db.ts";
import { makeTestLayer } from "../helpers/fake-providers.ts";
import { MemoryBlobStore } from "../helpers/fake-storage.ts";
import { mediaTools } from "../integration/media.ts";

let db: Db;
let drop: () => Promise<void>;
beforeAll(async () => ({ db, drop } = await createTestDb()));
afterAll(() => drop());

describe("picking and recipes", () => {
  test("the snippet is the 20 s with the most words", () => {
    const words = [{ start: 40, end: 41 }, { start: 41.2, end: 43 }, { start: 44, end: 50 }, { start: 5, end: 6 }];
    // The first stretch that holds them all.
    expect(bestSnippet(words, 120)).toEqual({ inSec: 30, outSec: 50 });
    expect(bestSnippet(null, 120)).toEqual({ inSec: 0, outSec: 20 });
    expect(bestSnippet(words, 12)).toEqual({ inSec: 0, outSec: 12 });
  });

  test("each challenger stands for a recipe: 18 dB for the lane, tier B forced, or no cleaning", () => {
    const cur = MEDIA_DEFAULTS.enhance;
    expect(voicePreset(challengerRecipe(cur, "regen-civics", "a18"), "regen-civics")).toMatchObject({ denoiseDb: 18, noisyDenoiseDb: 18 });
    expect(voicePreset(challengerRecipe(cur, "regen-civics", "a18"), "divine-union").denoiseDb).toBe(12);
    expect(challengerRecipe(cur, "regen-civics", "b").params["regen-civics.force_tier"]).toBe("B");
    expect(challengerRecipe(cur, "regen-civics", "original")).toMatchObject({ impl: "none", routes: [], params: {} });
  });
});

const tools = mediaTools();
describe.skipIf(!tools.ffmpeg)("the trial set", () => {
  test("pairs as trial samples with compare gates; picks through decideGate; the next recipe, adopted on Rye's word", { timeout: 300_000 }, async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "bakeoff-"));
    try {
      const flac = path.join(dir, "s.flac");
      const r = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "aevalsrc=exprs='0.3*sin(2*PI*440*t)*between(mod(t\\,1)\\,0\\,0.6)+0.02*(random(0)-0.5)':s=48000:d=30", "-ac", "2", "-c:a", "flac", flac]);
      expect(r.status).toBe(0);
      const blobs = new MemoryBlobStore();
      await blobs.put("audio/BK1.flac", readFileSync(flac), "audio/flac");
      await db.insert(sourceMedia).values({ sourceId: "BK1", orderId: "OB", probe: { durationSec: 30 }, camera: "x", audioKey: "audio/BK1.flac" });
      const { layer } = makeTestLayer(db, { without: ["auphonic"], blobs });
      const deps = { db, blobs, tools: new MediaTools(), providers: layer, deepFilter: { bin: null, attenFlag: "--atten-lim-db" } };
      const res = await runBakeoff(deps, { orderId: "OB", lane: "regen-civics" });
      expect(res.trial).toMatchObject({ station: "enhance", status: "active", lane: "regen-civics", sampleEvery: 1 });
      // No Auphonic key: the a18 and original pairs only, and nothing booked.
      expect(res.pairs.map((p) => p.take)).toEqual(["a18", "original"]);
      expect(res.notes[0]).toMatch(/no tier B/);
      expect(await db.select().from(spendLedger)).toHaveLength(0);
      const samples = await db.select().from(trialSamples).where(eq(trialSamples.trialId, res.trial.id));
      expect(samples.every((s) => s.status === "shown" && s.gateId && s.currentKey && s.candidateKey)).toBe(true);
      const side = (await getJson(blobs, samples[0]!.candidateKey!)) as BakeoffSide;
      expect(blobs.objects.has(side.audioKey)).toBe(true);
      expect(side.outSec - side.inSec).toBe(20);
      // Running it again makes no new pairs.
      expect((await runBakeoff(deps, { orderId: "OB", lane: "regen-civics" })).pairs.map((p) => p.gateId).sort()).toEqual(res.pairs.map((p) => p.gateId).sort());
      // Rye prefers the 18 dB take: whichever blind side it showed as.
      const a18 = res.pairs.find((p) => p.take === "a18")!;
      const sample = samples.find((s) => s.gateId === a18.gateId)!;
      const pick = sample.aIs === "candidate" ? "a" : "b";
      expect((await recordBakeoffPick(db, a18.gateId, pick, { via: "web", note: "cleaner, still sounds like me" })).ok).toBe(true);
      const [after] = await db.select().from(trialSamples).where(eq(trialSamples.id, sample.id));
      expect(after).toMatchObject({ verdict: "candidate", status: "decided" });
      const notes = await db.select().from(feedbackEvents).where(eq(feedbackEvents.target, `trial:${sample.id}`));
      expect(notes[0]).toMatchObject({ lane: "regen-civics", stage: "enhance", kind: "taste" });
      const next = (await suggestedVoiceRecipe(db, blobs, res.trial.id))!;
      expect(next.version).toBe(MEDIA_DEFAULTS.enhance.version + 1);
      expect(voicePreset(next, "regen-civics").denoiseDb).toBe(18);
      // Nothing changes until Rye adopts it.
      expect(voicePreset(await mediaRecipe(db, "enhance"), "regen-civics").denoiseDb).toBe(12);
      expect((await adoptBakeoff(db, blobs, res.trial.id, "rye"))?.decision).toBe("adopted");
      expect(voicePreset(await mediaRecipe(db, "enhance"), "regen-civics").denoiseDb).toBe(18);
    } finally {
      rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    }
  });

  test("another lane's trial on the station refuses a new bake-off", async () => {
    const blobs = new MemoryBlobStore();
    const { layer } = makeTestLayer(db, { without: ["auphonic"], blobs });
    // The first test left its trial adopted (stopped); start another lane's.
    const t = await startTrial(db, { station: "enhance", current: MEDIA_DEFAULTS.enhance, candidate: MEDIA_DEFAULTS.enhance, lane: "divine-union", sampleEvery: 1, capUsd: 1 });
    expect(t.ok).toBe(true);
    await expect(runBakeoff({ db, blobs, tools: new MediaTools(), providers: layer, deepFilter: { bin: null, attenFlag: "--atten-lim-db" } }, { orderId: "OC", lane: "regen-civics" })).rejects.toThrow(/already running on enhance/);
  });
});
