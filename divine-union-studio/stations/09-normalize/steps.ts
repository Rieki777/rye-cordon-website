// This package's order steps in the flow (stations/10-plan/flow.ts, M1 plan
// 2.5): normalize (per source; the mezzanine rides along outside the flow),
// analyze (per source, after transcribe) and sync (per order). flow.ts
// registers them in its `// M1 1.3` block. Each step's jobs hang under the
// order_advance driver, which waits for them; a dead normalize or analyze
// job fails the order with the reason, a dead sync only leaves the angles
// unsynced (Rye has heard).
import { and, eq, inArray, isNotNull } from "drizzle-orm";
import type { Db } from "../../shared/db/client.ts";
import { jobs, sourceMedia } from "../../shared/db/schema.ts";
import { enqueue, type JobKind, type NewJob } from "../../shared/jobs.ts";
import { isLaneId, type LaneId } from "../../shared/lanes.ts";
import { getOrder, sourcesOf } from "../../shared/orders.ts";
import type { StepCtx, StepDef as FlowStepDef } from "../10-plan/flow.ts";
import { mediaRecipe, recipeHash } from "../13-enhance/recipes.ts";
import { MEZZ_PRIORITY } from "./mezz.ts";

export type OrderStepCtx = { db: Db; orderId: string; lane: LaneId; sourceIds: readonly string[] };

export type StepDef<C> = { kind: JobKind; enqueue(ctx: C): Promise<NewJob[]>; done(ctx: C): Promise<boolean>; failed?(ctx: C): Promise<string | null> };

// Job keys carry the recipe the station runs now (adopted or default), so a new recipe re-runs the work.
export const normalizeKey = async (db: Db, sourceId: string) => `normalize:${sourceId}:${recipeHash(await mediaRecipe(db, "normalize"))}`;
export const analyzeKey = async (db: Db, sourceId: string) => `analyze:${sourceId}:${recipeHash(await mediaRecipe(db, "enhance"))}`;
export const syncKey = async (db: Db, orderId: string) => `sync:${orderId}:${recipeHash(await mediaRecipe(db, "sync"))}`;
export const colorFitKey = async (db: Db, orderId: string) => `color_fit:${orderId}:${recipeHash(await mediaRecipe(db, "enhance_picture"))}`;
export const mezzKey = (sourceId: string) => `mezz:${sourceId}`;

async function allStamped(db: Db, sourceIds: readonly string[], col: "normalizedAt" | "analyzedAt"): Promise<boolean> {
  if (!sourceIds.length) return true;
  const rows = await db
    .select({ id: sourceMedia.sourceId })
    .from(sourceMedia)
    .where(and(inArray(sourceMedia.sourceId, [...sourceIds]), isNotNull(sourceMedia[col])));
  return rows.length === new Set(sourceIds).size;
}

async function jobsEnded(db: Db, keys: readonly string[]): Promise<boolean> {
  if (!keys.length) return true;
  const rows = await db.select({ status: jobs.status }).from(jobs).where(inArray(jobs.idempotencyKey, [...keys]));
  return rows.length === keys.length && rows.every((r) => r.status === "done" || r.status === "dead");
}

/** The sources whose job under `keys` died, as "a reason" for the driver, or null. */
async function deadOf(db: Db, kind: JobKind, keys: readonly string[], what: string): Promise<string | null> {
  if (!keys.length) return null;
  const rows = await db.select({ subject: jobs.subject, lastError: jobs.lastError }).from(jobs).where(and(inArray(jobs.idempotencyKey, [...keys]), eq(jobs.status, "dead"), eq(jobs.kind, kind)));
  if (!rows.length) return null;
  return `${what} failed for ${rows.length} video${rows.length === 1 ? "" : "s"}: ${(rows[0]!.lastError ?? "no error recorded").split("\n")[0]!.slice(0, 160)}`;
}

/**
 * Per source, fast, so planning starts early. QA M9: the mezzanine is
 * picture work only making needs, so it waits for G0's Approve
 * (enqueueMakingMedia); until then nothing competes with the FLAC, the
 * proxy and transcription.
 */
