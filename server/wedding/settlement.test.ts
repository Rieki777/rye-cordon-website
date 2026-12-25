/*
 * Settlements of many domains (lane SETTLE). Part one is the pure model: who
 * may take each step, the cleaning, the limits, and what each reader
 * receives. Part two is real HTTP against the memory store: begin, open,
 * join with a design, the copy that holds nothing private, refresh, leave,
 * remove, close, a stranger who reads nothing, the listing in the library,
 * report and take-down, and the limits.
 */

import express from "express";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  applySettleStep,
  clean,
  comingWords,
  gatheringTitle,
  hostNotYet,
  joinDomain,
  mayTakeAway,
  newestIn,
  newSettlement,
  newsSince,
  othersComing,
  publicSettlement,
  settlementView,
  settleStepSchema,
  SETTLE_LIMITS,
  stillToCome,
  type DomainRec,
  type Settlement,
  type SettleStep,
  type SettleWho,
} from "../../shared/wedding/settlement";
import { cleanForMembers, cleanText, whatStays, type Thumb } from "../../shared/wedding/commons";
import type { Mail } from "./mail";
import { registerWeddingRoutes, type WeddingHandle } from "./index";
import { byDesignKey, copyKey, copyPictureKey, readSettleTakedown, settleDocKey, SETTLE_INDEX_KEY, signSettleTakedown, thumbKey, type SettleOptions } from "./settlement";
import { memoryStore, type WeddingStore } from "./store";
import { pngOf } from "./imagefixtures";

/* ---------------- the pure model ---------------- */

let n = 0;
const ctx = () => ({ now: "2026-11-26T10:00:00.000Z", id: () => `id${String(++n).padStart(8, "0")}` });
const KEEPER: SettleWho = { keeper: true, invited: false };
const INVITED: SettleWho = { keeper: false, invited: true };
const dom = (id: string): SettleWho => ({ keeper: false, invited: false, domainId: id });
const go = (doc: Settlement, step: Record<string, unknown>, who: SettleWho) => applySettleStep(doc, settleStepSchema.parse(step) as SettleStep, who, ctx());

function withDomains(...names: string[]): { doc: Settlement; ids: string[] } {
  let doc = newSettlement("settlement0001", { name: "Linden Hollow", words: "Three families by the river." }, ctx());
  const ids: string[] = [];
  names.forEach((goesBy, i) => {
    const j = joinDomain(doc, { goesBy, wid: `wid-${i}-private`, picture: false, alone: i === 2, onPublicMap: i === 0, areaM2: 1000 * (i + 1) }, ctx());
    doc = j.doc;
    ids.push(j.domain.id);
  });
  return { doc, ids };
}

