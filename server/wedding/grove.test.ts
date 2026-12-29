/*
 * Lane GROVE: the family grove, a tree for a birth, a tree in remembrance,
 * a child's private pins and the names written at the family tree. The grove
 * in every layout and starter, the ring of spots, the steps and who may take
 * them, what each role is sent, the public copy, and the words.
 */

import React, { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Router } from "wouter";
import { describe, expect, it, vi } from "vitest";
import * as copy from "../../shared/wedding/copy";
import * as canon from "../../shared/wedding/canon";
import { applyStep, HasGrove, newDocs } from "../../shared/wedding/apply";
import { leaks, publicCopy, planOfPublic } from "../../shared/wedding/commons";
import { onTheLand } from "../../shared/wedding/geometry";
import {
  birthGatheringNote,
  birthGatheringTitle,
  birthTreeItem,
  freeGroveSpots,
  groveOf,
  groveRing,
  groveTrees,
  inGrove,
  isNamesNote,
  namesText,
  nextGroveSpot,
  pinsFor,
  readNames,
  remembranceGatheringTitle,
  remembranceTreeItem,
  saplingItems,
} from "../../shared/wedding/grove";
import { booksLayout, itemsFromLayout, organicLand } from "../../shared/wedding/land";
import { remembranceText } from "../../shared/wedding/remembrance";
import { starterById, starterLand, STARTERS } from "../../shared/wedding/starters";
import type { Step } from "../../shared/wedding/steps";
import { viewFor } from "../../shared/wedding/view";
import type { Actor, Climate, Docs, Item, Land, Shared } from "../../shared/wedding/types";
import { ELDER, GUEST, PA, PB, hh, makeCtx } from "./testkit";


(globalThis as { React?: unknown }).React = React;
const swap = vi.hoisted(() => ({ ctx: null as unknown }));
vi.mock("../../client/src/components/wedding/store", async (original) => {
  const real = await original<typeof import("../../client/src/components/wedding/store")>();
  return { ...real, useWedding: () => (swap.ctx ?? real.useWedding()) };
});

import { GrovePage, GroveLink, NamesWritten, TreeFlow, SpeakCard } from "../../client/src/components/wedding/ring/Grove";
import TreePage from "../../client/src/components/wedding/ring/TreePage";
import MapKey from "../../client/src/components/wedding/map/MapKey";
import { runUndo } from "../../client/src/components/wedding/plan/undo";
import { keyFacts } from "../../client/src/components/wedding/map/model";

const CLIMATES: Climate[] = ["cold", "temperate", "mediterranean", "subtropical", "tropical", "arid"];

/** a design laid out from a starter, as New makes one */
function designFrom(starter: string, climate: Climate = "temperate", alone = true): { docs: Docs; ctx: ReturnType<typeof makeCtx> } {
  const ctx = makeCtx();
  const s = starterById(starter)!;
  const land = starterLand(s, climate);
  let docs = newDocs("wid-grove-01", { a: { word: "God", name: "Mira" }, b: { word: "Goddess" }, kind: "land" }, ctx);
  docs = { ...docs, plan: { ...docs.plan, land: { ...docs.plan.land, ...land } } };
  const items = itemsFromLayout(s.itemsFor(land), { id: ctx.id, by: "a", at: ctx.now });
  docs = { ...docs, plan: { ...docs.plan, items } };
  if (!alone) docs = { ...docs, plan: { ...docs.plan, couple: { ...docs.plan.couple, seats: { ...docs.plan.couple.seats, b: { ...docs.plan.couple.seats.b, joined: true, name: "Teo" } } } } };
  return { docs, ctx };
}

function go(docs: Docs, step: Record<string, unknown>, actor: Actor, ctx = makeCtx(500)) {
  return applyStep(docs, step as unknown as Step, actor, ctx);
}

/** the whole grove oval, as points round its edge */
const edge = (g: Item, n = 36) =>
  Array.from({ length: n }, (_, i) => {
    const t = (i / n) * Math.PI * 2;
    return { x: g.at!.x + (g.area!.w / 2) * Math.cos(t), y: g.at!.y + (g.area!.h / 2) * Math.sin(t) };
  });

