// E2E audit (2026-12-05, docs/research/2026-12-05/e2e-sheet.md): where Rye's
// answers stop short of teaching the Studio. Acceptance 36 proves the loop
// once a lessons run has folded his notes in; these are the answers that
// never get there, or get there a day late. Each is written as the behavior
// Rye's sentence asks for ("it constantly learns from my answers"), marked
// test.fails with the sheet item it waits on, so it turns red (and should then
// lose its .fails) the day the fix lands. G1, G2, G3, G4, G7 and G9 are fixed.
import { and, eq, like, notInArray } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { feedback, feedbackEvents, jobs, lessons } from "../../shared/db/schema.ts";
import { latestGate } from "../../shared/gates.ts";
import { getOrder } from "../../shared/orders.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { timedTranscript } from "../helpers/edl.ts";
import { button } from "../helpers/events.ts";
import { success } from "../helpers/fake-agent.ts";
import { studioResponder } from "../helpers/fake-studio.ts";
import { SPOKEN_A, SPOKEN_B } from "../helpers/mining.ts";
import { ORDER_ID, SOURCE_A, SOURCE_B, modelPiece, routeOut, seedOrder } from "../helpers/order-plans.ts";
import { seedReviewOrder } from "../helpers/review.ts";
import { onButton } from "../../stations/05-review/review.ts";
import { signIn, startWeb, type Browser } from "../helpers/web.ts";

const SHORT = { length_sec: { min: 3, max: 30 } };
const RECURRING = ["db_backup", "numbers_digest", "multipart_sweep", "post_today"];

let t: TestApp;
let web: Awaited<ReturnType<typeof startWeb>>;
beforeEach(async () => {
  t = await makeTestApp();
  web = await startWeb(t);
});
afterEach(async () => {
  await web.stop();
  await t.cleanup();
});

const json = async (r: Response) => {
  if (r.status !== 200) throw new Error(`${r.url} answered ${r.status}: ${await r.text()}`);
  return (await r.json()) as Record<string, any>;
};

async function settle(passes = 4): Promise<void> {
  for (let i = 0; i < passes; i++) {
    await t.app.drain();
    await t.db
      .update(jobs)
      .set({ runAfter: new Date(0) })
      .where(and(eq(jobs.status, "queued"), notInArray(jobs.kind, RECURRING)));
  }
}

/** A Divine Union order of fixture pieces in the review room, and Rye's browser on it. */
async function roomWith(n: number): Promise<{ api: Browser; pieces: Record<string, any>[]; orderId: string }> {
  const { orderId, seq } = await seedReviewOrder(t.db, t.review, Array.from({ length: n }, (_, i) => ({ title: `Piece ${i + 1}` })), "divine-union");
  const api = await signIn(t, web.base, String(seq));
  const room = await json(await api(`/api/orders/${orderId}/review`));
  return { api, pieces: room.pieces, orderId };
}

/** Plans, approves and makes a fresh order on the fake studio; returns its Director runs. */
async function makeOrderB(): Promise<string[]> {
  await seedOrder(t.db, t.blobs, {
    status: "submitted",
    briefText: "Two shorts from the aura tax session, the Ministry bits.",
    sources: [
      { sourceId: SOURCE_A, transcript: timedTranscript(SPOKEN_A) },
      { sourceId: SOURCE_B, transcript: timedTranscript(SPOKEN_B) },
    ],
  });
  t.agent.enqueue(
    success(routeOut([{ lane: "divine-union", series: null, ask: "two shorts", videos: [1, 2] }])),
    success({ pieces: [modelPiece({ ...SHORT, intent: "The aura tax" }), modelPiece({ ...SHORT, intent: "The Ministry" })], shoot_list: [], questions: [], deferred: [] }),
  );
  await settle(1);
  t.agent.otherwise(studioResponder());
  const gate = await latestGate(t.db, ORDER_ID);
  await t.app.handle(button(`g:${gate!.id}:a`));
  await settle();
  return t.agent.requests.filter((r) => r.purpose === "direct" && r.orderId === ORDER_ID).map((r) => r.prompt);
}

