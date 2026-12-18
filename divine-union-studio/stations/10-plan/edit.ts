// Plan edits from the web order sheet (M1 1.2; 1.7 builds the page):
// editOrderPlan(orderId, expectedVersion, ops). Deterministic ops make the
// next version at once, with no model run; a note op asks the planner
// (the same replan a Telegram Edit starts). Either way it goes through the
// open G0 gate with decideGate(), so a Telegram tap racing it is settled by
// the gate's version: whichever lands second changes nothing.
import { putJson } from "../../shared/blob.ts";
import { decideGate, latestGate } from "../../shared/gates.ts";
import { laneOf, type LaneId } from "../../shared/lanes.ts";
import { Plan, orderJsonKey, pieceErrors, type CheckContext, type PlanPiece } from "../../shared/order-contract.ts";
import { getOrder } from "../../shared/orders.ts";
import type { PlatformId } from "../../shared/platforms.ts";
import { PLATFORM_SHORT, lengthText } from "./card.ts";
import { byLaneOf, pieceUsd, writeEstimate } from "./estimate.ts";
import { buildOrderSheet, lanePlatformsOf, loadPlan, trySendCard, type PlanDeps } from "./plan.ts";

/** A web edit's version: its own key per gate, so two edits racing never write the same file. */
export const editPlanKey = (orderId: string, version: number, gateId: string): string => `orders/${orderId}/plans/v${version}-${gateId}.json`;

export type PlanOp =
  | { op: "drop"; n: number }
  | { op: "restore"; n: number }
  | { op: "set_platforms"; n: number; platforms: PlatformId[] }
  | { op: "set_length"; n: number; min: number; max: number }
  | { op: "set_lane"; n: number; lane: LaneId; series: string | null }
  | { op: "set_count"; n: number; count: number }
  | { op: "note"; text: string };

export type EditResult =
  | { ok: true; version: number; replanning: boolean }
  | { ok: false; reason: "not_found" | "stale" | "invalid"; errors?: string[] };

/** What each op says it did, as an implicit taste event: "Dropped piece 4: LinkedIn cut". */
export function describeOp(op: PlanOp, plan: Plan): string {
  if (op.op === "note") return op.text;
  const p = plan.pieces.find((x) => x.n === op.n);
  const name = p ? `piece ${op.n}: ${p.intent}` : `piece ${op.n}`;
  switch (op.op) {
    case "drop":
      return `Dropped ${name}`;
    case "restore":
      return `Restored ${name}`;
    case "set_platforms":
      return `Set ${name} to ${op.platforms.map((x) => PLATFORM_SHORT[x]).join(", ")}`;
    case "set_length":
      return `Set ${name} to ${lengthText({ min: op.min, max: op.max })}`;
    case "set_lane":
      return `Moved ${name} to ${laneOf(op.lane).label}${op.series ? `, ${op.series}` : ""}`;
    case "set_count":
      return `Set ${name} to ${op.count} of it`;
  }
}

/**
 * The next version with the deterministic ops applied, its prices brought in
 * line (a piece's Claude spend follows its format and count; overheads such as
 * mining stay). Made by Rye. Errors name the piece when an op breaks a rule.
 */
export function applyOps(plan: Plan, ops: readonly PlanOp[], order: Parameters<typeof pieceErrors>[1], ctx: CheckContext = {}): { plan: Plan; errors: string[] } {
  const errors: string[] = [];
  const pieces = plan.pieces.map((p) => ({ ...p }));
  for (const op of ops) {
    if (op.op === "note") continue;
    const p = pieces.find((x) => x.n === op.n);
    if (!p) {
      errors.push(`piece ${op.n} is not in plan v${plan.version}`);
      continue;
    }
    if (op.op === "drop") p.status = "dropped";
    else if (op.op === "restore") p.status = "planned";
    else if (op.op === "set_platforms") p.platforms = [...op.platforms];
    else if (op.op === "set_length") p.length_sec = { min: op.min, max: op.max };
    else if (op.op === "set_lane") Object.assign(p, { lane: op.lane, series: op.series });
    else if (op.op === "set_count") p.count = op.count;
  }
  const repriced: PlanPiece[] = pieces.map((p) => {
    const before = plan.pieces.find((x) => x.n === p.n)!;
    const enhance = Math.max(0, before.est_usd - (before.status === "planned" ? pieceUsd(before) * before.count : 0));
    return { ...p, est_usd: p.status === "planned" ? Math.round((pieceUsd(p) * p.count + enhance) * 10_000) / 10_000 : 0 };
  });
  const live = (ps: readonly PlanPiece[]) => ps.filter((p) => p.status === "planned").reduce((n, p) => n + p.est_usd, 0);
  const total = Math.max(0, Math.round((plan.est_usd_total - live(plan.pieces) + live(repriced)) * 100) / 100);
  for (const p of repriced) if (p.status === "planned") errors.push(...pieceErrors(p, order, ctx));
  const next = Plan.parse({ ...plan, version: plan.version + 1, made_by: "rye", pieces: repriced, est_usd_total: total });
  return { plan: next, errors };
}

/**
 * The web order sheet's edit. expectedVersion is the plan version the page
 * showed. With a note op, the gate is decided Redo with the note and the
 * replan job makes the next version; without one, the next version is made
 * here and its card goes out. Every op is also Rye's taste, at stage order.
 */
export async function editOrderPlan(deps: PlanDeps, orderId: string, expectedVersion: number, ops: readonly PlanOp[], by = "rye"): Promise<EditResult> {
  const order = await getOrder(deps.db, orderId);
  if (!order) return { ok: false, reason: "not_found" };
  const gate = await latestGate(deps.db, orderId);
  if (order.status !== "plan_review" || order.planVersion !== expectedVersion || gate?.status !== "open") return { ok: false, reason: "stale" };
  const plan = await loadPlan(deps.db, deps.blobs, orderId, expectedVersion);
  const summary = ops.map((op) => describeOp(op, plan)).join("\n");
  if (ops.some((op) => op.op === "note")) {
    const res = await decideGate(deps.db, gate.id, "redo", summary, by, "web", gate.version, { plan });
    return res.ok ? { ok: true, version: expectedVersion, replanning: true } : { ok: false, reason: "stale" };
  }
  const sheet = await buildOrderSheet(deps.db, deps.blobs, orderId);
  const lanes = [...plan.pieces.map((p) => p.lane), ...ops.flatMap((op) => (op.op === "set_lane" ? [op.lane] : []))];
  const { plan: next, errors } = applyOps(plan, ops, sheet, { lanePlatforms: await lanePlatformsOf(deps.config, lanes) });
  if (errors.length) return { ok: false, reason: "invalid", errors };
  // In R2 first, under a key no other edit can share (this gate, this version): if the decision loses
  // a race, the unused file is harmless and never overwrites the winner's. Approve reads order_plans.r2_key.
  const key = editPlanKey(orderId, next.version, gate.id);
  await putJson(deps.blobs, key, next);
  // The effect writes the version and opens the next gate in the same transaction.
  const res = await decideGate(deps.db, gate.id, "redo", summary || "Edited the plan", by, "web", gate.version, { plan, newPlan: { plan: next, r2Key: key } });
  if (!res.ok) return { ok: false, reason: "stale" };
  await putJson(deps.blobs, orderJsonKey(orderId), { ...sheet, plan: next });
  await writeEstimate(deps.db, orderId, next.version, { byLane: byLaneOf(next) });
  await trySendCard(deps, sheet, next);
  return { ok: true, version: next.version, replanning: false };
}
