// The lane-aware Director (M1 plan 1.4b; WP 1.4): one run per piece writes
// the model part of its EDL from the piece's moments, in the lane's grammar
// and brand kit. Code fills the times from the words, runs Check, and retries
// once with the errors; a second failure writes the fallback EDL, so a piece
// always arrives. Revise turns a Redo note (or the critic's fixes) into EDL
// ops, applied by applyEdlOps and checked again.
//
// Lane walls: the run loads one lane's learning docs (kayfabe only in Divine
// Union), its kit, its edit lessons, and only the piece's own moments.
// Live spine: segments only from the moments; fills only from the plan's
// fill intents, as placeholders.
import { and, desc, eq, inArray, ne } from "drizzle-orm";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { FINAL_STOPS, describeStop, runAgent, stopped, type AgentDeps, type AgentResult, type AgentRunner } from "../../shared/agent.ts";
import { FileBrandKits, motionsFor, templateCatalog, type BrandKit, type BrandKits } from "../../shared/brand.ts";
import { getJson, putJson, type BlobStore } from "../../shared/blob.ts";
import type { Config } from "../../shared/config.ts";
import { plainJsonSchema } from "../../shared/contract.ts";
import type { Db } from "../../shared/db/client.ts";
import { edls, pieces } from "../../shared/db/schema.ts";
import { Edl, EdlOps, MAX_HOLD_MS, ModelEdl, edlKey, locate, type EdlMaker, type EdlOp, type WordIndex } from "../../shared/edl.ts";
import { editProfileFor } from "../../shared/edit-profiles.ts";
import { paidCallKey } from "../../shared/jobs.ts";
import { errorText } from "../../shared/notify.ts";
import { lanePrompt, loadLearningDocs } from "../../shared/learning-docs.ts";
import { lessonText, lessonsFor, recordLessonsUsed, usedLessons, type Lesson } from "../../shared/lessons.ts";
import { latestNotes, latestNotesSection } from "../../shared/feedback-events.ts";
import { orderBrief } from "../10-plan/clarify.ts";
import type { LaneId } from "../../shared/lanes.ts";
import type { Messenger } from "../../shared/messenger.ts";
import type { Fill, OrderV1, Protect } from "../../shared/order-contract.ts";
import { getPiece, type PieceRow } from "../../shared/pieces.ts";
import { bedAsset, bedAssetId, bedFor, countBedUse, libraryOf, moodsIn, musicAsk, parseBedId, type BedRow, type MusicAsk } from "../../shared/beds.ts";
import { PROFILES, type PlatformId } from "../../shared/platforms.ts";
import { setPieceEdlVersion } from "../../shared/status.ts";
import { DATA_RULE, fence } from "../10-plan/route.ts";
import { buildOrderSheet } from "../10-plan/plan.ts";
import { momentsOfPiece, wordsOfOrder, type MomentRow } from "../11-mine/mine.ts";
import { CHECK_RULES, PAD_MARGIN_SEC, checkEdl, keepInherited, type CheckContext, type CheckMoment, type PostedPrint } from "./check.ts";
import { postedPrints } from "./posted.ts";
import { fallbackModel } from "./fallback.ts";
import { applyEdlOps } from "./ops.ts";
import { BadAnchors, buildEdl, toModel, type EdlMeta } from "./times.ts";

// F8 (live order 2, 2026-12-06): a Short's first Director pass cost $0.56 (two
// runs), and a revise stopped on its $0.30 cap after 2 turns at $0.37, once
// batch A's brief, direction and latest notes grew the prompts. A turn reads
// the whole prompt again, about $0.15 to $0.20 a turn for a Short at Opus-class
// prices, and a run takes 2 or 3 turns. The caps leave about twice that.
// stations/10-plan/estimate.ts RUN_CAPS_USD prices runs from these (a test
// keeps them equal).
/** The hold fields the EDL caps at MAX_HOLD_MS: a held beat, a moment's end hold, a protected pause. */
const HOLD_KEYS = new Set(["hold_after_ms", "end_hold_ms"]);

/**
 * F12: a hold the Director asks for past MAX_HOLD_MS is trimmed to it before the schema
 * reads the output. Order 2's last Redo asked for hold_after_ms over 10000; the schema
 * refused the whole edit twice and the piece was left with no video and no Redo left.
 * A long hold is a taste choice with a hard ceiling, so the ceiling is applied, not fought.
 */
