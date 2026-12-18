// Orders (M1 1.1): what Rye drops on the drop page, as rows. One order is the
// videos he sent together and his brief. order_files holds each file's R2
// multipart until it is safe; then it becomes an uploads row (origin web) the
// transcribe stage picks up. shared/status.ts is the only writer of status.
//
//   createDraft -> registerFile (new | resume | reuse) -> signParts -> completeFile -> ... -> requestSend
//   trySubmit: Send asked + every source safe + a brief = submitted, once, with one Telegram line.
//   sweepOrders (hourly): stale multiparts aborted, week-old drafts dropped, brief notes owed.
import { and, asc, count, desc, eq, gte, inArray, isNotNull, isNull, lt, max, ne, notInArray, sql } from "drizzle-orm";
import { ulid } from "ulid";
import { setState } from "./app-state.ts";
import { getJson, type BlobStore } from "./blob.ts";
import type { Conn, Db } from "./db/client.ts";
import { ORDER_FILE_ROLES, ORDER_FILE_STATUSES, feedbackEvents, orderFiles, orders, transcripts, uploads, type OrderToggles } from "./db/schema.ts";
import { recordFeedback, targetRef } from "./feedback-events.ts";
import { newSourceId } from "./ids.ts";
import { resolveLane, type LaneId } from "./lanes.ts";
import type { Messenger } from "./messenger.ts";
import { NoSuchUpload, bareEtag, type MultipartStore, type Part } from "./multipart.ts";
import { initialUploadStatus, killOrder, moveOrder } from "./status.ts";
import { Transcript } from "./transcript.ts";

export type { OrderToggles, Part };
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
/** Presigned URLs live this long. */
export const SIGN_TTL_SECONDS = 15 * 60;
/** Source videos one order takes. */
export const MAX_FILES_PER_ORDER = 12;
/** Open drafts at once (one identity, so per session and overall are the same). */
export const MAX_OPEN_DRAFTS = 3;
/** Part URLs one request may ask for. */
export const MAX_PARTS_PER_SIGN = 20;
/** A multipart with no activity this long is aborted (R2's lifecycle rule says the same). */
export const MULTIPART_IDLE_MS = 2 * 24 * 3600_000;
/** A draft with no activity this long is dropped. */
export const DRAFT_IDLE_MS = 7 * 24 * 3600_000;
/** The sweep writes brief notes still owed for orders submitted this recently. */
const BRIEF_NOTE_WINDOW_MS = 14 * 24 * 3600_000;
/** The ack quotes this much of the brief. */
const ACK_BRIEF_CHARS = 120;

/** Everything the orders module touches. partSize and now are for tests. */
/** M12: what probing a finished upload found (stations/09-normalize/upload-probe.ts). */
export type UploadProbe =
  | { verdict: "ok"; kind: "video" | "audio"; durationSec: number }
  | { verdict: "unreadable"; reason: string }
  | { verdict: "unknown"; reason: string };
export type UploadProber = (url: string) => Promise<UploadProbe>;

export type OrderDeps = {
  db: Db;
  blobs: BlobStore;
  multipart: MultipartStore;
  messenger: Messenger;
  partSize?: number;
  now?: () => Date;
  /** M12: probes each source file once its upload completes. Unset: no probe (normalize finds out). */
  probe?: UploadProber;
};

/** M12: how long a probe's link lives (it reads the header and index, never the whole file). */
const PROBE_LINK_SECONDS = 600;

/** Refused, with the HTTP status the web layer answers and a code the page acts on. */
export class OrderError extends Error {
  readonly status: number;
  readonly code: string;
  readonly detail: Record<string, unknown> | undefined;

  constructor(status: number, code: string, message: string, detail?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.code = code;
    this.detail = detail;
  }
}

const nowOf = (deps: Pick<OrderDeps, "now">): Date => (deps.now ?? (() => new Date()))();
const partSizeOf = (deps: Pick<OrderDeps, "partSize">): number => deps.partSize ?? PART_SIZE;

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

/** The newest open draft: what a reopened drop page continues. */
export async function latestDraft(db: Conn): Promise<Order | null> {
  // G6: a draft made from videos sent to the bot is the bot's to send, never the page's to continue.
  const [row] = await db.select().from(orders).where(and(eq(orders.status, "draft"), ne(orders.createdBy, "bot"))).orderBy(desc(orders.createdAt), desc(orders.id)).limit(1);
  return row ?? null;
}

/** The lane of Rye's last order, for the page to preselect. */
export async function lastLane(db: Conn): Promise<LaneId | null> {
  const [row] = await db.select({ lane: orders.lane }).from(orders).orderBy(desc(orders.createdAt), desc(orders.id)).limit(1);
  return resolveLane(row?.lane);
}

async function mustGetOrder(conn: Conn, orderId: string): Promise<Order> {
  const order = await getOrder(conn, orderId);
  if (!order) throw new OrderError(404, "no_order", `No order ${orderId}`);
  return order;
}

async function mustGetFile(conn: Conn, fileId: string): Promise<OrderFile> {
  const [row] = await conn.select().from(orderFiles).where(eq(orderFiles.id, fileId));
  if (!row) throw new OrderError(404, "no_file", `No file ${fileId}`);
  return row;
}

function mustBeDraft(order: Order): void {
  if (order.status !== "draft") throw new OrderError(409, "order_closed", `Order ${order.seq} is ${order.status}, not a draft`);
}

function parseToggles(value: unknown): OrderToggles {
  const t = (value ?? {}) as Record<string, unknown>;
  for (const k of ["shorts", "longform", "rush"]) {
    if (t[k] !== undefined && typeof t[k] !== "boolean") throw new OrderError(400, "bad_toggles", `toggles.${k} must be true or false`);
  }
  return { shorts: t.shorts === true, longform: t.longform === true, rush: t.rush === true };
}

