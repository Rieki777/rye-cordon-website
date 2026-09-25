// Copies a received file into R2 (inbox/{source_id}/...). Runs as a worker
// stage, so the ack never waits on a download.
import type { BlobStore } from "../../shared/blob.ts";
import type { Db } from "../../shared/db/client.ts";
import type { TelegramFiles } from "../../shared/messenger.ts";
import { getUpload } from "../../shared/repo.ts";
import { transitionUpload } from "../../shared/status.ts";
import type { DriveClient } from "./drive.ts";

export type CaptureDeps = { db: Db; blobs: BlobStore; telegramFiles: TelegramFiles; drive: DriveClient };

export async function captureStation(deps: CaptureDeps, sourceId: string): Promise<void> {
  const up = await getUpload(deps.db, sourceId);
  const body =
    up.origin === "telegram"
      ? await deps.telegramFiles.download(up.originRef)
      : await deps.drive.download(up.originRef);
  await deps.blobs.putStream(up.r2Key, body, up.mime);
  await transitionUpload(deps.db, sourceId, "received");
}
