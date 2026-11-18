// WP 1.3: the bake-off harness (stations/13-enhance/bakeoff.ts): snippets
// through tier A at 12 and 18 dB, tier B and the original, as a blind trial
// set; Rye's picks as taste and as the next recipe version. The media part
// runs real ffmpeg on a generated FLAC and skips without it.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { getJson, putJson } from "../../shared/blob.ts";
import type { Db } from "../../shared/db/client.ts";
import { feedbackEvents, sourceMedia } from "../../shared/db/schema.ts";
import { MediaTools } from "../../stations/09-normalize/tools.ts";
import {
  bestSnippet, blindOrder, manifestKeyOf, recordBakeoffPick, runBakeoff, suggestedVoiceRecipe, type BakeoffManifest,
} from "../../stations/13-enhance/bakeoff.ts";
import { recipeFor } from "../../stations/13-enhance/recipes.ts";
import { createTestDb } from "../helpers/db.ts";
import { makeTestLayer } from "../helpers/fake-providers.ts";
import { MemoryBlobStore } from "../helpers/fake-storage.ts";
import { mediaTools } from "../integration/media.ts";

let db: Db;
let drop: () => Promise<void>;
beforeAll(async () => ({ db, drop } = await createTestDb()));
afterAll(() => drop());

describe("picking and labels", () => {
  test("the snippet is the 20 s with the most words", () => {
    const words = [{ start: 40, end: 41 }, { start: 41.2, end: 43 }, { start: 44, end: 50 }, { start: 5, end: 6 }];
    // The first stretch that holds them all.
    expect(bestSnippet(words, 120)).toEqual({ inSec: 30, outSec: 50 });
    expect(bestSnippet(null, 120)).toEqual({ inSec: 0, outSec: 20 });
    expect(bestSnippet(words, 12)).toEqual({ inSec: 0, outSec: 12 });
  });

  test("the blind order is fixed per sample and holds every take", () => {
    const a = blindOrder(["original", "a12", "a18", "b"], "o:s1");
    expect(blindOrder(["original", "a12", "a18", "b"], "o:s1")).toEqual(a);
    expect([...a].sort()).toEqual(["a12", "a18", "b", "original"]);
  });
});

const scores = (snrDb: number) => ({ snrDb, wind: 0, reverb: 0, clipping: 0, music: 0, speechSec: 10, durationSec: 20, speechShare: 0.5 });
function manifest(picks: ("a12" | "a18" | "b" | "original")[]): BakeoffManifest {
  return {
    schema: "bakeoff/1", orderId: "O1", lane: "seeds", createdAt: "2026-11-17T00:00:00Z", recipe: "enhance.voice@1", notes: [],
    samples: picks.map((pick, i) => ({
      sourceId: `S${i}`, inSec: 0, outSec: 20, pick, note: null, blind: ["a12", "b", "original", "a18"],
      variants: [{ id: "original", key: "o", scores: scores([25, 9, 22][i] ?? 20) }, { id: "a12", key: "a", scores: null }, { id: "a18", key: "a2", scores: null }, { id: "b", key: "b", scores: null }],
    })),
  };
}

describe("picks", () => {
  test("a pick by blind label is saved and recorded as taste", async () => {
    const blobs = new MemoryBlobStore();
    await putJson(blobs, manifestKeyOf("O1"), manifest(["a12"]));
    await (async () => {
      const m = (await getJson(blobs, manifestKeyOf("O1"))) as BakeoffManifest;
      m.samples[0]!.pick = null;
      await putJson(blobs, manifestKeyOf("O1"), m);
    })();
    const after = await recordBakeoffPick({ db, blobs }, "O1", "S0", "b", { via: "web", note: "warmer" });
    expect(after.samples[0]).toMatchObject({ pick: "b", note: "warmer" });
    const [row] = await db.select().from(feedbackEvents).where(eq(feedbackEvents.target, "trial:bakeoff:O1:S0"));
    expect(row).toMatchObject({ lane: "seeds", stage: "enhance", kind: "taste", text: "Bake-off: picked tier B (Auphonic). warmer" });
    await expect(recordBakeoffPick({ db, blobs }, "O1", "S0", "Z", { via: "web" })).rejects.toThrow("No take Z");
  });

  test("the picks make the next recipe version: the cap picked most, the SNR line between A and B", () => {
    expect(suggestedVoiceRecipe({ ...manifest(["a18"]), samples: [{ ...manifest(["a18"]).samples[0]!, pick: null }] })).toBeNull();
    const next = suggestedVoiceRecipe(manifest(["a18", "b", "a18"]))!;
    const current = recipeFor("enhance.voice");
    expect(next.version).toBe(current.version + 1);
    const presets = next.params.presets as Record<string, { denoiseDb: number }>;
    expect(presets.seeds!.denoiseDb).toBe(18);
    expect((next.params.thresholds as { minSnrDb: number }).minSnrDb).toBe(15.5);
    // Other lanes keep their presets.
    expect(presets.rye).toEqual((current.params.presets as Record<string, unknown>).rye);
  });
});

const tools = mediaTools();
describe.skipIf(!tools.ffmpeg)("the trial set", () => {
  test("for each source: the original, tier A at 12 and 18 dB; tier B noted as missing without Auphonic", { timeout: 180_000 }, async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "bakeoff-"));
    try {
      const flac = path.join(dir, "s.flac");
      const r = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "aevalsrc=exprs='0.3*sin(2*PI*440*t)*between(mod(t\\,1)\\,0\\,0.6)+0.02*(random(0)-0.5)':s=48000:d=30", "-ac", "2", "-c:a", "flac", flac]);
      expect(r.status).toBe(0);
      const blobs = new MemoryBlobStore();
      await blobs.put("audio/BK1.flac", readFileSync(flac), "audio/flac");
      await db.insert(sourceMedia).values({ sourceId: "BK1", orderId: "OB", probe: { durationSec: 30 }, camera: "x", audioKey: "audio/BK1.flac" });
      const { layer } = makeTestLayer(db, { without: ["auphonic"], blobs });
      const m = await runBakeoff({ db, blobs, tools: new MediaTools(), providers: layer, deepFilter: { bin: null, attenFlag: "--atten-lim" } }, { orderId: "OB", lane: "seeds" });
      expect(m.samples).toHaveLength(1);
      const s = m.samples[0]!;
      expect(s.outSec - s.inSec).toBe(20);
      expect(s.variants.map((v) => v.id)).toEqual(["original", "a12", "a18"]);
      for (const v of s.variants) expect(blobs.objects.has(v.key)).toBe(true);
      expect(m.notes[0]).toMatch(/no tier B/);
      expect(blobs.objects.has(manifestKeyOf("OB"))).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    }
  });
});
