// A tiny key-value table for facts the app keeps between runs.
import { eq } from "drizzle-orm";
import type { Db } from "./db/client.ts";
import { appState } from "./db/schema.ts";

export async function getState(db: Db, key: string): Promise<string | null> {
  const [row] = await db.select().from(appState).where(eq(appState.key, key));
  return row?.value ?? null;
}

export async function setState(db: Db, key: string, value: string): Promise<void> {
  await db.insert(appState).values({ key, value }).onDuplicateKeyUpdate({ set: { value } });
}

export async function deleteState(db: Db, key: string): Promise<void> {
  await db.delete(appState).where(eq(appState.key, key));
}
