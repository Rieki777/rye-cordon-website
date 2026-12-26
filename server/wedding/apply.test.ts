/*
 * The rules of change (shared/wedding/apply.ts): every family of steps, every
 * way a step can be refused, and that the input is never touched.
 */

import { describe, expect, it, vi } from "vitest";

// lane B writes the real one; here only its shape matters
vi.mock("../../shared/wedding/land", async (original) => ({
  // the rest of it (lane 2: fitToLine, which a change to the land's line runs) is the real one
  ...(await original<typeof import("../../shared/wedding/land")>()),
  // these tests reason about a plain square hectare
  defaultLand: () => ({ widthM: 100, depthM: 100, gate: { x: 50, y: 100 } }),
  spotNumbers: (plan: { items: { id: string; when: string }[] }) =>
    Object.fromEntries(plan.items.filter((i) => i.when === "day").map((i, n) => [i.id, n + 1])),
}));

import { joinSeatB, newDocs } from "../../shared/wedding/apply";
import { StepError } from "../../shared/wedding/steps";
import { LIMITS } from "../../shared/wedding/types";
import { viewFor } from "../../shared/wedding/view";
import { ELDER, freshWedding, GUEST, GUEST2, hh, itemIn, makeCtx, PA, PB, run, seededWedding } from "./testkit";

const code = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    if (e instanceof StepError) return e.code;
    throw e;
  }
  return "no error";
};

describe("newDocs and joinSeatB", () => {
  it("makes a fresh wedding as the plan says", () => {
    const d = newDocs("w1", { a: { word: "God", name: "John" }, b: { word: "Goddess" }, ownWords: "My words", email: "J@x.co" }, makeCtx());
    expect(d.plan.couple.seats.a).toEqual({ word: "God", name: "John", joined: true, ownWords: "My words" });
    expect(d.plan.couple.seats.b).toEqual({ word: "Goddess", joined: false });
    expect(d.plan.land).toEqual({ mode: "have", widthM: 100, depthM: 100, hemisphere: "N", climate: "temperate", upIs: "N", gate: { x: 50, y: 100 }, places: [] });
    // in the books one of the two tells the land, and the other sets the crown
    expect(d.plan.settings).toEqual({ showNames: true, speakers: ["a"], crowning: "b", familyDay: "08-29", holidays: false });
    expect(d.day.phase).toBe("before");
    expect(d.day.at).toBe(0);
    expect(d.priv.gens).toEqual({ a: 1, b: 1, invite: 1, elder: 1, guest: 0, households: {} });
    expect(d.priv.emails.a).toBe("J@x.co");
    expect(d.priv.emails.b).toBeUndefined();
  });

  it("seats b without touching the input", () => {
    const d = freshWedding();
    const before = JSON.stringify(d);
    const j = joinSeatB(d, makeCtx());
    expect(j.plan.couple.seats.b.joined).toBe(true);
    expect(j.plan.v).toBe(d.plan.v + 1);
    expect(JSON.stringify(d)).toBe(before);
  });
});

describe("roles", () => {
  it("refuses a step the role may not take", () => {
    const { docs } = seededWedding();
    expect(code(() => run(docs, { step: "land.set", widthM: 50 }, GUEST))).toBe("not-allowed");
    expect(code(() => run(docs, { step: "item.add", item: itemIn() }, ELDER))).toBe("not-allowed");
    expect(code(() => run(docs, { step: "suggestion.add", at: { x: 1, y: 1 }, text: "x", name: "y" }, PA))).toBe("not-allowed");
    expect(code(() => run(docs, { step: "claim.add", itemId: "nope", qty: 1, name: "z" }, ELDER))).toBe("not-allowed");
    expect(code(() => run(docs, { step: "claim.mine", id: "x", name: "z" }, PA))).toBe("not-allowed");
  });
});

describe("immutability and versions", () => {
  it("never mutates its input and bumps only what it touched", () => {
    const { docs, ids } = seededWedding();
    const before = JSON.stringify(docs);
    const steps: Record<string, unknown>[] = [
      { step: "item.update", id: ids.pear, patch: { label: "new" } },
      { step: "item.remove", id: ids.mound },
      { step: "claim.release", id: ids.claimA },
      { step: "household.remove", id: ids.hhA },
      { step: "land.set", widthM: 20, depthM: 20 },
      { step: "day.plantAll" },
      { step: "link.rotate", kind: "elder" },
      { step: "items.replace", items: [] },
    ];
    for (const s of steps) {
      try {
        run(docs, s, PA);
      } catch {
        /* some are refused; the input must still be untouched */
      }
      expect(JSON.stringify(docs)).toBe(before);
    }
  });

  it("bumps v on touched documents, stamps plan.updatedAt and lists what changed", () => {
    const d = freshWedding();
    const ctx = makeCtx();
    const r = run(d, { step: "settings.set", holidays: true }, PA, ctx);
    expect(r.touched).toEqual(["plan"]);
    expect(r.docs.plan.v).toBe(d.plan.v + 1);
    expect(r.docs.circle).toBe(d.circle);
    expect(r.docs.plan.updatedAt).toBe(ctx.now);
    const r2 = run(d, { step: "day.at", at: 3 }, PA);
    expect(r2.touched).toEqual(["day"]);
    expect(r2.docs.day.v).toBe(d.day.v + 1);
  });
});

