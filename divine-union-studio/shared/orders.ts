// Orders (M1 1.1): what Rye drops on the drop page, as rows. One order is the
// videos he sent together and his brief. order_files holds each file's R2
// multipart until it is safe; then it becomes an uploads row (origin web) the
// transcribe stage picks up. shared/status.ts is the only writer of status.
import { and, asc, eq, inArray } from "drizzle-orm";
import type { Conn } from "./db/client.ts";
import { ORDER_FILE_ROLES, ORDER_FILE_STATUSES, orderFiles, orders, type OrderToggles } from "./db/schema.ts";
import type { LaneId } from "./lanes.ts";

export type { OrderToggles };
export type Order = typeof orders.$inferSelect;
export type OrderFile = typeof orderFiles.$inferSelect;
export type OrderFileRole = (typeof ORDER_FILE_ROLES)[number];
export type OrderFileStatus = (typeof ORDER_FILE_STATUSES)[number];

const MiB = 1024 * 1024;
/** Every part but the last is exactly this long (R2 wants equal parts). A 4 GB clip is 64 parts. */
export const PART_SIZE = 64 * MiB;
/** The largest source video the page takes. */
export const MAX_SOURCE_BYTES = 5 * 1024 * MiB;
/** The voice brief: one small file, one PUT. */
export const MAX_BRIEF_BYTES = 25 * 1000 * 1000;
/** The text brief. */
export const MAX_BRIEF_CHARS = 4000;

/** A fingerprint is SHA-256 in hex: of the first and last MiB, the size and lastModified (web/src/lib/fingerprint.ts). */
export const isFingerprint = (s: unknown): s is string => typeof s === "string" && /^[0-9a-f]{64}$/.test(s);

/** A file's extension for its R2 key: letters and digits only, lower case, at most 8; "bin" without one. */
export function extOf(name: string): string {
  const m = /\.([A-Za-z0-9]{1,8})$/.exec(name.trim());
  return m ? m[1]!.toLowerCase() : "bin";
}

/** Where a drop original lives: `raw/{lane}/{orderId}/{fileId}.{ext}` (lifecycle by the first segment). */
export function rawKey(lane: LaneId, orderId: string, fileId: string, name: string): string {
  return `raw/${lane}/${orderId}/${fileId}.${extOf(name)}`;
}

export async function getOrder(conn: Conn, orderId: string): Promise<Order | null> {
  const [row] = await conn.select().from(orders).where(eq(orders.id, orderId));
  return row ?? null;
}

export async function filesOf(conn: Conn, orderId: string): Promise<OrderFile[]> {
  return conn.select().from(orderFiles).where(eq(orderFiles.orderId, orderId)).orderBy(asc(orderFiles.role), asc(orderFiles.n));
}

/**
 * The upload ids of an order's source videos, in the order they were picked:
 * the ones uploaded with it and the ones it reused. What 1.2 reads.
 */
export async function sourcesOf(conn: Conn, orderId: string): Promise<string[]> {
  const rows = await conn
    .select({ sourceId: orderFiles.sourceId })
    .from(orderFiles)
    .where(and(eq(orderFiles.orderId, orderId), eq(orderFiles.role, "source"), inArray(orderFiles.status, ["complete", "reused"])))
    .orderBy(asc(orderFiles.n));
  return rows.flatMap((r) => (r.sourceId ? [r.sourceId] : []));
}
