// pnpm review:dev: the review room on this machine, with no keys, no R2, no
// Telegram and no domain. A throwaway MySQL, an order of fixture pieces
// (tests/helpers/review.ts) whose proxies are made here with ffmpeg (CFR,
// a keyframe a second), an in-memory "R2" served from this same server,
// and Telegram printed to the console. It prints a one-time link to the
// order's room. Build the page first (pnpm web:build).
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Readable } from "node:stream";
import { createDB } from "mysql-memory-server";
import { listen, makeHttpServer, type Route } from "../app/http.ts";
import { createLoginLink } from "../app/web/auth.ts";
import { webRoutes } from "../app/web/routes.ts";
import type { BlobStore } from "../shared/blob.ts";
import { makeDb, migrateDb } from "../shared/db/client.ts";
import type { Messenger } from "../shared/messenger.ts";
import type { MultipartStore, Part } from "../shared/multipart.ts";
import { FixtureReviewSource } from "../shared/review-source.ts";
import { sendOrderCard } from "../stations/05-review/order-card.ts";
import { seedReviewOrder } from "../tests/helpers/review.ts";

const PORT = Number(process.argv[2] ?? process.env.PORT ?? 3000);
const BASE = `http://127.0.0.1:${PORT}`;
const SECRET = "review-dev-only-secret-not-for-anything-real";

/** Two 45-second 360x640 proxies at 30 fps, CFR, a keyframe each second, and a poster. */
function makeMedia(): { a: Buffer; b: Buffer; poster: Buffer } {
  const dir = mkdtempSync(path.join(tmpdir(), "review-dev-"));
  const enc = ["-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p", "-r", "30", "-g", "30", "-keyint_min", "30", "-sc_threshold", "0", "-movflags", "+faststart"];
  const audio = ["-f", "lavfi", "-i", "sine=frequency=440:duration=45", "-c:a", "aac", "-b:a", "64k"];
  const a = path.join(dir, "a.mp4");
  const b = path.join(dir, "b.mp4");
  const poster = path.join(dir, "poster.jpg");
  execFileSync("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", "testsrc2=size=360x640:rate=30:duration=45", ...audio, ...enc, "-shortest", a]);
  execFileSync("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", "testsrc2=size=360x640:rate=30:duration=45,hue=h=140", ...audio, ...enc, "-shortest", b]);
  execFileSync("ffmpeg", ["-y", "-v", "error", "-i", a, "-frames:v", "1", poster]);
  return { a: readFileSync(a), b: readFileSync(b), poster: readFileSync(poster) };
}

/** R2 in memory. Every proxy key gets one of the two clips; posters the poster. */
class LocalR2 implements BlobStore, MultipartStore {
  readonly objects = new Map<string, Buffer>();
  private readonly media: ReturnType<typeof makeMedia>;
  constructor(media: ReturnType<typeof makeMedia>) {
    this.media = media;
  }
  bytesOf(key: string): Buffer | null {
    const own = this.objects.get(key);
    if (own) return own;
    if (key.endsWith("/poster.jpg")) return this.media.poster;
    if (key.endsWith("/proxy.mp4")) return /h2|after|yt/.test(key) ? this.media.b : this.media.a;
    return null;
  }
  async put(key: string, body: Buffer | string): Promise<void> {
    this.objects.set(key, Buffer.from(body));
  }
  async putStream(key: string, body: Readable): Promise<void> {
    const chunks: Buffer[] = [];
    for await (const c of body) chunks.push(Buffer.from(c as Buffer));
    this.objects.set(key, Buffer.concat(chunks));
  }
  async get(key: string): Promise<Buffer> {
    const b = this.bytesOf(key);
    if (!b) throw new Error(`no object ${key}`);
    return b;
  }
  async download(): Promise<number> {
    throw new Error("not in review:dev");
  }
  async presignGet(key: string): Promise<string> {
    return `${BASE}/__r2/${key}`;
  }
  async head(key: string): Promise<{ bytes: number } | null> {
    const b = this.bytesOf(key);
    return b ? { bytes: b.length } : null;
  }
  async delete(key: string): Promise<void> {
    this.objects.delete(key);
  }
  async create(): Promise<{ uploadId: string }> {
    throw new Error("not in review:dev");
  }
  async signPart(): Promise<string> {
    throw new Error("not in review:dev");
  }
  async listParts(): Promise<Part[]> {
    return [];
  }
  async complete(): Promise<void> {}
  async abort(): Promise<void> {}
  async signPut(key: string): Promise<string> {
    return `${BASE}/__r2/${key}`;
  }
}

