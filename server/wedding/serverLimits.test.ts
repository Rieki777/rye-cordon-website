/*
 * Fix-S (QA-2, December 2026), over real HTTP against the memory store:
 * the photo store keeps the partners' room apart from the circle's (QA2-03),
 * one address has a daily budget of photo and picture bytes (QA2-07) and of
 * outside lookups (QA2-06), and a design cannot grow past its ceiling
 * (QA2-04).
 */

import express from "express";
import type { AddressInfo } from "net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { applyStep, newDocs } from "../../shared/wedding/apply";
import { StepError, type Step } from "../../shared/wedding/steps";
import { LIMITS, type Docs, type Links } from "../../shared/wedding/types";
import { registerWeddingRoutes, type WeddingHandle } from "./index";
import { jpegOf } from "./imagefixtures";
import { createLibrary, type LibraryClient } from "./library";
import { createByteBudget } from "./limits";
import { MAX_UNATTACHED, SIDES } from "./photos";
import { CIRCLE_MAX_BYTES, DESIGN_MAX_BYTES, WeddingRepo } from "./repo";
import { memoryStore, type WeddingStore } from "./store";
import { makeCtx, PA } from "./testkit";

const T0 = Date.parse("2026-12-05T10:00:00.000Z");
const DAY = 24 * 60 * 60 * 1000;
const JPG = jpegOf(800, 600);

let ipCounter = 0;

class Browser {
  jar = new Map<string, string>();
  constructor(
    private base: string,
    public ip = `10.9.0.${++ipCounter}`,
  ) {}
  async raw(method: string, url: string, opts: { sid?: string; type?: string; body?: BodyInit; json?: unknown } = {}) {
    const headers: Record<string, string> = { "x-forwarded-for": this.ip };
    if (opts.sid) headers["x-wedding"] = opts.sid;
    if (this.jar.size) headers.cookie = Array.from(this.jar).map(([k, v]) => `${k}=${v}`).join("; ");
    let body = opts.body;
    if (opts.json !== undefined) {
      body = JSON.stringify(opts.json);
      headers["content-type"] = "application/json";
    }
    if (opts.type) headers["content-type"] = opts.type;
    const res = await fetch(this.base + url, { method, headers, body });
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(";");
      const i = pair.indexOf("=");
      this.jar.set(pair.slice(0, i), decodeURIComponent(pair.slice(i + 1)));
    }
    const text = await res.text();
    let json: any = null;
    try {
      json = JSON.parse(text);
    } catch {
      /* not JSON */
    }
    return { status: res.status, body: json };
  }
  create() {
    return this.raw("POST", "/api/w", { json: { a: { word: "God", name: "John" }, b: { word: "Goddess", name: "Sarah" } } });
  }
  open(key: string) {
    return this.raw("POST", "/api/w/open", { json: { key } });
  }
  do(sid: string, step: Record<string, unknown>) {
    return this.raw("POST", "/api/w/do", { sid, json: step });
  }
  upload(sid: string, path = "/api/w/photo") {
    return this.raw("POST", `${path}?w=800&h=600`, { sid, type: "image/jpeg", body: JPG as unknown as BodyInit });
  }
}

const fakeLibrary: LibraryClient = {
  search: async () => ({ plants: [] }),
  companions: async () => ({ plants: [] }),
};

