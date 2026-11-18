import { ulid } from "ulid";
import { putJson, type BlobStore } from "../../shared/blob.ts";
import type { Config } from "../../shared/config.ts";
import type { Db } from "../../shared/db/client.ts";
import { sourceMedia, transcripts } from "../../shared/db/schema.ts";
import { eq } from "drizzle-orm";
import { paidCallKey, recordRecipe } from "../../shared/jobs.ts";
import { laneOf } from "../../shared/lanes.ts";
import { recordSafely, release, reserve, settle, type TrialTag } from "../../shared/ledger.ts";
import { getUpload, type UploadRow } from "../../shared/repo.ts";
import { currentRecipe, defaultRecipe, sameRecipe, type Recipe } from "../../shared/stations.ts";
import { transitionUpload } from "../../shared/status.ts";
import { Transcript, syntheticTranscript, wordCountOf } from "../../shared/transcript.ts";
import { DEEPGRAM_USD_PER_MINUTE, DeepgramTranscriber } from "./deepgram.ts";
import { FallbackTranscriber, TranscriptionRefused, type Transcriber } from "./transcriber.ts";
import { WhisperTranscriber } from "./whisper.ts";

export type TranscribeDeps = {
  db: Db;
  blobs: BlobStore;
  /** The transcriber the default recipe runs (Deepgram, with whisper behind it if set). */
  transcriber: Transcriber;
  /** The ledger's time zone and budgets, and the settings the station's recipe comes from. */
  config: Config;
  /**
   * Builds the transcriber for a recipe other than the default (an adopted
   * one, or a trial's candidate). Tests pass fakes; without it the real one
   * is built from the recipe and config.
   */
  makeTranscriber?: (recipe: Recipe) => Transcriber | null;
};

export const transcriptKey = (sourceId: string): string => `transcripts/${sourceId}.json`;

// The length isn't known until Deepgram says, so the estimate guesses it
// from the file's size: phone video at about 8 Mbps, a voice note at 64 kbps.
const VIDEO_BYTES_PER_MINUTE = 60_000_000;
const AUDIO_BYTES_PER_MINUTE = 480_000;
const MIN_MINUTES = 1;
const MAX_MINUTES = 240;

/** What the ledger reserves before a Deepgram call. */
export function deepgramEstimateUsd(bytes: number, mime: string): number {
  const perMinute = mime.startsWith("audio/") ? AUDIO_BYTES_PER_MINUTE : VIDEO_BYTES_PER_MINUTE;
  const minutes = Math.min(MAX_MINUTES, Math.max(MIN_MINUTES, bytes / perMinute));
  return minutes * DEEPGRAM_USD_PER_MINUTE;
}

/** What the call cost: its real length at Deepgram's rate, or nothing when whisper did it on our own machine. */
const actualUsd = (t: Transcript): number => (t.engine === "deepgram" ? (t.duration_sec / 60) * DEEPGRAM_USD_PER_MINUTE : 0);

/** A text-only upload: nothing to transcribe. */
export const isTextUpload = (up: Pick<UploadRow, "kind" | "mime">): boolean => up.kind === "idea" || up.mime.startsWith("text/");

/** The transcriber a recipe runs: the app's own for the default recipe, else one built for it. */
export function transcriberFor(deps: Pick<TranscribeDeps, "transcriber" | "config" | "makeTranscriber">, recipe: Recipe): Transcriber {
  const { config } = deps;
  if (sameRecipe(recipe, defaultRecipe(config, "transcribe"))) return deps.transcriber;
  const made = deps.makeTranscriber?.(recipe);
  if (made) return made;
  const whisper = () => {
    if (!config.whisper) throw new Error("whisper isn't set up here: WHISPER_BIN and WHISPER_MODEL");
    return new WhisperTranscriber(config.whisper.bin, config.whisper.model);
  };
  if (recipe.impl === "whisper") return whisper();
  if (recipe.impl === "deepgram") {
    const deepgram = new DeepgramTranscriber(config.deepgram.apiKey, String(recipe.params.model));
    return new FallbackTranscriber(deepgram, recipe.params.fallback === "whisper" ? whisper() : null);
  }
  throw new Error(`No transcriber for the ${recipe.impl} recipe`);
}

export type MediaCall = {
  /** The ledger key: paidCallKey(job, "transcribe"), the same on every retry of the job. */
  key: string;
  jobId?: string | null;
  signal?: AbortSignal;
  /** A shadow trial's candidate: the ledger tags it and holds it to the trial's cap. */
  trial?: TrialTag | null;
  /** M1 1.2: an order's uploads keep their filler words for the planner's and miner's lines. */
  fillerWords?: boolean;
  /** M1 1.3: an order source's 48 kHz FLAC (source_media.audio_key), transcribed instead of the raw video. */
  audioKey?: string | null;
};

