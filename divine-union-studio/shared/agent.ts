// The only file that imports the Claude Agent SDK. Every unattended Claude
// run goes through runAgent(), which requires budget caps, reserves its cap
// in the spend ledger (which holds it to the day's ceiling and every budget,
// under one lock), times out hung runs, and logs every run.
import { eq } from "drizzle-orm";
import { createHash } from "node:crypto";
import { ulid } from "ulid";
import type { BlobStore } from "./blob.ts";
import { callKeyFile, readCheckpoint, writeCheckpoint, type Checkpoint } from "./checkpoint.ts";
import type { MonthlyBudgets } from "./config.ts";
import type { Db } from "./db/client.ts";
import { agentRuns } from "./db/schema.ts";
import type { LaneId } from "./lanes.ts";
import { recordSafely, release as releaseSpend, reserve, settle as settleSpend, type TrialTag } from "./ledger.ts";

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
    | "package"
    // Upgrades v2 item 8: "reply" sorts one Divine Union comment Rye pasted (/reply) and drafts an in-character reply when it may.
    | "reply"
    // The Blender station: "blender_scene" writes one take's kit body from Rye's brief (stations/19-blender/scene.ts).
    | "blender_scene";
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
  /**
   * Where a finished run's answer is kept in R2 (red team M1), so a retry of
   * the job after a crash reads it back and pays nothing. By default every
   * run with an idempotency key is kept under checkpoints/claude/<key>.json
   * and reused only for the very same request. A station with its own place
   * (mining, the critic, packaging) names the key, and that key alone
   * identifies the call. accept: what is kept (undefined keeps nothing, so
   * an answer that can't be used is paid for again). false: never kept.
   * runAgent handles this; the runner never sees it.
   */
  checkpoint?: { key: string; accept?: (output: unknown) => unknown } | false;
  /** Runs after a checkpoint miss, before anything is reserved: a station's own spend ceiling (mining). runAgent handles this. */
  beforeRun?: () => void | Promise<void>;
  /** A run made by hand (pnpm brain:dry, pnpm smoke): /costs shows it as manual. */
  manual?: boolean;
  /** The order this run works for: its ledger rows carry it, and its spend counts toward the order's budget (red team H5). */
  orderId?: string | null;
};

/** reused: the answer came from a checkpoint (a retry), and nothing was paid for it now. */
export type AgentResult = { outcome: AgentOutcome; output: unknown; costUsd: number; turns: number; reused?: boolean };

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
  /**
   * M1 1.2: where a run's images are read from. Required only for a run with
   * images. With head and put too (a whole BlobStore), finished runs are
   * checkpointed there (AgentRequest.checkpoint).
   */
  blobs?: Pick<BlobStore, "get"> & Partial<Pick<BlobStore, "head" | "put">>;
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
  reply: "reply drafter",
  blender_scene: "blender scene",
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

// ---- Runs that end without an answer, and retries --------------------------------

/**
 * Outcomes the same request would only repeat, paying again: out of turns,
 * out of budget, or unable to fit the schema. A job that met one is never
 * retried (app/worker.ts marks the attempt its last). An error during
 * execution, an abort or a timeout may be a glitch, and is retried as usual.
 */
export const FINAL_STOPS: ReadonlySet<AgentOutcome> = new Set<AgentOutcome>(["error_max_turns", "error_max_budget_usd", "error_max_structured_output_retries"]);

/** True for an error the job layer must not retry: marked noRetry, itself or in its cause. */
export function isNoRetry(err: unknown): boolean {
  for (let e = err as { noRetry?: unknown; cause?: unknown } | null | undefined, depth = 0; e && depth < 5; e = e.cause as typeof e, depth++) {
    if (e.noRetry === true) return true;
  }
  return false;
}

/** Marks an error no-retry. Returns it, for `throw noRetry(new X(...))`. */
export function noRetry<E extends Error>(err: E): E {
  Object.defineProperty(err, "noRetry", { value: true, enumerable: false });
  return err;
}

/** A station's error for a run that stopped without an answer: no-retry when the stop is final (FINAL_STOPS). */
export function stopped<E extends Error>(err: E, res: Pick<AgentResult, "outcome">): E {
  return FINAL_STOPS.has(res.outcome) ? noRetry(err) : err;
}

// ---- Checkpoints ------------------------------------------------------------------

/** Where a run with an idempotency key and no station checkpoint of its own is kept. */
export const agentCheckpointKey = (idempotencyKey: string): string => `checkpoints/claude/${callKeyFile(idempotencyKey)}`;

