// The /check jobs line.
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { ageText, jobsCheck } from "../../shared/checks.ts";
import type { Db } from "../../shared/db/client.ts";
import { jobs } from "../../shared/db/schema.ts";
import { claim, enqueue, fail } from "../../shared/jobs.ts";
import { createTestDb } from "../helpers/db.ts";

let db: Db;
let drop: () => Promise<void>;
beforeAll(async () => ({ db, drop } = await createTestDb()));
afterAll(() => drop());
beforeEach(async () => {
  await db.delete(jobs);
});

const now = new Date("2026-11-17T12:00:00Z");

test("counts by status and names the oldest queued job", async () => {
  await enqueue(db, { kind: "cut", subject: "01J8X0000000000000000000AA", idempotencyKey: "cut:a:0" }, new Date(now.getTime() - 12 * 60_000));
  await enqueue(db, { kind: "transcribe", subject: "01J8X0000000000000000000BB", idempotencyKey: "transcribe:b:0" }, now);
  const check = jobsCheck(db, () => now);
  expect(check.name).toBe("jobs");
  expect(await check.run()).toBe("2 queued, 0 running, 0 done, 0 failed, 0 dead; oldest queued: cut on 01J8X0000000000000000000AA, 12 min");
});

test("fails on dead jobs and on leases nobody reclaimed", async () => {
  await enqueue(db, { kind: "redo", subject: "c-1", idempotencyKey: "redo:c-1:0", maxAttempts: 1 }, now);
  const job = (await claim(db, { kinds: ["redo"], leaseMs: 60_000, now }))!;
  await fail(db, job, "boom", { now });
  await enqueue(db, { kind: "cut", subject: "u-2", idempotencyKey: "cut:u-2:0" }, now);
  await claim(db, { kinds: ["cut"], leaseMs: 60_000, now });
  await expect(jobsCheck(db, () => new Date(now.getTime() + 5 * 60_000)).run()).rejects.toThrow(
    "0 queued, 1 running, 0 done, 0 failed, 1 dead; nothing queued; dead: redo on c-1; 1 running past their lease",
  );
});

test("ages read the way Rye says them", () => {
  expect(ageText(20_000)).toBe("under a minute");
  expect(ageText(12 * 60_000)).toBe("12 min");
  expect(ageText(5 * 3_600_000)).toBe("5 h");
  expect(ageText(3 * 86_400_000)).toBe("3 days");
});
