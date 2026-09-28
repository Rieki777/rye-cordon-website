import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { getJson } from "../../shared/blob.ts";
import { Brief } from "../../shared/contract.ts";
import type { Db } from "../../shared/db/client.ts";
import { agentRuns, briefs, canonInbox, clips, uploads } from "../../shared/db/schema.ts";
import { getUpload } from "../../shared/repo.ts";
import { continuityDigest } from "../../stations/03-story-brain/digest.ts";
import { StoryBrainFailed, storeBrief, storyBrainStation } from "../../stations/03-story-brain/station.ts";
import { AURA_TAX, briefOf, longformOf, modelClip, modelOutput } from "../helpers/builders.ts";
import { testConfig } from "../helpers/config.ts";
import { createTestDb } from "../helpers/db.ts";
import { FakeAgent, success } from "../helpers/fake-agent.ts";
import { MemoryBlobStore } from "../helpers/fake-storage.ts";
import { seedTranscribed } from "../helpers/seed.ts";

let db: Db;
let drop: () => Promise<void>;
beforeAll(async () => ({ db, drop } = await createTestDb()));
afterAll(() => drop());

let blobs: MemoryBlobStore;
let agent: FakeAgent;
beforeEach(async () => {
  for (const table of [uploads, clips, briefs, canonInbox, agentRuns]) await db.delete(table);
  blobs = new MemoryBlobStore();
  agent = new FakeAgent();
});
const deps = () => ({ db, blobs, agent, config: testConfig() });

test("the prompt carries the learning docs, Rye's note, and word timings", async () => {
  const id = await seedTranscribed(db, blobs, AURA_TAX, { note: "cut it hard" });
  agent.enqueue(success(modelOutput()));
  await storyBrainStation(deps(), id);
  const req = agent.requests[0];
  expect(req?.systemPrompt).toContain("You are the head writer");
  for (const heading of ["# docs/canon.md", "# docs/voice.md", "# docs/what-works.md", "# docs/kayfabe.md", "# docs/real-offers.md"]) {
    expect(req?.prompt).toContain(heading);
  }
  expect(req?.prompt).toContain("Rye's note: cut it hard");
  expect(req?.prompt).toContain("There@12.40 is@12.70");
  expect(req?.prompt).toContain("Real offers exist for cta real_offer: no, never use real_offer");
  expect([req?.model, req?.maxTurns, req?.maxBudgetUsd]).toEqual(["test-model", 12, 2]);
});

test("a valid brief is saved everywhere it belongs", async () => {
  const id = await seedTranscribed(db, blobs);
  agent.enqueue(success(modelOutput({ longform: longformOf() })));

  const { brief } = await storyBrainStation(deps(), id);

  expect(brief.schema_version).toBe(2);
  expect(Brief.parse(await getJson(blobs, `briefs/${id}.json`))).toEqual(brief);
  expect((await db.select().from(briefs)).map((b) => b.sourceId)).toEqual([id]);
  expect((await db.select().from(clips)).map((c) => [c.clipId, c.n, c.state])).toEqual([
    [`${id}-c01`, 1, "drafted"],
    [`${id}-long`, 0, "drafted"],
  ]);
  expect((await db.select().from(canonInbox)).map((c) => [c.status, c.sourceId])).toEqual([["pending", id]]);
  expect((await getUpload(db, id)).status).toBe("briefed");
});

test("an invalid brief is retried once with the errors appended", async () => {
  const id = await seedTranscribed(db, blobs);
  agent.enqueue(success(modelOutput({ clips: [modelClip({ title_options: ["only one"] })] })), success(modelOutput()));
  await storyBrainStation(deps(), id);
  expect(agent.requests[1]?.prompt).toContain("# Your previous output failed validation\n- clips[0]: title_options must have exactly 3 entries");
  expect((await getUpload(db, id)).status).toBe("briefed");
});

test("a worthwhile long-form with no segments goes back to the model", async () => {
  const id = await seedTranscribed(db, blobs);
  agent.enqueue(success(modelOutput({ longform: longformOf({ segments: [] }) })), success(modelOutput({ longform: longformOf() })));
  const { brief } = await storyBrainStation(deps(), id);
  expect(agent.requests[1]?.prompt).toContain("- longform: worth_it is true, so segments must list the ranges to keep");
  expect(brief.longform?.segments).toEqual(longformOf().segments);
});

test("two invalid briefs throw, and nothing is saved", async () => {
  const id = await seedTranscribed(db, blobs);
  const bad = success(modelOutput({ clips: [modelClip({ title_options: [] })] }));
  agent.enqueue(bad, bad);
  await expect(storyBrainStation(deps(), id)).rejects.toThrow(/failed validation twice/);
  expect(await db.select().from(briefs)).toHaveLength(0);
});

test("a run stopped by a cap throws with the outcome and the cost", async () => {
  const id = await seedTranscribed(db, blobs);
  agent.enqueue({ outcome: "error_max_budget_usd", output: null, costUsd: 2, turns: 9 });
  await expect(storyBrainStation(deps(), id)).rejects.toThrow(
    new StoryBrainFailed("story brain stopped: error_max_budget_usd after $2.00 and 9 turns"),
  );
});

test("recordings over 30 minutes use the long model and utterance times only", async () => {
  const id = await seedTranscribed(db, blobs, { ...AURA_TAX, duration_sec: 1801 });
  agent.enqueue(success(modelOutput()));
  await storyBrainStation(deps(), id);
  const req = agent.requests[0];
  expect(req?.model).toBe("test-model-long");
  expect(req?.prompt).toContain("[12.40-14.45] S0: There is a tax on your aura.");
  expect(req?.prompt).not.toContain("words:");
});

test("code adds #satire and drops em-dashes, so those slips cost no retry", async () => {
  const id = await seedTranscribed(db, blobs);
  const captions = { ...modelClip().caption_by_platform, tiktok: "Four hundred. Per aura." };
  agent.enqueue(success(modelOutput({ clips: [modelClip({ hook_line: "There is a tax \u2014 on your aura.", caption_by_platform: captions })] })));
  const { brief } = await storyBrainStation(deps(), id);
  expect(agent.requests).toHaveLength(1);
  expect(brief.clips[0]?.hook_line).toBe("There is a tax, on your aura.");
  expect(brief.clips[0]?.caption_by_platform.tiktok).toBe("Four hundred. Per aura. #satire");
});

test("a dry run returns the brief and saves nothing", async () => {
  const id = await seedTranscribed(db, blobs);
  agent.enqueue(success(modelOutput()));
  const { brief } = await storyBrainStation(deps(), id, { dryRun: true });
  expect(brief.clips).toHaveLength(1);
  expect(await db.select().from(briefs)).toHaveLength(0);
  expect((await getUpload(db, id)).status).toBe("transcribed");
});

test("the continuity digest lists earlier briefs, never the current one", async () => {
  const earlier = "01J8X0000000000000000000E1";
  await storeBrief({ db, blobs }, briefOf(earlier));
  expect(await continuityDigest(db, "01J8X0000000000000000000ZZ")).toMatch(
    /^- \d{4}-\d{2}-\d{2} 01J8X0000000000000000000E1: arcs \[aura-tax\]; hooks: "There is a tax on your aura."; canon: The aura tax is four hundred per aura\.; open gaps: aura-tax: A client asks what happens if they don't pay\.$/,
  );
  expect(await continuityDigest(db, earlier)).toBe("(no earlier briefs)");
});