/** A lane's id, or a merged lane's name (seeds), which means the lane it joined. */
function parseLane(value: unknown): LaneId {
  const lane = typeof value === "string" ? resolveLane(value) : null;
  if (!lane) throw new OrderError(400, "bad_lane", `No lane ${String(value)}`);
  return lane;
}

/** A new draft order: Rye's lane and toggles. */
export async function createDraft(deps: Pick<OrderDeps, "db" | "now">, input: { lane: LaneId; toggles: OrderToggles; by?: string }): Promise<Order> {
  const lane = parseLane(input.lane);
  const toggles = parseToggles(input.toggles);
  const [open] = await deps.db.select({ n: count() }).from(orders).where(and(eq(orders.status, "draft"), ne(orders.createdBy, "bot")));
  if ((open?.n ?? 0) >= MAX_OPEN_DRAFTS) {
    throw new OrderError(409, "too_many_drafts", `${MAX_OPEN_DRAFTS} orders are open already. Send one or start over on one first.`);
  }
  const now = nowOf(deps);
  const id = ulid(now.getTime());
  await deps.db
    .insert(orders)
    .values({ id, lane, status: "draft", toggles, rush: toggles.rush, createdBy: input.by ?? "rye", createdAt: now, updatedAt: now });
  return mustGetOrder(deps.db, id);
}

/** Changes a draft's lane or toggles. Files already uploading keep their keys. */
export async function updateDraft(deps: Pick<OrderDeps, "db" | "now">, orderId: string, input: { lane?: LaneId; toggles?: OrderToggles }): Promise<Order> {
  const order = await mustGetOrder(deps.db, orderId);
  mustBeDraft(order);
  const set: Partial<typeof orders.$inferInsert> = { updatedAt: nowOf(deps) };
  if (input.lane !== undefined) set.lane = parseLane(input.lane);
  if (input.toggles !== undefined) {
    set.toggles = parseToggles(input.toggles);
    set.rush = set.toggles.rush;
  }
  await deps.db.update(orders).set(set).where(and(eq(orders.id, orderId), eq(orders.status, "draft")));
  return mustGetOrder(deps.db, orderId);
}

/** What the page sends for each file it picks. */
export type NewFile = { name: string; size: number; type: string; lastModified: number; fingerprint: string; role?: OrderFileRole };

/** What the page does next with a file. */
export type FileTicket =
  | { fileId: string; role: "source"; status: "uploading"; key: string; uploadId: string; partSize: number; parts: Part[] }
  | { fileId: string; role: "brief"; status: "uploading"; key: string; putUrl: string }
  | { fileId: string; role: OrderFileRole; status: "complete" | "reused"; key: string; sourceId: string | null };

const VIDEO_BY_EXT: Record<string, string> = { mov: "video/quicktime", mp4: "video/mp4", m4v: "video/x-m4v", hevc: "video/quicktime" };

function checkFile(input: NewFile): { role: OrderFileRole; mime: string; name: string } {
  const role = input.role ?? "source";
  if (!(ORDER_FILE_ROLES as readonly string[]).includes(role)) throw new OrderError(400, "bad_role", `No file role ${String(role)}`);
  if (typeof input.name !== "string" || !input.name.trim()) throw new OrderError(400, "bad_name", "The file has no name");
  if (!Number.isSafeInteger(input.size) || input.size <= 0) throw new OrderError(400, "bad_size", "The file is empty");
  if (!Number.isFinite(input.lastModified)) throw new OrderError(400, "bad_modified", "lastModified must be a number");
  if (!isFingerprint(input.fingerprint)) throw new OrderError(400, "bad_fingerprint", "The fingerprint must be 64 hex characters");
  const type = typeof input.type === "string" ? input.type.trim().toLowerCase().slice(0, 128) : "";
  const name = input.name.trim().slice(-255);
  if (role === "brief") {
    if (!type.startsWith("audio/")) throw new OrderError(415, "not_audio", "The voice brief must be audio");
    if (input.size > MAX_BRIEF_BYTES) throw new OrderError(413, "too_big", "The voice brief is over 25 MB");
    return { role, mime: type, name };
  }
  const mime = type || VIDEO_BY_EXT[extOf(name)] || "";
  if (!mime.startsWith("video/")) throw new OrderError(415, "not_video", `${name} isn't a video`);
  if (input.size > MAX_SOURCE_BYTES) throw new OrderError(413, "too_big", `${name} is over 5 GB`);
  return { role, mime, name };
}

function isDuplicateKey(err: unknown): boolean {
  const e = err as { code?: string; cause?: { code?: string } } | null;
  return e?.code === "ER_DUP_ENTRY" || e?.cause?.code === "ER_DUP_ENTRY";
}

/**
 * The ticket for a row, signing a PUT for a brief and listing parts for a
 * source. A POST path: if R2 lost the upload, a fresh one starts here.
 */
async function ticketOf(deps: OrderDeps, f: OrderFile): Promise<FileTicket> {
  if (f.status === "complete" || f.status === "reused") return { fileId: f.id, role: f.role, status: f.status, key: f.r2Key, sourceId: f.sourceId };
  if (f.role === "brief") {
    return { fileId: f.id, role: "brief", status: "uploading", key: f.r2Key, putUrl: await deps.multipart.signPut(f.r2Key, f.mime, SIGN_TTL_SECONDS, f.bytes) };
  }
  if (!f.uploadId) throw new Error(`file ${f.id} is uploading with no upload id`);
  let parts: Part[];
  try {
    parts = await goodParts(deps, f);
  } catch (err) {
    if (!(err instanceof NoSuchUpload)) throw err;
    await restart(deps, f);
    parts = [];
  }
  return { fileId: f.id, role: "source", status: "uploading", key: f.r2Key, uploadId: f.uploadId ?? "", partSize: f.partSize, parts };
}

