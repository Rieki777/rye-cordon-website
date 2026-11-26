/*
 * The ground picture: POST /api/w/image and GET /api/w/image/:id, driven over
 * real HTTP against the memory store. Covers the happy path, what is refused,
 * who can see the picture, and every way the stored bytes get cleaned up.
 */

import express from "express";
import type { AddressInfo } from "net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { LIMITS, type Links } from "../../shared/wedding/types";
import { registerWeddingRoutes, type WeddingHandle } from "./index";
import { jpegOf, pngOf, webpOf } from "./imagefixtures";
import { groundKey } from "./repo";
import { memoryStore, type WeddingStore } from "./store";

const T0 = Date.parse("2026-11-25T10:00:00.000Z");
const DAY = 24 * 60 * 60 * 1000;

// small real files, 800 by 600 (the size the upload declares unless a test says otherwise)
const PNG = pngOf(800, 600);
const JPG = jpegOf(800, 600);
const WEBP = webpOf(800, 600);

interface Reply {
  status: number;
  body: any;
  headers: Headers;
  bytes: Uint8Array;
}

let ipCounter = 0;

class Browser {
  jar = new Map<string, string>();
  ip = `10.2.0.${++ipCounter}`;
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
    return this.raw("POST", "/api/w", {
      json: { a: { word: "God", name: "John" }, b: { word: "Goddess", name: "Sarah" }, ...extra },
    });
  }
  open(key: string) {
    return this.raw("POST", "/api/w/open", { json: { key } });
  }
  do(sid: string, step: Record<string, unknown>) {
    return this.raw("POST", "/api/w/do", { sid, json: step });
  }
  upload(sid: string | null, bytes: Uint8Array, type = "image/png", w: number | string = 800, h: number | string = 600) {
    return this.raw("POST", `/api/w/image?w=${w}&h=${h}`, { sid, type, body: bytes as unknown as BodyInit });
  }
  image(sid: string, id: string) {
    return this.raw("GET", `/api/w/image/${id}`, { sid });
  }
}

