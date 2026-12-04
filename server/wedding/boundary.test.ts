/*
 * Lane 2, the boundary (Rye, 2026-12-02): "I get weird hedges that aren't on the
 * boundary when I make custom boundaries", "when I manually change the gate
 * should be movable too".
 *
 * The invariant, after ANY change to the land's line (a shape, a traced line,
 * a dragged, added or removed corner, a new size, a cleared line, a moved gate):
 *   1. every fence row lies on the current line: each point of it inside the
 *      line and no more than FENCE_M in from it, and the line has fence along
 *      it everywhere except at the gate;
 *   2. the gate sits on the line (within GATE_M);
 *   3. every placed thing stands inside the line;
 *   4. a fence row a guest has claimed keeps its id and never holds fewer
 *      plants than are promised.
 * It runs the real rules of change (shared/wedding/apply.ts), the same ones the
 * server runs, on a design started from the layout in the books.
 */

import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { applyStep } from "../../shared/wedding/apply";
import { booksLayout, fenceOffLine, fitToLine, reshape } from "../../shared/wedding/land";
import { LAND_SHAPES, inPoly, landCorners, landOutline, shapeIsSoft } from "../../shared/wedding/geometry";
import type { Step } from "../../shared/wedding/steps";
import type { Actor, Docs, Item, Land, Point } from "../../shared/wedding/types";
import { edgeWords, editedLineStep, outlineSeed, outsideCount, scaleStep, shapeStep, softShapeStep, tracedLineStep } from "../../client/src/components/wedding/plan/helpers";
import { BoundaryControls } from "../../client/src/components/wedding/plan/LandTools";
import { atAlong, onLoop } from "../../client/src/components/wedding/plan/LandOverlays";
import { landBack, runUndo } from "../../client/src/components/wedding/plan/undo";
import { PA, freshWedding, hh, makeCtx } from "./testkit";

/** a fence row stands on the line when every point of it is inside and no further in than this (the layout sets it 1 to 2 m in) */
const FENCE_M = 2.6;
/** the gate sits on the line to within this (its place is kept to a tenth of a meter) */
const GATE_M = 0.15;
/** along the line, every point more than GATE_GAP_M from the gate has a fence row within REACH_M */
const GATE_GAP_M = 5;
const REACH_M = 4;

const ctx = makeCtx(5000);
const go = (d: Docs, step: Step, actor: Actor = PA) => applyStep(d, step, actor, ctx).docs;

/** the living fence: the fence rows named for the fence or the hedge (a fence shrub in the guild of three trees is not part of it) */
/** the visible words of some markup */
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

const isFence = (it: Item) => (it.role === "fence-tree" || it.role === "fence-shrub") && !!it.at && /fence|hedge/.test(it.label);

function segDist(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
  return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t);
}
const loopDist = (p: Point, loop: Point[]) => Math.min(...loop.map((a, i) => segDist(p, a, loop[(i + 1) % loop.length])));
const inside = (p: Point, loop: Point[]) => inPoly(p, loop) || loopDist(p, loop) < 0.06;

function rowPoints(it: Item): Point[] {
  const a = it.at!;
  const b = it.row ?? a;
  return Array.from({ length: 7 }, (_, k) => ({ x: a.x + ((b.x - a.x) * k) / 6, y: a.y + ((b.y - a.y) * k) / 6 }));
}

