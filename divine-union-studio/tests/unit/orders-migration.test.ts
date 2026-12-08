// M1 1.1, migration 0011_orders on a database from before it: uploads keep
// their rows and origins and gain order_id; the three new tables take rows;
// the order statuses move only the ways shared/status.ts allows.
import { eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/mysql2/migrator";
import mysql from "mysql2/promise";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, expect, inject, test } from "vitest";
import { makeDb, migrateDb, type Db } from "../../shared/db/client.ts";
import { orderFiles, orders, uploads, webLogins } from "../../shared/db/schema.ts";
import { PART_SIZE, extOf, filesOf, getOrder, isFingerprint, rawKey, sourcesOf } from "../../shared/orders.ts";
import { IllegalTransition, ORDER_FROM, ORDER_STATUSES, failOrder, killOrder, moveOrder, transitionOrder } from "../../shared/status.ts";

const DRIZZLE = fileURLToPath(new URL("../../drizzle/", import.meta.url));
const name = `t_orders_${process.pid}_${Date.now()}`;
let db: Db;
let pool: mysql.Pool;
let before: string;

async function admin(query: string): Promise<void> {
  const conn = await mysql.createConnection({ host: "127.0.0.1", port: inject("mysqlPort"), user: inject("mysqlUser") });
  try {
    await conn.query(query);
  } finally {
    await conn.end();
  }
}

/** The migrations folder as it stood before 0011_orders. */
async function migrationsBeforeOrders(): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), "drizzle-before-orders-"));
  await mkdir(path.join(dir, "meta"));
  const journal = JSON.parse(await readFile(path.join(DRIZZLE, "meta", "_journal.json"), "utf8")) as { entries: { tag: string }[] };
  const at = journal.entries.findIndex((e) => e.tag.endsWith("_orders"));
  const entries = journal.entries.slice(0, at);
  for (const e of entries) await copyFile(path.join(DRIZZLE, `${e.tag}.sql`), path.join(dir, `${e.tag}.sql`));
  await writeFile(path.join(dir, "meta", "_journal.json"), JSON.stringify({ ...journal, entries }));
  return dir;
}

const NOW = new Date("2026-11-17T18:00:00.000Z");
const TOGGLES = { shorts: true, longform: false, rush: false };

beforeAll(async () => {
  await admin(`CREATE DATABASE \`${name}\``);
  ({ db, pool } = makeDb(`mysql://${inject("mysqlUser")}@127.0.0.1:${inject("mysqlPort")}/${name}`));
  before = await migrationsBeforeOrders();
  await migrate(db, { migrationsFolder: before });
  await db.execute(
    sql`INSERT INTO uploads (source_id, origin, origin_ref, kind, r2_key, mime, status, created_at, updated_at) VALUES ('01J8X00000000000000000TG01', 'telegram', 'file-1', 'media', 'inbox/a/clip.mp4', 'video/mp4', 'cut', NOW(3), NOW(3))`,
  );
  await migrateDb(db);
});

afterAll(async () => {
  await pool.end();
  await admin(`DROP DATABASE \`${name}\``);
  await rm(before, { recursive: true, force: true });
});

test("uploads from before keep their origin and have no order", async () => {
  const [row] = await db.select().from(uploads);
  expect([row?.origin, row?.orderId, row?.status]).toEqual(["telegram", null, "cut"]);
});

test("an upload can come from the web with an order", async () => {
  await db.insert(uploads).values({
    sourceId: "01J8X00000000000000000WEB1",
    origin: "web",
    originRef: "web:01J8X0000000000000000FILE",
    kind: "media",
    r2Key: "raw/regen-civics/01J8X000000000000000ORDER1/01J8X0000000000000000FILE.mov",
    mime: "video/quicktime",
    status: "received",
    orderId: "01J8X000000000000000ORDER1",
  });
  const [row] = await db.select().from(uploads).where(eq(uploads.orderId, "01J8X000000000000000ORDER1"));
  expect([row?.origin, row?.contentHash]).toEqual(["web", null]);
});

