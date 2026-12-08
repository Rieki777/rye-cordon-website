// G0 on Telegram (M1 1.2): the order sheet card and its three buttons. The
// buttons are a thin layer over decideGate() (shared/order-gate.ts has the
// effects): Approve, Edit (a force-reply whose answer replans) and Kill (with
// its why). Plain text, no markup.
import { desc, eq } from "drizzle-orm";
import { createLoginLink } from "../../app/web/auth.ts";
import { DEFAULT_STUDIO_TZ, type Config } from "../../shared/config.ts";
import { KILL_PROMPT } from "../../shared/kill-prompt.ts";
import type { Db } from "../../shared/db/client.ts";
import { orderPlans, orders } from "../../shared/db/schema.ts";
import { askedWhy } from "../../shared/feedback.ts";
import { decideGate, getGate, latestGate, openGate, setGateMessage, type GateRow } from "../../shared/gates.ts";
import { laneLabel } from "../../shared/lanes.ts";
import { lessonsUsedLine } from "../../shared/lessons.ts";
import type { Button, Messenger } from "../../shared/messenger.ts";
import { setEditPrompt } from "../../shared/order-gate.ts";
import { pieceCount, type Fill, type OrderV1, type Plan, type PlanPiece, type ShootItem } from "../../shared/order-contract.ts";
import { getOrder } from "../../shared/orders.ts";
import type { PlatformId } from "../../shared/platforms.ts";
import { DEFAULT_ORDER_BUDGET_MARGIN, orderBudgetUsd } from "../../shared/order-budget.ts";
import { cardNotes } from "./plan-notes.ts";
import { isBuiltInChoice } from "./clarify.ts";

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

/** "$10.80": the budget line's amount. */
const money = (usd: number): string => `$${usd.toFixed(2)}`;

/** The G0 card's first line and the order sheet's summary:"12 pieces, about $4, ready by 3:40 pm, about 15 minutes of your review". */
export function summaryLine(plan: Plan, now: Date, timeZone: string): string {
  if (plan.mode === "director") return `${plural(plan.shoot_list.length, "part")} to film, ${aboutUsd(plan.est_usd_total)}`;
  const n = pieceCount(plan);
  const ready = new Date(now.getTime() + plan.est_ready_minutes * 60_000);
  const review = reviewMinutes(plan);
  return `${plural(n, "piece")}, ${aboutUsd(plan.est_usd_total)}, ready by ${clockTime(ready, timeZone)}${review ? `, about ${review} minutes of your review` : ""}`;
}
const clip = (s: string, n: number): string => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** "fills: 3 (cutaway: the roof going on; overlay: a map)", or null with none. The order sheet shows them; the card no longer does. */
export function fillsLine(fills: readonly Fill[]): string | null {
  if (fills.length === 0) return null;
  const examples = fills.slice(0, 2).map((f) => `${f.kind.replace("_", " ")}: ${clip(f.show, 40)}`);
  return `fills: ${fills.length} (${examples.join("; ")}${fills.length > 2 ? "; ..." : ""})`;
}

/**
 * One piece in plain words: " 2  3 shorts, 30-45 s, for Shorts, TikTok, Reels: Hiring week (videos 1, 2)".
 * Its brief check, fills and tier A note are on the order sheet (QA copy, 2026-11-19).
 */
export function pieceLine(p: PlanPiece, order: Pick<OrderV1, "sources">): string {
  const [one, many] = FORMAT_WORD[p.format];
  const what = p.count > 1 ? `${p.count} ${many}` : one.charAt(0).toUpperCase() + one.slice(1);
  const videos = p.sources.map((s) => order.sources.find((o) => o.source_id === s.source_id)?.n).filter((n): n is number => n !== undefined);
  const from = videos.length ? ` (video${videos.length > 1 ? "s" : ""} ${videos.join(", ")})` : "";
  const line = `${what}, ${lengthText(p.length_sec)}, for ${p.platforms.map((x) => PLATFORM_SHORT[x]).join(", ")}: ${p.intent}${from}`;
  return `${String(p.n).padStart(2)}  ${p.status === "dropped" ? `Dropped: ${line}` : line}`;
}

/** Director mode: one live part to film. Its fills are on the order sheet. */
export function shootLine(s: ShootItem): string {
  return [`${String(s.n).padStart(2)}  Film: "${clip(s.say, 120)}"`, `    ${s.angle}, ${s.phone}, ${s.place}, about ${Math.round(s.length_sec)} s. For: ${clip(s.intent, 80)}`].join("\n");
}

/** When a held-back ask lands, from its milestone tag: "narration in your voice (M2, voiceover)" is the next build. */
export function deferredItem(d: string): { what: string; when: string } {
  const m = /^(.*?)\s*\((M\d+)\b[^)]*\)\s*\.?$/.exec(d.trim());
  if (!m) return { what: d.trim().replace(/\.$/, ""), when: "later" };
  const when = m[2] === "M2" ? "next build" : m[2] === "M3" ? "with posting" : "later";
  return { what: m[1]!, when };
}

