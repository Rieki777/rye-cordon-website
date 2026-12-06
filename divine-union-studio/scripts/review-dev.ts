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
import { eq } from "drizzle-orm";
import { createDB } from "mysql-memory-server";
import { ulid } from "ulid";
import { putJson } from "../shared/blob.ts";
import { orderPlans, orders, pieces } from "../shared/db/schema.ts";
import { openGate } from "../shared/gates.ts";
import { orderJsonKey, planKey } from "../shared/order-contract.ts";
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
  sendPhoto: (_f, o) => say(o.caption),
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
// A piece whose edit failed Check (no render: Redo or Kill only), and one that stopped on an error (Retry or Kill).
const [, noRender, stopped] = (await db.select().from(pieces).where(eq(pieces.orderId, orderId))).map((p) => p.id);
review.set(noRender!, {
  ...review.get(noRender!)!,
  master: null,
  hooks: [],
  notices: ["This edit failed Check, so it wasn't rendered: C06 h1/full: \"Seeds in\" is on screen 0.94 s; it needs 1.20 s"],
});
await db.update(pieces).set({ status: "failed", failedStage: "render", lastError: "The master failed to render: ffmpeg exited 1" }).where(eq(pieces.id, stopped!));

// An order whose plan waits at G0, for the order sheet (/order/<seq>).
const planOrderId = ulid();
await db.insert(orders).values({ id: planOrderId, lane: "divine-union", status: "plan_review", planVersion: 1, toggles: { shorts: true, longform: true, rush: false }, briefText: "fixture plan", createdBy: "rye", submittedAt: new Date() });
const src = "01J8X00000000000000000SRC1";
const piece = (n: number, over: Record<string, unknown>) => ({
  piece_id: `${planOrderId}-p0${n}`,
  n,
  lane: "divine-union",
  series: null,
  format: "short",
  intent: "The aura tax, explained",
  count: 1,
  platforms: ["youtube_short", "tiktok", "instagram_reel"],
  length_sec: { min: 30, max: 45 },
  sources: [{ source_id: src, hint_lines: [] }],
  adds: { graphics: true, broll: false, voiceover: null, music: false, ai_shots: false },
  hook_variants: 2,
  post_window: null,
  est_usd: 0.4,
  status: "planned",
  deferred: [],
  tier_a_only: false,
  check: { turn: "the price drops", payoff: "per aura", moment: "the long stare", motif: "the receipt" },
  fills: [],
  protect: [],
  ...over,
});
const plan = {
  version: 1,
  made_by: "planner",
  mode: "pieces",
  shoot_list: [],
  notes: [],
  pieces: [
    piece(1, { format: "longform", intent: "The whole session", platforms: ["youtube_long"], length_sec: { min: 480, max: 720 }, hook_variants: 1, deferred: ["narration in your voice (M2, voiceover)"] }),
    piece(2, { count: 6, intent: "Aura tax shorts", tier_a_only: true, fills: [{ anchor: null, kind: "cutaway", show: "a receipt printing", why: "the price lands", sources: ["graphic"], est_usd: 0.04 }] }),
  ],
  questions: [{ question: "Should the long one open on the receipt or the stare?", options: ["On the receipt", "On the stare"] }],
  deferred: [],
  est_usd_total: 4.2,
  est_ready_minutes: 40,
};
await putJson(r2, planKey(planOrderId, 1), plan);
await putJson(r2, orderJsonKey(planOrderId), { sources: [{ source_id: src, n: 1 }] });
await db.insert(orderPlans).values({ orderId: planOrderId, version: 1, r2Key: planKey(planOrderId, 1), madeBy: "planner", estUsd: 4.2 });
await openGate(db, { laneId: "divine-union", kind: "order_plan", subjectRef: planOrderId });
const [{ seq: planSeq }] = await db.select({ seq: orders.seq }).from(orders).where(eq(orders.id, planOrderId)) as [{ seq: number }];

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
console.log(`Once signed in, the order sheet is ${BASE}/order/${planSeq} and the drop page ${BASE}/drop.`);
console.log("Ctrl+C stops it; the database is thrown away. Voice notes upload but aren't transcribed here.");
// No worker runs here: the order card is redrawn every few seconds instead of by review_ping.
setInterval(() => void sendOrderCard({ db, messenger, review, config }, orderId).catch(console.error), 3000).unref();

process.once("SIGINT", async () => {
  server.close();
  await mysql.stop();
  process.exit(0);
});
