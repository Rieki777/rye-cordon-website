// E2E audit (2026-12-05, docs/research/2026-12-05/e2e-sheet.md): does Rye's
// prompt steer the work? Two briefs on the same footage, and the two doors a
// drop comes in by. Offline, Claude is a fake, so what can be proven is what
// each run is told: the brief must reach every run whose choices it should
// change, and nothing else may differ. The gaps are marked test.fails with
// the sheet item they wait on.
import { and, eq, notInArray } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { edls, jobs, orders, sourceMedia, transcripts, uploads } from "../../shared/db/schema.ts";
import { enqueue } from "../../shared/jobs.ts";
import { latestDraft } from "../../shared/orders.ts";
import { syncKey } from "../../stations/09-normalize/steps.ts";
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
// as its caption went to the older clip pipeline (app/inbound.ts media ->
// ingest -> story brain -> clip cards): no order, no plan card, no review
// room. Fixed 2026-12-06 (Rye's answer 1a): it is an order, with a button to
// keep the quick clips instead (stations/01-capture/bot-order.ts).
test("a video with no caption still goes to the story brain, as before", async () => {
  const t = await makeTestApp();
  apps.push(t);
  t.agent.enqueue(success(modelOutput()));
  await t.app.handle(video());
  await t.app.drain();
  expect(await t.db.select().from(orders)).toEqual([]);
  const [up] = await t.db.select().from(uploads);
  expect(up).toMatchObject({ origin: "telegram", note: null, orderId: null });
  expect(t.agent.requests.map((r) => r.purpose)).toEqual(["story_brain"]);
});

test("G6: a captioned video sent straight to the bot gets an order and a plan card, as a drop does", async () => {
  const t = await makeTestApp();
  apps.push(t);
  await t.app.handle(video({ caption: "#du three shorts on the aura tax, keep the stare" }));
  await t.app.drain();
  const made = await t.db.select().from(orders);
  expect(made).toHaveLength(1);
  expect(made[0]?.briefText).toContain("three shorts on the aura tax");
  // Never the story brain: the order plans it.
  expect(t.agent.requests.map((r) => r.purpose)).not.toContain("story_brain");
  const first = t.messenger.sent.find((m) => /^Order \d+: a plan from this video/.test(m.text));
  expect(first?.text).toBe("Order 1: a plan from this video for Divine Union, with your caption as the brief. More videos in the next minute join it. Plan card soon.");
  expect(first?.opts.buttons).toEqual([[{ text: "Quick clips instead", data: `bq:${made[0]!.id}` }]]);
  // A second video in the same minute, no caption: it joins.
  await t.app.handle(video({ messageId: 2, fileId: "file-2", fileUniqueId: "uniq-2", fileName: "take2.mp4" }));
  expect(t.messenger.texts().at(-1)).toBe("Video 2 joins order 1.");
  const [order] = await t.db.select().from(orders);
  expect(order).toMatchObject({ status: "draft", lane: "divine-union", createdBy: "bot" });
  t.telegramFiles.files.set("file-2", Buffer.from("fake mp4 bytes 2"));
  await t.app.drain();
  expect((await t.db.select().from(orders))[0]?.status).toBe("draft");
  // Both copied from Telegram. Understood as a drop is (rows only here: normalize needs ffmpeg).
  const ups = await t.db.select().from(uploads);
  expect(ups.map((u) => u.orderId)).toEqual([made[0]!.id, made[0]!.id]);
  for (const [n, u] of ups.entries()) {
    const tr = timedTranscript(n === 0 ? SPOKEN_A : SPOKEN_B);
    await t.blobs.put(`transcripts/${u.sourceId}.json`, Buffer.from(JSON.stringify(tr)), "application/json");
    await t.db.insert(transcripts).values({ sourceId: u.sourceId, r2Key: `transcripts/${u.sourceId}.json`, engine: tr.engine, durationSec: tr.duration_sec, wordCount: 12, speakers: 1 });
    await t.db.update(uploads).set({ status: "transcribed" }).where(eq(uploads.sourceId, u.sourceId));
    const now = new Date();
    await t.blobs.put(`signals/${u.sourceId}/contact.jpg`, Buffer.from([0xff, 0xd8, 0xff, 0xd9]), "image/jpeg");
    await t.db.insert(sourceMedia).values({ sourceId: u.sourceId, orderId: made[0]!.id, probe: { durationSec: 60 }, camera: "Apple iPhone 16 Pro", audioKey: `audio/${u.sourceId}.flac`, proxyKey: `proxy/${u.sourceId}.mp4`, signalsKey: `signals/${u.sourceId}/signals.json`, voiceTier: "A", normalizedAt: now, analyzedAt: now });
  }
  const { id: syncId } = await enqueue(t.db, { kind: "sync", subject: made[0]!.id, idempotencyKey: await syncKey(t.db, made[0]!.id), laneId: "divine-union" });
  await t.db.update(jobs).set({ status: "done", finishedAt: new Date() }).where(eq(jobs.id, syncId));
  // The minute is up and both videos are in R2: it goes in, like Send on the drop page.
  await t.db.update(orders).set({ updatedAt: new Date(Date.now() - 2 * 60_000) });
  await t.app.drain();
  const [sent] = await t.db.select().from(orders);
  expect(sent?.status).not.toBe("draft");
  expect(t.messenger.texts()).toContain("Order 1: 2 videos, 0.0 GB, brief: '#du three shorts on the aura tax, keep the stare'. Planning now.");
  // Then it is planned and gets its plan card.
  t.agent.enqueue(
    success(routeOut([{ lane: "divine-union", series: null, ask: "three shorts", videos: [1, 2] }])),
    success({ pieces: [modelPiece({ ...SHORT, intent: "The aura tax" })], shoot_list: [], questions: [], deferred: [] }),
  );
  await settle(t, 4);
  expect((await t.db.select().from(orders)).map((o) => [o.status, o.failedStage, o.lastError])).toEqual([["plan_review", null, null]]);
  const route = t.agent.requests.find((r) => r.purpose === "order_route")?.prompt ?? "";
  expect(route).toContain("Typed: #du three shorts on the aura tax, keep the stare");
  expect(t.messenger.texts().some((x) => /^Order 1 plan: 1 piece, /.test(x))).toBe(true);
});

test("G6: Quick clips instead drops the order and the videos go to the story brain, as before", async () => {
  const t = await makeTestApp();
  apps.push(t);
  await t.app.handle(video({ caption: "#civics a quick one about the land" }));
  const [order] = await t.db.select().from(orders);
  expect(order).toMatchObject({ lane: "regen-civics", status: "draft" });
  t.agent.enqueue(success(modelOutput()));
  await t.app.handle(button(`bq:${order!.id}`));
  expect(t.messenger.answers.at(-1)?.text).toBe("Quick clips");
  expect(t.messenger.texts().at(-1)).toBe("Order 1 is off. Quick clips instead from #1: the cards come as before.");
  expect((await t.db.select().from(orders))[0]?.status).toBe("killed");
  await t.app.drain();
  const [up] = await t.db.select().from(uploads);
  expect(up).toMatchObject({ orderId: null, lane: "regen-civics", note: "#civics a quick one about the land" });
  expect(t.agent.requests.map((r) => r.purpose)).toEqual(["story_brain"]);
  // The drop page never continues a bot's draft.
  await t.app.handle(video({ messageId: 3, fileId: "file-1", fileUniqueId: "uniq-3", caption: "#du another one" }));
  expect(await latestDraft(t.db)).toBeNull();
});