export function clampHolds(value: unknown, inPause = false): unknown {
  if (Array.isArray(value)) return value.map((v) => clampHolds(v, inPause));
  if (!value || typeof value !== "object") return value;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    const capped = (HOLD_KEYS.has(k) || (inPause && k === "ms")) && typeof v === "number" && v > MAX_HOLD_MS;
    out[k] = capped ? MAX_HOLD_MS : clampHolds(v, k === "protected_pauses" || (inPause && k !== "ms"));
  }
  return out;
}

export const DIRECT_CAPS = { maxTurns: 6, maxBudgetUsd: 1.0 } as const;
export const DIRECT_LONG_CAPS = { maxTurns: 6, maxBudgetUsd: 2.5 } as const;
export const REVISE_CAPS = { maxTurns: 4, maxBudgetUsd: 0.8 } as const;
const LONG_FORMATS = new Set(["longform", "episode"]);

export type DirectDeps = { db: Db; blobs: BlobStore; agent: AgentRunner; config: Config; messenger?: Messenger; kits?: BrandKits };
export type DirectOptions = { jobKey?: string; signal?: AbortSignal; now?: Date };

export class DirectFailed extends Error {}

/** F8: a Director or revise run that ended without an answer; outcome says how (a FINAL_STOPS one is never retried). */
export class DirectStopped extends DirectFailed {
  readonly outcome: AgentResult["outcome"];
  constructor(message: string, outcome: AgentResult["outcome"]) {
    super(message);
    this.outcome = outcome;
  }
}

/** F8: why a run stopped, in Rye's words. */
export function plainStop(outcome: AgentResult["outcome"]): string {
  if (outcome === "error_max_budget_usd") return "it reached its spending cap";
  if (outcome === "error_max_turns") return "it ran out of turns";
  if (outcome === "error_max_structured_output_retries") return "it couldn't put its answer in the right shape";
  if (outcome === "timed_out") return "it took too long";
  return "it was stopped";
}

const agentDepsOf = (d: DirectDeps): AgentDeps => ({ db: d.db, agent: d.agent, dailyBudgetUsd: d.config.dailyClaudeBudgetUsd, timeZone: d.config.timezone, budgets: d.config.budgets, blobs: d.blobs });
const kitsOf = (d: DirectDeps): BrandKits => d.kits ?? new FileBrandKits(d.config.docsDir);

/** The piece spec fields the Director reads (the plan piece as approved). */
export type DirectSpec = {
  intent: string;
  format: string;
  length_sec: { min: number; max: number };
  platforms: PlatformId[];
  hook_variants: number;
  check?: { turn: string; payoff: string; moment: string; motif: string };
  fills?: Fill[];
  protect?: Protect[];
  sources: { source_id: string }[];
  /** G5: the planner's line on how this piece is cut, from Rye's brief. Missing on pieces planned before it. */
  direction?: string;
};
const specOf = (row: PieceRow): DirectSpec => row.spec as unknown as DirectSpec;

// ---- Everything one piece's runs need ---------------------------------------------------

export type PieceScene = {
  piece: PieceRow;
  spec: DirectSpec;
  order: OrderV1;
  moments: MomentRow[];
  checkMoments: CheckMoment[];
  words: WordIndex;
  kit: BrandKit;
  sources: Edl["sources"];
  others: Edl[];
  /** What the lane posted in the last 90 days, for C21 (stations/12-direct/posted.ts). */
  posted: PostedPrint[];
  /** The lane's bed library (in it, on or off), and the music the piece gets (upgrades v2 item 6). */
  library: BedRow[];
  music: { silenceByDefault: boolean; ask: MusicAsk; moods: string[] };
};

/**
 * The bed the first edit gets, picked in code: none in a silence lane
 * (Divine Union) unless Rye's brief or plan notes ask for music; otherwise
 * favorites, then mood matches, then the least used. An empty library is none.
 */
export function bedOfScene(s: Pick<PieceScene, "library" | "music">): BedRow | null {
  return bedFor(s.library.filter((b) => b.active), s.music);
}

/** The model with code's bed in its sound (the kit's level), whatever the model wrote there. */
function withBed(model: ModelEdl, bed: BedRow | null, kit: BrandKit): ModelEdl {
  return { ...model, sound: { ...model.sound, bed: bed ? bedAssetId(bed.id) : null, bed_db: kit.sound.bed_db } };
}

/**
 * Rye's Redo note on the music, applied by code after the Director's ops
 * (cheap and certain): "no music" is none, "different music" the next best
 * bed, "add music" a bed when there is none. Null: the note says nothing of it.
 */
