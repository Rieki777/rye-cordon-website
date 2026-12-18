// /map (2026-12-05): the Studio Map's link, and what the map can't show by
// itself because the Studio can't write to it: what is waiting on Rye and
// what is running, counted from the database right now. The deploy lines
// that /status had live here too.
import { and, count, eq, gt, gte, inArray, isNull } from "drizzle-orm";
import { countOpenDecisions } from "../shared/decisions.ts";
import { clips, jobs, orders, pieces, uploads } from "../shared/db/schema.ts";
import { spentTodayUsd } from "../shared/ledger.ts";
import { outboxWaiting } from "../shared/outbox.ts";
import { versionOf } from "../shared/version.ts";
import { todayCounts } from "../stations/17-handpost/station.ts";
import type { Ctx } from "./context.ts";
import { DEFAULT_DRAIN_SECONDS } from "./lifecycle.ts";

/** The Studio Map artifact (source docs/studio-map.html). Private to Rye's claude.ai account until he shares it. */
export const STUDIO_MAP_URL = "https://claude.ai/artifact/HgRHfSakX8tz9m4bGK8esJ";

/** Failed orders older than this drop off /map (they stay on /orders). */
const FAILED_SHOWN_DAYS = 14;

const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/**
 * M11: whether a deploy now would cut anything short, across every service
 * (the jobs table, not this process): the jobs running on a live lease. A
 * deploy waits up to the drain window for them, then hands them back.
 */
export async function deployLines(ctx: Ctx): Promise<string[]> {
  const { db } = ctx.deps;
  const running = await db
    .select({ kind: jobs.kind, n: count() })
    .from(jobs)
    .where(and(eq(jobs.status, "running"), gt(jobs.leaseUntil, new Date())))
    .groupBy(jobs.kind);
  const total = running.reduce((n, r) => n + r.n, 0);
  const waiting = await outboxWaiting(db);
  const out: string[] = [];
  if (total === 0) out.push("Safe to deploy: nothing running.");
  else {
    const kinds = running.sort((a, b) => b.n - a.n).map((r) => (r.n > 1 ? `${r.kind} x${r.n}` : r.kind)).join(", ");
    out.push(`Not safe to deploy yet: ${total} running (${kinds}). A deploy now waits up to ${Math.round(DEFAULT_DRAIN_SECONDS / 60)} minutes for them, then hands the rest back.`);
  }
  // LOW: the build and role, for Rye (public /health no longer says them).
  const v = versionOf();
  out.push(`Build ${v.label}${ctx.deps.config.role === "all" ? "" : `, role ${ctx.deps.config.role}`}.`);
  if (waiting) out.push(`${waiting} message${waiting === 1 ? "" : "s"} to you waiting to send again (Telegram refused them).`);
  return out;
}

/** What is waiting on Rye, one line each, each with the command that answers it. Empty when nothing is. */
export async function waitingLines(ctx: Ctx, now = new Date()): Promise<string[]> {
  const { db } = ctx.deps;
  const out: string[] = [];
  const decisions = await countOpenDecisions(db);
  if (decisions) out.push(`${plural(decisions, "decision")} to make: /decide`);
  const plans = await db.select({ seq: orders.seq }).from(orders).where(eq(orders.status, "plan_review"));
  for (const o of plans) out.push(`Order ${o.seq}'s plan waits for your Approve: /order ${o.seq}`);
  const held = await db.select({ seq: orders.seq }).from(orders).where(eq(orders.budgetHold, "held"));
  for (const o of held) out.push(`Order ${o.seq} is paused at its budget for your OK: its budget card, or /order ${o.seq}`);
  const [review] = await db.select({ n: count() }).from(pieces).where(eq(pieces.status, "in_review"));
  if (review?.n) out.push(`${plural(review.n, "piece")} to review: /review`);
  const today = await todayCounts(ctx.deps, now);
  if (today.toPost) out.push(`${plural(today.toPost, "post")} to put up today: /today`);
  const [cards] = await db
    .select({ n: count() })
    .from(clips)
    .innerJoin(uploads, eq(uploads.sourceId, clips.sourceId))
    .where(and(eq(clips.state, "drafted"), eq(uploads.status, "cut"), isNull(uploads.orderId)));
  if (cards?.n) out.push(`${plural(cards.n, "card")} from videos sent straight to the bot, waiting for Saturday: /rush`);
  const since = new Date(now.getTime() - FAILED_SHOWN_DAYS * 24 * 3_600_000);
  const failed = await db.select({ seq: orders.seq }).from(orders).where(and(eq(orders.status, "failed"), gte(orders.updatedAt, since)));
  for (const o of failed) out.push(`Order ${o.seq} stopped on a problem: /order ${o.seq}, then /retry order ${o.seq}`);
  return out;
}

/** What the Studio is busy with: orders on their way, by step. Empty when it's idle. */
export async function runningLines(ctx: Ctx): Promise<string[]> {
  const { db } = ctx.deps;
  const busy = await db
    .select({ status: orders.status, n: count() })
    .from(orders)
    .where(inArray(orders.status, ["submitted", "understanding", "planning", "producing", "in_review"]))
    .groupBy(orders.status);
  const n = (s: string): number => busy.find((r) => r.status === s)?.n ?? 0;
  const out: string[] = [];
  const planning = n("submitted") + n("understanding") + n("planning");
  if (planning) out.push(`${plural(planning, "order")} being planned`);
  if (n("producing")) out.push(`${plural(n("producing"), "order")} in production`);
  if (n("in_review")) out.push(`${plural(n("in_review"), "order")} with pieces out for review`);
  return out;
}

export async function mapCommand(ctx: Ctx, now = new Date()): Promise<void> {
  const { db, config, messenger } = ctx.deps;
  const [waiting, running, spent, deploy] = await Promise.all([
    waitingLines(ctx, now),
    runningLines(ctx),
    spentTodayUsd(db, config.timezone, now),
    deployLines(ctx),
  ]);
  await messenger.send(
    [
      `The Studio Map: ${STUDIO_MAP_URL}`,
      "Tick things off there; the next session reads your ticks.",
      "",
      waiting.length ? "Waiting on you now:" : "Nothing in the Studio is waiting on you right now.",
      ...waiting,
      "",
      running.length ? `Running: ${running.join(", ")}.` : "Nothing running.",
      `Claude today: $${spent.toFixed(2)} of $${config.dailyClaudeBudgetUsd.toFixed(2)}.`,
      ...deploy,
    ].join("\n"),
  );
}
