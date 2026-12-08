import { drizzle, type MySql2Database } from "drizzle-orm/mysql2";
import { migrate } from "drizzle-orm/mysql2/migrator";
import mysql from "mysql2/promise";
import { fileURLToPath } from "node:url";
import * as schema from "./schema.ts";

export type Db = MySql2Database<typeof schema>;
/** A transaction on the db. */
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
/** The db or a transaction on it: for writes that must land together, such as a gate's decision. */
export type Conn = Db | Tx;

/** LOW: connections per process (DB_POOL_SIZE). Five ran short once every kind had its own loop. */
export const DEFAULT_POOL_SIZE = 10;

export function makeDb(url: string, connectionLimit = DEFAULT_POOL_SIZE): { db: Db; pool: mysql.Pool } {
  // timezone "Z": JS Dates go in and come out as UTC.
  const pool = mysql.createPool({ uri: url, timezone: "Z", connectionLimit });
  const db = drizzle(pool, { schema, mode: "default" });
  return { db, pool };
}

const MIGRATIONS_DIR = fileURLToPath(new URL("../../drizzle/", import.meta.url));

/** Applies any migrations the database hasn't seen. Runs at every boot and in every test database. */
export async function migrateDb(db: Db): Promise<void> {
  await migrate(db, { migrationsFolder: MIGRATIONS_DIR });
}

/**
 * migrateDb for boot, when studio-api, studio-worker and studio-render all
 * start from the same deploy at once: a MySQL named lock lets one migrate
 * while the others wait, then find nothing left to apply. The migration
 * runs on the connection that holds the lock, so the lock covers it exactly.
 */
export async function migrateDbLocked(pool: mysql.Pool, waitSeconds = 300): Promise<void> {
  const conn = await pool.getConnection();
  try {
    const [rows] = await conn.query("SELECT GET_LOCK('divine_union_migrate', ?) AS got", [waitSeconds]);
    if ((rows as { got: number | null }[])[0]?.got !== 1) throw new Error(`Another process held the migration lock for over ${waitSeconds} s`);
    try {
      await migrateDb(drizzle(conn, { schema, mode: "default" }));
    } finally {
      await conn.query("SELECT RELEASE_LOCK('divine_union_migrate')");
    }
  } finally {
    conn.release();
  }
}
