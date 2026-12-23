/*
 * The wedding routes, driven over real HTTP on a throwaway port. One suite
 * runs against the memory store and again against the file store (in a
 * temporary folder). It covers the whole contract and, above all, isolation:
 * nothing one wedding holds can read or change another.
 */

import express from "express";
import { mkdtempSync, rmSync } from "fs";
import type { AddressInfo } from "net";
import { tmpdir } from "os";
import path from "path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("../../shared/wedding/land", () => ({
  // these tests reason about a plain square hectare
  defaultLand: () => ({ widthM: 100, depthM: 100, gate: { x: 50, y: 100 } }),
  spotNumbers: (plan: { items: { id: string }[] }) => Object.fromEntries(plan.items.map((i, n) => [i.id, n + 1])),
}));

import { designName } from "../../shared/wedding/claimants";
import type { Links, View } from "../../shared/wedding/types";
import { registerWeddingRoutes, type WeddingHandle } from "./index";
import type { Mail } from "./mail";
import { fileStore, memoryStore, type WeddingStore } from "./store";

const T0 = Date.parse("2026-11-25T10:00:00.000Z");
const DAY = 24 * 60 * 60 * 1000;

interface Reply {
  status: number;
  body: any;
  headers: Headers;
}

let ipCounter = 0;
let mailCounter = 0;

/** A browser: its own cookie jar and its own address. */
class Browser {
  jar = new Map<string, string>();
  ip = `10.1.${Math.floor(++ipCounter / 250)}.${ipCounter % 250}`;
  constructor(private base: string) {}

  async req(
    method: string,
    url: string,
    opts: { body?: unknown; sid?: string | null; headers?: Record<string, string>; raw?: string; ip?: string } = {},
  ): Promise<Reply> {
    const headers: Record<string, string> = { "x-forwarded-for": opts.ip ?? this.ip, ...opts.headers };
    if (opts.sid) headers["x-wedding"] = opts.sid;
    if (this.jar.size) headers.cookie = Array.from(this.jar).map(([k, v]) => `${k}=${v}`).join("; ");
    let body: string | undefined;
    if (opts.raw !== undefined) body = opts.raw;
    else if (opts.body !== undefined) {
      body = JSON.stringify(opts.body);
      headers["content-type"] ??= "application/json";
    }
    const res = await fetch(this.base + url, { method, headers, body, redirect: "manual" });
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(";");
      const i = pair.indexOf("=");
      this.jar.set(pair.slice(0, i), decodeURIComponent(pair.slice(i + 1)));
    }
    const text = await res.text();
    let json: any = text;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      /* plain page */
    }
    return { status: res.status, body: json, headers: res.headers };
  }

  create(extra: Record<string, unknown> = {}) {
    return this.req("POST", "/api/w", {
      body: { a: { word: "God", name: "John" }, b: { word: "Goddess", name: "Sarah" }, email: `p${++mailCounter}@example.com`, ...extra },
    });
  }
  open(key: string) {
    return this.req("POST", "/api/w/open", { body: { key } });
  }
  me(sid: string, v = "") {
    return this.req("GET", `/api/w/me${v ? `?v=${v}` : ""}`, { sid });
  }
  do(sid: string | null, step: Record<string, unknown>) {
    return this.req("POST", "/api/w/do", { sid, body: step });
  }
}

