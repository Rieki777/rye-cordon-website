// WP 1.8 review fixes, over real MySQL with the QC fakes: what must never
// reach Rye as clean, what a fix may never touch, and what a deploy or a
// stale render must never turn into a judgment.
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import type { Ctx } from "../../app/context.ts";
import type { Db } from "../../shared/db/client.ts";
import { agentRuns, edls, gates, jobs, moments, orderFiles, orders, pieces, qcResults, spendLedger, transcripts, uploads } from "../../shared/db/schema.ts";
import { enqueue } from "../../shared/jobs.ts";
import { criticAgreement } from "../../shared/metrics.ts";
import { getPiece } from "../../shared/pieces.ts";
import { noMaterials } from "../../shared/review-source.ts";
import { isClean } from "../../stations/05-review/piece-review.ts";
import { StepRegistry, type StepCtx } from "../../stations/10-plan/flow.ts";
import { mineLane } from "../../stations/11-mine/mine.ts";
import { applyCriticFix, directPiece, latestEdl, reviseEdl } from "../../stations/12-direct/director.ts";
import { criticJobKey, editOnTimeline, qcClean, registerQcSteps, roundOf, runCriticJob, runQcJob, withoutSpeech, type QcDeps } from "../../stations/15-qc/loop.ts";
import { MAX_HOLD_MS, parseEdl } from "../../shared/edl.ts";
import { cardWindows, deadAirIssues } from "../../stations/15-qc/detectors.ts";
import { edlFixture, seg, sixBySix, wordsOf } from "../helpers/edl.ts";
import { withQc } from "../../stations/15-qc/review.ts";
import { testConfig } from "../helpers/config.ts";
import { createTestDb } from "../helpers/db.ts";
import { FakeAgent, success } from "../helpers/fake-agent.ts";
import { FakeMessenger } from "../helpers/fake-telegram.ts";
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
  reviseJob: (pieceId, fromVersion, note, laneId) => ({ kind: "direct_revise", subject: pieceId, idempotencyKey: `direct_revise:${pieceId}:v${fromVersion}:qc`, laneId, payload: { note, critic: true } }),
});

function critic(...answers: Answer[]) {
  const c = criticResponder(...answers);
  const studio = studioResponder();
  agent = new FakeAgent().otherwise((req) => c(req) ?? studio(req));
}

beforeEach(async () => {
  for (const t of [orders, orderFiles, uploads, transcripts, pieces, moments, edls, agentRuns, spendLedger, qcResults, jobs, gates]) await db.delete(t);
  blobs = new MemoryBlobStore();
  renders = new FakeQcRenders(blobs);
  renders.layoutOptions = { outside: false };
  tech = fakeTechnical();
  critic(criticAnswer());
  await seedMakingOrder(db, blobs, "divine-union");
  await mineLane({ db, blobs, agent, config }, ORDER_ID, "divine-union");
  await directPiece({ db, blobs, agent, config }, P02A);
});

const master = async () => renders.render((await latestEdl(db, blobs, P02A))!, "master");
const room = async () => withQc(noMaterials, () => renders).materials(db, (await getPiece(db, P02A))!);
const stepCtx = (): StepCtx => ({ ctx: { deps: { db, qcRenders: renders } } as unknown as Ctx, orderId: ORDER_ID, pieceId: P02A, driverJobId: null });

