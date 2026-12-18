import { afterAll, beforeAll, expect, test } from "vitest";
import { startOfLocalDay, startOfNextLocalDay } from "../../shared/budget.ts";
import { DEFAULT_MONTHLY_BUDGETS } from "../../shared/config.ts";
import type { Db } from "../../shared/db/client.ts";
import { reserve, settle, spentTodayUsd } from "../../shared/ledger.ts";
import { createTestDb } from "../helpers/db.ts";

let db: Db;
let drop: () => Promise<void>;
beforeAll(async () => ({ db, drop } = await createTestDb()));
afterAll(() => drop());

test("local midnight in Los Angeles, in summer and winter", () => {
  expect(startOfLocalDay(new Date("2026-07-04T18:30:00Z"), "America/Los_Angeles").toISOString()).toBe("2026-07-04T07:00:00.000Z");
  expect(startOfLocalDay(new Date("2026-01-10T05:00:00Z"), "America/Los_Angeles").toISOString()).toBe("2026-01-09T08:00:00.000Z");
});

test("the next day's midnight, across a clock change", () => {
  // November 1, 2026 is a 25-hour day in Los Angeles; March 8, 2026 a 23-hour one.
  expect(startOfNextLocalDay(new Date("2026-11-01T23:30:00-08:00"), "America/Los_Angeles").toISOString()).toBe("2026-11-02T08:00:00.000Z");
  expect(startOfNextLocalDay(new Date("2026-03-07T23:30:00-08:00"), "America/Los_Angeles").toISOString()).toBe("2026-03-08T08:00:00.000Z");
  expect(startOfNextLocalDay(new Date("2026-03-08T23:30:00-07:00"), "America/Los_Angeles").toISOString()).toBe("2026-03-09T07:00:00.000Z");
});

test("sums only today's Claude calls, open ones at their caps", async () => {
  const now = new Date("2026-07-04T18:30:00Z");
  const deps = { db, timeZone: "America/Los_Angeles", budgets: DEFAULT_MONTHLY_BUDGETS };
  const paid = async (key: string, usd: number, at: string, provider = "anthropic") =>
    settle(db, (await reserve(deps, { lane: "divine-union", provider, estimateUsd: usd, key }, new Date(at))).key, usd);
  await paid("a", 1.25, "2026-07-04T08:00:00Z");
  await paid("b", 0.5, "2026-07-04T18:00:00Z");
  await paid("yesterday", 9, "2026-07-04T06:59:00Z");
  await paid("dg", 3, "2026-07-04T18:00:00Z", "deepgram");
  await reserve(deps, { lane: "divine-union", provider: "anthropic", estimateUsd: 2, key: "in-flight" }, new Date("2026-07-04T18:10:00Z"));
  expect(await spentTodayUsd(db, "America/Los_Angeles", now)).toBeCloseTo(3.75);
});
