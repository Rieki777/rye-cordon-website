// Pieces (M1 1.2): the rows an approved order plan becomes, and piece.json,
// the readable snapshot of one piece that the flow driver writes after every
// step (M1 plan 2.1). Rows are made once, at G0's Approve: one per expanded
// piece (p02a, p02b), queued, and one row per dropped plan piece, dropped.
import { and, asc, eq, inArray } from "drizzle-orm";
import { putJson, type BlobStore } from "./blob.ts";
import type { Conn } from "./db/client.ts";
import { pieces } from "./db/schema.ts";
import { expandPieces, pieceJsonKey, type Plan, type PlanPiece } from "./order-contract.ts";
import type { PieceStatus } from "./status.ts";
// M1 1.6b: package
import { effectiveFields, packagesOf } from "./packages.ts";

export type PieceRow = typeof pieces.$inferSelect;

/** The spec a row keeps: the plan piece as approved, without the plan-only fields. */
export function specOf(piece: PlanPiece): Record<string, unknown> {
  const { status: _status, piece_id: _id, n: _n, ...spec } = piece;
  return spec;
}

/** One row per expanded live piece (queued) and per dropped plan piece (dropped). Each live row carries its share of the estimate. */
export async function createPieces(conn: Conn, orderId: string, plan: Plan): Promise<string[]> {
  const live = expandPieces(plan).map(({ id, piece }) => ({
    id,
    orderId,
    n: piece.n,
    lane: piece.lane,
    series: piece.series,
    format: piece.format,
    status: "queued" as const,
    spec: specOf(piece),
    planVersion: plan.version,
    priority: 0,
    estUsd: piece.est_usd / piece.count,
  }));
  const dropped = plan.pieces
    .filter((p) => p.status === "dropped")
    .map((piece) => ({
      id: piece.piece_id,
      orderId,
      n: piece.n,
      lane: piece.lane,
      series: piece.series,
      format: piece.format,
      status: "dropped" as const,
      spec: specOf(piece),
      planVersion: plan.version,
      priority: 0,
      estUsd: 0,
    }));
  const rows = [...live, ...dropped];
  if (rows.length) await conn.insert(pieces).values(rows);
  return live.map((r) => r.id);
}

export async function getPiece(conn: Conn, id: string): Promise<PieceRow | null> {
  const [row] = await conn.select().from(pieces).where(eq(pieces.id, id));
  return row ?? null;
}

/** The order's pieces in plan order, optionally only those in these statuses. */
export async function piecesOf(conn: Conn, orderId: string, statuses?: readonly PieceStatus[]): Promise<PieceRow[]> {
  return conn
    .select()
    .from(pieces)
    .where(and(eq(pieces.orderId, orderId), statuses ? inArray(pieces.status, [...statuses]) : undefined))
    .orderBy(asc(pieces.n), asc(pieces.id));
}

/** piece.json: piece/1, a snapshot for people and agents. Stations never read it; they read rows through their owners' functions. */
export type PieceJson = {
  schema: "piece/1";
  piece_id: string;
  order_id: string;
  n: number;
  lane: string;
  series: string | null;
  format: string;
  status: string;
  step: string | null;
  plan_version: number;
  edl_version: number;
  redo_count: number;
  spec: Record<string, unknown>;
  /** M1 1.6b: the current EDL version's packages, one line each (stations/16-package owns them). */
  packages?: PieceJsonPackage[];
  updated_at: string;
};

/** M1 1.6b: a package as piece.json shows it. */
export type PieceJsonPackage = { package_id: string; platform: string; status: string; title: string | null; post_at: string | null; lint: string[] };

export function pieceJson(row: PieceRow, packages?: readonly PieceJsonPackage[]): PieceJson {
  return {
    schema: "piece/1",
    piece_id: row.id,
    order_id: row.orderId,
    n: row.n,
    lane: row.lane,
    series: row.series,
    format: row.format,
    status: row.status,
    step: row.step,
    plan_version: row.planVersion,
    edl_version: row.edlVersion,
    redo_count: row.redoCount,
    spec: row.spec,
    ...(packages ? { packages: [...packages] } : {}),
    updated_at: row.updatedAt.toISOString(),
  };
}

/** Writes orders/{orderId}/pieces/{pieceId}/piece.json from the row as it is now. */
export async function writePieceJson(blobs: BlobStore, row: PieceRow, conn?: Conn): Promise<void> {
  // M1 1.6b: with a connection, the snapshot carries the version's packages.
  const pkgs = conn
    ? (await packagesOf(conn, row.id, row.edlVersion)).map((r) => {
        const f = effectiveFields(r);
        return { package_id: r.id, platform: r.platform, status: r.status, title: f.title, post_at: f.post_at, lint: r.lint };
      })
    : undefined;
  await putJson(blobs, pieceJsonKey(row.orderId, row.id), pieceJson(row, pkgs));
}
