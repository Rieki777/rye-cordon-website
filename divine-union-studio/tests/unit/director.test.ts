// The Director (WP 1.4), with a fake agent over real MySQL: an edit that
// passes Check is saved; a Check failure retries once, then falls back;
// times never come from the model; lane walls both ways; revise and the
// critic's fixes make new versions or name their errors.
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import type { Ctx } from "../../app/context.ts";
import { directReviseSpec } from "../../app/direct-jobs.ts";
import { END_STEP } from "../../app/order-jobs.ts";
import type { Job } from "../../shared/jobs.ts";
import type { AgentRequest } from "../../shared/agent.ts";
import { getJson } from "../../shared/blob.ts";
import type { Db } from "../../shared/db/client.ts";
import { agentRuns, edls, moments, orderFiles, orders, pieces, spendLedger, transcripts, uploads } from "../../shared/db/schema.ts";
import { Edl, edlKey, type ModelEdl } from "../../shared/edl.ts";
import type { LaneId } from "../../shared/lanes.ts";
import { getPiece } from "../../shared/pieces.ts";
import { mineLane } from "../../stations/11-mine/mine.ts";
import { DIRECT_CAPS, DIRECT_LONG_CAPS, applyCriticFix, approveOddsFor, buildDirectPrompt, directPiece, latestEdl, reviseEdl, sceneOf, type DirectDeps } from "../../stations/12-direct/director.ts";
import { testConfig } from "../helpers/config.ts";
import { createTestDb } from "../helpers/db.ts";
import { FakeAgent, success } from "../helpers/fake-agent.ts";
import { studioResponder } from "../helpers/fake-studio.ts";
import { MemoryBlobStore } from "../helpers/fake-storage.ts";
import { FakeMessenger } from "../helpers/fake-telegram.ts";
import { P01, P02A, P02B, seedMakingOrder } from "../helpers/mining.ts";
import { ORDER_ID, SOURCE_B } from "../helpers/order-plans.ts";

let db: Db;
let drop: () => Promise<void>;
beforeAll(async () => ({ db, drop } = await createTestDb()));
afterAll(() => drop());

let blobs: MemoryBlobStore;
let agent: FakeAgent;
let messenger: FakeMessenger;
const config = testConfig();
const deps = (): DirectDeps => ({ db, blobs, agent, config, messenger });
beforeEach(async () => {
  for (const t of [orders, orderFiles, uploads, transcripts, pieces, moments, edls, agentRuns, spendLedger]) await db.delete(t);
  blobs = new MemoryBlobStore();
  agent = new FakeAgent().otherwise(studioResponder());
  messenger = new FakeMessenger();
});

async function mined(lane: LaneId = "divine-union", over = {}) {
  await seedMakingOrder(db, blobs, lane, over);
  await mineLane({ db, blobs, agent, config }, ORDER_ID, lane);
  agent.requests.length = 0;
}

/** What the studio's Director would answer for this piece, to change before it goes back. */
async function studioModel(pieceId: string): Promise<ModelEdl> {
  const { systemPrompt, prompt } = await buildDirectPrompt(deps(), await sceneOf(deps(), pieceId));
  const req = { purpose: "direct", systemPrompt, prompt } as AgentRequest;
  return studioResponder()(req)!.output as ModelEdl;
}

const textOf = (r: AgentRequest) => `${r.systemPrompt}\n${r.prompt}`;

