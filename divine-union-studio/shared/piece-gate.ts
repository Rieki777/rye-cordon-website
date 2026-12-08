// G-final (M1 1.7): what a decision on a piece_review gate does to its piece,
// for decideGate() and decideGates() (shared/gates.ts). The review room and
// Telegram's batch button decide through those; nothing here is called alone.
//
//   approve  the piece is approved; the choice (hook, platforms, edits, fills) goes on the gate
//   redo     the piece goes to redo with its note and pins, at most PIECE_MAX_REDOS. Its
//            redo_note (what 1.4's revise starts on) is held at null while a pinned voice
//            note or the decision's spoken note still waits for words (redoNoteReady)
//   kill     the piece is killed; the why may come with it or after
//
// Every note, and every implicit signal (a hook pick, a platform turned off,
// overruling the critic), is a feedback_events row with lane, stage,
// platform and target. Every verdict, words or none, is also a review in
// `feedback` with the piece as Rye saw it (Ask and Learn G2, Rye's answer 3:
// a plain Approve is a vote for what the piece did; shared/piece-verdicts.ts);
// the decision's note points at that review, so the lessons run reads it once.
// The order's own status is 1.2's order driver's (app/order-jobs.ts).
import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import type { Conn, Tx } from "./db/client.ts";
import { feedback, gates, pieces, reviewNotes } from "./db/schema.ts";
import { appendVerdictText, type Verdict } from "./feedback.ts";
import { recordFeedback, targetRef } from "./feedback-events.ts";
import { GateNotAllowed } from "./gate-errors.ts";
import type { Effects, GateRow, Who } from "./gates.ts";
import { laneOf } from "./lanes.ts";
// M1 1.6b: package
import { settlePackages } from "./packages.ts";
import { recordPieceReview } from "./piece-verdicts.ts";
import { platformLabel, type PlatformName } from "./platforms.ts";
import { fillStates, pinLine, type ReviewNote } from "./review-notes.ts";
import { IllegalTransition, movePiece, type PieceStatus } from "./status.ts";

/** A piece gets at most this many Redos (the same as a clip's). */
export const PIECE_MAX_REDOS = 3;

/** Only shorts go through a batch: everything longer needs its own Approve (CLAUDE.md rule 3). */
export const BATCHABLE_FORMATS: readonly string[] = ["short"];

const platformKey = z.string().regex(/^[a-z][a-z0-9_]{1,31}$/);
const fieldKey = z.string().regex(/^[a-z][a-z0-9_]{0,31}$/);

/** What an Approve chose. Unknown keys are refused, so a typo never passes as a choice. */
export const PieceChoice = z
  .object({
    /** The hook variant kept, "h1" to "h9". */
    hook: z
      .string()
      .regex(/^h[1-9]$/)
      .optional(),
    /** Platforms turned off (false) or kept (true). Unnamed ones are kept. */
    platforms: z.record(platformKey, z.boolean()).optional(),
    /** Package edits made with the Approve, by package id: field to new text. */
    edits: z.record(z.string().min(1).max(64), z.record(fieldKey, z.string().max(5000))).optional(),
  })
  .strict();
export type PieceChoice = z.infer<typeof PieceChoice>;

/** What the surface showed Rye, so an implicit signal says what he saw. */
export type ReviewContext = {
  /** The hook variants on screen, "h1" first. */
  hooks?: readonly string[];
  /** The critic's verdict on the piece, or null when there is none (1.8 not built, or not run). */
  critic?: "passed" | "flagged" | null;
};

export type PieceDecideOptions = {
  /** Approve: the choice json (validated here). */
  choice?: unknown;
  /** Redo: review_notes ids pinned to it (frame notes on this piece). */
  pins?: readonly number[];
  /** Redo: a voice note is on its way (note_transcribe adds its words), so no typed note is needed. */
  voicePending?: boolean;
  /** Set by decideGates: a batch, so a long-form is refused. */
  batch?: boolean;
  review?: ReviewContext;
};

/**
 * What a Redo waits on, kept on its gate's choice: the pins it carries, and
 * whether the decision's spoken note is still to come. Its note for the
 * revise is written only once every one of them has words.
 */
export type RedoHold = { pins: number[]; voice: boolean };

export function redoHoldOf(gate: Pick<GateRow, "choice">): RedoHold {
  const c = (gate.choice ?? {}) as { pins?: unknown; voice?: unknown };
  return { pins: Array.isArray(c.pins) ? c.pins.filter((x): x is number => Number.isInteger(x)) : [], voice: c.voice === true };
}

