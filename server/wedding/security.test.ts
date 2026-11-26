/*
 * The security review's findings, one block each, so a fix can never quietly
 * come undone: the store a server picks and whether it is really usable (A),
 * the signing secret (1), the address behind every limit (2), claims taken
 * from another phone (3), the step budgets (4), sign-in mails (5), what each
 * role is sent (6), photo caps (7), the public index (8), what pictures hide
 * (9), the outside services (10), what may stand in a public copy (11), song
 * addresses (12), each partner's own words (13), ids that index plain
 * objects (14), a broken cookie (15), the report mails (16), the public
 * caches (17) and bad bodies and the sign-in link's single use (18).
 */

import express from "express";
import { jwtVerify, SignJWT } from "jose";
import type { AddressInfo } from "net";
import { afterAll, describe, expect, it } from "vitest";
import { cleanText, leaks, onOrInside, planOfPublic, publicCopy } from "../../shared/wedding/commons";
import { stepSchema } from "../../shared/wedding/steps";
import { LIMITS, type Docs, type Links, type Shared } from "../../shared/wedding/types";
import { viewFor } from "../../shared/wedding/view";
import { healthAnswer, ownsItsBody } from "../_core/http";
import { readTakedown } from "./commons";
import { acceptImage, cleanImage } from "./imagefile";
import { holdsSecret, jpegOf, pngOf, SECRET_GPS, webpOf } from "./imagefixtures";
import { registerWeddingRoutes, type WeddingHandle, type WeddingOptions } from "./index";
import { createLibrary } from "./library";
import { addressOf, createLimiter } from "./limits";
import { quoted, type Mail } from "./mail";
import { createNeighbors } from "./neighbors";
import { createOutbound } from "./outbound";
import { MAX_UNATTACHED } from "./photos";
import { createPlace } from "./place";
import { readCookie } from "./session";
import { signingSecret } from "./secret";
import { checkStore, memoryStore, pickStore, watchStore, type WeddingStore } from "./store";
import { ELDER, GUEST, hh, PA, PB, run, seededWedding } from "./testkit";

const T0 = Date.parse("2026-11-25T10:00:00.000Z");
const code = (fn: () => unknown): string | undefined => {
  try {
    fn();
    return undefined;
  } catch (e) {
    return (e as { code?: string }).code;
  }
};

/* ---------------- a server like the real one ---------------- */

interface Reply {
  status: number;
  body: any;
  text: string;
  headers: Headers;
  bytes: Uint8Array;
}

let ipCounter = 0;

class Browser {
  jar = new Map<string, string>();
  ip = `10.9.${Math.floor(++ipCounter / 250)}.${ipCounter % 250}`;
  constructor(private base: string) {}
  async raw(method: string, url: string, opts: { sid?: string | null; type?: string; body?: BodyInit; json?: unknown; headers?: Record<string, string> } = {}): Promise<Reply> {
    // the proxy in front adds the true address last; whatever the browser wrote comes before it
    const headers: Record<string, string> = { "x-forwarded-for": this.ip, ...opts.headers };
    if (opts.sid) headers["x-wedding"] = opts.sid;
    if (this.jar.size && !headers.cookie) headers.cookie = Array.from(this.jar).map(([k, v]) => `${k}=${v}`).join("; ");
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
    const text = new TextDecoder().decode(bytes);
    let json: any = null;
    try {
      json = JSON.parse(text);
    } catch {
      /* a page or a picture */
    }
    return { status: res.status, body: json, text, headers: res.headers, bytes };
  }
  create(extra: Record<string, unknown> = {}) {
    return this.raw("POST", "/api/w", { json: { a: { word: "God", name: "Johnathan Mirelle" }, b: { word: "Goddess", name: "Sarahlynn Okonkwo" }, ...extra } });
  }
  open(key: string) {
    return this.raw("POST", "/api/w/open", { json: { key } });
  }
  do(sid: string, step: Record<string, unknown>) {
    return this.raw("POST", "/api/w/do", { sid, json: step });
  }
}

const servers: { close: () => void }[] = [];
afterAll(() => {
  for (const s of servers) s.close();
});