describe("direct", () => {
  test("an edit that passes Check is version 1: R2, the edls row, the piece's version, approve_odds", async () => {
    await mined();
    const edl = await directPiece(deps(), P01, { jobKey: "direct:p01:0" });
    expect(edl).toMatchObject({ version: 1, made_by: "director", piece_id: P01, lane: "divine-union", approve_odds: 0.6 });
    expect(edl.check.ok).toBe(true);
    expect(edl.check.errors).toEqual([]);
    expect(edl.recipe).toEqual({ direct: "direct@1", brand: "divine-union@1-draft", check: "check@1", mine: "mine@1" });
    // The cross-video piece cuts from both videos.
    expect(edl.segments.map((s) => s.src)).toEqual(["s1", "s2"]);
    expect(Object.keys(edl.sources).sort()).toEqual(["s1", "s2"]);
    expect(Edl.parse(await getJson(blobs, edlKey(ORDER_ID, P01, 1)))).toEqual(edl);
    const [row] = await db.select().from(edls).where(eq(edls.pieceId, P01));
    expect(row).toMatchObject({ version: 1, madeBy: "director", checkOk: true, approveOdds: 0.6 });
    expect((await getPiece(db, P01))?.edlVersion).toBe(1);
    expect(await approveOddsFor(db, P01)).toBe(0.6);
    expect((await latestEdl(db, blobs, P01))?.version).toBe(1);
    // One capped run, booked under the job's key, the order as its subject.
    const [run] = agent.requests;
    expect(run).toMatchObject({ purpose: "direct", model: config.models.director, lane: "divine-union", sourceId: ORDER_ID, ...DIRECT_CAPS, idempotencyKey: "direct:p01:0:direct-1" });
    // Divine Union: the reaction hold after each punchline is kept, protected.
    expect(edl.segments.every((s) => s.hold_after_ms > 0 && s.protected_pauses.some((p) => p.after_word === s.out_word))).toBe(true);
    // One version per platform, each its own hook.
    expect(edl.versions.map((v) => v.platform)).toEqual(["youtube_short", "tiktok", "instagram_reel"]);
    expect(new Set(edl.versions.map((v) => v.hook)).size).toBe(3);
  });

  test("times never come from the model: a time it sends is dropped and the words decide", async () => {
    await mined();
    const model = await studioModel(P02A);
    const withTimes = { ...model, segments: model.segments.map((s) => ({ ...s, in: 99, out: 120 })) };
    agent.enqueue(success(withTimes));
    const edl = await directPiece(deps(), P02A);
    const seg = edl.segments[0]!;
    expect(seg.in).not.toBe(99);
    const word = (await sceneOf(deps(), P02A)).words.get(seg.in_word)!;
    expect(seg.in).toBeCloseTo(word.start - seg.pad_in_ms / 1000, 3);
    expect(seg.out).toBeLessThan(99);
  });

  test("a Check failure retries once with the errors, then the fallback arrives", async () => {
    await mined();
    const model = await studioModel(P02A);
    const bad = { ...model, beats: [{ id: "b1", kind: "hook_card", at: "s1:w1", text: "A comedy ministry — per aura.", who: null, cta: null, motion: "whip", duration: 0.5, hold_sec: 1 }] };
    agent.enqueue(success(bad), success(bad));
    const edl = await directPiece(deps(), P02A);
    expect(agent.requests.map((r) => r.purpose)).toEqual(["direct", "direct"]);
    expect(agent.requests[1]!.prompt).toContain("# Your previous edit failed Check");
    expect(agent.requests[1]!.prompt).toContain("C15 beat b1: no em-dash");
    expect(edl).toMatchObject({ made_by: "fallback", version: 1, approve_odds: null, beats: [], fills: [] });
    expect(edl.check.warnings.join(" ")).toContain("the Director's edit failed Check twice");
    expect(edl.captions.mode).toBe("calm");
    const [row] = await db.select().from(edls).where(eq(edls.pieceId, P02A));
    expect(row).toMatchObject({ madeBy: "fallback", approveOdds: null });
  });

  // F8: a Director run that stops on its cap or its turns would only repeat it; the fallback makes the piece, and says why.
  test("a Director run that stops on its spending cap goes straight to the fallback", async () => {
    await mined();
    agent.enqueue((req) => ({ outcome: "error_max_budget_usd", output: null, costUsd: req.maxBudgetUsd, turns: 3 }));
    const edl = await directPiece(deps(), P02A);
    expect(agent.requests.map((r) => r.purpose)).toEqual(["direct"]);
    expect(edl.made_by).toBe("fallback");
    expect(edl.check.warnings.join(" ")).toContain("the Director stopped before it finished (it reached its spending cap;");
  });

  test("a failure and a good retry is the Director's", async () => {
    await mined();
    const model = await studioModel(P02A);
    agent.enqueue(success({ ...model, segments: [{ ...model.segments[0]!, out_word: "s1:w900" }] }), success(model));
    const edl = await directPiece(deps(), P02A);
    expect(edl.made_by).toBe("director");
    expect(agent.requests[1]!.prompt).toContain("s1:w900 not in the transcripts");
  });

  test("the near-duplicate check reaches across the order's pieces", async () => {
    await mined();
    await directPiece(deps(), P02A);
    const theirs = await latestEdl(db, blobs, P02A);
    // p02b copies p02a's hooks and on-screen text word for word.
    const model = await studioModel(P02B);
    const copy = { ...model, variants: { ...model.variants, hooks: theirs!.variants.hooks }, versions: model.versions.map((v, i) => ({ ...v, onscreen_text: theirs!.versions[i]!.onscreen_text })) };
    agent.enqueue(success(copy), success(copy));
    const edl = await directPiece(deps(), P02B);
    expect(agent.requests.at(-1)!.prompt).toContain(`near-identical to piece ${P02A}'s`);
    expect(edl.made_by).toBe("fallback");
  });

  test("a long-form runs on the long model with the $1.00 cap", async () => {
    await mined("divine-union", { format: "longform", platforms: ["youtube_long"], length_sec: { min: 3, max: 900 } });
    await directPiece(deps(), P01);
    expect(agent.requests[0]).toMatchObject({ model: config.storyBrain.modelLong, ...DIRECT_LONG_CAPS });
  });
});

