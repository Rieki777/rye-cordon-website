// /orders, /order 14 and /costs order 14 (app/order-commands.ts).
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { orderPlans, orders, pieces, spendLedger } from "../../shared/db/schema.ts";
import { command } from "../helpers/events.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { ORDER_ID, seedOrder } from "../helpers/order-plans.ts";

let t: TestApp;
beforeEach(async () => {
  t = await makeTestApp();
});
afterEach(() => t.cleanup());

const seedPlanned = async () => {
  const { seq } = await seedOrder(t.db, t.blobs, { status: "plan_review" });
  await t.db.update(orders).set({ planVersion: 2 }).where(eq(orders.id, ORDER_ID));
  await t.db.insert(orderPlans).values([
    { orderId: ORDER_ID, version: 1, r2Key: "k1", madeBy: "planner", estUsd: 3.1 },
    { orderId: ORDER_ID, version: 2, r2Key: "k2", madeBy: "rye", estUsd: 2.4 },
  ]);
  return seq;
};

test("/orders lists the last orders with their videos and plan", async () => {
  const seq = await seedPlanned();
  await t.app.handle(command("orders"));
  expect(t.messenger.texts()).toEqual([`#${seq} plan review (Divine Union): 2 videos, plan v2 (your edit), est. $2.40`]);
});

test("/orders with none says how to start one", async () => {
  await t.app.handle(command("orders"));
  expect(t.messenger.texts()).toEqual(["No orders yet. /drop sends the drop page link."]);
});

test("/order 14 says where it stands, its plan and pieces", async () => {
  const seq = await seedPlanned();
  await t.db.insert(pieces).values({ id: `${ORDER_ID}-p01`, orderId: ORDER_ID, n: 1, format: "short", status: "dropped", spec: {}, planVersion: 2 });
  await t.app.handle(command("order", String(seq)));
  expect(t.messenger.texts()[0]).toMatch(
    new RegExp(
      [
        `^Order ${seq}: plan review \\(Divine Union\\)\\. 2 videos\\.`,
        "Plan: plan v2 \\(your edit\\), est\\. \\$2\\.40\\.",
        "Pieces: 1 dropped\\.",
        // QA M6: the order sheet, signed in like /review.
        "The plan is waiting: Approve, Edit or Kill on its card, or on the order sheet \\(good once, for 10 minutes\\):",
        "https://studio\\.test/enter\\?t=\\S+",
        "Brief: A YouTube piece about the session, some shorts, and narration in my voice on the long one\\.$",
      ].join("\n"),
    ),
  );
  await t.app.handle(command("order", "999"));
  expect(t.messenger.texts().at(-1)).toBe("No order 999.");
});

test("/costs order 14 sets the order's spend beside the newest estimate; plain /costs is unchanged", async () => {
  const seq = await seedPlanned();
  await t.db.insert(spendLedger).values([
    { laneId: "divine-union", subject: ORDER_ID, provider: "anthropic", kind: "estimate", amountUsd: 3.1, idempotencyKey: `estimate:${ORDER_ID}:v1:divine-union:anthropic` },
    { laneId: "divine-union", subject: ORDER_ID, provider: "anthropic", kind: "estimate", amountUsd: 2.4, idempotencyKey: `estimate:${ORDER_ID}:v2:divine-union:anthropic` },
    { laneId: "divine-union", subject: ORDER_ID, provider: "anthropic", kind: "actual", amountUsd: 0.35, idempotencyKey: "a1" },
    { laneId: "divine-union", subject: `${ORDER_ID}-p01`, provider: "anthropic", kind: "actual", amountUsd: 0.2, idempotencyKey: "a2" },
    { laneId: "divine-union", subject: "someone-else", provider: "anthropic", kind: "actual", amountUsd: 5, idempotencyKey: "a3" },
  ]);
  await t.app.handle(command("costs", `order ${seq}`));
  expect(t.messenger.texts()).toEqual([`Order ${seq}: $0.55 spent of the $2.40 estimate (plan v2).\n$0.55 Claude (Divine Union)`]);
  await t.app.handle(command("costs"));
  // Plain /costs is still the month's report, not an order's.
  expect(t.messenger.texts().at(-1)).not.toMatch(/^Order /);
  expect(t.messenger.texts()).toHaveLength(2);
});