// G1 (sheet): Rye's notes reach later work only through a lessons run, which
// waits for 5 reviews and notes or 24 hours (stations/05-review/learn.ts
// RUN_AFTER_REVIEWS, RUN_AFTER_MS). One order's worth of notes, then the next
// drop an hour later: the Director never heard them. Fixed 2026-12-06 (Rye's
// answer 2a): the planner, miner and Director read his latest unfolded notes
// for their stage (shared/feedback-events.ts latestNotes).
test("G1: a later order's Director hears Rye's last notes before any lessons run", async () => {
  const { api, pieces } = await roomWith(2);
  const [one, two] = pieces;
  await json(await api(`/api/gates/${one!.gate.id}/decide`, { body: { decision: "approve", version: one!.gate.version, note: "Hold the stare a beat longer after the price." } }));
  await json(await api(`/api/gates/${two!.gate.id}/decide`, { body: { decision: "kill", version: two!.gate.version, note: "Never end on the explanation." } }));
  const prompts = await makeOrderB();
  // No lessons run was due: two notes, minutes old.
  expect(t.agent.requests.some((r) => r.purpose === "lessons")).toBe(false);
  expect(await t.db.select().from(lessons)).toEqual([]);
  expect(prompts.length).toBeGreaterThan(0);
  for (const p of prompts) expect(p).toContain("Never end on the explanation.");
}, 120_000);

// G2 (sheet): a piece's bare Approve (no note, no hook pick) wrote nothing
// the lessons run reads (shared/piece-gate.ts approve(): noteSignal only with
// a note). The clip world kept every verdict as a feedback row; the order world
// kept only words, so "what Rye approves" was invisible to learning. Fixed
// 2026-12-06 (Rye's answer 3a): every Approve, Redo and Kill on a piece is a
// review with the piece as he saw it (shared/piece-verdicts.ts).
test("G2: a bare Approve on a piece is evidence the lessons run can read", async () => {
  const { api, pieces } = await roomWith(2);
  for (const p of pieces) await json(await api(`/api/gates/${p.gate.id}/decide`, { body: { decision: "approve", version: p.gate.version } }));
  const events = await t.db.select().from(feedbackEvents);
  const reviews = await t.db.select().from(feedback);
  for (const p of pieces) {
    const seen = events.some((e) => e.target === `piece:${p.id}`) || reviews.some((r) => r.clipId === p.id);
    expect(seen, `nothing recorded for the approve of ${p.id}`).toBe(true);
  }
  expect(reviews.map((r) => [r.verdict, r.text, (r.clip as { kind?: string; piece_kind?: string }).piece_kind])).toEqual([
    ["approve", null, "short"],
    ["approve", null, "short"],
  ]);
});

// G7 (sheet): the planner read only order-stage lessons, so the pieces Rye kept
// killing never changed what got planned. Now it reads a tally of his piece
// verdicts per kind for the lane (shared/piece-verdicts.ts pieceTally).
test("G7: the next order's planner sees which kinds of piece Rye kept and killed", async () => {
  const { api, pieces } = await roomWith(2);
  const [one, two] = pieces;
  await json(await api(`/api/gates/${one!.gate.id}/decide`, { body: { decision: "approve", version: one!.gate.version } }));
  await json(await api(`/api/gates/${two!.gate.id}/decide`, { body: { decision: "kill", version: two!.gate.version } }));
  await makeOrderB();
  const plan = t.agent.requests.find((r) => r.purpose === "order_plan" && r.orderId === ORDER_ID)?.prompt ?? "";
  expect(plan).toContain("# What Rye kept and killed, by kind of piece (last 30 days)");
  expect(plan).toContain("- short: 1 approved, 0 redone, 1 killed");
}, 120_000);