function setup(extra: { limits?: Record<string, number>; photoBytesPerDay?: number; library?: (now: () => number) => LibraryClient } = {}) {
  const ctx = { server: undefined as unknown as ReturnType<ReturnType<typeof express>["listen"]>, base: "", store: memoryStore() as WeddingStore, handle: undefined as unknown as WeddingHandle, clock: T0 };
  beforeAll(async () => {
    const app = express();
    app.set("trust proxy", 1);
    ctx.handle = registerWeddingRoutes(app, {
      store: ctx.store,
      now: () => ctx.clock,
      limits: { create: 1000, give: 1000, mail: 1000, steps: 100000, stepsPartner: 100000, stepsGuest: 100000, stepsAddr: 100000, image: 1000, photo: 1000, library: 1000, ...extra.limits },
      mailer: async () => true,
      library: extra.library ? extra.library(() => ctx.clock) : fakeLibrary,
      ...(extra.photoBytesPerDay ? { photoBytesPerDay: extra.photoBytesPerDay } : {}),
    });
    ctx.server = app.listen(0);
    await new Promise<void>((r) => ctx.server.once("listening", r));
    ctx.base = `http://127.0.0.1:${(ctx.server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise<void>((r) => ctx.server.close(() => r())));
  return ctx;
}

/** a design with its guest link open and a guest who has opened it */
async function design(base: string, ip?: string) {
  const a = new Browser(base, ip);
  const made = await a.create();
  const sid: string = made.body.sid;
  const wid: string = made.body.view.plan.id;
  await a.do(sid, { step: "guestLink.set", on: true });
  const links: Links = (await a.raw("GET", "/api/w/links", { sid })).body;
  return { a, sid, wid, links };
}

describe("QA2-03: the circle's photos never use the partners' room in the store", () => {
  const S = setup();

  it("with the circle's bytes all spent, a guest's photo is refused and the partners' still goes", async () => {
    S.clock = T0;
    const W = await design(S.base);
    // the circle's whole share of bytes, in one photo nobody has put on a note yet (written as the server writes it)
    await S.store.putBytes(`weddings/${W.wid}/photo-circlefill0001`, JPG, "image/jpeg");
    await S.store.put(`weddings/${W.wid}/photometa-circlefill0001`, JSON.stringify({ gid: "someone", at: S.clock, w: 800, h: 600, bytes: SIDES.circle.bytes, circle: true }));
    const g = new Browser(S.base);
    const sidG = (await g.open(W.links.guest!)).body.sid as string;
    const refused = await g.upload(sidG);
    expect(refused).toEqual({ status: 409, body: { error: "full" } });
    expect((await W.a.upload(W.sid)).status).toBe(200);
  });

  it("S2: a photo kept before this change, on a guest's note, counts as the circle's, never the partners'", async () => {
    S.clock = T0;
    const W = await design(S.base);
    // as live holds it today: a meta with no side noted, its photo on a guest's note
    await S.store.putBytes(`weddings/${W.wid}/photo-oldguestpic01`, JPG, "image/jpeg");
    await S.store.put(`weddings/${W.wid}/photometa-oldguestpic01`, JSON.stringify({ gid: "someone", at: S.clock, w: 800, h: 600, bytes: SIDES.partner.bytes }));
    await S.handle.repo.mutate(W.wid, (cur) => ({
      docs: { ...cur, after: { ...cur.after, journal: [{ id: "jold1", itemId: "x", name: "Pia", by: "guest" as const, guestId: "someone", text: "our tree", createdAt: "t", photo: { id: "oldguestpic01", w: 800, h: 600 } }] } },
      touched: ["after"],
      result: null,
    }));
    const g = new Browser(S.base);
    const sidG = (await g.open(W.links.guest!)).body.sid as string;
    expect(await g.upload(sidG)).toEqual({ status: 409, body: { error: "full" } });
    expect((await W.a.upload(W.sid)).status).toBe(200);
  });

  it("with the circle's photos not yet on a note all taken, the partners still send theirs", async () => {
    S.clock = T0;
    const W = await design(S.base);
    let ok = 0;
    for (let n = 0; n < MAX_UNATTACHED + 2; n++) {
      const g = new Browser(S.base);
      const sidG = (await g.open(W.links.guest!)).body.sid as string;
      if ((await g.upload(sidG)).status === 200) ok++;
    }
    expect(ok).toBe(MAX_UNATTACHED);
    expect((await W.a.upload(W.sid)).status).toBe(200);
  });
});

describe("QA2-07: one address has a daily budget of photo and picture bytes", () => {
  const S = setup({ photoBytesPerDay: Math.floor(JPG.length * 2.5) });

  it("refuses the third photo from one address in a day, across designs and the ground picture, and not another address", async () => {
    S.clock = T0;
    const here = "10.9.9.1";
    const one = await design(S.base, here);
    const two = await design(S.base, here);
    expect((await one.a.upload(one.sid)).status).toBe(200);
    expect((await two.a.upload(two.sid)).status).toBe(200);
    expect(await one.a.upload(one.sid)).toEqual({ status: 429, body: { error: "day-full" } });
    expect((await two.a.upload(two.sid, "/api/w/image")).status).toBe(429);
    const there = await design(S.base, "10.9.9.2");
    expect((await there.a.upload(there.sid)).status).toBe(200);
    S.clock = T0 + DAY + 1;
    expect((await one.a.upload(one.sid)).status).toBe(200);
  });
});

describe("the byte budget gives back what was not kept", () => {
  it("a spend given back is as if never made", () => {
    const b = createByteBudget(10, DAY, () => T0);
    expect(b.take("a", 6)).toBe(true);
    expect(b.take("a", 6)).toBe(false);
    b.give("a", 6);
    expect(b.take("a", 6)).toBe(true);
    expect(b.take("a", 6)).toBe(false);
  });
});

describe("QA2-06: one address has a daily budget of outside lookups, whatever the number of designs", () => {
  const S = setup({ limits: { libraryAddr: 3, placeAddr: 1000, neighborsAddr: 3 } });

  it("refuses the fourth library lookup from one address across two fresh designs, and not another address", async () => {
    S.clock = T0;
    const here = "10.9.8.1";
    const one = await design(S.base, here);
    const two = await design(S.base, here);
    const look = (w: typeof one, q: string) => w.a.raw("GET", `/api/w/library/plants?q=${q}`, { sid: w.sid });
    expect((await look(one, "apple")).status).toBe(200);
    expect((await look(two, "pear")).status).toBe(200);
    expect((await look(two, "plum")).status).toBe(200);
    expect(await look(one, "fig")).toEqual({ status: 429, body: { error: "slow-down" } });
    const there = await design(S.base, "10.9.8.2");
    expect((await look(there, "fig")).status).toBe(200);
    S.clock = T0 + DAY + 1;
    expect((await look(one, "fig")).status).toBe(200);
  });
});

/** Permapeople as a fake: made up keys, every answer an empty list, each call written down in `asked` */
const fakePermapeople = (asked: string[]) => (now: () => number) =>
  createLibrary({
    now,
    env: { PERMAPEOPLE_KEY_ID: "made-up-id", PERMAPEOPLE_KEY_SECRET: "made-up-secret" },
    fetch: (async (url: string) => {
      asked.push(String(url));
      return new Response(JSON.stringify({ plants: [] }), { status: 200 });
    }) as typeof fetch,
  });

describe("Fix-S: a library answer already kept spends nothing of the address's day", () => {
  const asked: string[] = [];
  const S = setup({ limits: { libraryAddr: 3 }, library: fakePermapeople(asked) });

  it("asking again for a search or companions already kept is answered, and only a new one counts", async () => {
    S.clock = T0;
    const W = await design(S.base, "10.9.7.1");
    const look = (q: string) => W.a.raw("GET", `/api/w/library/plants?q=${q}`, { sid: W.sid });
    const friends = (id: string) => W.a.raw("GET", `/api/w/library/plants/${id}/companions`, { sid: W.sid });
    expect((await look("apple")).status).toBe(200);
    expect((await friends("pp-1")).status).toBe(200);
    expect((await look("pear")).status).toBe(200);
    expect(asked).toHaveLength(3);
    // the three new ones are this address's day; the same three again cost Permapeople nothing and are answered
    for (let i = 0; i < 5; i++) {
      expect((await look("apple")).status).toBe(200);
      expect((await look("Apple ")).status).toBe(200);
      expect((await friends("pp-1")).status).toBe(200);
      expect((await look("pear")).status).toBe(200);
    }
    expect(asked).toHaveLength(3);
    // a new one would ask Permapeople, so it is refused
    expect(await look("fig")).toEqual({ status: 429, body: { error: "slow-down" } });
    expect(await friends("pp-2")).toEqual({ status: 429, body: { error: "slow-down" } });
    expect(asked).toHaveLength(3);
  });
});

describe("Fix-S: a kept library answer still counts for the design", () => {
  const asked: string[] = [];
  const S = setup({ limits: { library: 4, libraryAddr: 1000 }, library: fakePermapeople(asked) });

  it("once the design's lookups are spent, even an answer already kept is refused", async () => {
    S.clock = T0;
    const W = await design(S.base, "10.9.6.1");
    const look = (q: string) => W.a.raw("GET", `/api/w/library/plants?q=${q}`, { sid: W.sid });
    for (let i = 0; i < 4; i++) expect((await look("apple")).status).toBe(200);
    expect(asked).toHaveLength(1);
    expect(await look("apple")).toEqual({ status: 429, body: { error: "slow-down" } });
    // another design from the same address has its own
    const other = await design(S.base, "10.9.6.1");
    expect((await other.a.raw("GET", "/api/w/library/plants?q=apple", { sid: other.sid })).status).toBe(200);
  });
});

describe("Fix-S: a library answer older than the keeping time is not kept, so it spends the address's day", () => {
  const asked: string[] = [];
  const S = setup({ limits: { libraryAddr: 3 }, library: fakePermapeople(asked) });

  it("a search kept a day and a moment ago is asked again and counted; one kept an hour ago is not", async () => {
    S.clock = T0;
    const W = await design(S.base, "10.9.5.1");
    const look = (q: string) => W.a.raw("GET", `/api/w/library/plants?q=${q}`, { sid: W.sid });
    expect((await look("apple")).status).toBe(200);
    S.clock = T0 + DAY - 60 * 60 * 1000;
    expect((await look("pear")).status).toBe(200);
    expect((await look("plum")).status).toBe(200);
    expect(asked).toHaveLength(3);
    // a day and a moment on: apple's own count has left the address's day, and apple's answer is no longer kept
    S.clock = T0 + DAY + 1;
    expect((await look("apple")).status).toBe(200);
    expect(asked).toHaveLength(4);
    // pear is still kept, so it is free; the address's day is now apple, pear and plum again, so a new one is refused
    expect((await look("pear")).status).toBe(200);
    expect(asked).toHaveLength(4);
    expect(await look("fig")).toEqual({ status: 429, body: { error: "slow-down" } });
  });
});

describe("S3, S7: over HTTP, a guest is told their own share, and can always let go of a gift", () => {
  const S = setup();

  it("a guest's sixth rhyme is refused as their share, not as a full design", async () => {
    S.clock = T0;
    const W = await design(S.base);
    const g = new Browser(S.base);
    const sidG = (await g.open(W.links.guest!)).body.sid as string;
    for (let i = 0; i < 5; i++) expect((await g.do(sidG, { step: "rhyme.add", name: "Pia", text: `rhyme ${i}` })).status).toBe(200);
    expect(await g.do(sidG, { step: "rhyme.add", name: "Pia", text: "one more" })).toEqual({ status: 409, body: { error: "your-share" } });
  });

  it("nit 4: a partner hiding a rhyme past the hidden ones kept is told so in its own key, and the rhyme stays", async () => {
    S.clock = T0;
    const W = await design(S.base);
    await S.handle.repo.mutate(W.wid, (cur) => {
      const rhymes = Array.from({ length: LIMITS.rhymes + 1 }, (_, i) => ({ id: `rh${i}`, guestId: `gx${i}`, name: "n", text: `t${i}`, createdAt: "t", ...(i < LIMITS.rhymes ? { hidden: true } : {}) }));
      return { docs: { ...cur, circle: { ...cur.circle, rhymes } }, touched: ["circle"], result: undefined };
    });
    expect(await W.a.do(W.sid, { step: "rhyme.hide", id: `rh${LIMITS.rhymes}`, hidden: true })).toEqual({ status: 409, body: { error: "hidden-full" } });
    const me = (await W.a.raw("GET", "/api/w/me", { sid: W.sid })).body;
    expect(me.circle.rhymes).toHaveLength(LIMITS.rhymes + 1);
  });

  it("R-32: a guest asking to remove a rhyme is refused at the server and it stays; a partner removes it and it is gone from both views", async () => {
    S.clock = T0;
    const W = await design(S.base);
    const g = new Browser(S.base);
    const sidG = (await g.open(W.links.guest!)).body.sid as string;
    const id = (await g.do(sidG, { step: "rhyme.add", name: "Pia", text: "a rhyme for you" })).body.id as string;
    expect(await g.do(sidG, { step: "rhyme.remove", id })).toEqual({ status: 403, body: { error: "not-allowed" } });
    const rhymeIds = async (b: Browser, sid: string) => ((await b.raw("GET", "/api/w/me", { sid })).body.circle.rhymes as { id: string }[]).map((r) => r.id);
    expect(await rhymeIds(g, sidG)).toContain(id);
    // a partner of another design cannot reach it either: there it names nothing
    const other = await design(S.base);
    expect((await other.a.do(other.sid, { step: "rhyme.remove", id })).status).toBe(200);
    expect(await rhymeIds(W.a, W.sid)).toContain(id);
    // this design's partner removes it, and it is gone for everyone; asking again is no change
    expect((await W.a.do(W.sid, { step: "rhyme.remove", id })).status).toBe(200);
    expect(await rhymeIds(W.a, W.sid)).not.toContain(id);
    expect(await rhymeIds(g, sidG)).not.toContain(id);
    expect((await W.a.do(W.sid, { step: "rhyme.remove", id })).status).toBe(200);
  });

  it("between the circle's ceiling and the design's, a guest may not add but may let go, and the partners still add", async () => {
    S.clock = T0;
    const W = await design(S.base);
    const item = (await W.a.do(W.sid, { step: "item.add", item: { role: "orchard", label: "the pear", at: { x: 10, y: 10 }, qty: 3, when: "day", gift: { open: true } } })).body.id as string;
    const g = new Browser(S.base);
    const sidG = (await g.open(W.links.guest!)).body.sid as string;
    const claim = (await g.do(sidG, { step: "claim.add", itemId: item, qty: 1, name: "Pia" })).body.id as string;
    // the design grows to just past the circle's ceiling (a change that asks for no ceiling, as a test may)
    await S.handle.repo.mutate(W.wid, (cur) => {
      const reply = { by: "a" as const, text: "z".repeat(600), at: "2026-12-05T10:00:00.000Z" };
      const n = Math.ceil((CIRCLE_MAX_BYTES + 200_000) / (100 * 660));
      const notes = Array.from({ length: n }, (_, i) => ({ id: `pad${i}`, at: { x: 1, y: 1 }, by: "a" as const, text: "t", createdAt: "t", replies: Array.from({ length: 100 }, () => reply) }));
      return { docs: { ...cur, plan: { ...cur.plan, notes } }, touched: ["plan"], result: null };
    });
    expect(await g.do(sidG, { step: "rhyme.add", name: "Pia", text: "a rhyme" })).toEqual({ status: 409, body: { error: "full" } });
    expect((await g.do(sidG, { step: "claim.release", id: claim })).status).toBe(200);
    expect((await W.a.do(W.sid, { step: "journal.add", text: "our own note" })).status).toBe(200);
  });
});

describe("QA2-04: a design cannot grow past its ceiling", () => {
  const sizeOf = (d: Docs) => (["plan", "circle", "day", "after", "priv"] as const).reduce((a, n) => a + Buffer.byteLength(JSON.stringify(d[n])), 0);
  /** a design whose map notes hold long replies, to about `bytes` */
  function heavy(bytes: number): Docs {
    const ctx = makeCtx();
    const d = newDocs("heavydesign0001", { a: { word: "God", name: "John" }, b: { word: "Goddess", name: "Sarah" } }, ctx);
    const reply = { by: "a" as const, text: "z".repeat(600), at: "2026-12-05T10:00:00.000Z" };
    const per = 100;
    const notes = Math.ceil(bytes / (per * 660));
    d.plan.notes = Array.from({ length: notes }, (_, i) => ({ id: `note${i}`, at: { x: 1, y: 1 }, by: "a" as const, text: "t", createdAt: "t", replies: i ? Array.from({ length: per }, () => reply) : [] }));
    // drop whole notes until it is under, then pad the first note to the very byte
    while (sizeOf(d) > bytes) d.plan.notes.pop();
    d.plan.notes[0].text += "p".repeat(bytes - sizeOf(d));
    return d;
  }

  it("refuses a reply that would take it past the ceiling, and still lets it shrink", async () => {
    const repo = new WeddingRepo(memoryStore(), () => T0);
    const d = heavy(DESIGN_MAX_BYTES - 300);
    expect(sizeOf(d)).toBe(DESIGN_MAX_BYTES - 300);
    await repo.create(d.plan.id, d);
    const step = (s: Record<string, unknown>) => (cur: Docs) => {
      const a = applyStep(cur, s as unknown as Step, PA, makeCtx(5000));
      return { docs: a.docs, touched: a.touched, result: null };
    };
    const most = { maxBytes: DESIGN_MAX_BYTES };
    const err = await repo.mutate(d.plan.id, step({ step: "note.reply", id: "note0", text: "y".repeat(600) }), most).then(() => null, (e) => e);
    expect(err).toBeInstanceOf(StepError);
    expect((err as StepError).code).toBe("full");
    // the store holds what it held
    expect(sizeOf((await new WeddingRepo((repo as any).store, () => T0).load(d.plan.id))!)).toBe(sizeOf(d));
    // removing a note always goes through
    expect(await repo.mutate(d.plan.id, step({ step: "note.remove", id: "note1" }), most)).not.toBeNull();
    expect(await repo.mutate(d.plan.id, step({ step: "note.reply", id: "note0", text: "now there is room" }), most)).not.toBeNull();
  });

  it("S1: a change that does not ask for the ceiling (joining, Rye's switch, a take-down, a reading) is never refused for size", async () => {
    const repo = new WeddingRepo(memoryStore(), () => T0);
    const d = heavy(DESIGN_MAX_BYTES + 5000);
    await repo.create(d.plan.id, d);
    const grow = (cur: Docs) => ({ docs: { ...cur, priv: { ...cur.priv, disabled: true } }, touched: ["priv" as const], result: null });
    expect(await repo.mutate(d.plan.id, grow)).not.toBeNull();
  });

  it("holds the circle's changes to a lower ceiling, so the partners keep room above it", async () => {
    const repo = new WeddingRepo(memoryStore(), () => T0);
    const d = heavy(CIRCLE_MAX_BYTES - 20);
    await repo.create(d.plan.id, d);
    const grow = (cur: Docs) => ({ docs: { ...cur, after: { ...cur.after, journal: [...cur.after.journal, { id: "j1", name: "n", by: "guest" as const, text: "t", createdAt: "t" }] } }, touched: ["after" as const], result: null });
    await expect(repo.mutate(d.plan.id, grow, { maxBytes: CIRCLE_MAX_BYTES })).rejects.toBeInstanceOf(StepError);
    expect(await repo.mutate(d.plan.id, grow)).not.toBeNull();
  });
});
