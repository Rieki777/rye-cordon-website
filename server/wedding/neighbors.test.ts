/*
 * Wild neighbors: the dataset (every record whole, every realm and climate
 * covered), the realm boxes, who fits a piece of land, who already has a home
 * on a plan, the polite GBIF client (a fake fetch, so nothing here touches the
 * network) and the route that answers who is recorded near the design's pin.
 */

import express from "express";
import type { AddressInfo } from "net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GBIF_FACET, JOB_WORDS, NEIGHBORS, NEIGHBOR_BY_ID, REALMS, fits, homesIn, labelHomes, neighborsFor, realmAt, type Realm } from "../../shared/wedding/neighbors";
import type { Climate, Item, PlaceFacts } from "../../shared/wedding/types";
import { DEFAULT_LIMITS } from "./limits";
import { NEIGHBORS_CREDIT, countUrl, createNeighbors } from "./neighbors";
import { registerWeddingRoutes } from "./index";
import { memoryStore } from "./store";

const CLIMATES: Climate[] = ["cold", "temperate", "mediterranean", "subtropical", "tropical", "arid"];
const STRENGTHS = ["well shown", "widely practiced", "tradition says"];
const land = (over: Record<string, unknown> = {}) => ({ climate: "temperate" as Climate, widthM: 100, depthM: 100, boundary: undefined, facts: undefined, ...over });
const facts = (lat: number, lon: number): PlaceFacts => ({ lat, lon, credit: "x", at: "2026-11-25T00:00:00.000Z" });

describe("the wild neighbors", () => {
  it("has at least 70 records, each with every field", () => {
    expect(NEIGHBORS.length).toBeGreaterThanOrEqual(70);
    const ids = new Set<string>();
    for (const n of NEIGHBORS) {
      expect(ids.has(n.id), n.id).toBe(false);
      ids.add(n.id);
      expect(n.id).toMatch(/^[a-z][a-z-]+$/);
      expect(n.name.length, n.id).toBeGreaterThan(2);
      expect(["bird", "mammal", "amphibian", "reptile", "insect", "other"], n.id).toContain(n.group);
      expect(n.realms.length, n.id).toBeGreaterThan(0);
      for (const r of n.realms) expect(REALMS, n.id).toContain(r);
      expect(n.climates.length, n.id).toBeGreaterThan(0);
      for (const c of n.climates) expect(CLIMATES, n.id).toContain(c);
      expect(n.jobs.length, n.id).toBeGreaterThan(0);
      for (const j of n.jobs) expect(Object.keys(JOB_WORDS), n.id).toContain(j);
      expect(STRENGTHS, n.id).toContain(n.strength);
      expect(n.job.length, n.id).toBeGreaterThan(20);
      expect(n.job.endsWith("."), n.id).toBe(true);
      expect(n.home.length, n.id).toBeGreaterThan(30);
      expect(n.homeLabel.length, n.id).toBeGreaterThan(3);
      expect(n.homeLabel.length, n.id).toBeLessThanOrEqual(60);
      expect(Number.isFinite(n.minLandM2) && n.minLandM2 > 0, n.id).toBe(true);
      expect(n.needs.length, n.id).toBeGreaterThan(0);
      expect(n.care.length, n.id).toBeGreaterThan(10);
      expect(n.gbifTaxa.length, n.id).toBeGreaterThan(0);
      for (const k of n.gbifTaxa) {
        expect(Number.isInteger(k) && k > 0, `${n.id} ${k}`).toBe(true);
        expect(GBIF_FACET[k], `${n.id} ${k}`).toBeDefined();
      }
      expect(NEIGHBOR_BY_ID[n.id]).toBe(n);
    }
  });

  it("covers every realm with at least 8 neighbors, and every climate with at least 8", () => {
    for (const r of REALMS) expect(NEIGHBORS.filter((n) => n.realms.includes(r)).length, r).toBeGreaterThanOrEqual(8);
    for (const c of CLIMATES) expect(NEIGHBORS.filter((n) => n.climates.includes(c)).length, c).toBeGreaterThanOrEqual(8);
  });

  it("spreads over every group and every kind of work", () => {
    for (const g of ["bird", "mammal", "amphibian", "reptile", "insect", "other"]) expect(NEIGHBORS.some((n) => n.group === g), g).toBe(true);
    for (const j of Object.keys(JOB_WORDS)) expect(NEIGHBORS.some((n) => n.jobs.includes(j as never)), j).toBe(true);
  });

  it("says nothing about keeping, breeding, eating or promising results", () => {
    const bad = /\b(meat|slaughter|butcher|breed\w*|pests?|control\w*|cures?|heals?|guarantee\w*|eliminat\w*|price)\b/i;
    for (const n of NEIGHBORS) {
      const all = [n.name, n.job, n.home, n.homeLabel, n.care, ...n.needs].join(" ");
      expect(all, n.id).not.toMatch(bad);
      expect(all, n.id).not.toMatch(/[–—]/);
      expect(all, n.id).not.toMatch(/!/);
    }
  });

  it("gives each record a distinct home label, so a label tells whose home it is", () => {
    const labels = NEIGHBORS.map((n) => n.homeLabel.toLowerCase());
    expect(new Set(labels).size).toBe(labels.length);
  });

  it("names the home of the iconic ones concretely", () => {
    expect(NEIGHBOR_BY_ID["barn-owl"].home).toMatch(/15 cm/);
    expect(NEIGHBOR_BY_ID["insect-bats"].home).toMatch(/morning sun/);
    expect(NEIGHBOR_BY_ID["frogs"].home).toMatch(/shallow sloping edge, no fish/);
    expect(NEIGHBOR_BY_ID["hedgehogs"].home).toMatch(/13 cm/);
    expect(NEIGHBOR_BY_ID["barn-owl"].minLandM2).toBeGreaterThan(NEIGHBOR_BY_ID["solitary-bees"].minLandM2);
  });
});