describe("the family grove in every design that has room", () => {
  for (const id of ["yard", "quarter", "hectare"]) {
    it(`stands in the ${id} starter, around the family tree, inside the line, in every climate`, () => {
      for (const climate of CLIMATES) {
        const land = starterLand(starterById(id)!, climate);
        const items = starterById(id)!.itemsFor(land);
        const groves = items.filter((i) => i.role === "zone" && i.grove);
        expect(groves, `${id} ${climate}`).toHaveLength(1);
        const g = groves[0];
        const fam = items.find((i) => i.role === "family-tree")!;
        expect(g.at).toEqual(fam.at);
        expect(g.label).toBe("the family grove");
        expect(g.gift.open).toBe(false);
        for (const p of edge(g as Item)) expect(onTheLand(land, p), `${id} ${climate} edge`).toBe(true);
      }
    });
  }

  it("is not in the pot starter or on bare land", () => {
    for (const id of ["pot", "bare"]) {
      const s = starterById(id)!;
      expect(s.itemsFor(starterLand(s, "temperate")).some((i) => i.role === "zone" && i.grove), id).toBe(false);
    }
  });

  it("stands inside the line on organic land of many sizes and shapes", () => {
    for (const area of [150, 600, 1000, 4000, 10000, 30000]) {
      for (const aspect of [1, 1.4, 2.2]) {
        for (const seed of ["a", "b", "c"]) {
          const shape = organicLand(`${seed}${area}`, area, aspect);
          const land = { ...starterLand(STARTERS[1], "temperate"), ...shape } as Land;
          const items = booksLayout(land);
          const g = items.find((i) => i.role === "zone" && i.grove) as Item | undefined;
          expect(g, `${area} ${aspect} ${seed}`).toBeDefined();
          for (const p of edge(g!)) expect(onTheLand(land, p), `${area} ${aspect} ${seed}`).toBe(true);
          for (const s of groveRing(g!)) expect(inGrove(g!, s)).toBe(true);
        }
      }
    }
  });

  it("is a small piece of ground beside the family tree on a small yard", () => {
    const { docs } = designFrom("yard");
    const g = groveOf(docs.plan)!;
    expect(g.area!.w * g.area!.h).toBeLessThan(20);
  });
});

describe("the grove's ring of spots", () => {
  const { docs } = designFrom("hectare");
  const g = groveOf(docs.plan)!;

  it("is a soft ring, never a row: the spots go round the family tree", () => {
    const ring = groveRing(g);
    expect(ring.length).toBeGreaterThanOrEqual(3);
    const xs = ring.map((p) => p.x);
    const ys = ring.map((p) => p.y);
    // spots on both sides of the heart, both ways
    expect(Math.min(...xs)).toBeLessThan(g.at!.x);
    expect(Math.max(...xs)).toBeGreaterThan(g.at!.x);
    expect(Math.min(...ys)).toBeLessThan(g.at!.y);
    expect(Math.max(...ys)).toBeGreaterThan(g.at!.y);
  });

  it("offers the next free spot, and moves on once a tree stands there", () => {
    const first = nextGroveSpot(docs.plan)!;
    expect(first).toBeTruthy();
    const r = go(docs, { step: "item.add", item: birthTreeItem(docs.plan, first, "Wren") }, PA);
    const next = nextGroveSpot(r.docs.plan)!;
    expect(next).not.toEqual(first);
    expect(freeGroveSpots(r.docs.plan, groveOf(r.docs.plan)!).length).toBe(freeGroveSpots(docs.plan, g).length - 1);
    expect(groveTrees(r.docs.plan, groveOf(r.docs.plan)!).map((t) => t.childName)).toEqual(["Wren"]);
  });
});

