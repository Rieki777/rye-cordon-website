// M1 acceptance test 24 (docs/plans/m1-drop-and-uplevel.md 1.8): a piece
// through its master, QC fail, fix, pass, then its variants with technical
// QC only, and it waits in the review room ready for batch approve. The
// order is planned and approved as Rye would (G0), then the worker drains. Render (1.5) is not merged on this base, so its two steps
// are stood in for by fakes that "render" into a FakeQcRenders source as the
// flow reaches them; technical QC measures the layout only. Package (1.6b)
// passes through. At the 1.5 merge this test moves to the
// real render steps, as acceptance 22 does.
import { asc, eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { edls, jobs, pieces, qcResults } from "../../shared/db/schema.ts";
import { latestGate } from "../../shared/gates.ts";
import { getPiece } from "../../shared/pieces.ts";
import { FLOW, type StepDef } from "../../stations/10-plan/flow.ts";
import { latestEdl } from "../../stations/12-direct/director.ts";
import { noMaterials } from "../../shared/review-source.ts";
import { orderReview } from "../../stations/05-review/piece-review.ts";
import { qcClean, qcSummary } from "../../stations/15-qc/loop.ts";
import { withQc } from "../../stations/15-qc/review.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { timedTranscript } from "../helpers/edl.ts";
import { button } from "../helpers/events.ts";
import { success } from "../helpers/fake-agent.ts";
import { FakeQcRenders, criticAnswer, criticResponder, fakeTechnical } from "../helpers/fake-qc.ts";
import { studioResponder } from "../helpers/fake-studio.ts";
import { SPOKEN_A } from "../helpers/mining.ts";
import { ORDER_ID, SOURCE_A, modelPiece, routeOut, seedOrder } from "../helpers/order-plans.ts";

let t: TestApp;
let renders: FakeQcRenders;
beforeEach(async () => {
  t = await makeTestApp();
  renders = new FakeQcRenders(t.blobs);
  t.app.ctx.deps.qcRenders = renders;
  t.app.ctx.deps.qcTechnical = fakeTechnical().run;
});
afterEach(() => t.cleanup());

/** A stand-in for 1.5's render step: renders the piece's current EDL version when the flow first asks. */
function fakeRender(role: "master" | "variant"): StepDef {
  return {
    kind: "qc",
    enqueue: async () => [],
    done: async (s) => {
      const piece = await getPiece(t.db, s.pieceId!);
      if (!piece || piece.edlVersion === 0) return true;
      const have = (await renders.rendersOf(piece.id, piece.edlVersion)).filter((r) => r.role === role);
      if (have.length === 0) {
        const edl = (await latestEdl(t.db, t.blobs, piece.id))!;
        await renders.render(edl, role);
        if (role === "variant") await renders.render(edl, role);
      }
      return true;
    },
  };
}

test("a piece through master, QC fail, fix, pass, variants", async () => {
  if (!FLOW.has("render_master")) FLOW.register("render_master", fakeRender("master"));
  if (!FLOW.has("render_variants")) FLOW.register("render_variants", fakeRender("variant"));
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
  // The master's caption band sat below the safe zone: a critic fix made v2, re-rendered, and it passed.
  // It waits in the review room (1.7's step, last in the flow).
  expect(piece).toMatchObject({ status: "in_review", step: "review", edlVersion: 2 });
  const versions = await t.db.select().from(edls).where(eq(edls.pieceId, piece!.id)).orderBy(asc(edls.version));
  expect(versions.map((v) => [v.version, v.madeBy, v.checkOk])).toEqual([
    [1, "director", true],
    [2, "critic_fix", true],
  ]);
  expect((await latestEdl(t.db, t.blobs, piece!.id))!.captions.band).toBe("upper");

  const rows = await t.db.select().from(qcResults).orderBy(asc(qcResults.edlVersion), asc(qcResults.createdAt));
  expect(rows.map((r) => [r.edlVersion, r.role, r.layer, r.round, r.pass])).toEqual([
    [1, "master", "technical", 1, false],
    [1, "master", "critic", 1, false],
    [2, "master", "technical", 2, true],
    [2, "master", "critic", 2, true],
    [2, "variant", "technical", 0, true],
    [2, "variant", "technical", 0, true],
  ]);
  // Only the v2 renders' variants were made: variants never render before the master passes.
  expect((await renders.rendersOf(piece!.id, 1)).map((r) => r.role)).toEqual(["master"]);

  // One qc job per render and one critic job per master, all done; the critic was capped and booked to the order.
  const work = (await t.db.select().from(jobs)).filter((j) => j.kind === "qc" || j.kind === "critic");
  expect(work.filter((j) => j.kind === "qc").length).toBe(4);
  expect(work.filter((j) => j.kind === "critic").length).toBe(2);
  expect(work.every((j) => j.status === "done" && j.recipe !== null)).toBe(true);
  const criticRuns = t.agent.requests.filter((r) => r.purpose === "critic");
  expect(criticRuns.length).toBe(2);
  expect(criticRuns.every((r) => r.sourceId === ORDER_ID && r.maxTurns === 3 && r.maxBudgetUsd === 0.1 && r.images?.length === 2)).toBe(true);

  // What 1.7's batch approve and card read: the room's materials carry QC (withQc), and the piece batches.
  expect(await qcClean(t.db, piece!.id, renders)).toBe(true);
  const room = await orderReview(t.db, withQc(noMaterials, () => renders), ORDER_ID);
  expect(room!.pieces.map((p) => [p.clean, p.waiting, p.batchable])).toEqual([[true, true, true]]);
  expect(room!.batch.count).toBe(1);
  expect(await qcSummary(t.db, piece!.id)).toMatchObject({ edlVersion: 2, round: 2, pass: true, flags: [], overall: 10 });
});