describe("couple, land and places", () => {
  it("sets the couple and the story", () => {
    const d = freshWedding();
    let r = run(d, { step: "couple.set", seat: "b", word: "God", name: null, ownWords: "Hello" }, PA);
    expect(r.docs.plan.couple.seats.b).toMatchObject({ word: "God", ownWords: "Hello" });
    expect(r.docs.plan.couple.seats.b.name).toBeUndefined();
    r = run(r.docs, { step: "couple.story", howWeMet: "On a hill", children: true }, PB);
    expect(r.docs.plan.couple.howWeMet).toBe("On a hill");
    expect(r.docs.plan.couple.children).toBe(true);
  });

  it("sets the land and clamps points when it shrinks", () => {
    const { docs, ids } = seededWedding();
    const r = run(docs, { step: "land.set", widthM: 20, depthM: 25, zone: 7, slopeFaces: "S" }, PA);
    expect(r.docs.plan.land).toMatchObject({ widthM: 20, depthM: 25, zone: 7, slopeFaces: "S" });
    expect(r.docs.plan.land.gate).toEqual({ x: 20, y: 25 });
    const apple = r.docs.plan.items.find((i) => i.id === ids.mound)!;
    expect(apple.at).toEqual({ x: 20, y: 25 });
    expect(r.docs.plan.notes[0].at).toEqual({ x: 5, y: 5 });
    const clear = run(r.docs, { step: "land.set", zone: null, slopeFaces: null }, PA);
    expect(clear.docs.plan.land.zone).toBeUndefined();
    expect(clear.docs.plan.land.slopeFaces).toBeUndefined();
  });

  it("refuses a gate that is off the land", () => {
    const d = freshWedding();
    expect(code(() => run(d, { step: "land.set", gate: { x: 500, y: 1 } }, PA))).toBe("bad");
    expect(code(() => run(d, { step: "land.set", widthM: 10, gate: { x: 50, y: 1 } }, PA))).toBe("bad");
    // lane 2: the gate is always on the land's edge, so a gate asked for a meter in goes to the nearest point of the edge
    expect(run(d, { step: "land.set", widthM: 10, gate: { x: 5, y: 1 } }, PA).docs.plan.land.gate).toEqual({ x: 5, y: 0 });
  });

  it("adds, updates, chooses and removes places", () => {
    let d = freshWedding();
    const ctx = makeCtx(500);
    const a = run(d, { step: "place.add", name: "The hill", felt: "peace" }, PA, ctx);
    d = a.docs;
    const b = run(d, { step: "place.add", name: "The river" }, PA, ctx);
    d = b.docs;
    d = run(d, { step: "place.update", id: a.id, note: "windy" }, PA).docs;
    expect(d.plan.land.places[0]).toMatchObject({ name: "The hill", note: "windy", felt: "peace" });
    d = run(d, { step: "place.choose", id: b.id }, PA).docs;
    expect(d.plan.land.places.map((p) => !!p.chosen)).toEqual([false, true]);
    d = run(d, { step: "place.choose", id: null }, PA).docs;
    expect(d.plan.land.places.some((p) => p.chosen)).toBe(false);
    expect(code(() => run(d, { step: "place.choose", id: "nope" }, PA))).toBe("not-found");
    d = run(d, { step: "place.remove", id: a.id }, PA).docs;
    expect(d.plan.land.places).toHaveLength(1);
    expect(code(() => run(d, { step: "place.remove", id: a.id }, PA))).toBe("not-found");
    expect(code(() => run(d, { step: "place.update", id: "zzzz" }, PA))).toBe("not-found");
  });

  it("stops at the place limit", () => {
    const d = freshWedding();
    d.plan.land.places = Array.from({ length: LIMITS.places }, (_, i) => ({ id: `p${i}`, name: "x" }));
    expect(code(() => run(d, { step: "place.add", name: "one more" }, PA))).toBe("full");
  });
});

describe("items", () => {
  it("adds an item with an id, a stamp and a point on the land", () => {
    const d = freshWedding();
    const r = run(d, { step: "item.add", item: itemIn({ at: { x: 100, y: 0 } }) }, PB);
    const it = r.docs.plan.items[0];
    expect(r.id).toBe(it.id);
    expect(it).toMatchObject({ touchedBy: "b", touchedAt: "2026-11-25T10:00:00.000Z" });
  });

  it("refuses points off the land, in at and in row", () => {
    const d = freshWedding();
    expect(code(() => run(d, { step: "item.add", item: itemIn({ at: { x: 101, y: 0 } }) }, PA))).toBe("bad");
    expect(code(() => run(d, { step: "item.add", item: itemIn({ at: { x: 5, y: -1 } }) }, PA))).toBe("bad");
    expect(code(() => run(d, { step: "item.add", item: itemIn({ row: { x: 5, y: 101 } }) }, PA))).toBe("bad");
    expect(code(() => run(d, { step: "note.add", at: { x: 500, y: 5 }, text: "hm" }, PA))).toBe("bad");
    expect(code(() => run(d, { step: "suggestion.add", at: { x: 5, y: 500 }, text: "hm", name: "E" }, ELDER))).toBe("bad");
  });

  it("drops a partner or companion that names no existing item", () => {
    const { docs, ids } = seededWedding();
    const r = run(docs, { step: "item.add", item: itemIn({ partnerOf: ids.pear, companionOf: "ghost1234" }) }, PA);
    const it = r.docs.plan.items.find((i) => i.id === r.id)!;
    expect(it.partnerOf).toBe(ids.pear);
    expect(it.companionOf).toBeUndefined();
  });

  it("adds many, and stops at the limits", () => {
    const d = freshWedding();
    const r = run(d, { step: "item.addMany", items: [itemIn(), itemIn({ label: "b" })] }, PA);
    expect(r.docs.plan.items).toHaveLength(2);
    expect(new Set(r.docs.plan.items.map((i) => i.id)).size).toBe(2);
    d.plan.items = Array.from({ length: LIMITS.items }, (_, i) => ({ ...r.docs.plan.items[0], id: `i${i}` }));
    expect(code(() => run(d, { step: "item.add", item: itemIn() }, PA))).toBe("full");
    expect(code(() => run(d, { step: "item.addMany", items: [itemIn()] }, PA))).toBe("full");
  });

  it("updates by shallow merge, merging the gift field by field", () => {
    const { docs, ids } = seededWedding();
    const r = run(docs, { step: "item.update", id: ids.work, patch: { label: "dig day", gift: { note: "bring gloves" } } }, PB);
    const it = r.docs.plan.items.find((i) => i.id === ids.work)!;
    expect(it.label).toBe("dig day");
    expect(it.gift).toEqual({ open: true, findIt: "https://example.com/mine", note: "bring gloves" });
    expect(it.touchedBy).toBe("b");
    expect(code(() => run(docs, { step: "item.update", id: "ghost", patch: {} }, PA))).toBe("not-found");
    expect(code(() => run(docs, { step: "item.update", id: ids.pear, patch: { at: { x: 999, y: 1 } } }, PA))).toBe("bad");
  });

  it("refuses to lower qty below what is claimed (pending counts)", () => {
    const { docs, ids } = seededWedding();
    expect(code(() => run(docs, { step: "item.update", id: ids.pear, patch: { qty: 1 } }, PA))).toBe("has-claims");
    expect(run(docs, { step: "item.update", id: ids.pear, patch: { qty: 2 } }, PA).docs.plan.items[0].qty).toBe(2);
    expect(code(() => run(docs, { step: "item.update", id: ids.hens, patch: { qty: 1 } }, PA))).toBe("no error");
  });

  it("removes an item and cleans every reference", () => {
    let { docs, ids } = seededWedding();
    docs = run(docs, { step: "claim.release", id: ids.claimA }, PA).docs;
    docs = run(docs, { step: "claim.release", id: ids.claimB }, PA).docs;
    const buddy = run(docs, { step: "item.add", item: itemIn({ label: "buddy", partnerOf: ids.pear, companionOf: ids.pear }) }, PA);
    docs = buddy.docs;
    docs = run(docs, { step: "household.update", id: ids.hhA, wishItemId: ids.pear }, PA).docs;
    docs = run(docs, { step: "day.set", order: [ids.pear, ids.apple, "ghost"] }, PA).docs;
    docs = run(docs, { step: "day.freeze", frozen: true }, PA).docs;
    docs = run(docs, { step: "item.planted", itemId: ids.pear, planted: true }, PA).docs;
    const r = run(docs, { step: "item.remove", id: ids.pear }, PA);
    expect(r.docs.plan.items.some((i) => i.id === ids.pear)).toBe(false);
    const b = r.docs.plan.items.find((i) => i.id === buddy.id)!;
    expect(b.partnerOf).toBeUndefined();
    expect(b.companionOf).toBeUndefined();
    expect(r.docs.day.order).toEqual([ids.apple]);
    expect(r.docs.day.spots![ids.pear]).toBeUndefined();
    expect(r.docs.day.planted).toEqual([]);
    expect(r.docs.circle.households.find((h) => h.id === ids.hhA)!.wishItemId).toBeUndefined();
    expect(r.touched.sort()).toEqual(["circle", "day", "plan"]);
  });

  it("refuses to remove an item with live claims", () => {
    const { docs, ids } = seededWedding();
    expect(code(() => run(docs, { step: "item.remove", id: ids.pear }, PA))).toBe("has-claims");
    expect(code(() => run(docs, { step: "item.remove", id: ids.hens }, PA))).toBe("has-claims");
    expect(code(() => run(docs, { step: "item.remove", id: "ghost" }, PA))).toBe("not-found");
    // a released claim does not hold an item
    expect(code(() => run(docs, { step: "item.remove", id: ids.apple }, PA))).toBe("no error");
  });

  it("replaces all items only when nothing is claimed, and resets the day", () => {
    let d = freshWedding();
    d = run(d, { step: "item.add", item: itemIn() }, PA).docs;
    d = run(d, { step: "day.plantAll" }, PA).docs;
    d = run(d, { step: "day.set", order: [d.plan.items[0].id] }, PA).docs;
    const r = run(d, { step: "items.replace", items: [itemIn({ label: "x" }), itemIn({ label: "y" })] }, PA);
    expect(r.docs.plan.items.map((i) => i.label)).toEqual(["x", "y"]);
    expect(r.docs.day).toMatchObject({ order: [], planted: [] });
    expect(r.docs.day.spots).toBeUndefined();

    const { docs } = seededWedding();
    expect(code(() => run(docs, { step: "items.replace", items: [] }, PA))).toBe("has-claims");
  });
});

