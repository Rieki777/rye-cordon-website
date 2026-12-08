// A product decision's gate (upgrades v2 item 3). Rye answers a decision card
// on Telegram (stations/05-review/decision-card.ts, app/decisions.ts), and the
// answer lands here through decideGate():
//
//   choose  one of the decision's options (opts.option names it)
//   other   Something else: his words are the answer (the note is required)
//
// Both end the gate as decided, and the answer goes on the decisions row with
// a feedback_events record (kind process, target decision:<key>), kept as a
// record so no lessons run reads it. A note that arrives after the answer
// (a reply to an old Something else prompt) is added to the note; the answer
// itself never changes. Nothing here, or anywhere, answers a decision by
// itself: no default, no timeout.
import { eq, sql } from "drizzle-orm";
import type { Tx } from "./db/client.ts";
import { decisions } from "./db/schema.ts";
import { recordFeedback, targetRef } from "./feedback-events.ts";
import { GateNotAllowed } from "./gate-errors.ts";
import type { Effects, GateRow, Who } from "./gates.ts";
import { laneOf } from "./lanes.ts";

/** What a Something else answer is stored as. No option may use it. */
export const OTHER = "other";

/** The decision gate's subject. */
export const decisionSubject = (key: string): string => `decision:${key}`;

type DecisionRow = typeof decisions.$inferSelect;

async function decisionOfGate(tx: Tx, gate: GateRow): Promise<DecisionRow> {
  const [row] = await tx.select().from(decisions).where(eq(decisions.gateId, gate.id)).for("update");
  if (!row) throw new Error(`decision gate ${gate.id} has no decision`);
  return row;
}

/** How the memory keeps the answer: the question, then what he picked or said. */
export function answerText(d: Pick<DecisionRow, "question" | "options">, answer: string, note: string | null): string {
  const picked = answer === OTHER ? null : d.options.find((o) => o.key === answer)?.label ?? answer;
  if (picked === null) return `Decision: ${d.question} Rye answered: ${note ?? ""}`.trim();
  return `Decision: ${d.question} Rye picked: ${picked}.${note ? ` Note: ${note}` : ""}`;
}

async function remember(tx: Tx, d: DecisionRow, text: string, who: Who): Promise<void> {
  await recordFeedback(
    tx,
    { lane: laneOf(d.lane).id, kind: "process", stage: null, target: targetRef("decision", d.key), text, by: who.by, via: who.via, record: true },
    who.now,
  );
}

export const decisionEffects: Effects = {
  ownsFeedback: true,
  decide: async (tx, gate, decision, note, opts, who) => {
    const d = await decisionOfGate(tx, gate);
    if (d.answeredAt) throw new GateNotAllowed(`decision ${d.key} is already answered`);
    if (d.withdrawnAt) throw new GateNotAllowed(`decision ${d.key} was withdrawn`);
    let answer: string;
    if (decision === "choose") {
      const option = opts.option;
      if (!option || !d.options.some((o) => o.key === option)) throw new GateNotAllowed(`${option ?? "nothing"} is not an option on decision ${d.key}`);
      answer = option;
    } else if (decision === "other") {
      if (note === null) throw new GateNotAllowed(`Something else on decision ${d.key} needs your words`);
      answer = OTHER;
    } else {
      throw new GateNotAllowed(`a decision card takes one of its options or Something else, not ${decision}`);
    }
    await tx.update(decisions).set({ answer, note, answeredAt: who.now }).where(eq(decisions.key, d.key));
    await remember(tx, d, answerText(d, answer, note), who);
    return null;
  },
  // A note after the answer: added to it, never in place of it.
  addNote: async (tx, gate, _decision, note, _opts, who) => {
    const d = await decisionOfGate(tx, gate);
    if (!d.answeredAt || !d.answer) throw new GateNotAllowed(`decision ${d.key} has no answer to add a note to`);
    await tx
      .update(decisions)
      .set({ note: sql`CONCAT_WS(${"\n"}, ${decisions.note}, ${note})` })
      .where(eq(decisions.key, d.key));
    await remember(tx, d, `Decision: ${d.question} Rye added: ${note}`, who);
    return null;
  },
};
