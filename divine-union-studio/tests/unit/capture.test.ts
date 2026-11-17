import { Readable } from "node:stream";
import { afterAll, beforeAll, expect, test } from "vitest";
import type { Db } from "../../shared/db/client.ts";
import { getUpload } from "../../shared/repo.ts";
import { captureStation } from "../../stations/01-capture/capture.ts";
import { ingest } from "../../stations/01-capture/ingest.ts";
import { createTestDb } from "../helpers/db.ts";
import { FakeDrive } from "../helpers/fake-drive.ts";
import { MemoryBlobStore } from "../helpers/fake-storage.ts";
import { FakeMessenger, FakeTelegramFiles } from "../helpers/fake-telegram.ts";

let db: Db;
let drop: () => Promise<void>;
beforeAll(async () => ({ db, drop } = await createTestDb()));
afterAll(() => drop());

function deps() {
  return { db, blobs: new MemoryBlobStore(), messenger: new FakeMessenger(), telegramFiles: new FakeTelegramFiles(), drive: new FakeDrive() };
}

test("a Telegram upload is copied into R2 and moves to received", async () => {
  const d = deps();
  d.telegramFiles.files.set("tg-file", Buffer.from("mp4 bytes"));
  const { sourceId } = await ingest(d, { origin: "telegram", originRef: "tg-file", contentHash: "tg:u1", kind: "media", filename: "a.mp4", mime: "video/mp4", bytes: 9, note: null });
  await captureStation(d, sourceId);
  const up = await getUpload(db, sourceId);
  expect(up.status).toBe("received");
  expect((await d.blobs.get(up.r2Key)).toString()).toBe("mp4 bytes");
  // Once it is in R2, big-file mode can delete its local copy.
  expect(d.telegramFiles.released).toEqual(["tg-file"]);
});

test("a Drive upload is streamed from Drive", async () => {
  const d = deps();
  d.drive.add({ id: "drive-file" }, () => Readable.from([Buffer.from("from drive")]));
  const { sourceId } = await ingest(d, { origin: "drive", originRef: "drive-file", contentHash: "md5:x", kind: "media", filename: "b.mp4", mime: "video/mp4", bytes: 10, note: null });
  await captureStation(d, sourceId);
  expect((await d.blobs.get((await getUpload(db, sourceId)).r2Key)).toString()).toBe("from drive");
});

test("a download failure throws and leaves the upload where it was", async () => {
  const d = deps();
  const { sourceId } = await ingest(d, { origin: "telegram", originRef: "gone", contentHash: "tg:u3", kind: "media", filename: "c.mp4", mime: "video/mp4", bytes: 1, note: null });
  await expect(captureStation(d, sourceId)).rejects.toThrow("FakeTelegramFiles: no file gone");
  expect((await getUpload(db, sourceId)).status).toBe("receiving");
  expect(d.telegramFiles.released).toEqual([]);
});

test("an abort mid-download (the worker lost its job) stops the copy and leaves the upload where it was", async () => {
  const d = deps();
  const stop = new AbortController();
  // A Drive stream that sends one chunk and then hangs, as a slow download does.
  d.drive.add({ id: "slow-file" }, () => {
    const s = new Readable({ read() {} });
    s.push(Buffer.from("first chunk"));
    setTimeout(() => stop.abort(), 20);
    return s;
  });
  const { sourceId } = await ingest(d, { origin: "drive", originRef: "slow-file", contentHash: "md5:slow", kind: "media", filename: "d.mp4", mime: "video/mp4", bytes: 1, note: null });
  await expect(captureStation(d, sourceId, { signal: stop.signal })).rejects.toThrow(/abort/i);
  expect((await getUpload(db, sourceId)).status).toBe("receiving");
});
