// The order planner (M1 1.2): order.json from the database, the router, one
// planner run per lane, validation, the price, the plan version in R2 and the
// G0 card. The replan does the same from the last version plus Rye's Edit note.
//
// Lane walls: each lane's run loads that lane's bible files (shared/learning-
// docs.ts) and its order-stage lessons (shared/lessons.ts lessonsFor), its
// routed asks and only its videos. Kayfabe rules reach only Divine Union's run.
import { and, asc, eq, inArray } from "drizzle-orm";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import type { AgentImage, AgentRunner } from "../../shared/agent.ts";
import { describeStop, runAgent, type AgentDeps } from "../../shared/agent.ts";
import { getJson, putJson, type BlobStore } from "../../shared/blob.ts";
import type { Config } from "../../shared/config.ts";
import { plainJsonSchema } from "../../shared/contract.ts";
import type { Db } from "../../shared/db/client.ts";
import { orderFiles, orderPlans, transcripts } from "../../shared/db/schema.ts";
import { latestGate } from "../../shared/gates.ts";
import { paidCallKey } from "../../shared/jobs.ts";
import { lanePrompt, loadLearningDocs } from "../../shared/learning-docs.ts";
import { lessonText, lessonsFor } from "../../shared/lessons.ts";
import { FORMATS, laneOf, type LaneId } from "../../shared/lanes.ts";
import { budgetsNow, monthSpend } from "../../shared/ledger.ts";
import type { Messenger } from "../../shared/messenger.ts";
import { errorText } from "../../shared/notify.ts";
import {
  ORDER_SCHEMA,
  Plan,
  orderJsonKey,
  pieceErrors,
  pieceId,
  planKey,
  surfacesFor,
  type OrderSource,
  type OrderV1,
  type PlanPiece,
} from "../../shared/order-contract.ts";
import { getOrder } from "../../shared/orders.ts";
import { PLATFORM_IDS, PROFILES, lanePlatformsFrom, type PlatformId } from "../../shared/platforms.ts";
import { failOrder, transitionOrder } from "../../shared/status.ts";
import { Transcript } from "../../shared/transcript.ts";
import { estimateTokens, renderLines, skimLines, transcriptLines, type TranscriptLine } from "../../shared/transcript-lines.ts";
import { sendPlanCard } from "./card.ts";
import { pricePlan, writeEstimate } from "./estimate.ts";
import { PlanningFailed, briefText, routeOrder, routedLanes, sourceSummary, type RouteGroup, type RouteOutput } from "./route.ts";

export const PLAN_CAPS = { maxTurns: 4, maxBudgetUsd: 0.4 } as const;
export const REPLAN_CAPS = { maxTurns: 4, maxBudgetUsd: 0.3 } as const;
/** A source over this many tokens of lines goes in skimmed (WP 1.2 decision: a skim, not a summary run). */
export const SOURCE_TOKEN_BUDGET = 25_000;

export type PlanDeps = { db: Db; blobs: BlobStore; agent: AgentRunner; messenger: Messenger; config: Config };

const agentDepsOf = (deps: PlanDeps): AgentDeps => ({
  db: deps.db,
  agent: deps.agent,
  dailyBudgetUsd: deps.config.dailyClaudeBudgetUsd,
  timeZone: deps.config.timezone,
  budgets: deps.config.budgets,
  blobs: deps.blobs,
});

// ---- order.json ---------------------------------------------------------------

async function transcriptOf(blobs: BlobStore, key: string): Promise<Transcript | null> {
  try {
    return Transcript.parse(await getJson(blobs, key));
  } catch {
    return null;
  }
}