describe("notes and suggestions", () => {
  it("adds, replies to, agrees with and removes a note", () => {
    let d = freshWedding();
    const n = run(d, { step: "note.add", at: { x: 1, y: 2 }, text: "What about here?" }, PA);
    d = n.docs;
    d = run(d, { step: "note.reply", id: n.id, text: "Yes" }, PB).docs;
    d = run(d, { step: "note.agree", id: n.id, agreed: true }, PB).docs;
    expect(d.plan.notes[0]).toMatchObject({ by: "a", agreedAt: "2026-11-25T10:00:00.000Z" });
    expect(d.plan.notes[0].replies).toEqual([{ by: "b", text: "Yes", at: "2026-11-25T10:00:00.000Z" }]);
    d = run(d, { step: "note.agree", id: n.id, agreed: false }, PA).docs;
    expect(d.plan.notes[0].agreedAt).toBeUndefined();
    d = run(d, { step: "note.remove", id: n.id }, PA).docs;
    expect(d.plan.notes).toEqual([]);
    expect(code(() => run(d, { step: "note.reply", id: n.id, text: "x" }, PA))).toBe("not-found");
    expect(code(() => run(d, { step: "note.add", at: { x: 1, y: 1 }, text: "x", itemId: "ghost" }, PA))).toBe("not-found");
  });

  it("takes an elder suggestion with web addresses stripped, and the couple decide it", () => {
    let d = freshWedding();
    const s = run(d, { step: "suggestion.add", at: { x: 3, y: 3 }, name: "Ines https://spam.example", text: "Plant here, see www.spam.example/x for why" }, ELDER);
    d = s.docs;
    expect(d.plan.elders.suggestions[0]).toMatchObject({ name: "Ines", text: "Plant here, see for why" });
    d = run(d, { step: "suggestion.decide", id: s.id, accept: true }, PA).docs;
    expect(d.plan.elders.suggestions[0].decided).toBe("accepted");
    d = run(d, { step: "elders.bless", blessed: true }, PA).docs;
    expect(d.plan.elders.blessedAt).toBeDefined();
    d = run(d, { step: "elders.bless", blessed: false }, PA).docs;
    expect(d.plan.elders.blessedAt).toBeUndefined();
    expect(code(() => run(d, { step: "suggestion.decide", id: "ghost", accept: true }, PA))).toBe("not-found");
    expect(code(() => run(d, { step: "suggestion.add", at: { x: 3, y: 3 }, name: "http://only.example", text: "t" }, ELDER))).toBe("bad");
  });

  it("stops at the note and suggestion limits", () => {
    const d = freshWedding();
    d.plan.notes = Array.from({ length: LIMITS.notes }, (_, i) => ({ id: `n${i}`, at: { x: 1, y: 1 }, by: "a" as const, text: "t", createdAt: "x", replies: [] }));
    expect(code(() => run(d, { step: "note.add", at: { x: 1, y: 1 }, text: "x" }, PA))).toBe("full");
    const e = freshWedding();
    e.plan.elders.suggestions = Array.from({ length: LIMITS.suggestions }, (_, i) => ({ id: `s${i}`, at: { x: 1, y: 1 }, name: "n", text: "t", createdAt: "x" }));
    expect(code(() => run(e, { step: "suggestion.add", at: { x: 1, y: 1 }, text: "x", name: "y" }, ELDER))).toBe("full");
  });
});

