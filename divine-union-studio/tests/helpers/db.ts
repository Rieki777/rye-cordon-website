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
export async function createTestDb(): Promise<{ db: Db; url: string; drop: () => Promise<void> }> {
  const name = `t_${process.pid}_${Date.now()}_${counter++}`;
  await admin((c) => c.query(`CREATE DATABASE \`${name}\``));
  const url = `mysql://${inject("mysqlUser")}@127.0.0.1:${inject("mysqlPort")}/${name}`;
  const { db, pool } = makeDb(url);
  await migrateDb(db);
  return {
    db,
    // C1: the backup test dumps and restores through this.
    url,
    drop: async () => {
      await pool.end();
      await admin((c) => c.query(`DROP DATABASE \`${name}\``));
    },
  };
}
