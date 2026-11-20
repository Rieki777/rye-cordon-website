// WP L, migration 0013_seeds_merge on a database from before it: every row
// stored under SEEDS reads as Regen Civics, its lessons are a Regen Civics
// run's lessons, the budget overrides fold, and Divine Union is untouched.
import { asc, eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/mysql2/migrator";
import mysql from "mysql2/promise";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, expect, inject, test } from "vitest";
import { DEFAULT_MONTHLY_BUDGETS } from "../../shared/config.ts";
import { makeDb, migrateDb, type Db } from "../../shared/db/client.ts";
import { appState, briefs, feedback, feedbackEvents, gates, jobs, lessons, orders, pieces, spendLedger, uploads } from "../../shared/db/schema.ts";
import { budgetsNow, monthSpend } from "../../shared/ledger.ts";
import { ALL_STAGES, lessonsFor } from "../../shared/lessons.ts";
import { getBrief } from "../../shared/repo.ts";
import { briefOf } from "../helpers/builders.ts";

const DRIZZLE = fileURLToPath(new URL("../../drizzle/", import.meta.url));
const name = `t_seeds_${process.pid}_${Date.now()}`;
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

/** The migrations folder as it stood before 0013_seeds_merge. */
async function migrationsBeforeMerge(): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), "drizzle-before-seeds-"));
  await mkdir(path.join(dir, "meta"));
  const journal = JSON.parse(await readFile(path.join(DRIZZLE, "meta", "_journal.json"), "utf8")) as { entries: { tag: string }[] };
  const at = journal.entries.findIndex((e) => e.tag.endsWith("_seeds_merge"));
  const entries = journal.entries.slice(0, at);
  for (const e of entries) await copyFile(path.join(DRIZZLE, `${e.tag}.sql`), path.join(dir, `${e.tag}.sql`));
  await writeFile(path.join(dir, "meta", "_journal.json"), JSON.stringify({ ...journal, entries }));
  return dir;
}

const SEEDS = "01J8X00000000000000000SED1";
const DU = "01J8X00000000000000000DU01";
const TZ = "America/Los_Angeles";

beforeAll(async () => {
  await admin(`CREATE DATABASE \`${name}\``);
  ({ db, pool } = makeDb(`mysql://${inject("mysqlUser")}@127.0.0.1:${inject("mysqlPort")}/${name}`));
  before = await migrationsBeforeMerge();
  await migrate(db, { migrationsFolder: before });
  // The tables are the same before and after 0012, so the schema writes the old rows.
  const upload = (sourceId: string, lane: string, series: string | null) => ({
    sourceId,
    origin: "telegram" as const,
    originRef: sourceId,
    kind: "media" as const,
    r2Key: `inbox/${sourceId}.mp4`,
    mime: "video/mp4",
    status: "cut" as const,
    lane,
    series,
  });
  await db.insert(uploads).values([upload(SEEDS, "seeds", "ReGen Ship"), upload(DU, "divine-union", null)]);
  const seedsBrief = { ...briefOf(SEEDS, { lane: "regen-civics", series: "ReGen Ship", clips: [] }), lane: "seeds" };
  await db.insert(briefs).values({ sourceId: SEEDS, r2Key: `briefs/${SEEDS}.json`, lane: "seeds", series: "ReGen Ship", brief: seedsBrief });
  await db.insert(lessons).values([
    { text: "Open on the land itself.", lane: "seeds", scope: "clips", source: "rye", helpful: 2, evidence: [] },
    { text: "Civics: lead with the idea.", lane: "regen-civics", scope: "clips", source: "rye", helpful: 1, evidence: [] },
    { text: "Hold the stare after a price.", lane: "divine-union", scope: "clips", source: "rye", helpful: 3, evidence: [] },
  ]);
  await db.insert(feedback).values({ sourceId: SEEDS, clipId: `${SEEDS}-c01`, verdict: "approve", clip: {} as never, firstPass: true, lane: "seeds" });
  await db.insert(feedbackEvents).values({ lane: "seeds", kind: "taste", text: "show the whole bed", by: "rye", via: "telegram" });
  // Raw SQL: the schema's gates has columns later migrations add (1.7's subject_version).
  await db.execute(
    sql`INSERT INTO gates (id, lane_id, kind, subject_ref, opened_at) VALUES ('01J8X0000000000000000GATE1', 'seeds', 'clip_review', ${`${SEEDS}-c01`}, NOW(3))`,
  );
  // Raw SQL too: the schema's jobs has columns later migrations add (H7's lease_losses, interrupted_at).
  await db.execute(
    sql`INSERT INTO jobs (id, kind, subject, lane_id, payload, status, max_attempts, run_after, idempotency_key, created_at, updated_at) VALUES ('01J8X00000000000000000JOB1', 'lessons', 'refresh:seeds', 'seeds', ${JSON.stringify({ lane: "seeds", forced: true })}, 'queued', 3, NOW(3), 'lessons:refresh:seeds', NOW(3), NOW(3))`,
  );
  // Raw SQL: the table as it stood then, without the columns later migrations add (0020 budget_usd, budget_hold).
  await db.execute(
    sql`INSERT INTO orders (id, lane, status, toggles, created_by, created_at, updated_at) VALUES ('01J8X000000000000000ORDER1', 'seeds', 'draft', '{"shorts":true,"longform":false,"rush":false}', 'rye', NOW(3), NOW(3))`,
  );
  await db.insert(pieces).values({
    id: "01J8X000000000000000ORDER1-p01",
    orderId: "01J8X000000000000000ORDER1",
    n: 1,
    lane: "seeds",
    series: "ReGen Ship",
    format: "short",
    status: "planned",
    spec: { lane: "seeds", series: "ReGen Ship", n: 1 },
    planVersion: 1,
  });
  // Raw SQL too: spend_ledger as it stood then, before 0020 added order_id.
  await db.execute(sql`INSERT INTO spend_ledger (lane_id, provider, kind, amount_usd, idempotency_key, created_at) VALUES ('seeds', 'fal', 'reserve', 12, 'fal:a', NOW(3))`);
  await db.insert(appState).values([
    { key: "monthly-budget:seeds", value: "200" },
    { key: "budget-warned:seeds:2026-11", value: "x" },
    { key: "monthly-budget:divine-union", value: "25" },
  ]);
  await migrateDb(db);
});