/** A note that can be pinned to a Redo: on this version, at a frame, not a fill's note, not a reply. */
const isPin = (n: ReviewNote, piece: Pick<PieceRow, "edlVersion">): boolean =>
  n.edlVersion === piece.edlVersion && n.frameIn !== null && n.fillId === null && n.parentId === null;

async function pinsOf(conn: Conn, piece: PieceRow, ids: readonly number[]): Promise<ReviewNote[]> {
  if (!ids.length) return [];
  return conn
    .select()
    .from(reviewNotes)
    .where(and(eq(reviewNotes.pieceId, piece.id), inArray(reviewNotes.id, [...ids])));
}

/**
 * The Redo's note for the revise: the decision's words, each pin as a line,
 * each dropped fill. Null while the spoken note or a pinned voice note still
 * waits for words, so the revise never starts on a placeholder.
 */
async function redoNoteOf(conn: Conn, piece: PieceRow, words: string | null, hold: RedoHold): Promise<string | null> {
  if (hold.voice) return null;
  const pins = (await pinsOf(conn, piece, hold.pins)).filter((n) => isPin(n, piece));
  if (pins.some((n) => n.text === null)) return null;
  const fills = await fillStates(conn, piece.id, piece.edlVersion);
  const lines = [
    ...(words ? [words] : []),
    ...pins.sort((a, b) => (a.frameIn ?? 0) - (b.frameIn ?? 0) || a.id - b.id).map(pinLine),
    ...Object.entries(fills)
      .filter(([, s]) => s === "drop")
      .map(([id]) => `Drop fill ${id}.`),
  ];
  return lines.length ? lines.join("\n") : null;
}

/** The piece's newest piece_review gate. */
async function newestGateOf(conn: Conn, pieceId: string): Promise<GateRow | null> {
  const [row] = await conn
    .select()
    .from(gates)
    .where(and(eq(gates.subjectRef, pieceId), eq(gates.kind, "piece_review")))
    .orderBy(desc(gates.openedAt), desc(gates.id))
    .limit(1);
  return row ?? null;
}

/**
 * A held Redo's words arrived (a pinned voice note's transcript): when its
 * newest gate's Redo has every word it waits for, writes the full note, which
 * lets the revise start. Returns that note, or null when there was nothing to
 * do (not held, still waiting, or written already), so a retry is harmless.
 * Run it in the transaction that saved the words, read committed, so a pin
 * transcribed at the same moment is seen by one of the two.
 */
export async function redoNoteReady(conn: Conn, pieceId: string): Promise<string | null> {
  const [piece] = await conn.select().from(pieces).where(eq(pieces.id, pieceId)).for("update");
  if (!piece || piece.status !== "redo" || piece.redoNote !== null) return null;
  const gate = await newestGateOf(conn, pieceId);
  if (!gate || gate.status !== "redo") return null;
  const note = await redoNoteOf(conn, piece, gate.decisionNote, redoHoldOf(gate));
  if (note !== null) await conn.update(pieces).set({ redoNote: note }).where(eq(pieces.id, pieceId));
  return note;
}

type PieceRow = typeof pieces.$inferSelect;

const NotAllowed = GateNotAllowed;

async function lockPiece(tx: Tx, id: string): Promise<PieceRow> {
  const [row] = await tx.select().from(pieces).where(eq(pieces.id, id)).for("update");
  if (!row) throw new NotAllowed(`there is no piece ${id}`);
  return row;
}

async function move(tx: Tx, piece: PieceRow, to: PieceStatus, update: Parameters<typeof movePiece>[3] = {}): Promise<void> {
  try {
    if (!(await movePiece(tx, piece.id, to, update))) throw new IllegalTransition(`piece ${piece.id} is ${piece.status}`);
  } catch (err) {
    if (err instanceof IllegalTransition) throw new NotAllowed(err.message);
    throw err;
  }
}

type Signal = { stage: string; text: string; summary: string; platform?: string | null; target?: string; reviewId?: number | null };

async function record(tx: Tx, piece: PieceRow, who: Who, s: Signal): Promise<void> {
  await recordFeedback(
    tx,
    {
      lane: laneOf(piece.lane).id,
      kind: "taste",
      stage: s.stage,
      // The piece's platform names come from its packages (1.6a profiles); the column is a varchar.
      platform: (s.platform ?? null) as PlatformName | null,
      target: s.target ?? targetRef("piece", piece.id),
      text: s.text,
      summary: s.summary,
      reviewId: s.reviewId ?? null,
      by: who.by,
      via: who.via,
    },
    who.now,
  );
}