describe("a settlement, as a record", () => {
  it("begins with a cleaned name, the common places, and both links at their first generation", () => {
    const s = newSettlement("settlement0001", { name: "  Linden​ Hollow see www.example.org ", words: "Write me a@b.org" }, ctx());
    expect(s.name).toBe("Linden Hollow see");
    expect(s.words).toBe("Write me");
    expect(s.common).toEqual({ house: true, school: true, grove: true });
    expect(s.gens).toEqual({ keeper: 1, invite: 1 });
    expect(s.domains).toEqual([]);
  });

  it("lets only keepers rename, set the common places, list, renew the invitation and remove a domain", () => {
    const { doc, ids } = withDomains("Hazel", "The Oak family");
    for (const step of [
      { step: "rename", name: "New name" },
      { step: "common.set", school: false },
      { step: "listed.set", on: true },
      { step: "invite.renew" },
      { step: "domain.remove", id: ids[1] },
    ]) {
      expect(() => go(doc, step, dom(ids[0])), step.step).toThrow("not-allowed");
      expect(() => go(doc, step, INVITED), step.step).toThrow("not-allowed");
      expect(() => go(doc, step, KEEPER), step.step).not.toThrow();
    }
    expect(go(doc, { step: "common.set", school: false }, KEEPER).doc.common).toEqual({ house: true, school: false, grove: true });
    expect(go(doc, { step: "invite.renew" }, KEEPER).doc.gens.invite).toBe(2);
  });

  it("lets only a joined domain add, answer and link gatherings, choose its public map and leave", () => {
    const { doc, ids } = withDomains("Hazel", "The Oak family");
    for (const step of [
      { step: "gathering.add", kind: "common", date: "2027-05-01", title: "Spring supper" },
      { step: "publicMap.set", on: true },
      { step: "leave" },
    ]) {
      expect(() => go(doc, step, KEEPER), step.step).toThrow("not-allowed");
      expect(() => go(doc, step, INVITED), step.step).toThrow("not-allowed");
      expect(() => go(doc, step, dom("notamember")), step.step).toThrow("not-allowed");
      expect(() => go(doc, step, dom(ids[0])), step.step).not.toThrow();
    }
  });

  it("a work party is for one neighbor's land, an open day follows it, and each domain says how many are coming", () => {
    const { doc, ids } = withDomains("Hazel", "The Oak family", "Rowan");
    const wp = go(doc, { step: "gathering.add", kind: "work-party", date: "2027-04-10", forDomain: ids[1], bring: "Spades, gloves and lunch to share", where: "https://example.org meet at the gate" }, dom(ids[0]));
    const g = wp.doc.gatherings[0];
    expect(g.forDomain).toBe(ids[1]);
    expect(g.by).toBe(ids[0]);
    expect(g.where).toBe("meet at the gate");
    expect(gatheringTitle(g, wp.doc.domains)).toBe("A work party for The Oak family");
    // an open day never comes before its work party
    expect(() => go(wp.doc, { step: "gathering.add", kind: "open-day", date: "2027-04-09", after: g.id }, dom(ids[1]))).toThrow("bad");
    const od = go(wp.doc, { step: "gathering.add", kind: "open-day", date: "2027-04-11", after: g.id }, dom(ids[1]));
    expect(gatheringTitle(od.doc.gatherings[1], od.doc.domains)).toBe("An open day");
    let d2 = go(od.doc, { step: "gathering.answer", id: g.id, count: 4 }, dom(ids[0])).doc;
    d2 = go(d2, { step: "gathering.answer", id: g.id, count: 1 }, dom(ids[2])).doc;
    expect(d2.gatherings[0].coming).toEqual({ [ids[0]]: 4, [ids[2]]: 1 });
    d2 = go(d2, { step: "gathering.answer", id: g.id, count: 0 }, dom(ids[0])).doc;
    expect(d2.gatherings[0].coming).toEqual({ [ids[2]]: 1 });
    expect(() => go(d2, { step: "gathering.answer", id: g.id, count: SETTLE_LIMITS.coming + 1 }, dom(ids[0]))).toThrow();
    // a work party for a domain that is not here
    expect(() => go(d2, { step: "gathering.add", kind: "work-party", date: "2027-04-10", forDomain: "zzzzzzzzzz" }, dom(ids[0]))).toThrow("not-found");
  });

  it("only the domain a work party is for can tie it to its own planting day; nothing else changes", () => {
    const { doc, ids } = withDomains("Hazel", "The Oak family");
    const a = go(doc, { step: "gathering.add", kind: "work-party", date: "2027-04-10", forDomain: ids[1] }, dom(ids[0]));
    const id = a.id!;
    expect(() => go(a.doc, { step: "gathering.link", id, on: true }, dom(ids[0]))).toThrow("not-allowed");
    const linked = go(a.doc, { step: "gathering.link", id, on: true }, dom(ids[1])).doc;
    expect(linked.gatherings[0].linked).toBe(true);
    expect(linked.domains).toEqual(a.doc.domains);
    expect(go(linked, { step: "gathering.link", id, on: false }, dom(ids[1])).doc.gatherings[0].linked).toBeUndefined();
  });

  it("a gathering is taken away by the domain that called it or a keeper, and its open day goes with it", () => {
    const { doc, ids } = withDomains("Hazel", "The Oak family");
    const a = go(doc, { step: "gathering.add", kind: "work-party", date: "2027-04-10" }, dom(ids[0]));
    const b = go(a.doc, { step: "gathering.add", kind: "open-day", date: "2027-04-11", after: a.id }, dom(ids[0]));
    expect(() => go(b.doc, { step: "gathering.remove", id: a.id }, dom(ids[1]))).toThrow("not-allowed");
    expect(go(b.doc, { step: "gathering.remove", id: a.id }, KEEPER).doc.gatherings).toEqual([]);
    expect(go(b.doc, { step: "gathering.remove", id: a.id }, dom(ids[0])).doc.gatherings).toEqual([]);
  });

  it("the people whose land it is on can call it off too, the open day after it included, and nobody else can", () => {
    const { doc, ids } = withDomains("Hazel", "The Oak family", "Rowan");
    // Hazel calls a work party, and an open day after it, for the Oaks' land
    const wp = go(doc, { step: "gathering.add", kind: "work-party", date: "2027-04-10", forDomain: ids[1] }, dom(ids[0]));
    const od = go(wp.doc, { step: "gathering.add", kind: "open-day", date: "2027-04-11", after: wp.id }, dom(ids[0]));
    const all = od.doc.gatherings;
    for (const id of [wp.id, od.id]) {
      expect(() => go(od.doc, { step: "gathering.remove", id }, dom(ids[2]))).toThrow("not-allowed");
      expect(() => go(od.doc, { step: "gathering.remove", id }, INVITED)).toThrow("not-allowed");
    }
    expect(go(od.doc, { step: "gathering.remove", id: od.id }, dom(ids[1])).doc.gatherings.map((g) => g.id)).toEqual([wp.id]);
    expect(go(od.doc, { step: "gathering.remove", id: wp.id }, dom(ids[1])).doc.gatherings).toEqual([]);
    // the page asks the same rule before it shows the button
    expect([KEEPER, dom(ids[0]), dom(ids[1]), dom(ids[2]), INVITED].map((w) => mayTakeAway(all[0], all, w))).toEqual([true, true, true, false, false]);
    // until the Oaks answer or tie it to their planting day, their yes is awaited; a party for your own land waits for nobody
    expect(all.map((g) => hostNotYet(g, all))).toEqual([ids[1], ids[1]]);
    const yes = go(od.doc, { step: "gathering.answer", id: wp.id, count: 2 }, dom(ids[1])).doc.gatherings;
    expect(hostNotYet(yes[0], yes)).toBeUndefined();
    const tied = go(od.doc, { step: "gathering.link", id: wp.id, on: true }, dom(ids[1])).doc.gatherings;
    expect(hostNotYet(tied[0], tied)).toBeUndefined();
    const own = go(doc, { step: "gathering.add", kind: "work-party", date: "2027-04-10" }, dom(ids[0])).doc.gatherings;
    expect(hostNotYet(own[0], own)).toBeUndefined();
  });

  it("counts the gatherings that go with a land, only those still to come", () => {
    const { doc, ids } = withDomains("Hazel", "The Oak family");
    let d = go(doc, { step: "gathering.add", kind: "work-party", date: "2026-10-01", forDomain: ids[1] }, dom(ids[0])).doc;
    const wp = go(d, { step: "gathering.add", kind: "work-party", date: "2027-04-10", forDomain: ids[1] }, dom(ids[0]));
    d = go(wp.doc, { step: "gathering.add", kind: "open-day", date: "2027-04-11", after: wp.id }, dom(ids[0])).doc;
    d = go(d, { step: "gathering.add", kind: "common", date: "2027-05-01", title: "Supper" }, dom(ids[1])).doc;
    expect(stillToCome(d.gatherings, ids[1], "2026-11-26")).toBe(2);
    expect(stillToCome(d.gatherings, ids[1], "2027-04-11")).toBe(1);
    expect(stillToCome(d.gatherings, ids[0], "2026-11-26")).toBe(0);
    // and that is what goes: only the supper is left
    expect(go(d, { step: "leave" }, dom(ids[1])).doc.gatherings.map((g) => g.title)).toEqual(["Supper"]);
  });

  it("counts whom to tell before a gathering is called off: never the reader, and the open day's people too, once each", () => {
    const { doc, ids } = withDomains("Hazel", "The Oak family", "Rowan");
    const wp = go(doc, { step: "gathering.add", kind: "work-party", date: "2027-04-10" }, dom(ids[0]));
    const od = go(wp.doc, { step: "gathering.add", kind: "open-day", date: "2027-04-11", after: wp.id }, dom(ids[0]));
    const say = (d: Settlement, who: string, g: string, count: number) => go(d, { step: "gathering.answer", id: g, count }, dom(who)).doc;
    const count = (d: Settlement, me?: string) => othersComing(d.gatherings[0], d.gatherings, me);
    let now = say(od.doc, ids[0], wp.id!, 1);
    expect(count(now, ids[0])).toBe(0);
    // somebody coming to the open day alone is told too
    now = say(now, ids[1], od.id!, 4);
    expect(count(now, ids[0])).toBe(4);
    // both days: one household, at its larger number
    now = say(say(say(now, ids[1], wp.id!, 2), ids[2], wp.id!, 3), ids[2], od.id!, 1);
    expect(count(now, ids[0])).toBe(7);
    // a keeper with no domain of their own hears of everybody; the open day alone counts only its own
    expect(count(now)).toBe(8);
    expect(othersComing(now.gatherings[1], now.gatherings, ids[0])).toBe(5);
  });

  it("a gathering keeps a street address for the people of the settlement, and still drops links; its title does not", () => {
    const { doc, ids } = withDomains("Hazel");
    const g = go(doc, { step: "gathering.add", kind: "work-party", date: "2027-04-10", title: "Hedges at 12 Mill Lane", where: "12 Mill Lane, the green gate", note: "Or 46.0312, 8.0187 on a map. See www.example.org", bring: "Boots from 44 River Road\u202e" }, dom(ids[0])).doc.gatherings[0];
    expect(g.where).toBe("12 Mill Lane, the green gate");
    expect(g.note).toBe("Or 46.0312, 8.0187 on a map. See");
    expect(g.bring).toBe("Boots from 44 River Road");
    expect(g.title).toBe("Hedges at");
    expect(cleanForMembers("Write a@b.org or https://x.example/y, evil.example", 200)).toBe("Write or");
    // the public cleaner is as strict as it was
    expect(cleanText("12 Mill Lane, the green gate", 80)).toBe(", the green gate");
  });

  it("a domain changes its own name and nobody else's, by the rule it joined under", () => {
    const { doc, ids } = withDomains("Hazel", "The Oak family");
    expect(go(doc, { step: "goesBy.set", goesBy: "  The Hazels\u200b see www.example.org " }, dom(ids[0])).doc.domains.map((d) => d.goesBy)).toEqual(["The Hazels see", "The Oak family"]);
    expect(() => go(doc, { step: "goesBy.set", goesBy: "12" }, dom(ids[0]))).toThrow("bad");
    for (const who of [KEEPER, INVITED, dom("notamember")]) expect(() => go(doc, { step: "goesBy.set", goesBy: "Mine" }, who)).toThrow("not-allowed");
    // nothing else of it changes
    const { goesBy: _a, ...was } = doc.domains[0];
    const { goesBy: _b, ...now } = go(doc, { step: "goesBy.set", goesBy: "New" }, dom(ids[0])).doc.domains[0];
    expect(now).toEqual(was);
  });

  it("tells what came since a visit, and leaves out the reader's own", () => {
    const { doc, ids } = withDomains("Hazel", "The Oak family");
    const later = { now: "2026-12-01T10:00:00.000Z", id: ctx().id };
    let d = joinDomain(doc, { goesBy: "Rowan", wid: "w9", picture: false, alone: true, onPublicMap: false, areaM2: 10 }, later).doc;
    d = applySettleStep(d, { step: "gathering.add", kind: "work-party", date: "2027-04-10", forDomain: ids[0] }, dom(ids[1]), later).doc;
    const seen = newestIn(settlementView(doc, dom(ids[0])));
    expect(seen).toBe("2026-11-26T10:00:00.000Z");
    const news = newsSince(settlementView(d, dom(ids[0])), seen);
    expect([news.joined.map((x) => x.goesBy), news.called.length]).toEqual([["Rowan"], 1]);
    expect(newsSince(settlementView(d, dom(ids[1])), seen).called).toEqual([]);
    expect(newsSince(settlementView(d, dom(d.domains[2].id)), seen).joined).toEqual([]);
    expect(newsSince(settlementView(d, dom(ids[0])), newestIn(settlementView(d, dom(ids[0]))))).toEqual({ joined: [], called: [] });
    // a keeper who looked while it was empty hears of the first neighbor
    expect(newestIn({ domains: [], gatherings: [] })).toBe("0");
    expect(newsSince(settlementView(doc, KEEPER), "0").joined).toHaveLength(2);
  });

  it("says what words will read like only when the cleaner takes one out, never for a space", () => {
    const stays = (t: string) => whatStays(t, clean(t, 200));
    for (const fine of ["", "Linden Hollow ", "Linden  Hollow", "Come , all of you", "Linden\u200b Hollow"]) expect(stays(fine), fine).toBeNull();
    expect(stays("Write to me@example.org please")).toBe("Write to please");
    expect(stays("12 Mill Lane")).toBe("");
  });

  it("a common gathering needs a title, and the gatherings are capped", () => {
    // lane SEC3: one domain keeps at most gatheringsPerDomain, so the settlement's own cap is reached by several
    const per = SETTLE_LIMITS.gatheringsPerDomain;
    const names = Array.from({ length: Math.ceil(SETTLE_LIMITS.gatherings / per) + 1 }, (_, i) => `Domain ${i}`);
    let { doc, ids } = withDomains(...names);
    expect(() => go(doc, { step: "gathering.add", kind: "common", date: "2027-05-01" }, dom(ids[0]))).toThrow("bad");
    for (let i = 0; i < SETTLE_LIMITS.gatherings; i++) doc = go(doc, { step: "gathering.add", kind: "common", date: "2027-05-01", title: `Supper ${i}` }, dom(ids[Math.floor(i / per)])).doc;
    // the last domain has called none, and still the settlement is full
    expect(() => go(doc, { step: "gathering.add", kind: "common", date: "2027-05-01", title: "One more" }, dom(ids[ids.length - 1]))).toThrow("full");
    expect(() => settleStepSchema.parse({ step: "gathering.add", kind: "common", date: "2027-13-01", title: "x" })).toThrow();
    expect(() => settleStepSchema.parse({ step: "gathering.add", kind: "common", date: "2027-01-01", time: "25:00", title: "x" })).toThrow();
  });

  it("leaving takes the domain, its answers and the work parties for its land with it", () => {
    const { doc, ids } = withDomains("Hazel", "The Oak family");
    let d = go(doc, { step: "gathering.add", kind: "work-party", date: "2027-04-10", forDomain: ids[1] }, dom(ids[0])).doc;
    const common = go(d, { step: "gathering.add", kind: "common", date: "2027-05-01", title: "Supper", where: "12 Mill Lane, second door", note: "Call me when you are near", bring: "A bowl" }, dom(ids[1]));
    d = go(common.doc, { step: "gathering.answer", id: common.id!, count: 3 }, dom(ids[1])).doc;
    const left = go(d, { step: "leave" }, dom(ids[1]));
    expect(left.gone?.id).toBe(ids[1]);
    expect(left.doc.domains.map((x) => x.id)).toEqual([ids[0]]);
    expect(left.doc.gatherings).toHaveLength(1);
    expect(left.doc.gatherings[0].coming).toEqual({});
    // the day and the name stay for the others; where it was (a home address, often), the note and the list were the leaver's words
    expect(left.doc.gatherings[0]).toMatchObject({ title: "Supper", date: "2027-05-01" });
    expect(JSON.stringify(left.doc)).not.toMatch(/Mill Lane|Call me|A bowl/);
    for (const k of ["by", "where", "note", "bring"] as const) expect(left.doc.gatherings[0][k], k).toBeUndefined();
  });

  it("holds at most 30 domains, each once, each with a name it chose", () => {
    let doc = newSettlement("settlement0001", { name: "Big" }, ctx());
    for (let i = 0; i < SETTLE_LIMITS.domains; i++) doc = joinDomain(doc, { goesBy: `Family ${i}`, wid: `w${i}`, picture: false, alone: false, onPublicMap: false, areaM2: 100 }, ctx()).doc;
    expect(() => joinDomain(doc, { goesBy: "One more", wid: "w-more", picture: false, alone: false, onPublicMap: false, areaM2: 100 }, ctx())).toThrow("full");
    const small = newSettlement("settlement0002", { name: "Small" }, ctx());
    const one = joinDomain(small, { goesBy: "Hazel", wid: "w1", picture: false, alone: false, onPublicMap: false, areaM2: 1 }, ctx()).doc;
    expect(() => joinDomain(one, { goesBy: "Hazel again", wid: "w1", picture: false, alone: false, onPublicMap: false, areaM2: 1 }, ctx())).toThrow("bad");
    expect(() => joinDomain(small, { goesBy: "​", wid: "w2", picture: false, alone: false, onPublicMap: false, areaM2: 1 }, ctx())).toThrow("bad");
    expect(joinDomain(small, { goesBy: "Hazel " + "x".repeat(100), wid: "w3", picture: false, alone: false, onPublicMap: false, areaM2: 1 }, ctx()).domain.goesBy.length).toBeLessThanOrEqual(SETTLE_LIMITS.goesBy);
  });

  it("someone invited sees only the name, the words and how many have joined; nobody ever sees which design a domain is", () => {
    const { doc, ids } = withDomains("Hazel", "The Oak family");
    const thumbs: Record<string, Thumb> = { [ids[0]]: { w: 10, d: 10, marks: [], lines: [] } };
    const invited = settlementView(doc, INVITED, thumbs);
    expect(invited).toEqual({ id: doc.id, name: "Linden Hollow", words: "Three families by the river.", count: 2, who: { keeper: false, invited: true } });
    for (const who of [KEEPER, dom(ids[0]), INVITED]) expect(JSON.stringify(settlementView(doc, who, thumbs))).not.toContain("private");
    const full = settlementView(doc, dom(ids[0]), thumbs);
    expect(full.domains?.map((d) => d.goesBy)).toEqual(["Hazel", "The Oak family"]);
    expect(Object.keys(full.domains![0]).sort()).toEqual(["alone", "areaM2", "goesBy", "id", "joinedAt", "onPublicMap", "picture", "sentAt"]);
  });

  it("a listed settlement shows its name and map, only the lands that said yes, and no names of the domains", () => {
    const { doc, ids } = withDomains("Hazel", "The Oak family");
    const thumbs: Record<string, Thumb> = Object.fromEntries(ids.map((id) => [id, { w: 10, d: 10, marks: [], lines: [] }]));
    expect(publicSettlement(doc, thumbs)).toBeNull();
    const listed = go(doc, { step: "listed.set", on: true }, KEEPER);
    expect(listed.listing).toBe("on");
    const pub = publicSettlement(listed.doc, thumbs)!;
    expect(pub.name).toBe("Linden Hollow");
    expect(pub.domains).toHaveLength(1);
    expect(pub.count).toBe(2);
    const text = JSON.stringify(pub);
    for (const s of ["Hazel", "Oak", "wid-", ids[0], ids[1], doc.id, "Three families"]) expect(text, s).not.toContain(s);
    // a gathering, with the address its people may write in it, is never on the public page
    const called = go(listed.doc, { step: "gathering.add", kind: "work-party", date: "2027-04-10", where: "12 Mill Lane", note: "Ring at 44 River Road" }, dom(ids[0])).doc;
    expect(called.gatherings[0].where).toBe("12 Mill Lane");
    expect(publicSettlement(called, thumbs)).toEqual(pub);
    // nor does someone holding only the invitation read it
    expect(settlementView(called, INVITED)).not.toHaveProperty("gatherings");
  });

  it("speaks for one person as I, never we", () => {
    expect(comingWords(true)).toBe("I am coming");
    expect(comingWords(false)).toBe("We are coming");
  });
});

