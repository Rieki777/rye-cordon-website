import { Readable } from "node:stream";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import type { Db } from "../../shared/db/client.ts";
import { driveSeen, uploads } from "../../shared/db/schema.ts";
import { Alerter } from "../../shared/notify.ts";
import { DOC_SETTLE_MS, GOOGLE_DOC, driveKind, pollDrive } from "../../stations/01-capture/drive.ts";
import { createTestDb } from "../helpers/db.ts";
import { FakeDrive } from "../helpers/fake-drive.ts";
import { MemoryBlobStore } from "../helpers/fake-storage.ts";
import { FakeMessenger } from "../helpers/fake-telegram.ts";

let db: Db;
let drop: () => Promise<void>;
beforeAll(async () => ({ db, drop } = await createTestDb()));
afterAll(() => drop());
beforeEach(async () => {
  await db.delete(uploads);
  await db.delete(driveSeen);
});

function deps() {
  const messenger = new FakeMessenger();
  return { db, blobs: new MemoryBlobStore(), messenger, alerter: new Alerter(messenger), drive: new FakeDrive(), folderId: "folder-1" };
}
const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();

test("which Drive files count", () => {
  expect(driveKind("video/quicktime")).toBe("media");
  expect(driveKind("audio/x-m4a")).toBe("media");
  expect(driveKind("text/plain")).toBe("idea");
  expect(driveKind(GOOGLE_DOC)).toBe("idea");
  expect(driveKind("image/jpeg")).toBeNull();
});

test("a new video becomes an upload waiting for its download", async () => {
  const d = deps();
  d.drive.add({ id: "vid-1", name: "take.mov", mimeType: "video/quicktime", size: 1234, md5Checksum: "abc" });
  expect(await pollDrive(d)).toBe(1);
  const [up] = await db.select().from(uploads);
  expect([up?.origin, up?.originRef, up?.contentHash, up?.status, up?.bytes]).toEqual(["drive", "vid-1", "md5:abc", "receiving", 1234]);
});

test("a Google Doc becomes an idea with its text", async () => {
  const d = deps();
  d.drive.add({ id: "doc-1", name: "Ideas", mimeType: GOOGLE_DOC, md5Checksum: null, size: null, modifiedTime: minutesAgo(11) });
  d.drive.docs.set("doc-1", "The aura needs a passport.");
  expect(await pollDrive(d)).toBe(1);
  const [up] = await db.select().from(uploads);
  expect([up?.kind, up?.status]).toEqual(["idea", "received"]);
  expect((await d.blobs.get(up?.r2Key ?? "")).toString()).toBe("The aura needs a passport.");
});

test("a plain text file is read and saved as an idea", async () => {
  const d = deps();
  d.drive.add({ id: "txt-1", name: "note.txt", mimeType: "text/plain" }, () => Readable.from([Buffer.from("Tax the chakras.")]));
  await pollDrive(d);
  const [up] = await db.select().from(uploads);
  expect((await d.blobs.get(up?.r2Key ?? "")).toString()).toBe("Tax the chakras.");
});

test("an unsupported file is mentioned once and never again", async () => {
  const d = deps();
  d.drive.add({ id: "img-1", name: "thumb.jpg", mimeType: "image/jpeg" });
  await pollDrive(d);
  await pollDrive(d);
  expect(d.messenger.texts()).toEqual(["Skipped thumb.jpg in the Drive folder: not video, audio, or text."]);
  expect(await db.select().from(uploads)).toHaveLength(0);
});

test("a Google Doc waits until it has sat untouched for 10 minutes", async () => {
  const d = deps();
  d.drive.add({ id: "doc-2", name: "Draft", mimeType: GOOGLE_DOC, md5Checksum: null, size: null });
  d.drive.docs.set("doc-2", "Half a thought");
  expect(await pollDrive(d)).toBe(0);
  expect(await pollDrive(d, new Date(Date.now() + DOC_SETTLE_MS + 1000))).toBe(1);
});

test("a file that fails is reported and retried, and never blocks the rest", async () => {
  const d = deps();
  let broken = true;
  d.drive.add({ id: "txt-bad", name: "bad.txt", mimeType: "text/plain" }, () => {
    if (broken) throw new Error("Drive 500: backendError");
    return Readable.from([Buffer.from("Fixed now.")]);
  });
  d.drive.add({ id: "vid-ok", name: "ok.mov", mimeType: "video/quicktime" });
  expect(await pollDrive(d)).toBe(1);
  expect(d.messenger.texts()).toContain("Couldn't take bad.txt from the Drive folder: Drive 500: backendError. Trying again at the next poll.");
  broken = false;
  expect(await pollDrive(d)).toBe(1);
  expect((await db.select().from(uploads)).map((u) => u.originRef).sort()).toEqual(["txt-bad", "vid-ok"]);
});
