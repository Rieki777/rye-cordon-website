// E2E audit (2026-12-05, docs/research/2026-12-05/e2e-sheet.md): does Rye's
// prompt steer the work? Two briefs on the same footage, and the two doors a
// drop comes in by. Offline, Claude is a fake, so what can be proven is what
// each run is told: the brief must reach every run whose choices it should
// change, and nothing else may differ. The gaps are marked test.fails with
// the sheet item they wait on.
import { and, eq, notInArray } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { edls, jobs, orders, uploads } from "../../shared/db/schema.ts";
import { latestGate } from "../../shared/gates.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { modelOutput } from "../helpers/builders.ts";
import { timedTranscript } from "../helpers/edl.ts";
import { button, video } from "../helpers/events.ts";
import { success } from "../helpers/fake-agent.ts";
import { studioResponder } from "../helpers/fake-studio.ts";
import { SPOKEN_A, SPOKEN_B } from "../helpers/mining.ts";
import { ORDER_ID, SOURCE_A, SOURCE_B, modelPiece, routeOut, seedOrder } from "../helpers/order-plans.ts";

const SHORT = { length_sec: { min: 3, max: 30 } };
const RECURRING = ["db_backup", "numbers_digest", "multipart_sweep", "post_today"];
const BRIEF_1 = "Three tight shorts on the aura tax. Keep the long stare after the price.";
const BRIEF_2 = "One calm short about the Ministry, slow pace, end on the receipt line.";

const apps: TestApp[] = [];
afterEach(async () => {
  for (const a of apps.splice(0)) await a.cleanup();
});

async function settle(t: TestApp, passes = 4): Promise<void> {
  for (let i = 0; i < passes; i++) {
    await t.app.drain();
    await t.db
      .update(jobs)
      .set({ runAfter: new Date(0) })
      .where(and(eq(jobs.status, "queued"), notInArray(jobs.kind, RECURRING)));
  }
}

/** One order with this brief on the shared footage, planned, approved and made; every Claude run it made. */
async function orderWith(brief: string, piece: Record<string, unknown> = {}) {
  const t = await makeTestApp();
  apps.push(t);
  await seedOrder(t.db, t.blobs, {
    status: "submitted",
    briefText: brief,
    sources: [
      { sourceId: SOURCE_A, transcript: timedTranscript(SPOKEN_A) },
      { sourceId: SOURCE_B, transcript: timedTranscript(SPOKEN_B) },
    ],
  });
  // The fake's answer is the same for both briefs, so any difference in what a run is told comes from the brief.
  t.agent.enqueue(
    success(routeOut([{ lane: "divine-union", series: null, ask: "shorts", videos: [1, 2] }])),
    success({ pieces: [modelPiece({ ...SHORT, intent: "The aura tax", ...piece })], shoot_list: [], questions: [], deferred: [] }),
  );
  await settle(t, 1);
  t.agent.otherwise(studioResponder());
  const gate = await latestGate(t.db, ORDER_ID);
  await t.app.handle(button(`g:${gate!.id}:a`));
  await settle(t);
  const run = (purpose: string) => t.agent.requests.filter((r) => r.purpose === purpose).map((r) => r.prompt);
  return { t, run };
}

/** A prompt with the brief taken out, so two runs can be compared on everything else. */
const withoutBrief = (prompt: string, brief: string) => prompt.split(brief).join("<BRIEF>");

test("two briefs on the same footage: the router and the planner each hear their own brief, and nothing else differs", async () => {
  const one = await orderWith(BRIEF_1);
  const two = await orderWith(BRIEF_2);
  for (const purpose of ["order_route", "order_plan"]) {
    const [a] = one.run(purpose);
    const [b] = two.run(purpose);
    expect(a, purpose).toContain(BRIEF_1);
    expect(a, purpose).not.toContain(BRIEF_2);
    expect(b, purpose).toContain(BRIEF_2);
    expect(withoutBrief(a!, BRIEF_1), purpose).toBe(withoutBrief(b!, BRIEF_2));
  }
});