export function musicOps(s: Pick<PieceScene, "library" | "music" | "kit">, note: string, current: string | null): EdlOp[] {
  const ask = musicAsk(note);
  if (ask === null) return [];
  if (ask === "off") return current ? [{ op: "set_sound", set: { bed: null } }] : [];
  const currentId = current ? parseBedId(current) : null;
  if (ask === "on" && current) return [];
  const bed = bedFor(s.library.filter((b) => b.active), { silenceByDefault: false, ask, moods: s.music.moods, current: currentId });
  // Nothing else to swap to: the bed stays.
  if (!bed) return [];
  return [{ op: "set_sound", set: { bed: bedAssetId(bed.id), bed_db: s.kit.sound.bed_db } }];
}

/** "p02a" from "<orderId>-p02a": a short run name, so the app_state key stays inside its 64 characters. */
const pieceSuffix = (pieceId: string): string => pieceId.slice(pieceId.lastIndexOf("-") + 1);

const srcKey = (order: OrderV1, sourceId: string): string => `s${order.sources.find((s) => s.source_id === sourceId)?.n ?? 0}`;

/** The newest EDL of a piece, or null. */
export async function latestEdl(db: Db, blobs: BlobStore, pieceId: string): Promise<Edl | null> {
  const [row] = await db.select().from(edls).where(eq(edls.pieceId, pieceId)).orderBy(desc(edls.version)).limit(1);
  return row ? Edl.parse(await getJson(blobs, row.r2Key)) : null;
}

/** The Director's guess on a piece's newest EDL, for its feedback row (1.7). Null for a fallback or no EDL. */
export async function approveOddsFor(db: Db, pieceId: string): Promise<number | null> {
  const [row] = await db.select({ odds: edls.approveOdds }).from(edls).where(eq(edls.pieceId, pieceId)).orderBy(desc(edls.version)).limit(1);
  return row?.odds ?? null;
}

export async function sceneOf(deps: DirectDeps, pieceId: string): Promise<PieceScene> {
  const piece = await getPiece(deps.db, pieceId);
  if (!piece) throw new DirectFailed(`piece ${pieceId} not found`);
  const order = await buildOrderSheet(deps.db, deps.blobs, piece.orderId);
  const spec = specOf(piece);
  // Lane wall: an angle counts only when it is one of this piece's own videos, synced with the moment's (a flagged sync is no sync).
  const own = new Set(spec.sources.map((x) => x.source_id));
  const groupOf = (id: string): string | null => {
    const src = order.sources.find((x) => x.source_id === id);
    return src?.sync && !src.sync.flagged ? src.sync.group : null;
  };
  const moments = (await momentsOfPiece(deps.db, pieceId)).map((m) => ({ ...m, angles: (m.angles ?? []).filter((a) => own.has(a) && groupOf(m.sourceId) !== null && groupOf(a) === groupOf(m.sourceId)) }));
  if (moments.length === 0) throw new DirectFailed(`piece ${pieceId} has no moments to cut`);
  const ids = new Set(moments.flatMap((m) => [m.sourceId, ...m.angles]));
  const words = await wordsOfOrder(deps.blobs, order, ids);
  const kit = await kitsOf(deps).kitFor(piece.lane as LaneId, piece.series);
  const sources: Edl["sources"] = {};
  for (const id of ids) {
    const s = order.sources.find((x) => x.source_id === id);
    if (s) sources[`s${s.n}`] = { source_id: id, sync_group: groupOf(id), offset_sec: s.sync?.offset_sec ?? 0, drift_ppm: s.sync?.drift_ppm ?? 0 };
  }
  const checkMoments = moments.map((m) => ({ src: srcKey(order, m.sourceId), in_word: m.wordFrom, out_word: m.wordTo, end_hold_ms: m.endHoldMs, angles: m.angles.map((a) => srcKey(order, a)) }));
  const siblings = await deps.db
    .select({ id: pieces.id })
    .from(pieces)
    .where(and(eq(pieces.orderId, piece.orderId), eq(pieces.lane, piece.lane), ne(pieces.id, pieceId), inArray(pieces.status, ["making", "in_review", "approved", "redo"])));
  const others = (await Promise.all(siblings.map((s) => latestEdl(deps.db, deps.blobs, s.id)))).filter((e): e is Edl => e !== null);
  const posted = await postedPrints(deps, piece.lane, pieceId);
  // Music beds: the lane's library, the kit's default, and whatever Rye's brief and plan notes say of music.
  const library = await libraryOf(deps.db, piece.lane as LaneId);
  const said = [order.brief.text, order.brief.transcript, ...(order.plan?.notes ?? [])].join("\n");
  const music = {
    silenceByDefault: kit.sound.bed_default === "silence",
    ask: musicAsk(said),
    moods: moodsIn([spec.intent, spec.check?.turn, spec.check?.payoff, spec.check?.moment, spec.check?.motif].filter(Boolean).join("\n")),
  };
  return { piece, spec, order, moments, checkMoments, words, kit, sources, others, posted, library, music };
}

