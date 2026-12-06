// Station 5: review cards, the Saturday batch, and the three buttons. The
// buttons and the force-reply notes are a thin surface over
// shared/gates.ts decideGate(), which the review room and MCP call too.
import { and, eq } from "drizzle-orm";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { BlobStore } from "../../shared/blob.ts";
import type { Brief, Clip, Render } from "../../shared/contract.ts";
import type { Db } from "../../shared/db/client.ts";
import { clips, uploads } from "../../shared/db/schema.ts";
import { askedWhy, attachFeedbackText, findByWhyPrompt } from "../../shared/feedback.ts";
import { decideGate, gateForClip, getGate, latestShownGate, openGate, setGateMessage, type Decision, type GateRow } from "../../shared/gates.ts";
import { clipCode } from "../../shared/ids.ts";
import { MessageRejected, type LocalFile, type Messenger } from "../../shared/messenger.ts";
import { errorText } from "../../shared/notify.ts";
import { clipsOf, getBrief, getClip, getUpload, type ClipRow } from "../../shared/repo.ts";
import { transitionClip } from "../../shared/status.ts";
import {
  copyHeader,
  copyParts,
  longformParts,
  renderClipCard,
  renderClipVideoCard,
  renderLongformCard,
  renderLongformVideoCard,
  type Card,
} from "./card.ts";
import { decisionsNudge } from "../../shared/decisions.ts";
import { isPlanQuestionButton, onPlanButton, onPlanQuestion } from "../10-plan/card.ts";
import { onOrderBudgetButton } from "../10-plan/budget-card.ts";
import type { Config } from "../../shared/config.ts";
import { isClarifyButton, onClarifyButton } from "../10-plan/clarify.ts";
import { loadPlan } from "../10-plan/plan.ts";
import { KILL_PROMPT } from "../../shared/kill-prompt.ts";

export type ReviewDeps = { db: Db; messenger: Messenger; blobs: BlobStore; /** Red team H5: G0 Approve sets the order budget with its margin. */ config?: Pick<Config, "orders"> };

/** The longest an R2 link can last. */
const LINK_TTL_SEC = 7 * 24 * 60 * 60;

function clipOf(brief: Brief, clipId: string): Clip {
  const clip = brief.clips.find((c) => c.clip_id === clipId);
  if (!clip) throw new Error(`Clip ${clipId} is not in brief ${brief.source_id}`);
  return clip;
}

/** A local copy of an R2 object for as long as run takes. Renders can be big, so it never outlives the call. */
async function withLocalCopy<T>(blobs: BlobStore, key: string, filename: string, run: (file: LocalFile) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(path.join(tmpdir(), "du-send-"));
  try {
    const file = path.join(dir, filename);
    await blobs.download(key, file);
    return await run({ path: file, filename });
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 3 }).catch((err) =>
      console.warn(`Couldn't delete the temp folder ${dir}: ${errorText(err)}`),
    );
  }
}

/** The text card with a link to the render in R2, for a video Telegram can't carry. */
async function sendLinkCard(deps: ReviewDeps, card: Card, render: Render, why: string): Promise<number> {
  const url = await deps.blobs.presignGet(render.path, LINK_TTL_SEC);
  return deps.messenger.send(`${card.text}\n\n${why}. Watch it here for 7 days: ${url}`, { buttons: card.buttons });
}

/**
 * The card as the video itself. A render too big for Telegram, or one
 * Telegram refuses, goes out as a text card with a link instead, so the card
 * never gets stuck.
 */
async function sendVideoCard(deps: ReviewDeps, card: Card, render: Render, filename: string): Promise<number> {
  if (render.bytes > deps.messenger.maxUploadBytes) {
    return sendLinkCard(deps, card, render, `Too big to send in Telegram (${Math.round(render.bytes / 1_000_000)} MB)`);
  }
  try {
    return await withLocalCopy(deps.blobs, render.path, filename, (file) =>
      deps.messenger.sendVideo(file, {
        caption: card.text,
        buttons: card.buttons,
        width: render.width,
        height: render.height,
        durationSec: render.duration_sec,
      }),
    );
  } catch (err) {
    if (!(err instanceof MessageRejected)) throw err;
    return sendLinkCard(deps, card, render, `Telegram wouldn't take the video (${err.message})`);
  }
}

/** What Rye's saved copy is called, after its lane: divine-union-42-1.mp4, regen-civics-42-1.mp4. */
const fileName = (brief: Brief, seq: number, n: number, ext: string): string => `${brief.lane}-${clipCode(seq, n).slice(1)}.${ext}`;

