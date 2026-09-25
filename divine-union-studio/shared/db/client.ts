import { drizzle, type MySql2Database } from "drizzle-orm/mysql2";
import { migrate } from "drizzle-orm/mysql2/migrator";
import mysql from "mysql2/promise";
import { fileURLToPath } from "node:url";
import * as schema from "./schema.ts";

export type Db = MySql2Database<typeof schema>;

export function makeDb(url: string): { db: Db; pool: mysql.Pool } {
  // timezone "Z": JS Dates go in and come out as UTC.
  const pool = mysql.createPool({ uri: url, timezone: "Z", connectionLimit: 5 });
  const db = drizzle(pool, { schema, mode: "default" });
  return { db, pool };
}

const MIGRATIONS_DIR = fileURLToPath(new URL("../../drizzle/", import.meta.url));

/** Applies any migrations the database hasn't seen. Runs at every boot and in every test database. */
export async function migrateDb(db: Db): Promise<void> {
  await migrate(db, { migrationsFolder: MIGRATIONS_DIR });
}
