// What a Blender render costs before it runs (docs/plans/wp-blender.md, Cost).
// Measured on the test scene (modal/blender_test, Cycles on a Modal L40S,
// 96 samples): about 17 s a frame at 2160x3840, 240 frames for about $2.63.
// 1080x1920 is a quarter of the pixels, so about a quarter of the time.
// Each GPU container adds about 30 s (Blender's start, the scene build, the
// first BVH). The chunking mirrors modal/blender_render.py plan_chunks.

/** One L40S container a second at Modal's list prices: the GPU, 4 cores, 16 GiB. The `blender` route's price. */
export const L40S_RATE_PER_S = 0.000542 + 4 * 0.0000131 + 16 * 0.00000222;
/** Seconds a frame at 2160x3840 and 96 samples, measured. */
export const SEC_PER_FRAME_4K = 17;
/** Each container's start, scene build and first BVH, in seconds. */
export const CONTAINER_OVERHEAD_S = 30;
/** The hard stop on Modal, as a multiple of a call's estimate: the most it can spend however long Blender takes. */
export const HARD_STOP_X = 1.5;

export const FPS = 24;
export const MIN_SECONDS = 4;
export const MAX_SECONDS = 10;
export const DEFAULT_SECONDS = 6;

export const SIZES = {
  "1080": { width: 1080, height: 1920, label: "1080x1920" },
  "4k": { width: 2160, height: 3840, label: "2160x3840" },
} as const;
export type Size = keyof typeof SIZES;

/** The clip's settings, and the preview still's (a quarter of the pixels of 1080x1920, a quarter of the samples). */
export const CLIP_SAMPLES = 96;
export const PREVIEW = { size: "1080" as Size, scale: 50, samples: 24 } as const;

/** Seconds one frame takes at this size, sample count and resolution percentage. */
export function secondsPerFrame(size: Size, samples = CLIP_SAMPLES, scale = 100): number {
  const full = size === "4k" ? SEC_PER_FRAME_4K : SEC_PER_FRAME_4K / 4;
  return full * (samples / 96) * (scale / 100) ** 2;
}

/** How many GPU containers a clip is split across: about six minutes of rendering each, 8 to 60 frames. */
export function chunkCount(frames: number, spf: number): number {
  const size = Math.max(8, Math.min(60, Math.ceil(340 / Math.max(spf, 0.01))));
  return Math.ceil(frames / size);
}

export type Estimate = { frames: number; chunks: number; gpuSeconds: number; usd: number };

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** A clip of `seconds` at `size`: frames x seconds a frame, plus each container's overhead, at the L40S rate. */
export function estimateClip(size: Size, seconds: number, samples = CLIP_SAMPLES): Estimate {
  const frames = Math.round(seconds * FPS);
  const spf = secondsPerFrame(size, samples);
  const chunks = chunkCount(frames, spf);
  const gpuSeconds = Math.ceil(frames * spf + chunks * CONTAINER_OVERHEAD_S);
  return { frames, chunks, gpuSeconds, usd: round4(gpuSeconds * L40S_RATE_PER_S) };
}

/** The preview still: one frame at half size and a quarter of the samples, in one container (its start counted once more). */
export function estimateStill(): Estimate {
  const gpuSeconds = Math.ceil(secondsPerFrame(PREVIEW.size, PREVIEW.samples, PREVIEW.scale) + CONTAINER_OVERHEAD_S + 15);
  return { frames: 1, chunks: 1, gpuSeconds, usd: round4(gpuSeconds * L40S_RATE_PER_S) };
}

/** "$0.44", "$2.80". */
export const dollars = (usd: number): string => `$${usd.toFixed(2)}`;

/**
 * The most a Modal call may run up, from its estimate: HARD_STOP_X times the
 * estimate's seconds, at least MIN_HARD_STOP_S. It is the call's max_usd
 * (Modal's deadlines come from it), what the ledger reserves, and what a
 * failed call that reports nothing is settled at.
 */
export function hardStop(est: Pick<Estimate, "gpuSeconds">): { seconds: number; usd: number } {
  const seconds = Math.max(MIN_HARD_STOP_S, Math.ceil(est.gpuSeconds * HARD_STOP_X));
  return { seconds, usd: Math.ceil(seconds * L40S_RATE_PER_S * 1e4) / 1e4 };
}
export const MIN_HARD_STOP_S = 90;

/** One scene-writer run's budget cap (SCENE_CAPS.maxBudgetUsd): what the cap reckons each run at, its worst case. */
export const SCENE_RUN_CAP_USD = 0.25;
/** A preview step for the cap: two scene runs (a redraft is allowed) at their budget caps, and the still. */
export const previewStepUsd = (): number => Math.round((2 * SCENE_RUN_CAP_USD + estimateStill().usd) * 1e4) / 1e4;

/**
 * What a Modal call may run up: its hard stop, but never more than what's
 * left of the take's cap. Null when what's left is under the estimate (the
 * step is refused). The seconds are what the ledger reserves.
 */
export function callBudget(est: Pick<Estimate, "gpuSeconds" | "usd">, capUsd: number, spentUsd: number): { seconds: number; usd: number } | null {
  const hard = hardStop(est);
  const left = Math.floor((capUsd - spentUsd) * 1e4) / 1e4;
  if (left < est.usd) return null;
  if (left >= hard.usd) return hard;
  return { seconds: Math.floor(left / L40S_RATE_PER_S), usd: left };
}

/**
 * The one line Rye reads when the next step would take the take past the cap
 * (BLENDER_JOB_CAP_USD covers a whole take: every draft, still and clip), or
 * null when it fits.
 */
export function capRefusal(stepUsd: number, capUsd: number, spentUsd = 0, what = "rendering this clip"): string | null {
  if (spentUsd + stepUsd <= capUsd + 1e-9) return null;
  const spent = spentUsd > 0 ? `, and this take has spent ${dollars(spentUsd)}` : "";
  return `Not ${what}: about ${dollars(stepUsd)}${spent}, over the ${dollars(capUsd)} cap (BLENDER_JOB_CAP_USD).`;
}

/** The longest clip at this size that fits what's left of the cap, in whole seconds, or null when even the shortest doesn't. */
export function longestUnderCap(size: Size, capUsd: number, spentUsd = 0): number | null {
  for (let s = MAX_SECONDS; s >= MIN_SECONDS; s--) if (spentUsd + estimateClip(size, s).usd <= capUsd) return s;
  return null;
}
