// The gates migration on a database from before gates: every card out for
// review gets an open gate, and every clip waiting on a Redo a redo gate.
import { asc, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/mysql2/migrator";
import mysql from "mysql2/promise";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, expect, test } from "vitest";
import { inject } from "vitest";
import { makeDb, migrateDb, type Db } from "../../shared/db/client.ts";
import { feedback, gates } from "../../shared/db/schema.ts";

const DRIZZLE = fileURLToPath(new URL("../../drizzle/", import.meta.url));
const name = `t_gates_${process.pid}_${Date.now()}`;
const SOURCE = "01J8X00000000000000000GATE";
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

/** The migrations folder as it stood before the gates migration. */
async function migrationsBeforeGates(): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), "drizzle-before-gates-"));
  await mkdir(path.join(dir, "meta"));
  const journal = JSON.parse(await readFile(path.join(DRIZZLE, "meta", "_journal.json"), "utf8")) as { entries: { tag: string }[] };
  const gatesAt = journal.entries.findIndex((e) => e.tag.endsWith("_gates"));
  const entries = journal.entries.slice(0, gatesAt);
  for (const e of entries) await copyFile(path.join(DRIZZLE, `${e.tag}.sql`), path.join(dir, `${e.tag}.sql`));
  await writeFile(path.join(dir, "meta", "_journal.json"), JSON.stringify({ ...journal, entries }));
  return dir;
}

beforeAll(async () => {
  await admin(`CREATE DATABASE \`${name}\``);
  ({ db, pool } = makeDb(`mysql://${inject("mysqlUser")}@127.0.0.1:${inject("mysqlPort")}/${name}`));
  before = await migrationsBeforeGates();
  await migrate(db, { migrationsFolder: before });
  const now = sql`NOW(3)`;
  await db.execute(
    sql`INSERT INTO uploads (source_id, origin, origin_ref, kind, r2_key, mime, status, lane, created_at, updated_at) VALUES (${SOURCE}, 'telegram', 'r', 'media', 'k', 'video/mp4', 'cut', 'regen-civics', ${now}, ${now})`,
  );
  const clip = (n: number, suffix: string, state: string, card: number | null, note: string | null) =>
    db.execute(
      sql`INSERT INTO clips (clip_id, source_id, n, state, card_message_id, redo_note, created_at, updated_at) VALUES (${`${SOURCE}-${suffix}`}, ${SOURCE}, ${n}, ${state}, ${card}, ${note}, ${now}, ${now})`,
    );
  await clip(1, "c01", "in_review", 11, null);
  await clip(2, "c02", "redo", 12, "open on the price");
  await clip(3, "c03", "approved", 13, null);
  await clip(4, "c04", "drafted", null, null);
  await clip(0, "long", "in_review", 14, null);
  await db.execute(
    sql`INSERT INTO feedback (clip_id, source_id, verdict, clip, first_pass, created_at) VALUES (${`${SOURCE}-c03`}, ${SOURCE}, 'approve', '{}', true, ${now})`,
  );
  await migrateDb(db);
});

afterAll(async () => {
  await pool.end();
  await admin(`DROP DATABASE \`${name}\``);
  await rm(before, { recursive: true, force: true });
});

test("cards out for review get an open gate, and a clip waiting on a Redo gets a redo gate", async () => {
  const rows = await db.select().from(gates).orderBy(asc(gates.subjectRef));
  expect(rows.map((g) => [g.subjectRef.slice(-4), g.kind, g.status, g.laneId, g.version, g.tgMessageId, g.decisionNote, g.decidedVia])).toEqual([
    ["-c01", "clip_review", "open", "regen-civics", 0, 11, null, null],
    ["-c02", "clip_review", "redo", "regen-civics", 0, 12, "open on the price", "telegram"],
    ["long", "longform_review", "open", "regen-civics", 0, 14, null, null],
  ]);
  expect(rows.every((g) => /^[0-9A-F]{26}$/.test(g.id))).toBe(true);
  expect(new Set(rows.map((g) => g.id)).size).toBe(3);
});

test("reviews from before gates have no gate", async () => {
  expect(await db.select({ gateId: feedback.gateId }).from(feedback)).toEqual([{ gateId: null }]);
});

test("the backfill never gives a clip a second gate, even run again", async () => {
  const file = await readFile(path.join(DRIZZLE, "0007_gates.sql"), "utf8");
  const backfill = file.split("--> statement-breakpoint").find((s) => s.includes("INSERT INTO `gates`"));
  if (!backfill) throw new Error("no backfill statement");
  await db.execute(sql.raw(backfill));
  expect(await db.select().from(gates)).toHaveLength(3);
});
