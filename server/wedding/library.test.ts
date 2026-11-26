/*
 * The open plant library: the pure mapping, the polite client (with a fake
 * fetch, so nothing here touches the network) and the two routes. The key
 * values below are made-up markers, not real keys.
 */

import express from "express";
import type { AddressInfo } from "net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  fromPermapeople,
  isVariety,
  LIBRARY_CREDIT,
  LIBRARY_ID,
  layerFromPermapeople,
  permapeopleLayer,
} from "../../shared/wedding/library";
import { LAYERS, type Layer } from "../../shared/wedding/types";
import { createLibrary, normalizeQuery } from "./library";
import { registerWeddingRoutes } from "./index";
import { memoryStore } from "./store";

const KEY_ID = "kid-MARKER-0001";
const KEY_SECRET = "sec-MARKER-0002";
const ENV = { PERMAPEOPLE_KEY_ID: KEY_ID, PERMAPEOPLE_KEY_SECRET: KEY_SECRET };

const plant = (id: number, name: string, data: Array<[string, string]> = [], extra: Record<string, unknown> = {}) => ({
  id,
  type: "Plant",
  name,
  scientific_name: `Genus ${name.toLowerCase()}`,
  description: "free text",
  link: `/plants/genus-${name.toLowerCase().replace(/\s+/g, "-")}`,
  slug: `genus-${name.toLowerCase().replace(/\s+/g, "-")}`,
  parent_id: null,
  data: data.map(([key, value]) => ({ key, value })),
  ...extra,
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

interface Call {
  url: string;
  headers: Record<string, string>;
}

/** a fake fetch that records its calls and answers with `answer` */
function fakeFetch(answer: (url: string, n: number) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fn = (async (input: unknown, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, headers: { ...((init?.headers as Record<string, string>) ?? {}) } });
    return answer(url, calls.length);
  }) as unknown as typeof fetch;
  return { fn, calls };
}

