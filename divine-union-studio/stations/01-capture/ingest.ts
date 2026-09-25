// The one mouth: both ears create uploads here.
import { eq } from "drizzle-orm";
import type { BlobStore } from "../../shared/blob.ts";
import type { Db } from "../../shared/db/client.ts";
import { uploads } from "../../shared/db/schema.ts";
import { newSourceId } from "../../shared/ids.ts";
import type { Messenger } from "../../shared/messenger.ts";
import { findDuplicate, getUpload } from "../../shared/repo.ts";
import { initialUploadStatus } from "../../shared/status.ts";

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
};

export type IngestResult = { created: boolean; sourceId: string; seq: number };

export type IngestDeps = { db: Db; blobs: BlobStore; messenger: Messenger };

export function safeFilename(name: string): string {
  const cleaned = name.replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^_+|_+$/g, "");
  return cleaned.slice(-120) || "upload";
}

export function ackText(seq: number, sourceId: string, input: Pick<NewUpload, "origin" | "kind">): string {
  if (input.kind === "idea") return `Got it. #${seq} (${sourceId}). Saved as an idea.`;
  if (input.origin === "drive") return `Got it. #${seq} (${sourceId}), origin: drive. Transcribing.`;
  return `Got it. #${seq} (${sourceId}). Transcribing.`;
}

function isDuplicateKey(err: unknown): boolean {
  const e = err as { code?: string; cause?: { code?: string } } | null;
  return e?.code === "ER_DUP_ENTRY" || e?.cause?.code === "ER_DUP_ENTRY";
}

async function alreadyHave(deps: IngestDeps, input: NewUpload): Promise<IngestResult | null> {
  const existing = await findDuplicate(deps.db, input.origin, input.originRef, input.contentHash);
  if (!existing) return null;
  await deps.messenger.send(`Already have that: #${existing.seq}.`);
  return { created: false, sourceId: existing.sourceId, seq: existing.seq };
}

export async function ingest(deps: IngestDeps, input: NewUpload): Promise<IngestResult> {
  const dup = await alreadyHave(deps, input);
  if (dup) return dup;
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
      status: initialUploadStatus(input.kind),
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
  const ackMessageId = await deps.messenger.send(ackText(seq, sourceId, input));
  await deps.db.update(uploads).set({ ackMessageId }).where(eq(uploads.sourceId, sourceId));
  return { created: true, sourceId, seq };
}

/** A text message that is not a note on a recent upload. */
export async function ingestIdea(deps: IngestDeps, messageId: number, text: string): Promise<IngestResult> {
  return ingest(deps, {
    origin: "telegram",
    originRef: `msg:${messageId}`,
    contentHash: null,
    kind: "idea",
    filename: null,
    mime: "text/plain",
    bytes: Buffer.byteLength(text),
    note: null,
    text,
  });
}
