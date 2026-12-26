/*
 * Lane SEC3: the fixes from the second build's security and privacy review
 * (qa4, reviewer C), each with its test, and two guards that run in CI from
 * now on: the role table (every step by an elder, a household and a guest)
 * and the allow-list of every field a non-partner is ever sent.
 *
 *  1. A design that is gone (deleted, its three days up, switched off) leaves
 *     every settlement at once; leaving, removal and closing take its copy too.
 *  2. Only the partner who wrote a note switches it between "just for the two
 *     of us" and shared.
 *  3. A photo, and the picture under the map, are asked again on every look.
 *  4. A land design keeps a partner's note to itself unless told otherwise.
 *  5. One domain keeps at most 12 gatherings; the keepers' link can be replaced.
 *  6. "Forget on this device" ends this browser's session for the design.
 *  7. An elder is never sent a child's name, not even in a label.
 *  8. The guards on shared words: dates written out, a birth town, and a
 *     settlement's words.
 */

import express from "express";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { applyStep } from "../../shared/wedding/apply";
import { dateForms, leaks, privateInWords, publicCopy, type PublicDesign } from "../../shared/wedding/commons";
import { birthGatheringTitle, birthTreeItem, nextGroveSpot } from "../../shared/wedding/grove";
import { applySettleStep, joinDomain, newSettlement, settleStepSchema, SETTLE_LIMITS, type Settlement, type SettleStep, type SettleWho } from "../../shared/wedding/settlement";
import { SETTLE_COPY } from "../../shared/wedding/settlementCopy";
import { stepSchema, STEP_ROLES, StepError, type Step, type StepName } from "../../shared/wedding/steps";
import type { Actor, Docs, Journal, Role } from "../../shared/wedding/types";
import { viewFor } from "../../shared/wedding/view";
import { DEVICE_COPY } from "../../client/src/components/wedding/journey/OnThisDevice";
import { registerWeddingRoutes, type WeddingHandle } from "./index";
import { jpegOf } from "./imagefixtures";
import { signSwitch } from "./session";
import { byDesignKey, copyKey, thumbKey } from "./settlement";
import { memoryStore, type WeddingStore } from "./store";
import { ELDER, freshWedding, GUEST, hh, itemIn, makeCtx, PA, PB, run, seededWedding } from "./testkit";

/* ---------------- HTTP, in this process ---------------- */

interface Reply {
  status: number;
  body: any;
  headers: Headers;
}
let ipCounter = 0;

class Browser {
  jar = new Map<string, string>();
  ip = `10.31.0.${++ipCounter}`;
  constructor(private base: string) {}
  async raw(method: string, url: string, opts: { sid?: string | null; ssid?: string | null; json?: unknown; type?: string; body?: BodyInit; headers?: Record<string, string> } = {}): Promise<Reply> {
    const headers: Record<string, string> = { "x-forwarded-for": this.ip, ...(opts.headers ?? {}) };
    if (opts.sid) headers["x-wedding"] = opts.sid;
    if (opts.ssid) headers["x-settlement"] = opts.ssid;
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
      const v = decodeURIComponent(pair.slice(i + 1));
      // a cleared cookie comes back empty and already expired: the browser drops it
      if (!v || /expires=Thu, 01 Jan 1970/i.test(c)) this.jar.delete(pair.slice(0, i));
      else this.jar.set(pair.slice(0, i), v);
    }
    const text = await res.text();
    let json: any = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = text;
    }
    return { status: res.status, body: json, headers: res.headers };
  }
  do(sid: string, step: Record<string, unknown>) {
    return this.raw("POST", "/api/w/do", { sid, json: step });
  }
  /** a land design begun by one person, with a tree */
  async design(name = "Sarah", label = "the pear by the pond") {
    const made = await this.raw("POST", "/api/w", { json: { a: { word: "Goddess", name }, b: { word: "God" }, kind: "land", name: "Hill Farm" } });
    const sid = made.body.sid as string;
    await this.do(sid, { step: "item.add", item: { role: "orchard", label, at: { x: 10, y: 10 }, qty: 1, when: "day", gift: { open: false } } });
    return { sid, wid: made.body.view.plan.id as string, links: made.body.links as { me: string; invite?: string } };
  }
}

function setup() {
  const ctx = {
    server: undefined as unknown as ReturnType<ReturnType<typeof express>["listen"]>,
    base: "",
    store: memoryStore() as WeddingStore,
    handle: undefined as unknown as WeddingHandle,
    clock: Date.parse("2026-11-26T10:00:00.000Z"),
  };
  beforeAll(async () => {
    const app = express();
    app.set("trust proxy", 1);
    ctx.handle = registerWeddingRoutes(app, {
      store: ctx.store,
      now: () => ctx.clock,
      limits: { create: 1000, steps: 100000, stepsPartner: 100000, stepsAddr: 100000, image: 1000, photo: 1000 },
      mailer: async () => true,
      settle: { limits: { new: 1000, join: 1000, send: 1000, report: 1000, do: 100000, doAddr: 100000 } },
    } as Parameters<typeof registerWeddingRoutes>[1]);
    ctx.server = app.listen(0);
    await new Promise((r) => ctx.server.once("listening", r));
    ctx.base = `http://127.0.0.1:${(ctx.server.address() as import("net").AddressInfo).port}`;
  });
  afterAll(() => ctx.server.close());

  const begin = async (name = "Linden Hollow") => {
    const b = new Browser(ctx.base);
    const own = await b.design("Kai");
    const r = await b.raw("POST", "/api/w/settle/new", { sid: own.sid, json: { name, words: "Families by the river." } });
    expect(r.status).toBe(200);
    return { b, own, ssid: r.body.ssid as string, id: r.body.view.id as string, links: r.body.links as { keeper: string; invite: string } };
  };
  const neighbor = async (invite: string, goesBy: string, opts: { name?: string; publicMap?: boolean } = {}) => {
    const b = new Browser(ctx.base);
    const own = await b.design(opts.name ?? "Mira");
    const o = await b.raw("POST", "/api/w/settle/open", { json: { key: invite } });
    expect(o.status).toBe(200);
    const id = o.body.id as string;
    const j = await b.raw("POST", `/api/w/settle/${id}/join`, { sid: own.sid, ssid: o.body.ssid, json: { goesBy, ...(opts.publicMap ? { publicMap: true } : {}) } });
    expect(j.status).toBe(200);
    return { b, own, ssid: o.body.ssid as string, id, domainId: j.body.domainId as string };
  };
  /** a listed settlement with one neighbor drawn on its public map */
  const listedWith = async () => {
    const k = await begin("Rowan Rise");
    const n = await neighbor(k.links.invite, "The Hazels", { publicMap: true });
    const on = await k.b.raw("POST", `/api/w/settle/${k.id}/do`, { ssid: k.ssid, json: { step: "listed.set", on: true } });
    const pid = on.body.view.listed.pid as string;
    const pub = new Browser(ctx.base);
    expect((await pub.raw("GET", `/api/space/settlements/${pid}`)).body.domains).toHaveLength(1);
    // a work party for the neighbor's land, called by the neighbor: it is the neighbor's own, and goes with it
    await n.b.raw("POST", `/api/w/settle/${k.id}/do`, { sid: n.own.sid, ssid: n.ssid, json: { step: "gathering.add", kind: "work-party", date: "2027-04-10" } });
    return { k, n, pid, pub };
  };
  /** the domain is gone everywhere: the keeper's view, its copy, the public map, the reverse list */
  const goneEverywhere = async (l: Awaited<ReturnType<typeof listedWith>>) => {
    // first what nobody's look can have tidied (a keeper's read still prunes, as a backstop): the stored record,
    // the copy, the domain's own copy route and the public map
    const stored = await ctx.handle.settlements.load(l.k.id);
    expect(stored?.domains.map((d) => d.id) ?? []).not.toContain(l.n.domainId);
    expect(await ctx.store.get(copyKey(l.k.id, l.n.domainId))).toBeNull();
    expect((await l.k.b.raw("GET", `/api/w/settle/${l.k.id}/domains/${l.n.domainId}`, { ssid: l.k.ssid })).status).toBe(404);
    const pub = await l.pub.raw("GET", `/api/space/settlements/${l.pid}`);
    expect(pub.body.domains).toEqual([]);
    expect(pub.body.count).toBe(0);
    const view = await l.k.b.raw("GET", `/api/w/settle/${l.k.id}`, { ssid: l.k.ssid });
    expect(view.status).toBe(200);
    expect(view.body.domains.map((d: any) => d.goesBy)).not.toContain("The Hazels");
    expect(view.body.gatherings).toEqual([]);
    expect(await ctx.store.get(thumbKey(l.k.id, l.n.domainId))).toBeNull();
    expect(await ctx.store.get(byDesignKey(l.n.own.wid))).toBeNull();
  };
  return { ctx, begin, neighbor, listedWith, goneEverywhere };
}

