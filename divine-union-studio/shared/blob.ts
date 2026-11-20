import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { Upload } from "@aws-sdk/lib-storage";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { createReadStream, createWriteStream } from "node:fs";
import type { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

/** The R2 bucket, behind the smallest interface the stations need. */
export interface BlobStore {
  put(key: string, body: Buffer | string, contentType: string): Promise<void>;
  /** Streams to storage without holding the whole file in memory. */
  putStream(key: string, body: Readable, contentType: string): Promise<void>;
  get(key: string): Promise<Buffer>;
  /** Streams an object to a local file without holding it in memory. Returns the bytes written. */
  download(key: string, destPath: string): Promise<number>;
  /** downloadAs: ask the browser to save the file under this name (Content-Disposition: attachment) instead of previewing it. */
  presignGet(key: string, ttlSeconds: number, opts?: { downloadAs?: string }): Promise<string>;
  /** The object's size, or null when there is none (M1 1.1: a finished upload is checked by size). */
  head(key: string): Promise<{ bytes: number } | null>;
  /** Removes the object. Removing one that isn't there is fine. */
  delete(key: string): Promise<void>;
  /** Every object under the prefix (C1: the backup prune). Optional: a store without it never prunes. */
  list?(prefix: string): Promise<{ key: string; bytes: number }[]>;
}

export type R2Settings = {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  /** The S3 API endpoint (R2_S3_ENDPOINT). Default: https://{accountId}.r2.cloudflarestorage.com. */
  endpoint?: string;
};

/** R2's S3 API endpoint: the one presigned URLs must use (custom domains can't carry them). */
export const r2Endpoint = (settings: Pick<R2Settings, "accountId" | "endpoint">): string =>
  (settings.endpoint ?? `https://${settings.accountId}.r2.cloudflarestorage.com`).replace(/\/+$/, "");

function isNotFound(err: unknown): boolean {
  const e = err as { name?: string; $metadata?: { httpStatusCode?: number } } | null;
  return e?.name === "NotFound" || e?.name === "NoSuchKey" || e?.$metadata?.httpStatusCode === 404;
}

export class R2BlobStore implements BlobStore {
  /** The client, for shared/multipart.ts. */
  readonly s3: S3Client;
  readonly bucket: string;

  constructor(settings: R2Settings) {
    this.bucket = settings.bucket;
    this.s3 = new S3Client({
      region: "auto",
      endpoint: r2Endpoint(settings),
      credentials: { accessKeyId: settings.accessKeyId, secretAccessKey: settings.secretAccessKey },
      // Newer AWS SDKs add checksums to every request, which R2 does not fully support.
      // Cloudflare's R2 docs recommend these two settings.
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
    });
  }

  async put(key: string, body: Buffer | string, contentType: string): Promise<void> {
    await this.s3.send(new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: body, ContentType: contentType }));
  }

  async putStream(key: string, body: Readable, contentType: string): Promise<void> {
    await new Upload({
      client: this.s3,
      params: { Bucket: this.bucket, Key: key, Body: body, ContentType: contentType },
      partSize: 16 * 1024 * 1024,
      queueSize: 4,
    }).done();
  }

  async get(key: string): Promise<Buffer> {
    const res = await this.s3.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
    if (!res.Body) throw new Error(`R2 object ${key} has no body`);
    return Buffer.from(await res.Body.transformToByteArray());
  }

  async download(key: string, destPath: string): Promise<number> {
    const res = await this.s3.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
    if (!res.Body) throw new Error(`R2 object ${key} has no body`);
    // In Node the body is a stream, so a 2 GB source goes to disk a chunk at a time.
    const file = createWriteStream(destPath);
    await pipeline(res.Body as Readable, file);
    return file.bytesWritten;
  }

  async presignGet(key: string, ttlSeconds: number, opts: { downloadAs?: string } = {}): Promise<string> {
    // A file name safe in a header: letters, digits, dots, dashes and underscores only.
    const name = opts.downloadAs?.replace(/[^A-Za-z0-9._-]+/g, "-");
    const disposition = name ? { ResponseContentDisposition: `attachment; filename="${name}"` } : {};
    return getSignedUrl(this.s3, new GetObjectCommand({ Bucket: this.bucket, Key: key, ...disposition }), { expiresIn: ttlSeconds });
  }

  async head(key: string): Promise<{ bytes: number } | null> {
    try {
      const res = await this.s3.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }));
      return { bytes: res.ContentLength ?? 0 };
    } catch (err) {
      if (isNotFound(err)) return null;
      throw err;
    }
  }

  async delete(key: string): Promise<void> {
    await this.s3.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }

  async list(prefix: string): Promise<{ key: string; bytes: number }[]> {
    const out: { key: string; bytes: number }[] = [];
    let token: string | undefined;
    do {
      const res = await this.s3.send(new ListObjectsV2Command({ Bucket: this.bucket, Prefix: prefix, ContinuationToken: token }));
      for (const o of res.Contents ?? []) if (o.Key) out.push({ key: o.Key, bytes: o.Size ?? 0 });
      token = res.IsTruncated ? res.NextContinuationToken : undefined;
    } while (token);
    return out;
  }
}

export async function putJson(store: BlobStore, key: string, value: unknown): Promise<void> {
  await store.put(key, JSON.stringify(value, null, 2), "application/json");
}

export async function getJson(store: BlobStore, key: string): Promise<unknown> {
  return JSON.parse((await store.get(key)).toString("utf8"));
}

/** Streams a local file up, such as a render too big to hold in memory. */
export async function putFile(store: BlobStore, key: string, filePath: string, contentType: string): Promise<void> {
  const body = createReadStream(filePath);
  try {
    await store.putStream(key, body, contentType);
  } finally {
    // A failed upload can leave the file open, and an open file can't be deleted on Windows.
    body.destroy();
  }
}
