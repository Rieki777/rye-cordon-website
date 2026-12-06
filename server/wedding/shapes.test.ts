/*
 * Lane 4: a shape of its own on a stored item (`outline`): what the step
 * schema takes, what the reducer keeps (at and area in step with the ring),
 * what it refuses, how a new size or a move treats the shape, that an old
 * design is untouched to the byte, and that a public copy keeps the shape and
 * nothing else new.
 */

import { readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";
import { publicCopy, planOfPublic } from "../../shared/wedding/commons";
import { insidePoint, ringArea, ringOf, toOutline } from "../../shared/wedding/outline";
import { inPoly } from "../../shared/wedding/geometry";
import { metersWalk, myThings } from "../../shared/wedding/whereGo";
import { viewFor } from "../../shared/wedding/view";
import { healingMadeOnTheDay } from "../../shared/wedding/healing";
import { healingWords, HEALING_PARTNERS } from "../../shared/wedding/healingPartners";
import { plantingSplit } from "../../client/src/components/wedding/day/logic";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import MapKey, { PartnerHealingKey } from "../../client/src/components/wedding/map/MapKey";
import { asItemIn, landBack, runLandUndo, runUndo, sameItems, undoPlanFor } from "../../client/src/components/wedding/plan/undo";
import { copyItem, edgeWords, paletteFor, placeChoiceItem, type Choice } from "../../client/src/components/wedding/plan/helpers";
import { itemFromPublic } from "../../client/src/components/wedding/journey/newBody";
import { StepError, stepSchema } from "../../shared/wedding/steps";
import type { Docs, Item, Point, Shared } from "../../shared/wedding/types";
import { ELDER, GUEST, hh, itemIn, makeCtx, PA, run, seededWedding } from "./testkit";
const h = React.createElement;

const code = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    if (e instanceof StepError) return e.message.replace(": ", " ");
    throw e;
  }
  return "no error";
};

/** a bean drawn around (30, 40), as offsets from a spot that is not its middle (the reducer recentres it) */
const BEAN: Point[] = [
  { x: 0, y: 2 },
  { x: 4, y: -1 },
  { x: 10, y: 0 },
  { x: 9, y: 4 },
  { x: 11, y: 8 },
  { x: 4, y: 9 },
];
const shapedPond = (over: Record<string, unknown> = {}) => itemIn({ role: "pond", label: "the pond", at: { x: 30, y: 40 }, area: { w: 4, h: 4 }, outline: BEAN, gift: { open: false }, ...over } as never);

function added(docs: Docs, item: unknown): { docs: Docs; it: Item } {
  const r = run(docs, { step: "item.add", item }, PA);
  return { docs: r.docs, it: r.docs.plan.items.find((i) => i.id === r.id)! };
}

describe("the step schema", () => {
  it("takes a ring of three to 64 offsets, and nothing else", () => {
    const ok = (outline: unknown) => stepSchema.safeParse({ step: "item.add", item: { ...shapedPond(), outline } }).success;
    expect(ok(BEAN)).toBe(true);
    expect(ok(BEAN.slice(0, 2))).toBe(false);
    expect(ok(Array.from({ length: 65 }, (_, i) => ({ x: Math.cos(i / 10), y: Math.sin(i / 10) })))).toBe(false);
    expect(ok([{ x: 0, y: 0 }, { x: Number.NaN, y: 1 }, { x: 1, y: 1 }])).toBe(false);
    expect(ok([{ x: 0, y: 0 }, { x: 5000, y: 1 }, { x: 1, y: 1 }])).toBe(false);
    expect(ok("a circle")).toBe(false);
  });
});

