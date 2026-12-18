// M1 1.2, migration 0012_order_plan on a database from before it: lessons and
// gates keep their rows, gain the new stages, kind and column; pieces and
// order_plans take rows; piece statuses move only the ways shared/status.ts allows.
import { eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/mysql2/migrator";
import mysql from "mysql2/promise";
import { copyFile, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, expect, inject, test } from "vitest";
import { makeDb, migrateDb, type Db } from "../../shared/db/client.ts";
import { gates, lessons, orderPlans, pieces } from "../../shared/db/schema.ts";
import { IllegalTransition, PIECE_FROM, PIECE_STATUSES, killPiecesOf, movePiece, setPieceStep, transitionPiece } from "../../shared/status.ts";

const DRIZZLE = fileURLToPath(new URL("../../drizzle/", import.meta.url));
const name = `t_plan_${process.pid}_${Date.now()}`;
let db: Db;
let pool: mysql.Pool;

async function admin(query: string): Promise<void> {
  const conn = await mysql.createConnection({ host: "127.0.0.1", port: inject("mysqlPort"), user: inject("mysqlUser") });
  try {
    await conn.query(query);
  } finally {
    await conn.end();
  }
}

/** The migrations folder as it stood before 0012_order_plan. */
async function migrationsBefore(): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), "drizzle-before-plan-"));
  await mkdir(path.join(dir, "meta"));
  const journal = JSON.parse(await readFile(path.join(DRIZZLE, "meta", "_journal.json"), "utf8")) as { entries: { tag: string }[] };
  const at = journal.entries.findIndex((e) => e.tag.endsWith("_order_plan"));
  expect(at).toBeGreaterThan(0);
  const entries = journal.entries.slice(0, at);
  for (const e of entries) await copyFile(path.join(DRIZZLE, `${e.tag}.sql`), path.join(dir, `${e.tag}.sql`));
  await writeFile(path.join(dir, "meta", "_journal.json"), JSON.stringify({ ...journal, entries }));
  return dir;
}

beforeAll(async () => {
  await admin(`CREATE DATABASE \`${name}\``);
  ({ db, pool } = makeDb(`mysql://${inject("mysqlUser")}@127.0.0.1:${inject("mysqlPort")}/${name}`));
  await migrate(db, { migrationsFolder: await migrationsBefore() });
  await db.execute(
    sql`INSERT INTO lessons (text, lane, scope, stage, source, evidence, created_at, updated_at) VALUES ('End one beat after the laugh.', 'divine-union', 'edit', 'edit', 'rye', '[]', NOW(3), NOW(3))`,
  );
  await db.execute(
    sql`INSERT INTO gates (id, lane_id, kind, subject_ref, status, version, opened_at) VALUES ('01J8X0000000000000000GATE1', 'divine-union', 'clip_review', 'x-c01', 'open', 0, NOW(3))`,
  );
  await migrateDb(db);
});

afterAll(async () => {
  await pool.end();
  await admin(`DROP DATABASE \`${name}\``);
});

test("old lessons and gates keep their rows; the new stages, gate kind and choice column work", async () => {
  const [old] = await db.select().from(lessons);
  expect(old).toMatchObject({ stage: "edit", text: "End one beat after the laugh." });
  for (const stage of ["order", "enhance", "critic"] as const) {
    await db.insert(lessons).values({ text: `a ${stage} lesson`, lane: "regen-civics", scope: "general", stage, source: "learned", evidence: [] });
  }
  expect((await db.select({ stage: lessons.stage }).from(lessons)).map((r) => r.stage)).toEqual(["edit", "order", "enhance", "critic"]);

  const [gate] = await db.select().from(gates);
  expect(gate).toMatchObject({ kind: "clip_review", choice: null });
  await db.insert(gates).values({ id: "01J8X0000000000000000GATE2", laneId: "regen-civics", kind: "piece_review", subjectRef: "o-p01", choice: { hook: "B" } });
  const [review] = await db.select().from(gates).where(eq(gates.kind, "piece_review"));
  expect(review?.choice).toEqual({ hook: "B" });
});

test("pieces and order plans take rows", async () => {
  await db.insert(orderPlans).values({ orderId: "01J8X000000000000000ORDER1", version: 1, r2Key: "orders/o/plans/v1.json", madeBy: "planner", estUsd: 8.4 });
  await db
    .insert(pieces)
    .values({ id: "01J8X000000000000000ORDER1-p02a", orderId: "01J8X000000000000000ORDER1", n: 2, lane: "regen-civics", series: "Amora", format: "short", status: "queued", spec: { intent: "x" }, planVersion: 1, estUsd: 0.42 });
  const [plan] = await db.select().from(orderPlans);
  expect(plan).toMatchObject({ version: 1, madeBy: "planner", estUsd: 8.4, editPromptMessageId: null });
  const [piece] = await db.select().from(pieces);
  expect(piece).toMatchObject({ status: "queued", step: null, edlVersion: 0, redoCount: 0, estUsd: 0.42, series: "Amora" });
});

test("piece statuses move only the ways PIECE_FROM allows", async () => {
  const id = "01J8X000000000000000ORDER1-p02a";
  expect(PIECE_STATUSES).toEqual(["planned", "dropped", "queued", "making", "in_review", "redo", "approved", "killed", "failed"]);
  // A row is created, never moved into planned, dropped or queued.
  expect(PIECE_FROM.queued).toEqual([]);
  expect(await movePiece(db, id, "approved")).toBe(false);
  await transitionPiece(db, id, "making");
  await setPieceStep(db, id, "mine");
  await expect(transitionPiece(db, id, "redo")).rejects.toBeInstanceOf(IllegalTransition);
  expect(await movePiece(db, id, "failed", { failedStage: "direct", lastError: "boom" })).toBe(true);
  expect(await movePiece(db, id, "making")).toBe(true);
  const [back] = await db.select().from(pieces).where(eq(pieces.id, id));
  expect(back).toMatchObject({ status: "making", step: "mine", failedStage: null, lastError: null });
  expect(await killPiecesOf(db, "01J8X000000000000000ORDER1")).toBe(1);
  expect(await killPiecesOf(db, "01J8X000000000000000ORDER1")).toBe(0);
});
