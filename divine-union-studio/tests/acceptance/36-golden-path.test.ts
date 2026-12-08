// E2E audit (2026-12-05, docs/research/2026-12-05/e2e-sheet.md): Rye's
// whole loop as one scenario, judged against his sentence: "drop a video with
// a prompt ... it will come back with questions and choices on direction and I
// give my opinions and it constantly learns from my answers".
//
// Order A: a brief, the plan card, an Edit note by Telegram, Approve, the
// pieces made on the fake studio, then the review room: one Approve with a
// hook pick and a note, one Redo with a note (it comes back as v2 and is
// approved), one Kill with why. The lessons run folds those answers in.
// Order B: a new drop on new footage. It must read what A taught: the
// planner sees the plan lesson, the Director sees the edit lesson, where A's
// own runs saw "(no lessons yet)".
//
// Only paid services are fake (Claude answers from tests/helpers/fake-studio.ts;
// the lessons run is scripted below from what its prompt shows). The review
// room's materials are fixtures, as in acceptance 23; its decisions go through
// the real web routes and decideGate().
import { and, asc, eq, notInArray } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { AgentRequest, AgentResult } from "../../shared/agent.ts";
import { feedback, feedbackEvents, jobs, lessons, pieces } from "../../shared/db/schema.ts";
import { latestGate } from "../../shared/gates.ts";
import { getOrder } from "../../shared/orders.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { button, text } from "../helpers/events.ts";
import { success } from "../helpers/fake-agent.ts";
import { studioResponder } from "../helpers/fake-studio.ts";
import { timedTranscript } from "../helpers/edl.ts";
import { SPOKEN_A, SPOKEN_B } from "../helpers/mining.ts";
import { ORDER_ID, SOURCE_A, SOURCE_B, modelPiece, routeOut, seedOrder } from "../helpers/order-plans.ts";
import { fixtureMaterials } from "../helpers/review.ts";
import { signIn, startWeb, type Browser } from "../helpers/web.ts";

const ORDER_B = "01JORDERB0000000000000BBBB";
const SPOKEN_C = ["We accept gratitude units.", "One unit is one sincere thank you.", "The field keeps the change.", "Nobody has ever asked for a refund."];
const SPOKEN_D = ["The field does not take cards.", "It takes gratitude, and a little more.", "We count it by the lifetime.", "Please hold very still."];
const SOURCE_C = "01JSRCC0000000000000000000";
const SOURCE_D = "01JSRCD0000000000000000000";

/** Shorts the fixture footage can fill (each source is a few sentences). */
const SHORT = { length_sec: { min: 3, max: 30 } };

/** Rye's words in order A, as he would type them. */
const SAID = {
  planEdit: "Only three shorts. Shorts only for this one.",
  approve: "The stare after the price is the joke.",
  redo: "Never open on the setup. Start on the price.",
  kill: "Off brand, too explainy.",
};
/** The two lessons the scripted lessons run draws from those words. */
const EDIT_LESSON = "Never open on the setup.";
const ORDER_LESSON = "Plan only shorts unless Rye asks for a long one; he cut a plan down to three shorts.";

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

/**
 * The lessons run, scripted from its prompt the way the real model would read
 * it: Rye's redo note states a rule (an edit lesson in his own words), and his
 * plan Edit is a call on an order's plan (an order lesson). Each is added once,
 * from whichever run first shows its evidence.
 */