describe("the reducer keeps a shape", () => {
  it("recentres the ring: at is the middle of its box, area the box, and the ring stays where it was drawn", () => {
    const { it } = added(seededWedding().docs, shapedPond());
    expect(it.at).toEqual({ x: 35.5, y: 44 });
    expect(it.area).toEqual({ w: 11, h: 10 });
    expect(ringOf(it)).toEqual(BEAN.map((p) => ({ x: 30 + p.x, y: 40 + p.y })));
  });
  it("refuses a shape on a thing that may not have one, a ring that crosses itself, and one too small", () => {
    const { docs } = seededWedding();
    expect(code(() => run(docs, { step: "item.add", item: itemIn({ role: "house", label: "the house", outline: BEAN } as never) }, PA))).toBe("bad outline role");
    const eight = [{ x: 0, y: 0 }, { x: 6, y: 6 }, { x: 6, y: 0 }, { x: 0, y: 6 }];
    expect(code(() => run(docs, { step: "item.add", item: shapedPond({ outline: eight }) }, PA))).toBe("bad outline crosses");
    const crumb = [{ x: 0, y: 0 }, { x: 0.5, y: 0 }, { x: 0.3, y: 0.4 }];
    expect(code(() => run(docs, { step: "item.add", item: shapedPond({ outline: crumb }) }, PA))).toBe("bad outline small");
  });
  it("lets a patch of plants and a healing whole have one", () => {
    const { docs } = seededWedding();
    expect(added(docs, itemIn({ role: "berry", plantId: "blueberry", label: "the blueberries", at: { x: 20, y: 20 }, area: { w: 4, h: 4 }, outline: BEAN, qty: 12 } as never)).it.outline).toHaveLength(6);
    expect(added(docs, itemIn({ role: "healing", label: "the healing whole", at: { x: 60, y: 60 }, area: { w: 4, h: 4 }, outline: BEAN, gift: { open: false } } as never)).it.outline).toHaveLength(6);
  });
  it("moves a shape whole with its spot, stretches it to a new size, and replaces it with a new one", () => {
    let { docs, it } = added(seededWedding().docs, shapedPond());
    const ring = ringOf(it)!;
    docs = run(docs, { step: "item.update", id: it.id, patch: { at: { x: it.at!.x + 5, y: it.at!.y - 3 } } }, PA).docs;
    const moved = docs.plan.items.find((i) => i.id === it.id)!;
    expect(ringOf(moved)).toEqual(ring.map((p) => ({ x: p.x + 5, y: p.y - 3 })));
    docs = run(docs, { step: "item.update", id: it.id, patch: { area: { w: 22, h: 5 } } }, PA).docs;
    const big = docs.plan.items.find((i) => i.id === it.id)!;
    expect(big.area).toEqual({ w: 22, h: 5 });
    expect(big.at).toEqual(moved.at);
    expect(ringArea(big)!).toBeCloseTo(ringArea(moved)! * 2 * 0.5, 5);
    const square = [{ x: -2, y: -2 }, { x: 2, y: -2 }, { x: 2, y: 2 }, { x: -2, y: 2 }];
    docs = run(docs, { step: "item.update", id: it.id, patch: { outline: square } }, PA).docs;
    const again = docs.plan.items.find((i) => i.id === it.id)!;
    expect(again.outline).toEqual(square);
    expect(again.area).toEqual({ w: 4, h: 4 });
    ({ it } = { it: again });
  });
  it("drops the shape when the thing becomes one that may not have one", () => {
    let { docs, it } = added(seededWedding().docs, shapedPond({ role: "zone", label: "the wild corner" }));
    docs = run(docs, { step: "item.update", id: it.id, patch: { role: "garden" } }, PA).docs;
    expect(docs.plan.items.find((i) => i.id === it.id)!.outline).toHaveLength(6);
    docs = run(docs, { step: "item.update", id: it.id, patch: { role: "house" } }, PA).docs;
    expect(docs.plan.items.find((i) => i.id === it.id)!.outline).toBeUndefined();
  });
});

describe("an old design", () => {
  it("is untouched to the byte: no step adds a shape to a thing that had none", () => {
    const { docs, ids } = seededWedding();
    const before = JSON.stringify(docs.plan.items);
    const r = run(docs, { step: "item.update", id: ids.pear, patch: { label: "the old pear" } }, PA);
    const after = r.docs.plan.items.map((i) => (i.id === ids.pear ? { ...i, label: "the pear", touchedAt: docs.plan.items.find((x) => x.id === ids.pear)!.touchedAt, touchedBy: docs.plan.items.find((x) => x.id === ids.pear)!.touchedBy } : i));
    expect(JSON.stringify(after)).toBe(before);
    expect(JSON.stringify(r.docs.plan.items)).not.toContain("outline");
  });
});