/** order.json as the database and R2 have it now, with the newest plan if there is one. */
export async function buildOrderSheet(db: Db, blobs: BlobStore, orderId: string): Promise<OrderV1> {
  const order = await getOrder(db, orderId);
  if (!order) throw new PlanningFailed(`order ${orderId} not found`);
  const files = await db
    .select()
    .from(orderFiles)
    .where(and(eq(orderFiles.orderId, orderId), eq(orderFiles.role, "source"), inArray(orderFiles.status, ["complete", "reused"])))
    .orderBy(asc(orderFiles.n));
  const ids = files.flatMap((f) => (f.sourceId ? [f.sourceId] : []));
  const rows = ids.length ? await db.select().from(transcripts).where(inArray(transcripts.sourceId, ids)) : [];
  const sources: OrderSource[] = files.flatMap((f, i) => {
    if (!f.sourceId) return [];
    const t = rows.find((r) => r.sourceId === f.sourceId);
    return [
      {
        source_id: f.sourceId,
        n: i + 1,
        filename: f.filename,
        duration_sec: t?.durationSec ?? 0,
        camera: null,
        recorded_at: null,
        transcript_path: t?.r2Key ?? null,
        audio_key: null,
        proxy_key: null,
        signals_key: null,
        voice_tier: null,
        sync: null,
      },
    ];
  });
  const voice = order.briefSourceId ? await transcriptOf(blobs, `transcripts/${order.briefSourceId}.json`) : null;
  const plan = order.planVersion > 0 ? await loadPlan(blobs, orderId, order.planVersion) : null;
  return {
    schema: ORDER_SCHEMA,
    order_id: order.id,
    seq: order.seq,
    lane: laneOf(order.lane).id,
    brief: {
      text: order.briefText ?? "",
      voice_source_id: order.briefSourceId,
      transcript: voice ? voice.utterances.map((u) => u.text).join(" ") : "",
      toggles: order.toggles,
    },
    sources,
    plan,
  };
}

export async function loadPlan(blobs: BlobStore, orderId: string, version: number): Promise<Plan> {
  return Plan.parse(await getJson(blobs, planKey(orderId, version)));
}

/** Every source's transcript lines (n is the source's number in the order). */
export async function linesOf(blobs: BlobStore, order: OrderV1): Promise<Map<string, TranscriptLine[]>> {
  const out = new Map<string, TranscriptLine[]>();
  for (const s of order.sources) {
    const t = s.transcript_path ? await transcriptOf(blobs, s.transcript_path) : null;
    out.set(s.source_id, t ? transcriptLines(t, s.n) : []);
  }
  return out;
}

// ---- One lane's planner run ------------------------------------------------------

const ModelPiece = z.object({
  /** Replan only: the number of the piece in the last version this one keeps (and its id). Null for a new piece. */
  keep: z.number().int().nullable(),
  series: z.string().nullable(),
  format: z.enum(FORMATS),
  intent: z.string().min(1),
  count: z.number().int().min(1).max(12),
  platforms: z.array(z.enum(PLATFORM_IDS)).min(1),
  length_sec: z.object({ min: z.number().positive(), max: z.number().positive() }),
  videos: z.array(z.object({ video: z.number().int().min(1), hint_lines: z.array(z.string()) })),
  adds: z.object({ graphics: z.boolean(), broll: z.boolean(), voiceover: z.string().nullable(), music: z.boolean(), ai_shots: z.boolean() }),
  hook_variants: z.number().int().min(1).max(3),
  post_window: z.object({ after: z.string(), before: z.string() }).nullable(),
  deferred: z.array(z.string()),
});
export const ModelPlan = z.object({ pieces: z.array(ModelPiece), questions: z.array(z.string()), deferred: z.array(z.string()) });
export type ModelPlan = z.infer<typeof ModelPlan>;
type ModelPiece = z.infer<typeof ModelPiece>;

export const planJsonSchema = (): Record<string, unknown> => plainJsonSchema(ModelPlan);

/** What M1 can't add yet: the ask moves to deferred and the add is turned off (M1 plan section 0). */
export function holdBackAdds(p: ModelPiece): Pick<PlanPiece, "adds" | "deferred"> {
  const deferred = [...p.deferred];
  const say = (line: string) => void (deferred.some((d) => d.toLowerCase().startsWith(line.split(" ")[0]!.toLowerCase())) || deferred.push(line));
  if (p.adds.voiceover) say("narration in your voice (M2, voiceover)");
  if (p.adds.broll) say("B-roll (M2)");
  if (p.adds.ai_shots) say("AI cutaways (M2)");
  return { adds: { graphics: p.adds.graphics, broll: false, voiceover: null, music: p.adds.music, ai_shots: false }, deferred };
}

/** The model's pieces as plan pieces: ids, sources by id, adds held back. n runs from next (new pieces) or keeps (replan). */
export function toPlanPieces(order: OrderV1, lane: LaneId, model: ModelPlan, next: () => number, previous: readonly PlanPiece[] = []): PlanPiece[] {
  return model.pieces.map((p) => {
    const kept = p.keep !== null ? previous.find((q) => q.n === p.keep && q.lane === lane) : undefined;
    const n = kept?.n ?? next();
    return {
      piece_id: pieceId(order.order_id, n),
      n,
      lane,
      series: p.series,
      format: p.format,
      intent: p.intent,
      count: p.count,
      platforms: [...new Set(p.platforms)],
      length_sec: p.length_sec,
      sources: p.videos.flatMap((v) => {
        const s = order.sources.find((o) => o.n === v.video);
        return s ? [{ source_id: s.source_id, hint_lines: v.hint_lines }] : [];
      }),
      ...holdBackAdds(p),
      hook_variants: p.hook_variants,
      post_window: p.post_window,
      est_usd: 0,
      status: "planned" as const,
      tier_a_only: false,
    };
  });
}

