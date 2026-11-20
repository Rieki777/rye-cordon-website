// The only file that imports the Claude Agent SDK. Every unattended Claude
// run goes through runAgent(), which requires budget caps, enforces the
// daily ceiling, reserves its cap in the spend ledger, times out hung runs,
// and logs every run.
import { eq } from "drizzle-orm";
import { ulid } from "ulid";
import type { BlobStore } from "./blob.ts";
import { assertDailyBudget, spentTodayUsd, startOfLocalDay } from "./budget.ts";
import type { MonthlyBudgets } from "./config.ts";
import type { Db } from "./db/client.ts";
import { agentRuns } from "./db/schema.ts";
import type { LaneId } from "./lanes.ts";
import { TRIAL_HEADROOM, TrialHeadroom, recordSafely, release as releaseSpend, reserve, settle as settleSpend, type TrialTag } from "./ledger.ts";

export type AgentOutcome =
  | "success"
  | "error_max_turns"
  | "error_max_budget_usd"
  | "error_during_execution"
  | "error_max_structured_output_retries"
  | "aborted"
  | "timed_out";

/** M1 1.2: an image an agent run looks at, read from R2 by runAgent. At most MAX_AGENT_IMAGES a run. */
export type AgentImage = { r2Key: string; mediaType: "image/jpeg" | "image/png" };
/** At most this many images a run (M1 plan 2.3); each is made at most 1568 px on the long edge by whoever writes it. */
export const MAX_AGENT_IMAGES = 8;

export type AgentRequest = {
  /**
   * "lessons" folds Rye's reviews into the lessons. "sort" files Rye's notes as taste, process or bug. "check" is /check's tiny test calls.
   * M1 1.2: "order_route" splits an order's asks across lanes (no bible), "order_plan" plans one lane's pieces, "order_replan" applies Rye's Edit note.
   * M1 1.4: "mine_chunk" finds candidates in one chunk, "mine_judge" scores a shuffled batch blind, "mine_select" fills the pieces (and runs the blind stranger test), "direct" writes a piece's EDL, "direct_revise" turns a Redo note or critic fixes into EDL ops.
   * M1 1.8: "critic" looks at a master's contact sheet and hook sheet and scores it on the lane's rubric.
   */
  purpose:
    | "story_brain"
    | "redo"
    | "lessons"
    | "sort"
    | "check"
    | "order_route"
    | "order_plan"
    | "order_replan"
    | "mine_chunk"
    | "mine_judge"
    | "mine_select"
    | "direct"
    | "direct_revise"
    | "critic"
    // M1 1.6b: package. "package" writes a piece's titles, captions, hashtags, first comments and alt text per platform.
    | "package";
  /** M1 1.2: images sent with the prompt, fetched from R2 by runAgent. */
  images?: readonly AgentImage[];
  /** Filled by runAgent from images: what the runner sends. Callers never set it. */
  imageData?: readonly { mediaType: AgentImage["mediaType"]; data: string }[];
  sourceId: string | null;
  /** The one lane whose docs and lessons this run read. Null only for a run outside every lane (/check). */
  lane: LaneId | null;
  model: string;
  systemPrompt: string;
  prompt: string;
  jsonSchema: Record<string, unknown>;
  /** Required on every call. There is no default. */
  maxTurns: number;
  /** Required on every call. There is no default. */
  maxBudgetUsd: number;
  signal?: AbortSignal;
  /**
   * The same on every retry of the job that makes this call (paidCallKey in
   * shared/jobs.ts), so the ledger can tell a retry from a new spend.
   * Without one, the run is reserved under a fresh key of its own.
   */
  idempotencyKey?: string;
  /** A shadow trial's candidate run (WP 0.8): its ledger rows carry the trial, under the trial's cap. */
  trial?: TrialTag | null;
};

export type AgentResult = { outcome: AgentOutcome; output: unknown; costUsd: number; turns: number };

export interface AgentRunner {
  run(req: AgentRequest): Promise<AgentResult>;
}

type QueryFn = typeof import("@anthropic-ai/claude-agent-sdk").query;

const ABORTED: AgentResult = { outcome: "aborted", output: null, costUsd: 0, turns: 0 };

// The CLI retries every API error up to 10 times, for minutes. Retrying
// can't fix these, so the first one ends the run.
const FATAL_API_ERRORS = new Set([
  "authentication_failed",
  "oauth_org_not_allowed",
  "account_on_hold",
  "verification_required",
  "billing_error",
  "invalid_request",
  "model_not_found",
  "cloud_credential_error",
]);

