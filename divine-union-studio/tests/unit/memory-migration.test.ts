// The memory migration on a database from before it: notes the 0.4 door
// stored unsorted (kind null) become 'unsorted', sorted ones keep their kind,
// and the stage_metrics view reads the gates already there.
import { asc, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/mysql2/migrator";
import mysql from "mysql2/promise";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, expect, inject, test } from "vitest";
import { makeDb, migrateDb, type Db } from "../../shared/db/client.ts";
import { feedbackEvents, stageMetrics } from "../../shared/db/schema.ts";

const DRIZZLE = fileURLToPath(new URL("../../drizzle/", import.meta.url));
const name = `t_memory_${process.pid}_${Date.now()}`;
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

/** The migrations folder as it stood before the memory migration. */
async function migrationsBeforeMemory(): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), "drizzle-before-memory-"));
  await mkdir(path.join(dir, "meta"));
  const journal = JSON.parse(await readFile(path.join(DRIZZLE, "meta", "_journal.json"), "utf8")) as { entries: { tag: string }[] };
  const at = journal.entries.findIndex((e) => e.tag.endsWith("_memory"));
  const entries = journal.entries.slice(0, at);
  for (const e of entries) await copyFile(path.join(DRIZZLE, `${e.tag}.sql`), path.join(dir, `${e.tag}.sql`));
  await writeFile(path.join(dir, "meta", "_journal.json"), JSON.stringify({ ...journal, entries }));
  return dir;
}

beforeAll(async () => {
  await admin(`CREATE DATABASE \`${name}\``);
  ({ db, pool } = makeDb(`mysql://${inject("mysqlUser")}@127.0.0.1:${inject("mysqlPort")}/${name}`));
  before = await migrationsBeforeMemory();
  await migrate(db, { migrationsFolder: before });
  const now = sql`NOW(3)`;
  await db.execute(
    sql`INSERT INTO feedback_events (lane, kind, text, \`by\`, via, created_at) VALUES ('regen-civics', NULL, 'captions feel cheap', 'rye', 'telegram', ${now}), ('divine-union', 'process', 'too many cards', 'rye', 'telegram', ${now})`,
  );
  await db.execute(
    sql`INSERT INTO gates (id, lane_id, kind, subject_ref, status, version, opened_at, decided_at) VALUES ('01J8X0000000000000000GATE1', 'regen-civics', 'clip_review', 'clip-1', 'approved', 1, '2026-11-17 10:00:00.000', '2026-11-17 10:05:00.000')`,
  );
  await migrateDb(db);
});

afterAll(async () => {
  await pool.end();
  await admin(`DROP DATABASE \`${name}\``);
  await rm(before, { recursive: true, force: true });
});

test("notes stored before the sorter become unsorted; sorted ones keep their kind", async () => {
  const rows = await db.select().from(feedbackEvents).orderBy(asc(feedbackEvents.id));
  expect(rows.map((r) => [r.lane, r.kind, r.confirmPending, r.reviewId, r.foldedAt])).toEqual([
    ["regen-civics", "unsorted", false, null, null],
    ["divine-union", "process", false, null, null],
  ]);
});

test("the stage_metrics view reads the gates already decided", async () => {
  const rows = await db.select().from(stageMetrics);
  expect(rows.map((r) => [r.lane, r.stage, r.subject, r.status, Number(r.firstPass), Number(r.decisionSec)])).toEqual([
    ["regen-civics", "clip_review", "clip-1", "approved", 1, 300],
  ]);
});
