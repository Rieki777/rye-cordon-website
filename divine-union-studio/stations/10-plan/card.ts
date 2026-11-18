// G0 on Telegram (M1 1.2): the order sheet card and its three buttons. The
// buttons are a thin layer over decideGate() (shared/order-gate.ts has the
// effects): Approve, Edit (a force-reply whose answer replans) and Kill (with
// its why). Plain text, no markup.
import { desc, eq } from "drizzle-orm";
import type { Db } from "../../shared/db/client.ts";
import { orderPlans, orders } from "../../shared/db/schema.ts";
import { askedWhy } from "../../shared/feedback.ts";
import { decideGate, latestGate, openGate, setGateMessage, type GateRow } from "../../shared/gates.ts";
import { laneLabel } from "../../shared/lanes.ts";
import type { Button, Messenger } from "../../shared/messenger.ts";
import { pieceCount, type OrderV1, type Plan, type PlanPiece } from "../../shared/order-contract.ts";
import { getOrder } from "../../shared/orders.ts";
import type { PlatformId } from "../../shared/platforms.ts";
import { readyText } from "./estimate.ts";

/** Short platform names for the card. */
export const PLATFORM_SHORT: Record<PlatformId, string> = {
  youtube_long: "YouTube",
  youtube_short: "Shorts",
  tiktok: "TikTok",
  instagram_reel: "Reels",
  instagram_feed: "IG feed",
  instagram_story: "Stories",
  facebook_reel: "FB Reels",
  facebook_video: "Facebook",
  linkedin: "LinkedIn",
  x: "X",
  threads: "Threads",
  pinterest: "Pinterest",
  bluesky: "Bluesky",
};

const FORMAT_WORD: Record<PlanPiece["format"], [string, string]> = {
  short: ["short", "shorts"],
  longform: ["long-form", "long-form pieces"],
  explainer: ["explainer", "explainers"],
  episode: ["episode", "episodes"],
};

/** "30-45 s", "8-12 min". */
export function lengthText(l: PlanPiece["length_sec"]): string {
  if (l.max < 120) return l.min === l.max ? `${l.max} s` : `${l.min}-${l.max} s`;
  const min = Math.round(l.min / 60);
  const max = Math.round(l.max / 60);
  return min === max ? `${max} min` : `${min}-${max} min`;
}

const money = (n: number): string => `$${n.toFixed(2)}`;

/** One piece's line: " 2  3 shorts, 30-45 s: Shorts, TikTok, Reels. Hiring week (videos 1, 2)". */
export function pieceLine(p: PlanPiece, order: Pick<OrderV1, "sources">): string {
  const [one, many] = FORMAT_WORD[p.format];
  const what = p.count > 1 ? `${p.count} ${many}` : one.charAt(0).toUpperCase() + one.slice(1);
  const videos = p.sources.map((s) => order.sources.find((o) => o.source_id === s.source_id)?.n).filter((n): n is number => n !== undefined);
  const from = videos.length ? ` (video${videos.length > 1 ? "s" : ""} ${videos.join(", ")})` : "";
  const flags = [p.tier_a_only ? "tier A only" : null].filter(Boolean);
  const line = `${what}, ${lengthText(p.length_sec)}: ${p.platforms.map((x) => PLATFORM_SHORT[x]).join(", ")}. ${p.intent}${from}${flags.length ? ` [${flags.join(", ")}]` : ""}`;
  return `${String(p.n).padStart(2)}  ${p.status === "dropped" ? `dropped: ${line}` : line}`;
}

export type PlanCard = { text: string; buttons: Button[][] };

/** The order sheet on Telegram. Pieces grouped by lane and series, in plan order. */
export function renderPlanCard(order: Pick<OrderV1, "seq" | "sources">, plan: Plan, gateId: string): PlanCard {
  const head = `Order ${order.seq} plan (v${plan.version}): ${pieceCount(plan)} pieces, est. ${money(plan.est_usd_total)}, ready in ${readyText(plan.est_ready_minutes)}`;
  const lines = [head];
  let group = "";
  for (const p of plan.pieces) {
    const label = laneLabel({ lane: p.lane, series: p.series }).replace(": ", ", ");
    if (label !== group) {
      lines.push(label);
      group = label;
    }
    lines.push(pieceLine(p, order));
  }
  for (const q of plan.questions) lines.push(`Question: ${q}`);
  for (const d of plan.deferred) lines.push(`Not yet: ${d}.`);
  for (const p of plan.pieces) {
    if (p.status === "dropped") continue;
    for (const d of p.deferred) lines.push(`Not yet: ${d}. Piece ${p.n} ships without it.`);
  }
  return {
    text: lines.join("\n"),
    buttons: [
      [
        { text: "Approve plan", data: `g:${gateId}:a` },
        { text: "Edit", data: `g:${gateId}:r` },
        { text: "Kill", data: `g:${gateId}:k` },
      ],
    ],
  };
}