/* ---------------- over real HTTP ---------------- */

interface Reply {
  status: number;
  body: any;
  headers: Headers;
}
let ipCounter = 0;

class Browser {
  jar = new Map<string, string>();
  ip = `10.9.0.${++ipCounter}`;
  constructor(private base: string) {}
  async raw(method: string, url: string, opts: { sid?: string | null; ssid?: string | null; json?: unknown; type?: string; body?: BodyInit } = {}): Promise<Reply> {
    const headers: Record<string, string> = { "x-forwarded-for": this.ip };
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
      this.jar.set(pair.slice(0, i), decodeURIComponent(pair.slice(i + 1)));
    }
    const textBody = await res.text();
    let json: any = null;
    try {
      json = JSON.parse(textBody);
    } catch {
      json = textBody;
    }
    return { status: res.status, body: json, headers: res.headers };
  }
  /** a land design: a person named in it, a tree labeled with nothing private */
  async design(name = "Sarah", label = "the pear by the pond") {
    const made = await this.raw("POST", "/api/w", { json: { a: { word: "Goddess", name }, b: { word: "God" }, kind: "land", name: "Hill Farm" } });
    const sid = made.body.sid as string;
    await this.raw("POST", "/api/w/do", { sid, json: { step: "item.add", item: { role: "orchard", label, at: { x: 10, y: 10 }, qty: 1, when: "day", gift: { open: false } } } });
    return { sid, wid: made.body.view.plan.id as string };
  }
}

