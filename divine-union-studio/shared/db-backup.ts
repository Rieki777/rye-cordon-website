// MySQL backups (C1). A nightly db_backup job (app/backup-jobs.ts, worker
// role, one at a time) streams mysqldump --single-transaction through gzip
// to R2 at backups/db/YYYY-MM-DD.sql.gz (the date in TZ), then keeps 30
// daily and 12 monthly copies and deletes the rest by listing. backups/ has
// no lifecycle rule (scripts/setup-r2.ps1), so only this prune deletes one.
// /backup runs one now. scripts/restore-db.ts restores one (docs/backups.md).
//
// The password never reaches a command line or a log: mysqldump reads it from
// a temporary option file only this process can read, removed when it exits.
// A dump that ends badly (a non-zero exit, or no "Dump completed" trailer)
// errors the stream, so the upload aborts and no truncated copy lands.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { Transform, type Readable } from "node:stream";
import { createGzip } from "node:zlib";
import type mysql from "mysql2/promise";
import type { BlobStore } from "./blob.ts";

export const BACKUP_PREFIX = "backups/db/";
export const KEEP_DAILY = 30;
export const KEEP_MONTHLY = 12;
/** The trailer mysqldump (and mariadb-dump) writes last; a dump without it was cut off. */
const TRAILER = "-- Dump completed";

/** Makes one plain-SQL dump of the database, as a stream that errors if the dump didn't finish. */
export interface DbDumper {
  dump(signal?: AbortSignal): Readable;
}

export type ConnParts = { host: string; port: number; user: string; password: string; database: string };

/** DATABASE_URL's parts (mysql://user:password@host:port/database). */
export function connPartsOf(url: string): ConnParts {
  const u = new URL(url);
  const database = decodeURIComponent(u.pathname.replace(/^\//, ""));
  if (!database) throw new Error("DATABASE_URL names no database");
  return {
    host: u.hostname.replace(/^\[|\]$/g, ""),
    port: u.port ? Number(u.port) : 3306,
    user: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password),
    database,
  };
}

/** A quoted option-file value: backslashes and quotes escaped. */
const optionValue = (v: string) => `"${v.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;

/** The flags every dump runs with. Exported so the docs and tests say the same thing. */
export const DUMP_FLAGS = [
  // One consistent snapshot, without locking the tables the Studio is writing to.
  "--single-transaction",
  "--skip-lock-tables",
  // Row by row, not the whole table in memory.
  "--quick",
  // MySQL 8 wants the PROCESS privilege for tablespaces; the Studio has none of its own.
  "--no-tablespaces",
  "--hex-blob",
  "--default-character-set=utf8mb4",
  // No triggers or routines exist; leaving them out keeps the file free of DELIMITER blocks.
  "--skip-triggers",
];

/**
 * mysqldump (Debian's mariadb-dump in the image) over DATABASE_URL. The
 * MariaDB client checks the server's certificate by default (11.4 on), and
 * MySQL's own certificate is self-signed, so TLS is used without that check
 * (Railway's private network); ssl: false turns TLS off.
 */
export class MysqldumpDumper implements DbDumper {
  private readonly url: string;
  private readonly bin: string;
  private readonly ssl: boolean;

  constructor(url: string, opts: { bin?: string; ssl?: boolean } = {}) {
    this.url = url;
    this.bin = opts.bin ?? "mariadb-dump";
    this.ssl = opts.ssl ?? true;
  }

  dump(signal?: AbortSignal): Readable {
    const c = connPartsOf(this.url);
    const dir = mkdtempSync(path.join(tmpdir(), "du-dump-"));
    const file = path.join(dir, "client.cnf");
    const lines = ["[client]", `user=${optionValue(c.user)}`, `host=${optionValue(c.host)}`, `port=${c.port}`];
    if (c.password) lines.push(`password=${optionValue(c.password)}`);
    writeFileSync(file, `${lines.join("\n")}\n`, { mode: 0o600 });
    const tls = this.ssl ? ["--ssl", "--skip-ssl-verify-server-cert"] : ["--skip-ssl"];
    // --defaults-extra-file must come first.
    const child = spawn(this.bin, [`--defaults-extra-file=${file}`, ...DUMP_FLAGS, ...tls, c.database], {
      stdio: ["ignore", "pipe", "pipe"],
      ...(signal ? { signal } : {}),
    });
    let stderr = "";
    child.stderr.on("data", (d: Buffer) => {
      if (stderr.length < 4000) stderr += d.toString("utf8");
    });
    const exited = new Promise<number | null>((resolve) => {
      child.once("error", (err) => {
        stderr ||= err.message;
        resolve(-1);
      });
      child.once("close", (code) => resolve(code));
    });
    void exited.finally(() => rmSync(dir, { recursive: true, force: true }));
    let tail = "";
    const name = path.basename(this.bin);
    const checked = new Transform({
      transform(chunk: Buffer, _enc, done) {
        tail = (tail + chunk.toString("utf8")).slice(-512);
        done(null, chunk);
      },
      flush(done) {
        void exited.then((code) => {
          if (code !== 0) return done(new Error(`${name} exited ${code}: ${stderr.trim().split("\n").slice(-3).join(" ").slice(0, 400)}`));
          if (!tail.includes(TRAILER)) return done(new Error("The dump ended without its 'Dump completed' line, so it was cut off"));
          done();
        });
      },
    });
    child.stdout.on("error", (err) => checked.destroy(err));
    child.once("error", (err) => checked.destroy(new Error(`Couldn't run ${this.bin}: ${err.message}`)));
    child.stdout.pipe(checked);
    return checked;
  }
}