/**
 * Transcribes an upload's media with one recipe and returns the transcript,
 * writing nothing but the ledger. A Deepgram recipe reserves its estimate
 * first (BudgetExceeded past a budget, before any call); whisper runs on our
 * own machine and is free.
 */
export async function transcribeMedia(
  deps: Pick<TranscribeDeps, "db" | "blobs" | "config">,
  up: UploadRow,
  transcriber: Transcriber,
  recipe: Recipe,
  call: MediaCall,
): Promise<Transcript> {
  // The FLAC normalize made, when there is one: the original sound, a fraction of the video's bytes.
  const url = () => deps.blobs.presignGet(call.audioKey ?? up.r2Key, 3600);
  const opts = { idempotencyKey: call.key, ...(call.signal ? { signal: call.signal } : {}), ...(call.fillerWords ? { fillerWords: true } : {}) };
  if (recipe.impl === "whisper") return Transcript.parse(await transcriber.transcribeUrl(await url(), opts));
  const reservation = await reserve(
    { db: deps.db, timeZone: deps.config.timezone, budgets: deps.config.budgets },
    {
      lane: laneOf(up.lane).id,
      provider: "deepgram",
      estimateUsd: deepgramEstimateUsd(up.bytes, up.mime),
      key: call.key,
      subject: up.sourceId,
      jobId: call.jobId ?? null,
      note: "transcription",
      trial: call.trial ?? null,
    },
  );
  let t: Transcript;
  try {
    t = Transcript.parse(await transcriber.transcribeUrl(await url(), opts));
  } catch (err) {
    // Only a clear refusal (a 4xx) came before Deepgram did any work. A 5xx,
    // a dropped connection, a stop or an answer we can't read may have come
    // after it, so the call keeps its estimate.
    await recordSafely("Deepgram", () =>
      err instanceof TranscriptionRefused
        ? release(deps.db, reservation.key)
        : settle(deps.db, reservation.key, reservation.estimateUsd, { note: "transcription, failed: kept at its estimate" }),
    );
    throw err;
  }
  await recordSafely("Deepgram", () =>
    settle(deps.db, reservation.key, actualUsd(t), { note: `transcription, ${(t.duration_sec / 60).toFixed(1)} min` }),
  );
  return t;
}

/** M1 1.3: the source's FLAC from normalize, or null. */
async function flacOf(db: Db, sourceId: string): Promise<string | null> {
  const [row] = await db.select({ audioKey: sourceMedia.audioKey }).from(sourceMedia).where(eq(sourceMedia.sourceId, sourceId));
  return row?.audioKey ?? null;
}

/**
 * jobKey: the running job's idempotency key, so a retry of the job pays under
 * the same key; jobId goes on the ledger row, and the recipe the station ran
 * with goes on the job row. signal stops the transcription; the upload stays
 * received. Past the monthly cap it throws BudgetExceeded before calling
 * Deepgram, and the upload waits.
 */
export async function transcribeStation(
  deps: TranscribeDeps,
  sourceId: string,
  opts: { jobKey?: string; jobId?: string; signal?: AbortSignal } = {},
): Promise<Transcript> {
  const up = await getUpload(deps.db, sourceId);
  const key = opts.jobKey ? paidCallKey(opts.jobKey, "transcribe") : `transcribe:${sourceId}:${ulid()}`;
  const recipe = await currentRecipe(deps.db, deps.config, "transcribe");
  if (opts.jobId) await recordRecipe(deps.db, opts.jobId, recipe);
  let raw: unknown;
  if (isTextUpload(up)) {
    raw = syntheticTranscript((await deps.blobs.get(up.r2Key)).toString("utf8"));
  } else {
    raw = await transcribeMedia(deps, up, transcriberFor(deps, recipe), recipe, {
      key,
      jobId: opts.jobId ?? null,
      ...(opts.signal ? { signal: opts.signal } : {}),
      ...(up.orderId ? { fillerWords: true } : {}),
      // M1 1.3: the FLAC, once normalize has made it.
      ...(up.orderId ? { audioKey: await flacOf(deps.db, sourceId) } : {}),
    });
  }
  opts.signal?.throwIfAborted();
  const t = Transcript.parse(raw);
  const blobKey = transcriptKey(sourceId);
  await putJson(deps.blobs, blobKey, t);
  const row = { r2Key: blobKey, engine: t.engine, durationSec: t.duration_sec, wordCount: wordCountOf(t), speakers: t.speakers };
  await deps.db
    .insert(transcripts)
    .values({ sourceId, ...row })
    .onDuplicateKeyUpdate({ set: row });
  await transitionUpload(deps.db, sourceId, "transcribed");
  return t;
}
