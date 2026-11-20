import { writeFile } from "node:fs/promises";
import type { Readable } from "node:stream";
import type { BlobStore } from "../../shared/blob.ts";

export class MemoryBlobStore implements BlobStore {
  readonly objects = new Map<string, { body: Buffer; contentType: string }>();
  /** Bytes seen by putStream, per key, for streams too big to keep. */
  readonly streamedBytes = new Map<string, number>();
  keepStreams = true;

  async put(key: string, body: Buffer | string, contentType: string): Promise<void> {
    this.objects.set(key, { body: Buffer.from(body), contentType });
  }

  async putStream(key: string, body: Readable, contentType: string): Promise<void> {
    const chunks: Buffer[] = [];
    let bytes = 0;
    for await (const chunk of body) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      bytes += buf.length;
      if (this.keepStreams) chunks.push(buf);
    }
    this.streamedBytes.set(key, bytes);
    this.objects.set(key, { body: Buffer.concat(chunks), contentType });
  }

  async get(key: string): Promise<Buffer> {
    const obj = this.objects.get(key);
    if (!obj) throw new Error(`MemoryBlobStore: no object ${key}`);
    return obj.body;
  }

  async download(key: string, destPath: string): Promise<number> {
    const body = await this.get(key);
    await writeFile(destPath, body);
    return body.length;
  }

  async presignGet(key: string, ttlSeconds: number, opts: { downloadAs?: string } = {}): Promise<string> {
    return `https://r2.test/${key}?ttl=${ttlSeconds}${opts.downloadAs ? `&download=${encodeURIComponent(opts.downloadAs)}` : ""}`;
  }

  async head(key: string): Promise<{ bytes: number } | null> {
    const obj = this.objects.get(key);
    return obj ? { bytes: obj.body.length } : null;
  }

  async delete(key: string): Promise<void> {
    this.objects.delete(key);
  }

  async list(prefix: string): Promise<{ key: string; bytes: number }[]> {
    return [...this.objects.entries()].filter(([k]) => k.startsWith(prefix)).map(([key, o]) => ({ key, bytes: o.body.length }));
  }
}