/** What identifies a request: a default checkpoint is reused only for the very same one. */
function requestHash(req: AgentRequest): string {
  const { model, systemPrompt, prompt, jsonSchema, maxTurns, maxBudgetUsd, images, lane, purpose } = req;
  return createHash("sha256")
    .update(JSON.stringify({ model, systemPrompt, prompt, jsonSchema, maxTurns, maxBudgetUsd, images: (images ?? []).map((i) => i.r2Key), lane, purpose }))
    .digest("hex");
}

type Kept = Checkpoint & { turns?: number; hash?: string };
type CheckpointBlobs = Pick<BlobStore, "get" | "head" | "put">;
const canCheckpoint = (b: AgentDeps["blobs"]): b is CheckpointBlobs => !!b && typeof (b as Partial<CheckpointBlobs>).head === "function" && typeof (b as Partial<CheckpointBlobs>).put === "function";

/** The request's checkpoint: where it lives and whether it must match the request, or null when the run is never kept. */
function checkpointOf(deps: AgentDeps, req: AgentRequest): { blobs: CheckpointBlobs; key: string; matchHash: boolean; accept: (o: unknown) => unknown } | null {
  if (req.checkpoint === false || !canCheckpoint(deps.blobs)) return null;
  if (req.checkpoint) return { blobs: deps.blobs, key: req.checkpoint.key, matchHash: false, accept: req.checkpoint.accept ?? ((o) => o) };
  if (!req.idempotencyKey || req.trial) return null;
  return { blobs: deps.blobs, key: agentCheckpointKey(req.idempotencyKey), matchHash: true, accept: (o) => o };
}

export async function runAgent(deps: AgentDeps, req: AgentRequest): Promise<AgentResult> {
  if (!(req.maxTurns > 0) || !(req.maxBudgetUsd > 0)) {
    throw new Error("runAgent: maxTurns and maxBudgetUsd must be positive numbers");
  }
  // A retry of the job after a crash: the run already finished, so its answer comes back and nothing is paid.
  const ck = checkpointOf(deps, req);
  const hash = requestHash(req);
  if (ck) {
    const saved = (await readCheckpoint(ck.blobs, ck.key)) as Kept | null;
    if (saved && (!ck.matchHash || saved.hash === hash)) return { outcome: "success", output: saved.output, costUsd: saved.costUsd, turns: saved.turns ?? 0, reused: true };
  }
  await req.beforeRun?.();
  const imageData = await imageDataFor(deps, req);
  // The ledger (shared/ledger.ts): the cap is reserved under the job's
  // paid-call key. A retry after a crash finds the stale reservation, keeps
  // it counted at its cap, and runs as key#2. Under the same lock it holds
  // the run to the day's ceiling (settled spend, runs in flight at their
  // caps, and this run's cap; a trial stays out of the day's last fifth) and
  // to the monthly budgets. Throws BudgetExceeded before anything runs.
  const reservation = await reserve(deps, {
    daily: { limitUsd: deps.dailyBudgetUsd },
    lane: req.lane,
    provider: "anthropic",
    estimateUsd: req.maxBudgetUsd,
    key: req.idempotencyKey ?? `agent:${ulid()}`,
    subject: req.sourceId,
    note: req.manual ? `${PURPOSE_NOTE[req.purpose]} (manual)` : PURPOSE_NOTE[req.purpose],
    trial: req.trial ?? null,
    orderId: req.orderId ?? null,
  });
  // Log the run before it starts, at its full cap: runs that never report a
  // cost keep it. (The ceiling itself counts the ledger, not this log.)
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
  const { checkpoint: _ck, beforeRun: _before, manual: _manual, ...sent } = req;
  try {
    result = await deps.agent.run({ ...sent, signal, ...(imageData ? { imageData } : {}) });
  } catch (err) {
    // A refused run cost nothing. Anything else keeps its reservation.
    if (err instanceof ApiRejected) await settle("rejected", 0, 0);
    else await settle("threw", req.maxBudgetUsd, 0);
    throw err;
  }
  if (result.outcome === "aborted" && timeout.aborted) result = { ...result, outcome: "timed_out" };
  const reported = result.outcome !== "aborted" && result.outcome !== "timed_out";
  await settle(result.outcome, reported ? result.costUsd : req.maxBudgetUsd, result.turns);
  if (ck && result.outcome === "success") {
    const kept = ck.accept(result.output);
    if (kept !== undefined) {
      const value: Kept = { output: kept, costUsd: result.costUsd, turns: result.turns, hash };
      await recordSafely("Claude checkpoint", () => writeCheckpoint(ck.blobs as BlobStore, ck.key, value));
    }
  }
  return result;
}
