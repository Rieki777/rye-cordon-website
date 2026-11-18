// The enhance bake-off (WP 1.3; `pnpm enhance:bakeoff`): on Rye's first real
// order, for each source, a 20-second snippet (the stretch with the most
// speech) through tier A at 12 dB and at 18 dB, tier B (Auphonic, when its
// key is set), and the original, written as a trial set. The review room's
// Compare view plays them blind; Rye's picks set each lane's enhance.voice
// parameters (a new recipe version, suggestedVoiceRecipe) and the tier
// thresholds. Until WP 0.8's trials merge, the set is a manifest in R2 under
// trials/bakeoff/<orderId>/ and picks go through recordBakeoffPick; at that
// rebase each sample becomes a trial_samples row with a compare gate.
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq, inArray } from "drizzle-orm";
import { getJson, putFile, putJson, type BlobStore } from "../../shared/blob.ts";
import type { BudgetLane } from "../../shared/config.ts";
import type { Db } from "../../shared/db/client.ts";
import { sourceMedia } from "../../shared/db/schema.ts";
import { recordFeedback } from "../../shared/feedback-events.ts";
import { paidCallKey } from "../../shared/jobs.ts";
import type { LaneId } from "../../shared/lanes.ts";
import type { ProviderLayer } from "../../shared/providers/layer.ts";
import { wordsOf } from "../09-normalize/analyze.ts";
import type { MediaTools } from "../09-normalize/tools.ts";
import type { TimedSpan, VoiceScores } from "../09-normalize/voice-scores.ts";
import { recipeFor, voicePreset, type Recipe, type VoicePreset } from "./recipes.ts";
import { scoreFile, wordsInWindow } from "./station.ts";
import { planVoice, tierA, type DeepFilter } from "./voice.ts";

export const SNIPPET_SEC = 20;
export const VARIANTS = ["original", "a12", "a18", "b"] as const;
export type VariantId = (typeof VARIANTS)[number];

export type BakeoffVariant = { id: VariantId; key: string; scores: VoiceScores | null };
export type BakeoffSample = {
  sourceId: string;
  inSec: number;
  outSec: number;
  variants: BakeoffVariant[];
  /** The blind order the Compare view plays them in: labels A, B, C... map to these ids. */
  blind: VariantId[];
  pick: VariantId | null;
  note: string | null;
};
export type BakeoffManifest = { schema: "bakeoff/1"; orderId: string; lane: LaneId; createdAt: string; recipe: string; samples: BakeoffSample[]; notes: string[] };

export const manifestKeyOf = (orderId: string) => `trials/bakeoff/${orderId}/manifest.json`;

/** The 20 s with the most words in it (the start, with no transcript). */
export function bestSnippet(words: readonly TimedSpan[] | null, durationSec: number, len = SNIPPET_SEC): { inSec: number; outSec: number } {
  const span = Math.min(len, durationSec);
  if (!words?.length || durationSec <= len) return { inSec: 0, outSec: Math.round(span * 1000) / 1000 };
  let best = 0;
  let bestAt = 0;
  for (let at = 0; at + len <= durationSec; at += 1) {
    const talk = words.reduce((s, w) => s + Math.max(0, Math.min(w.end, at + len) - Math.max(w.start, at)), 0);
    if (talk > best) {
      best = talk;
      bestAt = at;
    }
  }
  return { inSec: bestAt, outSec: bestAt + len };
}

/** A shuffle from a seed, so the blind order is fixed per sample and differs between samples. */
export function blindOrder(ids: readonly VariantId[], seed: string): VariantId[] {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  const out = ids.slice();
  for (let i = out.length - 1; i > 0; i--) {
    h = Math.imul(h ^ (h >>> 13), 0x5bd1e995) >>> 0;
    const j = h % (i + 1);
    [out[i], out[j]] = [out[j] as VariantId, out[i] as VariantId];
  }
  return out;
}

export type BakeoffDeps = {
  db: Db;
  blobs: BlobStore;
  tools: MediaTools;
  providers: Pick<ProviderLayer, "enhance">;
  deepFilter: DeepFilter;
};

