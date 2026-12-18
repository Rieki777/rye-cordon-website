// QA M1 (fix-flow, 2026-11-19): one lane's planner failing its checks twice
// no longer kills the whole order. Its bad pieces are skipped (or the lane is,
// when nothing of it passes) with a plain note on the card, and the rest is
// planned. Errors Rye sees name plan numbers, never the checks' dry 1000s.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import type { Db } from "../../shared/db/client.ts";
import { agentRuns, gates, lessons, orderFiles, orderPlans, orders, spendLedger, transcripts, uploads } from "../../shared/db/schema.ts";
import { getOrder } from "../../shared/orders.ts";
import { planOrder, type PlanDeps } from "../../stations/10-plan/plan.ts";
import { plainPieceError, renumberDry, skipNote } from "../../stations/10-plan/plan-notes.ts";
import { testConfig } from "../helpers/config.ts";
import { createTestDb } from "../helpers/db.ts";
import { FakeAgent, success } from "../helpers/fake-agent.ts";
import { MemoryBlobStore } from "../helpers/fake-storage.ts";
import { FakeMessenger } from "../helpers/fake-telegram.ts";
import { ORDER_ID, SOURCE_A, SOURCE_B, longTranscript, modelPiece, routeOut, seedOrder } from "../helpers/order-plans.ts";

let db: Db;
let drop: () => Promise<void>;
beforeAll(async () => ({ db, drop } = await createTestDb()));
afterAll(() => drop());

let blobs: MemoryBlobStore;
let agent: FakeAgent;
let messenger: FakeMessenger;
const deps = (): PlanDeps => ({ db, blobs, agent, messenger, config: testConfig() });
beforeEach(async () => {
  for (const t of [orders, orderFiles, uploads, transcripts, orderPlans, gates, lessons, agentRuns, spendLedger]) await db.delete(t);
  blobs = new MemoryBlobStore();
  agent = new FakeAgent();
  messenger = new FakeMessenger();
});

const lanePlan = (pieces: unknown[]) => success({ pieces, shoot_list: [], questions: [], deferred: [] }, 0.2, 2);
const threadsShorts = modelPiece({ intent: "Pirate fun", platforms: ["threads"], length_sec: { min: 3, max: 20 } });

test("the note's words: no piece number, no platform id, plain", () => {
  expect(plainPieceError("piece 1003: Regen Civics does not post to Threads (threads)")).toBe("Regen Civics doesn't post to Threads");
  expect(skipNote("Regen Civics", ["piece 4: Regen Civics does not post to Threads (threads)", "piece 5: Regen Civics does not post to Threads (threads)"])).toBe("Regen Civics pieces skipped: Regen Civics doesn't post to Threads");
  expect(renumberDry("piece 1000: no source; piece 1002: no source", 4)).toBe("piece 4: no source; piece 6: no source");
  expect(renumberDry("piece 1000: no source", undefined)).toBe("a piece: no source");
});

// The Rye lane folded into Regen Civics (2026-11-22). With one sincere lane, an order holds one lane
// (shared/lanes.ts mayRoute), so a whole lane skipped beside another planned one can't happen any more.
describe("a lane whose planner fails twice", () => {
  test("keeps its good pieces and skips only the bad ones", async () => {
    const transcript = longTranscript(60);
    await seedOrder(db, blobs, { status: "understanding", sources: [{ sourceId: SOURCE_A, transcript }, { sourceId: SOURCE_B, transcript }] });
    const bad = modelPiece({ intent: "Too long for TikTok", format: "longform", platforms: ["youtube_long", "tiktok"], length_sec: { min: 300, max: 500 } });
    const good = modelPiece({ intent: "The aura tax" });
    agent.enqueue(success(routeOut([{ lane: "divine-union", series: null, ask: "shorts and a long one", videos: [1] }]), 0.05, 1), lanePlan([bad, good]), lanePlan([bad, good]));
    const plan = await planOrder(deps(), ORDER_ID);
    expect(plan?.pieces.map((p) => [p.n, p.intent])).toEqual([[1, "The aura tax"]]);
    expect(plan?.notes).toEqual(["Divine Union pieces skipped: TikTok doesn't take a longform"]);
  });

  test("an order of one lane with nothing that passes still fails, its errors named by plan number", async () => {
    const { seq } = await seedOrder(db, blobs, { status: "understanding", lane: "regen-civics" });
    agent.enqueue(success(routeOut([{ lane: "regen-civics", series: null, ask: "pirate fun", videos: [1] }]), 0.05, 1), lanePlan([threadsShorts]), lanePlan([threadsShorts]));
    expect(await planOrder(deps(), ORDER_ID)).toBeNull();
    expect(await getOrder(db, ORDER_ID)).toMatchObject({ status: "failed", failedStage: "plan" });
    const said = messenger.sent.at(-1)?.text ?? "";
    expect(said).toMatch(new RegExp(`^Order ${seq}: planning failed: the Regen Civics planner's output failed its checks twice: piece 1: Regen Civics does not post to Threads`));
    expect(said).not.toMatch(/piece 10\d\d/);
  });
});
