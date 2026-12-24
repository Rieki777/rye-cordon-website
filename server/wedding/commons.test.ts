/*
 * The commons. Part one is the pure side: what a public copy holds and the
 * proof (`leaks`) that nothing private is in it. Part two is real HTTP against
 * the memory store: share, renew, make private, delete, the racing index, the
 * public routes (no session, no cookie), reports, bad ids and who may share.
 */

import express from "express";
import fs from "fs";
import os from "os";
import path from "path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { COMMONS_ID, indexEntry, leaks, planOfPublic, publicCopy, thumbOf, type PublicDesign } from "../../shared/wedding/commons";
import { demoDocs } from "../../shared/wedding/demo";
import { layersGrowing } from "../../shared/wedding/land";
import { wholeness } from "../../shared/wedding/wholeness";
import { sharedHead } from "../_core/http";
import { serveStatic } from "../_core/vite";
import type { Docs, Shared } from "../../shared/wedding/types";
import { pngOf } from "./imagefixtures";
import type { Mail } from "./mail";
import { registerWeddingRoutes, type WeddingHandle } from "./index";
import { TAKEN_DOWN } from "../../shared/wedding/copy";
import { INDEX_KEY, designKey, ownerKey, pictureKey, readTakedown, signTakedown } from "./commons";
import { signSwitch } from "./session";
import { memoryStore, type WeddingStore } from "./store";
import { seededWedding } from "./testkit";

const T0 = Date.parse("2026-11-25T10:00:00.000Z");
const DAY = 24 * 60 * 60 * 1000;
const shared = (over: Partial<Shared> = {}): Shared => ({ id: "abcdefghijkl", title: "Hill Farm", picture: false, at: "2026-11-25T10:00:00.000Z", renewedAt: "2026-11-25T10:00:00.000Z", ...over });

/** the seeded wedding with a place pin, a gate, places, a ground picture and a few more private things in it */
function richDocs(): Docs {
  const d = structuredClone(seededWedding().docs);
  d.plan.land.facts = { lat: 51.5, lon: -0.1, ecoregion: "Western European broadleaf forests", credit: "x", at: "2026-11-25T10:00:00.000Z" };
  d.plan.land.ecoregion = "Western European broadleaf forests";
  d.plan.land.gate = { x: 3, y: 4 };
  d.plan.land.places = [{ id: "pl1", name: "Grandma Rosa's back field", note: "the loud road", felt: "we both stopped" }];
  d.plan.land.image = { id: "picturepicture01", pxW: 800, pxH: 600, at: { x: 0, y: 0 }, mPerPx: 0.1, fade: 0.8, scaled: true };
  d.plan.couple.seats.a.vows = { you: "I will keep the kettle warm for you", god: "Thank you for the rain" };
  d.plan.couple.howWeMet = "We met at the orchard sale of 2019";
  d.after.kin = [{ id: "k1", name: "Great uncle Bartholomew", note: "planted the first walnut" }];
  return d;
}

describe("a public copy", () => {
  it("holds what it should and nothing private (the seeded wedding)", () => {
    const docs = richDocs();
    const pub = publicCopy(docs, shared());
    expect(leaks(pub, docs)).toEqual([]);
    expect(pub.kind).toBe("wedding");
    expect(pub.title).toBe("Hill Farm");
    expect(pub.land.widthM).toBe(docs.plan.land.widthM);
    expect(pub.land.ecoregion).toBe("Western European broadleaf forests");
    expect(pub.items.map((i) => i.label)).toEqual(expect.arrayContaining(["the pear", "the apple"]));
    // the work party is a gift with no spot: gone. The mound and hens are places: kept.
    expect(pub.items.some((i) => i.role === "work")).toBe(false);
    expect(pub.items.some((i) => i.role === "mound")).toBe(true);
    expect(pub.counts.plants).toBe(5);
    expect(pub.counts.layers.length).toBeGreaterThan(0);
    expect(pub.counts.areaM2).toBeGreaterThan(0);
    const text = JSON.stringify(pub);
    for (const secret of ["John", "Sarah", "Rosa", "Tunde", "Larsen", "Okafor", "example.com", "guest.example", "private couple note", "an elder idea", "my private answer", "First leaves", "Roses are red", "kettle", "Bartholomew", "back field", "orchard sale", docs.plan.id, "picturepicture01"]) {
      expect(text, secret).not.toContain(secret);
    }
    for (const key of ['"lat"', '"lon"', '"facts"', '"places"', '"gift"', '"claims"', '"touchedBy"', '"touchedAt"', '"childName"', '"variety"', '"image"']) {
      expect(text, key).not.toContain(key);
    }
  });

  it("holds nothing private from the sample wedding either", () => {
    const docs = demoDocs();
    const pub = publicCopy(docs, shared({ title: "The south meadow" }));
    expect(leaks(pub, docs)).toEqual([]);
    expect(pub.items.length).toBeGreaterThan(5);
    expect(JSON.stringify(pub)).not.toMatch(/Hollis|Rosa|Sarah|John/);
  });

  it("is built field by field: an item carries only the fields it is meant to", () => {
    const docs = richDocs();
    const pub = publicCopy(docs, shared());
    const allowed = new Set(["role", "plantId", "custom", "label", "at", "row", "area", "path", "layer", "style", "mix", "growing", "look", "size", "qty"]);
    for (const it of pub.items) for (const k of Object.keys(it)) expect(allowed.has(k), k).toBe(true);
    expect(Object.keys(pub.land).sort()).toEqual(expect.arrayContaining(["widthM", "depthM", "hemisphere", "climate", "upIs"]));
    expect(Object.keys(pub.land).every((k) => ["widthM", "depthM", "hemisphere", "climate", "zone", "upIs", "slopeFaces", "waterRunsTo", "windFrom", "boundary", "boundarySoft", "gate", "ecoregion", "image"].includes(k))).toBe(true);
  });

  it("cleans links and emails out of labels and words, and caps them", () => {
    const docs = richDocs();
    docs.plan.items[0].label = "the pear, see https://example.org/x or write me@example.net";
    const pub = publicCopy(docs, shared({ about: "Come see www.example.org now " + "x".repeat(900), by: "  Ana  " }));
    expect(pub.items[0].label).toBe("the pear, see or write");
    expect(pub.about!.length).toBeLessThanOrEqual(600);
    expect(pub.about).not.toContain("www.");
    expect(pub.by).toBe("Ana");
  });

  it("carries the ground picture's descriptor only when it was ticked, and never its stored id", () => {
    const docs = richDocs();
    expect(publicCopy(docs, shared({ picture: false })).land.image).toBeUndefined();
    const on = publicCopy(docs, shared({ picture: true }));
    expect(on.picture).toBe(true);
    expect(on.land.image).toEqual({ pxW: 800, pxH: 600, at: { x: 0, y: 0 }, mPerPx: 0.1, fade: 0.8 });
    expect(JSON.stringify(on)).not.toContain("picturepicture01");
    // ticked, but the design has no picture: nothing to share
    delete docs.plan.land.image;
    expect(publicCopy(docs, shared({ picture: true })).picture).toBe(false);
  });

  it("carries a garden's style and mix and a plant's growing, and they hold nothing private", () => {
    const docs = richDocs();
    const garden = { ...docs.plan.items[0], id: "g0000001", role: "garden" as const, label: "the meadow garden", at: { x: 30, y: 40 }, row: undefined, area: { w: 12, h: 9 }, plantId: undefined, style: "young-forest" as const, mix: ["kale", "pea", "kale", "comfrey", "NOT AN ID", "x@y.example"], qty: 1 };
    const pear = docs.plan.items.find((i) => i.role === "orchard")!;
    pear.growing = "pot";
    const hens = docs.plan.items.find((i) => i.role === "hens")!;
    hens.growing = "ready";
    docs.plan.items.push(garden);
    const pub = publicCopy(docs, shared());
    const g = pub.items.find((i) => i.label === "the meadow garden")!;
    expect(g.style).toBe("young-forest");
    // ids only, no repeats, nothing that is not a library id
    expect(g.mix).toEqual(["kale", "pea", "comfrey"]);
    expect(pub.items.find((i) => i.role === "orchard")?.growing).toBe("pot");
    // a place says nothing of growing, and a plant's own style is never carried
    expect(pub.items.find((i) => i.role === "hens")?.growing).toBeUndefined();
    expect(pub.items.find((i) => i.role === "orchard")?.style).toBeUndefined();
    expect(leaks(pub, docs)).toEqual([]);
    // it draws again from the public copy
    const back = planOfPublic(pub).items.find((i) => i.label === "the meadow garden")!;
    expect(back.style).toBe("young-forest");
    expect(back.mix).toEqual(["kale", "pea", "comfrey"]);
  });

  it("counts a garden bed's layers with the planted ones, the same for the maker's gauge, and leaves out what has no place yet", () => {
    const docs = richDocs();
    const pear = docs.plan.items.find((i) => i.role === "orchard")!;
    const bed = { ...pear, id: "g0000002", role: "garden" as const, label: "the bed", plantId: undefined, layer: undefined, area: { w: 4, h: 3 }, mix: ["kale", "pea", "NOT AN ID"] };
    // a tree is one layer; kale (an herb) and pea (a vine) in the bed are two more
    docs.plan.items = [pear, bed, { ...pear, id: "p0000002", layer: 8, at: undefined }];
    expect(layersGrowing([pear]).size).toBe(1);
    expect(layersGrowing(docs.plan.items).size).toBe(3);
    expect(wholeness(docs.plan).find((g) => g.id === "layers")?.value).toBe(3);
    expect(publicCopy(docs, shared()).counts.layers).toHaveLength(3);
    // a bed alone is something growing
    const alone = wholeness({ ...docs.plan, items: [bed] }).find((g) => g.id === "layers")!;
    expect(alone.value).toBe(2);
    expect(alone.sentence).toMatch(/^Two of the nine layers have something growing/);
    // plants, and none of them has a place yet
    const homeless = wholeness({ ...docs.plan, items: [{ ...pear, at: undefined }] }).find((g) => g.id === "layers")!;
    expect([homeless.value, homeless.sentence]).toEqual([0, "Nothing is growing on the land yet, so all nine layers are open."]);
  });

  it("carries nothing of style, mix or growing for an item that has none", () => {
    const pub = publicCopy(richDocs(), shared());
    for (const it of pub.items) expect(it.style === undefined && it.mix === undefined && it.growing === undefined, it.label).toBe(true);
  });

  it("can be drawn: a plan for the map, a card's thumbnail and an index line", () => {
    const pub = publicCopy(richDocs(), shared());
    const plan = planOfPublic(pub);
    expect(plan.items.length).toBe(pub.items.length);
    expect(JSON.stringify(plan)).not.toMatch(/John|Sarah/);
    expect(thumbOf(pub).marks.length).toBeGreaterThan(0);
    expect(indexEntry(pub)).toMatchObject({ id: "abcdefghijkl", title: "Hill Farm", kind: "wedding", climate: pub.land.climate });
  });
});

