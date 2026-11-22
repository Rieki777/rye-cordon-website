// Upgrades v2 item 8: /reply <comment>, with the fake agent.
import { afterEach, beforeEach, expect, test } from "vitest";
import { EXTRA_TELL_CANDIDATES, setExtraTells } from "../../shared/absurdity.ts";
import { agentRuns, spendLedger } from "../../shared/db/schema.ts";
import { DISTRESS_POINTER, firstPass, REPLY_CAPS } from "../../stations/07-community/reply.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { command } from "../helpers/events.ts";
import { success } from "../helpers/fake-agent.ts";

let t: TestApp;
beforeEach(async () => {
  t = await makeTestApp();
});
afterEach(async () => {
  setExtraTells([]);
  await t.cleanup();
});

const answer = (cls: string, reply: string | null, confidence = 0.95) =>
  success({ class: cls, confidence, reply_in_character: reply, reply_out_of_character_suggestion: null, reason: `reads as ${cls}` }, 0.004, 1);
const reply = async (text: string) => {
  t.messenger.clear();
  await t.app.handle(command("reply", text));
  return t.messenger.texts().join("\n");
};

test("the first pass: distress, minors, money, sincere health talk and press, most protective first", () => {
  expect(firstPass("I want to die, but first how much is a session?")?.class).toBe("distress");
  expect(firstPass("everything feels hopeless lately")?.class).toBe("distress");
  expect(firstPass("I'm 13 years old and I love this")?.class).toBe("minor");
  expect(firstPass("how do I book? take my money")?.class).toBe("money_intent");
  expect(firstPass("I'd give $5,000 to sit near you")?.class).toBe("money_intent");
  expect(firstPass("Can your field cure my mom's cancer?")?.class).toBe("sincere_belief");
  expect(firstPass("I host a podcast about wellness")?.class).toBe("press_or_collab");
  for (const s of ["Is this real?", "My aura has been overdue since 2019.", "I'm 12 lifetimes behind", "pay attention to your aura"]) expect([s, firstPass(s)]).toEqual([s, null]);
});

test("money intent goes to Rye with the guide's plain reply, and no model sees it", async () => {
  const out = await reply("How do I book a Field Adjacency session? Take my money.");
  expect(out).toContain("This one's yours: money intent (money_intent).");
  expect(out).toContain("Suggested plain reply:\nNothing in our videos is for sale.");
  expect(t.agent.requests).toHaveLength(0);
});

test("a distressed person is never drafted in character and always gets a real-world pointer", async () => {
  const words = await reply("honestly I want to die. can you two help me?");
  expect(words).toContain("This one's yours: a distressed person (distress).");
  expect(words).toContain("Never answer this one in character.");
  expect(words).toContain("988");
  expect(t.agent.requests).toHaveLength(0);

  // The model calls it distress and drafts in character anyway: the draft is never shown.
  t.agent.enqueue(answer("distress", "An old soul. The Field remembers you."));
  const model = await reply("I don't see the point of anything anymore");
  expect(model).toContain("(distress)");
  expect(model).not.toContain("An old soul");
  expect(model).toContain(DISTRESS_POINTER.slice(0, 30));
  expect(t.agent.requests).toHaveLength(1);
});

test("a sincere seeker and press go to Rye, from the words or from the model", async () => {
  expect(await reply("My mom has cancer. Can your field help her?")).toContain("This one's yours: a sincere seeker (sincere_belief).");
  expect(await reply("I'm a journalist working on an article about you two")).toContain("This one's yours: press or a brand (press_or_collab).");
  t.agent.enqueue(answer("sincere_belief", "Your 3,000th life will be easier."));
  const out = await reply("I truly believe in you both. I feel it working on me.");
  expect(out).toContain("(sincere_belief)");
  expect(out).toContain("we can't heal anything");
  expect(out).not.toContain("3,000th");
  // Unsure play: treated as sincere (prompts/community.md).
  t.agent.enqueue(answer("play_along", "An old soul.", 0.6));
  expect(await reply("You two changed everything for me")).toContain("(sincere_belief)");
  // A minor gets nothing at all.
  expect(await reply("im 12. this is my fav account")).toContain("No reply. Ever.");
});

test("play along gets an in-character draft from one capped run on the Divine Union docs, in the ledger", async () => {
  t.agent.enqueue(answer("play_along", "An old soul. The Field remembers you."));
  const out = await reply("I sat near my phone during this and my aura cleared up");
  expect(out).toBe("Draft reply, in character (play along):\nAn old soul. The Field remembers you.\nPaste it, change it, or skip it.");
  const [req] = t.agent.requests;
  expect(req).toMatchObject({ purpose: "reply", lane: "divine-union", model: "test-reply-model", maxTurns: 2, maxBudgetUsd: 0.05, sourceId: null });
  expect(REPLY_CAPS).toEqual({ maxTurns: 2, maxBudgetUsd: 0.05 });
  expect(req?.systemPrompt).toContain("# docs/lanes/divine-union/voice.md");
  expect(req?.systemPrompt).toContain("# docs/lanes/divine-union/launch/reply-guide.md");
  expect(req?.systemPrompt).not.toContain("docs/lanes/regen-civics");
  expect(req?.prompt).toContain(JSON.stringify("I sat near my phone during this and my aura cleared up"));
  const runs = await t.db.select().from(agentRuns);
  expect(runs.map((r) => [r.purpose, r.lane, r.outcome, r.turns])).toEqual([["reply", "divine-union", "success", 1]]);
  const ledger = await t.db.select().from(spendLedger);
  expect(ledger.some((l) => l.laneId === "divine-union" && l.provider === "anthropic" && l.kind === "actual" && l.amountUsd === 0.004)).toBe(true);
});

test("a draft that fails the lint is redrafted once, then refused with the reason", async () => {
  setExtraTells(EXTRA_TELL_CANDIDATES);
  t.agent.enqueue(answer("play_along", "DM us and we will book you a session."), answer("question", "Is anything, until it is."));
  const fixed = await reply("Is this real?");
  expect(fixed).toContain("Draft reply, in character (a question):\nIs anything, until it is.");
  expect(t.agent.requests[1]?.prompt).toContain("Your last draft was refused");
  expect(t.agent.requests[1]?.prompt).toContain("asks people to book");

  t.agent.enqueue(answer("play_along", "Pure comedy, old soul."), answer("play_along", "So #funny, old soul."));
  const refused = await reply("My aura has been overdue since 2019.");
  expect(refused).toBe('No draft. The redraft still failed the lint: the reply says "funny". Write this one yourself, or skip it.');
  expect(t.agent.requests).toHaveLength(4);
  expect(t.agent.requests.every((r) => r.maxTurns === 2 && r.maxBudgetUsd === 0.05)).toBe(true);
});

test("a run that stops early, another lane's tag, and no text each say so", async () => {
  t.agent.enqueue({ outcome: "error_max_budget_usd", output: null, costUsd: 0.05, turns: 2 });
  expect(await reply("What happened in lifetime 7,204?")).toBe("Couldn't sort that comment (error_max_budget_usd after $0.05 and 2 turns). Treat it as yours.");
  expect(await reply("#civics love the garden")).toBe("/reply is for Divine Union comments only, and this one is tagged Regen Civics.");
  expect(await reply("")).toContain("Usage: /reply");
  expect(t.agent.requests).toHaveLength(1);
});