// G3 (sheet): the answers to the clarifying questions shape this order's plan
// (stations/10-plan/clarify.ts answerLines) but live only in app_state; no
// feedback row or event kept them, so the same question came back next time.
// Fixed 2026-12-06: the plan keeps each answer as a taste note at stage order
// (stations/10-plan/clarify.ts keepAnswers).
test("G3: Rye's answer to a clarifying question is kept in the memory", async () => {
  await seedOrder(t.db, t.blobs, { status: "submitted", briefText: "make something" });
  t.agent.enqueue(success(routeOut([{ lane: "divine-union", series: null, ask: "something", videos: [1, 2] }], [], [{ question: "How long should the shorts be?", options: ["Under 30 s", "About a minute"] }])));
  await settle(1);
  const q = t.messenger.sent.find((m) => m.text === "How long should the shorts be?");
  expect(q).toBeDefined();
  t.agent.enqueue(
    success(routeOut([{ lane: "divine-union", series: null, ask: "something", videos: [1, 2] }])),
    success({ pieces: [modelPiece({ ...SHORT, intent: "The aura tax" })], shoot_list: [], questions: [], deferred: [] }),
  );
  // Answered through the clarify handler itself: the bot's own routing swallows this tap today (F1, its own test below).
  await onButton(t.app.ctx.deps, "cb-1", q!.opts.buttons![0]![0]!.data);
  await settle(3);
  expect((await getOrder(t.db, ORDER_ID))?.status).toBe("plan_review");
  // The plan heard it.
  expect(t.agent.requests.find((r) => r.purpose === "order_plan")?.prompt).toContain("How long should the shorts be? Under 30 s");
  // The memory should too.
  const kept = await t.db.select().from(feedbackEvents).where(like(feedbackEvents.text, "%How long should the shorts be?%"));
  expect(kept.map((e) => [e.lane, e.kind, e.stage, e.target, e.text])).toEqual([
    ["divine-union", "taste", "order", `order:${ORDER_ID}`, "Answered before the plan: How long should the shorts be? Under 30 s"],
  ]);
});

// G9 (sheet, Rye's answer 5a): the plan card and the order card each say, in
// one line, which of his lessons the runs behind them loaded. No lessons, no line.
test("G9: the plan card and the order card name the lessons they used", async () => {
  await t.db.insert(lessons).values([
    { text: "Open on the price.", lane: "divine-union", scope: "general", stage: "order", source: "rye", evidence: [] },
    { text: "Hold the stare a beat after the price.", lane: "divine-union", scope: "edit", stage: "edit", source: "rye", evidence: [] },
    { text: "End on the receipt, never on the explanation.", lane: "divine-union", scope: "edit", stage: "edit", source: "rye", evidence: [] },
    { text: "A Regen Civics lesson the Divine Union cards never name.", lane: "regen-civics", scope: "general", stage: "order", source: "rye", evidence: [] },
  ]);
  await makeOrderB();
  const card = t.messenger.sent.find((m) => / plan: /.test(m.text));
  expect(card?.text).toContain("\nUsing 1 of your lessons: Open on the price.");
  const orderCard = [...t.messenger.edits.map((e) => e.text), ...t.messenger.texts()].filter((x) => /^Order \d+: /.test(x) && /piece/.test(x)).at(-1);
  expect(orderCard).toMatch(/\nUsing 2 of your lessons: (Hold the stare a beat after the price; End on the receipt, never on the explanation|End on the receipt, never on the explanation; Hold the stare a beat after the price)\.$/);
  expect(t.messenger.texts().join("\n")).not.toContain("Regen Civics lesson");
}, 120_000);

test("G9: with no lessons, no card has the line", async () => {
  await makeOrderB();
  const all = [...t.messenger.texts(), ...t.messenger.edits.map((e) => e.text)];
  expect(all.some((x) => / plan: /.test(x))).toBe(true);
  expect(all.join("\n")).not.toContain("of your lessons");
}, 120_000);