// G5 (sheet): after the plan, the brief is gone. The Director reads the
// piece's intent and check (what the planner wrote), the lane bible and the
// lessons; it reads order.brief only to look for music words
// (stations/12-direct/director.ts:166). "Keep the long stare after the price"
// or "slow pace" survives only if the planner happened to copy it into the
// piece. The miner and the packager never saw it either. Fixed 2026-12-06:
// the brief, fenced, reaches the miner, the Director and the packager, and
// the planner's per-piece direction line reaches the Director and Check C28.
test("G5: the Director hears Rye's brief, so 'keep the long stare' reaches the cut", async () => {
  const { run } = await orderWith(BRIEF_1);
  const direct = run("direct");
  expect(direct.length).toBeGreaterThan(0);
  for (const p of direct) expect(p).toContain("Keep the long stare after the price.");
  // So do the miner's finding and picking runs and the packager, each fenced as data.
  // (The stranger test runs as mine_select too, and stays blind: only the select run itself is looked at.)
  const select = run("mine_select").filter((p) => p.includes("# The pieces to fill"));
  for (const [purpose, prompts] of [["mine_chunk", run("mine_chunk")], ["mine_select", select], ["package", run("package")]] as const) {
    expect(prompts.length, purpose).toBeGreaterThan(0);
    for (const p of prompts) expect(p, purpose).toContain(`<data name="brief">\nTyped: ${BRIEF_1}`);
  }
  // The blind judge and the stranger stay blind.
  for (const p of [...run("mine_judge"), ...run("mine_select").filter((x) => !select.includes(x))]) expect(p).not.toContain(BRIEF_1);
});

test("G5: the planner's direction line reaches the Director, and Check says when the edit doesn't follow it", async () => {
  const direction = "Hold the long stare after the price; slow pace.";
  const { t, run } = await orderWith(BRIEF_1, { direction });
  const direct = run("direct");
  expect(direct.length).toBeGreaterThan(0);
  for (const p of direct) expect(p).toContain(`Direction: ${direction}`);
  // The fake Director never says how it followed it: C28 warns, and never blocks.
  const rows = await t.db.select().from(edls);
  expect(rows.length).toBeGreaterThan(0);
  for (const r of rows) expect(r.warnings).toContainEqual(expect.stringMatching(/^C28: .*Hold the long stare after the price; slow pace\./));
});

// G6 (sheet): the map says to drop "on the drop page or straight to the bot,
// with one line about what it's for". A video sent to the bot with that line
// as its caption goes to the older clip pipeline (app/inbound.ts media ->
// ingest -> story brain -> clip cards): no order, no plan card, no review
// room, and none of the order world's planner, miner or Director lessons.
test("a captioned video sent straight to the bot becomes an upload for the story brain, not an order", async () => {
  const t = await makeTestApp();
  apps.push(t);
  t.agent.enqueue(success(modelOutput()));
  await t.app.handle(video({ caption: "#du three shorts on the aura tax, keep the stare" }));
  await t.app.drain();
  expect(await t.db.select().from(orders)).toEqual([]);
  const [up] = await t.db.select().from(uploads);
  expect(up).toMatchObject({ origin: "telegram", note: "#du three shorts on the aura tax, keep the stare", orderId: null });
  expect(t.agent.requests.map((r) => r.purpose)).toEqual(["story_brain"]);
});

test.fails("G6: a captioned video sent straight to the bot gets an order and a plan card, as a drop does", async () => {
  const t = await makeTestApp();
  apps.push(t);
  t.agent.enqueue(success(modelOutput()));
  await t.app.handle(video({ caption: "#du three shorts on the aura tax, keep the stare" }));
  await t.app.drain();
  const made = await t.db.select().from(orders);
  expect(made).toHaveLength(1);
  expect(made[0]?.briefText).toContain("three shorts on the aura tax");
});
