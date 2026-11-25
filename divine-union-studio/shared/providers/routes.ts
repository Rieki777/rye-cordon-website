// The routing table: which provider and model serves each kind of shot or
// sound, with what settings, at what price. Changing a model is a one-line
// edit here. Starting routes from docs/plans/2026-11-08-film-studio.md 4.4,
// with model ids checked against each provider's model list on 2026-11-17.
//
// PRICES: CHECK MONTHLY. They move (video-models.md section 3, audio.md 1.1,
// enhance.md 1.1 and 5). The Evolve review on the 1st looks at them; update
// `price` and `checkedOn` together.
import { ProviderRefused } from "./errors.ts";
import type { GenericInput, Op, ProviderId } from "./types.ts";

export type PriceUnit = "second" | "image" | "1k_chars" | "minute" | "1m_tokens" | "gpu_second";
export type Price = { usd: number; per: PriceUnit };

/**
 * How one of our input fields reaches the model: its parameter name, and how
 * the value is written. "seconds" sends 5, "string" sends "5", "s" sends "5s",
 * "array" wraps one value in a list.
 */
export type InputField = string | { name: string; as?: "seconds" | "string" | "s" | "array" };
export type InputMapping = Partial<Record<keyof GenericInput, InputField>>;

export type OpConfig = { model?: string; params?: Record<string, unknown>; inputs?: InputMapping };

/** A provider, a model, its settings and its price. */
export type Target = {
  provider: ProviderId;
  model: string;
  /** Sent with every call, under the mapped inputs. */
  params?: Record<string, unknown>;
  /** Our field names to the model's (fal and Replicate models each name them differently). */
  inputs?: InputMapping;
  /** Per-op overrides: a different endpoint for image-to-video, say. */
  ops?: Partial<Record<Op, OpConfig>>;
  price: Price;
};

export type Route = Target & {
  /** The ops this route can do. Anything else is refused before any money moves. */
  serves: Op[];
  /** Give up this long after submit: cancel, settle at the estimate, time out. */
  maxWaitMs: number;
  /** How often to poll an async job. */
  pollMs: number;
  /**
   * How long one submit may take. It runs on its own timer, not the
   * shutdown signal, so a synchronous call (audio, an Omni video) finishes
   * while the process drains. Always under STALE_SUBMIT_MS.
   */
  submitTimeoutMs: number;
  /** The length a call is priced and made at when it names none (music). */
  defaultDurationSec?: number;
  /** When `price` was last checked against the provider's page. */
  checkedOn: string;
  /** A shadow-mode trial (package 0.8): runWithShadow runs this next to the route. */
  candidate?: Target;
};

export const ROUTE_NAMES = [
  "cheap",
  "general",
  "performance",
  "transform",
  "wide",
  "stills",
  "voice",
  "isolate",
  "music",
  "sfx",
  "enhance",
  "embed",
  "gpu",
  "blender",
] as const;
export type RouteName = (typeof ROUTE_NAMES)[number];
export type Routes = Record<string, Route>;

const MINUTE = 60_000;
const VIDEO = { maxWaitMs: 20 * MINUTE, pollMs: 5000, submitTimeoutMs: 2 * MINUTE };
const SYNC = { maxWaitMs: 5 * MINUTE, pollMs: 2000, submitTimeoutMs: 5 * MINUTE };

/**
 * A call still `submitting` this long after it started was left by a run
 * that died mid-submit. It may have reached the provider, so it is failed at
 * its estimate and never sent again. Longer than any submit's own timeout.
 */
export const STALE_SUBMIT_MS = 30 * MINUTE;
const CHECKED = "2026-11-17";

