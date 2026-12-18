// A piece as Rye types it: "14-2", "14 2", "#14-2a", "14-p2" (the order's
// number, then the piece's, as /posted reads it and the post today card
// shows it). Shared by /resolve and the #final intake.
import { eq } from "drizzle-orm";
import type { Conn } from "../../shared/db/client.ts";
import { orders, pieces } from "../../shared/db/schema.ts";
import type { PieceRow } from "../../shared/pieces.ts";
import { pieceCode } from "../10-plan/recovery.ts";

export type PieceRef = { seq: number; code: string };

/** The piece a text names at its start, and what follows it; null when it doesn't start with one. */
export function parsePieceRef(text: string): { ref: PieceRef; rest: string } | null {
  const m = /^\s*#?(\d+)(?:\s*-\s*|\s+)p?(\d+[a-z]?)(?=\s|$)(.*)$/is.exec(text);
  if (!m) return null;
  return { ref: { seq: Number(m[1]), code: m[2]!.toLowerCase() }, rest: m[3]!.trim() };
}

export const refText = (r: PieceRef): string => `${r.seq}-${r.code}`;

/** The piece a ref names, with its order's number; null when there is none. */
export async function findPiece(db: Conn, ref: PieceRef): Promise<{ piece: PieceRow; seq: number } | null> {
  const [order] = await db.select({ id: orders.id, seq: orders.seq }).from(orders).where(eq(orders.seq, ref.seq));
  if (!order) return null;
  const piece = (await db.select().from(pieces).where(eq(pieces.orderId, order.id))).find((p) => pieceCode(p) === ref.code);
  return piece ? { piece, seq: order.seq } : null;
}

/** "14-2" for a piece row. */
export async function codeOfPiece(db: Conn, piece: Pick<PieceRow, "id" | "n" | "orderId">): Promise<string> {
  const [order] = await db.select({ seq: orders.seq }).from(orders).where(eq(orders.id, piece.orderId));
  return order ? `${order.seq}-${pieceCode(piece)}` : piece.id;
}