describe("leaks", () => {
  const clean = (): { docs: Docs; pub: PublicDesign } => {
    const docs = richDocs();
    return { docs, pub: publicCopy(docs, shared()) };
  };

  it("finds a partner's name in a label, and stops finding it once it is the signature", () => {
    const docs = richDocs();
    docs.plan.items[0].label = "Sarah's pear";
    expect(leaks(publicCopy(docs, shared()), docs)).toEqual(["Sarah"]);
    expect(leaks(publicCopy(docs, shared({ by: "Sarah" })), docs)).toEqual([]);
    // John is still private
    docs.plan.items[1].label = "John's apple";
    expect(leaks(publicCopy(docs, shared({ by: "Sarah" })), docs)).toEqual(["John"]);
    expect(leaks(publicCopy(docs, shared({ by: "Sarah and John" })), docs)).toEqual([]);
  });

  it("finds every kind of private string", () => {
    for (const [secret, put] of [
      ["Rosa Lindqvist", (p: PublicDesign) => (p.about = "thanks to Rosa Lindqvist")],
      ["The Larsens", (p: PublicDesign) => (p.title = "The Larsens place")],
      ["They share their harvest with everyone.", (p: PublicDesign) => (p.about = "They share their harvest with everyone.")],
      ["Tunde Okafor", (p: PublicDesign) => (p.items[0].label = "Tunde Okafor's pear")],
      ["rosa@guest.example", (p: PublicDesign) => (p.about = "mail rosa@guest.example")],
      ["First leaves today", (p: PublicDesign) => (p.about = "First leaves today, we wrote")],
      ["Great uncle Bartholomew", (p: PublicDesign) => (p.about = "for Great uncle Bartholomew")],
      ["Grandma Rosa's back field", (p: PublicDesign) => (p.about = "found at Grandma Rosa's back field")],
      ["Grandma Ines", (p: PublicDesign) => (p.about = "from Grandma Ines")],
      ["I will keep the kettle warm for you", (p: PublicDesign) => (p.about = "I will keep the kettle warm for you")],
    ] as [string, (p: PublicDesign) => void][]) {
      const { docs, pub } = clean();
      put(pub);
      expect(leaks(pub, docs), secret).toContain(secret);
    }
  });

  it("finds link keys, emails nobody listed, and fields that must never be there", () => {
    const { docs, pub } = clean();
    pub.about = "my link is Abcdefghij0123456789xyz1 and a@b.org";
    const found = leaks(pub, docs, ["Abcdefghij0123456789xyz1"]);
    expect(found).toEqual(expect.arrayContaining(["Abcdefghij0123456789xyz1", "a@b.org"]));
    const bad = { ...pub, land: { ...pub.land, lat: 1, places: [] } } as unknown as PublicDesign;
    expect(leaks(bad, docs)).toEqual(expect.arrayContaining(["field: lat", "field: places"]));
  });

  it("does not trip on words that only contain a short name", () => {
    const docs = richDocs();
    docs.plan.items[0].label = "Johnson's pear tree and the saraband willow";
    expect(leaks(publicCopy(docs, shared()), docs)).toEqual([]);
  });
});

