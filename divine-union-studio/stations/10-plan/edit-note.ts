// G0's Edit note, however Rye sends it (QA B4, 2026-11-19). Tapping Edit
// decides the order_plan gate Redo with no note yet (shared/order-gate.ts):
// the order stays in plan_review, and that gate (status redo, no
// decision_note) is the "awaiting note" marker. The note can then come:
// - as a reply to "What should change?" (app/inbound.ts, findOrderByEditPrompt);
// - as Rye's next plain message within EDIT_NOTE_WINDOW_MS, ahead of any
//   upload-note matching: most people type a new message on a phone;
// - as a voice note in that window: it is captured and transcribed like any
//   upload (tied to the order, so the story brain never takes it), and once
//   its words are in, they are the note (settleVoiceEditNotes, run on every
//   worker pass by the order_replan scheduler).
// Every path ends in setOrderEditNote, so the note goes through decideGate.
import { and, desc, eq, like } from "drizzle-orm";
import { deleteState, setState } from "../../shared/app-state.ts";
import { getJson, type BlobStore } from "../../shared/blob.ts";
import type { Db } from "../../shared/db/client.ts";
import { appState, gates, orders, transcripts, uploads } from "../../shared/db/schema.ts";
import type { Messenger } from "../../shared/messenger.ts";
import { Transcript } from "../../shared/transcript.ts";
import { setOrderEditNote } from "./card.ts";
import { loadPlan } from "./plan.ts";

/** How long after the Edit tap a plain message is taken as its note. */
export const EDIT_NOTE_WINDOW_MS = 30 * 60_000;

export type AwaitingNote = { orderId: string; seq: number; since: Date };

/** Since when the order's Edit has waited for its note, or null when it isn't waiting. */
export async function editNoteSince(db: Db, orderId: string): Promise<Date | null> {
  const [o] = await db.select({ status: orders.status }).from(orders).where(eq(orders.id, orderId));
  if (o?.status !== "plan_review") return null;
  const [g] = await db
    .select()
    .from(gates)
    .where(and(eq(gates.subjectRef, orderId), eq(gates.kind, "order_plan")))
    .orderBy(desc(gates.openedAt), desc(gates.id))
    .limit(1);
  if (!g || g.status !== "redo" || (g.decisionNote ?? "").trim() !== "") return null;
  return g.decidedAt ?? g.openedAt;
}

/** The order whose Edit tap is the newest one still waiting for its note, inside the window. */
export async function orderAwaitingEditNote(db: Db, now = new Date()): Promise<AwaitingNote | null> {
  const rows = await db.select({ id: orders.id, seq: orders.seq }).from(orders).where(eq(orders.status, "plan_review"));
  let best: AwaitingNote | null = null;
  for (const r of rows) {
    const since = await editNoteSince(db, r.id);
    if (!since || now.getTime() - since.getTime() > EDIT_NOTE_WINDOW_MS) continue;
    if (!best || since > best.since) best = { orderId: r.id, seq: r.seq, since };
  }
  return best;
}

export type EditNoteDeps = { db: Db; blobs: BlobStore; messenger: Messenger };

const planDeps = (deps: EditNoteDeps) => ({ db: deps.db, messenger: deps.messenger, loadPlan: (orderId: string, version: number) => loadPlan(deps.db, deps.blobs, orderId, version) });

/** Rye's words as the order's Edit note. The reply he hears is sent here. */
export async function applyEditNote(deps: EditNoteDeps, orderId: string, seq: number, text: string): Promise<boolean> {
  const ok = await setOrderEditNote(planDeps(deps), orderId, text);
  await deps.messenger.send(ok ? `Replanning order ${seq} with that.` : `Order ${seq} is no longer waiting for an edit note.`);
  return ok;
}

const voiceKey = (orderId: string) => `edit_voice:${orderId}`;

/** A voice note sent while the order waits: tied to the order (so the story brain skips it), its words become the note once transcribed. */
export async function holdVoiceEditNote(deps: EditNoteDeps, waiting: AwaitingNote, sourceId: string): Promise<void> {
  await deps.db.update(uploads).set({ orderId: waiting.orderId }).where(eq(uploads.sourceId, sourceId));
  await setState(deps.db, voiceKey(waiting.orderId), sourceId);
  await deps.messenger.send(`Got your voice note for order ${waiting.seq}'s edit. Replanning once it is transcribed.`);
}

/** Voice Edit notes whose words are in: each becomes its order's note. A note that can't be heard is said. Never throws. */
export async function settleVoiceEditNotes(deps: EditNoteDeps): Promise<number> {
  let done = 0;
  const held = await deps.db.select().from(appState).where(like(appState.key, "edit_voice:%"));
  for (const h of held) {
    try {
      const orderId = h.key.slice("edit_voice:".length);
      const [up] = await deps.db.select({ status: uploads.status, seq: uploads.seq }).from(uploads).where(eq(uploads.sourceId, h.value));
      const [o] = await deps.db.select({ seq: orders.seq }).from(orders).where(eq(orders.id, orderId));
      if (!up || !o || up.status === "failed" || up.status === "killed") {
        await deleteState(deps.db, h.key);
        if (o) await deps.messenger.send(`Couldn't hear the voice note for order ${o.seq}'s edit. Type what should change as your next message.`);
        continue;
      }
      if (up.status === "receiving" || up.status === "received") continue;
      const [tr] = await deps.db.select({ r2Key: transcripts.r2Key }).from(transcripts).where(eq(transcripts.sourceId, h.value));
      if (!tr) continue;
      const t = Transcript.parse(await getJson(deps.blobs, tr.r2Key));
      const words = t.utterances.map((u) => u.text.trim()).filter(Boolean).join(" ");
      await deleteState(deps.db, h.key);
      if (!words) {
        await deps.messenger.send(`The voice note for order ${o.seq}'s edit had no words in it. Type what should change as your next message.`);
        continue;
      }
      await applyEditNote(deps, orderId, o.seq, words);
      done++;
    } catch (err) {
      console.error(`Couldn't settle the voice edit note ${h.key}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return done;
}
