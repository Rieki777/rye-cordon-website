// The order planner (M1 1.2): order.json from the database, the router, one
// planner run per lane, validation, the price, the plan version in R2 and the
// G0 card. The replan does the same from the last version plus Rye's Edit note.
//
// Lane walls: each lane's run loads that lane's bible files (shared/learning-
// docs.ts) and its order-stage lessons (shared/lessons.ts lessonsFor), its
// routed asks and only its videos. Kayfabe rules reach only Divine Union's run.
// Everything Rye wrote or filmed is fenced as data (route.ts DATA_RULE).
//
// Live spine, AI fills (the Studio plan 2b): each piece carries its brief
// check and its fill intents; an order with no videos is director mode and
// gets a shoot list of the live parts to film.
import { orderSourcesPatch } from "../09-normalize/order-patch.ts";
import { and, asc, eq, inArray } from "drizzle-orm";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import type { AgentImage, AgentRunner } from "../../shared/agent.ts";
import { describeStop, runAgent, stopped, type AgentDeps } from "../../shared/agent.ts";
import { getJson, putJson, type BlobStore } from "../../shared/blob.ts";
import { BudgetExceeded } from "../../shared/budget.ts";
import type { Config } from "../../shared/config.ts";
import { plainJsonSchema } from "../../shared/contract.ts";
import type { Db } from "../../shared/db/client.ts";
import { orderFiles, orderPlans, transcripts } from "../../shared/db/schema.ts";
import { latestGate, openGate } from "../../shared/gates.ts";
import { paidCallKey } from "../../shared/jobs.ts";
import { lanePrompt, loadLearningDocs } from "../../shared/learning-docs.ts";
import { lessonText, lessonsFor, mergeUsed, usedLessons, type UsedLesson } from "../../shared/lessons.ts";
import { latestNotes, latestNotesSection } from "../../shared/feedback-events.ts";
import { pieceTally, tallySection } from "../../shared/piece-verdicts.ts";
import { FORMATS, LANE_IDS, laneDir, laneOf, type LaneId } from "../../shared/lanes.ts";
import { budgetsNow, monthSpend } from "../../shared/ledger.ts";
import type { Messenger } from "../../shared/messenger.ts";
import { errorText } from "../../shared/notify.ts";
import { logStep } from "../../shared/order-log.ts";
import {
  FILL_KINDS,
  FILL_SOURCES,
  ORDER_SCHEMA,
  PROTECT_KINDS,
  Plan,
  expandedIds,
  orderJsonKey,
  pieceCount,
  pieceErrors,
  pieceId,
  planKey,
  surfacesFor,
  validateOrder,
  type CheckContext,
  type Fill,
  type OrderSource,
  type OrderV1,
  type PlanPiece,
  type PlanQuestion,
  type ShootItem,
} from "../../shared/order-contract.ts";
import { getOrder } from "../../shared/orders.ts";
import { PLATFORM_IDS, PROFILES, lanePlatformsFrom, type PlatformId } from "../../shared/platforms.ts";
import { failOrder, moveOrder, transitionOrder } from "../../shared/status.ts";
import { Transcript } from "../../shared/transcript.ts";
import { estimateTokens, renderLines, skimLines, transcriptLines, type TranscriptLine } from "../../shared/transcript-lines.ts";
import { sendPlanCard } from "./card.ts";
import { answerLines, askClarify, clarifyDone, clarifyOf, keepAnswers, ownChoices } from "./clarify.ts";
import { pricePlan, sharesFromLedger, writeEstimate } from "./estimate.ts";
import { DATA_RULE, MAX_CLARIFY, MAX_OPTIONS, PlanningFailed, briefText, fence, routeOrder, routedLanes, sourceSummary, type RouteGroup, type RouteOutput } from "./route.ts";
import { LaneFailed, capPlatforms, isCardNote, planLimits, renumberDry, shorterNote, skipNote } from "./plan-notes.ts";
import { LENGTH_SLACK_SEC } from "../12-direct/check.ts";

export const PLAN_CAPS = { maxTurns: 4, maxBudgetUsd: 0.4 } as const;
export const REPLAN_CAPS = { maxTurns: 4, maxBudgetUsd: 0.3 } as const;
/** A source over this many tokens of lines goes in skimmed (WP 1.2 decision: a skim, not a summary run). */
export const SOURCE_TOKEN_BUDGET = 25_000;
/** F6: the planner's lines show each line's word range, so its fill and protect anchors can name words. */
const WORDS = { words: true } as const;

export type PlanDeps = { db: Db; blobs: BlobStore; agent: AgentRunner; messenger: Messenger; config: Config };