describe("the trees a birth and a remembrance add", () => {
  const { docs } = designFrom("quarter");
  const at = nextGroveSpot(docs.plan)!;

  it("a tree for a birth is the child's tree, never a gift, named or not", () => {
    const named = birthTreeItem(docs.plan, at, " Wren ");
    expect(named).toMatchObject({ role: "child-tree", label: "the tree for Wren", childName: "Wren", gift: { open: false } });
    expect(birthTreeItem(docs.plan, at)).toMatchObject({ label: "a tree for a child" });
    expect(birthTreeItem(docs.plan, at).childName).toBeUndefined();
  });

  it("a remembrance tree is marked, and its label never says so", () => {
    const t = remembranceTreeItem(docs.plan, at);
    expect(t.remembrance).toBe(true);
    expect(t.label).toMatch(/in the family grove$/);
    expect(t.label).not.toMatch(/remembr|memory|ashes|grave/i);
    expect(t.gift.open).toBe(false);
  });

  it("the gatherings' names: a child's name only when given, and never the name of the one remembered", () => {
    expect(birthGatheringTitle("Wren")).toBe("A tree for Wren");
    expect(birthGatheringTitle("  ")).toBe("A tree for a child");
    expect(remembranceGatheringTitle()).toBe("A tree in remembrance");
    expect(birthGatheringNote(false)).not.toMatch(/placenta/i);
    expect(birthGatheringNote(true)).toContain(copy.GROVE.birth.placentaNote);
  });

  it("the forty-day welcome's saplings stand in or beside the grove, on the land, open to bring", () => {
    const s = saplingItems(docs.plan);
    expect(s).toHaveLength(4);
    const g = groveOf(docs.plan)!;
    for (const it of s) {
      expect(it.gift.open).toBe(true);
      expect(it.role).toBe("orchard");
      expect(onTheLand(docs.plan.land, it.at!)).toBe(true);
      expect(inGrove(g, it.at, 2.2)).toBe(true);
    }
  });
});

describe("the steps", () => {
  const { docs } = designFrom("hectare");

  it("keeps the grove mark only on a named area", () => {
    const none = { ...docs, plan: { ...docs.plan, items: docs.plan.items.filter((i) => !i.grove) } };
    const zone = go(none, { step: "item.add", item: { role: "zone", grove: true, label: "the family grove", at: { x: 40, y: 40 }, area: { w: 10, h: 8 }, qty: 1, when: "day", gift: { open: false } } }, PA);
    expect(zone.docs.plan.items.find((i) => i.id === zone.id)!.grove).toBe(true);
    const tree = go(docs, { step: "item.add", item: { role: "orchard", grove: true, label: "a pear", at: { x: 40, y: 40 }, qty: 1, when: "day", gift: { open: false } } }, PA);
    expect(tree.docs.plan.items.find((i) => i.id === tree.id)!.grove).toBeUndefined();
    const off = go(zone.docs, { step: "item.update", id: zone.id, patch: { grove: false } }, PA);
    expect(off.docs.plan.items.find((i) => i.id === zone.id)!.grove).toBeUndefined();
  });

  describe("a design has one family grove", () => {
    const grove = (x: number) => ({ role: "zone" as const, grove: true, label: "the family grove", at: { x, y: 40 }, area: { w: 10, h: 8 }, qty: 1, when: "day" as const, gift: { open: false } });
    const groves = (d: Docs) => d.plan.items.filter((i) => i.grove);
    const none: Docs = { ...docs, plan: { ...docs.plan, items: docs.plan.items.filter((i) => !i.grove) } };
    // a design from before the rule, as a double tap could leave it
    const two = go(none, { step: "item.addMany", items: [grove(30), grove(60)] }, PA).docs;

    it("refuses a second one added alone, by either partner, in words that say why", () => {
      const one = go(none, { step: "item.add", item: grove(40) }, PA).docs;
      for (const who of [PA, PB]) expect(() => go(one, { step: "item.add", item: grove(60) }, who)).toThrow(HasGrove);
      const plain = go(one, { step: "item.add", item: { ...grove(60), grove: undefined } }, PA).docs;
      expect(plain.plan.items.length).toBe(one.plan.items.length + 1);
    });

    it("leaves a design that already holds two as it is: every other change is kept, and one can be taken away", () => {
      expect(groves(two)).toHaveLength(2);
      const [a, b] = groves(two);
      const moved = go(two, { step: "item.update", id: b.id, patch: { at: { x: 62, y: 42 } } }, PA).docs;
      expect(groves(moved).map((g) => g.id)).toEqual([a.id, b.id]);
      expect(go(two, { step: "item.add", item: { ...grove(20), grove: undefined, label: "the lawn" } }, PA).docs.plan.items).toHaveLength(two.plan.items.length + 1);
      expect(groves(go(two, { step: "item.remove", id: b.id }, PA).docs)).toHaveLength(1);
    });

    it("gives back a removed grove on Undo, even beside another", async () => {
      let now = two;
      const [, b] = groves(two);
      const act = async (step: unknown) => {
        const r = go(now, step as Record<string, unknown>, PA);
        now = r.docs;
        return { id: r.id };
      };
      await act({ step: "item.remove", id: b.id });
      expect(groves(now)).toHaveLength(1);
      expect(await runUndo({ added: [], removed: [b], changed: [], ties: [] }, now.plan.items, act)).toBe(1);
      expect(groves(now)).toHaveLength(2);
    });
  });

  it("puts a pin only on a partner's private note, and moves it or takes it off", () => {
    const tree = go(docs, { step: "item.add", item: birthTreeItem(docs.plan, nextGroveSpot(docs.plan)!, "Wren") }, PA);
    const pinned = go(tree.docs, { step: "journal.add", itemId: tree.id, private: true, text: `${copy.CHILD.places.cotPrefix} by the window`, at: { x: 30, y: 20 } }, PA);
    expect(pinned.docs.after.journal.find((j) => j.id === pinned.id)!.at).toEqual({ x: 30, y: 20 });
    expect(() => go(tree.docs, { step: "journal.add", itemId: tree.id, text: "open note", private: false, at: { x: 1, y: 1 } }, PA)).toThrow(/bad/);
    const moved = go(pinned.docs, { step: "journal.pin", id: pinned.id, at: { x: 31, y: 22 } }, PA);
    expect(moved.docs.after.journal.find((j) => j.id === pinned.id)!.at).toEqual({ x: 31, y: 22 });
    const off = go(moved.docs, { step: "journal.pin", id: pinned.id, at: null }, PB);
    expect(off.docs.after.journal.find((j) => j.id === pinned.id)!.at).toBeUndefined();
    // an open note cannot take a pin afterwards either
    const open = go(tree.docs, { step: "journal.add", itemId: tree.id, text: "an open note", private: false }, PA);
    expect(() => go(open.docs, { step: "journal.pin", id: open.id, at: { x: 2, y: 2 } }, PA)).toThrow(/bad/);
  });

  it("lets nobody but a partner pin", () => {
    for (const who of [ELDER, GUEST, hh("h1")]) {
      expect(() => go(docs, { step: "journal.pin", id: "id0001", at: { x: 1, y: 1 } }, who), who.role).toThrow(/not-allowed/);
    }
    expect(() => go(docs, { step: "journal.add", itemId: docs.plan.items[0].id, text: "mine", name: "Ana", at: { x: 1, y: 1 } }, GUEST)).toThrow(/not-allowed/);
  });
});