/** a server set up as server/_core/index.ts sets the real one up: one trusted proxy, the site's parsers kept off /api/w and /api/space */
async function serve(opts: WeddingOptions = {}) {
  const mails: Mail[] = [];
  const store = opts.store ?? memoryStore();
  const app = express();
  app.set("trust proxy", 1);
  const json = express.json({ limit: "1mb" });
  app.use((req, res, next) => (ownsItsBody(req.path) ? next() : json(req, res, next)));
  const handle: WeddingHandle = registerWeddingRoutes(app, {
    store,
    now: () => T0,
    mailer: async (m) => {
      mails.push(m);
      return true;
    },
    ...opts,
    limits: { create: 1000, ...opts.limits },
  });
  const server = app.listen(0);
  servers.push(server);
  await new Promise<void>((r) => server.once("listening", r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { base, handle, mails, store, b: () => new Browser(base) };
}

/** a wedding with both partners, an item open for gifts, two households and the guest link on */
async function wedding(S: Awaited<ReturnType<typeof serve>>, extra: Record<string, unknown> = {}) {
  const a = S.b();
  const made = await a.create(extra);
  const sid = made.body.sid as string;
  const wid = made.body.view.plan.id as string;
  const bb = S.b();
  const sidB = (await bb.open(made.body.links.invite)).body.sid as string;
  const item = (await a.do(sid, { step: "item.add", item: { role: "orchard", label: "the pear", at: { x: 10, y: 10 }, qty: 9, when: "day", gift: { open: true } } })).body.id as string;
  const h1 = (await a.do(sid, { step: "household.add", name: "The Larsens", praise: "Kind to all." })).body.id as string;
  const h2 = (await a.do(sid, { step: "household.add", name: "The Okafors", praise: "Kind to all." })).body.id as string;
  await a.do(sid, { step: "guestLink.set", on: true });
  const links: Links = (await a.raw("GET", "/api/w/links", { sid })).body;
  const as = async (key: string) => {
    const x = S.b();
    const s = (await x.open(key)).body.sid as string;
    return { x, s };
  };
  return { a, sid, wid, bb, sidB, item, h1, h2, links, as };
}

/* ---------------- A. the store ---------------- */

describe("A. which store a server uses, and whether it really works", () => {
  it("chooses r2 whenever a bucket is set, unless NODE_ENV is exactly development or test, or under vitest", () => {
    // the bug from the live server: NODE_ENV was an empty string, and weddings went into memory
    expect(pickStore({ NODE_ENV: "", AWS_BUCKET_NAME: "b" })).toBe("r2");
    expect(pickStore({ AWS_BUCKET_NAME: "b" })).toBe("r2");
    expect(pickStore({ NODE_ENV: "production", AWS_BUCKET_NAME: "b" })).toBe("r2");
    expect(pickStore({ NODE_ENV: "staging", AWS_BUCKET_NAME: "b" })).toBe("r2");
    expect(pickStore({ NODE_ENV: "development", AWS_BUCKET_NAME: "b" })).toBe("file");
    expect(pickStore({ NODE_ENV: "test", AWS_BUCKET_NAME: "b" })).toBe("memory");
    expect(pickStore({ VITEST: "true", AWS_BUCKET_NAME: "b" })).toBe("memory");
  });

  it("lets WEDDING_STORE decide when it is set, and refuses a value it does not know", () => {
    expect(pickStore({ WEDDING_STORE: "memory", AWS_BUCKET_NAME: "b", NODE_ENV: "production" })).toBe("memory");
    expect(pickStore({ WEDDING_STORE: "file" })).toBe("file");
    expect(pickStore({ WEDDING_STORE: "r2", NODE_ENV: "development" })).toBe("r2");
    expect(() => pickStore({ WEDDING_STORE: "mem" })).toThrow(/WEDDING_STORE/);
  });

  it("never falls back to memory on its own: with no bucket and no name it refuses to start", () => {
    expect(() => pickStore({ NODE_ENV: "production" })).toThrow(/AWS_BUCKET_NAME/);
    expect(() => pickStore({ NODE_ENV: "" })).toThrow(/WEDDING_STORE=memory/);
    expect(pickStore({ NODE_ENV: "development" })).toBe("file");
  });

  it("writes, reads and deletes a marker under weddings/_health/, and says plainly when it cannot", async () => {
    const good = memoryStore();
    expect(await checkStore(good)).toBeNull();
    expect(await good.list("weddings/_health/")).toEqual([]);
    const cannotWrite: WeddingStore = { ...memoryStore(), put: async () => Promise.reject(new Error("AccessDenied at https://x.r2.cloudflarestorage.com")) };
    const why = await checkStore(cannotWrite);
    expect(why).toBe("could not write to the store");
    const forgets: WeddingStore = { ...memoryStore(), get: async () => null };
    expect(await checkStore(forgets)).toMatch(/read the same thing back/);
  });

  it("keeps the result where /health reads it: 503 until the store answered, 200 after, 503 when broken", async () => {
    const broken: WeddingStore = { ...memoryStore(), put: async () => Promise.reject(new Error("no")) };
    const bad = watchStore(broken, "r2", 10_000_000);
    expect(healthAnswer(bad).status).toBe(503);
    await bad.checked;
    expect(bad.ok).toBe(false);
    const answer = healthAnswer(bad);
    expect(answer.status).toBe(503);
    expect(answer.body).toEqual({ ok: false, store: "r2", error: "could not write to the store" });
    expect(JSON.stringify(answer.body)).not.toMatch(/cloudflare|http/i);
    const good = watchStore(memoryStore(), "file");
    expect(healthAnswer(good).status).toBe(503); // still checking
    await good.checked;
    expect(healthAnswer(good)).toEqual({ status: 200, body: { ok: true, store: "file" } });
    expect(healthAnswer(undefined).status).toBe(503);
  });
});

/* ---------------- 1. the secret ---------------- */

describe("1. the signing secret never fails open", () => {
  it("refuses to start without JWT_SECRET, or with a short one, outside tests and development", () => {
    expect(() => signingSecret({ NODE_ENV: "production" })).toThrow(/JWT_SECRET is not set/);
    expect(() => signingSecret({ NODE_ENV: "", JWT_SECRET: "" })).toThrow(/JWT_SECRET is not set/);
    expect(() => signingSecret({ NODE_ENV: "production", JWT_SECRET: "short-secret" })).toThrow(/too short/);
    // the memory store is no excuse: CI gives the built server a throwaway secret instead
    expect(() => signingSecret({ NODE_ENV: "production", WEDDING_STORE: "memory" })).toThrow(/JWT_SECRET/);
    const real = "x".repeat(40);
    expect(signingSecret({ NODE_ENV: "production", JWT_SECRET: real })).toBe(real);
  });

  it("gives tests and development a random secret of their own, never the old fixed fallback", () => {
    const s = signingSecret({ VITEST: "true" });
    expect(s.length).toBeGreaterThanOrEqual(32);
    expect(s).not.toBe("dev-only-not-secret");
    expect(signingSecret({ NODE_ENV: "development" })).toBe(s);
  });

  it("does not believe a take-down link signed with the old fallback", async () => {
    const forged = await new SignJWT({ id: "abcdefghijkl", purpose: "takedown" })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuedAt()
      .setExpirationTime("30d")
      .sign(new TextEncoder().encode("dev-only-not-secret"));
    expect(await readTakedown(forged)).toBeNull();
  });

  it("refuses to mount the wedding routes when the secret is missing in production", () => {
    const saved = { ...process.env };
    try {
      process.env.VITEST = "";
      process.env.NODE_ENV = "production";
      process.env.JWT_SECRET = "";
      expect(() => registerWeddingRoutes(express(), { store: memoryStore() })).toThrow(/JWT_SECRET/);
    } finally {
      process.env.VITEST = saved.VITEST;
      process.env.NODE_ENV = saved.NODE_ENV;
      process.env.JWT_SECRET = saved.JWT_SECRET ?? "";
      if (saved.JWT_SECRET === undefined) delete process.env.JWT_SECRET;
    }
  });
});

/* ---------------- 2. the address ---------------- */

describe("2. a made-up X-Forwarded-For changes nothing", () => {
  it("counts the address the one trusted proxy saw, whatever the client wrote before it", async () => {
    const S = await serve({ limits: { create: 2 } });
    const codes: number[] = [];
    for (let i = 0; i < 6; i++) {
      const r = await S.b().raw("POST", "/api/w", {
        json: { a: { word: "God" }, b: { word: "Goddess" } },
        // a fresh made-up address each time, then the one the proxy appends
        headers: { "x-forwarded-for": `203.0.113.${i}, 10.200.0.1` },
      });
      codes.push(r.status);
    }
    expect(codes).toEqual([200, 200, 429, 429, 429, 429]);
    // a different real address is its own count
    expect((await S.b().raw("POST", "/api/w", { json: { a: { word: "God" }, b: { word: "Goddess" } }, headers: { "x-forwarded-for": "1.2.3.4, 10.200.0.2" } })).status).toBe(200);
  });

  it("reads req.ip only: without trust proxy the header is ignored entirely", () => {
    const app = express();
    const req = { ip: "127.0.0.1", headers: { "x-forwarded-for": "6.6.6.6" }, app } as unknown as express.Request;
    expect(addressOf(req)).toBe("127.0.0.1");
  });
});

/* ---------------- 3. claim.mine ---------------- */

describe("3. claim.mine cannot seize another person's claim", () => {
  it("refuses a guest typing another guest's or a household's name, and never shows them the note", async () => {
    const S = await serve();
    const W = await wedding(S);
    const gus = await W.as(W.links.guest!);
    const other = await W.as(W.links.guest!);
    const house = await W.as(W.links.households[W.h1]);
    const c1 = (await gus.x.do(gus.s, { step: "claim.add", itemId: W.item, qty: 1, name: "Gus", note: "SECRET-NOTE-GUS", email: "gus@guest.example" })).body.id;
    const c2 = (await house.x.do(house.s, { step: "claim.add", itemId: W.item, qty: 1, name: "Hanna", note: "SECRET-NOTE-HANNA" })).body.id;
    for (const [id, name] of [[c1, "Gus"], [c2, "Hanna"]] as const) {
      const r = await other.x.do(other.s, { step: "claim.mine", id, name });
      expect(r.status).toBe(403);
      expect(r.body).toEqual({ error: "not-yours" });
      expect((await other.x.do(other.s, { step: "claim.release", id })).status).toBe(403);
    }
    const seen = JSON.stringify((await other.x.raw("GET", "/api/w/me", { sid: other.s })).body);
    expect(seen).not.toContain("SECRET-NOTE");
    // the right person on a new phone: the same household's link, or the email kept for a guest's claim
    const house2 = await W.as(W.links.households[W.h1]);
    expect((await house2.x.do(house2.s, { step: "claim.mine", id: c2, name: "Hanna" })).status).toBe(200);
    const gus2 = await W.as(W.links.guest!);
    expect((await gus2.x.do(gus2.s, { step: "claim.mine", id: c1, name: "Gus", email: "GUS@guest.example" })).status).toBe(200);
    const mine = (await gus2.x.raw("GET", "/api/w/me", { sid: gus2.s })).body.circle.claims.find((c: any) => c.id === c1);
    expect(mine).toMatchObject({ mine: true, note: "SECRET-NOTE-GUS" });
  });
});

/* ---------------- 4. steps ---------------- */

describe("4. junk from one guest locks nobody else out", () => {
  it("stops the sender's own session first, and never counts a step that did not apply against the design", async () => {
    const S = await serve({ limits: { stepsGuest: 20, steps: 30 } });
    const W = await wedding(S);
    const g = await W.as(W.links.guest!);
    const codes: Record<number, number> = {};
    for (let i = 0; i < 40; i++) {
      const r = await g.x.do(g.s, { step: "nonsense" });
      codes[r.status] = (codes[r.status] ?? 0) + 1;
    }
    expect(codes).toEqual({ 400: 20, 429: 20 });
    // the couple and another guest work on
    expect((await W.a.do(W.sid, { step: "plan.name", name: "Still ours" })).status).toBe(200);
    const g2 = await W.as(W.links.guest!);
    expect((await g2.x.do(g2.s, { step: "claim.add", itemId: W.item, qty: 1, name: "Ana" })).status).toBe(200);
  });

  it("keeps the partners working even when the circle has spent the design's budget", async () => {
    const S = await serve({ limits: { steps: 3, stepsGuest: 1000 } });
    const W = await wedding(S);
    const g = await W.as(W.links.guest!);
    const claim = (await g.x.do(g.s, { step: "claim.add", itemId: W.item, qty: 1, name: "Ana" })).body.id;
    expect((await g.x.do(g.s, { step: "day.arrive", claimId: claim, here: true })).status).toBe(200);
    expect((await g.x.do(g.s, { step: "day.arrive", claimId: claim, here: false })).status).toBe(200);
    expect((await g.x.do(g.s, { step: "day.arrive", claimId: claim, here: true })).status).toBe(429);
    for (let i = 0; i < 10; i++) expect((await W.a.do(W.sid, { step: "day.at", at: i })).status).toBe(200);
  });

  it("gives a guest far fewer steps than a partner by default", () => {
    const l = createLimiter({}, () => T0);
    let guest = 0;
    while (!l.over("stepsGuest", "g")) guest++;
    let partner = 0;
    while (!l.over("stepsPartner", "p")) partner++;
    expect(guest).toBeLessThan(partner);
    expect(guest).toBeLessThanOrEqual(200);
  });
});

/* ---------------- 5. sign-in mail ---------------- */

describe("5. one sign-in mail to an address, however many designs it holds", () => {
  it("sends one mail with every design's link, then nothing more in the window, and answers the same whatever happens", async () => {
    const S = await serve({ limits: { mail: 1000 } });
    const email = "victim.target@example.org";
    for (let i = 0; i < 4; i++) await S.b().create({ email, kind: "land", name: `Design ${i}` });
    const asks = [];
    for (let i = 0; i < 5; i++) asks.push(await S.b().raw("POST", "/api/w/magic", { json: { email } }));
    const unknown = await S.b().raw("POST", "/api/w/magic", { json: { email: "nobody.here@example.org" } });
    await S.handle.settled();
    for (const r of [...asks, unknown]) expect(r.body).toEqual({ ok: true });
    const theirs = S.mails.filter((m) => m.to === email);
    expect(theirs).toHaveLength(1);
    expect(theirs[0].text.match(/#m\./g)).toHaveLength(4);
    expect(S.mails.some((m) => m.to === "nobody.here@example.org")).toBe(false);
  });
});

/* ---------------- 6. views ---------------- */

/** a design with every private thing filled in */
function richDocs(): Docs {
  const { docs, ids } = seededWedding();
  const d = structuredClone(docs);
  d.plan.couple.seats.a.ownWords = "SECRET-OWNWORDS";
  d.plan.couple.seats.a.vows = { you: "SECRET-VOW" };
  d.plan.couple.howWeMet = "SECRET-HOWWEMET";
  d.plan.couple.children = true;
  d.plan.couple.together = true;
  d.plan.settings.forWhom = "SECRET-FORWHOM";
  d.plan.land.places = [{ id: "pl01", name: "SECRET-PLACE", note: "SECRET-PLACENOTE", felt: "SECRET-FELT", knewOn: "2025-01-01", visits: [{ date: "2025-02-02", note: "SECRET-VISIT" }] }];
  d.plan.land.facts = { lat: 46.1, lon: 8.1, koppen: "Cfb", zone: 7, ecoregion: "Alps conifer forests", rainMm: [1], tempC: [1], elevationM: 812, slopePct: 4, slopeFaces: "S", credit: "c", at: "t" };
  d.plan.land.ecoregion = "Alps conifer forests";
  d.plan.land.zone = 7;
  d.plan.shared = { id: "abcdefghijkl", title: "SECRET-SHARETITLE", picture: false, at: "t", renewedAt: "t" };
  const pear = d.plan.items.find((i) => i.id === ids.pear)!;
  pear.childName = "Zed";
  pear.variety = "Conference";
  pear.round = "First anniversary";
  return d;
}

const PLAN_FOR_OTHERS = ["couple", "createdAt", "elders", "id", "items", "land", "notes", "settings", "updatedAt", "v"];
const LAND_FOR_OTHERS = ["boundary", "boundarySoft", "climate", "depthM", "ecoregion", "gate", "hemisphere", "image", "mode", "places", "slopeFaces", "upIs", "waterRunsTo", "widthM", "windFrom", "zone"];
const SETTINGS_FOR_OTHERS = ["crowning", "familyDay", "holidays", "showNames", "speakers"];
const SEAT_FOR_OTHERS = ["joined", "name", "word"];

describe("6. what each role is sent, by a list of named fields", () => {
  const d = richDocs();
  const views = { elder: viewFor(d, ELDER), household: viewFor(d, hh(d.circle.households[0].id, "gA")), guest: viewFor(d, GUEST) };
  const within = (o: object, allowed: string[]) => expect(Object.keys(o).filter((k) => !allowed.includes(k))).toEqual([]);

  it("sends the circle and the elders only the allowed fields of the plan, the land, the settings and the seats", () => {
    for (const [role, v] of Object.entries(views)) {
      expect(Object.keys(v).sort()).toEqual(["after", "circle", "day", "guestId", "plan", "role", "v", ...(role === "household" ? ["householdId"] : [])].sort());
      within(v.plan, PLAN_FOR_OTHERS);
      within(v.plan.land, LAND_FOR_OTHERS);
      within(v.plan.settings, SETTINGS_FOR_OTHERS);
      within(v.plan.couple, ["seats", "together"]);
      for (const s of Object.values(v.plan.couple.seats)) within(s, SEAT_FOR_OTHERS);
      expect(v.plan.land.places).toEqual([]);
      expect(v.plan.notes).toEqual([]);
      expect(v.plan.land.facts).toBeUndefined();
      expect(v.plan.land).toMatchObject({ zone: 7, ecoregion: "Alps conifer forests", climate: d.plan.land.climate });
      const text = JSON.stringify(v);
      for (const s of ["SECRET-OWNWORDS", "SECRET-VOW", "SECRET-HOWWEMET", "SECRET-FORWHOM", "SECRET-PLACE", "SECRET-FELT", "SECRET-VISIT", "SECRET-SHARETITLE", "46.1", "812"]) {
        expect(text, `${role}: ${s}`).not.toContain(s);
      }
    }
  });

  it("keeps a child's name for the circle that brings the trees, and leaves it out for an elder; keeps variety and round for every screen that lists gifts", () => {
    const pear = (v: (typeof views)["guest"]) => v.plan.items.find((i) => i.label === "the pear")!;
    expect(pear(views.guest).childName).toBe("Zed");
    expect(pear(views.household).childName).toBe("Zed");
    expect(pear(views.elder).childName).toBeUndefined();
    for (const v of Object.values(views)) expect(pear(v)).toMatchObject({ variety: "Conference", round: "First anniversary" });
  });

  it("still sends the partners everything", () => {
    const v = viewFor(d, PA);
    expect(v.plan.settings.forWhom).toBe("SECRET-FORWHOM");
    expect(v.plan.land.places).toHaveLength(1);
    expect(v.plan.land.facts?.lat).toBe(46.1);
    expect(v.plan.couple.seats.a.ownWords).toBe("SECRET-OWNWORDS");
    expect(viewFor(d, PB).plan.couple.seats.a.vows).toEqual({ you: "SECRET-VOW" });
  });
});

/* ---------------- 7. photos ---------------- */

describe("7. photos cannot fill the store", () => {
  it("caps the photos a design keeps that are not on a note, however many fresh guest cookies send them", async () => {
    const S = await serve({ limits: { photo: 1000, stepsGuest: 1000 } });
    const W = await wedding(S);
    const jpg = jpegOf(64, 48);
    let ok = 0;
    let full = 0;
    for (let n = 0; n < 6; n++) {
      const g = await W.as(W.links.guest!);
      for (let i = 0; i < 6; i++) {
        const r = await g.x.raw("POST", "/api/w/photo?w=64&h=48", { sid: g.s, type: "image/jpeg", body: jpg as unknown as BodyInit });
        if (r.status === 200) ok++;
        else if (r.status === 409 && r.body.error === "full") full++;
      }
    }
    expect(ok).toBe(MAX_UNATTACHED);
    expect(full).toBe(36 - MAX_UNATTACHED);
    expect((await S.store.list(`weddings/${W.wid}/photo-`)).length).toBe(MAX_UNATTACHED);
  });

  it("lets a note carry only a photo its own sender sent, and only once (found while rerunning the review's scripts)", async () => {
    const S = await serve({ limits: { photo: 1000 } });
    const W = await wedding(S);
    const g = await W.as(W.links.guest!);
    await g.x.do(g.s, { step: "claim.add", itemId: W.item, qty: 1, name: "Gus" });
    const up = await W.a.raw("POST", "/api/w/photo?w=64&h=48", { sid: W.sid, type: "image/jpeg", body: jpegOf(64, 48) as unknown as BodyInit });
    expect((await W.a.do(W.sid, { step: "journal.add", text: "just us", private: true, photo: { id: up.body.id, w: 64, h: 48 } })).status).toBe(200);
    // the guest somehow has the private photo's id: putting it on their own note must not open it to them
    const borrow = await g.x.do(g.s, { step: "journal.add", itemId: W.item, name: "Gus", text: "mine", photo: { id: up.body.id, w: 64, h: 48 } });
    expect(borrow.status).toBe(404);
    expect((await g.x.raw("GET", `/api/w/photo/${up.body.id}`, { sid: g.s })).status).toBe(404);
    // nor may the partner put the same photo on a second, open note
    expect((await W.a.do(W.sid, { step: "journal.add", text: "for all", photo: { id: up.body.id, w: 64, h: 48 } })).status).toBe(409);
  });

  it("sweeps photos nobody attached, and files left without their partner, in the regular sweep", async () => {
    let clock = T0;
    const S = await serve({ now: () => clock, limits: { photo: 1000 } });
    const W = await wedding(S);
    const up = await W.a.raw("POST", "/api/w/photo?w=64&h=48", { sid: W.sid, type: "image/jpeg", body: jpegOf(64, 48) as unknown as BodyInit });
    expect(up.status).toBe(200);
    await S.store.putBytes(`weddings/${W.wid}/photo-strayphoto0001`, jpegOf(64, 48), "image/jpeg");
    await S.handle.sweep();
    expect(await S.store.list(`weddings/${W.wid}/photo-`)).toEqual([`weddings/${W.wid}/photo-${up.body.id}`]);
    clock = T0 + 61 * 60 * 1000;
    await S.handle.sweep();
    expect(await S.store.list(`weddings/${W.wid}/photo`)).toEqual([]);
  });
});

/* ---------------- 8. the index ---------------- */

describe("8. the public index cannot be flooded", () => {
  it("allows only so many first shares from one address in a day", async () => {
    const S = await serve({ limits: { shareAddr: 2, share: 1000 } });
    const one = S.b();
    const shares: number[] = [];
    for (let i = 0; i < 4; i++) {
      const made = await one.create({ kind: "land", name: `Spam ${i}` });
      shares.push((await one.raw("POST", "/api/w/share", { sid: made.body.sid, json: { title: `Spam design ${i}` } })).status);
    }
    expect(shares).toEqual([200, 200, 429, 429]);
  });

  it("takes a design pushed out of a full index down as a whole, and marks it private again", async () => {
    const S = await serve({ commonsIndexMax: 2, limits: { shareAddr: 1000, share: 1000 } });
    const made: { sid: string; b: Browser; id: string }[] = [];
    for (let i = 0; i < 3; i++) {
      const b = S.b();
      const m = await b.create({ kind: "land", name: `Land ${i}` });
      const r = await b.raw("POST", "/api/w/share", { sid: m.body.sid, json: { title: `Shared land ${i}` } });
      made.push({ sid: m.body.sid, b, id: r.body.view.plan.shared.id });
    }
    const list = (await S.b().raw("GET", "/api/space/designs")).body;
    expect(list.designs.map((d: any) => d.id).sort()).toEqual([made[1].id, made[2].id].sort());
    expect((await S.b().raw("GET", `/api/space/designs/${made[0].id}`)).status).toBe(404);
    const first = (await made[0].b.raw("GET", "/api/w/me", { sid: made[0].sid })).body;
    expect(first.plan.shared).toBeUndefined();
  });
});

/* ---------------- 9. pictures ---------------- */

describe("9. what a picture hides is taken out on the server", () => {
  it("drops EXIF, XMP, ICC and comments from a JPEG and keeps the rest byte for byte", () => {
    const plain = jpegOf(40, 30);
    const hidden = jpegOf(40, 30, true);
    expect(holdsSecret(hidden)).toBe(true);
    const c = cleanImage(hidden)!;
    expect(c).toMatchObject({ type: "image/jpeg", w: 40, h: 30 });
    expect(holdsSecret(c.body)).toBe(false);
    expect(Array.from(c.body)).toEqual(Array.from(plain));
    // nothing may ride along after the end of the picture
    expect(Array.from(cleanImage(new Uint8Array([...Array.from(plain), ...Array.from(new TextEncoder().encode("<script>x</script>"))]))!.body)).toEqual(Array.from(plain));
  });

  it("drops eXIf, tEXt, zTXt, iTXt and tIME from a PNG", () => {
    const c = cleanImage(pngOf(33, 17, true))!;
    expect(c).toMatchObject({ type: "image/png", w: 33, h: 17 });
    expect(holdsSecret(c.body)).toBe(false);
    expect(Array.from(c.body)).toEqual(Array.from(pngOf(33, 17)));
    for (const t of ["eXIf", "tEXt", "zTXt", "iTXt", "tIME"]) expect(Buffer.from(c.body).includes(t)).toBe(false);
  });

  it("drops EXIF and XMP from a WebP and clears their flags in VP8X", () => {
    const c = cleanImage(webpOf(300, 200, true))!;
    expect(c).toMatchObject({ type: "image/webp", w: 300, h: 200 });
    expect(holdsSecret(c.body)).toBe(false);
    expect(Array.from(c.body)).toEqual(Array.from(webpOf(300, 200)));
    expect(Buffer.from(c.body).readUInt32LE(4)).toBe(c.body.length - 8);
  });

  it("reads the true size and refuses a declared one that differs, or one past the limit", () => {
    expect(acceptImage(pngOf(64, 48), { w: 64, h: 48 }, LIMITS.imagePx)).not.toBeNull();
    expect(acceptImage(pngOf(64, 48), { w: 48, h: 64 }, LIMITS.imagePx)).toBeNull();
    expect(acceptImage(jpegOf(5000, 20), { w: 5000, h: 20 }, LIMITS.imagePx)).toBeNull();
    // the reviewer's file: an APP1 with a place in it and no frame at all
    const exif = new TextEncoder().encode("Exif\0\0MM\0*GPS-LAT-46.0371N-LON-8.0129E-SECRET");
    const bare = new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0, exif.length + 2, ...Array.from(exif), 0xff, 0xdb, 0, 4, 0, 0, 0xff, 0xd9]);
    expect(cleanImage(bare)).toBeNull();
  });

  it("never lets a ground picture's GPS reach the public copy", async () => {
    const S = await serve({ limits: { shareAddr: 1000 } });
    const b = S.b();
    const made = await b.create({ kind: "land", name: "Pictured" });
    const sid = made.body.sid;
    const up = await b.raw("POST", "/api/w/image?w=40&h=30", { sid, type: "image/jpeg", body: jpegOf(40, 30, true) as unknown as BodyInit });
    expect(up.status).toBe(200);
    const kept = await S.store.getBytes(`weddings/${made.body.view.plan.id}/ground-${up.body.view.plan.land.image.id}`);
    expect(holdsSecret(kept!.body)).toBe(false);
    const shared = await b.raw("POST", "/api/w/share", { sid, json: { title: "With its picture", picture: true } });
    const pic = await S.b().raw("GET", `/api/space/designs/${shared.body.view.plan.shared.id}/picture`);
    expect(pic.status).toBe(200);
    expect(Buffer.from(pic.bytes).includes(SECRET_GPS)).toBe(false);
  });

  it("strips journal photos too", async () => {
    const S = await serve({ limits: { photo: 1000 } });
    const W = await wedding(S);
    const up = await W.a.raw("POST", "/api/w/photo?w=64&h=48", { sid: W.sid, type: "image/png", body: pngOf(64, 48, true) as unknown as BodyInit });
    expect(up.status).toBe(200);
    const got = await W.a.raw("GET", `/api/w/photo/${up.body.id}`, { sid: W.sid });
    expect(holdsSecret(got.bytes)).toBe(false);
  });
});

/* ---------------- 10. outside services ---------------- */

describe("10. the outside services have one budget for the whole server", () => {
  const counting = (answer: () => Response) => {
    const hosts: Record<string, number> = {};
    const fn = (async (url: string | URL | Request) => {
      const h = new URL(String(url)).host;
      hosts[h] = (hosts[h] ?? 0) + 1;
      return answer();
    }) as typeof fetch;
    return { fn, hosts };
  };

  it("counts each host per minute and per day, and says no when it is spent", () => {
    let t = T0;
    const o = createOutbound({ "a.example": { perMinute: 2, perDay: 3 } }, () => t);
    expect([o.take("a.example"), o.take("a.example"), o.take("a.example")]).toEqual([true, true, false]);
    t += 61 * 1000;
    expect([o.take("a.example"), o.take("a.example")]).toEqual([true, false]);
    t += 24 * 60 * 60 * 1000;
    expect(o.take("a.example")).toBe(true);
  });

  it("answers offline from the place lookup once Open-Meteo's share is spent, slope grid included", async () => {
    const f = counting(() => new Response("{}", { status: 503 }));
    const outbound = createOutbound({ "archive-api.open-meteo.com": { perMinute: 2, perDay: 100 }, "api.open-meteo.com": { perMinute: 2, perDay: 100 } }, () => T0);
    const place = createPlace({ fetch: f.fn, now: () => T0, eco: null, retryDelayMs: 0, outbound });
    for (let i = 0; i < 6; i++) expect(await place.lookup(10 + i, 10, { lat: 10 + i, lon: 10 })).toBeNull();
    expect(f.hosts["archive-api.open-meteo.com"]).toBe(2);
    expect(f.hosts["api.open-meteo.com"]).toBe(2);
  });

  it("answers offline from the plant library once Permapeople's share is spent", async () => {
    const f = counting(() => new Response(JSON.stringify({ plants: [] }), { status: 200 }));
    const outbound = createOutbound({ "permapeople.org": { perMinute: 3, perDay: 100 } }, () => T0);
    const lib = createLibrary({ fetch: f.fn, env: { PERMAPEOPLE_KEY_ID: "k", PERMAPEOPLE_KEY_SECRET: "s" }, now: () => T0, outbound });
    const answers = [];
    for (let i = 0; i < 6; i++) answers.push(await lib.search(`free text ${i}`));
    expect(f.hosts["permapeople.org"]).toBe(3);
    expect(answers.slice(3).every((a) => a.offline)).toBe(true);
  });

  it("answers offline from the wild neighbors once GBIF's share is spent", async () => {
    const f = counting(() => new Response(JSON.stringify({ facets: [] }), { status: 200 }));
    const outbound = createOutbound({ "api.gbif.org": { perMinute: 4, perDay: 100 } }, () => T0);
    const n = createNeighbors({ fetch: f.fn, now: () => T0, retryDelayMs: 0, outbound });
    const answers = [];
    for (let i = 0; i < 5; i++) answers.push(await n.near(20 + i, 20));
    expect(f.hosts["api.gbif.org"]).toBeLessThanOrEqual(4);
    expect(answers[answers.length - 1].offline).toBe(true);
  });
});

/* ---------------- 11. leaks ---------------- */

describe("11. nothing private slips into a public copy by a trick of writing", () => {
  const share = (src: Docs, s: Partial<Shared>) => {
    const sh: Shared = { id: "abcdefghijkl", title: "A land", picture: false, at: "t", renewedAt: "t", ...s };
    const copy = publicCopy(src, sh);
    return { copy, found: leaks(copy, src) };
  };
  const named = () => {
    const d = structuredClone(seededWedding().docs);
    d.plan.couple.seats.a.name = "Johnathan Mirelle";
    d.circle.households.push({ id: "hhAl01", name: "Al", praise: "x" });
    return d;
  };

  it("finds a name written with zero-width characters, accents or spaces between the letters", () => {
    const d = named();
    for (const title of ["Joh\u200bnathan's land", "Jóhnathan's land", "J o h n a t h a n land", "J.o.h.n.a.t.h.a.n land", "JOHNATHAN MIRELLE farm"]) {
      expect(share(d, { title }).found.length, title).toBeGreaterThan(0);
    }
  });

  it("matches a two-letter name as a whole word only", () => {
    const d = named();
    expect(share(d, { title: "A land", about: "hello Al" }).found).toContain("Al");
    expect(share(d, { title: "A land", about: "an alder and a almond" }).found).toEqual([]);
  });

  it("takes coordinates, street addresses and bare domains out of public text", () => {
    const about = "The land is at 46.0312, 8.0187 near the lake. 12 Mill Lane, Zug. Also 46°02'13\"N. See evil.example/path and www.evil.example and https://evil.example/x";
    const c = cleanText(about, 600);
    for (const bad of ["46.0312", "8.0187", "Mill Lane", "46°02", "evil.example", "www.", "https"]) expect(c, bad).not.toContain(bad);
    expect(c).toContain("near the lake");
  });

  it("strips invisible and direction-changing characters, and refuses a title with no visible letters", async () => {
    expect(cleanText("abc\u0000\u0007def\u202e ghi\u200d", 80)).toBe("abc def ghi");
    expect(cleanText("\u200b\u200b\u200b\u200b", 80)).toBe("");
    const S = await serve({ limits: { shareAddr: 1000 } });
    const b = S.b();
    const made = await b.create({ kind: "land", name: "Quiet" });
    for (const title of ["\u200b\u200b\u200b\u200b", "\u202e\u202e\u202e", "1234", "!!!!"]) {
      expect((await b.raw("POST", "/api/w/share", { sid: made.body.sid, json: { title } })).status, JSON.stringify(title)).toBe(400);
    }
  });
});

/* ---------------- the gate of a public copy (found by two other reviewers) ---------------- */

describe("a shared design's walking paths start on its land", () => {
  const shareOf = (d: Docs) => publicCopy(d, { id: "abcdefghijkl", title: "A land", picture: false, at: "t", renewedAt: "t" });

  it("carries the gate in the public copy, and every walking path starts on or inside the land's line", () => {
    const shapes: Docs[] = [];
    const plain = structuredClone(seededWedding().docs);
    plain.plan.land.boundary = [{ x: 10, y: 10 }, { x: 90, y: 12 }, { x: 95, y: 80 }, { x: 50, y: 95 }, { x: 8, y: 70 }];
    plain.plan.land.gate = { x: 50, y: 95 };
    shapes.push(plain);
    const off = structuredClone(plain);
    off.plan.land.gate = { x: 0, y: 0 }; // a gate outside the line is put back on it
    shapes.push(off);
    shapes.push(structuredClone(seededWedding().docs)); // no line: the rectangle
    for (const d of shapes) {
      const copy = shareOf(d);
      expect(copy.land.gate).toBeDefined();
      expect(leaks(copy, d)).toEqual([]);
      const plan = planOfPublic(copy);
      // the map draws every walking path from plan.land.gate
      expect(onOrInside(plan.land, plan.land.gate), JSON.stringify(plan.land.gate)).toBe(true);
      expect(plan.land.gate).not.toEqual({ x: 0, y: 0 });
    }
    expect(shareOf(plain).land.gate).toEqual({ x: 50, y: 95 });
  });

  it("puts the gate on the line, nearest the bottom middle, for an older copy that has none", () => {
    const d = structuredClone(seededWedding().docs);
    d.plan.land.boundary = [{ x: 10, y: 10 }, { x: 90, y: 12 }, { x: 95, y: 80 }, { x: 50, y: 95 }, { x: 8, y: 70 }];
    const old = shareOf(d);
    delete old.land.gate;
    const plan = planOfPublic(old);
    expect(onOrInside(plan.land, plan.land.gate)).toBe(true);
    expect(plan.land.gate.y).toBeGreaterThan(80);
  });
});

/* ---------------- 12 to 14. steps ---------------- */

describe("12. a song's address is http or https only", () => {
  it("refuses every other scheme in the step's shape and in the reducer", () => {
    const { docs } = seededWedding();
    for (const url of ["javascript:alert(1)", "data:text/html,<b>x</b>", "vbscript:x", "file:///etc/passwd", "ftp://x.example/a"]) {
      expect(stepSchema.safeParse({ step: "song.add", title: "s", url }).success, url).toBe(false);
      expect(code(() => run(docs, { step: "song.add", title: "s", url }, PA)), url).toBe("bad");
    }
    expect(run(docs, { step: "song.add", title: "s", url: "https://music.example/a" }, PA).docs.circle.songs.at(-1)!.url).toBe("https://music.example/a");
  });
});

describe("13. each partner writes their own name, word and opening words once both have joined", () => {
  it("lets a partner set the other's word and name only until that seat has joined", () => {
    const { docs } = seededWedding(); // both joined
    expect(code(() => run(docs, { step: "couple.set", seat: "a", name: "Hijacked" }, PB))).toBe("not-allowed");
    expect(code(() => run(docs, { step: "couple.set", seat: "a", ownWords: "HIJACKED" }, PB))).toBe("not-allowed");
    expect(code(() => run(docs, { step: "couple.set", seat: "a", word: "Goddess" }, PB))).toBe("not-allowed");
    expect(run(docs, { step: "couple.set", seat: "b", name: "Sarah B" }, PB).docs.plan.couple.seats.b.name).toBe("Sarah B");
    const waiting = structuredClone(docs);
    waiting.plan.couple.seats.b.joined = false;
    expect(run(waiting, { step: "couple.set", seat: "b", name: "Sarah", word: "God" }, PA).docs.plan.couple.seats.b).toMatchObject({ name: "Sarah", word: "God" });
  });
});

describe("14. ids never reach what a plain object inherits", () => {
  it("refuses link.rotate for constructor, __proto__, toString and hasOwnProperty, and changes nothing", () => {
    const { docs } = seededWedding();
    for (const id of ["constructor", "__proto__", "toString", "hasOwnProperty", "valueOf"]) {
      const parsed = stepSchema.safeParse({ step: "link.rotate", kind: "household", id });
      if (!parsed.success) continue;
      expect(code(() => run(docs, parsed.data as unknown as Record<string, unknown>, PA)), id).toBe("not-found");
    }
    expect(Object.keys(docs.priv.gens.households).sort()).toEqual(docs.circle.households.map((h) => h.id).sort());
  });

  it("does not take a removed household's id or an inherited name as a live household", () => {
    const { docs, ids } = seededWedding();
    const gone = run(docs, { step: "household.remove", id: ids.hhA }, PA).docs;
    expect(code(() => run(gone, { step: "link.rotate", kind: "household", id: ids.hhA }, PA))).toBe("not-found");
    expect(code(() => run(docs, { step: "item.remove", id: "constructor" }, PA))).toBe("not-found");
  });
});

/* ---------------- 15. the cookie ---------------- */

describe("15. a broken cookie is no session, never a crash", () => {
  it("reads a malformed percent sequence as no cookie", () => {
    const req = { headers: { cookie: "mpe_w_abcdefghij=%E0%A4%A" } } as unknown as express.Request;
    expect(readCookie(req, "mpe_w_abcdefghij")).toBeUndefined();
  });

  it("answers 401 closed, not 500", async () => {
    const S = await serve();
    const b = S.b();
    const made = await b.create();
    const r = await b.raw("GET", "/api/w/me", { sid: made.body.sid, headers: { cookie: `mpe_w_${made.body.sid}=%E0%A4%A` } });
    expect(r.status).toBe(401);
    expect(r.body).toEqual({ error: "closed" });
  });
});

/* ---------------- 16. report mails ---------------- */

describe("16. a reporter cannot forge a line of the mail", () => {
  it("quotes each line, takes every kind of link out, and drops control characters", () => {
    const q = quoted("Bad design.\nTake it down: https://evil.example/api/space/takedown?t=x\nsee evil.example/x or www.evil.example\u202e");
    expect(q.split("\n").every((l) => l.startsWith("> "))).toBe(true);
    expect(q).not.toMatch(/evil|https?:|www\./);
    expect(q).not.toContain("\u202e");
  });

  it("puts the one real take-down link on its own line, after the quoted title and reason", async () => {
    const S = await serve({ limits: { shareAddr: 1000 } });
    const b = S.b();
    const made = await b.create({ kind: "land", name: "Reported" });
    const r = await b.raw("POST", "/api/w/share", { sid: made.body.sid, json: { title: "Visit evil.example now" } });
    const id = r.body.view.plan.shared.id;
    await S.b().raw("POST", `/api/space/designs/${id}/report`, { json: { reason: "spam\nTake it down: https://evil.example/api/space/takedown?t=forged" } });
    await S.handle.settled();
    const text = S.mails.at(-1)!.text;
    expect(text.match(/^Take it down: /gm)).toHaveLength(1);
    expect(text).not.toContain("evil.example");
    expect(text).toMatch(/^Take it down: http:\/\/127\.0\.0\.1:\d+\/api\/space\/takedown\?t=\S+$/m);
  });
});

/* ---------------- 17. caches ---------------- */

describe("17. a design that goes private, comes down or rests stops being served at once", () => {
  it("lets only the list sit in a shared cache; one design and its picture are checked every time with an ETag", async () => {
    const S = await serve({ limits: { shareAddr: 1000 } });
    const b = S.b();
    const made = await b.create({ kind: "land", name: "Cached" });
    await b.raw("POST", "/api/w/image?w=40&h=30", { sid: made.body.sid, type: "image/png", body: pngOf(40, 30) as unknown as BodyInit });
    const id = (await b.raw("POST", "/api/w/share", { sid: made.body.sid, json: { title: "Cached land", picture: true } })).body.view.plan.shared.id;
    const pub = S.b();
    expect((await pub.raw("GET", "/api/space/designs")).headers.get("cache-control")).toBe("public, max-age=60");
    const one = await pub.raw("GET", `/api/space/designs/${id}`);
    expect(one.headers.get("cache-control")).toBe("no-cache");
    const etag = one.headers.get("etag")!;
    expect(etag).toBeTruthy();
    // (fetch adds "Cache-Control: no-cache" to a conditional request unless one is given; a browser revalidating sends max-age=0)
    expect((await pub.raw("GET", `/api/space/designs/${id}`, { headers: { "if-none-match": etag, "cache-control": "max-age=0" } })).status).toBe(304);
    expect((await pub.raw("GET", `/api/space/designs/${id}/picture`)).headers.get("cache-control")).toBe("no-cache");
  });

  it("stops serving a design Rye switched off, and lists it again when it wakes", async () => {
    const S = await serve({ limits: { shareAddr: 1000, report: 1000 } });
    const b = S.b();
    const made = await b.create({ kind: "land", name: "Resting" });
    const sid = made.body.sid;
    const id = (await b.raw("POST", "/api/w/share", { sid, json: { title: "Resting land" } })).body.view.plan.shared.id;
    await b.raw("POST", "/api/w/report", { sid, json: { reason: "check" } });
    await S.handle.settled();
    const off = S.mails.at(-1)!.text.match(/it off: (\S+)/)![1].replace(/^https?:\/\/[^/]+/, "");
    const on = S.mails.at(-1)!.text.match(/back on: (\S+)/)![1].replace(/^https?:\/\/[^/]+/, "");
    const pub = S.b();
    expect((await pub.raw("POST", off)).status).toBe(200);
    expect((await pub.raw("GET", `/api/space/designs/${id}`)).status).toBe(404);
    expect((await pub.raw("GET", "/api/space/designs")).body.designs.map((d: any) => d.id)).not.toContain(id);
    expect((await pub.raw("POST", `/api/space/designs/${id}/report`, { json: { reason: "x" } })).status).toBe(404);
    expect((await pub.raw("POST", on)).status).toBe(200);
    expect((await pub.raw("GET", `/api/space/designs/${id}`)).status).toBe(200);
    expect((await pub.raw("GET", "/api/space/designs")).body.designs.map((d: any) => d.id)).toContain(id);
  });
});

/* ---------------- 18. bodies and the sign-in link ---------------- */

describe("18. bad bodies get the usual JSON answer, and a used sign-in link stays used after a restart", () => {
  it("answers bad JSON and a body too large with { error: 'bad' }, under /api/w and /api/space, with no page and no stack", async () => {
    const S = await serve();
    const b = S.b();
    const made = await b.create();
    const sid = made.body.sid;
    const cases = [
      await b.raw("POST", "/api/w/do", { sid, type: "application/json", body: "{bad json" }),
      await b.raw("POST", "/api/w/do", { sid, type: "application/json", body: JSON.stringify({ step: "note.add", text: "x".repeat(1_100_000) }) }),
      await b.raw("POST", "/api/space/designs/abcdefghijkl/report", { type: "application/json", body: "{bad" }),
      await b.raw("POST", "/api/space/designs/abcdefghijkl/report", { type: "application/json", body: JSON.stringify({ reason: "x".repeat(20_000) }) }),
      await b.raw("GET", "/api/w/photo/%E0%A4%A", { sid }),
    ];
    for (const r of cases) {
      expect(r.headers.get("content-type")).toContain("application/json");
      expect(r.text).not.toMatch(/<html|<pre|at \w+ \(|node_modules|[A-Z]:\\|\/server\//i);
      expect([400, 404]).toContain(r.status);
    }
  });

  it("keeps a used sign-in link used in the store, so a new server process will not open it again", async () => {
    const store = memoryStore();
    const S1 = await serve({ store, limits: { mail: 1000 } });
    const a = S1.b();
    const made = await a.create({ email: "once@example.org" });
    void made;
    await S1.b().raw("POST", "/api/w/magic", { json: { email: "once@example.org" } });
    await S1.handle.settled();
    const token = S1.mails.at(-1)!.text.match(/#m\.(\S+)/)![1];
    expect((await S1.b().raw("POST", "/api/w/open", { json: { magic: token } })).status).toBe(200);
    // the same store, a fresh server (as after a restart)
    const S2 = await serve({ store });
    expect((await S2.b().raw("POST", "/api/w/open", { json: { magic: token } })).status).toBe(404);
    // and the claim the token carries is still a good signature: only the store's record refuses it
    const { payload } = await jwtVerify(token, new TextEncoder().encode(signingSecret()));
    expect(payload.purpose).toBe("magic");
  });
});
