// WP 0.5: every role's small HTTP server, and its /health.
import type { AddressInfo } from "node:net";
import type { IncomingMessage, Server } from "node:http";
import { afterEach, expect, test } from "vitest";
import {
  HttpError,
  MAX_JSON_BYTES,
  closeHttpServer,
  listen,
  makeHttpServer,
  parseCookies,
  readJson,
  securityHeaders,
  sendJson,
  type Route,
  type WebOptions,
} from "../../app/http.ts";
import { versionOf } from "../../shared/version.ts";
import { createTestDb } from "../helpers/db.ts";
import { sql } from "drizzle-orm";
import { readFileSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const PKG: string = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")).version;

let server: Server | null = null;
afterEach(async () => {
  if (server) await closeHttpServer(server);
  server = null;
});

async function serve(pingDb: () => Promise<unknown>, role = "api" as const): Promise<string> {
  server = makeHttpServer({ role, sha: "abc123", pingDb });
  const addr = (await listen(server, 0)) as AddressInfo;
  return `http://127.0.0.1:${addr.port}`;
}

test("/health answers 200 with only the status when the database is reachable; /version has the sha alone", async () => {
  const { db, drop } = await createTestDb();
  try {
    const base = await serve(() => db.execute(sql`SELECT 1`));
    const res = await fetch(`${base}/health`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/application\/json/);
    expect(await res.json()).toEqual({ ok: true });
    // LOW: the deploy watcher reads the sha here: no role, no database.
    expect(await (await fetch(`${base}/version`)).json()).toEqual({ sha: "abc123" });
  } finally {
    await drop();
  }
});

test("/health answers 503 when the database can't be reached, and names no secret", async () => {
  const base = await serve(async () => {
    throw new Error("connect ECONNREFUSED mysql://root:hunter2@10.0.0.1/du");
  });
  const res = await fetch(`${base}/health`);
  expect(res.status).toBe(503);
  const body = await res.text();
  expect(JSON.parse(body)).toEqual({ ok: false });
  expect(body).not.toMatch(/hunter2/);
});

test("a slow database check times out as down", async () => {
  server = makeHttpServer({ role: "worker", sha: null, pingDb: () => new Promise(() => {}), dbTimeoutMs: 50 });
  const addr = (await listen(server, 0)) as AddressInfo;
  const res = await fetch(`http://127.0.0.1:${addr.port}/health`);
  expect(res.status).toBe(503);
  expect(await res.json()).toEqual({ ok: false });
});

test("the database check is cached about 5 seconds, up or down, so probes can't hammer it", async () => {
  let pings = 0;
  let up = true;
  let now = 0;
  server = makeHttpServer({
    role: "api",
    sha: null,
    now: () => now,
    pingDb: async () => {
      pings++;
      if (!up) throw new Error("down");
    },
  });
  const addr = (await listen(server, 0)) as AddressInfo;
  const health = async () => (await fetch(`http://127.0.0.1:${addr.port}/health`)).status;
  expect([await health(), await health(), await health()]).toEqual([200, 200, 200]);
  expect(pings).toBe(1);
  up = false;
  now = 4_000;
  expect(await health()).toBe(200);
  now = 6_000;
  expect(await health()).toBe(503);
  now = 8_000;
  expect(await health()).toBe(503);
  expect(pings).toBe(2);
});

test("anything else is 404, and HEAD /health works for probes", async () => {
  const base = await serve(async () => undefined);
  expect((await fetch(`${base}/nope`)).status).toBe(404);
  expect((await fetch(`${base}/health`, { method: "POST" })).status).toBe(405);
  const head = await fetch(`${base}/health`, { method: "HEAD" });
  expect(head.status).toBe(200);
});

test("later routes plug in without touching /health", async () => {
  server = makeHttpServer({ role: "api", sha: null, pingDb: async () => undefined }, [
    { method: "GET", path: "/drop", handle: (_req, res) => void res.end("drop page") },
  ]);
  const addr = (await listen(server, 0)) as AddressInfo;
  const base = `http://127.0.0.1:${addr.port}`;
  expect(await (await fetch(`${base}/drop`)).text()).toBe("drop page");
  expect((await fetch(`${base}/health`)).status).toBe(200);
});

// M1 1.1: the drop page's server.
async function serveWeb(routes: Route[], web: WebOptions = {}): Promise<string> {
  server = makeHttpServer({ role: "api", sha: null, pingDb: async () => undefined }, routes, web);
  const addr = (await listen(server, 0)) as AddressInfo;
  return `http://127.0.0.1:${addr.port}`;
}

test("routes take :params and prefixes; a known path with the wrong method is 405, anything else 404", async () => {
  const seen: unknown[] = [];
  const base = await serveWeb([
    { method: "GET", path: "/api/orders/:id", handle: (_req, res, c) => void (seen.push(c.params), res.end(`order ${c.params.id}`)) },
    { method: "POST", path: "/api/files/:id/parts", handle: (_req, res, c) => void res.end(`parts of ${c.params.id} ${c.query.get("x")}`) },
    { method: "GET", path: "/files/*", handle: (_req, res, c) => void res.end(`rest ${c.params["*"]}`) },
  ]);
  expect(await (await fetch(`${base}/api/orders/01J%20A`)).text()).toBe("order 01J A");
  expect(await (await fetch(`${base}/api/files/F1/parts?x=2`, { method: "POST" })).text()).toBe("parts of F1 2");
  expect(await (await fetch(`${base}/files/a/b.txt`)).text()).toBe("rest a/b.txt");
  expect((await fetch(`${base}/api/orders/1`, { method: "DELETE" })).status).toBe(405);
  expect((await fetch(`${base}/api/files/F1/parts`)).status).toBe(405);
  expect((await fetch(`${base}/api/orders`)).status).toBe(404);
  expect((await fetch(`${base}/api/orders/1/extra`)).status).toBe(404);
  expect(seen).toEqual([{ id: "01J A" }]);
});

test("the built page: files from web/dist, index.html for the app's paths, 503 before a build", async () => {
  const dist = await mkdtemp(path.join(tmpdir(), "web-dist-"));
  try {
    await mkdir(path.join(dist, "assets"));
    await writeFile(path.join(dist, "index.html"), "<!doctype html><div id=root></div>");
    await writeFile(path.join(dist, "assets", "app-1234.js"), "console.log(1)");
    await writeFile(path.join(outside(dist), "secret.txt"), "nope").catch(() => undefined);
    const base = await serveWeb([], { staticDir: dist, spaRoutes: ["/drop", "/review", "/order"] });
    for (const p of ["/drop", "/drop/", "/review", "/order/14", "/drop?lane=regen-civics"]) {
      const res = await fetch(`${base}${p}`);
      expect(res.status, p).toBe(200);
      expect(res.headers.get("content-type")).toMatch(/text\/html/);
      expect(res.headers.get("cache-control")).toBe("no-cache");
      expect(await res.text()).toContain("id=root");
    }
    const js = await fetch(`${base}/assets/app-1234.js`);
    expect([js.status, js.headers.get("content-type"), js.headers.get("cache-control")]).toEqual([
      200,
      "text/javascript; charset=utf-8",
      "public, max-age=31536000, immutable",
    ]);
    expect((await fetch(`${base}/assets/nope.js`)).status).toBe(404);
    expect((await fetch(`${base}/dropped`)).status).toBe(404);
    expect((await fetch(`${base}/assets/..%2f..%2fsecret.txt`)).status).toBe(404);
    expect((await fetch(`${base}/`)).status).toBe(404);
    const head = await fetch(`${base}/drop`, { method: "HEAD" });
    expect([head.status, await head.text()]).toEqual([200, ""]);
    await rm(path.join(dist, "index.html"));
    expect((await fetch(`${base}/drop`)).status).toBe(503);
  } finally {
    await rm(dist, { recursive: true, force: true });
  }
});

const outside = (dir: string) => path.dirname(dir);

test("every answer carries the security headers; CSP lets media and uploads reach R2's S3 host only", async () => {
  const headers = securityHeaders({ r2Origins: ["https://acct.r2.cloudflarestorage.com", "https://bucket.acct.r2.cloudflarestorage.com"], https: true });
  const base = await serveWeb([{ method: "GET", path: "/x", handle: (_req, res) => void res.end("x") }], { headers });
  for (const p of ["/x", "/health", "/nope"]) {
    const res = await fetch(`${base}${p}`);
    const csp = res.headers.get("content-security-policy") ?? "";
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("connect-src 'self' https://acct.r2.cloudflarestorage.com https://bucket.acct.r2.cloudflarestorage.com");
    expect(csp).toContain("media-src 'self' blob: https://acct.r2.cloudflarestorage.com");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toContain("unsafe");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("referrer-policy")).toBe("no-referrer");
    expect(res.headers.get("strict-transport-security")).toBe("max-age=31536000");
    expect(res.headers.get("permissions-policy")).toContain("microphone=(self)");
  }
  expect(securityHeaders({ r2Origins: [], https: false })["strict-transport-security"]).toBeUndefined();
});