describe("settings", () => {
  it("merges settings", () => {
    const d = freshWedding();
    const r = run(d, { step: "settings.set", showNames: false, speakers: ["b", "a", "b"], crowning: "each", familyDay: "03-01" }, PA);
    expect(r.docs.plan.settings).toEqual({ showNames: false, speakers: ["b", "a"], crowning: "each", familyDay: "03-01", holidays: false });
  });
});

describe("households and claims", () => {
  it("adds a household with its link generation, and removes it with its claims", () => {
    const { docs, ids } = seededWedding();
    expect(docs.priv.gens.households[ids.hhA]).toBe(1);
    const r = run(docs, { step: "household.remove", id: ids.hhA }, PA);
    expect(r.docs.circle.households.some((h) => h.id === ids.hhA)).toBe(false);
    expect(ids.hhA in r.docs.priv.gens.households).toBe(false);
    const c = r.docs.circle.claims.find((x) => x.id === ids.claimA)!;
    expect(c.releasedAt).toBeDefined();
    expect(r.docs.priv.guestEmails[ids.claimA]).toBeUndefined();
    expect(r.docs.priv.guestEmails[ids.claimB]).toBeDefined();
    expect(code(() => run(docs, { step: "household.remove", id: "ghost" }, PA))).toBe("not-found");
  });

  it("updates a household and refuses a missing wish", () => {
    const { docs, ids } = seededWedding();
    const r = run(docs, { step: "household.update", id: ids.hhA, name: "The Larsens II", wishItemId: ids.apple }, PA);
    expect(r.docs.circle.households.find((h) => h.id === ids.hhA)).toMatchObject({ name: "The Larsens II", wishItemId: ids.apple });
    const r2 = run(r.docs, { step: "household.update", id: ids.hhA, wishItemId: null }, PA);
    expect(r2.docs.circle.households.find((h) => h.id === ids.hhA)!.wishItemId).toBeUndefined();
    expect(code(() => run(docs, { step: "household.update", id: ids.hhA, wishItemId: "ghost" }, PA))).toBe("not-found");
  });

  it("stops at the household limit", () => {
    const { docs } = seededWedding();
    docs.circle.households = Array.from({ length: LIMITS.households }, (_, i) => ({ id: `h${i}`, name: "x", praise: "y" }));
    expect(code(() => run(docs, { step: "household.add", name: "a", praise: "b" }, PA))).toBe("full");
  });

  it("takes a claim from a household, a guest and a partner", () => {
    const { docs, ids } = seededWedding();
    const a = run(docs, { step: "claim.add", itemId: ids.apple, qty: 1, name: "Visit www.x.com Vi", note: "see https://x.com now", email: "v@v.co" }, hh(ids.hhA, "gV"));
    const c = a.docs.circle.claims.find((x) => x.id === a.id)!;
    expect(c).toMatchObject({ householdId: ids.hhA, guestId: "gV", name: "Visit Vi", note: "see now", qty: 1 });
    expect(c.pending).toBeUndefined();
    expect("email" in c).toBe(false);
    expect(a.docs.priv.guestEmails[a.id!]).toBe("v@v.co");

    const g = run(docs, { step: "claim.add", itemId: ids.apple, qty: 1, name: "Gus" }, GUEST);
    expect(g.docs.circle.claims.find((x) => x.id === g.id)).toMatchObject({ guestId: "gguest" });
    expect(g.docs.circle.claims.find((x) => x.id === g.id)!.householdId).toBeUndefined();

    const p = run(docs, { step: "claim.add", itemId: ids.apple, qty: 1, name: "Grandpa", forHouseholdId: ids.hhB }, PA);
    expect(p.docs.circle.claims.find((x) => x.id === p.id)).toMatchObject({ byCouple: true, guestId: "couple", householdId: ids.hhB });
    const p2 = run(docs, { step: "claim.add", itemId: ids.apple, qty: 1, name: "Grandpa", forHouseholdId: "ghost" }, PA);
    expect(p2.docs.circle.claims.find((x) => x.id === p2.id)!.householdId).toBeUndefined();
  });

  it("keeps a partner's own web address, but strips a guest's", () => {
    const { docs, ids } = seededWedding();
    const p = run(docs, { step: "claim.add", itemId: ids.apple, qty: 1, name: "Mo", note: "https://ok.example" }, PA);
    expect(p.docs.circle.claims.find((x) => x.id === p.id)!.note).toBe("https://ok.example");
  });

  it("makes a claim on a talk-first gift pending, unless a partner made it", () => {
    const { docs } = seededWedding();
    const hens = docs.plan.items.find((i) => i.role === "hens")!;
    const free = run(
      { ...docs, circle: { ...docs.circle, claims: docs.circle.claims.map((c) => (c.itemId === hens.id ? { ...c, releasedAt: "x" } : c)) } },
      { step: "claim.add", itemId: hens.id, qty: 1, name: "Hen Helper" },
      GUEST,
    );
    expect(free.docs.circle.claims.find((x) => x.id === free.id)!.pending).toBe(true);
    const byPartner = run(
      { ...docs, circle: { ...docs.circle, claims: docs.circle.claims.map((c) => (c.itemId === hens.id ? { ...c, releasedAt: "x" } : c)) } },
      { step: "claim.add", itemId: hens.id, qty: 1, name: "Hen Helper" },
      PA,
    );
    expect(byPartner.docs.circle.claims.find((x) => x.id === byPartner.id)!.pending).toBeUndefined();
  });

  it("refuses a claim that is not found, not open, too big, or over the limit", () => {
    const { docs, ids } = seededWedding();
    expect(code(() => run(docs, { step: "claim.add", itemId: "ghost", qty: 1, name: "x" }, GUEST))).toBe("not-found");
    expect(code(() => run(docs, { step: "claim.add", itemId: ids.mound, qty: 1, name: "x" }, GUEST))).toBe("not-allowed");
    expect(code(() => run(docs, { step: "claim.add", itemId: ids.pear, qty: 2, name: "x" }, GUEST))).toBe("taken");
    expect(code(() => run(docs, { step: "claim.add", itemId: ids.pear, qty: 1, name: "x" }, GUEST))).toBe("no error");
    expect(code(() => run(docs, { step: "claim.add", itemId: ids.apple, qty: 1, name: "https://only.example" }, GUEST))).toBe("bad");
    const full = run(docs, { step: "claim.add", itemId: ids.apple, qty: 2, name: "x" }, GUEST).docs;
    expect(code(() => run(full, { step: "claim.add", itemId: ids.apple, qty: 1, name: "late" }, GUEST2))).toBe("taken");
    // Fix-S (QA2-01): only live claims fill the registry; a claim let go of leaves room
    docs.circle.claims = Array.from({ length: LIMITS.claims }, (_, i) => ({ id: `c${i}`, itemId: "x", guestId: "g", name: "n", qty: 1, createdAt: "t", releasedAt: "t" }));
    expect(code(() => run(docs, { step: "claim.add", itemId: ids.apple, qty: 1, name: "x" }, GUEST))).toBe("no error");
    docs.circle.claims = Array.from({ length: LIMITS.claims }, (_, i) => ({ id: `c${i}`, itemId: "x", guestId: "g", name: "n", qty: 1, createdAt: "t" }));
    expect(code(() => run(docs, { step: "claim.add", itemId: ids.apple, qty: 1, name: "x" }, GUEST))).toBe("full");
  });

  it("refuses a household claim from a household that is gone", () => {
    const { docs, ids } = seededWedding();
    expect(code(() => run(docs, { step: "claim.add", itemId: ids.apple, qty: 1, name: "x" }, hh("ghost1234")))).toBe("not-allowed");
  });

  it("releases: partner any, guest only their own, household its household's", () => {
    const { docs, ids } = seededWedding();
    expect(code(() => run(docs, { step: "claim.release", id: ids.claimA }, GUEST))).toBe("not-yours");
    expect(code(() => run(docs, { step: "claim.release", id: ids.claimA }, hh(ids.hhB, "gB")))).toBe("not-yours");
    const byHouse = run(docs, { step: "claim.release", id: ids.claimA }, hh(ids.hhA, "other-phone"));
    expect(byHouse.docs.circle.claims.find((c) => c.id === ids.claimA)!.releasedAt).toBeDefined();
    expect(byHouse.docs.priv.guestEmails[ids.claimA]).toBeUndefined();
    expect(code(() => run(docs, { step: "claim.release", id: ids.claimA }, PB))).toBe("no error");
    expect(code(() => run(docs, { step: "claim.release", id: "ghost" }, PB))).toBe("not-found");
    expect(code(() => run(docs, { step: "claim.release", id: ids.released }, PB))).toBe("not-found");
  });

  it("drops a released claim from day.arrived", () => {
    let { docs, ids } = seededWedding();
    docs = run(docs, { step: "day.arrive", claimId: ids.claimA, here: true }, hh(ids.hhA, "gA")).docs;
    expect(docs.day.arrived).toEqual([ids.claimA]);
    const r = run(docs, { step: "claim.release", id: ids.claimA }, PA);
    expect(r.docs.day.arrived).toEqual([]);
    expect(r.touched.sort()).toEqual(["circle", "day", "priv"]);
  });

  it("confirms or declines a pending claim", () => {
    const { docs, ids } = seededWedding();
    const yes = run(docs, { step: "claim.confirm", id: ids.pending, yes: true }, PA);
    expect(yes.docs.circle.claims.find((c) => c.id === ids.pending)!.pending).toBeUndefined();
    const no = run(docs, { step: "claim.confirm", id: ids.pending, yes: false }, PB);
    expect(no.docs.circle.claims.find((c) => c.id === ids.pending)!.releasedAt).toBeDefined();
    expect(code(() => run(docs, { step: "claim.confirm", id: ids.pending, yes: true }, GUEST))).toBe("not-allowed");
  });

  it("claims a household's claim back on a new phone of that same household, when the name matches", () => {
    const { docs, ids } = seededWedding();
    const phone2 = hh(ids.hhA, "newphone");
    const r = run(docs, { step: "claim.mine", id: ids.claimA, name: "  rosa LINDQVIST " }, phone2);
    expect(r.docs.circle.claims.find((c) => c.id === ids.claimA)!.guestId).toBe("newphone");
    expect(code(() => run(docs, { step: "claim.mine", id: ids.claimA, name: "Someone Else" }, phone2))).toBe("not-yours");
    expect(code(() => run(docs, { step: "claim.mine", id: "ghost", name: "x" }, phone2))).toBe("not-found");
  });

  it("never lets claim.mine seize a claim that belongs to someone else", () => {
    const { docs, ids } = seededWedding();
    const stranger = { role: "guest" as const, guestId: "stranger" };
    // a household's claim: not from the open guest link, and not from another household, name or not
    expect(code(() => run(docs, { step: "claim.mine", id: ids.claimA, name: "Rosa Lindqvist" }, stranger))).toBe("not-yours");
    expect(code(() => run(docs, { step: "claim.mine", id: ids.claimA, name: "Rosa Lindqvist", email: "rosa@guest.example" }, stranger))).toBe("not-yours");
    expect(code(() => run(docs, { step: "claim.mine", id: ids.claimA, name: "Rosa Lindqvist" }, hh(ids.hhB, "gB")))).toBe("not-yours");
    // a claim made through the guest link: only with the email kept for it
    expect(code(() => run(docs, { step: "claim.mine", id: ids.pending, name: "Pending Pat" }, stranger))).toBe("not-yours");
    expect(code(() => run(docs, { step: "claim.mine", id: ids.pending, name: "Pending Pat", email: "someone@else.example" }, stranger))).toBe("not-yours");
    expect(code(() => run(docs, { step: "claim.mine", id: ids.pending, name: "Pending Pat", email: "pat@guest.example" }, hh(ids.hhA, "gA")))).toBe("not-yours");
    const ok = run(docs, { step: "claim.mine", id: ids.pending, name: "pending pat", email: " PAT@guest.example " }, stranger);
    expect(ok.docs.circle.claims.find((c) => c.id === ids.pending)!.guestId).toBe("stranger");
    // a claim the couple entered for someone with no phone is the couple's to hand over
    const d = structuredClone(docs);
    d.circle.claims.push({ id: "cc1", itemId: ids.apple, guestId: "couple", name: "Grandpa", qty: 1, createdAt: "t", byCouple: true });
    d.priv.guestEmails.cc1 = "grandpa@example.com";
    expect(code(() => run(d, { step: "claim.mine", id: "cc1", name: "Grandpa", email: "grandpa@example.com" }, stranger))).toBe("not-yours");
  });

  it("lets only a partner keep or clear the email a guest can find their claim with", () => {
    const { docs, ids } = seededWedding();
    const set = run(docs, { step: "claim.email", id: ids.claimB, email: "tunde.new@guest.example" }, PA);
    expect(set.docs.priv.guestEmails[ids.claimB]).toBe("tunde.new@guest.example");
    expect(viewFor(set.docs, GUEST).circle.claims.some((c) => (c as { email?: string }).email)).toBe(false);
    const cleared = run(set.docs, { step: "claim.email", id: ids.claimB, email: null }, PA);
    expect(cleared.docs.priv.guestEmails[ids.claimB]).toBeUndefined();
    for (const who of [GUEST, ELDER, hh(ids.hhB, "gB")]) {
      expect(code(() => run(docs, { step: "claim.email", id: ids.claimB, email: "x@example.com" }, who))).toBe("not-allowed");
    }
    expect(code(() => run(docs, { step: "claim.email", id: "ghost", email: "x@example.com" }, PA))).toBe("not-found");
    // a guest's own claim on another phone, once the couple kept the address it gives
    const pat = run(docs, { step: "claim.email", id: ids.pending, email: "pat.two@guest.example" }, PA);
    const moved = run(pat.docs, { step: "claim.mine", id: ids.pending, name: "Pending Pat", email: "pat.two@guest.example" }, { role: "guest", guestId: "patphone2" });
    expect(moved.docs.circle.claims.find((c) => c.id === ids.pending)!.guestId).toBe("patphone2");
  });
});