export type CardDeps = { db: Db; messenger: Messenger };

/** Opens (or reuses) the order's G0 gate and sends the card for this plan. Returns the gate. */
export async function sendPlanCard(deps: CardDeps, order: Pick<OrderV1, "order_id" | "seq" | "sources" | "lane">, plan: Plan): Promise<GateRow> {
  const gate = await openGate(deps.db, { laneId: order.lane, kind: "order_plan", subjectRef: order.order_id });
  const card = renderPlanCard(order, plan, gate.id);
  const messageId = await deps.messenger.send(card.text, { buttons: card.buttons });
  await setGateMessage(deps.db, gate.id, messageId);
  return { ...gate, tgMessageId: messageId };
}

/** Who decides from Rye's chat. */
const RYE = "rye";

export type ButtonDeps = CardDeps & { loadPlan: (orderId: string, version: number) => Promise<Plan> };

/** A tap on a G0 card's button. The gate is the one the button names. */
export async function onPlanButton(deps: ButtonDeps, callbackId: string, gate: GateRow, action: "approve" | "redo" | "kill"): Promise<void> {
  const { db, messenger } = deps;
  const order = await getOrder(db, gate.subjectRef);
  if (!order) return void (await messenger.answerButton(callbackId, "That order is gone."));
  const nothingChanged = () => messenger.answerButton(callbackId, `Order ${order.seq} is ${order.status.replace("_", " ")}; nothing changed.`);
  const newest = await latestGate(db, order.id);
  if (newest && newest.id !== gate.id) return void (await messenger.answerButton(callbackId, `That card is out of date. Use the newest card for order ${order.seq}.`));
  const plan = order.planVersion > 0 ? await deps.loadPlan(order.id, order.planVersion) : undefined;
  if (action === "approve") {
    const res = await decideGate(db, gate.id, "approve", null, RYE, "telegram", gate.version, { plan });
    if (!res.ok) return void (await nothingChanged());
    await messenger.answerButton(callbackId, "Approved");
    await messenger.send(`Order ${order.seq} approved: ${plan ? pieceCount(plan) : 0} pieces in the making.`);
  } else if (action === "kill") {
    const res = await decideGate(db, gate.id, "kill", null, RYE, "telegram", gate.version, { plan });
    if (!res.ok) return void (await nothingChanged());
    await messenger.answerButton(callbackId, "Killed");
    const why = await messenger.send(`Killed order ${order.seq}. Why? One line teaches the planner. Or skip it.`, { forceReply: true });
    if (res.feedbackId !== null) await askedWhy(db, res.feedbackId, why);
  } else {
    if (gate.status !== "open" || order.status !== "plan_review") return void (await nothingChanged());
    const promptId = await messenger.send(`What should change in order ${order.seq}'s plan?`, { forceReply: true });
    const res = await decideGate(db, gate.id, "redo", null, RYE, "telegram", gate.version, { redoPromptMessageId: promptId, plan });
    if (!res.ok) return void (await nothingChanged());
    await messenger.answerButton(callbackId, "Edit");
  }
}

/** The order whose "What should change?" went out as this message, if any. */
export async function findOrderByEditPrompt(db: Db, messageId: number): Promise<{ orderId: string; seq: number } | null> {
  const [row] = await db
    .select({ orderId: orderPlans.orderId, seq: orders.seq })
    .from(orderPlans)
    .innerJoin(orders, eq(orders.id, orderPlans.orderId))
    .where(eq(orderPlans.editPromptMessageId, messageId))
    .orderBy(desc(orderPlans.version))
    .limit(1);
  return row ?? null;
}

/** Rye's reply to "What should change?": the Edit note, through decideGate. The order goes to planning. False if it wasn't waiting. */
export async function setOrderEditNote(deps: ButtonDeps, orderId: string, note: string): Promise<boolean> {
  const order = await getOrder(deps.db, orderId);
  const gate = await latestGate(deps.db, orderId);
  if (!order || gate?.status !== "redo" || order.planVersion === 0) return false;
  const plan = await deps.loadPlan(orderId, order.planVersion);
  return (await decideGate(deps.db, gate.id, "redo", note, RYE, "telegram", gate.version, { plan })).ok;
}
