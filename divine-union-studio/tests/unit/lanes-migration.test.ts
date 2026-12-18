// The lanes migration on a database from before lanes: every existing row
// joins Divine Union, and each lesson gets the stage its scope implies.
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
import { agentRuns, briefs, canonInbox, feedback, lessons, uploads } from "../../shared/db/schema.ts";

const DRIZZLE = fileURLToPath(new URL("../../drizzle/", import.meta.url));
const name = `t_lanes_${process.pid}_${Date.now()}`;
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

/** The migrations folder as it stood before the lanes migration. */
async function migrationsBeforeLanes(): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), "drizzle-before-lanes-"));
  await mkdir(path.join(dir, "meta"));
  const journal = JSON.parse(await readFile(path.join(DRIZZLE, "meta", "_journal.json"), "utf8")) as { entries: { tag: string }[] };
  const lanesAt = journal.entries.findIndex((e) => e.tag.endsWith("_lanes"));
  const entries = journal.entries.slice(0, lanesAt);
  for (const e of entries) await copyFile(path.join(DRIZZLE, `${e.tag}.sql`), path.join(dir, `${e.tag}.sql`));
  await writeFile(path.join(dir, "meta", "_journal.json"), JSON.stringify({ ...journal, entries }));
  return dir;
}

beforeAll(async () => {
  await admin(`CREATE DATABASE \`${name}\``);
  ({ db, pool } = makeDb(`mysql://${inject("mysqlUser")}@127.0.0.1:${inject("mysqlPort")}/${name}`));
  before = await migrationsBeforeLanes();
  await migrate(db, { migrationsFolder: before });
  const now = sql`NOW(3)`;
  await db.execute(
    sql`INSERT INTO uploads (source_id, origin, origin_ref, kind, r2_key, mime, status, created_at, updated_at) VALUES ('01J8X00000000000000000MIGR', 'telegram', 'r', 'media', 'k', 'video/mp4', 'cut', ${now}, ${now})`,
  );
  await db.execute(sql`INSERT INTO briefs (source_id, r2_key, brief, created_at, updated_at) VALUES ('01J8X00000000000000000MIGR', 'k', '{}', ${now}, ${now})`);
  await db.execute(sql`INSERT INTO agent_runs (source_id, purpose, model, turns, cost_usd, outcome, created_at) VALUES (NULL, 'story_brain', 'm', 1, 0.1, 'success', ${now})`);
  await db.execute(sql`INSERT INTO canon_inbox (type, text, status, created_at, updated_at) VALUES ('lore', 't', 'pending', ${now}, ${now})`);
  await db.execute(
    sql`INSERT INTO feedback (clip_id, source_id, verdict, clip, first_pass, created_at) VALUES ('c', '01J8X00000000000000000MIGR', 'approve', '{}', true, ${now})`,
  );
  for (const scope of ["clips", "edit", "captions", "longform", "general"]) {
    await db.execute(
      sql`INSERT INTO lessons (text, scope, source, evidence, created_at, updated_at) VALUES (${scope}, ${scope}, 'learned', '[]', ${now}, ${now})`,
    );
  }
  await migrateDb(db);
});

afterAll(async () => {
  await pool.end();
  await admin(`DROP DATABASE \`${name}\``);
  await rm(before, { recursive: true, force: true });
});

test("every row from before lanes is Divine Union's", async () => {
  for (const table of [uploads, briefs, canonInbox, feedback, lessons]) {
    expect((await db.select({ lane: table.lane }).from(table)).every((r) => r.lane === "divine-union")).toBe(true);
  }
  expect(await db.select({ lane: agentRuns.lane }).from(agentRuns)).toEqual([{ lane: "divine-union" }]);
  expect(await db.select({ series: uploads.series }).from(uploads)).toEqual([{ series: null }]);
  expect(await db.select({ series: briefs.series }).from(briefs)).toEqual([{ series: null }]);
});

test("each lesson gets the stage its scope implies", async () => {
  const rows = await db.select({ scope: lessons.scope, stage: lessons.stage }).from(lessons).orderBy(asc(lessons.id));
  expect(rows).toEqual([
    { scope: "clips", stage: "story" },
    { scope: "edit", stage: "edit" },
    { scope: "captions", stage: "package" },
    { scope: "longform", stage: "edit" },
    { scope: "general", stage: "story" },
  ]);
});
