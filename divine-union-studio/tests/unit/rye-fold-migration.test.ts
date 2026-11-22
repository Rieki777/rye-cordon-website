// WP L, the Rye fold: the migration on a database from before it. Every row
// stored under the Rye lane reads as Regen Civics, its lessons are a Regen
// Civics run's lessons, the budget overrides fold, and Divine Union is untouched.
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
import { appState, briefs, feedback, feedbackEvents, gates, jobs, lessons, moments, orders, packages, pieces, spendLedger, uploads } from "../../shared/db/schema.ts";
import { budgetsNow, monthSpend } from "../../shared/ledger.ts";
import { ALL_STAGES, lessonsFor } from "../../shared/lessons.ts";
import { getBrief } from "../../shared/repo.ts";
import { briefOf } from "../helpers/builders.ts";

const DRIZZLE = fileURLToPath(new URL("../../drizzle/", import.meta.url));
const name = `t_ryefold_${process.pid}_${Date.now()}`;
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

/** The migrations folder as it stood before the Rye fold. */
async function migrationsBeforeFold(): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), "drizzle-before-rye-"));
  await mkdir(path.join(dir, "meta"));
  const journal = JSON.parse(await readFile(path.join(DRIZZLE, "meta", "_journal.json"), "utf8")) as { entries: { tag: string }[] };
  const at = journal.entries.findIndex((e) => e.tag.endsWith("_rye_fold"));
  expect(at).toBeGreaterThan(0);
  const entries = journal.entries.slice(0, at);
  for (const e of entries) await copyFile(path.join(DRIZZLE, `${e.tag}.sql`), path.join(dir, `${e.tag}.sql`));
  await writeFile(path.join(dir, "meta", "_journal.json"), JSON.stringify({ ...journal, entries }));
  return dir;
}

const RYE = "01J8X00000000000000000RYE1";
const DU = "01J8X00000000000000000DU01";
const ORDER = "01J8X000000000000000ORDER1";
const TZ = "America/Los_Angeles";

beforeAll(async () => {
  await admin(`CREATE DATABASE \`${name}\``);
  ({ db, pool } = makeDb(`mysql://${inject("mysqlUser")}@127.0.0.1:${inject("mysqlPort")}/${name}`));
  before = await migrationsBeforeFold();
  await migrate(db, { migrationsFolder: before });
  // The fold changes no table, so the schema writes the old rows.
  const upload = (sourceId: string, lane: string) => ({
    sourceId,
    origin: "telegram" as const,
    originRef: sourceId,
    kind: "media" as const,
    r2Key: `inbox/${sourceId}.mp4`,
    mime: "video/mp4",
    status: "cut" as const,
    lane,
    series: null,
  });
  await db.insert(uploads).values([upload(RYE, "rye"), upload(DU, "divine-union")]);
  const ryeBrief = { ...briefOf(RYE, { lane: "regen-civics", clips: [] }), lane: "rye" };
  await db.insert(briefs).values({ sourceId: RYE, r2Key: `briefs/${RYE}.json`, lane: "rye", series: null, brief: ryeBrief });
  await db.insert(lessons).values([
    { text: "Keep my own phrasing in the hook.", lane: "rye", scope: "clips", source: "rye", helpful: 2, evidence: [] },
    { text: "Civics: lead with the idea.", lane: "regen-civics", scope: "clips", source: "rye", helpful: 1, evidence: [] },
    { text: "Hold the stare after a price.", lane: "divine-union", scope: "clips", source: "rye", helpful: 3, evidence: [] },
  ]);
  await db.insert(feedback).values({ sourceId: RYE, clipId: `${RYE}-c01`, verdict: "approve", clip: {} as never, firstPass: true, lane: "rye" });
  await db.insert(feedbackEvents).values({ lane: "rye", kind: "taste", text: "more of my face", by: "rye", via: "telegram" });
  await db.insert(gates).values({ id: "01J8X0000000000000000GATE1", laneId: "rye", kind: "clip_review", subjectRef: `${RYE}-c01` });
  await db.execute(
    sql`INSERT INTO jobs (id, kind, subject, lane_id, payload, status, max_attempts, run_after, idempotency_key, created_at, updated_at) VALUES ('01J8X00000000000000000JOB1', 'lessons', 'refresh:rye', 'rye', ${JSON.stringify({ lane: "rye", forced: true })}, 'queued', 3, NOW(3), 'lessons:refresh:rye', NOW(3), NOW(3))`,
  );
  await db.insert(orders).values({ id: ORDER, lane: "rye", status: "draft", toggles: { shorts: true, longform: false, rush: false }, createdBy: "rye" });
  await db.insert(pieces).values({
    id: `${ORDER}-p01`,
    orderId: ORDER,
    n: 1,
    lane: "rye",
    series: null,
    format: "short",
    status: "planned",
    spec: { lane: "rye", series: null, n: 1 } as never,
    planVersion: 1,
  });
  await db.insert(moments).values({
    id: "01J8X00000000000000MOMENT1",
    orderId: ORDER,
    lane: "rye",
    sourceId: RYE,
    lineFrom: "l1",
    lineTo: "l2",
    wordFrom: "w1",
    wordTo: "w9",
    startSec: 0,
    endSec: 4,
    premise: "a lesson",
    momentType: "insight",
    standsAlone: true,
    fits: [],
    scores: {},
  });
  await db.insert(packages).values({
    id: "01J8X0000000000000PACKAGE1",
    pieceId: `${ORDER}-p01`,
    orderId: ORDER,
    lane: "rye",
    platform: "linkedin",
    version: 1,
    fields: {} as never,
    lint: [],
    status: "draft",
    recipe: "package@1",
  });
  await db.execute(sql`INSERT INTO spend_ledger (lane_id, provider, kind, amount_usd, idempotency_key, created_at) VALUES ('rye', 'fal', 'reserve', 7, 'fal:r', NOW(3))`);
  await db.insert(appState).values([
    { key: "monthly-budget:rye", value: "15" },
    { key: "budget-warned:rye:2026-11", value: "x" },
    { key: "budget-over:rye:2026-11", value: "x" },
    { key: "monthly-budget:divine-union", value: "25" },
  ]);
  await migrateDb(db);
});