function setup(settle: SettleOptions = {}) {
  const ctx = {
    server: undefined as unknown as ReturnType<ReturnType<typeof express>["listen"]>,
    base: "",
    store: memoryStore() as WeddingStore,
    handle: undefined as unknown as WeddingHandle,
    clock: Date.parse("2026-11-26T10:00:00.000Z"),
    mails: [] as Mail[],
  };
  beforeAll(async () => {
    const app = express();
    app.set("trust proxy", 1);
    ctx.handle = registerWeddingRoutes(app, {
      store: ctx.store,
      now: () => ctx.clock,
      limits: { create: 1000, steps: 100000, stepsPartner: 100000, stepsAddr: 100000, image: 1000 },
      mailer: async (m) => {
        ctx.mails.push(m);
        return true;
      },
      settle: { limits: { new: 1000, join: 1000, send: 1000, report: 1000, ...(settle.limits ?? {}) }, ...(settle.indexMax ? { indexMax: settle.indexMax } : {}) },
    } as Parameters<typeof registerWeddingRoutes>[1]);
    ctx.server = app.listen(0);
    await new Promise((r) => ctx.server.once("listening", r));
    ctx.base = `http://127.0.0.1:${(ctx.server.address() as import("net").AddressInfo).port}`;
  });
  afterAll(() => ctx.server.close());

  /** one person begins a settlement from a design: the keeper */
  const begin = async (name = "Linden Hollow") => {
    const b = new Browser(ctx.base);
    const own = await b.design("Kai");
    const r = await b.raw("POST", "/api/w/settle/new", { sid: own.sid, json: { name, words: "Families by the river." } });
    expect(r.status).toBe(200);
    return { b, own, ssid: r.body.ssid as string, id: r.body.view.id as string, links: r.body.links as { keeper: string; invite: string } };
  };
  /** a neighbor with a design opens the invitation and joins */
  const neighbor = async (invite: string, goesBy: string, opts: { name?: string; label?: string; picture?: boolean; publicMap?: boolean } = {}) => {
    const b = new Browser(ctx.base);
    const own = await b.design(opts.name ?? "Mira", opts.label);
    const o = await b.raw("POST", "/api/w/settle/open", { json: { key: invite } });
    expect(o.status).toBe(200);
    const id = o.body.id as string;
    const j = await b.raw("POST", `/api/w/settle/${id}/join`, { sid: own.sid, ssid: o.body.ssid, json: { goesBy, ...(opts.picture ? { picture: true } : {}), ...(opts.publicMap ? { publicMap: true } : {}) } });
    return { b, own, ssid: o.body.ssid as string, id, join: j, domainId: j.body?.domainId as string };
  };
  return { ctx, begin, neighbor };
}