test("JSON bodies: parsed, capped at 1 MB, bad JSON is 400; HttpError answers with its status and code", async () => {
  const base = await serveWeb([
    {
      method: "POST",
      path: "/echo",
      handle: async (req, res) => {
        const body = await readJson(req);
        if (body.fail) throw new HttpError(409, "nope", "not now", { parts: [1] });
        sendJson(res, 200, body);
      },
    },
    { method: "GET", path: "/boom", handle: () => Promise.reject(new Error("secret detail")) },
  ]);
  const post = (body: string) => fetch(`${base}/echo`, { method: "POST", body, headers: { "content-type": "application/json" } });
  expect(await (await post('{"a":1}')).json()).toEqual({ a: 1 });
  expect(await (await post("")).json()).toEqual({});
  expect((await post("{nope")).status).toBe(400);
  expect((await post("[1]")).status).toBe(400);
  const big = await post(JSON.stringify({ a: "x".repeat(MAX_JSON_BYTES) }));
  expect(big.status).toBe(413);
  expect(MAX_JSON_BYTES).toBe(1024 * 1024);
  const refused = await post('{"fail":true}');
  expect([refused.status, await refused.json()]).toEqual([409, { ok: false, error: "not now", code: "nope", parts: [1] }]);
  const boom = await fetch(`${base}/boom`);
  expect(boom.status).toBe(500);
  expect(await boom.text()).not.toContain("secret detail");
});

