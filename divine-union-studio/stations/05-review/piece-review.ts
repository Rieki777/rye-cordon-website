// G-final (M1 1.7): a piece's review, outside the gate itself.
//
//   openPieceReview  the review step's work: piece in_review, its piece_review gate open,
//                    the order card's ping queued (the order's status is 1.2's driver's)
//   reopenAfterRevise  a Redo whose revise made no new version: back in review on the
//                    current one, a fresh gate, and the reason the card and the room show
//   reviewStep       the step in 1.2's flow (stations/10-plan/steps.ts registers it)
//   orderReview      everything the room and the order card read about an order's pieces
//   batchSet         "Approve the 19 that passed QC with no flags": shorts only
import { and, desc, eq, inArray } from "drizzle-orm";
import type { Conn, Db } from "../../shared/db/client.ts";
import { gates, orders, pieces } from "../../shared/db/schema.ts";
import { latestGate, openGate, type GateRow } from "../../shared/gates.ts";
import { ensureJob } from "../../shared/jobs.ts";
import { BATCHABLE_FORMATS, PIECE_MAX_REDOS, type ReviewContext } from "../../shared/piece-gate.ts";
import { getPiece, piecesOf } from "../../shared/pieces.ts";
import { isCheckFailure, plainCheckError, plainNotice, plainQcFlag, plainText } from "../../shared/plain.ts";
import type { Materials, PieceRow, ReviewSource } from "../../shared/review-source.ts";
import { IllegalTransition, PIECE_STATUSES, movePiece, transitionPiece } from "../../shared/status.ts";
import type { StepDef } from "../10-plan/flow.ts";
import { logStep } from "../../shared/order-log.ts";

export { getPiece };
export type Order = typeof orders.$inferSelect;

/** The order's pieces in plan order (dropped and planned ones left out). */
export async function livePiecesOf(conn: Conn, orderId: string): Promise<PieceRow[]> {
  return piecesOf(conn, orderId, PIECE_STATUSES.filter((s) => s !== "dropped" && s !== "planned"));
}

/**
 * Queues the order card's ping, unless one is already queued for the order.
 * A running one doesn't count: it may have read the order before this
 * change, and its last look could miss it, so the queued one draws the card
 * again after it.
 */
export async function pingOrder(db: Db, orderId: string, laneId: string | null = null): Promise<void> {
  await ensureJob(db, { kind: "review_ping", subject: orderId, laneId }, { reuse: ["queued"] });
}

/**
 * The review step's work, once the piece's package step is done, in one
 * transaction: the piece goes to in_review at step review and its
 * piece_review gate opens on its EDL version (or the open one comes back, so
 * a second call changes nothing). Then the order card is pinged. A piece
 * that can't open its gate stays making.
 */
export async function openPieceReview(db: Db, pieceId: string, now = new Date()): Promise<GateRow> {
  let moved: { orderId: string } | null = null;
  const gate = (await reviewIn(db, pieceId, now, async (tx, piece) => {
    if (piece.status === "making") {
      await transitionPiece(tx, pieceId, "in_review", { step: "review" });
      moved = { orderId: piece.orderId };
    } else if (piece.status !== "in_review") throw new IllegalTransition(`piece ${pieceId} is ${piece.status}, not ready for review`);
    return true;
  }))!;
  // Item 4: the piece's last step, in the log.
  const m = moved as { orderId: string } | null;
  if (m) await logStep(db, { orderId: m.orderId, pieceId, step: "review", outcome: "open for Rye" });
  return gate;
}

/**
 * Locks the piece, lets `enter` put it in review (false: leave it, open
 * nothing), opens its piece_review gate on its EDL version as it now
 * stands, all in one transaction; then pings the order card.
 */
async function reviewIn(db: Db, pieceId: string, now: Date, enter: (tx: Conn, piece: PieceRow) => Promise<boolean>): Promise<GateRow | null> {
  const out = await db.transaction(async (tx) => {
    const [piece] = await tx.select().from(pieces).where(eq(pieces.id, pieceId)).for("update");
    if (!piece) throw new Error(`no piece ${pieceId}`);
    if (!(await enter(tx, piece))) return null;
    const gate = await openGate(tx, { laneId: piece.lane, kind: "piece_review", subjectRef: pieceId, subjectVersion: piece.edlVersion }, now);
    return { gate, piece };
  });
  if (!out) return null;
  await pingOrder(db, out.piece.orderId, out.piece.lane);
  return out.gate;
}

/**
 * Why a Redo's revise ended without a new version: Check failed twice (its
 * first error), another edit took the version, or the run stopped before it
 * finished (F8: its spending cap, its turns, the order's budget), said plainly.
 */
