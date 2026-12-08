import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { getJson } from "../../shared/blob.ts";
import { Brief } from "../../shared/contract.ts";
import type { Db } from "../../shared/db/client.ts";
import { agentRuns, briefs, canonInbox, clips, feedback, lessons, spendLedger, uploads } from "../../shared/db/schema.ts";
import { getUpload } from "../../shared/repo.ts";
import { continuityDigest } from "../../stations/03-story-brain/digest.ts";
import { StoryBrainFailed, storeBrief, storyBrainStation } from "../../stations/03-story-brain/station.ts";
import { AURA_TAX, briefOf, longformOf, modelClip, modelOutput, snapshotOf } from "../helpers/builders.ts";
import { testConfig } from "../helpers/config.ts";
import { createTestDb } from "../helpers/db.ts";
import { FakeAgent, success } from "../helpers/fake-agent.ts";
import { MemoryBlobStore } from "../helpers/fake-storage.ts";
import { seedFeedback, seedTranscribed } from "../helpers/seed.ts";

let db: Db;
let drop: () => Promise<void>;
beforeAll(async () => ({ db, drop } = await createTestDb()));
afterAll(() => drop());

let blobs: MemoryBlobStore;
let agent: FakeAgent;
beforeEach(async () => {
  for (const table of [uploads, clips, briefs, canonInbox, agentRuns, spendLedger, feedback, lessons]) await db.delete(table);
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
  for (const heading of ["## Edit decisions", "## Long-form rough cut", "## Rye's taste"]) expect(req?.systemPrompt).toContain(heading);
  expect(req?.systemPrompt).toContain("Set `approve_odds` on every clip and on the long-form");
  for (const heading of [
    "# docs/lanes/divine-union/canon.md",
    "# docs/lanes/divine-union/voice.md",
    "# docs/lanes/divine-union/what-works.md",
    "# docs/lanes/divine-union/kayfabe.md",
    "# docs/lanes/divine-union/real-offers.md",
  ]) {
    expect(req?.prompt).toContain(heading);
  }
  expect(req?.prompt).toContain('Rye\'s note:\n<data name="note">\ncut it hard\n</data>');
  expect(req?.prompt).toContain("There@12.40 is@12.70");
  expect(req?.prompt).toContain("Real offers exist for cta real_offer: no, never use real_offer");
  expect([req?.model, req?.maxTurns, req?.maxBudgetUsd]).toEqual(["test-model", 12, 2]);
});

test("before any review, the prompt says there are no lessons or reviews yet", async () => {
  const id = await seedTranscribed(db, blobs);
  agent.enqueue(success(modelOutput()));
  await storyBrainStation(deps(), id);
  expect(agent.requests[0]?.prompt).toContain('# Rye\'s taste: lessons from reviews\n\n<data name="lessons">\n(no lessons yet)\n</data>\n\n# Recent reviews\n\n<data name="reviews">\n(none yet)\n</data>\n\n');
});

