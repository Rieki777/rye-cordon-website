// This package's order steps in 1.2's registry shape (M1 plan 2.5):
// `registerStep(step, { kind, enqueue(ctx), done(ctx) })`. 1.2 owns
// stations/10-plan/flow.ts; when both have merged, flow.ts registers these
// in its `// M1 1.3` block. Until then nothing calls them but the tests, so
// today's pipeline is unchanged.
import { and, eq, inArray, isNotNull } from "drizzle-orm";
import type { Db } from "../../shared/db/client.ts";
import { jobs, sourceMedia } from "../../shared/db/schema.ts";
import type { JobKind, NewJob } from "../../shared/jobs.ts";
import type { LaneId } from "../../shared/lanes.ts";
import { mediaRecipe, recipeHash } from "../13-enhance/recipes.ts";
import { MEZZ_PRIORITY } from "./mezz.ts";

export type OrderStepCtx = { db: Db; orderId: string; lane: LaneId; sourceIds: readonly string[] };

export type StepDef<C> = { kind: JobKind; enqueue(ctx: C): Promise<NewJob[]>; done(ctx: C): Promise<boolean> };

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

/** Per source, fast, so planning starts early; the mezzanine rides along at the lowest priority. */
export const normalizeStep: StepDef<OrderStepCtx> = {
  kind: "normalize",
  enqueue: async (ctx) => {
    const out: NewJob[] = [];
    for (const sourceId of ctx.sourceIds) {
      out.push({ kind: "normalize", subject: sourceId, idempotencyKey: await normalizeKey(ctx.db, sourceId), laneId: ctx.lane, payload: { orderId: ctx.orderId }, priority: 5 });
      out.push({ kind: "mezz", subject: sourceId, idempotencyKey: mezzKey(sourceId), laneId: ctx.lane, payload: { orderId: ctx.orderId }, priority: MEZZ_PRIORITY });
    }
    return out;
  },
  done: (ctx) => allStamped(ctx.db, ctx.sourceIds, "normalizedAt"),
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
};

/** Per order: sync, then the color fits that need its offsets. */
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
