// The order contract, order/1: orders/{orderId}/order.json (M1 plan 2.1 and
// 1.2). 1.1 writes the sources and the brief; the planner (1.2) writes the
// plan; every order station reads it. validateOrder() is the one check: zod
// for the shape, then the rules zod can't say (platforms allowed for the
// format, lengths inside the strictest profile, sources that exist, ids).
import { z } from "zod";
import { FORMATS, StoredLaneId, laneOf, type Format, type LaneId } from "./lanes.ts";
import { PLATFORM_IDS, PROFILES, allowsFormat, maxLengthSec, type PlatformId } from "./platforms.ts";

export const ORDER_SCHEMA = "order/1";

/** Where an order's files live (lifecycle "keep"). */
export const orderJsonKey = (orderId: string): string => `orders/${orderId}/order.json`;
export const planKey = (orderId: string, version: number): string => `orders/${orderId}/plans/v${version}.json`;
export const pieceJsonKey = (orderId: string, pieceId: string): string => `orders/${orderId}/pieces/${pieceId}/piece.json`;

const Sync = z.object({
  group: z.string(),
  offset_sec: z.number(),
  drift_ppm: z.number(),
  confidence: z.number().min(0).max(1),
  flagged: z.boolean(),
});

export const OrderSource = z.object({
  source_id: z.string().min(1),
  /** 1-based, in the order Rye picked the files: "video 3". */
  n: z.number().int().min(1),
  filename: z.string(),
  duration_sec: z.number().min(0),
  camera: z.string().nullable(),
  recorded_at: z.string().nullable(),
  transcript_path: z.string().nullable(),
  audio_key: z.string().nullable(),
  proxy_key: z.string().nullable(),
  signals_key: z.string().nullable(),
  voice_tier: z.enum(["A", "B", "C"]).nullable(),
  sync: Sync.nullable(),
});
export type OrderSource = z.infer<typeof OrderSource>;

export const Toggles = z.object({ shorts: z.boolean(), longform: z.boolean(), rush: z.boolean() });

export const Brief = z.object({
  text: z.string(),
  voice_source_id: z.string().nullable(),
  /** The voice brief, transcribed. Empty without one. */
  transcript: z.string(),
  toggles: Toggles,
});

// ---- Live spine, AI fills (the Studio plan 2b) ----------------------------------
// On-screen talking is always live. Fills are laid over or between the real
// footage: planned here, shown at G0, executed by M2's 2.5.

export const FILL_KINDS = ["cutaway", "broll", "overlay", "transition", "illustrated_moment", "jumpcut_cover"] as const;
/** Where a fill comes from, cheapest and most real first. A fill lists the ones it would accept, in this order. */
export const FILL_SOURCES = ["library", "stock", "graphic", "still_parallax", "ai_image", "ai_video"] as const;
/** What a fill may never cover. reaction_hold: Divine Union's held reaction after a line. */
export const PROTECT_KINDS = ["punchline", "face_mid_line", "reaction_hold"] as const;

/** A transcript word id, s{n}:w{k} (shared/transcript-lines.ts). */
const WordId = z.string().regex(/^s\d+:w\d+$/, "a word id is s{n}:w{k}");
/** A range of one source's words, first to last. */
export const WordRange = z.object({ source_id: z.string().min(1), from: WordId, to: WordId });

export const Fill = z.object({
  /** The words it sits on or between. Null only in director mode, where nothing is filmed yet. */
  anchor: WordRange.nullable(),
  kind: z.enum(FILL_KINDS),
  /** What it shows. */
  show: z.string().min(1),
  /** Why it helps the piece. */
  why: z.string().min(1),
  /** The sources it would accept, in FILL_SOURCES order. */
  sources: z.array(z.enum(FILL_SOURCES)).min(1),
  /** A rough cost at the first source that would do. */
  est_usd: z.number().min(0),
});
export type Fill = z.infer<typeof Fill>;

export const Protect = WordRange.extend({ kind: z.enum(PROTECT_KINDS) });
export type Protect = z.infer<typeof Protect>;

/** The brief check (workflow scan W2): every piece names its turn, its payoff, one memorable moment and a recurring motif. */
export const BriefCheck = z.object({
  turn: z.string().min(1),
  payoff: z.string().min(1),
  moment: z.string().min(1),
  motif: z.string().min(1),
});

