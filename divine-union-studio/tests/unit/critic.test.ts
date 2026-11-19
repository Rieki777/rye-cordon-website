// The vision critic (WP 1.8) with a fake agent over real MySQL: the master's
// sheets reach the run as images; the run is capped, booked and checkpointed;
// W1's rule (every 0 or 1 points at a time and proposes a fix) is enforced;
// scores derive the plan's 1 to 10; it rejects by default; fix ops come only
// from the closed list; Divine Union's rubric has no timing judgment and
// nothing it writes names the genre; lane walls both ways.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import type { BrandKit } from "../../shared/brand.ts";
import type { Db } from "../../shared/db/client.ts";
import { agentRuns, feedbackEvents, lessons, spendLedger } from "../../shared/db/schema.ts";
import type { LaneId } from "../../shared/lanes.ts";
import {
  CRITIC_CAPS,
  CRITIC_CHECKS,
  CRITIC_DIMENSIONS,
  CriticFailed,
  buildCriticPrompt,
  criticCheckpointKey,
  criticPasses,
  derivedScores,
  parseCriticRubric,
  readCriticRubric,
  runCritic,
  scrubTell,
  type CriticScene,
} from "../../stations/15-qc/critic.ts";
import { CRITIC_FIX_OPS, compileFixes } from "../../stations/15-qc/fixes.ts";
import { kitOf } from "../helpers/check.ts";
import { testConfig } from "../helpers/config.ts";
import { createTestDb } from "../helpers/db.ts";
import { edlFixture, sixBySix, wordsOf } from "../helpers/edl.ts";
import { FakeAgent, success } from "../helpers/fake-agent.ts";
import { criticAnswer } from "../helpers/fake-qc.ts";
import { MemoryBlobStore } from "../helpers/fake-storage.ts";

let db: Db;
let drop: () => Promise<void>;
beforeAll(async () => ({ db, drop } = await createTestDb()));
afterAll(() => drop());

const config = testConfig();
const words = wordsOf(sixBySix());
let blobs: MemoryBlobStore;
let agent: FakeAgent;
const kits: Partial<Record<LaneId, BrandKit>> = {};
beforeAll(async () => {
  for (const lane of ["divine-union", "regen-civics", "rye"] as const) kits[lane] = await kitOf(lane);
});
beforeEach(async () => {
  for (const t of [agentRuns, spendLedger, lessons, feedbackEvents]) await db.delete(t);
  blobs = new MemoryBlobStore();
  await blobs.put("review/o/p/contact.jpg", Buffer.from("contact"), "image/jpeg");
  await blobs.put("review/o/p/hooks.jpg", Buffer.from("hooks"), "image/jpeg");
  agent = new FakeAgent();
});

const ORDER = "01JORDER00000000000000AAAA";
function scene(lane: LaneId = "divine-union", over: Partial<CriticScene> = {}): CriticScene {
  return {
    lane,
    orderId: ORDER,
    pieceId: `${ORDER}-p01`,
    round: 1,
    edl: edlFixture(words, { lane }),
    words,
    kit: kits[lane]!,
    pick: { hook: "h1", length: "full" },
    platforms: ["tiktok"],
    durationSec: 9.4,
    contact: { key: "review/o/p/contact.jpg", times: [0, 1.2, 3, 6, 9] },
    hooks: { key: "review/o/p/hooks.jpg", times: [0, 0.33, 0.67, 1, 1.33, 1.67] },
    technical: [],
    ...over,
  };
}
const deps = () => ({ db, blobs, agent, config });

