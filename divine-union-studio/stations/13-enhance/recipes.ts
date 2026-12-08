// The media stations' recipes (WP 1.3, M1 plan 2.6) through WP 0.8's
// registry (shared/stations.ts): normalize, sync, enhance (the voice) and
// enhance_picture. mediaRecipe() is the recipe a station runs now: the one
// Rye adopted (station_recipes), else MEDIA_DEFAULTS. Every output stamps
// recipeKey(): the window rows, source_media.recipe, the job keys. This
// file reads a recipe's flat params into the shapes the stations use.
import { eq } from "drizzle-orm";
import type { Conn } from "../../shared/db/client.ts";
import { stationRecipes } from "../../shared/db/schema.ts";
import type { LaneId } from "../../shared/lanes.ts";
import { MEDIA_DEFAULTS, fingerprint, type ParamValue, type Recipe } from "../../shared/stations.ts";

export type MediaStation = keyof typeof MEDIA_DEFAULTS;
export type { Recipe };

/** The recipe the station runs now: adopted, or the default. */
export async function mediaRecipe(db: Conn, station: MediaStation): Promise<Recipe> {
  const [row] = await db.select().from(stationRecipes).where(eq(stationRecipes.station, station));
  return row?.recipe ?? MEDIA_DEFAULTS[station];
}

/** The default, for pure code and tests. */
export const defaultMediaRecipe = (station: MediaStation): Recipe => MEDIA_DEFAULTS[station];

/** "enhance@1#ab12cd34ef56": what a window, a row or a job key stamps. */
export function recipeKey(r: Recipe): string {
  return `${r.station}@${r.version}#${fingerprint(r)}`;
}
export const recipeHash = (r: Recipe): string => fingerprint(r);

const num = (r: Recipe, k: string, d: number): number => {
  const v = r.params[k];
  return typeof v === "number" && Number.isFinite(v) ? v : d;
};
const str = (r: Recipe, k: string, d: string): string => {
  const v = r.params[k];
  return typeof v === "string" ? v : d;
};

/** A lane's voice chain (enhance.md 1.5): starting values; the bake-off's picks override them per lane. */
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

const BASE_VOICE: VoicePreset = { highpassHz: 80, denoiseDb: 12, noisyDenoiseDb: 18, mudDb: -2.5, presenceDb: 2, deess: 0.35, ambience: 0, auphonicPreset: null };

/**
 * Presets "v1": Divine Union punchier; Regen Civics (with SEEDS merged into
 * it, 2026-11-17: the homestead and the ship, and the Rye lane, 2026-11-22)
 * keeps air and ambience.
 */
export const VOICE_PRESETS: Record<LaneId, VoicePreset> = {
  "divine-union": { ...BASE_VOICE, presenceDb: 3 },
  "regen-civics": { ...BASE_VOICE, highpassHz: 70, presenceDb: 1.5, ambience: 0.15 },
};

const PRESET_KEYS: Record<keyof VoicePreset, string> = {
  highpassHz: "highpass_hz",
  denoiseDb: "denoise_db",
  noisyDenoiseDb: "noisy_denoise_db",
  mudDb: "mud_db",
  presenceDb: "presence_db",
  deess: "deess",
  ambience: "ambience",
  auphonicPreset: "auphonic_preset",
};

/** The lane's preset with the recipe's `<lane>.<field>` overrides. */
export function voicePreset(r: Recipe, lane: LaneId): VoicePreset {
  const p: VoicePreset = { ...(VOICE_PRESETS[lane] ?? BASE_VOICE) };
  for (const [field, key] of Object.entries(PRESET_KEYS) as [keyof VoicePreset, string][]) {
    const v = r.params[`${lane}.${key}`];
    if (v === undefined) continue;
    if (field === "auphonicPreset") p.auphonicPreset = typeof v === "string" ? v : null;
    else if (typeof v === "number") (p[field] as number) = v;
  }
  return p;
}

/** The params that set one lane's preset fields: what a new recipe version carries. */
export function presetParams(lane: LaneId, set: Partial<VoicePreset>): Record<string, ParamValue> {
  return Object.fromEntries(Object.entries(set).map(([f, v]) => [`${lane}.${PRESET_KEYS[f as keyof VoicePreset]}`, v as ParamValue]));
}

