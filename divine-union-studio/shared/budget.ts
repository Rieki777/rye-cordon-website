/**
 * A paid call refused for money: the day's Claude ceiling, a monthly budget
 * or an order's budget in the ledger (shared/ledger.ts). The work waits, never
 * fails: the job defers to retryAt and the attempt doesn't count
 * (app/worker.ts). Rye hears once a day per alertKey.
 */
export class BudgetExceeded extends Error {
  readonly alertKey: string;
  /** When the work looks again: the next day's window for the day's ceiling, sooner for a budget Rye can raise. Null: the caller's usual wait. */
  readonly retryAt: Date | null;

  constructor(message: string, alertKey: string, retryAt: Date | null = null) {
    super(message);
    this.alertKey = alertKey;
    this.retryAt = retryAt;
  }
}

export class DailyBudgetExceeded extends BudgetExceeded {
  constructor(message: string, now = new Date(), retryAt: Date | null = null) {
    super(message, `daily-budget:${now.toDateString()}`, retryAt);
  }
}

/** Midnight in `timeZone`, as a UTC instant. */
export function startOfLocalDay(now: Date, timeZone: string): Date {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  const wallAsUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second),
  );
  const offsetMs = wallAsUtc - Math.floor(now.getTime() / 1000) * 1000;
  return new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day)) - offsetMs);
}

/** Midnight at the start of the next day in `timeZone`. 36 hours after today's midnight is always inside tomorrow, whatever a clock change does. */
export function startOfNextLocalDay(now: Date, timeZone: string): Date {
  const inside = new Date(startOfLocalDay(now, timeZone).getTime() + 36 * 3_600_000);
  const guess = startOfLocalDay(inside, timeZone);
  // startOfLocalDay uses the offset at the instant it is given; on a day the
  // clocks change, midnight had the other one. Take the guess, or the hour
  // either side of it, whichever is midnight on that day.
  const wall = (d: Date) =>
    new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(d);
  const day = wall(inside).split(",")[0];
  for (const shift of [0, 3_600_000, -3_600_000]) {
    const t = new Date(guess.getTime() + shift);
    if (wall(t) === `${day}, 00:00`) return t;
  }
  return guess;
}

// The day's Claude spend and its ceiling are the ledger's now (shared/ledger.ts
// spentTodayUsd, and reserve() under its lock), so concurrent runs can't all
// fit in the same last dollars (red team H4, 2026-11-19).