/** Director mode: a talking part Rye films live, and the fills the Studio makes around it. */
export const ShootItem = z.object({
  n: z.number().int().min(1),
  lane: StoredLaneId,
  series: z.string().nullable(),
  /** The piece this part is for. */
  intent: z.string().min(1),
  /** What to say, in Rye's words or close to them. */
  say: z.string().min(1),
  angle: z.string().min(1),
  /** Which phone (main, selfie, a second phone). */
  phone: z.string().min(1),
  place: z.string().min(1),
  length_sec: z.number().positive(),
  fills: z.array(Fill),
});
export type ShootItem = z.infer<typeof ShootItem>;

export const PlanPiece = z.object({
  piece_id: z.string().regex(/^[0-9A-Za-z]+-p\d{2}$/, "piece_id is <orderId>-pNN"),
  n: z.number().int().min(1),
  lane: StoredLaneId,
  series: z.string().nullable(),
  format: z.enum(FORMATS),
  intent: z.string().min(1),
  /** The miner fills this many pieces; ids p02a..p02c. */
  count: z.number().int().min(1).max(12),
  platforms: z.array(z.enum(PLATFORM_IDS)).min(1),
  length_sec: z.object({ min: z.number().positive(), max: z.number().positive() }),
  sources: z.array(z.object({ source_id: z.string().min(1), hint_lines: z.array(z.string()) })),
  adds: z.object({
    graphics: z.boolean(),
    broll: z.boolean(),
    voiceover: z.string().nullable(),
    music: z.boolean(),
    ai_shots: z.boolean(),
  }),
  hook_variants: z.number().int().min(1).max(3),
  post_window: z.object({ after: z.string(), before: z.string() }).nullable(),
  est_usd: z.number().min(0),
  status: z.enum(["planned", "dropped"]),
  deferred: z.array(z.string()),
  /** Its enhance spend would pass the lane's remaining budget: tier A only, not dropped (WP 1.2). */
  tier_a_only: z.boolean().default(false),
  /** The brief check (W2), shown on the G0 card. */
  check: BriefCheck,
  /** The fill intents over or between the live spine (plan 2b). Planned and shown in M1, made in M2. */
  fills: z.array(Fill).default([]),
  /** What no fill may cover: punchlines, faces mid-line, Divine Union's reaction holds. */
  protect: z.array(Protect).default([]),
  /**
   * G5 (Ask and Learn): the planner's one line on how this piece is cut, from
   * Rye's brief ("slow pace, hold the stare after the price"). The Director
   * follows it and says how in its EDL's direction; Check C28 looks. Empty: none.
   */
  direction: z.string().default(""),
});
export type PlanPiece = z.infer<typeof PlanPiece>;

/**
 * G4 (Ask and Learn, Rye's answer 4c): a question the planner couldn't settle,
 * with 2 to 4 choices that go under the plan card as buttons; a tap replans
 * with the pick. Plans saved before G4 hold plain strings: they read as a
 * question with no choices (Edit answers it, as it did).
 */
export const PlanQuestion = z.object({ question: z.string().min(1), options: z.array(z.string().min(1)).max(4) });
export type PlanQuestion = z.infer<typeof PlanQuestion>;

export const Plan = z.object({
  version: z.number().int().min(1),
  made_by: z.enum(["planner", "rye"]),
  /** pieces: from footage. director: no footage yet, so a shoot list of the live parts to film (plan 2b, rule 3). */
  mode: z.enum(["pieces", "director"]).default("pieces"),
  shoot_list: z.array(ShootItem).default([]),
  /** Rye's words that shaped this version, newest last. */
  notes: z.array(z.string()),
  pieces: z.array(PlanPiece),
  questions: z.array(z.preprocess((q) => (typeof q === "string" ? { question: q, options: [] } : q), PlanQuestion)),
  /** Asks M1 can't do yet, said plainly on the card. */
  deferred: z.array(z.string()).default([]),
  est_usd_total: z.number().min(0),
  est_ready_minutes: z.number().int().min(0),
  /** G9: the lessons the planner runs loaded for this version, named on the plan card. */
  lessons_used: z.array(z.object({ id: z.number().int(), text: z.string() })).optional(),
});
export type Plan = z.infer<typeof Plan>;

