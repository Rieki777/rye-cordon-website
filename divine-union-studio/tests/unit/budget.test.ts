import { afterAll, beforeAll, expect, test } from "vitest";
import { spentTodayUsd, startOfLocalDay } from "../../shared/budget.ts";
import type { Db } from "../../shared/db/client.ts";
import { agentRuns } from "../../shared/db/schema.ts";
import { createTestDb } from "../helpers/db.ts";

let db: Db;
let drop: () => Promise<void>;
beforeAll(async () => ({ db, drop } = await createTestDb()));
afterAll(() => drop());

test("local midnight in Los Angeles, in summer and winter", () => {
  expect(startOfLocalDay(new Date("2026-07-04T18:30:00Z"), "America/Los_Angeles").toISOString()).toBe("2026-07-04T07:00:00.000Z");
  expect(startOfLocalDay(new Date("2026-01-10T05:00:00Z"), "America/Los_Angeles").toISOString()).toBe("2026-01-09T08:00:00.000Z");
});

test("sums only today's runs", async () => {
  const now = new Date("2026-07-04T18:30:00Z");
  await db.insert(agentRuns).values([
    { purpose: "story_brain", model: "m", turns: 1, costUsd: 1.25, outcome: "success", createdAt: new Date("2026-07-04T08:00:00Z") },
    { purpose: "redo", model: "m", turns: 1, costUsd: 0.5, outcome: "success", createdAt: new Date("2026-07-04T18:00:00Z") },
    { purpose: "story_brain", model: "m", turns: 1, costUsd: 9, outcome: "success", createdAt: new Date("2026-07-04T06:59:00Z") },
  ]);
  expect(await spentTodayUsd(db, "America/Los_Angeles", now)).toBeCloseTo(1.75);
});