/** The scores that pick a voice tier (voice-scores.ts). The bake-off sets them. */
export type TierThresholds = {
  minSnrDb: number;
  maxWind: number;
  maxReverb: number;
  maxClipping: number;
  /** Over this, the window is music-likely: no denoiser, no AI cleaner. */
  musicLikely: number;
  /** A tier B result still worse than this goes on to C. */
  stillBadSnrDb: number;
};

export const DEFAULT_THRESHOLDS: TierThresholds = thresholdsOf(MEDIA_DEFAULTS.enhance);

export function thresholdsOf(r: Recipe): TierThresholds {
  return {
    minSnrDb: num(r, "min_snr_db", 18),
    maxWind: num(r, "max_wind", 0.35),
    maxReverb: num(r, "max_reverb", 0.04),
    maxClipping: num(r, "max_clipping", 0.002),
    musicLikely: num(r, "music_likely", 0.5),
    stillBadSnrDb: num(r, "still_bad_snr_db", 12),
  };
}

export const padSecOf = (r: Recipe): number => num(r, "pad_sec", 2);

export type NormalizeParams = { proxyShortEdge: number; fps: number; proxyCrf: number; stills: number; flacRate: number; mezzShortEdge: number };
export function normalizeParams(r: Recipe = MEDIA_DEFAULTS.normalize): NormalizeParams {
  return {
    proxyShortEdge: num(r, "proxy_short_edge", 540),
    fps: num(r, "fps", 30),
    proxyCrf: num(r, "proxy_crf", 28),
    stills: num(r, "stills", 12),
    flacRate: num(r, "flac_rate", 48_000),
    mezzShortEdge: num(r, "mezz_short_edge", 1080),
  };
}

export type SyncParams = { rate: number; windowSec: number; minConfidence: number; searchSec: number; lateWindow: boolean };
export function syncParams(r: Recipe = MEDIA_DEFAULTS.sync): SyncParams {
  return {
    rate: num(r, "rate", 8000),
    windowSec: num(r, "window_sec", 60),
    minConfidence: num(r, "min_confidence", 15),
    searchSec: num(r, "search_sec", 30),
    lateWindow: r.params.late_window !== false,
  };
}

export type PictureParams = {
  wbStrength: number;
  normalize: string;
  maxExposureStops: number;
  exposureTarget: number;
  matchStrength: number;
  matchFlagDelta: number;
  /** A per-channel match gain outside [1/x, x] is refused. */
  maxMatchGain: number;
  maxStabilizeCrop: number;
  /** Corrections past these are taste items Rye sees as a before and after. */
  tasteExposureStops: number;
  tasteWbShift: number;
  shakyAbove: number;
  darkBelow: number;
  noisyAbove: number;
  crf: number;
  maxLongEdge: number;
  fps: number;
};
export function pictureParams(r: Recipe = MEDIA_DEFAULTS.enhance_picture): PictureParams {
  return {
    wbStrength: num(r, "wb_strength", 0.5),
    normalize: str(r, "normalize", "smoothing=30:independence=0:strength=0.4"),
    maxExposureStops: num(r, "max_exposure_stops", 0.7),
    exposureTarget: num(r, "exposure_target", 0.45),
    matchStrength: num(r, "match_strength", 0.7),
    matchFlagDelta: num(r, "match_flag_delta", 0.08),
    maxMatchGain: num(r, "max_match_gain", 1.25),
    maxStabilizeCrop: num(r, "max_stabilize_crop", 0.1),
    tasteExposureStops: num(r, "taste_exposure_stops", 0.3),
    tasteWbShift: num(r, "taste_wb_shift", 0.06),
    shakyAbove: num(r, "shaky_above", 0.004),
    darkBelow: num(r, "dark_below", 0.3),
    noisyAbove: num(r, "noisy_above", 3),
    crf: num(r, "crf", 16),
    maxLongEdge: num(r, "max_long_edge", 3840),
    fps: num(r, "fps", 30),
  };
}