describe("a public copy", () => {
  const shared: Shared = { id: "abcdefghijkl", title: "Hill Farm", picture: false, at: "2026-11-25T10:00:00.000Z", renewedAt: "2026-11-25T10:00:00.000Z" };
  it("keeps the shape, and nothing else that was not there before", () => {
    const { docs } = seededWedding();
    const { docs: withShape, it } = added(docs, shapedPond());
    const noShape = structuredClone(withShape);
    delete noShape.plan.items.find((i) => i.id === it.id)!.outline;
    const a = publicCopy(withShape, shared);
    const b = publicCopy(noShape, shared);
    const shaped = a.items.find((p) => p.label === "the pond" && p.outline)!;
    expect(shaped.outline).toEqual(it.outline);
    // take the shape away from the copy, and the two copies are the same
    const stripped = { ...a, items: a.items.map((p) => (p === shaped ? (({ outline: _o, ...rest }) => rest)(p) : p)) };
    expect(JSON.stringify(stripped)).toBe(JSON.stringify(b));
    // and the map of the public copy draws it again
    expect(planOfPublic(a).items.find((i) => i.label === "the pond" && i.outline)?.outline).toEqual(it.outline);
  });
  it("of an old design has no shape in it at all", () => {
    expect(JSON.stringify(publicCopy(seededWedding().docs, shared))).not.toContain("outline");
  });
});

describe("review fixes (lane 4, PR 62)", () => {
  it("keeps every point of a hostile ring on the land, and its box within the land", () => {
    const { docs } = seededWedding();
    const land = docs.plan.land;
    const hostile = [{ x: -5, y: -5 }, { x: 1900, y: 0 }, { x: 0, y: 1900 }];
    const { it } = added(docs, shapedPond({ at: { x: 10, y: 10 }, outline: hostile }));
    for (const p of ringOf(it)!) {
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(land.widthM);
      expect(p.y).toBeLessThanOrEqual(land.depthM);
    }
    expect(it.area!.w).toBeLessThanOrEqual(land.widthM);
    expect(it.area!.h).toBeLessThanOrEqual(land.depthM);
  });
  it("moves a shape that fits back onto the land whole, keeping its shape, when it is drawn or moved past the edge", () => {
    const { docs } = seededWedding();
    const land = docs.plan.land;
    const { docs: d1, it } = added(docs, shapedPond({ at: { x: land.widthM - 2, y: 30 } }));
    expect(Math.max(...ringOf(it)!.map((p) => p.x))).toBeLessThanOrEqual(land.widthM);
    expect(it.area).toEqual({ w: 11, h: 10 });
    const moved = run(d1, { step: "item.update", id: it.id, patch: { at: { x: 1, y: 1 } } }, PA).docs.plan.items.find((i) => i.id === it.id)!;
    expect(Math.min(...ringOf(moved)!.map((p) => p.x))).toBeGreaterThanOrEqual(0);
    expect(Math.min(...ringOf(moved)!.map((p) => p.y))).toBeGreaterThanOrEqual(0);
    expect(moved.outline).toEqual(it.outline);
  });
  it("takes a shape away with outline null, so a first shape can be undone back to an oval", () => {
    let { docs, it } = added(seededWedding().docs, shapedPond());
    docs = run(docs, { step: "item.update", id: it.id, patch: { outline: null, area: { w: 4, h: 4 } } }, PA).docs;
    const back = docs.plan.items.find((i) => i.id === it.id)!;
    expect(back.outline).toBeUndefined();
    expect(back.area).toEqual({ w: 4, h: 4 });
    expect(stepSchema.safeParse({ step: "item.update", id: it.id, patch: { outline: null } }).success).toBe(true);
  });
  it("puts a redrawn shape where it was drawn, whatever the thing's spot is now (its spot is sent with it)", () => {
    let { docs, it } = added(seededWedding().docs, shapedPond());
    // the partner moves it meanwhile
    docs = run(docs, { step: "item.update", id: it.id, patch: { at: { x: 70, y: 70 } } }, PA).docs;
    const drawn = [{ x: 20, y: 20 }, { x: 30, y: 21 }, { x: 28, y: 29 }, { x: 19, y: 27 }];
    const s = toOutline(drawn);
    docs = run(docs, { step: "item.update", id: it.id, patch: { at: s.at, outline: s.outline } }, PA).docs;
    expect(ringOf(docs.plan.items.find((i) => i.id === it.id)!)).toEqual(drawn);
  });
  it("a crescent's spot to walk to is inside it, not the dry middle of its box", () => {
    const crescent: Point[] = [];
    for (let i = 0; i <= 12; i++) crescent.push({ x: 50 + 20 * Math.cos(Math.PI * (i / 12)), y: 50 - 20 * Math.sin(Math.PI * (i / 12)) });
    for (let i = 12; i >= 0; i--) crescent.push({ x: 50 + 14 * Math.cos(Math.PI * (i / 12)), y: 50 - 12 * Math.sin(Math.PI * (i / 12)) });
    const s = toOutline(crescent);
    const p = insidePoint(s)!;
    expect(inPoly(s.at, crescent)).toBe(false);
    expect(inPoly(p, crescent)).toBe(true);
    const plan = { items: [{ id: "p", role: "pond", label: "the crescent pond", ...s, qty: 1, when: "day", gift: { open: false } }], land: { gate: { x: 50, y: 99 }, upIs: "N" } } as never;
    expect(metersWalk((plan as { items: Item[] }).items[0], (plan as { land: never }).land)).not.toBe(metersWalk({ at: s.at } as Item, (plan as { land: never }).land));
  });
});