/** Makes the trial set for an order's sources and writes its manifest. */
export async function runBakeoff(
  deps: BakeoffDeps,
  opts: { orderId: string; lane: LaneId; sourceIds?: readonly string[]; signal?: AbortSignal },
): Promise<BakeoffManifest> {
  const rows = opts.sourceIds?.length
    ? await deps.db.select().from(sourceMedia).where(inArray(sourceMedia.sourceId, [...opts.sourceIds]))
    : await deps.db.select().from(sourceMedia).where(eq(sourceMedia.orderId, opts.orderId));
  const recipe = recipeFor("enhance.voice");
  const preset = voicePreset(recipe, opts.lane);
  const signal = opts.signal ?? new AbortController().signal;
  const manifest: BakeoffManifest = { schema: "bakeoff/1", orderId: opts.orderId, lane: opts.lane, createdAt: new Date().toISOString(), recipe: `${recipe.station}@${recipe.version}`, samples: [], notes: [] };
  const dir = await mkdtemp(path.join(tmpdir(), "bakeoff-"));
  try {
    for (const row of rows) {
      if (!row.audioKey) continue;
      const durationSec = Number((row.probe as { durationSec?: number }).durationSec ?? 0);
      const { words } = await wordsOf(deps.db, deps.blobs, row.sourceId);
      const snip = bestSnippet(words, durationSec);
      const local = wordsInWindow(words, snip);
      const sub = path.join(dir, row.sourceId);
      await mkdir(sub, { recursive: true });
      const audio = path.join(sub, "source.flac");
      await deps.blobs.download(row.audioKey, audio);
      const base = `trials/bakeoff/${opts.orderId}/${row.sourceId}`;
      const variants: BakeoffVariant[] = [];
      const w = { sourceId: row.sourceId, inSec: snip.inSec, outSec: snip.outSec };
      for (const cap of [12, 18] as const) {
        const capDir = path.join(sub, `a${cap}`);
        await mkdir(capDir);
        const p: VoicePreset = { ...preset, denoiseDb: cap, noisyDenoiseDb: cap };
        const a = await tierA(deps.tools, audio, w, planVoice({ preset: p, noisy: false, musicLikely: false, deepFilter: deps.deepFilter }), capDir, { deepFilter: deps.deepFilter, signal });
        if (cap === 12) {
          await putFile(deps.blobs, `${base}/original.flac`, a.original, "audio/flac");
          variants.push({ id: "original", key: `${base}/original.flac`, scores: await scoreFile(deps.tools, a.original, local, signal) });
        }
        await putFile(deps.blobs, `${base}/a${cap}.flac`, a.enhanced, "audio/flac");
        variants.push({ id: cap === 12 ? "a12" : "a18", key: `${base}/a${cap}.flac`, scores: await scoreFile(deps.tools, a.enhanced, local, signal) });
      }
      const b = await deps.providers.enhance.clean(
        { audio: { r2Key: `${base}/original.flac` }, ...(preset.auphonicPreset ? { preset: preset.auphonicPreset } : {}) },
        { lane: opts.lane as BudgetLane, purpose: "bake-off tier B", key: paidCallKey(`bakeoff:${opts.orderId}`, `${row.sourceId}:B`), signal, subject: opts.orderId },
      );
      const bKey = b.assets.find((x) => x.r2Key)?.r2Key ?? null;
      if (b.skipped || !bKey) manifest.notes.push(`${row.sourceId}: no tier B (AUPHONIC_API_KEY is not set)`);
      else variants.push({ id: "b", key: bKey, scores: null });
      manifest.samples.push({ ...snip, sourceId: row.sourceId, variants, blind: blindOrder(variants.map((v) => v.id), `${opts.orderId}:${row.sourceId}`), pick: null, note: null });
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
  await putJson(deps.blobs, manifestKeyOf(opts.orderId), manifest);
  return manifest;
}

/**
 * Rye's pick on one sample, by blind label (A, B, ...) as the Compare view
 * showed it: saved on the manifest, and recorded as taste (stage enhance).
 */
export async function recordBakeoffPick(
  deps: { db: Db; blobs: BlobStore },
  orderId: string,
  sourceId: string,
  label: string,
  opts: { via: "telegram" | "web" | "mcp"; note?: string | null },
): Promise<BakeoffManifest> {
  const m = (await getJson(deps.blobs, manifestKeyOf(orderId))) as BakeoffManifest;
  const sample = m.samples.find((s) => s.sourceId === sourceId);
  if (!sample) throw new Error(`The bake-off for ${orderId} has no sample for ${sourceId}`);
  const index = label.trim().toUpperCase().charCodeAt(0) - 65;
  const pick = sample.blind[index];
  if (!pick) throw new Error(`No take ${label} in that sample`);
  sample.pick = pick;
  sample.note = opts.note?.trim() || null;
  await putJson(deps.blobs, manifestKeyOf(orderId), m);
  const name: Record<VariantId, string> = { original: "the original", a12: "tier A at 12 dB", a18: "tier A at 18 dB", b: "tier B (Auphonic)" };
  await recordFeedback(deps.db, {
    lane: m.lane,
    text: `Bake-off: picked ${name[pick]}${sample.note ? `. ${sample.note}` : ""}`,
    via: opts.via,
    stage: "enhance",
    target: `trial:bakeoff:${orderId}:${sourceId}`,
    kind: "taste",
    summary: `bake-off pick ${pick} on ${sourceId}`,
  });
  return m;
}

/**
 * The lane's next enhance.voice recipe from the picks: the cap Rye picked
 * most, and the SNR line between "tier A was enough" and "wanted tier B"
 * moved to the middle of the picked samples' scores. Null until every sample
 * has a pick. Adopting it is Rye's word (0.8's /trial adopt).
 */
export function suggestedVoiceRecipe(m: BakeoffManifest, current: Recipe = recipeFor("enhance.voice")): Recipe | null {
  if (!m.samples.length || m.samples.some((s) => !s.pick)) return null;
  const count = (id: VariantId) => m.samples.filter((s) => s.pick === id).length;
  const cap = count("a18") > count("a12") ? 18 : 12;
  const snrOf = (s: BakeoffSample) => s.variants.find((v) => v.id === "original")?.scores?.snrDb ?? null;
  const wantedB = m.samples.filter((s) => s.pick === "b").map(snrOf).filter((x): x is number => x !== null);
  const fineA = m.samples.filter((s) => s.pick === "a12" || s.pick === "a18").map(snrOf).filter((x): x is number => x !== null);
  const thresholds = { ...((current.params.thresholds ?? {}) as Record<string, number>) };
  if (wantedB.length && fineA.length) thresholds.minSnrDb = Math.round(((Math.max(...wantedB) + Math.min(...fineA)) / 2) * 10) / 10;
  const presets = { ...((current.params.presets ?? {}) as Record<string, VoicePreset>) };
  const lanePreset = presets[m.lane];
  if (lanePreset) presets[m.lane] = { ...lanePreset, denoiseDb: cap, noisyDenoiseDb: Math.max(cap, lanePreset.noisyDenoiseDb) };
  return { ...current, version: current.version + 1, params: { ...current.params, presets, thresholds } };
}