const checkContext = (s: PieceScene, now?: Date): CheckContext => ({
  words: s.words,
  kit: s.kit,
  piece: { length_sec: s.spec.length_sec, platforms: s.spec.platforms, fills: s.spec.fills ?? [], protect: s.spec.protect ?? [], sources: s.spec.sources.map((x) => x.source_id), direction: s.spec.direction ?? "" },
  moments: s.checkMoments,
  windows: null,
  others: s.others,
  posted: s.posted,
  beds: s.library.map((b) => bedAssetId(b.id)),
  ...(now ? { now } : {}),
});

function metaOf(s: PieceScene, version: number, madeBy: EdlMaker, bedId: string | null = null): EdlMeta {
  // The bed the edit names, as an asset (Check C10); a name that isn't in the library lists nothing, and Check says so.
  const bed = bedId ? s.library.find((b) => bedAssetId(b.id) === bedId) : undefined;
  return {
    piece_id: s.piece.id,
    order_id: s.piece.orderId,
    lane: s.piece.lane as LaneId,
    series: s.piece.series,
    version,
    made_by: madeBy,
    recipe: { direct: "direct@1", brand: s.kit.ref, check: CHECK_RULES, mine: "mine@1" },
    fps: 30,
    sources: s.sources,
    assets: [...s.kit.assets.map((a) => ({ ...a })), ...(bed ? [bedAsset(bed)] : [])],
  };
}

// ---- The prompt -----------------------------------------------------------------------

/** Room before a word and after another, in ms: how far a pad may reach without touching a neighbour. */
function room(words: WordIndex, first: string, last: string): { before: number; after: number } {
  const a = words.get(first);
  const b = words.get(last);
  const p = words.prev(first);
  const n = words.next(last);
  const ms = (x: number) => Math.max(0, Math.floor((x - PAD_MARGIN_SEC) * 1000));
  return { before: a && p ? ms(a.start - p.end) : 999, after: b && n ? ms(n.start - b.end) : 999 };
}

/** The moments as word-tagged lines, one line of context either side. */
export function momentBlock(s: PieceScene): string {
  return s.checkMoments
    .map((m, i) => {
      const row = s.moments[i]!;
      const r = room(s.words, m.in_word, m.out_word);
      const own = s.words.of(m.src);
      const lineK = (id: string) => Number(/:L(\d+)$/.exec(s.words.get(id)?.line ?? "")?.[1] ?? 0);
      const from = lineK(m.in_word) - 1;
      const to = lineK(m.out_word) + 1;
      const inRange = own.filter((w) => {
        const k = lineK(w.id);
        return k >= from && k <= to;
      });
      const lines = new Map<string, string[]>();
      for (const w of inRange) lines.set(w.line, [...(lines.get(w.line) ?? []), `[${w.id.split(":")[1]}]${w.text}`]);
      const speaker = (line: string) => inRange.find((w) => w.line === line)?.speaker ?? 0;
      const head = `moment ${i + 1} (video ${m.src.slice(1)}, ${m.src}): ${m.in_word}-${m.out_word}, room before ${r.before} ms, after ${r.after} ms, end hold ${m.end_hold_ms} ms, stands alone: ${row.strangerOk === false ? "no" : "yes"}${row.angles?.length ? `, other angles: ${row.angles.map((a) => srcKey(s.order, a)).join(", ")}` : ""}`;
      return `${head}\n${[...lines].map(([line, ws]) => `${line} S${speaker(line)}: ${ws.join(" ")}`).join("\n")}`;
    })
    .join("\n\n");
}

const kitLine = (kit: BrandKit): string =>
  [
    `pads ${kit.pad_ms.min} to ${kit.pad_ms.max} ms (or less when the room is less); fades 20 to 40 ms`,
    `average shot at least ${kit.cut_floor_sec} s; one shot size at most ${kit.shot_hold_ceiling_sec} s`,
    `captions ${kit.captions.style}, at most ${kit.captions.max_words} words, lead at most ${kit.captions.lead_frames} frames`,
    `motion durations ${kit.motion.durations.join(", ")} s; motions ${motionsFor(kit).join(", ")} (${kit.tone_ceiling} ceiling)`,
    `pause policy ${kit.pause_policy}; grade ${kit.grade.name}; voice ${kit.voice_preset}`,
    kit.disclosure_line ? `disclosure line: ${kit.disclosure_line}` : "no disclosure line",
    `end card: ${kit.end_card.required ? "required" : "optional"}${kit.end_card.text ? `, "${kit.end_card.text}"` : ""}`,
  ].join("\n");

