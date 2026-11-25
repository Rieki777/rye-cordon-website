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
/** The hard stop on Modal, as a multiple of the cap: the most a job can spend however a scene behaves. */
export const HARD_STOP_X = 1.25;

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

/** The one line Rye reads when a job is over the cap, or null when it fits. */
export function capRefusal(estimateUsd: number, capUsd: number, what = "this clip"): string | null {
  if (estimateUsd <= capUsd) return null;
  return `Not rendering ${what}: about ${dollars(estimateUsd)}, over the ${dollars(capUsd)} cap (BLENDER_JOB_CAP_USD).`;
}

/** The longest clip at this size the cap allows, in whole seconds, or null when even the shortest is over. */
export function longestUnderCap(size: Size, capUsd: number): number | null {
  for (let s = MAX_SECONDS; s >= MIN_SECONDS; s--) if (estimateClip(size, s).usd <= capUsd) return s;
  return null;
}
