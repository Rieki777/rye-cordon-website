// Gates: every decision Rye owes, as a database row (WP 0.4). A Telegram tap,
// the review room and our MCP server all decide through decideGate(), so a
// decision means the same thing wherever it comes from, and two surfaces
// can't both make it.
//
// decideGate changes the database only: the gate, its subject's status
// (through status.ts) and the review the lessons stage reads. A Redo waits
// in clips.state until the redo scheduler gives it a job, as every status
// does since WP 0.2. Each surface then says what happened in its own way.
//
// A decision and its note can arrive apart: Telegram's Redo tap comes before
// the note, and a Kill's "why?" after the Kill. A call with the gate's own
// decision, a note and the current version adds the note. Any other call on
// a decided gate is "already decided".
import { and, desc, eq, isNotNull, sql } from "drizzle-orm";
import { monotonicFactory } from "ulid";
import type { Conn, Db, Tx } from "./db/client.ts";
import { clips, feedback, gates, type GATE_KINDS, type SURFACES } from "./db/schema.ts";
import { recordFeedback, targetRef } from "./feedback-events.ts";
import { appendVerdictText, recordVerdict, type Verdict } from "./feedback.ts";
import { laneOf } from "./lanes.ts";
import { getClip, getUpload } from "./repo.ts";
import { IllegalTransition, transitionClip, transitionGate, type GateStatus } from "./status.ts";

/** A clip gets at most this many Redos, whichever surface asks. */
export const MAX_REDOS = 3;

export type GateRow = typeof gates.$inferSelect;
export type GateKind = (typeof GATE_KINDS)[number];
export type Surface = (typeof SURFACES)[number];
export type Decision = "approve" | "redo" | "kill";

const STATUS_OF: Record<Decision, GateStatus> = { approve: "approved", redo: "redo", kill: "killed" };

export type DecideResult =
  /** noted: the call added a note to the gate's decision instead of deciding it. feedbackId: the review it saved, if a new one. */
  | { ok: true; gate: GateRow; noted: boolean; feedbackId: number | null }
  /** The gate was decided (or moved to another version) before this call. Nothing changed. */
  | { ok: false; reason: "already_decided"; gate: GateRow }
  /** The decision doesn't apply to the subject as it stands, such as a Redo on the long-form. Nothing changed. */
  | { ok: false; reason: "not_allowed"; gate: GateRow; why: string }
  | { ok: false; reason: "not_found" };

// Monotonic, so gates opened in the same millisecond still sort in order.
const newId = monotonicFactory();

export async function getGate(conn: Conn, id: string): Promise<GateRow | null> {
  const [row] = await conn.select().from(gates).where(eq(gates.id, id));
  return row ?? null;
}

/** The subject's newest gate, whatever its status. */
export async function latestGate(conn: Conn, subjectRef: string): Promise<GateRow | null> {
  const [row] = await conn
    .select()
    .from(gates)
    .where(eq(gates.subjectRef, subjectRef))
    .orderBy(desc(gates.openedAt), desc(gates.id))
    .limit(1);
  return row ?? null;
}

export type NewGate = { laneId: string; kind: GateKind; subjectRef: string; tgMessageId?: number | null };

/** The subject's newest gate whose card actually went out. A gate opened for a card whose send failed doesn't count. */
export async function latestShownGate(conn: Conn, subjectRef: string): Promise<GateRow | null> {
  const [row] = await conn
    .select()
    .from(gates)
    .where(and(eq(gates.subjectRef, subjectRef), isNotNull(gates.tgMessageId)))
    .orderBy(desc(gates.openedAt), desc(gates.id))
    .limit(1);
  return row ?? null;
}

const openGateOf = async (conn: Conn, subjectRef: string): Promise<GateRow | null> => {
  const [row] = await conn
    .select()
    .from(gates)
    .where(and(eq(gates.subjectRef, subjectRef), eq(gates.status, "open")))
    .limit(1);
  return row ?? null;
};

function isDuplicateKey(err: unknown): boolean {
  const e = err as { code?: string; cause?: { code?: string } } | null;
  return e?.code === "ER_DUP_ENTRY" || e?.cause?.code === "ER_DUP_ENTRY";
}

/**
 * Opens a gate on the subject. If one is already open there, that one comes
 * back, so a resent card keeps its gate. A subject has one open gate at most:
 * the unique key on open_subject makes a second open at the same moment fail,
 * and that call gets the first one's gate.
 */
export async function openGate(conn: Conn, input: NewGate, now = new Date()): Promise<GateRow> {
  const open = await openGateOf(conn, input.subjectRef);
  if (open) return open;
  const values = {
    id: newId(now.getTime()),
    laneId: input.laneId,
    kind: input.kind,
    subjectRef: input.subjectRef,
    status: "open" as const,
    decisionNote: null,
    decidedBy: null,
    decidedVia: null,
    version: 0,
    tgMessageId: input.tgMessageId ?? null,
    openedAt: now,
    decidedAt: null,
  };
  try {
    await conn.insert(gates).values(values);
  } catch (err) {
    if (!isDuplicateKey(err)) throw err;
    const winner = await openGateOf(conn, input.subjectRef);
    if (!winner) throw err;
    return winner;
  }
  return { ...values, openSubject: input.subjectRef };
}

