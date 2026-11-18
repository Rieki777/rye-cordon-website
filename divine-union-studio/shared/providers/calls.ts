// The provider_calls table: one row per paid provider call, keyed by the
// caller's idempotency key. The only writer of `provider_calls`.
import { and, eq, inArray, lt, or } from "drizzle-orm";
import type { Db } from "../db/client.ts";
import { PROVIDER_CALL_STATUSES, providerCalls } from "../db/schema.ts";

export type ProviderCall = typeof providerCalls.$inferSelect;
export type CallStatus = (typeof PROVIDER_CALL_STATUSES)[number];

const affected = (res: unknown): number => (res as [{ affectedRows: number }])[0].affectedRows;

export function isDuplicateKey(err: unknown): boolean {
  const e = err as { code?: string; cause?: { code?: string } } | null;
  return e?.code === "ER_DUP_ENTRY" || e?.cause?.code === "ER_DUP_ENTRY";
}

export async function callByKey(db: Db, key: string): Promise<ProviderCall | null> {
  const [row] = await db.select().from(providerCalls).where(eq(providerCalls.idempotencyKey, key));
  return row ?? null;
}

export async function callById(db: Db, id: string): Promise<ProviderCall | null> {
  const [row] = await db.select().from(providerCalls).where(eq(providerCalls.id, id));
  return row ?? null;
}

export type NewCall = Omit<typeof providerCalls.$inferInsert, "status" | "attempts" | "createdAt" | "updatedAt">;

/**
 * A new attempt, as `submitting`. With `replacing`, the row of an earlier
 * attempt that spent nothing (refused, rate limited, interrupted) is taken
 * over, only if it is still in that status. Throws ER_DUP_ENTRY, or returns
 * false, when another run got there first.
 */
export async function beginAttempt(db: Db, call: NewCall, now: Date, replacing: ProviderCall | null): Promise<boolean> {
  if (!replacing) {
    await db.insert(providerCalls).values({ ...call, status: "submitting", attempts: 1, createdAt: now, updatedAt: now });
    return true;
  }
  const { id: _id, idempotencyKey: _key, ...rest } = call;
  const res = await db
    .update(providerCalls)
    .set({
      ...rest,
      status: "submitting",
      attempts: replacing.attempts + 1,
      providerJobId: null,
      handle: null,
      error: null,
      errorKind: null,
      errorStatus: null,
      costUsd: null,
      submittedAt: null,
      deadlineAt: null,
      finishedAt: null,
      updatedAt: now,
    })
    .where(and(eq(providerCalls.id, replacing.id), eq(providerCalls.status, replacing.status), eq(providerCalls.updatedAt, replacing.updatedAt)));
  return affected(res) === 1;
}

/** Moves a row on, only from the statuses given. True if this write won. */
export async function updateCall(
  db: Db,
  id: string,
  from: readonly CallStatus[],
  set: Partial<typeof providerCalls.$inferInsert>,
  now: Date,
): Promise<boolean> {
  const res = await db
    .update(providerCalls)
    .set({ ...set, updatedAt: now })
    .where(and(eq(providerCalls.id, id), inArray(providerCalls.status, [...from])));
  return affected(res) === 1;
}

/** Takes back a row this run just made, when nothing was sent (the reserve refused). */
export async function deleteSubmitting(db: Db, id: string): Promise<void> {
  await db.delete(providerCalls).where(and(eq(providerCalls.id, id), eq(providerCalls.status, "submitting")));
}

/** Rows still `submitting` since before `before`: runs that died mid-submit. */
export async function staleSubmitting(db: Db, before: Date, limit = 50): Promise<ProviderCall[]> {
  return db
    .select()
    .from(providerCalls)
    .where(and(eq(providerCalls.status, "submitting"), lt(providerCalls.updatedAt, before)))
    .limit(limit);
}

/** A running call's poller is alive: the sweep leaves it alone. */
export async function touchCall(db: Db, id: string, now: Date): Promise<void> {
  await db.update(providerCalls).set({ updatedAt: now }).where(eq(providerCalls.id, id));
}

/** An inline call whose poller has been quiet this long is adopted by a provider_poll job. */
export const QUIET_MS = 10 * 60_000;

/**
 * Running calls a provider_poll job should be polling: every job-mode one,
 * and inline ones whose poller went quiet (it crashed and nobody retried).
 * Adopted inline calls switch to job mode.
 */
export async function callsToPoll(db: Db, now: Date, limit = 50): Promise<ProviderCall[]> {
  const quiet = new Date(now.getTime() - QUIET_MS);
  const rows = await db
    .select()
    .from(providerCalls)
    .where(
      and(
        eq(providerCalls.status, "running"),
        or(eq(providerCalls.mode, "job"), and(eq(providerCalls.mode, "inline"), lt(providerCalls.updatedAt, quiet))),
      ),
    )
    .limit(limit);
  for (const row of rows.filter((r) => r.mode === "inline")) {
    await db.update(providerCalls).set({ mode: "job" }).where(and(eq(providerCalls.id, row.id), eq(providerCalls.mode, "inline")));
  }
  return rows;
}