export function platformLines(lane: LaneId, platforms: readonly PlatformId[]): string {
  return platforms
    .map((p) => {
      const pr = PROFILES[p];
      const e = editProfileFor(p, lane);
      const parts = [
        `${pr.label}, renders ${pr.aspect} (takes ${pr.aspectsAccepted.join(", ")})`,
        `${pr.durationSec.min}-${pr.durationSec.max} s`,
        e.slot ? `hook slot ${e.slot}` : null,
        `aim ${e.lengthSec.min}-${e.lengthSec.max} s`,
        `endings: ${e.endings.join(", ")}`,
        e.onscreenText ? "on-screen text required" : null,
        e.recaptionOf ? `may re-caption ${e.recaptionOf}` : null,
        e.note,
      ].filter(Boolean);
      return `- ${p}: ${parts.join("; ")}`;
    })
    .join("\n");
}

async function editLessons(db: Db, lane: LaneId, platforms: readonly PlatformId[]): Promise<Lesson[]> {
  const seen = new Map<number, Lesson>();
  for (const platform of platforms.length ? platforms : [null]) for (const l of await lessonsFor(db, { lane, stage: "edit", platform })) seen.set(l.id, l);
  return [...seen.values()];
}

export async function buildDirectPrompt(deps: DirectDeps, s: PieceScene, promptFile = "direct.md") {
  const lane = s.piece.lane as LaneId;
  const docs = await loadLearningDocs(deps.db, deps.config.docsDir, lane);
  const lessons = await editLessons(deps.db, lane, s.spec.platforms);
  // G1: Rye's notes on edits no lessons run has folded in yet, for this piece's platforms.
  const notes = await latestNotes(deps.db, { lane, stages: ["edit"], platforms: s.spec.platforms });
  const direction = s.spec.direction?.trim() ?? "";
  const fills = (s.spec.fills ?? []).map((f, i) => `- intent ${i}: ${f.kind} ${f.anchor ? `over ${f.anchor.from}-${f.anchor.to}` : "(no anchor)"}: ${f.show}. Why: ${f.why}. Sources: ${f.sources.join(", ")}`);
  const protect = (s.spec.protect ?? []).map((p) => `- ${p.kind.replace(/_/g, " ")}: ${p.from}-${p.to}`);
  const sections = [
    DATA_RULE,
    ...docs.sections.flatMap((x) => [x.heading, x.body]),
    `# Brand kit (${s.kit.ref}, ${s.kit.status}: ${s.kit.direction})`,
    kitLine(s.kit),
    "# Beats and templates",
    templateCatalog(s.kit),
    "# Lessons from Rye's earlier edits",
    lessons.length ? lessons.map((l) => `- ${l.platform ? `[${l.platform}] ` : ""}${lessonText(l, "Rye's own words")}`).join("\n") : "(no lessons yet)",
    ...latestNotesSection(notes),
    "# Rye's brief for the order",
    fence("brief", await orderBrief(deps.db, s.order)),
    `# The piece ${s.piece.id}`,
    fence(
      "piece",
      [
        `${s.piece.format}, ${s.spec.length_sec.min}-${s.spec.length_sec.max} s, ${s.spec.hook_variants} hook variants at least. ${s.spec.intent}`,
        s.spec.check ? `Turn: ${s.spec.check.turn}. Payoff: ${s.spec.check.payoff}. Moment: ${s.spec.check.moment}. Motif: ${s.spec.check.motif}.` : "",
        direction ? `Direction: ${direction}` : "",
      ]
        .filter(Boolean)
        .join("\n"),
    ),
    "# Fill intents (the only fills allowed; placeholders in M1)",
    fills.length ? fills.join("\n") : "(none planned)",
    "# Protected ranges (no fill over these)",
    protect.length ? protect.join("\n") : "(none)",
    "# Moments, in outline order",
    fence("moments", momentBlock(s)),
    "# Platforms (one version each)",
    platformLines(lane, s.spec.platforms),
    "# Faces",
    "Face positions arrive with the enhance station (1.3); frame auto until then.",
    // Only with a bed library, so a lane without beds reads the prompt it always has.
    ...(s.library.length ? ["# Music bed", "Code sets sound.bed and sound.bed_db from the lane's bed library and Rye's notes. Leave both as they are."] : []),
  ];
  const systemPrompt = lanePrompt(await readFile(path.join(deps.config.promptsDir, promptFile), "utf8"), docs);
  return { systemPrompt, prompt: sections.join("\n\n"), lessons: usedLessons(lessons) };
}

// ---- Saving ------------------------------------------------------------------------------

