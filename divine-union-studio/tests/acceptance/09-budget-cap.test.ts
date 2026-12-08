// PLAN.md acceptance test 9: a story-brain run is stopped mid-flight. The
// budget cap ends it under $2 and Telegram gets a failure notice with the
// source_id. /kill also stops a run that is in flight.
import { afterEach, beforeEach, expect, test } from "vitest";
import { agentRuns, briefs } from "../../shared/db/schema.ts";
import { getUpload } from "../../shared/repo.ts";
import { STORY_BRAIN_CAPS } from "../../stations/03-story-brain/station.ts";
import { command, video } from "../helpers/events.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

let t: TestApp;
beforeEach(async () => {
  t = await makeTestApp();
});
afterEach(() => t.cleanup());

test("the budget cap stops a runaway run, and Rye hears about it with the source_id", async () => {
  t.agent.enqueue((req) => ({ outcome: "error_max_budget_usd", output: null, costUsd: req.maxBudgetUsd, turns: 9 }));

  await t.app.handle(video());
  await t.app.drain();

  const req = t.agent.requests[0];
  expect(req?.maxBudgetUsd).toBe(2);
  expect(req?.maxTurns).toBe(12);
  expect(STORY_BRAIN_CAPS).toEqual({ maxTurns: 12, maxBudgetUsd: 2 });
  const sourceId = req?.sourceId ?? "";
  const up = await getUpload(t.db, sourceId);
  expect(up.status).toBe("failed");
  expect(up.failedStage).toBe("story_brain");
  expect(await t.db.select().from(briefs)).toHaveLength(0);
  const notice = t.messenger.find(/^Failed: #1 at story brain/);
  expect(notice?.text).toContain(sourceId);
  expect(notice?.text).toContain("error_max_budget_usd");
  const [run] = await t.db.select().from(agentRuns);
  expect(run?.outcome).toBe("error_max_budget_usd");
  expect(run?.costUsd).toBeLessThanOrEqual(2);
});

test("/kill stops a run in flight and stays quiet about it", async () => {
  let started!: () => void;
  const running = new Promise<void>((resolve) => {
    started = resolve;
  });
  t.agent.enqueue(
    (req) =>
      new Promise((resolve) => {
        started();
        req.signal?.addEventListener("abort", () => resolve({ outcome: "aborted", output: null, costUsd: 0.12, turns: 1 }));
      }),
  );
  await t.app.handle(video());

  const draining = t.app.drain();
  await running;
  await t.app.handle(command("kill", "1"));
  await draining;

  const sourceId = t.agent.requests[0]?.sourceId ?? "";
  expect((await getUpload(t.db, sourceId)).status).toBe("killed");
  expect(t.messenger.texts()).toContain("Killed #1.");
  expect(t.messenger.find(/^Failed:/)).toBeUndefined();
  const [run] = await t.db.select().from(agentRuns);
  expect(run?.outcome).toBe("aborted");
  // An aborted run reports no cost, so it keeps the cap it reserved.
  expect(run?.costUsd).toBe(2);
});