/** Everything wrong with a design's edge, as plain lines, so a failure says what and where. */
function edgeProblems(d: Docs): string[] {
  const land = d.plan.land;
  const loop = landCorners(land);
  const out: string[] = [];
  const fence = d.plan.items.filter(isFence);
  for (const it of fence) {
    for (const p of rowPoints(it)) {
      if (!inside(p, loop)) out.push(`fence row "${it.label}" has a point outside the line at ${p.x.toFixed(1)},${p.y.toFixed(1)}`);
      else if (loopDist(p, loop) > FENCE_M) out.push(`fence row "${it.label}" stands ${loopDist(p, loop).toFixed(1)} m in from the line`);
      else continue;
      break;
    }
  }
  // the line has fence along it, except at the gate
  if (fence.length) {
    const g = land.gate;
    for (let i = 0; i < loop.length; i++) {
      const a = loop[i];
      const b = loop[(i + 1) % loop.length];
      const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 2));
      for (let k = 0; k < n; k++) {
        const p = { x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n };
        if (Math.hypot(p.x - g.x, p.y - g.y) < GATE_GAP_M) continue;
        const near = Math.min(...fence.map((it) => segDist(p, it.at!, it.row ?? it.at!)));
        if (near > REACH_M) {
          out.push(`no fence within ${REACH_M} m of the line at ${p.x.toFixed(1)},${p.y.toFixed(1)} (nearest ${near.toFixed(1)} m)`);
          k = n;
          i = loop.length;
        }
      }
    }
  }
  if (loopDist(land.gate, loop) > GATE_M) out.push(`the gate at ${land.gate.x},${land.gate.y} is ${loopDist(land.gate, loop).toFixed(2)} m off the line`);
  for (const it of d.plan.items) {
    if (!it.at || isFence(it)) continue;
    const pts = [it.at, ...(it.row ? [it.row] : []), ...(it.path ?? [])];
    for (const p of pts) {
      if (!inside(p, loop)) {
        out.push(`"${it.label}" is outside the line at ${p.x.toFixed(1)},${p.y.toFixed(1)}`);
        break;
      }
    }
  }
  return out;
}

/** a design started from the layout in the books, on the land a new design begins with */
function started(): Docs {
  let d = freshWedding(makeCtx());
  d = go(d, { step: "items.replace", items: booksLayout(d.plan.land) });
  return d;
}

const PLAN_ID = "wid-test-0001";

/** Rye's screenshot: a square, then four corners dragged into a skewed four sided shape */
function skewed(land: Land): Point[] {
  const W = land.widthM;
  const D = land.depthM;
  return [
    { x: W * 0.12, y: D * 0.05 },
    { x: W * 0.95, y: D * 0.18 },
    { x: W * 0.8, y: D * 0.97 },
    { x: W * 0.02, y: D * 0.82 },
  ];
}

/** every change to the line the app can send, from a design as it stands */
function changes(d: Docs): { name: string; step: Step }[] {
  const land = d.plan.land;
  const line = land.boundary!;
  const W = land.widthM;
  const D = land.depthM;
  const out: { name: string; step: Step }[] = [];
  for (const shape of LAND_SHAPES) out.push({ name: `shape ${shape}`, step: shapeStep(land, PLAN_ID, shape) });
  out.push({ name: "try another coast", step: shapeStep(land, PLAN_ID, "coast", 2) });
  out.push({ name: "a skewed four sided line (Rye's)", step: editedLineStep(land, skewed(land)) });
  out.push({ name: "a traced pentagon", step: tracedLineStep([{ x: W * 0.5, y: 2 }, { x: W - 3, y: D * 0.4 }, { x: W * 0.75, y: D - 2 }, { x: W * 0.2, y: D - 4 }, { x: 4, y: D * 0.35 }]) });
  out.push({ name: "a corner dragged far in", step: editedLineStep(land, line.map((p, i) => (i === 3 ? { x: (p.x + W / 2) / 2, y: (p.y + D / 2) / 2 } : p))) });
  out.push({ name: "a corner dragged out", step: editedLineStep(land, line.map((p, i) => (i === 7 ? { x: Math.min(W, p.x * 1.15), y: Math.min(D, p.y * 1.15) } : p))) });
  if (line.length > 3) out.push({ name: "a corner removed", step: editedLineStep(land, line.filter((_, i) => i !== 2)) });
  out.push({ name: "a corner added", step: editedLineStep(land, [...line.slice(0, 5), { x: (line[4].x + line[5].x) / 2 + 6, y: (line[4].y + line[5].y) / 2 + 6 }, ...line.slice(5)]) });
  out.push({ name: "a soft shape again", step: softShapeStep(land, PLAN_ID) });
  out.push({ name: "the line cleared", step: { step: "land.set", boundary: null } });
  // the size choices in "What the land tells us": a smaller land, its line made again for it
  const small = reshape({ widthM: W * 0.6, depthM: D * 0.6, gate: { x: land.gate.x * 0.6, y: land.gate.y * 0.6 } }, outlineSeed(PLAN_ID, 0), "coast");
  out.push({ name: "a smaller size", step: { step: "land.set", widthM: small.widthM, depthM: small.depthM, boundary: small.boundary!, boundarySoft: true, gate: small.gate } });
  out.push({ name: "only the frame made smaller", step: { step: "land.set", widthM: W * 0.7, depthM: D * 0.7 } });
  out.push({ name: "the gate set off the line", step: { step: "land.set", gate: { x: W / 2, y: D / 2 } } });
  return out;
}

