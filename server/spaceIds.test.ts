/*
 * A made-up /space/d/<id> or /space/s/<id> used to answer 200 with an indexable card (a title, a
 * canonical of its own) for a design that is not there. The page's head now asks the store: an id
 * nothing stands behind is a 404 with no canonical, and a real one is untouched.
 */

import express from "express";
import fs from "fs";
import os from "os";
import path from "path";
import type { AddressInfo } from "net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isApiPath, isKnownSharedPage, sharedGate, type SharedLookups } from "./_core/http";
import { serveStatic } from "./_core/vite";
import { registerWeddingRoutes, type WeddingHandle } from "./wedding/index";
import { designKey, restingKey } from "./wedding/commons";
import { memoryStore } from "./wedding/store";

const REAL = "AbCdEfGhIjKl"; // twelve characters, as the public ids are
const MADE_UP = "ZzZzZzZzZzZz";

describe("isKnownSharedPage", () => {
  const asked: string[] = [];
  const known: SharedLookups = {
    design: async (id) => (asked.push(`d:${id}`), id === REAL),
    settlement: async (pid) => (asked.push(`s:${pid}`), pid === REAL),
  };

  it("says no only for a design or settlement address nothing stands behind", async () => {
    expect(await isKnownSharedPage(`/space/d/${REAL}`, known)).toBe(true);
    expect(await isKnownSharedPage(`/space/d/${MADE_UP}`, known)).toBe(false);
    expect(await isKnownSharedPage(`/space/s/${REAL}`, known)).toBe(true);
    expect(await isKnownSharedPage(`/space/s/${MADE_UP}`, known)).toBe(false);
    expect(await isKnownSharedPage(`/space/d/${MADE_UP}/`, known)).toBe(false); // a trailing slash is the same address
  });

  it("asks about nothing else: every other page is as it was", async () => {
    asked.length = 0;
    for (const p of ["/", "/space", "/space/library", "/space/s", "/space/settlement/new", "/blog/x", "/w/abc", `/space/d/short`]) {
      expect(await isKnownSharedPage(p, known), p).toBe(true);
    }
    expect(asked).toEqual([]);
  });

  it("with no lookup, or when the store cannot be asked, keeps the page (a real design never loses its card to a hiccup)", async () => {
    expect(await isKnownSharedPage(`/space/d/${MADE_UP}`, undefined)).toBe(true);
    const broken: SharedLookups = { design: async () => { throw new Error("store down"); }, settlement: async () => { throw new Error("store down"); } };
    expect(await isKnownSharedPage(`/space/d/${MADE_UP}`, broken)).toBe(true);
    expect(await isKnownSharedPage(`/space/s/${MADE_UP}`, broken)).toBe(true);
  });
});

