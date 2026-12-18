// pnpm drop:dev: the drop page end to end on this machine, with no keys, no
// R2, no Telegram and no domain. A throwaway MySQL, an in-memory "R2" that
// takes the browser's presigned PUTs on this same server, and Telegram
// printed to the console. It prints a one-time link; open it in a browser.
// Build the page first (pnpm web:build). For the real thing, run the app
// (pnpm dev) with STUDIO_SESSION_SECRET set and use /drop in the dev bot.
import { createHash } from "node:crypto";
import type { Readable } from "node:stream";
import { createDB } from "mysql-memory-server";
import { listen, makeHttpServer, type Route } from "../app/http.ts";
import { createLoginLink } from "../app/web/auth.ts";
import { webRoutes } from "../app/web/routes.ts";
import type { BlobStore } from "../shared/blob.ts";
import { makeDb, migrateDb } from "../shared/db/client.ts";
import type { Messenger } from "../shared/messenger.ts";
import { NoSuchUpload, type MultipartStore, type Part } from "../shared/multipart.ts";
import { sweepOrders } from "../shared/orders.ts";

const PORT = Number(process.env.PORT ?? 3000);
const BASE = `http://localhost:${PORT}`;
const SECRET = "drop-dev-only-secret-not-for-anything-real";

/** R2 in memory, signing URLs that point back at this server's /__r2/ route. */
class LocalR2 implements BlobStore, MultipartStore {
  readonly objects = new Map<string, Buffer>();
  private readonly open = new Map<string, { key: string; parts: Map<number, { etag: string; body: Buffer }> }>();
  private next = 1;

  async put(key: string, body: Buffer | string): Promise<void> {
    this.objects.set(key, Buffer.from(body));
  }
  async putStream(key: string, body: Readable): Promise<void> {
    const chunks: Buffer[] = [];
    for await (const c of body) chunks.push(Buffer.from(c as Buffer));
    this.objects.set(key, Buffer.concat(chunks));
  }
  async get(key: string): Promise<Buffer> {
    const b = this.objects.get(key);
    if (!b) throw new Error(`no object ${key}`);
    return b;
  }
  async download(): Promise<number> {
    throw new Error("not in drop:dev");
  }
  async presignGet(key: string): Promise<string> {
    return `${BASE}/__r2/${key}`;
  }
  async head(key: string): Promise<{ bytes: number } | null> {
    const b = this.objects.get(key);
    return b ? { bytes: b.length } : null;
  }
  async delete(key: string): Promise<void> {
    this.objects.delete(key);
  }
  async create(key: string): Promise<{ uploadId: string }> {
    const uploadId = `dev-${this.next++}`;
    this.open.set(uploadId, { key, parts: new Map() });
    return { uploadId };
  }
  private upload(key: string, uploadId: string) {
    const up = this.open.get(uploadId);
    if (!up || up.key !== key) throw new NoSuchUpload(key);
    return up;
  }
  async signPart(key: string, uploadId: string, n: number): Promise<string> {
    this.upload(key, uploadId);
    return `${BASE}/__r2/${key}?uploadId=${uploadId}&partNumber=${n}`;
  }
  async listParts(key: string, uploadId: string): Promise<Part[]> {
    return [...this.upload(key, uploadId).parts].sort((a, b) => a[0] - b[0]).map(([n, p]) => ({ n, etag: p.etag, size: p.body.length }));
  }
  async complete(key: string, uploadId: string, parts: readonly Pick<Part, "n" | "etag">[]): Promise<void> {
    const up = this.upload(key, uploadId);
    this.objects.set(key, Buffer.concat([...parts].sort((a, b) => a.n - b.n).map((p) => up.parts.get(p.n)!.body)));
    this.open.delete(uploadId);
  }
  async abort(key: string, uploadId: string): Promise<void> {
    this.upload(key, uploadId);
    this.open.delete(uploadId);
  }
  async signPut(key: string): Promise<string> {
    return `${BASE}/__r2/${key}`;
  }
  /** The browser's PUT. */
  take(key: string, query: URLSearchParams, body: Buffer): string {
    const etag = createHash("md5").update(body).digest("hex");
    const uploadId = query.get("uploadId");
    if (uploadId) this.upload(key, uploadId).parts.set(Number(query.get("partNumber")), { etag, body });
    else this.objects.set(key, body);
    return etag;
  }
}

const say = (text: string) => {
  console.log(`\n[telegram] ${text}\n`);
  return Promise.resolve(Date.now() % 1_000_000);
};
const messenger: Messenger = {
  send: say,
  sendVideo: (_f, o) => say(o.caption),
  sendDocument: (_f, o) => say(o?.caption ?? "(a file)"),
  sendPhoto: (_f, o) => say(o.caption),
  maxUploadBytes: 50_000_000,
  sendTo: async (_c, t) => void (await say(t)),
  answerButton: async () => undefined,
  edit: async (_id, text) => void (await say(`(edited) ${text}`)),
};

const mysql = await createDB({ logLevel: "ERROR" });
const { db } = makeDb(`mysql://${mysql.username}@127.0.0.1:${mysql.port}/${mysql.dbName}`);
await migrateDb(db);
const r2 = new LocalR2();
const web = webRoutes({
  db,
  blobs: r2,
  multipart: r2,
  messenger,
  config: {
    studio: { publicUrl: BASE, sessionSecret: SECRET },
    r2: { accountId: "dev", accessKeyId: "", secretAccessKey: "", bucket: "dev", endpoint: BASE },
    defaultLane: "divine-union",
  },
});
if (!web) throw new Error("unreachable: the secret is set");

const r2Route: Route = {
  method: "PUT",
  path: "/__r2/*",
  handle: async (req, res, ctx) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(Buffer.from(c as Buffer));
    const body = Buffer.concat(chunks);
    const etag = r2.take(ctx.params["*"] ?? "", ctx.query, body);
    res.writeHead(200, { etag: `"${etag}"` });
    res.end();
  },
};
const server = makeHttpServer({ role: "api", sha: "dev", pingDb: async () => undefined }, [...web.routes, r2Route], web.web);
await listen(server, PORT);
console.log(`drop:dev on ${BASE}. Open this link (works once, for 10 minutes):\n\n  ${await createLoginLink({ db, secret: SECRET, publicUrl: BASE }, "/drop")}\n`);
console.log("Ctrl+C stops it; the database is thrown away.");
setInterval(() => void sweepOrders({ db, blobs: r2, multipart: r2, messenger }).catch(console.error), 60_000).unref();

process.once("SIGINT", async () => {
  server.close();
  await mysql.stop();
  process.exit(0);
});
