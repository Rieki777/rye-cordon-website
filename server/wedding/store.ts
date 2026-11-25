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

export function memoryStore(): WeddingStore {
  const m = new Map<string, string>();
  return {
    async get(key) {
      return m.get(safe(key)) ?? null;
    },
    async put(key, body) {
      m.set(safe(key), body);
    },
    async del(key) {
      m.delete(safe(key));
    },
    async list(prefix) {
      return Array.from(m.keys()).filter((k) => k.startsWith(prefix));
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