const agentDepsOf = (deps: PlanDeps): AgentDeps => ({
  db: deps.db,
  agent: deps.agent,
  dailyBudgetUsd: deps.config.dailyClaudeBudgetUsd,
  timeZone: deps.config.timezone,
  budgets: deps.config.budgets,
  blobs: deps.blobs,
});

/** The order was killed while its plan was being made: nothing is saved, nothing is estimated. */
export class OrderGone extends Error {}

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
  // M1 1.3: what normalize, analyze and sync made of each source.
  const media = await orderSourcesPatch(db, orderId, ids);
  for (const src of sources) {
    const m = media[src.source_id];
    if (!m) continue;
    Object.assign(src, {
      duration_sec: src.duration_sec || m.duration_sec || 0,
      camera: m.camera,
      recorded_at: m.recorded_at,
      audio_key: m.audio_key,
      proxy_key: m.proxy_key,
      signals_key: m.signals_key,
      voice_tier: m.voice_tier,
      sync: m.sync,
    });
  }
  const voice = order.briefSourceId ? await transcriptOf(blobs, `transcripts/${order.briefSourceId}.json`) : null;
  const plan = order.planVersion > 0 ? await loadPlan(db, blobs, orderId, order.planVersion) : null;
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

/** A plan version, read through its order_plans row (each version, and each web edit, has its own R2 key). */
export async function loadPlan(db: Db, blobs: BlobStore, orderId: string, version: number): Promise<Plan> {
  const [row] = await db
    .select({ r2Key: orderPlans.r2Key })
    .from(orderPlans)
    .where(and(eq(orderPlans.orderId, orderId), eq(orderPlans.version, version)));
  return Plan.parse(await getJson(blobs, row?.r2Key ?? planKey(orderId, version)));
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

/** Each lane's own platform list, from its bible's Platforms line. */
export async function lanePlatformsOf(config: Pick<Config, "docsDir">, lanes: readonly LaneId[]): Promise<CheckContext["lanePlatforms"]> {
  const out: Partial<Record<LaneId, readonly PlatformId[]>> = {};
  for (const id of new Set(lanes)) {
    const lane = laneOf(id);
    const bible = await readFile(path.join(laneDir(config.docsDir, lane), "bible.md"), "utf8").catch(() => "");
    out[id] = lanePlatformsFrom(bible, `${lane.docsDir}/bible.md`);
  }
  return out;
}

// ---- One lane's planner run ------------------------------------------------------

const ModelFill = z.object({
  /** The words it sits on, as transcript word ids (s2:w120 to s2:w140). Null in director mode. */
  from: z.string().nullable(),
  to: z.string().nullable(),
  kind: z.enum(FILL_KINDS),
  show: z.string().min(1),
  why: z.string().min(1),
  sources: z.array(z.enum(FILL_SOURCES)).min(1),
  est_usd: z.number().min(0),
});
const ModelProtect = z.object({ from: z.string(), to: z.string(), kind: z.enum(PROTECT_KINDS) });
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
  check: z.object({ turn: z.string().min(1), payoff: z.string().min(1), moment: z.string().min(1), motif: z.string().min(1) }),
  fills: z.array(ModelFill),
  protect: z.array(ModelProtect),
  /** G5: one line on how the cut should feel, from Rye's brief; the Director follows it. Empty when the brief says nothing of the cut. */
  direction: z.string().default(""),
});
const ModelShoot = z.object({
  series: z.string().nullable(),
  intent: z.string().min(1),
  say: z.string().min(1),
  angle: z.string().min(1),
  phone: z.string().min(1),
  place: z.string().min(1),
  length_sec: z.number().positive(),
  fills: z.array(ModelFill),
});
export const ModelPlan = z.object({
  pieces: z.array(ModelPiece),
  /** Director mode only: the live parts to film. */
  shoot_list: z.array(ModelShoot),
  /** G4: only what the planner can't settle from the brief, the lessons and the footage, each with 2 to 4 choices. */
  questions: z.array(z.object({ question: z.string().min(1), options: z.array(z.string().min(1)).min(2).max(MAX_OPTIONS) })).max(MAX_CLARIFY),
  deferred: z.array(z.string()),
});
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

/** The source a word id belongs to, by its s{n}. */
const sourceOfWord = (order: OrderV1, word: string): string => {
  const n = Number(/^s(\d+):/.exec(word)?.[1] ?? 0);
  return order.sources.find((s) => s.n === n)?.source_id ?? `video-${n}`;
};

/**
 * F6: the model's anchors as word ids. A fill or protected range that cites
 * lines (s1:L19 to s1:L21) becomes the first word of its first line to the
 * last word of its last (s1:w140 to s1:w171), from the lines the planner read.
 * A word id, or a line that isn't there, is left as it is for the checks to judge.
 */
