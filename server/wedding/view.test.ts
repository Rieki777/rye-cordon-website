/*
 * What each role may see (shared/wedding/view.ts). A wedding is seeded with
 * secrets of every kind, and the elder, household and guest views are
 * searched for any trace of them.
 */

import { describe, expect, it, vi } from "vitest";

vi.mock("../../shared/wedding/land", () => ({ spotNumbers: () => ({}), defaultLand: () => ({ widthM: 100, depthM: 100, gate: { x: 50, y: 100 } }) }));

import { viewFor } from "../../shared/wedding/view";
import { ELDER, GUEST, GUEST2, hh, PA, PB, seededWedding } from "./testkit";

const { docs, ids } = seededWedding();
const text = (v: unknown) => JSON.stringify(v);

describe("the couple's view", () => {
  it("shows the whole plan, every household and every live claim in full", () => {
    const v = viewFor(docs, PA);
    expect(v.role).toBe("partner");
    expect(v.plan.notes).toHaveLength(1);
    expect(v.plan.elders.suggestions).toHaveLength(1);
    expect(v.circle.households).toHaveLength(2);
    expect(v.circle.rhymes).toHaveLength(2);
    expect(v.circle.offers).toHaveLength(2);
    const a = v.circle.claims.find((c) => c.id === ids.claimA)!;
    expect(a).toMatchObject({ name: "Rosa Lindqvist", householdId: ids.hhA, note: "I will bring it in a pot", email: "rosa@guest.example", mine: false });
    expect(v.circle.claims.find((c) => c.id === ids.pending)).toMatchObject({ pending: true, email: "pat@guest.example" });
    expect(v.circle.claims.some((c) => c.id === ids.released)).toBe(false);
    expect(v.v).toEqual({ plan: docs.plan.v, circle: docs.circle.v, day: docs.day.v, after: docs.after.v, couple: docs.priv.v });
  });

  it("marks a couple-entered claim as theirs", () => {
    const d = structuredClone(docs);
    d.circle.claims.push({ id: "cc1", itemId: ids.apple, guestId: "couple", name: "Grandpa", qty: 1, createdAt: "t", byCouple: true });
    const c = viewFor(d, PA).circle.claims.find((x) => x.id === "cc1")!;
    expect(c).toMatchObject({ mine: true, byCouple: true });
  });

  it("gives each partner only their own email, and both reflections only once both shared", () => {
    const a = viewFor(docs, PA);
    expect(a.couple!.email).toBe("john@example.com");
    expect(viewFor(docs, PB).couple!.email).toBe("sarah@example.com");
    expect(a.couple!.shared).toEqual({ a: true, b: true });
    expect(a.couple!.reflections!.b.answers["1"]).toBe("my private answer B");
    expect(a.couple!.addons).toEqual({ "forty-days": true });
    expect(a.couple!.hasGuestLink).toBe(false);

    const one = structuredClone(docs);
    delete one.priv.reflections.b;
    const v = viewFor(one, PA);
    expect(v.couple!.shared).toEqual({ a: true, b: false });
    expect(v.couple!.reflections).toBeUndefined();
    expect(text(v)).not.toContain("my private answer B");
  });

  it("reports a pending deletion and an open guest link", () => {
    const d = structuredClone(docs);
    d.priv.deleteAsk = { by: "b", at: "2026-11-25T10:00:00.000Z" };
    d.priv.gens.guest = 2;
    const v = viewFor(d, PA);
    expect(v.couple!.deleteAsk).toEqual({ by: "b", at: "2026-11-25T10:00:00.000Z" });
    expect(v.couple!.hasGuestLink).toBe(true);
  });

  it("never returns priv itself", () => {
    const v = viewFor(docs, PA) as unknown as Record<string, unknown>;
    expect("priv" in v).toBe(false);
    expect("gens" in (v.couple as object)).toBe(false);
  });
});