/** The Telegram card that shows the gate. Display only, so the version stays. */
export async function setGateMessage(conn: Conn, gateId: string, messageId: number): Promise<void> {
  await conn.update(gates).set({ tgMessageId: messageId }).where(eq(gates.id, gateId));
}

const clipKind = (n: number): GateKind => (n === 0 ? "longform_review" : "clip_review");

const REOPENED = { decisionNote: null, decidedBy: null, decidedVia: null, decidedAt: null };

/**
 * The gate a clip's card stands for, brought in line with the clip first. An
 * older process mid-deploy moves clips without touching gates, so:
 * - a card out for review with no open gate reopens its Redo's gate, or gets
 *   a new one (a card from before gates gets its gate here, on the spot);
 * - a clip waiting on its Redo note moves its open gate to redo, or gets a
 *   redo gate.
 * Null for a clip with no card and no gate.
 */
export async function gateForClip(db: Db, clipId: string, now = new Date()): Promise<GateRow | null> {
  const latest = await latestGate(db, clipId);
  const [clip] = await db.select().from(clips).where(eq(clips.clipId, clipId));
  if (!clip) return latest;
  if (clip.state === "in_review" && latest?.status !== "open") {
    if (latest?.status === "redo" && (await transitionGate(db, latest.id, "open", latest.version, REOPENED))) return getGate(db, latest.id);
    const up = await getUpload(db, clip.sourceId);
    return openGate(db, { laneId: up.lane, kind: clipKind(clip.n), subjectRef: clipId, tgMessageId: clip.cardMessageId }, now);
  }
  if (clip.state === "redo" && latest?.status !== "redo") {
    const tapped = { decisionNote: clip.redoNote, decidedBy: "rye", decidedVia: "telegram" as const, decidedAt: now };
    if (latest?.status === "open") {
      await transitionGate(db, latest.id, "redo", latest.version, tapped);
      return getGate(db, latest.id);
    }
    if (latest) return latest;
    const up = await getUpload(db, clip.sourceId);
    const gate = await openGate(db, { laneId: up.lane, kind: clipKind(clip.n), subjectRef: clipId, tgMessageId: clip.cardMessageId }, now);
    await transitionGate(db, gate.id, "redo", 0, tapped);
    return getGate(db, gate.id);
  }
  return latest;
}

/** The gate's review with this verdict: where a note added after the decision went. */
async function reviewOf(tx: Tx, gateId: string, verdict: Verdict): Promise<number | null> {
  const [row] = await tx
    .select({ id: feedback.id })
    .from(feedback)
    .where(and(eq(feedback.gateId, gateId), eq(feedback.verdict, verdict)))
    .orderBy(desc(feedback.id))
    .limit(1);
  return row?.id ?? null;
}

/** Thrown inside the transaction to roll it back and answer not_allowed. */
class NotAllowed extends Error {}

/** What a decision does to a gate's subject. Each returns the id of the review it saved, if any. */
type Effects = {
  decide: (tx: Tx, gate: GateRow, decision: Decision, note: string | null, opts: DecideOptions) => Promise<number | null>;
  addNote: (tx: Tx, gate: GateRow, decision: Decision, note: string) => Promise<number | null>;
};

const VERDICT: Record<Decision, Verdict> = { approve: "approve", redo: "redo", kill: "kill" };

async function clipTransition(tx: Tx, clipId: string, to: "approved" | "killed" | "redo", update: Parameters<typeof transitionClip>[3] = {}) {
  try {
    await transitionClip(tx, clipId, to, update);
  } catch (err) {
    if (err instanceof IllegalTransition) throw new NotAllowed(err.message);
    throw err;
  }
}

// A clip's card and the long-form's. Each verdict is saved as a review with
// the card as Rye saw it; a Redo's review waits for its note, as it always has.
const clipEffects: Effects = {
  decide: async (tx, gate, decision, note, opts) => {
    const clip = await getClip(tx, gate.subjectRef);
    if (decision === "redo") {
      if (clip.n === 0) throw new NotAllowed(`the long-form ${clip.clipId} has no Redo`);
      if (clip.redoCount >= MAX_REDOS) throw new NotAllowed(`clip ${clip.clipId} has had ${MAX_REDOS} Redos`);
      await clipTransition(tx, clip.clipId, "redo", { redoPromptMessageId: opts.redoPromptMessageId ?? null, redoNote: note });
      return note === null ? null : recordVerdict(tx, clip, "redo", note, gate.id);
    }
    await clipTransition(tx, clip.clipId, decision === "approve" ? "approved" : "killed");
    return recordVerdict(tx, clip, VERDICT[decision], note, gate.id);
  },
  addNote: async (tx, gate, decision, note) => {
    if (decision !== "redo") {
      await appendVerdictText(tx, gate.id, VERDICT[decision], note);
      return null;
    }
    // The note the Redo waits for. Its run reads it from the clip.
    const [res] = await tx
      .update(clips)
      .set({ redoNote: note })
      .where(and(eq(clips.clipId, gate.subjectRef), eq(clips.state, "redo")));
    if (res.affectedRows !== 1) throw new NotAllowed(`clip ${gate.subjectRef} is no longer waiting for a redo note`);
    return recordVerdict(tx, await getClip(tx, gate.subjectRef), "redo", note, gate.id);
  },
};