describe("fromPermapeople", () => {
  it("maps a full plant", () => {
    const p = fromPermapeople(
      plant(99, "Apple", [
        ["Layer", "Trees"],
        ["USDA Hardiness zone", "3-9"],
        ["Height", "10.0"],
        ["Width", "5"],
        ["Edible", "true"],
        ["Edible parts", "Fruit"],
        ["Nitrogen Fixing", "No"],
        ["Native to", "Central Asia"],
        ["Light requirement", "Full sun"],
        ["Water requirement", "Moist"],
      ]),
    );
    expect(p).toEqual({
      id: "pp-99",
      name: "Apple",
      latin: "Genus apple",
      layer: 2,
      zones: [3, 9],
      heightM: 10,
      crownM: 5,
      edible: true,
      edibleParts: "Fruit",
      nitrogen: false,
      nativeTo: "Central Asia",
      light: "Full sun",
      water: "Moist",
      source: "Permapeople.org",
      license: "CC BY-SA 4.0",
      link: "https://permapeople.org/plants/genus-apple",
    });
    expect(p!.id).toMatch(/^[a-z][a-z0-9-]{1,40}$/);
    expect(LIBRARY_ID.test(p!.id)).toBe(true);
  });

  it("maps a sparse plant and keeps only what it has", () => {
    const p = fromPermapeople({ id: 7, name: "Thing", slug: "thing", data: [] });
    expect(p).toEqual({
      id: "pp-7",
      name: "Thing",
      source: "Permapeople.org",
      license: "CC BY-SA 4.0",
      link: "https://permapeople.org/plants/thing",
    });
  });

  it("falls back to the latin name, and drops a latin name equal to the name", () => {
    expect(fromPermapeople({ id: 1, scientific_name: "Beta vulgaris", slug: "b", data: [] })?.name).toBe("Beta vulgaris");
    expect(fromPermapeople({ id: 1, name: "Beta vulgaris", scientific_name: "beta vulgaris", slug: "b" })?.latin).toBeUndefined();
  });

  it("returns null for junk", () => {
    for (const bad of [
      null,
      undefined,
      "apple",
      42,
      [],
      {},
      { id: 1 },
      { id: 1, name: "  ", slug: "x" },
      { id: "abc", name: "A", slug: "x" },
      { id: -3, name: "A", slug: "x" },
      { id: 1.5, name: "A", slug: "x" },
      { id: 1, name: "A" },
      { id: 1, name: "A", link: "https://evil.example/plants/a" },
      { id: 1, name: "A", link: "javascript:alert(1)" },
    ]) {
      expect(fromPermapeople(bad)).toBeNull();
    }
  });

  it("does not trust their link beyond permapeople.org", () => {
    expect(fromPermapeople({ id: 1, name: "A", link: "https://permapeople.org/plants/a" })?.link).toBe("https://permapeople.org/plants/a");
    expect(fromPermapeople({ id: 1, name: "A", link: "https://evil.example/x", slug: "a" })?.link).toBe("https://permapeople.org/plants/a");
  });

  it("knows a variety", () => {
    expect(isVariety(plant(5, "Honeycrisp", [], { type: "Variety" }))).toBe(true);
    expect(isVariety(plant(5, "Apple"))).toBe(false);
    expect(isVariety(null)).toBe(false);
    // a variety still maps like a plant
    expect(fromPermapeople(plant(5, "Honeycrisp", [], { type: "Variety" }))?.id).toBe("pp-5");
  });

  it("reads odd number text", () => {
    const h = (v: string) => fromPermapeople(plant(1, "A", [["Height", v]]))?.heightM;
    const w = (v: string) => fromPermapeople(plant(1, "A", [["Width", v]]))?.crownM;
    const z = (v: string) => fromPermapeople(plant(1, "A", [["USDA Hardiness zone", v]]))?.zones;
    expect(h("10.0")).toBe(10);
    expect(h("5")).toBe(5);
    expect(h("0.5-1")).toBe(1);
    expect(h("0.7-1.5m")).toBe(1.5);
    expect(h("1,5")).toBe(1.5);
    expect(h("20cm (8″)")).toBe(0.2);
    expect(h("tall")).toBeUndefined();
    expect(h("30 ft")).toBeUndefined();
    expect(h("")).toBeUndefined();
    expect(h("0")).toBeUndefined();
    expect(h("1000")).toBe(80);
    expect(h("0.01")).toBe(0.1);
    expect(w("0.05")).toBe(0.2);
    expect(w("300")).toBe(40);
    expect(w("2")).toBe(2);
    expect(z("3-9")).toEqual([3, 9]);
    expect(z("9-3")).toEqual([3, 9]);
    expect(z("5")).toEqual([5, 5]);
    expect(z("0-4")).toBeUndefined();
    expect(z("3-99")).toBeUndefined();
    expect(z("cold")).toBeUndefined();
  });

  it("reads yes and no, whatever the case, and keys in any case", () => {
    const e = (v: string) => fromPermapeople(plant(1, "A", [["Edible", v]]))?.edible;
    expect(e("true")).toBe(true);
    expect(e("Yes")).toBe(true);
    expect(e("false")).toBe(false);
    expect(e("maybe")).toBeUndefined();
    expect(fromPermapeople(plant(1, "A", [["Nitrogen fixing", "Yes"]]))?.nitrogen).toBe(true);
    expect(fromPermapeople(plant(1, "A", [["NITROGEN FIXING", "No"]]))?.nitrogen).toBe(false);
  });

  it("cleans and cuts free text, and ignores malformed data rows", () => {
    const p = fromPermapeople({
      id: 1,
      name: "A\u0000B\n  C",
      slug: "a",
      data: [null, 3, { key: 5, value: "x" }, { key: "Native to", value: "x".repeat(500) }, { key: "Light requirement", value: { nested: 1 } }],
    });
    expect(p?.name).toBe("A B C");
    expect(p?.nativeTo).toHaveLength(120);
    expect(p?.light).toBeUndefined();
  });
});