export const OrderV1 = z.object({
  schema: z.literal(ORDER_SCHEMA),
  order_id: z.string().min(1),
  seq: z.number().int().min(1),
  /** The drop page's lane chip: the default lane. */
  lane: StoredLaneId,
  brief: Brief,
  sources: z.array(OrderSource),
  plan: Plan.nullable(),
});
export type OrderV1 = z.infer<typeof OrderV1>;

const pad2 = (n: number): string => String(n).padStart(2, "0");

/** A plan piece's id: <orderId>-p02. */
export const pieceId = (orderId: string, n: number): string => `${orderId}-p${pad2(n)}`;

/** The rows a plan piece becomes at G0: itself for count 1, else p02a, p02b, ... */
export function expandedIds(piece: Pick<PlanPiece, "piece_id" | "count">): string[] {
  if (piece.count === 1) return [piece.piece_id];
  return Array.from({ length: piece.count }, (_, i) => `${piece.piece_id}${String.fromCharCode(97 + i)}`);
}

export type ExpandedPiece = { id: string; piece: PlanPiece };

/** Every row the plan's live pieces become, in order. Dropped pieces make none. */
export function expandPieces(plan: Plan): ExpandedPiece[] {
  return plan.pieces.filter((p) => p.status === "planned").flatMap((piece) => expandedIds(piece).map((id) => ({ id, piece })));
}

/** How many pieces a plan makes: its live pieces' counts. */
export const pieceCount = (plan: Pick<Plan, "pieces">): number =>
  plan.pieces.filter((p) => p.status === "planned").reduce((n, p) => n + p.count, 0);

/** The rules on one plan piece against its order. Each error names the piece. */
/** What a check may know beyond the order: each lane's own platform list (its bible's Platforms line). */
export type CheckContext = { lanePlatforms?: Partial<Record<LaneId, readonly PlatformId[]>> };

const wordAt = (id: string): { n: number; k: number } => {
  const m = /^s(\d+):w(\d+)$/.exec(id);
  return { n: Number(m?.[1] ?? 0), k: Number(m?.[2] ?? 0) };
};

/** A word range's problems against its order: an unknown source, words of another video, or upside down. */
function rangeErrors(at: string, r: z.infer<typeof WordRange>, order: Pick<OrderV1, "sources">): string[] {
  const source = order.sources.find((s) => s.source_id === r.source_id);
  if (!source) return [`${at}: source ${r.source_id} is not in this order`];
  const a = wordAt(r.from);
  const b = wordAt(r.to);
  if (a.n !== source.n || b.n !== source.n) return [`${at}: words ${r.from}-${r.to} are not video ${source.n}'s`];
  return a.k > b.k ? [`${at}: words ${r.from}-${r.to} run backwards`] : [];
}

const overlaps = (x: z.infer<typeof WordRange>, y: z.infer<typeof WordRange>): boolean =>
  x.source_id === y.source_id && wordAt(x.from).k <= wordAt(y.to).k && wordAt(y.from).k <= wordAt(x.to).k;

const PROTECT_WORD: Record<(typeof PROTECT_KINDS)[number], string> = { punchline: "a punchline", face_mid_line: "a face mid-line", reaction_hold: "a reaction hold" };

/** Fill rules (plan 2b): sources in order, anchors on the piece's own videos, never over a protected range; Divine Union protects its reaction holds. */
export function fillErrors(at: string, fills: readonly Fill[], protect: readonly Protect[], order: Pick<OrderV1, "sources">, opts: { director: boolean; kayfabe: boolean }): string[] {
  const errors: string[] = [];
  for (const p of protect) errors.push(...rangeErrors(`${at} protect`, p, order));
  fills.forEach((fill, i) => {
    const where = `${at} fill ${i + 1}`;
    const ranks = fill.sources.map((x) => FILL_SOURCES.indexOf(x));
    if (ranks.some((r, j) => j > 0 && r <= ranks[j - 1]!)) errors.push(`${where}: sources go in the order ${FILL_SOURCES.join(" > ")}`);
    if (opts.director) {
      if (fill.anchor) errors.push(`${where}: nothing is filmed yet, so no anchor`);
      return;
    }
    if (!fill.anchor) return void errors.push(`${where}: no anchor words`);
    errors.push(...rangeErrors(where, fill.anchor, order));
    for (const p of protect) if (overlaps(fill.anchor, p)) errors.push(`${where}: it would cover ${PROTECT_WORD[p.kind]} (${p.from}-${p.to})`);
  });
  if (opts.kayfabe && !opts.director && fills.length > 0 && !protect.some((p) => p.kind === "reaction_hold")) {
    errors.push(`${at}: a Divine Union piece with fills names the reaction holds they must leave alone`);
  }
  return errors;
}

