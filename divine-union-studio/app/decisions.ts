// Decision cards on Telegram (upgrades v2 item 3): /decide, /decisions, the
// cards' buttons and the Something else reply. A thin layer over
// decideGate(): nothing here decides anything itself.
import { OTHER } from "../shared/decision-gate.ts";
import {
  answerLabel,
  decisionByGate,
  decisionByNotePrompt,
  openDecisions,
  recentlyAnswered,
  setDecisionMessages,
  type DecisionRow,
} from "../shared/decisions.ts";
import { decideGate, getGate, setGateMessage } from "../shared/gates.ts";
import { MessageGone } from "../shared/messenger.ts";
import {
  DECIDE_AT_ONCE,
  answeredCard,
  decideHeader,
  decisionCard,
  decisionsList,
  notePrompt,
  parseDecisionButton,
} from "../stations/05-review/decision-card.ts";
import type { Ctx } from "./context.ts";

const RYE = "rye";

/** /decide: the first five open decisions, one card each. */
export async function decideCommand(ctx: Ctx): Promise<void> {
  const { db, messenger } = ctx.deps;
  const open = await openDecisions(db);
  await messenger.send(decideHeader(open.length));
  for (const d of open.slice(0, DECIDE_AT_ONCE)) {
    const card = decisionCard(d, d.gateId);
    const messageId = await messenger.send(card.text, { buttons: card.buttons });
    await setDecisionMessages(db, d.key, { cardMessageId: messageId });
    await setGateMessage(db, d.gateId, messageId);
  }
}

/** /decisions: open ones and the last ten answers. */
export async function decisionsCommand(ctx: Ctx): Promise<void> {
  const { db, messenger } = ctx.deps;
  const [open, answered] = await Promise.all([openDecisions(db), recentlyAnswered(db, 10)]);
  await messenger.send(decisionsList(open, answered));
}

/** The card, edited to show its answer. A card that is gone is fine: the answer is saved. */
async function showAnswer(ctx: Ctx, key: string, gateId: string): Promise<void> {
  const d = await decisionByGate(ctx.deps.db, gateId);
  if (!d?.answer || d.key !== key || d.cardMessageId === null) return;
  try {
    await ctx.deps.messenger.edit(d.cardMessageId, answeredCard(d));
  } catch (err) {
    if (!(err instanceof MessageGone)) throw err;
  }
}

const already = (d: DecisionRow): string => (d.answer ? `Already answered: ${answerLabel(d)}.` : "That decision was withdrawn.");

/** A decision card's button. False for data that isn't one. */
export async function onDecisionButton(ctx: Ctx, callbackId: string, data: string): Promise<boolean> {
  const parsed = parseDecisionButton(data);
  if (!parsed) return false;
  const { db, messenger } = ctx.deps;
  const gate = await getGate(db, parsed.gateId);
  const d = gate?.kind === "decision" ? await decisionByGate(db, gate.id) : null;
  if (!gate || !d) {
    await messenger.answerButton(callbackId, "That decision is gone.");
    return true;
  }
  if (gate.status !== "open") {
    await messenger.answerButton(callbackId, already(d));
    await showAnswer(ctx, d.key, gate.id);
    return true;
  }
  if (parsed.option === OTHER) {
    // Nothing is decided until his words arrive.
    const promptId = await messenger.send(notePrompt(d), { forceReply: true });
    await setDecisionMessages(db, d.key, { notePromptMessageId: promptId });
    await messenger.answerButton(callbackId, "Reply with your answer.");
    return true;
  }
  const res = await decideGate(db, gate.id, "choose", null, RYE, "telegram", gate.version, { option: parsed.option });
  if (res.ok) {
    await messenger.answerButton(callbackId, "Saved.");
    await showAnswer(ctx, d.key, gate.id);
  } else if (res.reason === "not_allowed") {
    await messenger.answerButton(callbackId, "That isn't an answer on this card anymore. Send /decide for a fresh one.");
  } else {
    const now = await decisionByGate(db, gate.id);
    await messenger.answerButton(callbackId, now ? already(now) : "That decision is gone.");
    await showAnswer(ctx, d.key, gate.id);
  }
  return true;
}

/** Rye's reply to a Something else prompt: his answer, through decideGate. False if the message wasn't one. */
export async function answerDecisionNote(ctx: Ctx, promptMessageId: number, text: string): Promise<boolean> {
  const { db, messenger } = ctx.deps;
  const d = await decisionByNotePrompt(db, promptMessageId);
  if (!d) return false;
  const gate = await getGate(db, d.gateId);
  if (!gate) return false;
  const res = await decideGate(db, gate.id, "other", text, RYE, "telegram", gate.version);
  if (!res.ok) {
    await messenger.send("That decision has moved on, so this wasn't saved.");
    return true;
  }
  await messenger.send(res.noted ? `Added that to your answer: ${answerLabel((await decisionByGate(db, gate.id)) ?? d)}.` : "Got it. Saved as your answer.");
  await showAnswer(ctx, d.key, gate.id);
  return true;
}
