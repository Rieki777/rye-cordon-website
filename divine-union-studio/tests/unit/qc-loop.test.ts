// The QC loop (WP 1.8) over real MySQL with fakes for the render source, the
// technical measurements and the critic: a safe-zone failure becomes an EDL
// op, a new EDL version and a new master render, then passes; two fix rounds,
// then Rye; what code can't apply goes to the Director as a note; the steps;
// qcClean(), and what 1.7's room reads through withQc() (its batch approve).
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import type { Ctx } from "../../app/context.ts";
import type { Db } from "../../shared/db/client.ts";
import { agentRuns, edls, gates, jobs, moments, orderFiles, orders, pieces, qcResults, spendLedger, transcripts, uploads } from "../../shared/db/schema.ts";
import { enqueue } from "../../shared/jobs.ts";
import { criticAgreement } from "../../shared/metrics.ts";
import { getPiece } from "../../shared/pieces.ts";
import { StepRegistry, type StepCtx } from "../../stations/10-plan/flow.ts";
import { mineLane } from "../../stations/11-mine/mine.ts";
import { directPiece, latestEdl } from "../../stations/12-direct/director.ts";
import { MAX_FIX_ROUNDS, qcClean, qcSummary, registerQcSteps, roundOf, runCriticJob, runQcJob, type QcDeps } from "../../stations/15-qc/loop.ts";
import { FixtureReviewSource, emptyMaterials, noMaterials } from "../../shared/review-source.ts";
import { contextOf, isClean } from "../../stations/05-review/piece-review.ts";
import { withQc } from "../../stations/15-qc/review.ts";
import { testConfig } from "../helpers/config.ts";
import { createTestDb } from "../helpers/db.ts";
import { FakeAgent, success } from "../helpers/fake-agent.ts";
import { FakeQcRenders, criticAnswer, criticResponder, fakeTechnical, type Answer } from "../helpers/fake-qc.ts";
import { studioResponder } from "../helpers/fake-studio.ts";
import { MemoryBlobStore } from "../helpers/fake-storage.ts";
import { P02A, seedMakingOrder } from "../helpers/mining.ts";
import { ORDER_ID } from "../helpers/order-plans.ts";

let db: Db;
let drop: () => Promise<void>;
beforeAll(async () => ({ db, drop } = await createTestDb()));
afterAll(() => drop());

const config = testConfig();
let blobs: MemoryBlobStore;
let agent: FakeAgent;
let renders: FakeQcRenders;
let tech: ReturnType<typeof fakeTechnical>;

const deps = (): QcDeps => ({
  db,
  blobs,
  config,
  agent,
  renders,
  technical: tech.run,
  resolve: async (key) => `local:${key}`,
  enqueue: (job) => enqueue(db, job),
  reviseJob: (pieceId, fromVersion, note, laneId) => ({ kind: "direct_revise", subject: pieceId, idempotencyKey: `direct_revise:${pieceId}:v${fromVersion}:qc`, laneId, payload: { note } }),
});

/** The critic answers with these, in turn; the miner and the Director answer as the studio does. */
function critic(...answers: Answer[]) {
  const c = criticResponder(...answers);
  const studio = studioResponder();
  agent = new FakeAgent().otherwise((req) => c(req) ?? studio(req));
}

beforeEach(async () => {
  for (const t of [orders, orderFiles, uploads, transcripts, pieces, moments, edls, agentRuns, spendLedger, qcResults, jobs, gates]) await db.delete(t);
  blobs = new MemoryBlobStore();
  renders = new FakeQcRenders(blobs);
  tech = fakeTechnical();
  critic(criticAnswer());
  await seedMakingOrder(db, blobs, "divine-union");
  await mineLane({ db, blobs, agent, config }, ORDER_ID, "divine-union");
  await directPiece({ db, blobs, agent, config }, P02A);
});

/** The master of the piece's current EDL version, "rendered". */
async function master() {
  const edl = (await latestEdl(db, blobs, P02A))!;
  return renders.render(edl, "master");
}