export const normalizeStep: StepDef<OrderStepCtx> = {
  kind: "normalize",
  enqueue: async (ctx) => {
    const out: NewJob[] = [];
    for (const sourceId of ctx.sourceIds) {
      out.push({ kind: "normalize", subject: sourceId, idempotencyKey: await normalizeKey(ctx.db, sourceId), laneId: ctx.lane, payload: { orderId: ctx.orderId }, priority: 5 });
    }
    return out;
  },
  done: (ctx) => allStamped(ctx.db, ctx.sourceIds, "normalizedAt"),
  failed: async (ctx) => deadOf(ctx.db, "normalize", await Promise.all(ctx.sourceIds.map((id) => normalizeKey(ctx.db, id))), "normalize"),
};

/** Per source, after transcribe: signals.json and the voice tier. */
export const analyzeStep: StepDef<OrderStepCtx> = {
  kind: "analyze",
  enqueue: async (ctx) => {
    const out: NewJob[] = [];
    for (const sourceId of ctx.sourceIds) out.push({ kind: "analyze", subject: sourceId, idempotencyKey: await analyzeKey(ctx.db, sourceId), laneId: ctx.lane, payload: { orderId: ctx.orderId } });
    return out;
  },
  done: (ctx) => allStamped(ctx.db, ctx.sourceIds, "analyzedAt"),
  failed: async (ctx) => deadOf(ctx.db, "analyze", await Promise.all(ctx.sourceIds.map((id) => analyzeKey(ctx.db, id))), "analyze"),
};

/** Per order: sync, then the color fits that need its offsets. A dead sync is done: the angles stay apart. */
export const syncStep: StepDef<OrderStepCtx> = {
  kind: "sync",
  enqueue: async (ctx) => [{ kind: "sync", subject: ctx.orderId, idempotencyKey: await syncKey(ctx.db, ctx.orderId), laneId: ctx.lane, payload: { orderId: ctx.orderId, sourceIds: [...ctx.sourceIds] } }],
  done: async (ctx) => jobsEnded(ctx.db, [await syncKey(ctx.db, ctx.orderId)]),
};

/** True once the order's sync job has finished (done, or dead and told to Rye). */
export async function syncFinished(db: Db, orderId: string): Promise<boolean> {
  const [row] = await db.select({ status: jobs.status }).from(jobs).where(eq(jobs.idempotencyKey, await syncKey(db, orderId)));
  return row?.status === "done";
}

export const ORDER_STEPS_1_3 = { normalize: normalizeStep, analyze: analyzeStep, sync: syncStep } as const;

/**
 * QA M9: after G0's Approve, the picture work only making needs: each
 * source's mezzanine, at the lowest priority, outside the flow (render uses
 * the raw file until it lands). Its key makes a second call a no-op. Returns
 * how many it queued.
 */
export async function enqueueMakingMedia(db: Db, orderId: string, lane: string | null): Promise<number> {
  let made = 0;
  for (const sourceId of await sourcesOf(db, orderId)) {
    const res = await enqueue(db, { kind: "mezz", subject: sourceId, idempotencyKey: mezzKey(sourceId), laneId: lane, payload: { orderId }, priority: MEZZ_PRIORITY });
    if (res.created) made++;
  }
  return made;
}

/** The flow's view of an order: its lane and its source videos (never the voice brief). */
async function orderCtx(s: StepCtx): Promise<OrderStepCtx> {
  const { db } = s.ctx.deps;
  const order = await getOrder(db, s.orderId);
  const lane: LaneId = order && isLaneId(order.lane) ? order.lane : "divine-union";
  return { db, orderId: s.orderId, lane, sourceIds: await sourcesOf(db, s.orderId) };
}

/** One of this package's steps in the flow's shape. */
function forFlow(step: StepDef<OrderStepCtx>): FlowStepDef {
  return {
    kind: step.kind,
    enqueue: async (s) => step.enqueue(await orderCtx(s)),
    done: async (s) => step.done(await orderCtx(s)),
    failed: async (s) => (step.failed ? step.failed(await orderCtx(s)) : null),
  };
}

/** normalize, analyze and sync, for flow.ts to register (or a test's own registry). */
export function mediaOrderSteps(): [step: "normalize" | "analyze" | "sync", def: FlowStepDef][] {
  return [
    ["normalize", forFlow(normalizeStep)],
    ["analyze", forFlow(analyzeStep)],
    ["sync", forFlow(syncStep)],
  ];
}