/* ---------------- over real HTTP ---------------- */

interface Reply {
  status: number;
  body: any;
  headers: Headers;
  bytes: Uint8Array;
}
let ipCounter = 0;
// a small real picture, 800 by 600, as the upload declares
const PNG = pngOf(800, 600);

class Browser {
  jar = new Map<string, string>();
  ip = `10.4.0.${++ipCounter}`;
  constructor(private base: string) {}
  async raw(method: string, url: string, opts: { sid?: string | null; type?: string; body?: BodyInit; json?: unknown } = {}): Promise<Reply> {
    const headers: Record<string, string> = { "x-forwarded-for": this.ip };
    if (opts.sid) headers["x-wedding"] = opts.sid;
    if (this.jar.size) headers.cookie = Array.from(this.jar).map(([k, v]) => `${k}=${v}`).join("; ");
    let body = opts.body;
    if (opts.json !== undefined) {
      body = JSON.stringify(opts.json);
      headers["content-type"] = "application/json";
    }
    if (opts.type) headers["content-type"] = opts.type;
    const res = await fetch(this.base + url, { method, headers, body, redirect: "manual" });
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(";");
      const i = pair.indexOf("=");
      this.jar.set(pair.slice(0, i), decodeURIComponent(pair.slice(i + 1)));
    }
    const bytes = new Uint8Array(await res.arrayBuffer());
    let json: any = null;
    try {
      json = JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      /* picture bytes */
    }
    return { status: res.status, body: json, headers: res.headers, bytes };
  }
  create(extra: Record<string, unknown> = {}) {
    return this.raw("POST", "/api/w", { json: { a: { word: "Goddess", name: "Sarah" }, b: { word: "God" }, kind: "land", name: "Hill Farm", ...extra } });
  }
  do(sid: string, step: Record<string, unknown>) {
    return this.raw("POST", "/api/w/do", { sid, json: step });
  }
  share(sid: string | null, body: Record<string, unknown>) {
    return this.raw("POST", "/api/w/share", { sid, json: body });
  }
  upload(sid: string, bytes: Uint8Array) {
    return this.raw("POST", "/api/w/image?w=800&h=600", { sid, type: "image/png", body: bytes as unknown as BodyInit });
  }
}

const tree = (label: string, x = 10, y = 10) => ({ step: "item.add", item: { role: "orchard", label, at: { x, y }, qty: 1, when: "day", gift: { open: false } } });

function setup(limits: Record<string, number> = {}, wrap: (s: WeddingStore) => WeddingStore = (s) => s) {
  const ctx = {
    server: undefined as unknown as ReturnType<ReturnType<typeof express>["listen"]>,
    base: "",
    store: memoryStore() as WeddingStore,
    handle: undefined as unknown as WeddingHandle,
    clock: T0,
    mails: [] as Mail[],
  };
  beforeAll(async () => {
    const app = express();
    // as in the real server: one proxy in front, so the test browsers' addresses come from X-Forwarded-For
    app.set("trust proxy", 1);
    ctx.handle = registerWeddingRoutes(app, {
      store: wrap(ctx.store),
      now: () => ctx.clock,
      limits: { create: 1000, give: 1000, mail: 1000, report: 1000, steps: 100000, stepsPartner: 100000, stepsGuest: 100000, stepsAddr: 100000, image: 1000, share: 1000, shareAddr: 1000, spaceRead: 100000, spaceReport: 1000, ...limits },
      mailer: async (m) => {
        ctx.mails.push(m);
        return true;
      },
    });
    ctx.server = app.listen(0);
    await new Promise((r) => ctx.server.once("listening", r));
    ctx.base = `http://127.0.0.1:${(ctx.server.address() as import("net").AddressInfo).port}`;
  });
  afterAll(() => ctx.server.close());
  /** a new land design with a tree in it */
  const land = async (tag: string) => {
    const b = new Browser(ctx.base);
    const made = await b.create();
    const sid = made.body.sid as string;
    await b.do(sid, tree(tag));
    return { b, sid, made, wid: made.body.view.plan.id as string };
  };
  return { ctx, land };
}

const keysUnder = async (store: WeddingStore, prefix: string) => (await store.list(prefix)).sort();

