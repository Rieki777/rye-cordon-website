// Clarifying questions before the plan (workflow scan W2). When the router
// can't route the order at all (no lane, or no idea what to make), it may
// offer up to 3 multiple-choice questions (G4 retired the "brief under 25
// words" trigger; the planner asks the rest on the plan card); they go out
// once as Telegram buttons, each with "You decide", and a Skip on the last.
// Optional: the plan waits at most CLARIFY_WAIT_MS, then goes ahead with
// whatever was answered. The state is one app_state row per order.
import { and, eq, like } from "drizzle-orm";
import { getState, setState } from "../../shared/app-state.ts";
import type { Db } from "../../shared/db/client.ts";
import { feedbackEvents } from "../../shared/db/schema.ts";
import { recordFeedback, targetRef } from "../../shared/feedback-events.ts";
import type { LaneId } from "../../shared/lanes.ts";
import type { Messenger } from "../../shared/messenger.ts";
import type { OrderV1 } from "../../shared/order-contract.ts";
import { getOrder } from "../../shared/orders.ts";
import { briefText, type ClarifyQuestion } from "./route.ts";

/** How long the plan waits for answers before going ahead. */
export const CLARIFY_WAIT_MS = 30 * 60_000;

export type ClarifyState = {
  askedAt: string;
  questions: ClarifyQuestion[];
  /** Per question: the option index, "d" for you decide, or null while unanswered. */
  answers: (number | "d" | null)[];
  /** Rye tapped Skip: plan with what's answered. */
  skipped: boolean;
};

const key = (orderId: string): string => `clarify:${orderId}`;

export async function clarifyOf(db: Db, orderId: string): Promise<ClarifyState | null> {
  const raw = await getState(db, key(orderId));
  return raw ? (JSON.parse(raw) as ClarifyState) : null;
}

/** Answered, skipped or timed out: the plan may go ahead. */
export function clarifyDone(s: ClarifyState, now = new Date()): boolean {
  return s.skipped || s.answers.every((a) => a !== null) || now.getTime() - new Date(s.askedAt).getTime() >= CLARIFY_WAIT_MS;
}

/** The answers as lines for the brief: "How long should the YouTube piece be? 8 to 12 minutes". */
export function answerLines(s: ClarifyState | null): string[] {
  if (!s) return [];
  return s.questions.flatMap((q, i) => {
    const a = s.answers[i];
    if (a === null || a === undefined) return [];
    return [`${q.question} ${a === "d" ? "(you decide)" : (q.options[a] ?? "")}`];
  });
}

/**
 * G5: Rye's whole brief as the planner read it, with his answers, for the
 * runs after the plan (the miner, the Director, the packager), fenced by each.
 */
export async function orderBrief(db: Db, order: OrderV1): Promise<string> {
  return briefText(order, answerLines(await clarifyOf(db, order.order_id)));
}

/** How an answer is kept: the lessons run reads it as Rye's words before a plan. */
export const ANSWER_PREFIX = "Answered before the plan: ";

/**
 * G3 (Ask and Learn): each answer a plan used is kept as a taste note at
 * stage order, about the order, in each lane the plan covers, so a lessons
 * run can fold the same answer, given order after order, into a lesson. Once
 * per order: a second call keeps nothing new.
 */
export async function keepAnswers(db: Db, orderId: string, lanes: readonly LaneId[], s: ClarifyState | null, now = new Date()): Promise<number> {
  const lines = answerLines(s);
  if (lines.length === 0 || lanes.length === 0) return 0;
  const target = targetRef("order", orderId);
  const [had] = await db
    .select({ id: feedbackEvents.id })
    .from(feedbackEvents)
    .where(and(eq(feedbackEvents.target, target), eq(feedbackEvents.stage, "order"), like(feedbackEvents.text, `${ANSWER_PREFIX}%`)))
    .limit(1);
  if (had) return 0;
  let kept = 0;
  for (const lane of new Set(lanes)) {
    for (const line of lines) {
      await recordFeedback(db, { lane, kind: "taste", stage: "order", target, text: `${ANSWER_PREFIX}${line}`, summary: "Answer to a question before a plan", via: "telegram" }, now);
      kept++;
    }
  }
  return kept;
}

