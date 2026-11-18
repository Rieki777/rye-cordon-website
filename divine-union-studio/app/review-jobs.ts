// The review room's jobs (M1 1.7), both on the worker:
//   review_ping      the order card, sent once and edited in place (one live job per order)
//   note_transcribe  a voice note from the room through Deepgram, the ledger first; its
//                    words become the note's text, its feedback row, and a Redo's note
import { BudgetExceeded } from "../shared/budget.ts";
import type { Db } from "../shared/db/client.ts";
import { decideGate, getGate } from "../shared/gates.ts";
import { enqueue, paidCallKey, type Job } from "../shared/jobs.ts";
import { laneOf } from "../shared/lanes.ts";
import { recordSafely, release, reserve, settle } from "../shared/ledger.ts";
import { getNote, pinLine, setNoteText } from "../shared/review-notes.ts";
import { noMaterials, rendersOf } from "../shared/review-source.ts";
import { Transcript } from "../shared/transcript.ts";
import { DEEPGRAM_USD_PER_MINUTE } from "../stations/02-transcribe/deepgram.ts";
import { deepgramEstimateUsd } from "../stations/02-transcribe/station.ts";
import { TranscriptionRefused } from "../stations/02-transcribe/transcriber.ts";
import { sendOrderCard } from "../stations/05-review/order-card.ts";
import { getPiece } from "../stations/05-review/piece-review.ts";
import type { Ctx, Deps } from "./context.ts";
import type { JobSpec } from "./worker.ts";

export const reviewPingSpec: JobSpec = {
  kind: "review_ping",
  // Made on demand (pingOrder), never by a scheduler.
  schedule: async () => undefined,
  run: async (ctx, job) => {
    const outcome = await sendOrderCard(ctx.deps, job.subject);
    return { done: true, worked: outcome === "sent" || outcome === "edited" };
  },
};

/** The decision a voice note belongs to: its words join that gate once transcribed. */
export type NoteFor = { gateId: string; decision: "approve" | "redo" | "kill" };

/** Queues the transcript of a voice note, and the decision it belongs to, if any (a Redo waits for its words). */
export async function queueNoteTranscript(db: Db, noteId: number, laneId: string, forDecision: NoteFor | null = null): Promise<void> {
  await enqueue(db, {
    kind: "note_transcribe",
    subject: String(noteId),
    idempotencyKey: `note_transcribe:${noteId}`,
    laneId,
    payload: forDecision ? { ...forDecision } : {},
  });
}

const textOf = (t: Transcript): string =>
  t.utterances
    .map((u) => u.text.trim())
    .filter(Boolean)
    .join(" ");

/** One voice note through Deepgram, reserved in the ledger first. True when it had work to do. */
export async function transcribeNote(deps: Deps, job: Pick<Job, "id" | "idempotencyKey" | "subject" | "payload">, signal?: AbortSignal): Promise<boolean> {
  const { db, blobs, config } = deps;
  const note = await getNote(db, Number(job.subject));
  if (!note || note.text !== null || !note.voiceKey) return false;
  const piece = await getPiece(db, note.pieceId);
  if (!piece) return false;
  const lane = laneOf(piece.lane).id;
  const bytes = (await blobs.head(note.voiceKey))?.bytes ?? 0;
  const key = paidCallKey(job, "transcribe");
  const reservation = await reserve(
    { db, timeZone: config.timezone, budgets: config.budgets },
    { lane, provider: "deepgram", estimateUsd: deepgramEstimateUsd(bytes, "audio/mp4"), key, subject: note.pieceId, jobId: job.id, note: "review room voice note" },
  );
  let t: Transcript;
  try {
    const url = await blobs.presignGet(note.voiceKey, 3600);
    t = Transcript.parse(await deps.transcriber.transcribeUrl(url, { idempotencyKey: key, ...(signal ? { signal } : {}) }));
  } catch (err) {
    await recordSafely("Deepgram", () =>
      err instanceof TranscriptionRefused
        ? release(db, reservation.key)
        : settle(db, reservation.key, reservation.estimateUsd, { note: "review voice note, failed: kept at its estimate" }),
    );
    throw err;
  }
  const usd = t.engine === "deepgram" ? (t.duration_sec / 60) * DEEPGRAM_USD_PER_MINUTE : 0;
  await recordSafely("Deepgram", () => settle(db, reservation.key, usd, { note: `review voice note, ${t.duration_sec.toFixed(0)} s` }));
  const materials = await (deps.review ?? noMaterials).materials(db, piece);
  const render = note.renderId ? rendersOf(materials).get(note.renderId) : undefined;
  const payload = (job.payload ?? {}) as Partial<NoteFor>;
  const gate = typeof payload.gateId === "string" ? await getGate(db, payload.gateId) : null;
  const decision = payload.decision;
  // A spoken note on the decision itself (no frame): the gate records its words. A pin keeps its own feedback row.
  const isDecisionNote = gate !== null && decision !== undefined && note.frameIn === null;
  const ctx = { lane, platform: render?.platform ?? null, segments: materials.segments, by: note.by, via: note.via };
  const saved = await setNoteText(db, note.id, textOf(t), ctx, !isDecisionNote);
  if (saved?.text && gate && decision) {
    // The decision was made before its words existed (a Redo waits for them); they join it now.
    const words = isDecisionNote ? saved.text : pinLine(saved);
    await decideGate(db, gate.id, decision, words, note.by, note.via, gate.version, { noteRecorded: !isDecisionNote });
  }
  return true;
}

export const noteTranscribeSpec: JobSpec = {
  kind: "note_transcribe",
  schedule: async () => undefined,
  run: async (ctx: Ctx, job, signal) => {
    try {
      return { done: true, worked: await transcribeNote(ctx.deps, job, signal) };
    } catch (err) {
      if (ctx.shuttingDown || signal.aborted) return { release: true };
      if (err instanceof BudgetExceeded) {
        await ctx.alerter.alert(err.alertKey, err.message, 24 * 60 * 60_000);
        return { defer: new Date(Date.now() + 15 * 60_000) };
      }
      throw err;
    }
  },
};