export function anchorWords(model: ModelPlan, order: Pick<OrderV1, "sources">, lines: ReadonlyMap<string, readonly TranscriptLine[]>): ModelPlan {
  const word = (id: string | null, end: "first" | "last"): string | null => {
    const m = id ? /^s(\d+):L(\d+)$/.exec(id.trim()) : null;
    if (!id || !m) return id;
    const src = order.sources.find((s) => s.n === Number(m[1]));
    const line = src ? lines.get(src.source_id)?.find((l) => l.k === Number(m[2])) : undefined;
    return (end === "first" ? line?.firstWord : line?.lastWord) ?? id;
  };
  const fill = <F extends { from: string | null; to: string | null }>(f: F): F => ({ ...f, from: word(f.from, "first"), to: word(f.to, "last") });
  return {
    ...model,
    pieces: model.pieces.map((p) => ({ ...p, fills: p.fills.map(fill), protect: p.protect.map((x) => ({ ...x, from: word(x.from, "first")!, to: word(x.to, "last")! })) })),
    shoot_list: model.shoot_list.map((s) => ({ ...s, fills: s.fills.map(fill) })),
  };
}

function toFill(order: OrderV1, f: z.infer<typeof ModelFill>): Fill {
  const anchor = f.from && f.to ? { source_id: sourceOfWord(order, f.from), from: f.from, to: f.to } : null;
  return { anchor, kind: f.kind, show: f.show, why: f.why, sources: f.sources, est_usd: f.est_usd };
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
      check: p.check,
      fills: p.fills.map((f) => toFill(order, f)),
      protect: p.protect.map((x) => ({ source_id: sourceOfWord(order, x.from), from: x.from, to: x.to, kind: x.kind })),
      direction: p.direction.trim(),
    };
  });
}

/** Director mode's shoot list, numbered from next. */
export function toShootList(order: OrderV1, lane: LaneId, model: ModelPlan, next: () => number): ShootItem[] {
  return model.shoot_list.map((s) => ({ n: next(), lane, series: s.series, intent: s.intent, say: s.say, angle: s.angle, phone: s.phone, place: s.place, length_sec: s.length_sec, fills: s.fills.map((f) => toFill(order, f)) }));
}