describe("the loop", () => {
  test("a safe-zone failure becomes an EDL op, a new EDL version and a new master render, then passes", async () => {
    const m1 = await master();
    const t1 = await runQcJob(deps(), m1.id);
    expect(t1).toMatchObject({ layer: "technical", role: "master", pass: false, round: 1, edlVersion: 1 });
    expect((t1.issues as { code: string; class: string }[]).map((i) => [i.code, i.class])).toEqual([["text_outside_safe", "director"]]);
    // What technical QC was handed: the edit on the master's timeline, its protected holds and its source windows.
    const input = tech.inputs[0]!;
    expect(input.lane).toBe("divine-union");
    expect(input.protected.length).toBeGreaterThan(0);
    expect(input.references.every((r) => r.file.startsWith("local:audio/") && r.file.endsWith(".flac"))).toBe(true);
    expect(input.profile).toMatchObject({ width: 1080, height: 1920, container: "mp4" });

    const r1 = await runCriticJob(deps(), P02A, { jobKey: `critic:${P02A}:e1:${m1.id}` });
    expect(r1).toMatchObject({ status: "applied", edlVersion: 2 });
    expect(r1!.row).toMatchObject({ layer: "critic", round: 1, pass: false });
    expect(r1!.row.fixes).toMatchObject({ status: "applied", ops: [{ op: "set_captions", set: { band: "upper" } }], edl_version: 2 });
    const e2 = (await latestEdl(db, blobs, P02A))!;
    expect(e2).toMatchObject({ version: 2, made_by: "critic_fix", captions: { band: "upper" } });
    expect(e2.check.ok).toBe(true);
    const [row] = await db.select().from(edls).where(eq(edls.version, 2));
    expect(row!.note).toContain("Fixed: captions to the upper band.");
    expect((await getPiece(db, P02A))!.edlVersion).toBe(2);

    // The new version's master: QC and the critic pass, round 2.
    const m2 = await master();
    expect(await runQcJob(deps(), m2.id)).toMatchObject({ pass: true, round: 2, edlVersion: 2 });
    const r2 = await runCriticJob(deps(), P02A, { jobKey: `critic:${P02A}:e2:${m2.id}` });
    expect(r2).toMatchObject({ status: "none" });
    expect(r2!.row).toMatchObject({ pass: true, round: 2 });
    expect(r2!.row.scores).toMatchObject({ overall: 10, note: "Reads well at phone size." });

    // Batch approve's filter needs every variant through technical QC too.
    const v = await renders.render(e2, "variant");
    expect(await qcClean(db, P02A, renders)).toBe(false);
    await runQcJob(deps(), v.id);
    expect(await qcClean(db, P02A, renders)).toBe(true);
    expect(await qcSummary(db, P02A)).toMatchObject({ edlVersion: 2, round: 2, pass: true, flags: [], overall: 10, status: "none" });
  });

  test("two fix rounds, then Rye sees it with the critic's note and scores", async () => {
    renders.layoutOptions = { outside: false };
    critic(criticAnswer({ failed: ["text_over_mouth"], worst: [{ at_sec: 1.5, problem: "the hook card sits on a mouth", fix: { op: "framing", segment: null, mode: "center" } }], note: "The card covers a mouth at 1.5 s." }));
    const statuses: string[] = [];
    for (let i = 0; i < MAX_FIX_ROUNDS + 2; i++) {
      const piece = (await getPiece(db, P02A))!;
      const m = await master();
      await runQcJob(deps(), m.id);
      const out = await runCriticJob(deps(), P02A, { jobKey: `critic:${P02A}:e${piece.edlVersion}:${m.id}` });
      statuses.push(`${out!.row.round}:${out!.status}`);
      if (out!.status === "handoff") break;
    }
    expect(statuses).toEqual(["1:applied", "2:applied", "3:handoff"]);
    expect(agent.requests.filter((r) => r.purpose === "critic").length).toBe(3);
    expect((await getPiece(db, P02A))!.edlVersion).toBe(3);
    const s = (await qcSummary(db, P02A))!;
    expect(s).toMatchObject({ round: 3, pass: false, status: "handoff", note: "The card covers a mouth at 1.5 s." });
    expect(s.flags.join(" ")).toContain("text over mouth");
    expect(await qcClean(db, P02A)).toBe(false);
    expect(await roundOf(db, P02A, 3)).toBe(4);
  });

  test("a fix code can't apply goes to the Director as a note (an op that needs words), in a sincere lane", async () => {
    for (const t of [orders, orderFiles, uploads, transcripts, pieces, moments, edls]) await db.delete(t);
    await seedMakingOrder(db, blobs, "regen-civics");
    await mineLane({ db, blobs, agent, config }, ORDER_ID, "regen-civics");
    await directPiece({ db, blobs, agent, config }, P02A);
    renders.layoutOptions = { outside: false };
    critic(criticAnswer({ scores: { readability: 0 }, worst: [{ at_sec: 2, problem: "the caption runs three lines", fix: { op: "drop_beat", beat: "b9" } }] }));
    const m = await master();
    await runQcJob(deps(), m.id);
    const out = await runCriticJob(deps(), P02A, { jobKey: "k" });
    expect(out!.status).toBe("revise");
    expect(out!.row.fixes).toMatchObject({ status: "revise", rejected: [{ why: "no beat b9" }] });
    const [job] = await db.select().from(jobs).where(eq(jobs.kind, "direct_revise"));
    expect((job!.payload as { note: string }).note).toBe("The critic (round 1): at 2.0 s, the caption runs three lines.");
  });

  test("a critic with no usable answer hands the piece to Rye with what technical QC found", async () => {
    renders.layoutOptions = { outside: false };
    agent = new FakeAgent().enqueue(success({ nonsense: true }), success({ nonsense: true }));
    const m = await master();
    await runQcJob(deps(), m.id);
    const out = await runCriticJob(deps(), P02A, { jobKey: "k" });
    expect(out!.status).toBe("handoff");
    expect(out!.row).toMatchObject({ pass: false, metrics: { technical_pass: true, critic_pass: null, critic_error: expect.stringContaining("unusable twice") } });
  });

  test("code's own fixes first: a loudness miss asks the render source to re-master", async () => {
    tech = fakeTechnical(() => [{ code: "loudness", class: "auto", fail: true, at: null, message: "too quiet", data: { gain_db: 4 } }]);
    renders.layoutOptions = { outside: false };
    renders.remasterWorks = true;
    const m = await master();
    await runQcJob(deps(), m.id);
    const out = await runCriticJob(deps(), P02A, { jobKey: "k" });
    expect(out!.status).toBe("remaster");
    expect(renders.remastered).toEqual([{ render: m.id, gainDb: 4, avOffsetMs: null }]);
    expect((await getPiece(db, P02A))!.edlVersion).toBe(1);
  });
});