/** "2026-11-19": the day in the Studio's time zone. */
export function dayIn(now: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export const backupKeyOf = (day: string) => `${BACKUP_PREFIX}${day}.sql.gz`;

const DAY_OF = /^backups\/db\/(\d{4}-\d{2}-\d{2})\.sql\.gz$/;

/**
 * The backups to delete: every dated copy except the newest `daily` days and
 * the first copy of each of the newest `monthly` months. Keys that aren't a
 * dated backup are never touched.
 */
export function backupsToDelete(keys: readonly string[], daily = KEEP_DAILY, monthly = KEEP_MONTHLY): string[] {
  const dated = keys.flatMap((k) => {
    const m = DAY_OF.exec(k);
    return m ? [{ key: k, day: m[1]! }] : [];
  });
  dated.sort((a, b) => b.day.localeCompare(a.day));
  const keep = new Set(dated.slice(0, daily).map((d) => d.key));
  const firstOfMonth = new Map<string, string>();
  for (const d of [...dated].reverse()) if (!firstOfMonth.has(d.day.slice(0, 7))) firstOfMonth.set(d.day.slice(0, 7), d.key);
  const months = [...firstOfMonth.keys()].sort().reverse().slice(0, monthly);
  for (const m of months) keep.add(firstOfMonth.get(m)!);
  return dated.filter((d) => !keep.has(d.key)).map((d) => d.key);
}

export type BackupResult = { key: string; bytes: number; deleted: string[] };

/** One backup now: dump, gzip, stream to R2, then the prune. */
export async function backupDb(
  deps: { blobs: BlobStore; dumper: DbDumper; timeZone: string },
  opts: { now?: Date; signal?: AbortSignal } = {},
): Promise<BackupResult> {
  const key = backupKeyOf(dayIn(opts.now ?? new Date(), deps.timeZone));
  const sql = deps.dumper.dump(opts.signal);
  const gz = createGzip();
  let bytes = 0;
  const counted = new Transform({
    transform(chunk: Buffer, _enc, done) {
      bytes += chunk.length;
      done(null, chunk);
    },
  });
  // An error anywhere upstream ends the upload with that error.
  sql.once("error", (err) => gz.destroy(err));
  gz.once("error", (err) => counted.destroy(err));
  sql.pipe(gz).pipe(counted);
  await deps.blobs.putStream(key, counted, "application/gzip");
  const deleted = deps.blobs.list ? backupsToDelete((await deps.blobs.list(BACKUP_PREFIX)).map((o) => o.key)) : [];
  for (const k of deleted) await deps.blobs.delete(k);
  return { key, bytes: (await deps.blobs.head(key))?.bytes ?? bytes, deleted };
}

/** "1.2 MB". */
export function sizeText(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}

// ---- Restore -----------------------------------------------------------------------------

/** Drizzle's own bookkeeping: a freshly migrated database has rows here and nothing else. */
const BOOKKEEPING = new Set(["__drizzle_migrations"]);

/** The tables in the connection's database that hold rows, drizzle's migration table aside. */
export async function tablesWithRows(conn: mysql.Connection | mysql.Pool): Promise<string[]> {
  const [tables] = await conn.query(
    "SELECT table_name AS name FROM information_schema.tables WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE' ORDER BY table_name",
  );
  const out: string[] = [];
  for (const { name } of tables as { name: string }[]) {
    if (BOOKKEEPING.has(name)) continue;
    const [rows] = await conn.query(`SELECT 1 FROM \`${name.replace(/`/g, "``")}\` LIMIT 1`);
    if ((rows as unknown[]).length) out.push(name);
  }
  return out;
}

export class RestoreRefused extends Error {}

/**
 * Plays a mysqldump file into the connection's database, one statement at a
 * time. mysqldump escapes newlines inside strings, so a statement ends at a
 * line that ends with ";". Refuses a database that already has rows unless
 * force is set (the dump drops and recreates every table it holds).
 */
export async function restoreDump(conn: mysql.Connection, sql: Readable, opts: { force?: boolean } = {}): Promise<{ statements: number }> {
  if (!opts.force) {
    const full = await tablesWithRows(conn);
    if (full.length) {
      throw new RestoreRefused(
        `The database already has rows (${full.slice(0, 5).join(", ")}${full.length > 5 ? ", ..." : ""}). Restore into an empty one, or pass --force to replace it.`,
      );
    }
  }
  let statements = 0;
  let buf: string[] = [];
  for await (const line of createInterface({ input: sql, crlfDelay: Infinity })) {
    if (!buf.length && (line === "" || line.startsWith("-- "))) continue;
    if (/^DELIMITER\b/i.test(line)) throw new Error("The dump has a DELIMITER block (triggers or routines), which this restore doesn't play");
    buf.push(line);
    if (line.trimEnd().endsWith(";")) {
      await conn.query(buf.join("\n"));
      statements++;
      buf = [];
    }
  }
  if (buf.some((l) => l.trim() && !l.trim().startsWith("/*"))) throw new Error("The dump ends partway through a statement");
  return { statements };
}
