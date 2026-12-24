/*
 * The settlement's map (lane SETTLE): where each land sits around the common
 * clearing, and which names fit. Pure: no overlaps from 2 to 30 domains (and
 * past), shapes kept, the clearing open in the middle, the same picture for
 * the same domains, and names that never collide.
 */

import { describe, expect, it } from "vitest";
import { twoOnPhone } from "../../client/src/components/wedding/settlement/SettlementMap";
import { boxOf, frameLayout, LAYOUT, layoutSettlement, minSideFor, placeNames, seatNames, type LayoutInput, type NameAsk, type NameBox } from "../../shared/wedding/settlementLayout";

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

describe("a few lands are drawn larger, and the picture fits its frame (art round 8)", () => {
  it("draws every land larger when there are three or fewer, and at the usual size from six on", () => {
    expect(minSideFor(1)).toBeGreaterThan(minSideFor(4));
    expect(minSideFor(4)).toBeGreaterThan(minSideFor(6));
    expect(minSideFor(6)).toBe(LAYOUT.minSide);
    expect(minSideFor(30)).toBe(LAYOUT.minSide);
    const yard = { w: 15, d: 10, areaM2: 150 };
    expect(boxOf(yard, 3).w).toBeGreaterThan(boxOf(yard, 12).w * 1.3);
    expect(boxOf(yard).w).toBe(boxOf(yard, 12).w);
    // a yard is still smaller than a hectare
    expect(boxOf(yard, 3).w).toBeLessThan(boxOf({ w: 150, d: 110, areaM2: 16500 }, 3).w);
  });

  const clear = (L: ReturnType<typeof layoutSettlement>, gap = 0) => {
    for (let i = 0; i < L.cells.length; i++) {
      const a = L.cells[i];
      expect(a.x, `left ${i}`).toBeGreaterThanOrEqual(0);
      expect(a.y, `top ${i}`).toBeGreaterThanOrEqual(0);
      expect(a.x + a.w, `right ${i}`).toBeLessThanOrEqual(L.width + 0.01);
      expect(a.labelY, `name ${i}`).toBeLessThanOrEqual(L.height);
      // clear of the clearing
      const px = Math.max(a.x, Math.min(a.x + a.w, L.clearing.cx));
      const py = Math.max(a.y, Math.min(a.y + a.h, L.clearing.cy));
      expect(Math.hypot(px - L.clearing.cx, py - L.clearing.cy), `clearing ${i}`).toBeGreaterThanOrEqual(L.clearing.r + gap - 0.01);
      for (let j = i + 1; j < L.cells.length; j++) expect(rectsOverlap(a, L.cells[j]), `${i} and ${j}`).toBe(false);
    }
  };

  it("fills a wider frame by moving the lands apart, never by leaving them where they overlap", () => {
    for (const n of [1, 2, 3, 5, 8, 12, 20, 30]) {
      const base = layoutSettlement(lands(n));
      const wide = frameLayout(base, { min: 3 / 2 });
      expect(wide.width / wide.height, `n ${n}`).toBeGreaterThanOrEqual(1.5 - 0.01);
      expect(wide.cells).toHaveLength(n);
      clear(wide);
      // the lands keep their sizes and their order
      wide.cells.forEach((c, i) => {
        expect(c.id).toBe(base.cells[i].id);
        expect(c.w).toBeCloseTo(base.cells[i].w, 1);
      });
      // the same answer every time
      expect(frameLayout(layoutSettlement(lands(n)), { min: 3 / 2 })).toEqual(wide);
    }
    // a frame already wide enough is left alone
    const L = layoutSettlement(lands(3));
    expect(frameLayout(L, { min: 0.2 })).toBe(L);
    expect(frameLayout(L, {})).toBe(L);
  });

  it("fits a card's picture to the card exactly", () => {
    for (const n of [0, 1, 3, 12, 30]) {
      const card = frameLayout(layoutSettlement(lands(n)), { exact: 4 / 3 });
      expect(card.width / card.height, `n ${n}`).toBeCloseTo(4 / 3, 2);
      clear(card);
      // the common places are still inside the clearing
      for (const sp of Object.values(card.common)) expect(Math.hypot(sp.x + sp.w / 2 - card.clearing.cx, sp.y + sp.h / 2 - card.clearing.cy)).toBeLessThan(card.clearing.r);
    }
  });

  it("lets a few lands grow by one common share while each stays clear of the others, the clearing and the frame", () => {
    for (const n of [1, 2, 3, 5, 12]) {
      const base = frameLayout(layoutSettlement(lands(n)), { min: 3 / 2 });
      const grown = frameLayout(layoutSettlement(lands(n)), { min: 3 / 2, grow: 1.7 });
      clear(grown, LAYOUT.gap * 0.5);
      const shares = grown.cells.map((c, i) => c.w / base.cells[i].w);
      for (const f of shares) {
        expect(f).toBeGreaterThanOrEqual(1 - 0.001);
        expect(f).toBeLessThanOrEqual(1.7 + 0.001);
        expect(f).toBeCloseTo(shares[0], 2);
      }
      // the clearing may widen into the room left round it, never past double, and its places stay inside it
      const plain = layoutSettlement(lands(n));
      expect(grown.clearing.r).toBeGreaterThanOrEqual(plain.clearing.r - 0.01);
      expect(grown.clearing.r).toBeLessThanOrEqual(plain.clearing.r * 2 + 0.01);
      for (const sp of Object.values(grown.common)) expect(Math.hypot(sp.x + sp.w / 2 - grown.clearing.cx, sp.y + sp.h / 2 - grown.clearing.cy)).toBeLessThan(grown.clearing.r);
      // each land keeps its own shape and its own middle
      grown.cells.forEach((c, i) => {
        expect(c.w / c.h).toBeCloseTo(base.cells[i].w / base.cells[i].h, 1);
        expect(c.cx).toBeCloseTo(base.cells[i].cx, 1);
      });
    }
    // with three lands on a wide frame there is room to grow
    const three = frameLayout(layoutSettlement(lands(3)), { min: 3 / 2, grow: 1.7 });
    expect(three.cells[0].w).toBeGreaterThan(frameLayout(layoutSettlement(lands(3)), { min: 3 / 2 }).cells[0].w * 1.05);
  });
});

