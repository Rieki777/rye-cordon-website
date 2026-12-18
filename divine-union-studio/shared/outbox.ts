// M10: Rye's messages that Telegram refused, kept and sent again. A send
// that fails (Telegram down, a 502, the Bot API server restarting) goes in the
// outbox table instead of being lost, and every process's housekeeping sends
// what is due, oldest first, with doubling waits (30 s up to an hour). A row
// is claimed by pushing its time out before the send, so two processes never
// send the same one; a sent row is deleted.
//
// Only plain text lines go through here (failures, alerts). A card with
// buttons, or a message whose id a caller keeps, is sent directly: its id
// matters at the moment it is sent.
import { and, asc, eq, lte, sql } from "drizzle-orm";
import type { Db } from "./db/client.ts";
import { outbox } from "./db/schema.ts";
import { backoffMs } from "./jobs.ts";
import type { Messenger } from "./messenger.ts";

/** How long a claimed row is held before another process may try it (a send that hung). */
const CLAIM_MS = 2 * 60_000;
const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err)).slice(0, 1000);

/** Sends now; if Telegram refuses, keeps it to send later. The message id, or null when kept. Never throws for a failed send. */
export async function sendOrKeep(deps: { db: Db; messenger: Messenger }, text: string, now = new Date()): Promise<number | null> {
  try {
    return await deps.messenger.send(text);
  } catch (err) {
    await keep(deps.db, text, err, now);
    console.error(`A message to Rye didn't send; it's kept and sent again: ${errorText(err)}`);
    return null;
  }
}

/** Keeps a message that failed to send. */
export async function keep(db: Db, text: string, err: unknown, now = new Date()): Promise<void> {
  await db.insert(outbox).values({ text, attempts: 1, lastError: errorText(err), nextAt: new Date(now.getTime() + backoffMs(1)), createdAt: now });
}

/** Sends every kept message that is due. Returns how many went out. */
export async function flushOutbox(db: Db, messenger: Messenger, now = new Date(), limit = 20): Promise<number> {
  const due = await db.select().from(outbox).where(lte(outbox.nextAt, now)).orderBy(asc(outbox.id)).limit(limit);
  let sent = 0;
  for (const row of due) {
    // Claim it: only the process that moved its time sends it.
    const claimed = await db
      .update(outbox)
      .set({ nextAt: new Date(now.getTime() + CLAIM_MS) })
      .where(and(eq(outbox.id, row.id), eq(outbox.nextAt, row.nextAt)));
    if ((claimed as unknown as [{ affectedRows: number }])[0].affectedRows !== 1) continue;
    try {
      await messenger.send(row.text);
      await db.delete(outbox).where(eq(outbox.id, row.id));
      sent++;
    } catch (err) {
      const attempts = row.attempts + 1;
      await db
        .update(outbox)
        .set({ attempts: sql`${outbox.attempts} + 1`, lastError: errorText(err), nextAt: new Date(now.getTime() + backoffMs(attempts)) })
        .where(eq(outbox.id, row.id));
      // Telegram is still down: the rest wait for the next pass.
      break;
    }
  }
  return sent;
}

/** Kept messages not yet sent, for /status. */
export async function outboxWaiting(db: Db): Promise<number> {
  const [row] = await db.select({ n: sql<number>`COUNT(*)` }).from(outbox);
  return Number(row?.n ?? 0);
}