describe("lane walls", () => {
  test("a Divine Union run sees its kayfabe rules and kit; a Regen Civics run sees neither", async () => {
    await mined("divine-union");
    await directPiece(deps(), P02A);
    const du = textOf(agent.requests[0]!);
    expect(du).toContain("Kayfabe is the line between satire and fraud");
    expect(du).toContain("divine-union@1-draft");

    for (const t of [orders, orderFiles, uploads, transcripts, pieces, moments, edls]) await db.delete(t);
    agent = new FakeAgent().otherwise(studioResponder());
    await mined("regen-civics");
    const edl = await directPiece(deps(), P02A);
    const civics = textOf(agent.requests[0]!);
    expect(civics).not.toMatch(/Kayfabe|docs\/lanes\/divine-union|divine-union@|price_too_plausible|Ministry draft/);
    expect(civics).toContain("regen-civics@1-draft");
    expect(edl.check.flags).toEqual([]);
  });
});

describe("lane wall through angles", () => {
  test("a stored angle from a video that isn't the piece's never reaches the prompt, the words or the EDL", async () => {
    await mined("regen-civics");
    // p02a draws on video 1 only; a stale row names video 2 as its angle.
    await db.update(moments).set({ angles: [SOURCE_B] }).where(eq(moments.pieceId, P02A));
    const edl = await directPiece(deps(), P02A);
    expect(Object.keys(edl.sources)).toEqual(["s1"]);
    expect(agent.requests[0]!.prompt).not.toContain("other angles");
    expect(edl.segments.every((s) => s.audio_from === "s1")).toBe(true);
  });
});