/** The API refused the request before any tokens were spent. */
export class ApiRejected extends Error {}

type UserMessage = import("@anthropic-ai/claude-agent-sdk").SDKUserMessage;

/** M1 1.2: the prompt as one user message with its images first, then the text. */
async function* withImages(prompt: string, images: NonNullable<AgentRequest["imageData"]>): AsyncGenerator<UserMessage> {
  yield {
    type: "user",
    parent_tool_use_id: null,
    message: {
      role: "user",
      content: [
        ...images.map((img) => ({ type: "image" as const, source: { type: "base64" as const, media_type: img.mediaType, data: img.data } })),
        { type: "text" as const, text: prompt },
      ],
    },
  };
}

export class SdkAgentRunner implements AgentRunner {
  private readonly queryFn: QueryFn | undefined;

  /** Tests pass a fake query function; production loads the SDK lazily. */
  constructor(queryFn?: QueryFn) {
    this.queryFn = queryFn;
  }

  async run(req: AgentRequest): Promise<AgentResult> {
    if (req.signal?.aborted) return ABORTED;
    const query = this.queryFn ?? (await import("@anthropic-ai/claude-agent-sdk")).query;
    const abortController = new AbortController();
    const onAbort = () => abortController.abort();
    req.signal?.addEventListener("abort", onAbort, { once: true });
    try {
      const run = query({
        prompt: req.imageData?.length ? withImages(req.prompt, req.imageData) : req.prompt,
        options: {
          model: req.model,
          systemPrompt: req.systemPrompt,
          maxTurns: req.maxTurns,
          maxBudgetUsd: req.maxBudgetUsd,
          outputFormat: { type: "json_schema", schema: req.jsonSchema },
          tools: [],
          settingSources: [],
          persistSession: false,
          abortController,
        },
      });
      for await (const msg of run) {
        if (msg.type === "system" && msg.subtype === "api_retry" && FATAL_API_ERRORS.has(msg.error)) {
          abortController.abort();
          throw new ApiRejected(`Anthropic API refused the run: ${msg.error} (HTTP ${msg.error_status}). Check ANTHROPIC_API_KEY and the model IDs.`);
        }
        if (msg.type !== "result") continue;
        if (msg.subtype === "success") {
          return { outcome: "success", output: msg.structured_output ?? null, costUsd: msg.total_cost_usd, turns: msg.num_turns };
        }
        return { outcome: msg.subtype, output: null, costUsd: msg.total_cost_usd, turns: msg.num_turns };
      }
      throw new Error("Agent SDK finished without a result message");
    } catch (err) {
      if (err instanceof ApiRejected) throw err;
      if (abortController.signal.aborted) return ABORTED;
      throw err;
    } finally {
      req.signal?.removeEventListener("abort", onAbort);
    }
  }
}

/** A hung CLI must not stall a stage loop forever. */
export const AGENT_TIMEOUT_MS = 15 * 60_000;

/** budgets: the ledger's monthly budgets (config.budgets). */
export type AgentDeps = {
  db: Db;
  agent: AgentRunner;
  dailyBudgetUsd: number;
  timeZone: string;
  budgets: MonthlyBudgets;
  timeoutMs?: number;
  /** M1 1.2: where a run's images are read from. Required only for a run with images. */
  blobs?: Pick<BlobStore, "get">;
};

const PURPOSE_NOTE: Record<AgentRequest["purpose"], string> = {
  story_brain: "story brain",
  redo: "redo",
  lessons: "lessons",
  sort: "feedback sorter",
  check: "check",
  // M1 1.2: orders
  order_route: "order router",
  order_plan: "order planner",
  order_replan: "order replan",
  // M1 1.4: mining and the Director
  mine_chunk: "miner",
  mine_judge: "mining judge",
  mine_select: "mining select",
  direct: "director",
  direct_revise: "director revise",
  // M1 1.8: the vision critic
  critic: "critic",
  // M1 1.6b: package
  package: "packager",
};

/** M1 1.2: the request's images as the runner sends them. Throws before anything is reserved. */
async function imageDataFor(deps: AgentDeps, req: AgentRequest): Promise<AgentRequest["imageData"]> {
  const images = req.images ?? [];
  if (images.length === 0) return undefined;
  if (images.length > MAX_AGENT_IMAGES) throw new Error(`runAgent: ${images.length} images, at most ${MAX_AGENT_IMAGES} a run`);
  if (!deps.blobs) throw new Error("runAgent: a run with images needs deps.blobs");
  const blobs = deps.blobs;
  return Promise.all(images.map(async (img) => ({ mediaType: img.mediaType, data: (await blobs.get(img.r2Key)).toString("base64") })));
}