/** Every "Not yet" on one line, with when each lands, and which pieces ship without them. */
export function notYetLine(plan: Pick<Plan, "deferred" | "pieces">): string | null {
  const items = new Map<string, string>();
  const add = (d: string) => {
    const { what, when } = deferredItem(d);
    if (!items.has(what)) items.set(what, when);
  };
  for (const d of plan.deferred) add(d);
  const without: number[] = [];
  for (const p of plan.pieces) {
    if (p.status === "dropped" || p.deferred.length === 0) continue;
    p.deferred.forEach(add);
    without.push(p.n);
  }
  if (items.size === 0) return null;
  const list = [...items].map(([what, when]) => `${what} (${when})`).join(", ");
  const it = items.size === 1 ? "it" : "them";
  const ships = without.length === 0 ? "" : without.length === 1 ? ` Piece ${without[0]} ships without ${it}.` : ` Pieces ${without.join(", ")} ship without ${it}.`;
  return `Not yet: ${list}.${ships}`;
}

export type PlanCard = { text: string; buttons: Button[][] };

/**
 * The order sheet on Telegram (QA copy, 2026-11-19): one line first, "Order
 * 14 plan: 12 pieces, about $4, ready by 3:40 pm, about 15 minutes of your
 * review.", then the pieces (or the shoot list) in plain words, grouped by
 * lane and series, then the questions and one Not yet line. The detail is on
 * the web order sheet.
 */
export function renderPlanCard(order: Pick<OrderV1, "seq" | "sources">, plan: Plan, gateId: string, opts: CardOptions = {}): PlanCard {
  const director = plan.mode === "director";
  const what = director ? "shoot list" : "plan";
  const summary = summaryLine(plan, opts.now ?? new Date(), opts.timeZone ?? DEFAULT_STUDIO_TZ);
  // Red team H5: where the order pauses for Rye's OK, under the summary line.
  const cap = money(orderBudgetUsd(plan.est_usd_total, opts.budgetMargin ?? DEFAULT_ORDER_BUDGET_MARGIN));
  const head = `Order ${order.seq} ${plan.version > 1 ? `new ${what}` : what}: ${summary}.\nIf it runs past ${cap}, it pauses and asks you.`;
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
  tail.push(...cardNotes(plan)); // fix-flow hook: skipped lanes and the first-order limits (plan-notes.ts)
  // G9 (Rye's answer 5a): the lessons the planner used, in one line; none, no line.
  const used = lessonsUsedLine(plan.lessons_used ?? []);
  if (used) tail.push(used);
  // G4 (Rye's answer 4c): each question the planner couldn't settle; its choices are buttons below.
  const asked = plan.questions.length > 1;
  plan.questions.forEach((q, i) => tail.push(`${asked ? `Question ${i + 1}` : "Question"}: ${q.question}${q.options.length ? "" : " (answer with Edit)"}`));
  const notYet = notYetLine(plan);
  if (notYet) tail.push(notYet);
  // Keep the head and the tail; cut the body to fit, saying how much is on the order sheet.
  let lines = [head, ...body, ...tail];
  let cut = 0;
  while (lines.join("\n").length > CARD_MAX_CHARS && body.length > 0) {
    body.pop();
    cut++;
    lines = [head, ...body, `... ${cut} more on the order sheet.`, ...tail];
  }
  return {
    text: lines.join("\n").slice(0, CARD_MAX_CHARS),
    buttons: [
      [
        { text: director ? "Approve shoot list" : "Approve plan", data: `g:${gateId}:a` },
        { text: "Edit", data: `g:${gateId}:r` },
        { text: "Kill", data: `g:${gateId}:k` },
      ],
      ...questionButtons(plan, gateId),
      // QA M6: the whole plan, on the web order sheet (a one-time sign-in link).
      ...(opts.sheetLink ? [[{ text: "Open order sheet", data: "", url: opts.sheetLink }]] : []),
    ],
  };
}

/** Telegram shows about this much of a button's text. */
const BUTTON_CHARS = 60;

/**
 * G4: one row per choice, under the G0 buttons: "On the receipt", or "1: On
 * the receipt" when the card asks more than one question. The data names the
 * gate, the question and the choice (q:<gateId>:<q>:<choice>). A choice that
 * only says "you decide" or "skip" never gets a button: Approve means that.
 */
export function questionButtons(plan: Pick<Plan, "questions">, gateId: string): Button[][] {
  const many = plan.questions.length > 1;
  return plan.questions.flatMap((q, qi) =>
    q.options.flatMap((o, oi) => (isBuiltInChoice(o) ? [] : [[{ text: clip(`${many ? `${qi + 1}: ` : ""}${o}`, BUTTON_CHARS), data: `q:${gateId}:${qi}:${oi}` }]])),
  );
}

const QUESTION_DATA = /^q:([0-9A-Za-z]{1,40}):(\d):(\d)$/;
export const isPlanQuestionButton = (data: string): boolean => QUESTION_DATA.test(data);

