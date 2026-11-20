// WP 1.5 (MySQL, fake renderer): renders are content-addressed. The same
// recipe hash never renders twice, a retry of a done render is a no-op, a
// new EDL version renders anew, a changed input (Rye picks the original
// voice) renders anew, and an EDL that failed Check is refused.
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import type { Db } from "../../shared/db/client.ts";
import { enhanceWindows, pieces, renders, uploads } from "../../shared/db/schema.ts";
import { getJson, putJson } from "../../shared/blob.ts";
import { defaultKits } from "../../stations/14-render/graphics/kit.ts";
import { MEDIA_DEFAULTS } from "../../shared/stations.ts";
import { recipeKey } from "../../stations/13-enhance/recipes.ts";
import { EdlNotChecked, failRender, legacyPlanKeyOf, planKeyOf, planPieceRenders, renderVariant, type RenderDeps } from "../../stations/14-render/station.ts";
import { createTestDb } from "../helpers/db.ts";
import { EDL_ORDER, EDL_PIECE, EDL_SOURCE, edlFixture, seg, sixBySix, wordsOf } from "../helpers/edl.ts";
import { FakeGraphics, FakeVariantRenderer, fakeMediaTools, putEdl } from "../helpers/fake-render.ts";
import { MemoryBlobStore } from "../helpers/fake-storage.ts";
import { seedOrder } from "../helpers/order-plans.ts";

let db: Db;
let drop: () => Promise<void>;
let blobs: MemoryBlobStore;
let deps: RenderDeps;
let renderer: FakeVariantRenderer;
const words = wordsOf(sixBySix());

beforeAll(async () => {
  ({ db, drop } = await createTestDb());
  blobs = new MemoryBlobStore();
  await seedOrder(db, blobs, { orderId: EDL_ORDER, sources: [{ sourceId: EDL_SOURCE, transcript: sixBySix() }] });
  await db.insert(pieces).values({ id: EDL_PIECE, orderId: EDL_ORDER, n: 1, lane: "divine-union", series: null, format: "short", status: "making", spec: { sources: [{ source_id: EDL_SOURCE, hint_lines: [] }] }, planVersion: 1, edlVersion: 1 });
  deps = { db, blobs, tools: fakeMediaTools(), kits: defaultKits(), graphics: new FakeGraphics() };
});
afterAll(() => drop());
beforeEach(() => {
  renderer = new FakeVariantRenderer();
});

async function renderAll(version: number) {
  const { rows, children } = await planPieceRenders(deps, EDL_PIECE, version, "master", null);
  for (const c of children) await renderVariant(deps, renderer, c.subject);
  return { rows, children };
}

