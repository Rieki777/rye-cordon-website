// The provider layer's types: what a station asks for and what it gets back.
// One interface per kind of generation, each served by routes in
// shared/providers/routes.ts and adapters in shared/providers/adapters/.
// docs/plans/wp-0.6-providers.md has the whole design.
import type { BudgetLane } from "../config.ts";

export const PROVIDERS = ["replicate", "fal", "gemini", "elevenlabs", "auphonic", "modal"] as const;
export type ProviderId = (typeof PROVIDERS)[number];

/** Every kind of call a route can serve. */
export const OPS = [
  "image.generate",
  "image.withRefs",
  "video.generate",
  "video.imageToVideo",
  "video.transform",
  "video.extend",
  "voice.tts",
  "voice.isolate",
  "music.compose",
  "sfx.generate",
  "enhance.clean",
  "gpu.run",
  "embed.text",
] as const;
export type Op = (typeof OPS)[number];
export type VideoOp = Extract<Op, `video.${string}`>;

/** A file going in: something in R2 (the layer presigns it) or a link. */
export type MediaRef = { r2Key: string } | { url: string };

/** Who is paying for a call, why, and under what key. Every call takes one. */
export type CallContext = {
  /** The lane whose budget it draws on. Null is the reserve. */
  lane: BudgetLane | null;
  /** A few words for /costs and the call's row: "shot 3", "voiceover". */
  purpose: string;
  /** paidCallKey(job, step): the same on every retry, so a retry never pays twice. */
  key: string;
  signal: AbortSignal;
  /** What it was for: an upload's source_id, an order id. */
  subject?: string | null;
  /** The order the call works for (red team H5): held to the order's budget. */
  orderId?: string | null;
  /** The job making the call, for the ledger row. */
  jobId?: string | null;
  /** A shadow trial's candidate call (WP 0.8): the ledger tags it and holds it to the trial's cap. */
  trial?: { id: number; capUsd: number } | null;
};

export type Asset = { r2Key: string | null; url: string | null; contentType: string | null };

export type ProviderResult = {
  callId: string;
  route: string;
  provider: ProviderId;
  model: string;
  op: Op;
  /** The provider's own id for the job (a prediction id, a request id). */
  providerJobId: string | null;
  /** Every output, copied to R2 (r2Key) and with the provider's link when it gave one. */
  assets: Asset[];
  /** What the ledger was settled at. */
  costUsd: number;
  estimateUsd: number;
  /** Results that aren't media: embeddings. */
  data?: unknown;
  /** True when nothing ran: Auphonic with no key hands the input back. */
  skipped?: boolean;
};

export type ImageInput = { prompt: string; refs?: MediaRef[]; count?: number; aspectRatio?: string };
export type VideoInput = {
  prompt: string;
  durationSec?: number;
  aspectRatio?: string;
  /** The first frame (imageToVideo). */
  image?: MediaRef;
  /** The source (transform, extend). */
  video?: MediaRef;
  refs?: MediaRef[];
};
export type TtsInput = { text: string; voiceId: string };
/** durationSec: only for a link we don't hold. Audio in R2 is priced at its real length (ffprobe). */
export type IsolateInput = { audio: MediaRef; durationSec?: number };
/** No length: the route's default (30 s). */
export type MusicInput = { prompt: string; durationSec?: number; instrumental?: boolean };
export type SfxInput = { prompt: string; durationSec: number };
/** durationSec: only for a link we don't hold. Audio in R2 is priced at its real length (ffprobe). */
export type EnhanceInput = { audio: MediaRef; durationSec?: number; preset?: string };
export type GpuInput = { app: string; fn: string; input: Record<string, unknown>; estimateSec: number };
export type EmbedInput = { texts: string[] };

/** Every field any op takes, as one shape the layer and adapters pass around. */
export type GenericInput = Partial<
  ImageInput & VideoInput & TtsInput & IsolateInput & MusicInput & SfxInput & EnhanceInput & GpuInput & EmbedInput
>;

/** An async call: done already, or running with a provider_poll job finishing it. */
export type Submission = { state: "done"; result: ProviderResult } | { state: "running"; callId: string; pollJobId: string };

export interface ImageGen {
  /** With refs, the route's image.withRefs op (an edit model) runs. */
  generate(input: ImageInput, call: CallContext, route?: string): Promise<ProviderResult>;
}

export interface VideoGen {
  generate(route: string, input: VideoInput, call: CallContext): Promise<ProviderResult>;
  imageToVideo(route: string, input: VideoInput, call: CallContext): Promise<ProviderResult>;
  transform(route: string, input: VideoInput, call: CallContext): Promise<ProviderResult>;
  extend(route: string, input: VideoInput, call: CallContext): Promise<ProviderResult>;
  /**
   * Submits and returns at once; a provider_poll job polls it to the end.
   * parentJobId makes that job a child, so the parent waits for it (fan-in).
   */
  submit(route: string, op: VideoOp, input: VideoInput, call: CallContext & { parentJobId?: string | null }): Promise<Submission>;
}

export interface Voice {
  tts(input: TtsInput, call: CallContext, route?: string): Promise<ProviderResult>;
  /** Speech out of noise. ElevenLabs takes video files too. */
  isolate(input: IsolateInput, call: CallContext, route?: string): Promise<ProviderResult>;
}

export interface Music {
  compose(input: MusicInput, call: CallContext, route?: string): Promise<ProviderResult>;
}

export interface Sfx {
  generate(input: SfxInput, call: CallContext, route?: string): Promise<ProviderResult>;
}

export interface Enhance {
  /** Audio cleanup. With no Auphonic key, hands the input back untouched and free. */
  clean(input: EnhanceInput, call: CallContext, route?: string): Promise<ProviderResult>;
}

export interface Gpu {
  /** A generic Modal job. A stub until the GPU work is built. */
  run(input: GpuInput, call: CallContext, route?: string): Promise<ProviderResult>;
}

export interface Embed {
  /** One vector per text, in result.data. */
  embed(input: EmbedInput, call: CallContext, route?: string): Promise<ProviderResult & { data: number[][] }>;
}