test("cookies are parsed by name", () => {
  const req = { headers: { cookie: "a=1; studio_session=x.y.z; bad; c=%E2%9C%93" } } as unknown as IncomingMessage;
  expect(parseCookies(req)).toEqual({ a: "1", studio_session: "x.y.z", c: "✓" });
});

test("the version is package.json's, plus the git sha when Railway gives one", () => {
  expect(versionOf({})).toEqual({ version: PKG, sha: null, label: PKG, release: `divine-union-studio@${PKG}` });
  const sha = "0123456789abcdef0123456789abcdef01234567";
  expect(versionOf({ RAILWAY_GIT_COMMIT_SHA: sha })).toEqual({
    version: PKG,
    sha,
    label: `${PKG}+0123456789ab`,
    release: sha,
  });
});

// M1 1.7: pnpm review:dev serves unauthenticated /__r2/* routes, so it listens on loopback only.
test("listen can bind to loopback only, and review:dev does", async () => {
  server = makeHttpServer({ role: "api", sha: "abc123", pingDb: async () => undefined });
  const addr = (await listen(server, 0, "127.0.0.1")) as AddressInfo;
  expect(addr.address).toBe("127.0.0.1");
  const script = readFileSync(new URL("../../scripts/review-dev.ts", import.meta.url), "utf8");
  expect(script).toMatch(/await listen\(server, PORT, "127\.0\.0\.1"\)/);
});