export type ReviseMiss = { kind: "failed"; error: string } | { kind: "taken" } | { kind: "stopped"; why: string };

/** The failed_stage a reopened review carries, with its reason in last_error. Any later move of the piece clears both. */
export const REOPEN_STAGE = "revise";

const firstError = (error: string): string => {
  const one = error.trim().replace(/\s+/g, " ").replace(/\.+$/, "");
  return one.length > 240 ? `${one.slice(0, 239)}…` : one;
};

/** A re-edit's first error in plain words (QA copy): a Check code says what it means; an op that didn't apply says so. */
function plainReviseError(error: string): string {
  const one = firstError(error);
  if (/^\s*C\d\d\b/.test(one)) return plainCheckError(one).replace(/\.$/, "").replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase());
  if (/^op \d+/.test(one)) return "your change couldn't be applied to the edit";
  return plainText(one).replace(/\.$/, "").replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase());
}

/**
 * What the card and the room say about a reopened review, and what Rye can do
 * from it. F5: a piece with no video (its edit never rendered) can't be
 * approved, so the line offers only Redo and Kill.
 */
export function reopenReason(miss: ReviseMiss, redoLeft: boolean, video = true): string {
  const why =
    miss.kind === "failed" ? `The re-edit didn't pass its checks: ${plainReviseError(miss.error)}.` : miss.kind === "stopped" ? `The re-edit stopped before it finished: ${miss.why.replace(/\.$/, "")}.` : "Another edit landed first.";
  const redo = miss.kind === "taken" ? "Redo again on the new version" : "Redo again with a different note";
  const ways = [redoLeft ? redo : null, video ? "Approve as is" : null].filter((x): x is string => x !== null);
  if (!ways.length) return `${why} Kill it, since there's no video to approve.`;
  return `${why} ${ways.join(", ")}, or Kill.`;
}

/**
 * A Redo's revise ended without a new version: in one transaction the piece
 * goes redo -> in_review (its note cleared, the reason kept on the piece),
 * and a fresh piece_review gate opens on its current EDL version. The old
 * Redo's gate is no longer the newest, so it can't be decided. The Redo
 * still counts toward PIECE_MAX_REDOS (its revise was paid for). opts.video:
 * false when the current version has no video to approve (F5). Null, and
 * no change, when the piece isn't in redo any more (killed meanwhile, or a
 * retried job that already reopened it).
 */
export async function reopenAfterRevise(db: Db, pieceId: string, miss: ReviseMiss, now = new Date(), opts: { video?: boolean } = {}): Promise<GateRow | null> {
  return reviewIn(db, pieceId, now, async (tx, piece) => {
    if (piece.status !== "redo") return false;
    const reason = reopenReason(miss, piece.redoCount < PIECE_MAX_REDOS, opts.video ?? true);
    return movePiece(tx, pieceId, "in_review", { step: "review", redoNote: null, failedStage: REOPEN_STAGE, lastError: reason });
  });
}

/** The reason a piece is back in review after a failed re-edit, or null. */
export function reopenedBecause(piece: Pick<PieceRow, "status" | "failedStage" | "lastError">): string | null {
  return piece.status === "in_review" && piece.failedStage === REOPEN_STAGE ? piece.lastError : null;
}

/** A gate that counts as the review of a version: open, or decided (not expired). */
const REVIEWED: readonly string[] = ["open", "approved", "redo", "killed", "decided"];

/**
 * The review step, the last of 1.2's piece flow. Its work is quick and in the
 * database, so it runs in the driver and asks for no child job; done once
 * the piece's newest review gate is on its current EDL version, open or
 * decided (a killed or dropped piece has nothing left to review).
 */
export const reviewStep: StepDef = {
  kind: "review_ping",
  enqueue: async (s) => {
    if (s.pieceId) await openPieceReview(s.ctx.deps.db, s.pieceId);
    return [];
  },
  done: async (s) => {
    if (!s.pieceId) return true;
    const db = s.ctx.deps.db;
    const piece = await getPiece(db, s.pieceId);
    if (!piece || piece.status === "killed" || piece.status === "dropped") return true;
    const [gate] = await db
      .select()
      .from(gates)
      .where(and(eq(gates.subjectRef, piece.id), eq(gates.kind, "piece_review")))
      .orderBy(desc(gates.openedAt), desc(gates.id))
      .limit(1);
    return !!gate && gate.subjectVersion === piece.edlVersion && REVIEWED.includes(gate.status);
  },
};

