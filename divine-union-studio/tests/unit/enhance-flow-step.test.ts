// QA B2 (2026-11-19): enhance was never in the flow ("step enhance not
// built, skipped"). The app's FLOW now has it, beside direct, through an
// adapter from the flow's StepCtx: the piece's picked moments, its lane. It
// never blocks a piece: nothing to enhance, or a source never normalized,
// passes; settled windows (done or failed) pass.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import type { Ctx } from "../../app/context.ts";
import "../../app/order-jobs.ts";
import type { Db } from "../../shared/db/client.ts";
import { enhanceWindows, jobs, moments, pieces, sourceMedia } from "../../shared/db/schema.ts";
import { FLOW, PIECE_GROUPS, StepRegistry, advance, type StepCtx } from "../../stations/10-plan/flow.ts";
import { enhanceFlowStep, pieceStepCtx, registerEnhanceStep } from "../../stations/13-enhance/steps.ts";
import { updateWindow, windowsOfOrder } from "../../stations/13-enhance/windows.ts";
import { createTestDb } from "../helpers/db.ts";
import { MemoryBlobStore } from "../helpers/fake-storage.ts";

let db: Db;
let drop: () => Promise<void>;
beforeAll(async () => ({ db, drop } = await createTestDb()));
afterAll(() => drop());
beforeEach(async () => {
  for (const t of [enhanceWindows, jobs, sourceMedia, moments, pieces]) await db.delete(t);
});

const ORDER = "01JORDERENH000000000000AAA";
const PIECE = `${ORDER}-p01`;
const SRC = "01JSRCENH00000000000000000";
let blobs: MemoryBlobStore;
beforeEach(async () => {
  blobs = new MemoryBlobStore();
  await blobs.put(`audio/${SRC}.flac`, Buffer.from("flac"), "audio/flac");
});
const s = (): StepCtx => ({ ctx: { deps: { db, blobs } } as unknown as Ctx, orderId: ORDER, pieceId: PIECE, driverJobId: null });

async function seed(opts: { media?: boolean; moment?: boolean } = {}) {
  await db.insert(pieces).values({ id: PIECE, orderId: ORDER, n: 1, lane: "regen-civics", series: null, format: "short", status: "making", spec: { intent: "x" }, planVersion: 1 });
  if (opts.media ?? true) await db.insert(sourceMedia).values({ sourceId: SRC, orderId: ORDER, probe: { durationSec: 120 }, camera: "Apple iPhone 16 Pro", audioKey: `audio/${SRC}.flac`, proxyKey: `proxy/${SRC}.mp4` });
  if (opts.moment ?? true)
    await db.insert(moments).values({
      id: "01JMOMENTENH00000000000001",
      orderId: ORDER,
      lane: "regen-civics",
      sourceId: SRC,
      lineFrom: "s1:L1",
      lineTo: "s1:L3",
      wordFrom: "s1:w1",
      wordTo: "s1:w20",
      startSec: 10,
      endSec: 20,
      endHoldMs: 500,
      premise: "seeds",
      momentType: "reveal",
      standsAlone: true,
      fits: [PIECE],
      scores: {},
      judgeTotal: 5,
      pieceId: PIECE,
      ord: 1,
      picked: true,
    });
}

describe("enhance in the flow (B2)", () => {
  test("the app's FLOW has enhance, in the group beside direct", () => {
    expect(FLOW.has("enhance")).toBe(true);
    expect(PIECE_GROUPS.find((g) => g.includes("enhance"))).toEqual(["direct", "enhance"]);
  });

  test("the adapter reads the piece's picked moments (the reaction hold included) and its lane", async () => {
    await seed();
    expect(await pieceStepCtx(s())).toMatchObject({ orderId: ORDER, pieceId: PIECE, lane: "regen-civics", moments: [{ sourceId: SRC, inSec: 10, outSec: 20.5 }] });
  });

  test("a walk starts the enhance_order family; the step is done once every window settled, failed ones too", async () => {
    await seed();
    const registry = new StepRegistry();
    registerEnhanceStep(registry);
    const res = await advance(registry, PIECE_GROUPS, s(), { log: () => {} });
    // The family's parent was made by enhanceOrder itself, so the driver looks again later.
    expect(res).toEqual({ state: "waiting", at: "enhance" });
    const kinds = (await db.select().from(jobs)).map((j) => j.kind).sort();
    expect(kinds).toEqual(["enhance_order", "enhance_picture", "enhance_voice"]);
    expect(await enhanceFlowStep.done(s())).toBe(false);
    const ws = await windowsOfOrder(db, ORDER);
    for (const w of ws) await updateWindow(db, w.id, { status: w.kind === "voice" ? "failed" : "done" });
    expect(await enhanceFlowStep.done(s())).toBe(true);
  });

  test("never blocks: no moments, or a source never normalized, passes with nothing made", async () => {
    await seed({ moment: false });
    expect(await enhanceFlowStep.enqueue(s())).toEqual([]);
    expect(await enhanceFlowStep.done(s())).toBe(true);
    await db.delete(pieces);
    await db.delete(sourceMedia);
    await seed({ media: false });
    expect(await enhanceFlowStep.enqueue(s())).toEqual([]);
    expect(await enhanceFlowStep.done(s())).toBe(true);
    // A row whose FLAC is not in storage was never really normalized either.
    for (const t of [pieces, moments, sourceMedia]) await db.delete(t);
    await seed();
    blobs.objects.clear();
    expect(await enhanceFlowStep.enqueue(s())).toEqual([]);
    expect(await enhanceFlowStep.done(s())).toBe(true);
    expect(await db.select().from(jobs)).toHaveLength(0);
  });
});
