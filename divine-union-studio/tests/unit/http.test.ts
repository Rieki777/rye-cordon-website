// WP 0.5: every role's small HTTP server, and its /health.
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { afterEach, expect, test } from "vitest";
import { closeHttpServer, listen, makeHttpServer } from "../../app/http.ts";
import { versionOf } from "../../shared/version.ts";
import { createTestDb } from "../helpers/db.ts";
import { sql } from "drizzle-orm";
import { readFileSync } from "node:fs";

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

test("/health answers 200 with only the status, the role and the sha when the database is reachable", async () => {
  const { db, drop } = await createTestDb();
  try {
    const base = await serve(() => db.execute(sql`SELECT 1`));
    const res = await fetch(`${base}/health`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/application\/json/);
    expect(await res.json()).toEqual({ ok: true, role: "api", sha: "abc123" });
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
  expect(JSON.parse(body)).toEqual({ ok: false, role: "api", sha: "abc123" });
  expect(body).not.toMatch(/hunter2/);
});

test("a slow database check times out as down", async () => {
  server = makeHttpServer({ role: "worker", sha: null, pingDb: () => new Promise(() => {}), dbTimeoutMs: 50 });
  const addr = (await listen(server, 0)) as AddressInfo;
  const res = await fetch(`http://127.0.0.1:${addr.port}/health`);
  expect(res.status).toBe(503);
  expect(await res.json()).toEqual({ ok: false, role: "worker", sha: null });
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