describe("elders, households and guests", () => {
  const views = {
    elder: viewFor(docs, ELDER),
    householdA: viewFor(docs, hh(ids.hhA, "gA")),
    householdB: viewFor(docs, hh(ids.hhB, "gB")),
    guest: viewFor(docs, GUEST),
    guest2: viewFor(docs, GUEST2),
  };

  for (const [name, v] of Object.entries(views)) {
    it(`${name}: no email, no couple, no notes, no reflections, no add-ons`, () => {
      const s = text(v);
      expect(s).not.toContain("@");
      expect(v.couple).toBeUndefined();
      expect(v.plan.notes).toEqual([]);
      expect(s).not.toContain("private couple note");
      expect(s).not.toContain("my private answer");
      expect(s).not.toContain("forty-days");
      if (name !== "householdB") expect(s).not.toContain("secret note B");
    });
  }

  it("elder: the plan with suggestions, an empty circle, a bare day, no journal", () => {
    const v = views.elder;
    expect(v.plan.elders.suggestions).toHaveLength(1);
    expect(v.plan.items.length).toBe(docs.plan.items.length);
    expect(v.circle).toEqual({ households: [], claims: [], offers: [], rhymes: [], songs: [], gatherings: [] });
    expect(v.after.journal).toEqual([]);
    expect(v.day).toEqual({ v: docs.day.v, order: [], phase: "before", at: 0, arrived: [], planted: [], eve: {} });
    expect(text(v)).not.toContain("Larsens");
    expect(text(v)).not.toContain("Rosa");
  });

  it("elder keeps the date, time and place of the day", () => {
    const d = structuredClone(docs);
    d.day.date = "2027-05-01";
    d.day.time = "10:30";
    d.day.placeName = "The field";
    d.day.planted = ["x"];
    d.day.eve = { water: true };
    const v = viewFor(d, ELDER);
    expect(v.day).toMatchObject({ date: "2027-05-01", time: "10:30", placeName: "The field", planted: [], eve: {} });
  });

  it("household and guest: no suggestions, and the praise of other households never shows", () => {
    for (const v of [views.householdA, views.householdB, views.guest, views.guest2]) {
      expect(v.plan.elders.suggestions).toEqual([]);
      expect(text(v)).not.toContain("an elder idea");
    }
    expect(text(views.householdA)).toContain("They share their harvest with everyone.");
    expect(text(views.householdA)).not.toContain("Their door is always open");
    expect(text(views.householdA)).not.toContain("Okafors");
    expect(text(views.householdB)).toContain("Their door is always open");
    expect(text(views.householdB)).not.toContain("harvest");
    expect(text(views.guest)).not.toContain("harvest");
    expect(text(views.guest)).not.toContain("Their door");
    expect(views.guest.circle.households).toEqual([]);
    expect(views.householdA.circle.households.map((h) => h.id)).toEqual([ids.hhA]);
  });

  it("shows live claims only; others' as first names, their own in full with their note", () => {
    const v = views.householdA;
    const mine = v.circle.claims.find((c) => c.id === ids.claimA)!;
    expect(mine).toMatchObject({ mine: true, name: "Rosa Lindqvist", note: "I will bring it in a pot" });
    const theirs = v.circle.claims.find((c) => c.id === ids.claimB)!;
    expect(theirs).toEqual({ id: ids.claimB, itemId: ids.pear, qty: 1, mine: false, name: "Tunde", createdAt: theirs.createdAt });
    expect(v.circle.claims.some((c) => c.id === ids.released)).toBe(false);
    expect(text(v)).not.toContain("Gone Gary");
    expect(text(v)).not.toContain(ids.hhB);
    expect(text(v)).not.toContain("Okafor");
  });

  it("hides another person's pending claim but shows the bringer their own", () => {
    expect(views.householdA.circle.claims.some((c) => c.id === ids.pending)).toBe(false);
    expect(text(views.householdA)).not.toContain("Pending Pat");
    const mine = viewFor(docs, { role: "guest", guestId: "gguest2" }).circle.claims.find((c) => c.id === ids.pending)!;
    expect(mine).toMatchObject({ mine: true, pending: true, name: "Pending Pat", note: "pending note" });
  });

  it("drops names when the couple turn them off", () => {
    const d = structuredClone(docs);
    d.plan.settings.showNames = false;
    const v = viewFor(d, hh(ids.hhA, "gA"));
    expect(v.circle.claims.find((c) => c.id === ids.claimB)!.name).toBeUndefined();
    expect(v.circle.claims.find((c) => c.id === ids.claimA)!.name).toBe("Rosa Lindqvist");
    expect(text(v)).not.toContain("Tunde");
  });

  it("a household's own claim made on another phone is still its own", () => {
    const v = viewFor(docs, hh(ids.hhA, "a-new-phone"));
    expect(v.circle.claims.find((c) => c.id === ids.claimA)!.mine).toBe(true);
    expect(v.circle.offers.map((o) => o.name)).toEqual(["Rosa Lindqvist"]);
  });

  it("gives offers only to their own maker, rhymes unless hidden, songs and gatherings to all", () => {
    expect(views.guest.circle.offers).toEqual([]);
    expect(views.householdA.circle.offers).toHaveLength(1);
    expect(views.householdA.circle.offers[0].text).toBe("I can bring a cake");
    expect(text(views.householdA)).not.toContain("offer from B");
    for (const v of [views.householdA, views.guest]) {
      expect(v.circle.rhymes.map((r) => r.text)).toEqual(["Roses are red"]);
      expect(text(v)).not.toContain("hidden one");
    }
    const d = structuredClone(docs);
    d.circle.songs.push({ id: "s1", title: "Our song", url: "https://m.example/a" });
    d.circle.gatherings.push({ id: "g1", date: "2027-05-01", title: "Dig day" });
    for (const actor of [GUEST, hh(ids.hhB)]) {
      const v = viewFor(d, actor);
      expect(v.circle.songs).toHaveLength(1);
      expect(v.circle.gatherings).toHaveLength(1);
    }
  });

  it("does not hand one guest another's id in rhymes or the journal", () => {
    const v = views.guest;
    expect(v.circle.rhymes.every((r) => r.guestId === "")).toBe(true);
    expect(text(v)).not.toContain("\"gA\"");
    const mine = viewFor(docs, hh(ids.hhA, "gA"));
    expect(mine.circle.rhymes[0].guestId).toBe("gA");
  });

  it("shows the day without the eve checklist, and after in full", () => {
    const d = structuredClone(docs);
    d.day.eve = { water: true };
    d.day.planted = [ids.pear];
    const v = viewFor(d, GUEST);
    expect(v.day.eve).toEqual({});
    expect(v.day.planted).toEqual([ids.pear]);
    expect(v.after.journal).toHaveLength(1);
    expect(v.after.journal[0].text).toBe("First leaves today");
  });
});