describe("realmAt", () => {
  const places: Array<[string, number, number, Realm]> = [
    ["London", 51.5, -0.1, "Palearctic"],
    ["Cairo", 30.0, 31.2, "Palearctic"],
    ["Tokyo", 35.7, 139.7, "Palearctic"],
    ["Reykjavik", 64.1, -21.9, "Palearctic"],
    ["Portland, Oregon", 45.5, -122.7, "Nearctic"],
    ["Anchorage", 61.2, -149.9, "Nearctic"],
    ["Miami", 25.8, -80.2, "Nearctic"],
    ["Mexico City", 19.4, -99.1, "Neotropic"],
    ["Havana", 23.1, -82.4, "Neotropic"],
    ["Bogota", 4.7, -74.1, "Neotropic"],
    ["Buenos Aires", -34.6, -58.4, "Neotropic"],
    ["Nairobi", -1.3, 36.8, "Afrotropic"],
    ["Cape Town", -33.9, 18.4, "Afrotropic"],
    ["Antananarivo", -18.9, 47.5, "Afrotropic"],
    ["Delhi", 28.6, 77.2, "Indomalayan"],
    ["Bangkok", 13.8, 100.5, "Indomalayan"],
    ["Singapore", 1.35, 103.8, "Indomalayan"],
    ["Manila", 14.6, 121.0, "Indomalayan"],
    ["Sydney", -33.9, 151.2, "Australasia"],
    ["Auckland", -36.8, 174.8, "Australasia"],
    ["Jayapura", -2.5, 140.7, "Australasia"],
    ["Makassar", -5.1, 119.4, "Australasia"],
    ["Honolulu", 21.3, -157.9, "Oceania"],
    ["Suva", -18.1, 178.4, "Oceania"],
    ["Papeete", -17.5, -149.6, "Oceania"],
    ["Guam", 13.4, 144.8, "Oceania"],
  ];
  for (const [name, lat, lon, realm] of places) it(`puts ${name} in the ${realm}`, () => expect(realmAt(lat, lon)).toBe(realm));

  it("gives nothing for the open ocean, the poles and bad numbers", () => {
    expect(realmAt(-80, 0)).toBeUndefined();
    expect(realmAt(0, -30)).toBeUndefined();
    expect(realmAt(Number.NaN, 10)).toBeUndefined();
    expect(realmAt(95, 10)).toBeUndefined();
  });
});

