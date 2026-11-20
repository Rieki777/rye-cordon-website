// C1: the nightly MySQL backup, /backup, the 30 daily plus 12 monthly prune,
// and the restore (scripts/restore-db.ts), dumped and restored for real on the
// throwaway test database when a mysqldump is on this machine.
import mysql from "mysql2/promise";
import { execFile } from "node:child_process";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { gunzipSync } from "node:zlib";
import { afterEach, describe, expect, test } from "vitest";
import { nextBackupAt, requestBackup } from "../../app/backup-jobs.ts";
import { setState } from "../../shared/app-state.ts";
import { appState, jobs } from "../../shared/db/schema.ts";
import {
  BACKUP_PREFIX,
  MysqldumpDumper,
  RestoreRefused,
  backupDb,
  backupKeyOf,
  backupsToDelete,
  connPartsOf,
  restoreDump,
  type DbDumper,
} from "../../shared/db-backup.ts";
import { enqueue } from "../../shared/jobs.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { createTestDb } from "../helpers/db.ts";
import { command } from "../helpers/events.ts";
import { MemoryBlobStore } from "../helpers/fake-storage.ts";
import { findMysqldump } from "../helpers/mysqldump.ts";

const fakeDump = (sql = "CREATE TABLE x (a int);\n-- Dump completed on 2026-11-19\n"): DbDumper => ({ dump: () => Readable.from([sql]) });

describe("the prune", () => {
  const day = (d: string) => backupKeyOf(d);
  test("keeps the newest 30 days and the first copy of each of the newest 12 months", () => {
    const keys: string[] = [];
    // Every day from 2025-01-01 to 2026-11-19.
    for (let t = Date.UTC(2025, 0, 1); t <= Date.UTC(2026, 10, 19); t += 86_400_000) keys.push(day(new Date(t).toISOString().slice(0, 10)));
    const gone = new Set(backupsToDelete([...keys, "backups/db/notes.txt"]));
    const kept = keys.filter((k) => !gone.has(k));
    // 30 daily (2026-10-21 to 2026-11-19) and the 1st of 2025-12 to 2026-11 (2026-11-01 is inside the 30).
    expect(kept).toHaveLength(30 + 11);
    expect(kept).toContain(day("2026-10-21"));
    expect(kept).not.toContain(day("2026-10-20"));
    expect(kept).toContain(day("2025-12-01"));
    expect(kept).not.toContain(day("2025-11-01"));
    expect(kept).not.toContain(day("2026-03-02"));
    expect(gone.has("backups/db/notes.txt")).toBe(false);
  });

  test("a month that started late keeps its first copy", () => {
    expect(backupsToDelete([day("2026-11-19"), day("2026-11-18")], 1, 1)).toEqual([]);
    expect(backupsToDelete([day("2026-11-19"), day("2026-11-18"), day("2026-11-17")], 1, 1)).toEqual([day("2026-11-18")]);
  });

  test("backupDb deletes what the prune names, by listing backups/", async () => {
    const blobs = new MemoryBlobStore();
    for (let i = 1; i <= 31; i++) await blobs.put(day(`2026-10-${String(i).padStart(2, "0")}`), "old", "application/gzip");
    const r = await backupDb({ blobs, dumper: fakeDump(), timeZone: "America/Los_Angeles" }, { now: new Date("2026-11-19T18:00:00Z") });
    expect(r.key).toBe(`${BACKUP_PREFIX}2026-11-19.sql.gz`);
    // 30 daily: 11-19 and 10-03..10-31. Monthly: 10-01. Deleted: 10-02.
    expect(r.deleted).toEqual([day("2026-10-02")]);
    expect(await blobs.head(day("2026-10-02"))).toBeNull();
    expect(gunzipSync(await blobs.get(r.key)).toString()).toContain("CREATE TABLE x");
  });

  test("a dump that fails leaves no backup behind", async () => {
    const blobs = new MemoryBlobStore();
    const broken: DbDumper = {
      dump: () =>
        new Readable({
          read() {
            this.push("CREATE TABLE half (");
            this.destroy(new Error("mariadb-dump exited 2: Lost connection"));
          },
        }),
    };
    await expect(backupDb({ blobs, dumper: broken, timeZone: "UTC" })).rejects.toThrow(/Lost connection/);
    expect(blobs.objects.size).toBe(0);
  });
});