describe("offers and rhymes", () => {
  it("places an offer as a claim on an item, or declines it", () => {
    const { docs, ids } = seededWedding();
    const offer = docs.circle.offers[0];
    const r = run(docs, { step: "offer.place", id: offer.id, itemId: ids.apple }, PA);
    expect(r.docs.circle.offers[0].placedItemId).toBe(ids.apple);
    const c = r.docs.circle.claims.find((x) => x.id === r.id)!;
    expect(c).toMatchObject({ itemId: ids.apple, qty: 1, name: "Rosa Lindqvist", guestId: "gA", householdId: ids.hhA });
    expect(code(() => run(r.docs, { step: "offer.place", id: offer.id, itemId: ids.apple }, PA))).toBe("taken");
    expect(code(() => run(docs, { step: "offer.place", id: "ghost", itemId: ids.apple }, PA))).toBe("not-found");
    expect(code(() => run(docs, { step: "offer.place", id: offer.id, itemId: "ghost" }, PA))).toBe("not-found");
    const d = run(docs, { step: "offer.decline", id: offer.id }, PA);
    expect(d.docs.circle.offers[0].declinedAt).toBeDefined();
    expect(code(() => run(docs, { step: "offer.decline", id: "ghost" }, PA))).toBe("not-found");
  });

  it("strips addresses from offers and rhymes and refuses empty ones", () => {
    const d = freshWedding();
    const o = run(d, { step: "offer.add", name: "Pia", text: "A cake https://bakery.example today" }, GUEST);
    expect(o.docs.circle.offers[0]).toMatchObject({ text: "A cake today", guestId: "gguest" });
    const r = run(d, { step: "rhyme.add", name: "Pia", text: "Roses www.x.org red" }, GUEST);
    expect(r.docs.circle.rhymes[0].text).toBe("Roses red");
    expect(code(() => run(d, { step: "rhyme.add", name: "Pia", text: "https://x.org" }, GUEST))).toBe("bad");
    expect(code(() => run(d, { step: "offer.add", name: "Pia", text: "x" }, PA))).toBe("not-allowed");
  });

  it("hides and shows a rhyme; stops at the limits", () => {
    let d = freshWedding();
    const r = run(d, { step: "rhyme.add", name: "Pia", text: "hello" }, GUEST);
    d = r.docs;
    d = run(d, { step: "rhyme.hide", id: r.id, hidden: true }, PA).docs;
    expect(d.circle.rhymes[0].hidden).toBe(true);
    d = run(d, { step: "rhyme.hide", id: r.id, hidden: false }, PA).docs;
    expect(d.circle.rhymes[0].hidden).toBeUndefined();
    expect(code(() => run(d, { step: "rhyme.hide", id: "ghost", hidden: true }, PA))).toBe("not-found");
    d.circle.rhymes = Array.from({ length: LIMITS.rhymes }, (_, i) => ({ id: `r${i}`, guestId: "g", name: "n", text: "t", createdAt: "t" }));
    expect(code(() => run(d, { step: "rhyme.add", name: "a", text: "b" }, GUEST))).toBe("full");
    d.circle.offers = Array.from({ length: LIMITS.offers }, (_, i) => ({ id: `o${i}`, guestId: "g", name: "n", text: "t", createdAt: "t" }));
    expect(code(() => run(d, { step: "offer.add", name: "a", text: "b" }, GUEST))).toBe("full");
  });

  it("keeps a song link and a gathering", () => {
    let d = freshWedding();
    const s = run(d, { step: "song.add", title: "Our song", url: "https://music.example/a" }, PA);
    d = s.docs;
    expect(d.circle.songs[0].url).toBe("https://music.example/a");
    d = run(d, { step: "song.remove", id: s.id }, PA).docs;
    expect(d.circle.songs).toEqual([]);
    expect(code(() => run(d, { step: "song.remove", id: s.id }, PA))).toBe("not-found");
    const g = run(d, { step: "gathering.add", date: "2027-05-01", title: "Dig day", time: "09:00" }, PA);
    d = g.docs;
    d = run(d, { step: "gathering.update", id: g.id, title: "Big dig", time: null, where: "the field" }, PA).docs;
    expect(d.circle.gatherings[0]).toMatchObject({ title: "Big dig", where: "the field" });
    expect(d.circle.gatherings[0].time).toBeUndefined();
    d = run(d, { step: "gathering.remove", id: g.id }, PA).docs;
    expect(d.circle.gatherings).toEqual([]);
    expect(code(() => run(d, { step: "gathering.update", id: g.id }, PA))).toBe("not-found");
  });
});

