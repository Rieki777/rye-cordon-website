import type { AgentRequest, AgentResult, AgentRunner } from "../../shared/agent.ts";

type Scripted = AgentResult | ((req: AgentRequest) => Promise<AgentResult> | AgentResult);

export class FakeAgent implements AgentRunner {
  readonly requests: AgentRequest[] = [];
  private readonly script: Scripted[] = [];

  /** Queues the next response. Each run() takes one. */
  enqueue(...responses: Scripted[]): this {
    this.script.push(...responses);
    return this;
  }

  async run(req: AgentRequest): Promise<AgentResult> {
    this.requests.push(req);
    const next = this.script.shift();
    if (!next) throw new Error("FakeAgent: no scripted response left");
    return typeof next === "function" ? next(req) : structuredClone(next);
  }
}

export const success = (output: unknown, costUsd = 0.4, turns = 2): AgentResult => ({
  outcome: "success",
  output,
  costUsd,
  turns,
});