test("the prompt carries Rye's taste and recent reviews, below kayfabe", async () => {
  await db.insert(lessons).values([
    { text: "Keep the stare after a price.", scope: "edit", source: "learned", helpful: 4, evidence: [] },
    { text: "Never start on the setup.", scope: "clips", source: "rye", helpful: 1, evidence: [] },
    { text: "Karaoke captions on everything.", scope: "edit", source: "learned", helpful: 1, harmful: 1, evidence: [] },
  ]);
  await seedFeedback(db);
  await seedFeedback(db, {
    verdict: "kill",
    text: "ran on into the explanation",
    clip: snapshotOf({ code: "#1-2", hook_line: "We accept gratitude units.", length_sec: 8.9, laugh_type: null }),
  });
  await seedFeedback(db, { clip: { code: "#1-long", n: 0, length_sec: 18, segments: longformOf().segments, title: "A", approve_odds: 0.6 } });
  await seedFeedback(db, { verdict: "note", text: "love the stare" });
  const id = await seedTranscribed(db, blobs);
  agent.enqueue(success(modelOutput()));

  await storyBrainStation(deps(), id);

  const prompt = agent.requests[0]?.prompt ?? "";
  expect(prompt).toContain(
    [
      "# Rye's taste: lessons from reviews",
      // Red-team M13: fenced as data.
      '<data name="lessons">\n- [edit] Keep the stare after a price. (4 for, 0 against)\n- [clips] Never start on the setup. (Rye\'s own words, 1 for, 0 against)\n</data>',
      "# Recent reviews",
      '<data name="reviews">\n- #1-1 note: "love the stare"\n- #1-long approved\n- #1-2 killed: "ran on into the explanation"\n- #1-1 approved',
      'Approved examples:\n- #1-long: long-form rough cut, 18s, title "A"\n- #1-1: hook "There is a tax on your aura." (spoken), 8.7s, deadpan',
      'Killed examples:\n- #1-2: hook "We accept gratitude units." (spoken), 8.9s, no gold moment. Rye: "ran on into the explanation"',
    ].join("\n\n"),
  );
  expect(prompt.indexOf("# docs/lanes/divine-union/kayfabe.md")).toBeLessThan(prompt.indexOf("# Rye's taste"));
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

// Rye, 2026-11-17: the absurdity is the tell, so code adds no #satire.
test("code drops em-dashes, so that slip costs no retry, and adds no #satire", async () => {
  const id = await seedTranscribed(db, blobs);
  const captions = { ...modelClip().caption_by_platform, tiktok: "Four hundred. Per aura." };
  agent.enqueue(success(modelOutput({ clips: [modelClip({ hook_line: "There is a tax \u2014 on your aura.", caption_by_platform: captions })] })));
  const { brief } = await storyBrainStation(deps(), id);
  expect(agent.requests).toHaveLength(1);
  expect(brief.clips[0]?.hook_line).toBe("There is a tax, on your aura.");
  expect(brief.clips[0]?.caption_by_platform.tiktok).toBe("Four hundred. Per aura.");
});

test("a too-plausible captioned price is flagged for Rye, costs no retry, and the brief is saved", async () => {
  const id = await seedTranscribed(db, blobs);
  const captions = { ...modelClip().caption_by_platform, tiktok: "Field Adjacency, $40." };
  agent.enqueue(success(modelOutput({ clips: [modelClip({ caption_by_platform: captions })] })));
  const { brief } = await storyBrainStation(deps(), id);
  expect(agent.requests).toHaveLength(1);
  expect(brief.clips[0]?.flag_notes).toContain("price_too_plausible: '$40' in the tiktok caption, under the $11,111 floor");
  expect(await db.select().from(briefs)).toHaveLength(1);
});

test("the price floor comes from config", async () => {
  const id = await seedTranscribed(db, blobs);
  const captions = { ...modelClip().caption_by_platform, tiktok: "Field Adjacency, $40." };
  agent.enqueue(success(modelOutput({ clips: [modelClip({ caption_by_platform: captions })] })));
  const { brief } = await storyBrainStation({ ...deps(), config: testConfig({ kayfabe: { priceFloorUsd: 40, bioTell: "x", extraTells: [] } }) }, id, { dryRun: true });
  expect(brief.clips[0]?.risk_flags).not.toContain("price_too_plausible");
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
  expect(await continuityDigest(db, "01J8X0000000000000000000ZZ", "divine-union")).toMatch(
    /^- \d{4}-\d{2}-\d{2} 01J8X0000000000000000000E1: arcs \[aura-tax\]; hooks: "There is a tax on your aura."; canon: The aura tax is four hundred per aura\.; open gaps: aura-tax: A client asks what happens if they don't pay\.$/,
  );
  expect(await continuityDigest(db, earlier, "divine-union")).toBe("(no earlier briefs)");
});

test("the system prompt is filled in from the lane: its name, tone and rules, with no placeholder left", async () => {
  const du = await seedTranscribed(db, blobs);
  const civics = await seedTranscribed(db, blobs, AURA_TAX, { lane: "regen-civics" });
  agent.enqueue(success(modelOutput()), success(modelOutput({ gold: [] })));
  await storyBrainStation(deps(), du);
  await storyBrainStation(deps(), civics);
  const [duReq, civicsReq] = agent.requests;
  // A Windows checkout gives the prompt file CRLF line ends; the words are what count.
  const unix = (text: string | undefined) => (text ?? "").replace(/\r\n/g, "\n");
  expect(unix(duReq?.systemPrompt)).toContain("continuity editor for\nThe Most Divine Union. Its tone: deadpan and fully sincere in-world; the claims are absurd, the delivery never winks.");
  expect(duReq?.systemPrompt).toContain("**Kayfabe (non-negotiable).**");
  expect(unix(civicsReq?.systemPrompt)).toContain("continuity editor for\nRegen Civics. Its tone: sincere.");
  expect(civicsReq?.systemPrompt).toContain("Follow this lane's bible.");
  for (const req of [duReq, civicsReq]) expect(req?.systemPrompt).not.toContain("{{");
  expect(civicsReq?.prompt).toContain("Lane: Regen Civics (sincere); makes explainer, short, longform, episode by default");
  expect(civicsReq?.prompt).toContain("# docs/lanes/regen-civics/bible.md");
  expect(JSON.stringify(civicsReq?.jsonSchema)).not.toContain("laugh_type");
});

test("a ReGen Ship upload tells the story brain its series", async () => {
  const id = await seedTranscribed(db, blobs, AURA_TAX, { lane: "regen-civics", series: "ReGen Ship" });
  agent.enqueue(success(modelOutput({ gold: [] })));
  const { brief } = await storyBrainStation(deps(), id);
  expect(agent.requests[0]?.prompt).toContain("Lane: Regen Civics (sincere); makes explainer, short, longform, episode by default");
  expect(agent.requests[0]?.prompt).toContain("Series: ReGen Ship");
  expect([brief.lane, brief.series]).toEqual(["regen-civics", "ReGen Ship"]);
});

test("a lane's rules go into the prompt word for word, dollar signs and all", async () => {
  const { lanePrompt } = await import("../../shared/learning-docs.ts");
  const { laneOf } = await import("../../shared/lanes.ts");
  const rules = "Prices like $& or $' or $1 stay as written.";
  expect(lanePrompt("A {{lane_name}}. {{lane_rules}}", { lane: laneOf("regen-civics"), rules })).toBe(`A Regen Civics. ${rules}`);
});

test("getBrief trusts the briefs row's lane and series over a brief JSON rewritten without them", async () => {
  const { getBrief } = await import("../../shared/repo.ts");
  const { eq } = await import("drizzle-orm");
  const id = await seedTranscribed(db, blobs, AURA_TAX, { lane: "regen-civics", series: "ReGen Ship" });
  await storeBrief({ db, blobs }, briefOf(id, { lane: "regen-civics", series: "ReGen Ship" }));
  // Old code during a deploy overlap rewrites the JSON with no lane and leaves the columns alone.
  const { lane: _lane, series: _series, ...old } = briefOf(id);
  await db.update(briefs).set({ brief: old }).where(eq(briefs.sourceId, id));
  const brief = await getBrief(db, id);
  expect([brief.lane, brief.series]).toEqual(["regen-civics", "ReGen Ship"]);
});
