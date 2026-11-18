// WP 0.5: three services boot from one deploy at once; only one migrates.
import mysql from "mysql2/promise";
import { readFileSync } from "node:fs";
import { expect, inject, test } from "vitest";
import { makeDb, migrateDbLocked } from "../../shared/db/client.ts";

const JOURNAL = JSON.parse(readFileSync(new URL("../../drizzle/meta/_journal.json", import.meta.url), "utf8")) as { entries: unknown[] };

test("processes migrating the same fresh database at once all boot, and every migration applies once", async () => {
  const base = `mysql://${inject("mysqlUser")}@127.0.0.1:${inject("mysqlPort")}`;
  const name = `t_lock_${process.pid}_${Date.now()}`;
  const admin = await mysql.createConnection(`${base}/`);
  await admin.query(`CREATE DATABASE \`${name}\``);
  // One pool per "service", as on Railway.
  const services = [makeDb(`${base}/${name}`), makeDb(`${base}/${name}`), makeDb(`${base}/${name}`)];
  try {
    await Promise.all(services.map(({ db, pool }) => migrateDbLocked(db, pool)));
    const [rows] = await admin.query(`SELECT COUNT(*) AS n FROM \`${name}\`.__drizzle_migrations`);
    expect((rows as { n: number }[])[0]?.n).toBe(JOURNAL.entries.length);
  } finally {
    for (const { pool } of services) await pool.end();
    await admin.query(`DROP DATABASE \`${name}\``);
    await admin.end();
  }
});