describe("lane 2: the fence, the gate and everything placed follow the land's line", () => {
  it("a design from the books begins with its edge in order", () => {
    expect(edgeProblems(started())).toEqual([]);
  });

  for (const c of changes(started())) {
    it(`after ${c.name}`, () => {
      const d = go(started(), c.step);
      expect(edgeProblems(d)).toEqual([]);
    });
  }

  it("after a run of changes one after another (shape, square, Rye's skewed line, a corner, a gate move)", () => {
    let d = started();
    d = go(d, shapeStep(d.plan.land, PLAN_ID, "square"));
    expect(edgeProblems(d), "square").toEqual([]);
    d = go(d, editedLineStep(d.plan.land, skewed(d.plan.land)));
    expect(edgeProblems(d), "skewed").toEqual([]);
    const l = d.plan.land.boundary!;
    d = go(d, editedLineStep(d.plan.land, l.map((p, i) => (i === 1 ? { x: p.x - 15, y: p.y + 10 } : p))));
    expect(edgeProblems(d), "corner").toEqual([]);
    d = go(d, { step: "land.set", gate: { x: d.plan.land.widthM - 1, y: d.plan.land.depthM / 2 } });
    expect(edgeProblems(d), "gate").toEqual([]);
    d = go(d, shapeStep(d.plan.land, PLAN_ID, "bean"));
    expect(edgeProblems(d), "bean").toEqual([]);
  });

  it("works the same on a small yard and on a large garden", () => {
    for (const area of [150, 1200, 5000]) {
      let d = freshWedding(makeCtx());
      const W = Math.round(Math.sqrt(area * 1.36 / 0.74) * 10) / 10;
      const D = Math.round((W / 1.36) * 10) / 10;
      const r = reshape({ widthM: W, depthM: D }, PLAN_ID, "coast");
      d = go(d, { step: "land.set", widthM: W, depthM: D, boundary: r.boundary!, boundarySoft: true, gate: r.gate });
      d = go(d, { step: "items.replace", items: booksLayout(d.plan.land) });
      expect(edgeProblems(d), `${area} start`).toEqual([]);
      for (const shape of ["square", "bean"] as const) {
        const e = go(d, shapeStep(d.plan.land, PLAN_ID, shape));
        expect(edgeProblems(e), `${area} ${shape}`).toEqual([]);
      }
      const e = go(d, editedLineStep(d.plan.land, skewed(d.plan.land)));
      expect(edgeProblems(e), `${area} skewed`).toEqual([]);
    }
  });

  it("setting the scale of a picture leaves the edge in order", () => {
    let d = started();
    d = { ...d, plan: { ...d.plan, land: { ...d.plan.land, image: { id: "img1", pxW: 1000, pxH: 800, at: { x: 0, y: 0 }, mPerPx: 0.1, fade: 0.6, scaled: false } } } };
    // a line the person drew, then a scale that makes the land larger, then one that makes it smaller
    d = go(d, editedLineStep(d.plan.land, skewed(d.plan.land)));
    for (const k of [1.4, 0.6]) {
      const { step } = scaleStep(d.plan.land, PLAN_ID, { mPerPx: 0.1 * k, widthM: d.plan.land.widthM * k, depthM: d.plan.land.depthM * k });
      const e = go(d, step);
      expect(edgeProblems(e), `scale ${k}`).toEqual([]);
    }
  });
});

