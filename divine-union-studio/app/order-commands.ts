// Orders in Telegram (M1 1.2): /orders, /order 14 and /costs order 14.
// Short replies: lead with the fact.
import { and, count, desc, eq, inArray, isNull, like, or } from "drizzle-orm";
import { clips, jobs, orderFiles, orderPlans, orders, pieces, spendLedger, uploads } from "../shared/db/schema.ts";
import { ROLE_OF_KIND, reclaimExpired, type JobKind } from "../shared/jobs.ts";
import { OVERDUE_MS, pieceWait } from "../shared/order-log.ts";
import { clockTime } from "../stations/10-plan/card.ts";
import { KIND_WORDS } from "./dead-alerts.ts";
import { laneLabel, laneOf } from "../shared/lanes.ts";
import { STAGE_LABEL } from "../shared/notify.ts";
import type { Stage } from "../shared/status.ts";
import { budgetLaneLabel, providerLabel } from "../shared/ledger.ts";
import { getOrder } from "../shared/orders.ts";
import { EDIT_NOTE_WINDOW_MS, editNoteSince } from "../stations/10-plan/edit-note.ts";
import { failedOrdersOfUpload, orderProblems, pieceCode, resumeStoppedOrder, retryOrder, retryPiece, stepWords } from "../stations/10-plan/recovery.ts";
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

/** How many uploads sent straight to the bot /orders lists. */
export const LOOSE_UPLOADS_SHOWN = 5;

/**
 * Videos, voice notes and ideas sent straight to the bot (no order): the
 * newest few, each with where it stands and its clips. "#42 video: cut,
 * clips 3 drafted". This was /status until 2026-12-05.
 */
export async function looseUploadLines(ctx: Ctx, limit = LOOSE_UPLOADS_SHOWN): Promise<string[]> {
  const { db, config } = ctx.deps;
  const rows = await db.select().from(uploads).where(isNull(uploads.orderId)).orderBy(desc(uploads.createdAt)).limit(limit);
  const lines: string[] = [];
  for (const u of rows) {
    const states = (await db.select({ state: clips.state }).from(clips).where(eq(clips.sourceId, u.sourceId))).map((c) => c.state);
    const counts = [...new Set(states)].map((s) => `${states.filter((x) => x === s).length} ${s.replace("_", " ")}`);
    const what = u.kind === "idea" ? "idea" : (u.mime.split("/")[0] ?? "file");
    const failed = u.status === "failed" ? ` at ${STAGE_LABEL[u.failedStage as Stage] ?? String(u.failedStage)} (/retry ${u.seq})` : "";
    const lane = laneOf(u.lane);
    const where = lane.id !== config.defaultLane || u.series ? ` (${laneLabel({ lane: lane.id, series: u.series })})` : "";
    lines.push(`#${u.seq} ${what}${where}: ${u.status}${failed}${counts.length ? `, clips ${counts.join(", ")}` : ""}`);
  }
  return lines;
}

/**
 * /orders: the last 10 orders, newest first, then the newest videos sent
 * straight to the bot (it took over /status on 2026-12-05). `note` leads the
 * reply when Rye typed the old name.
 */
export async function ordersCommand(ctx: Ctx, note: string | null = null): Promise<void> {
  const rows = await ctx.deps.db.select().from(orders).orderBy(desc(orders.seq)).limit(10);
  const loose = await looseUploadLines(ctx);
  const lines = note ? [note] : [];
  if (rows.length === 0) lines.push("No orders yet. /drop sends the drop page link.");
  for (const o of rows) {
    const parts = [`${await videoCount(ctx, o.id)} videos`, await planLine(ctx, o.id, o.planVersion)].filter(Boolean);
    lines.push(`#${o.seq} ${words(o.status)} (${laneOf(o.lane).label}): ${parts.join(", ")}`);
  }
  if (loose.length) lines.push("", "Sent straight to the bot:", ...loose);
  await ctx.deps.messenger.send(lines.join("\n"));
}