/** Another writer took this version first (a second Redo, a critic fix): nothing of this one was saved. */
export class VersionTaken extends Error {}

const isDuplicate = (err: unknown): boolean => {
  const e = err as { code?: string; cause?: { code?: string } } | null;
  return e?.code === "ER_DUP_ENTRY" || e?.cause?.code === "ER_DUP_ENTRY";
};

/**
 * Writes a new EDL version. The edls row claims the version number first
 * (its primary key); only the claimant writes edl-v{n}.json, inside the same
 * transaction, so a writer that loses the race never overwrites the winner's
 * blob, and a blob that fails to write leaves no row. Throws VersionTaken.
 */
export async function saveEdl(deps: Pick<DirectDeps, "db" | "blobs">, edl: Edl, note: string | null = null): Promise<Edl> {
  const parsed = Edl.parse(edl);
  const key = edlKey(parsed.order_id, parsed.piece_id, parsed.version);
  await deps.db.transaction(async (tx) => {
    try {
      await tx.insert(edls).values({
        pieceId: parsed.piece_id,
        version: parsed.version,
        r2Key: key,
        madeBy: parsed.made_by,
        checkOk: parsed.check.ok,
        errors: parsed.check.errors,
        warnings: parsed.check.warnings,
        approveOdds: parsed.approve_odds,
        note,
      });
    } catch (err) {
      if (isDuplicate(err)) throw new VersionTaken(`piece ${parsed.piece_id} became v${parsed.version} first`);
      throw err;
    }
    await putJson(deps.blobs, key, parsed);
    await setPieceEdlVersion(tx, parsed.piece_id, parsed.version);
  });
  return parsed;
}

const issues = (e: z.ZodError): string[] => e.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`);

/** The model part as a checked EDL, or the errors that keep it from being one. */
function assemble(s: PieceScene, model: ModelEdl, version: number, madeBy: EdlMaker, now?: Date): { edl: Edl; errors: string[] } {
  try {
    const edl = buildEdl(model, metaOf(s, version, madeBy, model.sound.bed), s.words, s.checkMoments);
    const check = checkEdl(edl, checkContext(s, now));
    return { edl: { ...edl, check }, errors: check.errors };
  } catch (err) {
    if (err instanceof BadAnchors) return { edl: null as unknown as Edl, errors: err.errors };
    throw err;
  }
}

// ---- Direct -------------------------------------------------------------------------------

/**
 * The piece's EDL v(n+1): the Director's run, Check, one retry with the
 * errors, then the fallback. Times never come from the model.
 */
export async function directPiece(deps: DirectDeps, pieceId: string, opts: DirectOptions = {}): Promise<Edl> {
  const s = await sceneOf(deps, pieceId);
  const version = s.piece.edlVersion + 1;
  const long = LONG_FORMATS.has(s.piece.format);
  // The bed is code's pick, the same for the Director's edit and the fallback.
  const bed = bedOfScene(s);
  const before = s.piece.edlVersion > 0 ? ((await latestEdl(deps.db, deps.blobs, pieceId))?.sound.bed ?? null) : null;
  const save = async (edl: Edl, note: string | null = null) => {
    const saved = await saveEdl(deps, edl, note);
    await countNewBed(deps.db, saved, before);
    return saved;
  };
  const { systemPrompt, prompt: first, lessons } = await buildDirectPrompt(deps, s);
  // G9: the order card names the lessons the Director used.
  await recordLessonsUsed(deps.db, s.piece.orderId, `direct-${pieceSuffix(s.piece.id)}`, lessons);
  let prompt = first;
  let errors: string[] = [];
  let stoppedBy: string | null = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    const res = await runAgent(agentDepsOf(deps), {
      purpose: "direct",
      sourceId: s.piece.orderId,
      orderId: s.piece.orderId,
      lane: s.piece.lane as LaneId,
      model: long ? deps.config.storyBrain.modelLong : deps.config.models.director,
      systemPrompt,
      prompt,
      jsonSchema: plainJsonSchema(ModelEdl),
      ...(long ? DIRECT_LONG_CAPS : DIRECT_CAPS),
      signal: opts.signal,
      ...(opts.jobKey ? { idempotencyKey: paidCallKey(opts.jobKey, `direct-${attempt}`) } : {}),
    });
    if (res.outcome !== "success") {
      // F8: a final stop (its cap, its turns) would only repeat: the fallback below makes the piece instead.
      if (FINAL_STOPS.has(res.outcome)) {
        stoppedBy = `the Director stopped before it finished (${plainStop(res.outcome)}; ${describeStop(res)})`;
        break;
      }
      throw stopped(new DirectStopped(`the Director stopped: ${describeStop(res)}`, res.outcome), res);
    }
    const parsed = ModelEdl.safeParse(clampHolds(res.output));
    if (parsed.success) {
      const built = assemble(s, withBed(parsed.data, bed, s.kit), version, "director", opts.now);
      if (built.errors.length === 0) return save(built.edl);
      errors = built.errors;
    } else errors = issues(parsed.error);
    prompt = `${first}\n\n# Your previous edit failed Check\n${errors.slice(0, 30).map((e) => `- ${e}`).join("\n")}\nReturn a corrected edit.`;
  }
  // Twice failed: the fallback, so a piece always arrives. Its own check result is saved and shown.
  const bedId = bed ? bedAssetId(bed.id) : null;
  let fb = fallbackModel({ lane: s.piece.lane as LaneId, platforms: s.spec.platforms, moments: s.checkMoments, kit: s.kit, words: s.words, bed: bedId });
  let built = assemble(s, fb.model, version, "fallback", opts.now);
  // QA M2: re-checked. An end card Check still refuses: the same fallback with no end card endings.
  if (built.errors.some((e) => e.startsWith("C25"))) {
    const plain = fallbackModel({ lane: s.piece.lane as LaneId, platforms: s.spec.platforms, moments: s.checkMoments, kit: s.kit, words: s.words, avoidEndCard: true, bed: bedId });
    const again = assemble(s, plain.model, version, "fallback", opts.now);
    if (again.errors.length < built.errors.length) [fb, built] = [plain, again];
  }
  const why = stoppedBy ?? `the Director's edit failed Check twice: ${errors.slice(0, 5).join("; ")}`;
  const check = { ...built.edl.check, warnings: [...fb.warnings, why, ...built.edl.check.warnings] };
  return save({ ...built.edl, check }, null);
}

