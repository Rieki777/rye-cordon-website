// The lessons stage in the worker: it runs when reviews are waiting, tells
// Rye only when something changed, and fails loudly without retrying hard.
import { setTimeout as sleep } from "node:timers/promises";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { lessons } from "../../shared/db/schema.ts";
import { reserve, settle } from "../../shared/ledger.ts";
import { command } from "../helpers/events.ts";
import { success } from "../helpers/fake-agent.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { seedFeedback } from "../helpers/seed.ts";

let t: TestApp;
beforeEach(async () => {
  t = await makeTestApp();
});
afterEach(() => t.cleanup());

/** Saved reviews, waiting for a lessons run. */
async function reviews(count: number): Promise<number[]> {
  const ids: number[] = [];
  for (let i = 0; i < count; i++) ids.push(await seedFeedback(t.db));
  return ids;
}

const addLesson = (reviewIds: number[]) =>
  success({ ops: [{ op: "add", text: "Keep the stare after a price.", scope: "edit", review_ids: reviewIds }], summary: "New: keep the stare after a price." });

test("five reviews start a run; Rye hears what changed, and the next pass has nothing to do", async () => {
  const ids = await reviews(5);
  t.agent.enqueue(addLesson(ids));

  await t.app.drain();

  expect(t.agent.requests.map((r) => r.purpose)).toEqual(["lessons"]);
  expect(t.messenger.texts()).toEqual(["Learned from 5 reviews: New: keep the stare after a price.\n/lessons shows them all."]);
  await t.app.drain();
  expect(t.agent.requests).toHaveLength(1);
});

test("fewer than five fresh reviews wait", async () => {
  await reviews(4);
  await t.app.drain();
  expect(t.agent.requests).toEqual([]);
  expect(t.messenger.texts()).toEqual([]);
});

test("a run that changes nothing says nothing", async () => {
  await reviews(5);
  t.agent.enqueue(success({ ops: [], summary: "" }));
  await t.app.drain();
  expect(t.agent.requests).toHaveLength(1);
  expect(t.messenger.texts()).toEqual([]);
});

test("/lessons refresh runs now, even on one review", async () => {
  const ids = await reviews(1);
  t.agent.enqueue(addLesson(ids));

  await t.app.handle(command("lessons", "refresh"));
  expect(t.messenger.texts()).toEqual(["Reading your reviews now."]);
  await t.app.drain();

  expect(t.messenger.texts().at(-1)).toBe("Learned from 1 review: New: keep the stare after a price.\n/lessons shows them all.");
  expect(await t.db.select().from(lessons)).toHaveLength(1);
});

test("/lessons refresh with nothing new says so", async () => {
  await t.app.handle(command("lessons", "refresh"));
  await t.app.drain();
  expect(t.messenger.texts()).toEqual(["Reading your reviews now.", "Nothing new to learn."]);
  expect(t.agent.requests).toEqual([]);
});

test("a failed run tells Rye once and waits; /lessons refresh tries again at once", async () => {
  const ids = await reviews(5);
  t.agent.enqueue({ outcome: "error_max_budget_usd", output: null, costUsd: 0.5, turns: 3 });

  await t.app.drain();
  await t.app.drain();

  expect(t.agent.requests).toHaveLength(1);
  expect(t.messenger.texts()).toEqual([
    "Lessons run failed: error_max_budget_usd after $0.50 and 3 turns. It tries again in 6 hours, or now with /lessons refresh.",
  ]);

  t.agent.enqueue(addLesson(ids));
  await t.app.handle(command("lessons", "refresh"));
  await t.app.drain();
  expect(t.messenger.texts().at(-1)).toBe("Learned from 5 reviews: New: keep the stare after a price.\n/lessons shows them all.");
});

test("the daily budget stops a run before it starts, with the usual one alert a day", async () => {
  const earlier = await reserve({ db: t.db, timeZone: t.config.timezone, budgets: t.config.budgets }, { lane: "divine-union", provider: "anthropic", estimateUsd: 10, key: "earlier" });
  await settle(t.db, earlier.key, 10);
  await reviews(5);

  await t.app.drain();

  expect(t.agent.requests).toEqual([]);
  expect(t.messenger.texts()).toEqual([expect.stringMatching(/^Daily Claude budget reached: \$10\.00 of \$10\.00 spent, and the next run needs up to \$\d+\.\d\d\. Unattended runs wait until midnight\.$/)]);
});

test("the live loop looks for reviews once a minute, and at once after /lessons refresh", async () => {
  const first = await reviews(5);
  t.agent.enqueue(addLesson(first));
  t.app.start(5);
  try {
    await vi.waitFor(() => expect(t.messenger.texts()).toHaveLength(1));
    const second = await reviews(5);
    t.agent.enqueue(addLesson(second));
    await sleep(200);
    expect(t.agent.requests).toHaveLength(1);

    await t.app.handle(command("lessons", "refresh"));
    await vi.waitFor(() => expect(t.agent.requests).toHaveLength(2));
  } finally {
    await t.app.stop(5000);
  }
});

test("each lane gets its own run on its own reviews, and Rye hears which lane learned", async () => {
  const du = await reviews(5);
  const civics: number[] = [];
  for (let i = 0; i < 5; i++) civics.push(await seedFeedback(t.db, { lane: "regen-civics" }));
  t.agent.enqueue(addLesson(du), addLesson(civics));

  await t.app.drain();

  expect(t.agent.requests.map((r) => [r.purpose, r.lane])).toEqual([
    ["lessons", "divine-union"],
    ["lessons", "regen-civics"],
  ]);
  expect(t.messenger.texts()).toEqual([
    "Learned from 5 reviews: New: keep the stare after a price.\n/lessons shows them all.",
    "Learned from 5 Regen Civics reviews: New: keep the stare after a price.\n/lessons civics shows them all.",
  ]);
  expect((await t.db.select().from(lessons)).map((l) => [l.lane, l.stage]).sort()).toEqual([
    ["divine-union", "edit"],
    ["regen-civics", "edit"],
  ]);
});

test("/lessons refresh regen-civics runs only Regen Civics", async () => {
  await reviews(1);
  const civics = [await seedFeedback(t.db, { lane: "regen-civics" })];
  t.agent.enqueue(addLesson(civics));
  await t.app.handle(command("lessons", "refresh regen-civics"));
  await t.app.drain();
  expect(t.agent.requests.map((r) => r.lane)).toEqual(["regen-civics"]);
});
