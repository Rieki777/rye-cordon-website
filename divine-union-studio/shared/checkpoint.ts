// Paid-call checkpoints (WP 1.4's mining, shared by 1.8's critic): a paid
// step's parsed output is kept in R2 under its paid-call key, so a retry of
// the job (a crash, a deploy handing the job back) reads it back and pays
// nothing for it. The key lives under the job's own orders/{orderId}/ prefix.
import { getJson, putJson, type BlobStore } from "./blob.ts";

export type Checkpoint = { output: unknown; costUsd: number };

/** A paid-call key made safe for a blob name. */
export const callKeyFile = (callKey: string): string => `${callKey.replace(/[^A-Za-z0-9._-]/g, "_")}.json`;

/** The saved output under this blob key, or null when none was saved. */
export async function readCheckpoint(blobs: Pick<BlobStore, "head" | "get">, key: string): Promise<Checkpoint | null> {
  if (!(await blobs.head(key))) return null;
  return (await getJson(blobs as BlobStore, key)) as Checkpoint;
}

export async function writeCheckpoint(blobs: BlobStore, key: string, cp: Checkpoint): Promise<void> {
  await putJson(blobs, key, cp);
}