/* ---------------- what each role is sent, and the public copy ---------------- */

const PARTNER: Actor = { role: "partner", seat: "a", guestId: "t-a" };

/** a hectare with a planting day, a household, a birth tree with pins, a remembrance tree with a name, the names written, and both gatherings */
function full(): { docs: Docs; birth: string; memory: string; hhId: string; family: string; grove: string } {
  let { docs } = designFrom("hectare", "temperate", false);
  const step = (s: Record<string, unknown>, actor: Actor = PA) => {
    const r = go(docs, s, actor);
    docs = r.docs;
    return r.id!;
  };
  step({ step: "plan.plantingDay", on: true });
  const hhId = step({ step: "household.add", name: "The Larsens", praise: "They share their harvest." });
  const birth = step({ step: "item.add", item: birthTreeItem(docs.plan, nextGroveSpot(docs.plan)!, "Wren") });
  step({ step: "journal.add", itemId: birth, private: true, text: `${copy.CHILD.places.cotPrefix} under the linden window`, at: { x: 52, y: 40 } });
  step({ step: "journal.add", itemId: birth, private: true, text: `${copy.CHILD.birth.prefix} With the mother: Grandmother Ilse`, at: { x: 60, y: 44 } });
  const memory = step({ step: "item.add", item: remembranceTreeItem(docs.plan, nextGroveSpot(docs.plan)!) });
  step({ step: "journal.add", itemId: memory, private: true, text: remembranceText("Oskar Thorvaldsen", "He planted the first walnut") });
  const family = docs.plan.items.find((i) => i.role === "family-tree")!.id;
  step({ step: "journal.add", itemId: family, private: true, text: namesText("Mira and Teo", "Linnea, Bram") });
  step({ step: "gathering.add", date: "2027-05-01", title: birthGatheringTitle("Wren"), where: copy.GROVE.where, note: birthGatheringNote(false) });
  step({ step: "gathering.add", date: "2027-06-01", title: remembranceGatheringTitle(), where: copy.GROVE.where, note: copy.GROVE.remember.note });
  return { docs, birth, memory, hhId, family, grove: groveOf(docs.plan)!.id };
}

