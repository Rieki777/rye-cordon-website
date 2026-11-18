// The order contract, order/1: orders/{orderId}/order.json (M1 plan 2.1 and
// 1.2). 1.1 writes the sources and the brief; the planner (1.2) writes the
// plan; every order station reads it. validateOrder() is the one check: zod
// for the shape, then the rules zod can't say (platforms allowed for the
// format, lengths inside the strictest profile, sources that exist, ids).
import { z } from "zod";
import { FORMATS, LANE_IDS, laneOf, type Format, type LaneId } from "./lanes.ts";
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

export const PlanPiece = z.object({
  piece_id: z.string().regex(/^[0-9A-Za-z]+-p\d{2}$/, "piece_id is <orderId>-pNN"),
  n: z.number().int().min(1),
  lane: z.enum(LANE_IDS),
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
});
export type PlanPiece = z.infer<typeof PlanPiece>;

export const Plan = z.object({
  version: z.number().int().min(1),
  made_by: z.enum(["planner", "rye"]),
  /** Rye's words that shaped this version, newest last. */
  notes: z.array(z.string()),
  pieces: z.array(PlanPiece),
  questions: z.array(z.string()),
  /** Asks M1 can't do yet, said plainly on the card. */
  deferred: z.array(z.string()).default([]),
  est_usd_total: z.number().min(0),
  est_ready_minutes: z.number().int().min(0),
});
export type Plan = z.infer<typeof Plan>;

export const OrderV1 = z.object({
  schema: z.literal(ORDER_SCHEMA),
  order_id: z.string().min(1),
  seq: z.number().int().min(1),
  /** The drop page's lane chip: the default lane. */
  lane: z.enum(LANE_IDS),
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
export function pieceErrors(piece: PlanPiece, order: Pick<OrderV1, "order_id" | "sources">): string[] {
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
  return errors;
}

export type OrderValidation = { ok: true; order: OrderV1 } | { ok: false; errors: string[] };

/** The one check every writer and reader of order.json runs. */
export function validateOrder(input: unknown): OrderValidation {
  const parsed = OrderV1.safeParse(input);
  if (!parsed.success) return { ok: false, errors: parsed.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`) };
  const order = parsed.data;
  const errors: string[] = [];
  if (new Set(order.sources.map((s) => s.n)).size !== order.sources.length) errors.push("sources: two sources share a number");
  if (order.plan) {
    const ns = order.plan.pieces.map((p) => p.n);
    if (new Set(ns).size !== ns.length) errors.push("plan: two pieces share a number");
    for (const piece of order.plan.pieces) errors.push(...pieceErrors(piece, order));
  }
  return errors.length ? { ok: false, errors } : { ok: true, order };
}

/** The formats a lane's planner may plan, and the surfaces each takes: what its prompt shows. */
export function surfacesFor(formats: readonly Format[], lanePlatforms: readonly PlatformId[]): Record<Format, PlatformId[]> {
  return Object.fromEntries(formats.map((f) => [f, lanePlatforms.filter((p) => allowsFormat(p, f))])) as Record<Format, PlatformId[]>;
}

export type { LaneId };