/** The surfaces this lane posts to, per format it makes: from its bible's Platforms line. */
function platformSection(lanePlatforms: readonly PlatformId[]): string {
  const byFormat = surfacesFor(FORMATS, lanePlatforms);
  const rows = Object.entries(byFormat)
    .filter(([, ps]) => ps.length > 0)
    .map(([format, ps]) => {
      const each = ps.map((p) => {
        const pr = PROFILES[p];
        return `${p} (${pr.label}, ${pr.aspect}, ${pr.durationSec.min}-${pr.durationSec.max} s${pr.captionsFile ? ", captions file" : ""})`;
      });
      return `- ${format}: ${each.join("; ")}`;
    });
  return rows.length ? rows.join("\n") : "(this lane's bible lists no platforms yet)";
}

export type LaneRun = {
  lane: LaneId;
  groups: readonly RouteGroup[];
  /** Replan: the last version's pieces in this lane and Rye's note. */
  replan?: { previous: readonly PlanPiece[]; note: string };
};

/** One lane's prompt: its bible, its order lessons, its asks, its videos, its platforms. Nothing from another lane. */
export async function buildPlanPrompt(deps: Pick<PlanDeps, "db" | "config">, order: OrderV1, run: LaneRun, lines: ReadonlyMap<string, readonly TranscriptLine[]>) {
  const lane = laneOf(run.lane);
  const docs = await loadLearningDocs(deps.db, deps.config.docsDir, lane.id);
  const bible = docs.sections.find((s) => s.heading.endsWith("/bible.md"))?.body ?? "";
  const lanePlatforms = lanePlatformsFrom(bible, `${lane.docsDir}/bible.md`);
  const lessons = await lessonsFor(deps.db, { lane: lane.id, stage: "order" });
  const videos = new Set(run.groups.flatMap((g) => g.videos));
  const sources = order.sources.filter((s) => videos.has(s.n));
  const sourceBlocks = sources.flatMap((s) => {
    const ls = lines.get(s.source_id) ?? [];
    const text = estimateTokens(renderLines(ls)) > SOURCE_TOKEN_BUDGET ? skimLines(ls, SOURCE_TOKEN_BUDGET) : renderLines(ls);
    return [`## ${sourceSummary(s, ls)}`, text || "(no speech)"];
  });
  const sections = [
    ...docs.sections.flatMap((s) => [s.heading, s.body]),
    "# Lessons from Rye's order plans",
    lessons.length ? lessons.map((l) => `- ${lessonText(l, "Rye's own words")}`).join("\n") : "(no lessons yet)",
    `# Order ${order.seq}: the asks for ${lane.label}`,
    ...run.groups.map((g) => `- ${g.series ? `[${g.series}] ` : ""}${g.ask} (videos ${g.videos.join(", ")})`),
    "# Rye's whole brief",
    briefText(order),
    "# The videos",
    ...sourceBlocks,
    "# Platforms this lane posts to",
    platformSection(lanePlatforms),
  ];
  if (run.replan) {
    sections.push(
      "# The plan so far (keep a piece's number to keep it)",
      JSON.stringify(run.replan.previous.map(({ piece_id: _id, est_usd: _e, ...p }) => p)),
      "# Rye's note: what should change",
      run.replan.note,
    );
  }
  const images: AgentImage[] = sources
    .filter((s) => s.signals_key)
    .slice(0, 8)
    .map((s) => ({ r2Key: `${path.posix.dirname(s.signals_key!)}/contact.jpg`, mediaType: "image/jpeg" }));
  const systemPrompt = lanePrompt(await readFile(path.join(deps.config.promptsDir, "order-plan.md"), "utf8"), docs);
  return { systemPrompt, prompt: sections.join("\n\n"), images };
}