export function pieceErrors(piece: PlanPiece, order: Pick<OrderV1, "order_id" | "sources">, ctx: CheckContext = {}): string[] {
  const at = `piece ${piece.n}`;
  const errors: string[] = [];
  if (piece.piece_id !== pieceId(order.order_id, piece.n)) errors.push(`${at}: piece_id ${piece.piece_id} is not ${pieceId(order.order_id, piece.n)}`);
  const lane = laneOf(piece.lane);
  if (piece.series !== null && !lane.series.includes(piece.series)) {
    errors.push(`${at}: series ${piece.series} is not a series of ${lane.label} (${lane.series.join(", ") || "none"})`);
  }
  for (const p of piece.platforms) {
    if (!allowsFormat(p, piece.format)) errors.push(`${at}: ${PROFILES[p].label} (${p}) does not take a ${piece.format}`);
  }
  if (new Set(piece.platforms).size !== piece.platforms.length) errors.push(`${at}: a platform is listed twice`);
  if (piece.length_sec.min > piece.length_sec.max) errors.push(`${at}: length min ${piece.length_sec.min} s is over max ${piece.length_sec.max} s`);
  const allowed = piece.platforms.length ? maxLengthSec(piece.platforms) : Infinity;
  if (piece.length_sec.max > allowed) errors.push(`${at}: length up to ${piece.length_sec.max} s is over the ${allowed} s its platforms allow`);
  if (piece.sources.length === 0) errors.push(`${at}: no source`);
  const known = new Set(order.sources.map((s) => s.source_id));
  for (const s of piece.sources) if (!known.has(s.source_id)) errors.push(`${at}: source ${s.source_id} is not in this order`);
  const own = ctx.lanePlatforms?.[piece.lane];
  if (own) for (const p of piece.platforms) if (!own.includes(p)) errors.push(`${at}: ${lane.label} does not post to ${PROFILES[p].label} (${p})`);
  errors.push(...fillErrors(at, piece.fills, piece.protect, order, { director: false, kayfabe: lane.kayfabe }));
  return errors;
}

export type OrderValidation = { ok: true; order: OrderV1 } | { ok: false; errors: string[] };

/** The one check every writer and reader of order.json runs. */
export function validateOrder(input: unknown, ctx: CheckContext = {}): OrderValidation {
  const parsed = OrderV1.safeParse(input);
  if (!parsed.success) return { ok: false, errors: parsed.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`) };
  const order = parsed.data;
  const errors: string[] = [];
  if (new Set(order.sources.map((s) => s.n)).size !== order.sources.length) errors.push("sources: two sources share a number");
  if (order.plan) {
    const ns = order.plan.pieces.map((p) => p.n);
    if (new Set(ns).size !== ns.length) errors.push("plan: two pieces share a number");
    for (const piece of order.plan.pieces) errors.push(...pieceErrors(piece, order, ctx));
    if (order.plan.mode === "director") {
      if (order.plan.pieces.some((p) => p.status === "planned")) errors.push("plan: director mode plans a shoot list, not pieces");
      if (order.plan.shoot_list.length === 0) errors.push("plan: director mode needs a shoot list");
      for (const item of order.plan.shoot_list) {
        const lane = laneOf(item.lane);
        if (item.series !== null && !lane.series.includes(item.series)) errors.push(`shoot ${item.n}: series ${item.series} is not a series of ${lane.label}`);
        errors.push(...fillErrors(`shoot ${item.n}`, item.fills, [], order, { director: true, kayfabe: lane.kayfabe }));
      }
    } else if (order.plan.shoot_list.length > 0) {
      errors.push("plan: a shoot list is only for director mode");
    }
  }
  return errors.length ? { ok: false, errors } : { ok: true, order };
}

/** The formats a lane's planner may plan, and the surfaces each takes: what its prompt shows. */
export function surfacesFor(formats: readonly Format[], lanePlatforms: readonly PlatformId[]): Record<Format, PlatformId[]> {
  return Object.fromEntries(formats.map((f) => [f, lanePlatforms.filter((p) => allowsFormat(p, f))])) as Record<Format, PlatformId[]>;
}

export type { LaneId };
