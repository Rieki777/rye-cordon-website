import { createHash } from "node:crypto";
import { registerFile, signParts, type NewFile, type OrderDeps } from "../../shared/orders.ts";
import { createTestDb } from "./db.ts";
import { FakeS3 } from "./fake-s3.ts";
import { MemoryBlobStore } from "./fake-storage.ts";
import { FakeMessenger } from "./fake-telegram.ts";

/** The parts tests upload: small, so a file of a few thousand bytes has several. */
export const TEST_PART = 1000;

/** The orders module on a fresh database, a fake S3 and a fake Telegram, with a clock tests can move. */
export async function makeOrderDeps() {
  const { db, drop } = await createTestDb();
  const blobs = new MemoryBlobStore();
  const s3 = new FakeS3(blobs);
  const messenger = new FakeMessenger();
  const clock = { now: new Date("2026-11-17T18:00:00.000Z") };
  const deps: OrderDeps = {
    db,
    blobs,
    multipart: s3,
    messenger,
    partSize: TEST_PART,
    now: () => clock.now,
  };
  return { db, blobs, s3, messenger, deps, clock, cleanup: drop };
}

/** A file as the page sends it, and its bytes (made on first use, so a 5 GB "file" costs nothing). */
export function sourceFile(name: string, size: number, type = "video/quicktime"): { input: NewFile; body: Buffer } {
  const fingerprint = createHash("sha256").update(`${name}:${size}`).digest("hex");
  let body: Buffer | null = null;
  return {
    input: { name, size, type, lastModified: 1_763_400_000_000, fingerprint },
    get body() {
      body ??= Buffer.from(Array.from({ length: size }, (_, i) => (i * 7 + name.length) % 251));
      return body;
    },
  };
}

/** The browser's PUTs of these parts of the body. Returns each part's number and ETag. */
export async function putParts(s3: FakeS3, deps: OrderDeps, fileId: string, body: Buffer, ns: number[]) {
  const part = deps.partSize ?? TEST_PART;
  const urls = await signParts(deps, fileId, ns);
  const out: { n: number; etag: string }[] = [];
  for (const { n, url } of urls) out.push({ n, etag: await s3.put(url, body.subarray((n - 1) * part, n * part)) });
  return out;
}

/** Registers the file and PUTs every part, as the page does. */
export async function putAll(s3: FakeS3, deps: OrderDeps, orderId: string, f: { input: NewFile; body: Buffer }) {
  const ticket = await registerFile(deps, orderId, f.input);
  if (ticket.status !== "uploading" || ticket.role !== "source") throw new Error(`expected an upload, got ${ticket.status}`);
  const n = Math.ceil(f.input.size / ticket.partSize);
  const parts = await putParts(s3, deps, ticket.fileId, f.body, Array.from({ length: n }, (_, i) => i + 1));
  return { fileId: ticket.fileId, parts };
}