/** A clip or long-form with a render gets a video card; without one (audio, v1), the text card. */
async function deliverCard(deps: ReviewDeps, seq: number, brief: Brief, row: ClipRow, gateId: string): Promise<number> {
  if (row.n === 0) {
    const lf = brief.longform ?? missingLongform(brief);
    if (lf.render) {
      const card = renderLongformVideoCard(seq, row.clipId, lf, lf.render, brief, gateId);
      return sendVideoCard(deps, card, lf.render, fileName(brief, seq, 0, "mp4"));
    }
    const card = renderLongformCard(seq, row.clipId, lf, brief, gateId);
    return deps.messenger.send(card.text, { buttons: card.buttons });
  }
  const clip = clipOf(brief, row.clipId);
  if (clip.render) {
    const card = renderClipVideoCard(seq, row.n, clip, brief, row.redoCount, gateId);
    return sendVideoCard(deps, card, clip.render, fileName(brief, seq, row.n, "mp4"));
  }
  const card = renderClipCard(seq, row.n, clip, brief, row.redoCount, gateId);
  return deps.messenger.send(card.text, { buttons: card.buttons });
}

/** Opens the card's gate, sends the card with the gate in its buttons, then puts the clip in review. */
export async function sendCard(deps: ReviewDeps, seq: number, brief: Brief, row: ClipRow): Promise<void> {
  const kind = row.n === 0 ? "longform_review" : "clip_review";
  const gate = await openGate(deps.db, { laneId: brief.lane, kind, subjectRef: row.clipId });
  const messageId = await deliverCard(deps, seq, brief, row, gate.id);
  await transitionClip(deps.db, row.clipId, "in_review", { cardMessageId: messageId });
  await setGateMessage(deps.db, gate.id, messageId);
}

function missingLongform(brief: Brief): never {
  throw new Error(`Brief ${brief.source_id} has a long-form clip row but no longform`);
}

/** Sends every drafted card for one upload. Returns how many went out. */
export async function sendCards(deps: ReviewDeps, sourceId: string): Promise<number> {
  const up = await getUpload(deps.db, sourceId);
  if (up.status !== "cut") return 0;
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
    .where(and(eq(clips.state, "drafted"), eq(uploads.status, "cut")));
  // Upgrades v2 item 3: one gentle line when decisions are open, on the weekly message only.
  const nudge = await decisionsNudge(deps.db);
  const withNudge = (line: string) => (nudge ? `${line}\n${nudge}` : line);
  if (ready.length === 0) {
    await deps.messenger.send(withNudge("Review reel: no cards waiting."));
    return 0;
  }
  await deps.messenger.send(withNudge("Review reel. One card per clip: Approve, Redo, or Kill."));
  let sent = 0;
  for (const { sourceId } of ready) sent += await sendCards(deps, sourceId);
  return sent;
}

/** A card's button: its gate (g:<gateId>:<letter>), or the clip on a card from before gates (<letter>:<clipId>). */
export type ButtonAction = { action: Decision; clipId: string } | { action: Decision; gateId: string };

const ACTION: Record<string, Decision> = { a: "approve", r: "redo", k: "kill" };

export function parseButton(data: string): ButtonAction | null {
  const g = /^g:([0-9A-Za-z]{1,40}):([ark])$/.exec(data);
  if (g?.[1] && g[2]) return { action: ACTION[g[2]] as Decision, gateId: g[1] };
  const m = /^([ark]):(.+)$/.exec(data);
  if (!m || !m[1] || !m[2]) return null;
  return { action: ACTION[m[1]] as Decision, clipId: m[2] };
}

/** Who decides from Rye's chat. Partners never get cards. */
const RYE = "rye";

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
  if (lf.render) {
    await withLocalCopy(deps.blobs, lf.render.srt_path, fileName(brief, seq, 0, "srt"), (file) =>
      deps.messenger.sendDocument(file, { caption: "Captions for YouTube: upload this .srt" }),
    );
  }
}