export type PieceReview = {
  piece: PieceRow;
  gate: GateRow | null;
  materials: Materials;
  /** No flag of any kind: QC passed, the critic didn't flag it, no kayfabe or taste flags, no lint. */
  clean: boolean;
  /** In review with its gate open. */
  waiting: boolean;
  /** Waiting, clean and a short, and not reopened: a piece Rye asked to change takes its own decision. */
  batchable: boolean;
  /** Back in review after a Redo's re-edit made no new version: why, and what he can do. */
  reopened: string | null;
  /** It has a finished master render: only then can it be approved (QA M3). */
  approvable: boolean;
  /** Waiting with nothing to approve: why, in plain words, and the technical line behind it. */
  blocked: Blocked | null;
  /** Waiting but not in the batch: why, in plain words (QA M7). */
  holdBack: string | null;
  /** Stopped on an error: what happened and what to do, with the error as the detail (QA M7). */
  failure: { text: string; detail: string } | null;
};

const lower = (s: string): string => (/^[A-Z][a-z]/.test(s) ? `${s.charAt(0).toLowerCase()}${s.slice(1)}` : s);
const withStop = (s: string): string => (/[.!?]$/.test(s.trim()) ? s.trim() : `${s.trim()}.`);

/** Why a waiting piece isn't in "Approve the N that passed QC with no flags", in plain words; null when it is. */
export function holdBackOf(p: Pick<PieceReview, "piece" | "materials" | "waiting" | "batchable" | "reopened" | "blocked">): string | null {
  if (!p.waiting || p.batchable) return null;
  const m = p.materials;
  if (p.blocked) return withStop(p.blocked.title);
  if (p.reopened) return "You asked for a change that didn't land, so it takes its own decision.";
  if (!BATCHABLE_FORMATS.includes(p.piece.format)) return "Long-form takes its own Approve.";
  if (m.qc === null) return "Its quality checks haven't run yet.";
  if (!m.qc.passed || m.qc.flags.length) return `Quality check: ${m.qc.flags.length ? lower(plainQcFlag(m.qc.flags[0]!)) : "it didn't pass."}`;
  if (m.kayfabe.length) return withStop(`Kayfabe flag: ${m.kayfabe[0]}`);
  if (m.critic === null) return "The critic hasn't looked at it.";
  if (!m.critic.passed) return withStop(`The critic flagged it${m.critic.notes[0] ? `: ${m.critic.notes[0]}` : ""}`);
  if (m.taste.length) return withStop(`Your call: ${m.taste[0]}`);
  const lint = m.platforms.find((x) => x.lint.length);
  if (lint) return withStop(`The ${lint.label} package: ${lint.lint[0]!.replace(/_/g, " ")}`);
  return "It needs its own look.";
}

/** The steps a piece can stop at, as Rye says them. */
const STEP_WORD: Record<string, string> = {
  mine: "mining",
  direct: "edit",
  direct_revise: "re-edit",
  revise: "re-edit",
  enhance: "cleanup",
  render: "render",
  qc: "quality check",
  critic: "critic",
  package: "packaging",
  cover: "cover",
  review: "review",
};

/** A failed piece: where it stopped and why, in plain words, ending with what Rye can do. */
export function failureOf(piece: Pick<PieceRow, "status" | "failedStage" | "lastError">): { text: string; detail: string } | null {
  if (piece.status !== "failed") return null;
  const step = piece.failedStage ? (STEP_WORD[piece.failedStage] ?? piece.failedStage.replace(/_/g, " ")) : null;
  const raw = piece.lastError?.trim() ?? "";
  const why = raw ? plainNotice(raw.length > 300 ? `${raw.slice(0, 299)}…` : raw).text : "";
  const head = `This piece stopped${step ? ` at the ${step} step` : ""}`;
  return { text: `${head}${why ? `: ${lower(why)}` : "."} Tap Retry, or Kill it.`, detail: raw || "No error was recorded." };
}

/** What the room says about a piece in review that has no video to approve. */
export type Blocked = { title: string; text: string; detail: string };

/** Redo or Kill: the only ways on for a piece with no render. */
const BLOCKED_NEXT = "Tap Redo with a note, or Kill it.";

/** Why a piece has nothing to approve, from its notices: a Check failure needs a Redo, anything else says what happened. */
export function blockedOf(m: Materials): Blocked {
  const notices = m.notices ?? [];
  const check = notices.find(isCheckFailure);
  const plain = plainNotice(check ?? notices[0] ?? "Not rendered yet");
  return {
    title: check ? "Needs a Redo: the edit didn't pass its checks" : "Needs a Redo: there's no video to approve",
    text: `${plain.text} ${BLOCKED_NEXT}`,
    detail: notices.length ? notices.join("\n") : plain.detail,
  };
}

