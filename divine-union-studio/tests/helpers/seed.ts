// Rows in a known state, for station tests that skip the earlier stations.
// Test fixtures insert statuses directly; production code never does.
import { putJson, type BlobStore } from "../../shared/blob.ts";
import type { Db } from "../../shared/db/client.ts";
import { feedback, uploads } from "../../shared/db/schema.ts";
import { newSourceId } from "../../shared/ids.ts";
import type { Transcript } from "../../shared/transcript.ts";
import { AURA_TAX, snapshotOf } from "./builders.ts";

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

export type FeedbackFields = Partial<typeof feedback.$inferInsert>;

/** A review as the capture paths save one: Rye's first Approve of the aura-tax clip, unless over says otherwise. */
export async function seedFeedback(db: Db, over: FeedbackFields = {}): Promise<number> {
  const sourceId = over.sourceId ?? "01J8X0000000000000000000FD";
  const [row] = await db
    .insert(feedback)
    .values({ clipId: `${sourceId}-c01`, sourceId, verdict: "approve", clip: snapshotOf(), approveOdds: 0.7, firstPass: true, ...over })
    .$returningId();
  return row.id;
}