describe("undo and copies keep the shape (lane 4, PR 62)", () => {
  const base = () => added(seededWedding().docs, shapedPond({ role: "zone", label: "the wild corner" }));
  it("undo of a first shape sends it back to the oval it was, at its old size", () => {
    const { docs } = seededWedding();
    const { docs: d1, it: oval } = added(docs, itemIn({ role: "pond", label: "the pond", at: { x: 40, y: 40 }, area: { w: 6, h: 5 }, gift: { open: false } } as never));
    const d2 = run(d1, { step: "item.update", id: oval.id, patch: { outline: BEAN } }, PA).docs;
    const p = undoPlanFor(d1.plan.items, d2.plan.items);
    const patch = p.changed.find((c) => c.id === oval.id)!.patch as Record<string, unknown>;
    expect(patch.outline).toBeNull();
    const d3 = run(d2, { step: "item.update", id: oval.id, patch }, PA).docs;
    const back = d3.plan.items.find((i) => i.id === oval.id)!;
    expect(back.outline).toBeUndefined();
    expect(back.area).toEqual({ w: 6, h: 5 });
    expect(back.at).toEqual(oval.at);
  });
  it("undo of a redraw puts the old shape back, and the two are told apart", () => {
    let { docs, it } = base();
    const before = docs.plan.items;
    docs = run(docs, { step: "item.update", id: it.id, patch: { outline: [{ x: -3, y: -3 }, { x: 3, y: -3 }, { x: 3, y: 3 }, { x: -3, y: 3 }] } }, PA).docs;
    expect(sameItems(before, docs.plan.items)).toBe(false);
    const patch = undoPlanFor(before, docs.plan.items).changed.find((c) => c.id === it.id)!.patch;
    const back = run(docs, { step: "item.update", id: it.id, patch }, PA).docs.plan.items.find((i) => i.id === it.id)!;
    expect(ringOf(back)).toEqual(ringOf(it));
  });
  it("undo of a removal brings the shape back, not an oval", async () => {
    const { docs, it } = base();
    const after = docs.plan.items.filter((i) => i.id !== it.id);
    const sent: { step: string; item?: { outline?: Point[] } }[] = [];
    await runUndo(undoPlanFor(docs.plan.items, after), after, async (s) => {
      sent.push(s as never);
      return { id: "back01" };
    });
    expect(sent[0].item?.outline).toEqual(it.outline);
    expect(asItemIn(it).outline).toEqual(it.outline);
  });
  it("Duplicate and More like this keep the shape, and a home its look", () => {
    const { it } = base();
    const copy = copyItem(it, { x: 60, y: 60 }, { widthM: 100, depthM: 100 })!;
    expect(copy.outline).toEqual(it.outline);
    const home = { ...it, role: "house", look: "earthship", outline: undefined } as Item;
    expect(copyItem(home, { x: 20, y: 20 }, { widthM: 100, depthM: 100 })!.look).toBe("earthship");
  });
  it("a shared design taken as one's own keeps its shapes", () => {
    const shared: Shared = { id: "abcdefghijkl", title: "Hill Farm", picture: false, at: "2026-11-25T10:00:00.000Z", renewedAt: "2026-11-25T10:00:00.000Z" };
    const { docs, it } = base();
    const pub = publicCopy(docs, shared).items.find((p) => p.label === it.label)!;
    expect(itemFromPublic(pub).outline).toEqual(it.outline);
  });
});

