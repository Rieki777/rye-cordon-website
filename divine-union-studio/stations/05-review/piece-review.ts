// G-final (M1 1.7): a piece's review, outside the gate itself.
//
//   openPieceReview  the review step's work: piece in_review, its piece_review gate open,
//                    the order card's ping queued (the order's status is 1.2's driver's)
//   reviewStep       the step in 1.2's flow (stations/10-plan/steps.ts registers it)
//   orderReview      everything the room and the order card read about an order's pieces
//   batchSet         "Approve the 19 that passed QC with no flags": shorts only
import { and, desc, eq, inArray } from "drizzle-orm";
import type { Conn, Db } from "../../shared/db/client.ts";
import { gates, orders, pieces } from "../../shared/db/schema.ts";
import { latestGate, openGate, type GateRow } from "../../shared/gates.ts";
import { ensureJob } from "../../shared/jobs.ts";
import { BATCHABLE_FORMATS, type ReviewContext } from "../../shared/piece-gate.ts";
import { getPiece, piecesOf } from "../../shared/pieces.ts";
import type { Materials, PieceRow, ReviewSource } from "../../shared/review-source.ts";
import { IllegalTransition, PIECE_STATUSES, transitionPiece } from "../../shared/status.ts";
import type { StepDef } from "../10-plan/flow.ts";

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
  const { gate, piece } = await db.transaction(async (tx) => {
    const [piece] = await tx.select().from(pieces).where(eq(pieces.id, pieceId)).for("update");
    if (!piece) throw new Error(`no piece ${pieceId}`);
    if (piece.status === "making") await transitionPiece(tx, pieceId, "in_review", { step: "review" });
    else if (piece.status !== "in_review") throw new IllegalTransition(`piece ${pieceId} is ${piece.status}, not ready for review`);
    const gate = await openGate(tx, { laneId: piece.lane, kind: "piece_review", subjectRef: pieceId, subjectVersion: piece.edlVersion }, now);
    return { gate, piece };
  });
  await pingOrder(db, piece.orderId, piece.lane);
  return gate;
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
  batchable: boolean;
};

export type OrderReview = {
  order: Order;
  pieces: PieceReview[];
  counts: { ready: number; passedQc: number; flagged: number; making: number; approved: number; redo: number; killed: number };
  batch: { items: { gateId: string; version: number; pieceId: string }[]; count: number; spendUsd: number };
};

export function isClean(m: Materials): boolean {
  return (
    m.qc?.passed === true &&
    m.qc.flags.length === 0 &&
    m.critic?.passed !== false &&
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
    list.push({ piece, gate, materials, clean, waiting, batchable: waiting && clean && BATCHABLE_FORMATS.includes(piece.format) });
  }
  const ready = list.filter((p) => p.waiting);
  const batch = list.filter((p) => p.batchable);
  return {
    order,
    pieces: list,
    counts: {
      ready: ready.length,
      passedQc: ready.filter((p) => p.clean).length,
      flagged: ready.filter((p) => isFlagged(p.materials)).length,
      making: list.filter((p) => ["queued", "making", "redo", "failed"].includes(p.piece.status)).length,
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
