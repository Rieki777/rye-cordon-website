// The wall between lanes (docs/plans/2026-11-17-the-studio.md, section 3):
// every agent run loads exactly one lane's docs and lessons. A Regen Civics run
// never sees Divine Union canon, kayfabe, lessons, reviews or briefs, and
// the reverse.
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import type { AgentRequest } from "../../shared/agent.ts";
import { addCanonItems, canonWithStatus, decideCanon } from "../../shared/canon.ts";
import type { Db } from "../../shared/db/client.ts";
import { agentRuns, briefs, canonInbox, clips, feedback, lessons, uploads } from "../../shared/db/schema.ts";
import type { LaneId } from "../../shared/lanes.ts";
import { redoStation } from "../../stations/03-story-brain/redo.ts";
import { storeBrief, storyBrainStation } from "../../stations/03-story-brain/station.ts";
import { learn } from "../../stations/05-review/learn.ts";
import { AURA_TAX, briefOf, longformOf, modelClip, modelOutput, snapshotOf } from "../helpers/builders.ts";
import { testConfig } from "../helpers/config.ts";
import { createTestDb } from "../helpers/db.ts";
import { FakeAgent, success } from "../helpers/fake-agent.ts";
import { MemoryBlobStore } from "../helpers/fake-storage.ts";
import { seedBriefed } from "../helpers/seed-brief.ts";
import { seedFeedback, seedTranscribed } from "../helpers/seed.ts";

let db: Db;
let drop: () => Promise<void>;
beforeAll(async () => ({ db, drop } = await createTestDb()));
afterAll(() => drop());

let blobs: MemoryBlobStore;
let agent: FakeAgent;
const deps = () => ({ db, blobs, agent, config: testConfig() });

/** What each lane's material says, so a leak shows up as text in the other lane's run. */
const MARK: Record<"divine-union" | "regen-civics", { lesson: string; review: string; canon: string; hook: string; docs: string[] }> = {
  "divine-union": {
    lesson: "DU-LESSON hold the stare after a price.",
    review: "DU-REVIEW the aura bit ran long",
    canon: "DU-CANON gratitude units never expire.",
    hook: "DU-HOOK the aura tax is due",
    // From docs/lanes/divine-union/: canon, voice, kayfabe, and its story-brain rules.
    docs: ["11,111 lifetimes", "Benevolently condescending", "Kayfabe is the line between satire and fraud", "deadpan", "laugh_type", "absurdity floor"],
  },
  "regen-civics": {
    lesson: "Regen Civics-LESSON open on the land itself.",
    review: "Regen Civics-REVIEW show the whole bed",
    canon: "Regen Civics-CANON the grove keeps its own calendar.",
    hook: "Regen Civics-HOOK the hedge is alive",
    // From docs/lanes/regen-civics/bible.md.
    docs: ["Regen Civics: lane bible", "family co-viewing", "Ringing Cedars"],
  },
};

/** Every piece of one lane's material: its lesson, review, canon item and earlier brief. */
async function seedLane(lane: "divine-union" | "regen-civics"): Promise<number> {
  const m = MARK[lane];
  await db.insert(lessons).values({ text: m.lesson, lane, scope: "clips", source: "rye", helpful: 2, evidence: [] });
  const review = await seedFeedback(db, { lane, verdict: "kill", text: m.review, clip: snapshotOf({ hook_line: m.hook }) });
  await addCanonItems(db, null, [{ type: "lore", text: m.canon }], lane);
  const [item] = (await canonWithStatus(db, "pending")).filter((i) => i.text === m.canon);
  await decideCanon(db, item?.id ?? 0, "approved");
  const earlier = await seedTranscribed(db, blobs, AURA_TAX, { lane, status: "cut" });
  await storeBrief({ db, blobs }, briefOf(earlier, { lane, clips: [{ ...modelClip({ hook_line: m.hook }), clip_id: `${earlier}-c01`, ext: {} }] }));
  return review;
}

let reviewOf: Record<"divine-union" | "regen-civics", number>;
beforeEach(async () => {
  for (const table of [uploads, clips, briefs, canonInbox, agentRuns, feedback, lessons]) await db.delete(table);
  blobs = new MemoryBlobStore();
  agent = new FakeAgent();
  reviewOf = { "divine-union": await seedLane("divine-union"), "regen-civics": await seedLane("regen-civics") };
});

/** Everything the model was given in one run. */
const seen = (req: AgentRequest | undefined): string => `${req?.systemPrompt ?? ""}\n${req?.prompt ?? ""}\n${JSON.stringify(req?.jsonSchema ?? {})}`;

function expectOnly(req: AgentRequest | undefined, lane: "divine-union" | "regen-civics", other: "divine-union" | "regen-civics", parts: (keyof (typeof MARK)["regen-civics"])[]): void {
  const text = seen(req);
  for (const part of parts) {
    for (const mark of [MARK[other][part]].flat()) expect(text, `${lane} run saw ${other}'s ${part}`).not.toContain(mark);
  }
  for (const part of parts.filter((p) => p !== "docs")) {
    for (const mark of [MARK[lane][part]].flat()) expect(text, `${lane} run missed its own ${part}`).toContain(mark);
  }
  expect(req?.lane).toBe(lane);
}

