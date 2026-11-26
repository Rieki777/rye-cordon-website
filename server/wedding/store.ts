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
      // walk only the deepest folder the prefix names, not every wedding
      const parts = prefix.split("/");
      const dirs = parts.slice(0, -1).filter((p) => p && p !== "." && p !== "..");
      if (dirs[0] !== "weddings") return [];
      const out: string[] = [];
      await walk(path.join(root, ...dirs), `${dirs.join("/")}/`, out);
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

export type StoreKind = "r2" | "file" | "memory";

/**
 * Which store to use. WEDDING_STORE decides whenever it is set. Otherwise a
 * configured bucket (AWS_BUCKET_NAME) means R2, unless NODE_ENV is exactly
 * "development" or "test" or the process runs under vitest; development
 * without it uses files; tests use memory. Anything else refuses to start:
 * the memory store forgets every wedding on a restart, so it is only ever used
 * when asked for by name or under tests. (Production once ran with NODE_ENV
 * set to an empty string, and the old rule quietly fell back to memory.)
 */
export function pickStore(env: Record<string, string | undefined> = process.env): StoreKind {
  const want = env.WEDDING_STORE?.trim();
  if (want) {
    if (want === "r2" || want === "file" || want === "memory") return want;
    throw new Error(`WEDDING_STORE must be "r2", "file" or "memory", not "${want.slice(0, 20)}".`);
  }
  const test = !!env.VITEST || env.NODE_ENV === "test";
  const dev = env.NODE_ENV === "development";
  if (env.AWS_BUCKET_NAME?.trim() && !dev && !test) return "r2";
  if (dev) return "file";
  if (test) return "memory";
  throw new Error(
    "No wedding store: set AWS_BUCKET_NAME (and the R2 keys) to keep weddings in the bucket, or WEDDING_STORE=memory to run with nothing kept.",
  );
}

/** The store WEDDING_STORE and the environment pick (see pickStore), with its kind. */
export function storeFromEnv(env: Record<string, string | undefined> = process.env): WeddingStore & { kind: StoreKind } {
  const kind = pickStore(env);
  const store = kind === "r2" ? r2Store() : kind === "file" ? fileStore(path.resolve(process.cwd(), ".data")) : memoryStore();
  return Object.assign(store, { kind });
}

/** One plain line for the log: which store, and what that means. Never a key or a secret. */
export function storeLine(kind: StoreKind): string {
  if (kind === "r2") return "[Wedding] store: r2 (the private bucket named by AWS_BUCKET_NAME)";
  if (kind === "file") return "[Wedding] store: file (.data on this machine)";
  return "[Wedding] store: memory (nothing is kept after a restart)";
}

export const HEALTH_PREFIX = "weddings/_health/";

/**
 * Can this store really be used? Writes a small marker under weddings/_health/,
 * reads it back, deletes it. Resolves to null when all three worked, or to a
 * plain reason when one did not (never the error's own text, which can name
 * the bucket's endpoint).
 */
export async function checkStore(store: WeddingStore, marker = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`): Promise<string | null> {
  const key = `${HEALTH_PREFIX}${marker.replace(/[^A-Za-z0-9_-]/g, "")}.json`;
  const body = JSON.stringify({ at: new Date().toISOString(), marker });
  try {
    await store.put(key, body);
  } catch {
    return "could not write to the store";
  }
  try {
    if ((await store.get(key)) !== body) return "wrote to the store but could not read the same thing back";
  } catch {
    return "could not read from the store";
  }
  try {
    await store.del(key);
  } catch {
    return "could not delete from the store";
  }
  return null;
}

export interface StoreHealth {
  /** true once the store was written, read and deleted from; false when that failed; null while it is still being checked */
  ok: boolean | null;
  store: StoreKind | "given";
  /** a plain reason, never a secret or an endpoint */
  error?: string;
}

/**
 * Check a store now, and again every `retryMs` until it answers, keeping the
 * result in the object it returns (which /health reports). The memory store
 * needs no check. A failure is logged as one clear error line.
 */
export function watchStore(store: WeddingStore, kind: StoreKind, retryMs = 60 * 1000): StoreHealth & { checked: Promise<void> } {
  const health: StoreHealth = { ok: kind === "memory" ? true : null, store: kind };
  const run = async (): Promise<void> => {
    const why = await checkStore(store);
    health.ok = !why;
    if (!why) {
      delete health.error;
      console.log(`[Wedding] the ${kind} store answered: written, read back and deleted under ${HEALTH_PREFIX}`);
      return;
    }
    health.error = why;
    console.error(`[Wedding] the ${kind} store cannot be used: ${why}. Weddings cannot be saved until this is fixed. Trying again in ${Math.round(retryMs / 1000)} seconds.`);
    const t = setTimeout(() => void run(), retryMs);
    t.unref?.();
  };
  return Object.assign(health, { checked: kind === "memory" ? Promise.resolve() : run() });
}
