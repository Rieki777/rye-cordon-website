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
import { ORDER_ID, modelPiece, routeOut, seedOrder } from "../helpers/order-plans.ts";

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
const ryeShorts = modelPiece({ intent: "Pirate fun", platforms: ["youtube_short"], length_sec: { min: 3, max: 20 } });

test("the note's words: no piece number, no platform id, plain", () => {
  expect(plainPieceError("piece 1003: Rye does not post to YouTube Shorts (youtube_short)")).toBe("Rye doesn't post to YouTube Shorts");
  expect(skipNote("Rye", ["piece 4: Rye does not post to YouTube Shorts (youtube_short)", "piece 5: Rye does not post to YouTube Shorts (youtube_short)"])).toBe("Rye pieces skipped: Rye doesn't post to YouTube Shorts");
  expect(renumberDry("piece 1000: no source; piece 1002: no source", 4)).toBe("piece 4: no source; piece 6: no source");
  expect(renumberDry("piece 1000: no source", undefined)).toBe("a piece: no source");
});

describe("a lane whose planner fails twice", () => {
  test("is skipped with a note on the card; the other lane is planned", async () => {
    await seedOrder(db, blobs, { status: "understanding", lane: "regen-civics" });
    agent.enqueue(
      success(routeOut([{ lane: "regen-civics", series: null, ask: "shorts", videos: [1] }, { lane: "rye", series: null, ask: "pirate fun", videos: [2] }]), 0.05, 1),
      lanePlan([modelPiece({ intent: "Seed bank shorts" })]),
      lanePlan([ryeShorts]),
      lanePlan([ryeShorts]),
    );
    const plan = await planOrder(deps(), ORDER_ID);
    expect(plan?.pieces.map((p) => [p.n, p.lane, p.intent])).toEqual([[1, "regen-civics", "Seed bank shorts"]]);
    expect(plan?.notes).toEqual(["Rye pieces skipped: Rye doesn't post to YouTube Shorts"]);
    expect((await getOrder(db, ORDER_ID))?.status).toBe("plan_review");
    const card = messenger.sent.find((m) => /^Order [0-9]+ plan: /.test(m.text));
    expect(card?.text).toContain("Rye pieces skipped: Rye doesn't post to YouTube Shorts");
    expect(card?.text).not.toMatch(/—|piece 10\d\d/);
  });

  test("keeps its good pieces and skips only the bad ones", async () => {
    await seedOrder(db, blobs, { status: "understanding" });
    const bad = modelPiece({ intent: "Too long for TikTok", format: "longform", platforms: ["youtube_long", "tiktok"], length_sec: { min: 300, max: 500 } });
    const good = modelPiece({ intent: "The aura tax" });
    agent.enqueue(success(routeOut([{ lane: "divine-union", series: null, ask: "shorts and a long one", videos: [1] }]), 0.05, 1), lanePlan([bad, good]), lanePlan([bad, good]));
    const plan = await planOrder(deps(), ORDER_ID);
    expect(plan?.pieces.map((p) => [p.n, p.intent])).toEqual([[1, "The aura tax"]]);
    expect(plan?.notes).toEqual(["Divine Union pieces skipped: TikTok doesn't take a longform"]);
  });

  test("an order of one lane with nothing that passes still fails, its errors named by plan number", async () => {
    const { seq } = await seedOrder(db, blobs, { status: "understanding", lane: "rye" });
    agent.enqueue(success(routeOut([{ lane: "rye", series: null, ask: "pirate fun", videos: [1] }]), 0.05, 1), lanePlan([ryeShorts]), lanePlan([ryeShorts]));
    expect(await planOrder(deps(), ORDER_ID)).toBeNull();
    expect(await getOrder(db, ORDER_ID)).toMatchObject({ status: "failed", failedStage: "plan" });
    const said = messenger.sent.at(-1)?.text ?? "";
    expect(said).toMatch(new RegExp(`^Order ${seq}: planning failed: the Rye planner's output failed its checks twice: piece 1: Rye does not post to YouTube Shorts`));
    expect(said).not.toMatch(/piece 10\d\d/);
  });
});