const label = (platform: string): string => platformLabel(platform);

/** Refuses a gate that isn't its piece's newest: an old Redo's gate never reaches the piece on a newer one. */
async function mustBeNewest(tx: Tx, gate: GateRow): Promise<void> {
  const newest = await newestGateOf(tx, gate.subjectRef);
  if (newest && newest.id !== gate.id) throw new NotAllowed(`piece ${gate.subjectRef} has a newer review than this one`);
}

/** Rye's words on the decision: taste at the edit stage, about the piece, tied to the decision's review. */
async function noteSignal(tx: Tx, piece: PieceRow, who: Who, decision: string, note: string | null, reviewId: number | null): Promise<void> {
  if (note === null) return;
  await record(tx, piece, who, { stage: "edit", text: note, summary: `${decision} note on piece ${piece.id}`, reviewId });
}

/** The gate's newest review with this verdict: where words added after the decision go. */
async function reviewOfGate(tx: Tx, gateId: string, verdict: Verdict): Promise<number | null> {
  const [row] = await tx
    .select({ id: feedback.id })
    .from(feedback)
    .where(and(eq(feedback.gateId, gateId), eq(feedback.verdict, verdict)))
    .orderBy(desc(feedback.id))
    .limit(1);
  return row?.id ?? null;
}

function parseChoice(raw: unknown): PieceChoice {
  const parsed = PieceChoice.safeParse(raw ?? {});
  if (!parsed.success) throw new NotAllowed(`the choice isn't valid: ${parsed.error.issues.map((i) => `${i.path.join(".") || "choice"} ${i.message}`).join("; ")}`);
  return parsed.data;
}

async function approve(tx: Tx, gate: GateRow, piece: PieceRow, note: string | null, opts: PieceDecideOptions, who: Who): Promise<number> {
  if (opts.batch && !BATCHABLE_FORMATS.includes(piece.format)) {
    throw new NotAllowed(`piece ${piece.id} is a ${piece.format}: it needs its own Approve, never a batch`);
  }
  const choice = parseChoice(opts.choice);
  const fills = await fillStates(tx, piece.id, piece.edlVersion);
  // G2: the piece as Rye kept it, before it moves.
  const reviewId = await recordPieceReview(tx, gate.id, piece, "approve", note, { hook: choice.hook, platforms: choice.platforms });
  await move(tx, piece, "approved");
  const saved = { ...choice, ...(Object.keys(fills).length ? { fills } : {}) };
  await tx.update(gates).set({ choice: saved }).where(eq(gates.id, gate.id));
  // M1 1.6b: package. The piece's packages on this version are approved, or excluded where turned off.
  await settlePackages(tx, piece.id, piece.edlVersion, choice.platforms ?? {});
  await noteSignal(tx, piece, who, "Approve", note, reviewId);
  const hooks = opts.review?.hooks ?? [];
  if (choice.hook && hooks.length > 1) {
    const others = hooks.filter((h) => h !== choice.hook);
    await record(tx, piece, who, { stage: "edit", text: `Picked hook ${choice.hook} over ${others.join(", ")}`, summary: "Hook pick on an approved piece" });
  }
  for (const [platform, kept] of Object.entries(choice.platforms ?? {})) {
    if (kept) continue;
    await record(tx, piece, who, {
      stage: "package",
      platform,
      text: `Excluded ${label(platform)} from an approved piece`,
      summary: `Platform turned off at Approve`,
    });
  }
  if (opts.review?.critic === "flagged") {
    await record(tx, piece, who, { stage: "critic", text: "Approved a piece the critic flagged", summary: "Overruled the critic" });
  }
  return reviewId;
}