const EFFECTS: Partial<Record<GateKind, Effects>> = { clip_review: clipEffects, longform_review: clipEffects };

export type DecideOptions = {
  now?: Date;
  /** Telegram only: the force-reply prompt a Redo tap sent, so Rye's reply finds the clip. Saved with the Redo. */
  redoPromptMessageId?: number | null;
};

/** A gate is decided from open. Kill may also follow a Redo that is still waiting, as a clip could always be killed mid-Redo. */
const decidable = (status: GateStatus, decision: Decision): boolean => status === "open" || (status === "redo" && decision === "kill");

/**
 * Decides the gate, in one transaction: checks the version, records the
 * decision, moves the subject on and saves the review. A stale version, or a
 * gate already decided some other way, returns already_decided and changes
 * nothing. Two calls at once: the row lock makes the second wait, then it
 * finds the new version. note may be null (a Telegram Redo tap waits for its
 * note; the next call with the same decision and the new version adds it).
 */
export async function decideGate(
  db: Db,
  gateId: string,
  decision: Decision,
  note: string | null,
  by: string,
  via: Surface,
  expectedVersion: number,
  opts: DecideOptions = {},
): Promise<DecideResult> {
  const now = opts.now ?? new Date();
  const text = note === null || note.trim() === "" ? null : note;
  // The gate as the transaction found it, for a not_allowed answer after the rollback.
  const seen: { gate: GateRow | null } = { gate: null };
  try {
    return await db.transaction(
      async (tx) => {
        const [gate] = await tx.select().from(gates).where(eq(gates.id, gateId)).for("update");
        seen.gate = gate ?? null;
        if (!gate) return { ok: false, reason: "not_found" } as const;
        const effects = EFFECTS[gate.kind];
        if (!effects) throw new NotAllowed(`no decisions on ${gate.kind} gates yet`);
        const to = STATUS_OF[decision];
        if (gate.version !== expectedVersion) return { ok: false, reason: "already_decided", gate } as const;
        let feedbackId: number | null;
        let noted = false;
        if (decidable(gate.status, decision)) {
          feedbackId = await effects.decide(tx, gate, decision, text, opts);
          await transitionGate(tx, gate.id, to, gate.version, { decisionNote: text, decidedBy: by, decidedVia: via, decidedAt: now });
        } else if (gate.status === to && text !== null) {
          feedbackId = await effects.addNote(tx, gate, decision, text);
          noted = true;
          await tx
            .update(gates)
            .set({ decisionNote: sql`CONCAT_WS(${"\n"}, ${gates.decisionNote}, ${text})`, version: sql`${gates.version} + 1` })
            .where(and(eq(gates.id, gate.id), eq(gates.version, gate.version)));
        } else {
          return { ok: false, reason: "already_decided", gate } as const;
        }
        // The memory engine (WP 0.7): every note on a decision is a taste note
        // about its subject, tied to the review the lessons stage reads.
        if (text !== null) {
          const reviewId = feedbackId ?? (await reviewOf(tx, gate.id, VERDICT[decision]));
          await recordFeedback(
            tx,
            { lane: laneOf(gate.laneId).id, kind: "taste", target: targetRef("clip", gate.subjectRef), text, by, via, reviewId },
            now,
          );
        }
        const after = await getGate(tx, gate.id);
        if (!after) throw new Error(`gate ${gate.id} vanished mid-decision`);
        return { ok: true, gate: after, noted, feedbackId } as const;
      },
      { isolationLevel: "read committed" },
    );
  } catch (err) {
    if (!(err instanceof NotAllowed) || !seen.gate) throw err;
    return { ok: false, reason: "not_allowed", gate: seen.gate, why: err.message };
  }
}

/**
 * A Redo run failed or died: the clip goes back to review and its Redo's gate
 * opens again at a new version, so the card that is out works again. If the
 * run got as far as opening the new card's gate but the card never went out
 * (no message id), that gate expires first. Throws IllegalTransition, as
 * transitionClip does, when the clip isn't waiting on a Redo or its new card.
 */
export async function reopenAfterFailedRedo(db: Db, clipId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const all = await tx
      .select()
      .from(gates)
      .where(eq(gates.subjectRef, clipId))
      .orderBy(desc(gates.openedAt), desc(gates.id))
      .for("update");
    await transitionClip(tx, clipId, "in_review", { redoNote: null, redoPromptMessageId: null });
    const newest = all[0];
    let stillOpen = newest?.status === "open";
    if (newest && stillOpen && newest.tgMessageId === null) {
      await transitionGate(tx, newest.id, "expired", newest.version);
      stillOpen = false;
    }
    const redo = all.find((g) => g.status === "redo");
    if (!stillOpen && redo) await transitionGate(tx, redo.id, "open", redo.version, REOPENED);
  });
}
