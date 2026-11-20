// G0 on Telegram (M1 1.2): the order sheet card and its three buttons. The
// buttons are a thin layer over decideGate() (shared/order-gate.ts has the
// effects): Approve, Edit (a force-reply whose answer replans) and Kill (with
// its why). Plain text, no markup.
import { desc, eq } from "drizzle-orm";
import { createLoginLink } from "../../app/web/auth.ts";
import type { Config } from "../../shared/config.ts";
import type { Db } from "../../shared/db/client.ts";
import { orderPlans, orders } from "../../shared/db/schema.ts";
import { askedWhy } from "../../shared/feedback.ts";
import { decideGate, latestGate, openGate, setGateMessage, type GateRow } from "../../shared/gates.ts";
import { laneLabel } from "../../shared/lanes.ts";
import type { Button, Messenger } from "../../shared/messenger.ts";
import { setEditPrompt } from "../../shared/order-gate.ts";
import { pieceCount, type Fill, type OrderV1, type Plan, type PlanPiece, type ShootItem } from "../../shared/order-contract.ts";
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

/** Telegram's limit is 4,096 characters; the card stays under this and says what it left out. */
export const CARD_MAX_CHARS = 3900;

/** "30-45 s", "8-12 min". */
export function lengthText(l: PlanPiece["length_sec"]): string {
  if (l.max < 120) return l.min === l.max ? `${l.max} s` : `${l.min}-${l.max} s`;
  const min = Math.round(l.min / 60);
  const max = Math.round(l.max / 60);
  return min === max ? `${max} min` : `${min}-${max} min`;
}

const money = (n: number): string => `$${n.toFixed(2)}`;
const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/** "about $4", "about 40 cents": the estimate as Rye says it. */
export function aboutUsd(n: number): string {
  if (n < 0.995) return `about ${Math.max(1, Math.round(n * 100))} cents`;
  return `about $${Math.round(n)}`;
}

/**
 * Minutes of Rye's review a plan asks for: about 75 seconds a short (watch,
 * decide), a long piece's own length plus 2 minutes. Rounded up to 5.
 */
export function reviewMinutes(plan: Pick<Plan, "pieces">): number {
  const live = plan.pieces.filter((p) => p.status === "planned");
  const min = live.reduce((n, p) => n + p.count * (p.format === "short" ? 1.25 : p.length_sec.max / 60 + 2), 0);
  return min === 0 ? 0 : Math.max(5, Math.ceil(min / 5) * 5);
}

/** "3:40 pm", in the Studio's time zone. */
export function clockTime(at: Date, timeZone: string): string {
  return at.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone }).replace(/\s?([AP])M$/i, (_m, x: string) => ` ${x.toLowerCase()}m`);
}

/** The G0 card's first line and the order sheet's summary: "12 pieces, about $4, ready by 3:40 pm, about 15 minutes of your review". */
export function summaryLine(plan: Plan, now: Date, timeZone: string): string {
  if (plan.mode === "director") return `${plural(plan.shoot_list.length, "part")} to film, ${aboutUsd(plan.est_usd_total)}`;
  const n = pieceCount(plan);
  const ready = new Date(now.getTime() + plan.est_ready_minutes * 60_000);
  const review = reviewMinutes(plan);
  return `${plural(n, "piece")}, ${aboutUsd(plan.est_usd_total)}, ready by ${clockTime(ready, timeZone)}${review ? `, about ${review} minutes of your review` : ""}`;
}
const clip = (s: string, n: number): string => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** "fills: 3 (cutaway: the roof going on; overlay: a map)", or null with none. */
export function fillsLine(fills: readonly Fill[]): string | null {
  if (fills.length === 0) return null;
  const examples = fills.slice(0, 2).map((f) => `${f.kind.replace("_", " ")}: ${clip(f.show, 40)}`);
  return `fills: ${fills.length} (${examples.join("; ")}${fills.length > 2 ? "; ..." : ""})`;
}

/** One piece's line: " 2  3 shorts, 30-45 s: Shorts, TikTok, Reels. Hiring week (videos 1, 2)", then its check and fills. */
export function pieceLine(p: PlanPiece, order: Pick<OrderV1, "sources">): string {
  const [one, many] = FORMAT_WORD[p.format];
  const what = p.count > 1 ? `${p.count} ${many}` : one.charAt(0).toUpperCase() + one.slice(1);
  const videos = p.sources.map((s) => order.sources.find((o) => o.source_id === s.source_id)?.n).filter((n): n is number => n !== undefined);
  const from = videos.length ? ` (video${videos.length > 1 ? "s" : ""} ${videos.join(", ")})` : "";
  const flags = [p.tier_a_only ? "tier A only" : null].filter(Boolean);
  const line = `${what}, ${lengthText(p.length_sec)}: ${p.platforms.map((x) => PLATFORM_SHORT[x]).join(", ")}. ${p.intent}${from}${flags.length ? ` [${flags.join(", ")}]` : ""}`;
  const head = `${String(p.n).padStart(2)}  ${p.status === "dropped" ? `dropped: ${line}` : line}`;
  if (p.status === "dropped") return head;
  const check = `    turn: ${clip(p.check.turn, 60)}; payoff: ${clip(p.check.payoff, 60)}; moment: ${clip(p.check.moment, 60)}; motif: ${clip(p.check.motif, 40)}`;
  const fills = fillsLine(p.fills);
  return [head, check, fills ? `    ${fills}` : null].filter(Boolean).join("\n");
}

