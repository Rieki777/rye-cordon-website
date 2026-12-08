import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { ApiRejected, SdkAgentRunner, runAgent, type AgentRequest } from "../../shared/agent.ts";
import { BudgetExceeded, DailyBudgetExceeded } from "../../shared/budget.ts";
import { DEFAULT_MONTHLY_BUDGETS } from "../../shared/config.ts";
import type { Db } from "../../shared/db/client.ts";
import { agentRuns, appState, spendLedger } from "../../shared/db/schema.ts";
import { reserve, setBudget, settle } from "../../shared/ledger.ts";
import { createTestDb } from "../helpers/db.ts";
import { FakeAgent, success } from "../helpers/fake-agent.ts";

let db: Db;
let drop: () => Promise<void>;
beforeAll(async () => ({ db, drop } = await createTestDb()));
afterAll(() => drop());
beforeEach(async () => {
  await db.delete(agentRuns);
  await db.delete(spendLedger);
  await db.delete(appState);
});

/** The ledger's rows, oldest first: kind, amount, key. */
const ledger = async () =>
  (await db.select().from(spendLedger).orderBy(spendLedger.id)).map((r) => [r.kind, r.amountUsd, r.idempotencyKey]);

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
const deps = (agent: FakeAgent, dailyBudgetUsd = 10) => ({
  db,
  agent,
  dailyBudgetUsd,
  timeZone: "America/Los_Angeles",
  budgets: DEFAULT_MONTHLY_BUDGETS,
});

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

/** Claude spend settled earlier today, as the ledger has it. */
async function spentToday(usd: number): Promise<void> {
  const r = await reserve({ db, timeZone: "America/Los_Angeles", budgets: DEFAULT_MONTHLY_BUDGETS }, { lane: "divine-union", provider: "anthropic", estimateUsd: usd, key: "earlier" });
  await settle(db, r.key, usd);
}

test("stops unattended runs once the day's spend reaches the ceiling", async () => {
  await spentToday(10);
  await expect(runAgent(deps(new FakeAgent(), 10), REQ)).rejects.toThrow(DailyBudgetExceeded);
});

test("stops a run whose own cap would take the day past the ceiling", async () => {
  await spentToday(8.5);
  await expect(runAgent(deps(new FakeAgent(), 10), REQ)).rejects.toThrow("Daily Claude budget reached: $8.50 of $10.00 spent, and the next run needs up to $2.00.");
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
  await expect(
    runAgent({ db, agent: runner, dailyBudgetUsd: 10, timeZone: "America/Los_Angeles", budgets: DEFAULT_MONTHLY_BUDGETS }, REQ),
  ).rejects.toThrow("Anthropic API refused the run: authentication_failed (HTTP 401). Check ANTHROPIC_API_KEY and the model IDs.");
  const [row] = await db.select().from(agentRuns);
  expect([row?.outcome, row?.costUsd]).toEqual(["rejected", 0]);
  // The ledger gives the reservation back.
  expect((await ledger()).map(([kind, amount]) => [kind, amount])).toEqual([
    ["reserve", 2],
    ["release", 2],
  ]);
});

test("every run reserves its cap in the ledger, then settles at the reported cost", async () => {
  let during: unknown[] = [];
  const agent = new FakeAgent().enqueue(async () => {
    during = await ledger();
    return success({}, 0.37, 3);
  });
  await runAgent(deps(agent), { ...REQ, idempotencyKey: "story_brain:01J8X:0:claude-1" });
  expect(during).toEqual([["reserve", 2, "story_brain:01J8X:0:claude-1"]]);
  expect(await ledger()).toEqual([
    ["reserve", 2, "story_brain:01J8X:0:claude-1"],
    ["actual", 0.37, "story_brain:01J8X:0:claude-1"],
  ]);
  const [run] = await db.select().from(agentRuns);
  const rows = await db.select().from(spendLedger).orderBy(spendLedger.id);
  expect(rows.map((r) => [r.laneId, r.provider, r.subject, r.note])).toEqual([
    ["divine-union", "anthropic", REQ.sourceId, "story brain"],
    ["divine-union", "anthropic", REQ.sourceId, "story brain"],
  ]);
  expect(rows[1]?.agentRunId).toBe(run?.id);
});

