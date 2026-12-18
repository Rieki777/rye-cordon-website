// The review room's jobs (M1 1.7), both on the worker:
//   review_ping      the order card, sent once and edited in place (one live job per order)
//   note_transcribe  a voice note from the room through Deepgram, the ledger first; its
//                    words become the note's text, its feedback row, and a Redo's note
import { eq } from "drizzle-orm";
import { budgetWait, isBudgetWait } from "./budget-wait.ts";
import type { Db, Tx } from "../shared/db/client.ts";
import { gates } from "../shared/db/schema.ts";
import { GateNotAllowed } from "../shared/gate-errors.ts";
import { decideIn, type GateRow } from "../shared/gates.ts";
import { enqueue, paidCallKey, type Job } from "../shared/jobs.ts";
import { laneOf } from "../shared/lanes.ts";
import { redoNoteReady } from "../shared/piece-gate.ts";
import { feedbackFor, getNote, setNoteText, type NoteContext, type ReviewNote } from "../shared/review-notes.ts";
import { noMaterials, rendersOf } from "../shared/review-source.ts";
import { Transcript } from "../shared/transcript.ts";
import { deepgramEstimateUsd, paidTranscribe } from "../stations/02-transcribe/station.ts";
import { sendOrderCard } from "../stations/05-review/order-card.ts";
import { getOrderRow, getPiece } from "../stations/05-review/piece-review.ts";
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

const SHORT = { isolationLevel: "read committed" } as const;

/** The spoken words join the decision they belong to (decideGate's add-note path, which records them once). False if they can't. */
async function joinDecision(tx: Tx, gate: GateRow, decision: NoteFor["decision"], words: string, note: ReviewNote): Promise<boolean> {
  try {
    const res = await tx.transaction((sp) => decideIn(sp, gate.id, decision, words, { by: note.by, via: note.via, now: new Date() }, gate.version));
    return res.ok;
  } catch (err) {
    if (err instanceof GateNotAllowed) return false;
    throw err;
  }
}

/**
 * One voice note through Deepgram, each request reserved in the ledger first
 * (stations/02-transcribe/station.ts paidTranscribe). Its words and what they
 * lead to are saved in one transaction, so a retry either finds the note
 * without words and does it again, or finds the words and only makes sure a
 * pinned Redo isn't still held. Deepgram takes no idempotency key, so the
 * key alone would not stop a second charge: a retry after Deepgram answered
 * reads its raw answer back from R2 (checkpointed under the paid-call key)
 * and pays nothing. True when it transcribed.
 */
export async function transcribeNote(deps: Deps, job: Pick<Job, "id" | "idempotencyKey" | "subject" | "payload">, signal?: AbortSignal): Promise<boolean> {
  const { db, blobs, config } = deps;
  const note = await getNote(db, Number(job.subject));
  if (!note || !note.voiceKey) return false;
  const piece = await getPiece(db, note.pieceId);
  if (!piece) return false;
  const payload = (job.payload ?? {}) as Partial<NoteFor>;
  const forDecision = typeof payload.gateId === "string" && payload.decision !== undefined && note.frameIn === null ? (payload as NoteFor) : null;
  if (note.text !== null) {
    if (!forDecision) await db.transaction((tx) => redoNoteReady(tx, piece.id), SHORT);
    return false;
  }
  const lane = laneOf(piece.lane).id;
  const bytes = (await blobs.head(note.voiceKey))?.bytes ?? 0;
  const key = paidCallKey(job, "transcribe");
  const voiceKey = note.voiceKey;
  const t = await paidTranscribe(
    { db, blobs, config },
    deps.transcriber,
    () => blobs.presignGet(voiceKey, 3600),
    { idempotencyKey: key, ...(signal ? { signal } : {}) },
    { lane, estimateUsd: deepgramEstimateUsd(bytes, "audio/mp4"), key, subject: note.pieceId, jobId: job.id, note: "review room voice note" },
  );
  const materials = await (deps.review ?? noMaterials).materials(db, piece);
  const render = note.renderId ? rendersOf(materials).get(note.renderId) : undefined;
  const ctx: NoteContext = { lane, platform: render?.platform ?? null, segments: materials.segments, by: note.by, via: note.via };
  const words = textOf(t);
  if (!forDecision) {
    // A pin (or a note on its own): its own feedback row at its frame, and a Redo holding for it may go now.
    await db.transaction(async (tx) => {
      await setNoteText(tx, note.id, words, ctx);
      await redoNoteReady(tx, piece.id);
    }, SHORT);
    return true;
  }
  // A spoken note on the decision itself: its words join the gate, which records them once.
  const lost = await db.transaction(async (tx) => {
    const saved = await setNoteText(tx, note.id, words, ctx, false);
    if (!saved?.text) return null;
    const [gate] = await tx.select().from(gates).where(eq(gates.id, forDecision.gateId)).for("update");
    if (gate && (await joinDecision(tx, gate, forDecision.decision, saved.text, note))) return null;
    // The decision moved on before its words came (the gate was decided again, or the piece left its Redo).
    // The words are kept anyway, as the note's own row, and Rye hears.
    await feedbackFor(tx, saved, ctx);
    return saved.text;
  }, SHORT);
  if (lost !== null) {
    const order = await getOrderRow(db, piece.orderId);
    const what = forDecision.decision === "approve" ? "Approve" : forDecision.decision === "redo" ? "Redo" : "Kill";
    const text = `A voice note on piece ${piece.n} of order ${order?.seq ?? piece.orderId} came after its ${what} was settled, so it isn't part of it. It is saved as a note: "${lost.slice(0, 300)}"`;
    await deps.messenger.send(text).catch((err) => console.error(`Couldn't tell Rye about voice note ${note.id}: ${String(err)}`));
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
      if (isBudgetWait(err)) return budgetWait(ctx, err);
      throw err;
    }
  },
};
