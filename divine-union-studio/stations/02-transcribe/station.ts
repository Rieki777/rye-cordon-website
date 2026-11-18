import { ulid } from "ulid";
import { putJson, type BlobStore } from "../../shared/blob.ts";
import type { Config } from "../../shared/config.ts";
import type { Db } from "../../shared/db/client.ts";
import { transcripts } from "../../shared/db/schema.ts";
import { paidCallKey } from "../../shared/jobs.ts";
import { laneOf } from "../../shared/lanes.ts";
import { recordSafely, release, reserve, settle } from "../../shared/ledger.ts";
import { getUpload } from "../../shared/repo.ts";
import { transitionUpload } from "../../shared/status.ts";
import { Transcript, syntheticTranscript, wordCountOf } from "../../shared/transcript.ts";
import { DEEPGRAM_USD_PER_MINUTE } from "./deepgram.ts";
import { TranscriptionRefused, type Transcriber } from "./transcriber.ts";

export type TranscribeDeps = {
  db: Db;
  blobs: BlobStore;
  transcriber: Transcriber;
  /** The time zone and monthly budgets the ledger checks Deepgram's reservation against. */
  config: Pick<Config, "timezone" | "budgets">;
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

/**
 * jobKey: the running job's idempotency key, so a retry of the job pays under
 * the same key; jobId goes on the ledger row. signal stops the transcription;
 * the upload stays received. Past the monthly cap it throws BudgetExceeded
 * before calling Deepgram, and the upload waits.
 */
export async function transcribeStation(
  deps: TranscribeDeps,
  sourceId: string,
  opts: { jobKey?: string; jobId?: string; signal?: AbortSignal } = {},
): Promise<Transcript> {
  const up = await getUpload(deps.db, sourceId);
  const key = opts.jobKey ? paidCallKey(opts.jobKey, "transcribe") : `transcribe:${sourceId}:${ulid()}`;
  const call = {
    ...(opts.jobKey ? { idempotencyKey: key } : {}),
    ...(opts.signal ? { signal: opts.signal } : {}),
  };
  let raw: unknown;
  if (up.kind === "idea" || up.mime.startsWith("text/")) {
    raw = syntheticTranscript((await deps.blobs.get(up.r2Key)).toString("utf8"));
  } else {
    const reservation = await reserve(
      { db: deps.db, timeZone: deps.config.timezone, budgets: deps.config.budgets },
      {
        lane: laneOf(up.lane).id,
        provider: "deepgram",
        estimateUsd: deepgramEstimateUsd(up.bytes, up.mime),
        key,
        subject: sourceId,
        jobId: opts.jobId ?? null,
        note: "transcription",
      },
    );
    let t: Transcript;
    try {
      t = Transcript.parse(await deps.transcriber.transcribeUrl(await deps.blobs.presignGet(up.r2Key, 3600), call));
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
    raw = t;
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