/** Director mode: one live part to film. */
export function shootLine(s: ShootItem): string {
  const fills = fillsLine(s.fills);
  return [
    `${String(s.n).padStart(2)}  Film: "${clip(s.say, 120)}"`,
    `    ${s.angle}, ${s.phone}, ${s.place}, about ${Math.round(s.length_sec)} s. For: ${clip(s.intent, 80)}`,
    fills ? `    ${fills}` : null,
  ]
    .filter(Boolean)
    .join("\n");
}

export type PlanCard = { text: string; buttons: Button[][] };

/** The order sheet on Telegram. Pieces (or the shoot list) grouped by lane and series, in plan order. */
export function renderPlanCard(order: Pick<OrderV1, "seq" | "sources">, plan: Plan, gateId: string, opts: CardOptions = {}): PlanCard {
  const director = plan.mode === "director";
  const head = director
    ? `Order ${order.seq} shoot list (v${plan.version}): ${plan.shoot_list.length} live part${plan.shoot_list.length === 1 ? "" : "s"} to film, est. ${money(plan.est_usd_total)}`
    : `Order ${order.seq} plan (v${plan.version}): ${pieceCount(plan)} pieces, est. ${money(plan.est_usd_total)}, ready in ${readyText(plan.est_ready_minutes)}`;
  const body: string[] = [];
  let group = "";
  const items: { lane: PlanPiece["lane"]; series: string | null; text: string }[] = director
    ? plan.shoot_list.map((s) => ({ lane: s.lane, series: s.series, text: shootLine(s) }))
    : plan.pieces.map((p) => ({ lane: p.lane, series: p.series, text: pieceLine(p, order) }));
  for (const it of items) {
    const label = laneLabel({ lane: it.lane, series: it.series }).replace(": ", ", ");
    if (label !== group) {
      body.push(label);
      group = label;
    }
    body.push(it.text);
  }
  if (director) body.push("No footage yet: film these live, drop them, and the order goes on from there.");
  const tail: string[] = [];
  for (const q of plan.questions) tail.push(`Question: ${q}`);
  for (const d of plan.deferred) tail.push(`Not yet: ${d}.`);
  for (const p of plan.pieces) {
    if (p.status === "dropped") continue;
    for (const d of p.deferred) tail.push(`Not yet: ${d}. Piece ${p.n} ships without it.`);
  }
  // Keep the head and the tail; cut the body to fit, saying how much is on the web sheet.
  let lines = [head, ...body, ...tail];
  let cut = 0;
  while (lines.join("\n").length > CARD_MAX_CHARS && body.length > 0) {
    body.pop();
    cut++;
    lines = [head, ...body, `... ${cut} more line${cut === 1 ? "" : "s"} on the web order sheet.`, ...tail];
  }
  return {
    text: lines.join("\n").slice(0, CARD_MAX_CHARS),
    buttons: [
      [
        { text: director ? "Approve shoot list" : "Approve plan", data: `g:${gateId}:a` },
        { text: "Edit", data: `g:${gateId}:r` },
        { text: "Kill", data: `g:${gateId}:k` },
      ],
      // QA M6: the whole plan, on the web order sheet (a one-time sign-in link).
      ...(opts.sheetLink ? [[{ text: "Open order sheet", data: "", url: opts.sheetLink }]] : []),
    ],
  };
}

export type CardOptions = { sheetLink?: string; now?: Date; timeZone?: string };

export type CardDeps = { db: Db; messenger: Messenger; config?: Pick<Config, "studio"> & Partial<Pick<Config, "timezone">> };

/** The order sheet's one-time sign-in link (10 minutes, like /review's), when the web pages are on. */
async function sheetLinkOf(deps: CardDeps, seq: number): Promise<string | undefined> {
  const studio = deps.config?.studio;
  if (!studio?.sessionSecret) return undefined;
  return createLoginLink({ db: deps.db, secret: studio.sessionSecret, publicUrl: studio.publicUrl }, `/order/${seq}`);
}

/** Sends the card for this plan on the order's open G0 gate (opening one if none is open). Returns the gate. */
export async function sendPlanCard(deps: CardDeps, order: Pick<OrderV1, "order_id" | "seq" | "sources" | "lane">, plan: Plan): Promise<GateRow> {
  const gate = await openGate(deps.db, { laneId: order.lane, kind: "order_plan", subjectRef: order.order_id });
  const sheetLink = await sheetLinkOf(deps, order.seq);
  const card = renderPlanCard(order, plan, gate.id, { ...(sheetLink ? { sheetLink } : {}), ...(deps.config?.timezone ? { timeZone: deps.config.timezone } : {}) });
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
    const made = plan?.mode === "director" ? "film the parts, then drop the footage." : `${plan ? pieceCount(plan) : 0} pieces in the making.`;
    await messenger.send(`Order ${order.seq} approved: ${made}`);
  } else if (action === "kill") {
    const res = await decideGate(db, gate.id, "kill", null, RYE, "telegram", gate.version, { plan });
    if (!res.ok) return void (await nothingChanged());
    await messenger.answerButton(callbackId, "Killed");
    const why = await messenger.send(`Killed order ${order.seq}. Why? One line teaches the planner. Or skip it.`, { forceReply: true });
    if (res.feedbackId !== null) await askedWhy(db, res.feedbackId, why);
  } else {
    if (gate.status !== "open" || order.status !== "plan_review") return void (await nothingChanged());
    // Decide first: the force-reply goes out only for an Edit that took.
    const res = await decideGate(db, gate.id, "redo", null, RYE, "telegram", gate.version, { plan });
    if (!res.ok) return void (await nothingChanged());
    await messenger.answerButton(callbackId, "Edit");
    const promptId = await messenger.send(`What should change in order ${order.seq}'s plan?`, { forceReply: true });
    await setEditPrompt(db, order.id, order.planVersion, promptId);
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
