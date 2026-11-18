// The paid voice tiers (WP 1.3, worker role; enhance.md 6 step 6), through
// the provider layer, routed by a window's scores:
// - B: Auphonic with the lane's preset (route `enhance`). Without
//   AUPHONIC_API_KEY the layer's no-op hands the audio back, free: the window
//   stays on tier A with the flag no_auphonic and nothing is booked.
// - C: ElevenLabs Voice Isolator (route `isolate`), only when B ran and still
//   scores badly.
// - D: Resemble Enhance on Modal (route `gpu`), only when Modal is set up and
//   C (or B) still scores badly. Always a taste item.
// Every cleaner runs on the original window, never on another cleaner's
// output, so two AI cleaners never stack; only one result is ever kept. The
// best result that scored better than the original wins; if none did, the
// original stays and the window is flagged. Each paid call's key is
// paidCallKey(job, tier), so a retry finds the saved result and never pays twice.
import { paidCallKey } from "../../shared/jobs.ts";
import type { BudgetLane } from "../../shared/config.ts";
import type { ProviderLayer } from "../../shared/providers/layer.ts";
import { ProviderError } from "../../shared/providers/errors.ts";
import type { ProviderResult } from "../../shared/providers/types.ts";
import { betterThan, quality, stillBad, type VoiceScores } from "../09-normalize/voice-scores.ts";
import type { TierThresholds, VoicePreset } from "./recipes.ts";

export type Tier = "A" | "B" | "C" | "D";

export type Candidate = { tier: Tier | "original"; key: string; scores: VoiceScores; callId: string | null };

export type RemoteInput = {
  lane: BudgetLane;
  orderId: string;
  windowId: string;
  /** The original window audio in R2, which every cleaner gets. */
  originalKey: string;
  /** Tier A's result, the fallback. */
  tierA: { key: string; scores: VoiceScores };
  before: VoiceScores;
  durationSec: number;
  musicLikely: boolean;
  preset: VoicePreset;
  thresholds: TierThresholds;
  job: { idempotencyKey: string; id?: string | null };
  signal: AbortSignal;
};

export type RemoteDeps = {
  providers: Pick<ProviderLayer, "enhance" | "voice" | "gpu" | "configured">;
  /** Scores an audio file in R2 over the window's word times. */
  score(key: string): Promise<VoiceScores>;
  /** A link the GPU app can fetch the original from. */
  presign(key: string): Promise<string>;
};

export type RemoteOutcome = {
  chosen: Candidate;
  tried: Candidate[];
  flags: string[];
  taste: boolean;
};

/** The GPU app and function tier D runs (modal/voice_enhance.py). */
export const TIER_D_APP = { app: "voice-enhance", fn: "enhance" } as const;

function firstAudio(res: ProviderResult): string | null {
  return res.assets.find((a) => a.r2Key)?.r2Key ?? null;
}

/** Runs B, then C, then D as the scores call for them, and picks the result. */
export async function runRemoteTiers(deps: RemoteDeps, input: RemoteInput): Promise<RemoteOutcome> {
  const flags: string[] = [];
  const original: Candidate = { tier: "original", key: input.originalKey, scores: input.before, callId: null };
  const a: Candidate = { tier: "A", key: input.tierA.key, scores: input.tierA.scores, callId: null };
  const tried: Candidate[] = [a];
  if (input.musicLikely) {
    flags.push("music_likely_no_ai");
    return pick(original, tried, flags);
  }
  const call = (tier: Tier, purpose: string) => ({
    lane: input.lane,
    purpose,
    key: paidCallKey(input.job.idempotencyKey, `voice-${tier}`),
    signal: input.signal,
    subject: input.orderId,
    jobId: input.job.id ?? null,
  });
  /**
   * A tier that errors is skipped with a flag; the window keeps what it has.
   * The ledger already holds whatever the call may have cost, and a budget
   * stop (not a provider error) goes up to the job.
   */
  const attempt = async (tier: Tier, run: () => Promise<ProviderResult>): Promise<ProviderResult | null> => {
    try {
      return await run();
    } catch (err) {
      // A rate limit spent nothing and passes: the job's retry asks again later.
      if (!(err instanceof ProviderError) || err.kind === "rate_limited") throw err;
      flags.push(`tier_${tier.toLowerCase()}_${err.kind}`);
      return null;
    }
  };
  // B: Auphonic, or a free no-op without its key.
  const b = await attempt("B", () =>
    deps.providers.enhance.clean(
      { audio: { r2Key: input.originalKey }, ...(input.preset.auphonicPreset ? { preset: input.preset.auphonicPreset } : {}) },
      call("B", "voice tier B"),
    ),
  );
  let last: Candidate | null = null;
  if (!b) {
    // Flagged above.
  } else if (b.skipped) {
    flags.push("no_auphonic");
  } else {
    const key = firstAudio(b);
    if (key) {
      last = { tier: "B", key, scores: await deps.score(key), callId: b.callId || null };
      tried.push(last);
    } else flags.push("tier_b_no_output");
  }
  // C: only after B ran and still scores badly.
  if (last && stillBad(last.scores, input.thresholds) && deps.providers.configured("elevenlabs")) {
    const c = await attempt("C", () => deps.providers.voice.isolate({ audio: { r2Key: input.originalKey } }, call("C", "voice tier C")));
    const key = c ? firstAudio(c) : null;
    if (key) {
      last = { tier: "C", key, scores: await deps.score(key), callId: c?.callId || null };
      tried.push(last);
    }
  }
  // D: only when Modal is set up, and what came before still scores badly.
  if (last && stillBad(last.scores, input.thresholds) && deps.providers.configured("modal")) {
    const url = await deps.presign(input.originalKey);
    const d = await attempt("D", () =>
      deps.providers.gpu.run({ ...TIER_D_APP, input: { audio_url: url }, estimateSec: Math.max(30, Math.ceil(input.durationSec * 0.5) + 20) }, call("D", "voice tier D")),
    );
    const key = d ? firstAudio(d) : null;
    if (key) tried.push({ tier: "D", key, scores: await deps.score(key), callId: d?.callId || null });
  }
  return pick(original, tried, flags);
}

/** The best candidate that beat the original; else the original, flagged. B, C and D are taste items. */
export function pick(original: Candidate, tried: readonly Candidate[], flags: string[]): RemoteOutcome {
  const better = tried.filter((c) => betterThan(c.scores, original.scores)).sort((x, y) => quality(y.scores) - quality(x.scores));
  const chosen = better[0] ?? original;
  if (!better.length) flags.push("worse_kept_original");
  return { chosen, tried: [...tried], flags, taste: chosen.tier === "B" || chosen.tier === "C" || chosen.tier === "D" };
}