function suite(kind: string, makeStore: () => WeddingStore) {
  describe(`wedding routes (${kind} store)`, () => {
    let server: ReturnType<ReturnType<typeof express>["listen"]>;
    let base = "";
    let store: WeddingStore;
    let handle: WeddingHandle;
    let clock = T0;
    const mails: Mail[] = [];
    const b = () => new Browser(base);

    beforeAll(async () => {
      store = makeStore();
      const app = express();
      // as in the real server: one proxy in front, so the test browsers' addresses come from X-Forwarded-For
      app.set("trust proxy", 1);
      handle = registerWeddingRoutes(app, {
        store,
        now: () => clock,
        limits: { create: 1000, give: 1000, mail: 1000, report: 1000, steps: 100000, stepsPartner: 100000, stepsGuest: 100000, stepsAddr: 100000 },
        mailer: async (m) => {
          mails.push(m);
          return true;
        },
      });
      server = app.listen(0);
      await new Promise<void>((r) => server.once("listening", r));
      base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    });
    afterAll(() => new Promise<void>((r) => server.close(() => r())));

    /** a wedding with seat b joined, an item, a household, a guest link */
    async function makeWedding(opts: { join?: boolean; label?: string } = {}) {
      const a = b();
      const made = await a.create();
      const sid: string = made.body.sid;
      const links: Links = made.body.links;
      const out = { a, sid, links, wid: made.body.view.plan.id as string, b: undefined as unknown as Browser, sidB: "" };
      if (opts.join) {
        out.b = b();
        const j = await out.b.open(links.invite!);
        out.sidB = j.body.sid;
      }
      const item = await a.do(sid, {
        step: "item.add",
        item: { role: "orchard", label: opts.label ?? "the pear", at: { x: 10, y: 10 }, qty: 2, when: "day", gift: { open: true } },
      });
      const hh = await a.do(sid, { step: "household.add", name: "The Larsens", praise: "Kind to all." });
      await a.do(sid, { step: "guestLink.set", on: true });
      const fresh: Links = (await a.req("GET", "/api/w/links", { sid })).body;
      return { ...out, links: fresh, itemId: item.body.id as string, hhId: hh.body.id as string };
    }

    it("creates a wedding and sets a private cookie", async () => {
      const a = b();
      const r = await a.create();
      expect(r.status).toBe(200);
      expect(r.body.sid).toMatch(/^[A-Za-z0-9_-]{10}$/);
      expect(r.body.view.role).toBe("partner");
      expect(r.body.view.seat).toBe("a");
      expect(r.body.links.invite).toMatch(/^[A-Za-z0-9_-]{24}$/);
      expect(r.body.links.guest).toBeUndefined();
      expect(r.body.view.plan.couple.seats.a).toMatchObject({ word: "God", name: "John", joined: true });
      expect(r.headers.get("x-robots-tag")).toBe("noindex, nofollow, noarchive");
      expect(r.headers.get("referrer-policy")).toBe("no-referrer");
      expect(r.headers.get("cache-control")).toBe("no-store");
      const cookie = r.headers.getSetCookie()[0];
      expect(cookie).toContain(`mpe_w_${r.body.sid}=`);
      expect(cookie).toContain("HttpOnly");
      expect(cookie).toContain("SameSite=Lax");
      expect(cookie).toContain("Path=/api/w");
      expect(cookie).toMatch(/Max-Age=15552000/);
    });

    it("refuses a bad create", async () => {
      expect((await b().req("POST", "/api/w", { body: { a: { word: "King" }, b: { word: "Goddess" } } })).status).toBe(400);
      expect((await b().req("POST", "/api/w", { raw: "a=1", headers: { "content-type": "application/x-www-form-urlencoded" } })).status).toBe(400);
    });

    it("answers a bot as if it worked, and stores nothing", async () => {
      const before = (await store.list("weddings/")).length;
      for (const extra of [{ company: "Acme" }, { startedAt: clock - 100 }]) {
        const a = b();
        const r = await a.create(extra);
        expect(r.status).toBe(200);
        expect(r.body.sid).toBeTruthy();
        expect(r.body.view.role).toBe("partner");
        expect(r.body.links.invite).toBeTruthy();
        const me = await a.me(r.body.sid);
        expect(me.status).toBe(401);
      }
      expect((await store.list("weddings/")).length).toBe(before);
      expect((await b().create({ startedAt: clock - 60_000 })).status).toBe(200);
    });

    it("reads with me, and answers 204 when the versions match", async () => {
      const w = await makeWedding();
      const me = await w.a.me(w.sid);
      expect(me.status).toBe(200);
      const v: View["v"] = me.body.v;
      // a partner's versions include the private document
      expect(v.couple).toBeTypeOf("number");
      const tag = `${v.plan}.${v.circle}.${v.day}.${v.after}.${v.couple}`;
      const same = await w.a.me(w.sid, tag);
      expect(same.status).toBe(204);
      expect(same.body).toBeNull();
      const stale = await w.a.me(w.sid, `0.${v.circle}.${v.day}.${v.after}.${v.couple}`);
      expect(stale.status).toBe(200);
      await w.a.do(w.sid, { step: "day.at", at: 2 });
      expect((await w.a.me(w.sid, tag)).status).toBe(200);
      // a change only the couple can see (an add-on) is noticed too
      const now: View["v"] = (await w.a.me(w.sid)).body.v;
      const tag2 = `${now.plan}.${now.circle}.${now.day}.${now.after}.${now.couple}`;
      expect((await w.a.me(w.sid, tag2)).status).toBe(204);
      await w.a.do(w.sid, { step: "addon.set", id: "two-nights", on: true });
      expect((await w.a.me(w.sid, tag2)).status).toBe(200);
    });

    it("refuses calls with no X-Wedding header, a wrong sid or no cookie", async () => {
      const w = await makeWedding();
      expect((await w.a.req("GET", "/api/w/me")).status).toBe(403);
      expect((await w.a.do(null, { step: "day.at", at: 1 })).status).toBe(403);
      expect((await w.a.req("POST", "/api/w/report", { body: { reason: "x" } })).status).toBe(403);
      expect((await w.a.me("AAAAAAAAAA")).status).toBe(401);
      expect((await w.a.me("short")).status).toBe(401);
      expect((await b().me(w.sid)).status).toBe(401);
      expect((await w.a.req("GET", "/api/w/links")).status).toBe(403);
      expect((await w.a.req("GET", "/api/w/nothing-here", { sid: w.sid })).status).toBe(404);
    });

    it("seats partner b once with the invite, then the invite is dead", async () => {
      const w = await makeWedding();
      expect(w.links.invite).toBeTruthy();
      const second = b();
      const r = await second.open(w.links.invite!);
      expect(r.status).toBe(200);
      expect(r.body.view).toMatchObject({ role: "partner", seat: "b" });
      expect(r.body.view.plan.couple.seats.b.joined).toBe(true);
      // the invite key is now dead, for the same browser and for anyone else
      expect((await second.open(w.links.invite!)).status).toBe(404);
      expect((await b().open(w.links.invite!)).status).toBe(404);
      // but this browser keeps seat b
      expect((await second.me(r.body.sid)).body.seat).toBe("b");
      // a sees b joined, and the links no longer list an invite
      const l = await w.a.req("GET", "/api/w/links", { sid: w.sid });
      expect(l.body.invite).toBeUndefined();
      expect((await w.a.me(w.sid)).body.plan.couple.seats.b.joined).toBe(true);
      // b has a link of their own that opens seat b
      const own = await (async () => {
        const bl = await second.req("GET", "/api/w/links", { sid: r.body.sid });
        return bl.body as Links;
      })();
      const again = await b().open(own.me);
      expect(again.body.view.seat).toBe("b");
    });

    it("opens elder, household and guest links with the right role", async () => {
      const w = await makeWedding({ join: true });
      const elderBrowser = b();
      const elder = await elderBrowser.open(w.links.elder);
      expect(elder.body.view.role).toBe("elder");
      expect(elder.body.view.circle.households).toEqual([]);
      const guest = await b().open(w.links.guest!);
      expect(guest.body.view.role).toBe("guest");
      const house = await b().open(w.links.households[w.hhId]);
      expect(house.body.view).toMatchObject({ role: "household", householdId: w.hhId });
      expect(house.body.view.circle.households[0].name).toBe("The Larsens");
      // the first open stamps openedAt, which only the couple see
      const seen = (await w.a.me(w.sid)).body as View;
      expect(seen.circle.households[0].openedAt).toBeTruthy();
      expect((await b().open("x".repeat(24))).status).toBe(404);
      expect((await b().open("short")).status).toBe(404);
      expect((await b().req("POST", "/api/w/open", { body: {} })).status).toBe(404);
      // guests and elders cannot read the couple's links
      expect((await elderBrowser.req("GET", "/api/w/links", { sid: elder.body.sid })).status).toBe(403);
    });

    it("keeps a guest's id steady on the same browser", async () => {
      const w = await makeWedding();
      const g = b();
      const one = await g.open(w.links.guest!);
      const two = await g.open(w.links.guest!);
      expect(two.body.view.guestId).toBe(one.body.view.guestId);
      expect(one.body.view.guestId).toHaveLength(12);
      const other = await b().open(w.links.guest!);
      expect(other.body.view.guestId).not.toBe(one.body.view.guestId);
    });

    it("applies steps through do and answers with the view, an id, or an error code", async () => {
      const w = await makeWedding({ join: true });
      const g = b();
      const gs = (await g.open(w.links.guest!)).body.sid;
      const claim = await g.do(gs, { step: "claim.add", itemId: w.itemId, qty: 1, name: "Pia Moe", email: "pia@guest.example" });
      expect(claim.status).toBe(200);
      expect(claim.body.id).toBeTruthy();
      expect(claim.body.view.circle.claims[0]).toMatchObject({ mine: true, name: "Pia Moe" });
      expect(JSON.stringify(claim.body)).not.toContain("pia@guest.example");
      // the couple see the email, nobody else
      const seen = (await w.a.me(w.sid)).body as View;
      expect(seen.circle.claims[0].email).toBe("pia@guest.example");
      expect(JSON.stringify((await b().open(w.links.guest!)).body)).not.toContain("@");
      // refusals
      expect((await g.do(gs, { step: "claim.add", itemId: w.itemId, qty: 2, name: "Pia" })).body).toEqual({ error: "taken" });
      expect((await g.do(gs, { step: "claim.add", itemId: w.itemId, qty: 2, name: "Pia" })).status).toBe(409);
      expect((await g.do(gs, { step: "land.set", widthM: 50 })).status).toBe(403);
      expect((await g.do(gs, { step: "nope" })).status).toBe(400);
      expect((await g.do(gs, { step: "claim.add", itemId: w.itemId })).status).toBe(400);
      expect((await g.do(gs, { step: "claim.add", itemId: "ghost1234", qty: 1, name: "x" })).status).toBe(404);
      const other = b();
      const os = (await other.open(w.links.guest!)).body.sid;
      expect((await other.do(os, { step: "claim.release", id: claim.body.id })).body).toEqual({ error: "not-yours" });
      expect((await w.a.do(w.sid, { step: "item.remove", id: w.itemId })).body).toEqual({ error: "has-claims" });
      expect((await w.a.do(w.sid, { step: "item.add", item: { role: "orchard", label: "far", at: { x: 500, y: 1 }, qty: 1, when: "day", gift: { open: true } } })).status).toBe(400);
      // the other partner works on the same wedding
      const r = await w.b.do(w.sidB, { step: "note.add", at: { x: 3, y: 3 }, text: "here?" });
      expect(r.status).toBe(200);
      expect(((await w.a.me(w.sid)).body as View).plan.notes[0].by).toBe("b");
    });

    it("gives links to partners only", async () => {
      const w = await makeWedding();
      const g = b();
      const gs = (await g.open(w.links.guest!)).body.sid;
      expect((await g.req("GET", "/api/w/links", { sid: gs })).status).toBe(403);
      expect((await g.req("GET", "/api/w/export", { sid: gs })).status).toBe(403);
      const l = await w.a.req("GET", "/api/w/links", { sid: w.sid });
      expect(l.status).toBe(200);
      expect(Object.keys(l.body.households)).toEqual([w.hhId]);
    });

    it("kills sessions when a link is replaced", async () => {
      const w = await makeWedding();
      const g = b();
      const gs = (await g.open(w.links.guest!)).body.sid;
      const e = b();
      const es = (await e.open(w.links.elder)).body.sid;
      const h = b();
      const hs = (await h.open(w.links.households[w.hhId])).body.sid;
      expect((await g.me(gs)).status).toBe(200);

      await w.a.do(w.sid, { step: "link.rotate", kind: "guest" });
      expect((await g.me(gs)).status).toBe(401);
      expect((await b().open(w.links.guest!)).status).toBe(404);
      const fresh: Links = (await w.a.req("GET", "/api/w/links", { sid: w.sid })).body;
      expect(fresh.guest).not.toBe(w.links.guest);
      expect((await b().open(fresh.guest!)).status).toBe(200);

      await w.a.do(w.sid, { step: "link.rotate", kind: "elder" });
      expect((await e.me(es)).status).toBe(401);
      expect((await b().open(w.links.elder)).status).toBe(404);

      await w.a.do(w.sid, { step: "link.rotate", kind: "household", id: w.hhId });
      expect((await h.me(hs)).status).toBe(401);
      expect((await b().open(w.links.households[w.hhId])).status).toBe(404);

      // turning the open guest link off kills it, and turning it on again makes a new one
      const g2 = b();
      const g2s = (await g2.open(fresh.guest!)).body.sid;
      await w.a.do(w.sid, { step: "guestLink.set", on: false });
      expect((await g2.me(g2s)).status).toBe(401);
      expect((await b().open(fresh.guest!)).status).toBe(404);
      await w.a.do(w.sid, { step: "guestLink.set", on: true });
      expect((await g2.me(g2s)).status).toBe(401);
      expect((await b().open(fresh.guest!)).status).toBe(404);
      const back: Links = (await w.a.req("GET", "/api/w/links", { sid: w.sid })).body;
      expect(back.guest).not.toBe(fresh.guest);
      expect((await b().open(back.guest!)).status).toBe(200);

      // removing a household kills its link
      const h2 = b();
      const h2s = (await h2.open(back.households[w.hhId])).body.sid;
      await w.a.do(w.sid, { step: "household.remove", id: w.hhId });
      expect((await h2.me(h2s)).status).toBe(401);
      expect((await b().open(back.households[w.hhId])).status).toBe(404);
    });

    it("replaces a partner's own link and hands that browser the new cookie", async () => {
      const w = await makeWedding({ join: true });
      const r = await w.a.do(w.sid, { step: "link.rotate", kind: "me" });
      expect(r.status).toBe(200);
      expect(r.body.sid).toBeTruthy();
      expect(r.body.sid).not.toBe(w.sid);
      expect((await w.a.me(w.sid)).status).toBe(401);
      expect((await w.a.me(r.body.sid)).status).toBe(200);
      expect((await b().open(w.links.me)).status).toBe(404);
      const fresh: Links = (await w.a.req("GET", "/api/w/links", { sid: r.body.sid })).body;
      expect((await b().open(fresh.me)).status).toBe(200);
      // the other partner is not affected
      expect((await w.b.me(w.sidB)).status).toBe(200);
    });

    it("signs a partner in again with an emailed link, once", async () => {
      const w = await makeWedding();
      const w2 = await makeWedding();
      await w.a.do(w.sid, { step: "email.set", email: "Rose@Example.com" });
      mails.length = 0;
      const ask = b();
      expect((await ask.req("POST", "/api/w/magic", { body: { email: "nobody@example.com" } })).body).toEqual({ ok: true });
      expect((await ask.req("POST", "/api/w/magic", { body: { email: "not an email" } })).body).toEqual({ ok: true });
      expect((await ask.req("POST", "/api/w/magic", { body: { email: " rose@example.com " } })).body).toEqual({ ok: true });
      await handle.settled();
      expect(mails).toHaveLength(1);
      expect(mails[0].to).toBe("rose@example.com");
      expect(mails[0].text).toMatch(/http:\/\/127\.0\.0\.1:\d+\/w#m\./);
      const token = mails[0].text.match(/#m\.(\S+)/)![1];
      const back = b();
      const r = await back.req("POST", "/api/w/open", { body: { magic: `m.${token}` } });
      expect(r.status).toBe(200);
      expect(r.body.view).toMatchObject({ role: "partner", seat: "a" });
      expect(r.body.view.plan.id).toBe(w.wid);
      expect(r.body.view.plan.id).not.toBe(w2.wid);
      expect((await back.me(r.body.sid)).status).toBe(200);
      expect((await b().req("POST", "/api/w/open", { body: { magic: token } })).status).toBe(404);
      expect((await b().req("POST", "/api/w/open", { body: { magic: "garbage" } })).status).toBe(404);
      // a changed email no longer gets mail
      await w.a.do(w.sid, { step: "email.set", email: "new@example.com" });
      mails.length = 0;
      await ask.req("POST", "/api/w/magic", { body: { email: "rose@example.com" } });
      await handle.settled();
      expect(mails).toHaveLength(0);
      await ask.req("POST", "/api/w/magic", { body: { email: "new@example.com" } });
      await handle.settled();
      expect(mails).toHaveLength(1);
    });

    it("reports to Rye with no wedding content, and Rye's link switches a wedding off and on", async () => {
      const w = await makeWedding({ label: "the secret pear" });
      const g = b();
      const gs = (await g.open(w.links.guest!)).body.sid;
      mails.length = 0;
      expect((await g.req("POST", "/api/w/report", { sid: gs, body: { reason: "This is not right" } })).body).toEqual({ ok: true });
      await handle.settled();
      expect(mails).toHaveLength(1);
      const m = mails[0];
      expect(m.text).toContain(w.wid);
      expect(m.text).toContain("guest");
      expect(m.text).toContain("This is not right");
      for (const secret of ["John", "Sarah", "pear", "Larsens", "john@example.com"]) expect(m.text).not.toContain(secret);
      const off = m.text.match(/it off: (\S+)/)![1];
      const on = m.text.match(/back on: (\S+)/)![1];
      const url = (l: string) => l.replace(/^https?:\/\/[^/]+/, "").replace("&amp;", "&");
      expect((await g.req("POST", "/api/w/report", { sid: gs, body: {} })).status).toBe(400);

      const rye = b();
      // opening the link only shows a button: a mail scanner that follows it changes nothing
      const look = await rye.req("GET", url(off));
      expect(look.status).toBe(200);
      expect(look.headers.get("content-type")).toContain("text/html");
      expect((await g.me(gs)).status).toBe(200);
      const sw = await rye.req("POST", url(off));
      expect(sw.status).toBe(200);
      expect(String(sw.body)).toContain("resting");
      // everything answers 423 resting, for everyone
      expect((await g.me(gs)).body).toEqual({ error: "resting" });
      expect((await g.me(gs)).status).toBe(423);
      expect((await w.a.me(w.sid)).status).toBe(423);
      expect((await w.a.do(w.sid, { step: "day.at", at: 1 })).status).toBe(423);
      expect((await b().open(w.links.guest!)).status).toBe(423);
      expect((await b().open(w.links.me)).status).toBe(423);
      // the switch link itself still answers, and bad ones do not
      expect((await rye.req("GET", "/api/w/switch?t=garbage")).status).toBe(404);
      expect((await rye.req("POST", url(on))).status).toBe(200);
      expect((await g.me(gs)).status).toBe(200);
      expect((await w.a.me(w.sid)).status).toBe(200);
    });

    it("exports the couple's wedding, without link generations or the other partner's unshared words", async () => {
      const w = await makeWedding({ join: true });
      await w.b.do(w.sidB, { step: "reflect.share", answers: { "1": "b's words" } });
      const r = await w.a.req("GET", "/api/w/export", { sid: w.sid });
      expect(r.status).toBe(200);
      expect(r.headers.get("content-disposition")).toContain("attachment");
      expect(r.body.plan.items).toHaveLength(1);
      expect(JSON.stringify(r.body)).not.toContain("b's words");
      expect(JSON.stringify(r.body)).not.toContain("gens");
      expect(r.body.couple.shared).toEqual({ a: false, b: true });
    });

    it("keeps reflections apart until both partners share", async () => {
      const w = await makeWedding({ join: true });
      await w.b.do(w.sidB, { step: "reflect.share", answers: { "1": "b's words" } });
      expect(((await w.a.me(w.sid)).body as View).couple!.reflections).toBeUndefined();
      await w.a.do(w.sid, { step: "reflect.share", answers: { "1": "a's words" } });
      const v = (await w.a.me(w.sid)).body as View;
      expect(v.couple!.reflections!.b.answers["1"]).toBe("b's words");
    });

    it("deletes at once when seat b never joined, and removes every trace", async () => {
      const w = await makeWedding();
      const email = `gone${++mailCounter}@example.com`;
      await w.a.do(w.sid, { step: "email.set", email });
      const before = await store.list(`weddings/${w.wid}/`);
      expect(before.length).toBeGreaterThan(0);
      const r = await w.a.do(w.sid, { step: "delete.ask" });
      expect(r.body).toEqual({ deleted: true });
      expect((await w.a.me(w.sid)).status).toBe(401);
      expect(await store.list(`weddings/${w.wid}/`)).toEqual([]);
      expect(await store.list(`weddings/index/${w.wid}`)).toEqual([]);
      expect((await b().open(w.links.guest!)).status).toBe(404);
      expect((await b().open(w.links.elder)).status).toBe(404);
      expect((await b().open(w.links.invite!)).status).toBe(404);
      mails.length = 0;
      await b().req("POST", "/api/w/magic", { body: { email } });
      await handle.settled();
      expect(mails.filter((m) => m.text.includes("#m.")).length).toBe(0);
    });

    it("waits three days when both joined, lets the asker cancel, and then deletes", async () => {
      const w = await makeWedding({ join: true });
      const ask = await w.a.do(w.sid, { step: "delete.ask" });
      expect(ask.body.deleted).toBeUndefined();
      expect(ask.body.view.couple.deleteAsk.by).toBe("a");
      expect(((await w.b.me(w.sidB)).body as View).couple!.deleteAsk!.by).toBe("a");
      expect((await w.b.do(w.sidB, { step: "delete.cancel" })).status).toBe(403);
      const cancel = await w.a.do(w.sid, { step: "delete.cancel" });
      expect(cancel.body.view.couple.deleteAsk).toBeUndefined();

      await w.b.do(w.sidB, { step: "delete.ask" });
      clock += 2 * DAY;
      expect((await w.a.me(w.sid)).status).toBe(200);
      clock += 2 * DAY;
      expect((await w.a.me(w.sid)).status).toBe(401);
      expect((await w.b.me(w.sidB)).status).toBe(401);
      expect(await store.list(`weddings/${w.wid}/`)).toEqual([]);
      clock = T0;
    });

    it("sweeps unfinished weddings after 60 days, and finishes due deletions", async () => {
      const empty = await b().create();
      const kept = await makeWedding();
      const asked = await makeWedding({ join: true });
      await asked.a.do(asked.sid, { step: "delete.ask" });
      clock = T0 + 59 * DAY;
      await handle.sweep();
      expect((await store.list(`weddings/${empty.body.view.plan.id}/`)).length).toBeGreaterThan(0);
      expect(await store.list(`weddings/${asked.wid}/`)).toEqual([]);
      clock = T0 + 61 * DAY;
      await handle.sweep();
      expect(await store.list(`weddings/${empty.body.view.plan.id}/`)).toEqual([]);
      expect((await store.list(`weddings/${kept.wid}/`)).length).toBeGreaterThan(0);
      clock = T0;
    });

    it("answers 429 when an address goes over a limit", async () => {
      const store2 = memoryStore();
      const app = express();
      // as in the real server: one proxy in front, so the test browsers' addresses come from X-Forwarded-For
      app.set("trust proxy", 1);
      registerWeddingRoutes(app, { store: store2, now: () => clock, limits: { create: 2, give: 2, mail: 2, report: 1, steps: 6 }, mailer: async () => true });
      const s = app.listen(0);
      await new Promise<void>((r) => s.once("listening", r));
      const url = `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
      try {
        const x = new Browser(url);
        expect((await x.create()).status).toBe(200);
        expect((await x.create()).status).toBe(200);
        const third = await x.create();
        expect(third.status).toBe(429);
        expect(third.body).toEqual({ error: "slow-down" });
        // another address is fine
        expect((await new Browser(url).create()).status).toBe(200);

        const w = new Browser(url);
        const made = await w.create();
        const sid = made.body.sid;
        const links: Links = made.body.links;
        void links;
        const item = await w.do(sid, { step: "item.add", item: { role: "orchard", label: "p", at: { x: 1, y: 1 }, qty: 9, when: "day", gift: { open: true } } });
        await w.do(sid, { step: "guestLink.set", on: true });
        const gl: Links = (await w.req("GET", "/api/w/links", { sid })).body;
        const g = new Browser(url);
        const gs = (await g.open(gl.guest!)).body.sid;
        const claim = (n: string) => g.do(gs, { step: "claim.add", itemId: item.body.id, qty: 1, name: n });
        expect((await claim("a")).status).toBe(200);
        expect((await claim("b")).status).toBe(200);
        expect((await claim("c")).status).toBe(429);
        // per design: 6 of the circle's steps an hour that applied (the two claims and four more);
        // the refused third claim is not counted, and the partners are never held back by the circle
        for (let n = 0; n < 4; n++) expect((await g.do(gs, { step: "item.planted", itemId: item.body.id, planted: n % 2 === 0 })).status).toBe(200);
        expect((await g.do(gs, { step: "item.planted", itemId: item.body.id, planted: true })).status).toBe(429);
        expect((await w.do(sid, { step: "day.at", at: 1 })).status).toBe(200);
        expect((await w.do(sid, { step: "day.at", at: 2 })).status).toBe(200);
        // mail
        const m = new Browser(url);
        expect((await m.req("POST", "/api/w/magic", { body: { email: "a@b.co" } })).status).toBe(200);
        expect((await m.req("POST", "/api/w/magic", { body: { email: "a@b.co" } })).status).toBe(200);
        expect((await m.req("POST", "/api/w/magic", { body: { email: "a@b.co" } })).status).toBe(429);
      } finally {
        await new Promise<void>((r) => s.close(() => r()));
      }
    });

    it("isolates one wedding from another", async () => {
      const X = await makeWedding({ join: true, label: "X pear" });
      const Y = await makeWedding({ join: true, label: "Y pear" });
      const Xg = b();
      const XgSid = (await Xg.open(X.links.guest!)).body.sid;
      const Yg = b();
      const YgSid = (await Yg.open(Y.links.guest!)).body.sid;
      const Yh = b();
      const YhSid = (await Yh.open(Y.links.households[Y.hhId])).body.sid;
      await Yg.do(YgSid, { step: "claim.add", itemId: Y.itemId, qty: 1, name: "Yanna", email: "yanna@y.example" });

      const snap = async () => {
        const out: Record<string, string | null> = {};
        for (const k of await store.list(`weddings/${Y.wid}/`)) out[k] = await store.get(k);
        return JSON.stringify(out);
      };
      const yBefore = await snap();
      const yView = JSON.stringify((await Y.a.me(Y.sid)).body);

      // 1. X's cookie with Y's sid, and Y's cookie with X's sid
      const crossed = [
        [X.a, Y.sid],
        [Xg, YgSid],
        [X.a, YhSid],
        [Y.a, X.sid],
        [Yg, XgSid],
      ] as const;
      for (const [browser, sid] of crossed) {
        const mine = Array.from(browser.jar.keys());
        if (mine.includes(`mpe_w_${sid}`)) continue; // that is its own cookie, not a crossing
        expect((await browser.me(sid)).status).toBe(401);
        expect((await browser.do(sid, { step: "day.at", at: 9 })).status).toBe(401);
        expect((await browser.req("GET", "/api/w/links", { sid })).status).toBe(401);
        expect((await browser.req("GET", "/api/w/export", { sid })).status).toBe(401);
        expect((await browser.req("POST", "/api/w/report", { sid, body: { reason: "x" } })).status).toBe(401);
      }

      // 2. X's session token planted under Y's cookie name is no good
      const planted = b();
      planted.jar.set(`mpe_w_${Y.sid}`, X.a.jar.get(`mpe_w_${X.sid}`)!);
      expect((await planted.me(Y.sid)).status).toBe(401);
      expect((await planted.do(Y.sid, { step: "day.at", at: 9 })).status).toBe(401);
      // and a household token under a partner's name
      const swapped = b();
      swapped.jar.set(`mpe_w_${Y.sid}`, Yh.jar.get(`mpe_w_${YhSid}`)!);
      expect((await swapped.me(Y.sid)).status).toBe(401);

      // 3. X's own sessions never see or touch Y: ids from Y mean nothing to X
      expect((await X.a.do(X.sid, { step: "item.update", id: Y.itemId, patch: { label: "hacked" } })).status).toBe(404);
      expect((await X.a.do(X.sid, { step: "household.remove", id: Y.hhId })).status).toBe(404);
      expect((await Xg.do(XgSid, { step: "claim.add", itemId: Y.itemId, qty: 1, name: "Mallory" })).status).toBe(404);
      expect((await X.a.do(X.sid, { step: "link.rotate", kind: "household", id: Y.hhId })).status).toBe(404);
      const xBody = JSON.stringify((await X.a.me(X.sid)).body);
      expect(xBody).not.toContain("Y pear");
      expect(xBody).not.toContain("Yanna");
      expect(xBody).not.toContain(Y.wid);

      // 4. X doing real work, and rotating everything, leaves Y exactly as it was
      await X.a.do(X.sid, { step: "item.add", item: { role: "orchard", label: "more X", at: { x: 1, y: 1 }, qty: 1, when: "day", gift: { open: true } } });
      await X.a.do(X.sid, { step: "note.add", at: { x: 2, y: 2 }, text: "X note" });
      await X.a.do(X.sid, { step: "link.rotate", kind: "elder" });
      await X.a.do(X.sid, { step: "link.rotate", kind: "guest" });
      await X.a.do(X.sid, { step: "link.rotate", kind: "household", id: X.hhId });
      await X.a.do(X.sid, { step: "guestLink.set", on: false });
      await X.a.do(X.sid, { step: "email.set", email: "x-new@example.com" });
      await X.a.do(X.sid, { step: "addon.set", id: "kin", on: true });
      expect(await snap()).toBe(yBefore);
      expect(JSON.stringify((await Y.a.me(Y.sid)).body)).toBe(yView);
      for (const [br, sid] of [[Yg, YgSid], [Yh, YhSid], [Y.b, Y.sidB]] as const) expect((await br.me(sid)).status).toBe(200);

      // 5. keys: each opens only its own wedding
      const yKeys = [Y.links.me, Y.links.elder, Y.links.guest!, Y.links.households[Y.hhId]];
      for (const k of yKeys) {
        const r = await b().open(k);
        expect(r.status).toBe(200);
        expect(r.body.view.plan.id).toBe(k === Y.links.me ? Y.wid : designName(Y.wid));
        expect(JSON.stringify(r.body)).not.toContain("X pear");
      }
      // X's old keys are dead and never land in Y
      for (const k of [X.links.elder, X.links.guest!, X.links.households[X.hhId]]) expect((await b().open(k)).status).toBe(404);

      // 6. X's address finds only X
      mails.length = 0;
      await b().req("POST", "/api/w/magic", { body: { email: "x-new@example.com" } });
      await handle.settled();
      expect(mails).toHaveLength(1);
      const t = mails[0].text.match(/#m\.(\S+)/)![1];
      const opened = await b().req("POST", "/api/w/open", { body: { magic: t } });
      expect(opened.body.view.plan.id).toBe(X.wid);

      // 7. Rye's switch for X leaves Y awake
      mails.length = 0;
      await X.a.req("POST", "/api/w/report", { sid: X.sid, body: { reason: "test" } });
      await handle.settled();
      const off = mails[0].text.match(/it off: (\S+)/)![1].replace(/^https?:\/\/[^/]+/, "");
      expect((await b().req("POST", off)).status).toBe(200);
      expect((await X.a.me(X.sid)).status).toBe(423);
      expect((await Y.a.me(Y.sid)).status).toBe(200);
      expect((await Yg.me(YgSid)).status).toBe(200);

    });
  });
}

suite("memory", () => memoryStore());

const tmp = mkdtempSync(path.join(tmpdir(), "wedding-test-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));
suite("file", () => fileStore(tmp));