describe("1: an unjudged piece never batches", () => {
  test("a master through technical QC with no critic round reads as flagged in the room", async () => {
    const m = await master();
    await runQcJob(deps(), m.id);
    const mat = await room();
    expect(mat.critic).toEqual({ passed: false, score: null, notes: ["The critic didn't run"] });
    expect(isClean(mat)).toBe(false);
  });

  test("isClean needs the critic's pass whenever QC ran", () => {
    const base = { ...(noMaterialsOf()), qc: { passed: true, flags: [] } };
    expect(isClean({ ...base, critic: null })).toBe(false);
    expect(isClean({ ...base, critic: { passed: true, score: 9, notes: [] } })).toBe(true);
  });

  test("a critic job that died hands the piece to Rye with that note; the step finishes and the piece doesn't batch", async () => {
    const m = await master();
    await runQcJob(deps(), m.id);
    const key = criticJobKey(P02A, 1, m.id);
    await enqueue(db, { kind: "critic", subject: P02A, idempotencyKey: key, laneId: "divine-union", payload: { renderId: m.id } });
    await db.update(jobs).set({ status: "dead", lastError: "R2 timed out" }).where(eq(jobs.idempotencyKey, key));
    const reg = new StepRegistry();
    registerQcSteps(reg);
    expect(await reg.get("critic")!.done(stepCtx())).toBe(true);
    const [row] = await db.select().from(qcResults).where(eq(qcResults.layer, "critic"));
    expect(row).toMatchObject({ pass: false, fixes: { status: "handoff" }, metrics: { critic_pass: null } });
    expect((row!.scores as { note: string }).note).toBe("The critic didn't run: R2 timed out.");
    const mat = await room();
    expect(mat.critic).toMatchObject({ passed: false, notes: ["The critic didn't run: R2 timed out."] });
    expect(isClean(mat)).toBe(false);
    expect(await qcClean(db, P02A)).toBe(false);
  });
});

function noMaterialsOf() {
  return {
    edlVersion: 1,
    versions: [1],
    title: "t",
    master: null,
    hooks: [],
    platforms: [],
    qc: null,
    critic: null,
    kayfabe: [],
    taste: [],
    windows: [],
    segments: null,
    fillFrames: {},
    spendUsd: 0,
  };
}

describe("4, 5: what a fix round may start", () => {
  const black = () => [{ code: "black" as const, class: "rye" as const, fail: true, at: 2, message: "black for 1.00 s at 2.00 s" }];
  test("a critic pass with a Rye-class failure goes straight to Rye: no new version, no revise", async () => {
    tech = fakeTechnical(black);
    critic(criticAnswer({ worst: [{ at_sec: 1, problem: "a small thing", fix: { op: "framing", segment: null, mode: "center" } }] }));
    const m = await master();
    await runQcJob(deps(), m.id);
    const out = await runCriticJob(deps(), P02A, { jobKey: "k" });
    expect(out!.status).toBe("handoff");
    expect((await getPiece(db, P02A))!.edlVersion).toBe(1);
    expect(await db.select().from(jobs).where(eq(jobs.kind, "direct_revise"))).toEqual([]);
    expect((await room()).qc!.flags).toEqual(["black for 1.00 s at 2.00 s"]);
  });

  test("a critic pass with a Director-class failure applies only that fix, never the critic's suggestions", async () => {
    renders.layoutOptions = {};
    critic(criticAnswer({ worst: [{ at_sec: 1, problem: "a small thing", fix: { op: "framing", segment: null, mode: "center" } }] }));
    const m = await master();
    await runQcJob(deps(), m.id);
    const out = await runCriticJob(deps(), P02A, { jobKey: "k" });
    expect(out!.row.fixes).toMatchObject({ status: "applied", ops: [{ op: "set_captions", set: { band: "upper" } }] });
  });

  test("Divine Union: what code can't apply goes to Rye with the critic's notes, never to a revise", async () => {
    critic(criticAnswer({ scores: { readability: 0 }, worst: [{ at_sec: 2, problem: "the caption runs three lines", fix: { op: "drop_beat", beat: "b9" } }] }));
    const m = await master();
    await runQcJob(deps(), m.id);
    const out = await runCriticJob(deps(), P02A, { jobKey: "k" });
    expect(out!.status).toBe("handoff");
    expect((out!.row.fixes as { why: string }).why).toContain("at 2.0 s, the caption runs three lines");
    expect(await db.select().from(jobs).where(eq(jobs.kind, "direct_revise"))).toEqual([]);
  });
});