/* ---------------- 1. a design that is gone leaves every settlement at once ---------------- */

describe("1. a design that is gone leaves every settlement at once", () => {
  const S = setup();

  it("deleted: out of the keeper's view, its copy, the public map and the reverse list, in the same request", async () => {
    const l = await S.listedWith();
    // a second settlement it joined goes too
    const k2 = await S.begin("Second Hollow");
    const o = await l.n.b.raw("POST", "/api/w/settle/open", { json: { key: k2.links.invite } });
    expect((await l.n.b.raw("POST", `/api/w/settle/${k2.id}/join`, { sid: l.n.own.sid, ssid: o.body.ssid, json: { goesBy: "Hazels again" } })).status).toBe(200);
    const del = await l.n.b.do(l.n.own.sid, { step: "delete.ask" });
    expect(del.body).toEqual({ deleted: true });
    // nothing waits for an hour, or for a keeper's look: the public map is clean before anyone opens the settlement
    expect((await l.pub.raw("GET", `/api/space/settlements/${l.pid}`)).body.domains).toEqual([]);
    await S.goneEverywhere(l);
    const v2 = await k2.b.raw("GET", `/api/w/settle/${k2.id}`, { ssid: k2.ssid });
    expect(v2.body.domains).toEqual([]);
  });

  it("when its three days are up (the next time anyone asks for it)", async () => {
    const l = await S.listedWith();
    const wid = l.n.own.wid;
    // the other partner joined, so a delete asks and waits three days
    await S.ctx.handle.repo.mutate(wid, (d) => ({ docs: { ...d, plan: { ...d.plan, couple: { ...d.plan.couple, seats: { ...d.plan.couple.seats, b: { ...d.plan.couple.seats.b, joined: true } } } } }, touched: ["plan"], result: null }));
    expect((await l.n.b.do(l.n.own.sid, { step: "delete.ask" })).status).toBe(200);
    expect((await l.pub.raw("GET", `/api/space/settlements/${l.pid}`)).body.domains).toHaveLength(1);
    S.ctx.clock += 4 * 86400000;
    try {
      expect(await S.ctx.handle.repo.load(wid)).toBeNull();
      await S.ctx.handle.settled();
      await S.goneEverywhere(l);
    } finally {
      S.ctx.clock -= 4 * 86400000;
    }
  });

  it("when its three days are up and the sweep finds it", async () => {
    const l = await S.listedWith();
    const wid = l.n.own.wid;
    await S.ctx.handle.repo.mutate(wid, (d) => ({ docs: { ...d, priv: { ...d.priv, deleteAsk: { by: "a", at: new Date(S.ctx.clock - 4 * 86400000).toISOString() } } }, touched: ["priv"], result: null }));
    await S.ctx.handle.sweep();
    await S.goneEverywhere(l);
  });

  it("when its three days run out while one of its own settlement steps is being asked (no waiting on itself)", async () => {
    const l = await S.listedWith();
    const wid = l.n.own.wid;
    await S.ctx.handle.repo.mutate(wid, (d) => ({ docs: { ...d, priv: { ...d.priv, deleteAsk: { by: "a", at: new Date(S.ctx.clock - 4 * 86400000).toISOString() } } }, touched: ["priv"], result: null }));
    // the design is found due inside the settlement's own lane: the step is refused, and the leaving follows right after
    const r = await l.n.b.raw("POST", `/api/w/settle/${l.k.id}/do`, { sid: l.n.own.sid, ssid: l.n.ssid, json: { step: "publicMap.set", on: false } });
    expect([403, 404]).toContain(r.status);
    await S.ctx.handle.settled();
    await S.goneEverywhere(l);
  });

  it("when Rye switches it off", async () => {
    const l = await S.listedWith();
    const t = await signSwitch(l.n.own.wid);
    const rye = new Browser(S.ctx.base);
    expect((await rye.raw("POST", `/api/w/switch?t=${encodeURIComponent(t)}&to=off`)).status).toBe(200);
    await S.goneEverywhere(l);
  });

  it("when it leaves, when a keeper removes it, and when the settlement closes", async () => {
    const a = await S.listedWith();
    expect((await a.n.b.raw("POST", `/api/w/settle/${a.k.id}/do`, { sid: a.n.own.sid, ssid: a.n.ssid, json: { step: "leave" } })).status).toBe(200);
    await S.goneEverywhere(a);

    const b = await S.listedWith();
    expect((await b.k.b.raw("POST", `/api/w/settle/${b.k.id}/do`, { ssid: b.k.ssid, json: { step: "domain.remove", id: b.n.domainId } })).status).toBe(200);
    await S.goneEverywhere(b);

    const c = await S.listedWith();
    expect((await c.k.b.raw("POST", `/api/w/settle/${c.k.id}/close`, { ssid: c.k.ssid, json: { confirm: "close" } })).status).toBe(200);
    expect((await c.pub.raw("GET", `/api/space/settlements/${c.pid}`)).status).toBe(404);
    expect(await S.ctx.store.list(`weddings/settlements/${c.k.id}/`)).toEqual([]);
    expect(await S.ctx.store.get(byDesignKey(c.n.own.wid))).toBeNull();
    // and its design, deleted afterwards, finds nothing left to take out
    expect((await c.n.b.do(c.n.own.sid, { step: "delete.ask" })).body).toEqual({ deleted: true });
  });
});