describe("layers", () => {
  it("maps every word found in live answers", () => {
    const live: Array<[string, Layer]> = [
      ["Tall trees", 1],
      ["Trees", 2],
      ["Shrubs", 3],
      ["Herbs", 4],
      ["Ground cover", 5],
      ["Roots", 6],
      ["Vines", 7],
    ];
    for (const [w, l] of live) expect(layerFromPermapeople(w)).toBe(l);
  });

  it("maps likely other words, in any case, and the first known word of a list", () => {
    expect(layerFromPermapeople("tall TREES")).toBe(1);
    expect(layerFromPermapeople("  Ground   Cover ")).toBe(5);
    expect(layerFromPermapeople("Groundcover")).toBe(5);
    expect(layerFromPermapeople("Fungi")).toBe(8);
    expect(layerFromPermapeople("Mushrooms")).toBe(8);
    expect(layerFromPermapeople("Aquatic")).toBe(9);
    expect(layerFromPermapeople("Water")).toBe(9);
    expect(layerFromPermapeople("Climbers")).toBe(7);
    expect(layerFromPermapeople("Mystery, Herbs")).toBe(4);
  });

  it("gives undefined for unknown words and nonsense", () => {
    expect(layerFromPermapeople("Sky")).toBeUndefined();
    expect(layerFromPermapeople("")).toBeUndefined();
    expect(layerFromPermapeople("constructor")).toBeUndefined();
    expect(layerFromPermapeople("__proto__")).toBeUndefined();
    expect(layerFromPermapeople(undefined as unknown as string)).toBeUndefined();
  });

  it("the facet word goes back to the same layer, and the layers without a word have none", () => {
    for (const { id } of LAYERS) {
      const w = permapeopleLayer(id);
      if (w) expect(layerFromPermapeople(w)).toBe(id);
    }
    expect(permapeopleLayer(8)).toBeUndefined();
    expect(permapeopleLayer(9)).toBeUndefined();
    expect(permapeopleLayer(2)).toBe("Trees");
  });
});

