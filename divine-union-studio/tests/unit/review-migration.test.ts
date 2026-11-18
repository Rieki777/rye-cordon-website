// M1 1.7, migration 0016_review on a database from before it: gates keep
// their rows and gain choice; the piece_review kind, pieces (1.2's table,
// carried until 1.2 merges) and review_notes take rows; pieces move only the
// ways shared/status.ts allows.
import { eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/mysql2/migrator";
import mysql from "mysql2/promise";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, expect, inject, test } from "vitest";
import { makeDb, migrateDb, type Db } from "../../shared/db/client.ts";
import { gates, pieces, reviewNotes } from "../../shared/db/schema.ts";
import { openGate } from "../../shared/gates.ts";
import { PIECE_FROM, movePiece, transitionPiece, IllegalTransition } from "../../shared/status.ts";

const DRIZZLE = fileURLToPath(new URL("../../drizzle/", import.meta.url));
const name = `t_review_${process.pid}_${Date.now()}`;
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

/** The migrations folder as it stood before 0016_review. */
async function migrationsBeforeReview(): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), "drizzle-before-review-"));
  await mkdir(path.join(dir, "meta"));
  const journal = JSON.parse(await readFile(path.join(DRIZZLE, "meta", "_journal.json"), "utf8")) as { entries: { tag: string }[] };
  const at = journal.entries.findIndex((e) => e.tag.endsWith("_review"));
  const entries = journal.entries.slice(0, at);
  for (const e of entries) await copyFile(path.join(DRIZZLE, `${e.tag}.sql`), path.join(dir, `${e.tag}.sql`));
  await writeFile(path.join(dir, "meta", "_journal.json"), JSON.stringify({ ...journal, entries }));
  return dir;
}

const piece = (id: string, status: "queued" | "making" = "making") => ({
  id,
  orderId: "01J8X000000000000000ORDER1",
  n: 1,
  lane: "regen-civics",
  series: null,
  format: "short" as const,
  status,
  spec: { length_sec: 45 },
  planVersion: 1,
});

beforeAll(async () => {
  await admin(`CREATE DATABASE \`${name}\``);
  ({ db, pool } = makeDb(`mysql://${inject("mysqlUser")}@127.0.0.1:${inject("mysqlPort")}/${name}`));
  before = await migrationsBeforeReview();
  await migrate(db, { migrationsFolder: before });
  await db.execute(
    sql`INSERT INTO gates (id, lane_id, kind, subject_ref, status, version, opened_at) VALUES ('01J8X0000000000000000GATE1', 'divine-union', 'clip_review', '01J8X00000000000000000TG01-c01', 'approved', 1, NOW(3))`,
  );
  await migrateDb(db);
});

afterAll(async () => {
  await pool.end();
  await admin(`DROP DATABASE \`${name}\``);
  await rm(before, { recursive: true, force: true });
});

test("gates from before keep their rows and have no choice or subject version", async () => {
  const [row] = await db.select().from(gates);
  expect([row?.kind, row?.status, row?.choice, row?.subjectVersion]).toEqual(["clip_review", "approved", null, null]);
});

test("a piece_review gate opens on a piece and can carry a choice", async () => {
  await db.insert(pieces).values(piece("01J8X000000000000000ORDER1-p01"));
  const gate = await openGate(db, { laneId: "regen-civics", kind: "piece_review", subjectRef: "01J8X000000000000000ORDER1-p01", subjectVersion: 1 });
  await db.update(gates).set({ choice: { hook: "h2", platforms: { tiktok: false } } }).where(eq(gates.id, gate.id));
  const [row] = await db.select().from(gates).where(eq(gates.id, gate.id));
  expect([row?.kind, row?.subjectVersion]).toEqual(["piece_review", 1]);
  expect(row?.choice).toEqual({ hook: "h2", platforms: { tiktok: false } });
});

test("review_notes take a frame note, a range with a box, and a voice note on the whole piece", async () => {
  await db.insert(reviewNotes).values([
    { pieceId: "p", renderId: "r1", edlVersion: 1, frameIn: 412, fps: 30, text: "too long", by: "rye", via: "web" },
    { pieceId: "p", renderId: "r1", edlVersion: 1, frameIn: 10, frameOut: 40, fps: 29.97, shape: { kind: "box", x: 0.1, y: 0.2, w: 0.3, h: 0.4 }, text: "crop this", by: "rye", via: "web", parentId: 1 },
    { pieceId: "p", edlVersion: 1, voiceKey: "notes/p/01J8X.m4a", by: "rye", via: "web" },
  ]);
  const rows = await db.select().from(reviewNotes).where(eq(reviewNotes.pieceId, "p"));
  expect(rows.map((r) => [r.frameIn, r.frameOut, r.fps, r.text, r.voiceKey])).toEqual([
    [412, null, 30, "too long", null],
    [10, 40, 29.97, "crop this", null],
    [null, null, null, null, "notes/p/01J8X.m4a"],
  ]);
  expect(rows[1]?.shape).toEqual({ kind: "box", x: 0.1, y: 0.2, w: 0.3, h: 0.4 });
  // A voice note is one row: its key can't be saved twice (many typed notes have none).
  await expect(db.insert(reviewNotes).values({ pieceId: "p", edlVersion: 1, voiceKey: "notes/p/01J8X.m4a", by: "rye", via: "web" })).rejects.toThrow();
});

test("pieces move only the ways shared/status.ts allows", async () => {
  await db.insert(pieces).values(piece("01J8X000000000000000ORDER1-p02"));
  const id = "01J8X000000000000000ORDER1-p02";
  expect(await movePiece(db, id, "approved")).toBe(false);
  expect(await movePiece(db, id, "in_review")).toBe(true);
  expect(await movePiece(db, id, "redo", { redoCount: 1, redoNote: "shorter" })).toBe(true);
  await expect(transitionPiece(db, id, "approved")).rejects.toThrow(IllegalTransition);
  expect(await movePiece(db, id, "making", { edlVersion: 2 })).toBe(true);
  const [row] = await db.select().from(pieces).where(eq(pieces.id, id));
  expect([row?.status, row?.redoCount, row?.edlVersion]).toEqual(["making", 1, 2]);
  // redo -> in_review: a revise that ended without a new version reopens review (1.7).
  expect(PIECE_FROM.in_review).toEqual(["making", "redo"]);
});
