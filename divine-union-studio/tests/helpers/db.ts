import mysql from "mysql2/promise";
import { inject } from "vitest";
import { makeDb, migrateDb, type Db } from "../../shared/db/client.ts";

let counter = 0;

async function admin<T>(fn: (conn: mysql.Connection) => Promise<T>): Promise<T> {
  const conn = await mysql.createConnection({ host: "127.0.0.1", port: inject("mysqlPort"), user: inject("mysqlUser") });
  try {
    return await fn(conn);
  } finally {
    await conn.end();
  }
}

/** A fresh, migrated database for one test file. */
export async function createTestDb(): Promise<{ db: Db; drop: () => Promise<void> }> {
  const name = `t_${process.pid}_${Date.now()}_${counter++}`;
  await admin((c) => c.query(`CREATE DATABASE \`${name}\``));
  const { db, pool } = makeDb(`mysql://${inject("mysqlUser")}@127.0.0.1:${inject("mysqlPort")}/${name}`);
  await migrateDb(db);
  return {
    db,
    drop: async () => {
      await pool.end();
      await admin((c) => c.query(`DROP DATABASE \`${name}\``));
    },
  };
}
