// G-final (M1 1.7): what a decision on a piece_review gate does to its piece,
// for decideGate() and decideGates() (shared/gates.ts). The review room and
// Telegram's batch button decide through those; nothing here is called alone.
//
//   approve  the piece is approved; the choice (hook, platforms, edits, fills) goes on the gate
//   redo     the piece goes to redo with its note and pins, at most PIECE_MAX_REDOS
//   kill     the piece is killed; the why may come with it or after
//
// Every note, and every implicit signal (a hook pick, a platform turned off,
// overruling the critic), is a feedback_events row with lane, stage,
// platform and target. The order's own status is 1.2's order driver's (app/order-jobs.ts).
import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import type { Tx } from "./db/client.ts";
import { gates, pieces, reviewNotes } from "./db/schema.ts";
import { recordFeedback, targetRef } from "./feedback-events.ts";
import { GateNotAllowed } from "./gate-errors.ts";
import type { Effects, GateRow, Who } from "./gates.ts";
import { laneOf } from "./lanes.ts";
import { platformLabel, type PlatformName } from "./platforms.ts";
import { VOICE_PENDING, fillStates, pinLine } from "./review-notes.ts";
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
  /** A note added after the decision whose words are already a feedback row (a transcribed pin): not recorded twice. */
  noteRecorded?: boolean;
};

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

type Signal = { stage: string; text: string; summary: string; platform?: string | null; target?: string };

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
      by: who.by,
      via: who.via,
    },
    who.now,
  );
}

const label = (platform: string): string => platformLabel(platform);

/** Refuses a gate that isn't its piece's newest: an old Redo's gate never reaches the piece on a newer one. */
async function mustBeNewest(tx: Tx, gate: GateRow): Promise<void> {
  const [newest] = await tx
    .select({ id: gates.id })
    .from(gates)
    .where(and(eq(gates.subjectRef, gate.subjectRef), eq(gates.kind, "piece_review")))
    .orderBy(desc(gates.openedAt), desc(gates.id))
    .limit(1);
  if (newest && newest.id !== gate.id) throw new NotAllowed(`piece ${gate.subjectRef} has a newer review than this one`);
}

/** Rye's words on the decision: taste at the edit stage, about the piece. */
async function noteSignal(tx: Tx, piece: PieceRow, who: Who, decision: string, note: string | null): Promise<void> {
  if (note === null) return;
  await record(tx, piece, who, { stage: "edit", text: note, summary: `${decision} note on piece ${piece.id}` });
}

function parseChoice(raw: unknown): PieceChoice {
  const parsed = PieceChoice.safeParse(raw ?? {});
  if (!parsed.success) throw new NotAllowed(`the choice isn't valid: ${parsed.error.issues.map((i) => `${i.path.join(".") || "choice"} ${i.message}`).join("; ")}`);
  return parsed.data;
}

async function approve(tx: Tx, gate: GateRow, piece: PieceRow, note: string | null, opts: PieceDecideOptions, who: Who): Promise<void> {
  if (opts.batch && !BATCHABLE_FORMATS.includes(piece.format)) {
    throw new NotAllowed(`piece ${piece.id} is a ${piece.format}: it needs its own Approve, never a batch`);
  }
  const choice = parseChoice(opts.choice);
  const fills = await fillStates(tx, piece.id, piece.edlVersion);
  await move(tx, piece, "approved");
  const saved = { ...choice, ...(Object.keys(fills).length ? { fills } : {}) };
  await tx.update(gates).set({ choice: saved }).where(eq(gates.id, gate.id));
  await noteSignal(tx, piece, who, "Approve", note);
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
}

async function redo(tx: Tx, piece: PieceRow, note: string | null, opts: PieceDecideOptions, who: Who): Promise<void> {
  if (piece.redoCount >= PIECE_MAX_REDOS) throw new NotAllowed(`piece ${piece.id} has had ${PIECE_MAX_REDOS} Redos`);
  const ids = [...new Set(opts.pins ?? [])];
  const pins = ids.length
    ? await tx
        .select()
        .from(reviewNotes)
        .where(and(eq(reviewNotes.pieceId, piece.id), inArray(reviewNotes.id, ids)))
    : [];
  if (pins.length !== ids.length) throw new NotAllowed(`a pinned note isn't on piece ${piece.id}`);
  const fills = await fillStates(tx, piece.id, piece.edlVersion);
  const dropped = Object.entries(fills).filter(([, s]) => s === "drop");
  if (note === null && pins.length === 0 && !opts.voicePending && dropped.length === 0) {
    throw new NotAllowed("a Redo needs a note, a voice note or a pinned frame");
  }
  const lines = [
    ...(note ? [note] : []),
    ...pins.sort((a, b) => (a.frameIn ?? 0) - (b.frameIn ?? 0)).map(pinLine),
    ...dropped.map(([id]) => `Drop fill ${id}.`),
  ];
  await move(tx, piece, "redo", { redoCount: piece.redoCount + 1, redoNote: lines.length ? lines.join("\n") : null });
  await noteSignal(tx, piece, who, "Redo", note);
}

async function kill(tx: Tx, piece: PieceRow, note: string | null, opts: PieceDecideOptions, who: Who): Promise<void> {
  await move(tx, piece, "killed");
  await noteSignal(tx, piece, who, "Kill", note);
  if (opts.review?.critic === "passed") {
    await record(tx, piece, who, { stage: "critic", text: "Killed a piece the critic passed", summary: "Overruled the critic" });
  }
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
    if (piece.status !== want) throw new NotAllowed(`piece ${piece.id} is ${piece.status}, not ${want === "redo" ? "waiting on its Redo" : "in review"}`);
    if (decision === "approve") await approve(tx, gate, piece, note, opts, who);
    else if (decision === "redo") await redo(tx, piece, note, opts, who);
    else await kill(tx, piece, note, opts, who);
    return null;
  },
  addNote: async (tx, gate, decision, note, opts, who) => {
    const piece = await lockPiece(tx, gate.subjectRef);
    await mustBeNewest(tx, gate);
    if (decision === "redo") {
      // The words a voice-only Redo waited for (note_transcribe), or a second thought.
      if (piece.status !== "redo") throw new NotAllowed(`piece ${piece.id} is no longer waiting on its Redo`);
      // A transcribed pin takes the place of its "words to follow" line; anything else goes first.
      const placeholder = `${note.split(": ")[0]}: ${VOICE_PENDING}`;
      const had = piece.redoNote ?? "";
      const redoNote = had.includes(placeholder) ? had.replace(placeholder, note) : had ? `${note}\n${had}` : note;
      await tx.update(pieces).set({ redoNote }).where(eq(pieces.id, piece.id));
    }
    const what = decision === "approve" ? "Approve" : decision === "redo" ? "Redo" : "Kill";
    if (!opts.noteRecorded) await noteSignal(tx, piece, who, what, note);
    return null;
  },
};