/* ---------------- 2. only the partner who wrote a note may switch it ---------------- */

describe("2. only the partner who wrote a note switches it between private and shared", () => {
  it("refuses the other partner both ways, and lets the writer", () => {
    const ctx = makeCtx(100);
    let d = freshWedding(ctx);
    d = { ...d, plan: { ...d.plan, couple: { ...d.plan.couple, seats: { ...d.plan.couple.seats, b: { ...d.plan.couple.seats.b, joined: true } } } } };
    const a = run(d, { step: "journal.add", text: "Written by a" }, PA, ctx);
    for (const priv of [true, false]) {
      expect(() => run(a.docs, { step: "journal.private", id: a.id, private: priv }, PB, ctx)).toThrow(/not-allowed/);
    }
    const kept = run(a.docs, { step: "journal.private", id: a.id, private: true }, PA, ctx).docs;
    expect(kept.after.journal.find((j) => j.id === a.id)!.private).toBe(true);
    expect(() => run(kept, { step: "journal.private", id: a.id, private: false }, PB, ctx)).toThrow(/not-allowed/);
    expect(run(kept, { step: "journal.private", id: a.id, private: false }, PA, ctx).docs.after.journal.find((j) => j.id === a.id)!.private).toBeUndefined();
  });
});

/* ---------------- 3. photos and the picture under the map are asked again on every look ---------------- */

describe("3. a photo is asked again on every look, so one made just for me stops at once", () => {
  const S = setup();

  it("photo: private, no-cache with an ETag; a 304 while it is shown; a 404 to the household once it is hidden", async () => {
    const a = new Browser(S.ctx.base);
    const made = await a.raw("POST", "/api/w", { json: { a: { word: "God" }, b: { word: "Goddess" }, kind: "land", name: "Cedar Hollow" } });
    const sid = made.body.sid as string;
    const up = await a.raw("POST", "/api/w/photo?w=320&h=240", { sid, type: "image/jpeg", body: jpegOf(320, 240) as unknown as BodyInit });
    const photo = up.body.id as string;
    const note = await a.do(sid, { step: "journal.add", text: "The swale held the rain.", photo: { id: photo, w: 320, h: 240 }, private: false });
    expect(note.status).toBe(200);
    await a.do(sid, { step: "plan.plantingDay", on: true });
    const hhR = await a.do(sid, { step: "household.add", name: "The Larsens", praise: "Kind to all." });
    const links = (await a.raw("GET", "/api/w/links", { sid })).body;
    const house = new Browser(S.ctx.base);
    const sidH = (await house.raw("POST", "/api/w/open", { json: { key: links.households[hhR.body.id] } })).body.sid as string;

    const first = await house.raw("GET", `/api/w/photo/${photo}`, { sid: sidH });
    expect(first.status).toBe(200);
    expect(first.headers.get("cache-control")).toBe("private, no-cache");
    expect(first.headers.get("cache-control")).not.toMatch(/immutable|max-age=[1-9]/);
    const etag = first.headers.get("etag")!;
    expect(etag).toBeTruthy();
    expect((await house.raw("GET", `/api/w/photo/${photo}`, { sid: sidH, headers: { "if-none-match": etag, "cache-control": "max-age=0" } })).status).toBe(304);
    // made just for me: the next look, even with the old ETag, is a 404
    expect((await a.do(sid, { step: "journal.private", id: note.body.id, private: true })).status).toBe(200);
    expect((await house.raw("GET", `/api/w/photo/${photo}`, { sid: sidH, headers: { "if-none-match": etag, "cache-control": "max-age=0" } })).status).toBe(404);
    // the partner still sees it
    expect((await a.raw("GET", `/api/w/photo/${photo}`, { sid })).status).toBe(200);
  });

  it("the picture under the map: private, no-cache with an ETag, and a 404 once it is taken away", async () => {
    const a = new Browser(S.ctx.base);
    const own = await a.design();
    const up = await a.raw("POST", "/api/w/image?w=320&h=240", { sid: own.sid, type: "image/jpeg", body: jpegOf(320, 240) as unknown as BodyInit });
    expect(up.status).toBe(200);
    const id = up.body.view.plan.land.image.id as string;
    const g = await a.raw("GET", `/api/w/image/${id}`, { sid: own.sid });
    expect(g.status).toBe(200);
    expect(g.headers.get("cache-control")).toBe("private, no-cache");
    const etag = g.headers.get("etag")!;
    expect((await a.raw("GET", `/api/w/image/${id}`, { sid: own.sid, headers: { "if-none-match": etag, "cache-control": "max-age=0" } })).status).toBe(304);
    expect((await a.do(own.sid, { step: "land.set", image: null })).status).toBe(200);
    expect((await a.raw("GET", `/api/w/image/${id}`, { sid: own.sid, headers: { "if-none-match": etag, "cache-control": "max-age=0" } })).status).toBe(404);
  });
});

/* ---------------- 4. a land design keeps a partner's note to itself by default ---------------- */

describe("4. 'just for me' is the reducer's default on a land design", () => {
  const landDocs = (alone: boolean) => {
    const ctx = makeCtx(200);
    let d = freshWedding(ctx);
    d = { ...d, plan: { ...d.plan, kind: "land", couple: { ...d.plan.couple, seats: { ...d.plan.couple.seats, b: { ...d.plan.couple.seats.b, joined: !alone } } } } };
    return { d, ctx };
  };

  it("a wedding: a note with no private field is shared, as before; true keeps it", () => {
    const ctx = makeCtx(300);
    const d = freshWedding(ctx);
    const r = run(d, { step: "journal.add", text: "Shared by default" }, PA, ctx);
    expect(r.docs.after.journal.find((j) => j.id === r.id)!.private).toBeUndefined();
    const k = run(d, { step: "journal.add", text: "Kept", private: true }, PA, ctx);
    expect(k.docs.after.journal.find((j) => j.id === k.id)!.private).toBe(true);
  });

  for (const alone of [true, false]) {
    it(`a land design ${alone ? "of one person" : "of two"}: no private field keeps it; an explicit false shares it`, () => {
      const { d, ctx } = landDocs(alone);
      const r = run(d, { step: "journal.add", text: "Kept by default" }, PA, ctx);
      expect(r.docs.after.journal.find((j) => j.id === r.id)!.private).toBe(true);
      const s = run(d, { step: "journal.add", text: "Shared on purpose", private: false }, PA, ctx);
      expect(s.docs.after.journal.find((j) => j.id === s.id)!.private).toBeUndefined();
      // kept by default, it never reaches a household or a guest
      let docs = run(r.docs, { step: "plan.plantingDay", on: true }, PA, ctx).docs;
      docs = run(docs, { step: "household.add", name: "The Larsens", praise: "Kind." }, PA, ctx).docs;
      const hid = docs.circle.households[0].id;
      for (const who of [hh(hid), GUEST]) expect(JSON.stringify(viewFor(docs, who))).not.toContain("Kept by default");
      // a pin may ride on a note kept by default, never on one shared on purpose
      expect(run(d, { step: "journal.add", text: "Pinned", at: { x: 1, y: 1 } }, PA, ctx).docs.after.journal.at(-1)!.at).toEqual({ x: 1, y: 1 });
      expect(() => run(d, { step: "journal.add", text: "Pinned", private: false, at: { x: 1, y: 1 } }, PA, ctx)).toThrow(/bad/);
    });
  }
});