describe("neighborsFor", () => {
  it("respects the climate, the realm and the size of the land", () => {
    const l = land({ climate: "tropical", facts: facts(-1.3, 36.8) });
    const got = neighborsFor(l);
    expect(got.length).toBeGreaterThan(10);
    for (const n of got) {
      expect(n.climates, n.id).toContain("tropical");
      expect(n.realms, n.id).toContain("Afrotropic");
      expect(n.minLandM2, n.id).toBeLessThanOrEqual(10000);
    }
    expect(got.map((n) => n.id)).not.toContain("gliders");
    expect(got.map((n) => n.id)).toContain("sunbirds");
  });

  it("shows fewer neighbors on less land, and drops the ones that need room", () => {
    const big = neighborsFor(land({ widthM: 400, depthM: 400, facts: facts(51.5, -0.1) }));
    const small = neighborsFor(land({ widthM: 10, depthM: 10, facts: facts(51.5, -0.1) }));
    const tiny = neighborsFor(land({ widthM: 2, depthM: 2, facts: facts(51.5, -0.1) }));
    expect(big.map((n) => n.id)).toContain("barn-owl");
    expect(small.map((n) => n.id)).not.toContain("barn-owl");
    expect(small.length).toBeLessThan(big.length);
    for (const n of small) expect(n.minLandM2).toBeLessThanOrEqual(100);
    expect(tiny.length).toBeGreaterThan(0);
    for (const n of tiny) expect(n.minLandM2).toBeLessThanOrEqual(4);
  });

  it("uses the property line's area, not its rectangle", () => {
    const boundary = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
    ];
    const got = neighborsFor(land({ widthM: 400, depthM: 400, boundary, facts: facts(51.5, -0.1) }));
    expect(got.map((n) => n.id)).not.toContain("barn-owl");
  });

  it("is for the climate in general, with only widespread neighbors, when no place is known", () => {
    const got = neighborsFor(land({ widthM: 400, depthM: 400 }));
    expect(got.length).toBeGreaterThan(10);
    for (const n of got) expect(n.realms.length, n.id).toBeGreaterThanOrEqual(4);
    expect(got.map((n) => n.id)).not.toContain("hummingbirds");
    expect(neighborsFor(land({ widthM: 400, depthM: 400 }), { realm: "Nearctic" }).map((n) => n.id)).toContain("hummingbirds");
  });

  it("gives a varied spread at the top, not ten birds", () => {
    for (const [lat, lon, climate] of [
      [51.5, -0.1, "temperate"],
      [44.0, -123.1, "temperate"],
      [-27.5, 153.0, "subtropical"],
      [-1.3, 36.8, "tropical"],
    ] as const) {
      const top = neighborsFor(land({ climate, widthM: 300, depthM: 300, facts: facts(lat, lon) }), { limit: 10 });
      expect(top.length).toBe(10);
      expect(new Set(top.map((n) => n.group)).size, `${lat}`).toBeGreaterThanOrEqual(3);
      expect(new Set(top.flatMap((n) => n.jobs)).size, `${lat}`).toBeGreaterThanOrEqual(5);
      expect(top.filter((n) => n.group === "bird").length, `${lat}`).toBeLessThanOrEqual(5);
    }
  });

  it("puts the ones recorded near the place first, and is the same every time", () => {
    const l = land({ widthM: 300, depthM: 300, facts: facts(51.5, -0.1) });
    const plain = neighborsFor(l).map((n) => n.id);
    expect(neighborsFor(l).map((n) => n.id)).toEqual(plain);
    const seen = { "ground-bees": 400, "glow-worms": 2 };
    const withSeen = neighborsFor(l, { seen }).map((n) => n.id);
    expect(withSeen.indexOf("ground-bees")).toBeLessThan(plain.indexOf("ground-bees"));
    expect(withSeen.slice().sort()).toEqual(plain.slice().sort());
  });

  it("fits() agrees with the list", () => {
    const l = land({ widthM: 300, depthM: 300, facts: facts(-33.9, 151.2) });
    const ids = neighborsFor(l).map((n) => n.id);
    const again = NEIGHBORS.filter((n) => fits(n, l as never, "Australasia")).map((n) => n.id);
    expect(ids.slice().sort()).toEqual(again.slice().sort());
  });
});

