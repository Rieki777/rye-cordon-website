// G6, one door (Ask and Learn, Rye's answer 1a): a captioned video sent
// straight to the bot becomes an order, as a drop on the drop page does. The
// caption is the brief, its lane tag (#du, #civics, or a series tag) picks
// the lane, else DEFAULT_LANE. More videos within BOT_ORDER_WINDOW_MS join it:
// with no caption, or the same caption. The first message has a button to
// keep the old quick clips instead (the story brain's clip cards).
//
// The order waits as a draft (created_by "bot", never the drop page's) until
// the window closes and every video is copied from Telegram; then
// submitBotDrafts sends it like Send on the drop page (shared/orders.ts
// trySubmit), and it is understood and planned like any order. A video with
// no caption and no open order nearby keeps today's path.
import { createHash } from "node:crypto";
import { and, asc, desc, eq, gte, inArray, lt, max } from "drizzle-orm";
import { ulid } from "ulid";
import type { Config } from "../../shared/config.ts";
import type { Db } from "../../shared/db/client.ts";
import { gates, orderFiles, orders, uploads } from "../../shared/db/schema.ts";
import { laneFromText, laneLabel, laneTagsIn, type LaneTag } from "../../shared/lanes.ts";
import type { Messenger } from "../../shared/messenger.ts";
import { getOrder, trySubmit, type OrderDeps } from "../../shared/orders.ts";
import { getUpload } from "../../shared/repo.ts";
import { killOrder, transitionGate } from "../../shared/status.ts";
import { ingest, type IngestDeps, type NewUpload } from "./ingest.ts";

/** Videos sent this close together (each within this of the last) are one order. */
export const BOT_ORDER_WINDOW_MS = 60_000;
/** orders.created_by of an order made from the bot: the drop page never continues one. */
export const BOT_CREATOR = "bot";

/** The caption's own words, without its lane tags: what makes it a brief. */
export function captionWords(caption: string | null | undefined): string {
  let text = caption ?? "";
  for (const t of laneTagsIn(text)) text = text.replace(t.tag, " ");
  return text.replace(/\s+/g, " ").trim();
}

const sameCaption = (a: string | null, b: string): boolean => (a ?? "").replace(/\s+/g, " ").trim().toLowerCase() === b.replace(/\s+/g, " ").trim().toLowerCase();

/** The newest bot draft still taking videos, if one is. */
async function openBotDraft(db: Db, now: Date) {
  const [row] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.status, "draft"), eq(orders.createdBy, BOT_CREATOR), gte(orders.updatedAt, new Date(now.getTime() - BOT_ORDER_WINDOW_MS))))
    .orderBy(desc(orders.updatedAt))
    .limit(1);
  return row ?? null;
}

export type BotOrderDeps = IngestDeps & { config?: Pick<Config, "defaultLane"> };

/** The data of the first message's button. */
export const quickClipsData = (orderId: string): string => `bq:${orderId}`;
const QUICK = /^bq:([0-9A-Za-z]{1,40})$/;
export const isQuickClipsButton = (data: string): boolean => QUICK.test(data);

/**
 * A video from Rye, straight to the bot. True when it became (or joined) an
 * order; false when it takes today's path (not a video, or no caption and no
 * order open nearby).
 */
export async function dropFromBot(deps: BotOrderDeps, upload: NewUpload & { mime: string }, caption: string | null, now = new Date()): Promise<boolean> {
  if (!upload.mime.startsWith("video/")) return false;
  const words = captionWords(caption);
  const open = await openBotDraft(deps.db, now);
  let order = open && (!caption?.trim() || sameCaption(open.briefText, caption)) ? open : null;
  let created = false;
  if (!order) {
    if (!words) return false;
    const tag: LaneTag = laneFromText(caption) ?? { lane: deps.config?.defaultLane ?? "divine-union", series: null };
    const id = ulid(now.getTime());
    await deps.db.insert(orders).values({
      id,
      lane: tag.lane,
      status: "draft",
      briefText: caption!.trim(),
      toggles: { shorts: true, longform: false, rush: false },
      rush: false,
      createdBy: BOT_CREATOR,
      createdAt: now,
      updatedAt: now,
    });
    order = (await getOrder(deps.db, id))!;
    created = true;
  }
  const lane: LaneTag = { lane: order.lane as LaneTag["lane"], series: laneFromText(order.briefText)?.series ?? null };
  const res = await ingest(deps, { ...upload, note: caption, order: { id: order.id, lane } });
  const up = await getUpload(deps.db, res.sourceId);
  // The same file sent twice into this order is one video.
  const [mine] = await deps.db.select({ id: orderFiles.id }).from(orderFiles).where(and(eq(orderFiles.orderId, order.id), eq(orderFiles.sourceId, res.sourceId)));
  if (!mine) {
    const [row] = await deps.db.select({ n: max(orderFiles.n) }).from(orderFiles).where(and(eq(orderFiles.orderId, order.id), eq(orderFiles.role, "source")));
    await deps.db.insert(orderFiles).values({
      id: ulid(now.getTime()),
      orderId: order.id,
      role: "source",
      n: (row?.n ?? 0) + 1,
      fingerprint: createHash("sha256").update(`${order.id}:${res.sourceId}`).digest("hex"),
      filename: (up.filename ?? `telegram-${res.seq}`).slice(0, 255),
      mime: up.mime,
      bytes: up.bytes,
      lastModified: now.getTime(),
      r2Key: up.r2Key,
      uploadId: null,
      partSize: 0,
      // complete: uploaded with this order; reused: a video the Studio had already.
      status: res.created ? "complete" : "reused",
      sourceId: res.sourceId,
      createdAt: now,
      updatedAt: now,
    });
  }
  await deps.db.update(orders).set({ updatedAt: now }).where(eq(orders.id, order.id));
  if (created) {
    await deps.messenger.send(
      `Order ${order.seq}: a plan from this video for ${laneLabel(lane)}, with your caption as the brief. More videos in the next minute join it. Plan card soon.`,
      { buttons: [[{ text: "Quick clips instead", data: quickClipsData(order.id) }]] },
    );
  } else {
    const [{ n }] = await deps.db.select({ n: max(orderFiles.n) }).from(orderFiles).where(and(eq(orderFiles.orderId, order.id), eq(orderFiles.role, "source")));
    await deps.messenger.send(mine ? `Already have that in order ${order.seq}.` : `Video ${n ?? 1} joins order ${order.seq}.`);
  }
  return true;
}

