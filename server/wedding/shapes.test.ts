/*
 * Lane 4: a shape of its own on a stored item (`outline`): what the step
 * schema takes, what the reducer keeps (at and area in step with the ring),
 * what it refuses, how a new size or a move treats the shape, that an old
 * design is untouched to the byte, and that a public copy keeps the shape and
 * nothing else new.
 */

import { describe, expect, it } from "vitest";
import { publicCopy, planOfPublic } from "../../shared/wedding/commons";
import { insidePoint, ringArea, ringOf, toOutline } from "../../shared/wedding/outline";
import { inPoly } from "../../shared/wedding/geometry";
import { metersWalk } from "../../shared/wedding/whereGo";
import { asItemIn, runUndo, sameItems, undoPlanFor } from "../../client/src/components/wedding/plan/undo";
import { copyItem } from "../../client/src/components/wedding/plan/helpers";
import { itemFromPublic } from "../../client/src/components/wedding/journey/newBody";
import { StepError, stepSchema } from "../../shared/wedding/steps";
import type { Docs, Item, Point, Shared } from "../../shared/wedding/types";
import { itemIn, PA, run, seededWedding } from "./testkit";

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