/** One more use of the bed a new version names, when the version before it named another (the pick prefers the least used). */
async function countNewBed(db: Db, edl: Edl, before: string | null): Promise<void> {
  const id = edl.sound.bed && edl.sound.bed !== before ? parseBedId(edl.sound.bed) : null;
  if (id !== null) await countBedUse(db, id);
}

// ---- Revise and the critic's fixes ---------------------------------------------------------

/** A frame pin: an output time on the piece's master, and what Rye said there. Mapped to the segment, word and beats with locate() when 1.5's timeline isn't given. */
export type FramePin = { sec: number; note?: string; segment?: string; word?: string | null; beats?: string[] };

const ReviseOutput = z.object({ ops: EdlOps, approve_odds: z.number().min(0).max(1) });

export type ReviseResult = { ok: true; edl: Edl } | { ok: false; errors: string[]; taken?: boolean };

/** Ops applied to the newest EDL and checked; the new version saved, or the errors. */
async function applyAndSave(deps: DirectDeps, s: PieceScene, current: Edl, ops: readonly EdlOp[], madeBy: "revise" | "critic_fix", odds: number | null, note: string | null, now?: Date, dryRun = false): Promise<ReviseResult> {
  const applied = applyEdlOps(toModel(current), ops);
  if (!applied.ok) return { ok: false, errors: applied.errors };
  const assembled = assemble(s, { ...applied.model, approve_odds: odds ?? current.approve_odds ?? 0 }, s.piece.edlVersion + 1, madeBy, now);
  if (!assembled.edl) return { ok: false, errors: assembled.errors };
  // What the edit before already carried as a warning (a fallback's soft rules) stays one: the Redo keeps Rye's note.
  const check = keepInherited(assembled.edl.check, current.check);
  const built = { edl: { ...assembled.edl, check }, errors: check.errors };
  if (built.errors.length) return { ok: false, errors: built.errors };
  // M1 1.8: the critic tries its fixes one by one before saving the set that passes.
  if (dryRun) return { ok: true, edl: { ...built.edl, approve_odds: odds ?? current.approve_odds } };
  try {
    const saved = await saveEdl(deps, { ...built.edl, approve_odds: odds ?? current.approve_odds }, note);
    await countNewBed(deps.db, saved, current.sound.bed);
    return { ok: true, edl: saved };
  } catch (err) {
    // Two changes from the same version: the first one wins; this one was made against an EDL that is no longer the newest.
    if (err instanceof VersionTaken) return { ok: false, errors: [`${err.message}; this change was not applied`], taken: true };
    throw err;
  }
}

/**
 * Rye's Redo: the current EDL, his note and pins in; ops out; applied and
 * checked, with one retry. A second failure, or another edit taking the
 * version first, keeps the current version and answers with the errors
 * (never a silent fallback, which would drop his note). The revise job
 * (app/direct-jobs.ts) puts the piece back in review and tells Rye why.
 */
