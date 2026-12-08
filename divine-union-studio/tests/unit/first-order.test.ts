// First-order defaults (fix-flow, 2026-11-19): while the Studio has fewer
// than 3 approved orders, the planner makes at most FIRST_ORDER_MAX_PIECES
// pieces, each on at most MAX_PLATFORMS_PER_PIECE platforms, and the G0 card
// says so in one line. After 3 approved orders, the order's own cap is back.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import type { Db } from "../../shared/db/client.ts";
import { agentRuns, gates, lessons, orderFiles, orderPlans, orders, spendLedger, transcripts, uploads } from "../../shared/db/schema.ts";
import { loadConfig } from "../../shared/config.ts";
import { planOrder, type PlanDeps } from "../../stations/10-plan/plan.ts";
import { planLimits } from "../../stations/10-plan/plan-notes.ts";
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
const LIMITED = { maxPieces: 40, budgetMargin: 1.5, firstOrderMaxPieces: 3, maxPlatformsPerPiece: 2 };
const deps = (): PlanDeps => ({ db, blobs, agent, messenger, config: testConfig({ orders: LIMITED }) });
beforeEach(async () => {
  for (const t of [orders, orderFiles, uploads, transcripts, orderPlans, gates, lessons, agentRuns, spendLedger]) await db.delete(t);
  blobs = new MemoryBlobStore();
  agent = new FakeAgent();
  messenger = new FakeMessenger();
});

const plan = () => [
  success(routeOut([{ lane: "divine-union", series: null, ask: "shorts", videos: [1] }]), 0.05, 1),
  success({ pieces: [modelPiece({ intent: "The aura tax", platforms: ["youtube_short", "tiktok", "instagram_reel"] })], shoot_list: [], questions: [], deferred: [] }, 0.2, 2),
];

async function approvedOrders(n: number) {
  for (let i = 0; i < n; i++) await db.insert(gates).values({ id: `01JGATEAPPROVED0000000000${i}`, laneId: "divine-union", kind: "order_plan", subjectRef: `01JOTHERORDER00000000000${i}A`, status: "approved", version: 1 });
}

describe("first-order defaults", () => {
  test("the defaults are 12 pieces and 3 platforms a piece", () => {
    const env = {
      DATABASE_URL: "mysql://root@localhost/du",
      R2_ACCOUNT_ID: "acct",
      R2_ACCESS_KEY_ID: "key",
      R2_SECRET_ACCESS_KEY: "secret",
      DU_TELEGRAM_BOT_TOKEN: "123:abc",
      DU_TELEGRAM_OWNER_CHAT_ID: "987654",
      DEEPGRAM_API_KEY: "dg",
      ANTHROPIC_API_KEY: "sk",
      STORY_BRAIN_MODEL: "model-a",
      STORY_BRAIN_MODEL_LONG: "model-b",
    };
    expect(loadConfig(env).orders).toMatchObject({ maxPieces: 40, firstOrderMaxPieces: 12, maxPlatformsPerPiece: 3 });
    expect(loadConfig({ ...env, FIRST_ORDER_MAX_PIECES: "6", MAX_PLATFORMS_PER_PIECE: "2" }).orders).toMatchObject({ maxPieces: 40, firstOrderMaxPieces: 6, maxPlatformsPerPiece: 2 });
  });

  test("with no approved orders: the planner is told the limits, a piece keeps its first platforms, and the card says so", async () => {
    await seedOrder(db, blobs, { status: "understanding" });
    agent.enqueue(...plan());
    const v1 = await planOrder(deps(), ORDER_ID);
    expect(v1?.pieces[0]?.platforms).toEqual(["youtube_short", "tiktok"]);
    const run = agent.requests.find((r) => r.purpose === "order_plan");
    expect(run?.prompt).toContain("Plan at most 3 pieces in all (a count of 3 is 3 pieces). Each piece goes to at most 2 platforms.");
    const card = messenger.sent.find((m) => /^Order [0-9]+ plan: /.test(m.text));
    expect(card?.text).toContain("First orders: at most 3 pieces, 2 platforms a piece, until 3 orders are approved (0 so far).");
  });

  test("after 3 approved orders the order's own cap is back, and the card says nothing", async () => {
    await approvedOrders(3);
    expect(await planLimits(db, LIMITED, ORDER_ID)).toEqual({ maxPieces: 40, maxPlatforms: null, note: null });
    await seedOrder(db, blobs, { status: "understanding" });
    agent.enqueue(...plan());
    const v1 = await planOrder(deps(), ORDER_ID);
    expect(v1?.pieces[0]?.platforms).toHaveLength(3);
    expect(messenger.sent.find((m) => /^Order [0-9]+ plan: /.test(m.text))?.text).not.toContain("First orders");
  });

  test("limits as high as the order cap are off: no note", async () => {
    expect(await planLimits(db, { maxPieces: 40, budgetMargin: 1.5, firstOrderMaxPieces: 40, maxPlatformsPerPiece: 13 }, ORDER_ID)).toEqual({ maxPieces: 40, maxPlatforms: null, note: null });
    await approvedOrders(1);
    expect((await planLimits(db, LIMITED, ORDER_ID)).note).toBe("First orders: at most 3 pieces, 2 platforms a piece, until 3 orders are approved (1 so far).");
  });
});