/** The size part n of the file must have. */
const partBytes = (f: Pick<OrderFile, "bytes" | "partSize">, n: number): number => {
  const total = partsIn(f);
  return n < total ? f.partSize : f.bytes - (total - 1) * f.partSize;
};

/**
 * The upload's finished parts, the ones the page may skip: each the right
 * size for its place. A short part is left out, so the page sends it again.
 * Throws NoSuchUpload if R2 lost the upload (aborted after 2 days).
 */
async function goodParts(deps: OrderDeps, f: OrderFile): Promise<Part[]> {
  const parts = await deps.multipart.listParts(f.r2Key, f.uploadId ?? "");
  return parts.filter((p) => p.n >= 1 && p.n <= partsIn(f) && p.size === partBytes(f, p.n));
}

/** True for a key under this order's own prefix: raw/{lane}/{orderId}/. */
export const isOwnKey = (orderId: string, key: string): boolean => {
  const parts = key.split("/");
  return parts.length === 4 && parts[0] === "raw" && parts[2] === orderId;
};

/** A key no object has: under this order's prefix, named for a fresh id. */
async function freshKey(deps: OrderDeps, f: Pick<OrderFile, "orderId" | "filename">): Promise<string> {
  const order = await mustGetOrder(deps.db, f.orderId);
  return rawKey(parseLane(order.lane), f.orderId, ulid(nowOf(deps).getTime()), f.filename);
}

/**
 * A fresh multipart for the file, at a fresh key under its own order's
 * prefix: never over an object something may already point at, and never on
 * another order's key (a file taken over from an abandoned draft).
 */
async function restart(deps: OrderDeps, f: OrderFile): Promise<string> {
  const key = await freshKey(deps, f);
  if (!isOwnKey(f.orderId, key)) throw new Error(`refusing a multipart outside order ${f.orderId}: ${key}`);
  const { uploadId } = await deps.multipart.create(key, f.mime);
  await deps.db
    .update(orderFiles)
    .set({ r2Key: key, uploadId, status: "uploading", sourceId: null, updatedAt: nowOf(deps) })
    .where(eq(orderFiles.id, f.id));
  Object.assign(f, { r2Key: key, uploadId, status: "uploading", sourceId: null });
  return uploadId;
}

/**
 * An object may be deleted only when nothing else points at it: no uploads
 * row, and no other order's file (a reuse).
 */
async function onlyThisFileHolds(deps: OrderDeps, key: string, fileId: string): Promise<boolean> {
  const [up] = await deps.db.select({ n: count() }).from(uploads).where(eq(uploads.r2Key, key));
  const [other] = await deps.db.select({ n: count() }).from(orderFiles).where(and(eq(orderFiles.r2Key, key), ne(orderFiles.id, fileId)));
  return (up?.n ?? 0) === 0 && (other?.n ?? 0) === 0;
}

/**
 * A file Rye removed and picked again, whose upload is safe and alive: it
 * goes back to complete (it was uploaded with this order) or reused, with
 * nothing sent again and no multipart opened. Null when the upload is gone.
 */
async function relink(deps: OrderDeps, order: Order, f: OrderFile): Promise<FileTicket | null> {
  if (!f.sourceId) return null;
  const [up] = await deps.db.select({ status: uploads.status, originRef: uploads.originRef }).from(uploads).where(eq(uploads.sourceId, f.sourceId));
  if (!up || up.status === "failed" || up.status === "killed") return null;
  const status = up.originRef === `web:${f.id}` ? ("complete" as const) : ("reused" as const);
  const now = nowOf(deps);
  if (f.role === "brief") {
    await deps.db.update(orderFiles).set({ status: "aborted", updatedAt: now }).where(and(eq(orderFiles.orderId, order.id), eq(orderFiles.role, "brief"), eq(orderFiles.status, "uploading")));
    await deps.db.update(orders).set({ briefSourceId: f.sourceId, updatedAt: now }).where(eq(orders.id, order.id));
  }
  await deps.db.update(orderFiles).set({ status, updatedAt: now }).where(eq(orderFiles.id, f.id));
  return { fileId: f.id, role: f.role, status, key: f.r2Key, sourceId: f.sourceId };
}

async function nextN(conn: Conn, orderId: string, role: OrderFileRole): Promise<number> {
  const [row] = await conn
    .select({ n: max(orderFiles.n) })
    .from(orderFiles)
    .where(and(eq(orderFiles.orderId, orderId), eq(orderFiles.role, role)));
  return (row?.n ?? 0) + 1;
}

/** A complete or reused file with this fingerprint whose upload is still alive: the one to link to. */
async function reusable(db: Db, fingerprint: string): Promise<OrderFile | null> {
  const [row] = await db
    .select({ f: orderFiles })
    .from(orderFiles)
    .innerJoin(uploads, eq(uploads.sourceId, orderFiles.sourceId))
    .where(
      and(
        eq(orderFiles.fingerprint, fingerprint),
        eq(orderFiles.role, "source"),
        inArray(orderFiles.status, ["complete", "reused"]),
        notInArray(uploads.status, ["failed", "killed"]),
      ),
    )
    .orderBy(asc(orderFiles.createdAt))
    .limit(1);
  return row?.f ?? null;
}