/** How a pick is kept as the replan's note: the lessons run reads it as Rye's answer. */
export const PLAN_ANSWER_PREFIX = "Answered on the plan: ";

/**
 * G4: a tap on a question's choice under the plan card replans with the pick
 * as the Edit note ("Answered on the plan: Should the long one open on the
 * receipt or on the stare? On the receipt"), through decideGate, which keeps
 * the note as a taste note at stage order (G3). An out-of-date card, or a plan
 * already decided, changes nothing.
 */
export async function onPlanQuestion(deps: ButtonDeps, callbackId: string, data: string): Promise<void> {
  const { db, messenger } = deps;
  const m = QUESTION_DATA.exec(data);
  const gate = m ? await getGate(db, m[1]!) : null;
  if (!m || !gate || gate.kind !== "order_plan") return void (await messenger.answerButton(callbackId, "Unknown button"));
  const order = await getOrder(db, gate.subjectRef);
  if (!order) return void (await messenger.answerButton(callbackId, "That order is gone."));
  const newest = await latestGate(db, order.id);
  if (newest?.id !== gate.id) return void (await messenger.answerButton(callbackId, `That card is out of date. Use the newest card for order ${order.seq}.`));
  if (gate.status !== "open" || order.status !== "plan_review") return void (await messenger.answerButton(callbackId, `Order ${order.seq} is ${order.status.replace("_", " ")}; nothing changed.`));
  const plan = await deps.loadPlan(order.id, order.planVersion);
  const q = plan.questions[Number(m[2])];
  const pick = q?.options[Number(m[3])];
  if (!q || !pick) return void (await messenger.answerButton(callbackId, "Unknown button"));
  const note = `${PLAN_ANSWER_PREFIX}${q.question} ${pick}`;
  const res = await decideGate(db, gate.id, "redo", note, RYE, "telegram", gate.version, { plan });
  if (!res.ok) return void (await messenger.answerButton(callbackId, `Order ${order.seq}'s plan changed; nothing changed.`));
  await messenger.answerButton(callbackId, "Got it");
  await messenger.send(`Replanning order ${order.seq} with your pick: ${pick}.`);
}

/** budgetMargin: ORDER_BUDGET_MARGIN, for the line saying where the order pauses (red team H5). */
export type CardOptions = { sheetLink?: string; now?: Date; timeZone?: string; budgetMargin?: number };

/** config: ORDER_BUDGET_MARGIN for the budget line and the budget Approve sets; studio for the order sheet link. */
export type CardDeps = { db: Db; messenger: Messenger; config?: Partial<Pick<Config, "studio" | "orders" | "timezone">> };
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
  const card = renderPlanCard(order, plan, gate.id, {
    ...(sheetLink ? { sheetLink } : {}),
    ...(deps.config?.timezone ? { timeZone: deps.config.timezone } : {}),
    ...(deps.config?.orders ? { budgetMargin: deps.config.orders.budgetMargin } : {}),
  });
  const messageId = await deps.messenger.send(card.text, { buttons: card.buttons });
  await setGateMessage(deps.db, gate.id, messageId);
  return { ...gate, tgMessageId: messageId };
}

/** Who decides from Rye's chat. */
const RYE = "rye";

export type ButtonDeps = CardDeps & { loadPlan: (orderId: string, version: number) => Promise<Plan>; budgetMargin?: number | undefined };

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
    const margin = deps.budgetMargin ?? deps.config?.orders?.budgetMargin;
    const res = await decideGate(db, gate.id, "approve", null, RYE, "telegram", gate.version, { plan, ...(margin ? { orderBudgetMargin: margin } : {}) });
    if (!res.ok) return void (await nothingChanged());
    await messenger.answerButton(callbackId, "Approved");
    const made = plan?.mode === "director" ? "film the parts, then drop the footage." : `${plan ? pieceCount(plan) : 0} pieces in the making.`;
    await messenger.send(`Order ${order.seq} approved: ${made}`);
  } else if (action === "kill") {
    const res = await decideGate(db, gate.id, "kill", null, RYE, "telegram", gate.version, { plan });
    if (!res.ok) return void (await nothingChanged());
    await messenger.answerButton(callbackId, "Killed");
    const why = await messenger.send(`Killed order ${order.seq}. ${KILL_PROMPT}`, { forceReply: true });
    if (res.feedbackId !== null) await askedWhy(db, res.feedbackId, why);
  } else {
    if (gate.status !== "open" || order.status !== "plan_review") return void (await nothingChanged());
    // Decide first: the force-reply goes out only for an Edit that took.
    const res = await decideGate(db, gate.id, "redo", null, RYE, "telegram", gate.version, { plan });
    if (!res.ok) return void (await nothingChanged());
    await messenger.answerButton(callbackId, "Edit");
    // QA B4: the note may be a reply, or just the next message (stations/10-plan/edit-note.ts).
    const promptId = await messenger.send(`What should change in order ${order.seq}'s plan? Send it as your next message.`, { forceReply: true });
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
