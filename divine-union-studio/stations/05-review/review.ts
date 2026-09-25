// Station 5: review cards, the Saturday batch, and the three buttons.
import { and, eq } from "drizzle-orm";
import type { Brief, Clip } from "../../shared/contract.ts";
import type { Db } from "../../shared/db/client.ts";
import { clips, uploads } from "../../shared/db/schema.ts";
import { clipCode } from "../../shared/ids.ts";
import type { Messenger } from "../../shared/messenger.ts";
import { clipsOf, getBrief, getClip, getUpload, type ClipRow } from "../../shared/repo.ts";
import { IllegalTransition, transitionClip } from "../../shared/status.ts";
import { copyHeader, copyParts, longformParts, renderClipCard, renderLongformCard } from "./card.ts";

export type ReviewDeps = { db: Db; messenger: Messenger };

function clipOf(brief: Brief, clipId: string): Clip {
  const clip = brief.clips.find((c) => c.clip_id === clipId);
  if (!clip) throw new Error(`Clip ${clipId} is not in brief ${brief.source_id}`);
  return clip;
}

export async function sendCard(deps: ReviewDeps, seq: number, brief: Brief, row: ClipRow): Promise<void> {
  const card =
    row.n === 0
      ? renderLongformCard(seq, row.clipId, brief.longform ?? missingLongform(brief))
      : renderClipCard(seq, row.n, clipOf(brief, row.clipId), brief, row.redoCount);
  const messageId = await deps.messenger.send(card.text, { buttons: card.buttons });
  await transitionClip(deps.db, row.clipId, "in_review", { cardMessageId: messageId });
}

function missingLongform(brief: Brief): never {
  throw new Error(`Brief ${brief.source_id} has a long-form clip row but no longform`);
}

/** Sends every drafted card for one upload. Returns how many went out. */
export async function sendCards(deps: ReviewDeps, sourceId: string): Promise<number> {
  const up = await getUpload(deps.db, sourceId);
  if (up.status !== "briefed") return 0;
  const drafted = (await clipsOf(deps.db, sourceId)).filter((r) => r.state === "drafted");
  if (drafted.length === 0) return 0;
  const brief = await getBrief(deps.db, sourceId);
  for (const row of drafted) await sendCard(deps, up.seq, brief, row);
  return drafted.length;
}

export async function saturdayBatch(deps: ReviewDeps): Promise<number> {
  const ready = await deps.db
    .selectDistinct({ sourceId: clips.sourceId })
    .from(clips)
    .innerJoin(uploads, eq(uploads.sourceId, clips.sourceId))
    .where(and(eq(clips.state, "drafted"), eq(uploads.status, "briefed")));
  if (ready.length === 0) {
    await deps.messenger.send("Review reel: no cards waiting.");
    return 0;
  }
  await deps.messenger.send("Review reel. One card per clip: Approve, Redo, or Kill.");
  let sent = 0;
  for (const { sourceId } of ready) sent += await sendCards(deps, sourceId);
  return sent;
}

export type ButtonAction = { action: "approve" | "redo" | "kill"; clipId: string };

export function parseButton(data: string): ButtonAction | null {
  const m = /^([ark]):(.+)$/.exec(data);
  if (!m || !m[2]) return null;
  const action = m[1] === "a" ? "approve" : m[1] === "r" ? "redo" : "kill";
  return { action, clipId: m[2] };
}

async function sendApproval(deps: ReviewDeps, seq: number, row: ClipRow): Promise<void> {
  const brief = await getBrief(deps.db, row.sourceId);
  const code = clipCode(seq, row.n);
  if (row.n !== 0) {
    const parts = copyParts(clipOf(brief, row.clipId));
    await deps.messenger.send(copyHeader(code, parts));
    for (const part of parts) await deps.messenger.send(part.text);
    return;
  }
  const lf = brief.longform ?? missingLongform(brief);
  const parts = longformParts(lf);
  await deps.messenger.send(`${copyHeader(code, parts)} Then the thumbnail ideas.`);
  for (const part of parts) await deps.messenger.send(part.text);
  await deps.messenger.send(`Thumbnail ideas:\n${lf.thumbnail_concepts.map((t) => `- ${t}`).join("\n")}`);
}

export async function onButton(deps: ReviewDeps, callbackId: string, data: string): Promise<void> {
  const parsed = parseButton(data);
  if (!parsed) {
    await deps.messenger.answerButton(callbackId, "Unknown button");
    return;
  }
  const row = await getClip(deps.db, parsed.clipId);
  const up = await getUpload(deps.db, row.sourceId);
  const code = clipCode(up.seq, row.n);
  try {
    if (parsed.action === "approve") {
      await transitionClip(deps.db, row.clipId, "approved");
      await deps.messenger.answerButton(callbackId, "Approved");
      await sendApproval(deps, up.seq, row);
    } else if (parsed.action === "kill") {
      await transitionClip(deps.db, row.clipId, "killed");
      await deps.messenger.answerButton(callbackId, "Killed");
      await deps.messenger.send(`Killed ${code}.`);
    } else {
      if (row.state !== "in_review" || row.n === 0) throw new IllegalTransition(`clip ${row.clipId} cannot be redone`);
      const promptId = await deps.messenger.send(`One line for ${code}: what should change?`, { forceReply: true });
      await transitionClip(deps.db, row.clipId, "redo", { redoPromptMessageId: promptId, redoNote: null });
      await deps.messenger.answerButton(callbackId, "Redo");
    }
  } catch (err) {
    if (!(err instanceof IllegalTransition)) throw err;
    await deps.messenger.answerButton(callbackId, `${code} is ${row.state}; nothing changed.`);
  }
}

/** Rye's reply to the Redo prompt. The redo worker picks it up. */
export async function setRedoNote(db: Db, clipId: string, note: string): Promise<boolean> {
  const [res] = await db
    .update(clips)
    .set({ redoNote: note })
    .where(and(eq(clips.clipId, clipId), eq(clips.state, "redo")));
  return res.affectedRows === 1;
}

