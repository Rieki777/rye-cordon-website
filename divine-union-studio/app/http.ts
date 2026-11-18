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
  /** The git commit Railway built (RAILWAY_GIT_COMMIT_SHA), or null. */
  sha: string | null;
  /** Resolves if the database answers (SELECT 1). */
  pingDb: () => Promise<unknown>;
  /** A database slower than this counts as down. */
  dbTimeoutMs?: number;
  /** How long one database check answers every probe. */
  cacheMs?: number;
  now?: () => number;
};

/** The database check, run at most once per cacheMs however often /health is asked. */
function dbCheck(deps: HealthDeps): () => Promise<boolean> {
  const { cacheMs = 5000, dbTimeoutMs = 3000, now = Date.now } = deps;
  let last: { up: boolean; at: number } | null = null;
  let running: Promise<boolean> | null = null;
  return () => {
    if (last && now() - last.at < cacheMs) return Promise.resolve(last.up);
    running ??= Promise.race([
      deps.pingDb().then(
        () => true,
        () => false,
      ),
      sleep(dbTimeoutMs, false, { ref: false }),
    ]).then((up) => {
      last = { up, at: now() };
      running = null;
      return up;
    });
    return running;
  };
}

function json(res: ServerResponse, status: number, body: unknown, head = false): void {
  const text = JSON.stringify(body);
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(head ? undefined : text);
}

/**
 * 200 when the database answers in time, 503 when it doesn't. Only the
 * status, the role and the sha go out: never the error, never the setup.
 */
async function health(deps: HealthDeps, dbUp: () => Promise<boolean>, req: IncomingMessage, res: ServerResponse): Promise<void> {
  const up = await dbUp();
  json(res, up ? 200 : 503, { ok: up, role: deps.role, sha: deps.sha }, req.method === "HEAD");
}

/** The server, not yet listening. Routes are matched on method and exact path (no query). */
export function makeHttpServer(deps: HealthDeps, routes: readonly Route[] = []): Server {
  const dbUp = dbCheck(deps);
  const healthRoute: Route = { method: "GET", path: "/health", handle: (req, res) => health(deps, dbUp, req, res) };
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