describe("homesIn", () => {
  const habitat = (label: string, over: Partial<Item> = {}) => ({ id: label, role: "habitat", label, qty: 1, when: "day", gift: { open: false }, ...over }) as Item;
  const owls = NEIGHBOR_BY_ID["barn-owl"];

  it("counts a home for wildlife that carries the neighbor's label", () => {
    expect(homesIn({ items: [] }).size).toBe(0);
    const got = homesIn({ items: [habitat(owls.homeLabel)] });
    expect(got.has("barn-owl")).toBe(true);
    expect(got.has("insect-bats")).toBe(false);
    expect(homesIn({ items: [habitat("An owl box in the old birch")] }).has("barn-owl")).toBe(true);
    expect(homesIn({ items: [habitat("a home for wildlife")] }).size).toBe(0);
  });

  it("counts a pond as the home of those who live by water, and a living fence as a hedgerow", () => {
    const pond = { id: "p", role: "pond", label: "the pond", qty: 1, when: "day", gift: { open: false } } as Item;
    const fence = { id: "f", role: "fence-shrub", label: "the hazels", qty: 1, when: "day", gift: { open: true } } as Item;
    const withPond = homesIn({ items: [pond] });
    for (const n of NEIGHBORS.filter((x) => x.via === "pond")) expect(withPond.has(n.id), n.id).toBe(true);
    for (const n of NEIGHBORS.filter((x) => x.via === "hedgerow")) expect(withPond.has(n.id), n.id).toBe(false);
    const withFence = homesIn({ items: [fence] });
    for (const n of NEIGHBORS.filter((x) => x.via === "hedgerow")) expect(withFence.has(n.id), n.id).toBe(true);
    expect(NEIGHBORS.filter((x) => x.via === "pond").length).toBeGreaterThan(3);
    expect(NEIGHBORS.filter((x) => x.via === "hedgerow").length).toBeGreaterThan(3);
  });

  it("counts a log pile for the neighbors whose home is a log pile", () => {
    const got = homesIn({ items: [habitat("A log pile")] });
    const wantsLogs = NEIGHBORS.filter((n) => /log pile/i.test(n.homeLabel));
    expect(wantsLogs.length).toBeGreaterThan(2);
    for (const n of wantsLogs) expect(got.has(n.id), n.id).toBe(true);
    expect(got.has("barn-owl")).toBe(false);
    expect(labelHomes(NEIGHBOR_BY_ID["rat-snakes"], "a big log pile by the creek")).toBe(true);
  });
});

/* ---------------- GBIF ---------------- */

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** a fake GBIF: answers every facet request with counts for the taxon keys that request names */
function fakeGbif(count: (key: number) => number = () => 7) {
  const urls: string[] = [];
  let inFlight = 0;
  let peak = 0;
  const fn = (async (input: unknown) => {
    const url = String(input);
    urls.push(url);
    inFlight++;
    peak = Math.max(peak, inFlight);
    await new Promise((r) => setTimeout(r, 5));
    inFlight--;
    const keys = Array.from(url.matchAll(/taxonKey=(\d+)/g)).map((m) => Number(m[1]));
    return json({ count: 1, facets: [{ field: "X", counts: keys.map((k) => ({ name: String(k), count: count(k) })).filter((c) => c.count > 0) }] });
  }) as unknown as typeof fetch;
  return { fn, urls, peak: () => peak };
}

