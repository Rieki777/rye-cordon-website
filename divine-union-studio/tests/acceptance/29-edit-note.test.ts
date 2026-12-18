// QA B4 (fix-flow, 2026-11-19): G0's Edit note however Rye sends it, beside
// QA's 27. The Edit tap leaves the order in plan_review waiting for a note;
// /order says so; the next plain text (within 30 minutes) or a voice note is
// the note, ahead of any upload-note matching; after the window a plain
// message is what it always was. The replan keeps unchanged piece numbers.
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { gates } from "../../shared/db/schema.ts";
import { latestGate } from "../../shared/gates.ts";
import { getOrder } from "../../shared/orders.ts";
import { loadPlan } from "../../stations/10-plan/plan.ts";
import { EDIT_NOTE_WINDOW_MS, orderAwaitingEditNote } from "../../stations/10-plan/edit-note.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { button, command, text, video } from "../helpers/events.ts";
import { success } from "../helpers/fake-agent.ts";
import { ORDER_ID, modelPiece, routeOut, seedOrder } from "../helpers/order-plans.ts";
import { eq } from "drizzle-orm";

let t: TestApp;
beforeEach(async () => {
  t = await makeTestApp();
});
afterEach(() => t.cleanup());

async function editTapped(): Promise<number> {
  const { seq } = await seedOrder(t.db, t.blobs, { status: "submitted" });
  t.agent.enqueue(
    success(routeOut([{ lane: "divine-union", series: null, ask: "shorts", videos: [1] }])),
    success({ pieces: [modelPiece({ intent: "The aura tax" }), modelPiece({ intent: "The receipt" })], shoot_list: [], questions: [], deferred: [] }),
  );
  await t.app.drain();
  const gate = await latestGate(t.db, ORDER_ID);
  await t.app.handle(button(`g:${gate!.id}:r`));
  return seq;
}

const replanned = () => success({ pieces: [modelPiece({ keep: 2, intent: "The receipt, shorter" })], shoot_list: [], questions: [], deferred: [] });

describe("the Edit note (B4)", () => {
  test("the prompt says to send it as the next message; /order shows the order waiting for the note", async () => {
    const seq = await editTapped();
    expect(t.messenger.sent.at(-1)?.text).toBe(`What should change in order ${seq}'s plan? Send it as your next message.`);
    expect((await getOrder(t.db, ORDER_ID))?.status).toBe("plan_review");
    await t.app.handle(command("order", String(seq)));
    expect(t.messenger.texts().at(-1)).toContain("Waiting for your Edit note: send what should change as your next message.");
    expect(t.messenger.texts().at(-1)).not.toContain("The plan card is waiting");
  });

  test("a plain message is the note, ahead of the upload it would have gone to; v2 keeps piece 2's number", async () => {
    const seq = await editTapped();
    t.agent.enqueue(replanned());
    await t.app.handle(text("Drop the aura tax, keep the receipt shorter.", 77, null));
    expect(t.messenger.texts().at(-1)).toBe(`Replanning order ${seq} with that.`);
    await t.app.handle(command("order", String(seq)));
    expect(t.messenger.texts().at(-1)).toContain("Replanning with your note: plan v2 is on its way.");
    await t.app.drain();
    const o = await getOrder(t.db, ORDER_ID);
    expect(o).toMatchObject({ status: "plan_review", planVersion: 2 });
    const v2 = await loadPlan(t.db, t.blobs, ORDER_ID, 2);
    expect(v2.pieces.map((p) => [p.n, p.status, p.intent])).toEqual([
      [1, "dropped", "The aura tax"],
      [2, "planned", "The receipt, shorter"],
    ]);
    const replan = t.agent.requests.find((r) => r.purpose === "order_replan");
    expect(replan?.prompt).toContain("Drop the aura tax, keep the receipt shorter.");
  });

  test("after 30 minutes a plain message is no longer the note", async () => {
    await editTapped();
    const gate = await latestGate(t.db, ORDER_ID);
    await t.db.update(gates).set({ decidedAt: new Date(Date.now() - EDIT_NOTE_WINDOW_MS - 60_000) }).where(eq(gates.id, gate!.id));
    expect(await orderAwaitingEditNote(t.db)).toBeNull();
    await t.app.handle(text("Buy more film.", 78, null));
    expect(t.messenger.texts().at(-1)).not.toMatch(/Replanning/);
    expect((await getOrder(t.db, ORDER_ID))?.status).toBe("plan_review");
  });

  test("a voice note is the note once it is transcribed", async () => {
    const seq = await editTapped();
    t.agent.enqueue(replanned());
    t.transcriber.result = { engine: "deepgram", duration_sec: 3, speakers: 1, utterances: [{ start: 0, end: 2, speaker: 0, text: "Only the receipt, shorter.", words: [{ word: "Only", start: 0, end: 0.3 }] }] };
    await t.app.handle(video({ mime: "audio/ogg", fileName: null, messageId: 79 }));
    expect(t.messenger.texts().at(-1)).toBe(`Got your voice note for order ${seq}'s edit. Replanning once it is transcribed.`);
    for (let i = 0; i < 4; i++) await t.app.drain();
    expect(t.messenger.texts()).toContain(`Replanning order ${seq} with that.`);
    expect(await getOrder(t.db, ORDER_ID)).toMatchObject({ status: "plan_review", planVersion: 2 });
    // The story brain never took the voice note as material.
    expect(t.agent.requests.filter((r) => r.purpose === "story_brain")).toHaveLength(0);
  });
});
