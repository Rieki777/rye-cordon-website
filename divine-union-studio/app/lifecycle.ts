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

/** M11: the drain window railway.json sets (drainingSeconds); RAILWAY_DEPLOYMENT_DRAINING_SECONDS overrides it. */
export const DEFAULT_DRAIN_SECONDS = 600;

/**
 * How long running work gets after SIGTERM: the drain window less 30 s for
 * handing back leases, stopping the bot and closing the database. Never under 30 s.
 */
export function shutdownGraceMs(env: NodeJS.ProcessEnv): number {
  const raw = Number(env.RAILWAY_DEPLOYMENT_DRAINING_SECONDS);
  const drain = Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_DRAIN_SECONDS;
  return Math.max(30, drain - 30) * 1000;
}

export type ShutdownParts = {
  stopJobs(): void;
  stopBot(): Promise<void>;
  stopApp(graceMs: number): Promise<void>;
  /**
   * Big-file mode: stop this machine's Bot API server, first logging the bot
   * out of it unless its login lives on a volume. A no-op otherwise.
   */
  releaseTelegram(): Promise<void>;
  closeDb(): Promise<void>;
};

export type ShutdownOptions = {
  /**
   * Big-file mode: keep taking messages while running work finishes. Each
   * deployment runs its own Bot API server, so there is no cloud 409 to make
   * way for, and anything Telegram hands this server is lost if nobody polls it.
   */
  keepPollingWhileDraining?: boolean;
  botWaitMs?: number;
  telegramWaitMs?: number;
};

/**
 * Gives running work its grace period and hands back leases. In cloud mode
 * polling stops first, so the new instance can take over; in big-file mode
 * it stops after the work does. bot.stop() confirms the update offset with
 * one more Telegram call, which retries for minutes when Telegram is
 * unreachable, so it never holds up the rest. The server is released only
 * after running work has sent its last message. Worst case: the grace (the
 * drain window less 30 s) + 10 s for the work, 5 s for the bot, 8 s for the
 * server, inside the watchdog (grace + 25 s), inside the drain window.
 */
export async function shutdownSequence(parts: ShutdownParts, graceMs: number, opts: ShutdownOptions = {}): Promise<void> {
  const { keepPollingWhileDraining = false, botWaitMs = 5000, telegramWaitMs = 8000 } = opts;
  const stopBot = () => parts.stopBot().catch((err) => console.error("Telegram stop failed:", err));
  parts.stopJobs();
  let botStopped: Promise<void>;
  if (keepPollingWhileDraining) {
    await parts.stopApp(graceMs);
    botStopped = stopBot();
  } else {
    botStopped = stopBot();
    await parts.stopApp(graceMs);
  }
  await Promise.race([botStopped, sleep(botWaitMs, undefined, { ref: false })]);
  const released = parts.releaseTelegram().catch((err) => console.error("Releasing Telegram's server failed:", err));
  await Promise.race([released, sleep(telegramWaitMs, undefined, { ref: false })]);
  await parts.closeDb();
}
