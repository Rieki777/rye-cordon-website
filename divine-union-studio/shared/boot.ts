// H8: a boot that can't reach the database doesn't die silently. The database
// connection and the migrations are retried in-process with backoff; after
// BOOT_ALERT_AFTER_MS of failing, Rye hears once on Telegram, and the retries
// go on until it is up (Railway's healthcheck keeps the old deployment serving
// meanwhile, since /health only answers once boot is done).
//
// The alert is one bare Bot API call to the configured local Bot API server
// (DU_TELEGRAM_API_ROOT), never to Telegram's cloud server: once the bot runs
// in big-file mode, a cloud call with its token pulls it off its own server
// (CLAUDE.md). With no local server configured, the alert is skipped and only
// the log and Sentry have it.
import { setTimeout as sleep } from "node:timers/promises";

export const BOOT_ALERT_AFTER_MS = 3 * 60_000;
const FIRST_DELAY_MS = 1000;
const MAX_DELAY_MS = 30_000;

export type RetryOptions = {
  /** Called once, after alertAfterMs of failures, with the latest error. */
  onLongWait?: (err: unknown, waitedMs: number) => Promise<void> | void;
  alertAfterMs?: number;
  firstDelayMs?: number;
  maxDelayMs?: number;
  now?: () => number;
  wait?: (ms: number) => Promise<void>;
  log?: (line: string) => void;
};

/** Runs fn until it resolves, doubling the wait between tries up to maxDelayMs. */
export async function retryUntilUp<T>(what: string, fn: () => Promise<T>, opts: RetryOptions = {}): Promise<T> {
  const {
    alertAfterMs = BOOT_ALERT_AFTER_MS,
    firstDelayMs = FIRST_DELAY_MS,
    maxDelayMs = MAX_DELAY_MS,
    now = Date.now,
    wait = (ms) => sleep(ms),
    log = (line) => console.error(line),
  } = opts;
  const started = now();
  let delay = firstDelayMs;
  let alerted = false;
  for (let attempt = 1; ; attempt++) {
    try {
      const out = await fn();
      if (attempt > 1) log(`${what}: up after ${attempt} tries (${Math.round((now() - started) / 1000)} s).`);
      return out;
    } catch (err) {
      const waited = now() - started;
      log(`${what} failed (try ${attempt}, ${Math.round(waited / 1000)} s so far): ${err instanceof Error ? err.message : String(err)}. Trying again in ${Math.round(delay / 1000)} s.`);
      if (!alerted && waited >= alertAfterMs) {
        alerted = true;
        try {
          await opts.onLongWait?.(err, waited);
        } catch (alertErr) {
          log(`The boot alert couldn't be sent: ${alertErr instanceof Error ? alertErr.message : String(alertErr)}`);
        }
      }
      await wait(delay);
      delay = Math.min(maxDelayMs, delay * 2);
    }
  }
}

/**
 * One message to Rye through a local Bot API server, with no grammY and no
 * database (both may be what's down). False, and no call at all, without
 * apiRoot: never Telegram's cloud server.
 */
export async function bareAlert(
  opts: { apiRoot: string | null; token: string; chatId: number; text: string; timeoutMs?: number },
  fetchFn: typeof fetch = fetch,
): Promise<boolean> {
  if (!opts.apiRoot) return false;
  const res = await fetchFn(`${opts.apiRoot.replace(/\/+$/, "")}/bot${opts.token}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: opts.chatId, text: opts.text }),
    signal: AbortSignal.timeout(opts.timeoutMs ?? 10_000),
  });
  if (!res.ok) throw new Error(`the Bot API server answered ${res.status}`);
  return true;
}