describe("what others receive (lane 4, PR 62 second review)", () => {
  const crescentRing = (): Point[] => {
    const out: Point[] = [];
    for (let i = 0; i <= 12; i++) out.push({ x: 50 + 20 * Math.cos(Math.PI * (i / 12)), y: 50 - 20 * Math.sin(Math.PI * (i / 12)) });
    for (let i = 12; i >= 0; i--) out.push({ x: 50 + 14 * Math.cos(Math.PI * (i / 12)), y: 50 - 12 * Math.sin(Math.PI * (i / 12)) });
    return out;
  };
  function design() {
    const { docs, ids } = seededWedding();
    const s = toOutline(crescentRing());
    let d = run(docs, { step: "item.add", item: itemIn({ role: "pond", label: "the crescent pond", at: s.at, area: s.area, outline: s.outline, gift: { open: true } } as never) }, PA);
    const pond = d.docs.plan.items.find((i) => i.id === d.id)!;
    // its own id counter: each run starts one afresh, and two items must not share an id
    d = run(d.docs, { step: "item.add", item: itemIn({ role: "house", label: "the earth house", at: { x: 80, y: 20 }, look: "earthship", gift: { open: false } } as never) }, PA, makeCtx(970));
    return { docs: d.docs, ids, pond };
  }
  it("a household, a guest by the open link and an elder each receive the shape and the home's look", () => {
    const { docs, ids, pond } = design();
    for (const actor of [hh(ids.hhA), GUEST, ELDER]) {
      const v = viewFor(docs, actor);
      const got = v.plan.items.find((i) => i.id === pond.id);
      expect(got?.outline, `${actor.role} lost the shape`).toEqual(pond.outline);
      expect(v.plan.items.find((i) => i.label === "the earth house")?.look, `${actor.role} lost the look`).toBe("earthship");
    }
  });
  it("a guest's directions to the crescent they promised go to a point inside it, worked out on their own view", () => {
    const { docs, ids, pond } = design();
    const v = viewFor(docs, hh(ids.hhA));
    const claim = { id: "c1", itemId: pond.id, qty: 1, name: "Ama", createdAt: "2026-11-25T10:00:00.000Z" };
    const mine = myThings(v.plan, v.day, [claim as never]);
    const thing = mine.day.find((t) => t.item.id === pond.id)!;
    const inside = insidePoint(v.plan.items.find((i) => i.id === pond.id)!)!;
    expect(inPoly(inside, crescentRing())).toBe(true);
    expect(thing.meters).toBe(metersWalk({ at: inside } as Item, v.plan.land));
    expect(thing.meters).not.toBe(metersWalk({ at: pond.at } as Item, v.plan.land));
  });
  it("keeps the partners' words in one module that only the partners' design stage imports, so a public page's JavaScript never holds them", () => {
    const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : /\.(ts|tsx)$/.test(e.name) ? [join(dir, e.name)] : []));
    const root = join(__dirname, "..", "..");
    const all = [...files(join(root, "client", "src")), ...files(join(root, "shared"))];
    const rel = (f: string) => relative(root, f).split(sep).join("/");
    // the code, not its comments: a build keeps no comment
    const uncommented = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\s\/\/ .*$/gm, "");
    expect(all.filter((f) => /humanure/i.test(uncommented(f))).map(rel)).toEqual(["shared/wedding/healingPartners.ts"]);
    expect(all.filter((f) => /healingPartners"/.test(readFileSync(f, "utf8"))).map(rel).sort()).toEqual([
      "client/src/components/wedding/plan/DesignStage.tsx",
      "client/src/components/wedding/plan/ListView.tsx",
      "client/src/components/wedding/plan/ViewControls.tsx",
    ]);
  });

  it("names humanure only to the partners: no other view, printed key or public copy of a design with a healing whole does", () => {
    const { docs, ids } = seededWedding();
    const d = run(docs, { step: "item.add", item: itemIn({ role: "healing", label: "the healing whole", at: { x: 40, y: 60 }, area: { w: 4, h: 4 }, outline: BEAN, gift: { open: false } } as never) }, PA).docs;
    for (const actor of [hh(ids.hhA), GUEST, ELDER]) expect(JSON.stringify(viewFor(d, actor))).not.toMatch(/humanure/i);
    const shared: Shared = { id: "abcdefghijkl", title: "Hill Farm", picture: false, at: "2026-11-25T10:00:00.000Z", renewedAt: "2026-11-25T10:00:00.000Z" };
    expect(JSON.stringify(publicCopy(d, shared))).not.toMatch(/humanure/i);
    // the map key: told softly on every printed page and public page, in the partners' own words only on their design stage
    const plan = d.plan;
    expect(renderToStaticMarkup(h(MapKey, { plan, ink: true }))).not.toMatch(/humanure/i);
    expect(renderToStaticMarkup(h(MapKey, { plan }))).toMatch(/healing whole: native trees planted close around a compost pit/i);
    // the key holds none of the partners' words itself: they reach it from the partners' design stage only
    expect(renderToStaticMarkup(h(MapKey, { plan, forPartners: true }))).not.toMatch(/humanure/i);
    expect(renderToStaticMarkup(h(PartnerHealingKey.Provider, { value: HEALING_PARTNERS.key }, h(MapKey, { plan, forPartners: true })))).toMatch(/humanure/i);
    expect(renderToStaticMarkup(h(PartnerHealingKey.Provider, { value: HEALING_PARTNERS.key }, h(MapKey, { plan })))).not.toMatch(/humanure/i);
    expect(healingWords(false).about).not.toMatch(/humanure/i);
    expect(healingWords(true).about).toMatch(/humanure and compost/);
  });
});