/** An upload of this file left in a draft Rye never sent (a closed tab): this order takes it over. */
async function abandoned(db: Db, fingerprint: string, orderId: string): Promise<OrderFile | null> {
  const [row] = await db
    .select({ f: orderFiles })
    .from(orderFiles)
    .innerJoin(orders, eq(orders.id, orderFiles.orderId))
    .where(
      and(
        eq(orderFiles.fingerprint, fingerprint),
        eq(orderFiles.role, "source"),
        eq(orderFiles.status, "uploading"),
        eq(orders.status, "draft"),
        isNull(orders.sendRequestedAt),
        ne(orders.id, orderId),
      ),
    )
    .orderBy(desc(orderFiles.updatedAt))
    .limit(1);
  return row?.f ?? null;
}

/**
 * The page picked a file. In order: the same file in this order (a re-pick
 * after a closed tab: resume); the same file safe in the Studio (reuse:
 * linked, nothing uploads); the same file left uploading in an abandoned
 * draft (taken over, resumed); else a new multipart, or for the voice brief
 * one presigned PUT.
 */
export async function registerFile(deps: OrderDeps, orderId: string, input: NewFile): Promise<FileTicket> {
  const { role, mime, name } = checkFile(input);
  const order = await mustGetOrder(deps.db, orderId);
  mustBeDraft(order);
  const lane = parseLane(order.lane);
  const now = nowOf(deps);

  const [mine] = await deps.db.select().from(orderFiles).where(and(eq(orderFiles.orderId, orderId), eq(orderFiles.fingerprint, input.fingerprint)));
  if (mine) {
    if (mine.status === "aborted") {
      // Removed and picked again. Safe already: linked back, nothing sent. Otherwise a fresh key.
      const back = await relink(deps, order, mine);
      if (back) return back;
      if (mine.role === "source") {
        await atMostFiles(deps.db, orderId);
        await restart(deps, mine);
      } else {
        await deps.db.update(orderFiles).set({ status: "aborted", updatedAt: now }).where(and(eq(orderFiles.orderId, orderId), eq(orderFiles.role, "brief"), eq(orderFiles.status, "uploading")));
        const r2Key = await freshKey(deps, mine);
        await deps.db.update(orderFiles).set({ status: "uploading", r2Key, sourceId: null, updatedAt: now }).where(eq(orderFiles.id, mine.id));
        Object.assign(mine, { status: "uploading", r2Key, sourceId: null });
      }
    } else {
      await deps.db.update(orderFiles).set({ updatedAt: now }).where(eq(orderFiles.id, mine.id));
    }
    return ticketOf(deps, mine);
  }

  const base = { orderId, role, fingerprint: input.fingerprint, filename: name, mime, bytes: input.size, lastModified: Math.trunc(input.lastModified) };
  if (role === "source") {
    await atMostFiles(deps.db, orderId);
    const linked = await reusable(deps.db, input.fingerprint);
    if (linked) {
      const id = ulid(now.getTime());
      await insertFile(deps, { ...base, id, n: await nextN(deps.db, orderId, role), r2Key: linked.r2Key, uploadId: null, partSize: linked.partSize, status: "reused", sourceId: linked.sourceId, createdAt: now, updatedAt: now });
      return { fileId: id, role, status: "reused", key: linked.r2Key, sourceId: linked.sourceId };
    }
    const left = await abandoned(deps.db, input.fingerprint, orderId);
    if (left) {
      const n = await nextN(deps.db, orderId, role);
      await deps.db.update(orderFiles).set({ orderId, n, updatedAt: now }).where(and(eq(orderFiles.id, left.id), eq(orderFiles.status, "uploading")));
      return ticketOf(deps, { ...left, orderId, n });
    }
  }

  const id = ulid(now.getTime());
  const r2Key = rawKey(lane, orderId, id, name);
  // Only one voice brief at a time: a new recording replaces one still on its way.
  if (role === "brief") {
    await deps.db.update(orderFiles).set({ status: "aborted", updatedAt: now }).where(and(eq(orderFiles.orderId, orderId), eq(orderFiles.role, "brief"), eq(orderFiles.status, "uploading")));
  }
  const uploadId = role === "source" ? (await deps.multipart.create(r2Key, mime)).uploadId : null;
  const row = { ...base, id, n: await nextN(deps.db, orderId, role), r2Key, uploadId, partSize: role === "source" ? partSizeOf(deps) : input.size, status: "uploading" as const, sourceId: null, refusedReason: null, createdAt: now, updatedAt: now };
  const inserted = await insertFile(deps, row);
  if (!inserted) {
    // The page sent the same file twice at once; the other request made the row.
    if (uploadId) await deps.multipart.abort(r2Key, uploadId).catch(() => undefined);
    return registerFile(deps, orderId, input);
  }
  return ticketOf(deps, row);
}

/** Refuses a source past MAX_FILES_PER_ORDER (removed files don't count). */
async function atMostFiles(conn: Conn, orderId: string): Promise<void> {
  const [row] = await conn
    .select({ n: count() })
    .from(orderFiles)
    .where(and(eq(orderFiles.orderId, orderId), eq(orderFiles.role, "source"), ne(orderFiles.status, "aborted")));
  if ((row?.n ?? 0) >= MAX_FILES_PER_ORDER) {
    throw new OrderError(409, "too_many_files", `An order takes at most ${MAX_FILES_PER_ORDER} videos. Send this one and start another.`);
  }
}

async function insertFile(deps: OrderDeps, row: typeof orderFiles.$inferInsert): Promise<boolean> {
  try {
    await deps.db.insert(orderFiles).values(row);
    return true;
  } catch (err) {
    if (isDuplicateKey(err)) return false;
    throw err;
  }
}

/** A file still taking parts: uploading, in a draft. */
async function openFile(deps: OrderDeps, fileId: string): Promise<{ file: OrderFile; order: Order }> {
  const file = await mustGetFile(deps.db, fileId);
  if (file.status !== "uploading") throw new OrderError(409, "file_closed", `File ${fileId} is ${file.status}`);
  const order = await mustGetOrder(deps.db, file.orderId);
  mustBeDraft(order);
  return { file, order };
}