describe("the run", () => {
  test("the contact sheet and hook sheet reach the run as images; capped, booked under the job's key, the order as subject", async () => {
    agent.enqueue(success(criticAnswer(), 0.03, 1));
    const v = await runCritic(deps(), scene(), { jobKey: "critic:p01:e1:r1" });
    expect(v.pass).toBe(true);
    const [req] = agent.requests;
    expect(req).toMatchObject({ purpose: "critic", model: config.models.critic, lane: "divine-union", sourceId: ORDER, ...CRITIC_CAPS, idempotencyKey: "critic:p01:e1:r1:critic-1" });
    expect(req!.images).toEqual([
      { r2Key: "review/o/p/contact.jpg", mediaType: "image/jpeg" },
      { r2Key: "review/o/p/hooks.jpg", mediaType: "image/jpeg" },
    ]);
    expect(req!.imageData!.map((i) => Buffer.from(i.data, "base64").toString())).toEqual(["contact", "hooks"]);
    expect(req!.prompt).toContain("at 0.00, 1.20, 3.00, 6.00, 9.00 s");
    expect(req!.prompt).toContain('beat b1, hook_card');
    const ledger = await db.select().from(spendLedger);
    expect(ledger.map((l) => [l.idempotencyKey, l.subject])).toContainEqual(["critic:p01:e1:r1:critic-1", ORDER]);
    expect(v.agentRunId).toBe((await db.select().from(agentRuns))[0]!.id);
    expect(CRITIC_CAPS).toEqual({ maxTurns: 3, maxBudgetUsd: 0.1 });
  });

  test("a retry reads the checkpoint and pays nothing", async () => {
    agent.enqueue(success(criticAnswer({ failed: ["illegible_text"] }), 0.05, 1));
    const first = await runCritic(deps(), scene(), { jobKey: "critic:p01:e1:r1" });
    expect(await blobs.head(criticCheckpointKey(ORDER, `${ORDER}-p01`, "critic:p01:e1:r1:critic-1"))).not.toBeNull();
    const again = await runCritic(deps(), scene(), { jobKey: "critic:p01:e1:r1" });
    expect(agent.requests.length).toBe(1);
    expect(again).toMatchObject({ pass: first.pass, reused: true, costUsd: 0.05 });
  });

  test("W1: a 0 or 1 with no timestamp or no fix is sent back once with the errors; twice and it fails", async () => {
    const broken = criticAnswer({ scores: { hook: 1 } });
    broken.dimensions[0] = { ...broken.dimensions[0]!, at_sec: null, fix: "" };
    agent.enqueue(success(broken), success(criticAnswer({ scores: { hook: 1 } })));
    const v = await runCritic(deps(), scene(), { jobKey: "k" });
    expect(v.answer.dimensions.find((d) => d.name === "hook")).toMatchObject({ score: 1, at_sec: 1.2 });
    expect(agent.requests[1]!.prompt).toContain("hook scored 1 with no at_sec");
    expect(agent.requests[1]!.prompt).toContain("hook scored 1 with no fix proposed");
    agent.enqueue(success(broken), success(broken));
    await expect(runCritic(deps(), scene(), { jobKey: "k2" })).rejects.toBeInstanceOf(CriticFailed);
  });

  test("a run that stops is a CriticFailed, never a pass", async () => {
    agent.enqueue({ outcome: "error_max_turns", output: null, costUsd: 0.1, turns: 3 });
    await expect(runCritic(deps(), scene())).rejects.toThrow(/the critic stopped: error_max_turns/);
  });
});

describe("scores and the verdict", () => {
  test("the plan's 1 to 10 is derived from W1's 0 to 2", () => {
    expect(derivedScores(criticAnswer())).toMatchObject({ total: 14, overall: 10 });
    const mixed = derivedScores(criticAnswer({ scores: { hook: 0, readability: 1 } }));
    expect(mixed.per.hook).toEqual({ score: 0, of10: 1 });
    expect(mixed.per.readability).toEqual({ score: 1, of10: 5.5 });
    expect(mixed.overall).toBe(Math.round((1 + (9 * 11) / 14) * 10) / 10);
  });
  test("rejects by default: any failed check or a dimension at 0 fails; a 1 alone passes", () => {
    expect(criticPasses(criticAnswer())).toBe(true);
    expect(criticPasses(criticAnswer({ scores: { framing: 1 } }))).toBe(true);
    expect(criticPasses(criticAnswer({ scores: { framing: 0 } }))).toBe(false);
    expect(criticPasses(criticAnswer({ failed: ["end_card_short"] }))).toBe(false);
  });
});

describe("fix ops: the closed list", () => {
  test("six ops, and anything else is rejected one by one, never applied", () => {
    expect(CRITIC_FIX_OPS).toEqual(["move_beat", "shorten_text", "caption_band", "framing", "swap_template", "drop_beat"]);
    const edl = edlFixture(words);
    const { compiled, rejected } = compileFixes(edl, words, kits["divine-union"]!, [
      { op: "set_segment", segment: "g1", set: { pad_in_ms: 0 } },
      { op: "drop_segment", segment: "g2" },
      { op: "framing", segment: null, mode: "center" },
    ]);
    expect(compiled.map((c) => c.op)).toEqual([{ op: "set_framing", segment: null, mode: "center" }]);
    expect(rejected.map((r) => r.why)).toEqual([expect.stringContaining("not one of the six fix ops"), expect.stringContaining("not one of the six fix ops")]);
  });
  test("the critic's answer keeps its good fixes when one is off the list", async () => {
    agent.enqueue(success(criticAnswer({ failed: ["text_over_mouth"], worst: [{ at_sec: 1.5, problem: "the card covers a mouth", fix: { op: "cut_segment" } }, { at_sec: 1.5, problem: "text low", fix: { op: "caption_band", band: "upper" } }] })));
    const v = await runCritic(deps(), scene());
    expect(v.pass).toBe(false);
    expect(v.answer.worst.length).toBe(2);
    const { compiled, rejected } = compileFixes(scene().edl, words, kits["divine-union"]!, v.answer.worst.map((w) => w.fix));
    expect(compiled.map((c) => c.fix.op)).toEqual(["caption_band"]);
    expect(rejected.length).toBe(1);
  });
});

