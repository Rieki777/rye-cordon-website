// The order planner (stations/10-plan): the router never sees a bible, each
// lane's run sees only its lane, deferred asks reach the card, the estimate
// follows the unit table, and a piece is tier A only when its lane's budget
// is short. Fake agent, real MySQL, real contract and profiles.
import { asc, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import type { AgentRequest } from "../../shared/agent.ts";
import { getJson } from "../../shared/blob.ts";
import type { Db } from "../../shared/db/client.ts";
import { agentRuns, gates, lessons, orderFiles, orderPlans, orders, spendLedger, transcripts, uploads } from "../../shared/db/schema.ts";
import { orderJsonKey, planKey, type Plan, type PlanPiece } from "../../shared/order-contract.ts";
import { getOrder } from "../../shared/orders.ts";
import { renderPlanCard } from "../../stations/10-plan/card.ts";
import { AUPHONIC_USD_PER_MINUTE, TYPICAL_SHARE, miningUsd, pieceUsd, planningUsd, pricePlan, readyText, transcriptionUsd } from "../../stations/10-plan/estimate.ts";
import { fitToSpeech, planOrder, speechErrors, speechOf, type PlanDeps } from "../../stations/10-plan/plan.ts";
import { transcriptLines } from "../../shared/transcript-lines.ts";
import { laneRegistryLines } from "../../stations/10-plan/route.ts";
import { testConfig } from "../helpers/config.ts";
import { createTestDb } from "../helpers/db.ts";
import { FakeAgent, success } from "../helpers/fake-agent.ts";
import { MemoryBlobStore } from "../helpers/fake-storage.ts";
import { FakeMessenger } from "../helpers/fake-telegram.ts";
import { ORDER_ID, SOURCE_A, SOURCE_B, fakeTranscript, longTranscript, modelPiece, orderSheet, planPiece, routeOut, seedOrder } from "../helpers/order-plans.ts";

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

const route = (groups: unknown[], deferred: string[] = [], clarify: unknown[] = []) => success(routeOut(groups, deferred, clarify), 0.05, 1);
const lanePlan = (pieces: unknown[], extra: { questions?: string[]; deferred?: string[]; shoot_list?: unknown[] } = {}) =>
  success({ pieces, shoot_list: extra.shoot_list ?? [], questions: extra.questions ?? [], deferred: extra.deferred ?? [] }, 0.2, 2);
const textOf = (r: AgentRequest | undefined) => `${r?.systemPrompt}\n${r?.prompt}`;

/** What each lane's material says, so a leak shows up as text in another lane's run. */
const DU_DOCS = ["# docs/lanes/divine-union/", "Kayfabe is the line between satire and fraud", "11,111 lifetimes"];
const CIVICS_DOCS = ["# docs/lanes/regen-civics/bible.md", "Regen Civics: lane bible"];

describe("lane walls", () => {
  test("the router sees lane one-liners and no bible; each lane's run sees only its own bible and lessons", async () => {
    await seedOrder(db, blobs, { status: "understanding", lane: "regen-civics", briefText: "Amora hiring shorts and a talk about what I'm building." });
    await db.insert(lessons).values([
      { text: "CIVICS-ORDER-LESSON two hiring shorts is plenty.", lane: "regen-civics", scope: "general", stage: "order", source: "rye", evidence: [] },
      { text: "DU-ORDER-LESSON one long-form a week.", lane: "divine-union", scope: "general", stage: "order", source: "rye", evidence: [] },
      { text: "CIVICS-STORY-LESSON a story-stage lesson.", lane: "regen-civics", scope: "clips", stage: "story", source: "rye", evidence: [] },
    ]);
    // The Rye lane folded into Regen Civics (2026-11-22): its building talk is a Regen Civics piece now.
    agent.enqueue(
      route([{ lane: "regen-civics", series: "Amora", ask: "hiring shorts and a building talk", videos: [1, 2] }]),
      lanePlan([
        modelPiece({ series: "Amora", platforms: ["youtube_short", "tiktok", "instagram_reel", "linkedin"], count: 2 }),
        modelPiece({ series: null, platforms: ["instagram_reel"], videos: [{ video: 2, hint_lines: [] }], length_sec: { min: 20, max: 30 } }),
      ]),
    );
    const plan = await planOrder(deps(), ORDER_ID);
    expect(plan?.pieces.map((p) => [p.n, p.lane, p.series, p.count])).toEqual([
      [1, "regen-civics", "Amora", 2],
      [2, "regen-civics", null, 1],
    ]);
    const [router, civics] = agent.requests;
    expect(agent.requests.map((r) => [r.purpose, r.lane, r.model])).toEqual([
      ["order_route", "regen-civics", "test-planner-model"],
      ["order_plan", "regen-civics", "test-planner-model"],
    ]);
    // The router: the registry's one-liners, the videos, and nothing from docs/lanes/ or the lessons.
    expect(textOf(router)).toContain(laneRegistryLines());
    for (const leak of [...DU_DOCS, ...CIVICS_DOCS, "docs/lanes/", "ORDER-LESSON", "kayfabe.md"]) expect(textOf(router)).not.toContain(leak);
    // The lane's run: its own bible and order lessons, nobody else's, and no story-stage lessons.
    for (const own of CIVICS_DOCS) expect(textOf(civics)).toContain(own);
    expect(textOf(civics)).toContain("CIVICS-ORDER-LESSON");
    for (const leak of [...DU_DOCS, "DU-ORDER-LESSON", "CIVICS-STORY-LESSON"]) expect(textOf(civics)).not.toContain(leak);
    expect(textOf(civics)).toContain("video 1:");
    expect(textOf(civics)).toContain("video 2:");
  });

  test("the reverse: a Divine Union run carries its kayfabe rules and no sincere lane's bible", async () => {
    await seedOrder(db, blobs, { status: "understanding" });
    await db.insert(lessons).values({ text: "CIVICS-ORDER-LESSON keep it calm.", lane: "regen-civics", scope: "general", stage: "order", source: "rye", evidence: [] });
    agent.enqueue(route([{ lane: "divine-union", series: null, ask: "shorts", videos: [1, 2] }]), lanePlan([modelPiece()]));
    await planOrder(deps(), ORDER_ID);
    const du = agent.requests[1];
    for (const own of DU_DOCS) expect(textOf(du)).toContain(own);
    for (const leak of [...CIVICS_DOCS, "CIVICS-ORDER-LESSON"]) expect(textOf(du)).not.toContain(leak);
  });
});

describe("the plan, the card and the ledger", () => {
  test("plan v1 goes to R2 and order.json, the order waits at G0, and the card goes out with its buttons", async () => {
    // Speech enough for the long-form (F2 shortens a piece to what its videos hold).
    const transcript = longTranscript();
    const { seq } = await seedOrder(db, blobs, { status: "understanding", sources: [{ sourceId: SOURCE_A, transcript }, { sourceId: SOURCE_B, transcript }] });
    agent.enqueue(
      route([{ lane: "divine-union", series: null, ask: "a YouTube piece and shorts", videos: [1, 2] }], ["posting"]),
      lanePlan([
        modelPiece({ format: "longform", intent: "The whole session", platforms: ["youtube_long"], length_sec: { min: 480, max: 720 }, videos: [{ video: 1, hint_lines: [] }, { video: 2, hint_lines: [] }], adds: { graphics: true, broll: false, voiceover: "Rye's voice", music: false, ai_shots: false }, hook_variants: 1 }),
        modelPiece({ count: 3, intent: "Aura tax shorts" }),
      ]),
    );
    const plan = await planOrder(deps(), ORDER_ID);
    expect(plan).not.toBeNull();
    const order = await getOrder(db, ORDER_ID);
    expect(order).toMatchObject({ status: "plan_review", planVersion: 1 });
    const saved = (await getJson(blobs, planKey(ORDER_ID, 1))) as Plan;
    expect(saved).toEqual(plan);
    expect(((await getJson(blobs, orderJsonKey(ORDER_ID))) as { plan: Plan; sources: unknown[] }).plan).toEqual(plan);
    expect(await db.select().from(orderPlans)).toMatchObject([{ orderId: ORDER_ID, version: 1, madeBy: "planner", r2Key: planKey(ORDER_ID, 1) }]);
    // The voiceover ask is held back, said on the card, and the add is off.
    expect(plan?.pieces[0]).toMatchObject({ adds: { voiceover: null }, deferred: ["narration in your voice (M2, voiceover)"] });
    const [gate] = await db.select().from(gates);
    expect(gate).toMatchObject({ kind: "order_plan", subjectRef: ORDER_ID, status: "open", laneId: "divine-union" });
    const card = messenger.sent.at(-1);
    // QA copy: one line first, then the pieces in plain words (the brief check is on the order sheet).
    expect(card?.text.split("\n")[0]).toMatch(new RegExp(`^Order ${seq} plan: 4 pieces, about \\$\\d+, ready by \\d{1,2}:\\d\\d (am|pm), about \\d+ minutes of your review\\.$`));
    expect(readyText(plan!.est_ready_minutes)).toMatch(/^about/);
    expect(card?.text).toContain(
      ["Divine Union", " 1  Long-form, 8-12 min, for YouTube: The whole session (videos 1, 2)", " 2  3 shorts, 30-45 s, for Shorts, TikTok, Reels: Aura tax shorts (video 1)"].join("\n"),
    );
    expect(card?.text).not.toContain("turn:");
    expect(card?.text).toContain("Not yet: posting (later), narration in your voice (next build). Piece 1 ships without them.");
    expect(card?.opts.buttons?.[0]).toEqual([
      { text: "Approve plan", data: `g:${gate!.id}:a` },
      { text: "Edit", data: `g:${gate!.id}:r` },
      { text: "Kill", data: `g:${gate!.id}:k` },
    ]);
    expect(gate?.tgMessageId).toBe(card?.id);
    // The estimate in the ledger: an estimate row per lane and provider, never counted.
    const rows = await db.select().from(spendLedger).where(eq(spendLedger.kind, "estimate"));
    // Red team H5: Claude and the Deepgram minutes the order already paid for.
    expect(rows.map((r) => [r.idempotencyKey, r.subject])).toEqual([
      [`estimate:${ORDER_ID}:v1:divine-union:anthropic`, ORDER_ID],
      [`estimate:${ORDER_ID}:v1:divine-union:deepgram`, ORDER_ID],
    ]);
    expect(rows.reduce((n, r) => n + r.amountUsd, 0)).toBeCloseTo(plan!.est_usd_total, 3);
    // Every run is the order's: subject the order id, under the job's caps.
    expect(agent.requests.map((r) => [r.sourceId, r.maxTurns, r.maxBudgetUsd])).toEqual([
      [ORDER_ID, 3, 0.15],
      [ORDER_ID, 4, 0.4],
    ]);
  });

  test("pieces that break the contract get one retry with the errors; a second failure fails the order loudly", async () => {
    await seedOrder(db, blobs, { status: "understanding" });
    const bad = modelPiece({ format: "longform", platforms: ["youtube_long", "tiktok"], length_sec: { min: 300, max: 500 } });
    agent.enqueue(route([{ lane: "divine-union", series: null, ask: "a long one", videos: [1] }]), lanePlan([bad]), lanePlan([modelPiece()]));
    expect(await planOrder(deps(), ORDER_ID)).not.toBeNull();
    expect(agent.requests[2]?.prompt).toContain("TikTok (tiktok) does not take a longform");
    expect(agent.requests[2]?.idempotencyKey).toBeUndefined();

    for (const t of [orders, orderFiles, uploads, transcripts, orderPlans, gates]) await db.delete(t);
    const { seq } = await seedOrder(db, blobs, { status: "understanding" });
    agent.enqueue(route([{ lane: "divine-union", series: null, ask: "a long one", videos: [1] }]), lanePlan([bad]), lanePlan([bad]));
    expect(await planOrder(deps(), ORDER_ID, { jobKey: "order_plan:o:v1" })).toBeNull();
    expect(await getOrder(db, ORDER_ID)).toMatchObject({ status: "failed", failedStage: "plan" });
    expect(messenger.sent.at(-1)?.text).toMatch(new RegExp(`^Order ${seq}: planning failed: the Divine Union planner's output failed its checks twice`));
    expect(agent.requests.slice(-3).map((r) => r.idempotencyKey)).toEqual(["order_plan:o:v1:route-1", "order_plan:o:v1:order_plan-divine-union-1", "order_plan:o:v1:order_plan-divine-union-2"]);
  });

  // F6 (real order 2, 2026-12-06): the prompt promised word ids the lines never showed, so the model
  // cited lines (s1:L19-s1:L21) and the contract refused every fill and protected range, twice.
  const fill = (from: string, to: string) => ({ from, to, kind: "overlay", show: "the receipt", why: "the price lands", sources: ["graphic"], est_usd: 0.1 });
  test.each([
    ["line ids", { from: "s1:L1", to: "s1:L1" }, { from: "s1:L2", to: "s1:L2" }],
    ["word ids", { from: "s1:w2", to: "s1:w6" }, { from: "s1:w8", to: "s1:w12" }],
  ])("F6: fills and protected ranges that cite %s pass the plan's checks the first time", async (_what, f, p) => {
    await seedOrder(db, blobs, { status: "understanding" });
    const piece = modelPiece({ videos: [{ video: 1, hint_lines: ["s1:L1-L2"] }], fills: [fill(f.from, f.to)], protect: [{ ...p, kind: "reaction_hold" }] });
    agent.enqueue(route([{ lane: "divine-union", series: null, ask: "a short", videos: [1] }]), lanePlan([piece]));
    const plan = await planOrder(deps(), ORDER_ID);
    expect(agent.requests.map((r) => r.purpose)).toEqual(["order_route", "order_plan"]);
    // The lines show the word ranges the prompt promises: "There is a tax on your aura." is words 1 to 7.
    expect(agent.requests[1]?.prompt).toContain("s1:L1 w1-w7 @1.0 S0: There is a tax on your aura.");
    expect(agent.requests[1]?.prompt).toContain("s1:L2 w8-w12 @");
    const [made] = plan!.pieces;
    const words = (x: { from: string; to: string }) => (x.from.includes(":L") ? { from: x.from === "s1:L1" ? "s1:w1" : "s1:w8", to: x.to === "s1:L1" ? "s1:w7" : "s1:w12" } : x);
    expect(made?.fills[0]?.anchor).toEqual({ source_id: SOURCE_A, ...words(f) });
    expect(made?.protect[0]).toEqual({ source_id: SOURCE_A, ...words(p), kind: "reaction_hold" });
  });

  test("an order not waiting to be planned is left alone", async () => {
    await seedOrder(db, blobs, { status: "producing" });
    expect(await planOrder(deps(), ORDER_ID)).toBeNull();
    expect(agent.requests).toHaveLength(0);
  });
});

describe("the estimate", () => {
  const sheet = orderSheet();
  test("each piece is priced from the run caps; mining per chunk; a 25-piece, 6-video hour lands in $25 to $30 at 60% of the caps", () => {
    // M1 1.6b: packaging is priced as its run and its lint retry half the time.
    // Red team H5: runs at 60% of their caps without history; the judge per batch, not per piece.
    // F8: the Director's caps are $1.00 a Short and $2.50 a long-form (a Short's first pass cost $0.56 live).
    expect(pieceUsd({ format: "short" })).toBeCloseTo((1.0 + 2 * 0.1 + 1.5 * 0.2) * TYPICAL_SHARE, 4);
    expect(pieceUsd({ format: "longform" })).toBeCloseTo((2.5 + 2 * 0.1 + 1.5 * 0.2) * TYPICAL_SHARE, 4);
    expect(miningUsd([{ duration_sec: 612 }])).toBeCloseTo((2 * 0.25 + 2 * 0.15 + 0.2 + 0.2) * TYPICAL_SHARE, 4);
    const priced = pricePlan(sheet.plan!, sheet.sources, {});
    const [short, long] = priced.plan.pieces;
    expect(short?.est_usd).toBeCloseTo(pieceUsd({ format: "short" }), 4);
    expect(long?.est_usd).toBeCloseTo(pieceUsd({ format: "longform" }), 4);
    expect(priced.plan.est_usd_total).toBeCloseTo(short!.est_usd + long!.est_usd + miningUsd(sheet.sources.slice(0, 1)) + planningUsd(1) + transcriptionUsd(sheet.sources), 3);

    const six = Array.from({ length: 6 }, (_, i) => ({ ...sheet.sources[0]!, source_id: `S${i}`, n: i + 1, duration_sec: 600 }));
    const big: Plan = {
      ...sheet.plan!,
      pieces: [
        planPiece(1, { format: "longform", platforms: ["youtube_long"], length_sec: { min: 480, max: 720 }, sources: six.map((s) => ({ source_id: s.source_id, hint_lines: [] })) }),
        ...Array.from({ length: 8 }, (_, i) => planPiece(i + 2, { count: 3, sources: [{ source_id: six[i % 6]!.source_id, hint_lines: [] }] })),
      ],
    };
    // At 35% this hour was quoted at $7 to $10; priced at 60% with every run it pays for, it was about $17.60,
    // and with the Director's real caps (F8) it is about $27.
    const total = pricePlan(big, six, {}).plan.est_usd_total;
    expect(total).toBeGreaterThanOrEqual(25);
    expect(total).toBeLessThanOrEqual(30);
  });

  test("voice tier B adds Auphonic minutes; a lane whose budget is short gets tier A only, not dropped", () => {
    const tierB = { ...sheet, sources: sheet.sources.map((s) => ({ ...s, voice_tier: "B" as const })) };
    const p = (over: Partial<PlanPiece>) => planPiece(1, { lane: "regen-civics", count: 2, length_sec: { min: 30, max: 60 }, ...over });
    const plan: Plan = { ...tierB.plan!, pieces: [p({}), p({ n: 2, piece_id: `${ORDER_ID}-p02` })] };
    const enhance = (60 / 60) * 2 * AUPHONIC_USD_PER_MINUTE;
    const roomy = pricePlan(plan, tierB.sources, { "regen-civics": 100 });
    expect(roomy.plan.pieces.map((x) => x.tier_a_only)).toEqual([false, false]);
    expect(roomy.plan.pieces[0]?.est_usd).toBeCloseTo(pieceUsd({ format: "short" }) * 2 + enhance, 3);
    expect(roomy.byLane.get("regen-civics")?.enhanceUsd).toBeCloseTo(2 * enhance, 3);
    // Room for one piece's cleanup, not two: the second is tier A only, and priced without it.
    const short = pricePlan(plan, tierB.sources, { "regen-civics": enhance * 1.5 });
    expect(short.plan.pieces.map((x) => [x.status, x.tier_a_only])).toEqual([
      ["planned", false],
      ["planned", true],
    ]);
    expect(short.plan.pieces[1]?.est_usd).toBeCloseTo(pieceUsd({ format: "short" }) * 2, 3);
    const card = renderPlanCard({ seq: 9, sources: tierB.sources }, short.plan, "G1");
    // QA copy: the tier A note is on the order sheet (its piece's Details), not the card.
    expect(card.text).not.toContain("tier A only");
    expect(short.plan.pieces[1]?.tier_a_only).toBe(true);
    // Tier A sources (or unknown) never pay for cleanup.
    expect(pricePlan(plan, sheet.sources, { "regen-civics": 0 }).plan.pieces.map((x) => x.tier_a_only)).toEqual([false, false]);
  });
});

test("the order sheet's sources come from order_files in pick order, with transcript durations", async () => {
  await seedOrder(db, blobs, { status: "understanding" });
  // A video number the router made up is an error it fixes on its retry, never "every video".
  agent.enqueue(
    route([{ lane: "divine-union", series: null, ask: "shorts", videos: [9] }]),
    route([{ lane: "divine-union", series: null, ask: "shorts", videos: [1, 2] }]),
    lanePlan([modelPiece({ videos: [{ video: 2, hint_lines: [] }] })]),
  );
  const plan = await planOrder(deps(), ORDER_ID);
  expect(agent.requests[1]?.prompt).toContain("- groups[0]: there is no video 9");
  expect(agent.requests[2]?.prompt).toContain("video 1:");
  expect(plan?.pieces[0]?.sources).toEqual([{ source_id: SOURCE_B, hint_lines: [] }]);
  const order = (await getJson(blobs, orderJsonKey(ORDER_ID))) as { sources: { source_id: string; n: number; duration_sec: number }[] };
  expect(order.sources.map((s) => [s.source_id, s.n, s.duration_sec])).toEqual([
    [SOURCE_A, 1, 612.4],
    [SOURCE_B, 2, 612.4],
  ]);
  expect((await db.select().from(agentRuns).orderBy(asc(agentRuns.id))).map((r) => r.purpose)).toEqual(["order_route", "order_route", "order_plan"]);
});

// F2 (e2e sheet): a piece can't run longer than the speech its videos hold (the Director cuts on words).
describe("F2: lengths the footage can fill", () => {
  const order = orderSheet();
  // Video 1 holds about 4.7 s of speech; video 2 about 60 s.
  const lines = new Map([
    [SOURCE_A, transcriptLines(fakeTranscript(), 1)],
    [SOURCE_B, transcriptLines(longTranscript(60), 2)],
  ]);
  const on = (...ids: string[]) => ids.map((source_id) => ({ source_id, hint_lines: [] }));

  test("the speech a piece's videos hold is summed; a video with no transcript isn't measured", () => {
    expect(speechOf(planPiece(1, { sources: on(SOURCE_A) }), order, lines)).toBeCloseTo(4.7, 1);
    expect(speechOf(planPiece(1, { sources: on(SOURCE_A, SOURCE_B) }), order, lines)).toBeGreaterThan(64);
    const untranscribed = { sources: order.sources.map((s) => ({ ...s, transcript_path: null })) };
    expect(speechOf(planPiece(1, { sources: on(SOURCE_A) }), untranscribed, lines)).toBeNull();
  });

  test("a piece longer than its speech is shortened, with a card note; one that fits is left alone", () => {
    const fit = fitToSpeech([planPiece(1, { sources: on(SOURCE_A) }), planPiece(2, { sources: on(SOURCE_B) })], order, lines);
    expect(fit.pieces.map((p) => p.length_sec)).toEqual([
      { min: 3, max: 9 },
      { min: 30, max: 45 },
    ]);
    expect(fit.notes).toEqual(["Shorter than asked: piece 1 is 3 to 9 s, since its videos hold about 5 s of speech."]);
    // The note is one the card prints.
    const sheet = orderSheet();
    expect(renderPlanCard(sheet, { ...sheet.plan!, pieces: [fit.pieces[0]!], notes: fit.notes }, "G1").text).toContain(`
${fit.notes[0]}`);
  });

  test("a piece its speech can't fill on its platforms is refused, so the planner tries again", () => {
    const tiny = new Map([[SOURCE_A, transcriptLines(fakeTranscript("Hi."), 1)]]);
    expect(speechErrors(planPiece(1, { sources: on(SOURCE_A) }), order, tiny)).toEqual([
      "piece 1: its videos hold about 0 s of speech, under the 3 s its platforms need; use videos with more speech, or leave it out",
    ]);
    expect(speechErrors(planPiece(1, { sources: on(SOURCE_A) }), order, lines)).toEqual([]);
  });
});
