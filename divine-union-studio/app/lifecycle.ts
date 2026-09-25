// Startup and shutdown for app/main.ts, kept here so tests can reach them.
import { GrammyError } from "grammy";
import { setTimeout as sleep } from "node:timers/promises";

/**
 * Long-polls Telegram until the bot stops. During a deploy the old and new
 * instances overlap for a moment, and Telegram answers the second poller
 * with 409, so it waits for the old one to stop. Once shutdown has begun, a
 * start that fails or is aborted is expected: it ends quietly, so the
 * shutdown can finish releasing leases.
 */
export async function pollTelegram(start: () => Promise<void>, isStopping: () => boolean, retryMs = 5000): Promise<void> {
  while (!isStopping()) {
    try {
      await start();
      return;
    } catch (err) {
      if (isStopping()) return;
      if (!(err instanceof GrammyError && err.error_code === 409)) throw err;
      console.warn(`Another instance is still polling Telegram; retrying in ${retryMs / 1000} seconds.`);
      await sleep(retryMs);
    }
  }
}

export type ShutdownParts = {
  stopJobs(): void;
  stopBot(): Promise<void>;
  stopApp(graceMs: number): Promise<void>;
  closeDb(): Promise<void>;
};

/**
 * Stops polling first, so the new instance can take over, then gives running
 * work its grace period and hands back leases. bot.stop() confirms the update
 * offset with one more Telegram call, which retries for minutes when Telegram
 * is unreachable, so it never holds up the rest.
 */
export async function shutdownSequence(parts: ShutdownParts, graceMs: number, botWaitMs = 5000): Promise<void> {
  parts.stopJobs();
  const botStopped = parts.stopBot().catch((err) => console.error("Telegram stop failed:", err));
  await parts.stopApp(graceMs);
  await Promise.race([botStopped, sleep(botWaitMs, undefined, { ref: false })]);
  await parts.closeDb();
}
