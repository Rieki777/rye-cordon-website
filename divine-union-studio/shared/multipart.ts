// R2 multipart uploads for the drop page (M1 1.1). The browser only PUTs
// parts, to presigned UploadPart URLs on R2's S3 API domain; the server makes,
// lists, completes and aborts the upload here, on the same S3 client the blob
// store uses. Behind an interface so tests fake S3 (tests/helpers/fake-s3.ts).
import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  ListPartsCommand,
  PutObjectCommand,
  UploadPartCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { R2BlobStore } from "./blob.ts";

/** One part S3 has: its number, ETag (quotes stripped) and size. */
export type Part = { n: number; etag: string; size: number };

/** The upload id is gone: completed, aborted, or auto-aborted by the lifecycle rule. */
export class NoSuchUpload extends Error {}

export interface MultipartStore {
  create(key: string, contentType: string): Promise<{ uploadId: string }>;
  /** A presigned UploadPart URL, good for ttlSeconds, for exactly `bytes` (Content-Length is signed). */
  signPart(key: string, uploadId: string, partNumber: number, ttlSeconds: number, bytes: number): Promise<string>;
  /** Every part S3 has for the upload, by number. */
  listParts(key: string, uploadId: string): Promise<Part[]>;
  complete(key: string, uploadId: string, parts: readonly Pick<Part, "n" | "etag">[]): Promise<void>;
  abort(key: string, uploadId: string): Promise<void>;
  /** A presigned single PutObject URL (the voice brief), good for ttlSeconds, for exactly `bytes`. */
  signPut(key: string, contentType: string, ttlSeconds: number, bytes: number): Promise<string>;
}

/** S3 sends ETags in quotes; compare and store them without. */
export const bareEtag = (etag: string): string => etag.trim().replace(/^W\//, "").replace(/^"|"$/g, "");

function isNoSuchUpload(err: unknown): boolean {
  const e = err as { name?: string; Code?: string } | null;
  return e?.name === "NoSuchUpload" || e?.Code === "NoSuchUpload";
}

async function mapped<T>(run: () => Promise<T>, what: string): Promise<T> {
  try {
    return await run();
  } catch (err) {
    if (isNoSuchUpload(err)) throw new NoSuchUpload(`${what}: no such upload`);
    throw err;
  }
}

export class R2Multipart implements MultipartStore {
  private readonly store: R2BlobStore;

  constructor(store: R2BlobStore) {
    this.store = store;
  }

  private get s3() {
    return this.store.s3;
  }

  private get bucket() {
    return this.store.bucket;
  }

  async create(key: string, contentType: string): Promise<{ uploadId: string }> {
    const res = await this.s3.send(new CreateMultipartUploadCommand({ Bucket: this.bucket, Key: key, ContentType: contentType }));
    if (!res.UploadId) throw new Error(`R2 gave no upload id for ${key}`);
    return { uploadId: res.UploadId };
  }

  // ContentLength goes in the signature (X-Amz-SignedHeaders content-length;host),
  // so R2 refuses a PUT of any other size: an empty or short body never lands.
  async signPart(key: string, uploadId: string, partNumber: number, ttlSeconds: number, bytes: number): Promise<string> {
    return getSignedUrl(
      this.s3,
      new UploadPartCommand({ Bucket: this.bucket, Key: key, UploadId: uploadId, PartNumber: partNumber, ContentLength: bytes }),
      { expiresIn: ttlSeconds },
    );
  }

  async listParts(key: string, uploadId: string): Promise<Part[]> {
    const parts: Part[] = [];
    let marker: string | undefined;
    for (;;) {
      const res = await mapped(
        () => this.s3.send(new ListPartsCommand({ Bucket: this.bucket, Key: key, UploadId: uploadId, PartNumberMarker: marker })),
        key,
      );
      for (const p of res.Parts ?? []) {
        if (p.PartNumber && p.ETag) parts.push({ n: p.PartNumber, etag: bareEtag(p.ETag), size: p.Size ?? 0 });
      }
      if (!res.IsTruncated || !res.NextPartNumberMarker) break;
      marker = res.NextPartNumberMarker;
    }
    return parts.sort((a, b) => a.n - b.n);
  }

  async complete(key: string, uploadId: string, parts: readonly Pick<Part, "n" | "etag">[]): Promise<void> {
    await mapped(
      () =>
        this.s3.send(
          new CompleteMultipartUploadCommand({
            Bucket: this.bucket,
            Key: key,
            UploadId: uploadId,
            MultipartUpload: { Parts: [...parts].sort((a, b) => a.n - b.n).map((p) => ({ PartNumber: p.n, ETag: `"${bareEtag(p.etag)}"` })) },
          }),
        ),
      key,
    );
  }

  async abort(key: string, uploadId: string): Promise<void> {
    await mapped(() => this.s3.send(new AbortMultipartUploadCommand({ Bucket: this.bucket, Key: key, UploadId: uploadId })), key);
  }

  async signPut(key: string, contentType: string, ttlSeconds: number, bytes: number): Promise<string> {
    return getSignedUrl(this.s3, new PutObjectCommand({ Bucket: this.bucket, Key: key, ContentType: contentType, ContentLength: bytes }), {
      expiresIn: ttlSeconds,
    });
  }
}