describe("sharing, renewing and making private", () => {
  const { ctx, land } = setup();

  it("shares a land design, and the public can read it with no session and no cookie", async () => {
    const { b, sid } = await land("the pear by the pond");
    const r = await b.share(sid, { title: "Hill Farm food forest", about: "Our first year.", by: "A friend of the land" });
    expect(r.status).toBe(200);
    const id = r.body.view.plan.shared.id as string;
    expect(COMMONS_ID.test(id)).toBe(true);
    expect(r.body.view.plan.shared).toMatchObject({ title: "Hill Farm food forest", picture: false });

    const stranger = new Browser(ctx.base);
    const got = await stranger.raw("GET", `/api/space/designs/${id}`);
    expect(got.status).toBe(200);
    expect(got.headers.get("cache-control")).toBe("no-cache");
    expect(got.headers.getSetCookie()).toEqual([]);
    expect(stranger.jar.size).toBe(0);
    expect(got.body).toMatchObject({ id, kind: "land", title: "Hill Farm food forest", about: "Our first year.", by: "A friend of the land", picture: false });
    expect(got.body.items.map((i: any) => i.label)).toContain("the pear by the pond");
    expect(JSON.stringify(got.body)).not.toContain("Sarah");

    const list = await stranger.raw("GET", "/api/space/designs");
    expect(list.status).toBe(200);
    expect(list.headers.get("cache-control")).toBe("no-cache");
    expect(list.headers.getSetCookie()).toEqual([]);
    expect(list.body.designs.map((d: any) => d.id)).toContain(id);
    const line = list.body.designs.find((d: any) => d.id === id);
    expect(line.thumb.marks.length).toBeGreaterThan(0);
    expect(JSON.stringify(list.body)).not.toContain("Sarah");
  });

  it("renews with the same id and a newer time, and the copy does not follow later changes by itself", async () => {
    const { b, sid } = await land("the first pear");
    const first = await b.share(sid, { title: "Renewal test" });
    const id = first.body.view.plan.shared.id;
    ctx.clock += DAY;
    await b.do(sid, tree("the second pear", 30, 30));
    const still = await b.raw("GET", `/api/space/designs/${id}`);
    expect(still.body.items).toHaveLength(1);
    const again = await b.share(sid, { title: "Renewal test, again" });
    expect(again.body.view.plan.shared.id).toBe(id);
    expect(again.body.view.plan.shared.at).toBe(first.body.view.plan.shared.at);
    expect(again.body.view.plan.shared.renewedAt).not.toBe(first.body.view.plan.shared.renewedAt);
    const now = await b.raw("GET", `/api/space/designs/${id}`);
    expect(now.body.items).toHaveLength(2);
    expect(now.body.title).toBe("Renewal test, again");
    const list = await b.raw("GET", "/api/space/designs?q=renewal");
    expect(list.body.designs.filter((d: any) => d.id === id)).toHaveLength(1);
  });

  it("copies the ground picture only when it is ticked, and removes it when it is unticked", async () => {
    const { b, sid, wid } = await land("a pear");
    await b.upload(sid, PNG);
    const off = await b.share(sid, { title: "No picture", picture: false });
    const id = off.body.view.plan.shared.id;
    expect(await ctx.store.getBytes(pictureKey(id))).toBeNull();
    expect((await b.raw("GET", `/api/space/designs/${id}/picture`)).status).toBe(404);
    expect((await b.raw("GET", `/api/space/designs/${id}`)).body.land.image).toBeUndefined();

    const on = await b.share(sid, { title: "With picture", picture: true });
    expect(on.body.view.plan.shared.picture).toBe(true);
    const pic = await new Browser(ctx.base).raw("GET", `/api/space/designs/${id}/picture`);
    expect(pic.status).toBe(200);
    expect(pic.headers.get("content-type")).toContain("image/png");
    expect(pic.headers.get("x-content-type-options")).toBe("nosniff");
    expect(pic.headers.getSetCookie()).toEqual([]);
    expect(Array.from(pic.bytes)).toEqual(Array.from(PNG));
    const copy = (await b.raw("GET", `/api/space/designs/${id}`)).body;
    expect(copy.picture).toBe(true);
    expect(copy.land.image).toMatchObject({ pxW: 800, pxH: 600 });
    // the picture's private id is not in the public copy
    expect(JSON.stringify(copy)).not.toContain(on.body.view.plan.land.image.id);
    void wid;

    const unticked = await b.share(sid, { title: "No picture again", picture: false });
    expect(unticked.body.view.plan.shared.picture).toBe(false);
    expect(await ctx.store.getBytes(pictureKey(id))).toBeNull();
    expect((await b.raw("GET", `/api/space/designs/${id}/picture`)).status).toBe(404);
  });

  it("is off the shelf the moment it is private, for a browser that already holds the list", async () => {
    const { b, sid } = await land("a pear");
    const id = (await b.share(sid, { title: "Taken back in a worry" })).body.view.plan.shared.id;
    const url = `${ctx.base}/api/space/designs?q=worry`;
    const ask = (etag: string) => fetch(url, { headers: { "if-none-match": etag, "cache-control": "max-age=0" } });
    const held = await fetch(url);
    const etag = held.headers.get("etag")!;
    // what makes a real browser ask again: with a max-age here it would show the list it holds
    expect(held.headers.get("cache-control")).toBe("no-cache");
    expect((await held.json()).designs.map((d: any) => d.id)).toEqual([id]);
    // nothing changed: a 304, with nothing to carry
    expect((await ask(etag)).status).toBe(304);
    await b.share(sid, { off: true });
    const after = await ask(etag);
    expect(after.status).toBe(200);
    expect((await after.json()).designs).toEqual([]);
  });

  it("finds a design by title, signature or ecoregion, with or without its accents", async () => {
    const { b, sid } = await land("a pear");
    const id = (await b.share(sid, { title: "Hawthorn Caf\u00e9 \u00d1and\u00fa", by: "Mar\u00eda Jos\u00e9" })).body.view.plan.shared.id;
    const found = async (q: string) => (await b.raw("GET", `/api/space/designs?q=${encodeURIComponent(q)}`)).body.designs.map((d: any) => d.id);
    // the last two: a phone that sends the accent as its own letter, and capitals
    for (const q of ["cafe", "Caf\u00e9", "nandu", "maria jose", "Mar\u00eda", "Cafe\u0301", "HAWTHORN"]) expect(await found(q), q).toEqual([id]);
    expect(await found("no such grove")).toEqual([]);
    // letters of their own, which carry no mark to take off
    const other = await land("a plum");
    const north = (await other.b.share(other.sid, { title: "\u00d8ster Stra\u00dfe", by: "\u0141ucja \u00c6gir" })).body.view.plan.shared.id;
    for (const q of ["oster", "strasse", "\u00d8STER", "Stra\u00dfe", "lucja", "aegir"]) expect(await found(q), q).toEqual([north]);
  });

  it("makes a design private again: copy, picture and index line all go", async () => {
    const { b, sid } = await land("a pear");
    await b.upload(sid, PNG);
    const r = await b.share(sid, { title: "Going private", picture: true });
    const id = r.body.view.plan.shared.id;
    const off = await b.share(sid, { off: true });
    expect(off.status).toBe(200);
    expect(off.body.view.plan.shared).toBeUndefined();
    const stranger = new Browser(ctx.base);
    expect((await stranger.raw("GET", `/api/space/designs/${id}`)).status).toBe(404);
    expect((await stranger.raw("GET", `/api/space/designs/${id}/picture`)).status).toBe(404);
    expect((await stranger.raw("GET", "/api/space/designs")).body.designs.some((d: any) => d.id === id)).toBe(false);
    expect(await keysUnder(ctx.store, `weddings/commons/designs/${id}`)).toEqual([]);
    // off again, with nothing shared, is fine
    expect((await b.share(sid, { off: true })).status).toBe(200);
  });

  it("refuses a design whose label holds a partner's name until that name is the signature", async () => {
    const { b, sid } = await land("Sarah's pear");
    const refused = await b.share(sid, { title: "Hill Farm" });
    expect(refused.status).toBe(422);
    expect(refused.body).toEqual({ error: "private", found: ["Sarah"] });
    expect((await b.raw("GET", "/api/space/designs?q=hill")).body.designs.some((d: any) => d.title === "Hill Farm" && d.by === undefined)).toBe(false);
    const ok = await b.share(sid, { title: "Hill Farm", by: "Sarah" });
    expect(ok.status).toBe(200);
    expect(ok.body.view.plan.shared.by).toBe("Sarah");
  });

  it("refuses bad bodies and a resting design", async () => {
    const { b, sid, wid } = await land("a pear");
    expect((await b.share(sid, { title: "ab" })).status).toBe(400);
    expect((await b.share(sid, { title: "x".repeat(81) })).status).toBe(400);
    expect((await b.share(sid, { title: "Fine title", about: "x".repeat(601) })).status).toBe(400);
    expect((await b.share(sid, { title: "Fine title", by: "x".repeat(61) })).status).toBe(400);
    expect((await b.share(sid, { title: "https://example.org" })).status).toBe(400);
    expect((await b.share(sid, {})).status).toBe(400);
    expect((await b.share(null, { title: "Fine title" })).status).toBe(403);
    await ctx.handle.repo.mutate(wid, (d) => ({ docs: { ...d, priv: { ...d.priv, disabled: true, v: d.priv.v + 1 } }, touched: ["priv"], result: null }));
    const resting = await b.share(sid, { title: "Fine title" });
    expect(resting.status).toBe(423);
  });

  it("does not let an elder, a guest or a household share", async () => {
    const b = new Browser(ctx.base);
    const made = await b.create({ kind: undefined, name: undefined });
    const sid = made.body.sid as string;
    await b.do(sid, tree("a pear"));
    await b.do(sid, { step: "guestLink.set", on: true });
    const hh = await b.do(sid, { step: "household.add", name: "The Larsens", praise: "They share." });
    const links = (await b.raw("GET", "/api/w/links", { sid })).body;
    for (const key of [links.elder, links.guest, links.households[hh.body.id]]) {
      const other = new Browser(ctx.base);
      const opened = await other.raw("POST", "/api/w/open", { json: { key } });
      expect(opened.status).toBe(200);
      expect((await other.share(opened.body.sid, { title: "Not mine to share" })).status).toBe(403);
      expect((await other.share(opened.body.sid, { off: true })).status).toBe(403);
    }
    // and none of that left anything public
    expect((await b.raw("GET", "/api/space/designs?q=not mine")).body.designs).toEqual([]);
  });

  it("shares a wedding's land design only: nothing of the rite or its people", async () => {
    const b = new Browser(ctx.base);
    const made = await b.create({ kind: undefined, name: undefined, a: { word: "God", name: "John" }, b: { word: "Goddess", name: "Sarah" } });
    const sid = made.body.sid as string;
    await b.do(sid, tree("the pear"));
    await b.do(sid, { step: "household.add", name: "The Larsens", praise: "They share their harvest with everyone." });
    await b.do(sid, { step: "journal.add", text: "First leaves today" });
    const r = await b.share(sid, { title: "A wedding's land" });
    expect(r.status).toBe(200);
    const copy = (await b.raw("GET", `/api/space/designs/${r.body.view.plan.shared.id}`)).body;
    expect(copy.kind).toBe("wedding");
    const text = JSON.stringify(copy);
    for (const s of ["John", "Sarah", "Larsen", "harvest", "First leaves"]) expect(text).not.toContain(s);
  });
});