describe("the steps", () => {
  const ctxOf = (qcRenders?: FakeQcRenders): StepCtx => ({ ctx: { deps: { db, qcRenders } } as unknown as Ctx, orderId: ORDER_ID, pieceId: P02A, driverJobId: null });

  test("with no render source (1.5 not merged) every QC step passes through", async () => {
    const reg = new StepRegistry();
    registerQcSteps(reg);
    for (const step of ["qc_master", "critic", "qc_variants"] as const) {
      expect(await reg.get(step)!.done(ctxOf())).toBe(true);
      expect(await reg.get(step)!.enqueue(ctxOf())).toEqual([]);
    }
  });

  test("qc_master, critic and qc_variants enqueue their jobs and finish as the rows land", async () => {
    const reg = new StepRegistry();
    registerQcSteps(reg);
    const s = ctxOf(renders);
    renders.layoutOptions = { outside: false };
    expect(await reg.get("qc_master")!.done(s)).toBe(true); // no master yet: render_master is 1.5's
    const m = await master();
    expect(await reg.get("qc_master")!.done(s)).toBe(false);
    expect(await reg.get("qc_master")!.enqueue(s)).toEqual([{ kind: "qc", subject: m.id, idempotencyKey: `qc:${m.id}`, laneId: "divine-union", payload: { pieceId: P02A } }]);
    await runQcJob(deps(), m.id);
    expect(await reg.get("qc_master")!.done(s)).toBe(true);
    const [job] = await reg.get("critic")!.enqueue(s);
    expect(job).toMatchObject({ kind: "critic", subject: P02A, idempotencyKey: `critic:${P02A}:e1:${m.id}` });
    expect(await reg.get("critic")!.done(s)).toBe(false);
    await runCriticJob(deps(), P02A, { jobKey: job!.idempotencyKey });
    expect(await reg.get("critic")!.done(s)).toBe(true);
    const e1 = (await latestEdl(db, blobs, P02A))!;
    const [a, b] = [await renders.render(e1, "variant"), await renders.render(e1, "variant")];
    expect((await reg.get("qc_variants")!.enqueue(s)).map((j) => j.subject).sort()).toEqual([a.id, b.id].sort());
    await runQcJob(deps(), a.id);
    expect(await reg.get("qc_variants")!.done(s)).toBe(false);
    await runQcJob(deps(), b.id);
    expect(await reg.get("qc_variants")!.done(s)).toBe(true);
  });

  test("a technical row is written once: a retry keeps it", async () => {
    const m = await master();
    const first = await runQcJob(deps(), m.id);
    const again = await runQcJob(deps(), m.id);
    expect(again.id).toBe(first.id);
    expect(tech.inputs.length).toBe(1);
  });
});