describe("two lands on a phone (space-19)", () => {
  const PHONE_PX = 358;
  const hectares: LayoutInput[] = [
    { id: "aaaaaaaaaa", w: 120, d: 85, areaM2: 10000 },
    { id: "bbbbbbbbbb", w: 120, d: 85, areaM2: 10000 },
  ];
  it("stands one above the clearing and one below it, each half as large again as side by side", () => {
    const L = twoOnPhone(hectares);
    const [a, b] = L.cells;
    expect(a.y + a.h + LAYOUT.label).toBeLessThan(L.clearing.cy - L.clearing.r + 0.01);
    expect(b.y).toBeGreaterThan(L.clearing.cy + L.clearing.r - 0.01);
    expect(a.cx).toBeCloseTo(L.clearing.cx, 0);
    expect(b.cx).toBeCloseTo(L.clearing.cx, 0);
    const strip = frameLayout(layoutSettlement(hectares), { grow: 1.7 });
    expect((a.w / L.width) * PHONE_PX).toBeGreaterThan((strip.cells[0].w / strip.width) * PHONE_PX * 1.45);
    // taller than wide, and never so tall that it leaves the screen
    expect(L.width / L.height).toBeLessThan(1);
    expect((L.height / L.width) * PHONE_PX).toBeLessThan(620);
  });
  it("holds for any two lands: no overlap, the clearing open, everything inside the frame", () => {
    for (let seed = 1; seed < 40; seed++) {
      const L = twoOnPhone(lands(2, seed));
      const [a, b] = L.cells;
      expect(rectsOverlap(a, b), `${seed}`).toBe(false);
      for (const c of L.cells) {
        const px = Math.max(c.x, Math.min(c.x + c.w, L.clearing.cx));
        const py = Math.max(c.y, Math.min(c.y + c.h, L.clearing.cy));
        expect(Math.hypot(px - L.clearing.cx, py - L.clearing.cy), `${seed}`).toBeGreaterThanOrEqual(L.clearing.r - 0.01);
        expect(Math.min(c.x, c.y), `${seed}`).toBeGreaterThanOrEqual(0);
        expect(c.x + c.w, `${seed}`).toBeLessThanOrEqual(L.width + 0.01);
        expect(c.y + c.h, `${seed}`).toBeLessThanOrEqual(L.height + 0.01);
      }
    }
  });
  it("changes nothing where no angle is asked for", () => {
    // where each land stood before two could stand on a phone, written down
    const middles = (l: LayoutInput[]) => layoutSettlement(l).cells.map((c) => [c.cx, c.cy]);
    const near = (got: number[][], want: number[][]) => {
      expect(got).toHaveLength(want.length);
      got.flat().forEach((v, i) => expect(v).toBeCloseTo(want.flat()[i], 1));
    };
    near(middles(lands(2)), [[351.1, 97.85], [69.91, 61.91]]);
    near(middles(lands(3)), [[322.32, 82.65], [169.33, 281.37], [71.08, 63.08]]);
    near(middles([...hectares, { id: "cccccccccc", w: 120, d: 85, areaM2: 10000 }]), [[332.39, 74.61], [207.5, 290.93], [82.61, 74.61]]);
  });
});

