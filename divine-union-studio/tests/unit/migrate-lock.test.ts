// WP 0.5: three services boot from one deploy at once; only one migrates.
import mysql from "mysql2/promise";
import { readFileSync } from "node:fs";
import { expect, inject, test } from "vitest";
import { migrateDbLocked } from "../../shared/db/client.ts";

const JOURNAL = JSON.parse(readFileSync(new URL("../../drizzle/meta/_journal.json", import.meta.url), "utf8")) as { entries: unknown[] };
const base = () => `mysql://${inject("mysqlUser")}@127.0.0.1:${inject("mysqlPort")}`;

async function withFreshDb(fn: (url: string, admin: mysql.Connection, name: string) => Promise<void>): Promise<void> {
  const name = `t_lock_${process.pid}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const admin = await mysql.createConnection(`${base()}/`);
  await admin.query(`CREATE DATABASE \`${name}\``);
  try {
    await fn(`${base()}/${name}`, admin, name);
  } finally {
    await admin.query(`DROP DATABASE \`${name}\``);
    await admin.end();
  }
}

const applied = async (admin: mysql.Connection, name: string) =>
  ((await admin.query(`SELECT COUNT(*) AS n FROM \`${name}\`.__drizzle_migrations`))[0] as { n: number }[])[0]?.n;

test("processes migrating the same fresh database at once all boot, and every migration applies once", async () => {
  await withFreshDb(async (url, admin, name) => {
    // One pool per "service", as on Railway.
    const pools = [1, 2, 3].map(() => mysql.createPool({ uri: url, timezone: "Z", connectionLimit: 5 }));
    try {
      await Promise.all(pools.map((pool) => migrateDbLocked(pool)));
      expect(await applied(admin, name)).toBe(JOURNAL.entries.length);
    } finally {
      for (const pool of pools) await pool.end();
    }
  });
});

test("the migration runs on the connection that holds the lock", async () => {
  await withFreshDb(async (url, admin, name) => {
    // With one connection, a migration on any other connection would wait forever for it.
    const pool = mysql.createPool({ uri: url, timezone: "Z", connectionLimit: 1, queueLimit: 0 });
    try {
      await migrateDbLocked(pool);
      expect(await applied(admin, name)).toBe(JOURNAL.entries.length);
    } finally {
      await pool.end();
    }
  });
}, 20_000);