describe("8, 16: rounds, versions and renders", () => {
  test("the round follows the critic_fix chain in edls; Rye's own revise starts it again", async () => {
    expect(await roundOf(db, P02A, 1)).toBe(1);
    const fixed = await applyCriticFix({ db, blobs, agent, config }, P02A, [{ op: "set_framing", segment: null, mode: "center" }], "fix", undefined, { fromVersion: 1 });
    expect(fixed.ok).toBe(true);
    expect(await roundOf(db, P02A, 2)).toBe(2);
    const [v2] = await db.select().from(edls).where(eq(edls.version, 2));
    await db.insert(edls).values({ ...v2!, version: 3, madeBy: "revise", r2Key: v2!.r2Key.replace("v2", "v3") });
    expect(await roundOf(db, P02A, 3)).toBe(1);
  });

  test("a fix judged on an older version is refused", async () => {
    await applyCriticFix({ db, blobs, agent, config }, P02A, [{ op: "set_framing", segment: null, mode: "center" }], "fix", undefined, { fromVersion: 1 });
    const stale = await applyCriticFix({ db, blobs, agent, config }, P02A, [{ op: "set_framing", segment: null, mode: "fit" }], "fix", undefined, { fromVersion: 1 });
    expect(stale).toMatchObject({ ok: false, taken: true, errors: [expect.stringContaining("the critic judged v1")] });
  });

  test("a critic job made for an older master does nothing", async () => {
    const old = await master();
    await runQcJob(deps(), old.id);
    const fresh = await renders.render((await latestEdl(db, blobs, P02A))!, "master", { attempt: 2 });
    await runQcJob(deps(), fresh.id);
    expect(await runCriticJob(deps(), P02A, { jobKey: "k", renderId: old.id })).toBeNull();
    expect(await db.select().from(qcResults).where(eq(qcResults.layer, "critic"))).toEqual([]);
    expect((await runCriticJob(deps(), P02A, { jobKey: "k2", renderId: fresh.id }))!.row.renderId).toBe(fresh.id);
  });
});

describe("10: a re-mastered master isn't judged twice", () => {
  test("only the sound changed, so the earlier verdict stands and nothing is paid again", async () => {
    let quiet = true;
    tech = fakeTechnical(() => (quiet ? [{ code: "loudness" as const, class: "auto" as const, fail: true, at: null, message: "too quiet", data: { gain_db: 4 } }] : []));
    renders.remasterWorks = true;
    const m1 = await master();
    await runQcJob(deps(), m1.id);
    expect((await runCriticJob(deps(), P02A, { jobKey: "k1" }))!.status).toBe("remaster");
    quiet = false;
    const m2 = await renders.render((await latestEdl(db, blobs, P02A))!, "master", { attempt: 2 });
    await runQcJob(deps(), m2.id);
    const out = await runCriticJob(deps(), P02A, { jobKey: "k2" });
    expect(out!.status).toBe("none");
    expect(out!.row).toMatchObject({ round: 2, metrics: { reused: "remaster", cost_usd: 0 } });
    expect(agent.requests.filter((r) => r.purpose === "critic").length).toBe(1);
  });
});

describe("15: the critic's revise has its own message", () => {
  test("a critic fallback that fails its checks says so, and never calls itself a Redo", async () => {
    const messenger = new FakeMessenger();
    agent = new FakeAgent().enqueue(success({ ops: [{ op: "drop_segment", segment: "g9" }], approve_odds: 0.5 }), success({ ops: [{ op: "drop_segment", segment: "g9" }], approve_odds: 0.5 }));
    const res = await reviseEdl({ db, blobs, agent, config, messenger }, P02A, { note: "The critic (round 1): at 2.0 s, the caption runs three lines.", from: "critic" });
    expect(res.ok).toBe(false);
    const said = messenger.texts().join("\n");
    expect(said).toContain("the critic's fix didn't pass its checks");
    expect(said).toContain("The critic said: The critic (round 1): at 2.0 s, the caption runs three lines.");
    expect(said).not.toContain("Redo");
  });

  test("a critic revise that passes is a critic_fix version", async () => {
    agent = new FakeAgent().enqueue(success({ ops: [{ op: "set_framing", segment: null, mode: "center" }], approve_odds: 0.5 }));
    const res = await reviseEdl({ db, blobs, agent, config }, P02A, { note: "The critic: frame it centered.", from: "critic" });
    expect(res.ok && res.edl.made_by).toBe("critic_fix");
  });
});