describe("the eve and the day", () => {
  it("sets the day, keeping only real items in the order", () => {
    const { docs, ids } = seededWedding();
    const r = run(docs, { step: "day.set", date: "2027-05-01", time: "10:30", placeName: "The field", order: [ids.apple, "ghost", ids.pear, ids.apple] }, PA);
    expect(r.docs.day).toMatchObject({ date: "2027-05-01", time: "10:30", placeName: "The field", order: [ids.apple, ids.pear] });
    const cleared = run(r.docs, { step: "day.set", date: null, time: null, placeName: null }, PA);
    expect(cleared.docs.day.date).toBeUndefined();
    expect(cleared.docs.day.placeName).toBeUndefined();
  });

  it("freezes and unfreezes stake numbers", () => {
    const { docs } = seededWedding();
    const f = run(docs, { step: "day.freeze", frozen: true }, PA);
    expect(f.docs.day.spots).toBeDefined();
    expect(Object.keys(f.docs.day.spots!).length).toBeGreaterThan(0);
    expect(run(f.docs, { step: "day.freeze", frozen: false }, PA).docs.day.spots).toBeUndefined();
  });

  it("gives what is added after the lock the next free number for good, whatever is added nearer the gate later", () => {
    const locked = run(seededWedding().docs, { step: "day.freeze", frozen: true }, PA).docs;
    const top = Math.max(...Object.values(locked.day.spots!));
    const gate = locked.plan.land.gate;
    const ids = makeCtx(900); // one maker of ids for both steps, as the server has
    const plum = run(locked, { step: "item.add", item: itemIn({ label: "a late plum", at: { x: gate.x + 30, y: gate.y - 30 } }) }, PA, ids);
    expect(plum.docs.day.spots![plum.id!]).toBe(top + 1);
    const cherry = run(plum.docs, { step: "item.add", item: itemIn({ label: "a later cherry", at: { x: gate.x + 2, y: gate.y - 2 } }) }, PA, ids);
    expect(cherry.docs.day.spots).toEqual({ ...plum.docs.day.spots, [cherry.id!]: top + 2 });
    // a change that adds nothing writes no day
    expect(run(cherry.docs, { step: "item.update", id: cherry.id!, patch: { label: "a later cherry tree" } }, PA).touched).toEqual(["plan"]);
  });

  it("checks the eve, moves the phase and the reader", () => {
    let d = freshWedding();
    d = run(d, { step: "eve.check", key: "water", done: true }, PA).docs;
    expect(d.day.eve).toEqual({ water: true });
    d = run(d, { step: "day.at", at: 4 }, PA).docs;
    d = run(d, { step: "day.phase", phase: "speech" }, PA).docs;
    expect(d.day).toMatchObject({ phase: "speech", at: 0 });
    d = run(d, { step: "day.at", at: 5 }, PA).docs;
    d = run(d, { step: "day.phase", phase: "words" }, PA).docs;
    expect(d.day.at).toBe(5);
  });

  it("lets a bringer or a partner mark arrival, and nobody else", () => {
    const { docs, ids } = seededWedding();
    expect(code(() => run(docs, { step: "day.arrive", claimId: ids.claimA, here: true }, GUEST))).toBe("not-yours");
    expect(code(() => run(docs, { step: "day.arrive", claimId: ids.claimA, here: true }, PA))).toBe("no error");
    let d = run(docs, { step: "day.arrive", claimId: ids.claimA, here: true }, hh(ids.hhA)).docs;
    d = run(d, { step: "day.arrive", claimId: ids.claimA, here: true }, PA).docs;
    expect(d.day.arrived).toEqual([ids.claimA]);
    d = run(d, { step: "day.arrive", claimId: ids.claimA, here: false }, PB).docs;
    expect(d.day.arrived).toEqual([]);
    expect(code(() => run(docs, { step: "day.arrive", claimId: "ghost", here: true }, PA))).toBe("not-found");
  });

  it("lets a partner plant anything but a guest only what they hold", () => {
    const { docs, ids } = seededWedding();
    const own = run(docs, { step: "item.planted", itemId: ids.pear, planted: true }, hh(ids.hhA, "gA"));
    expect(own.docs.day.planted).toEqual([ids.pear]);
    expect(code(() => run(docs, { step: "item.planted", itemId: ids.pear, planted: true }, GUEST))).toBe("not-yours");
    expect(code(() => run(docs, { step: "item.planted", itemId: ids.apple, planted: true }, hh(ids.hhA, "gA")))).toBe("not-yours");
    const p = run(own.docs, { step: "item.planted", itemId: ids.pear, planted: false }, PA);
    expect(p.docs.day.planted).toEqual([]);
    expect(code(() => run(docs, { step: "item.planted", itemId: "ghost", planted: true }, PA))).toBe("not-found");
  });

  it("plants every plant and place that is for the day", () => {
    const { docs, ids } = seededWedding();
    const r = run(docs, { step: "day.plantAll" }, PA);
    expect(new Set(r.docs.day.planted)).toEqual(new Set([ids.pear, ids.apple, ids.hens, ids.mound]));
    expect(r.docs.day.planted).not.toContain(ids.work);
  });
});