describe("names beside what they name (art round 8)", () => {
  const frame = { w: 400, h: 300 };
  const house = { x: 150, y: 120, w: 24, h: 20 };
  const school = { x: 226, y: 122, w: 24, h: 18 };
  const grove = { x: 180, y: 160, w: 40, h: 26 };
  const ask = (id: string, w: number, thing: { x: number; y: number; w: number; h: number }, must = true): NameAsk => ({
    id,
    w,
    h: 20,
    rank: must ? 0 : 2,
    must,
    spots: [
      { x: thing.x + thing.w / 2, y: thing.y + thing.h + 3 },
      { x: thing.x + thing.w / 2, y: thing.y - 23 },
      { x: thing.x + thing.w + 3 + w / 2, y: thing.y },
      { x: thing.x - 3 - w / 2, y: thing.y },
    ],
  });
  const onThing = (at: { x: number; y: number }, w: number, t: { x: number; y: number; w: number; h: number }) => at.x - w / 2 < t.x + t.w && t.x < at.x + w / 2 && at.y < t.y + t.h && t.y < at.y + 20;

  it("always writes a common place's name, on none of the common places, even on a small screen", () => {
    // wide names, as on a phone where a name is wider than the thing it names
    const names = [ask("house", 110, house), ask("school", 70, school), ask("grove", 110, grove)];
    const at = seatNames(names, frame, [house, school, grove]);
    expect([...at.keys()].sort()).toEqual(["grove", "house", "school"]);
    for (const n of names) for (const t of [house, school, grove]) expect(onThing(at.get(n.id)!, n.w, t), `${n.id} on a thing`).toBe(false);
  });

  it("never lets the frame cut a name: it is moved in, or left out when it cannot fit at all", () => {
    const edge = { x: 2, y: 40, w: 30, h: 30 };
    const at = seatNames([ask("land", 120, edge, false)], frame);
    const q = at.get("land")!;
    expect(q.x - 60).toBeGreaterThanOrEqual(0);
    expect(q.x + 60).toBeLessThanOrEqual(frame.w);
    const low = seatNames([{ id: "low", w: 80, h: 20, rank: 2, spots: [{ x: 200, y: 295 }] }], frame).get("low")!;
    expect(low.y + 20).toBeLessThanOrEqual(frame.h);
    expect(seatNames([{ id: "huge", w: 500, h: 20, rank: 2, spots: [{ x: 200, y: 100 }] }], frame).has("huge")).toBe(false);
  });

  it("leaves a land's name to a tap when it would lie on another name, and gives the same answer every time", () => {
    const a: NameAsk = { id: "a", w: 100, h: 20, rank: 1, spots: [{ x: 200, y: 100 }] };
    const b: NameAsk = { id: "b", w: 100, h: 20, rank: 2, spots: [{ x: 230, y: 105 }] };
    const c: NameAsk = { id: "c", w: 100, h: 20, rank: 2, spots: [{ x: 230, y: 105 }, { x: 230, y: 140 }] };
    const at = seatNames([b, c, a], frame);
    expect(at.has("a")).toBe(true);
    expect(at.has("b")).toBe(false);
    expect(at.get("c")).toEqual({ x: 230, y: 140 });
    expect(seatNames([b, c, a], frame)).toEqual(at);
  });
});
