/*
 * Photos kept with journal notes: POST /api/w/photo and GET /api/w/photo/:id,
 * driven over real HTTP against the memory store. Covers who may upload, what
 * is refused, who may read a photo (it follows its note), the ten minute grace
 * for the sender, cleanup when a note goes, the hourly sweep of photos nobody
 * attached, deleting a design, and the limiter.
 */

import express from "express";
import type { AddressInfo } from "net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { LIMITS, type Links } from "../../shared/wedding/types";
import { registerWeddingRoutes, type WeddingHandle } from "./index";
import { jpegOf, pngOf, webpOf } from "./imagefixtures";
import { GRACE_MS, UNATTACHED_MS } from "./photos";
import { memoryStore, type WeddingStore } from "./store";

const T0 = Date.parse("2026-11-25T10:00:00.000Z");
const MIN = 60 * 1000;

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
    return this.raw("POST", "/api/w", { json: { a: { word: "God", name: "John" }, b: { word: "Goddess", name: "Sarah" }, ...extra } });
  }
  open(key: string) {
    return this.raw("POST", "/api/w/open", { json: { key } });
  }
  do(sid: string, step: Record<string, unknown>) {
    return this.raw("POST", "/api/w/do", { sid, json: step });
  }
  upload(sid: string | null, bytes: Uint8Array, type = "image/jpeg", w: number | string = 800, h: number | string = 600) {
    return this.raw("POST", `/api/w/photo?w=${w}&h=${h}`, { sid, type, body: bytes as unknown as BodyInit });
  }
  photo(sid: string, id: string) {
    return this.raw("GET", `/api/w/photo/${id}`, { sid });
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
      limits: { create: 1000, give: 1000, mail: 1000, report: 1000, steps: 100000, stepsPartner: 100000, stepsGuest: 100000, stepsAddr: 100000, image: 1000, photo: 1000, ...limits },
      mailer: async () => true,
    });
    ctx.server = app.listen(0);
    await new Promise<void>((r) => ctx.server.once("listening", r));
    ctx.base = `http://127.0.0.1:${(ctx.server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise<void>((r) => ctx.server.close(() => r())));
  return ctx;
}

const PEAR = { role: "orchard", label: "the pear", at: { x: 10, y: 10 }, qty: 3, when: "day", gift: { open: true } };

describe("journal photos", () => {
  const S = setup();
  const b = () => new Browser(S.base);

  /** a wedding with both partners, an elder, a guest, a household, and a pear each of them has claimed */
  async function land() {
    S.clock = T0;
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
    const guest2 = b();
    const sidG2 = (await guest2.open(links.guest!)).body.sid as string;
    const elder = b();
    const sidE = (await elder.open(links.elder)).body.sid as string;
    const house = b();
    const sidH = (await house.open(links.households[hh.body.id as string])).body.sid as string;
    const pear = (await a.do(sid, { step: "item.add", item: PEAR })).body.id as string;
    await guest.do(sidG, { step: "claim.add", itemId: pear, qty: 1, name: "Gus" });
    await house.do(sidH, { step: "claim.add", itemId: pear, qty: 1, name: "Lena" });
    return { a, sid, wid, bb, sidB, guest, sidG, guest2, sidG2, elder, sidE, house, sidH, pear };
  }
  type W = Awaited<ReturnType<typeof land>>;
  const photoKeys = (wid: string) => S.store.list(`weddings/${wid}/photo-`);
  const note = (who: Browser, sid: string, extra: Record<string, unknown>) => who.do(sid, { step: "journal.add", text: "It stands.", ...extra });

  it("takes a photo from a partner, keeps it with a note, and gives it back with the right headers", async () => {
    const W = await land();
    const big = jpegOf(1200, 900);
    const up = await W.a.upload(W.sid, big, "image/jpeg", 1200, 900);
    expect(up.status).toBe(200);
    expect(up.body.id).toMatch(/^[A-Za-z0-9_-]{16}$/);
    expect(await photoKeys(W.wid)).toEqual([`weddings/${W.wid}/photo-${up.body.id}`]);
    const added = await note(W.a, W.sid, { itemId: W.pear, photo: { id: up.body.id, w: 1200, h: 900 } });
    expect(added.status).toBe(200);

    const g = await W.bb.photo(W.sidB, up.body.id);
    expect(g.status).toBe(200);
    expect(Array.from(g.bytes)).toEqual(Array.from(big));
    expect(g.headers.get("content-type")).toBe("image/jpeg");
    expect(g.headers.get("cache-control")).toBe("private, max-age=31536000, immutable");
    expect(g.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("keeps png and webp, and stores the type it detected", async () => {
    const W = await land();
    const p = await W.a.upload(W.sid, PNG, "image/jpeg");
    await note(W.a, W.sid, { photo: { id: p.body.id, w: 800, h: 600 } });
    expect((await W.a.photo(W.sid, p.body.id)).headers.get("content-type")).toBe("image/png");
    const q = await W.a.upload(W.sid, WEBP, "image/webp");
    await note(W.a, W.sid, { photo: { id: q.body.id, w: 800, h: 600 } });
    expect((await W.a.photo(W.sid, q.body.id)).headers.get("content-type")).toBe("image/webp");
  });

  it("lets a household and a guest send a photo for a plant they brought, and everyone but an elder read it", async () => {
    const W = await land();
    const gp = await W.guest.upload(W.sidG, JPG);
    expect(gp.status).toBe(200);
    expect((await note(W.guest, W.sidG, { itemId: W.pear, name: "Gus", photo: { id: gp.body.id, w: 800, h: 600 } })).status).toBe(200);
    const hp = await W.house.upload(W.sidH, PNG, "image/png");
    expect(hp.status).toBe(200);
    expect((await note(W.house, W.sidH, { itemId: W.pear, name: "Lena", photo: { id: hp.body.id, w: 800, h: 600 } })).status).toBe(200);
    for (const [who, sid] of [
      [W.a, W.sid],
      [W.bb, W.sidB],
      [W.guest2, W.sidG2],
      [W.house, W.sidH],
    ] as const) {
      expect((await who.photo(sid, gp.body.id)).status).toBe(200);
      expect((await who.photo(sid, hp.body.id)).status).toBe(200);
    }
    // an elder is never sent the journal, so never its photos
    expect((await W.elder.photo(W.sidE, gp.body.id)).status).toBe(404);
  });

  it("refuses an elder, a missing session and a stranger's session", async () => {
    const W = await land();
    const e = await W.elder.upload(W.sidE, JPG);
    expect(e.status).toBe(403);
    expect(e.body).toEqual({ error: "not-allowed" });
    expect((await W.a.upload(null, JPG)).status).toBe(403);
    expect((await b().upload(W.sid, JPG)).status).toBe(401);
    expect(await photoKeys(W.wid)).toEqual([]);
  });

  it("refuses bytes that are not a picture, a body that is too large, and a bad shape", async () => {
    const W = await land();
    const text = new TextEncoder().encode("<html>not a picture</html>");
    for (const [bytes, type] of [
      [text, "image/jpeg"],
      [Uint8Array.from([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x41, 0x56, 0x45]), "image/webp"],
      [Uint8Array.from([0x89, 0x50]), "image/png"],
      [new Uint8Array(0), "image/png"],
    ] as const) {
      const r = await W.a.upload(W.sid, bytes as Uint8Array, type);
      expect(r.status).toBe(400);
      expect(r.body).toEqual({ error: "bad" });
    }
    const big = new Uint8Array(LIMITS.photoBytes + 1);
    big.set(JPG);
    expect((await W.a.upload(W.sid, big)).status).toBe(400);
    const edge = new Uint8Array(LIMITS.photoBytes);
    edge.set(JPG);
    expect((await W.a.upload(W.sid, edge)).status).toBe(200);
    for (const [w, h] of [[15, 600], [800, LIMITS.imagePx + 1], ["abc", 600], ["12.5", 600], ["", 600]] as const) {
      expect((await W.a.upload(W.sid, JPG, "image/jpeg", w, h)).status).toBe(400);
    }
    for (const type of ["text/plain", "application/json", "application/x-www-form-urlencoded"]) {
      expect((await W.a.raw("POST", "/api/w/photo?w=100&h=100", { sid: W.sid, type, body: JPG as unknown as BodyInit })).status).toBe(400);
    }
    expect((await photoKeys(W.wid)).length).toBe(1); // only the edge one
  });

  it("answers 404 for an id that is not a photo of this design", async () => {
    const W = await land();
    expect((await W.a.photo(W.sid, "nosuchphotoid1234")).status).toBe(404);
    expect((await W.a.photo(W.sid, "..%2f..%2fplan")).status).toBe(404);
    expect((await W.a.raw("GET", "/api/w/photo/short", { sid: W.sid })).status).toBe(404);
  });

  it("keeps the photo of a private note to the partners", async () => {
    const W = await land();
    const up = await W.a.upload(W.sid, JPG);
    expect((await note(W.a, W.sid, { private: true, photo: { id: up.body.id, w: 800, h: 600 } })).status).toBe(200);
    // the sender's grace would let the sender read it for ten minutes; once it is over the rule is the note's
    S.clock = T0 + GRACE_MS + MIN;
    expect((await W.a.photo(W.sid, up.body.id)).status).toBe(200);
    expect((await W.bb.photo(W.sidB, up.body.id)).status).toBe(200);
    for (const [who, sid] of [
      [W.guest, W.sidG],
      [W.house, W.sidH],
      [W.elder, W.sidE],
    ] as const) {
      expect((await who.photo(sid, up.body.id)).status).toBe(404);
    }
  });

  it("lets the sender see a photo for ten minutes before it is on a note, and nobody else", async () => {
    const W = await land();
    const up = await W.guest.upload(W.sidG, JPG);
    expect((await W.guest.photo(W.sidG, up.body.id)).status).toBe(200);
    expect((await W.guest2.photo(W.sidG2, up.body.id)).status).toBe(404);
    expect((await W.a.photo(W.sid, up.body.id)).status).toBe(404);
    S.clock = T0 + GRACE_MS - MIN;
    expect((await W.guest.photo(W.sidG, up.body.id)).status).toBe(200);
    S.clock = T0 + GRACE_MS + MIN;
    expect((await W.guest.photo(W.sidG, up.body.id)).status).toBe(404);
  });

  it("deletes a photo when its note is removed, and only then", async () => {
    const W = await land();
    const keep = await W.a.upload(W.sid, JPG);
    const gone = await W.a.upload(W.sid, PNG, "image/png");
    await note(W.a, W.sid, { photo: { id: keep.body.id, w: 800, h: 600 } });
    const n2 = await note(W.a, W.sid, { photo: { id: gone.body.id, w: 800, h: 600 } });
    await W.a.do(W.sid, { step: "note.add", at: { x: 1, y: 1 }, text: "some other step" });
    expect((await photoKeys(W.wid)).length).toBe(2);
    expect((await W.a.do(W.sid, { step: "journal.remove", id: n2.body.id })).status).toBe(200);
    expect(await photoKeys(W.wid)).toEqual([`weddings/${W.wid}/photo-${keep.body.id}`]);
    expect(await S.store.list(`weddings/${W.wid}/photometa-`)).toEqual([`weddings/${W.wid}/photometa-${keep.body.id}`]);
    S.clock = T0 + GRACE_MS + MIN;
    expect((await W.a.photo(W.sid, gone.body.id)).status).toBe(404);
    expect((await W.a.photo(W.sid, keep.body.id)).status).toBe(200);
  });

  it("sweeps a photo that was never attached to a note within an hour, on the next upload", async () => {
    const W = await land();
    const orphan = await W.guest.upload(W.sidG, JPG);
    const attached = await W.a.upload(W.sid, JPG);
    await note(W.a, W.sid, { photo: { id: attached.body.id, w: 800, h: 600 } });
    S.clock = T0 + UNATTACHED_MS - MIN;
    await W.a.upload(W.sid, PNG, "image/png");
    expect((await photoKeys(W.wid)).length).toBe(3); // nothing is old enough yet
    S.clock = T0 + UNATTACHED_MS + MIN;
    const fresh = await W.a.upload(W.sid, JPG);
    const left = await photoKeys(W.wid);
    expect(left).toContain(`weddings/${W.wid}/photo-${attached.body.id}`);
    expect(left).toContain(`weddings/${W.wid}/photo-${fresh.body.id}`);
    expect(left).not.toContain(`weddings/${W.wid}/photo-${orphan.body.id}`);
    expect(left.length).toBe(3); // the png sent two minutes ago is young enough to stay
  });

  it("takes every photo with the design when it is deleted", async () => {
    S.clock = T0;
    const a = b();
    const made = await a.create();
    const sid: string = made.body.sid;
    const wid: string = made.body.view.plan.id;
    const up = await a.upload(sid, JPG);
    await note(a, sid, { photo: { id: up.body.id, w: 800, h: 600 } });
    await a.upload(sid, PNG, "image/png");
    expect((await S.store.list(`weddings/${wid}/`)).filter((k) => k.includes("/photo")).length).toBe(4);
    const del = await a.do(sid, { step: "delete.ask" });
    expect(del.body).toEqual({ deleted: true });
    expect(await S.store.list(`weddings/${wid}/`)).toEqual([]);
  });
});

describe("journal photo limiter", () => {
  const S = setup({ photo: 2 });
  it("allows 30 an hour by default and counts each person on their own", async () => {
    const a = new Browser(S.base);
    const made = await a.create();
    const sid: string = made.body.sid;
    expect((await a.upload(sid, JPG)).status).toBe(200);
    expect((await a.upload(sid, JPG)).status).toBe(200);
    const third = await a.upload(sid, JPG);
    expect(third.status).toBe(429);
    expect(third.body).toEqual({ error: "slow-down" });
    // another partner has their own count
    const bb = new Browser(S.base);
    const sidB = (await bb.open(made.body.links.invite)).body.sid as string;
    expect((await bb.upload(sidB, JPG)).status).toBe(200);
    // an hour later the first person may send again
    S.clock = T0 + 61 * MIN;
    expect((await a.upload(sid, JPG)).status).toBe(200);
  });
});
