/*
 * A shape of its own (shared/wedding/outline.ts): which things may have one,
 * how a drawn line becomes a ring the app keeps, the rings it refuses, and
 * that `at`, `area` and the offsets always agree.
 */

import { describe, expect, it } from "vitest";
import { OUTLINE, cleanDrawn, cleanOpen, cleanTapped, inStep, outlineAllowed, ringArea, ringOf, ringTrouble, scaledOutline, simplifyRing, toOutline } from "@shared/wedding/outline";
import type { Point } from "@shared/wedding/types";

/** A hand drawn loop: an uneven circle of `n` points, a little wobble in each, around (cx, cy). */
function loop(cx: number, cy: number, r: number, n: number, wobble = 0.08): Point[] {
  const out: Point[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const k = 1 + wobble * Math.sin(i * 7.3);
    out.push({ x: cx + Math.cos(a) * r * k, y: cy + Math.sin(a) * r * 0.7 * k });
  }
  return out;
}

describe("which things may have a shape of their own", () => {
  it("lets a pond, a greywater bed, a named area, a garden and a healing whole have one", () => {
    for (const role of ["pond", "greywater", "zone", "garden", "healing"]) expect(outlineAllowed({ role })).toBe(true);
  });
  it("lets a patch of plants have one, but never a row or a single tree", () => {
    expect(outlineAllowed({ role: "berry" })).toBe(true);
    expect(outlineAllowed({ role: "great-tree" })).toBe(true);
    expect(outlineAllowed({ role: "berry", row: { x: 1, y: 1 } })).toBe(false);
    for (const role of ["family-tree", "child-tree", "companion"]) expect(outlineAllowed({ role })).toBe(false);
  });
  it("never a house, a building, a line or a gift", () => {
    for (const role of ["house", "building", "path", "creek", "swale", "work", "feast"]) expect(outlineAllowed({ role })).toBe(false);
  });
});

describe("a drawn line becomes a ring", () => {
  it("keeps a long hand drawn loop to at most the most points a ring may have, close to what was drawn", () => {
    const drawn = loop(40, 30, 12, 600);
    const ring = cleanDrawn(drawn);
    expect(ring.length).toBeGreaterThanOrEqual(OUTLINE.min);
    expect(ring.length).toBeLessThanOrEqual(OUTLINE.max);
    expect(ringTrouble(ring)).toBeNull();
    // the area it keeps is within a tenth of what the hand drew
    const kept = ringArea(toOutline(ring))!;
    const want = ringArea(toOutline(drawn))!;
    expect(Math.abs(kept - want) / want).toBeLessThan(0.1);
  });
  it("drops points that came back to the first, and points too close together", () => {
    const drawn = [...loop(10, 10, 5, 40, 0), { x: 15, y: 10.05 }, { x: 15.01, y: 10.05 }];
    const ring = cleanDrawn(drawn);
    for (let i = 1; i < ring.length; i++) expect(Math.hypot(ring[i].x - ring[i - 1].x, ring[i].y - ring[i - 1].y)).toBeGreaterThanOrEqual(OUTLINE.stepM);
    expect(Math.hypot(ring.at(-1)!.x - ring[0].x, ring.at(-1)!.y - ring[0].y)).toBeGreaterThan(OUTLINE.simplifyM);
  });
  it("ignores a point that is not a number", () => {
    const ring = cleanDrawn([{ x: 0, y: 0 }, { x: Number.NaN, y: 1 }, { x: 4, y: 0 }, { x: 4, y: 4 }, { x: 0, y: 4 }]);
    expect(ring.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true);
    expect(ring.length).toBe(4);
  });
  it("simplifies a square drawn with many points to its four corners", () => {
    const side = (a: Point, b: Point) => Array.from({ length: 10 }, (_, i) => ({ x: a.x + ((b.x - a.x) * i) / 10, y: a.y + ((b.y - a.y) * i) / 10 }));
    const sq = [...side({ x: 0, y: 0 }, { x: 6, y: 0 }), ...side({ x: 6, y: 0 }, { x: 6, y: 6 }), ...side({ x: 6, y: 6 }, { x: 0, y: 6 }), ...side({ x: 0, y: 6 }, { x: 0, y: 0 })];
    expect(simplifyRing(sq, 0.1)).toHaveLength(4);
  });
});

describe("the rings it refuses", () => {
  it("refuses fewer than three points", () => {
    expect(ringTrouble([{ x: 0, y: 0 }, { x: 5, y: 5 }])).toBe("few");
  });
  it("refuses a shape too small to see, or too thin", () => {
    expect(ringTrouble(loop(5, 5, 0.5, 20))).toBe("small");
    expect(ringTrouble([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 0.4 }, { x: 0, y: 0.4 }])).toBe("small");
  });
  it("refuses a line that crosses itself (a figure of eight)", () => {
    expect(ringTrouble([{ x: 0, y: 0 }, { x: 6, y: 6 }, { x: 6, y: 0 }, { x: 0, y: 6 }])).toBe("crosses");
  });
  it("keeps a plain loop, a bean and a square", () => {
    expect(ringTrouble(loop(5, 5, 4, 30))).toBeNull();
    expect(ringTrouble([{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 4 }, { x: 0, y: 4 }])).toBeNull();
    const bean = [{ x: 0, y: 2 }, { x: 2, y: 0 }, { x: 5, y: 1 }, { x: 4, y: 2.5 }, { x: 5, y: 4 }, { x: 2, y: 5 }];
    expect(ringTrouble(bean)).toBeNull();
  });
});

