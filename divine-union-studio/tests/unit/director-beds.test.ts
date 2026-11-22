// Upgrades v2 item 6: the bed pick in the edit, with a fake agent over real
// MySQL. The Director's edit and the fallback take code's pick from the
// lane's active library (favorites, then moods, then the least used); Divine
// Union stays silent unless Rye asks; an empty library is no bed and no
// failure; Check accepts a library bed and warns on an unknown licence; a
// Redo note's "no music" and "different music" are honored.
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import type { AgentRequest } from "../../shared/agent.ts";
import type { Db } from "../../shared/db/client.ts";
import { agentRuns, beds, edls, moments, orderFiles, orders, pieces, spendLedger, transcripts, uploads } from "../../shared/db/schema.ts";
import type { ModelEdl } from "../../shared/edl.ts";
import type { LaneId } from "../../shared/lanes.ts";
import { mineLane } from "../../stations/11-mine/mine.ts";
import { buildDirectPrompt, directPiece, reviseEdl, sceneOf, type DirectDeps } from "../../stations/12-direct/director.ts";
import { bedLicenceNotes } from "../../stations/16-package/station.ts";
import { testConfig } from "../helpers/config.ts";
import { createTestDb } from "../helpers/db.ts";
import { FakeAgent, success } from "../helpers/fake-agent.ts";
import { studioResponder } from "../helpers/fake-studio.ts";
import { MemoryBlobStore } from "../helpers/fake-storage.ts";
import { P02A, seedMakingOrder } from "../helpers/mining.ts";
import { ORDER_ID } from "../helpers/order-plans.ts";

let db: Db;
let drop: () => Promise<void>;
beforeAll(async () => ({ db, drop } = await createTestDb()));
afterAll(() => drop());

let blobs: MemoryBlobStore;
let agent: FakeAgent;
const config = testConfig();
const deps = (): DirectDeps => ({ db, blobs, agent, config });
beforeEach(async () => {
  for (const t of [orders, orderFiles, uploads, transcripts, pieces, moments, edls, agentRuns, spendLedger, beds]) await db.delete(t);
  blobs = new MemoryBlobStore();
  agent = new FakeAgent().otherwise(studioResponder());
});

async function mined(lane: LaneId) {
  await seedMakingOrder(db, blobs, lane);
  await mineLane({ db, blobs, agent, config }, ORDER_ID, lane);
  agent.requests.length = 0;
}

type BedSeed = Partial<typeof beds.$inferInsert>;
async function bed(lane: LaneId, over: BedSeed = {}): Promise<number> {
  const [r] = await db.insert(beds).values({ lane, r2Key: `beds/${lane}/x.mp3`, title: "Bed", source: "suno", status: "ready", durationSec: 75, loudnessLufs: -18, moods: [], licenceTier: "pro", ...over }).$returningId();
  return r!.id;
}

const useOf = async (id: number) => (await db.select({ n: beds.useCount }).from(beds).where(eq(beds.id, id)))[0]!.n;

