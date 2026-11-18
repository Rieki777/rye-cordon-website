// M1 1.4, the _edl migration on a database from before it: pieces keep
// their rows; moments and edls take rows; setPieceEdlVersion and wakeJobs.
import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/mysql2/migrator";
import mysql from "mysql2/promise";
import { copyFile, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, expect, inject, test } from "vitest";
import { makeDb, migrateDb, type Db } from "../../shared/db/client.ts";
import { edls, jobs, moments, pieces } from "../../shared/db/schema.ts";
import { enqueue, wakeJobs } from "../../shared/jobs.ts";
import { setPieceEdlVersion } from "../../shared/status.ts";

const DRIZZLE = fileURLToPath(new URL("../../drizzle/", import.meta.url));
const name = `t_edl_${process.pid}_${Date.now()}`;
const ORDER = "01J8X000000000000000ORDER1";
const PIECE = `${ORDER}-p02a`;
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

/** The migrations folder as it stood before the _edl migration. */
async function migrationsBefore(): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), "drizzle-before-edl-"));
  await mkdir(path.join(dir, "meta"));
  const journal = JSON.parse(await readFile(path.join(DRIZZLE, "meta", "_journal.json"), "utf8")) as { entries: { tag: string }[] };
  const at = journal.entries.findIndex((e) => e.tag.endsWith("_edl"));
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
  await db.insert(pieces).values({ id: PIECE, orderId: ORDER, n: 2, lane: "divine-union", series: null, format: "short", status: "making", spec: { intent: "x" }, planVersion: 1 });
  await migrateDb(db);
});

afterAll(async () => {
  await pool.end();
  await admin(`DROP DATABASE \`${name}\``);
});

test("the _edl migration is in the journal and only adds tables", async () => {
  const journal = JSON.parse(await readFile(path.join(DRIZZLE, "meta", "_journal.json"), "utf8")) as { entries: { tag: string }[] };
  const tag = journal.entries.find((e) => e.tag.endsWith("_edl"))?.tag;
  expect(tag).toMatch(/^\d{4}_edl$/);
  const sql = await readFile(path.join(DRIZZLE, `${tag}.sql`), "utf8");
  expect(sql).not.toMatch(/\bDROP\b|\bALTER\b/);
  expect(sql).toContain("CREATE TABLE `moments`");
  expect(sql).toContain("CREATE TABLE `edls`");
});

test("moments and edls take rows; a piece keeps its row and gets its EDL version", async () => {
  await db.insert(moments).values({
    id: "01J8X0000000000000MOMENT01",
    orderId: ORDER,
    lane: "divine-union",
    sourceId: "01JSRCA0000000000000000000",
    lineFrom: "s1:L3",
    lineTo: "s1:L5",
    wordFrom: "s1:w13",
    wordTo: "s1:w30",
    startSec: 7.6,
    endSec: 17.4,
    endHoldMs: 900,
    premise: "aura-tax",
    momentType: "price_reveal",
    standsAlone: true,
    fits: [PIECE],
    scores: { hook: 3, payoff: 4 },
    judgeTotal: 7,
    pieceId: PIECE,
    ord: 1,
    picked: true,
  });
  const [m] = await db.select().from(moments);
  expect(m).toMatchObject({ endHoldMs: 900, strangerOk: null, angles: null, fits: [PIECE], picked: true });

  await db.transaction(async (tx) => {
    await tx.insert(edls).values({ pieceId: PIECE, version: 1, r2Key: `orders/${ORDER}/pieces/${PIECE}/edl-v1.json`, madeBy: "fallback", checkOk: false, errors: ["C06 x"], warnings: [] });
    await setPieceEdlVersion(tx, PIECE, 1);
  });
  const [e] = await db.select().from(edls);
  expect(e).toMatchObject({ madeBy: "fallback", checkOk: false, approveOdds: null, errors: ["C06 x"] });
  const [p] = await db.select().from(pieces).where(eq(pieces.id, PIECE));
  expect(p).toMatchObject({ edlVersion: 1, status: "making" });
});

test("wakeJobs brings a waiting driver forward and leaves the rest", async () => {
  const later = new Date(Date.now() + 30_000);
  await enqueue(db, { kind: "piece_advance", subject: PIECE, idempotencyKey: "pa:1", runAfter: later });
  await enqueue(db, { kind: "piece_advance", subject: "other", idempotencyKey: "pa:2", runAfter: later });
  expect(await wakeJobs(db, "piece_advance", [PIECE])).toBe(1);
  const rows = await db.select().from(jobs);
  expect(rows.find((r) => r.subject === PIECE)!.runAfter.getTime()).toBeLessThan(later.getTime());
  expect(rows.find((r) => r.subject === "other")!.runAfter.getTime()).toBe(later.getTime());
  expect(await wakeJobs(db, "piece_advance", [])).toBe(0);
});