/** The decide route's refusal of an Approve on a piece with no render. */
export function blockedRefusal(m: Materials): string {
  const check = (m.notices ?? []).some(isCheckFailure);
  return `This piece has no video to approve yet: ${check ? "the edit didn't pass its checks" : "nothing rendered"}. ${BLOCKED_NEXT}`;
}

export type OrderReview = {
  order: Order;
  pieces: PieceReview[];
  /**
   * ready: waiting with a video to approve. needsRedo: waiting with none (not ready, QA M3).
   * making: queued, making or in redo. failed: stopped on an error (never "still making").
   */
  counts: { ready: number; passedQc: number; flagged: number; making: number; failed: number; needsRedo: number; approved: number; redo: number; killed: number };
  batch: { items: { gateId: string; version: number; pieceId: string }[]; count: number; spendUsd: number };
};

export function isClean(m: Materials): boolean {
  return (
    m.qc?.passed === true &&
    m.qc.flags.length === 0 &&
    // M1 1.8: once QC ran, only a critic's pass is clean (a piece it never judged is Rye's to look at).
    (m.qc === null ? m.critic?.passed !== false : m.critic?.passed === true) &&
    m.kayfabe.length === 0 &&
    m.taste.length === 0 &&
    m.platforms.every((p) => p.lint.length === 0)
  );
}

export const isFlagged = (m: Materials): boolean =>
  m.qc?.passed === false || (m.qc?.flags.length ?? 0) > 0 || m.critic?.passed === false || m.kayfabe.length > 0 || m.taste.length > 0;

/** What the room showed Rye about a piece, for the gate's implicit signals. */
export function contextOf(m: Materials): ReviewContext {
  return {
    hooks: m.hooks.map((h) => h.id),
    critic: m.critic ? (m.critic.passed ? "passed" : "flagged") : null,
  };
}

export async function getOrderRow(conn: Conn, orderId: string): Promise<Order | null> {
  const [row] = await conn.select().from(orders).where(eq(orders.id, orderId));
  return row ?? null;
}

export async function orderReview(db: Db, source: ReviewSource, orderId: string): Promise<OrderReview | null> {
  const order = await getOrderRow(db, orderId);
  if (!order) return null;
  const rows = await livePiecesOf(db, orderId);
  const gateRows = rows.length
    ? await db.select().from(gates).where(and(eq(gates.kind, "piece_review"), inArray(gates.subjectRef, rows.map((r) => r.id))))
    : [];
  const newest = new Map<string, GateRow>();
  for (const g of gateRows) {
    const had = newest.get(g.subjectRef);
    if (!had || g.openedAt > had.openedAt || (g.openedAt.getTime() === had.openedAt.getTime() && g.id > had.id)) newest.set(g.subjectRef, g);
  }
  const list: PieceReview[] = [];
  for (const piece of rows) {
    const materials = await source.materials(db, piece);
    const gate = newest.get(piece.id) ?? null;
    const waiting = piece.status === "in_review" && gate?.status === "open";
    const clean = isClean(materials);
    const reopened = waiting ? reopenedBecause(piece) : null;
    const approvable = materials.master !== null;
    const p = {
      piece,
      gate,
      materials,
      clean,
      waiting,
      reopened,
      approvable,
      blocked: waiting && !approvable ? blockedOf(materials) : null,
      batchable: waiting && approvable && clean && reopened === null && BATCHABLE_FORMATS.includes(piece.format),
      failure: failureOf(piece),
    };
    list.push({ ...p, holdBack: holdBackOf(p) });
  }
  const ready = list.filter((p) => p.waiting && p.approvable);
  const batch = list.filter((p) => p.batchable);
  return {
    order,
    pieces: list,
    counts: {
      ready: ready.length,
      passedQc: ready.filter((p) => p.clean).length,
      flagged: ready.filter((p) => isFlagged(p.materials)).length,
      making: list.filter((p) => ["queued", "making", "redo"].includes(p.piece.status)).length,
      failed: list.filter((p) => p.piece.status === "failed").length,
      needsRedo: list.filter((p) => p.waiting && !p.approvable).length,
      approved: list.filter((p) => p.piece.status === "approved").length,
      redo: list.filter((p) => p.piece.status === "redo").length,
      killed: list.filter((p) => p.piece.status === "killed").length,
    },
    batch: {
      items: batch.map((p) => ({ gateId: p.gate!.id, version: p.gate!.version, pieceId: p.piece.id })),
      count: batch.length,
      spendUsd: Math.round(batch.reduce((s, p) => s + (p.materials.spendUsd || p.piece.estUsd), 0) * 100) / 100,
    },
  };
}

/** The piece's newest gate. */
export const pieceGate = (conn: Conn, pieceId: string) => latestGate(conn, pieceId);
