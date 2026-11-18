// M1 1.1: the drop page's uploads, on a fake S3. The browser PUTs parts to
// presigned URLs; the server makes, resumes, checks, completes and aborts.
import { count, eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { orderFiles, uploads } from "../../shared/db/schema.ts";
import {
  OrderError,
  PART_SIZE,
  abortFile,
  completeFile,
  createDraft,
  finishedParts,
  getOrder,
  registerFile,
  requestSend,
  setBriefText,
  signParts,
  type OrderDeps,
} from "../../shared/orders.ts";
import { getUpload } from "../../shared/repo.ts";
import { makeOrderDeps, putAll, putParts, sourceFile } from "../helpers/orders.ts";

let t: Awaited<ReturnType<typeof makeOrderDeps>>;
let deps: OrderDeps;
beforeEach(async () => {
  t = await makeOrderDeps();
  deps = t.deps;
});
afterEach(() => t.cleanup());

const draft = () => createDraft(deps, { lane: "seeds", toggles: { shorts: true, longform: true, rush: false } });

test("a new file gets a multipart at raw/{lane}/{orderId}/{fileId}.{ext}, in 64 MiB parts", async () => {
  const order = await draft();
  const big = sourceFile("IMG_0001.MOV", 200 * 1024 * 1024);
  const ticket = await registerFile({ ...deps, partSize: undefined }, order.id, big.input);
  expect(ticket.status).toBe("uploading");
  if (ticket.status !== "uploading" || ticket.role !== "source") throw new Error("expected an upload");
  expect(ticket.key).toBe(`raw/seeds/${order.id}/${ticket.fileId}.mov`);
  expect(ticket.partSize).toBe(PART_SIZE);
  expect(PART_SIZE).toBe(64 * 1024 * 1024);
  expect(ticket.parts).toEqual([]);
  expect(t.s3.created).toEqual([ticket.uploadId]);
  const [row] = await t.db.select().from(orderFiles).where(eq(orderFiles.id, ticket.fileId));
  expect(row).toMatchObject({ role: "source", n: 1, status: "uploading", bytes: big.input.size, uploadId: ticket.uploadId, filename: "IMG_0001.MOV" });
});

test("signing: presigned UploadPart URLs for the parts asked, 15 minutes each; parts outside the file are refused", async () => {
  const order = await draft();
  const f = sourceFile("a.mov", 3500); // 4 parts of 1000
  const ticket = await registerFile(deps, order.id, f.input);
  const urls = await signParts(deps, ticket.fileId, [1, 2]);
  expect(urls.map((u) => u.n)).toEqual([1, 2]);
  for (const u of urls) expect(u.url).toContain("X-Amz-Expires=900");
  await expect(signParts(deps, ticket.fileId, [0])).rejects.toThrow(OrderError);
  await expect(signParts(deps, ticket.fileId, [5])).rejects.toThrow(/part 5/);
  await expect(signParts(deps, ticket.fileId, Array.from({ length: 21 }, (_, i) => i + 1))).rejects.toThrow(OrderError);
  await expect(signParts(deps, ticket.fileId, [])).rejects.toThrow(OrderError);
});

test("resume by fingerprint: picking the same file again returns its upload and the finished parts", async () => {
  const order = await draft();
  const f = sourceFile("a.mov", 2500);
  const first = await registerFile(deps, order.id, f.input);
  if (first.status !== "uploading" || first.role !== "source") throw new Error("expected an upload");
  await putParts(t.s3, deps, first.fileId, f.body, [1, 2]);

  const again = await registerFile(deps, order.id, f.input);
  if (again.status !== "uploading" || again.role !== "source") throw new Error("expected an upload");
  expect([again.fileId, again.uploadId, again.key]).toEqual([first.fileId, first.uploadId, first.key]);
  expect(again.parts.map((p) => [p.n, p.size])).toEqual([
    [1, 1000],
    [2, 1000],
  ]);
  expect(await finishedParts(deps, first.fileId)).toEqual(again.parts);
  expect(t.s3.created).toHaveLength(1);
});

test("resume after a closed tab: a new draft takes over an abandoned draft's upload, but never one waiting on Send", async () => {
  const abandoned = await draft();
  const f = sourceFile("a.mov", 2500);
  const first = await registerFile(deps, abandoned.id, f.input);
  await putParts(t.s3, deps, first.fileId, f.body, [1]);

  const fresh = await draft();
  const moved = await registerFile(deps, fresh.id, f.input);
  expect(moved.fileId).toBe(first.fileId);
  if (moved.status !== "uploading" || moved.role !== "source") throw new Error("expected an upload");
  expect(moved.parts.map((p) => p.n)).toEqual([1]);
  const [row] = await t.db.select().from(orderFiles).where(eq(orderFiles.id, first.fileId));
  expect(row?.orderId).toBe(fresh.id);

  // An order Rye already sent keeps its file; the next order uploads its own copy.
  await setBriefText(deps, fresh.id, "cut it tight");
  await requestSend(deps, fresh.id);
  const third = await draft();
  const own = await registerFile(deps, third.id, f.input);
  expect(own.fileId).not.toBe(first.fileId);
  expect(t.s3.created).toHaveLength(2);
});

test("complete refuses a short part (Safari's empty body) until the part is sent again", async () => {
  const order = await draft();
  const f = sourceFile("a.mov", 2500);
  const ticket = await registerFile(deps, order.id, f.input);
  const urls = await signParts(deps, ticket.fileId, [1, 2, 3]);
  const etags = [
    await t.s3.put(urls[0]!.url, Buffer.alloc(0)),
    await t.s3.put(urls[1]!.url, f.body.subarray(1000, 2000)),
    await t.s3.put(urls[2]!.url, f.body.subarray(2000)),
  ];
  const parts = etags.map((etag, i) => ({ n: i + 1, etag }));
  const err = await completeFile(deps, ticket.fileId, parts).catch((e: unknown) => e);
  expect(err).toBeInstanceOf(OrderError);
  expect(err).toMatchObject({ status: 409, code: "short_part", detail: { parts: [1] } });
  expect((await t.db.select({ n: count() }).from(uploads))[0]?.n).toBe(0);
  // A resume lists only the good parts, so the page sends part 1 again.
  expect((await finishedParts(deps, ticket.fileId)).map((p) => p.n)).toEqual([2, 3]);
  expect((await registerFile(deps, order.id, f.input)) as { parts?: { n: number }[] }).toMatchObject({ parts: [{ n: 2 }, { n: 3 }] });

  const [again] = await signParts(deps, ticket.fileId, [1]);
  const fixed = await t.s3.put(again!.url, f.body.subarray(0, 1000));
  const done = await completeFile(deps, ticket.fileId, [{ n: 1, etag: fixed }, ...parts.slice(1)]);
  expect(done.file.status).toBe("complete");
  expect(t.blobs.objects.get(done.file.r2Key)?.body.equals(f.body)).toBe(true);
});

test("complete refuses a list that doesn't match R2's parts", async () => {
  const order = await draft();
  const f = sourceFile("a.mov", 1500);
  const ticket = await registerFile(deps, order.id, f.input);
  const parts = await putParts(t.s3, deps, ticket.fileId, f.body, [1, 2]);
  await expect(completeFile(deps, ticket.fileId, [{ n: 1, etag: parts[0]!.etag }])).rejects.toMatchObject({ code: "parts_mismatch" });
  await expect(completeFile(deps, ticket.fileId, [parts[0]!, { n: 2, etag: '"nope"' }])).rejects.toMatchObject({ code: "parts_mismatch" });
});

test("a size mismatch after complete deletes the object and starts the file over", async () => {
  const order = await draft();
  const f = sourceFile("a.mov", 1500);
  const ticket = await registerFile(deps, order.id, f.input);
  if (ticket.status !== "uploading" || ticket.role !== "source") throw new Error("expected an upload");
  const parts = await putParts(t.s3, deps, ticket.fileId, f.body, [1, 2]);
  t.s3.truncateNextComplete = true;
  const err = await completeFile(deps, ticket.fileId, parts).catch((e: unknown) => e);
  expect(err).toMatchObject({ status: 409, code: "size_mismatch" });
  expect(t.blobs.objects.has(ticket.key)).toBe(false);
  const [row] = await t.db.select().from(orderFiles).where(eq(orderFiles.id, ticket.fileId));
  expect(row?.status).toBe("uploading");
  expect(row?.uploadId).not.toBe(ticket.uploadId);
  expect(await finishedParts(deps, ticket.fileId)).toEqual([]);
  expect((await t.db.select({ n: count() }).from(uploads))[0]?.n).toBe(0);
});

test("complete makes one uploads row (origin web, the order's lane, received); a second complete answers the first", async () => {
  const order = await createDraft(deps, { lane: "seeds", toggles: { shorts: true, longform: false, rush: true } });
  const f = sourceFile("IMG_0002.MOV", 1500);
  const ticket = await putAll(t.s3, deps, order.id, f);
  const done = await completeFile(deps, ticket.fileId, ticket.parts);
  expect(done.file.status).toBe("complete");
  const up = await getUpload(t.db, done.file.sourceId ?? "");
  expect(up).toMatchObject({
    origin: "web",
    originRef: `web:${ticket.fileId}`,
    orderId: order.id,
    contentHash: null,
    kind: "media",
    status: "received",
    lane: "seeds",
    bytes: 1500,
    mime: "video/quicktime",
    r2Key: done.file.r2Key,
    rush: true,
  });
  const twice = await completeFile(deps, ticket.fileId, ticket.parts);
  expect(twice.file.sourceId).toBe(done.file.sourceId);
  expect((await t.db.select({ n: count() }).from(uploads))[0]?.n).toBe(1);
});

test("abort: the multipart is aborted and the file no longer counts", async () => {
  const order = await draft();
  const f = sourceFile("a.mov", 1500);
  const ticket = await registerFile(deps, order.id, f.input);
  if (ticket.status !== "uploading" || ticket.role !== "source") throw new Error("expected an upload");
  await abortFile(deps, ticket.fileId);
  expect(t.s3.aborted).toEqual([ticket.uploadId]);
  const [row] = await t.db.select().from(orderFiles).where(eq(orderFiles.id, ticket.fileId));
  expect(row?.status).toBe("aborted");
  await expect(signParts(deps, ticket.fileId, [1])).rejects.toMatchObject({ status: 409 });
  // Picking it again starts a fresh upload.
  const again = await registerFile(deps, order.id, f.input);
  expect(again.status).toBe("uploading");
  expect(t.s3.created).toHaveLength(2);
});

test("reuse: a file already in the Studio is linked to its source, not uploaded again", async () => {
  const first = await draft();
  const f = sourceFile("a.mov", 1500);
  const ticket = await putAll(t.s3, deps, first.id, f);
  const done = await completeFile(deps, ticket.fileId, ticket.parts);

  const second = await createDraft(deps, { lane: "divine-union", toggles: { shorts: true, longform: false, rush: false } });
  const linked = await registerFile(deps, second.id, f.input);
  expect(linked).toMatchObject({ status: "reused", sourceId: done.file.sourceId, key: done.file.r2Key });
  expect(t.s3.created).toHaveLength(1);
  expect((await t.db.select({ n: count() }).from(uploads))[0]?.n).toBe(1);
  // A killed upload isn't reused.
  await t.db.update(uploads).set({ status: "killed" }).where(eq(uploads.sourceId, done.file.sourceId ?? ""));
  const third = await draft();
  expect((await registerFile(deps, third.id, f.input)).status).toBe("uploading");
});

test("the voice brief is one presigned PUT, audio only, at most 25 MB", async () => {
  const order = await draft();
  const brief = sourceFile("brief.m4a", 40_000, "audio/mp4");
  const ticket = await registerFile(deps, order.id, { ...brief.input, role: "brief" });
  if (ticket.status !== "uploading" || ticket.role !== "brief") throw new Error("expected a brief upload");
  expect(ticket.putUrl).toContain("X-Amz-Expires=900");
  expect(t.s3.created).toEqual([]);
  await t.s3.put(ticket.putUrl, brief.body);
  const done = await completeFile(deps, ticket.fileId, []);
  expect(done.file.status).toBe("complete");
  expect((await getOrder(t.db, order.id))?.briefSourceId).toBe(done.file.sourceId);
  expect((await getUpload(t.db, done.file.sourceId ?? "")).mime).toBe("audio/mp4");

  await expect(registerFile(deps, order.id, { ...sourceFile("big.m4a", 26_000_000, "audio/mp4").input, role: "brief" })).rejects.toMatchObject({
    status: 413,
  });
  await expect(registerFile(deps, order.id, { ...sourceFile("x.mov", 100).input, role: "brief" })).rejects.toMatchObject({ status: 415 });
});

test("a source is a video of at most 5 GiB with a real fingerprint", async () => {
  const order = await draft();
  await expect(registerFile(deps, order.id, sourceFile("a.mov", 5 * 1024 ** 3 + 1).input)).rejects.toMatchObject({ status: 413 });
  await expect(registerFile(deps, order.id, sourceFile("a.txt", 10, "text/plain").input)).rejects.toMatchObject({ status: 415 });
  await expect(registerFile(deps, order.id, { ...sourceFile("a.mov", 10).input, fingerprint: "abc" })).rejects.toMatchObject({ status: 400 });
  await expect(registerFile(deps, order.id, sourceFile("a.mov", 0).input)).rejects.toMatchObject({ status: 400 });
  await expect(registerFile(deps, "01J8X0000000000000000NOPE0", sourceFile("a.mov", 10).input)).rejects.toMatchObject({ status: 404 });
});
