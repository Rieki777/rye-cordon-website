import { gte, sql } from "drizzle-orm";
import type { Db } from "./db/client.ts";
import { agentRuns } from "./db/schema.ts";

/**
 * A paid call refused for money: the day's Claude ceiling, or a monthly
 * budget in the ledger (shared/ledger.ts). The work waits; Rye hears once a
 * day per alertKey.
 */
export class BudgetExceeded extends Error {
  readonly alertKey: string;

  constructor(message: string, alertKey: string) {
    super(message);
    this.alertKey = alertKey;
  }
}

export class DailyBudgetExceeded extends BudgetExceeded {
  constructor(message: string, now = new Date()) {
    super(message, `daily-budget:${now.toDateString()}`);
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

export async function spentTodayUsd(db: Db, timeZone: string, now = new Date()): Promise<number> {
  const [row] = await db
    .select({ total: sql<string | null>`SUM(${agentRuns.costUsd})` })
    .from(agentRuns)
    .where(gte(agentRuns.createdAt, startOfLocalDay(now, timeZone)));
  return Number(row?.total ?? 0);
}

export async function assertDailyBudget(db: Db, limitUsd: number, timeZone: string, now = new Date()): Promise<void> {
  const spent = await spentTodayUsd(db, timeZone, now);
  if (spent >= limitUsd) {
    throw new DailyBudgetExceeded(
      `Daily Claude budget reached: $${spent.toFixed(2)} of $${limitUsd.toFixed(2)}. Unattended runs wait until midnight.`,
    );
  }
}