describe("the GBIF client", () => {
  it("asks for the rounded pin only, in a few facet requests, at most 2 at once", async () => {
    const g = fakeGbif();
    const c = createNeighbors({ fetch: g.fn });
    const r = await c.near(48.856614, 2.352222);
    expect(r.offline).toBeUndefined();
    expect(g.urls.length).toBeGreaterThanOrEqual(2);
    expect(g.urls.length).toBeLessThanOrEqual(4);
    expect(g.peak()).toBeLessThanOrEqual(2);
    for (const u of g.urls) {
      expect(u.startsWith("https://api.gbif.org/v1/occurrence/search?")).toBe(true);
      expect(u).toContain("geoDistance=48.9,2.4,25km");
      expect(u).toContain("limit=0");
      expect(u).toMatch(/facet=(family|genus|order|class)Key/);
      expect(u).not.toContain("48.85");
      expect(u).not.toContain("2.35");
    }
    // every taxon we know is asked about, and a neighbor's count is the sum of its taxa
    const asked = new Set(g.urls.flatMap((u) => Array.from(u.matchAll(/taxonKey=(\d+)/g)).map((m) => Number(m[1]))));
    for (const n of NEIGHBORS) for (const k of n.gbifTaxa) expect(asked.has(k), `${n.id} ${k}`).toBe(true);
    expect(r.seen["barn-owl"]).toBe(7);
    expect(r.seen["insect-bats"]).toBe(7 * NEIGHBOR_BY_ID["insect-bats"].gbifTaxa.length);
  });

  it("keeps request addresses short and puts each key under the facet of its rank", () => {
    const u = countUrl(1.5, 2.5, "familyKey", [5292, 9368]);
    expect(u).toBe("https://api.gbif.org/v1/occurrence/search?geoDistance=1.5,2.5,25km&limit=0&occurrenceStatus=PRESENT&hasGeospatialIssue=false&facet=familyKey&facetLimit=22&taxonKey=5292&taxonKey=9368");
    expect(GBIF_FACET[5292]).toBe("familyKey");
    expect(GBIF_FACET[952]).toBe("orderKey");
  });

  it("leaves out neighbors with no records", async () => {
    const owl = NEIGHBOR_BY_ID["barn-owl"].gbifTaxa;
    const g = fakeGbif((k) => (owl.includes(k) ? 12 : 0));
    const r = await createNeighbors({ fetch: g.fn }).near(10, 10);
    expect(r.seen).toEqual({ "barn-owl": 12 });
  });

  it("keeps an answer for 30 days per rounded pin, and shares one in flight", async () => {
    let t = 1_000_000;
    const g = fakeGbif();
    const c = createNeighbors({ fetch: g.fn, now: () => t });
    const [a, b] = await Promise.all([c.near(40.04, -74.01), c.near(40.0, -74.0)]);
    expect(a).toEqual(b);
    const first = g.urls.length;
    await c.near(40.0, -74.0);
    expect(g.urls.length).toBe(first);
    t += 29 * 24 * 3600 * 1000;
    await c.near(40.0, -74.0);
    expect(g.urls.length).toBe(first);
    t += 2 * 24 * 3600 * 1000;
    await c.near(40.0, -74.0);
    expect(g.urls.length).toBe(first * 2);
    await c.near(41.0, -74.0);
    expect(g.urls.length).toBe(first * 3);
  });

  it("retries once, then answers offline instead of failing, and does not cache it", async () => {
    let n = 0;
    const flaky = (async () => {
      n++;
      return n <= 1 ? json({}, 503) : json({ facets: [{ counts: [] }] });
    }) as unknown as typeof fetch;
    const ok = await createNeighbors({ fetch: flaky, retryDelayMs: 1 }).near(5, 5);
    expect(ok.offline).toBeUndefined();

    let calls = 0;
    const down = (async () => {
      calls++;
      return json({}, 503);
    }) as unknown as typeof fetch;
    const warns: string[] = [];
    const orig = console.warn;
    console.warn = (...a: unknown[]) => void warns.push(a.join(" "));
    try {
      const c = createNeighbors({ fetch: down, retryDelayMs: 1 });
      expect(await c.near(5, 5)).toEqual({ seen: {}, offline: true });
      const once = calls;
      expect(once).toBeGreaterThanOrEqual(4);
      expect(await c.near(5, 5)).toEqual({ seen: {}, offline: true });
      expect(calls).toBeGreaterThan(once);
    } finally {
      console.warn = orig;
    }
    expect(warns.join("\n")).not.toMatch(/\d\.\d/);
    const boom = (async () => {
      throw new Error("net down");
    }) as unknown as typeof fetch;
    expect(await createNeighbors({ fetch: boom, retryDelayMs: 1 }).near(5, 5)).toEqual({ seen: {}, offline: true });
  });

  it("gives up on a slow answer after the timeout and does not retry it", async () => {
    let calls = 0;
    const slow = ((_: unknown, init?: RequestInit) => {
      calls++;
      return new Promise((_res, rej) => init?.signal?.addEventListener("abort", () => rej(new Error("aborted"))));
    }) as unknown as typeof fetch;
    const r = await createNeighbors({ fetch: slow, timeoutMs: 20 }).near(5, 5);
    expect(r).toEqual({ seen: {}, offline: true });
    expect(calls).toBeLessThanOrEqual(4);
  });

  it("ignores a pin that is not a pin, without asking anyone", async () => {
    const g = fakeGbif();
    expect(await createNeighbors({ fetch: g.fn }).near(Number.NaN, 4)).toEqual({ seen: {} });
    expect(g.urls).toHaveLength(0);
  });
});