describe("the share limit", () => {
  const { ctx, land } = setup({ share: 3 });
  it("stops the fourth share in an hour for one design, and not for another", async () => {
    const { b, sid } = await land("a pear");
    for (let i = 0; i < 3; i++) expect((await b.share(sid, { title: `Try number ${i}` })).status).toBe(200);
    expect((await b.share(sid, { title: "Try number 4" })).status).toBe(429);
    const other = await land("a plum");
    expect((await other.b.share(other.sid, { title: "Someone else" })).status).toBe(200);
    void ctx;
  });
});

describe("deleting a design removes its public copy", () => {
  const { ctx, land } = setup();

  it("at once, when the other partner never joined", async () => {
    const { b, sid } = await land("a pear");
    await b.upload(sid, PNG);
    const r = await b.share(sid, { title: "Soon gone", picture: true });
    const id = r.body.view.plan.shared.id;
    expect((await b.raw("GET", `/api/space/designs/${id}`)).status).toBe(200);
    const del = await b.do(sid, { step: "delete.ask" });
    expect(del.body).toEqual({ deleted: true });
    expect((await b.raw("GET", `/api/space/designs/${id}`)).status).toBe(404);
    expect(await keysUnder(ctx.store, `weddings/commons/designs/${id}`)).toEqual([]);
    expect((await b.raw("GET", "/api/space/designs")).body.designs.some((d: any) => d.id === id)).toBe(false);
  });

  it("when the three days are up (the sweep, or the next time anyone asks)", async () => {
    const b = new Browser(ctx.base);
    const made = await b.create({ kind: undefined, name: undefined });
    const sid = made.body.sid as string;
    const wid = made.body.view.plan.id as string;
    await ctx.handle.repo.mutate(wid, (d) => ({ docs: { ...d, plan: { ...d.plan, couple: { ...d.plan.couple, seats: { ...d.plan.couple.seats, b: { ...d.plan.couple.seats.b, joined: true } } } } }, touched: ["plan"], result: null }));
    await b.do(sid, tree("a pear"));
    const id = (await b.share(sid, { title: "Waits three days" })).body.view.plan.shared.id;
    const ask = await b.do(sid, { step: "delete.ask" });
    expect(ask.status).toBe(200);
    expect((await b.raw("GET", `/api/space/designs/${id}`)).status).toBe(200);
    ctx.clock += 4 * DAY;
    expect(await ctx.handle.repo.load(wid)).toBeNull();
    expect((await b.raw("GET", `/api/space/designs/${id}`)).status).toBe(404);
    expect((await b.raw("GET", "/api/space/designs")).body.designs.some((d: any) => d.id === id)).toBe(false);
    expect(await keysUnder(ctx.store, `weddings/${wid}/`)).toEqual([]);
  });
});

describe("the index under racing writes", () => {
  // every write to the index is slow and a little random, so unqueued writers would trample each other
  const slow = (s: WeddingStore): WeddingStore => ({
    ...s,
    async put(key, body) {
      if (key === INDEX_KEY) await new Promise((r) => setTimeout(r, Math.random() * 25));
      return s.put(key, body);
    },
    async get(key) {
      const v = await s.get(key);
      if (key === INDEX_KEY) await new Promise((r) => setTimeout(r, Math.random() * 10));
      return v;
    },
  });
  const { ctx, land } = setup({}, slow);

  it("keeps every line when eight designs are shared at the same moment", async () => {
    const mine = await Promise.all(Array.from({ length: 8 }, (_, i) => land(`pear ${i}`)));
    const done = await Promise.all(mine.map((m, i) => m.b.share(m.sid, { title: `Racer number ${i}` })));
    expect(done.every((r) => r.status === 200)).toBe(true);
    const ids = done.map((r) => r.body.view.plan.shared.id as string);
    const stored = JSON.parse((await ctx.store.get(INDEX_KEY))!).designs.map((d: any) => d.id);
    for (const id of ids) expect(stored).toContain(id);
    // and the same moment again, half of them going private
    await Promise.all(mine.map((m, i) => (i % 2 ? m.b.share(m.sid, { off: true }) : m.b.share(m.sid, { title: `Racer renewed ${i}` }))));
    const after = JSON.parse((await ctx.store.get(INDEX_KEY))!).designs.map((d: any) => d.id);
    ids.forEach((id, i) => expect(after.includes(id), `${i}`).toBe(i % 2 === 0));
    expect(new Set(after).size).toBe(after.length);
  });

  it("makes one public id when both partners press share together", async () => {
    const { b, sid } = await land("a pear");
    const [x, y] = await Promise.all([b.share(sid, { title: "Both pressed" }), b.share(sid, { title: "Both pressed" })]);
    expect(x.body.view.plan.shared.id).toBe(y.body.view.plan.shared.id);
    expect(await keysUnder(ctx.store, `weddings/commons/designs/${x.body.view.plan.shared.id}`)).toHaveLength(1);
  });
});

