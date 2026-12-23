/*
 * What Media asks for from far away: YouTube's list of his films, the lists
 * kept in the bucket, a film's view count. Far away can be slow, silent or
 * empty, and nobody on the page should feel it. So for each of them:
 *
 * - whoever asks is given what is here, at once, and it is asked again behind them;
 * - only while nothing has ever come does anyone wait, and never longer than `wait`;
 * - one question is in the air at a time, however many people ask;
 * - a question that fails, or takes longer than `limit`, leaves the last good
 *   answer in its place and is asked again after `retry`.
 */

/** `p`, or an error once this many milliseconds have gone by */
export function within<T>(ms: number, p: Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`no answer in ${ms / 1000} seconds`)), ms);
    p.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

export interface Remembered<T> {
  /** the last good answer, or undefined when none has come yet. Never throws. */
  get(): Promise<T | undefined>;
  /** the last good answer, without asking for a newer one */
  readonly last: T | undefined;
  /** an answer nobody had to ask for: what was just saved */
  put(value: T): void;
}

export function remember<T>(
  /** its name, for the log */
  what: string,
  ask: () => Promise<T>,
  /** all in milliseconds; `good` is how long an answer stays fresh */
  { good, retry, wait = 4000, limit = 10_000 }: { good: number; retry: number; wait?: number; limit?: number },
): Remembered<T> {
  let last: T | undefined;
  let askAt = 0;
  let asking: Promise<void> | null = null;
  // an answer that was asked for before a put() is older than what was put
  let puts = 0;

  const refresh = () => {
    if (asking) return asking;
    const before = puts;
    asking = within(limit, Promise.resolve().then(ask))
      .then(
        (value) => {
          if (puts !== before) return;
          last = value;
          askAt = Date.now() + good;
        },
        (e: unknown) => {
          askAt = Date.now() + retry;
          console.warn(`[Reel] ${what}: ${e instanceof Error ? e.message : String(e)}. Asking again in ${Math.round(retry / 1000)} seconds.`);
        },
      )
      .finally(() => {
        asking = null;
      });
    return asking;
  };

  return {
    get last() {
      return last;
    },
    put(value) {
      puts++;
      last = value;
      askAt = Date.now() + good;
    },
    async get() {
      if (Date.now() >= askAt) {
        const asked = refresh();
        // the question goes on by itself after this: its answer is there for the next one who asks
        if (last === undefined) await within(wait, asked).catch(() => {});
      }
      return last;
    },
  };
}