describe("a smaller frame (lane 4, PR 62 second review)", () => {
  it("keeps every shape of its own on the land when the land's frame shrinks, even one larger than the new frame", () => {
    const { docs } = seededWedding();
    const big = [{ x: -30, y: -25 }, { x: 30, y: -27 }, { x: 32, y: 25 }, { x: -28, y: 26 }];
    const { docs: d1, it } = added(docs, shapedPond({ role: "zone", label: "the wide meadow", at: { x: 50, y: 50 }, outline: big }));
    // the frame alone shrinks (no line to squeeze)
    const d2 = run(run(d1, { step: "land.set", boundary: null }, PA, makeCtx(980)).docs, { step: "land.set", widthM: 40, depthM: 40 }, PA, makeCtx(990)).docs;
    const moved = d2.plan.items.find((i) => i.id === it.id)!;
    // it keeps a shape of its own: the frame had room for it, so nothing is dropped
    expect(moved.outline?.length).toBeGreaterThanOrEqual(3);
    for (const p of ringOf(moved)!) {
      expect(p.x).toBeLessThanOrEqual(40);
      expect(p.y).toBeLessThanOrEqual(40);
    }
    expect(moved.area!.w).toBeLessThanOrEqual(40);
  });

  it("a shape a much smaller frame can no longer hold goes back to its plain shape, I say so by name, and Undo brings the shape back", async () => {
    const { docs } = seededWedding();
    // a long thin shape across the land: squeezed into a small frame it leaves no room inside it
    const thin = [{ x: -40, y: -40 }, { x: -39, y: -41 }, { x: 40, y: 39 }, { x: 39, y: 40 }];
    const { docs: d1, it } = added(docs, shapedPond({ role: "zone", label: "the long walk", at: { x: 50, y: 50 }, area: { w: 81, h: 81 }, outline: thin }));
    const open = run(d1, { step: "land.set", boundary: null }, PA, makeCtx(1010)).docs;
    const step = { step: "land.set" as const, widthM: 6, depthM: 6 };
    const d2 = run(open, step, PA, makeCtx(1020)).docs;
    const after = d2.plan.items.find((i) => i.id === it.id)!;
    expect(after.outline).toBeUndefined();
    expect(after.area!.w).toBeLessThanOrEqual(6);
    const said = edgeWords(open.plan, d2.plan);
    expect(said).toContain("The land became too small for the shape you drew for the long walk, so I drew it in its plain shape again. Undo brings its shape back.");
    expect(said).not.toMatch(/[–—!]|wedding/);
    // the design stage's Undo of a land change: the frame and the shape come back as they were
    let d = d2;
    const r = await runLandUndo({ added: [], removed: [], changed: [], ties: [], land: landBack(open.plan.land, step)!, before: open.plan.items, after: d2.plan.items }, d.plan.items, async (s) => {
      try {
        d = run(d, s, PA, makeCtx(1030 + Math.floor(Math.random() * 1000))).docs;
        return {};
      } catch {
        return null;
      }
    }, async () => d.plan.items);
    expect(r.refused).toBe(false);
    expect(d.plan.land.widthM).toBe(open.plan.land.widthM);
    const back = d.plan.items.find((i) => i.id === it.id)!;
    expect(back.outline).toEqual(open.plan.items.find((i) => i.id === it.id)!.outline);
    expect(back.at).toEqual(open.plan.items.find((i) => i.id === it.id)!.at);
  });
  it("a thing of the same name that only moved is still said, when another of that name lost its shape (review of PR 74)", () => {
    const { docs } = seededWedding();
    const thin = [{ x: -40, y: -40 }, { x: -39, y: -41 }, { x: 40, y: 39 }, { x: 39, y: 40 }];
    const { docs: d1 } = added(docs, shapedPond({ role: "zone", label: "the long walk", at: { x: 50, y: 50 }, area: { w: 81, h: 81 }, outline: thin }));
    // a plain one of the same name, out where a much smaller frame leaves it: it is only moved in
    const d2 = run(d1, { step: "item.add", item: itemIn({ role: "zone", label: "the long walk", at: { x: 30, y: 30 }, area: { w: 2, h: 2 }, gift: { open: false } } as never) }, PA, makeCtx(1105)).docs;
    expect(d2.plan.items.filter((i) => i.label === "the long walk").length).toBe(2);
    const open = run(d2, { step: "land.set", boundary: null }, PA, makeCtx(1110)).docs;
    const d3 = run(open, { step: "land.set", widthM: 6, depthM: 6 }, PA, makeCtx(1120)).docs;
    const said = edgeWords(open.plan, d3.plan);
    expect(said).toContain("so I drew it in its plain shape again");
    // the seeded wedding moves four of its own in; the plain long walk makes five (the list is shortened after two names)
    expect(said).toContain("I moved the pear, the apple and 3 more inside the line.");
  });

});

