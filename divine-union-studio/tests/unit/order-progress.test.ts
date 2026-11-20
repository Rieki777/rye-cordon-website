// QA M12: three milestones between "Planning now" and the first piece, each
// edited into the order's ack in place, each said once; a new message only
// when the ack can't be edited, so at most three per order.
import { eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { stageOf, tellOrderProgress } from "../../app/order-progress.ts";
import { setState } from "../../shared/app-state.ts";
import { orders, pieces } from "../../shared/db/schema.ts";
import { ackTextKey } from "../../shared/orders.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

let t: TestApp | undefined;
afterEach(async () => {
  await t?.cleanup();
  t = undefined;
});

const ORDER = "01ORDERPROGRESS00000000000";

async function seed(tt: TestApp) {
  const ack = "Order 1: 2 videos, 1.2 GB, brief: 'the aura tax'. Planning now.";
  const ackId = await tt.messenger.send(ack);
  await tt.db.insert(orders).values({ id: ORDER, lane: "divine-union", status: "understanding", toggles: { shorts: true, longform: false, rush: false }, createdBy: "rye", submittedAt: new Date(), tgAckMessageId: ackId });
  await setState(tt.db, ackTextKey(ORDER), ack);
  const [o] = await tt.db.select().from(orders).where(eq(orders.id, ORDER));
  return { ack, ackId, seq: o!.seq };
}

const piece = (n: number, status: "making" | "in_review" | "dropped") => ({ id: `${ORDER}-p0${n}`, orderId: ORDER, n, lane: "divine-union" as const, series: null, format: "short" as const, status, spec: {}, planVersion: 1, edlVersion: 0 });

test("each milestone is edited into the ack once, the newest replacing the last", async () => {
  t = await makeTestApp();
  const { ack, ackId, seq } = await seed(t);
  expect(await tellOrderProgress(t.app.ctx)).toBe(0);
  await t.db.update(orders).set({ status: "planning" }).where(eq(orders.id, ORDER));
  expect(await tellOrderProgress(t.app.ctx)).toBe(1);
  expect(await tellOrderProgress(t.app.ctx)).toBe(0);
  await t.db.update(orders).set({ status: "producing" }).where(eq(orders.id, ORDER));
  await t.db.insert(pieces).values([piece(1, "making"), piece(2, "making"), piece(3, "dropped")]);
  await tellOrderProgress(t.app.ctx);
  await t.db.update(pieces).set({ status: "in_review" }).where(eq(pieces.id, `${ORDER}-p01`));
  await tellOrderProgress(t.app.ctx);
  await tellOrderProgress(t.app.ctx);
  expect(t.messenger.edits.map((e) => e.text)).toEqual([
    `${ack}\nVideos understood. The order card comes soon.`,
    `${ack}\nMaking 2 pieces.`,
    `${ack}\nFirst piece ready: /review ${seq} opens the room.`,
  ]);
  expect(t.messenger.edits.every((e) => e.id === ackId)).toBe(true);
  // Still one message in the chat.
  expect(t.messenger.sent).toHaveLength(1);
});

test("an ack that can't be edited gets the line as a new message, one per milestone", async () => {
  t = await makeTestApp();
  const { ackId, seq } = await seed(t);
  t.messenger.gone.add(ackId);
  await t.db.update(orders).set({ status: "planning" }).where(eq(orders.id, ORDER));
  await tellOrderProgress(t.app.ctx);
  await tellOrderProgress(t.app.ctx);
  expect(t.messenger.texts().slice(1)).toEqual([`Order ${seq}: Videos understood. The order card comes soon.`]);
});

test("the milestone an order is at", () => {
  expect(stageOf("understanding", [])).toBeNull();
  expect(stageOf("plan_review", [])).toBe("understood");
  expect(stageOf("producing", ["making"])).toBe("making");
  expect(stageOf("producing", ["making", "in_review"])).toBe("first_ready");
});
