// G0 (shared/order-gate.ts through decideGate, stations/10-plan/card.ts and
// edit.ts): approve, Edit then replan keeping ids, kill, a stale version, and
// a web op racing a Telegram tap. Real MySQL, fake agent and Telegram.
import { asc, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import type { Db } from "../../shared/db/client.ts";
import {
  agentRuns,
  feedback,
  feedbackEvents,
  gates,
  jobs,
  lessons,
  orderFiles,
  orderPlans,
  orders,
  pieces,
  spendLedger,
  transcripts,
  uploads,
} from "../../shared/db/schema.ts";
import { decideGate, latestGate, type GateRow } from "../../shared/gates.ts";
import { getOrder } from "../../shared/orders.ts";
import { answerWhy, onButton } from "../../stations/05-review/review.ts";
import { findOrderByEditPrompt, setOrderEditNote } from "../../stations/10-plan/card.ts";
import { editOrderPlan } from "../../stations/10-plan/edit.ts";
import { loadPlan, planOrder, replanOrder, type PlanDeps } from "../../stations/10-plan/plan.ts";
import { testConfig } from "../helpers/config.ts";
import { createTestDb } from "../helpers/db.ts";
import { FakeAgent, success } from "../helpers/fake-agent.ts";
import { MemoryBlobStore } from "../helpers/fake-storage.ts";
import { FakeMessenger } from "../helpers/fake-telegram.ts";
import { ORDER_ID, SOURCE_A, SOURCE_B, longTranscript, modelPiece, seedOrder } from "../helpers/order-plans.ts";

let db: Db;
let drop: () => Promise<void>;
beforeAll(async () => ({ db, drop } = await createTestDb()));
afterAll(() => drop());

let blobs: MemoryBlobStore;
let agent: FakeAgent;
let messenger: FakeMessenger;
const deps = (): PlanDeps => ({ db, blobs, agent, messenger, config: testConfig() });
const planDeps = () => ({ db, messenger, loadPlan: (id: string, v: number) => loadPlan(db, blobs, id, v) });
let seq = 0;

beforeEach(async () => {
  for (const t of [orders, orderFiles, uploads, transcripts, orderPlans, gates, lessons, agentRuns, spendLedger, pieces, feedback, feedbackEvents, jobs]) await db.delete(t);
  blobs = new MemoryBlobStore();
  agent = new FakeAgent();
  messenger = new FakeMessenger();
  // Speech enough for the long-form (F2 shortens a piece to what its videos hold).
  const transcript = longTranscript();
  ({ seq } = await seedOrder(db, blobs, { status: "understanding", sources: [{ sourceId: SOURCE_A, transcript }, { sourceId: SOURCE_B, transcript }] }));
  agent.enqueue(
    success({ groups: [{ lane: "divine-union", series: null, ask: "a long one and shorts", videos: [1, 2] }], deferred: [], clarify: [] }),
    success({
      pieces: [
        modelPiece({ format: "longform", intent: "The whole session", platforms: ["youtube_long"], length_sec: { min: 480, max: 720 }, hook_variants: 1 }),
        modelPiece({ count: 3, intent: "Aura tax shorts" }),
      ],
      shoot_list: [],
      questions: [],
      deferred: [],
    }),
  );
  await planOrder(deps(), ORDER_ID);
});

const gateNow = async (): Promise<GateRow> => {
  const g = await latestGate(db, ORDER_ID);
  if (!g) throw new Error("no gate");
  return g;
};
const tap = async (letter: "a" | "r" | "k", gate?: GateRow) => onButton({ db, messenger, blobs }, "cb-1", `g:${(gate ?? (await gateNow())).id}:${letter}`);
const reviews = () => db.select().from(feedback).orderBy(asc(feedback.id));

describe("approve", () => {
  test("the order goes to producing, pieces become rows with count expanded, and the review keeps the plan", async () => {
    await tap("a");
    expect(await getOrder(db, ORDER_ID)).toMatchObject({ status: "producing", planVersion: 1 });
    const rows = await db.select().from(pieces).orderBy(asc(pieces.id));
    expect(rows.map((r) => [r.id, r.n, r.status, r.format, r.planVersion])).toEqual([
      [`${ORDER_ID}-p01`, 1, "queued", "longform", 1],
      [`${ORDER_ID}-p02a`, 2, "queued", "short", 1],
      [`${ORDER_ID}-p02b`, 2, "queued", "short", 1],
      [`${ORDER_ID}-p02c`, 2, "queued", "short", 1],
    ]);
    expect(rows[1]?.spec).toMatchObject({ intent: "Aura tax shorts", count: 3, platforms: ["youtube_short", "tiktok", "instagram_reel"] });
    expect(await gateNow()).toMatchObject({ status: "approved", decidedVia: "telegram", decidedBy: "rye" });
    const [review] = await reviews();
    expect(review).toMatchObject({ clipId: `${ORDER_ID}-plan-du`, sourceId: ORDER_ID, verdict: "approve", firstPass: true, lane: "divine-union" });
    expect(review?.clip).toMatchObject({ kind: "plan", code: `#${seq} plan v1`, version: 1, pieces: [{ n: 1, format: "longform" }, { n: 2, count: 3 }] });
    expect(messenger.answers.at(-1)?.text).toBe("Approved");
    expect(messenger.sent.at(-1)?.text).toBe(`Order ${seq} approved: 4 pieces in the making.`);
  });

  test("a stale version is already_decided; a second tap changes nothing", async () => {
    const gate = await gateNow();
    await tap("a", gate);
    const plan = await loadPlan(db, blobs, ORDER_ID, 1);
    expect(await decideGate(db, gate.id, "approve", null, "rye", "web", gate.version, { plan })).toMatchObject({ ok: false, reason: "already_decided" });
    await tap("a", gate);
    expect(messenger.answers.at(-1)?.text).toBe(`Order ${seq} is producing; nothing changed.`);
    expect(await db.select().from(pieces)).toHaveLength(4);
  });

  test("a decision on a plan version the order has moved past is not allowed", async () => {
    const gate = await gateNow();
    const plan = await loadPlan(db, blobs, ORDER_ID, 1);
    const res = await decideGate(db, gate.id, "approve", null, "rye", "web", gate.version, { plan: { ...plan, version: 2 } });
    expect(res).toMatchObject({ ok: false, reason: "not_allowed", why: `order ${ORDER_ID}'s plan is at v1, not v2` });
    expect(await getOrder(db, ORDER_ID)).toMatchObject({ status: "plan_review" });
  });
});

describe("Edit, then the replan", () => {
  test("Edit asks what should change; the reply replans; v2 keeps the unchanged piece's id and drops what Rye cut", async () => {
    await tap("r");
    const prompt = messenger.sent.at(-1);
    expect(prompt?.text).toBe(`What should change in order ${seq}'s plan? Send it as your next message.`);
    expect(prompt?.opts.forceReply).toBe(true);
    // Waiting for the note: the order is still at G0, the gate is Redo.
    expect(await getOrder(db, ORDER_ID)).toMatchObject({ status: "plan_review" });
    expect(await gateNow()).toMatchObject({ status: "redo", decisionNote: null });
    expect(await findOrderByEditPrompt(db, prompt!.id)).toEqual({ orderId: ORDER_ID, seq });

    expect(await setOrderEditNote(planDeps(), ORDER_ID, "Drop the shorts, add one pirate short instead.")).toBe(true);
    expect(await getOrder(db, ORDER_ID)).toMatchObject({ status: "planning" });
    expect(await reviews()).toMatchObject([{ verdict: "redo", text: "Drop the shorts, add one pirate short instead.", clipId: `${ORDER_ID}-plan-du` }]);
    const [event] = await db.select().from(feedbackEvents);
    expect(event).toMatchObject({ kind: "taste", stage: "order", target: `order:${ORDER_ID}`, via: "telegram" });
    // A second note on the same Edit is refused: it already has one.
    expect(await setOrderEditNote(planDeps(), ORDER_ID, "and another")).toBe(false);

    agent.enqueue(
      success({
        pieces: [
          modelPiece({ keep: 1, format: "longform", intent: "The whole session", platforms: ["youtube_long"], length_sec: { min: 480, max: 720 }, hook_variants: 1 }),
          modelPiece({ intent: "One pirate short", length_sec: { min: 20, max: 30 } }),
        ],
        shoot_list: [],
        questions: [],
        deferred: [],
      }),
    );
    const v2 = await replanOrder(deps(), ORDER_ID, { jobKey: "order_replan:x:0" });
    expect(v2?.pieces.map((p) => [p.piece_id, p.status, p.intent])).toEqual([
      [`${ORDER_ID}-p01`, "planned", "The whole session"],
      [`${ORDER_ID}-p02`, "dropped", "Aura tax shorts"],
      [`${ORDER_ID}-p03`, "planned", "One pirate short"],
    ]);
    expect(v2).toMatchObject({ version: 2, made_by: "planner", notes: ["Rye: Drop the shorts, add one pirate short instead."] });
    const replan = agent.requests.at(-1);
    expect(replan).toMatchObject({ purpose: "order_replan", maxTurns: 4, maxBudgetUsd: 0.3, idempotencyKey: "order_replan:x:0:order_replan-divine-union-1" });
    expect(replan?.prompt).toContain("Drop the shorts, add one pirate short instead.");
    expect(await getOrder(db, ORDER_ID)).toMatchObject({ status: "plan_review", planVersion: 2 });
    expect(await db.select({ v: orderPlans.version, note: orderPlans.note }).from(orderPlans).orderBy(asc(orderPlans.version))).toEqual([
      { v: 1, note: null },
      { v: 2, note: "Drop the shorts, add one pirate short instead." },
    ]);
    // A new gate on v2, its card out; the old card is out of date.
    const gate2 = await gateNow();
    expect(gate2).toMatchObject({ status: "open", kind: "order_plan" });
    expect(messenger.sent.at(-1)?.text).toMatch(new RegExp(`^Order ${seq} new plan: 2 pieces`));
    expect(messenger.sent.at(-1)?.text).toContain(" 2  Dropped: ");
    const [old] = await db.select().from(gates).where(eq(gates.status, "redo"));
    await tap("a", old);
    expect(messenger.answers.at(-1)?.text).toBe(`That card is out of date. Use the newest card for order ${seq}.`);
    await tap("a", gate2);
    expect((await db.select().from(pieces).orderBy(asc(pieces.id))).map((r) => [r.id, r.status])).toEqual([
      [`${ORDER_ID}-p01`, "queued"],
      [`${ORDER_ID}-p02`, "dropped"],
      [`${ORDER_ID}-p03`, "queued"],
    ]);
    expect((await reviews()).map((r) => [r.verdict, r.firstPass])).toEqual([
      ["redo", true],
      ["approve", false],
    ]);
  });

  test("a reply to anything else is not an edit note; a replan with no note does nothing", async () => {
    expect(await findOrderByEditPrompt(db, 424242)).toBeNull();
    expect(await setOrderEditNote(planDeps(), ORDER_ID, "too early")).toBe(false);
    expect(await replanOrder(deps(), ORDER_ID)).toBeNull();
  });
});

describe("kill", () => {
  test("the order is killed, Rye is asked why, and the answer goes on the review", async () => {
    await tap("k");
    expect(await getOrder(db, ORDER_ID)).toMatchObject({ status: "killed" });
    const why = messenger.sent.at(-1);
    expect(why?.text).toBe(`Killed order ${seq}. Why? One line teaches the Studio. Or skip it.`);
    expect(await answerWhy(db, why!.id, "Wrong videos.")).toBe(true);
    expect(await reviews()).toMatchObject([{ verdict: "kill", text: "Wrong videos." }]);
    expect(await db.select().from(feedbackEvents)).toMatchObject([{ stage: "order", target: `order:${ORDER_ID}`, text: "Wrong videos." }]);
  });
});

describe("web edits", () => {
  test("a deterministic op makes v2 at once, made by Rye, with no model run; the op is Rye's taste", async () => {
    const before = agent.requests.length;
    const res = await editOrderPlan(deps(), ORDER_ID, 1, [{ op: "drop", n: 2 }, { op: "set_length", n: 1, min: 600, max: 840 }]);
    expect(res).toEqual({ ok: true, version: 2, replanning: false });
    expect(agent.requests).toHaveLength(before);
    const v2 = await loadPlan(db, blobs, ORDER_ID, 2);
    expect(v2).toMatchObject({ version: 2, made_by: "rye" });
    expect(v2.pieces.map((p) => [p.n, p.status, p.length_sec.max])).toEqual([
      [1, "planned", 840],
      [2, "dropped", 45],
    ]);
    expect(await getOrder(db, ORDER_ID)).toMatchObject({ status: "plan_review", planVersion: 2 });
    expect((await db.select().from(feedbackEvents))[0]?.text).toBe("Dropped piece 2: Aura tax shorts\nSet piece 1: The whole session to 10-14 min");
    expect(await gateNow()).toMatchObject({ status: "open" });
    expect(messenger.sent.at(-1)?.text).toMatch(new RegExp(`^Order ${seq} new plan: 1 piece,`));
    // The page showed v1: a second edit from it is stale.
    expect(await editOrderPlan(deps(), ORDER_ID, 1, [{ op: "restore", n: 2 }])).toEqual({ ok: false, reason: "stale" });
  });

  test("an op that breaks the contract is refused; a note op replans", async () => {
    expect(await editOrderPlan(deps(), ORDER_ID, 1, [{ op: "set_platforms", n: 1, platforms: ["tiktok"] }])).toMatchObject({
      ok: false,
      reason: "invalid",
      errors: ["piece 1: TikTok (tiktok) does not take a longform", "piece 1: length up to 720 s is over the 600 s its platforms allow"],
    });
    expect(await editOrderPlan(deps(), ORDER_ID, 1, [{ op: "note", text: "Make the long one about the roof." }])).toEqual({ ok: true, version: 1, replanning: true });
    expect(await getOrder(db, ORDER_ID)).toMatchObject({ status: "planning" });
    expect(await gateNow()).toMatchObject({ status: "redo", decidedVia: "web", decisionNote: "Make the long one about the roof." });
  });

  test("a web op and a Telegram tap racing: exactly one wins, and the order is consistent", async () => {
    const gate = await gateNow();
    const [edit] = await Promise.all([editOrderPlan(deps(), ORDER_ID, 1, [{ op: "drop", n: 2 }]), tap("a", gate)]);
    const order = await getOrder(db, ORDER_ID);
    const rows = await db.select().from(pieces);
    if (edit.ok) {
      expect(order).toMatchObject({ status: "plan_review", planVersion: 2 });
      expect(rows).toEqual([]);
      expect(messenger.answers.at(-1)?.text).toBe(`Order ${seq} is plan review; nothing changed.`);
    } else {
      expect(edit).toEqual({ ok: false, reason: "stale" });
      expect(order).toMatchObject({ status: "producing", planVersion: 1 });
      expect(rows).toHaveLength(4);
    }
    expect((await db.select().from(gates)).filter((g) => g.status === "approved" || g.status === "redo")).toHaveLength(1);
  });
});