describe("journal", () => {
  it("lets a partner write as themselves", () => {
    const { docs, ids } = seededWedding();
    const r = run(docs, { step: "journal.add", text: "A good day", itemId: ids.apple }, PB);
    expect(r.docs.after.journal.at(-1)).toMatchObject({ by: "partner", seat: "b", name: "Sarah", itemId: ids.apple });
    expect(code(() => run(docs, { step: "journal.add", text: "x", itemId: "ghost" }, PA))).toBe("not-found");
  });

  it("lets a guest write only about a gift they hold, with their name", () => {
    const { docs, ids } = seededWedding();
    const me = hh(ids.hhA, "gA");
    const r = run(docs, { step: "journal.add", text: "It leafed out https://x.example", name: "Rosa", itemId: ids.pear }, me);
    expect(r.docs.after.journal.at(-1)).toMatchObject({ by: "guest", guestId: "gA", name: "Rosa", text: "It leafed out" });
    expect(code(() => run(docs, { step: "journal.add", text: "x", name: "Rosa" }, me))).toBe("bad");
    expect(code(() => run(docs, { step: "journal.add", text: "x", itemId: ids.pear }, me))).toBe("bad");
    expect(code(() => run(docs, { step: "journal.add", text: "x", name: "R", itemId: ids.pear }, GUEST))).toBe("not-yours");
  });

  it("removes a journal line, and stops at the limit", () => {
    let { docs } = seededWedding();
    const id = docs.after.journal[0].id;
    expect(run(docs, { step: "journal.remove", id }, PA).docs.after.journal).toEqual([]);
    expect(code(() => run(docs, { step: "journal.remove", id: "ghost" }, PA))).toBe("not-found");
    docs = { ...docs, after: { ...docs.after, journal: Array.from({ length: LIMITS.journal }, (_, i) => ({ id: `j${i}`, name: "n", by: "partner" as const, text: "t", createdAt: "t" })) } };
    expect(code(() => run(docs, { step: "journal.add", text: "one more" }, PA))).toBe("full");
  });
});