describe("a settlement over HTTP: begin, open, join, read", () => {
  const { ctx, begin, neighbor } = setup();

  it("is begun only from a design, by one of its partners, and gives the keeper a cookie and two links", async () => {
    const stranger = new Browser(ctx.base);
    expect((await stranger.raw("POST", "/api/w/settle/new", { json: { name: "Nowhere" } })).status).toBe(403);
    const { b, ssid, id, links } = await begin();
    expect(id).toMatch(/^[A-Za-z0-9_-]{14}$/);
    expect(links.keeper).toMatch(/^[A-Za-z0-9_-]{24}$/);
    expect(links.invite).not.toBe(links.keeper);
    expect(Array.from(b.jar.keys())).toContain(`mpe_w_${ssid}`);
    const v = await b.raw("GET", `/api/w/settle/${id}`, { ssid });
    expect(v.status).toBe(200);
    expect(v.headers.get("cache-control")).toBe("no-store");
    expect(v.body).toMatchObject({ name: "Linden Hollow", who: { keeper: true }, common: { house: true, school: true, grove: true }, domains: [] });
    expect((await b.raw("GET", `/api/w/settle/${id}/links`, { ssid })).body).toEqual(links);
  });

  it("refuses a name with no letters, and cuts a long one", async () => {
    const b = new Browser(ctx.base);
    const own = await b.design();
    expect((await b.raw("POST", "/api/w/settle/new", { sid: own.sid, json: { name: "​​12" } })).status).toBe(400);
    const long = await b.raw("POST", "/api/w/settle/new", { sid: own.sid, json: { name: "A very long name ".repeat(10) } });
    expect(long.body.view.name.length).toBeLessThanOrEqual(SETTLE_LIMITS.name);
  });

  it("a stranger with no link reads nothing, and is told nothing about whether it exists", async () => {
    const { id, links } = await begin();
    const s = new Browser(ctx.base);
    const own = await s.design();
    for (const [m, u, json] of [
      ["GET", `/api/w/settle/${id}`],
      ["GET", `/api/w/settle/${id}/links`],
      ["POST", `/api/w/settle/${id}/do`, { step: "rename", name: "Mine now" }],
      ["POST", `/api/w/settle/${id}/join`, { goesBy: "Sneaky" }],
      ["POST", `/api/w/settle/${id}/close`, { confirm: "close" }],
      ["GET", "/api/w/settle/abcdefghijklmn"],
    ] as const) {
      const r = await s.raw(m, u, { sid: own.sid, ...(json ? { json } : {}) });
      expect(r.status, `${m} ${u}`).toBe(404);
      expect(JSON.stringify(r.body)).not.toContain("Linden");
    }
    // a made-up key opens nothing; a design's own link is not a settlement link
    expect((await s.raw("POST", "/api/w/settle/open", { json: { key: links.invite.replace(/.$/, links.invite.endsWith("A") ? "B" : "A") } })).status).toBe(404);
  });

  it("a design's own cookie is never taken for a settlement's, and the other way round", async () => {
    const { b, own, id, ssid } = await begin();
    // the design's sid as the settlement header: no settlement session
    expect((await b.raw("GET", `/api/w/settle/${id}`, { ssid: own.sid })).status).toBe(404);
    // the settlement's sid as a design header: no design
    expect((await b.raw("GET", "/api/w/me", { sid: ssid })).status).toBe(401);
  });

  it("someone invited sees the name and how many have joined, and joins with a design under a name they type", async () => {
    const { b: keeper, ssid: kss, id, links } = await begin();
    const n1 = await neighbor(links.invite, "The Oak family", { name: "Mira" });
    expect(n1.join.status).toBe(200);
    expect(n1.join.body.view.who.domainId).toBe(n1.domainId);
    expect(n1.join.body.view.domains.map((d: any) => d.goesBy)).toEqual(["The Oak family"]);
    expect(n1.join.body.view.thumbs[n1.domainId].items.length).toBeGreaterThan(0);

    // before joining, an invited browser sees only the name, the words and the count
    const peek = new Browser(ctx.base);
    const o = await peek.raw("POST", "/api/w/settle/open", { json: { key: links.invite } });
    expect(o.body.view).toEqual({ id, name: "Linden Hollow", words: "Families by the river.", count: 1, who: { keeper: false, invited: true } });
    expect((await peek.raw("GET", `/api/w/settle/${id}/domains/${n1.domainId}`, { ssid: o.body.ssid })).status).toBe(404);

    // the copy: the land and its plants, never the names in the design or which design it is
    const copy = await keeper.raw("GET", `/api/w/settle/${id}/domains/${n1.domainId}`, { ssid: kss });
    expect(copy.status).toBe(200);
    expect(copy.body.items.map((i: any) => i.label)).toContain("the pear by the pond");
    const text = JSON.stringify(copy.body);
    for (const s of ["Mira", "Hill Farm", n1.own.wid, "lat", "image"]) expect(text, s).not.toContain(s);
    // the settlement record never leaves the server with the design's id in it
    const seen = await keeper.raw("GET", `/api/w/settle/${id}`, { ssid: kss });
    expect(JSON.stringify(seen.body)).not.toContain(n1.own.wid);
    // the store keeps the link between design and settlement only as a hash
    expect(await ctx.store.get(byDesignKey(n1.own.wid))).toContain(id);

    // joining twice is refused
    expect((await n1.b.raw("POST", `/api/w/settle/${id}/join`, { sid: n1.own.sid, ssid: n1.ssid, json: { goesBy: "Again" } })).status).toBe(409);
    // the design lists the settlement it is in
    const mine = await n1.b.raw("GET", "/api/w/settle/mine", { sid: n1.own.sid });
    expect(mine.body.settlements).toEqual([{ id, name: "Linden Hollow", count: 1 }]);
  });

  it("refuses to join when something private would stand in the copy, and stores nothing", async () => {
    const { id, links } = await begin();
    const n1 = await neighbor(links.invite, "Hazel", { name: "Rosalind", label: "Rosalind's pear" });
    expect(n1.join.status).toBe(422);
    expect(n1.join.body.found).toContain("Rosalind");
    expect((await ctx.store.list(`weddings/settlements/${id}/domains/`)).length).toBe(0);
  });

  it("only a partner joins: a design's guest or elder cannot", async () => {
    const { links, id } = await begin();
    const b = new Browser(ctx.base);
    const own = await b.design();
    const lk = await b.raw("GET", "/api/w/links", { sid: own.sid });
    const elder = new Browser(ctx.base);
    const eo = await elder.raw("POST", "/api/w/open", { json: { key: lk.body.elder } });
    const o = await elder.raw("POST", "/api/w/settle/open", { json: { key: links.invite } });
    expect((await elder.raw("POST", `/api/w/settle/${id}/join`, { sid: eo.body.sid, ssid: o.body.ssid, json: { goesBy: "Elder" } })).status).toBe(403);
  });

  it("sends the latest design when asked, and only then; says when; the picture only when ticked", async () => {
    const { b: keeper, ssid: kss, id, links } = await begin();
    const n1 = await neighbor(links.invite, "Hazel");
    const first = n1.join.body.view.domains[0].sentAt;
    await n1.b.raw("POST", "/api/w/do", { sid: n1.own.sid, json: { step: "item.add", item: { role: "orchard", label: "the quince", at: { x: 20, y: 20 }, qty: 1, when: "day", gift: { open: false } } } });
    const before = await keeper.raw("GET", `/api/w/settle/${id}/domains/${n1.domainId}`, { ssid: kss });
    expect(before.body.items.map((i: any) => i.label)).not.toContain("the quince");
    ctx.clock += 60 * 60 * 1000;
    const png = pngOf(800, 600);
    expect((await n1.b.raw("POST", "/api/w/image?w=800&h=600", { sid: n1.own.sid, type: "image/png", body: png as unknown as BodyInit })).status).toBe(200);
    const sent = await n1.b.raw("POST", `/api/w/settle/${id}/send`, { sid: n1.own.sid, json: {} });
    expect(sent.status).toBe(200);
    expect(sent.body.view.domains[0].sentAt).not.toBe(first);
    expect(sent.body.view.domains[0].picture).toBe(false);
    expect(await ctx.store.getBytes(copyPictureKey(id, n1.domainId))).toBeNull();
    const after = await keeper.raw("GET", `/api/w/settle/${id}/domains/${n1.domainId}`, { ssid: kss });
    expect(after.body.items.map((i: any) => i.label)).toContain("the quince");
    // ticked: the picture is sent, cleaned, and only the settlement's people can see it
    const withPic = await n1.b.raw("POST", `/api/w/settle/${id}/send`, { sid: n1.own.sid, json: { picture: true } });
    expect(withPic.body.view.domains[0].picture).toBe(true);
    expect((await keeper.raw("GET", `/api/w/settle/${id}/domains/${n1.domainId}/picture`, { ssid: kss })).status).toBe(200);
    expect((await new Browser(ctx.base).raw("GET", `/api/w/settle/${id}/domains/${n1.domainId}/picture`)).status).toBe(404);
    // the keeper alone (no design in it) cannot send
    expect((await keeper.raw("POST", `/api/w/settle/${id}/send`, { ssid: kss, json: {} })).status).toBe(403);
  });

  it("a domain renames itself over HTTP, and a private word of its design is refused there as it is on joining", async () => {
    const { b: keeper, ssid: kss, id, links } = await begin();
    // a note is private in a design
    const n1 = await neighbor(links.invite, "Hazel");
    expect(n1.join.status).toBe(200);
    expect((await n1.b.raw("POST", "/api/w/do", { sid: n1.own.sid, json: { step: "note.add", at: { x: 5, y: 5 }, text: "Rosalind sleeps here" } })).status).toBe(200);
    const rename = (goesBy: string) => n1.b.raw("POST", `/api/w/settle/${id}/do`, { sid: n1.own.sid, json: { step: "goesBy.set", goesBy } });
    const no = await rename("Rosalind sleeps here");
    expect(no.status).toBe(422);
    expect(no.body).toEqual({ error: "private", found: ["Rosalind sleeps here"] });
    expect((await keeper.raw("GET", `/api/w/settle/${id}`, { ssid: kss })).body.domains[0].goesBy).toBe("Hazel");
    const yes = await rename("The Hazels");
    expect(yes.status).toBe(200);
    expect(yes.body.view.domains[0].goesBy).toBe("The Hazels");
    // a keeper with no domain has no name to change
    expect((await keeper.raw("POST", `/api/w/settle/${id}/do`, { ssid: kss, json: { step: "goesBy.set", goesBy: "Mine" } })).status).toBe(403);
  });

  it("a host can say where to come in the words of its own design, in Where to meet alone; names and emails stay refused there", async () => {
    const { links, id } = await begin();
    const n1 = await neighbor(links.invite, "Hazel");
    const step = (json: Record<string, unknown>) => n1.b.raw("POST", "/api/w/do", { sid: n1.own.sid, json });
    expect((await step({ step: "place.add", name: "Mill Lane", note: "the green gate" })).status).toBe(200);
    expect((await step({ step: "note.add", at: { x: 5, y: 5 }, text: "Behind the old barn" })).status).toBe(200);
    // a child's name also stands alone in a note: it is still found as a name
    expect((await step({ step: "note.add", at: { x: 6, y: 6 }, text: "Rosalind" })).status).toBe(200);
    expect((await step({ step: "item.add", item: { role: "orchard", label: "a pear", at: { x: 20, y: 20 }, qty: 1, when: "day", gift: { open: false }, childName: "Rosalind" } })).status).toBe(200);
    const call = (words: Record<string, string>) => n1.b.raw("POST", `/api/w/settle/${id}/do`, { sid: n1.own.sid, json: { step: "gathering.add", kind: "work-party", date: "2027-04-10", ...words } });
    const yes = await call({ where: "12 Mill Lane, the green gate, behind the old barn" });
    expect(yes.status).toBe(200);
    expect(yes.body.view.gatherings[0].where).toBe("12 Mill Lane, the green gate, behind the old barn");
    // the same words anywhere else are refused as before
    for (const words of [{ title: "Hedges at Mill Lane" }, { note: "Come in by the green gate" }, { bring: "Boots for behind the old barn" }] as Record<string, string>[]) {
      expect((await call({ ...words, where: "the clearing" })).status, JSON.stringify(words)).toBe(422);
    }
    expect((await call({ where: "Mill Lane, ask for Rosalind" })).body).toEqual({ error: "private", found: ["Rosalind"] });
    // an email or a web address is taken out, as the form says it will be, and the rest goes through
    const emailed = await call({ where: "Mill Lane, or write to me@example.org", note: "More at https://example.org/party" });
    expect(emailed.status).toBe(200);
    expect(JSON.stringify(emailed.body)).not.toContain("example.org");
    expect(emailed.body.view.gatherings.some((g: { where?: string }) => g.where === "Mill Lane, or write to")).toBe(true);
  });

  it("a domain that leaves is gone at once: its copy, its picture, its line in the design's list", async () => {
    const { b: keeper, ssid: kss, id, links } = await begin();
    const n1 = await neighbor(links.invite, "Hazel");
    const n2 = await neighbor(links.invite, "Rowan");
    expect(await ctx.store.get(copyKey(id, n1.domainId))).not.toBeNull();
    const left = await n1.b.raw("POST", `/api/w/settle/${id}/do`, { sid: n1.own.sid, json: { step: "leave" } });
    expect(left.status).toBe(200);
    expect(await ctx.store.get(copyKey(id, n1.domainId))).toBeNull();
    expect(await ctx.store.get(thumbKey(id, n1.domainId))).toBeNull();
    expect(await ctx.store.get(byDesignKey(n1.own.wid))).toBeNull();
    // after leaving, that design reads nothing any more
    expect((await n1.b.raw("GET", `/api/w/settle/${id}`, { sid: n1.own.sid })).status).toBe(404);
    const v = await keeper.raw("GET", `/api/w/settle/${id}`, { ssid: kss });
    expect(v.body.domains.map((d: any) => d.goesBy)).toEqual(["Rowan"]);
    // the keeper removes the other
    const rm = await keeper.raw("POST", `/api/w/settle/${id}/do`, { ssid: kss, json: { step: "domain.remove", id: n2.domainId } });
    expect(rm.body.view.domains).toEqual([]);
    expect(await ctx.store.get(copyKey(id, n2.domainId))).toBeNull();
  });

  it("gatherings over HTTP: a work party for a neighbor, answers from the others, an open day after it", async () => {
    const { id, links } = await begin();
    const a = await neighbor(links.invite, "Hazel");
    const b = await neighbor(links.invite, "The Oak family");
    const c = await neighbor(links.invite, "Rowan");
    const wp = await a.b.raw("POST", `/api/w/settle/${id}/do`, { sid: a.own.sid, json: { step: "gathering.add", kind: "work-party", date: "2027-04-10", forDomain: b.domainId, bring: "Spades and gloves" } });
    expect(wp.status).toBe(200);
    const g = wp.body.id as string;
    expect((await c.b.raw("POST", `/api/w/settle/${id}/do`, { sid: c.own.sid, json: { step: "gathering.answer", id: g, count: 3 } })).status).toBe(200);
    const od = await b.b.raw("POST", `/api/w/settle/${id}/do`, { sid: b.own.sid, json: { step: "gathering.add", kind: "open-day", date: "2027-04-11", after: g } });
    expect(od.status).toBe(200);
    const view = od.body.view;
    expect(view.gatherings).toHaveLength(2);
    expect(view.gatherings[0].coming).toEqual({ [c.domainId]: 3 });
  });

  it("the keepers' tools: rename, a new invitation link that retires the old, and closing it, which takes everything", async () => {
    const { b: keeper, ssid: kss, id, links } = await begin();
    const n1 = await neighbor(links.invite, "Hazel");
    const rn = await keeper.raw("POST", `/api/w/settle/${id}/do`, { ssid: kss, json: { step: "rename", name: "Linden Hollow East", words: "" } });
    expect(rn.body.view.name).toBe("Linden Hollow East");
    expect(rn.body.view.words).toBeUndefined();
    const renew = await keeper.raw("POST", `/api/w/settle/${id}/do`, { ssid: kss, json: { step: "invite.renew" } });
    expect(renew.body.links.invite).not.toBe(links.invite);
    expect((await new Browser(ctx.base).raw("POST", "/api/w/settle/open", { json: { key: links.invite } })).status).toBe(404);
    expect((await new Browser(ctx.base).raw("POST", "/api/w/settle/open", { json: { key: renew.body.links.invite } })).status).toBe(200);
    // the old invitation's open session is retired too
    expect((await n1.b.raw("GET", `/api/w/settle/${id}`, { ssid: n1.ssid })).status).toBe(404);
    // ...though the domain still reads through its own design
    expect((await n1.b.raw("GET", `/api/w/settle/${id}`, { sid: n1.own.sid })).status).toBe(200);
    // a domain cannot close it; a keeper can, and must say so plainly
    expect((await n1.b.raw("POST", `/api/w/settle/${id}/close`, { sid: n1.own.sid, json: { confirm: "close" } })).status).toBe(403);
    expect((await keeper.raw("POST", `/api/w/settle/${id}/close`, { ssid: kss, json: {} })).status).toBe(400);
    expect((await keeper.raw("POST", `/api/w/settle/${id}/close`, { ssid: kss, json: { confirm: "close" } })).status).toBe(200);
    expect(await ctx.store.list(`weddings/settlements/${id}/`)).toEqual([]);
    expect(await ctx.store.get(byDesignKey(n1.own.wid))).toBeNull();
    expect((await keeper.raw("GET", `/api/w/settle/${id}`, { ssid: kss })).status).toBe(404);
    expect((await keeper.raw("POST", "/api/w/settle/open", { json: { key: links.keeper } })).status).toBe(404);
  });

  it("a design that is deleted is taken out of its settlement", async () => {
    const { b: keeper, ssid: kss, id, links } = await begin();
    const n1 = await neighbor(links.invite, "Hazel");
    await ctx.handle.repo.remove(n1.own.wid);
    ctx.clock += 2 * 60 * 60 * 1000;
    const v = await keeper.raw("GET", `/api/w/settle/${id}`, { ssid: kss });
    expect(v.body.domains).toEqual([]);
    expect(await ctx.store.get(copyKey(id, n1.domainId))).toBeNull();
  });

  it("asks for JSON on every change", async () => {
    const { b, id, ssid } = await begin();
    const r = await b.raw("POST", `/api/w/settle/${id}/do`, { ssid, type: "text/plain", body: JSON.stringify({ step: "rename", name: "Plain" }) });
    expect(r.status).toBe(400);
  });
});