/**
 * Sends each bot draft whose window has closed and whose videos are all
 * copied from Telegram, as Send does on the drop page: it is submitted, Rye
 * gets the order's line, and the flow takes it from there. Returns how many.
 */
export async function submitBotDrafts(deps: OrderDeps, now = new Date()): Promise<number> {
  const drafts = await deps.db
    .select({ id: orders.id })
    .from(orders)
    .where(and(eq(orders.status, "draft"), eq(orders.createdBy, BOT_CREATOR), lt(orders.updatedAt, new Date(now.getTime() - BOT_ORDER_WINDOW_MS))))
    .orderBy(asc(orders.createdAt));
  let sent = 0;
  for (const d of drafts) {
    const ids = (await deps.db.select({ sourceId: orderFiles.sourceId }).from(orderFiles).where(and(eq(orderFiles.orderId, d.id), eq(orderFiles.role, "source")))).flatMap((f) => (f.sourceId ? [f.sourceId] : []));
    const copying = ids.length ? await deps.db.select({ id: uploads.sourceId }).from(uploads).where(and(inArray(uploads.sourceId, ids), eq(uploads.status, "receiving"))) : [];
    if (copying.length) continue;
    await deps.db.update(orders).set({ sendRequestedAt: now }).where(and(eq(orders.id, d.id), eq(orders.status, "draft")));
    if (await trySubmit(deps, d.id)) sent++;
  }
  return sent;
}

/**
 * The first message's "Quick clips instead": the order is dropped and its
 * videos go the old way, to the story brain and its clip cards. Only before
 * the plan is approved; after that, the order is being made.
 */
export async function onQuickClips(deps: { db: Db; messenger: Messenger }, callbackId: string, data: string): Promise<void> {
  const { db, messenger } = deps;
  const orderId = QUICK.exec(data)?.[1] ?? "";
  const order = await getOrder(db, orderId);
  if (!order || order.createdBy !== BOT_CREATOR) return void (await messenger.answerButton(callbackId, "Unknown button"));
  const early = ["draft", "submitted", "understanding", "planning", "plan_review"].includes(order.status) && !(order.status === "planning" && order.planVersion > 0);
  if (!early) return void (await messenger.answerButton(callbackId, `Order ${order.seq} is ${order.status.replace("_", " ")}, so it stays an order.`));
  const files = await db.select().from(orderFiles).where(and(eq(orderFiles.orderId, order.id), eq(orderFiles.role, "source")));
  const moved = await db.transaction(async (tx) => {
    if (!(await killOrder(tx, order.id))) return false;
    // The plan card, if it went out, is out of date.
    const open = await tx.select().from(gates).where(and(eq(gates.subjectRef, order.id), eq(gates.status, "open")));
    for (const g of open) await transitionGate(tx, g.id, "expired", g.version);
    for (const f of files) {
      await tx.update(orderFiles).set({ status: "aborted", updatedAt: new Date() }).where(eq(orderFiles.id, f.id));
      // Its own videos leave the order and go to the story brain; a video another order uses stays put.
      if (f.sourceId) await tx.update(uploads).set({ orderId: null }).where(and(eq(uploads.sourceId, f.sourceId), eq(uploads.orderId, order.id)));
    }
    return true;
  });
  if (!moved) return void (await messenger.answerButton(callbackId, `Order ${order.seq} moved on; nothing changed.`));
  const seqs = files.length ? (await db.select({ seq: uploads.seq }).from(uploads).where(inArray(uploads.sourceId, files.flatMap((f) => (f.sourceId ? [f.sourceId] : []))))).map((u) => `#${u.seq}`) : [];
  await messenger.answerButton(callbackId, "Quick clips");
  await messenger.send(`Order ${order.seq} is off. Quick clips instead${seqs.length ? ` from ${seqs.join(", ")}` : ""}: the cards come as before.`);
}