/**
 * Item 2 (live order 2): the model wrote "You decide" as an option and the
 * buttons added their own, so it showed twice. Choices that mean the same as
 * a built-in button (You decide, Skip) are dropped wherever question buttons
 * are built, case and punctuation aside.
 */
const BUILT_IN = new Set(["you decide", "your call", "up to you", "you choose", "you pick", "dealer's choice", "no preference", "skip", "skip it", "skip this", "skip this one", "skip, just plan it", "just plan it"]);
export const isBuiltInChoice = (text: string): boolean => BUILT_IN.has(text.trim().toLowerCase().replace(/[’]/g, "'").replace(/[.!\s]+$/, "").replace(/\s+/g, " "));
/** The model's own choices: built-in look-alikes and repeats dropped. */
export function ownChoices(options: readonly string[]): string[] {
  const seen = new Set<string>();
  return options.filter((o) => {
    const k = o.trim().toLowerCase();
    if (!k || isBuiltInChoice(o) || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** Sends the questions, one message each with its options as buttons. Saves the state first, so a tap always finds it. */
export async function askClarify(db: Db, messenger: Messenger, orderId: string, seq: number, questions: readonly ClarifyQuestion[], now = new Date()): Promise<void> {
  const state: ClarifyState = { askedAt: now.toISOString(), questions: [...questions], answers: questions.map(() => null), skipped: false };
  await setState(db, key(orderId), JSON.stringify(state));
  await messenger.send(`Order ${seq}: ${questions.length === 1 ? "one quick question" : `${questions.length} quick questions`} before I plan. Tap an answer, or skip.`);
  for (const [qi, q] of questions.entries()) {
    // Each option keeps its index in q.options, so a tap reads the answer it showed.
    const options = q.options.flatMap((text, oi) => (ownChoices([text]).length ? [[{ text, data: `c:${orderId}:${qi}:${oi}` }]] : []));
    const last = qi === questions.length - 1 ? [[{ text: "Skip, just plan it", data: `c:${orderId}:${qi}:s` }]] : [];
    await messenger.send(q.question, { buttons: [...options, [{ text: "You decide", data: `c:${orderId}:${qi}:d` }], ...last] });
  }
}

export const isClarifyButton = (data: string): boolean => /^c:[0-9A-Za-z]{1,40}:\d:(\d|d|s)$/.test(data);

/** A tap on a clarifying answer. When the last answer is in (or Skip), the plan goes ahead on the next pass. */
export async function onClarifyButton(deps: { db: Db; messenger: Messenger }, callbackId: string, data: string, now = new Date()): Promise<void> {
  const m = /^c:([0-9A-Za-z]{1,40}):(\d):(\d|d|s)$/.exec(data);
  const orderId = m?.[1] ?? "";
  const state = m ? await clarifyOf(deps.db, orderId) : null;
  const order = state ? await getOrder(deps.db, orderId) : null;
  if (!m || !state || !order) return void (await deps.messenger.answerButton(callbackId, "Unknown button"));
  if (clarifyDone(state, now) || order.planVersion > 0) return void (await deps.messenger.answerButton(callbackId, "The plan is already on its way."));
  const qi = Number(m[2]);
  if (m[3] === "s") state.skipped = true;
  else if (qi < state.answers.length) state.answers[qi] = m[3] === "d" ? "d" : Number(m[3]);
  await setState(deps.db, key(orderId), JSON.stringify(state));
  await deps.messenger.answerButton(callbackId, m[3] === "s" ? "Skipped" : "Got it");
  if (clarifyDone(state, now)) await deps.messenger.send(`Planning order ${order.seq} now.`);
}
