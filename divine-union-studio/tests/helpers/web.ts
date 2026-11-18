// The Studio's web routes on a test server, and Rye's browser signed in to
// them through the one-time link the bot sends (M1 1.1's /enter).
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { closeHttpServer, listen, makeHttpServer } from "../../app/http.ts";
import { CSRF_HEADER } from "../../app/web/auth.ts";
import { webRoutes } from "../../app/web/routes.ts";
import type { TestApp } from "./app.ts";
import { command } from "./events.ts";

export type Browser = (path: string, init?: { method?: string; body?: unknown; csrf?: boolean; cookies?: boolean }) => Promise<Response>;

export async function startWeb(t: TestApp): Promise<{ base: string; stop: () => Promise<void> }> {
  const web = webRoutes(t.app.ctx.deps, { staticDir: null });
  if (!web) throw new Error("the web routes should be on: the test config has a secret");
  const server: Server = makeHttpServer({ role: "all", sha: null, pingDb: async () => undefined }, web.routes, web.web);
  const base = `http://127.0.0.1:${((await listen(server, 0)) as AddressInfo).port}`;
  return { base, stop: () => closeHttpServer(server) };
}

/** Signs in with /review's link. The browser sends the cookies and the CSRF header unless told not to. */
export async function signIn(t: TestApp, base: string, args = ""): Promise<Browser> {
  await t.app.handle(command("review", args));
  const link = /https:\/\/studio\.test\/enter\?t=\S+/.exec(t.messenger.texts().at(-1) ?? "")?.[0];
  if (!link) throw new Error("no review link was sent");
  const res = await fetch(link.replace("https://studio.test", base), { redirect: "manual" });
  if (res.status !== 303) throw new Error(`/enter answered ${res.status}`);
  const jar = res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  const csrf = decodeURIComponent(/studio_csrf=([^;]+)/.exec(jar)?.[1] ?? "");
  return (path, init = {}) =>
    fetch(`${base}${path}`, {
      method: init.method ?? (init.body !== undefined ? "POST" : "GET"),
      headers: {
        ...(init.cookies === false ? {} : { cookie: jar }),
        ...(init.csrf === false ? {} : { [CSRF_HEADER]: csrf }),
        "content-type": "application/json",
      },
      ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
    });
}