describe("revise and the critic", () => {
  test("a Redo note with a frame pin becomes ops, a revise version with the note", async () => {
    await mined();
    await directPiece(deps(), P02A);
    agent.enqueue(success({ ops: [{ op: "set_captions", set: { max_words: 5 } }], approve_odds: 0.7 }));
    const res = await reviseEdl(deps(), P02A, { note: "Smaller caption phrases.", pins: [{ sec: 1.2, note: "here" }] });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.edl).toMatchObject({ version: 2, made_by: "revise", approve_odds: 0.7, captions: { max_words: 5 } });
    const prompt = agent.requests.at(-1)!;
    expect(prompt.purpose).toBe("direct_revise");
    expect(prompt.prompt).toMatch(/at 1\.20 s: segment g1, word s1:w\d+/);
    const [row] = await db.select().from(edls).where(eq(edls.version, 2));
    expect(row).toMatchObject({ madeBy: "revise", note: "Smaller caption phrases." });
  });

  test("a Redo on a fallback can restore the platform the fallback left out, and passes", async () => {
    // Reels and Stories share one Instagram account: the fallback keeps only the Reel.
    await mined("divine-union", { platforms: ["instagram_reel", "instagram_story"], length_sec: { min: 1, max: 30 } });
    const bad = success({ ...(await studioModel(P01)), beats: [{ id: "b1", kind: "hook_card", at: "s1:w1", text: "Per aura — now.", who: null, cta: null, motion: "fade", duration: 0.7, hold_sec: 1 }] });
    agent.enqueue(bad, bad);
    const fb = await directPiece(deps(), P01);
    expect(fb.made_by).toBe("fallback");
    expect(fb.versions.map((v) => v.platform)).toEqual(["instagram_reel"]);
    // The Redo: a second hook, a shorter cut, and the Stories version back on them.
    agent.enqueue(
      success({
        ops: [
          { op: "set_hook", hook: "h2", hook_card: "Your field has been re-filed.", open_segment: null },
          { op: "set_length", length: "L1", drop_segments: ["g1"] },
          { op: "add_version", version: { platform: "instagram_story", hook: "h2", length: "L1", aspect: "9:16", onscreen_text: null, ending: { kind: "button", text: null }, recaption_of: null } },
        ],
        approve_odds: 0.5,
      }),
    );
    const res = await reviseEdl(deps(), P01, { note: "Put Stories back, with its own cut." });
    expect(res.ok ? [] : res.errors).toEqual([]);
    if (!res.ok) return;
    expect(res.edl).toMatchObject({ version: 2, made_by: "revise" });
    expect(res.edl.check.ok).toBe(true);
    expect(res.edl.versions.map((v) => v.platform)).toEqual(["instagram_reel", "instagram_story"]);
  });

  // QA test 26 seam (2026-11-22): a Redo whose note doesn't touch the platform the fallback left
  // out was refused at C20, so Rye's note was lost and the piece could never be redone.
  test("a Redo on a fallback that leaves the dropped platform out still passes, with a warning", async () => {
    await mined("divine-union", { platforms: ["instagram_reel", "instagram_story"], length_sec: { min: 1, max: 30 } });
    const bad = success({ ...(await studioModel(P01)), beats: [{ id: "b1", kind: "hook_card", at: "s1:w1", text: "Per aura — now.", who: null, cta: null, motion: "fade", duration: 0.7, hold_sec: 1 }] });
    agent.enqueue(bad, bad);
    const fb = await directPiece(deps(), P01);
    expect(fb.versions.map((v) => v.platform)).toEqual(["instagram_reel"]);
    agent.enqueue(success({ ops: [], approve_odds: 0.5 }));
    const res = await reviseEdl(deps(), P01, { note: "Tighter captions" });
    expect(res.ok ? [] : res.errors).toEqual([]);
    if (!res.ok) return;
    expect(res.edl).toMatchObject({ version: 2, made_by: "revise" });
    expect(res.edl.check.ok).toBe(true);
    expect(res.edl.check.warnings.some((w) => /C20: no version for .*instagram_story.*kept from the edit before/.test(w))).toBe(true);
  });

  test("a Director's own edit that leaves a platform out is still refused", async () => {
    await mined("divine-union", { platforms: ["instagram_reel", "instagram_story"], length_sec: { min: 1, max: 30 } });
    const model = await studioModel(P01);
    const reelOnly = { ...model, versions: model.versions.filter((v) => v.platform === "instagram_reel") };
    agent.enqueue(success(reelOnly), success(reelOnly));
    const edl = await directPiece(deps(), P01);
    expect(edl.made_by).toBe("fallback");
  });

  test("two revises from the same version: one v2 row, and the blob is that row's EDL", async () => {
    await mined();
    await directPiece(deps(), P02A);
    // Each revise gets the ops its own note asks for, whichever asks first.
    const byNote = (req: AgentRequest) =>
      req.prompt.includes("Five words.") ? success({ ops: [{ op: "set_captions", set: { max_words: 5 } }], approve_odds: 0.7 }) : success({ ops: [{ op: "set_captions", set: { max_words: 4 } }], approve_odds: 0.4 });
    agent.enqueue(byNote, byNote);
    const [a, b] = await Promise.all([reviseEdl(deps(), P02A, { note: "Five words." }), reviseEdl(deps(), P02A, { note: "Four words." })]);
    expect([a.ok, b.ok].sort()).toEqual([false, true]);
    const lost = (a.ok ? b : a) as { ok: false; errors: string[] };
    expect(lost).toMatchObject({ taken: true });
    expect(lost.errors.join(" ")).toMatch(/became v2 first/);
    expect(lost.errors.join(" ")).not.toMatch(/send it again/);
    const rows = await db.select().from(edls).where(eq(edls.version, 2));
    expect(rows).toHaveLength(1);
    const blob = Edl.parse(await getJson(blobs, rows[0]!.r2Key));
    expect(blob.captions.max_words).toBe(rows[0]!.note === "Five words." ? 5 : 4);
    expect(blob.approve_odds).toBe(rows[0]!.approveOdds);
    expect((await getPiece(db, P02A))?.edlVersion).toBe(2);
  });

  // The revise job tells Rye, with the piece back in review (tests/unit/redo-reopen.test.ts); reviseEdl only answers.
  test("a revise that fails twice keeps the version and answers with the errors", async () => {
    await mined();
    await directPiece(deps(), P02A);
    const sent = messenger.sent.length;
    const bad = success({ ops: [{ op: "drop_segment", segment: "g9" }], approve_odds: 0.5 });
    agent.enqueue(bad, bad);
    const res = await reviseEdl(deps(), P02A, { note: "Cut the middle." });
    expect(res).toEqual({ ok: false, errors: ["op 1 (drop_segment): no segment g9"] });
    expect((await getPiece(db, P02A))?.edlVersion).toBe(1);
    expect(messenger.sent).toHaveLength(sent);
  });

  // M1 1.7: the Redo's revise job, end to end: the new version, and the piece back to making so the flow renders it and opens a fresh review.
  test("a Redo's revise job makes the next version and sends the piece back through the flow", async () => {
    await mined();
    await directPiece(deps(), P02A);
    // The walk that opened the review left the piece on the flow's end step.
    await db.update(pieces).set({ status: "redo", step: END_STEP, redoNote: "Smaller caption phrases." }).where(eq(pieces.id, P02A));
    agent.enqueue(success({ ops: [{ op: "set_captions", set: { max_words: 5 } }], approve_odds: 0.7 }));
    const job = { id: "j1", kind: "direct_revise", subject: P02A, idempotencyKey: "direct_revise:x", payload: { note: "Smaller caption phrases." } } as unknown as Job;
    const ctx = { deps: deps(), shuttingDown: false } as unknown as Ctx;
    expect(await directReviseSpec.run(ctx, job, new AbortController().signal)).toEqual({ done: true });
    // The step starts over, so the piece driver walks the new version: render, QC, review.
    expect(await getPiece(db, P02A)).toMatchObject({ status: "making", step: null, edlVersion: 2, redoNote: null });
  });

  test("the critic's fix ops make a critic_fix version, or name what's wrong", async () => {
    await mined();
    await directPiece(deps(), P02A);
    const ok = await applyCriticFix(deps(), P02A, [{ op: "set_framing", segment: null, mode: "center" }], "text over a mouth");
    expect(ok.ok && ok.edl).toMatchObject({ version: 2, made_by: "critic_fix", framing: { default: "center" } });
    const bad = await applyCriticFix(deps(), P02A, [{ op: "set_segment", segment: "g1", set: { fade_ms: 90 } }]);
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.errors.join(" ")).toContain("C03 g1: fade_ms 90");
  });
});