/* ---------------- 5. gatherings per domain, and a new keepers' link ---------------- */

const KEEPER: SettleWho = { keeper: true, invited: false };
const dom = (id: string): SettleWho => ({ keeper: false, invited: false, domainId: id });
let sn = 0;
const sctx = () => ({ now: "2026-11-26T10:00:00.000Z", id: () => `sid${String(++sn).padStart(7, "0")}` });
const sgo = (doc: Settlement, step: Record<string, unknown>, who: SettleWho) => applySettleStep(doc, settleStepSchema.parse(step) as SettleStep, who, sctx());

describe("5. one domain cannot fill a settlement, and keepers can replace their own link", () => {
  it(`one domain keeps at most ${SETTLE_LIMITS.gatheringsPerDomain} gatherings; another domain still can call one; taking one away makes room`, () => {
    expect(SETTLE_LIMITS.gatheringsPerDomain).toBe(12);
    expect(SETTLE_LIMITS.gatherings).toBe(60);
    let doc = newSettlement("settlement0001", { name: "Linden Hollow" }, sctx());
    const ids: string[] = [];
    for (const goesBy of ["Hazel", "Oak"]) {
      const j = joinDomain(doc, { goesBy, wid: `wid-${goesBy}`, picture: false, alone: false, onPublicMap: false, areaM2: 100 }, sctx());
      doc = j.doc;
      ids.push(j.domain.id);
    }
    for (let i = 0; i < SETTLE_LIMITS.gatheringsPerDomain; i++) doc = sgo(doc, { step: "gathering.add", kind: "common", date: "2027-05-01", title: `Supper ${i}` }, dom(ids[0])).doc;
    expect(() => sgo(doc, { step: "gathering.add", kind: "work-party", date: "2027-05-01" }, dom(ids[0]))).toThrow("full");
    expect(() => sgo(doc, { step: "gathering.add", kind: "common", date: "2027-05-01", title: "One more" }, dom(ids[0]))).toThrow("full");
    const other = sgo(doc, { step: "gathering.add", kind: "work-party", date: "2027-05-01" }, dom(ids[1]));
    expect(other.id).toBeTruthy();
    const one = doc.gatherings[0].id;
    doc = sgo(doc, { step: "gathering.remove", id: one }, dom(ids[0])).doc;
    expect(sgo(doc, { step: "gathering.add", kind: "common", date: "2027-05-02", title: "Room again" }, dom(ids[0])).id).toBeTruthy();
    // the words say the number
    expect(SETTLE_COPY.gatherCap).toContain(String(SETTLE_LIMITS.gatheringsPerDomain));
  });

  it("keeper.renew is a keeper's step only, and moves the keepers' link a generation", () => {
    let doc = newSettlement("settlement0001", { name: "Linden Hollow" }, sctx());
    const j = joinDomain(doc, { goesBy: "Hazel", wid: "wid-h", picture: false, alone: false, onPublicMap: false, areaM2: 100 }, sctx());
    doc = j.doc;
    expect(() => sgo(doc, { step: "keeper.renew" }, dom(j.domain.id))).toThrow("not-allowed");
    expect(() => sgo(doc, { step: "keeper.renew" }, { keeper: false, invited: true })).toThrow("not-allowed");
    const next = sgo(doc, { step: "keeper.renew" }, KEEPER).doc;
    expect(next.gens).toEqual({ keeper: 2, invite: 1 });
  });

  const S = setup();
  it("over HTTP: the old keepers' link and every session it opened stop at once; this browser moves to the new one", async () => {
    const k = await S.begin();
    // a second keeper, on another phone, opened the same keepers' link
    const other = new Browser(S.ctx.base);
    const o = await other.raw("POST", "/api/w/settle/open", { json: { key: k.links.keeper } });
    expect(o.body.view.who.keeper).toBe(true);
    const n = await S.neighbor(k.links.invite, "The Hazels");
    // a domain cannot replace it
    expect((await n.b.raw("POST", `/api/w/settle/${k.id}/do`, { sid: n.own.sid, ssid: n.ssid, json: { step: "keeper.renew" } })).status).toBe(403);
    const r = await k.b.raw("POST", `/api/w/settle/${k.id}/do`, { ssid: k.ssid, json: { step: "keeper.renew" } });
    expect(r.status).toBe(200);
    expect(r.body.links.keeper).not.toBe(k.links.keeper);
    expect(r.body.links.invite).toBe(k.links.invite);
    expect(r.body.ssid).toMatch(/^[A-Za-z0-9_-]{10}$/);
    expect(r.body.ssid).not.toBe(k.ssid);
    expect(r.body.view.who.keeper).toBe(true);
    // the old link opens nothing; the old sessions are not keepers any more
    expect((await new Browser(S.ctx.base).raw("POST", "/api/w/settle/open", { json: { key: k.links.keeper } })).status).toBe(404);
    expect((await other.raw("GET", `/api/w/settle/${k.id}`, { ssid: o.body.ssid })).status).toBe(404);
    expect((await k.b.raw("GET", `/api/w/settle/${k.id}/links`, { ssid: k.ssid })).status).toBe(404);
    // the new session and the new link both work
    const mine = await k.b.raw("GET", `/api/w/settle/${k.id}/links`, { ssid: r.body.ssid });
    expect(mine.status).toBe(200);
    expect(mine.body).toEqual(r.body.links);
    const fresh = await new Browser(S.ctx.base).raw("POST", "/api/w/settle/open", { json: { key: r.body.links.keeper } });
    expect(fresh.body.view.who.keeper).toBe(true);
    // domains stay
    expect((await k.b.raw("GET", `/api/w/settle/${k.id}`, { ssid: r.body.ssid })).body.domains).toHaveLength(1);
    // closing still deletes every generation's lookup
    expect((await k.b.raw("POST", `/api/w/settle/${k.id}/close`, { ssid: r.body.ssid, json: { confirm: "close" } })).status).toBe(200);
    expect(await S.ctx.store.list("weddings/settlements/keys/")).toEqual(expect.not.arrayContaining([expect.stringContaining(k.id)]));
  });
});

/* ---------------- 6. forgetting ends this browser's session ---------------- */

