import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { ApiRejected, SdkAgentRunner, runAgent, type AgentRequest } from "../../shared/agent.ts";
import { DailyBudgetExceeded } from "../../shared/budget.ts";
import type { Db } from "../../shared/db/client.ts";
import { agentRuns } from "../../shared/db/schema.ts";
import { createTestDb } from "../helpers/db.ts";
import { FakeAgent, success } from "../helpers/fake-agent.ts";

let db: Db;
let drop: () => Promise<void>;
beforeAll(async () => ({ db, drop } = await createTestDb()));
afterAll(() => drop());
beforeEach(async () => {
  await db.delete(agentRuns);
});

const REQ: AgentRequest = {
  purpose: "story_brain",
  lane: "divine-union",
  sourceId: "01J8X0000000000000000000AG",
  model: "test-model",
  systemPrompt: "system",
  prompt: "prompt",
  jsonSchema: { type: "object" },
  maxTurns: 12,
  maxBudgetUsd: 2,
};
const deps = (agent: FakeAgent, dailyBudgetUsd = 10) => ({ db, agent, dailyBudgetUsd, timeZone: "America/Los_Angeles" });

test("logs every run with its cost and outcome", async () => {
  const agent = new FakeAgent().enqueue(success({ ok: true }, 0.37, 4));
  const res = await runAgent(deps(agent), REQ);
  expect(res.output).toEqual({ ok: true });
  const [row] = await db.select().from(agentRuns);
  expect([row?.sourceId, row?.model, row?.turns, row?.costUsd, row?.outcome]).toEqual([REQ.sourceId, "test-model", 4, 0.37, "success"]);
});

test("a paid call's idempotency key travels with the request", async () => {
  const agent = new FakeAgent().enqueue(success({ ok: true }));
  await runAgent(deps(agent), { ...REQ, idempotencyKey: "story_brain:01J8X:0:claude-1" });
  expect(agent.requests[0]?.idempotencyKey).toBe("story_brain:01J8X:0:claude-1");
});

test("reserves the full cap while a run is in flight", async () => {
  let during: unknown[] = [];
  const agent = new FakeAgent().enqueue(async () => {
    during = (await db.select().from(agentRuns)).map((r) => [r.outcome, r.costUsd]);
    return success({}, 0.2, 1);
  });
  await runAgent(deps(agent), REQ);
  expect(during).toEqual([["running", 2]]);
});

test("a hung run times out and keeps its reserved cost", async () => {
  const agent = new FakeAgent().enqueue(
    (req) =>
      new Promise((resolve) => {
        req.signal?.addEventListener("abort", () => resolve({ outcome: "aborted", output: null, costUsd: 0, turns: 0 }));
      }),
  );
  const res = await runAgent({ ...deps(agent), timeoutMs: 50 }, REQ);
  expect(res.outcome).toBe("timed_out");
  const [row] = await db.select().from(agentRuns);
  expect([row?.outcome, row?.costUsd]).toEqual(["timed_out", 2]);
});

test("a run that throws keeps its reserved cost", async () => {
  const agent = new FakeAgent().enqueue(() => {
    throw new Error("CLI crashed");
  });
  await expect(runAgent(deps(agent), REQ)).rejects.toThrow("CLI crashed");
  const [row] = await db.select().from(agentRuns);
  expect([row?.outcome, row?.costUsd]).toEqual(["threw", 2]);
});

test("refuses a run without positive caps, even from untyped callers", async () => {
  await expect(runAgent(deps(new FakeAgent()), { ...REQ, maxBudgetUsd: 0 })).rejects.toThrow(/maxBudgetUsd/);
});

test("stops unattended runs once the day's spend reaches the ceiling", async () => {
  await db.insert(agentRuns).values({ purpose: "story_brain", model: "m", turns: 1, costUsd: 10, outcome: "success" });
  await expect(runAgent(deps(new FakeAgent(), 10), REQ)).rejects.toThrow(DailyBudgetExceeded);
});

test("budget caps are required by the type, so a missing cap fails the build", () => {
  const { maxBudgetUsd: _omitted, ...withoutBudget } = REQ;
  // @ts-expect-error maxBudgetUsd is required
  const bad: AgentRequest = withoutBudget;
  expect(bad.maxTurns).toBe(12);
});

