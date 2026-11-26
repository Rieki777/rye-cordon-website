/*
 * Lane TRUST over real HTTP, against the memory store:
 *  - "Download everything" is a zip with the JSON, the picture under the map,
 *    every journal photo and a README; partners only; its own limit
 *  - a household never receives a note kept "just for me", and the photo route
 *    refuses its photo until the partner shares it
 */

import express from "express";
import type { AddressInfo } from "net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Links } from "../../shared/wedding/types";
import { demoDocs } from "../../shared/wedding/demo";
import { viewFor } from "../../shared/wedding/view";
import { exportBody, readmeText, zipName } from "./download";
import { registerWeddingRoutes, type WeddingHandle } from "./index";
import { jpegOf } from "./imagefixtures";
import { memoryStore, type WeddingStore } from "./store";
import { crc32 } from "./zip";

const T0 = Date.parse("2026-11-26T10:00:00.000Z");

interface Reply {
  status: number;
  body: any;
  headers: Headers;
  bytes: Uint8Array;
}

let ipCounter = 0;

class Browser {
  jar = new Map<string, string>();
  ip = `10.9.0.${++ipCounter}`;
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
      /* bytes */
    }
    return { status: res.status, body: json, headers: res.headers, bytes };
  }
  do(sid: string, step: Record<string, unknown>) {
    return this.raw("POST", "/api/w/do", { sid, json: step });
  }
}

/** the files in a zip, read through its central directory */
function unzip(bytes: Uint8Array): Map<string, Buffer> {
  const buf = Buffer.from(bytes);
  const end = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const count = buf.readUInt16LE(end + 10);
  let p = buf.readUInt32LE(end + 16);
  const out = new Map<string, Buffer>();
  for (let i = 0; i < count; i++) {
    const crc = buf.readUInt32LE(p + 16);
    const size = buf.readUInt32LE(p + 20);
    const nlen = buf.readUInt16LE(p + 28);
    const at = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nlen).toString("utf8");
    const data = buf.subarray(at + 30 + buf.readUInt16LE(at + 26), at + 30 + buf.readUInt16LE(at + 26) + size);
    expect(crc32(data)).toBe(crc);
    out.set(name, data);
    p += 46 + nlen;
  }
  return out;
}

