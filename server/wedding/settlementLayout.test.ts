/*
 * The settlement's map (lane SETTLE): where each land sits around the common
 * clearing, and which names fit. Pure: no overlaps from 2 to 30 domains (and
 * past), shapes kept, the clearing open in the middle, the same picture for
 * the same domains, and names that never collide.
 */

import { describe, expect, it } from "vitest";
import { boxOf, LAYOUT, layoutSettlement, placeNames, type LayoutInput, type NameBox } from "../../shared/wedding/settlementLayout";

/** a steady mix of lands: a hectare, a quarter acre, a yard, long ones and tall ones */
function lands(n: number, seed = 1): LayoutInput[] {
  let s = seed;
  const rnd = () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  const kinds = [
    { w: 120, d: 85, a: 10000 },
    { w: 40, d: 25, a: 1012 },
    { w: 14, d: 10, a: 140 },
    { w: 300, d: 60, a: 18000 },
    { w: 20, d: 70, a: 1400 },
  ];
  return Array.from({ length: n }, (_, i) => {
    const k = kinds[Math.floor(rnd() * kinds.length)];
    const f = 0.7 + rnd() * 0.6;
    return { id: `d${String(i).padStart(3, "0")}xxxxx`.slice(0, 10), w: k.w * f, d: k.d * f, areaM2: k.a * f * f };
  });
}

const rectsOverlap = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe("laying out a settlement", () => {
  for (const n of [1, 2, 3, 5, 6, 7, 12, 18, 19, 30, 40]) {
    it(`places ${n} domains with no overlaps and the clearing open`, () => {
      for (const seed of [1, 7, 42]) {
        const L = layoutSettlement(lands(n, seed));
        expect(L.cells).toHaveLength(n);
        // each land and its name line, as a rectangle
        const rects = L.cells.map((c) => ({ x: c.x, y: c.y, w: c.w, h: c.h + LAYOUT.label }));
        for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) expect(rectsOverlap(rects[i], rects[j]), `${n}:${seed}:${i}-${j}`).toBe(false);
        // the circles around each land stand clear of one another too
        for (let i = 0; i < L.cells.length; i++)
          for (let j = i + 1; j < L.cells.length; j++) {
            const a = L.cells[i];
            const b = L.cells[j];
            const ac = { x: a.labelX, y: a.y + (a.h + LAYOUT.label) / 2 };
            const bc = { x: b.labelX, y: b.y + (b.h + LAYOUT.label) / 2 };
            expect(Math.hypot(ac.x - bc.x, ac.y - bc.y)).toBeGreaterThanOrEqual(a.r + b.r - 0.05);
          }
        // the clearing: no land's circle reaches into it
        for (const c of L.cells) {
          const mid = { x: c.labelX, y: c.y + (c.h + LAYOUT.label) / 2 };
          expect(Math.hypot(mid.x - L.clearing.cx, mid.y - L.clearing.cy)).toBeGreaterThanOrEqual(L.clearing.r + c.r);
        }
        // everything inside the picture
        for (const r of rects) {
          expect(r.x).toBeGreaterThanOrEqual(0);
          expect(r.y).toBeGreaterThanOrEqual(0);
          expect(r.x + r.w).toBeLessThanOrEqual(L.width + 0.01);
          expect(r.y + r.h).toBeLessThanOrEqual(L.height + 0.01);
        }
      }
    });
  }

  it("keeps each land's shape: its own ratio of width to depth (the map itself keeps a stranger one inside its box)", () => {
    const L = layoutSettlement(lands(12, 3));
    for (const [i, c] of L.cells.entries()) {
      const it = lands(12, 3)[i];
      expect(c.w / c.h).toBeCloseTo(it.w / it.d, 1);
    }
  });

  it("draws a yard smaller than a hectare, but never a speck", () => {
    const yard = boxOf({ w: 14, d: 10, areaM2: 140 });
    const hectare = boxOf({ w: 120, d: 85, areaM2: 10000 });
    expect(Math.max(yard.w, yard.h)).toBeLessThan(Math.max(hectare.w, hectare.h));
    expect(Math.max(yard.w, yard.h)).toBeGreaterThanOrEqual(LAYOUT.minSide);
    expect(Math.max(hectare.w, hectare.h)).toBeLessThanOrEqual(LAYOUT.maxSide);
  });

  it("is stable: the same domains give the same picture, and a new neighbor takes the next place", () => {
    const five = lands(5, 9);
    expect(layoutSettlement(five)).toEqual(layoutSettlement(structuredClone(five)));
    const six = [...five, lands(6, 9)[5]];
    const a = layoutSettlement(five);
    const b = layoutSettlement(six);
    expect(b.cells.slice(0, 5).map((c) => c.id)).toEqual(a.cells.map((c) => c.id));
    expect(b.cells.slice(0, 5).every((c) => c.ring === 1)).toBe(true);
  });

  it("puts the common house, school and grove inside the clearing", () => {
    const L = layoutSettlement(lands(8));
    for (const s of [L.common.house, L.common.school, L.common.grove]) {
      for (const [x, y] of [
        [s.x, s.y],
        [s.x + s.w, s.y],
        [s.x, s.y + s.h],
        [s.x + s.w, s.y + s.h],
      ]) {
        expect(Math.hypot(x - L.clearing.cx, y - L.clearing.cy)).toBeLessThanOrEqual(L.clearing.r);
      }
    }
    expect(rectsOverlap(L.common.house, L.common.school)).toBe(false);
    expect(rectsOverlap(L.common.house, L.common.grove)).toBe(false);
    expect(rectsOverlap(L.common.school, L.common.grove)).toBe(false);
  });

  it("an empty settlement is only its clearing", () => {
    const L = layoutSettlement([]);
    expect(L.cells).toEqual([]);
    expect(L.width).toBeGreaterThan(2 * LAYOUT.clearingR);
  });
});

describe("names that do not collide", () => {
  it("shows a name only where it touches no other shown name", () => {
    const names: NameBox[] = [
      { id: "a", x: 50, y: 10, w: 40, h: 10, rank: 1 },
      { id: "b", x: 60, y: 12, w: 40, h: 10, rank: 1 },
      { id: "c", x: 200, y: 10, w: 40, h: 10, rank: 1 },
      { id: "house", x: 62, y: 14, w: 30, h: 10, rank: 0 },
    ];
    const shown = placeNames(names);
    expect(shown.has("house")).toBe(true);
    expect(shown.has("c")).toBe(true);
    expect(shown.has("a") && shown.has("b")).toBe(false);
    const kept = names.filter((n) => shown.has(n.id));
    for (let i = 0; i < kept.length; i++)
      for (let j = i + 1; j < kept.length; j++) {
        const a = kept[i];
        const b = kept[j];
        const apart = Math.abs(a.x - b.x) * 2 >= a.w + b.w || a.y >= b.y + b.h || b.y >= a.y + a.h;
        expect(apart).toBe(true);
      }
  });

  it("is the same answer for the same names", () => {
    const names: NameBox[] = Array.from({ length: 30 }, (_, i) => ({ id: `n${i}`, x: (i * 37) % 300, y: (i * 53) % 200, w: 60, h: 12, rank: 1 }));
    expect(Array.from(placeNames(names))).toEqual(Array.from(placeNames(structuredClone(names))));
  });
});