async function redo(tx: Tx, gate: GateRow, piece: PieceRow, note: string | null, opts: PieceDecideOptions, who: Who): Promise<number> {
  if (piece.redoCount >= PIECE_MAX_REDOS) throw new NotAllowed(`piece ${piece.id} has had ${PIECE_MAX_REDOS} Redos`);
  const ids = [...new Set(opts.pins ?? [])];
  const found = await pinsOf(tx, piece, ids);
  if (found.length !== ids.length) throw new NotAllowed(`a pinned note isn't on piece ${piece.id}`);
  // Only real pins: a reply, a fill's note, a note on no frame or on another version isn't one.
  const pins = found.filter((n) => isPin(n, piece));
  const dropped = Object.values(await fillStates(tx, piece.id, piece.edlVersion)).filter((s) => s === "drop");
  if (note === null && pins.length === 0 && !opts.voicePending && dropped.length === 0) {
    throw new NotAllowed("a Redo needs a note, a voice note or a pinned frame");
  }
  const hold: RedoHold = { pins: pins.map((n) => n.id), voice: opts.voicePending === true };
  await tx.update(gates).set({ choice: hold }).where(eq(gates.id, gate.id));
  const reviewId = await recordPieceReview(tx, gate.id, piece, "redo", note);
  await move(tx, piece, "redo", { redoCount: piece.redoCount + 1, redoNote: await redoNoteOf(tx, piece, note, hold) });
  await noteSignal(tx, piece, who, "Redo", note, reviewId);
  return reviewId;
}

async function kill(tx: Tx, gate: GateRow, piece: PieceRow, note: string | null, opts: PieceDecideOptions, who: Who): Promise<number> {
  const reviewId = await recordPieceReview(tx, gate.id, piece, "kill", note);
  await move(tx, piece, "killed");
  await noteSignal(tx, piece, who, "Kill", note, reviewId);
  if (opts.review?.critic === "passed") {
    await record(tx, piece, who, { stage: "critic", text: "Killed a piece the critic passed", summary: "Overruled the critic" });
  }
  return reviewId;
}

export const pieceReviewEffects: Effects = {
  ownsFeedback: true,
  // M1 1.2: where a mirrored note would go. Unused while ownsFeedback is set: the effects record their own rows.
  feedback: (gate) => ({ target: targetRef("piece", gate.subjectRef), stage: "edit" }),
  decide: async (tx, gate, decision, note, opts, who) => {
    const piece = await lockPiece(tx, gate.subjectRef);
    if (decision !== "approve" && decision !== "redo" && decision !== "kill") throw new NotAllowed(`a piece takes Approve, Redo or Kill, not ${decision}`);
    await mustBeNewest(tx, gate);
    // Kill may follow a Redo still waiting on its revise, as a clip's can: only while the piece is still in that Redo.
    const want = gate.status === "redo" ? "redo" : "in_review";
    // QA M7: a piece that stopped on an error can be killed from the room (Retry is the other way on).
    const failedKill = decision === "kill" && piece.status === "failed";
    if (piece.status !== want && !failedKill) throw new NotAllowed(`piece ${piece.id} is ${piece.status}, not ${want === "redo" ? "waiting on its Redo" : "in review"}`);
    if (decision === "approve") return approve(tx, gate, piece, note, opts, who);
    if (decision === "redo") return redo(tx, gate, piece, note, opts, who);
    return kill(tx, gate, piece, note, opts, who);
  },
  addNote: async (tx, gate, decision, note, opts, who) => {
    const piece = await lockPiece(tx, gate.subjectRef);
    await mustBeNewest(tx, gate);
    if (decision === "redo") {
      // The words a spoken Redo note waited for (note_transcribe), or a second thought.
      if (piece.status !== "redo") throw new NotAllowed(`piece ${piece.id} is no longer waiting on its Redo`);
      if (piece.redoNote === null) {
        // Held: these words are the ones it waited for. The full note is written once its pins have theirs too.
        const hold = { ...redoHoldOf(gate), voice: false };
        await tx.update(gates).set({ choice: hold }).where(eq(gates.id, gate.id));
        const words = [gate.decisionNote, note].filter((x): x is string => !!x).join("\n");
        await tx.update(pieces).set({ redoNote: await redoNoteOf(tx, piece, words, hold) }).where(eq(pieces.id, piece.id));
      } else {
        // Already out to the revise, if it hasn't started: the new words go first.
        await tx.update(pieces).set({ redoNote: `${note}\n${piece.redoNote}` }).where(eq(pieces.id, piece.id));
      }
    }
    const what = decision === "approve" ? "Approve" : decision === "redo" ? "Redo" : "Kill";
    // The words join the decision's review (a Kill's why, a spoken Redo's words), so the lessons run reads them with it.
    const verdict: Verdict = decision === "approve" ? "approve" : decision === "redo" ? "redo" : "kill";
    const reviewId = await reviewOfGate(tx, gate.id, verdict);
    if (reviewId !== null) await appendVerdictText(tx, gate.id, verdict, note);
    await noteSignal(tx, piece, who, what, note, reviewId);
    return reviewId;
  },
};