describe("the db_backup job", () => {
  let t: TestApp;
  afterEach(async () => t?.cleanup());

  test("the nightly job waits for 3:30 in the Studio's time zone", () => {
    // 2026-11-19 10:00 in Los Angeles is 18:00 UTC; the next 3:30 there is 11:30 UTC the next day.
    expect(nextBackupAt(new Date("2026-11-19T18:00:00Z"), "America/Los_Angeles").toISOString()).toBe("2026-11-20T11:30:00.000Z");
  });

  test("/backup runs one now and says its size", async () => {
    t = await makeTestApp();
    t.app.ctx.deps.dumper = fakeDump("x".repeat(5000) + "\n-- Dump completed\n");
    await t.app.handle(command("backup"));
    await t.app.drain();
    const line = t.messenger.sent.map((m) => m.text).find((s) => s.startsWith("Backup done"));
    expect(line).toMatch(/^Backup done: backups\/db\/\d{4}-\d{2}-\d{2}\.sql\.gz, \d+ B\.$/);
    const [key] = [...t.blobs.objects.keys()].filter((k) => k.startsWith(BACKUP_PREFIX));
    expect(key).toBeDefined();
    // The nightly one is queued for later, not run now.
    const nightly = (await t.db.select().from(jobs)).filter((j) => j.kind === "db_backup" && j.subject === "nightly");
    expect(nightly).toHaveLength(1);
    expect(nightly[0]!.status).toBe("queued");
    expect(nightly[0]!.runAfter.getTime()).toBeGreaterThan(Date.now());
  });

  test("a failed /backup says so", async () => {
    t = await makeTestApp();
    t.app.ctx.deps.dumper = {
      dump: () =>
        new Readable({
          read() {
            this.destroy(new Error("mariadb-dump exited 2: Access denied"));
          },
        }),
    };
    await requestBackup(t.db);
    await t.app.drain();
    expect(t.messenger.sent.map((m) => m.text)).toContain("Backup failed: mariadb-dump exited 2: Access denied");
  });
});

const dumpBin = findMysqldump();

describe.skipIf(!dumpBin && !process.env.DU_REQUIRE_MEDIA_TOOLS)("a real dump and restore", () => {
  test("dumps the test database to gzip and restores it into an empty one", async () => {
    const a = await createTestDb();
    const b = await createTestDb();
    try {
      // Rows that would break a naive restore: a quote, a newline, a line that ends with ";", and non-ASCII.
      await setState(a.db, "tricky", "it's one;\nline two ends;\nhéllo 11,111 ✨");
      await enqueue(a.db, { kind: "lessons", subject: "all", idempotencyKey: "k1", payload: { note: "a;\nb" } });
      const blobs = new MemoryBlobStore();
      const dumper = new MysqldumpDumper(a.url, { bin: dumpBin ?? "mariadb-dump" });
      const r = await backupDb({ blobs, dumper, timeZone: "UTC" });
      expect(r.bytes).toBeGreaterThan(100);

      const conn = await mysql.createConnection({ uri: b.url, timezone: "Z" });
      try {
        await restoreDump(conn, Readable.from(gunzipSync(await blobs.get(r.key))));
      } finally {
        await conn.end();
      }
      expect(await b.db.select().from(appState)).toEqual(await a.db.select().from(appState));
      const [ja] = await a.db.select().from(jobs);
      const [jb] = await b.db.select().from(jobs);
      expect(jb).toEqual(ja);

      // The source has rows now: a second restore into it is refused without --force.
      const back = await mysql.createConnection({ uri: a.url, timezone: "Z" });
      try {
        await expect(restoreDump(back, Readable.from(gunzipSync(await blobs.get(r.key))))).rejects.toBeInstanceOf(RestoreRefused);
        await restoreDump(back, Readable.from(gunzipSync(await blobs.get(r.key))), { force: true });
      } finally {
        await back.end();
      }
      expect((await a.db.select().from(jobs)).length).toBe(1);
    } finally {
      await a.drop();
      await b.drop();
    }
  });
});

test("DATABASE_URL's parts, password decoded", () => {
  expect(connPartsOf("mysql://root:p%40ss%3Bw@mysql.railway.internal:3307/railway")).toEqual({
    host: "mysql.railway.internal",
    port: 3307,
    user: "root",
    password: "p@ss;w",
    database: "railway",
  });
});

test("pnpm db:restore refuses a database with rows unless --force, and restores an empty one", async () => {
  const run = (args: string[]) =>
    new Promise<{ code: number; out: string }>((resolve) =>
      execFile("node", ["scripts/restore-db.ts", ...args], (err, stdout, stderr) =>
        resolve({ code: err ? ((err as { code?: number }).code ?? 1) : 0, out: `${stdout}${stderr}` }),
      ),
    );
  const file = path.join(await mkdtemp(path.join(tmpdir(), "restore-")), "dump.sql");
  await writeFile(file, "DROP TABLE IF EXISTS zz;\nCREATE TABLE zz (a int);\nINSERT INTO zz VALUES (1),(2);\n-- Dump completed\n");
  const full = await createTestDb();
  const empty = await createTestDb();
  try {
    await setState(full.db, "k", "v");
    const refused = await run([file, "--to", full.url]);
    expect(refused.code).toBe(1);
    expect(refused.out).toContain("Refused: The database already has rows (app_state)");
    expect((await run([file, "--to", full.url, "--force"])).code).toBe(0);
    const ok = await run([file, "--to", empty.url]);
    expect(ok.out).toContain("Done: 3 statements.");
    const conn = await mysql.createConnection({ uri: empty.url });
    const [rows] = await conn.query("SELECT COUNT(*) AS n FROM zz");
    await conn.end();
    expect((rows as { n: number }[])[0]!.n).toBe(2);
  } finally {
    await full.drop();
    await empty.drop();
  }
});
