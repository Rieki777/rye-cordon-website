import { GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { afterEach, expect, test, vi } from "vitest";
import { R2BlobStore, putFile } from "../../shared/blob.ts";
import { MemoryBlobStore } from "../helpers/fake-storage.ts";

const tempFile = async (name: string) => path.join(await mkdtemp(path.join(tmpdir(), "blob-")), name);

afterEach(() => vi.restoreAllMocks());

test("download writes the object to a file and returns its size", async () => {
  const store = new MemoryBlobStore();
  await store.put("inbox/x/take.mp4", Buffer.from("fake mp4 bytes"), "video/mp4");
  const dest = await tempFile("take.mp4");
  expect(await store.download("inbox/x/take.mp4", dest)).toBe(14);
  expect(await readFile(dest, "utf8")).toBe("fake mp4 bytes");
});

test("a missing object fails the download", async () => {
  await expect(new MemoryBlobStore().download("inbox/none", await tempFile("none"))).rejects.toThrow("no object inbox/none");
});

test("putFile streams a local file up", async () => {
  const store = new MemoryBlobStore();
  const file = await tempFile("c01.mp4");
  await writeFile(file, "rendered bytes");
  await putFile(store, "cuts/x/c01.mp4", file, "video/mp4");
  expect(store.objects.get("cuts/x/c01.mp4")).toEqual({ body: Buffer.from("rendered bytes"), contentType: "video/mp4" });
  expect(store.streamedBytes.get("cuts/x/c01.mp4")).toBe(14);
});

test("R2 streams the object's body straight into the file", async () => {
  const send = vi
    .spyOn(S3Client.prototype, "send")
    .mockResolvedValue({ Body: Readable.from([Buffer.from("fake "), Buffer.from("mp4 bytes")]) } as never);
  const store = new R2BlobStore({ accountId: "acct", accessKeyId: "key", secretAccessKey: "secret", bucket: "divine-union" });
  const dest = await tempFile("take.mp4");
  expect(await store.download("inbox/x/take.mp4", dest)).toBe(14);
  expect(await readFile(dest, "utf8")).toBe("fake mp4 bytes");
  expect((send.mock.calls[0]?.[0] as GetObjectCommand).input).toEqual({ Bucket: "divine-union", Key: "inbox/x/take.mp4" });
});

// Review UX follow-up: a zip link carries Content-Disposition, so iOS Safari offers to save it instead of previewing.
test("a presigned GET can ask the browser to save the file under a name", async () => {
  const store = new R2BlobStore({ accountId: "acct", accessKeyId: "key", secretAccessKey: "secret", bucket: "b" });
  const plain = new URL(await store.presignGet("packages/o/p.zip", 60));
  expect(plain.searchParams.get("response-content-disposition")).toBeNull();
  const named = new URL(await store.presignGet("packages/o/p.zip", 60, { downloadAs: "studio piece 3 \"tiktok\".zip" }));
  expect(named.searchParams.get("response-content-disposition")).toBe('attachment; filename="studio-piece-3-tiktok-.zip"');
});