describe("at, area and the offsets agree", () => {
  it("puts at in the middle of the box, area the box, and the offsets around at", () => {
    const ring = [{ x: 10, y: 20 }, { x: 18, y: 21 }, { x: 16, y: 26 }, { x: 11, y: 25 }];
    const o = toOutline(ring);
    expect(o.at).toEqual({ x: 14, y: 23 });
    expect(o.area).toEqual({ w: 8, h: 6 });
    expect(ringOf(o)).toEqual(ring);
  });
  it("brings a thing back into step: offsets that drifted off centre are recentred, and the ring stays where it was", () => {
    const at = { x: 50, y: 50 };
    const outline = [{ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 6, y: 4 }, { x: 0, y: 4 }];
    const s = inStep({ at, outline })!;
    expect(s.at).toEqual({ x: 53, y: 52 });
    expect(s.area).toEqual({ w: 6, h: 4 });
    expect(ringOf(s)).toEqual(ringOf({ at, outline }));
    // and a thing already in step is unchanged
    expect(inStep(s)).toEqual(s);
  });
  it("has nothing to say about a thing with no outline", () => {
    expect(ringOf({ at: { x: 1, y: 1 } })).toBeNull();
    expect(inStep({ at: { x: 1, y: 1 } })).toBeNull();
    expect(ringArea({})).toBeNull();
  });
  it("counts the ground a shape truly covers, not its box", () => {
    const tri = toOutline([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 10 }]);
    expect(ringArea(tri)).toBeCloseTo(50, 5);
    expect(tri.area.w * tri.area.h).toBe(100);
  });
  it("scales a shape about its middle", () => {
    expect(scaledOutline([{ x: -2, y: 1 }, { x: 2, y: -1 }], 1.5, 2)).toEqual([{ x: -3, y: 2 }, { x: 3, y: -2 }]);
  });
});

describe("a line drawn by hand that stays open (a swale)", () => {
  it("keeps the way the hand went, simplified, at most the points a line keeps", () => {
    const drawn = Array.from({ length: 400 }, (_, i) => ({ x: i * 0.1, y: 10 + Math.sin(i / 40) * 3 + (i % 3) * 0.02 }));
    const line = cleanOpen(drawn);
    expect(line.length).toBeGreaterThanOrEqual(2);
    expect(line.length).toBeLessThanOrEqual(60);
    expect(line[0]).toEqual(drawn[0]);
    expect(line.at(-1)).toEqual(drawn.at(-1));
  });
  it("gives nothing for a dab: one point, or a line too short to be a swale", () => {
    expect(cleanOpen([{ x: 1, y: 1 }])).toEqual([]);
    expect(cleanOpen([{ x: 1, y: 1 }, { x: 1.4, y: 1.3 }])).toEqual([]);
  });
});

describe("a line tapped point by point that stays open (a swale)", () => {
  // lane 4: on main's CI (run 50214663866) a phone's three taps were all heard, and the swale kept two: the middle one,
  // a little under half a meter off the line between the others, was simplified away as if a hand had wobbled
  it("keeps every point tapped, however nearly straight they lie (the taps on main's CI)", () => {
    const taps = [{ x: 55.4, y: 45.4 }, { x: 63.3, y: 45.85 }, { x: 71.3, y: 45.4 }];
    expect(cleanTapped(taps)).toEqual(taps);
  });
  it("keeps every point of a long, nearly straight run of taps", () => {
    const taps = Array.from({ length: 8 }, (_, i) => ({ x: 10 + i * 3, y: 20 + (i % 2) * 0.2 }));
    expect(cleanTapped(taps)).toEqual(taps);
  });
  it("drops a tap on the point just tapped, as a line drawn by hand does", () => {
    expect(cleanTapped([{ x: 1, y: 1 }, { x: 1.1, y: 1 }, { x: 6, y: 1 }])).toEqual([{ x: 1, y: 1 }, { x: 6, y: 1 }]);
  });
  it("gives nothing for one point, or for points too close together to be a swale", () => {
    expect(cleanTapped([{ x: 1, y: 1 }])).toEqual([]);
    expect(cleanTapped([{ x: 1, y: 1 }, { x: 1.4, y: 1.3 }])).toEqual([]);
  });
  it("keeps at most the points a line may have", () => {
    const taps = Array.from({ length: 12 }, (_, i) => ({ x: i * 2, y: (i % 2) * 3 }));
    expect(cleanTapped(taps, 10)).toEqual(taps.slice(0, 10));
  });
});
