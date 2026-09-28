// Rows in a known state, for station tests that skip the earlier stations.
// Test fixtures insert statuses directly; production code never does.
import { putJson, type BlobStore } from "../../shared/blob.ts";
import type { Db } from "../../shared/db/client.ts";
import { uploads } from "../../shared/db/schema.ts";
import { newSourceId } from "../../shared/ids.ts";
import type { Transcript } from "../../shared/transcript.ts";
import { AURA_TAX } from "./builders.ts";

export type UploadFields = Partial<typeof uploads.$inferInsert>;

export async function seedUpload(db: Db, over: UploadFields = {}): Promise<string> {
  const sourceId = over.sourceId ?? newSourceId();
  await db.insert(uploads).values({
    sourceId,
    origin: "telegram",
    originRef: `ref-${sourceId}`,
    kind: "media",
    r2Key: `inbox/${sourceId}/take.mp4`,
    mime: "video/mp4",
    status: "received",
    ...over,
  });
  return sourceId;
}

export async function seedTranscribed(db: Db, blobs: BlobStore, transcript: Transcript = AURA_TAX, over: UploadFields = {}): Promise<string> {
  const sourceId = await seedUpload(db, { status: "transcribed", ...over });
  await putJson(blobs, `transcripts/${sourceId}.json`, transcript);
  return sourceId;
}