/** One lane's run, with one retry on pieces that fail the contract's rules. */
export async function planLane(
  deps: PlanDeps,
  order: OrderV1,
  run: LaneRun,
  lines: ReadonlyMap<string, readonly TranscriptLine[]>,
  next: () => number,
  opts: { jobKey?: string; signal?: AbortSignal } = {},
): Promise<{ pieces: PlanPiece[]; questions: string[]; deferred: string[] }> {
  const { systemPrompt, prompt: first, images } = await buildPlanPrompt(deps, order, run, lines);
  let prompt = first;
  let errors: string[] = [];
  const purpose = run.replan ? "order_replan" : "order_plan";
  for (let attempt = 1; attempt <= 2; attempt++) {
    const res = await runAgent(agentDepsOf(deps), {
      purpose,
      sourceId: order.order_id,
      lane: run.lane,
      model: deps.config.models.planner,
      systemPrompt,
      prompt,
      jsonSchema: planJsonSchema(),
      ...(run.replan ? REPLAN_CAPS : PLAN_CAPS),
      ...(images.length ? { images } : {}),
      signal: opts.signal,
      ...(opts.jobKey ? { idempotencyKey: paidCallKey(opts.jobKey, `${purpose}-${run.lane}-${attempt}`) } : {}),
    });
    if (res.outcome !== "success") throw new PlanningFailed(`the ${laneOf(run.lane).label} planner stopped: ${describeStop(res)}`);
    const parsed = ModelPlan.safeParse(res.output);
    if (parsed.success) {
      // A dry numbering for the check; real numbers are given only to output that passes.
      let dry = 1000;
      const trial = toPlanPieces(order, run.lane, parsed.data, () => dry++, run.replan?.previous);
      errors = trial.flatMap((p) => pieceErrors({ ...p, piece_id: pieceId(order.order_id, p.n) }, order)).filter((e) => !e.includes("piece_id"));
      if (trial.length === 0 && !run.replan) errors.push("no pieces: plan at least one piece for the asks");
      if (errors.length === 0) {
        return { pieces: toPlanPieces(order, run.lane, parsed.data, next, run.replan?.previous), questions: parsed.data.questions, deferred: parsed.data.deferred };
      }
    } else {
      errors = parsed.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`);
    }
    prompt = `${prompt}\n\n# Your previous output failed its checks\n${errors.map((e) => `- ${e.replace(/piece 10\d\d/g, "a piece")}`).join("\n")}\nReturn a corrected plan.`;
  }
  throw new PlanningFailed(`the ${laneOf(run.lane).label} planner's output failed its checks twice: ${errors.slice(0, 5).join("; ")}`);
}

// ---- The plan version, the price and the card ---------------------------------------

/** Each lane's generation budget left this month. */
async function remainingBudgets(deps: PlanDeps): Promise<Partial<Record<LaneId, number>>> {
  const [budgets, spend] = await Promise.all([budgetsNow({ db: deps.db, budgets: deps.config.budgets }), monthSpend({ db: deps.db, timeZone: deps.config.timezone })]);
  const out: Partial<Record<LaneId, number>> = {};
  for (const lane of Object.keys(spend.lanes) as (keyof typeof spend.lanes)[]) {
    if (lane === "reserve") continue;
    out[lane] = Math.max(0, budgets.lanes[lane] - spend.lanes[lane].budgetedUsd);
  }
  return out;
}

const dedupe = (xs: readonly string[]): string[] => [...new Set(xs.map((x) => x.trim()).filter(Boolean))];

/**
 * Prices and saves a plan version: plans/v{n}.json and order.json in R2, the
 * order_plans row, the estimate in the ledger; the order goes to plan_review;
 * the G0 card goes out.
 */
export async function savePlanVersion(deps: PlanDeps, order: OrderV1, draft: Plan, note: string | null): Promise<Plan> {
  const rush = order.brief.toggles.rush;
  const priced = pricePlan(draft, order.sources, await remainingBudgets(deps), rush);
  const plan = Plan.parse(priced.plan);
  const key = planKey(order.order_id, plan.version);
  await putJson(deps.blobs, key, plan);
  await putJson(deps.blobs, orderJsonKey(order.order_id), { ...order, plan });
  await deps.db
    .insert(orderPlans)
    .values({ orderId: order.order_id, version: plan.version, r2Key: key, madeBy: plan.made_by, note, estUsd: plan.est_usd_total })
    .onDuplicateKeyUpdate({ set: { r2Key: key, estUsd: plan.est_usd_total } });
  await writeEstimate(deps.db, order.order_id, plan.version, priced);
  await transitionOrder(deps.db, order.order_id, "plan_review", { planVersion: plan.version });
  await sendPlanCard(deps, order, plan);
  return plan;
}

export type PlanOptions = { jobKey?: string; signal?: AbortSignal };

/**
 * The plan step's job: the router, each lane's planner, then plan v1 and its
 * card. A failure fails the order at "plan" and tells Rye. Returns the plan,
 * or null when the order was not waiting to be planned.
 */
export async function planOrder(deps: PlanDeps, orderId: string, opts: PlanOptions = {}): Promise<Plan | null> {
  const row = await getOrder(deps.db, orderId);
  if (!row || row.planVersion > 0) return null;
  if (row.status === "understanding") await transitionOrder(deps.db, orderId, "planning");
  else if (row.status !== "planning") return null;
  try {
    const order = await buildOrderSheet(deps.db, deps.blobs, orderId);
    const lines = await linesOf(deps.blobs, order);
    const route: RouteOutput = await routeOrder({ agent: agentDepsOf(deps), config: deps.config }, order, lines, opts);
    let n = 0;
    const next = () => ++n;
    const pieces: PlanPiece[] = [];
    const questions: string[] = [];
    const deferred: string[] = [...route.deferred];
    for (const lane of routedLanes(route)) {
      const out = await planLane(deps, order, { lane, groups: route.groups.filter((g) => g.lane === lane) }, lines, next, opts);
      pieces.push(...out.pieces);
      questions.push(...out.questions);
      deferred.push(...out.deferred);
    }
    const draft: Plan = { version: 1, made_by: "planner", notes: [], pieces, questions: dedupe(questions), deferred: dedupe(deferred), est_usd_total: 0, est_ready_minutes: 0 };
    return await savePlanVersion(deps, order, draft, null);
  } catch (err) {
    if (opts.signal?.aborted) throw err;
    await failOrder(deps.db, orderId, "plan", errorText(err));
    await deps.messenger.send(`Order ${row.seq}: planning failed: ${errorText(err)}. /order ${row.seq} shows where it stands.`);
    return null;
  }
}

/**
 * The replan job: the last version plus Rye's Edit note makes the next one.
 * One run per lane in the plan, each keeping the numbers (and ids) of the
 * pieces it keeps; a piece no run keeps is dropped, never renumbered.
 */
export async function replanOrder(deps: PlanDeps, orderId: string, opts: PlanOptions = {}): Promise<Plan | null> {
  const row = await getOrder(deps.db, orderId);
  if (!row || row.status !== "planning" || row.planVersion === 0) return null;
  const gate = await latestGate(deps.db, orderId);
  const note = gate?.status === "redo" ? (gate.decisionNote ?? "").trim() : "";
  if (!note) return null;
  try {
    const order = await buildOrderSheet(deps.db, deps.blobs, orderId);
    const previous = order.plan;
    if (!previous) throw new PlanningFailed(`order ${row.seq} has no plan v${row.planVersion} to replan`);
    const lines = await linesOf(deps.blobs, order);
    let n = Math.max(0, ...previous.pieces.map((p) => p.n));
    const next = () => ++n;
    const lanes = [...new Set(previous.pieces.map((p) => p.lane))];
    const kept: PlanPiece[] = [];
    const questions: string[] = [];
    const deferred: string[] = [...previous.deferred];
    for (const lane of lanes) {
      const mine = previous.pieces.filter((p) => p.lane === lane);
      const videos = [...new Set(mine.flatMap((p) => p.sources.map((s) => order.sources.find((o) => o.source_id === s.source_id)?.n ?? 0)))].filter(Boolean);
      const groups: RouteGroup[] = [{ lane, series: mine[0]?.series ?? null, ask: "Rye's plan so far, changed by his note", videos: videos.length ? videos : order.sources.map((s) => s.n) }];
      const out = await planLane(deps, order, { lane, groups, replan: { previous: mine, note } }, lines, next, opts);
      kept.push(...out.pieces);
      questions.push(...out.questions);
      deferred.push(...out.deferred);
    }
    const keptNs = new Set(kept.map((p) => p.n));
    const dropped = previous.pieces.filter((p) => !keptNs.has(p.n)).map((p) => ({ ...p, status: "dropped" as const }));
    const pieces = [...kept, ...dropped].sort((a, b) => a.n - b.n);
    const draft: Plan = {
      version: previous.version + 1,
      made_by: "planner",
      notes: [...previous.notes, `Rye: ${note}`],
      pieces,
      questions: dedupe(questions),
      deferred: dedupe(deferred),
      est_usd_total: 0,
      est_ready_minutes: 0,
    };
    return await savePlanVersion(deps, order, draft, note);
  } catch (err) {
    if (opts.signal?.aborted) throw err;
    await failOrder(deps.db, orderId, "plan", errorText(err));
    await deps.messenger.send(`Order ${row.seq}: the replan failed: ${errorText(err)}. /order ${row.seq} shows where it stands.`);
    return null;
  }
}

