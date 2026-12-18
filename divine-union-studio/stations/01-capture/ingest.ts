// The one mouth: both ears create uploads here.
import { eq } from "drizzle-orm";
import type { BlobStore } from "../../shared/blob.ts";
import type { Config } from "../../shared/config.ts";
import type { Db } from "../../shared/db/client.ts";
import { uploads } from "../../shared/db/schema.ts";
import { newSourceId } from "../../shared/ids.ts";
import { DEFAULT_LANE_ID, ignoredTags, laneFromText, laneLabel, laneTagsIn, type LaneTag } from "../../shared/lanes.ts";
import type { Messenger } from "../../shared/messenger.ts";
import { findDuplicate, getUpload } from "../../shared/repo.ts";
import { initialUploadStatus } from "../../shared/status.ts";
import type { Sender } from "./telegram.ts";

export type NewUpload = {
  origin: "telegram" | "drive";
  /** Telegram file_id or Drive file id: whatever the capture step downloads from. */
  originRef: string;
  /** "tg:<file_unique_id>" or "md5:<checksum>"; catches the same file sent twice. */
  contentHash: string | null;
  kind: "media" | "idea";
  filename: string | null;
  mime: string;
  bytes: number;
  note: string | null;
  /** Idea text. Ideas are stored at once; there is nothing to download. */
  text?: string;
  /** The sender's name when it wasn't Rye. Named in Rye's ack; the sender hears about duplicates, not Rye. */
  from?: string;
  /** G6: the order a video sent straight to the bot belongs to, and its lane. The order's own message is the ack. */
  order?: { id: string; lane: LaneTag };
};

export type IngestResult = { created: boolean; sourceId: string; seq: number };

/** config gives the lane for uploads with no lane hashtag (DEFAULT_LANE); without it, Divine Union. */
export type IngestDeps = { db: Db; blobs: BlobStore; messenger: Messenger; config?: Pick<Config, "defaultLane"> };

export function safeFilename(name: string): string {
  const cleaned = name.replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^_+|_+$/g, "");
  return cleaned.slice(-120) || "upload";
}

/**
 * tagged: the upload's lane, always named in the ack so Rye sees where it went (red team, 2026-11-19: an
 * untagged sincere clip must never slip into Divine Union unseen). byDefault: no hashtag picked it.
 */
export function ackText(seq: number, sourceId: string, input: Pick<NewUpload, "origin" | "kind" | "from">, tagged: LaneTag | null = null, byDefault = false): string {
  const lane = tagged ? ` for ${laneLabel(tagged)}${byDefault ? " (no lane tag, so the default; tag #civics or #du to choose)" : ""}` : "";
  const by = `${input.from ? ` from ${input.from}` : ""}${lane}`;
  if (input.kind === "idea") return `Got it. #${seq} (${sourceId})${by}. Saved as an idea.`;
  if (input.origin === "drive") return `Got it. #${seq} (${sourceId}), origin: drive. Transcribing.`;
  return `Got it. #${seq} (${sourceId})${by}. Transcribing.`;
}

/** "#du", "#du and #civics", "#du, #civics and #ship". */
const andList = (items: readonly string[]): string =>
  items.length < 2 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;

function isDuplicateKey(err: unknown): boolean {
  const e = err as { code?: string; cause?: { code?: string } } | null;
  return e?.code === "ER_DUP_ENTRY" || e?.cause?.code === "ER_DUP_ENTRY";
}

async function alreadyHave(deps: IngestDeps, input: NewUpload): Promise<IngestResult | null> {
  const existing = await findDuplicate(deps.db, input.origin, input.originRef, input.contentHash);
  if (!existing) return null;
  // Someone else's duplicate is theirs to hear about; the caller replies to them. An order's caller says it itself.
  if (!input.from && !input.order) await deps.messenger.send(`Already have that: #${existing.seq}.`);
  return { created: false, sourceId: existing.sourceId, seq: existing.seq };
}

export async function ingest(deps: IngestDeps, input: NewUpload): Promise<IngestResult> {
  const dup = await alreadyHave(deps, input);
  if (dup) return dup;
  // A hashtag in the caption, note or idea picks the lane; otherwise DEFAULT_LANE.
  const tagText = laneTagsIn(input.note).length ? input.note : input.text;
  const tagged = laneFromText(tagText);
  const ignored = ignoredTags(tagText);
  const defaultLane = deps.config?.defaultLane ?? DEFAULT_LANE_ID;
  const lane = input.order?.lane ?? tagged ?? { lane: defaultLane, series: null };
  // The ack always names the lane, and says when only the default picked it.
  // When tags disagree, it says which one won.
  const named = lane;
  const byDefault = !tagged;
  const sourceId = newSourceId();
  const r2Key =
    input.kind === "idea"
      ? `inbox/${sourceId}/note.txt`
      : `inbox/${sourceId}/${safeFilename(input.filename ?? "upload")}`;
  if (input.kind === "idea") await deps.blobs.put(r2Key, input.text ?? "", "text/plain; charset=utf-8");
  try {
    await deps.db.insert(uploads).values({
      sourceId,
      origin: input.origin,
      originRef: input.originRef,
      contentHash: input.contentHash,
      kind: input.kind,
      r2Key,
      filename: input.filename?.slice(0, 255) ?? null,
      mime: input.mime,
      bytes: input.bytes,
      note: input.note,
      lane: lane.lane,
      series: lane.series,
      status: initialUploadStatus(input.kind),
      // G6: an order's video never goes to the story brain (shared/queue.ts NOT_FOR_ORDERS).
      orderId: input.order?.id ?? null,
    });
  } catch (err) {
    // Two copies raced past the check above; the unique indexes caught it.
    if (isDuplicateKey(err)) {
      const raced = await alreadyHave(deps, input);
      if (raced) return raced;
    }
    throw err;
  }
  const { seq } = await getUpload(deps.db, sourceId);
  if (input.order) return { created: true, sourceId, seq };
  const winner = laneTagsIn(tagText)[0]?.tag;
  const conflict = ignored.length && winner ? ` Two lanes tagged: went with ${winner}, ignored ${andList(ignored)}.` : "";
  const ackMessageId = await deps.messenger.send(ackText(seq, sourceId, input, named, byDefault) + conflict);
  await deps.db.update(uploads).set({ ackMessageId }).where(eq(uploads.sourceId, sourceId));
  return { created: true, sourceId, seq };
}

/** A text message that is not a note on a recent upload. */
export async function ingestIdea(deps: IngestDeps, messageId: number, text: string, from?: Sender): Promise<IngestResult> {
  return ingest(deps, {
    origin: "telegram",
    // Message ids count up separately in each chat, so someone else's carry their chat id.
    originRef: from ? `msg:${from.chatId}:${messageId}` : `msg:${messageId}`,
    contentHash: null,
    kind: "idea",
    filename: null,
    mime: "text/plain",
    bytes: Buffer.byteLength(text),
    note: null,
    text,
    from: from?.name,
  });
}
