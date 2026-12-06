// The order card (M1 1.7): one Telegram message per order, edited in place
// as pieces arrive and are decided. Per-piece cards are never sent for an
// order's pieces; the review room is where they are watched.
//
//   Order 14: 23 pieces ready, 19 passed QC, 4 flagged. 2 still making.
//   [Open review room]  [Approve the 19]
//
// "Approve the 19" is ob:<orderId>:19:<tag>. The count and a tag of the
// pieces' gates ride in the data, so a tap on a card that no longer matches
// never approves more, or other pieces, than it said.
import { createHash } from "node:crypto";
import { createLoginLink } from "../../app/web/auth.ts";
import { getState, setState } from "../../shared/app-state.ts";
import type { Config } from "../../shared/config.ts";
import type { Db } from "../../shared/db/client.ts";
import { decideGates } from "../../shared/gates.ts";
import { lessonsUsedBy, lessonsUsedLine, type UsedLesson } from "../../shared/lessons.ts";
import { MessageGone, type Button, type Messenger } from "../../shared/messenger.ts";
import { noMaterials, type ReviewSource } from "../../shared/review-source.ts";
import { contextOf, orderReview, pingOrder, type OrderReview } from "./piece-review.ts";
import { pieceProblems } from "../10-plan/recovery.ts";

export type CardDeps = { db: Db; messenger: Messenger; review?: ReviewSource; config: Pick<Config, "studio"> };

const cardKey = (orderId: string): string => `review_card:${orderId}`;
const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Where the room is for this order. No token: the session cookie, or /review for a new link. */
export const roomUrl = (publicUrl: string, orderId: string): string => `${publicUrl}/review/${orderId}`;

/**
 * Eight hex characters naming the batch's gates, whatever their order. With
 * the order id and the count it keeps the button's data at 43 bytes,
 * inside Telegram's 64.
 */
export function batchTag(gateIds: readonly string[]): string {
  return createHash("sha256").update([...gateIds].sort().join(",")).digest("hex").slice(0, 8);
}

/** Once a piece is approved, the card says how to get its files (QA B1). */
export const DOWNLOAD_LINE = "Get the files: Open review room, then Package and download.";

/** The order driver's done message (app/order-jobs.ts): what happened, and where the files are. */
export function orderDoneLine(seq: number, why: string, approved: boolean): string {
  return `Order ${seq} is done: ${why}.${approved ? ` Get the files: /review ${seq}, then Package and download.` : ""}`;
}

/**
 * The card's text and buttons, from the order as it stands. link: the room
 * button's one-time sign-in link (QA M5); the bare room URL without one.
 * lessons: what the order's runs loaded (G9), named in one line.
 */
export function orderCard(r: OrderReview, publicUrl: string, link?: string, lessons: readonly UsedLesson[] = []): { text: string; buttons: Button[][] } {
  const c = r.counts;
  const seq = r.order.seq;
  const decided = [c.approved ? `${c.approved} approved` : null, c.redo ? `${c.redo} in redo` : null, c.killed ? `${c.killed} killed` : null].filter(Boolean);
  let text: string;
  if (c.ready === 0 && c.making === 0 && c.needsRedo === 0 && c.failed === 0 && decided.length) {
    text = `Order ${seq}: every piece decided. ${decided.join(", ")}.${c.approved ? ` ${DOWNLOAD_LINE}` : ""}`;
  } else {
    text = `Order ${seq}: ${plural(c.ready, "piece")} ready, ${c.passedQc} passed QC, ${c.flagged} flagged.`;
    // QA M3: a piece with no video isn't ready; it needs a Redo.
    if (c.needsRedo) text += c.needsRedo === 1 ? " 1 needs a Redo: its edit didn't pass its checks." : ` ${c.needsRedo} need a Redo: their edits didn't pass their checks.`;
    if (c.making) text += ` ${c.making} still making.`;
    // QA: a failed piece isn't "still making"; it says what Rye can do.
    if (c.failed) text += ` ${c.failed} failed: tap Retry in the review room, or /retry order ${seq}.`;
    if (decided.length) text += `\nSo far: ${decided.join(", ")}.${c.approved ? ` ${DOWNLOAD_LINE}` : ""}`;
  }
  // A Redo whose re-edit made no new version is back in review: the card says why.
  for (const p of r.pieces) if (p.reopened) text += `\nPiece ${p.piece.n}: ${p.reopened}`;
  // QA B3 (fix-flow): a failed piece, in plain words (stations/10-plan/recovery.ts).
  for (const p of pieceProblems(r.pieces.map((x) => x.piece))) text += `\n${p.text}`;
  // G9 (Rye's answer 5a): the lessons the miner, the Director and the packager used; none, no line.
  const used = lessonsUsedLine(lessons);
  if (used) text += `\n${used}`;
  const row: Button[] = [{ text: "Open review room", data: "", url: link ?? roomUrl(publicUrl, r.order.id) }];
  if (r.batch.count > 0) row.push({ text: `Approve the ${r.batch.count}`, data: `ob:${r.order.id}:${r.batch.count}:${batchTag(r.batch.items.map((i) => i.gateId))}` });
  return { text, buttons: [row] };
}

/**
 * The room button's link: a one-time sign-in link to the order's room (10
 * minutes, single use, like /review's), so Telegram's in-app browser, which
 * has no Safari session, lands signed in. A spent or late one still opens
 * the room in a browser that is signed in (app/web/auth.ts enterRoute).
 * Without the session secret, the bare room URL.
 */
async function roomLink(deps: CardDeps, orderId: string): Promise<string | undefined> {
  const { sessionSecret, publicUrl } = deps.config.studio;
  if (!sessionSecret) return undefined;
  return createLoginLink({ db: deps.db, secret: sessionSecret, publicUrl }, `/review/${orderId}`);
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
    const lessons = await lessonsUsedBy(deps.db, orderId);
    // Compared without the link: a card with nothing new is never edited just to mint one.
    const body = (() => {
      const plain = orderCard(r, publicUrl, undefined, lessons);
      return `${plain.text}\n${JSON.stringify(plain.buttons)}`;
    })();
    const had = await saved(deps.db, orderId);
    if (had && had.text === body) return outcome;
    const card = orderCard(r, publicUrl, await roomLink(deps, orderId), lessons);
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

export function parseOrderButton(data: string): { orderId: string; count: number; tag: string } | null {
  const m = /^ob:([0-9A-HJKMNP-TV-Z]{26}):(\d{1,4}):([0-9a-f]{8})$/.exec(data);
  return m ? { orderId: m[1]!, count: Number(m[2]), tag: m[3]! } : null;
}

/**
 * Telegram's "Approve the 19": every piece that passed QC with no flags and
 * isn't long-form, through decideGates (one transaction). A count or a set
 * of pieces that no longer matches the order approves nothing and puts the
 * new count on the card.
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
  if (r.batch.count !== parsed.count || batchTag(r.batch.items.map((i) => i.gateId)) !== parsed.tag) {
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