test("a run with no key gets one of its own; a run outside every lane is booked under the reserve", async () => {
  await runAgent(deps(new FakeAgent().enqueue(success({}, 0.01, 1))), { ...REQ, purpose: "check", lane: null, sourceId: null });
  const rows = await db.select().from(spendLedger);
  expect(rows.map((r) => [r.kind, r.laneId, r.note])).toEqual([
    ["reserve", "reserve", "check"],
    ["actual", "reserve", "check"],
  ]);
  expect(rows[0]?.idempotencyKey).toMatch(/^agent:[0-9A-Z]{26}$/);
});

test("runs that never report a cost keep their whole cap in the ledger", async () => {
  const hung = new FakeAgent().enqueue(
    (req) =>
      new Promise((resolve) => {
        req.signal?.addEventListener("abort", () => resolve({ outcome: "aborted", output: null, costUsd: 0, turns: 0 }));
      }),
  );
  await runAgent({ ...deps(hung), timeoutMs: 50 }, { ...REQ, idempotencyKey: "hung" });
  const crashed = new FakeAgent().enqueue(() => {
    throw new Error("CLI crashed");
  });
  await expect(runAgent(deps(crashed), { ...REQ, idempotencyKey: "crashed" })).rejects.toThrow("CLI crashed");
  expect((await ledger()).filter(([kind]) => kind === "actual")).toEqual([
    ["actual", 2, "hung"],
    ["actual", 2, "crashed"],
  ]);
});

test("a retry that finds its reservation still open keeps the stale one at its cap and runs as a new attempt", async () => {
  // The first attempt reserved, then its worker died mid-run.
  await reserve({ db, timeZone: "America/Los_Angeles", budgets: DEFAULT_MONTHLY_BUDGETS }, {
    lane: "divine-union",
    provider: "anthropic",
    estimateUsd: 2,
    key: "story_brain:u:0:claude-1",
  });
  await runAgent(deps(new FakeAgent().enqueue(success({}, 0.5, 2))), { ...REQ, idempotencyKey: "story_brain:u:0:claude-1" });
  expect(await ledger()).toEqual([
    ["reserve", 2, "story_brain:u:0:claude-1"],
    ["actual", 2, "story_brain:u:0:claude-1"],
    ["reserve", 2, "story_brain:u:0:claude-1#2"],
    ["actual", 0.5, "story_brain:u:0:claude-1#2"],
  ]);
});