describe("the story brain", () => {
  const run = async (lane: LaneId) => {
    const id = await seedTranscribed(db, blobs, AURA_TAX, { lane });
    agent.enqueue(success(modelOutput({ longform: longformOf(), gold: lane === "regen-civics" ? [] : modelOutput().gold })));
    return { id, ...(await storyBrainStation(deps(), id)) };
  };

  test("a Regen Civics run sees Regen Civics docs, lessons, reviews, canon and briefs, and nothing of Divine Union's", async () => {
    const { id, brief } = await run("regen-civics");
    expectOnly(agent.requests[0], "regen-civics", "divine-union", ["lesson", "review", "canon", "hook", "docs"]);
    for (const mark of MARK["regen-civics"].docs) expect(seen(agent.requests[0])).toContain(mark);
    expect(agent.requests[0]?.systemPrompt).toContain("Regen Civics");
    expect(agent.requests[0]?.systemPrompt).not.toMatch(/Divine Union|kayfabe/i);
    expect(brief.lane).toBe("regen-civics");
    // "Welcome back to the field." is not a pseudo_medical flag in a sincere lane.
    expect(brief.longform?.risk_flags).toEqual([]);
    expect(await db.select({ lane: agentRuns.lane, sourceId: agentRuns.sourceId }).from(agentRuns)).toEqual([{ lane: "regen-civics", sourceId: id }]);
    expect((await db.select({ lane: briefs.lane }).from(briefs).where(eq(briefs.sourceId, id)))[0]?.lane).toBe("regen-civics");
  });

  test("a Divine Union run sees nothing of Regen Civics, and keeps its kayfabe", async () => {
    const { brief } = await run("divine-union");
    expectOnly(agent.requests[0], "divine-union", "regen-civics", ["lesson", "review", "canon", "hook", "docs"]);
    for (const mark of MARK["divine-union"].docs) expect(seen(agent.requests[0])).toContain(mark);
    expect(brief.longform?.risk_flags).toContain("pseudo_medical");
    expect((await db.select({ lane: agentRuns.lane }).from(agentRuns))[0]?.lane).toBe("divine-union");
  });
});

describe("a Redo", () => {
  const redo = async (lane: "divine-union" | "regen-civics") => {
    // The clip's own captions, written for its lane.
    const captions = { youtube_shorts: "The hedge is alive.", tiktok: "The hedge is alive.", instagram: "The hedge is alive." };
    const make = (id: string) =>
      lane === "regen-civics" ? briefOf(id, { lane, clips: [{ ...modelClip({ caption_by_platform: captions }), clip_id: `${id}-c01`, ext: {} }] }) : briefOf(id, { lane });
    const { brief } = await seedBriefed(db, blobs, make, { lane });
    const clipId = brief.clips[0]?.clip_id ?? "";
    await db.update(clips).set({ state: "redo", redoNote: "tighter" }).where(eq(clips.clipId, clipId));
    agent.enqueue(success(modelClip()));
    return redoStation(deps(), clipId);
  };

  test("on a Regen Civics clip sees only Regen Civics material", async () => {
    await redo("regen-civics");
    expectOnly(agent.requests[0], "regen-civics", "divine-union", ["lesson", "review", "canon", "docs"]);
  });

  test("on a Divine Union clip sees only Divine Union material", async () => {
    await redo("divine-union");
    expectOnly(agent.requests[0], "divine-union", "regen-civics", ["lesson", "review", "canon", "docs"]);
  });
});

describe("a lessons run", () => {
  const lessonsRun = async (lane: "divine-union" | "regen-civics") => {
    agent.enqueue(success({ ops: [{ op: "add", text: `${lane} rule`, scope: "edit", stage: "edit", review_ids: [reviewOf[lane]] }], summary: "" }));
    return learn(deps(), { lane, forced: true });
  };

  test("for Regen Civics reads Regen Civics reviews and lessons, and writes Regen Civics lessons", async () => {
    await lessonsRun("regen-civics");
    expectOnly(agent.requests[0], "regen-civics", "divine-union", ["lesson", "review"]);
    expect(agent.requests[0]?.systemPrompt).toContain("Regen Civics");
    expect(agent.requests[0]?.systemPrompt).not.toMatch(/Divine Union/);
    const added = await db.select().from(lessons).where(eq(lessons.text, "regen-civics rule"));
    expect(added.map((l) => [l.lane, l.stage])).toEqual([["regen-civics", "edit"]]);
    // Divine Union's review still waits for its own lane's run.
    const [du] = await db.select().from(feedback).where(eq(feedback.id, reviewOf["divine-union"]));
    expect(du?.foldedAt).toBeNull();
  });

  test("for Divine Union reads nothing of Regen Civics", async () => {
    await lessonsRun("divine-union");
    expectOnly(agent.requests[0], "divine-union", "regen-civics", ["lesson", "review"]);
    const [seedsReview] = await db.select().from(feedback).where(eq(feedback.id, reviewOf["regen-civics"]));
    expect(seedsReview?.foldedAt).toBeNull();
  });
});
