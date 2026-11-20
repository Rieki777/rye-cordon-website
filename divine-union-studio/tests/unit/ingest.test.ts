import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import type { Db } from "../../shared/db/client.ts";
import { uploads } from "../../shared/db/schema.ts";
import { getUpload } from "../../shared/repo.ts";
import { ackText, ingest, ingestIdea, safeFilename, type NewUpload } from "../../stations/01-capture/ingest.ts";
import { createTestDb } from "../helpers/db.ts";
import { MemoryBlobStore } from "../helpers/fake-storage.ts";
import { FakeMessenger } from "../helpers/fake-telegram.ts";

let db: Db;
let drop: () => Promise<void>;
beforeAll(async () => ({ db, drop } = await createTestDb()));
afterAll(() => drop());
beforeEach(async () => {
  await db.delete(uploads);
});

const deps = () => ({ db, blobs: new MemoryBlobStore(), messenger: new FakeMessenger() });
const MEDIA: NewUpload = {
  origin: "telegram",
  originRef: "file-1",
  contentHash: "tg:uniq-1",
  kind: "media",
  filename: "take 1.mp4",
  mime: "video/mp4",
  bytes: 1000,
  note: "cut it hard",
};

test("a media upload is recorded as receiving and acked with its number and source_id", async () => {
  const d = deps();
  const res = await ingest(d, MEDIA);
  expect(res.created).toBe(true);
  const up = await getUpload(db, res.sourceId);
  expect([up.status, up.r2Key, up.note]).toEqual(["receiving", `inbox/${res.sourceId}/take_1.mp4`, "cut it hard"]);
  expect(d.messenger.texts()).toEqual([`Got it. #${res.seq} (${res.sourceId}) for Divine Union (no lane tag, so the default; tag #civics, #rye or #du to choose). Transcribing.`]);
  expect(up.ackMessageId).toBe(d.messenger.sent[0]?.id);
});

test("an idea is stored at once and skips the download", async () => {
  const d = deps();
  const res = await ingestIdea(d, 77, "Tax the chakras.");
  const up = await getUpload(db, res.sourceId);
  expect([up.kind, up.status, up.originRef]).toEqual(["idea", "received", "msg:77"]);
  expect((await d.blobs.get(up.r2Key)).toString()).toBe("Tax the chakras.");
  expect(d.messenger.texts()).toEqual([`Got it. #${res.seq} (${res.sourceId}) for Divine Union (no lane tag, so the default; tag #civics, #rye or #du to choose). Saved as an idea.`]);
});

test("the same content twice makes one row and says so", async () => {
  const d = deps();
  const first = await ingest(d, MEDIA);
  const again = await ingest(d, { ...MEDIA, originRef: "another-file-id" });
  expect(again).toEqual({ created: false, sourceId: first.sourceId, seq: first.seq });
  expect(d.messenger.texts().at(-1)).toBe(`Already have that: #${first.seq}.`);
});

test("Drive acks say origin: drive; filenames are made safe for R2 keys", () => {
  expect(ackText(7, "S", { origin: "drive", kind: "media" })).toBe("Got it. #7 (S), origin: drive. Transcribing.");
  expect(safeFilename("My Take (final).MOV")).toBe("My_Take_final_.MOV");
  expect(safeFilename("a/b.mp4")).toBe("a_b.mp4");
});