export const DEFAULT_ROUTES: Record<RouteName, Route> = {
  // Drafts, previz, animatic motion tests. Gemini API, $12/M video tokens: $0.023/s at 360p.
  cheap: {
    provider: "gemini",
    model: "gemini-omni-1.2-flash",
    params: { resolution: "360p" },
    price: { usd: 0.023, per: "second" },
    serves: ["video.generate", "video.imageToVideo", "video.transform", "video.extend"],
    ...VIDEO,
    // Omni answers when the video is made.
    submitTimeoutMs: 10 * MINUTE,
    checkedOn: CHECKED,
  },
  // Establishing shots, landscapes, inserts. Wan 3.0 on fal: $0.10/s at 720p.
  general: {
    provider: "fal",
    model: "alibaba/wan-3.0/text-to-video",
    params: { resolution: "720p" },
    inputs: { prompt: "prompt", durationSec: { name: "duration", as: "seconds" }, aspectRatio: "aspect_ratio" },
    ops: { "video.imageToVideo": { model: "alibaba/wan-3.0/image-to-video", inputs: { image: "start_image_url" } } },
    price: { usd: 0.1, per: "second" },
    serves: ["video.generate", "video.imageToVideo"],
    ...VIDEO,
    checkedOn: CHECKED,
  },
  // Consistent characters, dialogue. Seedance 2.5 on Replicate at 720p, $0.2312/s; Kling 4.0 is the second.
  performance: {
    provider: "replicate",
    model: "bytedance/seedance-2.5",
    params: { resolution: "720p" },
    inputs: {
      prompt: "prompt",
      durationSec: { name: "duration", as: "seconds" },
      aspectRatio: "aspect_ratio",
      image: "image",
      refs: "reference_images",
    },
    price: { usd: 0.2312, per: "second" },
    serves: ["video.generate", "video.imageToVideo"],
    ...VIDEO,
    checkedOn: CHECKED,
  },
  // Real footage restyled. Kling 4.0 edit on fal, about $0.28/s (Beeble and Runway Aleph need their own adapters).
  transform: {
    provider: "fal",
    model: "kling/v4/video-to-video/edit",
    params: { resolution: "720p", keep_audio: true },
    inputs: { prompt: "prompt", video: "video_url", refs: "image_urls" },
    price: { usd: 0.28, per: "second" },
    serves: ["video.transform"],
    ...VIDEO,
    checkedOn: CHECKED,
  },
  // Native 21:9, keyframed camera paths. Luma Ray 3.2 on Replicate: $0.06/s at 720p.
  wide: {
    provider: "replicate",
    model: "luma/ray-3.2",
    params: { resolution: "720p", aspect_ratio: "21:9" },
    inputs: { prompt: "prompt", durationSec: { name: "duration", as: "seconds" }, aspectRatio: "aspect_ratio", image: "start_image" },
    price: { usd: 0.06, per: "second" },
    serves: ["video.generate", "video.imageToVideo"],
    ...VIDEO,
    checkedOn: CHECKED,
  },
  // Bible sheets, plates, keyframes. Seedream 5.0 Pro on fal, "cents" an image (about $0.04).
  stills: {
    provider: "fal",
    model: "bytedance/seedream/v5/pro/text-to-image",
    params: { image_size: "auto_2K" },
    inputs: { prompt: "prompt", count: "num_images" },
    ops: { "image.withRefs": { model: "bytedance/seedream/v5/pro/edit", inputs: { refs: "image_urls" } } },
    price: { usd: 0.04, per: "image" },
    serves: ["image.generate", "image.withRefs"],
    ...SYNC,
    checkedOn: CHECKED,
  },
  // Narration, characters, Rye's clone. ElevenLabs v4: $0.08 per 1K characters.
  voice: {
    provider: "elevenlabs",
    model: "eleven_v4",
    params: { output_format: "mp3_44100_128" },
    price: { usd: 0.08, per: "1k_chars" },
    serves: ["voice.tts"],
    ...SYNC,
    checkedOn: CHECKED,
  },
  // Speech out of a noisy room. ElevenLabs Voice Isolator: $0.12 a minute.
  isolate: {
    provider: "elevenlabs",
    model: "audio-isolation",
    price: { usd: 0.12, per: "minute" },
    serves: ["voice.isolate"],
    maxWaitMs: 15 * MINUTE,
    pollMs: 2000,
    // Up to an hour of audio, answered when it is clean.
    submitTimeoutMs: 15 * MINUTE,
    checkedOn: CHECKED,
  },
  // Score cues and beds. Eleven Music v2.5: $0.15 a minute. Self-serve terms exclude "film" (audio.md 3.1).
  music: {
    provider: "elevenlabs",
    model: "music_v2_5",
    price: { usd: 0.15, per: "minute" },
    serves: ["music.compose"],
    ...SYNC,
    submitTimeoutMs: 10 * MINUTE,
    defaultDurationSec: 30,
    checkedOn: CHECKED,
  },
  // Foley and ambience. ElevenLabs SFX v3: $0.12 a minute, up to 30 s each.
  sfx: {
    provider: "elevenlabs",
    model: "eleven_text_to_sound_v3",
    price: { usd: 0.12, per: "minute" },
    serves: ["sfx.generate"],
    ...SYNC,
    checkedOn: CHECKED,
  },
  // Voice cleanup for bad rooms. Auphonic: about $0.99 to $1.22 an hour of audio; the high end here.
  enhance: {
    provider: "auphonic",
    model: "production",
    params: { denoise: true, leveler: true, loudnesstarget: -16, output: "wav" },
    price: { usd: 1.22 / 60, per: "minute" },
    serves: ["enhance.clean"],
    maxWaitMs: 60 * MINUTE,
    pollMs: 10_000,
    submitTimeoutMs: 2 * MINUTE,
    checkedOn: CHECKED,
  },
  // Library search and matching. Gemini embeddings: about $0.15 per million input tokens.
  embed: {
    provider: "gemini",
    model: "gemini-embedding-2",
    price: { usd: 0.15, per: "1m_tokens" },
    serves: ["embed.text"],
    ...SYNC,
    checkedOn: CHECKED,
  },
  // GPU jobs (heavy denoise, mattes, upscales). Modal L4: $0.000222/s. A stub until it is built.
  gpu: {
    provider: "modal",
    model: "l4",
    price: { usd: 0.000222, per: "gpu_second" },
    serves: ["gpu.run"],
    maxWaitMs: 60 * MINUTE,
    pollMs: 10_000,
    submitTimeoutMs: 2 * MINUTE,
    checkedOn: CHECKED,
  },
  // The Blender station (stations/19-blender): modal/blender_render.py on L40S. Priced per container second at Modal's list
  // price for the GPU, 4 cores and 16 GiB ($0.000542 + $0.0000524 + $0.0000355); Modal reports the seconds (x-gpu-seconds).
  blender: {
    provider: "modal",
    model: "l40s",
    price: { usd: 0.00062992, per: "gpu_second" },
    serves: ["gpu.run"],
    // Longer than clip()'s own 60-minute timeout in modal/blender_render.py, so the layer never gives up on a call
    // Modal is still running (and on a timeout it cancels it through /cancel).
    maxWaitMs: 75 * MINUTE,
    pollMs: 10_000,
    submitTimeoutMs: 2 * MINUTE,
    checkedOn: "2026-11-24",
  },
};