afterAll(async () => {
  await pool.end();
  await admin(`DROP DATABASE \`${name}\``);
  await rm(before, { recursive: true, force: true });
});

test("stored Rye rows read as Regen Civics, and Divine Union's stay its own", async () => {
  expect((await db.select().from(uploads).orderBy(asc(uploads.sourceId))).map((u) => [u.sourceId, u.lane])).toEqual([
    [DU, "divine-union"],
    [RYE, "regen-civics"],
  ]);
  const [row] = await db.select().from(briefs).where(eq(briefs.sourceId, RYE));
  expect([row?.lane, (row?.brief as { lane?: string }).lane]).toEqual(["regen-civics", "regen-civics"]);
  expect(await getBrief(db, RYE)).toMatchObject({ lane: "regen-civics" });
  expect((await db.select().from(feedback)).map((f) => f.lane)).toEqual(["regen-civics"]);
  expect((await db.select().from(feedbackEvents)).map((f) => f.lane)).toEqual(["regen-civics"]);
  expect((await db.select().from(gates)).map((g) => g.laneId)).toEqual(["regen-civics"]);
  expect((await db.select().from(jobs)).map((j) => [j.laneId, j.payload.lane])).toEqual([["regen-civics", "regen-civics"]]);
  expect((await db.select().from(orders)).map((o) => o.lane)).toEqual(["regen-civics"]);
  expect((await db.select().from(pieces)).map((p) => [p.lane, p.spec.lane])).toEqual([["regen-civics", "regen-civics"]]);
  expect((await db.select().from(moments)).map((m) => m.lane)).toEqual(["regen-civics"]);
  expect((await db.select().from(packages)).map((p) => p.lane)).toEqual(["regen-civics"]);
  expect((await db.select().from(spendLedger)).map((s) => s.laneId)).toEqual(["regen-civics"]);
});

test("lessons from the Rye lane are a Regen Civics run's lessons; Divine Union's never are", async () => {
  const civics = await lessonsFor(db, { lane: "regen-civics", stage: ALL_STAGES, limit: 10 });
  expect(civics.map((l) => l.text)).toEqual(["Keep my own phrasing in the hook.", "Civics: lead with the idea."]);
  const du = await lessonsFor(db, { lane: "divine-union", stage: ALL_STAGES, limit: 10 });
  expect(du.map((l) => l.text)).toEqual(["Hold the stare after a price."]);
});

test("the budgets fold: Rye's 15 plus Regen Civics' default 180; Rye's spend counts toward Regen Civics", async () => {
  const budgets = await budgetsNow({ db, budgets: DEFAULT_MONTHLY_BUDGETS });
  expect(budgets.lanes).toEqual({ "divine-union": 25, "regen-civics": 195, reserve: 30 });
  const keys = (await db.select().from(appState)).map((r) => r.key);
  expect(keys.filter((k) => k.includes("rye"))).toEqual([]);
  expect((await monthSpend({ db, timeZone: TZ })).lanes["regen-civics"].budgetedUsd).toBe(7);
});