describe("the page head for a shared design and a listed settlement, over HTTP", () => {
  const store = memoryStore();
  let handle: WeddingHandle;
  let server: ReturnType<ReturnType<typeof express>["listen"]>;
  let base = "";
  let dist = "";

  beforeAll(async () => {
    // a built page to serve: the real template
    dist = fs.mkdtempSync(path.join(os.tmpdir(), "spaceids-"));
    fs.writeFileSync(path.join(dist, "index.html"), fs.readFileSync(path.resolve(import.meta.dirname, "../client/index.html"), "utf-8"));
    const app = express();
    handle = registerWeddingRoutes(app, { store, now: () => Date.parse("2026-12-06T10:00:00.000Z"), mailer: async () => true });
    // a real endpoint of the site, claimed before the page fallback as the real ones are
    app.get("/api/reel", (_req, res) => void res.set("Cache-Control", "public, max-age=300").json({ items: [] }));
    serveStatic(app, { known: handle.shared, distDir: dist });
    server = app.listen(0);
    await new Promise((r) => server.once("listening", r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    // one design that is really shared (a stored public copy), one switched off
    await store.put(designKey(REAL), JSON.stringify({ id: REAL, kind: "land", title: "Hill Farm" }));
    await store.put(designKey("OffOffOffOff"), JSON.stringify({ id: "OffOffOffOff" }));
    await store.put(restingKey("OffOffOffOff"), JSON.stringify({ at: "2026-12-06T00:00:00.000Z" }));
  });
  afterAll(() => {
    server.close();
    fs.rmSync(dist, { recursive: true, force: true });
  });

  const head = async (p: string) => {
    const res = await fetch(base + p);
    const html = await res.text();
    return { status: res.status, canonical: /<link rel="canonical" href="([^"]*)"/.exec(html)?.[1] ?? null, noindex: /<meta name="robots" content="noindex/.test(html), title: /<title>([^<]*)<\/title>/.exec(html)?.[1] };
  };

  it("a design that is shared keeps its 200, its card and its canonical", async () => {
    expect(await handle.shared.design(REAL)).toBe(true);
    const h = await head(`/space/d/${REAL}`);
    expect(h.status).toBe(200);
    expect(h.canonical).toBe(`https://multiplayer.earth/space/d/${REAL}`);
    expect(h.noindex).toBe(false);
  });

  it("a made-up design id is a 404 with noindex and no canonical", async () => {
    expect(await handle.shared.design(MADE_UP)).toBe(false);
    const h = await head(`/space/d/${MADE_UP}`);
    expect(h.status).toBe(404);
    expect(h.canonical).toBeNull();
    expect(h.noindex).toBe(true);
  });

  it("a design switched off (resting) is no longer a card either", async () => {
    expect(await handle.shared.design("OffOffOffOff")).toBe(false);
    expect((await head("/space/d/OffOffOffOff")).status).toBe(404);
  });

  it("a made-up settlement id is a 404 with noindex and no canonical", async () => {
    expect(await handle.shared.settlement(MADE_UP)).toBe(false);
    const h = await head(`/space/s/${MADE_UP}`);
    expect(h.status).toBe(404);
    expect(h.canonical).toBeNull();
    expect(h.noindex).toBe(true);
  });

  it("an id that is the wrong shape is no design, and asking never throws", async () => {
    expect(await handle.shared.design("short")).toBe(false);
    expect(await handle.shared.design("../../etc/passwd")).toBe(false);
    expect(await handle.shared.settlement("short")).toBe(false);
  });

  it("the other pages are as they were", async () => {
    expect((await head("/space")).status).toBe(200);
    expect((await head("/space/library")).status).toBe(200);
    expect((await head("/space/s")).status).toBe(200); // the private settlement page, no id
    expect((await head("/no-such-page")).status).toBe(404);
  });

  it("an /api address nobody claimed is a JSON 404, not the page, for GET and HEAD alike", async () => {
    for (const p of ["/api/nope", "/api/", "/api", "/api/reel/zzz", "/api/w/nope", "/api/space/nope", "/api/nope?x=1"]) {
      for (const method of ["GET", "HEAD"]) {
        const res = await fetch(base + p, { method });
        expect(res.status, `${method} ${p}`).toBe(404);
        expect(res.headers.get("content-type"), `${method} ${p}`).toMatch(/application\/json/);
        expect(res.headers.get("cache-control"), `${method} ${p}`).toBe("no-store");
        if (method === "GET") expect(await res.json(), p).toEqual({ error: "not-found" });
      }
    }
    // a method with a body too
    const post = await fetch(base + "/api/nope", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    expect(post.status).toBe(404);
    expect(await post.json()).toEqual({ error: "not-found" });
  });

  it("a real endpoint is untouched, and so is every page", async () => {
    const real = await fetch(base + "/api/reel");
    expect(real.status).toBe(200);
    expect(real.headers.get("cache-control")).toBe("public, max-age=300");
    expect(await real.json()).toEqual({ items: [] });
    expect((await fetch(base + "/")).status).toBe(200);
    // only /api and /api/... are API addresses: a page that merely begins with the letters is a page
    expect((await head("/apiary")).status).toBe(404); // not a route, so the not-found PAGE, with its head
    expect((await head("/apiary")).title).toMatch(/not found/i);
  });
});

describe("isApiPath", () => {
  it("is /api and what is under it, and nothing else", () => {
    for (const p of ["/api", "/api/", "/api/reel", "/api/w/x/y"]) expect(isApiPath(p), p).toBe(true);
    for (const p of ["/API/nope", "/Api/x", "/API"]) expect(isApiPath(p), p).toBe(true); // Express ignores case, so /API/reel reaches the real endpoint
    for (const p of ["/", "/apiary", "/api-docs", "/blog/api", "/space/api"]) expect(isApiPath(p), p).toBe(false);
  });
});

describe("sharedGate: what the page's head may cost the store", () => {
  const ID = (n: number) => String(n).padStart(12, "0");
  const counting = (answer: (id: string) => boolean | Promise<boolean> = () => false) => {
    const calls: string[] = [];
    const known: SharedLookups = {
      design: async (id) => (calls.push("d:" + id), answer(id)),
      settlement: async (pid) => (calls.push("s:" + pid), answer(pid)),
    };
    return { known, calls };
  };

  it("keeps the page when the store does not answer in time, and does not remember that", async () => {
    const calls: string[] = [];
    const never: SharedLookups = { design: () => (calls.push("d"), new Promise<boolean>(() => {})), settlement: () => (calls.push("s"), new Promise<boolean>(() => {})) };
    const gate = sharedGate(never, { timeoutMs: 40 });
    const t = Date.now();
    expect(await gate(`/space/d/${ID(1)}`)).toBe(true);
    expect(await gate(`/space/s/${ID(2)}`)).toBe(true);
    expect(Date.now() - t).toBeLessThan(1000);
    expect(await gate(`/space/d/${ID(1)}`)).toBe(true); // asked again: a slow answer was not kept
    expect(calls).toEqual(["d", "s", "d"]);
  });

  it("remembers an answer per id (a yes for a minute, a no for less), and shares one lookup between simultaneous requests", async () => {
    let clock = 0;
    const { known, calls } = counting((id) => id === ID(1));
    const gate = sharedGate(known, { now: () => clock, yesTtlMs: 60_000, noTtlMs: 15_000 });
    await Promise.all([1, 2, 3, 4, 5].map(() => gate(`/space/d/${ID(1)}`)));
    expect(calls).toEqual(["d:" + ID(1)]);
    expect(await gate(`/space/d/${ID(1)}/`)).toBe(true); // the trailing slash is the same address
    expect(await gate(`/space/d/${ID(2)}`)).toBe(false);
    expect(await gate(`/space/d/${ID(2)}`)).toBe(false);
    expect(calls.length).toBe(2);
    clock = 16_000; // the no has lapsed, the yes has not
    expect(await gate(`/space/d/${ID(2)}`)).toBe(false);
    expect(await gate(`/space/d/${ID(1)}`)).toBe(true);
    expect(calls.length).toBe(3);
    clock = 61_000;
    await gate(`/space/d/${ID(1)}`);
    expect(calls.length).toBe(4);
  });

  it("holds the store to a budget: a flood of made-up ids reads it a bounded number of times, and every page past the budget is kept", async () => {
    let clock = 0;
    const { known, calls } = counting(() => false);
    const gate = sharedGate(known, { now: () => clock, budget: 5, windowMs: 10_000 });
    const answers: boolean[] = [];
    for (let i = 0; i < 300; i++) answers.push(await gate(`/space/s/${ID(i)}`));
    expect(calls.length).toBe(5);
    expect(answers.slice(0, 5).every((a) => a === false)).toBe(true);
    expect(answers.slice(5).every((a) => a === true)).toBe(true); // over budget: the page is kept, never refused
    clock = 10_001; // a new window
    await gate(`/space/s/${ID(1000)}`);
    expect(calls.length).toBe(6);
  });

  it("remembers only so many answers", async () => {
    const { known, calls } = counting(() => true);
    const gate = sharedGate(known, { maxEntries: 3, budget: 1000 });
    for (let i = 0; i < 10; i++) await gate(`/space/d/${ID(i)}`);
    await gate(`/space/d/${ID(0)}`); // long gone from the memory: asked again
    expect(calls.filter((c) => c === "d:" + ID(0)).length).toBe(2);
    await gate(`/space/d/${ID(9)}`); // the newest is still there
    expect(calls.filter((c) => c === "d:" + ID(9)).length).toBe(1);
  });

  it("asks about nothing else", async () => {
    const { known, calls } = counting();
    const gate = sharedGate(known);
    for (const p of ["/", "/space", "/space/s", "/space/library", "/blog/x", `/space/d/short`]) expect(await gate(p), p).toBe(true);
    expect(calls).toEqual([]);
  });
});

describe("a store that never answers, over HTTP", () => {
  it("the shared pages still come back (200, with their card) after the wait, and the rest of the site is not held up", async () => {
    const dist = fs.mkdtempSync(path.join(os.tmpdir(), "spaceids-slow-"));
    fs.writeFileSync(path.join(dist, "index.html"), fs.readFileSync(path.resolve(import.meta.dirname, "../client/index.html"), "utf-8"));
    const app = express();
    const never: SharedLookups = { design: () => new Promise<boolean>(() => {}), settlement: () => new Promise<boolean>(() => {}) };
    serveStatic(app, { known: never, distDir: dist, gate: { timeoutMs: 150 } });
    const server = app.listen(0);
    await new Promise((r) => server.once("listening", r));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      const t = Date.now();
      const d = await fetch(`${base}/space/d/AbCdEfGhIjKl`);
      const s = await fetch(`${base}/space/s/AbCdEfGhIjKl`);
      expect(d.status).toBe(200);
      expect(await d.text()).toContain('rel="canonical"');
      expect(s.status).toBe(200);
      expect(Date.now() - t).toBeLessThan(2000);
      const t2 = Date.now();
      expect((await fetch(`${base}/space`)).status).toBe(200);
      expect(Date.now() - t2).toBeLessThan(500);
    } finally {
      server.close();
      fs.rmSync(dist, { recursive: true, force: true });
    }
  });
});