function lessonsResponder(): (req: AgentRequest) => AgentResult | null {
  let editAdded = false;
  let orderAdded = false;
  return (req) => {
    if (req.purpose !== "lessons") return null;
    const ops: unknown[] = [];
    // G2: a piece's Redo is a review with Rye's words on it (shared/piece-verdicts.ts), so his note arrives as that review.
    const redoReview = new RegExp(`^- review (\\d+): redo\\. Rye's words: [^\\n]*${SAID.redo.slice(0, 20)}`, "m").exec(req.prompt);
    if (redoReview && !editAdded) {
      editAdded = true;
      ops.push({ op: "add", text: EDIT_LESSON, scope: "edit", stage: "edit", source: "rye", review_ids: [Number(redoReview[1])] });
    }
    const planReviews = [...req.prompt.matchAll(/^- review (\d+): (\w+)\. Rye's words: [^\n]*\n {2}clip: (\{[^\n]*\})/gm)].filter((m) => m[3]!.includes('"kind":"plan"'));
    if (planReviews.length && !orderAdded) {
      orderAdded = true;
      ops.push({ op: "add", text: ORDER_LESSON, scope: "general", stage: "order", source: "learned", review_ids: planReviews.map((m) => Number(m[1])) });
    }
    return success({ ops, summary: ops.length ? "Open on the price; shorts unless asked." : "Nothing new." }, 0.02, 1);
  };
}

function responder(): (req: AgentRequest) => AgentResult | null {
  const studio = studioResponder();
  const learn = lessonsResponder();
  return (req) => learn(req) ?? studio(req);
}

/** The clock's recurring jobs, left on their own schedule. */
const RECURRING = ["db_backup", "numbers_digest", "multipart_sweep", "post_today"];

/**
 * A few passes of the worker, as it would run over a few minutes: the order
 * and piece drivers poll, so their next look is brought forward each pass.
 */
async function settle(passes = 4): Promise<void> {
  for (let i = 0; i < passes; i++) {
    await t.app.drain();
    await t.db
      .update(jobs)
      .set({ runAfter: new Date(0) })
      .where(and(eq(jobs.status, "queued"), notInArray(jobs.kind, RECURRING)));
  }
}

const runsFor = (orderId: string, purpose: string) => t.agent.requests.filter((r) => r.purpose === purpose && r.orderId === orderId);

async function piecesOf(orderId: string) {
  return t.db.select().from(pieces).where(eq(pieces.orderId, orderId)).orderBy(asc(pieces.id));
}

/** The review room shows fixture materials for each piece now in review (the room's view source is faked, its decisions are real). */
async function stockRoom(orderId: string): Promise<void> {
  for (const p of await piecesOf(orderId)) if (p.status === "in_review") t.review.set(p.id, fixtureMaterials(p.id, { lane: "divine-union", title: `Piece ${p.n}` }));
}

test("order A's answers become lessons, and order B's planner and Director read them", async () => {
  // ---- Order A: the drop and its brief.
  const { seq } = await seedOrder(t.db, t.blobs, {
    status: "submitted",
    briefText: "Aura tax shorts from this session. Keep the long stare after the price.",
    sources: [
      { sourceId: SOURCE_A, transcript: timedTranscript(SPOKEN_A) },
      { sourceId: SOURCE_B, transcript: timedTranscript(SPOKEN_B) },
    ],
  });
  t.agent.enqueue(
    success(routeOut([{ lane: "divine-union", series: null, ask: "aura tax shorts, keep the stare", videos: [1, 2] }])),
    success({
      pieces: [
        modelPiece({ ...SHORT, intent: "The aura tax" }),
        modelPiece({ ...SHORT, intent: "The receipt" }),
        modelPiece({ ...SHORT, intent: "The stare" }),
        modelPiece({ format: "longform", intent: "The whole session", platforms: ["youtube_long"], length_sec: { min: 480, max: 720 }, hook_variants: 1 }),
      ],
      shoot_list: [],
      questions: [],
      deferred: [],
    }),
  );
  await settle(1);
  expect(await getOrder(t.db, ORDER_ID)).toMatchObject({ status: "plan_review", planVersion: 1 });

  // The brief reached both the router and the planner.
  const [route] = runsFor(ORDER_ID, "order_route");
  const [planA] = runsFor(ORDER_ID, "order_plan");
  expect(route?.prompt ?? "").toContain("Keep the long stare after the price.");
  expect(planA?.prompt).toContain("Keep the long stare after the price.");
  // Order A is the first: nothing learned yet.
  expect(planA?.prompt).toContain("# Lessons from Rye's order plans\n\n(no lessons yet)");

  // ---- Questions and choices, round 1: the plan card. Rye taps Edit and types his note as a plain message.
  const card = t.messenger.sent.find((m) => m.text.startsWith(`Order ${seq} plan: `));
  expect(card?.opts.buttons?.flat().map((b) => b.text)).toEqual(expect.arrayContaining(["Approve plan", "Edit", "Kill"]));
  const g1 = await latestGate(t.db, ORDER_ID);
  await t.app.handle(button(`g:${g1!.id}:r`));
  t.agent.enqueue(success({ pieces: [{ ...modelPiece({ ...SHORT, intent: "The aura tax" }), keep: 1 }, { ...modelPiece({ ...SHORT, intent: "The receipt" }), keep: 2 }, { ...modelPiece({ ...SHORT, intent: "The stare" }), keep: 3 }], shoot_list: [], questions: [], deferred: [] }));
  await t.app.handle(text(SAID.planEdit, 60, null));
  await settle(1);
  expect(await getOrder(t.db, ORDER_ID)).toMatchObject({ status: "plan_review", planVersion: 2 });
  expect(runsFor(ORDER_ID, "order_replan")[0]?.prompt).toContain(SAID.planEdit);

  // Approve v2: the pieces are made on the fake studio and land in review.
  t.agent.otherwise(responder());
  const g2 = await latestGate(t.db, ORDER_ID);
  await t.app.handle(button(`g:${g2!.id}:a`));
  await settle();
  const madeA = await piecesOf(ORDER_ID);
  expect(madeA.map((p) => [p.n, p.status])).toEqual([
    [1, "in_review"],
    [2, "in_review"],
    [3, "in_review"],
    [4, "dropped"],
  ]);
  // Order A's Director worked with no edit lessons.
  const directA = runsFor(ORDER_ID, "direct");
  expect(directA.length).toBeGreaterThan(0);
  for (const r of directA) expect(r.prompt).toContain("# Lessons from Rye's earlier edits\n\n(no lessons yet)");

  // ---- Questions and choices, round 2: the review room.
  await stockRoom(ORDER_ID);
  const api: Browser = await signIn(t, web.base, String(seq));
  const room = await json(await api(`/api/orders/${ORDER_ID}/review`));
  const byN = (n: number) => room.pieces.find((p: { id: string }) => p.id.endsWith(`-p0${n}`));
  const [one, two, three] = [byN(1), byN(2), byN(3)];
  await json(await api(`/api/gates/${one.gate.id}/decide`, { body: { decision: "approve", version: one.gate.version, note: SAID.approve, choice: { hook: "h2" } } }));
  await json(await api(`/api/gates/${two.gate.id}/decide`, { body: { decision: "redo", version: two.gate.version, note: SAID.redo } }));
  await json(await api(`/api/gates/${three.gate.id}/decide`, { body: { decision: "kill", version: three.gate.version, note: SAID.kill } }));

  // The Redo is revised with Rye's note in the Director's prompt and comes back as v2.
  await settle();
  const revise = runsFor(ORDER_ID, "direct_revise");
  expect(revise.length).toBeGreaterThan(0);
  expect(revise[0]!.prompt).toContain(SAID.redo);
  const [redone] = await t.db.select().from(pieces).where(eq(pieces.id, two.id));
  expect(redone).toMatchObject({ status: "in_review", edlVersion: 2 });
  await stockRoom(ORDER_ID);
  const back = await json(await api(`/api/pieces/${two.id}`));
  await json(await api(`/api/gates/${back.piece.gate.id}/decide`, { body: { decision: "approve", version: back.piece.gate.version } }));
  await settle();
  expect((await getOrder(t.db, ORDER_ID))?.status).toBe("done");

  // ---- Learning: every answer with words is in the memory, and the lessons run made two lessons from them.
  const events = await t.db.select().from(feedbackEvents).orderBy(asc(feedbackEvents.id));
  const said = events.map((e) => e.text);
  for (const words of [SAID.approve, SAID.redo, SAID.kill]) expect(said).toContain(words);
  const planReviews = (await t.db.select().from(feedback)).filter((f) => (f.clip as { kind?: string }).kind === "plan");
  expect(planReviews.map((f) => f.verdict)).toEqual(expect.arrayContaining(["redo", "approve"]));
  const lessonsRun = t.agent.requests.filter((r) => r.purpose === "lessons");
  expect(lessonsRun.length).toBeGreaterThan(0);
  const learned = await t.db.select().from(lessons).orderBy(asc(lessons.id));
  expect(learned.map((l) => [l.stage, l.source, l.text])).toEqual(
    expect.arrayContaining([
      ["edit", "rye", EDIT_LESSON],
      ["order", "learned", ORDER_LESSON],
    ]),
  );

  // ---- Order B: new footage, a different brief.
  await seedOrder(t.db, t.blobs, {
    orderId: ORDER_B,
    status: "submitted",
    briefText: "A few shorts from the gratitude units bit.",
    sources: [
      { sourceId: SOURCE_C, transcript: timedTranscript(SPOKEN_C) },
      { sourceId: SOURCE_D, transcript: timedTranscript(SPOKEN_D) },
    ],
  });
  t.agent.enqueue(
    success(routeOut([{ lane: "divine-union", series: null, ask: "gratitude units shorts", videos: [1, 2] }])),
    success({ pieces: [modelPiece({ ...SHORT, intent: "Gratitude units" }), modelPiece({ ...SHORT, intent: "No cards" })], shoot_list: [], questions: [], deferred: [] }),
  );
  await settle(1);
  expect(await getOrder(t.db, ORDER_B)).toMatchObject({ status: "plan_review" });

  // B's planner reads what A's plan Edit taught.
  const planB = runsFor(ORDER_B, "order_plan")[0];
  const planLessons = /# Lessons from Rye's order plans\n\n([\s\S]*?)\n\n#/.exec(planB?.prompt ?? "")?.[1] ?? "";
  expect(planLessons).toContain(ORDER_LESSON);

  // B's Director reads what A's Redo taught, where A's read "(no lessons yet)".
  const gB = await latestGate(t.db, ORDER_B);
  await t.app.handle(button(`g:${gB!.id}:a`));
  await settle();
  const directB = runsFor(ORDER_B, "direct");
  expect(directB.length).toBeGreaterThan(0);
  for (const r of directB) {
    expect(r.prompt).not.toContain("# Lessons from Rye's earlier edits\n\n(no lessons yet)");
    expect(r.prompt).toContain(EDIT_LESSON);
  }
  expect((await piecesOf(ORDER_B)).every((p) => p.status === "in_review")).toBe(true);

  // What Rye was asked across order A, for the sheet: every message with buttons or a force-reply.
  const asks = t.messenger.sent.filter((m) => (m.opts.buttons?.length ?? 0) > 0 || m.opts.forceReply);
  console.log("GOLDEN-ASKS", JSON.stringify(asks.map((m) => m.text.split("\n")[0])));
  console.log("GOLDEN-TEXTS", JSON.stringify(t.messenger.texts()));
}, 120_000);