describe("lane 2: the gate stays where it was put", () => {
  it("a gate moved along the line stays there through an edit that does not move the line under it", () => {
    let d = started();
    const line = d.plan.land.boundary!;
    // a point on the line, between corners 5 and 6
    const on = { x: Math.round(((line[5].x + line[6].x) / 2) * 10) / 10, y: Math.round(((line[5].y + line[6].y) / 2) * 10) / 10 };
    d = go(d, { step: "land.set", gate: on });
    expect(Math.hypot(d.plan.land.gate.x - on.x, d.plan.land.gate.y - on.y)).toBeLessThan(0.2);
    // a corner far from the gate moves
    const far = line.map((p, i) => (i === 13 ? { x: p.x + 4, y: p.y + 3 } : p));
    d = go(d, editedLineStep(d.plan.land, far));
    expect(Math.hypot(d.plan.land.gate.x - on.x, d.plan.land.gate.y - on.y)).toBeLessThan(0.2);
    expect(edgeProblems(d)).toEqual([]);
  });

  it("when the line under the gate moves, the gate goes to the nearest point of the new line", () => {
    let d = started();
    d = go(d, shapeStep(d.plan.land, PLAN_ID, "square"));
    const was = d.plan.land.gate;
    const W = d.plan.land.widthM;
    const D = d.plan.land.depthM;
    // the side the gate is on is pulled in by 10 m
    const line = [{ x: 0, y: 0 }, { x: W, y: 0 }, { x: W, y: D - 10 }, { x: 0, y: D - 10 }];
    d = go(d, editedLineStep(d.plan.land, line));
    expect(d.plan.land.gate.y).toBeCloseTo(D - 10, 1);
    expect(Math.abs(d.plan.land.gate.x - was.x)).toBeLessThan(0.2);
    expect(edgeProblems(d)).toEqual([]);
  });
});

describe("lane 2: promised fence rows keep their promise", () => {
  it("a claimed fence row keeps its id, its name, its plant and enough plants for every promise, through any change", () => {
    for (const c of changes(started())) {
      let d = started();
      d = go(d, { step: "household.add", name: "The Larsens", praise: "They share their harvest with everyone." });
      const hid = d.circle.households[0].id;
      const rows = d.plan.items.filter(isFence);
      // every third fence row is promised by a guest
      const promised = rows.filter((_, i) => i % 3 === 0);
      for (const it of promised) d = go(d, { step: "claim.add", itemId: it.id, qty: Math.min(2, it.qty), name: "Rosa Lindqvist" }, hh(hid, "gA"));
      d = go(d, { step: "item.update", id: promised[0].id, patch: { label: "Grandmother Ines's hazels" } });
      const before = new Map(d.plan.items.map((i) => [i.id, i]));
      const e = go(d, c.step);
      for (const it of promised) {
        const now = e.plan.items.find((i) => i.id === it.id);
        expect(now, `${c.name}: ${it.label} is still there`).toBeTruthy();
        const held = e.circle.claims.filter((cl) => cl.itemId === it.id && !cl.releasedAt).reduce((n, cl) => n + cl.qty, 0);
        expect(now!.qty, `${c.name}: ${it.label} holds its promises`).toBeGreaterThanOrEqual(held);
        expect(now!.plantId, `${c.name}: plant kept`).toBe(before.get(it.id)!.plantId);
        expect(now!.gift, `${c.name}: gift kept`).toEqual(before.get(it.id)!.gift);
      }
      expect(e.plan.items.find((i) => i.id === promised[0].id)!.label, `${c.name}: a name the couple gave is kept`).toBe("Grandmother Ines's hazels");
      expect(edgeProblems(e), c.name).toEqual([]);
    }
  });

  it("on a much smaller land, where fewer rows fit, every claimed row still stands on the line", () => {
    let d = started();
    d = go(d, { step: "household.add", name: "The Larsens", praise: "They share their harvest with everyone." });
    const hid = d.circle.households[0].id;
    const rows = d.plan.items.filter(isFence);
    for (const it of rows) d = go(d, { step: "claim.add", itemId: it.id, qty: 1, name: "Rosa Lindqvist" }, hh(hid, "gA"));
    const r = reshape({ widthM: 30, depthM: 22 }, PLAN_ID, "oval");
    const e = go(d, { step: "land.set", widthM: 30, depthM: 22, boundary: r.boundary!, boundarySoft: true, gate: r.gate });
    for (const it of rows) expect(e.plan.items.some((i) => i.id === it.id), it.label).toBe(true);
    expect(edgeProblems(e)).toEqual([]);
  });
});

