// M1 acceptance test 24 (docs/plans/m1-drop-and-uplevel.md 1.8): a piece
// through its master, QC fail, fix, pass, then its variants with technical
// QC only, and it waits in the review room ready for batch approve. The
// order is planned and approved as Rye would (G0), then the worker drains
// through 1.5's real render steps and jobs (with acceptance 22's fake
// renderer, HyperFrames and ffmpeg) and 1.8's QC over the renders table.
// Technical QC measures only the layout, and fails the first master once:
// its caption below the safe zone. Package (1.6b) passes through. Then the
// review room shows the piece through the renders source: a playable proxy
// and the critic's sheets, signed.
import { asc, eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { edls, jobs, pieces, qcResults, renders } from "../../shared/db/schema.ts";
import { latestGate } from "../../shared/gates.ts";
import { noMaterials } from "../../shared/review-source.ts";
import { orderReview } from "../../stations/05-review/piece-review.ts";
import { latestEdl } from "../../stations/12-direct/director.ts";
import type { QcIssue } from "../../stations/15-qc/detectors.ts";
import { qcClean, qcSummary } from "../../stations/15-qc/loop.ts";
import { rendersSource } from "../../stations/15-qc/renders-source.ts";
import { withQc } from "../../stations/15-qc/review.ts";
import { RendersReviewSource } from "../../stations/14-render/review-source.ts";
import { signIn, startWeb } from "../helpers/web.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { timedTranscript } from "../helpers/edl.ts";
import { button } from "../helpers/events.ts";
import { success } from "../helpers/fake-agent.ts";
import { criticAnswer, criticResponder, fakeTechnical } from "../helpers/fake-qc.ts";
import { FakeGraphics, FakeVariantRenderer, fakeMediaTools } from "../helpers/fake-render.ts";
import { studioResponder } from "../helpers/fake-studio.ts";
import { SPOKEN_A } from "../helpers/mining.ts";
import { ORDER_ID, SOURCE_A, modelPiece, routeOut, seedOrder } from "../helpers/order-plans.ts";

let t: TestApp;
let renderer: FakeVariantRenderer;
/** The first master's caption sits below the safe zone; everything after passes. */
let failed = false;
const lowCaption = (): QcIssue[] => {
  if (failed) return [];
  failed = true;
  return [{ code: "text_outside_safe", class: "director", fail: true, at: 0.2, message: "caption c1 sits outside the safe zone", target: { item: "c1", kind: "caption" }, data: { side: "bottom" } }];
};

beforeEach(async () => {
  failed = false;
  t = await makeTestApp();
  renderer = new FakeVariantRenderer();
  Object.assign(t.app.ctx.deps, { variantRenderer: renderer, graphics: new FakeGraphics(), renderTools: fakeMediaTools(), qcRenders: rendersSource(t.db), qcTechnical: fakeTechnical(lowCaption).run });
});
afterEach(() => t.cleanup());

test("a piece through master, QC fail, fix, pass, variants", async () => {
  await seedOrder(t.db, t.blobs, { status: "submitted", briefText: "One short from the aura video.", sources: [{ sourceId: SOURCE_A, transcript: timedTranscript(SPOKEN_A) }] });
  t.agent.enqueue(
    success(routeOut([{ lane: "divine-union", series: null, ask: "one short", videos: [1] }])),
    success({ pieces: [modelPiece({ length_sec: { min: 3, max: 30 }, intent: "The aura tax" })], shoot_list: [], questions: [], deferred: [] }),
  );
  await t.app.drain();
  const gate = await latestGate(t.db, ORDER_ID);
  const critic = criticResponder(criticAnswer());
  const studio = studioResponder();
  t.agent.otherwise((req) => critic(req) ?? studio(req));
  await t.app.handle(button(`g:${gate!.id}:a`));
  await t.app.drain();

  const [piece] = await t.db.select().from(pieces).orderBy(asc(pieces.id));
  // The master's caption sat below the safe zone: a critic fix made v2, re-rendered, and it passed.
  // It waits in the review room (1.7's step, last in the flow).
  expect(piece).toMatchObject({ status: "in_review", step: "review", edlVersion: 2 });
  const versions = await t.db.select().from(edls).where(eq(edls.pieceId, piece!.id)).orderBy(asc(edls.version));
  expect(versions.map((v) => [v.version, v.madeBy, v.checkOk])).toEqual([
    [1, "director", true],
    [2, "critic_fix", true],
  ]);
  expect((await latestEdl(t.db, t.blobs, piece!.id))!.captions.band).toBe("upper");

  // 1.5's renders: v1 only its master (variants never render before the master passes); v2 the master and its variants.
  const made = await t.db.select().from(renders).where(eq(renders.pieceId, piece!.id));
  expect(made.filter((r) => r.edlVersion === 1).map((r) => r.role)).toEqual(["master"]);
  const v2 = made.filter((r) => r.edlVersion === 2);
  const variants = v2.filter((r) => r.role === "variant");
  expect(v2.filter((r) => r.role === "master").length).toBe(1);
  expect(variants.length).toBeGreaterThan(0);
  expect(made.every((r) => r.status === "done")).toBe(true);

  const rows = await t.db.select().from(qcResults).orderBy(asc(qcResults.edlVersion), asc(qcResults.createdAt));
  expect(rows.filter((r) => r.role === "master").map((r) => [r.edlVersion, r.layer, r.round, r.pass])).toEqual([
    [1, "technical", 1, false],
    [1, "critic", 1, false],
    [2, "technical", 2, true],
    [2, "critic", 2, true],
  ]);
  expect(rows.filter((r) => r.role === "variant").map((r) => [r.edlVersion, r.layer, r.pass])).toEqual(variants.map(() => [2, "technical", true]));
  expect(new Set(rows.filter((r) => r.role === "variant").map((r) => r.renderId))).toEqual(new Set(variants.map((r) => r.id)));

  // One qc job per render and one critic job per master, all done; the critic was capped, booked to the order, and saw both sheets.
  const work = (await t.db.select().from(jobs)).filter((j) => j.kind === "qc" || j.kind === "critic");
  expect(work.filter((j) => j.kind === "qc").length).toBe(made.length);
  expect(work.filter((j) => j.kind === "critic").length).toBe(2);
  expect(work.every((j) => j.status === "done" && j.recipe !== null)).toBe(true);
  const criticRuns = t.agent.requests.filter((r) => r.purpose === "critic");
  expect(criticRuns.length).toBe(2);
  expect(criticRuns.every((r) => r.sourceId === ORDER_ID && r.maxTurns === 3 && r.maxBudgetUsd === 0.1 && r.images?.length === 2)).toBe(true);

  // What 1.7's batch approve and card read: the room's materials carry QC (withQc), and the piece batches.
  const source = rendersSource(t.db);
  expect(await qcClean(t.db, piece!.id, source)).toBe(true);
  // Production's wiring (app/main.ts): the renders' media under QC, so the room sees the done master (QA M3: no master, no Approve).
  const room = await orderReview(t.db, withQc(new RendersReviewSource({ blobs: t.blobs }), () => source), ORDER_ID);
  expect(room!.pieces.map((p) => [p.clean, p.waiting, p.batchable])).toEqual([[true, true, true]]);
  expect(room!.batch.count).toBe(1);
  expect(await qcSummary(t.db, piece!.id)).toMatchObject({ edlVersion: 2, round: 2, pass: true, flags: [], overall: 10 });

  // In the review room (the renders source, as app/main.ts wires it): the v2 master plays from its
  // signed proxy, the critic's sheets show, and every signed link points at an asset that is there.
  t.app.ctx.deps.review = withQc(new RendersReviewSource({ blobs: t.blobs }), () => t.app.ctx.deps.qcRenders);
  const web = await startWeb(t);
  try {
    const api = await signIn(t, web.base);
    const res = await api(`/api/orders/${ORDER_ID}/review`);
    expect(res.status).toBe(200);
    const [shown] = ((await res.json()) as { pieces: Record<string, any>[] }).pieces;
    const masterRow = v2.find((r) => r.role === "master")!;
    expect(shown!.master).toMatchObject({ renderId: masterRow.id, fps: masterRow.fps, frames: masterRow.frames });
    expect(shown!.hooks.length).toBeGreaterThan(0);
    expect(shown!.notices).toEqual([]);
    const keyOf = (url: string) => decodeURIComponent(new URL(url).pathname.slice(1));
    for (const url of [shown!.master.url, shown!.master.poster, shown!.master.sprite, shown!.sheets.contact, shown!.sheets.hooks]) {
      expect(url).toMatch(/^https:\/\/r2\.test\/review\//);
      expect(await t.blobs.head(keyOf(url)), url).not.toBeNull();
    }
    expect(keyOf(shown!.master.url)).toBe(masterRow.proxyKey);
  } finally {
    await web.stop();
  }
});
