/*
 * The arrow keys on a map come to everything on it (client/src/components/wedding/map/arrows.ts): walked from every thing to
 * every other, on the sample, the books' layout, every starter and hundreds of made up ones, never on a few.
 */

import { describe, expect, it } from "vitest";
import { arrowSteps, WAYS } from "../../client/src/components/wedding/map/arrows";
import { footOf, stepFocus, type Foot } from "../../client/src/components/wedding/map/model";
import { startLayout } from "../../client/src/components/wedding/plan/helpers";
import { sampleDocs } from "../../shared/wedding/demo";
import { itemsFromLayout } from "../../shared/wedding/land";
import { starterLand, STARTERS } from "../../shared/wedding/starters";
import type { Item, Land } from "../../shared/wedding/types";
import { freshWedding, makeCtx } from "./testkit";

const ctx = makeCtx();
const feetOf = (items: Item[], land: Pick<Land, "widthM" | "depthM">) => items.map((i) => footOf(i, 20, land.widthM, land.depthM)).filter((f): f is Foot => !!f);
const laid = (list: Parameters<typeof itemsFromLayout>[0], land: Land) => feetOf(itemsFromLayout(list, { id: ctx.id, by: "a", at: ctx.now }), land);
const dot = (id: string, cx: number, cy: number): Foot => ({ id, shape: "circle", cx, cy, rx: 1, ry: 1, angle: 0, first: { x: cx, y: cy }, crown: 1, kind: "plant" });

const sample = sampleDocs().plan;
const fresh = freshWedding().plan;
const layouts: [string, Foot[]][] = [
  ["the sample", feetOf(sample.items, sample.land)],
  ["the books' layout", laid(startLayout(fresh.land, "wedding"), fresh.land)],
  ...STARTERS.flatMap((s) => (["temperate", "tropical", "arid"] as const).map((c): [string, Foot[]] => { const land = starterLand(s, c); return [`${s.id}, ${c}`, laid(s.itemsFor(land), land)]; })).filter(([, feet]) => feet.length > 1), // (bare land has one thing, or none)
];

/** what cannot be come to from the thing that comes to the fewest */
function missed(feet: Foot[]) {
  const steps = arrowSteps(feet);
  let worst: string[] = [];
  for (const f of feet) {
    const come = new Set([f.id]);
    for (const id of come) for (const to of steps.get(id)!) if (to) come.add(to);
    const not = feet.filter((x) => !come.has(x.id)).map((x) => x.id);
    if (not.length > worst.length) worst = not;
  }
  return worst;
}
/** every step goes the way it was pressed (things on one spot follow each other), and a key held down comes to an end */
function wrongWay(feet: Foot[]) {
  const steps = arrowSteps(feet);
  const at = new Map(feet.map((f) => [f.id, f]));
  const out: string[] = [];
  for (const f of feet)
    WAYS.forEach(([dx, dy], way) => {
      const to = steps.get(f.id)![way];
      if (to) {
        const q = at.get(to)!;
        const along = (q.cx - f.cx) * dx + (q.cy - f.cy) * dy;
        if (along <= 0.01 && Math.hypot(q.cx - f.cx, q.cy - f.cy) > 0.02) out.push(`${f.id} to ${to}`);
      } else if (stepFocus(f.id, dx, dy, feet)) out.push(`${f.id} stays, with something that way`);
      let id: string | null = f.id;
      for (let n = 0; id; n++) {
        if (n > feet.length) return void out.push(`${f.id} goes round for ever`);
        id = steps.get(id)![way];
      }
    });
  return out;
}

describe("the arrow keys on a map", () => {
  it.each(layouts)("come to everything from anything on %s", (_name, feet) => {
    expect(feet.length).toBeGreaterThan(1);
    expect(missed(feet)).toEqual([]);
    expect(wrongWay(feet)).toEqual([]);
  });

  it("come to everything on made up lands: scattered, in rows with things on one spot, and in tight groups", () => {
    let seed = 1;
    const r = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    const spot = [() => [r() * 100, r() * 100], () => [Math.round(r() * 8) * 10, Math.round(r() * 8) * 10], () => [20 + 30 * Math.floor(r() * 3) + r() * 4, 20 + 30 * Math.floor(r() * 3) + r() * 4]];
    for (let k = 0; k < 900; k++) {
      const feet = Array.from({ length: 2 + (k % 90) }, (_, i) => dot(`t${i}`, ...(spot[k % 3]() as [number, number])));
      expect(missed(feet), `land ${k}`).toEqual([]);
      expect(wrongWay(feet), `land ${k}`).toEqual([]);
    }
  });

  it("come to everything where one way there was once traded for another", () => {
    // (the read of PR 129: six of these seven each missed one, as a new step was judged by the sum of what can be come to
    // from the first thing and what can come back to it, so one could fall as the other rose)
    const spots: [number, number][] = [[20, 0], [34, 20], [50, 0], [40, 9], [40, 9], [20, 50], [25, 40]];
    const feet = spots.map(([x, y], i) => dot(`t${i}`, x, y));
    expect(missed(feet)).toEqual([]);
    expect(wrongWay(feet)).toEqual([]);
  });

  it("go to the nearest thing that way, as they did, wherever nothing is missed by it", () => {
    const square = [dot("a", 0, 0), dot("b", 10, 0), dot("c", 0, 10), dot("d", 10, 10)];
    const steps = arrowSteps(square);
    for (const f of square) WAYS.forEach(([dx, dy], way) => expect(steps.get(f.id)![way]).toBe(stepFocus(f.id, dx, dy, square)));
    const [, feet] = layouts[0];
    const all = arrowSteps(feet);
    const changed = feet.flatMap((f) => WAYS.filter(([dx, dy], way) => all.get(f.id)![way] !== stepFocus(f.id, dx, dy, feet))).length;
    expect(changed).toBeLessThan(feet.length * 4 * 0.06);
  });

  it("pass through things on one spot, there and back", () => {
    const feet = [dot("west", 0, 0), dot("grove", 10, 0), dot("tree", 10, 0), dot("east", 20, 0)];
    const steps = arrowSteps(feet);
    const go = (id: string, way: number) => { const out = [id]; for (let to = steps.get(id)![way]; to; to = steps.get(to)![way]) out.push(to); return out; };
    expect(go("west", 0).sort()).toEqual(["east", "grove", "tree", "west"]);
    expect(missed(feet)).toEqual([]);
  });
});