describe("6: only the newest attempts count, and nothing unfinished batches", () => {
  const reg = () => {
    const r = new StepRegistry();
    registerQcSteps(r);
    return r;
  };
  async function judgedClean() {
    const m = await master();
    await runQcJob(deps(), m.id);
    await runCriticJob(deps(), P02A, { jobKey: "k" });
    return m;
  }

  test("a newer master attempt still rendering: qc_master waits, and the room flags it", async () => {
    await judgedClean();
    await renders.render((await latestEdl(db, blobs, P02A))!, "master", { attempt: 2, status: "running" });
    expect(await reg().get("qc_master")!.done(stepCtx())).toBe(false);
    expect(await reg().get("critic")!.done(stepCtx())).toBe(false);
    expect((await room()).qc!.flags).toContain("The master is still rendering");
    expect(await qcClean(db, P02A, renders)).toBe(false);
  });

  test("a variant still rendering waits; one that failed is flagged; the newest attempt replaces an older one", async () => {
    await judgedClean();
    const e1 = (await latestEdl(db, blobs, P02A))!;
    const v1 = await renders.render(e1, "variant", { variantKey: "v-tiktok" });
    // The first attempt failed QC; its re-render passes.
    tech = fakeTechnical(() => [{ code: "black", class: "rye", fail: true, at: 1, message: "black" }]);
    await runQcJob(deps(), v1.id);
    tech = fakeTechnical();
    const v2 = await renders.render(e1, "variant", { variantKey: "v-tiktok", attempt: 2 });
    expect(await reg().get("qc_variants")!.done(stepCtx())).toBe(false);
    await runQcJob(deps(), v2.id);
    expect(await reg().get("qc_variants")!.done(stepCtx())).toBe(true);
    expect(await qcClean(db, P02A, renders)).toBe(true);
    // Another variant still rendering: wait, and not clean.
    const v3 = await renders.render(e1, "variant", { variantKey: "v-reel", status: "running" });
    expect(await reg().get("qc_variants")!.done(stepCtx())).toBe(false);
    expect((await room()).qc!.flags).toEqual(["Variant v-reel is still rendering"]);
    expect(await qcClean(db, P02A, renders)).toBe(false);
    // It failed: the step goes on, the room flags it.
    renders.rows.set(v3.id, { ...v3, status: "failed" });
    expect(await reg().get("qc_variants")!.done(stepCtx())).toBe(true);
    expect((await room()).qc!.flags).toEqual(["Variant v-reel failed to render"]);
  });
});