/* ---------------- the route ---------------- */

describe("GET /api/w/neighbors", () => {
  let server: ReturnType<ReturnType<typeof express>["listen"]>;
  let base = "";
  let sidPlain = "";
  let cookiePlain = "";
  let sidPlace = "";
  let cookiePlace = "";
  const g = fakeGbif((k) => (NEIGHBOR_BY_ID["barn-owl"].gbifTaxa.includes(k) ? 31 : 0));
  let down = false;
  const down503 = (async () => json({}, 503)) as unknown as typeof fetch;
  const client = createNeighbors({ fetch: ((...a: Parameters<typeof fetch>) => (down ? down503(...a) : g.fn(...a))) as typeof fetch, retryDelayMs: 1 });
  const place = {
    lookup: async (lat: number, lon: number) => ({ lat, lon, koppen: "Cfb", zone: 9, credit: "Climate from Open-Meteo", at: "2026-11-25T00:00:00.000Z" }),
  };

  async function call(sid: string | null, cookie: string, ip = "10.8.0.1") {
    const headers: Record<string, string> = { "x-forwarded-for": ip };
    if (sid) headers["x-wedding"] = sid;
    if (cookie) headers.cookie = cookie;
    const res = await fetch(base + "/api/w/neighbors", { headers });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null, text, headers: res.headers };
  }
  async function make(ip: string) {
    const made = await fetch(base + "/api/w", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": ip },
      body: JSON.stringify({ a: { word: "God" }, b: { word: "Goddess" }, kind: "land" }),
    });
    const body = await made.json();
    return { sid: body.sid as string, cookie: made.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ") };
  }

  beforeAll(async () => {
    const app = express();
    // as in the real server: one proxy in front, so the test browsers' addresses come from X-Forwarded-For
    app.set("trust proxy", 1);
    registerWeddingRoutes(app, { store: memoryStore(), limits: { create: 1000, steps: 100000, stepsPartner: 100000, stepsGuest: 100000, stepsAddr: 100000, place: 100, neighbors: 4 }, neighbors: client, place, mailer: async () => true });
    server = app.listen(0);
    await new Promise<void>((r) => server.once("listening", r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    ({ sid: sidPlain, cookie: cookiePlain } = await make("10.9.9.1"));
    ({ sid: sidPlace, cookie: cookiePlace } = await make("10.9.9.2"));
    const set = await fetch(base + "/api/w/place", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "10.9.9.2", "x-wedding": sidPlace, cookie: cookiePlace },
      body: JSON.stringify({ lat: 48.856614, lon: 2.352222 }),
    });
    expect(set.status).toBe(200);
  });
  afterAll(() => new Promise<void>((r) => server.close(() => r())));

  it("needs an open design", async () => {
    expect((await call(null, "")).status).toBe(403);
    expect((await call("abcdefghij", "")).status).toBe(401);
    expect(g.urls).toHaveLength(0);
  });

  it("answers an empty list with the credit, and calls nobody, when the design has no place", async () => {
    const r = await call(sidPlain, cookiePlain);
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ seen: {}, credit: "Records from GBIF.org" });
    expect(NEIGHBORS_CREDIT).toBe("Records from GBIF.org");
    expect(g.urls).toHaveLength(0);
    expect(r.headers.get("cache-control")).toBe("no-store");
  });

  it("sends only the rounded pin, and answers the counts with the credit", async () => {
    const r = await call(sidPlace, cookiePlace);
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ seen: { "barn-owl": 31 }, credit: "Records from GBIF.org" });
    expect(g.urls.length).toBeGreaterThan(0);
    for (const u of g.urls) {
      expect(u).toContain("geoDistance=48.9,2.4,25km");
      expect(u).not.toMatch(/48\.85|2\.35/);
    }
  });

  it("answers from its cache for the same pin", async () => {
    const before = g.urls.length;
    const r = await call(sidPlace, cookiePlace);
    expect(r.body.seen).toEqual({ "barn-owl": 31 });
    expect(g.urls.length).toBe(before);
  });

  it("limits per design: 4 an hour in this suite, 30 by default", async () => {
    expect(DEFAULT_LIMITS.neighbors).toBe(30);
    // two lookups were counted so far
    expect((await call(sidPlace, cookiePlace, "10.9.0.5")).status).toBe(200);
    expect((await call(sidPlace, cookiePlace, "10.9.0.6")).status).toBe(200);
    const r = await call(sidPlace, cookiePlace, "10.9.0.7");
    expect(r.status).toBe(429);
    expect(r.body).toEqual({ error: "slow-down" });
    // a design with no place is never counted
    expect((await call(sidPlain, cookiePlain)).status).toBe(200);
  });
});