describe("who is sent what", () => {
  const f = full();

  it("sends the grove to everyone as an ordinary named place", () => {
    for (const a of [PARTNER, ELDER, GUEST, hh(f.hhId)]) {
      const v = viewFor(f.docs, a);
      expect(v.plan.items.find((i) => i.id === f.grove)!.grove, a.role).toBe(true);
    }
  });

  it("never sends a pin, the names written, the one remembered or the remembrance mark to anyone but the partners", () => {
    const partner = JSON.stringify(viewFor(f.docs, PARTNER));
    expect(partner).toContain("Oskar Thorvaldsen");
    expect(partner).toContain("Linnea, Bram");
    expect(partner).toContain('"at":{"x":52,"y":40}');
    for (const a of [ELDER, GUEST, hh(f.hhId)]) {
      const v = viewFor(f.docs, a);
      // the gatherings are the circle's to read, and the partners named them; everything else is checked here
      const all = JSON.stringify({ ...v, circle: { ...v.circle, gatherings: [] } });
      for (const secret of ["Oskar", "Thorvaldsen", "Linnea", "Bram", "linden window", "Grandmother Ilse", "remembrance", copy.GROVE.names.prefix]) expect(all, `${a.role}: ${secret}`).not.toContain(secret);
      expect(v.after.journal.some((j) => "at" in j), a.role).toBe(false);
    }
  });

  it("lets a household read the gatherings at the grove and the tree for the child, and nothing private", () => {
    const v = viewFor(f.docs, hh(f.hhId));
    expect(v.circle.gatherings.map((g) => g.title)).toEqual(["A tree for Wren", "A tree in remembrance"]);
    expect(v.plan.items.find((i) => i.id === f.birth)!.childName).toBe("Wren");
    expect(v.plan.items.find((i) => i.id === f.memory)!.remembrance).toBeUndefined();
    // the gathering's name never carries the name of the one remembered unless the partners type it there
    for (const g of v.circle.gatherings) expect(g.title + (g.note ?? "")).not.toMatch(/Oskar|Thorvaldsen/);
    // no placenta line unless the partners chose it
    expect(JSON.stringify(v.circle.gatherings)).not.toMatch(/placenta/i);
  });
});

describe("the public copy", () => {
  const f = full();
  const shared: Shared = { id: "abcdefghijkl", title: "Cedar Hollow", picture: false, at: "2026-11-26T10:00:00.000Z", renewedAt: "2026-11-26T10:00:00.000Z" };
  const pub = publicCopy(f.docs, shared);

  it("carries the grove as an ordinary named place, and brings it back to the map", () => {
    const g = pub.items.find((i) => i.role === "zone" && i.grove);
    expect(g).toBeDefined();
    expect(g!.label).toBe("the family grove");
    expect(planOfPublic(pub).items.some((i) => i.role === "zone" && i.grove)).toBe(true);
  });

  it("holds no pin, no name kept, no remembrance and no child's name, and leaks finds nothing", () => {
    const all = JSON.stringify(pub);
    for (const secret of ["Oskar", "Thorvaldsen", "Linnea", "Bram", "Wren", "linden", "remembrance", "placenta", "A tree in remembrance", "A tree for"]) expect(all, secret).not.toContain(secret);
    expect(leaks(pub, f.docs)).toEqual([]);
  });

  it("is refused when the name of the one remembered reaches the title, or the child's name the words", () => {
    expect(leaks({ ...pub, title: "For Oskar" }, f.docs)).toContain("Oskar");
    expect(leaks({ ...pub, about: "Planted for Linnea one day" }, f.docs).join(" ")).toMatch(/Linnea/);
  });
});

/* ---------------- the screens ---------------- */

const ACT: Record<string, Actor> = { partner: PARTNER, household: { role: "household", householdId: "", guestId: "t-h" }, elder: ELDER };

