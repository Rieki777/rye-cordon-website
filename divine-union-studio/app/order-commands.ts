// Orders in Telegram (M1 1.2): /orders, /order 14 and /costs order 14.
// Short replies: lead with the fact.
import { and, count, desc, eq, inArray, like, or } from "drizzle-orm";
import { orderFiles, orderPlans, orders, pieces, spendLedger } from "../shared/db/schema.ts";
import { laneOf } from "../shared/lanes.ts";
import { budgetLaneLabel, providerLabel } from "../shared/ledger.ts";
import type { Ctx } from "./context.ts";
import { createLoginLink } from "./web/auth.ts";

const usd = (n: number): string => `$${n.toFixed(2)}`;
const words = (status: string): string => status.replace(/_/g, " ");

async function orderBySeq(ctx: Ctx, arg: string) {
  const seq = Number(arg.replace(/^#/, "").trim());
  if (!Number.isInteger(seq) || seq < 1) return null;
  const [row] = await ctx.deps.db.select().from(orders).where(eq(orders.seq, seq));
  return row ?? null;
}

async function videoCount(ctx: Ctx, orderId: string): Promise<number> {
  const [row] = await ctx.deps.db
    .select({ n: count() })
    .from(orderFiles)
    .where(and(eq(orderFiles.orderId, orderId), eq(orderFiles.role, "source"), inArray(orderFiles.status, ["complete", "reused"])));
  return row?.n ?? 0;
}

async function planLine(ctx: Ctx, orderId: string, version: number): Promise<string | null> {
  if (version === 0) return null;
  const [plan] = await ctx.deps.db
    .select()
    .from(orderPlans)
    .where(and(eq(orderPlans.orderId, orderId), eq(orderPlans.version, version)));
  return plan ? `plan v${version}${plan.madeBy === "rye" ? " (your edit)" : ""}, est. ${usd(plan.estUsd)}` : `plan v${version}`;
}

/** /orders: the last 10 orders, newest first. */
export async function ordersCommand(ctx: Ctx): Promise<void> {
  const rows = await ctx.deps.db.select().from(orders).orderBy(desc(orders.seq)).limit(10);
  if (rows.length === 0) return void (await ctx.deps.messenger.send("No orders yet. /drop sends the drop page link."));
  const lines = [];
  for (const o of rows) {
    const parts = [`${await videoCount(ctx, o.id)} videos`, await planLine(ctx, o.id, o.planVersion)].filter(Boolean);
    lines.push(`#${o.seq} ${words(o.status)} (${laneOf(o.lane).label}): ${parts.join(", ")}`);
  }
  await ctx.deps.messenger.send(lines.join("\n"));
}

/** /order 14: where one order stands, its plan and its pieces. */
export async function orderCommand(ctx: Ctx, args: string): Promise<void> {
  const o = await orderBySeq(ctx, args);
  if (!o) return void (await ctx.deps.messenger.send(args.trim() ? `No order ${args.trim()}.` : "Usage: /order 14"));
  const lines = [`Order ${o.seq}: ${words(o.status)} (${laneOf(o.lane).label}). ${await videoCount(ctx, o.id)} videos.`];
  const plan = await planLine(ctx, o.id, o.planVersion);
  if (plan) lines.push(`Plan: ${plan}.`);
  if (o.status === "failed") lines.push(`Stopped at ${o.failedStage ?? "a step"}: ${o.lastError ?? "no error recorded"}`);
  const byStatus = await ctx.deps.db.select({ status: pieces.status, n: count() }).from(pieces).where(eq(pieces.orderId, o.id)).groupBy(pieces.status);
  if (byStatus.length) lines.push(`Pieces: ${byStatus.map((r) => `${r.n} ${words(r.status)}`).join(", ")}.`);
  if (o.status === "plan_review") {
    const { sessionSecret, publicUrl } = ctx.deps.config.studio;
    // QA M6: the sheet, signed in like /review (one-time link, 10 minutes).
    const sheet = sessionSecret ? await createLoginLink({ db: ctx.deps.db, secret: sessionSecret, publicUrl }, `/order/${o.seq}`) : null;
    lines.push(sheet ? `The plan is waiting: Approve, Edit or Kill on its card, or on the order sheet (good once, for 10 minutes):\n${sheet}` : "The plan card is waiting: Approve, Edit or Kill.");
  }
  if (o.briefText) lines.push(`Brief: ${o.briefText.slice(0, 200)}`);
  await ctx.deps.messenger.send(lines.join("\n"));
}

/** /costs order 14: the order's spend by lane and provider, beside its newest estimate. */
export async function orderCostsCommand(ctx: Ctx, args: string): Promise<void> {
  const o = await orderBySeq(ctx, args.replace(/^\s*order\s*/i, ""));
  if (!o) return void (await ctx.deps.messenger.send("Usage: /costs order 14"));
  const rows = await ctx.deps.db
    .select()
    .from(spendLedger)
    .where(and(or(eq(spendLedger.orderId, o.id), eq(spendLedger.subject, o.id), like(spendLedger.subject, `${o.id}-%`)), inArray(spendLedger.kind, ["actual", "estimate"])));
  const latest = `estimate:${o.id}:v${o.planVersion}:`;
  const estimate = rows.filter((r) => r.kind === "estimate" && r.idempotencyKey.startsWith(latest)).reduce((n, r) => n + r.amountUsd, 0);
  const spent = new Map<string, number>();
  for (const r of rows) {
    if (r.kind !== "actual") continue;
    const key = `${r.laneId}\u0000${r.provider}`;
    spent.set(key, (spent.get(key) ?? 0) + r.amountUsd);
  }
  const total = [...spent.values()].reduce((n, v) => n + v, 0);
  const lines = [`Order ${o.seq}: ${usd(total)} spent${o.planVersion > 0 ? ` of the ${usd(estimate)} estimate (plan v${o.planVersion})` : ""}.`];
  // Red team H5: the order's budget, and whether it is paused at it.
  if (o.budgetUsd !== null) lines.push(`Budget: ${usd(o.budgetUsd)}${o.budgetHold === "held" ? ", paused for your OK" : o.budgetHold === "stopped" ? ", stopped there" : ""}.`);
  for (const [key, v] of [...spent.entries()].sort((a, b) => b[1] - a[1])) {
    const [lane, provider] = key.split("\u0000") as [string, string];
    lines.push(`${usd(v)} ${providerLabel(provider)} (${budgetLaneLabel(lane as Parameters<typeof budgetLaneLabel>[0])})`);
  }
  await ctx.deps.messenger.send(lines.join("\n"));
}