describe("a settlement in the shared library", () => {
  const { ctx, begin, neighbor } = setup();

  it("appears only once switched on, with its name and map and no names; is gone when switched off", async () => {
    const { b: keeper, ssid: kss, id, links } = await begin("Rowan Rise");
    const yes = await neighbor(links.invite, "Hazel", { publicMap: true });
    await neighbor(links.invite, "The Oak family");
    const pub = new Browser(ctx.base);
    expect((await pub.raw("GET", "/api/space/settlements")).body.settlements).toEqual([]);
    const on = await keeper.raw("POST", `/api/w/settle/${id}/do`, { ssid: kss, json: { step: "listed.set", on: true } });
    const pid = on.body.view.listed.pid as string;
    expect(pid).toMatch(/^[A-Za-z0-9_-]{12}$/);
    // the page's head asks the store: a listed settlement is there, and an id nobody listed is not
    expect(await ctx.handle.shared.settlement(pid)).toBe(true);
    expect(await ctx.handle.shared.settlement("NobodyListed1".slice(0, 12))).toBe(false);
    const list = await pub.raw("GET", "/api/space/settlements");
    expect(list.headers.getSetCookie()).toEqual([]);
    expect(list.body.settlements.map((s: any) => s.name)).toEqual(["Rowan Rise"]);
    const one = await pub.raw("GET", `/api/space/settlements/${pid}`);
    expect(one.status).toBe(200);
    expect(one.body.domains).toHaveLength(1);
    expect(one.body.count).toBe(2);
    const text = JSON.stringify(one.body) + JSON.stringify(list.body);
    for (const s of ["Hazel", "Oak", id, yes.own.wid, "Families by the river"]) expect(text, s).not.toContain(s);
    // the index never serves the private id
    expect(await ctx.store.get(SETTLE_INDEX_KEY)).toContain(id);
    const off = await keeper.raw("POST", `/api/w/settle/${id}/do`, { ssid: kss, json: { step: "listed.set", on: false } });
    expect(off.body.view.listed).toBeNull();
    expect((await pub.raw("GET", "/api/space/settlements")).body.settlements).toEqual([]);
    expect((await pub.raw("GET", `/api/space/settlements/${pid}`)).status).toBe(404);
    expect(await ctx.handle.shared.settlement(pid)).toBe(false);
  });

  it("a domain chooses whether its land is drawn on the public map", async () => {
    const { b: keeper, ssid: kss, id, links } = await begin("Ash Meadow");
    const n1 = await neighbor(links.invite, "Hazel");
    const on = await keeper.raw("POST", `/api/w/settle/${id}/do`, { ssid: kss, json: { step: "listed.set", on: true } });
    const pid = on.body.view.listed.pid;
    expect((await new Browser(ctx.base).raw("GET", `/api/space/settlements/${pid}`)).body.domains).toHaveLength(0);
    await n1.b.raw("POST", `/api/w/settle/${id}/do`, { sid: n1.own.sid, json: { step: "publicMap.set", on: true } });
    expect((await new Browser(ctx.base).raw("GET", `/api/space/settlements/${pid}`)).body.domains).toHaveLength(1);
  });

  it("a report tells Rye with a signed link; the link's page changes nothing until its button is pressed, which takes the listing down", async () => {
    const { b: keeper, ssid: kss, id } = await begin("Elm Bend");
    const on = await keeper.raw("POST", `/api/w/settle/${id}/do`, { ssid: kss, json: { step: "listed.set", on: true } });
    const pid = on.body.view.listed.pid as string;
    const rep = await new Browser(ctx.base).raw("POST", `/api/space/settlements/${pid}/report`, { json: { reason: "Not a real place, see https://spam.example" } });
    expect(rep.status).toBe(200);
    await ctx.handle.settled();
    const mail = ctx.mails.at(-1)!;
    expect(mail.subject).toBe("A listed settlement was reported");
    expect(mail.text).not.toContain("https://spam.example");
    const t = decodeURIComponent(mail.text.match(/takedown\?t=([^\s]+)/)![1]);
    expect(await readSettleTakedown(t)).toEqual({ pid });
    const look = await new Browser(ctx.base).raw("GET", `/api/space/settlements/takedown?t=${encodeURIComponent(t)}`);
    expect(look.status).toBe(200);
    expect((await new Browser(ctx.base).raw("GET", `/api/space/settlements/${pid}`)).status).toBe(200);
    const down = await new Browser(ctx.base).raw("POST", `/api/space/settlements/takedown?t=${encodeURIComponent(t)}`);
    expect(down.status).toBe(200);
    expect((await new Browser(ctx.base).raw("GET", `/api/space/settlements/${pid}`)).status).toBe(404);
    const v = await keeper.raw("GET", `/api/w/settle/${id}`, { ssid: kss });
    expect(v.body.listed).toBeNull();
    expect(v.body.takenDown).toBe(true);
    // a forged or expired link does nothing
    expect((await new Browser(ctx.base).raw("POST", "/api/space/settlements/takedown?t=nope")).status).toBe(404);
    expect(await readSettleTakedown(await signSettleTakedown(pid, Math.floor(Date.now() / 1000) - 10))).toBeNull();
  });
});

describe("the limits", () => {
  const { ctx } = setup({ limits: { new: 2, report: 1 } });

  it("begins only so many settlements from one address in an hour", async () => {
    const b = new Browser(ctx.base);
    const own = await b.design();
    const codes: number[] = [];
    for (let i = 0; i < 3; i++) codes.push((await b.raw("POST", "/api/w/settle/new", { sid: own.sid, json: { name: `Place ${i} here` } })).status);
    expect(codes).toEqual([200, 200, 429]);
  });

  it("keeps the record's own text short on the server too", async () => {
    const b = new Browser(ctx.base);
    const own = await b.design();
    b.ip = "10.9.9.9";
    const r = await b.raw("POST", "/api/w/settle/new", { sid: own.sid, json: { name: "Fine", words: "w".repeat(SETTLE_LIMITS.words * 5) } });
    expect(r.status).toBe(400);
    const doc = await ctx.store.list("weddings/settlements/");
    expect(doc.every((k) => !k.includes("undefined"))).toBe(true);
    void settleDocKey;
  });
});

/** keep the type import honest */
export type { DomainRec };