afterAll(async () => {
  await pool.end();
  await admin(`DROP DATABASE \`${name}\``);
  await rm(before, { recursive: true, force: true });
});

test("stored seeds rows read as Regen Civics, and Divine Union's stay its own", async () => {
  expect((await db.select().from(uploads).orderBy(asc(uploads.sourceId))).map((u) => [u.sourceId, u.lane, u.series])).toEqual([
    [DU, "divine-union", null],
    [SEEDS, "regen-civics", "ReGen Ship"],
  ]);
  const [row] = await db.select().from(briefs).where(eq(briefs.sourceId, SEEDS));
  expect([row?.lane, (row?.brief as { lane?: string }).lane]).toEqual(["regen-civics", "regen-civics"]);
  expect(await getBrief(db, SEEDS)).toMatchObject({ lane: "regen-civics", series: "ReGen Ship" });
  expect((await db.select().from(feedback)).map((f) => f.lane)).toEqual(["regen-civics"]);
  expect((await db.select().from(feedbackEvents)).map((f) => f.lane)).toEqual(["regen-civics"]);
  expect((await db.select().from(gates)).map((g) => g.laneId)).toEqual(["regen-civics"]);
  expect((await db.select().from(jobs)).map((j) => [j.laneId, j.payload.lane])).toEqual([["regen-civics", "regen-civics"]]);
  expect((await db.select().from(orders)).map((o) => o.lane)).toEqual(["regen-civics"]);
  expect((await db.select().from(pieces)).map((p) => [p.lane, p.series, p.spec.lane])).toEqual([["regen-civics", "ReGen Ship", "regen-civics"]]);
});

test("lessons from SEEDS are a Regen Civics run's lessons; Divine Union's never are", async () => {
  const civics = await lessonsFor(db, { lane: "regen-civics", stage: ALL_STAGES, limit: 10 });
  expect(civics.map((l) => l.text)).toEqual(["Open on the land itself.", "Civics: lead with the idea."]);
  const du = await lessonsFor(db, { lane: "divine-union", stage: ALL_STAGES, limit: 10 });
  expect(du.map((l) => l.text)).toEqual(["Hold the stare after a price."]);
});

test("the budgets fold: SEEDS' 200 plus Regen Civics' default 30; SEEDS spend counts toward Regen Civics", async () => {
  const budgets = await budgetsNow({ db, budgets: DEFAULT_MONTHLY_BUDGETS });
  expect(budgets.lanes).toEqual({ "divine-union": 25, "regen-civics": 230, rye: 0, reserve: 30 });
  const keys = (await db.select().from(appState)).map((r) => r.key).sort();
  expect(keys.filter((k) => k.includes("seeds"))).toEqual([]);
  expect((await monthSpend({ db, timeZone: TZ })).lanes["regen-civics"].budgetedUsd).toBe(12);
});
