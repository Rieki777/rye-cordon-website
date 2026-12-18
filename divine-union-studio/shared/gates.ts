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
import { and, asc, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { monotonicFactory } from "ulid";
import type { Conn, Db, Tx } from "./db/client.ts";
import { clips, feedback, gates, trialSamples, trials, COMPARE_PICKS, LESSON_STAGES, type COMPARE_VERDICTS, type GATE_KINDS, type SURFACES } from "./db/schema.ts";
import { recordFeedback, targetRef } from "./feedback-events.ts";
import { logStep, orderOfPiece } from "./order-log.ts";
import { GateNotAllowed } from "./gate-errors.ts";
import { decisionEffects } from "./decision-gate.ts";
import { finalEffects } from "./final-gate.ts";
import { orderBudgetEffects } from "./order-budget.ts";
import { orderPlanEffects } from "./order-gate.ts";
import { pieceReviewEffects, type PieceDecideOptions } from "./piece-gate.ts";
import { appendVerdictText, recordVerdict, type Verdict } from "./feedback.ts";
import { laneOf } from "./lanes.ts";
import type { Plan } from "./order-contract.ts";
import { getClip, getUpload } from "./repo.ts";
import { STATIONS, isStationId, type StationId } from "./stations.ts";
import { IllegalTransition, transitionClip, transitionGate, type GateStatus } from "./status.ts";

/** A clip gets at most this many Redos, whichever surface asks. */
export const MAX_REDOS = 3;

export type GateRow = typeof gates.$inferSelect;
export type GateKind = (typeof GATE_KINDS)[number];
export type Surface = (typeof SURFACES)[number];
/** A clip card's decisions. */
export type ClipDecision = "approve" | "redo" | "kill";
/** A compare card's (WP 0.8): A better, B better, the same, neither. */
export type ComparePick = (typeof COMPARE_PICKS)[number];
export type CompareVerdict = (typeof COMPARE_VERDICTS)[number];
/** A product decision card's (upgrades v2 item 3): one of its options (DecideOptions.option), or Something else with a note. */
export type DecisionAnswer = "choose" | "other";
export type Decision = ClipDecision | ComparePick | DecisionAnswer;

const STATUS_OF: Record<Decision, GateStatus> = {
  approve: "approved",
  redo: "redo",
  kill: "killed",
  a: "decided",
  b: "decided",
  same: "decided",
  neither: "decided",
  choose: "decided",
  other: "decided",
};

const isClipDecision = (d: Decision): d is ClipDecision => d === "approve" || d === "redo" || d === "kill";
export const isComparePick = (d: string): d is ComparePick => (COMPARE_PICKS as readonly string[]).includes(d);

/** What a pick means, given which side the card showed as A. */
export function pickVerdict(aIs: "current" | "candidate", pick: ComparePick): CompareVerdict {
  if (pick === "a") return aIs;
  if (pick === "b") return aIs === "current" ? "candidate" : "current";
  return pick;
}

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

/** subjectVersion: the version of the subject the gate decides (M1 1.7: a piece's EDL version). */
export type NewGate = { laneId: string; kind: GateKind; subjectRef: string; tgMessageId?: number | null; subjectVersion?: number | null };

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
    choice: null,
    subjectVersion: input.subjectVersion ?? null,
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

/** Thrown inside the transaction to roll it back and answer not_allowed (shared/gate-errors.ts). */
const NotAllowed = GateNotAllowed;

/** Who decided, from where, and when. */
export type Who = { by: string; via: Surface; now: Date };

/**
 * What a decision does to a gate's subject. Each returns the id of the review
 * it saved, if any. ownsFeedback: the effects record the memory's feedback
 * event themselves, instead of the note decideGate mirrors. feedback: the
 * target and stage that mirrored note is filed under (M1 1.2: each kind says
 * its own; a clip by default).
 */
export type Effects = {
  decide: (tx: Tx, gate: GateRow, decision: Decision, note: string | null, opts: DecideOptions, who: Who) => Promise<number | null>;
  addNote: (tx: Tx, gate: GateRow, decision: Decision, note: string, opts: DecideOptions, who: Who) => Promise<number | null>;
  ownsFeedback?: boolean;
  feedback?: (gate: GateRow) => { target: string; stage: string | null };
  /** M1 1.2: Approve may follow a Redo that is still waiting for its note (G0: Rye tapped Edit, then changed his mind). */
  approveFromRedo?: boolean;
  /** M1 1.2: runs in the same transaction after the gate is decided, such as opening the next gate on a new plan version. */
  after?: (tx: Tx, gate: GateRow, decision: Decision, note: string | null, opts: DecideOptions, who: Who) => Promise<void>;
};

const VERDICT: Record<ClipDecision, Verdict> = { approve: "approve", redo: "redo", kill: "kill" };

function clipDecision(decision: Decision): ClipDecision {
  if (!isClipDecision(decision)) throw new NotAllowed(`a clip card takes Approve, Redo or Kill, not ${decision}`);
  return decision;
}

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
  decide: async (tx, gate, picked, note, opts) => {
    const decision = clipDecision(picked);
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
  addNote: async (tx, gate, picked, note) => {
    const decision = clipDecision(picked);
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
  feedback: (gate) => ({ target: targetRef("clip", gate.subjectRef), stage: null }),
};

/** How the memory reads a compare verdict. */
const PREFERRED: Record<CompareVerdict, string> = {
  current: "preferred the one from the recipe in use",
  candidate: "preferred the new one",
  same: "rated them the same",
  neither: "liked neither",
};

async function sampleOfGate(tx: Tx, gateId: string) {
  const [sample] = await tx.select().from(trialSamples).where(eq(trialSamples.gateId, gateId)).for("update");
  if (!sample) throw new Error(`compare gate ${gateId} has no trial sample`);
  const [trial] = await tx.select().from(trials).where(eq(trials.id, sample.trialId));
  if (!trial || !isStationId(trial.station)) throw new Error(`trial sample ${sample.id} has no trial`);
  return { sample, trial, station: trial.station };
}

/**
 * Rye's pick, and his words if any, as the memory keeps it. It names no
 * recipe, model or prompt: text a lessons run may read must never steer a
 * story brain toward a tool's name. The trial target links back to those.
 */
function compareText(station: StationId, verdict: CompareVerdict, note: string | null): string {
  const two = `two ${STATIONS[station].noun}s`;
  const said = PREFERRED[verdict];
  return `On a blind comparison of ${two}, Rye ${said}${note ? `: ${note}` : "."}`;
}

/**
 * A pick goes into the memory as taste at the station's stage. A note is for
 * the lessons run only at a stage some lesson is for; a bare pick, or a note
 * at any other stage (transcribe), is kept as a record, folded, so no
 * lessons run reads it. Both still count in the trial's score and the stage metrics.
 */
async function recordPick(tx: Tx, gate: GateRow, station: StationId, sampleId: string, text: string, forLessons: boolean, who: Who) {
  const stage = STATIONS[station].stage;
  await recordFeedback(
    tx,
    {
      lane: laneOf(gate.laneId).id,
      kind: "taste",
      stage,
      target: targetRef("trial", sampleId),
      text,
      by: who.by,
      via: who.via,
      record: !(forLessons && (LESSON_STAGES as readonly string[]).includes(stage)),
    },
    who.now,
  );
}

// A shadow trial's pair (WP 0.8). The pick and what it means go on the sample,
// and into the memory (recordPick).
const compareEffects: Effects = {
  ownsFeedback: true,
  decide: async (tx, gate, decision, note, _opts, who) => {
    if (!isComparePick(decision)) throw new NotAllowed(`a compare card takes A, B, Same or Neither, not ${decision}`);
    const { sample, station } = await sampleOfGate(tx, gate.id);
    const verdict = pickVerdict(sample.aIs ?? "current", decision);
    await tx
      .update(trialSamples)
      .set({ pick: decision, verdict, note, status: "decided", decidedAt: who.now })
      .where(eq(trialSamples.id, sample.id));
    await recordPick(tx, gate, station, sample.id, compareText(station, verdict, note), note !== null, who);
    return null;
  },
  addNote: async (tx, gate, decision, note, _opts, who) => {
    const { sample, trial, station } = await sampleOfGate(tx, gate.id);
    if (sample.pick !== decision || !sample.verdict) throw new NotAllowed(`trial ${trial.id}'s comparison was decided as ${sample.pick ?? "nothing"}`);
    await tx
      .update(trialSamples)
      .set({ note: sample.note ? `${sample.note}\n${note}` : note })
      .where(eq(trialSamples.id, sample.id));
    await recordPick(tx, gate, station, sample.id, compareText(station, sample.verdict, note), true, who);
    return null;
  },
};

const EFFECTS: Partial<Record<GateKind, Effects>> = {
  clip_review: clipEffects,
  longform_review: clipEffects,
  compare: compareEffects,
  // M1 1.2: G0, the order's plan (shared/order-gate.ts).
  order_plan: orderPlanEffects,
  // M1 1.7: G-final, a piece's review (shared/piece-gate.ts).
  piece_review: pieceReviewEffects,
  // Red team H5: an order paused at its budget (shared/order-budget.ts).
  order_budget: orderBudgetEffects,
  // Upgrades v2 item 3: a product decision (shared/decision-gate.ts).
  decision: decisionEffects,
  // The Resolve room: a hand-finished final, Approve final or Keep Studio cut (shared/final-gate.ts).
  fine_cut: finalEffects,
};

export type DecideOptions = {
  now?: Date;
  /** Red team H5, G0's Approve: the order's budget is its estimate times this (ORDER_BUDGET_MARGIN; 1.5 when a surface doesn't say). */
  orderBudgetMargin?: number;
  /** Red team H5, an order_budget gate's Raise: the new budget. Without it, the amount the card offered. */
  raiseToUsd?: number;
  /** Telegram only: the force-reply prompt a Redo tap sent, so Rye's reply finds the clip (or, at G0, the order). Saved with the Redo. */
  redoPromptMessageId?: number | null;
  /** M1 1.2, G0: the plan version the surface showed, read from R2. Required on an order_plan gate; a stale one is not_allowed. */
  plan?: Plan;
  /** M1 1.2, G0: a web edit without a note: the next plan version, already in R2, that the Redo writes in place of a replan. */
  newPlan?: { plan: Plan; r2Key: string };
  /** A decision card's Choose: the option's key. */
  option?: string;
} & PieceDecideOptions;

/** A gate is decided from open. Kill may also follow a Redo that is still waiting, as a clip could always be killed mid-Redo. */
const decidable = (gate: GateRow, decision: Decision, effects: Effects): boolean =>
  gate.status === "open" ||
  (gate.status === "redo" && (decision === "kill" || (decision === "approve" && !!effects.approveFromRedo && gate.decisionNote === null)));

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
  try {
    const res = await db.transaction((tx) => decideIn(tx, gateId, decision, note, { by, via, now }, expectedVersion, opts), {
      isolationLevel: "read committed",
    });
    // Item 4: Rye's decision on a plan or a piece is a step of its order, in the log (never the note).
    if (res.ok && (res.gate.kind === "order_plan" || res.gate.kind === "piece_review")) {
      const piece = res.gate.kind === "piece_review";
      await logStep(db, { orderId: piece ? orderOfPiece(res.gate.subjectRef) : res.gate.subjectRef, pieceId: piece ? res.gate.subjectRef : null, step: piece ? "review" : "plan review", outcome: `${res.gate.status}${note ? " with a note" : ""} (${via})` });
    }
    return res;
  } catch (err) {
    if (err instanceof Refused) return { ok: false, reason: "not_allowed", gate: err.gate, why: err.message };
    throw err;
  }
}

/** A refusal from inside decideIn, with the gate as the transaction found it, for the not_allowed answer after the rollback. */
class Refused extends GateNotAllowed {
  readonly gate: GateRow;

  constructor(gate: GateRow, why: string) {
    super(why);
    this.gate = gate;
  }
}

/**
 * decideGate's body, inside the caller's transaction (M1 1.7: one decision of
 * a batch runs it in its own savepoint). A refusal throws, so the caller's
 * transaction or savepoint rolls back whatever the effects had written.
 */
export async function decideIn(
  tx: Tx,
  gateId: string,
  decision: Decision,
  note: string | null,
  who: Who,
  expectedVersion: number,
  opts: DecideOptions = {},
): Promise<Extract<DecideResult, { ok: true }> | Exclude<DecideResult, { ok: true } | { reason: "not_allowed" }>> {
  const text = note === null || note.trim() === "" ? null : note;
  const { by, via, now } = who;
  const [gate] = await tx.select().from(gates).where(eq(gates.id, gateId)).for("update");
  if (!gate) return { ok: false, reason: "not_found" } as const;
  try {
    const effects = EFFECTS[gate.kind];
    if (!effects) throw new NotAllowed(`no decisions on ${gate.kind} gates yet`);
    const to = STATUS_OF[decision];
    if (gate.version !== expectedVersion) return { ok: false, reason: "already_decided", gate } as const;
    let feedbackId: number | null;
    let noted = false;
    if (decidable(gate, decision, effects)) {
      feedbackId = await effects.decide(tx, gate, decision, text, opts, who);
      await transitionGate(tx, gate.id, to, gate.version, { decisionNote: text, decidedBy: by, decidedVia: via, decidedAt: now });
      await effects.after?.(tx, gate, decision, text, opts, who);
    } else if (gate.status === to && text !== null) {
      feedbackId = await effects.addNote(tx, gate, decision, text, opts, who);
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
    if (text !== null && !effects.ownsFeedback && isClipDecision(decision)) {
      const reviewId = feedbackId ?? (await reviewOf(tx, gate.id, VERDICT[decision]));
      await recordFeedback(
        tx,
        { lane: laneOf(gate.laneId).id, kind: "taste", ...(effects.feedback?.(gate) ?? { target: targetRef("clip", gate.subjectRef), stage: null }), text, by, via, reviewId },
        now,
      );
    }
    const after = await getGate(tx, gate.id);
    if (!after) throw new Error(`gate ${gate.id} vanished mid-decision`);
    return { ok: true, gate: after, noted, feedbackId } as const;
  } catch (err) {
    if (err instanceof GateNotAllowed && !(err instanceof Refused)) throw new Refused(gate, err.message);
    throw err;
  }
}

// M1 1.7: batch decisions (G-final's "Approve the 19").
export type BatchItem = { gateId: string; decision: Decision; version: number; note?: string | null; opts?: DecideOptions };
export type BatchSkip = { gateId: string; reason: "already_decided" | "not_allowed" | "not_found"; why?: string };
export type BatchResult = { decided: GateRow[]; skipped: BatchSkip[] };

/**
 * Decides many gates in one transaction: one decision per gate, each in its
 * own savepoint. A gate decided meanwhile (another surface, a stale version)
 * or not allowed (a long-form in a batch, a piece no longer in review) is
 * skipped and reported, and changes nothing; the rest commit together. Any
 * other error rolls the whole batch back. The gates are locked in id order
 * first, so two batches at once can't deadlock.
 */
export async function decideGates(
  db: Db,
  items: readonly BatchItem[],
  by: string,
  via: Surface,
  opts: { now?: Date; batch?: boolean } = {},
): Promise<BatchResult> {
  const now = opts.now ?? new Date();
  const sorted = [...items].sort((a, b) => (a.gateId < b.gateId ? -1 : a.gateId > b.gateId ? 1 : 0));
  if (new Set(sorted.map((i) => i.gateId)).size !== sorted.length) throw new Error("a batch names a gate twice");
  if (sorted.length === 0) return { decided: [], skipped: [] };
  return db.transaction(
    async (tx) => {
      await tx
        .select({ id: gates.id })
        .from(gates)
        .where(inArray(gates.id, sorted.map((i) => i.gateId)))
        .orderBy(asc(gates.id))
        .for("update");
      const decided: GateRow[] = [];
      const skipped: BatchSkip[] = [];
      for (const item of sorted) {
        try {
          const res = await tx.transaction((sp) =>
            decideIn(sp, item.gateId, item.decision, item.note ?? null, { by, via, now }, item.version, {
              ...item.opts,
              now,
              batch: opts.batch ?? true,
            }),
          );
          if (res.ok) decided.push(res.gate);
          else skipped.push({ gateId: item.gateId, reason: res.reason });
        } catch (err) {
          if (!(err instanceof GateNotAllowed)) throw err;
          skipped.push({ gateId: item.gateId, reason: "not_allowed", why: err.message });
        }
      }
      return { decided, skipped };
    },
    { isolationLevel: "read committed" },
  );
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