describe("the public routes", () => {
  const { ctx, land } = setup({ spaceRead: 12, spaceReport: 5 });

  it("check every id before the store is touched", async () => {
    const calls: string[] = [];
    const orig = ctx.store.get.bind(ctx.store);
    ctx.store.get = async (k) => {
      calls.push(k);
      return orig(k);
    };
    const b = new Browser(ctx.base);
    for (const id of ["short", "..%2F..%2Fsecret", "abcdefghijklm", "abc%20defghijk", "abcdefghij.k", "weddings"]) {
      for (const tail of ["", "/picture"]) {
        const r = await b.raw("GET", `/api/space/designs/${id}${tail}`);
        expect(r.status, id).toBe(404);
        expect(r.headers.get("cache-control")).toBe("no-store");
      }
      expect((await b.raw("POST", `/api/space/designs/${id}/report`, { json: { reason: "x" } })).status).toBe(404);
    }
    expect(calls.filter((k) => k.includes("commons/designs"))).toEqual([]);
    ctx.store.get = orig;
  });

  it("filter by climate, kind and words, 24 a page, and refuse nonsense", async () => {
    const b = new Browser(ctx.base);
    const bad = await b.raw("GET", "/api/space/designs?climate=lava");
    expect(bad.status).toBe(400);
    expect((await b.raw("GET", "/api/space/designs?page=abc")).status).toBe(400);
    expect((await b.raw("GET", "/api/space/designs?kind=pond")).status).toBe(400);
    const one = await land("a quince");
    await one.b.share(one.sid, { title: "Quince corner" });
    const hit = await b.raw("GET", "/api/space/designs?q=QUINCE&kind=land");
    expect(hit.body.designs.map((d: any) => d.title)).toEqual(["Quince corner"]);
    const miss = await b.raw("GET", "/api/space/designs?climate=arid&q=quince");
    expect(miss.body).toMatchObject({ designs: [], total: 0, page: 1 });
  });

  it("limits reads per address", async () => {
    const b = new Browser(ctx.base);
    const results: number[] = [];
    for (let i = 0; i < 14; i++) results.push((await b.raw("GET", "/api/space/designs")).status);
    expect(results.slice(0, 12).every((s) => s === 200)).toBe(true);
    expect(results.slice(12)).toEqual([429, 429]);
  });

  it("takes reports, five an hour per address, tells Rye, and never takes the design down", async () => {
    const owner = await land("a pear");
    const id = (await owner.b.share(owner.sid, { title: "Reported one" })).body.view.plan.shared.id;
    const b = new Browser(ctx.base);
    ctx.mails.length = 0;
    const first = await b.raw("POST", `/api/space/designs/${id}/report`, { json: { reason: "This is not a design" } });
    expect(first.status).toBe(200);
    expect(first.headers.getSetCookie()).toEqual([]);
    await ctx.handle.settled();
    expect(ctx.mails).toHaveLength(1);
    expect(ctx.mails[0].text).toContain(id);
    expect(ctx.mails[0].text).toContain("This is not a design");
    expect(ctx.mails[0].text).not.toContain("Sarah");
    expect((await b.raw("POST", `/api/space/designs/${id}/report`, { json: { reason: "" } })).status).toBe(400);
    for (let i = 0; i < 4; i++) expect((await b.raw("POST", `/api/space/designs/${id}/report`, { json: { reason: `again ${i}` } })).status).toBe(200);
    expect((await b.raw("POST", `/api/space/designs/${id}/report`, { json: { reason: "one too many" } })).status).toBe(429);
    expect((await new Browser(ctx.base).raw("GET", `/api/space/designs/${id}`)).status).toBe(200);
    // a report on a design that is not there is not mailed
    ctx.mails.length = 0;
    expect((await new Browser(ctx.base).raw("POST", "/api/space/designs/zzzzzzzzzzzz/report", { json: { reason: "x" } })).status).toBe(404);
    await ctx.handle.settled();
    expect(ctx.mails).toHaveLength(0);
  });

  it("keeps the store's keys to the commons folder", async () => {
    const keys = await ctx.store.list("weddings/commons/");
    expect(keys.every((k) => k === INDEX_KEY || /^weddings\/commons\/designs\/[A-Za-z0-9_-]{12}\.(json|img)$/.test(k) || /^weddings\/commons\/owners\/[A-Za-z0-9_-]{12}\.json$/.test(k))).toBe(true);
    expect(designKey("abcdefghijkl")).toBe("weddings/commons/designs/abcdefghijkl.json");
  });
});

/* ---------------- taking a reported design down ---------------- */

const textOf = (r: Reply) => new TextDecoder().decode(r.bytes);