/** The keep rules a replan's output must follow: each number at most once, and only a piece of this lane's last version. */
export function keepErrors(model: ModelPlan, previous: readonly PlanPiece[]): string[] {
  const errors: string[] = [];
  const seen = new Set<number>();
  for (const p of model.pieces) {
    if (p.keep === null) continue;
    if (seen.has(p.keep)) errors.push(`keep ${p.keep} appears twice: keep a piece once, and give a new piece keep null`);
    seen.add(p.keep);
    if (!previous.some((q) => q.n === p.keep)) errors.push(`keep ${p.keep} is not a piece of this lane's plan so far`);
  }
  return errors;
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

// ---- F2: lengths the footage can fill ---------------------------------------------------

/** Seconds of speech a source's lines span: the first line's start to the last line's end. */
export function speechSec(lines: readonly TranscriptLine[]): number {
  return lines.length ? Math.max(0, lines.at(-1)!.end - lines[0]!.start) : 0;
}

/**
 * The speech a piece's videos hold, summed, or null when none of them has a
 * transcript to measure. The Director cuts on spoken words only, so this is
 * the longest cut the piece can have.
 */
export function speechOf(piece: Pick<PlanPiece, "sources">, order: Pick<OrderV1, "sources">, lines: ReadonlyMap<string, readonly TranscriptLine[]>): number | null {
  const measured = piece.sources.flatMap((s) => {
    const src = order.sources.find((o) => o.source_id === s.source_id);
    return src?.transcript_path ? [speechSec(lines.get(src.source_id) ?? [])] : [];
  });
  return measured.length ? measured.reduce((a, b) => a + b, 0) : null;
}

/** F2: room a shortened piece keeps past its speech, for a held beat after the last line. */
export const HELD_BEAT_SEC = 4;

/** The shortest a piece may be on every one of its platforms. */
const platformFloor = (piece: Pick<PlanPiece, "platforms">): number => Math.max(1, ...piece.platforms.map((p) => PROFILES[p].durationSec.min));

/**
 * F2: a piece whose videos hold less speech than its platforms' shortest
 * length can't be made at all, so the planner hears why and tries again (a
 * second miss skips the piece, QA M1).
 */
export function speechErrors(piece: PlanPiece, order: Pick<OrderV1, "sources">, lines: ReadonlyMap<string, readonly TranscriptLine[]>): string[] {
  const speech = speechOf(piece, order, lines);
  const floor = platformFloor(piece);
  if (speech === null || speech + LENGTH_SLACK_SEC >= Math.min(floor, piece.length_sec.min)) return [];
  return [`piece ${piece.n}: its videos hold about ${Math.round(speech)} s of speech, under the ${floor} s its platforms need; use videos with more speech, or leave it out`];
}

/**
 * F2: a piece asked to run longer than its videos' speech is shortened to
 * what they hold, so every Director try and the fallback can pass Check C12
 * and the piece reaches Rye with a video. Each shortened piece gets a card note.
 */
export function fitToSpeech(pieces: readonly PlanPiece[], order: Pick<OrderV1, "sources">, lines: ReadonlyMap<string, readonly TranscriptLine[]>): { pieces: PlanPiece[]; notes: string[] } {
  const notes: string[] = [];
  const out = pieces.map((p) => {
    const speech = speechOf(p, order, lines);
    const floor = platformFloor(p);
    if (speech === null || speech + LENGTH_SLACK_SEC >= p.length_sec.min || speech + LENGTH_SLACK_SEC < floor) return p;
    // The Director may trim pauses, so the shortest it may cut sits well under the speech;
    // a held beat after the last line may run past it, so the longest leaves room for one.
    const min = Math.min(p.length_sec.min, Math.max(floor, Math.floor(speech * 0.6)));
    const max = Math.min(p.length_sec.max, Math.max(min, Math.ceil(speech) + HELD_BEAT_SEC));
    notes.push(shorterNote(p.n, { min, max }, speech));
    return { ...p, length_sec: { min, max } };
  });
  return { pieces: out, notes };
}

export type LaneRun = {
  lane: LaneId;
  groups: readonly RouteGroup[];
  /** Replan: the last version's pieces in this lane and Rye's note. */
  replan?: { previous: readonly PlanPiece[]; note: string };
  /** No videos: plan a shoot list of the live parts to film. */
  director?: boolean;
  /** Rye's answers to the clarifying questions, if he gave any. */
  answers?: readonly string[];
  /** How many pieces (count expanded) the order has room for. */
  room: number;
  /** First orders: the most platforms one piece goes to (stations/10-plan/plan-notes.ts planLimits). */
  maxPlatforms?: number | null;
};

/** One lane's prompt: its bible, its order lessons, its asks, its videos, its platforms. Nothing from another lane. */
export async function buildPlanPrompt(deps: Pick<PlanDeps, "db" | "config">, order: OrderV1, run: LaneRun, lines: ReadonlyMap<string, readonly TranscriptLine[]>) {
  const lane = laneOf(run.lane);
  const docs = await loadLearningDocs(deps.db, deps.config.docsDir, lane.id);
  const bible = docs.sections.find((s) => s.heading.endsWith("/bible.md"))?.body ?? "";
  const lanePlatforms = lanePlatformsFrom(bible, `${lane.docsDir}/bible.md`);
  const lessons = await lessonsFor(deps.db, { lane: lane.id, stage: "order" });
  // G1: Rye's notes on plans that no lessons run has folded in yet (his answers before a plan among them).
  const notes = await latestNotes(deps.db, { lane: lane.id, stages: ["order"] });
  // G7: which kinds of piece Rye has kept and killed lately in this lane.
  const tally = await pieceTally(deps.db, lane.id);
  const videos = new Set(run.groups.flatMap((g) => g.videos));
  const sources = order.sources.filter((s) => videos.has(s.n));
  const sourceBlocks = sources.flatMap((s) => {
    const ls = lines.get(s.source_id) ?? [];
    const text = estimateTokens(renderLines(ls, WORDS)) > SOURCE_TOKEN_BUDGET ? skimLines(ls, SOURCE_TOKEN_BUDGET, WORDS) : renderLines(ls, WORDS);
    return [fence(`video ${s.n}`, `${sourceSummary(s, ls)}\n${text || "(no speech)"}`)];
  });
  const sections = [
    DATA_RULE,
    ...docs.sections.flatMap((s) => [s.heading, s.body]),
    "# Lessons from Rye's order plans",
    lessons.length ? lessons.map((l) => `- ${lessonText(l, "Rye's own words")}`).join("\n") : "(no lessons yet)",
    ...latestNotesSection(notes),
    ...tallySection(tally),
    `# Order ${order.seq}: the asks for ${lane.label}`,
    fence("asks", run.groups.map((g) => `- ${g.series ? `[${g.series}] ` : ""}${g.ask}${g.videos.length ? ` (videos ${g.videos.join(", ")})` : ""}`).join("\n")),
    "# Rye's whole brief",
    fence("brief", briefText(order, run.answers)),
    run.director ? "# Director mode\nRye sent no footage. Return shoot_list (the live talking parts to film, with the fills the Studio makes around each) and pieces empty." : "# The videos",
    ...(run.director ? [] : sourceBlocks),
    "# Platforms this lane posts to (use only these)",
    platformSection(lanePlatforms),
    `# Room\nPlan at most ${run.room} pieces in all (a count of 3 is 3 pieces).${run.maxPlatforms ? ` Each piece goes to at most ${run.maxPlatforms} platforms.` : ""}`,
  ];
  if (run.replan) {
    sections.push(
      "# The plan so far (keep a piece's number to keep it, once)",
      JSON.stringify(run.replan.previous.map(({ piece_id: _id, est_usd: _e, ...p }) => p)),
      "# Rye's note: what should change",
      fence("note", run.replan.note),
    );
  }
  const images: AgentImage[] = sources
    .filter((s) => s.signals_key)
    .slice(0, 8)
    .map((s) => ({ r2Key: `${path.posix.dirname(s.signals_key!)}/contact.jpg`, mediaType: "image/jpeg" }));
  const systemPrompt = lanePrompt(await readFile(path.join(deps.config.promptsDir, "order-plan.md"), "utf8"), docs);
  return { systemPrompt, prompt: sections.join("\n\n"), images, lanePlatforms, lessons: usedLessons(lessons) };
}

/** skipped: a card note for the pieces dropped because they failed their checks twice (QA M1). */
export type LaneResult = {
  pieces: PlanPiece[];
  shootList: ShootItem[];
  questions: PlanQuestion[];
  deferred: string[];
  skipped?: string[];
  /** F2: card notes for pieces shortened to the speech their videos hold. */
  shortened?: string[];
  /** G9: the lessons this lane's run loaded. */
  lessons?: UsedLesson[];
};

/** One lane's run, with one retry on output that breaks the contract, the keep rules, the lane's platforms or the room left. */
export async function planLane(
  deps: PlanDeps,
  order: OrderV1,
  run: LaneRun,
  lines: ReadonlyMap<string, readonly TranscriptLine[]>,
  next: () => number,
  // firstN: the number this lane's first new piece gets, so an error names it (not the checks' dry 1000).
  opts: { jobKey?: string; signal?: AbortSignal; firstN?: number } = {},
): Promise<LaneResult> {
  const { systemPrompt, prompt: first, images, lanePlatforms, lessons } = await buildPlanPrompt(deps, order, run, lines);
  const ctx: CheckContext = { lanePlatforms: { [run.lane]: lanePlatforms } };
  let prompt = first;
  let errors: string[] = [];
  const purpose = run.replan ? "order_replan" : "order_plan";
  for (let attempt = 1; attempt <= 2; attempt++) {
    const res = await runAgent(agentDepsOf(deps), {
      purpose,
      sourceId: order.order_id,
      orderId: order.order_id,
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
    if (res.outcome !== "success") throw stopped(new PlanningFailed(`the ${laneOf(run.lane).label} planner stopped: ${describeStop(res)}`), res);
    const raw = ModelPlan.safeParse(res.output);
    // F6: anchors that cite lines become word ids before any check.
    const parsed = raw.success ? { ...raw, data: anchorWords(raw.data, order, lines) } : raw;
    if (parsed.success) {
      errors = run.replan ? keepErrors(parsed.data, run.replan.previous) : [];
      // A dry numbering for the checks; real numbers go only to output that passes.
      let dry = 1000;
      const trial = toPlanPieces(order, run.lane, parsed.data, () => dry++, run.replan?.previous);
      // QA M1: each piece's own errors, so a second failure can drop only the bad pieces.
      // F2: a piece its videos' speech can't fill on any of its platforms is refused too.
      const bad = trial.map((p) => [...pieceErrors(p, order, ctx).filter((e) => !e.includes("piece_id")), ...speechErrors(p, order, lines)]);
      const whole = errors.length;
      errors.push(...bad.flat());
      const made = trial.reduce((n, p) => n + expandedIds(p).length, 0);
      if (made > run.room) errors.push(`${made} pieces is more than the ${run.room} this order has room for`);
      if (run.director) {
        if (parsed.data.shoot_list.length === 0) errors.push("director mode: return a shoot list of the live parts to film");
        if (trial.length > 0) errors.push("director mode: no pieces yet, only the shoot list");
      } else if (trial.length === 0 && !run.replan) {
        errors.push("no pieces: plan at least one piece for the asks");
      }
      if (errors.length === 0) {
        const fit = fitToSpeech(toPlanPieces(order, run.lane, parsed.data, next, run.replan?.previous), order, lines);
        return {
          pieces: fit.pieces,
          shootList: run.director ? toShootList(order, run.lane, parsed.data, next) : [],
          questions: parsed.data.questions,
          deferred: parsed.data.deferred,
          shortened: fit.notes,
          lessons,
        };
      }
      // QA M1: the second try still has bad pieces, but the rest are fine and nothing else broke: keep the good ones, skip the bad.
      const onlyPieces = whole === 0 && errors.length === bad.flat().length && !run.director;
      const good = parsed.data.pieces.filter((_, i) => bad[i]!.length === 0);
      if (attempt === 2 && onlyPieces && good.length > 0) {
        const fit = fitToSpeech(toPlanPieces(order, run.lane, { ...parsed.data, pieces: good }, next, run.replan?.previous), order, lines);
        return {
          pieces: fit.pieces,
          shootList: [],
          questions: parsed.data.questions,
          deferred: parsed.data.deferred,
          skipped: [skipNote(laneOf(run.lane).label, bad.flat())],
          shortened: fit.notes,
          lessons,
        };
      }
    } else {
      errors = parsed.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`);
    }
    prompt = `${prompt}\n\n# Your previous output failed its checks\n${errors.map((e) => `- ${e.replace(/piece 10\d\d/g, "a piece")}`).join("\n")}\nReturn a corrected plan.`;
  }
  const said = errors.map((e) => renumberDry(e, opts.firstN));
  throw new LaneFailed(`the ${laneOf(run.lane).label} planner's output failed its checks twice: ${said.slice(0, 5).join("; ")}`, said);
}

// ---- The plan version, the price and the card ---------------------------------------

/** Each lane's generation budget left this month. */
async function remainingBudgets(deps: PlanDeps): Promise<Partial<Record<LaneId, number>>> {
  const [budgets, spend] = await Promise.all([budgetsNow({ db: deps.db, budgets: deps.config.budgets }), monthSpend({ db: deps.db, timeZone: deps.config.timezone })]);
  const out: Partial<Record<LaneId, number>> = {};
  for (const lane of LANE_IDS) out[lane] = Math.max(0, budgets.lanes[lane] - (spend.lanes[lane]?.budgetedUsd ?? 0));
  return out;
}

const dedupe = (xs: readonly string[]): string[] => [...new Set(xs.map((x) => x.trim()).filter(Boolean))];

/**
 * G4: the plan's questions, each once, at most MAX_CLARIFY, with only the
 * model's own choices (a "You decide" or "Skip" it wrote is dropped: Approve
 * already means that). A question left with no choice is still asked; Edit answers it.
 */
export function planQuestions(qs: readonly PlanQuestion[]): PlanQuestion[] {
  const seen = new Set<string>();
  const out: PlanQuestion[] = [];
  for (const q of qs) {
    const question = q.question.trim();
    if (!question || seen.has(question.toLowerCase())) continue;
    seen.add(question.toLowerCase());
    out.push({ question, options: ownChoices(q.options.map((o) => o.trim())).slice(0, MAX_OPTIONS) });
  }
  return out.slice(0, MAX_CLARIFY);
}

/** Sends the G0 card; a Telegram failure never fails the order (the reconciler resends, app/order-jobs.ts). */
export async function trySendCard(deps: PlanDeps, order: OrderV1, plan: Plan): Promise<boolean> {
  try {
    await sendPlanCard(deps, order, plan);
    return true;
  } catch (err) {
    console.error(`Order ${order.seq}: the plan card didn't go out (it is resent on the next pass): ${errorText(err)}`);
    return false;
  }
}

/**
 * Prices, checks and saves a plan version: plans/v{n}.json and order.json in
 * R2; then in one transaction the order_plans row, the move to plan_review and
 * the G0 gate; then the estimate in the ledger and the card. A plan that
 * breaks the contract is never saved. An order killed meanwhile throws OrderGone.
 */
export async function savePlanVersion(deps: PlanDeps, order: OrderV1, draft: Plan, note: string | null): Promise<Plan> {
  const priced = pricePlan(draft, order.sources, await remainingBudgets(deps), order.brief.toggles.rush, await sharesFromLedger(deps.db));
  const plan = Plan.parse(priced.plan);
  const lanes = [...plan.pieces.map((p) => p.lane), ...plan.shoot_list.map((s) => s.lane)];
  const v = validateOrder({ ...order, plan }, { lanePlatforms: await lanePlatformsOf(deps.config, lanes) });
  if (!v.ok) throw new PlanningFailed(`plan v${plan.version} breaks the order contract: ${v.errors.slice(0, 5).join("; ")}`);
  const pieces = pieceCount(plan);
  if (pieces > deps.config.orders.maxPieces) throw new PlanningFailed(`plan v${plan.version} has ${pieces} pieces; an order makes at most ${deps.config.orders.maxPieces}`);
  const key = planKey(order.order_id, plan.version);
  await putJson(deps.blobs, key, plan);
  const saved = await deps.db.transaction(async (tx) => {
    // Killed meanwhile: the move fails and nothing is written.
    if (!(await moveOrder(tx, order.order_id, "plan_review", { planVersion: plan.version }))) return false;
    await tx
      .insert(orderPlans)
      .values({ orderId: order.order_id, version: plan.version, r2Key: key, madeBy: plan.made_by, note, estUsd: plan.est_usd_total })
      .onDuplicateKeyUpdate({ set: { r2Key: key, estUsd: plan.est_usd_total } });
    await openGate(tx, { laneId: order.lane, kind: "order_plan", subjectRef: order.order_id });
    return true;
  });
  if (!saved) throw new OrderGone(`order ${order.seq} is no longer being planned`);
  await putJson(deps.blobs, orderJsonKey(order.order_id), { ...order, plan });
  await writeEstimate(deps.db, order.order_id, plan.version, priced);
  await trySendCard(deps, order, plan);
  await logStep(deps.db, { orderId: order.order_id, step: "plan", outcome: `v${plan.version} out for review` });
  return plan;
}

/** A message to Rye that never throws: Telegram being down must not change what happened. */
async function tell(deps: PlanDeps, text: string): Promise<void> {
  await deps.messenger.send(text).catch((err) => console.error(`Couldn't tell Rye "${text.slice(0, 80)}": ${errorText(err)}`));
}

export type PlanOptions = { jobKey?: string; signal?: AbortSignal; now?: Date };

/**
 * The plan step's job: the router, each lane's planner, then plan v1 and its
 * card. With a thin brief, the router's questions go out first and the job
 * ends; the next plan job plans with the answers. A failure fails the order at
 * "plan" and tells Rye. Returns the plan, or null when nothing was saved.
 */
export async function planOrder(deps: PlanDeps, orderId: string, opts: PlanOptions = {}): Promise<Plan | null> {
  const row = await getOrder(deps.db, orderId);
  if (!row || row.planVersion > 0) return null;
  if (row.status === "understanding") await transitionOrder(deps.db, orderId, "planning");
  else if (row.status !== "planning") return null;
  try {
    const clarify = await clarifyOf(deps.db, orderId);
    if (clarify && !clarifyDone(clarify, opts.now)) return null;
    const order = await buildOrderSheet(deps.db, deps.blobs, orderId);
    const lines = await linesOf(deps.blobs, order);
    const answers = answerLines(clarify);
    // G4 (answer 4c): no questions before a plan unless the router can't route at all
    // (no lane, or no idea what to make); the planner asks what it can't settle on the plan card.
    const mayClarify = !clarify;
    const route: RouteOutput = await routeOrder({ agent: agentDepsOf(deps), config: deps.config }, order, lines, { ...opts, answers, mayClarify });
    if (mayClarify && route.clarify.length > 0) {
      await askClarify(deps.db, deps.messenger, orderId, row.seq, route.clarify, opts.now);
      return null;
    }
    const director = order.sources.length === 0;
    let n = 0;
    const next = () => ++n;
    const pieces: PlanPiece[] = [];
    const shootList: ShootItem[] = [];
    const questions: PlanQuestion[] = [];
    const deferred: string[] = [...route.deferred];
    let used: UsedLesson[] = [];
    // First orders: fewer pieces and platforms until the Studio has a few approved orders.
    const limits = await planLimits(deps.db, deps.config.orders, orderId);
    const notes: string[] = limits.note ? [limits.note] : [];
    const lanes = routedLanes(route);
    for (const lane of lanes) {
      const room = limits.maxPieces - pieces.reduce((k, p) => k + p.count, 0);
      // QA M1: one lane's planner failing twice skips that lane, with a note on the card; the rest is planned.
      let out: LaneResult;
      try {
        out = await planLane(deps, order, { lane, groups: route.groups.filter((g) => g.lane === lane), director, answers, room, maxPlatforms: limits.maxPlatforms }, lines, next, { ...opts, firstN: n + 1 });
      } catch (err) {
        if (!(err instanceof LaneFailed) || lanes.length < 2) throw err;
        notes.push(skipNote(laneOf(lane).label, err.reasons));
        continue;
      }
      pieces.push(...capPlatforms(out.pieces, limits.maxPlatforms));
      shootList.push(...out.shootList);
      questions.push(...out.questions);
      deferred.push(...out.deferred);
      notes.push(...(out.skipped ?? []), ...(out.shortened ?? []));
      used = mergeUsed(used, out.lessons ?? []);
    }
    if (pieces.length === 0 && shootList.length === 0 && notes.some((x) => !x.startsWith("First orders:"))) throw new PlanningFailed(`every lane's planner failed: ${notes.join("; ")}`);
    const draft: Plan = {
      version: 1,
      made_by: "planner",
      mode: director ? "director" : "pieces",
      shoot_list: shootList,
      notes,
      pieces,
      questions: planQuestions(questions),
      deferred: dedupe(deferred),
      est_usd_total: 0,
      est_ready_minutes: 0,
      lessons_used: used,
    };
    const saved = await savePlanVersion(deps, order, draft, null);
    // G3: the answers this plan used are kept, so a lessons run can learn them. Losing them never fails the plan.
    await keepAnswers(deps.db, orderId, lanes, clarify, opts.now).catch((err) => console.error(`Order ${row.seq}: Rye's answers weren't kept: ${errorText(err)}`));
    return saved;
  } catch (err) {
    if (opts.signal?.aborted) throw err;
    // Out of budget: the order waits in planning and its job defers to the budget's window (red team M3). Never a failure.
    if (err instanceof BudgetExceeded) throw err;
    if (err instanceof OrderGone) {
      await tell(deps, `Order ${row.seq} was killed while it was being planned; its plan was not saved.`);
      return null;
    }
    await failOrder(deps.db, orderId, "plan", errorText(err));
    await logStep(deps.db, { orderId, step: "plan", outcome: "failed" });
    await tell(deps, `Order ${row.seq}: planning failed: ${errorText(err)}. /order ${row.seq} shows where it stands.`);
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
    let n = Math.max(0, ...previous.pieces.map((p) => p.n), ...previous.shoot_list.map((s) => s.n));
    const next = () => ++n;
    const lanes = [...new Set([...previous.pieces.map((p) => p.lane), ...previous.shoot_list.map((s) => s.lane)])];
    const kept: PlanPiece[] = [];
    const shootList: ShootItem[] = [];
    const questions: PlanQuestion[] = [];
    const deferred: string[] = [...previous.deferred];
    const director = previous.mode === "director";
    const limits = await planLimits(deps.db, deps.config.orders, orderId);
    const cardLines: string[] = limits.note ? [limits.note] : [];
    let used: UsedLesson[] = [];
    for (const lane of lanes) {
      const mine = previous.pieces.filter((p) => p.lane === lane);
      const videos = [...new Set(mine.flatMap((p) => p.sources.map((s) => order.sources.find((o) => o.source_id === s.source_id)?.n ?? 0)))].filter(Boolean);
      const groups: RouteGroup[] = [{ lane, series: mine[0]?.series ?? null, ask: "Rye's plan so far, changed by his note", videos: videos.length ? videos : order.sources.map((s) => s.n) }];
      const room = limits.maxPieces - kept.reduce((k, p) => k + p.count, 0);
      // QA M1: a lane whose replan fails twice keeps its last pieces as they were, with a note; the rest is replanned.
      let out: LaneResult;
      try {
        out = await planLane(deps, order, { lane, groups, replan: { previous: mine, note }, director, room, maxPlatforms: limits.maxPlatforms }, lines, next, { ...opts, firstN: n + 1 });
      } catch (err) {
        if (!(err instanceof LaneFailed) || lanes.length < 2) throw err;
        kept.push(...mine.filter((p) => p.status === "planned"));
        cardLines.push(skipNote(laneOf(lane).label, err.reasons, true));
        continue;
      }
      kept.push(...capPlatforms(out.pieces, limits.maxPlatforms));
      shootList.push(...out.shootList);
      questions.push(...out.questions);
      deferred.push(...out.deferred);
      cardLines.push(...(out.skipped ?? []), ...(out.shortened ?? []));
      used = mergeUsed(used, out.lessons ?? []);
    }
    const keptNs = new Set(kept.map((p) => p.n));
    const dropped = previous.pieces.filter((p) => !keptNs.has(p.n)).map((p) => ({ ...p, status: "dropped" as const }));
    const pieces = [...kept, ...dropped].sort((a, b) => a.n - b.n);
    const draft: Plan = {
      version: previous.version + 1,
      made_by: "planner",
      mode: previous.mode,
      shoot_list: director ? shootList : [],
      // The last version's card notes were about it; this version's are its own.
      notes: [...previous.notes.filter((x) => !isCardNote(x)), `Rye: ${note}`, ...cardLines],
      pieces,
      questions: planQuestions(questions),
      deferred: dedupe(deferred),
      est_usd_total: 0,
      est_ready_minutes: 0,
      lessons_used: used,
    };
    return await savePlanVersion(deps, order, draft, note);
  } catch (err) {
    if (opts.signal?.aborted) throw err;
    if (err instanceof BudgetExceeded) throw err;
    if (err instanceof OrderGone) {
      await tell(deps, `Order ${row.seq} was killed during the replan, so plan v${row.planVersion + 1} was not saved and has no estimate.`);
      return null;
    }
    await failOrder(deps.db, orderId, "plan", errorText(err));
    await logStep(deps.db, { orderId, step: "plan", outcome: "failed" });
    await tell(deps, `Order ${row.seq}: the replan failed: ${errorText(err)}. /order ${row.seq} shows where it stands.`);
    return null;
  }
}
