/*
 * Lane 4: a shape of its own on a stored item (`outline`): what the step
 * schema takes, what the reducer keeps (at and area in step with the ring),
 * what it refuses, how a new size or a move treats the shape, that an old
 * design is untouched to the byte, and that a public copy keeps the shape and
 * nothing else new.
 */

import { describe, expect, it } from "vitest";
import { publicCopy, planOfPublic } from "../../shared/wedding/commons";
import { ringArea, ringOf } from "../../shared/wedding/outline";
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