test("a ledger that fails after the run never loses the result or hides the run's own error", async () => {
  // The database goes away while the run is in flight: every write after it fails.
  let down = false;
  const flaky = new Proxy(db, {
    get(target, prop, receiver) {
      if (down && (prop === "update" || prop === "transaction" || prop === "insert")) {
        return () => {
          throw new Error("MySQL went away");
        };
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  const logged: string[] = [];
  const log = vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => void logged.push(String(args[0])));
  try {
    const paid = new FakeAgent().enqueue(() => {
      down = true;
      return success({ brief: true }, 0.3, 2);
    });
    const res = await runAgent({ ...deps(paid), db: flaky }, REQ);
    expect(res.output).toEqual({ brief: true });
    down = false;
    const crashed = new FakeAgent().enqueue(() => {
      down = true;
      throw new Error("CLI crashed");
    });
    await expect(runAgent({ ...deps(crashed), db: flaky }, REQ)).rejects.toThrow("CLI crashed");
    // Each run tried both of its records (agent_runs and the ledger) and logged each failure.
    expect(logged.filter((l) => l.startsWith("Couldn't record a paid call"))).toHaveLength(4);
  } finally {
    log.mockRestore();
  }
});

test("the monthly cap stops a run before it starts, and nothing is logged", async () => {
  await setBudget({ db, budgets: DEFAULT_MONTHLY_BUDGETS }, "cap", 1);
  const agent = new FakeAgent();
  const err = await runAgent(deps(agent), REQ).catch((e: unknown) => e);
  expect(err).toBeInstanceOf(BudgetExceeded);
  expect(err).not.toBeInstanceOf(DailyBudgetExceeded);
  expect(agent.requests).toHaveLength(0);
  expect(await db.select().from(agentRuns)).toHaveLength(0);
  expect(await ledger()).toEqual([]);
});

test("the daily ceiling stops a run before anything of its own goes in the ledger", async () => {
  await spentToday(10);
  const before = await ledger();
  await expect(runAgent(deps(new FakeAgent(), 10), { ...REQ, idempotencyKey: "k" })).rejects.toThrow(DailyBudgetExceeded);
  expect(await ledger()).toEqual(before);
  expect(await db.select().from(agentRuns)).toHaveLength(0);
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

// ---- M1 1.2: images and the order purposes ------------------------------------

const capture = () => {
  const seen: { prompt?: unknown } = {};
  const query = ((params: { prompt?: unknown }) => {
    seen.prompt = params.prompt;
    return (async function* () {
      yield { type: "result", subtype: "success", structured_output: {}, total_cost_usd: 0, num_turns: 1 };
    })();
  }) as unknown as ConstructorParameters<typeof SdkAgentRunner>[0];
  return { seen, query };
};

test("a run with images reads them from R2 and the runner sends them before the text", async () => {
  const blobs = { get: async (key: string) => Buffer.from(`bytes of ${key}`) };
  const agent = new FakeAgent().enqueue(success({}));
  await runAgent({ ...deps(agent), blobs }, { ...REQ, purpose: "order_plan", images: [{ r2Key: "signals/s1/contact.jpg", mediaType: "image/jpeg" }] });
  expect(agent.requests[0]?.imageData).toEqual([{ mediaType: "image/jpeg", data: Buffer.from("bytes of signals/s1/contact.jpg").toString("base64") }]);
  const [run] = await db.select().from(agentRuns);
  expect(run?.purpose).toBe("order_plan");
  expect((await db.select().from(spendLedger))[0]?.note).toBe("order planner");

  const { seen, query } = capture();
  await new SdkAgentRunner(query).run({ ...REQ, imageData: [{ mediaType: "image/png", data: "QUJD" }] });
  const messages: unknown[] = [];
  for await (const m of seen.prompt as AsyncIterable<unknown>) messages.push(m);
  expect(messages).toEqual([
    {
      type: "user",
      parent_tool_use_id: null,
      message: {
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: "image/png", data: "QUJD" } },
          { type: "text", text: "prompt" },
        ],
      },
    },
  ]);
});

test("more than 8 images, or images with no blob store, fail before anything is reserved", async () => {
  const blobs = { get: async () => Buffer.from("x") };
  const images = Array.from({ length: 9 }, (_, i) => ({ r2Key: `k${i}`, mediaType: "image/png" as const }));
  await expect(runAgent({ ...deps(new FakeAgent()), blobs }, { ...REQ, images })).rejects.toThrow("9 images, at most 8 a run");
  await expect(runAgent(deps(new FakeAgent()), { ...REQ, images: images.slice(0, 1) })).rejects.toThrow("needs deps.blobs");
  expect(await ledger()).toEqual([]);
  expect(await db.select().from(agentRuns)).toEqual([]);
});

test("a run without images sends the prompt as plain text", async () => {
  const { seen, query } = capture();
  await new SdkAgentRunner(query).run(REQ);
  expect(seen.prompt).toBe("prompt");
});
