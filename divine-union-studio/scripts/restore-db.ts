// Restores a MySQL backup (C1, docs/backups.md).
//
//   pnpm db:restore backups/db/2026-11-19.sql.gz --to "mysql://user:pass@host:3306/railway_restore"
//   pnpm db:restore ./2026-11-19.sql.gz --to ...          (a file already downloaded)
//   pnpm db:restore backups/db/2026-11-19.sql.gz --to ... --force
//
// The source is a local file if one is there, else an R2 key (R2_* from .env).
// The target is --to, else DATABASE_URL. It refuses a database that already
// has rows (drizzle's migration table aside) unless --force: the dump drops
// and recreates every table it holds. Nothing secret is printed.
import mysql from "mysql2/promise";
import { createReadStream, existsSync } from "node:fs";
import { Readable } from "node:stream";
import { createGunzip } from "node:zlib";
import { R2BlobStore, r2Endpoint } from "../shared/blob.ts";
import { GetObjectCommand } from "@aws-sdk/client-s3";
import { RestoreRefused, connPartsOf, restoreDump } from "../shared/db-backup.ts";

function arg(name: string): string | null {
  const i = process.argv.indexOf(name);
  return i >= 0 ? (process.argv[i + 1] ?? null) : null;
}

async function main(): Promise<number> {
  const source = process.argv.slice(2).find((a, i, all) => !a.startsWith("--") && all[i - 1] !== "--to");
  const force = process.argv.includes("--force");
  const target = arg("--to") ?? process.env.DATABASE_URL;
  if (!source || !target) {
    console.error("Usage: pnpm db:restore <backups/db/YYYY-MM-DD.sql.gz | local file> [--to mysql://...] [--force]");
    return 2;
  }
  let raw: Readable;
  if (existsSync(source)) raw = createReadStream(source);
  else {
    const env = process.env;
    if (!env.R2_ACCOUNT_ID || !env.R2_ACCESS_KEY_ID || !env.R2_SECRET_ACCESS_KEY) {
      console.error(`${source} isn't a local file, and R2_ACCOUNT_ID, R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY aren't set to fetch it from R2.`);
      return 2;
    }
    const store = new R2BlobStore({
      accountId: env.R2_ACCOUNT_ID,
      accessKeyId: env.R2_ACCESS_KEY_ID,
      secretAccessKey: env.R2_SECRET_ACCESS_KEY,
      bucket: env.R2_BUCKET ?? "divine-union",
      endpoint: r2Endpoint({ accountId: env.R2_ACCOUNT_ID, endpoint: env.R2_S3_ENDPOINT }),
    });
    const res = await store.s3.send(new GetObjectCommand({ Bucket: store.bucket, Key: source }));
    raw = res.Body as Readable;
  }
  const sql = source.endsWith(".gz") ? raw.pipe(createGunzip()) : raw;
  const where = connPartsOf(target);
  console.log(`Restoring ${source} into ${where.database} on ${where.host}:${where.port}${force ? " (--force: its tables are replaced)" : ""}...`);
  const conn = await mysql.createConnection({ uri: target, timezone: "Z" });
  try {
    const { statements } = await restoreDump(conn, sql, { force });
    console.log(`Done: ${statements} statements.`);
    return 0;
  } catch (err) {
    if (err instanceof RestoreRefused) {
      console.error(`Refused: ${err.message}`);
      return 1;
    }
    throw err;
  } finally {
    await conn.end();
  }
}

process.exitCode = await main();