/** How many calls this process runs at once per provider: under each plan's limit. */
export const PROVIDER_CONCURRENCY: Record<ProviderId, number> = {
  replicate: 5,
  fal: 4,
  gemini: 4,
  // The Creator plan allows 5 at once; leave room for Rye's own sessions.
  elevenlabs: 3,
  auphonic: 2,
  modal: 2,
};

export type ResolvedTarget = {
  provider: ProviderId;
  model: string;
  params: Record<string, unknown>;
  inputs: InputMapping;
  price: Price;
};

/** The provider, model, settings and input names for one op on a target, with its op override applied. */
export function resolveTarget(target: Target, op: Op): ResolvedTarget {
  const o = target.ops?.[op] ?? {};
  return {
    provider: target.provider,
    model: o.model ?? target.model,
    params: { ...(target.params ?? {}), ...(o.params ?? {}) },
    inputs: { ...(target.inputs ?? {}), ...(o.inputs ?? {}) },
    price: target.price,
  };
}

/** The route's target for this op, or ProviderRefused if the route doesn't serve it. */
export function targetFor(route: Route, op: Op, name = "this"): ResolvedTarget {
  if (!route.serves.includes(op)) throw new ProviderRefused(route.provider, `The ${name} route can't do ${op}`);
  return resolveTarget(route, op);
}

/** A video with no length asked for is billed as this many seconds. */
export const DEFAULT_VIDEO_SEC = 5;

/** How many of the price's units this input uses. defaultDurationSec: the route's, for a call that names no length. */
export function unitsOf(per: PriceUnit, input: GenericInput, defaultDurationSec?: number): number {
  switch (per) {
    case "second":
      return input.durationSec ?? DEFAULT_VIDEO_SEC;
    case "image":
      return input.count ?? 1;
    case "1k_chars":
      return (input.text ?? "").length / 1000;
    case "minute":
      return (input.durationSec ?? defaultDurationSec ?? 0) / 60;
    case "1m_tokens":
      // About four characters a token.
      return (input.texts ?? []).reduce((n, t) => n + t.length, 0) / 4 / 1e6;
    case "gpu_second":
      return input.estimateSec ?? 0;
  }
}

export function estimateUsd(price: Price, input: GenericInput, defaultDurationSec?: number): number {
  return Math.round(price.usd * unitsOf(price.per, input, defaultDurationSec) * 1e6) / 1e6;
}