const partsIn = (f: Pick<OrderFile, "bytes" | "partSize">): number => Math.max(1, Math.ceil(f.bytes / f.partSize));

/** Presigned UploadPart URLs for these part numbers, 15 minutes each. Counts as activity on the file. */
export async function signParts(deps: OrderDeps, fileId: string, ns: readonly number[]): Promise<{ n: number; url: string }[]> {
  const { file } = await openFile(deps, fileId);
  if (file.role !== "source" || !file.uploadId) throw new OrderError(409, "not_multipart", "The voice brief has one PUT, not parts");
  if (!Array.isArray(ns) || ns.length === 0 || ns.length > MAX_PARTS_PER_SIGN) {
    throw new OrderError(400, "bad_parts", `Ask for 1 to ${MAX_PARTS_PER_SIGN} parts at a time`);
  }
  const last = partsIn(file);
  for (const n of ns) {
    if (!Number.isInteger(n) || n < 1 || n > last) throw new OrderError(400, "bad_parts", `This file has parts 1 to ${last}, not part ${String(n)}`);
  }
  await deps.db.update(orderFiles).set({ updatedAt: nowOf(deps) }).where(eq(orderFiles.id, fileId));
  const uploadId = file.uploadId;
  return Promise.all(
    [...new Set(ns)].map(async (n) => ({ n, url: await deps.multipart.signPart(file.r2Key, uploadId, n, SIGN_TTL_SECONDS, partBytes(file, n)) })),
  );
}

/**
 * The parts R2 has for the file, for a GET: it changes nothing. If R2 lost
 * the upload it answers upload_gone, and the page registers the file again
 * (a POST), which starts a fresh one.
 */
export async function finishedParts(deps: OrderDeps, fileId: string): Promise<Part[]> {
  const { file } = await openFile(deps, fileId);
  if (file.role !== "source" || !file.uploadId) return [];
  try {
    return await goodParts(deps, file);
  } catch (err) {
    if (!(err instanceof NoSuchUpload)) throw err;
    throw new OrderError(409, "upload_gone", "R2 lost this upload; pick the file again to start it over", { restart: true });
  }
}

/**
 * Checks R2's parts against the file: every part there, each but the last
 * exactly partSize, the last the rest. An empty or short part (Safari's empty
 * body) is refused before anything completes, naming the parts to send again.
 */
function checkParts(file: OrderFile, have: Part[]): Part[] {
  const total = partsIn(file);
  const byN = new Map(have.map((p) => [p.n, p]));
  const missing: number[] = [];
  const short: number[] = [];
  const parts: Part[] = [];
  for (let n = 1; n <= total; n++) {
    const p = byN.get(n);
    if (!p) {
      missing.push(n);
      continue;
    }
    if (p.size !== partBytes(file, n)) short.push(n);
    parts.push(p);
  }
  if (short.length) throw new OrderError(409, "short_part", `Parts ${short.join(", ")} came through short; send them again`, { parts: short });
  if (missing.length) throw new OrderError(409, "missing_parts", `Parts ${missing.join(", ")} haven't arrived`, { parts: missing });
  return parts;
}

export type Completed = { file: OrderFile; order: Order; submitted: boolean };

/**
 * The page says a file is all there. The server checks R2's own parts, then
 * completes, then checks the object's size; only then, in one transaction, the
 * uploads row (origin web, received) and the file complete. Twice is fine.
 */