export async function reviseEdl(deps: DirectDeps, pieceId: string, redo: { note: string; pins?: readonly FramePin[]; /** M1 1.8: the critic's fixes, not Rye's note: a critic_fix version, and its own message. */ from?: "rye" | "critic" }, opts: DirectOptions = {}): Promise<ReviseResult> {
  const critic = redo.from === "critic";
  const s = await sceneOf(deps, pieceId);
  const current = await latestEdl(deps.db, deps.blobs, pieceId);
  if (!current) throw new DirectFailed(`piece ${pieceId} has no EDL to revise`);
  const pins = (redo.pins ?? []).map((p) => ({ ...(locate(current, s.words, p.sec) ?? {}), ...p }));
  const { systemPrompt, prompt: base, lessons } = await buildDirectPrompt(deps, s, "direct-revise.md");
  await recordLessonsUsed(deps.db, s.piece.orderId, `direct-${pieceSuffix(s.piece.id)}`, lessons);
  const first = [
    base,
    `# The current edit (v${current.version})`,
    JSON.stringify(toModel(current)),
    "# Rye's note",
    fence("note", redo.note),
    "# Pins",
    pins.length ? pins.map((p) => `- at ${p.sec.toFixed(2)} s: segment ${p.segment ?? "?"}, word ${p.word ?? "?"}, beats ${(p.beats ?? []).join(", ") || "none"}${p.note ? `: ${p.note}` : ""}`).join("\n") : "(none)",
  ].join("\n\n");
  let prompt = first;
  let errors: string[] = [];
  // Upgrades v2 item 6: "no music" or "different music" in Rye's note is applied by code, after the Director's ops.
  const music = critic ? [] : musicOps(s, redo.note, current.sound.bed);
  for (let attempt = 1; attempt <= 2; attempt++) {
    const res = await runAgent(agentDepsOf(deps), {
      purpose: "direct_revise",
      sourceId: s.piece.orderId,
      orderId: s.piece.orderId,
      lane: s.piece.lane as LaneId,
      model: deps.config.models.director,
      systemPrompt,
      prompt,
      jsonSchema: plainJsonSchema(ReviseOutput),
      ...REVISE_CAPS,
      signal: opts.signal,
      ...(opts.jobKey ? { idempotencyKey: paidCallKey(opts.jobKey, `revise-${attempt}`) } : {}),
    });
    if (res.outcome !== "success") throw stopped(new DirectStopped(`the Director's revise stopped: ${describeStop(res)}`, res.outcome), res);
    const parsed = ReviseOutput.safeParse(clampHolds(res.output));
    if (parsed.success) {
      const out = await applyAndSave(deps, s, current, [...parsed.data.ops, ...music], critic ? "critic_fix" : "revise", parsed.data.approve_odds, redo.note, opts.now);
      if (out.ok || out.taken) return out;
      errors = out.errors;
    } else errors = issues(parsed.error);
    prompt = `${first}\n\n# Your previous ops failed\n${errors.slice(0, 30).map((e) => `- ${e}`).join("\n")}\nReturn corrected ops.`;
  }
  // M1 1.8: the critic's fallback has no review to reopen (the piece is still making), so it tells Rye
  // itself, in its own words; Rye's Redo is reopened and told by its caller (app/direct-jobs.ts).
  if (critic) await deps.messenger?.send(`Piece ${pieceId}: the critic's fix didn't pass its checks, so v${current.version} stays and the piece comes to you as is. The critic said: ${redo.note}`).catch((err) => console.error(`Couldn't tell Rye: ${errorText(err)}`));
  return { ok: false, errors };
}

/** The critic's fix ops (1.8): applied and checked as a critic_fix version, or the errors and no new version. dryRun: applied and checked, nothing saved. */
export async function applyCriticFix(deps: DirectDeps, pieceId: string, ops: readonly EdlOp[], note: string | null = null, now?: Date, opts: { dryRun?: boolean; /** The version the critic judged: refused when it is no longer the newest. */ fromVersion?: number } = {}): Promise<ReviseResult> {
  const s = await sceneOf(deps, pieceId);
  const current = await latestEdl(deps.db, deps.blobs, pieceId);
  if (!current) throw new DirectFailed(`piece ${pieceId} has no EDL to fix`);
  if (opts.fromVersion !== undefined && current.version !== opts.fromVersion) return { ok: false, errors: [`the critic judged v${opts.fromVersion}; piece ${pieceId} is on v${current.version} now`], taken: true };
  return applyAndSave(deps, s, current, ops, "critic_fix", null, note, now, opts.dryRun ?? false);
}