describe("the offline answer", () => {
  it("is an empty list marked offline, with the credit, and never an error", async () => {
    const app = express();
    // as in the real server: one proxy in front, so the test browsers' addresses come from X-Forwarded-For
    app.set("trust proxy", 1);
    const down = (async () => json({}, 503)) as unknown as typeof fetch;
    const place = { lookup: async (lat: number, lon: number) => ({ lat, lon, koppen: "Cfb", zone: 9, credit: "x", at: "2026-11-25T00:00:00.000Z" }) };
    registerWeddingRoutes(app, { store: memoryStore(), limits: { create: 1000 }, neighbors: createNeighbors({ fetch: down, retryDelayMs: 1 }), place, mailer: async () => true });
    const server = app.listen(0);
    await new Promise<void>((r) => server.once("listening", r));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      const made = await fetch(base + "/api/w", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": "10.8.8.8" }, body: JSON.stringify({ a: { word: "God" }, b: { word: "Goddess" }, kind: "land" }) });
      const body = await made.json();
      const cookie = made.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
      const h = { "content-type": "application/json", "x-forwarded-for": "10.8.8.8", "x-wedding": body.sid as string, cookie };
      await fetch(base + "/api/w/place", { method: "POST", headers: h, body: JSON.stringify({ lat: 10.04, lon: 20.04 }) });
      const warn = console.warn;
      console.warn = () => {};
      try {
        const r = await fetch(base + "/api/w/neighbors", { headers: h });
        expect(r.status).toBe(200);
        expect(await r.json()).toEqual({ seen: {}, offline: true, credit: "Records from GBIF.org" });
      } finally {
        console.warn = warn;
      }
    } finally {
      await new Promise<void>((r) => server.close(() => r()));
    }
  });
});