/** For failure messages. Aborted and timed-out runs never report a cost. */
export function describeStop(res: AgentResult): string {
  if (res.outcome === "aborted" || res.outcome === "timed_out") return res.outcome;
  return `${res.outcome} after $${res.costUsd.toFixed(2)} and ${res.turns} turns`;
}

export async function runAgent(deps: AgentDeps, req: AgentRequest): Promise<AgentResult> {
  if (!(req.maxTurns > 0) || !(req.maxBudgetUsd > 0)) {
    throw new Error("runAgent: maxTurns and maxBudgetUsd must be positive numbers");
  }
  const imageData = await imageDataFor(deps, req);
  await assertDailyBudget(deps.db, deps.dailyBudgetUsd, deps.timeZone);
  if (req.trial) {
    // A trial's run stays out of the day's last fifth, so it never holds up real work (WP 0.8).
    const now = new Date();
    const spent = await spentTodayUsd(deps.db, deps.timeZone, now);
    if (spent + req.maxBudgetUsd > deps.dailyBudgetUsd * TRIAL_HEADROOM) {
      throw new TrialHeadroom(
        `The day's Claude budget would pass 80% ($${spent.toFixed(2)} of $${deps.dailyBudgetUsd.toFixed(2)} spent, and the run needs up to $${req.maxBudgetUsd.toFixed(2)}).`,
        `trial-headroom:${req.trial.id}:daily:${startOfLocalDay(now, deps.timeZone).toISOString()}`,
        req.trial.id,
      );
    }
  }
  // The monthly ledger (shared/ledger.ts): the cap is reserved under the
  // job's paid-call key. A retry after a crash finds the stale reservation,
  // keeps it counted at its cap, and runs as key#2.
  // Throws BudgetExceeded past the monthly cap, before anything runs.
  const reservation = await reserve(deps, {
    lane: req.lane,
    provider: "anthropic",
    estimateUsd: req.maxBudgetUsd,
    key: req.idempotencyKey ?? `agent:${ulid()}`,
    subject: req.sourceId,
    note: PURPOSE_NOTE[req.purpose],
    trial: req.trial ?? null,
  });
  // Log the run before it starts, at its full cap. The daily ceiling then
  // counts runs still in flight, and runs that never report a cost keep it.
  let run: { id: number };
  try {
    [run] = await deps.db
      .insert(agentRuns)
      .values({ sourceId: req.sourceId, lane: req.lane, purpose: req.purpose, model: req.model, turns: 0, costUsd: req.maxBudgetUsd, outcome: "running" })
      .$returningId();
  } catch (err) {
    // Nothing ran, so nothing was spent.
    await recordSafely("Claude", () => releaseSpend(deps.db, reservation.key));
    throw err;
  }
  // After the run, a failed write is logged, never thrown: it must not
  // discard a paid result or hide the run's own error.
  const settle = async (outcome: string, costUsd: number, turns: number) => {
    await recordSafely("agent run log", () => deps.db.update(agentRuns).set({ outcome, costUsd, turns }).where(eq(agentRuns.id, run.id)));
    await recordSafely("Claude", () =>
      outcome === "rejected"
        ? releaseSpend(deps.db, reservation.key, { agentRunId: run.id })
        : settleSpend(deps.db, reservation.key, costUsd, { agentRunId: run.id }),
    );
  };
  const timeout = AbortSignal.timeout(deps.timeoutMs ?? AGENT_TIMEOUT_MS);
  const signal = req.signal ? AbortSignal.any([req.signal, timeout]) : timeout;
  let result: AgentResult;
  try {
    result = await deps.agent.run({ ...req, signal, ...(imageData ? { imageData } : {}) });
  } catch (err) {
    // A refused run cost nothing. Anything else keeps its reservation.
    if (err instanceof ApiRejected) await settle("rejected", 0, 0);
    else await settle("threw", req.maxBudgetUsd, 0);
    throw err;
  }
  if (result.outcome === "aborted" && timeout.aborted) result = { ...result, outcome: "timed_out" };
  const reported = result.outcome !== "aborted" && result.outcome !== "timed_out";
  await settle(result.outcome, reported ? result.costUsd : req.maxBudgetUsd, result.turns);
  return result;
}