test("orders, order_files and web_logins take rows; an order's files read back in pick order", async () => {
  const orderId = "01J8X000000000000000ORDER2";
  await db.insert(orders).values({ id: orderId, lane: "regen-civics", status: "draft", toggles: TOGGLES, createdBy: "rye" });
  const file = (n: number, status: "complete" | "reused" | "uploading" | "aborted", sourceId: string | null) => ({
    id: `01J8X0000000000000000FIL${n}`.slice(0, 26),
    orderId,
    role: "source" as const,
    n,
    fingerprint: String(n).repeat(64),
    filename: `IMG_000${n}.MOV`,
    mime: "video/quicktime",
    bytes: 1000 * n,
    lastModified: 1_700_000_000_000,
    r2Key: rawKey("regen-civics", orderId, `F${n}`, `IMG_000${n}.MOV`),
    uploadId: status === "uploading" ? "up-1" : null,
    partSize: PART_SIZE,
    status,
    sourceId,
  });
  await db.insert(orderFiles).values([file(2, "reused", "SRC2"), file(1, "complete", "SRC1"), file(3, "uploading", null), file(4, "aborted", null)]);
  await db.insert(webLogins).values({ jti: "01J8X00000000000000000JTI1", next: "/drop", expiresAt: NOW });

  const order = await getOrder(db, orderId);
  expect(order?.seq).toBeGreaterThan(0);
  expect(order?.toggles).toEqual(TOGGLES);
  expect([order?.planVersion, order?.rush, order?.sendRequestedAt]).toEqual([0, false, null]);
  expect((await filesOf(db, orderId)).map((f) => f.n)).toEqual([1, 2, 3, 4]);
  expect(await sourcesOf(db, orderId)).toEqual(["SRC1", "SRC2"]);
  // One row per fingerprint in an order.
  await expect(db.insert(orderFiles).values({ ...file(1, "uploading", null), id: "01J8X00000000000000000DUP1" })).rejects.toThrow();
});

test("order statuses move only the ways ORDER_FROM allows", async () => {
  const orderId = "01J8X000000000000000ORDER3";
  await db.insert(orders).values({ id: orderId, lane: "divine-union", status: "draft", toggles: TOGGLES, createdBy: "rye" });
  expect(ORDER_STATUSES).toEqual(["draft", "submitted", "understanding", "planning", "plan_review", "producing", "in_review", "done", "killed", "failed"]);
  expect(Object.keys(ORDER_FROM).sort()).toEqual([...ORDER_STATUSES].sort());
  expect(await moveOrder(db, orderId, "planning")).toBe(false);
  await expect(transitionOrder(db, orderId, "producing")).rejects.toThrow(IllegalTransition);
  await transitionOrder(db, orderId, "submitted", { submittedAt: NOW });
  expect((await getOrder(db, orderId))?.submittedAt).toEqual(NOW);
  // Submitted twice: the second is refused, so two events can race to submit.
  expect(await moveOrder(db, orderId, "submitted")).toBe(false);
  expect(await moveOrder(db, orderId, "draft")).toBe(false);
  await transitionOrder(db, orderId, "understanding");
  expect(await failOrder(db, orderId, "transcribe", "Deepgram said no")).toBe(true);
  expect(await getOrder(db, orderId)).toMatchObject({ status: "failed", failedStage: "transcribe", lastError: "Deepgram said no" });
  await transitionOrder(db, orderId, "understanding");
  expect(await getOrder(db, orderId)).toMatchObject({ status: "understanding", failedStage: null, lastError: null });
  for (const to of ["planning", "plan_review", "planning", "plan_review", "producing", "in_review", "producing", "in_review", "done"] as const) {
    await transitionOrder(db, orderId, to);
  }
  expect(await killOrder(db, orderId)).toBe(false);
  expect(await failOrder(db, orderId, "x", "y")).toBe(false);
});

test("keys and fingerprints", () => {
  expect(rawKey("regen-civics", "O1", "F1", "IMG_0001.MOV")).toBe("raw/regen-civics/O1/F1.mov");
  expect(extOf("no extension")).toBe("bin");
  expect(extOf("evil.m o v")).toBe("bin");
  expect(extOf("clip.mp4 ")).toBe("mp4");
  expect(isFingerprint("a".repeat(64))).toBe(true);
  expect(isFingerprint("A".repeat(64))).toBe(false);
  expect(isFingerprint("a".repeat(63))).toBe(false);
});
