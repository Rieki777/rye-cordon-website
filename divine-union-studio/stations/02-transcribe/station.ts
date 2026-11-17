import { putJson, type BlobStore } from "../../shared/blob.ts";
import type { Db } from "../../shared/db/client.ts";
import { transcripts } from "../../shared/db/schema.ts";
import { paidCallKey } from "../../shared/jobs.ts";
import { getUpload } from "../../shared/repo.ts";
import { transitionUpload } from "../../shared/status.ts";
import { Transcript, syntheticTranscript, wordCountOf } from "../../shared/transcript.ts";
import type { Transcriber } from "./transcriber.ts";

export type TranscribeDeps = { db: Db; blobs: BlobStore; transcriber: Transcriber };

export const transcriptKey = (sourceId: string): string => `transcripts/${sourceId}.json`;

/**
 * jobKey: the running job's idempotency key, so a retry of the job pays under
 * the same key. signal stops the transcription; the upload stays received.
 */
export async function transcribeStation(
  deps: TranscribeDeps,
  sourceId: string,
  opts: { jobKey?: string; signal?: AbortSignal } = {},
): Promise<Transcript> {
  const up = await getUpload(deps.db, sourceId);
  const call = {
    ...(opts.jobKey ? { idempotencyKey: paidCallKey(opts.jobKey, "transcribe") } : {}),
    ...(opts.signal ? { signal: opts.signal } : {}),
  };
  const raw =
    up.kind === "idea" || up.mime.startsWith("text/")
      ? syntheticTranscript((await deps.blobs.get(up.r2Key)).toString("utf8"))
      : await deps.transcriber.transcribeUrl(await deps.blobs.presignGet(up.r2Key, 3600), call);
  opts.signal?.throwIfAborted();
  const t = Transcript.parse(raw);
  const key = transcriptKey(sourceId);
  await putJson(deps.blobs, key, t);
  const row = { r2Key: key, engine: t.engine, durationSec: t.duration_sec, wordCount: wordCountOf(t), speakers: t.speakers };
  await deps.db
    .insert(transcripts)
    .values({ sourceId, ...row })
    .onDuplicateKeyUpdate({ set: row });
  await transitionUpload(deps.db, sourceId, "transcribed");
  return t;
}
