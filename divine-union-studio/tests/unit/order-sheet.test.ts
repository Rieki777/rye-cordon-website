// QA M6: the G0 card pointed at a web order sheet that didn't exist. Now
// /order/14 shows the plan's pieces, the estimate and the questions, and
// takes Approve, Edit (with a note) and Kill through decideGate, the same
// gate the card uses. Signed in like /review; the card links to it.
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { gates, orders, pieces } from "../../shared/db/schema.ts";
import { latestGate } from "../../shared/gates.ts";
import { planOrder } from "../../stations/10-plan/plan.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { success } from "../helpers/fake-agent.ts";
import { ORDER_ID, modelPiece, seedOrder } from "../helpers/order-plans.ts";
import { signIn, startWeb, type Browser } from "../helpers/web.ts";

let t: TestApp;
let web: Awaited<ReturnType<typeof startWeb>>;
let api: Browser;
let seq: number;

beforeEach(async () => {
  t = await makeTestApp();
  ({ seq } = await seedOrder(t.db, t.blobs, { status: "understanding" }));
  t.agent.enqueue(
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
  await planOrder({ db: t.db, blobs: t.blobs, agent: t.agent, messenger: t.messenger, config: t.config }, ORDER_ID);
  web = await startWeb(t);
  api = await signIn(t, web.base);
});
afterEach(async () => {
  await web.stop();
  await t.cleanup();
});

const json = async (r: Response) => (await r.json()) as Record<string, any>;
const status = async () => (await t.db.select().from(orders).where(eq(orders.id, ORDER_ID)))[0]!.status;

test("the sheet: the plan's pieces in plain words, the estimate, and the gate", async () => {
  const res = await api(`/api/order-sheet/${seq}`);
  expect(res.status).toBe(200);
  const b = await json(res);
  expect(b.order).toMatchObject({ id: ORDER_ID, seq, lane: "divine-union", laneLabel: "Divine Union", status: "plan_review" });
  expect(b.gate).toMatchObject({ status: "open" });
  expect(b.plan.version).toBe(1);
  expect(b.plan.pieces.map((p: any) => [p.n, p.format, p.count, p.intent])).toEqual([
    [1, "longform", 1, "The whole session"],
    [2, "short", 3, "Aura tax shorts"],
  ]);
  expect(b.summary.pieces).toBe(4);
  expect(b.summary.line).toMatch(/^4 pieces, about (\$\d+|\d+ cents), ready by \d{1,2}:\d\d (am|pm), about \d+ minutes of your review$/);
  expect(b.videos).toEqual({ "01JSRCA0000000000000000000": 1, "01JSRCB0000000000000000000": 2 });
  expect((await api("/api/order-sheet/999")).status).toBe(404);
  expect((await api(`/api/order-sheet/${seq}`, { cookies: false })).status).toBe(401);
});

test("Approve on the sheet decides the same G0 gate the card uses", async () => {
  const b = await json(await api(`/api/order-sheet/${seq}`));
  const res = await api(`/api/order-sheet/${seq}/decide`, { body: { decision: "approve", gateVersion: b.gate.version, planVersion: b.plan.version } });
  expect(res.status).toBe(200);
  expect(await status()).toBe("producing");
  expect(await t.db.select().from(pieces)).toHaveLength(4);
  const gate = await latestGate(t.db, ORDER_ID);
  expect(gate).toMatchObject({ status: "approved", decidedVia: "web" });
  expect(t.messenger.texts().at(-1)).toBe(`Order ${seq} approved: 4 pieces in the making.`);
  // A second Approve, or one on an older card, changes nothing.
  const again = await api(`/api/order-sheet/${seq}/decide`, { body: { decision: "approve", gateVersion: b.gate.version, planVersion: b.plan.version } });
  expect(again.status).toBe(409);
});

test("Edit needs a note, and with one the order replans", async () => {
  const b = await json(await api(`/api/order-sheet/${seq}`));
  const empty = await api(`/api/order-sheet/${seq}/decide`, { body: { decision: "edit", gateVersion: b.gate.version, planVersion: b.plan.version, note: "  " } });
  expect([empty.status, (await json(empty)).error]).toEqual([400, "Say what should change, then tap Send edit."]);
  const res = await api(`/api/order-sheet/${seq}/decide`, { body: { decision: "edit", gateVersion: b.gate.version, planVersion: b.plan.version, note: "Only two shorts" } });
  expect(res.status).toBe(200);
  expect(await status()).toBe("planning");
  const [gate] = await t.db.select().from(gates).where(eq(gates.subjectRef, ORDER_ID));
  expect(gate).toMatchObject({ status: "redo", decisionNote: "Only two shorts", decidedVia: "web" });
  expect(t.messenger.texts().at(-1)).toBe(`Replanning order ${seq} with your note.`);
});

test("Kill, with its why", async () => {
  const b = await json(await api(`/api/order-sheet/${seq}`));
  const res = await api(`/api/order-sheet/${seq}/decide`, { body: { decision: "kill", gateVersion: b.gate.version, planVersion: b.plan.version, note: "Wrong footage" } });
  expect(res.status).toBe(200);
  expect(await status()).toBe("killed");
  expect(t.messenger.texts().at(-1)).toBe(`Killed order ${seq}.`);
});

test("the G0 card opens the sheet with a one-time sign-in link", async () => {
  const card = t.messenger.sent.find((m) => m.opts.buttons?.[0]?.[0]?.text === "Approve plan");
  const open = card?.opts.buttons?.[1]?.[0] as { text: string; url: string } | undefined;
  expect(open?.text).toBe("Open order sheet");
  const next = JSON.parse(Buffer.from(new URL(open!.url).searchParams.get("t")!.split(".")[1]!, "base64url").toString("utf8")).next;
  expect(next).toBe(`/order/${seq}`);
});

test("/order 14 sends a sign-in link to the sheet while the plan waits", async () => {
  t.messenger.clear();
  await t.app.handle((await import("../helpers/events.ts")).command("order", String(seq)));
  const reply = t.messenger.texts().at(-1) ?? "";
  const link = /https:\/\/studio\.test\/enter\?t=\S+/.exec(reply)?.[0];
  expect(link).toBeTruthy();
  const next = JSON.parse(Buffer.from(new URL(link!).searchParams.get("t")!.split(".")[1]!, "base64url").toString("utf8")).next;
  expect(next).toBe(`/order/${seq}`);
});