const say = (text: string) => {
  console.log(`\n[telegram] ${text}\n`);
  return Promise.resolve(Date.now() % 1_000_000);
};
const messenger: Messenger = {
  send: (t, o) => say(`${t}${o?.buttons ? `\n  ${o.buttons.flat().map((b) => `[${b.text}${b.url ? ` ${b.url}` : ""}]`).join(" ")}` : ""}`),
  sendVideo: (_f, o) => say(o.caption),
  sendDocument: (_f, o) => say(o?.caption ?? "(a file)"),
  maxUploadBytes: 50_000_000,
  sendTo: async (_c, t) => void (await say(t)),
  answerButton: async () => undefined,
  edit: async (_id, t) => void (await say(`(card edited) ${t}`)),
};

console.log("Making the fixture proxies with ffmpeg...");
const r2 = new LocalR2(makeMedia());
const mysql = await createDB({ logLevel: "ERROR" });
const { db } = makeDb(`mysql://${mysql.username}@127.0.0.1:${mysql.port}/${mysql.dbName}`);
await migrateDb(db);
const review = new FixtureReviewSource();
const { orderId } = await seedReviewOrder(db, review, [
  { title: "The rain hook" },
  { title: "Seeds in, hands dirty", critic: "passed" },
  { title: "Too loud", qc: "flagged" },
  { title: "The long walk", format: "longform" },
  { title: "Health claim test", kayfabe: ["health claim: cures colds"], lane: "divine-union" },
]);
const config = {
  studio: { publicUrl: BASE, sessionSecret: SECRET },
  r2: { accountId: "dev", accessKeyId: "", secretAccessKey: "", bucket: "dev", endpoint: BASE },
  defaultLane: "divine-union" as const,
};
await sendOrderCard({ db, messenger, review, config }, orderId);
const web = webRoutes({ db, blobs: r2, multipart: r2, messenger, review, config });
if (!web) throw new Error("unreachable: the secret is set");

const r2Get: Route = {
  method: "GET",
  path: "/__r2/*",
  handle: async (req, res, ctx) => {
    const key = ctx.params["*"] ?? "";
    const body = r2.bytesOf(key);
    if (!body) {
      res.writeHead(404);
      return void res.end();
    }
    const type = key.endsWith(".mp4") ? "video/mp4" : key.endsWith(".jpg") ? "image/jpeg" : "application/octet-stream";
    const range = /bytes=(\d*)-(\d*)/.exec(req.headers.range ?? "");
    if (range) {
      const start = range[1] ? Number(range[1]) : 0;
      const end = range[2] ? Math.min(Number(range[2]), body.length - 1) : body.length - 1;
      res.writeHead(206, { "content-type": type, "accept-ranges": "bytes", "content-range": `bytes ${start}-${end}/${body.length}`, "content-length": end - start + 1 });
      return void res.end(body.subarray(start, end + 1));
    }
    res.writeHead(200, { "content-type": type, "accept-ranges": "bytes", "content-length": body.length });
    res.end(body);
  },
};
const r2Put: Route = {
  method: "PUT",
  path: "/__r2/*",
  handle: async (req, res, ctx) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(Buffer.from(c as Buffer));
    await r2.put(ctx.params["*"] ?? "", Buffer.concat(chunks));
    res.writeHead(200, { etag: '"dev"' });
    res.end();
  },
};
const server = makeHttpServer({ role: "api", sha: "dev", pingDb: async () => undefined }, [...web.routes, r2Get, r2Put], web.web);
// Loopback only: /__r2/* has no session check, so nothing off this machine may reach it.
await listen(server, PORT, "127.0.0.1");
console.log(`review:dev on ${BASE}. Open this link (works once, for 10 minutes):\n\n  ${await createLoginLink({ db, secret: SECRET, publicUrl: BASE }, `/review/${orderId}`)}\n`);
console.log("Ctrl+C stops it; the database is thrown away. Voice notes upload but aren't transcribed here.");
// No worker runs here: the order card is redrawn every few seconds instead of by review_ping.
setInterval(() => void sendOrderCard({ db, messenger, review, config }, orderId).catch(console.error), 3000).unref();

process.once("SIGINT", async () => {
  server.close();
  await mysql.stop();
  process.exit(0);
});