/** /order 14: where one order stands, its plan and its pieces. */
export async function orderCommand(ctx: Ctx, args: string): Promise<void> {
  const o = await orderBySeq(ctx, args);
  if (!o) return void (await ctx.deps.messenger.send(args.trim() ? `No order ${args.trim()}.` : "Usage: /order 14"));
  const lines = [`Order ${o.seq}: ${words(o.status)} (${laneOf(o.lane).label}). ${await videoCount(ctx, o.id)} videos.`];
  const plan = await planLine(ctx, o.id, o.planVersion);
  if (plan) lines.push(`Plan: ${plan}.`);
  if (o.status === "failed") lines.push(`Stopped at ${o.failedStage ?? "a step"}: ${o.lastError ?? "no error recorded"}`, `/retry order ${o.seq} picks it up from there.`);
  const byStatus = await ctx.deps.db.select({ status: pieces.status, n: count() }).from(pieces).where(eq(pieces.orderId, o.id)).groupBy(pieces.status);
  if (byStatus.length) lines.push(`Pieces: ${byStatus.map((r) => `${r.n} ${words(r.status)}`).join(", ")}.`);
  const problems = await orderProblems(ctx.deps.db, o.id);
  if (problems.length) lines.push(...problems.slice(0, 8).map((p) => p.text), `/retry order ${o.seq} tries the failed pieces again.`);
  if (o.status === "plan_review") {
    // QA B4: the true state after an Edit tap, not "the card is waiting".
    const since = await editNoteSince(ctx.deps.db, o.id);
    if (since && Date.now() - since.getTime() <= EDIT_NOTE_WINDOW_MS) lines.push("Waiting for your Edit note: send what should change as your next message.");
    else if (since) lines.push(`Your Edit is waiting for its note: reply to "What should change?", or tap Approve or Kill on the plan card.`);
    else {
      const { sessionSecret, publicUrl } = ctx.deps.config.studio;
      // QA M6: the sheet, signed in like /review (one-time link, 10 minutes).
      const sheet = sessionSecret ? await createLoginLink({ db: ctx.deps.db, secret: sessionSecret, publicUrl }, `/order/${o.seq}`) : null;
      lines.push(sheet ? `The plan is waiting: Approve, Edit or Kill on its card, or on the order sheet (good once, for 10 minutes):\n${sheet}` : "The plan card is waiting: Approve, Edit or Kill.");
    }
  }
  if (o.status === "planning" && o.planVersion > 0) lines.push(`Replanning with your note: plan v${o.planVersion + 1} is on its way.`);
  if (o.briefText) lines.push(`Brief: ${o.briefText.slice(0, 200)}`);
  await ctx.deps.messenger.send(lines.join("\n"));
}

// QA B3: recovery from Telegram (stations/10-plan/recovery.ts).

/** /retry order 14, /retry piece 14 2 (or 2a): back to where it failed, reusing what is done and paid. */
export async function retryOrderCommand(ctx: Ctx, args: string): Promise<void> {
  const { db, messenger } = ctx.deps;
  const [what = "", seqArg = "", pieceArg = ""] = args.trim().split(/\s+/);
  const o = await orderBySeq(ctx, seqArg);
  if (!o) return void (await messenger.send(what.toLowerCase() === "piece" ? "Usage: /retry piece 14 2" : "Usage: /retry order 14"));
  // Stopped at its budget: no retry spends until Rye raises it; /retry order asks him on the budget card again.
  if (o.budgetHold === "stopped") {
    if (what.toLowerCase() !== "order") return void (await messenger.send(`Order ${o.seq} was stopped at its budget, so nothing in it is retried. /retry order ${o.seq} asks you for a new budget.`));
    const res = await resumeStoppedOrder(ctx.deps, o.id);
    if (!res.ok) return void (await messenger.send(`Order ${o.seq} is ${words(res.status ?? "gone")}; there is nothing to go on with.`));
    return void (await messenger.send(`Order ${o.seq} was stopped at its budget. Nothing is retried until you raise it: the budget card is above.`));
  }
  if (what.toLowerCase() === "order") {
    const res = await retryOrder(db, o.id);
    if (!res.ok) return void (await messenger.send(`Order ${o.seq} is ${words(res.status ?? "gone")}, with nothing failed to retry.`));
    if (res.pieces) return void (await messenger.send(`Retrying ${res.pieces} failed piece${res.pieces === 1 ? "" : "s"} of order ${o.seq}.`));
    return void (await messenger.send(`Retrying order ${o.seq} from ${stepWords(res.from)}. What is done stays done.`));
  }
  const code = pieceArg.toLowerCase().replace(/^p/, "");
  if (!/^\d+[a-z]?$/.test(code)) return void (await messenger.send(`Which piece? /retry piece ${o.seq} 2`));
  const rows = (await db.select().from(pieces).where(eq(pieces.orderId, o.id))).filter((p) => pieceCode(p) === code || (/^\d+$/.test(code) && p.n === Number(code)));
  if (!rows.length) return void (await messenger.send(`Order ${o.seq} has no piece ${code}.`));
  // F9: a piece stuck in redo or making (its last job dead, nothing running) is retried too.
  const tried: { piece: (typeof rows)[number]; from: string | null }[] = [];
  for (const p of rows) {
    const res = await retryPiece(db, p.id);
    if (res.ok) tried.push({ piece: p, from: res.from });
  }
  if (!tried.length) {
    const p = rows[0]!;
    // F9 follow-up: in making or redo with a job still pending or leased: say what it waits on, and nudge an overdue one.
    if (p.status === "making" || p.status === "redo") {
      return void (await messenger.send(await waitAnswer(ctx, o.seq, pieceCode(p), p)));
    }
    const reopened = p.status === "in_review" ? " Redo or Kill it in the review room." : "";
    return void (await messenger.send(`Piece ${code} of order ${o.seq} is ${words(p.status)}, with nothing stopped to retry.${reopened}`));
  }
  const first = tried[0]!;
  const whence = first.from === "revise" ? "its Redo, with your note" : stepWords(first.from);
  await messenger.send(`Retrying piece ${tried.length === 1 ? pieceCode(first.piece) : code} of order ${o.seq} from ${whence}.`);
}

