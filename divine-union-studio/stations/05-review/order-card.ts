// The order card (M1 1.7): one Telegram message per order, edited in place
// as pieces arrive and are decided. Per-piece cards are never sent for an
// order's pieces; the review room is where they are watched.
//
//   Order 14: 23 pieces ready, 19 passed QC, 4 flagged. 2 still making.
//   [Open review room]  [Approve the 19]
//
// "Approve the 19" is ob:<orderId>:19. The count rides in the data, so a tap
// on a card that no longer matches never approves more than it said.
import { getState, setState } from "../../shared/app-state.ts";
import type { Config } from "../../shared/config.ts";
import type { Db } from "../../shared/db/client.ts";
import { decideGates } from "../../shared/gates.ts";
import { MessageGone, type Button, type Messenger } from "../../shared/messenger.ts";
import { noMaterials, type ReviewSource } from "../../shared/review-source.ts";
import { contextOf, orderReview, pingOrder, type OrderReview } from "./piece-review.ts";

export type CardDeps = { db: Db; messenger: Messenger; review?: ReviewSource; config: Pick<Config, "studio"> };

const cardKey = (orderId: string): string => `review_card:${orderId}`;
const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Where the room is for this order. No token: the session cookie, or /review for a new link. */
export const roomUrl = (publicUrl: string, orderId: string): string => `${publicUrl}/review/${orderId}`;

/** The card's text and buttons, from the order as it stands. */
export function orderCard(r: OrderReview, publicUrl: string): { text: string; buttons: Button[][] } {
  const c = r.counts;
  const seq = r.order.seq;
  const decided = [c.approved ? `${c.approved} approved` : null, c.redo ? `${c.redo} in redo` : null, c.killed ? `${c.killed} killed` : null].filter(Boolean);
  let text: string;
  if (c.ready === 0 && c.making === 0 && decided.length) {
    text = `Order ${seq}: every piece decided. ${decided.join(", ")}.`;
  } else {
    text = `Order ${seq}: ${plural(c.ready, "piece")} ready, ${c.passedQc} passed QC, ${c.flagged} flagged.`;
    if (c.making) text += ` ${c.making} still making.`;
    if (decided.length) text += `\nSo far: ${decided.join(", ")}.`;
  }
  const row: Button[] = [{ text: "Open review room", data: "", url: roomUrl(publicUrl, r.order.id) }];
  if (r.batch.count > 0) row.push({ text: `Approve the ${r.batch.count}`, data: `ob:${r.order.id}:${r.batch.count}` });
  return { text, buttons: [row] };
}

type Saved = { messageId: number; text: string };

async function saved(db: Db, orderId: string): Promise<Saved | null> {
  const raw = await getState(db, cardKey(orderId));
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Saved;
  } catch {
    return null;
  }
}

/**
 * Sends the order's card, or edits the one Rye has. Then looks again: if a
 * piece arrived or was decided while it ran (a ping asked for meanwhile
 * found this job live), it edits once more, up to three passes.
 */
export async function sendOrderCard(deps: CardDeps, orderId: string): Promise<"sent" | "edited" | "unchanged" | "no_order"> {
  const publicUrl = deps.config.studio.publicUrl;
  let outcome: "sent" | "edited" | "unchanged" = "unchanged";
  for (let pass = 0; pass < 3; pass++) {
    const r = await orderReview(deps.db, deps.review ?? noMaterials, orderId);
    if (!r) return "no_order";
    if (r.pieces.length === 0) return outcome;
    const card = orderCard(r, publicUrl);
    const body = `${card.text}\n${JSON.stringify(card.buttons)}`;
    const had = await saved(deps.db, orderId);
    if (had && had.text === body) return outcome;
    if (had) {
      try {
        await deps.messenger.edit(had.messageId, card.text, { buttons: card.buttons });
        await setState(deps.db, cardKey(orderId), JSON.stringify({ messageId: had.messageId, text: body }));
        outcome = outcome === "sent" ? "sent" : "edited";
        continue;
      } catch (err) {
        if (!(err instanceof MessageGone)) throw err;
      }
    }
    const messageId = await deps.messenger.send(card.text, { buttons: card.buttons });
    await setState(deps.db, cardKey(orderId), JSON.stringify({ messageId, text: body }));
    outcome = "sent";
  }
  return outcome;
}

export function parseOrderButton(data: string): { orderId: string; count: number } | null {
  const m = /^ob:([0-9A-HJKMNP-TV-Z]{26}):(\d{1,4})$/.exec(data);
  return m ? { orderId: m[1]!, count: Number(m[2]) } : null;
}

/**
 * Telegram's "Approve the 19": every piece that passed QC with no flags and
 * isn't long-form, through decideGates (one transaction). A count that no
 * longer matches the order approves nothing and puts the new count on the card.
 */
export async function onOrderButton(deps: CardDeps, callbackId: string, data: string): Promise<boolean> {
  const parsed = parseOrderButton(data);
  if (!parsed) return false;
  const { db, messenger } = deps;
  const r = await orderReview(db, deps.review ?? noMaterials, parsed.orderId);
  if (!r) {
    await messenger.answerButton(callbackId, "That order is gone.");
    return true;
  }
  if (r.batch.count !== parsed.count) {
    await messenger.answerButton(callbackId, `The order changed: ${plural(r.batch.count, "piece")} can go in one tap now. The card has the new count.`);
    await pingOrder(db, parsed.orderId, r.order.lane);
    return true;
  }
  const byGate = new Map(r.pieces.map((p) => [p.gate?.id, p]));
  const res = await decideGates(
    db,
    r.batch.items.map((i) => ({ gateId: i.gateId, decision: "approve" as const, version: i.version, opts: { review: contextOf(byGate.get(i.gateId)!.materials) } })),
    "rye",
    "telegram",
  );
  const skipped = res.skipped.length ? ` ${res.skipped.length} changed meanwhile and were left alone.` : "";
  await messenger.answerButton(callbackId, `Approved ${res.decided.length}.${skipped}`);
  await pingOrder(db, parsed.orderId, r.order.lane);
  return true;
}