export async function completeFile(deps: OrderDeps, fileId: string, browserParts: readonly { n: number; etag: string }[]): Promise<Completed> {
  const first = await mustGetFile(deps.db, fileId);
  if (first.status === "complete" || first.status === "refused") return { file: first, order: await mustGetOrder(deps.db, first.orderId), submitted: false };
  const { file, order } = await openFile(deps, fileId);

  if (file.role === "source") {
    const uploadId = file.uploadId ?? "";
    let have: Part[] | null;
    try {
      have = await deps.multipart.listParts(file.r2Key, uploadId);
    } catch (err) {
      if (!(err instanceof NoSuchUpload)) throw err;
      // A complete that raced this one may have finished it.
      const head = await deps.blobs.head(file.r2Key);
      if (head?.bytes !== file.bytes) {
        await restart(deps, file);
        throw new OrderError(409, "upload_gone", "R2 lost this upload; it starts over", { restart: true });
      }
      have = null;
    }
    if (have) {
      const parts = checkParts(file, have);
      const sent = new Map(browserParts.map((p) => [p.n, bareEtag(String(p.etag ?? ""))]));
      if (sent.size !== parts.length || parts.some((p) => sent.get(p.n) !== p.etag)) {
        throw new OrderError(409, "parts_mismatch", "The parts the page sent don't match what R2 has", { parts: parts.map((p) => ({ n: p.n, etag: p.etag })) });
      }
      try {
        await deps.multipart.complete(file.r2Key, uploadId, parts);
      } catch (err) {
        if (!(err instanceof NoSuchUpload)) throw err;
      }
    }
  }

  const head = await deps.blobs.head(file.r2Key);
  if (!head) throw new OrderError(409, "not_uploaded", `${file.filename} isn't in R2 yet`);
  if (head.bytes !== file.bytes) {
    const bad = file.r2Key;
    // The broken object goes only if nothing else points at it; the file starts over at a fresh key either way.
    if (await onlyThisFileHolds(deps, bad, file.id)) await deps.blobs.delete(bad);
    if (file.role === "source") await restart(deps, file);
    else {
      const r2Key = await freshKey(deps, file);
      await deps.db.update(orderFiles).set({ r2Key, updatedAt: nowOf(deps) }).where(eq(orderFiles.id, file.id));
    }
    console.error(`Drop: ${bad} is ${head.bytes} bytes, the file is ${file.bytes}: size mismatch, sent again`);
    throw new OrderError(409, "size_mismatch", `${file.filename} arrived as ${head.bytes} of ${file.bytes} bytes; it uploads again`, { restart: true });
  }

  // M12: one probe per file, here, over a presigned link (streamed by ffprobe, never downloaded).
  // A file that isn't readable video or audio is refused alone; the rest of the order goes on.
  if (file.role === "source" && deps.probe) {
    const verdict = await deps.probe(await deps.blobs.presignGet(file.r2Key, PROBE_LINK_SECONDS)).catch(
      (err: unknown): UploadProbe => ({ verdict: "unknown", reason: err instanceof Error ? err.name : "the probe failed" }),
    );
    if (verdict.verdict === "unreadable") {
      await deps.db
        .update(orderFiles)
        .set({ status: "refused", refusedReason: verdict.reason, uploadId: null, updatedAt: nowOf(deps) })
        .where(and(eq(orderFiles.id, fileId), eq(orderFiles.status, "uploading")));
      console.warn(`Drop: ${file.id} (${file.filename}) refused: ${verdict.reason}`);
      const submitted = await trySubmit(deps, order.id);
      return { file: await mustGetFile(deps.db, fileId), order: await mustGetOrder(deps.db, order.id), submitted };
    }
    if (verdict.verdict === "unknown") console.warn(`Drop: ${file.id} wasn't probed (${verdict.reason}); normalize checks it.`);
  }

  const now = nowOf(deps);
  const sourceId = await deps.db.transaction(async (tx) => {
    const [row] = await tx.select().from(orderFiles).where(eq(orderFiles.id, fileId)).for("update");
    if (!row || row.status !== "uploading") return row?.sourceId ?? null;
    const id = newSourceId();
    await tx.insert(uploads).values({
      sourceId: id,
      origin: "web",
      originRef: `web:${fileId}`,
      contentHash: null,
      kind: "media",
      r2Key: file.r2Key,
      filename: file.filename,
      mime: file.mime,
      bytes: file.bytes,
      note: null,
      lane: order.lane,
      series: null,
      status: initialUploadStatus("media", "web"),
      rush: order.rush,
      orderId: order.id,
      createdAt: now,
      updatedAt: now,
    });
    await tx.update(orderFiles).set({ status: "complete", sourceId: id, uploadId: null, updatedAt: now }).where(eq(orderFiles.id, fileId));
    if (file.role === "brief") await tx.update(orders).set({ briefSourceId: id, updatedAt: now }).where(eq(orders.id, order.id));
    return id;
  });
  const submitted = await trySubmit(deps, order.id);
  return { file: { ...(await mustGetFile(deps.db, fileId)), sourceId }, order: await mustGetOrder(deps.db, order.id), submitted };
}

/** Rye dropped the file from the order: its multipart is aborted. */
export async function abortFile(deps: OrderDeps, fileId: string): Promise<Completed> {
  const file = await mustGetFile(deps.db, fileId);
  const order = await mustGetOrder(deps.db, file.orderId);
  mustBeDraft(order);
  if (file.status === "uploading" && file.uploadId) await deps.multipart.abort(file.r2Key, file.uploadId).catch(ignoreGone);
  await deps.db.update(orderFiles).set({ status: "aborted", updatedAt: nowOf(deps) }).where(eq(orderFiles.id, fileId));
  if (file.role === "brief" && file.sourceId && order.briefSourceId === file.sourceId) {
    await deps.db.update(orders).set({ briefSourceId: null }).where(eq(orders.id, order.id));
  }
  const submitted = await trySubmit(deps, order.id);
  return { file: await mustGetFile(deps.db, fileId), order: await mustGetOrder(deps.db, order.id), submitted };
}

const ignoreGone = (err: unknown): void => {
  if (!(err instanceof NoSuchUpload)) throw err;
};

export type Waiting = { files: number; brief: boolean };
export type SendResult = { order: Order; submitted: boolean; waitingFor: Waiting };

async function waitingFor(conn: Conn, order: Order): Promise<Waiting & { sources: number }> {
  const files = await filesOf(conn, order.id);
  // M12: a refused file holds nothing up and isn't a source.
  const live = files.filter((f) => f.status !== "aborted" && f.status !== "refused");
  const sources = live.filter((f) => f.role === "source");
  const uploading = live.filter((f) => f.status === "uploading");
  const brief = Boolean(order.briefText?.trim()) || order.briefSourceId !== null;
  return { files: uploading.length, brief: !brief, sources: sources.length };
}

async function sendResult(deps: OrderDeps, orderId: string, submitted: boolean): Promise<SendResult> {
  const order = await mustGetOrder(deps.db, orderId);
  const w = await waitingFor(deps.db, order);
  return { order, submitted, waitingFor: { files: w.files, brief: w.brief } };
}

/** The text brief. Empty clears it. */
export async function setBriefText(deps: OrderDeps, orderId: string, text: string): Promise<SendResult> {
  if (typeof text !== "string") throw new OrderError(400, "bad_brief", "The brief must be text");
  const brief = text.trim();
  if (brief.length > MAX_BRIEF_CHARS) throw new OrderError(413, "too_long", `The brief is over ${MAX_BRIEF_CHARS} characters`);
  const order = await mustGetOrder(deps.db, orderId);
  mustBeDraft(order);
  await deps.db.update(orders).set({ briefText: brief || null, updatedAt: nowOf(deps) }).where(eq(orders.id, orderId));
  return sendResult(deps, orderId, await trySubmit(deps, orderId));
}