describe("the review room (1.7) reads QC through withQc", () => {
  async function judged(pass: boolean) {
    renders.layoutOptions = { outside: false };
    critic(pass ? criticAnswer() : criticAnswer({ failed: ["illegible_text"], note: "The card is too small to read." }));
    const m = await master();
    await runQcJob(deps(), m.id);
    await runCriticJob(deps(), P02A, { jobKey: "k" });
  }
  const materials = async (src = withQc(noMaterials, () => renders)) => src.materials(db, (await getPiece(db, P02A))!);

  test("before any QC the room sees none, so nothing batches", async () => {
    const m = await materials();
    expect([m.qc, m.critic]).toEqual([null, null]);
    expect(isClean(m)).toBe(false);
  });

  test("a clean piece is clean in the room: batch approve takes it, and the gate knows the critic passed it", async () => {
    await judged(true);
    const v = await renders.render((await latestEdl(db, blobs, P02A))!, "variant");
    expect((await materials()).qc!.flags).toEqual([`Variant ${v.variantKey} not through QC yet`]);
    await runQcJob(deps(), v.id);
    const m = await materials();
    expect(m).toMatchObject({ qc: { passed: true, flags: [] }, critic: { passed: true, score: 10, notes: ["Reads well at phone size."] } });
    expect(isClean(m)).toBe(true);
    expect(contextOf(m).critic).toBe("passed");
  });

  test("a flagged piece never batches, and the gate knows the critic flagged it", async () => {
    await judged(false);
    // Round 1 failed and was fixed: v2's master is judged too, and it still fails the same way.
    const m2 = await master();
    await runQcJob(deps(), m2.id);
    await runCriticJob(deps(), P02A, { jobKey: "k2" });
    const m = await materials();
    expect(m.critic).toMatchObject({ passed: false, notes: ["The card is too small to read.", "illegible text: illegible text at 1.5 s"] });
    expect(isClean(m)).toBe(false);
    expect(contextOf(m).critic).toBe("flagged");
  });

  test("the wrapped source keeps everything else", async () => {
    const fixture = new FixtureReviewSource();
    const piece = (await getPiece(db, P02A))!;
    fixture.set(P02A, { ...emptyMaterials(piece), title: "The aura tax", kayfabe: ["health_claim"] });
    const m = await materials(withQc(fixture));
    expect(m).toMatchObject({ title: "The aura tax", kayfabe: ["health_claim"], qc: null });
  });

  test("critic agreed with Rye, per lane", async () => {
    await judged(true);
    const at = new Date(Date.now() + 1000);
    await db.insert(gates).values({ id: "01JGATE0000000000000000001", laneId: "divine-union", kind: "piece_review", subjectRef: P02A, status: "killed", decidedAt: at, openedAt: new Date() });
    const range = { from: new Date(Date.now() - 3_600_000), to: new Date(Date.now() + 3_600_000) };
    expect(await criticAgreement(db, range)).toEqual([{ lane: "divine-union", decisions: 1, agreed: 0, rate: 0 }]);
  });
});