describe("taking a reported design down", () => {
  const { ctx, land } = setup();

  /** share a design, report it, and hand back what Rye's mail carries */
  async function reported(tag: string, extra: Record<string, unknown> = {}) {
    const mine = await land(tag);
    const id = (await mine.b.share(mine.sid, { title: "Hill Farm", ...extra })).body.view.plan.shared.id as string;
    ctx.mails.length = 0;
    const stranger = new Browser(ctx.base);
    expect((await stranger.raw("POST", `/api/space/designs/${id}/report`, { json: { reason: "Not a design" } })).status).toBe(200);
    await ctx.handle.settled();
    expect(ctx.mails).toHaveLength(1);
    const link = /Take it down: (\S+)/.exec(ctx.mails[0].text)?.[1];
    expect(link).toBeTruthy();
    const url = new URL(link!);
    return { ...mine, id, mail: ctx.mails[0], path: url.pathname + url.search, token: url.searchParams.get("t")! };
  }
  const me = async (r: { b: Browser; sid: string }) => (await r.b.raw("GET", "/api/w/me", { sid: r.sid })).body;

  it("puts one signed link in the report mail, and no wedding id or name", async () => {
    const r = await reported("a pear");
    expect(r.path.startsWith("/api/space/takedown?t=")).toBe(true);
    expect(await readTakedown(r.token)).toEqual({ id: r.id });
    expect(r.mail.text).not.toContain(r.wid);
    expect(r.mail.text).not.toContain("Sarah");
    expect(r.mail.text.match(/takedown\?t=/g)).toHaveLength(1);
  });

  it("shows a page on GET and changes nothing", async () => {
    const r = await reported("a pear");
    const before = await ctx.store.list("weddings/commons/");
    const page = await new Browser(ctx.base).raw("GET", r.path);
    expect(page.status).toBe(200);
    expect(page.headers.get("cache-control")).toBe("no-store");
    expect(page.headers.get("content-type")).toContain("text/html");
    expect(textOf(page)).toContain("Take this shared design down?");
    expect(textOf(page)).toContain("Hill Farm");
    expect(textOf(page)).toContain('method="post"');
    expect(textOf(page)).not.toContain(r.wid);
    expect(await ctx.store.list("weddings/commons/")).toEqual(before);
    expect((await new Browser(ctx.base).raw("GET", `/api/space/designs/${r.id}`)).status).toBe(200);
    expect((await me(r)).plan.shared.id).toBe(r.id);
  });

  it("takes the copy, its picture and its line down on POST, and leaves the design itself as it was", async () => {
    const r = await reported("the pear by the pond");
    await r.b.upload(r.sid, PNG);
    await r.b.share(r.sid, { title: "Hill Farm", picture: true });
    expect((await new Browser(ctx.base).raw("GET", `/api/space/designs/${r.id}/picture`)).status).toBe(200);
    const treesBefore = (await me(r)).plan.items.map((i: any) => i.label);

    const done = await new Browser(ctx.base).raw("POST", r.path);
    expect(done.status).toBe(200);
    expect(textOf(done)).toContain("The public copy is down");
    const stranger = new Browser(ctx.base);
    expect((await stranger.raw("GET", `/api/space/designs/${r.id}`)).status).toBe(404);
    expect((await stranger.raw("GET", `/api/space/designs/${r.id}/picture`)).status).toBe(404);
    expect((await stranger.raw("GET", "/api/space/designs")).body.designs.some((d: any) => d.id === r.id)).toBe(false);
    expect(await keysUnder(ctx.store, `weddings/commons/designs/${r.id}`)).toEqual([]);
    expect(await ctx.store.get(ownerKey(r.id))).toBeNull();

    // the design is as it was, no longer marked shared, and its people are told in a private note
    const after = await me(r);
    expect(after.plan.shared).toBeUndefined();
    expect(after.plan.items.map((i: any) => i.label)).toEqual(treesBefore);
    const notes = after.after.journal.filter((j: any) => j.text === TAKEN_DOWN);
    expect(notes).toHaveLength(1);
    expect(notes[0].private).toBe(true);
    expect(TAKEN_DOWN).toBe("This design is no longer shared. If you wonder why, write to me, Rye.");

    // pressing it again is kind, and adds nothing
    const again = await new Browser(ctx.base).raw("POST", r.path);
    expect(again.status).toBe(200);
    expect(textOf(again)).toContain("already down");
    expect(((await me(r)).after.journal as any[]).filter((j) => j.text === TAKEN_DOWN)).toHaveLength(1);
  });

  it("never sends that note to an elder, a guest or a household", async () => {
    const r = await reported("a pear");
    // a land design has a circle only once it calls a planting day
    await r.b.do(r.sid, { step: "plan.plantingDay", on: true });
    await r.b.do(r.sid, { step: "guestLink.set", on: true });
    const hh = await r.b.do(r.sid, { step: "household.add", name: "The Larsens", praise: "They share." });
    const links = (await r.b.raw("GET", "/api/w/links", { sid: r.sid })).body;
    await new Browser(ctx.base).raw("POST", r.path);
    for (const key of [links.elder, links.guest, links.households[hh.body.id]]) {
      const other = new Browser(ctx.base);
      const opened = await other.raw("POST", "/api/w/open", { json: { key } });
      const view = (await other.raw("GET", "/api/w/me", { sid: opened.body.sid })).body;
      expect(JSON.stringify(view)).not.toContain("no longer shared");
      expect(view.plan.shared).toBeUndefined();
    }
  });

  it("does nothing for a tampered, an expired, a wrong-purpose or a made-up link", async () => {
    const r = await reported("a pear");
    const stranger = new Browser(ctx.base);
    const flipped = r.token.slice(0, -2) + (r.token.slice(-2) === "AA" ? "BB" : "AA");
    const expired = await signTakedown(r.id, 1);
    for (const t of [flipped, expired, "", "nonsense", `${r.token}x`]) {
      const url = `/api/space/takedown?t=${encodeURIComponent(t)}`;
      expect((await stranger.raw("GET", url)).status, `GET ${t.slice(-6)}`).toBe(404);
      expect((await stranger.raw("POST", url)).status, `POST ${t.slice(-6)}`).toBe(404);
    }
    expect(await readTakedown(expired)).toBeNull();
    expect(await readTakedown(flipped)).toBeNull();
    // a good link for some other design that is not there takes down nothing of this one
    const other = await signTakedown("zzzzzzzzzzzz");
    const gone = await stranger.raw("POST", `/api/space/takedown?t=${encodeURIComponent(other)}`);
    expect(gone.status).toBe(200);
    expect(textOf(gone)).toContain("already down");
    expect((await stranger.raw("GET", "/api/space/designs")).body.designs.some((d: any) => d.id === r.id)).toBe(true);
    expect((await me(r)).plan.shared.id).toBe(r.id);
    // a session cookie is not a take-down link
    const cookie = Array.from(r.b.jar.values())[0];
    expect((await stranger.raw("POST", `/api/space/takedown?t=${encodeURIComponent(cookie)}`)).status).toBe(404);
  });

  it("keeps a private owner record beside each public copy, holding only the design's id, and never serves it", async () => {
    const mine = await land("a pear");
    const id = (await mine.b.share(mine.sid, { title: "Owner record" })).body.view.plan.shared.id as string;
    expect(JSON.parse((await ctx.store.get(ownerKey(id)))!)).toEqual({ wid: mine.wid });
    expect(ownerKey(id)).toBe(`weddings/commons/owners/${id}.json`);

    const stranger = new Browser(ctx.base);
    const answers = [
      await stranger.raw("GET", "/api/space/designs"),
      await stranger.raw("GET", `/api/space/designs/${id}`),
      await stranger.raw("GET", `/api/space/designs/${id}/picture`),
      await stranger.raw("GET", `/api/space/owners/${id}`),
      await stranger.raw("GET", `/api/space/designs/${id}/owner`),
      await stranger.raw("POST", `/api/space/designs/${id}/report`, { json: { reason: "x" } }),
      await stranger.raw("GET", `/api/space/takedown?t=${encodeURIComponent(await signTakedown(id))}`),
    ];
    for (const a of answers) expect(textOf(a)).not.toContain(mine.wid);
    expect(answers[3].status).toBe(404);
    // the index and the public copies name no owner
    expect(await ctx.store.get(INDEX_KEY)).not.toContain(mine.wid);
    expect(await ctx.store.get(designKey(id))).not.toContain(mine.wid);
  });

  it("removes the owner record when a design is made private, and when it is deleted", async () => {
    const a = await land("a pear");
    const id = (await a.b.share(a.sid, { title: "Going private" })).body.view.plan.shared.id as string;
    expect(await ctx.store.get(ownerKey(id))).not.toBeNull();
    await a.b.share(a.sid, { off: true });
    expect(await ctx.store.get(ownerKey(id))).toBeNull();

    const b = await land("a plum");
    const id2 = (await b.b.share(b.sid, { title: "Going away" })).body.view.plan.shared.id as string;
    expect(await ctx.store.get(ownerKey(id2))).not.toBeNull();
    expect((await b.b.do(b.sid, { step: "delete.ask" })).status).toBe(200);
    expect(await ctx.store.get(ownerKey(id2))).toBeNull();
    expect(await ctx.store.get(designKey(id2))).toBeNull();
  });

  it("ends the note when the design is shared again", async () => {
    const r = await reported("a pear");
    await new Browser(ctx.base).raw("POST", r.path);
    expect(((await me(r)).after.journal as any[]).some((j) => j.text === TAKEN_DOWN)).toBe(true);
    const again = await r.b.share(r.sid, { title: "Hill Farm, better" });
    expect(again.status).toBe(200);
    expect(((await me(r)).after.journal as any[]).some((j) => j.text === TAKEN_DOWN)).toBe(false);
  });

  it("still takes a copy down when it has no owner record (a design shared before the records began)", async () => {
    const r = await reported("a pear");
    await ctx.store.del(ownerKey(r.id));
    const done = await new Browser(ctx.base).raw("POST", r.path);
    expect(done.status).toBe(200);
    expect((await new Browser(ctx.base).raw("GET", `/api/space/designs/${r.id}`)).status).toBe(404);
    // it cannot find the design to mark, so the design keeps saying it is shared until its people make it private
    expect((await me(r)).plan.shared.id).toBe(r.id);
  });
});