describe("the first edit", () => {
  test("Regen Civics takes the favorite from its library, listed as a generated music asset; Check passes; the use is counted", async () => {
    await mined("regen-civics");
    await bed("regen-civics", { useCount: 0 });
    const fav = await bed("regen-civics", { favorite: true, useCount: 4 });
    await bed("regen-civics", { active: false, favorite: true });
    await bed("divine-union", { favorite: true });
    const edl = await directPiece(deps(), P02A);
    expect(edl.made_by).toBe("director");
    expect(edl.sound).toMatchObject({ bed: `bed-${fav}`, bed_db: -14 });
    expect(edl.assets).toContainEqual({ id: `bed-${fav}`, kind: "music", license: "generated", ai_generated: true, commercial_rights: true });
    expect(edl.check.ok).toBe(true);
    expect(await useOf(fav)).toBe(5);
    // The Director is told code sets the bed.
    expect(agent.requests[0]!.prompt).toContain("# Music bed");
  });

  test("an empty library is no bed, nothing fails, and the prompt is as it was", async () => {
    await mined("regen-civics");
    const edl = await directPiece(deps(), P02A);
    expect(edl.sound.bed).toBeNull();
    expect(edl.check.ok).toBe(true);
    expect(agent.requests[0]!.prompt).not.toContain("# Music bed");
  });

  test("whatever bed the model writes, code's pick wins", async () => {
    await mined("regen-civics");
    const id = await bed("regen-civics");
    const scene = await sceneOf(deps(), P02A);
    const { systemPrompt, prompt } = await buildDirectPrompt(deps(), scene);
    const model = studioResponder()({ purpose: "direct", systemPrompt, prompt } as AgentRequest)!.output as ModelEdl;
    agent.enqueue(success({ ...model, sound: { ...model.sound, bed: "bowl_slow_01" } }));
    expect((await directPiece(deps(), P02A)).sound.bed).toBe(`bed-${id}`);
  });

  test("Divine Union is silent by default, even with a library", async () => {
    await mined("divine-union");
    await bed("divine-union", { favorite: true });
    const edl = await directPiece(deps(), P02A);
    expect(edl.sound.bed).toBeNull();
    expect(edl.assets.some((a) => a.kind === "music")).toBe(false);
  });

  test("Divine Union gets a bed when Rye's brief asks for music, picked by mood", async () => {
    await mined("divine-union");
    await db.update(orders).set({ briefText: "Shorts from the session. Add some music under them, something serene." }).where(eq(orders.id, ORDER_ID));
    await bed("divine-union", { moods: ["playful"] });
    const serene = await bed("divine-union", { moods: ["serene"], useCount: 3 });
    // The piece's intent decides the moods; give the mood to the piece too.
    await db.update(pieces).set({ spec: { ...((await db.select().from(pieces).where(eq(pieces.id, P02A)))[0]!.spec as object), intent: "A serene tax notice." } }).where(eq(pieces.id, P02A));
    const edl = await directPiece(deps(), P02A);
    expect(edl.sound.bed).toBe(`bed-${serene}`);
  });

  test("the fallback carries the same pick", async () => {
    await mined("regen-civics");
    const id = await bed("regen-civics");
    const scene = await sceneOf(deps(), P02A);
    const { systemPrompt, prompt } = await buildDirectPrompt(deps(), scene);
    const model = studioResponder()({ purpose: "direct", systemPrompt, prompt } as AgentRequest)!.output as ModelEdl;
    const bad = { ...model, segments: [{ ...model.segments[0]!, out_word: "s1:w900" }] };
    agent.enqueue(success(bad), success(bad));
    const edl = await directPiece(deps(), P02A);
    expect(edl.made_by).toBe("fallback");
    expect(edl.sound.bed).toBe(`bed-${id}`);
    expect(edl.assets.map((a) => a.id)).toContain(`bed-${id}`);
  });

  test("a bed with no paid-plan licence on record: Check warns, the EDL still passes, and the package lint flags it", async () => {
    await mined("regen-civics");
    const id = await bed("regen-civics", { licenceTier: "unknown" });
    const edl = await directPiece(deps(), P02A);
    expect(edl.sound.bed).toBe(`bed-${id}`);
    expect(edl.check.ok).toBe(true);
    expect(edl.check.warnings.some((w) => w.startsWith("C10 bed_licence_unknown"))).toBe(true);
    expect(bedLicenceNotes(edl)).toEqual([expect.stringMatching(new RegExp(`^bed_licence_unknown: bed-${id}'s music`))]);
    // A licensed bed carries no note.
    expect(bedLicenceNotes({ ...edl, assets: edl.assets.map((a) => (a.kind === "music" ? { ...a, commercial_rights: true } : a)) })).toEqual([]);
  });
});

describe("Redo notes on the music", () => {
  const noOps = () => success({ ops: [], approve_odds: 0.6 });

  test("no music: the next version has none", async () => {
    await mined("regen-civics");
    await bed("regen-civics");
    await directPiece(deps(), P02A);
    agent.enqueue(noOps());
    const res = await reviseEdl(deps(), P02A, { note: "No music on this one." });
    expect(res.ok && res.edl.sound.bed).toBeNull();
    expect(res.ok && res.edl.assets.some((a) => a.kind === "music")).toBe(false);
  });

  test("different music: the next best bed, counted", async () => {
    await mined("regen-civics");
    const first = await bed("regen-civics", { favorite: true });
    const second = await bed("regen-civics");
    await directPiece(deps(), P02A);
    agent.enqueue(noOps());
    const res = await reviseEdl(deps(), P02A, { note: "Different music, please." });
    expect(res.ok && res.edl.sound.bed).toBe(`bed-${second}`);
    expect(res.ok && res.edl.check.ok).toBe(true);
    expect([await useOf(first), await useOf(second)]).toEqual([1, 1]);
  });

  test("Divine Union: add music on a Redo puts a bed under a silent edit", async () => {
    await mined("divine-union");
    const id = await bed("divine-union");
    expect((await directPiece(deps(), P02A)).sound.bed).toBeNull();
    agent.enqueue(noOps());
    const res = await reviseEdl(deps(), P02A, { note: "Try a bed under it." });
    expect(res.ok && res.edl.sound.bed).toBe(`bed-${id}`);
  });

  test("a note that says nothing of music leaves the bed alone", async () => {
    await mined("regen-civics");
    const id = await bed("regen-civics");
    await directPiece(deps(), P02A);
    agent.enqueue(success({ ops: [{ op: "set_captions", set: { max_words: 5 } }], approve_odds: 0.6 }));
    const res = await reviseEdl(deps(), P02A, { note: "Smaller caption phrases." });
    expect(res.ok && res.edl.sound.bed).toBe(`bed-${id}`);
  });
});
