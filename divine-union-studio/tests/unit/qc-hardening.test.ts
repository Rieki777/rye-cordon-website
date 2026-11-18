// WP 1.8 review fixes, over real MySQL with the QC fakes: what must never
// reach Rye as clean, what a fix may never touch, and what a deploy or a
// stale render must never turn into a judgment.
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import type { Ctx } from "../../app/context.ts";
import type { Db } from "../../shared/db/client.ts";
import { agentRuns, edls, gates, jobs, moments, orderFiles, orders, pieces, qcResults, spendLedger, transcripts, uploads } from "../../shared/db/schema.ts";
import { enqueue } from "../../shared/jobs.ts";
import { getPiece } from "../../shared/pieces.ts";
import { noMaterials } from "../../shared/review-source.ts";
import { isClean } from "../../stations/05-review/piece-review.ts";
import { StepRegistry, type StepCtx } from "../../stations/10-plan/flow.ts";
import { mineLane } from "../../stations/11-mine/mine.ts";
import { directPiece, latestEdl } from "../../stations/12-direct/director.ts";
import { criticJobKey, qcClean, registerQcSteps, runCriticJob, runQcJob, type QcDeps } from "../../stations/15-qc/loop.ts";
import { withQc } from "../../stations/15-qc/review.ts";
import { testConfig } from "../helpers/config.ts";
import { createTestDb } from "../helpers/db.ts";
import { FakeAgent } from "../helpers/fake-agent.ts";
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