describe("R-21: a healing whole is never a gift (made together on the day)", () => {
  const heal = (over: Record<string, unknown> = {}) => itemIn({ role: "healing", label: "the healing whole", at: { x: 40, y: 60 }, area: { w: 7, h: 5 }, outline: BEAN, gift: { open: false }, ...over } as never);
  const refused = (f: () => unknown) => {
    try {
      f();
    } catch (e) {
      // the rule's own refusal, not any other that a step might meet first
      return e instanceof StepError && e.message === "not-allowed: healing-whole";
    }
    return false;
  };
  it("the server refuses to add one open as a gift, to open one, and to turn an open gift into one", () => {
    const { docs } = seededWedding();
    expect(refused(() => run(docs, { step: "item.add", item: heal({ gift: { open: true } }) }, PA))).toBe(true);
    const { docs: d1, it } = added(docs, heal());
    expect(it.gift.open).toBe(false);
    expect(refused(() => run(d1, { step: "item.update", id: it.id, patch: { gift: { open: true } } }, PA))).toBe(true);
    const zone = itemIn({ role: "zone", label: "a meeting place", at: { x: 70, y: 30 }, area: { w: 6, h: 6 }, gift: { open: true } } as never);
    const { docs: d2, it: z } = added(docs, zone);
    expect(refused(() => run(d2, { step: "item.update", id: z.id, patch: { role: "healing" } }, PA))).toBe(true);
    // its other fields still change as ever
    expect(run(d1, { step: "item.update", id: it.id, patch: { label: "our healing whole" } }, PA).docs.plan.items.find((i) => i.id === it.id)!.label).toBe("our healing whole");
  });
  it("a claim on one is refused, even on one old data left open; opening the first planting's gifts leaves it closed", () => {
    const { docs } = seededWedding();
    const { docs: d1, it } = added(docs, heal());
    expect(refused(() => run(d1, { step: "claim.add", itemId: it.id, qty: 1, name: "Ana" }, GUEST))).toBe(true);
    const old = structuredClone(d1);
    old.plan.items.find((i) => i.id === it.id)!.gift.open = true;
    expect(refused(() => run(old, { step: "claim.add", itemId: it.id, qty: 1, name: "Ana" }, GUEST))).toBe(true);
    // a step that leaves an old open one as it was is not refused for it
    expect(run(old, { step: "plan.name", name: "Hill Farm" } as never, PA).docs.plan.items.find((i) => i.id === it.id)!.gift.open).toBe(true);
    // an offer a guest made cannot be placed on it either: placing an offer makes a claim
    const offered = run(d1, { step: "offer.add", name: "Ana", text: "I could bring a spade" } as never, GUEST);
    expect(refused(() => run(offered.docs, { step: "offer.place", id: offered.id, itemId: it.id } as never, PA))).toBe(true);
    const opened = run(d1, { step: "gifts.openFirst" }, PA).docs;
    expect(opened.plan.items.find((i) => i.id === it.id)!.gift.open).toBe(false);
  });
  it("a thing a guest is bringing, or an offer was placed on, cannot become one: not with its gift closed in the same step, nor after", () => {
    const { docs } = seededWedding();
    const zone = itemIn({ role: "zone", label: "a meeting place", at: { x: 70, y: 30 }, area: { w: 6, h: 6 }, gift: { open: true } } as never);
    const { docs: d1, it: z } = added(docs, zone);
    const claimed = run(d1, { step: "claim.add", itemId: z.id, qty: 1, name: "Ana" }, GUEST).docs;
    expect(refused(() => run(claimed, { step: "item.update", id: z.id, patch: { role: "healing", gift: { open: false } } }, PA))).toBe(true);
    const closed = run(claimed, { step: "item.update", id: z.id, patch: { gift: { open: false } } }, PA).docs;
    expect(refused(() => run(closed, { step: "item.update", id: z.id, patch: { role: "healing" } }, PA))).toBe(true);
    // an offer placed on it holds it too
    const offered = run(d1, { step: "offer.add", name: "Ana", text: "I could bring a spade" } as never, GUEST);
    const placed = run(offered.docs, { step: "offer.place", id: offered.id, itemId: z.id } as never, PA).docs;
    expect(refused(() => run(placed, { step: "item.update", id: z.id, patch: { role: "healing", gift: { open: false } } }, PA))).toBe(true);
    // once what it made is let go, nobody is bringing it
    const madeClaim = placed.circle.claims.find((c) => c.itemId === z.id && !c.releasedAt)!;
    const letGo = run(placed, { step: "claim.release", id: madeClaim.id }, PA).docs;
    expect(run(letGo, { step: "item.update", id: z.id, patch: { role: "healing", gift: { open: false } } }, PA).docs.plan.items.find((i) => i.id === z.id)!.role).toBe("healing");
    // with nobody bringing it, it becomes one as before
    const free = run(d1, { step: "item.update", id: z.id, patch: { role: "healing", gift: { open: false } } }, PA).docs;
    expect(free.plan.items.find((i) => i.id === z.id)!.role).toBe("healing");
  });
  it("no view offers it as a gift, and on the day it stands with the places made that day", () => {
    const { docs, ids } = seededWedding();
    const { docs: d1, it } = added(docs, heal());
    for (const actor of [hh(ids.hhA), GUEST, ELDER, PA]) {
      const v = viewFor(d1, actor);
      const mine = v.plan.items.find((i) => i.id === it.id);
      if (mine) expect(mine.gift?.open ?? false, actor.role).toBe(false);
    }
    expect(plantingSplit(d1.plan, d1.day).places.some((r) => r.item.id === it.id)).toBe(true);
    expect(healingMadeOnTheDay("wedding").short).toBe("Made together on the wedding day");
    expect(healingMadeOnTheDay("land").short).toBe("Made together on the planting day");
  });
});

describe("a place chosen from the palette (placeChoiceItem): the map and the List view place through it", () => {
  it("the family grove is the grove, a home keeps its look; the grove is offered only to a design with none", () => {
    const p = seededWedding().docs.plan;
    const entries = (hasGrove: boolean) => paletteFor(p.land, "wedding", { hasGrove }).flatMap((g) => g.entries);
    const at = { x: 50, y: 50 };
    const place = (key: string) => entries(false).find((e) => e.key === key)!.choice as Extract<Choice, { kind: "place" }>;
    const grove = placeChoiceItem(place("place:grove"), at, p);
    expect(grove.role).toBe("zone");
    expect(grove.grove).toBe(true);
    expect(placeChoiceItem(place("home:earthship"), at, p).look).toBe("earthship");
    expect(entries(true).some((e) => e.key === "place:grove")).toBe(false);
  });
});
