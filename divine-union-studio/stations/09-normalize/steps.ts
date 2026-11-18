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
import { recipeFor, recipeHash } from "../13-enhance/recipes.ts";
import { MEZZ_PRIORITY } from "./mezz.ts";

export type OrderStepCtx = { db: Db; orderId: string; lane: LaneId; sourceIds: readonly string[] };

export type StepDef<C> = { kind: JobKind; enqueue(ctx: C): Promise<NewJob[]>; done(ctx: C): Promise<boolean> };

export const normalizeKey = (sourceId: string) => `normalize:${sourceId}:${recipeHash(recipeFor("normalize"))}`;
export const analyzeKey = (sourceId: string) => `analyze:${sourceId}:${recipeHash(recipeFor("enhance.voice"))}`;
export const syncKey = (orderId: string) => `sync:${orderId}:${recipeHash(recipeFor("sync"))}`;
export const colorFitKey = (orderId: string) => `color_fit:${orderId}:${recipeHash(recipeFor("enhance.picture"))}`;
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
  enqueue: async (ctx) =>
    ctx.sourceIds.flatMap((sourceId): NewJob[] => [
      { kind: "normalize", subject: sourceId, idempotencyKey: normalizeKey(sourceId), laneId: ctx.lane, payload: { orderId: ctx.orderId }, priority: 5 },
      { kind: "mezz", subject: sourceId, idempotencyKey: mezzKey(sourceId), laneId: ctx.lane, payload: { orderId: ctx.orderId }, priority: MEZZ_PRIORITY },
    ]),
  done: (ctx) => allStamped(ctx.db, ctx.sourceIds, "normalizedAt"),
};

/** Per source, after transcribe: signals.json and the voice tier. */
export const analyzeStep: StepDef<OrderStepCtx> = {
  kind: "analyze",
  enqueue: async (ctx) => ctx.sourceIds.map((sourceId) => ({ kind: "analyze" as const, subject: sourceId, idempotencyKey: analyzeKey(sourceId), laneId: ctx.lane, payload: { orderId: ctx.orderId } })),
  done: (ctx) => allStamped(ctx.db, ctx.sourceIds, "analyzedAt"),
};

/** Per order: sync, then the color fits that need its offsets. */
export const syncStep: StepDef<OrderStepCtx> = {
  kind: "sync",
  enqueue: async (ctx) => [{ kind: "sync", subject: ctx.orderId, idempotencyKey: syncKey(ctx.orderId), laneId: ctx.lane, payload: { orderId: ctx.orderId, sourceIds: [...ctx.sourceIds] } }],
  done: (ctx) => jobsEnded(ctx.db, [syncKey(ctx.orderId)]),
};

/** True once the order's sync job has finished (done, or dead and told to Rye). */
export async function syncFinished(db: Db, orderId: string): Promise<boolean> {
  const [row] = await db.select({ status: jobs.status }).from(jobs).where(eq(jobs.idempotencyKey, syncKey(orderId)));
  return row?.status === "done";
}

export const ORDER_STEPS_1_3 = { normalize: normalizeStep, analyze: analyzeStep, sync: syncStep } as const;