function setup(limits: Record<string, number> = {}) {
  const ctx = { server: undefined as unknown as ReturnType<ReturnType<typeof express>["listen"]>, base: "", store: memoryStore() as WeddingStore, handle: undefined as unknown as WeddingHandle, clock: T0 };
  beforeAll(async () => {
    const app = express();
    // as in the real server: one proxy in front, so the test browsers' addresses come from X-Forwarded-For
    app.set("trust proxy", 1);
    ctx.handle = registerWeddingRoutes(app, {
      store: ctx.store,
      now: () => ctx.clock,
      limits: { create: 1000, give: 1000, mail: 1000, report: 1000, steps: 100000, stepsPartner: 100000, stepsGuest: 100000, stepsAddr: 100000, image: 1000, ...limits },
      mailer: async () => true,
    });
    ctx.server = app.listen(0);
    await new Promise<void>((r) => ctx.server.once("listening", r));
    ctx.base = `http://127.0.0.1:${(ctx.server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise<void>((r) => ctx.server.close(() => r())));
  return ctx;
}

describe("ground picture", () => {
  const S = setup();
  const b = () => new Browser(S.base);

  /** a wedding with seat b joined, an elder, a guest link and a household, each with its own browser */
  async function land() {
    const a = b();
    const made = await a.create();
    const sid: string = made.body.sid;
    const wid: string = made.body.view.plan.id;
    const bb = b();
    const sidB = (await bb.open(made.body.links.invite)).body.sid as string;
    const hh = await a.do(sid, { step: "household.add", name: "The Larsens", praise: "Kind to all." });
    await a.do(sid, { step: "guestLink.set", on: true });
    const links: Links = (await a.raw("GET", "/api/w/links", { sid })).body;
    const guest = b();
    const sidG = (await guest.open(links.guest!)).body.sid as string;
    const elder = b();
    const sidE = (await elder.open(links.elder)).body.sid as string;
    const house = b();
    const sidH = (await house.open(links.households[hh.body.id as string])).body.sid as string;
    return { a, sid, wid, bb, sidB, guest, sidG, elder, sidE, house, sidH };
  }

  it("takes a picture, puts it under the map, and gives it back", async () => {
    const W = await land();
    const big = jpegOf(1200, 900);
    const r = await W.a.upload(W.sid, big, "image/jpeg", 1200, 900);
    expect(r.status).toBe(200);
    const img = r.body.view.plan.land.image;
    expect(img).toMatchObject({ pxW: 1200, pxH: 900, at: { x: 0, y: 0 }, scaled: false });
    expect(img.mPerPx).toBeCloseTo(r.body.view.plan.land.widthM / 1200);
    expect(img.id).toMatch(/^[A-Za-z0-9_-]{16}$/);
    expect(await S.store.list(`weddings/${W.wid}/ground-`)).toEqual([groundKey(W.wid, img.id)]);

    // the second partner sees it in their view too
    const g = await W.bb.image(W.sidB, img.id);
    expect(g.status).toBe(200);
    expect(Array.from(g.bytes)).toEqual(Array.from(big));
    expect(g.headers.get("content-type")).toBe("image/jpeg");
    expect(g.headers.get("cache-control")).toBe("private, max-age=31536000, immutable");
    expect(g.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("keeps png and webp, and stores the type it detected, not the one it was told", async () => {
    const W = await land();
    const p = await W.a.upload(W.sid, PNG, "image/png");
    expect((await W.a.image(W.sid, p.body.view.plan.land.image.id)).headers.get("content-type")).toBe("image/png");
    const w = await W.a.upload(W.sid, WEBP, "image/webp");
    expect((await W.a.image(W.sid, w.body.view.plan.land.image.id)).headers.get("content-type")).toBe("image/webp");
    const lie = await W.a.upload(W.sid, PNG, "image/jpeg");
    expect(lie.status).toBe(200);
    expect((await W.a.image(W.sid, lie.body.view.plan.land.image.id)).headers.get("content-type")).toBe("image/png");
  });

  it("refuses bytes that are not a picture, whatever the header says", async () => {
    const W = await land();
    const text = new TextEncoder().encode("<html>not a picture</html>");
    for (const [bytes, type] of [
      [text, "image/png"],
      [text, "image/jpeg"],
      [Uint8Array.from([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x41, 0x56, 0x45]), "image/webp"], // a WAV
      [Uint8Array.from([0x89, 0x50, 0x4e, 0x47]), "image/png"], // too short
      [new Uint8Array(0), "image/png"],
    ] as const) {
      const r = await W.a.upload(W.sid, bytes as Uint8Array, type);
      expect(r.status).toBe(400);
      expect(r.body).toEqual({ error: "bad" });
    }
    expect((await S.store.list(`weddings/${W.wid}/ground-`)).length).toBe(0);
    const view = (await W.a.raw("GET", "/api/w/me", { sid: W.sid })).body;
    expect(view.plan.land.image).toBeUndefined();
  });

  it("refuses a body that is too large, and any type that is not a picture", async () => {
    const W = await land();
    const big = new Uint8Array(LIMITS.imageBytes + 1);
    big.set(PNG);
    expect((await W.a.upload(W.sid, big)).status).toBe(400);
    const edge = new Uint8Array(LIMITS.imageBytes);
    edge.set(PNG);
    expect((await W.a.upload(W.sid, edge)).status).toBe(200);
    // what a cross-site form can send
    for (const type of ["text/plain", "application/x-www-form-urlencoded", "application/json"]) {
      const r = await W.a.raw("POST", "/api/w/image?w=100&h=100", { sid: W.sid, type, body: PNG as unknown as BodyInit });
      expect(r.status).toBe(400);
    }
  });

  it("refuses a bad width or height", async () => {
    const W = await land();
    for (const [w, h] of [
      [15, 600],
      [800, 15],
      [LIMITS.imagePx + 1, 600],
      [800, LIMITS.imagePx + 1],
      ["abc", 600],
      ["12.5", 600],
      ["", 600],
      ["-100", 600],
    ] as const) {
      expect((await W.a.upload(W.sid, PNG, "image/png", w, h)).status).toBe(400);
    }
    expect((await W.a.raw("POST", "/api/w/image", { sid: W.sid, type: "image/png", body: PNG as unknown as BodyInit })).status).toBe(400);
    expect((await W.a.upload(W.sid, pngOf(16, LIMITS.imagePx), "image/png", 16, LIMITS.imagePx)).status).toBe(200);
    // the size declared must be the file's own
    expect((await W.a.upload(W.sid, PNG, "image/png", 801, 600)).status).toBe(400);
    expect((await W.a.upload(W.sid, pngOf(LIMITS.imagePx + 1, 20), "image/png", 20, 20)).status).toBe(400);
  });

  it("needs a session, and only partners may upload", async () => {
    const W = await land();
    expect((await W.a.upload(null, PNG)).status).toBe(403); // no X-Wedding header
    expect((await W.a.upload("nonesuchsid", PNG)).status).toBe(401);
    for (const [br, sid] of [
      [W.guest, W.sidG],
      [W.elder, W.sidE],
      [W.house, W.sidH],
    ] as const) {
      const r = await br.upload(sid, PNG);
      expect(r.status).toBe(403);
      expect(r.body).toEqual({ error: "not-allowed" });
    }
    expect((await S.store.list(`weddings/${W.wid}/ground-`)).length).toBe(0);
    // seat b is a partner
    expect((await W.bb.upload(W.sidB, PNG)).status).toBe(200);
  });

  it("shows the current picture to every kind of session of this wedding, and nothing else", async () => {
    const W = await land();
    const first = (await W.a.upload(W.sid, PNG)).body.view.plan.land.image.id as string;
    for (const [br, sid] of [
      [W.guest, W.sidG],
      [W.elder, W.sidE],
      [W.house, W.sidH],
      [W.bb, W.sidB],
    ] as const) {
      const r = await br.image(sid, first);
      expect(r.status).toBe(200);
      expect(Array.from(r.bytes)).toEqual(Array.from(PNG));
    }
    expect((await W.guest.image(W.sidG, "abcdefghijklmnop")).status).toBe(404); // made up
    expect((await W.guest.image(W.sidG, "..")).status).toBe(404);
    expect((await W.guest.raw("GET", "/api/w/image/", { sid: W.sidG })).status).toBe(404);
    expect((await W.guest.raw("GET", `/api/w/image/${first}`)).status).toBe(403); // no header

    // another wedding cannot read it, even knowing the id
    const other = await land();
    const o = await other.a.image(other.sid, first);
    expect(o.status).toBe(404);
    expect((await other.guest.image(other.sidG, first)).status).toBe(404);
    // and a session of this wedding cannot reach it with another wedding's header
    expect((await W.a.raw("GET", `/api/w/image/${first}`, { sid: other.sid })).status).toBe(401);

    // after a replacement the old id is gone, the new one works
    const second = (await W.a.upload(W.sid, JPG, "image/jpeg")).body.view.plan.land.image.id as string;
    expect(second).not.toBe(first);
    expect((await W.guest.image(W.sidG, first)).status).toBe(404);
    expect((await W.guest.image(W.sidG, second)).status).toBe(200);
  });

  it("deletes the picture it replaces", async () => {
    const W = await land();
    const first = (await W.a.upload(W.sid, PNG)).body.view.plan.land.image.id as string;
    expect(await S.store.getBytes(groundKey(W.wid, first))).not.toBeNull();
    const second = (await W.a.upload(W.sid, JPG, "image/jpeg")).body.view.plan.land.image.id as string;
    expect(await S.store.getBytes(groundKey(W.wid, first))).toBeNull();
    expect(await S.store.getBytes(groundKey(W.wid, second))).not.toBeNull();
    expect(await S.store.list(`weddings/${W.wid}/ground-`)).toEqual([groundKey(W.wid, second)]);
  });

  it("deletes the picture when a step takes it away, and keeps it when a step only adjusts it", async () => {
    const W = await land();
    const id = (await W.a.upload(W.sid, PNG)).body.view.plan.land.image.id as string;
    const adj = await W.a.do(W.sid, { step: "land.set", image: { fade: 0.5, scaled: true } });
    expect(adj.status).toBe(200);
    expect(adj.body.view.plan.land.image).toMatchObject({ id, fade: 0.5, scaled: true });
    expect(await S.store.getBytes(groundKey(W.wid, id))).not.toBeNull();
    const gone = await W.a.do(W.sid, { step: "land.set", image: null });
    expect(gone.status).toBe(200);
    expect(gone.body.view.plan.land.image).toBeUndefined();
    expect(await S.store.getBytes(groundKey(W.wid, id))).toBeNull();
    expect((await W.guest.image(W.sidG, id)).status).toBe(404);
  });

  it("deletes the picture with the wedding: at once, after three days, and when swept", async () => {
    // at once: seat b never joined
    const solo = b();
    const made = await solo.create();
    const sid: string = made.body.sid;
    const wid: string = made.body.view.plan.id;
    const id = (await solo.upload(sid, PNG)).body.view.plan.land.image.id as string;
    expect(await S.store.getBytes(groundKey(wid, id))).not.toBeNull();
    expect((await solo.do(sid, { step: "delete.ask" })).body).toEqual({ deleted: true });
    expect(await S.store.getBytes(groundKey(wid, id))).toBeNull();
    expect(await S.store.list(`weddings/${wid}/`)).toEqual([]);

    // after three days
    const W = await land();
    const id2 = (await W.a.upload(W.sid, PNG)).body.view.plan.land.image.id as string;
    await W.a.do(W.sid, { step: "delete.ask" });
    expect(await S.store.getBytes(groundKey(W.wid, id2))).not.toBeNull();
    S.clock += 3 * DAY + 1000;
    expect((await W.a.raw("GET", "/api/w/me", { sid: W.sid })).status).toBe(401);
    expect(await S.store.getBytes(groundKey(W.wid, id2))).toBeNull();
    expect(await S.store.list(`weddings/${W.wid}/`)).toEqual([]);

    // idle for sixty days, swept
    const idle = b();
    const m3 = await idle.create();
    const wid3: string = m3.body.view.plan.id;
    // an upload alone is not "something in the plan", so the idle sweep takes it with the rest
    const id3 = (await idle.upload(m3.body.sid, PNG)).body.view.plan.land.image.id as string;
    expect(await S.store.getBytes(groundKey(wid3, id3))).not.toBeNull();
    S.clock += 61 * DAY;
    await S.handle.sweep();
    expect(await S.store.getBytes(groundKey(wid3, id3))).toBeNull();
    expect(await S.store.list(`weddings/${wid3}/`)).toEqual([]);
  });

  it("repo.remove clears the picture", async () => {
    const W = await land();
    const id = (await W.a.upload(W.sid, PNG)).body.view.plan.land.image.id as string;
    await S.handle.repo.remove(W.wid);
    expect(await S.store.getBytes(groundKey(W.wid, id))).toBeNull();
    expect(await S.store.list(`weddings/${W.wid}/`)).toEqual([]);
  });

  it("a resting wedding refuses the upload", async () => {
    const W = await land();
    const id = (await W.a.upload(W.sid, PNG)).body.view.plan.land.image.id as string;
    await S.handle.repo.mutate(W.wid, (d) => ({ docs: { ...d, priv: { ...d.priv, disabled: true } }, touched: ["priv"], result: null }));
    const r = await W.a.upload(W.sid, JPG, "image/jpeg");
    expect(r.status).toBe(423);
    expect(r.body).toEqual({ error: "resting" });
    expect(await S.store.list(`weddings/${W.wid}/ground-`)).toEqual([groundKey(W.wid, id)]);
    expect((await W.guest.image(W.sidG, id)).status).toBe(423);
  });

  it("makes a land design when asked, with its name", async () => {
    const r = await b().create({ kind: "land", name: "  The back acre  " });
    expect(r.status).toBe(200);
    expect(r.body.view.plan.kind).toBe("land");
    expect(r.body.view.plan.name).toBe("The back acre");
    const plain = await b().create();
    expect(plain.body.view.plan.kind).toBeUndefined();
    expect(plain.body.view.plan.name).toBeUndefined();
    const wed = await b().create({ kind: "wedding" });
    expect(wed.status).toBe(200);
    expect(wed.body.view.plan.kind).toBeUndefined();
    expect((await b().create({ kind: "farm" })).status).toBe(400);
    expect((await b().create({ name: "x".repeat(LIMITS.name + 1) })).status).toBe(400);
    expect((await b().create({ name: "x".repeat(LIMITS.name) })).body.view.plan.name).toHaveLength(LIMITS.name);
  });
});

describe("ground picture limit", () => {
  const S = setup({ image: 3 });
  it("allows 3 an hour per wedding and then says slow down; another wedding is not affected", async () => {
    const x = new Browser(S.base);
    const X = await x.create();
    const y = new Browser(S.base);
    const Y = await y.create();
    for (let n = 0; n < 3; n++) expect((await x.upload(X.body.sid, PNG)).status).toBe(200);
    const over = await x.upload(X.body.sid, PNG);
    expect(over.status).toBe(429);
    expect(over.body).toEqual({ error: "slow-down" });
    expect((await y.upload(Y.body.sid, PNG)).status).toBe(200);
    S.clock += 61 * 60 * 1000;
    expect((await x.upload(X.body.sid, PNG)).status).toBe(200);
  });
});