describe("the client", () => {
  const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

  it("searches with the key headers, the normalized query and the facet", async () => {
    const f = fakeFetch(() => json({ plants: [plant(99, "Apple")], pagination: {} }));
    const lib = createLibrary({ fetch: f.fn, env: ENV });
    const r = await lib.search("  APPLE  tree ", 2);
    expect(r.plants.map((p) => p.id)).toEqual(["pp-99"]);
    expect(r.offline).toBeUndefined();
    expect(f.calls).toHaveLength(1);
    const u = new URL(f.calls[0].url);
    expect(u.origin + u.pathname).toBe("https://permapeople.org/api/search");
    expect(u.searchParams.get("q")).toBe("apple tree");
    expect(u.searchParams.get("Layer")).toBe("Trees");
    expect(f.calls[0].headers["x-permapeople-key-id"]).toBe(KEY_ID);
    expect(f.calls[0].headers["x-permapeople-key-secret"]).toBe(KEY_SECRET);
    expect(f.calls[0].url).not.toContain(KEY_SECRET);
  });

  it("sends no facet for a layer without a word", async () => {
    const f = fakeFetch(() => json({ plants: [] }));
    await createLibrary({ fetch: f.fn, env: ENV }).search("lotus", 9);
    expect(new URL(f.calls[0].url).searchParams.has("Layer")).toBe(false);
  });

  it("ranks the best name first, caps at 12 and leaves varieties out", async () => {
    const many = Array.from({ length: 30 }, (_, i) => plant(100 + i, `Crab apple ${i}`));
    const f = fakeFetch(() =>
      json({
        plants: [plant(1, "Honeycrisp", [], { type: "Variety" }), ...many, plant(2, "Apple"), plant(3, "Pineapple")],
      }),
    );
    const r = await createLibrary({ fetch: f.fn, env: ENV }).search("apple");
    expect(r.plants).toHaveLength(12);
    expect(r.plants[0].id).toBe("pp-2");
    expect(r.plants.some((p) => p.id === "pp-1")).toBe(false);
  });

  it("falls back to varieties when nothing else matches, and drops duplicates and junk", async () => {
    const f = fakeFetch(() =>
      json({
        plants: [plant(1, "Honeycrisp", [], { type: "Variety" }), plant(1, "Honeycrisp", [], { type: "Variety" }), { nope: true }, null],
      }),
    );
    const r = await createLibrary({ fetch: f.fn, env: ENV }).search("honey");
    expect(r.plants.map((p) => p.id)).toEqual(["pp-1"]);
  });

  it("puts plants of the asked layer first when the layer has no facet word", async () => {
    const f = fakeFetch(() => json({ plants: [plant(1, "Lotus pond", []), plant(2, "Lotus", [["Layer", "Aquatic"]])] }));
    const r = await createLibrary({ fetch: f.fn, env: ENV }).search("lotus", 9);
    expect(r.plants[0].id).toBe("pp-2");
  });

  it("answers an empty list, not offline, when Permapeople simply has nothing", async () => {
    const f = fakeFetch(() => json({ plants: [], pagination: {} }));
    expect(await createLibrary({ fetch: f.fn, env: ENV }).search("zzzz")).toEqual({ plants: [] });
  });

  it("keeps answers: the second call does not fetch, and the key ignores case and spacing", async () => {
    const f = fakeFetch(() => json({ plants: [plant(99, "Apple")] }));
    const lib = createLibrary({ fetch: f.fn, env: ENV });
    const a = await lib.search("Apple");
    const b = await lib.search("  apple ");
    expect(f.calls).toHaveLength(1);
    expect(b).toEqual(a);
    await lib.search("apple", 2);
    expect(f.calls).toHaveLength(2);
    // a caller changing its answer does not change the kept one
    a.plants[0].name = "Changed";
    expect((await lib.search("apple")).plants[0].name).toBe("Apple");
  });

  it("forgets answers after 24 hours", async () => {
    let t = 1_000;
    const f = fakeFetch(() => json({ plants: [plant(99, "Apple")] }));
    const lib = createLibrary({ fetch: f.fn, env: ENV, now: () => t });
    await lib.search("apple");
    t += 24 * 3600 * 1000 - 1;
    await lib.search("apple");
    expect(f.calls).toHaveLength(1);
    t += 2;
    await lib.search("apple");
    expect(f.calls).toHaveLength(2);
  });

  it("keeps at most 500 answers and drops the oldest first", async () => {
    const f = fakeFetch(() => json({ plants: [plant(1, "Apple")] }));
    const lib = createLibrary({ fetch: f.fn, env: ENV });
    for (let i = 0; i < 500; i++) await lib.search(`query ${i}`);
    expect(f.calls).toHaveLength(500);
    await lib.search("query 0"); // still kept
    expect(f.calls).toHaveLength(500);
    await lib.search("query 500"); // the 501st answer pushes out the oldest, query 0
    expect(f.calls).toHaveLength(501);
    await lib.search("query 2"); // still kept
    expect(f.calls).toHaveLength(501);
    await lib.search("query 0"); // gone, fetched again
    expect(f.calls).toHaveLength(502);
  });

  it("shares one request between identical callers at the same time", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const f = fakeFetch(async () => {
      await gate;
      return json({ plants: [plant(99, "Apple")] });
    });
    const lib = createLibrary({ fetch: f.fn, env: ENV });
    const both = Promise.all([lib.search("apple"), lib.search("Apple")]);
    await tick(5);
    release();
    const [a, b] = await both;
    expect(f.calls).toHaveLength(1);
    expect(a).toEqual(b);
  });

  it("never has more than 4 requests in flight", async () => {
    let now = 0;
    let max = 0;
    const releases: Array<() => void> = [];
    const f = fakeFetch(async () => {
      now++;
      max = Math.max(max, now);
      await new Promise<void>((r) => releases.push(r));
      now--;
      return json({ plants: [] });
    });
    const lib = createLibrary({ fetch: f.fn, env: ENV });
    const all = Promise.all(Array.from({ length: 10 }, (_, i) => lib.search(`plant ${i}`)));
    await tick(10);
    expect(now).toBe(4);
    // let them through, a few at a time
    for (let guard = 0; guard < 50 && releases.length; guard++) {
      releases.splice(0).forEach((r) => r());
      await tick(5);
    }
    await all;
    expect(f.calls).toHaveLength(10);
    expect(max).toBe(4);
  });

  it("retries once on a server error, and gives up after that", async () => {
    const f = fakeFetch((_u, n) => (n === 1 ? json({}, 503) : json({ plants: [plant(99, "Apple")] })));
    const r = await createLibrary({ fetch: f.fn, env: ENV, retryDelayMs: 1 }).search("apple");
    expect(f.calls).toHaveLength(2);
    expect(r.plants).toHaveLength(1);

    const g = fakeFetch(() => json({}, 500));
    const r2 = await createLibrary({ fetch: g.fn, env: ENV, retryDelayMs: 1 }).search("apple");
    expect(g.calls).toHaveLength(2);
    expect(r2).toEqual({ plants: [], offline: true });
  });

  it("retries once after a network error", async () => {
    const f = fakeFetch((_u, n) => {
      if (n === 1) throw new TypeError("fetch failed");
      return json({ plants: [plant(99, "Apple")] });
    });
    const r = await createLibrary({ fetch: f.fn, env: ENV, retryDelayMs: 1 }).search("apple");
    expect(f.calls).toHaveLength(2);
    expect(r.plants).toHaveLength(1);
  });

  it("does not retry a refusal (wrong key) and answers offline", async () => {
    const f = fakeFetch(() => json({ error: "no" }, 401));
    expect(await createLibrary({ fetch: f.fn, env: ENV }).search("apple")).toEqual({ plants: [], offline: true });
    expect(f.calls).toHaveLength(1);
  });

  it("answers offline for a body that is not what we expect", async () => {
    for (const body of ["<html>", JSON.stringify({ nope: 1 }), JSON.stringify([1, 2])]) {
      const f = fakeFetch(() => new Response(body, { status: 200 }));
      expect(await createLibrary({ fetch: f.fn, env: ENV }).search("apple")).toEqual({ plants: [], offline: true });
    }
  });

  it("gives up after the timeout, aborts the request, does not retry, and answers offline", async () => {
    let aborted = false;
    const calls: number[] = [];
    const slow = ((_u: unknown, init?: RequestInit) =>
      new Promise((_res, rej) => {
        calls.push(1);
        init?.signal?.addEventListener("abort", () => {
          aborted = true;
          rej(new DOMException("aborted", "AbortError"));
        });
      })) as unknown as typeof fetch;
    const r = await createLibrary({ fetch: slow, env: ENV, timeoutMs: 30 }).search("apple");
    expect(r).toEqual({ plants: [], offline: true });
    expect(aborted).toBe(true);
    expect(calls).toHaveLength(1);
  });

  it("uses a 12 second timeout by default", async () => {
    const timeouts: number[] = [];
    const real = globalThis.setTimeout;
    globalThis.setTimeout = ((fn: () => void, ms?: number, ...a: unknown[]) => {
      timeouts.push(ms ?? 0);
      return real(fn, ms, ...a);
    }) as typeof setTimeout;
    try {
      const f = fakeFetch(() => json({ plants: [] }));
      await createLibrary({ fetch: f.fn, env: ENV }).search("apple");
    } finally {
      globalThis.setTimeout = real;
    }
    expect(timeouts).toContain(12_000);
  });

  it("answers offline without fetching when a key is missing", async () => {
    for (const env of [{}, { PERMAPEOPLE_KEY_ID: KEY_ID }, { PERMAPEOPLE_KEY_SECRET: KEY_SECRET }, { PERMAPEOPLE_KEY_ID: "", PERMAPEOPLE_KEY_SECRET: "" }]) {
      const f = fakeFetch(() => json({ plants: [plant(1, "A")] }));
      const lib = createLibrary({ fetch: f.fn, env });
      expect(await lib.search("apple")).toEqual({ plants: [], offline: true });
      expect(await lib.companions("pp-99")).toEqual({ plants: [], offline: true });
      expect(f.calls).toHaveLength(0);
    }
  });

  it("does not keep an offline answer", async () => {
    const f = fakeFetch((_u, n) => (n <= 2 ? json({}, 500) : json({ plants: [plant(99, "Apple")] })));
    const lib = createLibrary({ fetch: f.fn, env: ENV, retryDelayMs: 1 });
    expect((await lib.search("apple")).offline).toBe(true);
    expect((await lib.search("apple")).plants).toHaveLength(1);
  });

  it("lists companions: at most 20, never the plant itself, no duplicates", async () => {
    const list = [plant(99, "Apple"), plant(5, "Comfrey"), plant(5, "Comfrey"), ...Array.from({ length: 40 }, (_, i) => plant(200 + i, `Friend ${i}`))];
    const f = fakeFetch(() => json({ plants: list, pagination: {} }));
    const lib = createLibrary({ fetch: f.fn, env: ENV });
    const r = await lib.companions("pp-99");
    expect(r.plants).toHaveLength(20);
    expect(r.plants[0].id).toBe("pp-5");
    expect(r.plants.some((p) => p.id === "pp-99")).toBe(false);
    expect(new URL(f.calls[0].url).pathname).toBe("/api/plants/99/companions");
    await lib.companions("pp-99");
    expect(f.calls).toHaveLength(1);
  });

  it("answers an empty list for an id that is not ours, without fetching", async () => {
    const f = fakeFetch(() => json({ plants: [] }));
    const lib = createLibrary({ fetch: f.fn, env: ENV });
    expect(await lib.companions("../x")).toEqual({ plants: [] });
    expect(f.calls).toHaveLength(0);
  });

  it("never leaks a key value into an answer", async () => {
    // even when their answer echoes our headers back
    const f = fakeFetch((_u) => json({ plants: [plant(1, "Apple", [["Native to", "ok"]])], echo: `${KEY_ID}${KEY_SECRET}` }));
    const lib = createLibrary({ fetch: f.fn, env: ENV });
    const out = JSON.stringify([await lib.search("apple"), await lib.companions("pp-1")]);
    expect(out).not.toContain(KEY_ID);
    expect(out).not.toContain(KEY_SECRET);
    // and a failing fetch whose error message names the keys does not carry them out
    const bad = fakeFetch(() => {
      throw new Error(`boom ${KEY_ID} ${KEY_SECRET}`);
    });
    const warns: string[] = [];
    const origWarn = console.warn;
    console.warn = (...a: unknown[]) => void warns.push(a.join(" "));
    try {
      const r = await createLibrary({ fetch: bad.fn, env: ENV, retryDelayMs: 1 }).search("apple");
      expect(JSON.stringify(r)).not.toContain(KEY_ID);
    } finally {
      console.warn = origWarn;
    }
    expect(warns.join("\n")).not.toContain(KEY_ID);
    expect(warns.join("\n")).not.toContain(KEY_SECRET);
  });

  it("normalizes a query", () => {
    expect(normalizeQuery("  Sweet   POTATO ")).toBe("sweet potato");
  });
});

