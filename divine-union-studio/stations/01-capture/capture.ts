// Copies a received file into R2 (inbox/{source_id}/...). Runs as a worker
// stage, so the ack never waits on a download.
import type { Readable } from "node:stream";
import type { BlobStore } from "../../shared/blob.ts";
import type { Db } from "../../shared/db/client.ts";
import type { TelegramFiles } from "../../shared/messenger.ts";
import { getUpload } from "../../shared/repo.ts";
import { transitionUpload } from "../../shared/status.ts";
import type { DriveClient } from "./drive.ts";

export type CaptureDeps = { db: Db; blobs: BlobStore; telegramFiles: TelegramFiles; drive: DriveClient | null };

function fromDrive(drive: DriveClient | null, fileId: string): Promise<Readable> {
  if (!drive) throw new Error("the Drive door is off (GOOGLE_SERVICE_ACCOUNT_JSON isn't set), so this Drive file can't be fetched");
  return drive.download(fileId);
}

export async function captureStation(deps: CaptureDeps, sourceId: string): Promise<void> {
  const up = await getUpload(deps.db, sourceId);
  const fromTelegram = up.origin === "telegram";
  const body = fromTelegram ? await deps.telegramFiles.download(up.originRef) : await fromDrive(deps.drive, up.originRef);
  await deps.blobs.putStream(up.r2Key, body, up.mime);
  if (fromTelegram) await deps.telegramFiles.release?.(up.originRef);
  await transitionUpload(deps.db, sourceId, "received");
}