/** Send: the order goes to the Studio as soon as every file is safe and a brief exists. */
export async function requestSend(deps: OrderDeps, orderId: string): Promise<SendResult> {
  const order = await mustGetOrder(deps.db, orderId);
  mustBeDraft(order);
  const now = nowOf(deps);
  await deps.db.update(orders).set({ sendRequestedAt: now, updatedAt: now }).where(and(eq(orders.id, orderId), isNull(orders.sendRequestedAt)));
  return sendResult(deps, orderId, await trySubmit(deps, orderId));
}

/**
 * draft -> submitted, once: Send asked, at least one source, no file still
 * uploading, and a brief. Whichever event comes last calls this and wins; the
 * order row's lock makes the others see it already moved. Then the note and
 * the Telegram line, outside the transaction.
 */
export async function trySubmit(deps: OrderDeps, orderId: string): Promise<boolean> {
  const moved = await deps.db.transaction(async (tx) => {
    const [order] = await tx.select().from(orders).where(eq(orders.id, orderId)).for("update");
    if (!order || order.status !== "draft" || !order.sendRequestedAt) return false;
    const w = await waitingFor(tx, order);
    if (w.sources === 0 || w.files > 0 || w.brief) return false;
    return moveOrder(tx, orderId, "submitted", { submittedAt: nowOf(deps) });
  });
  if (!moved) return false;
  await recordBriefFeedback(deps, orderId).catch((err: unknown) => console.error(`Order ${orderId}: the brief's note wasn't saved:`, err));
  await ackSubmitted(deps, orderId).catch((err: unknown) => console.error(`Order ${orderId}: the Telegram ack failed:`, err));
  return true;
}

/** The voice brief's words, or null until its transcript exists. */
async function voiceBriefText(deps: OrderDeps, sourceId: string): Promise<string | null> {
  const [row] = await deps.db.select({ r2Key: transcripts.r2Key }).from(transcripts).where(eq(transcripts.sourceId, sourceId));
  if (!row) return null;
  const t = Transcript.parse(await getJson(deps.blobs, row.r2Key));
  return t.utterances
    .map((u) => u.text.trim())
    .filter(Boolean)
    .join(" ");
}

const oneLine = (s: string): string => s.replace(/\s+/g, " ").trim();

/** QA M12: app_state key for the ack's text, so the progress lines (app/order-progress.ts) can edit it in place. */
export const ackTextKey = (orderId: string) => `order-ack:${orderId}`;

/** "6 videos, 14.2 GB, brief: '...'": the order in one line. */
async function ackSubmitted(deps: OrderDeps, orderId: string): Promise<void> {
  const order = await mustGetOrder(deps.db, orderId);
  const sources = (await filesOf(deps.db, orderId)).filter((f) => f.role === "source" && (f.status === "complete" || f.status === "reused"));
  const gb = (sources.reduce((n, f) => n + f.bytes, 0) / 1e9).toFixed(1);
  const text = oneLine(order.briefText ?? "");
  const quoted = text ? `'${text.length > ACK_BRIEF_CHARS ? `${text.slice(0, ACK_BRIEF_CHARS)}...` : text}'` : "voice note";
  const videos = `${sources.length} video${sources.length === 1 ? "" : "s"}`;
  // M12: a refused file is named, with why, so Rye knows what's left out.
  const refused = (await filesOf(deps.db, orderId)).filter((f) => f.status === "refused");
  const left = refused.map((f) => `\nLeft out: ${f.filename} (${f.refusedReason ?? "not readable video or audio"}).`).join("");
  const ack = `Order ${order.seq}: ${videos}, ${gb} GB, brief: ${quoted}. Planning now.${left}`;
  const id = await deps.messenger.send(ack);
  await deps.db.update(orders).set({ tgAckMessageId: id }).where(eq(orders.id, orderId));
  await setState(deps.db, ackTextKey(orderId), ack);
}

/**
 * The brief as one taste note for the order (stage order, target order:<id>),
 * so a standing preference in it can become a lesson. With a voice brief it
 * waits for the transcript. Once per order; true if it wrote the note now.
 */
export async function recordBriefFeedback(deps: OrderDeps, orderId: string): Promise<boolean> {
  const target = targetRef("order", orderId);
  const order = await mustGetOrder(deps.db, orderId);
  if (order.status === "draft" || order.status === "killed") return false;
  const voice = order.briefSourceId ? await voiceBriefText(deps, order.briefSourceId) : "";
  if (voice === null) return false;
  const typed = order.briefText?.trim() ?? "";
  const text = [typed, voice ? `Voice brief: ${voice}` : ""].filter(Boolean).join("\n\n");
  if (!text) return false;
  return deps.db.transaction(async (tx) => {
    await tx.select({ id: orders.id }).from(orders).where(eq(orders.id, orderId)).for("update");
    const [{ n }] = await tx.select({ n: count() }).from(feedbackEvents).where(and(eq(feedbackEvents.target, target), eq(feedbackEvents.stage, "order")));
    if (n > 0) return false;
    await recordFeedback(tx, { lane: parseLane(order.lane), text, via: "web", stage: "order", target, kind: "taste" }, nowOf(deps));
    return true;
  });
}

/** Cancels a draft: open multiparts aborted, the order killed. A sent order can't be cancelled here. */
export async function cancelDraft(deps: OrderDeps, orderId: string): Promise<void> {
  const order = await mustGetOrder(deps.db, orderId);
  mustBeDraft(order);
  await abortOpenFiles(deps, orderId);
  if (!(await killOrder(deps.db, orderId))) throw new OrderError(409, "order_closed", `Order ${order.seq} moved on`);
}