describe("6. 'Forget on this device' ends this browser's session for the design", () => {
  const S = setup();

  it("POST /api/w/leave clears the cookie, so the page no longer opens from history; the private link still does", async () => {
    const a = new Browser(S.ctx.base);
    const own = await a.design();
    expect((await a.raw("GET", "/api/w/me", { sid: own.sid })).status).toBe(200);
    const left = await a.raw("POST", "/api/w/leave", { json: { sids: [own.sid] } });
    expect(left.status).toBe(200);
    const set = left.headers.getSetCookie().join("\n");
    expect(set).toContain(`mpe_w_${own.sid}=;`);
    expect(set).toMatch(/Path=\/api\/w/);
    expect(set).toMatch(/HttpOnly/);
    expect(a.jar.has(`mpe_w_${own.sid}`)).toBe(false);
    expect((await a.raw("GET", "/api/w/me", { sid: own.sid })).status).toBe(401);
    // the design itself is untouched: its link opens it again
    const again = await a.raw("POST", "/api/w/open", { json: { key: own.links.me } });
    expect(again.status).toBe(200);
    expect((await a.raw("GET", "/api/w/me", { sid: again.body.sid })).status).toBe(200);
  });

  it("asks for JSON, and for page names only", async () => {
    const a = new Browser(S.ctx.base);
    expect((await a.raw("POST", "/api/w/leave", { type: "text/plain", body: JSON.stringify({ sids: ["abcdefghij"] }) })).status).toBe(400);
    expect((await a.raw("POST", "/api/w/leave", { json: { sids: ["../../etc"] } })).status).toBe(400);
    expect((await a.raw("POST", "/api/w/leave", { json: {} })).status).toBe(400);
  });

  it("the words say this browser is signed out, and what to do when it could not be", () => {
    expect(DEVICE_COPY.forgot).toMatch(/^Forgotten in this browser/);
    expect(DEVICE_COPY.forgot).toMatch(/signed out/);
    expect(DEVICE_COPY.forgot).toMatch(/history/);
    expect(DEVICE_COPY.forgotOffline).toMatch(/clear this site's data/);
    for (const s of [DEVICE_COPY.forgot, DEVICE_COPY.forgotOffline, DEVICE_COPY.forgetting]) expect(s).not.toMatch(/[–—]/);
  });
});

/* ---------------- 7. an elder never receives a child's name ---------------- */

describe("7. an elder is never sent a child's name, not even in a label", () => {
  function withChildren() {
    const ctx = makeCtx(400);
    let d = freshWedding(ctx);
    d = { ...d, plan: { ...d.plan, kind: "land", plantingDay: true } };
    const t1 = run(d, { step: "item.add", item: birthTreeItem(d.plan, nextGroveSpot(d.plan) ?? { x: 30, y: 30 }, "Wrenna") }, PA, ctx);
    d = t1.docs;
    // a child named for a plant: hidden on that child's own things, while a hazel stays a hazel
    const t2 = run(d, { step: "item.add", item: birthTreeItem(d.plan, nextGroveSpot(d.plan) ?? { x: 34, y: 30 }, "Hazel") }, PA, ctx);
    d = t2.docs;
    d = run(d, { step: "item.add", item: itemIn({ role: "hedge", label: "the hazel hedge by Wrenna's swing", at: { x: 40, y: 40 } }) }, PA, ctx).docs;
    d = run(d, { step: "gathering.add", date: "2027-04-01", title: birthGatheringTitle("Wrenna") }, PA, ctx).docs;
    d = run(d, { step: "household.add", name: "The Larsens", praise: "Kind." }, PA, ctx).docs;
    return { d, t1: t1.id!, t2: t2.id! };
  }

  it("blurs the name in every label, drops childName, and sends no gathering", () => {
    const { d, t1, t2 } = withChildren();
    const v = viewFor(d, ELDER);
    const text = JSON.stringify(v);
    expect(text).not.toContain("Wrenna");
    expect(v.plan.items.find((i) => i.id === t1)!.label).toBe("the tree for a child");
    expect(v.plan.items.find((i) => i.id === t2)!.label).toBe("the tree for a child");
    expect(v.plan.items.some((i) => i.label === "the hazel hedge by a child's swing")).toBe(true);
    for (const it of v.plan.items) expect(it.childName).toBeUndefined();
    expect(v.circle.gatherings).toEqual([]);
    expect(text).not.toContain(birthGatheringTitle("Wrenna"));
  });

  it("the circle that brings the trees still sees the name, as before", () => {
    const { d, t1 } = withChildren();
    const hid = d.circle.households[0].id;
    for (const who of [hh(hid), GUEST]) {
      const v = viewFor(d, who);
      expect(v.plan.items.find((i) => i.id === t1)!.childName).toBe("Wrenna");
      expect(JSON.stringify(v)).toContain(birthGatheringTitle("Wrenna"));
    }
  });
});

/* ---------------- 8. the guards on shared words ---------------- */

describe("8. dates written out, a birth town, and a settlement's words are guarded", () => {
  const withLove = (): Docs => {
    const ctx = makeCtx(500);
    let d = freshWedding(ctx);
    d = { ...d, plan: { ...d.plan, kind: "land", couple: { ...d.plan.couple, seats: { ...d.plan.couple.seats, b: { ...d.plan.couple.seats.b, joined: true } } } } };
    d = run(d, { step: "item.add", item: itemIn({ label: "the pear by the pond" }) }, PA, ctx).docs;
    d = run(d, { step: "love.set", metPlace: "Lakeside dance hall", metOn: "2019-06-14", hands: "a carved spoon" }, PA, ctx).docs;
    d = run(d, { step: "love.birth", seat: "a", birth: { date: "1991-03-17", zone: "Europe/Zurich", place: "Winterthur" } }, PA, ctx).docs;
    d = run(d, { step: "love.birth", seat: "b", birth: { date: "1993-11-02", zone: "UTC" } }, PB, ctx).docs;
    return d;
  };

  it("dateForms writes one full date the usual ways, and nothing for a loose one", () => {
    const f = dateForms("1993-11-02");
    for (const s of ["november 2, 1993", "nov 2 1993", "2 november 1993", "november 2nd, 1993", "11/02/1993", "11/2/1993", "2/11/1993", "02.11.1993"]) expect(f).toContain(s);
    expect(dateForms("2019-06")).toEqual([]);
    expect(dateForms("2019")).toEqual([]);
    expect(dateForms("1993-13-02")).toEqual([]);
  });

  it("the library share refuses a birth date or the day they met written out, and a birth town in its own words", () => {
    const d = withLove();
    const copy = (about: string): PublicDesign => ({ ...publicCopy(d, { id: "pub0000001", title: "An orchard land", picture: false, at: "t", renewedAt: "t" }), about });
    for (const about of ["born November 2, 1993", "born 11/02/1993", "born 17.03.1991", "since June 14, 2019", "from Winterthur"]) expect(leaks(copy(about), d), about).not.toEqual([]);
    expect(leaks(copy("A food forest on a south slope"), d)).toEqual([]);
  });

  it("privateInWords finds what is private in a settlement's words, and lets the partners' own names pass", () => {
    const d = withLove();
    expect(privateInWords(["Lakeside dance hall people"], d)).not.toEqual([]);
    expect(privateInWords(["For the day of 1991-03-17"], d)).not.toEqual([]);
    expect(privateInWords(["write to me at a@b.org"], d)).not.toEqual([]);
    expect(privateInWords(["John and Sarah"], d)).toEqual([]);
    expect(privateInWords(["Spring supper at the common house"], d)).toEqual([]);
    expect(privateInWords([""], d)).toEqual([]);
  });

  const S = setup();
  it("over HTTP: joining under a private name and a gathering with private words are refused with 422", async () => {
    const k = await S.begin();
    const b = new Browser(S.ctx.base);
    const own = await b.design("Mira");
    await b.do(own.sid, { step: "love.set", metPlace: "SECRET-METPLACE Lakeside" });
    await b.do(own.sid, { step: "love.birth", seat: "a", birth: { date: "1991-03-17", zone: "UTC" } });
    const o = await b.raw("POST", "/api/w/settle/open", { json: { key: k.links.invite } });
    const bad = await b.raw("POST", `/api/w/settle/${k.id}/join`, { sid: own.sid, ssid: o.body.ssid, json: { goesBy: "SECRET-METPLACE Lakeside 1991-03-17" } });
    expect(bad.status).toBe(422);
    expect(bad.body.error).toBe("private");
    const good = await b.raw("POST", `/api/w/settle/${k.id}/join`, { sid: own.sid, ssid: o.body.ssid, json: { goesBy: "The Hazels" } });
    expect(good.status).toBe(200);
    for (const json of [
      { step: "gathering.add", kind: "common", date: "2027-05-01", title: "Supper at SECRET-METPLACE Lakeside" },
      { step: "gathering.add", kind: "common", date: "2027-05-01", title: "Supper", note: "born March 17, 1991" },
      { step: "gathering.add", kind: "work-party", date: "2027-05-01", bring: "Boots, and a photo of SECRET-METPLACE Lakeside" },
    ]) {
      const r = await b.raw("POST", `/api/w/settle/${k.id}/do`, { sid: own.sid, ssid: o.body.ssid, json });
      expect(r.status, JSON.stringify(json)).toBe(422);
    }
    expect((await b.raw("POST", `/api/w/settle/${k.id}/do`, { sid: own.sid, ssid: o.body.ssid, json: { step: "gathering.add", kind: "common", date: "2027-05-01", title: "Spring supper" } })).status).toBe(200);
    // an email is no reason to refuse: it is taken out before anything is kept, as the form says
    const mailed = await b.raw("POST", `/api/w/settle/${k.id}/do`, { sid: own.sid, ssid: o.body.ssid, json: { step: "gathering.add", kind: "work-party", date: "2027-05-01", bring: "Boots, or write me at mira@example.org" } });
    expect(mailed.status).toBe(200);
    expect(mailed.body.view.gatherings.some((g: { bring?: string }) => g.bring === "Boots, or write me at")).toBe(true);
    expect(JSON.stringify(mailed.body)).not.toContain("mira@");
  });
});

/* ---------------- the role table: every step by an elder, a household and a guest ---------------- */

const ROLE_ITEM = { role: "orchard", label: "x", at: { x: 5, y: 5 }, qty: 1, when: "day", gift: { open: true } };
const Z = "zzzzzzzzzz";
/** one well-formed body for every step. A new step without one here fails this test, so it is never left out. */
const BODIES: Record<StepName, Record<string, unknown>> = {
  "couple.set": { seat: "a", word: "God" },
  "couple.story": { children: true },
  "land.set": { widthM: 100 },
  "plan.name": { name: "n" },
  "plan.plantingDay": { on: true },
  "gifts.openFirst": { on: true },
  "place.add": { name: "p" },
  "place.update": { id: Z, name: "p" },
  "place.remove": { id: Z },
  "place.choose": { id: null },
  "place.visit": { id: Z, date: "2027-01-01" },
  "place.unvisit": { id: Z, index: 0 },
  "item.add": { item: ROLE_ITEM },
  "item.addMany": { items: [ROLE_ITEM] },
  "item.update": { id: Z, patch: { qty: 3 } },
  "item.remove": { id: Z },
  "items.replace": { items: [ROLE_ITEM] },
  "note.add": { at: { x: 1, y: 1 }, text: "t" },
  "note.reply": { id: Z, text: "t" },
  "note.agree": { id: Z, agreed: true },
  "note.remove": { id: Z },
  "suggestion.add": { at: { x: 1, y: 1 }, text: "t", name: "n" },
  "suggestion.decide": { id: Z, accept: true },
  "elders.bless": { blessed: true },
  "settings.set": { showNames: false },
  "household.add": { name: "n", praise: "p" },
  "household.update": { id: Z, name: "n2" },
  "household.remove": { id: Z },
  "household.coming": { id: Z, people: 2 },
  "claim.add": { itemId: Z, qty: 1, name: "n" },
  "claim.release": { id: Z },
  "claim.confirm": { id: Z, yes: true },
  "claim.mine": { id: Z, name: "n" },
  "claim.email": { id: Z, email: null },
  "offer.add": { name: "n", text: "t" },
  "offer.place": { id: Z, itemId: Z },
  "offer.decline": { id: Z },
  "rhyme.add": { name: "n", text: "t" },
  "rhyme.hide": { id: Z, hidden: true },
  "rhyme.remove": { id: Z },
  "song.add": { title: "s" },
  "song.remove": { id: Z },
  "gathering.add": { date: "2027-01-01", title: "t" },
  "gathering.update": { id: Z, title: "t" },
  "gathering.remove": { id: Z },
  "day.set": { date: "2027-01-01" },
  "day.freeze": { frozen: true },
  "eve.check": { key: "abc", done: true },
  "day.phase": { phase: "speech" },
  "day.at": { at: 1 },
  "day.arrive": { claimId: Z, here: true },
  "item.planted": { itemId: Z, planted: true },
  "day.plantAll": {},
  "journal.add": { text: "t", private: true },
  "journal.remove": { id: Z },
  "journal.pin": { id: Z, at: { x: 1, y: 1 } },
  "kin.add": { name: "n" },
  "kin.remove": { id: Z },
  "addon.set": { id: "kin", on: true },
  "reflect.share": { answers: { "1": "a" } },
  "reflect.unshare": {},
  "email.set": { email: "x@example.com" },
  "link.rotate": { kind: "guest" },
  "guestLink.set": { on: true },
  "delete.ask": {},
  "delete.cancel": {},
  "love.set": { metPlace: "x", hands: "h" },
  "love.birth": { seat: "a", birth: { date: "1990-01-01", zone: "UTC" } },
  "love.reading": { yes: true },
  "journal.private": { id: Z, private: true },
  "land.fit": { fit: { v: 1, lat0: 1, lon0: 1, mx: 1, my: 1, k: 1, theta: 0, sepM: 10 } },
};

describe("the role table: every step refused to every role it is not for", () => {
  const OTHERS: [Role, Actor][] = [
    ["elder", ELDER],
    ["household", hh("hhA", "gA")],
    ["guest", GUEST],
  ];

  it("has a well-formed body for every step there is", () => {
    const names = Object.keys(STEP_ROLES).sort();
    expect(Object.keys(BODIES).sort()).toEqual(names);
    for (const name of names) {
      const p = stepSchema.safeParse({ step: name, ...BODIES[name as StepName] });
      expect(p.success, `${name}: ${p.success ? "" : JSON.stringify(p.error.issues[0])}`).toBe(true);
    }
  });

  it("in the reducer: a role a step is not for is always refused with not-allowed, and nothing changes", () => {
    const { docs, ids } = seededWedding();
    const actors: [Role, Actor][] = [
      ["elder", ELDER],
      ["household", hh(ids.hhA, "gA")],
      ["guest", GUEST],
    ];
    let checked = 0;
    for (const name of Object.keys(STEP_ROLES) as StepName[]) {
      for (const [role, actor] of actors) {
        if (STEP_ROLES[name].includes(role)) continue;
        const step = stepSchema.parse({ step: name, ...BODIES[name] }) as Step;
        let code = "";
        try {
          applyStep(docs, step, actor, makeCtx(800));
        } catch (e) {
          code = e instanceof StepError ? e.code : "other";
        }
        expect(code, `${name} as ${role}`).toBe("not-allowed");
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(150);
    void OTHERS;
  });

  const S = setup();
  it("over HTTP: every step sent by an elder, a household and a guest to a real design answers 403 when it is not theirs", async () => {
    const a = new Browser(S.ctx.base);
    const made = await a.raw("POST", "/api/w", { json: { a: { word: "God", name: "John" }, b: { word: "Goddess", name: "Sarah" } } });
    const sid = made.body.sid as string;
    await a.do(sid, { step: "item.add", item: ROLE_ITEM });
    const hhR = await a.do(sid, { step: "household.add", name: "The Larsens", praise: "Kind." });
    await a.do(sid, { step: "guestLink.set", on: true });
    const links = (await a.raw("GET", "/api/w/links", { sid })).body;
    const open = async (key: string) => {
      const b = new Browser(S.ctx.base);
      const r = await b.raw("POST", "/api/w/open", { json: { key } });
      expect(r.status).toBe(200);
      return { b, sid: r.body.sid as string };
    };
    const people: [Role, { b: Browser; sid: string }][] = [
      ["elder", await open(links.elder)],
      ["household", await open(links.households[hhR.body.id])],
      ["guest", await open(links.guest)],
    ];
    const wrong: string[] = [];
    for (const name of Object.keys(STEP_ROLES) as StepName[]) {
      for (const [role, p] of people) {
        if (STEP_ROLES[name].includes(role)) continue;
        const r = await p.b.do(p.sid, { step: name, ...BODIES[name] });
        if (r.status !== 403 || r.body?.error !== "not-allowed") wrong.push(`${name} as ${role}: ${r.status}`);
      }
    }
    expect(wrong).toEqual([]);
    // the design is as it was: one item, one household
    const v = (await a.raw("GET", "/api/w/me", { sid })).body;
    expect(v.plan.items).toHaveLength(1);
    expect(v.circle.households).toHaveLength(1);
  });
});

/* ---------------- every field a non-partner is ever sent, named ---------------- */

/**
 * The allow-list, written out here apart from view.ts: every path (arrays as
 * []) an elder, a household or a guest may receive. A field that reaches one
 * of them and is not named here fails this test, so nothing new is ever sent
 * to them by default.
 */
const ALLOWED_COMMON = [
  "role", "seat", "householdId", "guestId", "clock", "clock.offsetMin",
  "v", "v.plan", "v.circle", "v.day", "v.after",
  "plan", "plan.v", "plan.id", "plan.kind", "plan.name", "plan.plantingDay", "plan.createdAt", "plan.updatedAt",
  "plan.couple", "plan.couple.together", "plan.couple.seats", "plan.couple.seats.a", "plan.couple.seats.b",
  ...["a", "b"].flatMap((s) => ["word", "name", "joined"].map((f) => `plan.couple.seats.${s}.${f}`)),
  "plan.land", "plan.land.places",
  ...["mode", "widthM", "depthM", "hemisphere", "climate", "zone", "upIs", "slopeFaces", "waterRunsTo", "windFrom", "boundarySoft", "ecoregion"].map((f) => `plan.land.${f}`),
  "plan.land.gate", "plan.land.gate.x", "plan.land.gate.y", "plan.land.boundary", "plan.land.boundary[]", "plan.land.boundary[].x", "plan.land.boundary[].y",
  "plan.land.image", ...["id", "pxW", "pxH", "at", "at.x", "at.y", "mPerPx", "fade", "scaled"].map((f) => `plan.land.image.${f}`),
  "plan.land.fit", ...["v", "lat0", "lon0", "mx", "my", "k", "theta", "sepM", "accM", "at"].map((f) => `plan.land.fit.${f}`),
  "plan.items", "plan.items[]",
  ...[
    "id", "role", "plantId", "label", "row", "row.x", "row.y", "area", "area.w", "area.h", "path", "path[]", "path[].x", "path[].y",
    "layer", "windows", "windows[]", "growing", "style", "mix", "mix[]", "qty", "when", "round", "variety", "size", "partnerOf", "companionOf",
    "touchedBy", "touchedAt", "grove", "at", "at.x", "at.y", "custom", "custom.name", "custom.crownM", "custom.heightM",
    "gift", "gift.open", "gift.talkFirst", "gift.findIt", "gift.date", "gift.note",
  ].map((f) => `plan.items[].${f}`),
  "plan.notes", "plan.elders", "plan.elders.suggestions", "plan.elders.blessedAt",
  "plan.settings", ...["showNames", "speakers", "speakers[]", "crowning", "familyDay", "holidays", "holidays[]"].map((f) => `plan.settings.${f}`),
  "circle", "circle.households", "circle.claims", "circle.offers", "circle.rhymes", "circle.songs", "circle.gatherings",
  "day", "day.v", "day.date", "day.time", "day.placeName", "day.order", "day.order[]", "day.spots", "day.phase", "day.at", "day.arrived", "day.arrived[]", "day.planted", "day.planted[]", "day.eve",
  "after", "after.v", "after.journal",
];
const ALLOWED: Record<"elder" | "household" | "guest", Set<string>> = {
  elder: new Set([
    ...ALLOWED_COMMON,
    "plan.elders.suggestions[]", ...["id", "at", "at.x", "at.y", "itemId", "name", "text", "createdAt", "decided"].map((f) => `plan.elders.suggestions[].${f}`),
  ]),
  household: new Set(),
  guest: new Set(),
};
const CIRCLE_EXTRA = [
  "plan.items[].childName",
  "circle.households[]", ...["id", "name", "praise", "wishItemId", "openedAt"].map((f) => `circle.households[].${f}`),
  "circle.claims[]", ...["id", "itemId", "qty", "mine", "createdAt", "name", "pending", "note"].map((f) => `circle.claims[].${f}`),
  "circle.offers[]", ...["id", "guestId", "householdId", "name", "text", "createdAt", "placedItemId", "declinedAt"].map((f) => `circle.offers[].${f}`),
  "circle.rhymes[]", ...["id", "guestId", "name", "text", "createdAt"].map((f) => `circle.rhymes[].${f}`),
  "circle.songs[]", ...["id", "title", "url"].map((f) => `circle.songs[].${f}`),
  "circle.gatherings[]", ...["id", "date", "time", "title", "where", "note"].map((f) => `circle.gatherings[].${f}`),
  "after.journal[]", ...["id", "itemId", "name", "by", "seat", "guestId", "text", "createdAt", "photo", "photo.id", "photo.w", "photo.h"].map((f) => `after.journal[].${f}`),
];
// whether a household is coming is sent to that household alone: a guest is not even sent the field
ALLOWED.household = new Set([...ALLOWED_COMMON, ...CIRCLE_EXTRA, "circle.households[].coming", ...["people", "day"].map((f) => `circle.households[].coming.${f}`)]);
ALLOWED.guest = new Set([...ALLOWED_COMMON, ...CIRCLE_EXTRA]);

/** every path in a value, arrays as [] (the keys of a record of ids, like day.spots, are not paths) */
function paths(v: unknown, at = "", out = new Set<string>()): Set<string> {
  if (Array.isArray(v)) {
    if (at) out.add(at);
    for (const x of v) paths(x, `${at}[]`, out);
    return out;
  }
  if (v && typeof v === "object") {
    if (at) out.add(at);
    if (at === "day.spots" || at === "day.eve") return out;
    for (const [k, x] of Object.entries(v)) paths(x, at ? `${at}.${k}` : k, out);
    return out;
  }
  if (at) out.add(at);
  return out;
}

/** a design with every kind of thing in it, private things included, so a leak has something to leak */
function everything(): { docs: Docs; hhA: string } {
  const { docs, ids } = seededWedding();
  const ctx = makeCtx(950);
  let d = docs;
  const go = (step: Record<string, unknown>, actor: Actor = PA) => {
    const r = applyStep(d, step as unknown as Step, actor, ctx);
    d = r.docs;
    return r;
  };
  d = { ...d, plan: { ...d.plan, plantingDay: true, couple: { ...d.plan.couple, together: true } } };
  d = { ...d, plan: { ...d.plan, land: { ...d.plan.land, image: { id: "img0000000001", pxW: 10, pxH: 10, at: { x: 0, y: 0 }, mPerPx: 1, fade: 0.5, scaled: true }, gate: { x: 1, y: 1 }, boundary: [{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 50, y: 50 }], ecoregion: "Northern hardwoods", places: [{ id: "pl00000001", name: "A place we visited", note: "a place note" } as never] } } };
  go({ step: "item.add", item: itemIn({ role: "orchard", label: "the custom pear", custom: { name: "Pear of mine", crownM: 4, heightM: 6 }, variety: "Conference" }) });
  go({ step: "item.add", item: birthTreeItem(d.plan, nextGroveSpot(d.plan) ?? { x: 70, y: 70 }, "Wrenna") });
  go({ step: "gathering.add", date: "2027-04-01", time: "10:00", title: "Spring supper", where: "the mound", note: "bring a dish" });
  go({ step: "song.add", title: "A song", url: "https://example.org/song" });
  go({ step: "day.set", date: "2027-05-01", time: "10:00", placeName: "Hill Farm" });
  go({ step: "household.coming", id: ids.hhA, people: 3 }, hh(ids.hhA, "gA"));
  go({ step: "household.coming", id: ids.hhB, people: 17 }, hh(ids.hhB, "gB"));
  go({ step: "eve.check", key: "abc", done: true });
  go({ step: "journal.add", text: "Shared with a photo", photo: { id: "photo00000001", w: 10, h: 10 } });
  go({ step: "journal.add", text: "Kept with a pin", private: true, at: { x: 2, y: 2 } });
  go({ step: "love.set", metPlace: "Lakeside", hands: "a spoon" });
  go({ step: "kin.add", name: "Opa Ruedi" });
  go({ step: "settings.set", showNames: true });
  return { docs: d, hhA: ids.hhA };
}

describe("every field a non-partner is sent is on the allow-list", () => {
  it("elder, household and guest: no path outside the list, and the private things are absent", () => {
    const { docs, hhA } = everything();
    const views: ["elder" | "household" | "guest", Actor][] = [
      ["elder", ELDER],
      ["household", hh(hhA, "gA")],
      ["guest", { role: "guest", guestId: "gA2" }],
    ];
    for (const [role, actor] of views) {
      const v = viewFor(docs, actor);
      const extra = Array.from(paths(JSON.parse(JSON.stringify(v)))).filter((p) => !ALLOWED[role].has(p));
      expect(extra, role).toEqual([]);
      const text = JSON.stringify(v);
      for (const secret of ["Lakeside", "a spoon", "Opa Ruedi", "Kept with a pin", "A place we visited", "a place note", "abc", "private couple note", "my private answer", "john@example.com", "rosa@guest.example"]) {
        expect(text, `${role}: ${secret}`).not.toContain(secret);
      }
      // the household reads its own answer; nobody is sent another's
      expect(v.circle.households.map((h) => h.coming), role).toEqual(role === "household" ? [{ people: 3, day: "2027-05-01" }] : []);
      expect(text, role).not.toMatch(/"people":17\b/);
    }
  });

  it("a field added to any stored record never reaches them by default", () => {
    const { docs, hhA } = everything();
    const salt = "SALTED-PRIVATE-FIELD";
    const add = <T extends object>(o: T) => Object.assign(o, { secretField: salt });
    const d = structuredClone(docs) as Docs;
    add(d.plan);
    add(d.plan.couple);
    add(d.plan.couple.seats.a);
    add(d.plan.land);
    if (d.plan.land.image) add(d.plan.land.image);
    for (const it of d.plan.items) {
      add(it);
      add(it.gift);
      if (it.custom) add(it.custom);
    }
    add(d.plan.settings);
    add(d.plan.elders);
    for (const s of d.plan.elders.suggestions) add(s);
    for (const h of d.circle.households) {
      add(h);
      add(h.coming!);
    }
    for (const c of d.circle.claims) add(c);
    for (const o of d.circle.offers) add(o);
    for (const r of d.circle.rhymes) add(r);
    for (const s of d.circle.songs) add(s);
    for (const g of d.circle.gatherings) add(g);
    add(d.day);
    add(d.after);
    for (const j of d.after.journal as Journal[]) {
      add(j);
      if (j.photo) add(j.photo);
    }
    for (const actor of [ELDER, hh(hhA, "gA"), GUEST] as Actor[]) expect(JSON.stringify(viewFor(d, actor)), actor.role).not.toContain(salt);
  });
});

describe("a settlement begun too fast", () => {
  it("is told to slow down, and is never handed links that open nothing", async () => {
    const src = (await import("node:fs")).readFileSync(new URL("./settlement.ts", import.meta.url), "utf8");
    // the fast path answers before anything is made up; only the hidden field gets the quiet pretend
    const fast = src.indexOf('d.now() - p.data.startedAt < 2500) return fail(res, "slow-down")');
    const pretend = src.indexOf("const bot = !!p.data.company?.trim();");
    expect(fast).toBeGreaterThan(0);
    expect(pretend).toBeGreaterThan(fast);
  });
});