describe("the content address", () => {
  test("the same EDL and inputs render once: the second plan finds the done row and starts nothing", async () => {
    await putEdl(blobs, edlFixture(words));
    const first = await renderAll(1);
    expect(first.children).toHaveLength(1);
    expect(renderer.calls).toHaveLength(1);
    const again = await renderAll(1);
    expect(again.children).toEqual([]);
    expect(again.rows[0]!.id).toBe(first.rows[0]!.id);
    expect(again.rows[0]!.status).toBe("done");
    expect(renderer.calls).toHaveLength(1);
    // A retry of the done render (a double tap, a lost lease) renders nothing either.
    await renderVariant(deps, renderer, first.rows[0]!.id);
    expect(renderer.calls).toHaveLength(1);
    const [row] = await db.select().from(renders).where(eq(renders.id, first.rows[0]!.id));
    expect(row).toMatchObject({ status: "done", role: "master", variantKey: "9x16-full-h1", attempt: 1, finalKey: `final/${EDL_ORDER}/${EDL_PIECE}/9x16-full-h1-e1-r1.mp4` });
    expect(row!.recipeHash).toMatch(/^[0-9a-f]{64}$/);
    // The plan hashes the worker count that actually runs (FakeGraphics: 2), not only the stored recipe's.
    const plan = (await getJson(blobs, planKeyOf(row!))) as { graphicsRecipe: { params: { workers: number } } };
    expect(plan.graphicsRecipe.params.workers).toBe(2);
    // H6: what packaging, QC and the room read later is kept under orders/, outside review/'s 60 days.
    const kept = `orders/${EDL_ORDER}/renders/${row!.id}/r1`;
    expect(planKeyOf(row!)).toBe(`${kept}/plan.json`);
    expect(row).toMatchObject({ cuesKey: `${kept}/cues.json`, timelineKey: `${kept}/timeline.json`, layoutKey: `${kept}/layout.json` });
    for (const k of ["cues", "timeline", "layout"]) expect(await blobs.head(`${kept}/${k}.json`)).not.toBeNull();
    expect([...blobs.objects.keys()].filter((k) => k.startsWith("review/") && /(plan|cues|timeline|layout)\.json$/.test(k))).toEqual([]);
  });

  test("a new EDL version renders anew", async () => {
    const v2 = edlFixture(words, { version: 2, segments: [seg("g1", "s1:w1", "s1:w6"), seg("g2", "s1:w13", "s1:w18")] });
    await putEdl(blobs, v2);
    const { rows, children } = await renderAll(2);
    expect(children).toHaveLength(1);
    expect(renderer.calls.map((c) => c.edlVersion)).toEqual([2]);
    const [done] = await db.select().from(renders).where(eq(renders.id, rows[0]!.id));
    expect(done!.finalKey).toBe(`final/${EDL_ORDER}/${EDL_PIECE}/9x16-full-h1-e2-r1.mp4`);
    expect(await db.select().from(renders)).toHaveLength(2);
  });

  test("a changed input renders anew under the same EDL version: r2", async () => {
    // An enhanced voice window appears for the source, chosen as the original take.
    await db.insert(enhanceWindows).values({ id: "01JWIN00000000000000000001", orderId: EDL_ORDER, sourceId: EDL_SOURCE, kind: "voice", inSec: 0, outSec: 30, recipeKey: recipeKey(MEDIA_DEFAULTS.enhance), status: "done", voiceKey: "enhanced/v.flac", originalVoiceKey: "enhanced/o.flac", choice: "original" });
    const { rows, children } = await renderAll(2);
    expect(children).toHaveLength(1);
    expect(rows[0]!.attempt).toBe(2);
    expect(rows[0]!.finalKey).toBeNull();
    const done = (await db.select().from(renders).where(eq(renders.id, rows[0]!.id)))[0]!;
    expect(done.finalKey).toBe(`final/${EDL_ORDER}/${EDL_PIECE}/9x16-full-h1-e2-r2.mp4`);
    // The original take is not an enhancement.
    expect(done.enhanced).toBe(false);
  });

  test("a failed render is tried again under the next attempt and a fresh job key, three tries in all", async () => {
    const v4 = edlFixture(words, { version: 4, segments: [seg("g1", "s1:w1", "s1:w12")] });
    await putEdl(blobs, v4);
    await db.update(pieces).set({ edlVersion: 4 }).where(eq(pieces.id, EDL_PIECE));
    const first = await planPieceRenders(deps, EDL_PIECE, 4, "master", null);
    const id = first.rows[0]!.id;
    expect(first.children.map((c) => c.idempotencyKey)).toEqual([`render_variant:${id}:a1`]);
    // Its job dies: the row fails (render_jobs' onDead).
    await failRender(db, id, "ffmpeg exited with code 1");
    const second = await planPieceRenders(deps, EDL_PIECE, 4, "master", null);
    expect(second.rows[0]).toMatchObject({ id, status: "queued", attempt: 2, tries: 2, error: null });
    expect(second.children.map((c) => c.idempotencyKey)).toEqual([`render_variant:${id}:a2`]);
    await failRender(db, id, "ffmpeg exited with code 1");
    const third = await planPieceRenders(deps, EDL_PIECE, 4, "master", null);
    expect(third.rows[0]).toMatchObject({ attempt: 3, tries: 3 });
    await failRender(db, id, "ffmpeg exited with code 1");
    // The third failure is final: nothing more is started.
    const fourth = await planPieceRenders(deps, EDL_PIECE, 4, "master", null);
    expect(fourth.children).toEqual([]);
    expect(fourth.rows[0]).toMatchObject({ status: "failed", tries: 3 });
    // A retried render writes under its own r{n}.
    expect(planKeyOf(third.rows[0]!)).toBe(`orders/${EDL_ORDER}/renders/${id}/r3/plan.json`);
  });

  test("two rows of one variant and EDL version never share an attempt number", async () => {
    const [row] = await db.select().from(renders).where(eq(renders.edlVersion, 2));
    await expect(db.insert(renders).values({ ...row!, id: "01JDUPLICATE0000000000000X", recipeHash: "f".repeat(64) })).rejects.toThrow();
  });

  test("the lane wall: an EDL with another lane's video, or not this piece's, is refused", async () => {
    // A Regen Civics upload in the same order, synced into a Divine Union EDL.
    await db.insert(uploads).values({ sourceId: "01JSRCRC00000000000000000Z", origin: "web", originRef: `${EDL_ORDER}:9`, kind: "media", r2Key: "raw/regen-civics/x.mov", mime: "video/quicktime", bytes: 1, status: "transcribed", lane: "regen-civics", orderId: EDL_ORDER });
    await putJson(blobs, "transcripts/01JSRCRC00000000000000000Z.json", sixBySix());
    const base = edlFixture(words, { version: 5 });
    const crossLane = { ...base, sources: { ...base.sources, s2: { source_id: "01JSRCRC00000000000000000Z", sync_group: "g1", offset_sec: 0, drift_ppm: 0 } } };
    await putEdl(blobs, crossLane);
    await expect(planPieceRenders(deps, EDL_PIECE, 5, "master", null)).rejects.toThrow(/outside this piece's own videos.*lane wall/);
    // An EDL saved under this piece's key that names another lane or piece.
    await putEdl(blobs, { ...base, version: 6, lane: "regen-civics" });
    await expect(planPieceRenders(deps, EDL_PIECE, 6, "master", null)).rejects.toThrow(/not this piece's: lane regen-civics/);
    await putJson(blobs, `orders/${EDL_ORDER}/pieces/${EDL_PIECE}/edl-v7.json`, { ...base, version: 3 });
    await expect(planPieceRenders(deps, EDL_PIECE, 7, "master", null)).rejects.toThrow(/version 3 at v7's key/);
  });

  test("an EDL that failed Check is refused", async () => {
    const bad = edlFixture(words, { version: 3, check: { ok: false, errors: ["C15: an em-dash in beat b1"], warnings: [], flags: [], rules: "check@1", checked_at: "2026-11-17T12:00:00.000Z" } });
    await putEdl(blobs, bad);
    await expect(planPieceRenders(deps, EDL_PIECE, 3, "master", null)).rejects.toBeInstanceOf(EdlNotChecked);
  });
});

describe("H6: the plan outside review/", () => {
  test("H6: a render planned before the move still finds its plan under review/", async () => {
    const v16 = edlFixture(words, { version: 16, segments: [seg("g1", "s1:w1", "s1:w9")] });
    await putEdl(blobs, v16);
    const { rows } = await planPieceRenders(deps, EDL_PIECE, 16, "master", null);
    const row = rows[0]!;
    // Where an older render wrote it.
    await blobs.put(legacyPlanKeyOf(row), await blobs.get(planKeyOf(row)), "application/json");
    await blobs.delete(planKeyOf(row));
    expect((await renderVariant(deps, renderer, row.id)).status).toBe("done");
  });

  test("H6: a plan gone from both places fails in plain words", async () => {
    const v17 = edlFixture(words, { version: 17, segments: [seg("g1", "s1:w2", "s1:w9")] });
    await putEdl(blobs, v17);
    const { rows } = await planPieceRenders(deps, EDL_PIECE, 17, "master", null);
    await blobs.delete(planKeyOf(rows[0]!));
    await expect(renderVariant(deps, renderer, rows[0]!.id)).rejects.toThrow(/plan is missing.*NoSuchKey/);
  });
});