describe("lane 2: a fence row the person set inside the land is theirs", () => {
  it("is left where it stands when the line changes around it", () => {
    let d = started();
    const c = { x: d.plan.land.widthM / 2, y: d.plan.land.depthM / 2 };
    d = go(d, { step: "item.add", item: { role: "fence-shrub", plantId: "hazel", label: "the hazels across the middle", at: { x: c.x - 8, y: c.y + 6 }, row: { x: c.x + 8, y: c.y + 6 }, qty: 9, when: "day", gift: { open: true } } });
    const mine = d.plan.items[d.plan.items.length - 1];
    const e = go(d, shapeStep(d.plan.land, PLAN_ID, "square"));
    const now = e.plan.items.find((i) => i.id === mine.id)!;
    expect(now.at).toEqual(mine.at);
    expect(now.row).toEqual(mine.row);
  });
});

describe("lane 2: one undo puts the line, the fence, the gate and what moved back together", () => {
  for (const name of ["shape square", "a skewed four sided line (Rye's)", "a corner dragged far in", "a smaller size"]) {
    it(`after ${name}`, async () => {
      let d = started();
      // a pond out near the edge, so a smaller line has to move it
      const pond = d.plan.items.find((i) => i.role === "pond");
      const c = changes(d).find((x) => x.name === name)!;
      const before = d;
      d = go(d, c.step);
      // what the design stage remembers for a change to the land: the way back for the land, and the items as they stood
      const plan = { added: [], removed: [], changed: [], ties: [], land: landBack(before.plan.land, c.step) ?? undefined, before: before.plan.items };
      await runUndo(
        plan,
        d.plan.items,
        async (s) => {
          try {
            d = go(d, s);
            return {};
          } catch {
            return null;
          }
        },
        async () => d.plan.items,
      );
      const key = (it: Item) => JSON.stringify([it.role, it.plantId, it.label, it.at, it.row, it.qty, it.area, it.when, it.gift]);
      expect(d.plan.items.map(key).sort()).toEqual(before.plan.items.map(key).sort());
      expect(d.plan.land.boundary).toEqual(before.plan.land.boundary);
      expect(d.plan.land.gate).toEqual(before.plan.land.gate);
      if (pond) expect(d.plan.items.find((i) => i.id === pond.id)?.at).toEqual(pond.at);
    });
  }
});

describe("lane 2: a design saved before this fix", () => {
  it("is told apart (its fence follows an earlier line), and is put right by sending its own line again", () => {
    let d = started();
    // what the live site did before: the line changed and the fence rows stayed where they were
    const square = landOutline("square", d.plan.land.widthM, d.plan.land.depthM, PLAN_ID);
    d = { ...d, plan: { ...d.plan, land: { ...d.plan.land, boundary: square, boundarySoft: undefined } } };
    expect(fenceOffLine(d.plan)).toBe(true);
    const e = go(d, { step: "land.set", boundary: square, boundarySoft: shapeIsSoft("square") });
    expect(fenceOffLine(e.plan)).toBe(false);
    expect(edgeProblems(e)).toEqual([]);
  });

  it("a change that is not to the line (the climate) leaves it as it is", () => {
    let d = started();
    const square = landOutline("square", d.plan.land.widthM, d.plan.land.depthM, PLAN_ID);
    d = { ...d, plan: { ...d.plan, land: { ...d.plan.land, boundary: square, boundarySoft: undefined } } };
    const e = go(d, { step: "land.set", climate: "cold" });
    expect(e.plan.items).toEqual(d.plan.items);
  });
});