describe("7: a protected pause excuses only its own silence", () => {
  const words6 = wordsOf(sixBySix());
  test("it ends at the next word, never past the lane's maximum, never over speech", () => {
    // A 9 s pause claimed after w6 (a sentence end, 1 s before w7): only that 1 s is excused.
    const mid = edlFixture(words6, { segments: [seg("g1", "s1:w1", "s1:w12", { protected_pauses: [{ after_word: "s1:w6", ms: 9000 }] })] });
    const p1 = editOnTimeline(mid, words6, {}, 4).protected;
    expect(p1.length).toBe(1);
    expect(p1[0]!.end - p1[0]!.start).toBeCloseTo(1, 2);
    // Claimed inside speech (a 0.1 s gap between words), it excuses nothing.
    const inSpeech = edlFixture(words6, { segments: [seg("g1", "s1:w1", "s1:w12", { protected_pauses: [{ after_word: "s1:w3", ms: 9000 }] })] });
    expect(editOnTimeline(inSpeech, words6, {}, 4).protected).toEqual([]);
    // A hold after the last word runs to the segment's end, capped at the maximum.
    const hold = edlFixture(words6, { segments: [seg("g1", "s1:w1", "s1:w6", { hold_after_ms: 9000, pad_out_ms: 150 })] });
    const p2 = editOnTimeline(hold, words6, {}, 2).protected;
    expect(p2.length).toBe(1);
    expect(p2[0]!.end - p2[0]!.start).toBeCloseTo(2, 2);
    expect(withoutSpeech([{ start: 0, end: 5 }], [{ start: 1, end: 2 }])).toEqual([{ start: 0, end: 1 }, { start: 2, end: 5 }]);
  });
  test("the EDL refuses a pause or a hold over 10 s", () => {
    const e = edlFixture(words6);
    const bad = { ...e, segments: e.segments.map((s, i) => (i === 0 ? { ...s, hold_after_ms: 60_000 } : s)) };
    expect(parseEdl(bad).ok).toBe(false);
    expect(MAX_HOLD_MS).toBe(10_000);
  });
});

describe("12: intended fades and the end card's hold", () => {
  test("the edit's fades reach the black check; the end card's window is excused from dead air", () => {
    const words6 = wordsOf(sixBySix());
    const fades = editOnTimeline(edlFixture(words6), words6, {}).fades!;
    expect(fades.length).toBe(4);
    expect(fades[0]!.end - fades[0]!.start).toBeCloseTo(0.03, 3);
    const layout = { width: 1080, height: 1920, safe: { x: 0, y: 0, w: 1080, h: 1920 }, items: [{ id: "e1", kind: "end_card", text: "", start: 8, end: 10, box: { x: 0, y: 0, w: 10, h: 10 } }, { id: "c1", kind: "caption", text: "x", start: 0, end: 1, box: { x: 0, y: 0, w: 10, h: 10 } }] };
    expect(cardWindows(layout)).toEqual([{ start: 8, end: 10 }]);
    expect(deadAirIssues([{ start: 8.1, end: 10 }], cardWindows(layout), "regen-civics")).toEqual([]);
  });
});

describe("14: critic agreed with Rye counts the critic's own call", () => {
  test("a critic pass on a piece technical QC failed, approved by Rye, is agreement", async () => {
    tech = fakeTechnical(() => [{ code: "black", class: "rye", fail: true, at: 1, message: "black" }]);
    const m = await master();
    await runQcJob(deps(), m.id);
    const out = await runCriticJob(deps(), P02A, { jobKey: "k" });
    expect(out!.row).toMatchObject({ pass: false, metrics: { critic_pass: true } });
    await db.insert(gates).values({ id: "01JGATE0000000000000000002", laneId: "divine-union", kind: "piece_review", subjectRef: P02A, status: "approved", decidedAt: new Date(Date.now() + 1000), openedAt: new Date() });
    const range = { from: new Date(Date.now() - 3_600_000), to: new Date(Date.now() + 3_600_000) };
    expect(await criticAgreement(db, range)).toEqual([{ lane: "divine-union", decisions: 1, agreed: 1, rate: 1 }]);
  });
});

describe("3: a deploy mid-critic is never a judgment", () => {
  test("a stopped run throws, writes no row, and the job runs again", async () => {
    const m = await master();
    await runQcJob(deps(), m.id);
    const stop = new AbortController();
    agent = new FakeAgent().enqueue(async () => {
      stop.abort();
      return { outcome: "aborted", output: null, costUsd: 0, turns: 0 };
    });
    await expect(runCriticJob(deps(), P02A, { jobKey: "k", signal: stop.signal })).rejects.toThrow(/stopped before it answered/);
    expect(await db.select().from(qcResults).where(eq(qcResults.layer, "critic"))).toEqual([]);
    // The rerun judges it.
    critic(criticAnswer());
    expect((await runCriticJob(deps(), P02A, { jobKey: "k" }))!.status).toBe("none");
  });
});