// G4 (sheet): the planner's own questions reached the plan card as plain
// "Question: ..." lines (stations/10-plan/card.ts) with no choices to tap;
// Rye could only answer by Edit and typing. Fixed 2026-12-06 (Rye's answer
// 4c): the planner asks only what it can't settle, each question with 2 to 4
// choices, as buttons under the plan card; a tap replans with the pick, and
// the pick is kept as a taste note.
test("G4: a question the planner asks on the plan card comes with choices to tap", async () => {
  await seedOrder(t.db, t.blobs, {
    status: "submitted",
    briefText: "Shorts from the aura tax session, and maybe a long one if there is enough.",
    sources: [
      { sourceId: SOURCE_A, transcript: timedTranscript(SPOKEN_A) },
      { sourceId: SOURCE_B, transcript: timedTranscript(SPOKEN_B) },
    ],
  });
  const question = "Should the long one open on the receipt or on the stare?";
  t.agent.enqueue(
    success(routeOut([{ lane: "divine-union", series: null, ask: "shorts, maybe a long one", videos: [1, 2] }])),
    // The model also wrote "You decide": Approve already means that, so it gets no button.
    success({ pieces: [modelPiece({ ...SHORT, intent: "The aura tax" })], shoot_list: [], questions: [{ question, options: ["On the receipt", "On the stare", "You decide"] }], deferred: [] }),
  );
  await settle(1);
  const card = t.messenger.sent.find((m) => m.text.includes(question));
  expect(card).toBeDefined();
  const g0 = ["Approve plan", "Edit", "Kill"];
  const choices = (card!.opts.buttons ?? []).flat().filter((b) => !g0.includes(b.text) && !/sheet/i.test(b.text));
  expect(choices.length).toBeGreaterThanOrEqual(2);
  expect(choices.map((b) => b.text)).toEqual(["On the receipt", "On the stare"]);
  // A tap replans with the pick.
  t.agent.enqueue(success({ pieces: [modelPiece({ ...SHORT, keep: 1, intent: "The aura tax" })], shoot_list: [], questions: [], deferred: [] }));
  await t.app.handle(button(choices[0]!.data));
  expect(t.messenger.answers.at(-1)?.text).toBe("Got it");
  expect(t.messenger.texts()).toContain("Replanning order 1 with your pick: On the receipt.");
  await settle(2);
  const replan = t.agent.requests.find((r) => r.purpose === "order_replan")?.prompt ?? "";
  expect(replan).toContain(`Answered on the plan: ${question} On the receipt`);
  expect((await getOrder(t.db, ORDER_ID))?.planVersion).toBe(2);
  // And the memory keeps it, as an answer about the order.
  const kept = await t.db.select().from(feedbackEvents).where(like(feedbackEvents.text, "Answered on the plan:%"));
  expect(kept.map((e) => [e.lane, e.kind, e.stage, e.target, e.text])).toEqual([["divine-union", "taste", "order", `order:${ORDER_ID}`, `Answered on the plan: ${question} On the receipt`]]);
  // The new card's old buttons are out of date.
  await t.app.handle(button(choices[1]!.data));
  expect(t.messenger.answers.at(-1)?.text).toBe("That card is out of date. Use the newest card for order 1.");
});

// F1 (sheet, fixed 2026-12-06): a clarifying answer's button data is c:<orderId>:<q>:<option>
// (stations/10-plan/clarify.ts askClarify); a shadow trial's compare button is
// c:<gateId>:<pick>, and app/inbound.ts sends every "c:" tap to the compare
// handler first (app/trials.ts isCompareButton matched any "c:" then). The
// tap answers "Unknown button", the answer is lost, and the order waits out
// CLARIFY_WAIT_MS (30 minutes) before it plans without it.
test("F1: tapping a clarifying answer in Telegram is heard and the plan goes ahead with it", async () => {
  const { seq } = await seedOrder(t.db, t.blobs, { status: "submitted", briefText: "make something" });
  t.agent.enqueue(success(routeOut([{ lane: "divine-union", series: null, ask: "something", videos: [1, 2] }], [], [{ question: "How long should the shorts be?", options: ["Under 30 s", "About a minute"] }])));
  await settle(1);
  const q = t.messenger.sent.find((m) => m.text === "How long should the shorts be?");
  expect(q).toBeDefined();
  t.agent.enqueue(
    success(routeOut([{ lane: "divine-union", series: null, ask: "something", videos: [1, 2] }])),
    success({ pieces: [modelPiece({ ...SHORT, intent: "The aura tax" })], shoot_list: [], questions: [], deferred: [] }),
  );
  await t.app.handle(button(q!.opts.buttons![0]![0]!.data));
  expect(t.messenger.answers.at(-1)?.text).toBe("Got it");
  expect(t.messenger.texts()).toContain(`Planning order ${seq} now.`);
  await settle(3);
  expect((await getOrder(t.db, ORDER_ID))?.status).toBe("plan_review");
  expect(t.agent.requests.find((r) => r.purpose === "order_plan")?.prompt).toContain("How long should the shorts be? Under 30 s");
});