describe("the lanes' rubrics", () => {
  test("each lane's critic.md names all seven dimensions and five checks", async () => {
    for (const lane of ["divine-union", "regen-civics", "rye"] as const) {
      const r = await readCriticRubric(config.docsDir, lane);
      expect(Object.keys(r.dimensions)).toEqual([...CRITIC_DIMENSIONS]);
      expect(Object.keys(r.checks)).toEqual([...CRITIC_CHECKS]);
    }
    expect(() => parseCriticRubric("## Rubric\n- hook: x\n## Checks\n")).toThrow(/missing readability/);
  });

  test("Divine Union: no dimension judges timing or the material, and the file says the critic never does", async () => {
    const r = await readCriticRubric(config.docsDir, "divine-union");
    for (const [name, what] of Object.entries(r.dimensions)) {
      expect(`${name} ${what}`, name).not.toMatch(/timing|pace|pacing|pause|joke|funny|laugh|comed|punchline|delivery/i);
    }
    expect(r.text).toMatch(/never judges timing, pauses, pace, the performance/);
    expect(CRITIC_DIMENSIONS.join(" ")).not.toMatch(/timing|pace|joke/);
    const { systemPrompt } = await buildCriticPrompt(deps(), scene());
    expect(systemPrompt).toContain("never judges timing");
  });

  test("kayfabe: nothing the critic writes that Rye reads names the genre, in Divine Union only", async () => {
    expect(scrubTell("The comedy reads well; the satire lands at 2 s.", "divine-union")).toBe("The piece reads well; the piece lands at 2 s.");
    expect(scrubTell("A parody card.", "regen-civics")).toBe("A parody card.");
    const told = criticAnswer({ scores: { hook: 1 }, note: "Good comedy timing, the satire is clear." });
    told.dimensions[0] = { ...told.dimensions[0]!, problem: "the comedic hook card is small", fix: "make the parody card bigger" };
    agent.enqueue(success(told));
    const v = await runCritic(deps(), scene());
    const seen = JSON.stringify(v.answer);
    expect(seen).not.toMatch(/comed|satir|parod/i);
  });
});

describe("lane walls", () => {
  const MARK = { "divine-union": "DU-CRITIC-LESSON keep cards ivory", "regen-civics": "RC-CRITIC-LESSON show the hands" } as const;
  test("a Regen Civics critic run sees no Divine Union rubric, lesson or reason, and the reverse", async () => {
    for (const lane of ["divine-union", "regen-civics"] as const) {
      await db.insert(lessons).values({ text: MARK[lane], lane, stage: "critic", scope: "general", source: "rye", helpful: 1, evidence: [] });
      await db.insert(feedbackEvents).values({ lane, stage: "critic", text: `${lane}-REASON`, kind: "taste", by: "rye", via: "telegram", createdAt: new Date() });
    }
    const du = await readFile(path.join(config.docsDir, "lanes", "divine-union", "critic.md"), "utf8");
    const rc = await readFile(path.join(config.docsDir, "lanes", "regen-civics", "critic.md"), "utf8");
    const textOf = async (lane: LaneId) => {
      const p = await buildCriticPrompt(deps(), scene(lane));
      return `${p.systemPrompt}\n${p.prompt}`;
    };
    const rcText = await textOf("regen-civics");
    expect(rcText).toContain(MARK["regen-civics"]);
    expect(rcText).toContain("regen-civics-REASON");
    for (const leak of [MARK["divine-union"], "divine-union-REASON", du.split("\n").find((l) => l.startsWith("- hook:"))!, "Ministry", "kayfabe"]) expect(rcText).not.toContain(leak);
    const duText = await textOf("divine-union");
    expect(duText).toContain(MARK["divine-union"]);
    for (const leak of [MARK["regen-civics"], "regen-civics-REASON", rc.split("\n").find((l) => l.startsWith("- hook:"))!]) expect(duText).not.toContain(leak);
  });
});