export async function onButton(deps: ReviewDeps, callbackId: string, data: string): Promise<void> {
  // M1 1.2: an answer to a clarifying question before an order's plan (W2).
  if (isClarifyButton(data)) return onClarifyButton(deps, callbackId, data);
  // G4: a choice under the plan card replans with the pick.
  if (isPlanQuestionButton(data)) {
    return onPlanQuestion({ db: deps.db, messenger: deps.messenger, loadPlan: (orderId: string, version: number) => loadPlan(deps.db, deps.blobs, orderId, version) }, callbackId, data);
  }
  const parsed = parseButton(data);
  if (!parsed) {
    await deps.messenger.answerButton(callbackId, "Unknown button");
    return;
  }
  const { db, messenger } = deps;
  let gate: GateRow | null;
  if ("gateId" in parsed) {
    const tapped = await getGate(db, parsed.gateId);
    if (!tapped) return void (await messenger.answerButton(callbackId, "Unknown button"));
    // M1 1.2: the dispatcher routes by gate kind. G0's card is the order sheet's.
    if (tapped.kind === "order_plan") {
      const planDeps = { db, messenger, loadPlan: (orderId: string, version: number) => loadPlan(db, deps.blobs, orderId, version), budgetMargin: deps.config?.orders.budgetMargin };
      // parseButton reads only a, r and k, so the action is always one of the three.
      return onPlanButton(planDeps, callbackId, tapped, parsed.action as "approve" | "redo" | "kill");
    }
    // Red team H5: an order paused at its budget (Raise or Stop here).
    if (tapped.kind === "order_budget") return onOrderBudgetButton({ db, messenger }, callbackId, tapped, parsed.action);
    // Bring the gate in line with its clip first, in case an older process moved the clip mid-deploy.
    await gateForClip(db, tapped.subjectRef);
    gate = await getGate(db, tapped.id);
  } else {
    gate = await gateForClip(db, parsed.clipId);
  }
  const row = await getClip(db, gate?.subjectRef ?? ("clipId" in parsed ? parsed.clipId : ""));
  const up = await getUpload(db, row.sourceId);
  const code = clipCode(up.seq, row.n);
  const nothingChanged = async () => messenger.answerButton(callbackId, `${code} is ${(await getClip(db, row.clipId)).state}; nothing changed.`);
  if (!gate) return void (await nothingChanged());
  // Out of date only when a newer card actually went out; a gate whose card failed to send doesn't count.
  const shown = gate.status === "open" ? null : await latestShownGate(db, gate.subjectRef);
  if (shown && shown.id !== gate.id) {
    return void (await messenger.answerButton(callbackId, `That card is out of date. Use the newest card for ${code}.`));
  }
  // Each verdict is saved before anything else is sent, so a failed send never loses it.
  if (parsed.action === "approve") {
    const res = await decideGate(db, gate.id, "approve", null, RYE, "telegram", gate.version);
    if (!res.ok) return void (await nothingChanged());
    await messenger.answerButton(callbackId, "Approved");
    await sendApproval(deps, up.seq, row);
  } else if (parsed.action === "kill") {
    const res = await decideGate(db, gate.id, "kill", null, RYE, "telegram", gate.version);
    if (!res.ok) return void (await nothingChanged());
    await messenger.answerButton(callbackId, "Killed");
    const why = await messenger.send(`Killed ${code}. ${KILL_PROMPT}`, { forceReply: true });
    if (res.feedbackId !== null) await askedWhy(db, res.feedbackId, why);
  } else {
    // The prompt goes out before the Redo is decided, as it always has: a failed send leaves the card as it was.
    if (gate.status !== "open" || row.state !== "in_review" || row.n === 0) return void (await nothingChanged());
    const promptId = await messenger.send(`One line for ${code}: what should change?`, { forceReply: true });
    // Rye's reply to the prompt finds the clip, and so its gate, by its id, saved with the Redo.
    const res = await decideGate(db, gate.id, "redo", null, RYE, "telegram", gate.version, { redoPromptMessageId: promptId });
    if (!res.ok) return void (await nothingChanged());
    await messenger.answerButton(callbackId, "Redo");
  }
}

/**
 * Rye's reply to the Redo prompt: the note the Redo waits for, through
 * decideGate. It is saved as a review of the clip it replaces, and the redo
 * scheduler picks the clip up. False if the clip isn't waiting for a note.
 */
export async function setRedoNote(db: Db, clipId: string, note: string): Promise<boolean> {
  const gate = await gateForClip(db, clipId);
  if (gate?.status !== "redo") return false;
  return (await decideGate(db, gate.id, "redo", note, RYE, "telegram", gate.version)).ok;
}

/**
 * Rye's answer to a Kill's "why?", added to the Kill through decideGate. A
 * second answer is added to the first. A Kill from before gates keeps its old
 * path. False if the message was not that question.
 */
export async function answerWhy(db: Db, promptMessageId: number, text: string): Promise<boolean> {
  const review = await findByWhyPrompt(db, promptMessageId);
  if (!review) return false;
  const gate = review.gateId ? await getGate(db, review.gateId) : null;
  if (gate && (await decideGate(db, gate.id, "kill", text, RYE, "telegram", gate.version)).ok) return true;
  return attachFeedbackText(db, promptMessageId, text);
}