function ctxFor(view: ReturnType<typeof viewFor>) {
  return { view, act: async () => null, busy: false, error: null, clearError() {}, links: async () => null, refresh: async () => {}, pace: () => () => {}, sample: false, base: "/w/test" };
}
function render(docs: Docs, actor: Actor, el: () => ReactElement): string {
  swap.ctx = ctxFor(viewFor(docs, actor));
  try {
    return renderToStaticMarkup(h(Router, { ssrPath: "/w/test/living/x" } as never, el()));
  } finally {
    swap.ctx = null;
  }
}
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
const WE = /\b(we|us|our|ours|ourselves|the two of you)\b/i;

describe("the grove's page", () => {
  const f = full();
  const grove = () => f.docs.plan.items.find((i) => i.id === f.grove)!;

  it("shows a partner the heart, the trees with what they are, the gatherings, speaking with those gone and the kin", () => {
    let docs = f.docs;
    docs = go(docs, { step: "kin.add", name: "Grandmother Ilse" }, PA).docs;
    const t = text(render(docs, PARTNER, () => h(GrovePage, { item: grove() })));
    expect(t).toContain(copy.GROVE.name);
    expect(t).toContain(copy.GROVE.page.center);
    expect(t).toContain("A tree for Wren");
    expect(t).toContain(copy.GROVE.page.inRemembrance);
    expect(t).toContain("A tree in remembrance");
    expect(t).toContain(copy.GROVE.speak.title);
    expect(t).toContain("Grandmother Ilse");
    expect(t).toContain(copy.GROVE.birth.button);
    expect(t).toContain(copy.GROVE.remember.button);
  });

  it("shows a household ordinary trees, the gatherings, and none of the partners' cards", () => {
    const hhActor: Actor = { role: "household", householdId: f.hhId, guestId: "t-h" };
    const t = text(render(f.docs, hhActor, () => h(GrovePage, { item: grove() })));
    expect(t).toContain("A tree for Wren");
    expect(t).toContain("A tree in remembrance"); // the gathering, as the partners named it
    expect(t).not.toContain(copy.GROVE.page.inRemembrance + " ");
    expect(t.match(/In remembrance/g) ?? []).toHaveLength(0);
    for (const s of [copy.GROVE.speak.title, copy.GROVE.birth.button, "Oskar", "Linnea", copy.GROVE.page.kin]) expect(t, s).not.toContain(s);
  });

  it("speaks to a person alone as one person, on every new screen", () => {
    const { docs } = designFrom("hectare");
    const g = groveOf(docs.plan)!;
    const fam = docs.plan.items.find((i) => i.role === "family-tree")!;
    const screens = [
      () => h(GrovePage, { item: g }),
      () => h(GroveLink),
      () => h(SpeakCard),
      () => h(NamesWritten, { itemId: fam.id }),
      () => h(TreeFlow, { kind: "birth", onDone: () => {} }),
      () => h(TreeFlow, { kind: "remember", onDone: () => {} }),
      () => h(TreePage, { item: fam }),
    ];
    for (const s of screens) {
      const t = text(render(docs, PARTNER, s)).replace(/From the books:[^.]*\./g, "");
      expect(t.match(WE)?.[0] ?? "", t.slice(0, 200)).toBe("");
      expect(t).not.toMatch(/wedding/i);
    }
  });

  it("asks a birth's question plainly: the placenta line as the family's choice, with the care line, and nothing else about it", () => {
    const { docs } = designFrom("hectare");
    const t = text(render(docs, PARTNER, () => h(TreeFlow, { kind: "birth", onDone: () => {} })));
    expect(t).toContain(copy.GROVE.birth.placenta);
    expect(t).toContain("Ask your midwife or doctor about anything to do with health.");
    expect(t).toContain(copy.GROVE.spot.inGrove);
    const r = text(render(docs, PARTNER, () => h(TreeFlow, { kind: "remember", onDone: () => {} })));
    expect(r).toContain(copy.REMEMBRANCE.law);
    expect(r).toContain("where the law allows, over their body");
    expect(r).not.toMatch(/placenta/i);
  });
});

