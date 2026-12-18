// H8: boot retries the database with backoff and tells Rye once after 3
// minutes, through a local Bot API server only; railway.json health-checks
// and drains; an HTTP 500 is reported with the route's pattern only.
import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "vitest";
import { listen, makeHttpServer, closeHttpServer } from "../../app/http.ts";
import { BOOT_ALERT_AFTER_MS, bareAlert, retryUntilUp } from "../../shared/boot.ts";

test("the database is retried with doubling waits; Rye hears once after 3 minutes; it keeps trying until it's up", async () => {
  let clock = 0;
  const waits: number[] = [];
  const alerts: number[] = [];
  let tries = 0;
  const out = await retryUntilUp(
    "db",
    async () => {
      tries++;
      if (tries < 12) throw new Error("connect ECONNREFUSED 10.0.0.5:3306");
      return "up";
    },
    {
      now: () => clock,
      wait: async (ms) => {
        waits.push(ms);
        clock += ms;
      },
      onLongWait: (_err, waited) => void alerts.push(waited),
      log: () => {},
    },
  );
  expect(out).toBe("up");
  expect(waits.slice(0, 6)).toEqual([1000, 2000, 4000, 8000, 16000, 30000]);
  expect(Math.max(...waits)).toBe(30_000);
  expect(alerts).toHaveLength(1);
  expect(alerts[0]).toBeGreaterThanOrEqual(BOOT_ALERT_AFTER_MS);
});

test("an alert that can't be sent doesn't stop the retries", async () => {
  let clock = 0;
  let tries = 0;
  await retryUntilUp(
    "db",
    async () => {
      if (++tries < 15) throw new Error("down");
    },
    {
      now: () => clock,
      wait: async (ms) => void (clock += ms),
      onLongWait: () => {
        throw new Error("Telegram down too");
      },
      log: () => {},
    },
  );
  expect(tries).toBe(15);
});

test("the boot alert goes only to a local Bot API server, never to Telegram's cloud", async () => {
  const calls: string[] = [];
  const fakeFetch = (async (url: string) => {
    calls.push(url);
    return new Response("{}", { status: 200 });
  }) as unknown as typeof fetch;
  expect(await bareAlert({ apiRoot: null, token: "123:abc", chatId: 1, text: "x" }, fakeFetch)).toBe(false);
  expect(calls).toEqual([]);
  expect(await bareAlert({ apiRoot: "http://studio-api.railway.internal:8081/", token: "123:abc", chatId: 1, text: "x" }, fakeFetch)).toBe(true);
  expect(calls).toEqual(["http://studio-api.railway.internal:8081/bot123:abc/sendMessage"]);
  expect(calls.some((u) => u.includes("api.telegram.org"))).toBe(false);
});

test("railway.json: a healthcheck on /health, and a drain window that lets running work finish", () => {
  const cfg = JSON.parse(readFileSync(path.join(import.meta.dirname, "..", "..", "railway.json"), "utf8"));
  expect(cfg.deploy).toMatchObject({ healthcheckPath: "/health", healthcheckTimeout: 300, drainingSeconds: 600, overlapSeconds: 15 });
});

test("an HTTP 500 is reported with the route's pattern, never the real path or its query", async () => {
  const seen: [unknown, string][] = [];
  const server = makeHttpServer(
    { role: "all", sha: null, pingDb: async () => 1 },
    [{ method: "GET", path: "/api/orders/:id", handle: () => Promise.reject(new Error("boom")) }],
    { onError: (err, route) => void seen.push([err, route]) },
  );
  const addr = (await listen(server, 0, "127.0.0.1")) as { port: number };
  try {
    const res = await fetch(`http://127.0.0.1:${addr.port}/api/orders/01SECRETID?token=abc`);
    expect(res.status).toBe(500);
    expect(seen.map(([, r]) => r)).toEqual(["GET /api/orders/:id"]);
    expect((seen[0]![0] as Error).message).toBe("boom");
  } finally {
    await closeHttpServer(server);
  }
});