describe("the routes", () => {
  let server: ReturnType<ReturnType<typeof express>["listen"]>;
  let base = "";
  let sid = "";
  let cookie = "";
  let ip = "10.9.0.1";
  const f = fakeFetch((url) =>
    url.includes("/companions") ? json({ plants: [plant(5, "Comfrey"), plant(6, "Chives")] }) : json({ plants: [plant(99, "Apple", [["Layer", "Trees"]]), plant(98, "Crab apple")] }),
  );
  let offline = false;
  const lib = createLibrary({ fetch: f.fn, env: ENV });
  const offlineLib = createLibrary({ fetch: f.fn, env: {} });

  async function call(path: string, opts: { sid?: string | null; cookie?: string; ip?: string } = {}) {
    const headers: Record<string, string> = { "x-forwarded-for": opts.ip ?? ip };
    const s = opts.sid === undefined ? sid : opts.sid;
    if (s) headers["x-wedding"] = s;
    const c = opts.cookie ?? cookie;
    if (c) headers.cookie = c;
    const res = await fetch(base + path, { headers });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null, text, headers: res.headers };
  }

  beforeAll(async () => {
    const app = express();
    // as in the real server: one proxy in front, so the test browsers' addresses come from X-Forwarded-For
    app.set("trust proxy", 1);
    registerWeddingRoutes(app, {
      store: memoryStore(),
      limits: { create: 1000, library: 5 },
      library: {
        search: (q, l) => (offline ? offlineLib : lib).search(q, l),
        companions: (id) => (offline ? offlineLib : lib).companions(id),
      },
      mailer: async () => true,
    });
    server = app.listen(0);
    await new Promise<void>((r) => server.once("listening", r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const made = await fetch(base + "/api/w", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "10.9.9.9" },
      body: JSON.stringify({ a: { word: "God" }, b: { word: "Goddess" }, kind: "land" }),
    });
    const body = await made.json();
    sid = body.sid;
    cookie = made.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  });
  afterAll(() => new Promise<void>((r) => server.close(() => r())));

  it("needs an open design", async () => {
    expect((await call("/api/w/library/plants?q=apple", { sid: null })).status).toBe(403);
    expect((await call("/api/w/library/plants?q=apple", { sid: "abcdefghij" })).status).toBe(401);
    expect((await call("/api/w/library/plants?q=apple", { cookie: "x=y" })).status).toBe(401);
    expect((await call("/api/w/library/plants/pp-99/companions", { sid: null })).status).toBe(403);
    expect(f.calls).toHaveLength(0);
  });

  it("searches, with the credit line, and never reads the keys back", async () => {
    const r = await call("/api/w/library/plants?q=apple&layer=2");
    expect(r.status).toBe(200);
    expect(r.body.credit).toBe(LIBRARY_CREDIT);
    expect(LIBRARY_CREDIT).toBe("Plant data from Permapeople.org, CC BY-SA 4.0");
    expect(r.body.plants.map((p: { id: string }) => p.id)).toEqual(["pp-99", "pp-98"]);
    expect(r.body.offline).toBeUndefined();
    expect(Object.keys(r.body).sort()).toEqual(["credit", "plants"]);
    expect(r.text).not.toContain(KEY_ID);
    expect(r.text).not.toContain(KEY_SECRET);
    expect(r.headers.get("cache-control")).toBe("no-store");
  });

  it("lists companions", async () => {
    const r = await call("/api/w/library/plants/pp-99/companions");
    expect(r.status).toBe(200);
    expect(r.body.plants.map((p: { id: string }) => p.id)).toEqual(["pp-5", "pp-6"]);
    expect(r.body.credit).toBe(LIBRARY_CREDIT);
  });

  it("checks its input: a bad one is 400 bad", async () => {
    for (const path of [
      "/api/w/library/plants",
      "/api/w/library/plants?q=a",
      `/api/w/library/plants?q=${"x".repeat(61)}`,
      "/api/w/library/plants?q=apple&layer=0",
      "/api/w/library/plants?q=apple&layer=10",
      "/api/w/library/plants?q=apple&layer=2.5",
      "/api/w/library/plants?q=apple&layer=x",
      "/api/w/library/plants?q=apple&layer=",
      "/api/w/library/plants?q=app%00le",
      "/api/w/library/plants?q=apple&q=pear",
      "/api/w/library/plants/99/companions",
      "/api/w/library/plants/pp-0/companions",
      "/api/w/library/plants/PP-9/companions",
      "/api/w/library/plants/pp-99x/companions",
    ]) {
      const r = await call(path);
      expect(r.status, path).toBe(400);
      expect(r.body, path).toEqual({ error: "bad" });
    }
  });

  it("answers an empty offline list, with the credit, when the library is not reachable", async () => {
    offline = true;
    try {
      const r = await call("/api/w/library/plants?q=pear");
      expect(r.status).toBe(200);
      expect(r.body).toEqual({ plants: [], offline: true, credit: LIBRARY_CREDIT });
      const c = await call("/api/w/library/plants/pp-3/companions");
      expect(c.body).toEqual({ plants: [], offline: true, credit: LIBRARY_CREDIT });
    } finally {
      offline = false;
    }
  });

  it("limits per design, not per address (this suite lowers the bucket to 5)", async () => {
    // four lookups were counted so far
    expect((await call("/api/w/library/plants?q=apple", { ip: "10.9.0.77" })).status).toBe(200);
    const r = await call("/api/w/library/plants?q=apple", { ip: "10.9.0.78" });
    expect(r.status).toBe(429);
    expect(r.body).toEqual({ error: "slow-down" });
    expect((await call("/api/w/library/plants/pp-99/companions")).status).toBe(429);
  });
});

describe("the default limit", () => {
  it("is 120 an hour for the library bucket", async () => {
    const { DEFAULT_LIMITS, createLimiter } = await import("./limits");
    expect(DEFAULT_LIMITS.library).toBe(120);
    const l = createLimiter();
    let over = 0;
    for (let i = 0; i < 125; i++) if (l.over("library", "wid1")) over++;
    expect(over).toBe(5);
    expect(l.over("library", "wid2")).toBe(false);
  });
});