/* ---------------- a link to a shared design says its name ---------------- */

describe("the head of a shared design's page", () => {
  const { ctx, land } = setup();
  let dist = "";
  let base = "";
  let pages: ReturnType<ReturnType<typeof express>["listen"]>;
  beforeAll(async () => {
    dist = fs.mkdtempSync(path.join(os.tmpdir(), "commons-head-"));
    fs.writeFileSync(path.join(dist, "index.html"), fs.readFileSync(path.resolve(import.meta.dirname, "../../client/index.html"), "utf-8"));
    const app = express();
    serveStatic(app, { known: ctx.handle.shared, distDir: dist });
    pages = app.listen(0);
    await new Promise((r) => pages.once("listening", r));
    base = `http://127.0.0.1:${(pages.address() as import("net").AddressInfo).port}`;
  });
  afterAll(() => {
    pages.close();
    fs.rmSync(dist, { recursive: true, force: true });
  });
  const page = async (id: string) => {
    const html = await (await fetch(`${base}/space/d/${id}`)).text();
    return { html, title: /<title>([^<]*)<\/title>/.exec(html)?.[1], og: /property="og:title" content="([^"]*)"/.exec(html)?.[1], about: /name="description" content="([^"]*)"/.exec(html)?.[1] };
  };

  it("carries its title and words as they were typed, and never its signature", async () => {
    const { b, sid } = await land("a pear");
    const typed = "Hill $' farm $& <b>orchard</b>";
    const id = (await b.share(sid, { title: typed, about: "Our first year on the hill.", by: "A friend of the land" })).body.view.plan.shared.id;
    const p = await page(id);
    expect(p.title).toBe("Hill $' farm $&amp; &lt;b&gt;orchard&lt;/b&gt; \u00b7 Space of Love");
    expect(p.og).toBe(p.title);
    expect(p.about).toMatch(/^Our first year on the hill\. A land design shared in Space of Love/);
    expect(p.html).not.toContain("<b>orchard");
    expect(p.html).not.toContain("A friend of the land");
    // words typed with no full stop get one, so the next sentence stands apart
    await b.share(sid, { title: typed, about: "A home for bees and us" });
    expect((await page(id)).about).toMatch(/^A home for bees and us\. A land design shared/);
  });

  it("drops the name from the very next page once it is private", async () => {
    const { b, sid } = await land("a pear");
    const id = (await b.share(sid, { title: "Meadow of the two pears" })).body.view.plan.shared.id;
    expect((await page(id)).title).toContain("Meadow of the two pears");
    expect(await ctx.handle.shared.head(id)).toEqual({ title: "Meadow of the two pears" });
    await b.share(sid, { off: true });
    expect((await page(id)).html).not.toContain("two pears");
    expect(await ctx.handle.shared.head(id)).toBeNull();
    expect(await ctx.handle.shared.head("../../etc/passwd")).toBeNull();
  });

  it("drops the name while Rye's switch rests the design, and has it again when it wakes", async () => {
    const { b, sid, wid } = await land("a pear");
    const id = (await b.share(sid, { title: "Garden behind the mill" })).body.view.plan.shared.id;
    const flip = async (to: "off" | "on") => (await new Browser(ctx.base).raw("POST", `/api/w/switch?t=${encodeURIComponent(await signSwitch(wid))}&to=${to}`)).status;
    expect((await page(id)).title).toContain("Garden behind the mill");
    expect(await flip("off")).toBe(200);
    expect(await ctx.handle.shared.head(id)).toBeNull();
    expect((await page(id)).html).not.toContain("behind the mill");
    expect(await flip("on")).toBe(200);
    expect(await ctx.handle.shared.head(id)).toEqual({ title: "Garden behind the mill" });
  });

  it("drops the name when Rye takes the copy down", async () => {
    const { b, sid } = await land("a pear");
    const id = (await b.share(sid, { title: "Orchard of the long wall" })).body.view.plan.shared.id;
    expect((await page(id)).title).toContain("Orchard of the long wall");
    expect((await new Browser(ctx.base).raw("POST", `/api/space/takedown?t=${encodeURIComponent(await signTakedown(id))}`)).status).toBe(200);
    expect(await ctx.handle.shared.head(id)).toBeNull();
    expect((await page(id)).html).not.toContain("long wall");
  });

  it("asks for a name only when the design is there, so made-up ids cannot use up the names' budget", async () => {
    const asked: string[] = [];
    const app = express();
    const known = { design: async (id: string) => id === "AbCdEfGhIjKl", settlement: async () => false, head: async (id: string) => (asked.push(id), { title: "Hill Farm" }) };
    serveStatic(app, { known, distDir: dist });
    const server = app.listen(0);
    await new Promise((r) => server.once("listening", r));
    try {
      const at = `http://127.0.0.1:${(server.address() as import("net").AddressInfo).port}/space/d/`;
      for (const id of ["AAAAAAAAAAAA", "BBBBBBBBBBBB"]) expect((await fetch(at + id)).status).toBe(404);
      expect(asked).toEqual([]);
      expect(await (await fetch(`${at}AbCdEfGhIjKl`)).text()).toContain("<title>Hill Farm");
      expect(asked).toEqual(["AbCdEfGhIjKl"]);
    } finally {
      server.close();
    }
  });

  it("keeps the plain words when the store is late, fails, or has been asked too often", async () => {
    const yes = { design: async () => true, settlement: async () => true };
    const at = "/space/d/AbCdEfGhIjKl";
    expect(await sharedHead({ ...yes, head: () => new Promise(() => {}) }, { timeoutMs: 30 })(at)).toBeNull();
    expect(await sharedHead({ ...yes, head: async () => Promise.reject(new Error("store down")) })(at)).toBeNull();
    expect(await sharedHead(yes)(at)).toBeNull();
    let asked = 0;
    let clock = 0;
    const named = sharedHead({ ...yes, head: async () => (asked++, { title: "Hill Farm" }) }, { budget: 2, windowMs: 1000, now: () => clock });
    expect([await named(at), await named(at), await named(at)]).toEqual([{ title: "Hill Farm" }, { title: "Hill Farm" }, null]);
    // no other page asks at all
    expect(await named("/space/library")).toBeNull();
    expect(asked).toBe(2);
    clock = 1000;
    expect(await named(at)).toEqual({ title: "Hill Farm" });
  });
});
