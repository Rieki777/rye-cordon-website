// Stage metrics: per lane and stage, how often Rye approves the first time,
// how often he asks for a Redo, how long a decision takes, and what an
// approved piece costs. Read from the stage_metrics view over the gates.
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import type { Db } from "../../shared/db/client.ts";
import { gates } from "../../shared/db/schema.ts";
import { costPerPiece, stageMetricsFor, summarize, type StageDecision } from "../../shared/metrics.ts";
import { createTestDb } from "../helpers/db.ts";

let db: Db;
let drop: () => Promise<void>;
beforeAll(async () => ({ db, drop } = await createTestDb()));
afterAll(() => drop());
beforeEach(async () => {
  await db.delete(gates);
});

const T = (iso: string) => new Date(`2026-11-${iso}Z`);
let n = 0;
async function gate(over: Partial<typeof gates.$inferInsert>): Promise<void> {
  n++;
  await db.insert(gates).values({
    id: `01J8X00000000000000000${String(n).padStart(4, "0")}`,
    laneId: "divine-union",
    kind: "clip_review",
    subjectRef: `clip-${n}`,
    status: "approved",
    version: 1,
    openedAt: T("10T10:00:00.000"),
    decidedAt: T("10T10:10:00.000"),
    ...over,
  });
}

test("the math: first-pass approve rate, redo rate, median and mean time to decide", () => {
  const d = (over: Partial<StageDecision>): StageDecision => ({
    gateId: "g",
    lane: "regen-civics",
    stage: "clip_review",
    subject: "s",
    status: "approved",
    firstPass: 1,
    openedAt: T("10T00:00:00.000"),
    decidedAt: T("10T00:01:00.000"),
    decisionSec: 60,
    ...over,
  });
  const [s] = summarize([
    d({ subject: "a", status: "redo", decisionSec: 60 }),
    d({ subject: "a", status: "approved", firstPass: 0, decisionSec: 120 }),
    d({ subject: "b", status: "approved", decisionSec: 30 }),
    d({ subject: "c", status: "killed", decisionSec: 600 }),
  ]);
  expect(s).toEqual({
    lane: "regen-civics",
    stage: "clip_review",
    decisions: 4,
    pieces: 3,
    firstPassApproved: 1,
    approved: 2,
    redos: 1,
    killed: 1,
    firstPassApproveRate: 1 / 3,
    redoRate: 1 / 4,
    medianDecisionSec: 90,
    meanDecisionSec: 202.5,
  });
  expect(summarize([])).toEqual([]);
  expect(costPerPiece(3, 4)).toBe(0.75);
  expect(costPerPiece(3, 0)).toBeNull();
});

test("from the gates: per lane and stage, in the range, first pass is the subject's first decided gate", async () => {
  // Divine Union clips: one approved at once, one Redo then approved, one killed after an hour.
  await gate({ subjectRef: "du-1" });
  await gate({ subjectRef: "du-2", status: "redo", decidedAt: T("10T10:05:00.000") });
  await gate({ subjectRef: "du-2", openedAt: T("10T11:00:00.000"), decidedAt: T("10T11:01:00.000") });
  await gate({ subjectRef: "du-3", status: "killed", decidedAt: T("10T11:00:00.000") });
  // Not decisions: an open card and an expired one.
  await gate({ subjectRef: "du-4", status: "open", decidedAt: null });
  await gate({ subjectRef: "du-5", status: "expired" });
  // Another stage, another lane, and a decision outside the range.
  await gate({ subjectRef: "du-long", kind: "longform_review" });
  await gate({ subjectRef: "seeds-1", laneId: "regen-civics" });
  await gate({ subjectRef: "du-old", openedAt: T("01T10:00:00.000"), decidedAt: T("01T10:10:00.000") });

  const range = { from: T("05T00:00:00.000"), to: T("20T00:00:00.000") };
  const du = await stageMetricsFor(db, { lane: "divine-union", ...range });
  expect(du.map((s) => [s.stage, s.decisions, s.pieces, s.firstPassApproved, s.redos, s.medianDecisionSec])).toEqual([
    // Decisions took 60, 300, 600 and 3600 seconds.
    ["clip_review", 4, 3, 1, 1, 450],
    ["longform_review", 1, 1, 1, 0, 600],
  ]);
  expect(du[0]?.firstPassApproveRate).toBeCloseTo(1 / 3);
  expect(du[0]?.redoRate).toBeCloseTo(1 / 4);
  const all = await stageMetricsFor(db, range);
  expect(all.map((s) => [s.lane, s.stage])).toEqual([
    ["divine-union", "clip_review"],
    ["divine-union", "longform_review"],
    ["regen-civics", "clip_review"],
  ]);
});
