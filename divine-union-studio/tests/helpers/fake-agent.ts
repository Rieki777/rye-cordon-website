import type { AgentRequest, AgentResult, AgentRunner } from "../../shared/agent.ts";

type Scripted = AgentResult | ((req: AgentRequest) => Promise<AgentResult> | AgentResult);

export class FakeAgent implements AgentRunner {
  readonly requests: AgentRequest[] = [];
  private readonly script: Scripted[] = [];
  private fallback: ((req: AgentRequest) => AgentResult | null) | null = null;

  /** Queues the next response. Each run() takes one. */
  enqueue(...responses: Scripted[]): this {
    this.script.push(...responses);
    return this;
  }

  /**
   * M1 1.4: answers any run the script has nothing queued for, when it returns
   * a result (tests/helpers/fake-studio.ts answers the miner and the Director).
   * A null still throws, as an empty script always has.
   */
  otherwise(fn: (req: AgentRequest) => AgentResult | null): this {
    this.fallback = fn;
    return this;
  }

  async run(req: AgentRequest): Promise<AgentResult> {
    this.requests.push(req);
    const next = this.script.shift();
    if (!next) {
      const res = this.fallback?.(req) ?? null;
      if (res) return res;
      throw new Error("FakeAgent: no scripted response left");
    }
    return typeof next === "function" ? next(req) : structuredClone(next);
  }
}

export const success = (output: unknown, costUsd = 0.4, turns = 2): AgentResult => ({
  outcome: "success",
  output,
  costUsd,
  turns,
});
