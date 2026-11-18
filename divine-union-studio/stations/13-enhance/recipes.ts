// The versioned recipes of the media stations (WP 1.3, M1 plan 2.6), in WP
// 0.8's shape. Until 0.8's shared/stations.ts merges, these are the
// defaults; at that rebase they become its defaults and currentRecipe()
// replaces recipeFor(). Every output stamps recipeKey(): the window rows,
// source_media.recipe, the job keys. A parameter change is a new version.
import { createHash } from "node:crypto";
import type { LaneId } from "../../shared/lanes.ts";

export type MediaStation = "normalize" | "sync" | "enhance.voice" | "enhance.picture";

export type Recipe = {
  station: MediaStation;
  impl: string;
  version: number;
  routes: string[];
  params: Record<string, unknown>;
};

/** A lane's voice chain (enhance.md 1.5): starting values, set by the bake-off. */
export type VoicePreset = {
  highpassHz: number;
  /** The denoiser's cap in dB, and the cap on a window scored noisy. */
  denoiseDb: number;
  noisyDenoiseDb: number;
  mudDb: number;
  presenceDb: number;
  deess: number;
  /** How much original stays under the cleaned voice (SEEDS keeps the homestead). */
  ambience: number;
  /** Auphonic preset name for tier B, when the lane has one. */
  auphonicPreset: string | null;
};

const BASE_VOICE: VoicePreset = {
  highpassHz: 80,
  denoiseDb: 12,
  noisyDenoiseDb: 18,
  mudDb: -2.5,
  presenceDb: 2,
  deess: 0.35,
  ambience: 0,
  auphonicPreset: null,
};

/** Per-lane voice presets. Divine Union is punchier; SEEDS keeps air and ambience. */
export const VOICE_PRESETS: Record<LaneId, VoicePreset> = {
  "divine-union": { ...BASE_VOICE, presenceDb: 3 },
  seeds: { ...BASE_VOICE, highpassHz: 70, presenceDb: 1.5, ambience: 0.15 },
  "regen-civics": { ...BASE_VOICE, ambience: 0.1 },
  rye: { ...BASE_VOICE },
};

/** The scores that pick a voice tier (voice-scores.ts). The bake-off sets them. */
export type TierThresholds = {
  /** Under this SNR (dB) a window wants more than tier A. */
  minSnrDb: number;
  maxWind: number;
  maxReverb: number;
  maxClipping: number;
  /** Over this, the window is music-likely: no denoiser, no AI cleaner. */
  musicLikely: number;
  /** A tier B result still worse than this goes on to C. */
  stillBadSnrDb: number;
};

export const DEFAULT_THRESHOLDS: TierThresholds = {
  minSnrDb: 18,
  maxWind: 0.35,
  maxReverb: 0.04,
  maxClipping: 0.002,
  musicLikely: 0.5,
  stillBadSnrDb: 12,
};

export const DEFAULT_RECIPES: Record<MediaStation, Recipe> = {
  normalize: {
    station: "normalize",
    impl: "ffmpeg",
    version: 1,
    routes: [],
    params: { proxyShortEdge: 540, fps: 30, proxyCrf: 28, stills: 12, flacRate: 48_000, mezzShortEdge: 1080 },
  },
  sync: {
    station: "sync",
    impl: "gcc-phat",
    version: 1,
    routes: [],
    params: { rate: 8000, windowSec: 60, minConfidence: 15, searchSec: 30, lateWindow: true },
  },
  "enhance.voice": {
    station: "enhance.voice",
    impl: "tiers",
    version: 1,
    routes: ["enhance", "isolate", "gpu"],
    params: { presets: VOICE_PRESETS, thresholds: DEFAULT_THRESHOLDS, padSec: 2 },
  },
  "enhance.picture": {
    station: "enhance.picture",
    impl: "ffmpeg",
    version: 1,
    routes: [],
    params: {
      wbStrength: 0.5,
      normalize: "smoothing=30:independence=0:strength=0.4",
      maxExposureStops: 0.7,
      matchStrength: 0.7,
      matchFlagDelta: 0.08,
      maxStabilizeCrop: 0.1,
      crf: 16,
      maxLongEdge: 3840,
      fps: 30,
    },
  },
};

/** The recipe a station runs for a lane. 0.8's currentRecipe() takes over at the rebase. */
export function recipeFor(station: MediaStation): Recipe {
  return DEFAULT_RECIPES[station];
}

/** A stable hash of the whole recipe: keys sorted, so field order never changes it. */
export function recipeHash(r: Recipe): string {
  const canon = (v: unknown): unknown =>
    Array.isArray(v) ? v.map(canon) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon((v as Record<string, unknown>)[k])])) : v;
  return createHash("sha256").update(JSON.stringify(canon(r))).digest("hex").slice(0, 12);
}

/** "enhance.voice@1#ab12cd34ef56": what a window, a row or a job key stamps. */
export function recipeKey(r: Recipe): string {
  return `${r.station}@${r.version}#${recipeHash(r)}`;
}

export function voicePreset(r: Recipe, lane: LaneId): VoicePreset {
  const presets = (r.params.presets ?? VOICE_PRESETS) as Record<string, VoicePreset>;
  return presets[lane] ?? BASE_VOICE;
}

export function thresholdsOf(r: Recipe): TierThresholds {
  return { ...DEFAULT_THRESHOLDS, ...((r.params.thresholds ?? {}) as Partial<TierThresholds>) };
}