describe("private things", () => {
  it("sets add-ons and email, shares and unshares a reflection", () => {
    let d = freshWedding();
    d = run(d, { step: "addon.set", id: "kin", on: true }, PA).docs;
    expect(d.priv.addons.kin).toBe(true);
    d = run(d, { step: "email.set", email: "new@x.co" }, PB).docs;
    expect(d.priv.emails.b).toBe("new@x.co");
    d = run(d, { step: "email.set", email: null }, PB).docs;
    expect(d.priv.emails.b).toBeUndefined();
    d = run(d, { step: "reflect.share", answers: { "1": "yes" } }, PA).docs;
    expect(d.priv.reflections.a).toEqual({ answers: { "1": "yes" }, sharedAt: "2026-11-25T10:00:00.000Z" });
    d = run(d, { step: "reflect.unshare" }, PA).docs;
    expect(d.priv.reflections.a).toBeUndefined();
  });
});

describe("links", () => {
  it("rotates each kind of link", () => {
    const { docs, ids } = seededWedding();
    const open = run(docs, { step: "guestLink.set", on: true }, PA).docs;
    expect(open.priv.gens.guest).toBe(1);
    expect(run(open, { step: "link.rotate", kind: "me" }, PB).docs.priv.gens).toMatchObject({ a: 1, b: 2 });
    expect(run(open, { step: "link.rotate", kind: "elder" }, PA).docs.priv.gens.elder).toBe(2);
    expect(run(open, { step: "link.rotate", kind: "guest" }, PA).docs.priv.gens.guest).toBe(2);
    expect(run(open, { step: "link.rotate", kind: "household", id: ids.hhA }, PA).docs.priv.gens.households[ids.hhA]).toBe(2);
    expect(code(() => run(docs, { step: "link.rotate", kind: "guest" }, PA))).toBe("not-allowed");
    expect(code(() => run(docs, { step: "link.rotate", kind: "household" }, PA))).toBe("bad");
    expect(code(() => run(docs, { step: "link.rotate", kind: "household", id: "ghost" }, PA))).toBe("not-found");
  });

  it("rotates the invite only until seat b has joined", () => {
    const d = newDocs("w1", { a: { word: "God" }, b: { word: "Goddess" } }, makeCtx());
    expect(run(d, { step: "link.rotate", kind: "invite" }, PA).docs.priv.gens.invite).toBe(2);
    expect(code(() => run(joinSeatB(d, makeCtx()), { step: "link.rotate", kind: "invite" }, PA))).toBe("not-allowed");
  });

  it("never revives an old guest link", () => {
    let d = freshWedding();
    const gens: number[] = [];
    for (const on of [true, false, true, false, true]) {
      d = run(d, { step: "guestLink.set", on }, PA).docs;
      gens.push(d.priv.gens.guest);
    }
    expect(gens).toEqual([1, -1, 2, -2, 3]);
    // turning on twice in a row changes nothing the second time
    expect(run(d, { step: "guestLink.set", on: true }, PA).docs.priv.gens.guest).toBe(3);
    expect(run(d, { step: "guestLink.set", on: false }, PA).docs.priv.gens.guest).toBe(-3);
  });
});

describe("deleting", () => {
  it("deletes at once when the other partner never joined", () => {
    const d = newDocs("w1", { a: { word: "God" }, b: { word: "Goddess" } }, makeCtx());
    const r = run(d, { step: "delete.ask" }, PA);
    expect(r.deleteNow).toBe(true);
  });

  it("records an ask when both joined; only the asker may cancel", () => {
    const { docs } = seededWedding();
    const r = run(docs, { step: "delete.ask" }, PA);
    expect(r.deleteNow).toBeUndefined();
    expect(r.docs.priv.deleteAsk).toEqual({ by: "a", at: "2026-11-25T10:00:00.000Z" });
    expect(code(() => run(r.docs, { step: "delete.cancel" }, PB))).toBe("not-allowed");
    expect(run(r.docs, { step: "delete.cancel" }, PA).docs.priv.deleteAsk).toBeUndefined();
    // asking again does not push the clock back
    const again = run(r.docs, { step: "delete.ask" }, PB);
    expect(again.docs.priv.deleteAsk!.by).toBe("a");
  });
});

describe("the starter layout's partner keys", () => {
  it("turns bk000 style keys inside one batch into the real ids", () => {
    const base = { role: "orchard", qty: 1, when: "day", gift: { open: true } } as const;
    const r = run(
      freshWedding(),
      {
        step: "item.addMany",
        items: [
          { ...base, label: "the first pear", at: { x: 10, y: 10 }, partnerOf: "bk001" },
          { ...base, label: "the second pear", at: { x: 16, y: 10 }, partnerOf: "bk000" },
          { role: "companion", qty: 3, when: "day", gift: { open: true }, label: "comfrey for the first pear", at: { x: 11, y: 11 }, companionOf: "bk000" },
          { ...base, label: "a lone plum", at: { x: 30, y: 30 }, partnerOf: "bk099" },
        ],
      },
      PA,
    );
    const [p1, p2, c, lone] = r.docs.plan.items;
    expect(p1.partnerOf).toBe(p2.id);
    expect(p2.partnerOf).toBe(p1.id);
    expect(c.companionOf).toBe(p1.id);
    expect(lone.partnerOf).toBeUndefined();
  });
});