describe("the names written at the family tree", () => {
  it("reads back what it keeps, and is found by its words", () => {
    const t = namesText("Mira", "Linnea, Bram");
    expect(readNames(t)).toEqual({ own: "Mira", children: "Linnea, Bram" });
    expect(isNamesNote({ private: true, text: t })).toBe(true);
    expect(isNamesNote({ private: false, text: t })).toBe(false);
  });

  it("are on the family tree's page for a partner, and never for anyone else", () => {
    const f = full();
    const fam = f.docs.plan.items.find((i) => i.id === f.family)!;
    const p = text(render(f.docs, PARTNER, () => h(TreePage, { item: fam })));
    expect(p).toContain("Linnea, Bram");
    // shown once, in its own card, not again in the notes
    expect(p.match(/Linnea, Bram/g)).toHaveLength(1);
    const hhActor: Actor = { role: "household", householdId: f.hhId, guestId: "t-h" };
    const o = text(render(f.docs, hhActor, () => h(TreePage, { item: fam })));
    expect(o).not.toContain("Linnea");
    expect(o).not.toContain(copy.GROVE.names.title);
  });

  it("puts a child's pins on the child's own tree page, for a partner only", () => {
    const f = full();
    const tree = f.docs.plan.items.find((i) => i.id === f.birth)!;
    expect(pinsFor(f.docs.after.journal, f.birth)).toHaveLength(2);
    const p = render(f.docs, PARTNER, () => h(TreePage, { item: tree }));
    expect(p).toContain("data-child-pins");
    expect(text(p)).toContain("under the linden window");
    const hhActor: Actor = { role: "household", householdId: f.hhId, guestId: "t-h" };
    const o = render(f.docs, hhActor, () => h(TreePage, { item: tree }));
    expect(o).not.toContain("data-child-pins");
    expect(o).not.toContain("linden");
  });
});

describe("the map key", () => {
  it("names the family grove on its own line, not as a named area", () => {
    const { docs } = designFrom("hectare");
    const facts = keyFacts(docs.plan);
    expect(facts.familyGrove).toBe(true);
    expect(facts.places).not.toContain("zone");
    const html = renderToStaticMarkup(h(MapKey, { plan: docs.plan }));
    expect(html).toContain(copy.GROVE.key);
  });
});

describe("the words", () => {
  interface Str {
    path: string;
    text: string;
  }
  const all: Str[] = [];
  const walk = (v: unknown, p: string) => {
    if (typeof v === "string") all.push({ path: p, text: v });
    else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${p}[${i}]`));
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, `${p}.${k}`);
  };
  walk(copy, "copy");
  walk(canon, "canon");

  it("names the placenta only in the birth celebration's one line and the note it adds, as the family's choice and with no health claim", () => {
    const at = all.filter((s) => /placenta/i.test(s.text)).map((s) => s.path);
    expect(at.sort()).toEqual(["copy.GROVE.birth.placenta", "copy.GROVE.birth.placentaNote"]);
    for (const p of at) {
      const t = all.find((s) => s.path === p)!.text;
      expect(t).toMatch(/family/);
      expect(t).not.toMatch(/\b(heal|health|nourish|benefit|protect|immun|should|must|need|good for|bury|handl|store|freez|hospital|refuse|substance|brother)/i);
    }
    expect(copy.GROVE.birth.care).toBe("This is a celebration, not advice. Ask your midwife or doctor about anything to do with health.");
  });

  it("keeps a death's words gentle: a check of local law, and no claim about what comes after", () => {
    const g = all.filter((s) => s.path.startsWith("copy.GROVE."));
    expect(g.length).toBeGreaterThan(60);
    expect(copy.GROVE.remember.lead).toContain("where the law allows, over their body");
    for (const s of g) expect(s.text, s.path).not.toMatch(/\b(afterlife|heaven|spirit lives|soul|lives on|reincarnat|still with us|watching over)\b/i);
    for (const s of g) expect(s.text, s.path).not.toMatch(/[–—]|\bwedding\b/i);
  });

  it("tells the books' parts as the books' telling, each with a book and chapter", () => {
    for (const c of [copy.GROVE.page, copy.GROVE.birth, copy.GROVE.remember, copy.GROVE.speak]) {
      expect(c.source.length).toBeGreaterThan(0);
      for (const s of c.source) expect(s).toMatch(/^Book \d/);
    }
    for (const t of [copy.GROVE.page.books, copy.GROVE.birth.books, copy.GROVE.remember.books, copy.GROVE.speak.text]) expect(t).toMatch(/^(In the books|The books tell)/);
    // no book tells of a naming, so the place for the child's name is simply offered
    expect(copy.GROVE.welcome.nameLead).not.toMatch(/books/i);
  });
});