describe("lane 2: what the app says, and the controls", () => {
  it("says the fence moved, what came inside, and that the gate moved, in its own words", () => {
    const d = started();
    const step = shapeStep(d.plan.land, PLAN_ID, "oval");
    const after = go(d, step);
    const words = edgeWords(d.plan, after.plan.land);
    expect(words).toContain("I moved the living fence onto the new line.");
    expect(words).not.toMatch(/[–—!]/);
    // a gate moved along the line opens the fence where it now stands
    const line = after.plan.land.boundary!;
    const g = { x: Math.round(((line[2].x + line[3].x) / 2) * 10) / 10, y: Math.round(((line[2].y + line[3].y) / 2) * 10) / 10 };
    const moved = go(after, { step: "land.set", gate: g });
    expect(edgeWords(after.plan, moved.plan.land, { gateAsked: true })).toContain("I opened the living fence where the gate now stands.");
  });

  it("names what it moved inside the line, and says when something is too big to fit", () => {
    let d = started();
    const W = d.plan.land.widthM;
    const D = d.plan.land.depthM;
    d = go(d, { step: "item.add", item: { role: "house", label: "the little house", at: { x: W * 0.93, y: D * 0.5 }, qty: 1, when: "day", gift: { open: false } } });
    const small = [{ x: W * 0.2, y: D * 0.2 }, { x: W * 0.8, y: D * 0.2 }, { x: W * 0.8, y: D * 0.8 }, { x: W * 0.2, y: D * 0.8 }];
    const after = go(d, tracedLineStep(small));
    const fit = fitToLine(d.plan.land, after.plan.land, d.plan.items, () => 0, { id: () => "x", by: "a", at: "" });
    expect(fit.report.pulled).toContain("the little house");
    expect(edgeWords(d.plan, after.plan.land)).toMatch(/I moved .+ inside the line\./);
    expect(edgeProblems(after)).toEqual([]);
    // one thing alone is named
    const one = go(d, tracedLineStep([{ x: 0.5, y: 0.5 }, { x: W * 0.9, y: 0.5 }, { x: W * 0.9, y: D - 0.5 }, { x: 0.5, y: D - 0.5 }]));
    const said = edgeWords(d.plan, one.plan.land);
    if (/inside the line/.test(said)) expect(said).toMatch(/the little house/);
  });

  it("tells a fence changed by hand from one the layout made, and says so", () => {
    let d = started();
    // a whole stretch taken out by hand: its trees and the shrubs between them
    const row = d.plan.items.find((i) => isFence(i) && i.role === "fence-tree")!;
    const where = row.label.slice(row.label.indexOf(" along the "));
    for (const it of d.plan.items.filter((i) => isFence(i) && i.label.endsWith(where))) d = go(d, { step: "item.remove", id: it.id });
    const step = shapeStep(d.plan.land, PLAN_ID, "bean");
    const after = go(d, step);
    expect(edgeWords(d.plan, after.plan.land)).toContain("You had changed the fence by hand, so look it over.");
    expect(edgeProblems(after)).toEqual([]);
  });

  it("does not count the living fence among the things a new shape would leave outside", () => {
    const d = started();
    const square = landOutline("square", d.plan.land.widthM, d.plan.land.depthM, PLAN_ID);
    const small = square.map((p) => ({ x: d.plan.land.widthM / 2 + (p.x - d.plan.land.widthM / 2) * 0.5, y: d.plan.land.depthM / 2 + (p.y - d.plan.land.depthM / 2) * 0.5 }));
    const fence = d.plan.items.filter(isFence).length;
    expect(fence).toBeGreaterThan(10);
    expect(outsideCount(d.plan, small)).toBeLessThan(d.plan.items.filter((i) => i.at).length - fence + 1);
  });

  it("Draw my own over a line that is there taps fresh corners, with a way back; the editor offers Draw a new line", () => {
    const tapping = text(renderToStaticMarkup(BoundaryControls({ drawn: 0, editing: false, replacing: true, onEditInstead() {}, corners: 6, corner: null, onClose() {}, onUndo() {}, onSoftShape() {}, onRemoveCorner() {}, onAddAfter() {}, onClear() {}, onDone() {} }) as React.ReactElement));
    expect(tapping).toContain("Move the corners I have instead");
    expect(tapping).toContain("Your line stays as it is until you close the new one");
    expect(tapping).not.toContain("Start from a soft shape");
    const editing = text(renderToStaticMarkup(BoundaryControls({ drawn: 0, editing: true, onDrawNew() {}, corners: 6, corner: null, onClose() {}, onUndo() {}, onSoftShape() {}, onRemoveCorner() {}, onAddAfter() {}, onClear() {}, onDone() {} }) as React.ReactElement));
    expect(editing).toContain("Draw a new line");
    expect(editing).toContain("Drag the gate along the line to move it.");
  });

  it("slides the gate along a line by the arrow keys' meters, either way round", () => {
    const loop = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }];
    const g = { x: 4, y: 0 };
    expect(atAlong(loop, onLoop(g, loop).along + 1)).toEqual({ x: 5, y: 0 });
    // back past the first corner: up the last side
    expect(atAlong(loop, onLoop(g, loop).along - 5)).toEqual({ x: 0, y: 1 });
  });
});
