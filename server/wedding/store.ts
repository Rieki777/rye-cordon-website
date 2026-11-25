/*
 * Where a wedding's documents live. One small interface, three versions:
 * R2 for production (the private bucket, objects under weddings/, never
 * under multiplayer/ so the public /storage proxy cannot serve them), files
 * on disk for local work, and memory for tests. If Rye later wants a
 * database, only this file changes.
 */

import { DeleteObjectCommand, GetObjectCommand, ListObjectsV2Command, PutObjectCommand } from "@aws-sdk/client-s3";
import { mkdir, readdir, readFile, rename, rm, writeFile } from "fs/promises";
import path from "path";
import { bucket, s3 } from "../voiceQuest";

export interface WeddingStore {
  /** the text under this key, or null when there is none */
  get(key: string): Promise<string | null>;
  put(key: string, body: string): Promise<void>;
  /** a binary object (the ground picture) and the type it was detected as */
  putBytes(key: string, body: Uint8Array, contentType: string): Promise<void>;
  getBytes(key: string): Promise<{ body: Uint8Array; contentType: string } | null>;
  del(key: string): Promise<void>;
  /** every key that starts with this prefix */
  list(prefix: string): Promise<string[]>;
}

/** Keys are made by this server, but a stored path must never climb out of its folder. */
function safe(key: string): string {
  if (!/^weddings\/[A-Za-z0-9_\-./]+$/.test(key) || key.split("/").some((p) => p === ".." || p === "." || p === "")) {
    throw new Error("bad store key");
  }
  return key;
}

/** What kind of picture these first bytes are, or null. Never trust a header for this. */
export function sniffImage(b: Uint8Array): "image/jpeg" | "image/png" | "image/webp" | null {
  const at = (i: number, ...v: number[]) => v.every((x, n) => b[i + n] === x);
  if (b.length >= 3 && at(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (b.length >= 8 && at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (b.length >= 12 && at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return "image/webp";
  return null;
}

export function memoryStore(): WeddingStore {
  const m = new Map<string, string>();
  const bin = new Map<string, { body: Uint8Array; contentType: string }>();
  return {
    async get(key) {
      return m.get(safe(key)) ?? null;
    },
    async put(key, body) {
      m.set(safe(key), body);
    },
    async putBytes(key, body, contentType) {
      bin.set(safe(key), { body: Uint8Array.from(body), contentType });
    },
    async getBytes(key) {
      const v = bin.get(safe(key));
      return v ? { body: Uint8Array.from(v.body), contentType: v.contentType } : null;
    },
    async del(key) {
      m.delete(safe(key));
      bin.delete(safe(key));
    },
    async list(prefix) {
      return [...Array.from(m.keys()), ...Array.from(bin.keys())].filter((k) => k.startsWith(prefix));
    },
  };
}

/** `root` is the folder that holds `weddings/` (the app uses `.data`). */
export function fileStore(root: string): WeddingStore {
  const file = (key: string) => path.join(root, ...safe(key).split("/"));
  async function walk(dir: string, rel: string, out: string[]) {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (e.isDirectory()) await walk(path.join(dir, e.name), `${rel}${e.name}/`, out);
      else if (!e.name.endsWith(".tmp")) out.push(`${rel}${e.name}`);
    }
  }
  return {
    async get(key) {
      try {
        return await readFile(file(key), "utf8");
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw e;
      }
    },
    async put(key, body) {
      const f = file(key);
      await mkdir(path.dirname(f), { recursive: true });
      const tmp = `${f}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
      await writeFile(tmp, body, "utf8");
      await rename(tmp, f);
    },
    async putBytes(key, body) {
      // the type is read back from the bytes themselves, so no second file is needed
      const f = file(key);
      await mkdir(path.dirname(f), { recursive: true });
      const tmp = `${f}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
      await writeFile(tmp, body);
      await rename(tmp, f);
    },
    async getBytes(key) {
      try {
        const body = new Uint8Array(await readFile(file(key)));
        return { body, contentType: sniffImage(body) ?? "application/octet-stream" };
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw e;
      }
    },
    async del(key) {
      await rm(file(key), { force: true });
    },
    async list(prefix) {
      const out: string[] = [];
      await walk(path.join(root, "weddings"), "weddings/", out);
      return out.filter((k) => k.startsWith(prefix));
    },
  };
}

export function r2Store(): WeddingStore {
  return {
    async get(key) {
      try {
        const out = await s3().send(new GetObjectCommand({ Bucket: bucket(), Key: safe(key) }));
        return (await out.Body?.transformToString("utf-8")) ?? null;
      } catch (e) {
        const err = e as { name?: string; $metadata?: { httpStatusCode?: number } };
        if (err.name === "NoSuchKey" || err.$metadata?.httpStatusCode === 404) return null;
        throw e;
      }
    },
    async put(key, body) {
      await s3().send(
        new PutObjectCommand({ Bucket: bucket(), Key: safe(key), Body: body, ContentType: "application/json" }),
      );
    },
    async putBytes(key, body, contentType) {
      await s3().send(new PutObjectCommand({ Bucket: bucket(), Key: safe(key), Body: body, ContentType: contentType }));
    },
    async getBytes(key) {
      try {
        const out = await s3().send(new GetObjectCommand({ Bucket: bucket(), Key: safe(key) }));
        const body = await out.Body?.transformToByteArray();
        if (!body) return null;
        return { body, contentType: out.ContentType || sniffImage(body) || "application/octet-stream" };
      } catch (e) {
        const err = e as { name?: string; $metadata?: { httpStatusCode?: number } };
        if (err.name === "NoSuchKey" || err.$metadata?.httpStatusCode === 404) return null;
        throw e;
      }
    },
    async del(key) {
      await s3().send(new DeleteObjectCommand({ Bucket: bucket(), Key: safe(key) }));
    },
    async list(prefix) {
      const keys: string[] = [];
      let token: string | undefined;
      do {
        const out = await s3().send(new ListObjectsV2Command({ Bucket: bucket(), Prefix: prefix, ContinuationToken: token }));
        for (const o of out.Contents ?? []) if (o.Key) keys.push(o.Key);
        token = out.IsTruncated ? out.NextContinuationToken : undefined;
      } while (token);
      return keys;
    },
  };
}

/** WEDDING_STORE picks one. Unset: R2 in production with a bucket, files in development, else memory. */
export function storeFromEnv(env: NodeJS.ProcessEnv = process.env): WeddingStore {
  const want = env.WEDDING_STORE;
  const kind =
    want === "r2" || want === "file" || want === "memory"
      ? want
      : env.AWS_BUCKET_NAME && env.NODE_ENV === "production"
        ? "r2"
        : env.NODE_ENV === "development"
          ? "file"
          : "memory";
  if (kind === "r2") return r2Store();
  if (kind === "file") return fileStore(path.resolve(process.cwd(), ".data"));
  return memoryStore();
}
