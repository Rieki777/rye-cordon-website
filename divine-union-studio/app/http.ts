// The small HTTP server every role runs, on Node's own http. Today it serves
// /health; the api's later routes (/drop, /review, /mcp) plug in as routes.
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";
import type { Role } from "../shared/jobs.ts";

export type Route = {
  method: "GET" | "POST" | "PUT" | "DELETE";
  path: string;
  handle(req: IncomingMessage, res: ServerResponse): void | Promise<void>;
};

export type HealthDeps = {
  role: Role;
  /** The version label: package.json's version, plus the git sha on Railway. */
  version: string;
  /** Resolves if the database answers (SELECT 1). */
  pingDb: () => Promise<unknown>;
  /** A database slower than this counts as down. */
  dbTimeoutMs?: number;
};

function json(res: ServerResponse, status: number, body: unknown, head = false): void {
  const text = JSON.stringify(body);
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(head ? undefined : text);
}

/** 200 when the database answers in time, 503 when it doesn't. The error itself never goes out. */
async function health(deps: HealthDeps, req: IncomingMessage, res: ServerResponse): Promise<void> {
  const timeoutMs = deps.dbTimeoutMs ?? 3000;
  const up = await Promise.race([
    deps.pingDb().then(
      () => true,
      () => false,
    ),
    sleep(timeoutMs, false, { ref: false }),
  ]);
  json(res, up ? 200 : 503, { ok: up, role: deps.role, version: deps.version, db: up ? "ok" : "down" }, req.method === "HEAD");
}

/** The server, not yet listening. Routes are matched on method and exact path (no query). */
export function makeHttpServer(deps: HealthDeps, routes: readonly Route[] = []): Server {
  const healthRoute: Route = { method: "GET", path: "/health", handle: (req, res) => health(deps, req, res) };
  const all = [healthRoute, ...routes];
  return createServer((req, res) => {
    const path = (req.url ?? "/").split("?")[0] ?? "/";
    const method = req.method === "HEAD" ? "GET" : req.method;
    const onPath = all.filter((r) => r.path === path);
    const route = onPath.find((r) => r.method === method);
    if (!route) return json(res, onPath.length ? 405 : 404, { ok: false, error: onPath.length ? "method not allowed" : "not found" });
    Promise.resolve(route.handle(req, res)).catch((err: unknown) => {
      console.error(`HTTP ${req.method} ${path} failed:`, err);
      if (!res.headersSent) json(res, 500, { ok: false, error: "internal error" });
      else res.end();
    });
  });
}

/** Listens on port (0 picks a free one, for tests) and resolves with the address. */
export function listen(server: Server, port: number): Promise<AddressInfo | string | null> {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, () => {
      server.off("error", reject);
      resolve(server.address());
    });
  });
}

/** Stops taking connections and drops idle keep-alive ones, so shutdown isn't held up. */
export function closeHttpServer(server: Server): Promise<void> {
  return new Promise((resolve) => {
    server.close(() => resolve());
    server.closeIdleConnections();
  });
}
