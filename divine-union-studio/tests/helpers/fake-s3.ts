import { createHash } from "node:crypto";
import { NoSuchUpload, bareEtag, type MultipartStore, type Part } from "../../shared/multipart.ts";
import type { MemoryBlobStore } from "./fake-storage.ts";

type Open = { key: string; contentType: string; parts: Map<number, { etag: string; body: Buffer }> };

/**
 * R2's multipart API in memory, and the browser's side of it: put() is a PUT
 * to a presigned URL. A completed upload lands in the MemoryBlobStore, so the
 * rest of the pipeline (presignGet, head) sees it as R2 would.
 */
export class FakeS3 implements MultipartStore {
  readonly open = new Map<string, Open>();
  readonly created: string[] = [];
  readonly aborted: string[] = [];
  readonly completed: string[] = [];
  /** Every URL signed, in order. */
  readonly signed: string[] = [];
  /** The next complete stores one byte short, as a broken upload would. */
  truncateNextComplete = false;
  private next = 1;

  readonly blobs: MemoryBlobStore;

  constructor(blobs: MemoryBlobStore) {
    this.blobs = blobs;
  }

  async create(key: string, contentType: string): Promise<{ uploadId: string }> {
    // R2's ids run to about 400 characters; order_files.upload_id must hold one.
    const uploadId = `up-${this.next++}-`.padEnd(400, "r2");
    this.open.set(uploadId, { key, contentType, parts: new Map() });
    this.created.push(uploadId);
    return { uploadId };
  }

  private upload(key: string, uploadId: string): Open {
    const up = this.open.get(uploadId);
    if (!up || up.key !== key) throw new NoSuchUpload(`${key}: no such upload ${uploadId}`);
    return up;
  }

  async signPart(key: string, uploadId: string, partNumber: number, ttlSeconds: number, bytes: number): Promise<string> {
    this.upload(key, uploadId);
    const url = `https://acct.r2.test/bucket/${key}?uploadId=${uploadId}&partNumber=${partNumber}&X-Amz-Expires=${ttlSeconds}&len=${bytes}`;
    this.signed.push(url);
    return url;
  }

  async listParts(key: string, uploadId: string): Promise<Part[]> {
    const up = this.upload(key, uploadId);
    return [...up.parts.entries()].sort((a, b) => a[0] - b[0]).map(([n, p]) => ({ n, etag: p.etag, size: p.body.length }));
  }

  async complete(key: string, uploadId: string, parts: readonly Pick<Part, "n" | "etag">[]): Promise<void> {
    const up = this.upload(key, uploadId);
    const bodies = [...parts]
      .sort((a, b) => a.n - b.n)
      .map((p) => {
        const have = up.parts.get(p.n);
        if (!have || have.etag !== bareEtag(p.etag)) throw new Error(`InvalidPart: part ${p.n}`);
        return have.body;
      });
    const body = Buffer.concat(bodies);
    await this.blobs.put(key, this.truncateNextComplete ? body.subarray(0, -1) : body, up.contentType);
    this.truncateNextComplete = false;
    this.open.delete(uploadId);
    this.completed.push(uploadId);
  }

  async abort(key: string, uploadId: string): Promise<void> {
    this.upload(key, uploadId);
    this.open.delete(uploadId);
    this.aborted.push(uploadId);
  }

  async signPut(key: string, contentType: string, ttlSeconds: number, bytes: number): Promise<string> {
    const url = `https://acct.r2.test/bucket/${key}?put=1&type=${encodeURIComponent(contentType)}&X-Amz-Expires=${ttlSeconds}&len=${bytes}`;
    this.signed.push(url);
    return url;
  }

  /**
   * The browser's PUT to a signed URL. Returns the ETag R2 would send back.
   * The URL signs Content-Length, so a body of any other size is refused, as R2 does.
   */
  async put(url: string, body: Buffer): Promise<string> {
    const len = new URL(url).searchParams.get("len");
    if (len !== null && Number(len) !== body.length) throw new Error(`403 SignatureDoesNotMatch: Content-Length ${body.length}, signed ${len}`);
    return this.store(url, body);
  }

  /** A part stored whatever its size: what a broken PUT that got past the signature would leave. */
  async store(url: string, body: Buffer): Promise<string> {
    if (!this.signed.includes(url)) throw new Error(`403: ${url} was never signed`);
    const u = new URL(url);
    const key = decodeURIComponent(u.pathname.replace(/^\/bucket\//, ""));
    const etag = createHash("md5").update(body).digest("hex");
    if (u.searchParams.get("put")) {
      await this.blobs.put(key, body, u.searchParams.get("type") ?? "application/octet-stream");
      return `"${etag}"`;
    }
    const up = this.upload(key, u.searchParams.get("uploadId") ?? "");
    up.parts.set(Number(u.searchParams.get("partNumber")), { etag, body });
    return `"${etag}"`;
  }
}
