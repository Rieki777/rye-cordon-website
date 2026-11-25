/*
 * The sample wedding: it must be complete, fixed, free of emails, pass every
 * schema and limit, and work with every rule in land.ts.
 */

import { describe, expect, it } from "vitest";
import { demoDocs } from "../../shared/wedding/demo";
import { landNotes, leftToClaim, plantCounts, rowShares, speechLines, speechMinutes, spotNumbers, walkOrder, walkTo } from "../../shared/wedding/land";
import { itemIn, stepSchema } from "../../shared/wedding/steps";
import { LIMITS } from "../../shared/wedding/types";

const BANNED = ["delve", "tapestry", "foster", "leverage", "vibrant", "crucial", "groundbreaking", "transformative", "testament to", "beacon", "unleash", "seamless", "robust", "comprehensive", "cutting-edge", "empower", "utilize", "embark", "join us on", "be part of something", "together we can", "what if", "bride", "groom", "husband", "wife"];

/** every string in a value, deep */
function strings(v: unknown, out: string[] = []): string[] {
  if (typeof v === "string") out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => strings(x, out));
  else if (v && typeof v === "object") Object.values(v).forEach((x) => strings(x, out));
  return out;
}

describe("demoDocs", () => {
  const d = demoDocs();

  it("is a fresh, fixed copy every call", () => {
    const a = demoDocs();
    const b = demoDocs();
    expect(a).toEqual(b);
    a.plan.items[0].label = "changed";
    a.circle.claims.length = 0;
    expect(demoDocs().plan.items[0].label).not.toBe("changed");
    expect(demoDocs().circle.claims.length).toBeGreaterThan(20);
    expect(JSON.stringify(demoDocs())).toBe(JSON.stringify(b));
  });

  it("is Sarah, Goddess, and John, God, both joined, on a temperate hectare", () => {
    expect(d.plan.couple.seats.a).toEqual({ word: "Goddess", name: "Sarah", joined: true });
    expect(d.plan.couple.seats.b).toEqual({ word: "God", name: "John", joined: true });
    expect(d.plan.land).toMatchObject({ widthM: 100, depthM: 100, hemisphere: "N", climate: "temperate", zone: 6, slopeFaces: "S", waterRunsTo: "SE", windFrom: "W" });
  });

  it("logs two places, one chosen with what they felt", () => {
    const places = d.plan.land.places;
    expect(places.map((p) => p.name)).toEqual(["The south meadow, Hollis farm", "Grandma Rosa's back field"]);
    expect(places[0].chosen).toBe(true);
    expect(places[0].felt).toBe("We both stopped at the same moment.");
    expect(places[1].chosen).toBeFalsy();
  });

  it("holds the books' layout, a child's tree and companion gifts for two fruit trees and the child tree", () => {
    const roles = new Set(d.plan.items.map((i) => i.role));
    for (const r of ["house", "garden", "pond", "mound", "family-tree", "fence-tree", "great-tree", "orchard", "hives", "child-tree", "companion", "material"]) expect(roles.has(r as never), r).toBe(true);
    const owners = new Set(d.plan.items.filter((i) => i.companionOf).map((i) => i.companionOf));
    expect(owners.size).toBe(3);
    const child = d.plan.items.find((i) => i.role === "child-tree")!;
    expect(owners.has(child.id)).toBe(true);
    expect(d.plan.items.filter((i) => owners.has(i.id) && i.role === "orchard")).toHaveLength(2);
    expect(plantCounts(d.plan).day).toBeLessThanOrEqual(350);
  });

  it("has a talking-it-over note on the pond with two replies, and two elder suggestions", () => {
    expect(d.plan.notes).toHaveLength(1);
    expect(d.plan.notes[0].itemId).toBe(d.plan.items.find((i) => i.role === "pond")!.id);
    expect(d.plan.notes[0].replies).toHaveLength(2);
    expect(d.plan.notes[0].replies.map((r) => r.by)).toEqual(["b", "a"]);
    expect(d.plan.elders.suggestions).toHaveLength(2);
    const ivo = d.plan.elders.suggestions.find((s) => s.name === "Grandpa Ivo")!;
    expect(ivo.itemId).toBe(d.plan.items.find((i) => i.role === "garden")!.id);
    expect(ivo.text).toContain("garden");
    expect(ivo.text).toContain("sun");
  });

  it("has about 14 households with warm, specific praise and a wish on a few", () => {
    const hs = d.circle.households;
    expect(hs.length).toBeGreaterThanOrEqual(12);
    expect(hs.length).toBeLessThanOrEqual(16);
    expect(hs.find((h) => h.name === "The Lindqvist family")?.praise).toContain("apple tree");
    expect(hs.find((h) => h.name === "The Okafor family")?.praise).toContain("bees");
    expect(hs.find((h) => h.name === "Grandma Rosa")).toBeDefined();
    const wishes = hs.filter((h) => h.wishItemId);
    expect(wishes.length).toBeGreaterThanOrEqual(3);
    expect(wishes.length).toBeLessThan(hs.length);
    for (const h of wishes) expect(d.plan.items.some((i) => i.id === h.wishItemId), h.name).toBe(true);
    for (const h of hs) expect(h.praise.length).toBeGreaterThan(30);
  });

  it("has about 25 claims, with row shares, one pending talk-first claim and one offer", () => {
    const claims = d.circle.claims;
    expect(claims.length).toBeGreaterThanOrEqual(22);
    expect(claims.length).toBeLessThanOrEqual(30);
    const items = new Map(d.plan.items.map((i) => [i.id, i]));
    const hhs = new Set(d.circle.households.map((h) => h.id));
    for (const c of claims) {
      expect(items.has(c.itemId), c.id).toBe(true);
      expect(hhs.has(c.householdId!), c.id).toBe(true);
      expect(c.qty).toBeGreaterThan(0);
    }
    // nobody brings more than the item holds
    for (const [id, item] of items) {
      expect(leftToClaim(item, claims), item.label).toBeGreaterThanOrEqual(0);
      const total = claims.filter((c) => c.itemId === id).reduce((n, c) => n + c.qty, 0);
      expect(total, item.label).toBeLessThanOrEqual(item.qty);
    }
    const rows = d.plan.items.filter((i) => i.row);
    const shared = rows.filter((r) => rowShares(r, claims).length >= 2);
    expect(shared.length).toBeGreaterThanOrEqual(1);
    const pending = claims.filter((c) => c.pending);
    expect(pending).toHaveLength(1);
    expect(items.get(pending[0].itemId)!.gift.talkFirst).toBe(true);
    expect(d.circle.offers).toHaveLength(1);
    expect(d.circle.offers[0].text).toContain("walnut seedling from my father's tree");
  });

  it("has two short rhymes of four lines, three songs with no links, and a few gatherings", () => {
    expect(d.circle.rhymes).toHaveLength(2);
    for (const r of d.circle.rhymes) {
      expect(r.text.split("\n")).toHaveLength(4);
      expect(r.text.length).toBeLessThanOrEqual(LIMITS.rhyme);
    }
    expect(d.circle.songs).toHaveLength(3);
    for (const s of d.circle.songs) expect(s.url).toBeUndefined();
    expect(d.circle.gatherings.length).toBeGreaterThanOrEqual(3);
    expect(d.circle.gatherings.map((g) => g.title)).toEqual(expect.arrayContaining(["Pond digging day", "The eve", "The wedding"]));
  });

  it("sets the day: 2027-03-13 at 06:10 on the south meadow, before the speech", () => {
    expect(d.day).toMatchObject({ date: "2027-03-13", time: "06:10", placeName: "The south meadow, Hollis farm", phase: "before", at: 0, order: [], arrived: [], planted: [] });
    expect(d.after.journal.length).toBeGreaterThanOrEqual(2);
  });

  it("keeps private things private: no emails, no reflections, every link at generation 1", () => {
    expect(d.priv.emails).toEqual({});
    expect(d.priv.guestEmails).toEqual({});
    expect(d.priv.reflections).toEqual({});
    expect(d.priv.gens).toMatchObject({ a: 1, b: 1, invite: 1, elder: 1, guest: 1 });
    expect(Object.keys(d.priv.gens.households).sort()).toEqual(d.circle.households.map((h) => h.id).sort());
    for (const g of Object.values(d.priv.gens.households)) expect(g).toBe(1);
    expect(JSON.stringify(d)).not.toContain("@");
  });

  it("has unique ids, valid ids and every reference pointing somewhere", () => {
    const idOk = /^[A-Za-z0-9_-]{4,24}$/;
    const groups: Record<string, string[]> = {
      items: d.plan.items.map((i) => i.id),
      households: d.circle.households.map((h) => h.id),
      claims: d.circle.claims.map((c) => c.id),
      notes: d.plan.notes.map((n) => n.id),
      suggestions: d.plan.elders.suggestions.map((s) => s.id),
      places: d.plan.land.places.map((p) => p.id),
      rhymes: d.circle.rhymes.map((r) => r.id),
      songs: d.circle.songs.map((s) => s.id),
      gatherings: d.circle.gatherings.map((g) => g.id),
      journal: d.after.journal.map((j) => j.id),
      offers: d.circle.offers.map((o) => o.id),
    };
    for (const [name, ids] of Object.entries(groups)) {
      expect(new Set(ids).size, name).toBe(ids.length);
      for (const id of ids) expect(id, `${name} ${id}`).toMatch(idOk);
    }
    const items = new Set(groups.items);
    for (const i of d.plan.items) {
      if (i.partnerOf) expect(items.has(i.partnerOf), i.label).toBe(true);
      if (i.companionOf) expect(items.has(i.companionOf), i.label).toBe(true);
    }
    for (const n of d.plan.notes) if (n.itemId) expect(items.has(n.itemId)).toBe(true);
    for (const s of d.plan.elders.suggestions) if (s.itemId) expect(items.has(s.itemId)).toBe(true);
    for (const j of d.after.journal) if (j.itemId) expect(items.has(j.itemId)).toBe(true);
  });

  it("passes every schema: items, and the steps that would make each part", () => {
    for (const i of d.plan.items) {
      const r = itemIn.safeParse(i);
      expect(r.success, `${i.label}: ${r.success ? "" : r.error.issues[0]?.message}`).toBe(true);
    }
    const steps = [
      ...d.plan.land.places.map((p) => ({ step: "place.add", name: p.name, note: p.note, felt: p.felt })),
      ...d.circle.households.map((h) => ({ step: "household.add", name: h.name, praise: h.praise, wishItemId: h.wishItemId })),
      ...d.circle.claims.map((c) => ({ step: "claim.add", itemId: c.itemId, qty: c.qty, name: c.name, note: c.note, forHouseholdId: c.householdId })),
      ...d.circle.offers.map((o) => ({ step: "offer.add", name: o.name, text: o.text })),
      ...d.circle.rhymes.map((r) => ({ step: "rhyme.add", name: r.name, text: r.text })),
      ...d.circle.songs.map((s) => ({ step: "song.add", title: s.title })),
      ...d.circle.gatherings.map((g) => ({ step: "gathering.add", date: g.date, time: g.time, title: g.title, where: g.where, note: g.note })),
      ...d.plan.notes.map((n) => ({ step: "note.add", at: n.at, text: n.text, itemId: n.itemId })),
      ...d.plan.elders.suggestions.map((s) => ({ step: "suggestion.add", at: s.at, text: s.text, name: s.name, itemId: s.itemId })),
      ...d.after.journal.map((j) => ({ step: "journal.add", text: j.text, name: j.name, itemId: j.itemId })),
      { step: "day.set", date: d.day.date, time: d.day.time, placeName: d.day.placeName, order: d.day.order },
      { step: "settings.set", ...d.plan.settings },
      { step: "land.set", mode: d.plan.land.mode, widthM: d.plan.land.widthM, depthM: d.plan.land.depthM, hemisphere: d.plan.land.hemisphere, climate: d.plan.land.climate, zone: d.plan.land.zone, upIs: d.plan.land.upIs, slopeFaces: d.plan.land.slopeFaces, waterRunsTo: d.plan.land.waterRunsTo, windFrom: d.plan.land.windFrom, gate: d.plan.land.gate },
    ];
    for (const s of steps) {
      const r = stepSchema.safeParse(s);
      expect(r.success, `${s.step}: ${r.success ? "" : JSON.stringify(r.error.issues[0])}`).toBe(true);
    }
  });

  it("stays within every limit", () => {
    expect(d.plan.items.length).toBeLessThanOrEqual(LIMITS.items);
    expect(d.circle.households.length).toBeLessThanOrEqual(LIMITS.households);
    expect(d.circle.claims.length).toBeLessThanOrEqual(LIMITS.claims);
    for (const h of d.circle.households) expect(h.praise.length).toBeLessThanOrEqual(LIMITS.praise);
    for (const i of d.plan.items) expect(i.label.length).toBeLessThanOrEqual(LIMITS.label);
    expect(d.plan.couple.howWeMet!.length).toBeLessThanOrEqual(LIMITS.story);
  });

  it("has everything on the land", () => {
    const { widthM: W, depthM: D } = d.plan.land;
    for (const i of d.plan.items) {
      for (const p of [i.at, i.row]) if (p) {
        expect(p.x, i.label).toBeGreaterThanOrEqual(0);
        expect(p.x, i.label).toBeLessThanOrEqual(W);
        expect(p.y, i.label).toBeGreaterThanOrEqual(0);
        expect(p.y, i.label).toBeLessThanOrEqual(D);
      }
    }
    const gate = d.plan.land.gate;
    expect(Math.min(gate.x, W - gate.x, gate.y, D - gate.y)).toBeLessThan(1);
  });

  it("runs the rules without throwing, and the speech reads well", () => {
    const lines = speechLines(d.plan, d.day, d.circle.claims);
    expect(lines.length).toBe(walkOrder(d.plan).length);
    expect(lines.length).toBeGreaterThan(30);
    expect(lines.some((l) => l.bringers.length > 0)).toBe(true);
    expect(lines.some((l) => l.bringers.length === 0)).toBe(true);
    const spots = spotNumbers(d.plan, d.day);
    expect(Object.keys(spots)).toHaveLength(lines.length);
    expect(lines.map((l) => l.spot)).toEqual(lines.map((_, k) => k + 1));
    expect(speechMinutes(lines)).toBeGreaterThan(5);
    expect(speechMinutes(lines)).toBeLessThan(30);
    // the pending goat claim is not read out as someone bringing it
    const goats = lines.find((l) => d.plan.items.find((i) => i.id === l.itemId)?.role === "goats")!;
    expect(goats.bringers).toEqual([]);
    for (const i of d.plan.items) expect(walkTo(i, d.plan).length).toBeGreaterThan(10);
    const notes = landNotes(d.plan);
    expect(notes.length).toBeGreaterThan(0);
    expect(notes.length).toBeLessThanOrEqual(8);
    // the demo is a good example: nothing in it is a warning about itself
    expect(notes.filter((n) => n.tone === "care")).toEqual([]);
  });

  it("follows the copy rules in every string", () => {
    const all = strings(d);
    const text = all.join("\n").toLowerCase();
    expect(text).not.toMatch(/[–—]/);
    for (const w of BANNED) expect(text, w).not.toContain(w);
    for (const s of all) expect(s, s).not.toContain("!");
    for (const s of all) expect(s, s).not.toMatch(/https?:|www\./);
    // American spelling, and no money
    expect(text).not.toMatch(/\b(colour|neighbour|favour|honour|metre|grey)\b/);
    expect(text).not.toMatch(/[$£€]|\bprice\b|\bpay\b/);
  });
});