/** "3:40 pm", or "Dec 6, 3:40 pm" on another day, in Rye's zone. */
function whenText(at: Date, timeZone: string, now = new Date()): string {
  const day = (d: Date) => d.toLocaleDateString("en-US", { timeZone, month: "short", day: "numeric" });
  return day(at) === day(now) ? clockTime(at, timeZone) : `${day(at)}, ${clockTime(at, timeZone)}`;
}

/**
 * F9 follow-up: what a piece that has sat in making or redo for over 30
 * minutes waits on, in plain words: the job (the deepest one: a child before
 * the driver waiting on it), its state and since when. A job past its lease
 * goes back to the queue; one due long ago that nothing took is queued again,
 * and the line names the service that should take it.
 */
async function waitAnswer(ctx: Ctx, seq: number, code: string, piece: typeof pieces.$inferSelect): Promise<string> {
  const { db } = ctx.deps;
  const tz = ctx.deps.config.timezone;
  const now = new Date();
  const w = await pieceWait(db, piece);
  const head = `Piece ${code} of order ${seq} has been ${words(piece.status)} since ${whenText(w.since, tz, now)}`;
  if (w.budgetHold === "held") return `${head}: order ${seq} is paused at its budget. Raise or Stop here on its budget card.`;
  // The deepest thing holding it: a child before the driver that waits on it.
  const job = w.children[0] ?? w.jobs.find((j) => j.kind !== "piece_advance") ?? w.jobs[0];
  if (!job) return `${head}, with nothing running for it. /retry piece ${seq} ${code} again in a minute, or Kill it in the review room.`;
  const what = KIND_WORDS[job.kind as JobKind]?.what ?? job.kind.replace(/_/g, " ");
  const lines = [`${head}, waiting on ${what}.`];
  if (job.status === "running" && job.leaseUntil && job.leaseUntil.getTime() < now.getTime()) {
    await reclaimExpired(db, now);
    lines.push(`It was running, but its service stopped under it at ${whenText(job.leaseUntil, tz, now)}. It's queued again.`);
  } else if (job.status === "running") {
    lines.push(`It has been running since ${whenText(job.updatedAt, tz, now)}.`);
  } else if (job.pendingChildren === 0 && job.runAfter.getTime() < now.getTime() - OVERDUE_MS) {
    await db.update(jobs).set({ status: "queued", runAfter: now }).where(and(eq(jobs.id, job.id), inArray(jobs.status, ["queued", "failed"])));
    lines.push(`It was due at ${whenText(job.runAfter, tz, now)} and nothing has taken it. It's queued again; if it sits, check that the ${ROLE_OF_KIND[job.kind as JobKind] ?? "worker"} service is running.`);
  } else if (job.runAfter.getTime() > now.getTime()) {
    lines.push(`Its next try is at ${whenText(job.runAfter, tz, now)}${job.status === "failed" ? ", after a failed one" : ""}.`);
  } else {
    lines.push(`It has been queued since ${whenText(job.updatedAt, tz, now)}.`);
  }
  return lines.join(" ");
}

/** After /retry of an upload: the failed orders it belongs to go back too. " Order 14 picks up where it stopped." or "". */
export async function retryOrdersOfUpload(ctx: Ctx, sourceId: string): Promise<string> {
  const ids = await failedOrdersOfUpload(ctx.deps.db, sourceId);
  const back: number[] = [];
  for (const id of ids) {
    const res = await retryOrder(ctx.deps.db, id);
    const o = res.ok ? await getOrder(ctx.deps.db, id) : null;
    if (o) back.push(o.seq);
  }
  if (!back.length) return "";
  return back.length === 1 ? ` Order ${back[0]} picks up where it stopped.` : ` Orders ${back.join(", ")} pick up where they stopped.`;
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
