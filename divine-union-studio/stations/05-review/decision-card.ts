// The decision card (upgrades v2 item 3): one Telegram message per open
// product decision. Pure: words and buttons from the row, nothing sent here.
//
//   Divine Union on Facebook?
//   The social plan says no: that audience is the likeliest to take it straight.
//   [No, not now (recommended)]
//   [Yes]
//   [Something else]
//
// A button is dc:<gateId>:<option key>, or dc:<gateId>:other for Something
// else, which asks for his words. app/decisions.ts answers the taps through
// decideGate().
import type { DecisionOption } from "../../shared/db/schema.ts";
import { OTHER } from "../../shared/decision-gate.ts";
import type { Button } from "../../shared/messenger.ts";

/** What a card needs from a decisions row. */
export type CardDecision = {
  question: string;
  context: string | null;
  kind: "normal" | "destructive" | "billing";
  options: DecisionOption[];
  recommended: string | null;
  answer: string | null;
  note: string | null;
};

/** /decide shows at most this many cards at once. */
export const DECIDE_AT_ONCE = 5;

export const RECOMMENDED = " (recommended)";
export const SOMETHING_ELSE = "Something else";

/** The line a careful kind adds. A normal decision adds none. */
export const KIND_LINE: Record<CardDecision["kind"], string | null> = {
  normal: null,
  destructive: "This one can't be undone later.",
  billing: "This one is about money.",
};

/** The card's text and buttons, one button per row so each reads in full on a phone. */
export function decisionCard(d: CardDecision, gateId: string): { text: string; buttons: Button[][] } {
  const lines = [d.question];
  if (d.context) lines.push(d.context);
  const careful = KIND_LINE[d.kind];
  if (careful) lines.push(careful);
  for (const o of d.options) if (o.detail) lines.push(`${o.label}: ${o.detail}`);
  const buttons: Button[][] = d.options.map((o) => [{ text: o.key === d.recommended ? `${o.label}${RECOMMENDED}` : o.label, data: `dc:${gateId}:${o.key}` }]);
  buttons.push([{ text: SOMETHING_ELSE, data: `dc:${gateId}:${OTHER}` }]);
  return { text: lines.join("\n"), buttons };
}

/** The answer in words. */
export function answerWords(d: Pick<CardDecision, "options" | "answer" | "note">): string {
  if (d.answer === OTHER) return `${SOMETHING_ELSE}: ${d.note ?? ""}`.trim();
  const label = d.options.find((o) => o.key === d.answer)?.label ?? d.answer ?? "";
  return d.note ? `${label}. Note: ${d.note}` : label;
}

/** The card once answered: the question and the answer, no buttons. */
export function answeredCard(d: CardDecision): string {
  return `${d.question}\nAnswered: ${answerWords(d)}`;
}

/** The force-reply prompt after Something else. */
export function notePrompt(d: Pick<CardDecision, "question">): string {
  return `Your answer to: ${d.question}\nReply here with it.`;
}

/** /decide's first line. */
export function decideHeader(open: number): string {
  if (open === 0) return "No decisions waiting.";
  const shown = Math.min(open, DECIDE_AT_ONCE);
  const more = open - shown;
  const head = open === 1 ? "1 decision waiting." : `${open} decisions waiting.`;
  return more > 0 ? `${head} Here are ${shown}; send /decide again for the other ${more}.` : `${head} Tap one answer on each.`;
}

/** /decisions: what's open, and what was answered lately. */
export function decisionsList(open: readonly CardDecision[], answered: readonly CardDecision[]): string {
  if (open.length === 0 && answered.length === 0) return "No decisions yet.";
  const lines: string[] = [];
  lines.push(open.length ? `Open (${open.length}):` : "Nothing open.");
  for (const d of open) lines.push(`- ${d.question}`);
  if (answered.length) {
    lines.push("Answered lately:");
    for (const d of answered) lines.push(`- ${d.question} ${answerWords(d)}`);
  }
  if (open.length) lines.push("/decide to answer them.");
  return lines.join("\n");
}

/** A decision card's button, or null for any other data. */
export function parseDecisionButton(data: string): { gateId: string; option: string } | null {
  const m = /^dc:([0-9A-HJKMNP-TV-Z]{26}):([a-z0-9][a-z0-9-]{0,19})$/.exec(data);
  return m ? { gateId: m[1]!, option: m[2]! } : null;
}