function setup(limits: Record<string, number> = {}) {
  const ctx = { server: undefined as unknown as ReturnType<ReturnType<typeof express>["listen"]>, base: "", store: memoryStore() as WeddingStore, handle: undefined as unknown as WeddingHandle };
  beforeAll(async () => {
    const app = express();
    app.set("trust proxy", 1);
    ctx.handle = registerWeddingRoutes(app, {
      store: ctx.store,
      now: () => T0,
      limits: { create: 1000, give: 1000, mail: 1000, steps: 100000, stepsPartner: 100000, stepsGuest: 100000, stepsAddr: 100000, image: 1000, photo: 1000, ...limits },
      mailer: async () => true,
    });
    ctx.server = app.listen(0);
    await new Promise<void>((r) => ctx.server.once("listening", r));
    ctx.base = `http://127.0.0.1:${(ctx.server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise<void>((r) => ctx.server.close(() => r())));
  return ctx;
}

describe("Download everything, as one zip", () => {
  const S = setup({ download: 3 });
  const b = () => new Browser(S.base);

  async function wedding() {
    const a = b();
    const made = await a.raw("POST", "/api/w", { json: { a: { word: "God", name: "John" }, b: { word: "Goddess", name: "Sarah" } } });
    const sid: string = made.body.sid;
    const hh = await a.do(sid, { step: "household.add", name: "The Larsens", praise: "Kind to all." });
    await a.do(sid, { step: "guestLink.set", on: true });
    const links: Links = (await a.raw("GET", "/api/w/links", { sid })).body;
    const house = b();
    const sidH = (await house.raw("POST", "/api/w/open", { json: { key: links.households[hh.body.id as string] } })).body.sid as string;
    const guest = b();
    const sidG = (await guest.raw("POST", "/api/w/open", { json: { key: links.guest } })).body.sid as string;
    const elder = b();
    const sidE = (await elder.raw("POST", "/api/w/open", { json: { key: links.elder } })).body.sid as string;
    return { a, sid, house, sidH, guest, sidG, elder, sidE };
  }

  it("holds the JSON, the picture under the map, every photo and a README; partners only", async () => {
    const W = await wedding();
    const ground = jpegOf(400, 300);
    expect((await W.a.raw("POST", "/api/w/image?w=400&h=300", { sid: W.sid, type: "image/jpeg", body: ground as unknown as BodyInit })).status).toBe(200);
    const ids: string[] = [];
    for (const [i, priv] of [false, true].entries()) {
      const up = await W.a.raw("POST", "/api/w/photo?w=320&h=240", { sid: W.sid, type: "image/jpeg", body: jpegOf(320, 240) as unknown as BodyInit });
      expect(up.status).toBe(200);
      ids.push(up.body.id);
      expect((await W.a.do(W.sid, { step: "journal.add", text: `Note ${i}`, photo: { id: up.body.id, w: 320, h: 240 }, ...(priv ? { private: true } : {}) })).status).toBe(200);
    }

    const r = await W.a.raw("GET", "/api/w/download", { sid: W.sid });
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("application/zip");
    expect(r.headers.get("content-disposition")).toBe('attachment; filename="our-wedding-2026-11-26.zip"');
    const files = unzip(r.bytes);
    const names = Array.from(files.keys());
    expect(names[0]).toBe("design.json");
    expect(names).toContain("picture-under-the-map.jpg");
    for (const id of ids) expect(names).toContain(`photos/2026-11-26-${id}.jpg`);
    expect(names[names.length - 1]).toBe("README.txt");
    const json = JSON.parse(files.get("design.json")!.toString("utf8"));
    expect(json.plan.couple.seats.a.name).toBe("John");
    expect(json.after.journal).toHaveLength(2);
    // the bytes are the ones kept, not a copy made smaller
    const kept = await W.a.raw("GET", `/api/w/photo/${ids[0]}`, { sid: W.sid });
    expect(files.get(`photos/2026-11-26-${ids[0]}.jpg`)!.equals(Buffer.from(kept.bytes))).toBe(true);
    const readme = files.get("README.txt")!.toString("utf8");
    expect(readme).toContain("design.json");
    expect(readme).toContain("picture-under-the-map.jpg");
    expect(readme).toContain(`photos/2026-11-26-${ids[1]}.jpg`);
    expect(readme).toMatch(/just for you/);

    for (const [who, sid] of [[W.house, W.sidH], [W.guest, W.sidG], [W.elder, W.sidE]] as const) {
      expect((await who.raw("GET", "/api/w/download", { sid })).status).toBe(403);
    }
    expect((await b().raw("GET", "/api/w/download", { sid: W.sid })).status).toBe(401);
  });

  it("has a limit of its own, per design", async () => {
    const W = await wedding();
    for (let i = 0; i < 3; i++) expect((await W.a.raw("GET", "/api/w/download", { sid: W.sid })).status).toBe(200);
    expect((await W.a.raw("GET", "/api/w/download", { sid: W.sid })).status).toBe(429);
  });

  it("keeps where the land is in the owner's own file, and the README says so; a land design is never 'we'", () => {
    const d = demoDocs();
    d.plan.kind = "land";
    d.plan.name = "Cedar Hollow";
    d.plan.couple.seats.b.joined = false;
    (d.plan.land as unknown as { fit: unknown }).fit = { lat: 59.329312, lon: 18.068581 };
    const view = viewFor(d, { role: "partner", seat: "a", guestId: "p" });
    expect(JSON.stringify(exportBody(view, T0))).toContain("59.329312");
    const readme = readmeText(view, [], T0);
    expect(readme).toContain("exactly where your land is");
    expect(readme).not.toMatch(/\b(we|us|our)\b|wedding/i);
    expect(zipName(view.plan, T0)).toBe("my-design-2026-11-26.zip");
    delete (d.plan.land as unknown as { fit?: unknown }).fit;
    expect(readmeText(viewFor(d, { role: "partner", seat: "a", guestId: "p" }), [], T0)).not.toContain("exactly where");
  });
});

describe("just for me reaches nobody in the circle, the photo included", () => {
  const S = setup();
  const b = () => new Browser(S.base);

  it("a household never receives a note kept just for me, and the photo route refuses its photo until it is shared", async () => {
    const a = b();
    const made = await a.raw("POST", "/api/w", { json: { a: { word: "God" }, b: { word: "Goddess" }, kind: "land", name: "Cedar Hollow" } });
    const sid: string = made.body.sid;
    const up = await a.raw("POST", "/api/w/photo?w=320&h=240", { sid, type: "image/jpeg", body: jpegOf(320, 240) as unknown as BodyInit });
    const photo = up.body.id as string;
    const note = await a.do(sid, { step: "journal.add", text: "Only mine, the first frost.", photo: { id: photo, w: 320, h: 240 }, private: true });
    expect(note.status).toBe(200);
    const noteId = note.body.id as string;
    await a.do(sid, { step: "journal.add", text: "The swale held the rain.", private: false });
    await a.do(sid, { step: "plan.plantingDay", on: true });
    const hh = await a.do(sid, { step: "household.add", name: "The Larsens", praise: "Kind to all." });
    const links: Links = (await a.raw("GET", "/api/w/links", { sid })).body;
    const house = b();
    const sidH = (await house.raw("POST", "/api/w/open", { json: { key: links.households[hh.body.id as string] } })).body.sid as string;

    const me = await house.raw("GET", "/api/w/me", { sid: sidH });
    expect(me.status).toBe(200);
    const text = JSON.stringify(me.body);
    expect(text).toContain("The swale held the rain.");
    expect(text).not.toContain("first frost");
    expect(text).not.toContain(photo);
    expect((await house.raw("GET", `/api/w/photo/${photo}`, { sid: sidH })).status).toBe(404);
    // a household cannot flip it either
    expect((await house.do(sidH, { step: "journal.private", id: noteId, private: false })).status).toBe(403);

    // the partner shares it: now the household may read the note and see the photo
    expect((await a.do(sid, { step: "journal.private", id: noteId, private: false })).status).toBe(200);
    expect(JSON.stringify((await house.raw("GET", "/api/w/me", { sid: sidH })).body)).toContain("first frost");
    expect((await house.raw("GET", `/api/w/photo/${photo}`, { sid: sidH })).status).toBe(200);

    // and back to just for me
    expect((await a.do(sid, { step: "journal.private", id: noteId, private: true })).status).toBe(200);
    expect((await house.raw("GET", `/api/w/photo/${photo}`, { sid: sidH })).status).toBe(404);
  });
});