type FakeMessage = Record<string, unknown>;
const queryReturning = (...messages: FakeMessage[]) =>
  (() =>
    (async function* () {
      for (const m of messages) yield m;
    })()) as unknown as ConstructorParameters<typeof SdkAgentRunner>[0];

test("maps the SDK's success result to structured output, cost, and turns", async () => {
  const runner = new SdkAgentRunner(
    queryReturning({ type: "system" }, { type: "result", subtype: "success", structured_output: { a: 1 }, total_cost_usd: 0.5, num_turns: 3 }),
  );
  expect(await runner.run(REQ)).toEqual({ outcome: "success", output: { a: 1 }, costUsd: 0.5, turns: 3 });
});

test("maps a budget stop to error_max_budget_usd", async () => {
  const runner = new SdkAgentRunner(
    queryReturning({ type: "result", subtype: "error_max_budget_usd", total_cost_usd: 2.01, num_turns: 9 }),
  );
  expect(await runner.run(REQ)).toEqual({ outcome: "error_max_budget_usd", output: null, costUsd: 2.01, turns: 9 });
});

test("passes the caps and turns every tool off", async () => {
  let seen: { options?: Record<string, unknown> } = {};
  const query = ((params: { options?: Record<string, unknown> }) => {
    seen = params;
    return (async function* () {
      yield { type: "result", subtype: "success", structured_output: {}, total_cost_usd: 0, num_turns: 1 };
    })();
  }) as unknown as ConstructorParameters<typeof SdkAgentRunner>[0];
  await new SdkAgentRunner(query).run(REQ);
  expect(seen.options).toMatchObject({
    maxTurns: 12,
    maxBudgetUsd: 2,
    tools: [],
    settingSources: [],
    persistSession: false,
    outputFormat: { type: "json_schema", schema: { type: "object" } },
  });
});

test("a bad key fails at the first retry notice instead of after ten retries, and logs no spend", async () => {
  const runner = new SdkAgentRunner(
    queryReturning(
      { type: "system", subtype: "api_retry", attempt: 1, max_retries: 10, retry_delay_ms: 500, error_status: 401, error: "authentication_failed" },
      { type: "result", subtype: "success", structured_output: {}, total_cost_usd: 0, num_turns: 1 },
    ),
  );
  await expect(runner.run(REQ)).rejects.toThrow(ApiRejected);
  await expect(runAgent({ db, agent: runner, dailyBudgetUsd: 10, timeZone: "America/Los_Angeles" }, REQ)).rejects.toThrow(
    "Anthropic API refused the run: authentication_failed (HTTP 401). Check ANTHROPIC_API_KEY and the model IDs.",
  );
  const [row] = await db.select().from(agentRuns);
  expect([row?.outcome, row?.costUsd]).toEqual(["rejected", 0]);
});

test("a rate-limit retry is left to the CLI", async () => {
  const runner = new SdkAgentRunner(
    queryReturning(
      { type: "system", subtype: "api_retry", attempt: 1, max_retries: 10, retry_delay_ms: 500, error_status: 429, error: "rate_limit" },
      { type: "result", subtype: "success", structured_output: { a: 1 }, total_cost_usd: 0.1, num_turns: 1 },
    ),
  );
  expect((await runner.run(REQ)).outcome).toBe("success");
});

test("an abort returns outcome aborted", async () => {
  const controller = new AbortController();
  controller.abort();
  expect((await new SdkAgentRunner(queryReturning()).run({ ...REQ, signal: controller.signal })).outcome).toBe("aborted");
});

test("only shared/agent.ts imports the Agent SDK", async () => {
  const root = path.resolve(import.meta.dirname, "../..");
  const importers: string[] = [];
  for (const dir of ["app", "shared", "stations", "scripts"]) {
    for (const entry of await readdir(path.join(root, dir), { recursive: true }).catch(() => [])) {
      const file = path.join(dir, entry);
      if (file.endsWith(".ts") && (await readFile(path.join(root, file), "utf8")).includes("claude-agent-sdk")) importers.push(file);
    }
  }
  expect(importers).toEqual([path.join("shared", "agent.ts")]);
});