/** Aborts the order's uploading files. Their last activity time stays, so the sweep's idle clock isn't reset. */
async function abortOpenFiles(deps: OrderDeps, orderId: string, only?: (f: OrderFile) => boolean): Promise<number> {
  const open = await deps.db.select().from(orderFiles).where(and(eq(orderFiles.orderId, orderId), eq(orderFiles.status, "uploading")));
  let n = 0;
  for (const f of open.filter((x) => !only || only(x))) {
    if (f.uploadId) await deps.multipart.abort(f.r2Key, f.uploadId).catch(ignoreGone);
    await deps.db.update(orderFiles).set({ status: "aborted", updatedAt: f.updatedAt }).where(eq(orderFiles.id, f.id));
    n++;
  }
  return n;
}

export type SweepResult = { aborted: number; killed: number[]; briefNotes: number };

/**
 * Exactly what the sweep did to week-old drafts: which orders, how many
 * unfinished uploads it stopped (R2 drops their parts), and how many finished
 * videos it left alone (they stay in R2 and are transcribed as usual).
 */
export function sweepLine(seqs: readonly number[], stopped: number, finished: number): string {
  const many = seqs.length > 1;
  const list = many ? `${seqs.slice(0, -1).join(", ")} and ${seqs.at(-1)}` : String(seqs[0]);
  const did = stopped
    ? `Stopped ${stopped} unfinished upload${stopped === 1 ? "; its parts are" : "s; their parts are"} deleted.`
    : "No uploads were running.";
  const kept = finished ? ` ${finished} finished video${finished === 1 ? "" : "s"} stay${finished === 1 ? "s" : ""} in the Studio.` : "";
  return `Dropped unsent order${many ? "s" : ""} ${list}: nothing done on ${many ? "them" : "it"} for a week. ${did}${kept}`;
}

/**
 * The hourly sweep (job multipart_sweep): multiparts idle for 2 days are
 * aborted; drafts with nothing done on them or their files for 7 days are
 * killed and Rye is told once; brief notes still owed (a voice brief whose
 * transcript has landed) are written.
 */
export async function sweepOrders(deps: OrderDeps): Promise<SweepResult> {
  const now = nowOf(deps);
  const staleBefore = new Date(now.getTime() - MULTIPART_IDLE_MS);
  const stale = await deps.db
    .select({ orderId: orderFiles.orderId })
    .from(orderFiles)
    .where(and(eq(orderFiles.status, "uploading"), lt(orderFiles.updatedAt, staleBefore)))
    .groupBy(orderFiles.orderId);
  let aborted = 0;
  for (const { orderId } of stale) {
    aborted += await abortOpenFiles(deps, orderId, (f) => f.updatedAt.getTime() < staleBefore.getTime());
    // Send may have been waiting on a file that will never arrive.
    await trySubmit(deps, orderId);
  }

  const idleBefore = new Date(now.getTime() - DRAFT_IDLE_MS);
  const busy = deps.db.select({ id: orderFiles.orderId }).from(orderFiles).where(gte(orderFiles.updatedAt, idleBefore));
  const idle = await deps.db
    .select()
    .from(orders)
    .where(and(eq(orders.status, "draft"), lt(orders.updatedAt, idleBefore), notInArray(orders.id, busy)))
    .orderBy(asc(orders.seq));
  const killed: number[] = [];
  let stopped = 0;
  let finished = 0;
  for (const order of idle) {
    const n = await abortOpenFiles(deps, order.id);
    if (!(await killOrder(deps.db, order.id))) continue;
    killed.push(order.seq);
    stopped += n;
    finished += (await filesOf(deps.db, order.id)).filter((f) => f.role === "source" && f.status === "complete").length;
  }
  if (killed.length) await deps.messenger.send(sweepLine(killed, stopped, finished));

  let briefNotes = 0;
  const owed = await deps.db
    .select({ id: orders.id })
    .from(orders)
    .where(
      and(
        notInArray(orders.status, ["draft", "killed"]),
        isNotNull(orders.briefSourceId),
        gte(orders.submittedAt, new Date(now.getTime() - BRIEF_NOTE_WINDOW_MS)),
        sql`not exists (select 1 from ${feedbackEvents} where ${feedbackEvents.target} = concat('order:', ${orders.id}) and ${feedbackEvents.stage} = 'order')`,
      ),
    );
  for (const { id } of owed) if (await recordBriefFeedback(deps, id)) briefNotes++;
  return { aborted, killed, briefNotes };
}

/** What the page shows of an order. */
export type OrderView = {
  id: string;
  seq: number;
  lane: string;
  status: Order["status"];
  toggles: OrderToggles;
  briefText: string | null;
  voiceBrief: boolean;
  sendRequested: boolean;
  files: { id: string; n: number; role: OrderFileRole; name: string; bytes: number; status: OrderFileStatus; fingerprint: string; refusedReason?: string }[];
};

export async function orderView(conn: Conn, orderId: string): Promise<OrderView> {
  const order = await mustGetOrder(conn, orderId);
  const files = (await filesOf(conn, orderId)).filter((f) => f.status !== "aborted");
  return {
    id: order.id,
    seq: order.seq,
    lane: order.lane,
    status: order.status,
    toggles: order.toggles,
    briefText: order.briefText,
    voiceBrief: order.briefSourceId !== null || files.some((f) => f.role === "brief"),
    sendRequested: order.sendRequestedAt !== null,
    files: files.map((f) => ({
      id: f.id,
      n: f.n,
      role: f.role,
      name: f.filename,
      bytes: f.bytes,
      status: f.status,
      fingerprint: f.fingerprint,
      ...(f.status === "refused" ? { refusedReason: f.refusedReason ?? "it isn't readable video or audio" } : {}),
    })),
  };
}
