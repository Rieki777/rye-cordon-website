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
import { booksLayout, edgeChange, fenceOffLine, fitToLine, isEdgeRow, lineTrouble, plantsFor, reshape } from "../../shared/wedding/land";
import { PLANTS } from "../../shared/wedding/plants";
import { LAND_SHAPES, inPoly, landCorners, landOutline, shapeIsSoft } from "../../shared/wedding/geometry";
import type { Step } from "../../shared/wedding/steps";
import { LIMITS, type Actor, type Docs, type Item, type Land, type Point } from "../../shared/wedding/types";
import { autoLabel, edgeWords, editedLineStep, cornerInsert, cornerRemove, lineRefusedWords, rowItem, outlineSeed, outsideCount, scaleStep, shapeStep, softShapeStep, tracedLineStep } from "../../client/src/components/wedding/plan/helpers";
import { BoundaryControls } from "../../client/src/components/wedding/plan/LandTools";
import { atAlong, onLoop } from "../../client/src/components/wedding/plan/LandOverlays";
import { changedMeanwhile, landBack, landUndoWords, runLandUndo, runUndo } from "../../client/src/components/wedding/plan/undo";
import { PA, PB, freshWedding, hh, makeCtx } from "./testkit";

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

/** the living fence as the rules know it: fence rows named for an edge (land.ts, EDGE_NAME) */
const isFence = (it: Item) => isEdgeRow(it);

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
  // it measured something: a design from the books always has a living fence
  if (!fence.length) out.push("there is no living fence to measure");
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
        // a row the couple named stands where they put it and covers its own stretch, as the rules count it
        const near = Math.min(...d.plan.items.filter((it) => (it.role === "fence-tree" || it.role === "fence-shrub") && it.at).map((it) => segDist(p, it.at!, it.row ?? it.at!)));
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
  // the size choices in "What the land tells you": a smaller land, its line made again for it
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
    const words = edgeWords(d.plan, after.plan);
    expect(words).toContain("I moved the living fence onto the new line.");
    expect(words).not.toMatch(/[–—!]/);
    // a gate moved along the line opens the fence where it now stands
    const line = after.plan.land.boundary!;
    const g = { x: Math.round(((line[2].x + line[3].x) / 2) * 10) / 10, y: Math.round(((line[2].y + line[3].y) / 2) * 10) / 10 };
    const moved = go(after, { step: "land.set", gate: g });
    expect(edgeWords(after.plan, moved.plan, { gateAsked: true, gate: g })).toMatch(/^I opened the living fence where the gate now stands(, and closed it where the gate stood)?\./);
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
    expect(edgeWords(d.plan, after.plan)).toMatch(/I moved .+ inside the line\./);
    expect(edgeProblems(after)).toEqual([]);
    // one thing alone is named
    const one = go(d, tracedLineStep([{ x: 0.5, y: 0.5 }, { x: W * 0.9, y: 0.5 }, { x: W * 0.9, y: D - 0.5 }, { x: 0.5, y: D - 0.5 }]));
    const said = edgeWords(d.plan, one.plan);
    if (/inside the line/.test(said)) expect(said).toMatch(/the little house/);
  });

  it("lane 4: a shape of its own drawn near the edge is moved whole inside a new line, keeps its shape, and is named", () => {
    let d = started();
    const W = d.plan.land.widthM;
    const D = d.plan.land.depthM;
    // a pond drawn by hand near the east side, a bean of offsets from its middle
    const bean = [{ x: -4, y: -2 }, { x: 1, y: -3 }, { x: 4, y: -1 }, { x: 3, y: 2 }, { x: -1, y: 3 }, { x: -4, y: 1 }];
    d = go(d, { step: "item.add", item: { role: "pond", label: "the bean pond", at: { x: W * 0.9, y: D * 0.5 }, area: { w: 8, h: 6 }, outline: bean, qty: 1, when: "day", gift: { open: false } } });
    const before = d.plan.items.find((i) => i.label === "the bean pond")!;
    const small = [{ x: W * 0.2, y: D * 0.2 }, { x: W * 0.8, y: D * 0.2 }, { x: W * 0.8, y: D * 0.8 }, { x: W * 0.2, y: D * 0.8 }];
    expect(outsideCount(d.plan, small)).toBeGreaterThanOrEqual(1);
    const after = go(d, tracedLineStep(small));
    const pond = after.plan.items.find((i) => i.id === before.id)!;
    // every point of its ring stands inside the new line, and it is the same shape, only moved
    const loop = landCorners(after.plan.land);
    for (const q of pond.outline!) expect(inside({ x: pond.at!.x + q.x, y: pond.at!.y + q.y }, loop)).toBe(true);
    expect(pond.outline).toEqual(before.outline);
    expect(pond.area).toEqual(before.area);
    expect(edgeWords(d.plan, after.plan)).toMatch(/I moved .*the bean pond.* inside the line\./);
  });

  it("lane 4: a shape too big for a new line is left whole where it stops, and I say it reaches past the line", () => {
    let d = started();
    const W = d.plan.land.widthM;
    const D = d.plan.land.depthM;
    const ring = [{ x: -30, y: -20 }, { x: 30, y: -22 }, { x: 32, y: 20 }, { x: -28, y: 22 }];
    d = go(d, { step: "item.add", item: { role: "zone", label: "the wide meadow", at: { x: W * 0.5, y: D * 0.5 }, area: { w: 60, h: 44 }, outline: ring, qty: 1, when: "day", gift: { open: false } } });
    const before = d.plan.items.find((i) => i.label === "the wide meadow")!;
    const small = [{ x: W * 0.35, y: D * 0.35 }, { x: W * 0.65, y: D * 0.35 }, { x: W * 0.65, y: D * 0.65 }, { x: W * 0.35, y: D * 0.65 }];
    const after = go(d, tracedLineStep(small));
    const meadow = after.plan.items.find((i) => i.id === before.id)!;
    // not squeezed into nonsense and not dropped: still there, with the shape it was drawn with
    expect(meadow.outline).toEqual(before.outline);
    expect(meadow.area).toEqual(before.area);
    expect(edgeWords(d.plan, after.plan)).toMatch(/The wide meadow(,| and| is).* too big to fit inside the line, so (it reaches|they reach) past it\./);
  });

  it("a stretch taken out by hand is filled again when the fence is laid on a new line, and I say how many were added", () => {
    let d = started();
    // a whole stretch taken out by hand: its trees and the shrubs between them
    const row = d.plan.items.find((i) => isFence(i) && i.role === "fence-tree")!;
    const where = row.label.slice(row.label.indexOf(" along the "));
    for (const it of d.plan.items.filter((i) => isFence(i) && i.label.endsWith(where))) d = go(d, { step: "item.remove", id: it.id });
    const after = go(d, shapeStep(d.plan.land, PLAN_ID, "bean"));
    expect(edgeWords(d.plan, after.plan)).toMatch(/so I added \d+ stretch(es)? of the same plants\./);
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

/* ---------------- the review of PR 52: each finding reproduced, then held to ---------------- */

/** a design from the books on a land of about this many square meters, its line a soft coast */
function sized(area: number): Docs {
  let d = freshWedding(makeCtx());
  const W = Math.round(Math.sqrt((area * 1.36) / 0.74) * 10) / 10;
  const D = Math.round((W / 1.36) * 10) / 10;
  const r = reshape({ widthM: W, depthM: D }, PLAN_ID, "coast");
  d = go(d, { step: "land.set", widthM: W, depthM: D, boundary: r.boundary!, boundarySoft: true, gate: r.gate });
  return go(d, { step: "items.replace", items: booksLayout(d.plan.land) });
}
const promise = (d: Docs, ids: string[], qty = 1): Docs => {
  let e = go(d, { step: "household.add", name: "The Larsens", praise: "They share their harvest with everyone." });
  const hid = e.circle.households[e.circle.households.length - 1].id;
  for (const id of ids) e = go(e, { step: "claim.add", itemId: id, qty, name: "Rosa Lindqvist" }, hh(hid, "gA"));
  return e;
};
/** a step a person takes later than the layout was made, as every real edit is */
const later = (d: Docs, step: Step, actor: Actor = PA) => applyStep(d, step, actor, { ...ctx, now: "2026-11-26T09:30:00.000Z" }).docs;
/** a line a good way inside the land's frame, so things near the edge must come in */
const smaller = (d: Docs) => {
  const W = d.plan.land.widthM;
  const D = d.plan.land.depthM;
  return tracedLineStep([{ x: W * 0.2, y: D * 0.2 }, { x: W * 0.8, y: D * 0.2 }, { x: W * 0.8, y: D * 0.8 }, { x: W * 0.2, y: D * 0.8 }]);
};
const placeKey = (it: Item) => JSON.stringify([it.id, it.at, it.row, it.qty]);
/** the act of the design stage, run on a design held here: a refused step answers null, as the store does */
const actOn = (get: () => Docs, set: (d: Docs) => void, actor: Actor = PA) => async (s: Step) => {
  try {
    set(go(get(), s, actor));
    return {};
  } catch {
    return null;
  }
};

describe("review 1: undo of a land change", () => {
  const undoOf = async (get: () => Docs, set: (d: Docs) => void, before: Docs, step: Step, after: Item[]) =>
    runLandUndo({ added: [], removed: [], changed: [], ties: [], land: landBack(before.plan.land, step)!, before: before.plan.items, after }, get().plan.items, actOn(get, set), async () => get().plan.items);

  it("nothing changed since: everything goes back exactly, ids kept, and I say what came back as new rows", async () => {
    for (const make of [(d: Docs) => smaller(d), (d: Docs) => shapeStep(d.plan.land, PLAN_ID, "square"), (d: Docs) => shapeStep(d.plan.land, PLAN_ID, "oval")]) {
      let d = started();
      const before = d;
      const step = make(d);
      d = go(d, step);
      const after = d.plan.items;
      const gone = before.plan.items.filter((i) => !after.some((a) => a.id === i.id));
      const r = await undoOf(() => d, (x) => (d = x), before, step, after);
      expect(r.exact).toBe(true);
      expect(r.back).toBe(gone.length);
      const key = (it: Item) => JSON.stringify([it.role, it.plantId, it.label, it.at, it.row, it.qty, it.area, it.path, it.when, it.gift]);
      expect(d.plan.items.map(key).sort()).toEqual(before.plan.items.map(key).sort());
      // every row the change did not take away keeps its id
      for (const it of before.plan.items.filter((i) => !gone.includes(i))) expect(d.plan.items.find((x) => x.id === it.id) && key(d.plan.items.find((x) => x.id === it.id)!), it.label).toBe(key(it));
      expect(d.plan.land).toEqual(before.plan.land);
      const words = landUndoWords(r, "Taken back: changed the property line.");
      if (gone.length) expect(words).toContain(`The ${gone.length} stretches I had taken away are back as new rows, so anything that was tied to them, such as a note, is not tied to them now.`);
      else expect(words).toBe("Taken back: changed the property line.");
    }
  });

  it("A changes the line; B changes a fence row's count, renames a row the change added, adds a bench and renames a tree; A undoes: none of B's work is lost", async () => {
    let d = started();
    const before = d;
    const step = smaller(d);
    d = go(d, step);
    const after = d.plan.items;
    const W = d.plan.land.widthM;
    const D = d.plan.land.depthM;
    const counted = d.plan.items.find((i) => isFence(i) && before.plan.items.some((b) => b.id === i.id) && i.qty > 3)!;
    d = go(d, { step: "item.update", id: counted.id, patch: { qty: counted.qty + 3 } }, PB);
    const added = after.find((i) => isFence(i) && !before.plan.items.some((b) => b.id === i.id));
    if (added) d = go(d, { step: "item.update", id: added.id, patch: { label: "Rosa's row" } }, PB);
    d = go(d, { step: "item.add", item: { role: "seat", label: "B's bench", at: { x: W / 2, y: D / 2 }, qty: 1, when: "day", gift: { open: false } } }, PB);
    const tree = d.plan.items.find((i) => !isFence(i) && i.at && JSON.stringify(before.plan.items.find((b) => b.id === i.id)) === JSON.stringify(i))!;
    d = go(d, { step: "item.update", id: tree.id, patch: { label: "B renamed this" } }, PB);
    const r = await undoOf(() => d, (x) => (d = x), before, step, after);
    expect(r.exact).toBe(false);
    expect(r.refused).toBe(false);
    // the line and the gate are back, and the fence stands on it
    expect(d.plan.land.boundary).toEqual(before.plan.land.boundary);
    expect(d.plan.land.gate).toEqual(before.plan.land.gate);
    expect(edgeProblems(d)).toEqual([]);
    // B's work: the renamed row is the couple's own now and stays as B left it, the bench and the rename stay
    if (added) expect(d.plan.items.find((i) => i.id === added.id)?.label).toBe("Rosa's row");
    expect(d.plan.items.some((i) => i.label === "B's bench")).toBe(true);
    expect(d.plan.items.find((i) => i.id === tree.id)?.label).toBe("B renamed this");
    // the row B counted is laid on the line again: it is still there, and I name it so B can look it over
    expect(d.plan.items.some((i) => i.id === counted.id)).toBe(true);
    const words = landUndoWords(r, "Taken back: set the property line.");
    expect(words).toContain("Other changes were made since, so I put back the line and the gate and laid the living fence along the line again.");
    expect(r.relaid).toContain(counted.label);
    expect(words).toMatch(/Look over .+ changed since and now stands? on the line again\./);
    expect(words).not.toMatch(/[–—!]/);
  });

  it("B removes something the change moved: it stays removed", async () => {
    let d = started();
    const before = d;
    const step = smaller(d);
    d = go(d, step);
    const after = d.plan.items;
    const moved = after.find((i) => !isFence(i) && i.at && JSON.stringify(before.plan.items.find((b) => b.id === i.id)?.at) !== JSON.stringify(i.at))!;
    d = go(d, { step: "item.remove", id: moved.id }, PB);
    await undoOf(() => d, (x) => (d = x), before, step, after);
    expect(d.plan.items.some((i) => i.id === moved.id || i.label === moved.label)).toBe(false);
  });

  it("a row the change added that a guest has since promised stays, and I say so", async () => {
    let d = started();
    const before = d;
    const step = shapeStep(d.plan.land, PLAN_ID, "oval");
    d = go(d, step);
    const after = d.plan.items;
    const added = after.filter((i) => isFence(i) && !before.plan.items.some((b) => b.id === i.id));
    expect(added.length).toBeGreaterThan(0);
    d = promise(d, [added[0].id]);
    const r = await undoOf(() => d, (x) => (d = x), before, step, after);
    expect(r.refused).toBe(false);
    expect(Array.from(new Set(r.kept))).toEqual([added[0].label]);
    expect(d.plan.items.some((i) => i.id === added[0].id)).toBe(true);
    expect(d.plan.land.boundary).toEqual(before.plan.land.boundary);
    const said = landUndoWords(r, "Taken back: the oval.");
    expect(said).toMatch(/stays as it is, because someone is already bringing plants for it\.$/);
    expect(said).not.toMatch(/[–—!]/);
  });

  it("a row that cannot come back is said, not dropped without a word", () => {
    const r = { done: 2, exact: true, refused: false, kept: [], back: 0, lost: 3, relaid: [] };
    expect(landUndoWords(r, "Taken back: the oval.")).toBe("Taken back: the oval. I could not bring back 3 things the change had taken away.");
    expect(landUndoWords({ ...r, refused: true }, "x")).toBe("I could not put the land back as it was.");
  });
});

describe("review 2: a line with no room inside, or one that crosses itself, is refused", () => {
  const cases: [string, Point[]][] = [
    ["three corners in a row", [{ x: 5, y: 5 }, { x: 20, y: 5 }, { x: 40, y: 5 }]],
    ["a sliver 0.4 m wide", [{ x: 5, y: 5 }, { x: 40, y: 5 }, { x: 40, y: 5.4 }, { x: 5, y: 5.4 }]],
    ["a line that crosses itself", [{ x: 5, y: 5 }, { x: 40, y: 30 }, { x: 40, y: 5 }, { x: 5, y: 30 }]],
    ["a spike that runs out and back along itself", [{ x: 5, y: 5 }, { x: 25, y: 5 }, { x: 25, y: 15 }, { x: 35, y: 15 }, { x: 25, y: 15.0001 }, { x: 5, y: 15 }]],
  ];
  it("a soft line whose corners do not cross but whose drawn curve does is refused as a soft line, and kept as a line of true corners", () => {
    const d = started();
    const line = [{ x: 8, y: 1 }, { x: 23, y: 32 }, { x: 25, y: 34 }, { x: 35, y: 33 }];
    expect(lineTrouble(line)).toBeNull();
    expect(lineTrouble(line, true)).toBe("crosses");
    expect(() => go(d, { step: "land.set", boundary: line, boundarySoft: true })).toThrow(/bad/);
    expect(() => go(d, tracedLineStep(line))).not.toThrow();
    expect(lineRefusedWords(d.plan.land, { step: "land.set", boundary: line, boundarySoft: true })).toMatch(/^That line crosses itself/);
  });
  for (const [name, line] of cases) {
    it(`${name}: the rules refuse it, the design is untouched, and the design says why before sending`, () => {
      const d = started();
      expect(() => go(d, tracedLineStep(line))).toThrow(/bad/);
      expect(() => go(d, editedLineStep(d.plan.land, line))).toThrow(/bad/);
      const words = lineRefusedWords(d.plan.land, tracedLineStep(line));
      expect(words).toMatch(/^That line (crosses itself|leaves no room inside it)[,.]/);
      expect(words).not.toMatch(/[–—!]/);
    });
  }
  it("a strip a meter wide and every line the app makes are still taken", () => {
    const d = started();
    const strip = [{ x: 5, y: 5 }, { x: 40, y: 5 }, { x: 40, y: 6.1 }, { x: 5, y: 6.1 }];
    expect(lineTrouble(strip)).toBeNull();
    for (const c of changes(d)) if (c.step.step === "land.set" && c.step.boundary) expect(lineTrouble(c.step.boundary), c.name).toBeNull();
  });
  it("a smaller frame may not squeeze a line with room into one with none", () => {
    let d = started();
    d = go(d, tracedLineStep([{ x: 2, y: 2 }, { x: 60, y: 2 }, { x: 60, y: 30 }, { x: 2, y: 30 }]));
    expect(() => go(d, { step: "land.set", widthM: 2.2, depthM: 40 })).toThrow(/bad/);
  });
});

describe("the design and the rules look at the same line, so neither refuses what the other takes", () => {
  type LandStep = Extract<Step, { step: "land.set" }>;
  const on = (line: Point[], soft = false): Docs => { const d = started(); return { ...d, plan: { ...d.plan, items: [], land: { ...d.plan.land, widthM: 100, depthM: 75, boundary: line, boundarySoft: soft || undefined } } }; };
  const taken = (d: Docs, step: LandStep) => { try { go(d, step); return true; } catch { return false; } };
  /** the design has words exactly when the rules refuse */
  const agree = (d: Docs, step: LandStep, what: string) => { const ok = taken(d, step); expect(lineRefusedWords(d.plan.land, step) === "", `${what}: ${JSON.stringify([d.plan.land.boundary, d.plan.land.boundarySoft, step])}`).toBe(ok); return ok; };
  const flowing = [{ x: 57, y: 30 }, { x: 37, y: 10 }, { x: 16, y: 52 }, { x: 80, y: 51 }];
  const five = [{ x: 45, y: 26 }, { x: 75, y: 37 }, { x: 72, y: 11 }, { x: 84, y: 63 }, { x: 44, y: 43 }];
  const traced = [{ x: 35, y: 47 }, { x: 76, y: 17 }, { x: 73, y: 57 }, { x: 19, y: 48 }];

  it("a corner moved, or taken away, so that only the curve crosses itself is not sent, and I say why (CI's run 52488928036)", () => {
    for (const [line, next] of [[flowing, [{ x: 83, y: 50 }, ...flowing.slice(1)]], [five, five.slice(1)]]) {
      const d = on(line, true);
      expect(lineTrouble(next)).toBeNull(); // sound by its corners, which is all the design looked at
      const step = editedLineStep(d.plan.land, next) as LandStep;
      expect(taken(d, step)).toBe(false);
      expect(lineRefusedWords(d.plan.land, step)).toMatch(/^That line crosses itself/);
      expect(agree(on(line), tracedLineStep(next) as LandStep, "the same corners, traced")).toBe(true);
    }
  });
  it("a traced line is not made a curve that crosses itself, and I say so; a curve can always be given its true corners", () => {
    const d = on(traced);
    expect(taken(d, { step: "land.set", boundarySoft: true })).toBe(false);
    expect(lineRefusedWords(d.plan.land, { step: "land.set", boundarySoft: true })).toMatch(/^Drawn as a flowing curve, your line crosses itself/);
    expect(agree(on(flowing, true), { step: "land.set", boundarySoft: false }, "true corners")).toBe(true);
  });
  it("agree on every way a line is changed, on lines of every kind", () => {
    let seed = 7;
    const r = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    const spot = () => ({ x: Math.round(r() * 1100) / 10 - 5, y: Math.round(r() * 850) / 10 - 5 }); // some of them off the land
    const ring = (n: number) => Array.from({ length: n }, (_, i) => { const a = ((i + r() * 0.6) / n) * 2 * Math.PI; const q = 0.12 + r() * 0.36; return { x: 50 + Math.cos(a) * q * 100, y: 37.5 + Math.sin(a) * q * 75 }; });
    let refused = 0;
    for (let k = 0; k < 1500; k++) {
      const line = k % 5 === 0 ? [flowing, five, traced][(k / 5) % 3] : k % 5 === 1 ? Array.from({ length: 4 }, spot) : ring(4 + (k % 9));
      const d = on(line, k % 2 === 0);
      const i = k % line.length;
      const steps: [string, LandStep][] = [
        ["a corner moved", editedLineStep(d.plan.land, line.map((p, j) => (j === i ? spot() : p))) as LandStep],
        ["a corner added", editedLineStep(d.plan.land, cornerInsert(line, i) ?? line) as LandStep],
        ["a corner taken away", editedLineStep(d.plan.land, cornerRemove(line, i) ?? line) as LandStep],
        ["a line closed", tracedLineStep(Array.from({ length: 3 + (k % 3) }, spot)) as LandStep],
        ["drawn as a curve", { step: "land.set", boundarySoft: true }],
        ["given its true corners", { step: "land.set", boundarySoft: false }],
        ["a new size", { step: "land.set", widthM: 3 + r() * 120, depthM: 3 + r() * 90 }],
        ["a soft shape", softShapeStep(d.plan.land, `seed ${k}`) as LandStep],
      ];
      for (const [what, step] of steps) if (!agree(d, step, what)) refused++;
      expect(taken(d, steps[7][1]), "a soft starting shape is always taken").toBe(true);
    }
    expect(refused).toBeGreaterThan(1000); // it tried what is refused as well
  });
});

describe("review 3: a promised row keeps its own plant's spacing and is never laid over another row", () => {
  it("a promised tree row on a land that has only a hedge", () => {
    let d = started();
    const trees = d.plan.items.filter((i) => isFence(i) && i.role === "fence-tree");
    d = promise(d, [trees[0].id, trees[3].id], 2);
    const r = reshape({ widthM: 30, depthM: 22 }, PLAN_ID, "oval");
    const e = go(d, { step: "land.set", widthM: 30, depthM: 22, boundary: r.boundary!, boundarySoft: true, gate: r.gate });
    for (const t of [trees[0], trees[3]]) {
      const now = e.plan.items.find((i) => i.id === t.id)!;
      expect(now, t.label).toBeTruthy();
      const len = Math.hypot(now.row!.x - now.at!.x, now.row!.y - now.at!.y);
      const gap = Math.min(4, Math.max(1.5, PLANTS.find((p) => p.id === now.plantId)!.spacingM / 2));
      // its own spacing: one more tree than the gaps that fit, and no more (unless more are promised)
      expect(now.qty, `${t.label} at its own spacing`).toBe(Math.max(2, Math.round(len / gap) + 1));
      // no other fence row lies along it
      for (const o of e.plan.items.filter((i) => isFence(i) && i.id !== now.id)) {
        const overlap = rowPoints(o).filter((p) => segDist(p, now.at!, now.row ?? now.at!) < 0.3).length;
        expect(overlap, `${o.label} lies over ${t.label}`).toBeLessThan(2);
      }
    }
    expect(edgeProblems(e)).toEqual([]);
  });
  it("a kept row of another plant is spaced for its own plant", () => {
    let d = started();
    const tree = d.plan.items.find((i) => isFence(i) && i.role === "fence-tree")!;
    // the couple chose a different tree for this row
    const other = PLANTS.find((p) => p.id !== tree.plantId && plantsFor("fence-tree", d.plan.land).some((q) => q.id === p.id) && Math.abs(p.spacingM - PLANTS.find((q) => q.id === tree.plantId)!.spacingM) >= 2);
    if (!other) return;
    d = go(d, { step: "item.update", id: tree.id, patch: { plantId: other.id } });
    const e = go(d, shapeStep(d.plan.land, PLAN_ID, "oval"));
    const now = e.plan.items.find((i) => i.id === tree.id)!;
    const len = Math.hypot(now.row!.x - now.at!.x, now.row!.y - now.at!.y);
    const gap = Math.min(4, Math.max(1.5, other.spacingM / 2));
    expect(Math.abs(len - (now.qty - 1) * gap)).toBeLessThan(0.2);
  });
});

describe("review 4: what I say is what was done", () => {
  it("never says stretches were taken away when none were", () => {
    let d = started();
    d = promise(d, d.plan.items.filter(isFence).map((i) => i.id));
    const r = reshape({ widthM: 30, depthM: 22 }, PLAN_ID, "oval");
    const e = go(d, { step: "land.set", widthM: 30, depthM: 22, boundary: r.boundary!, boundarySoft: true, gate: r.gate });
    expect(d.plan.items.filter((i) => !e.plan.items.some((x) => x.id === i.id))).toEqual([]);
    expect(edgeWords(d.plan, e.plan)).not.toMatch(/took away/);
  });
  it("says how many were added and how many taken away, when both happen", () => {
    const d = started();
    const e = go(d, shapeStep(d.plan.land, PLAN_ID, "square"));
    const gone = d.plan.items.filter((i) => isFence(i) && !e.plan.items.some((x) => x.id === i.id));
    expect(gone.length).toBeGreaterThan(0);
    // the same design, with one new row besides: as if the change had both added and taken away
    const extra = { ...e.plan.items.find(isFence)!, id: "new-row" };
    const both = { ...e.plan, items: [...e.plan.items, extra] };
    const words = edgeWords(d.plan, both);
    expect(words).toContain(`I added 1 stretch of the same plants and took away ${gone.length} stretches no guest had promised. A stretch with a name of its own is never taken away.`);
    expect(edgeWords(d.plan, e.plan)).toContain(`took away ${gone.length} stretches no guest had promised. A stretch with a name of its own is never taken away.`);
  });
});

describe("review 5: the edge is known by its name", () => {
  const gateOn = (d: Docs, i: number) => {
    const line = d.plan.land.boundary!;
    const a = line[i];
    const b = line[(i + 1) % line.length];
    return { x: Math.round(((a.x + b.x) / 2) * 10) / 10, y: Math.round(((a.y + b.y) / 2) * 10) / 10 };
  };
  const c = (d: Docs) => ({ x: d.plan.land.widthM / 2, y: d.plan.land.depthM / 2 });
  const inward = (d: Docs, k: number) => (p: Point) => ({ x: Math.round((p.x + (c(d).x - p.x) * k) * 10) / 10, y: Math.round((p.y + (c(d).y - p.y) * k) * 10) / 10 });

  it("a row that keeps its edge name follows the line, even moved well inside; I say how many went back and how to keep one", () => {
    let d = started();
    const row = d.plan.items.find((i) => isFence(i) && i.role === "fence-tree")!;
    d = later(d, { step: "item.update", id: row.id, patch: { at: inward(d, 0.3)(row.at!), row: inward(d, 0.3)(row.row!) } });
    const e = go(d, shapeStep(d.plan.land, PLAN_ID, "bean"));
    expect(edgeProblems(e)).toEqual([]);
    const words = edgeWords(d.plan, e.plan);
    expect(words).toContain("1 stretch of the living fence stood away from the line, and I laid it back on it. To keep a stretch where you put it, give it a name of its own.");
    expect(words).not.toMatch(/by hand|earlier line/);
  });

  it("a row the couple named is theirs: never moved along the line or taken away, through a gate drag and new lines, and no row is laid over it", () => {
    let d = started();
    const row = d.plan.items.find((i) => isFence(i) && i.role === "fence-tree")!;
    d = later(d, { step: "item.update", id: row.id, patch: { label: "Grandmother Ines's oaks" } });
    const mine = d.plan.items.find((i) => i.id === row.id)!;
    const g = go(d, { step: "land.set", gate: gateOn(d, 5) });
    expect(g.plan.items.find((i) => i.id === row.id)!.at, "a gate drag leaves it").toEqual(mine.at);
    for (const step of [editedLineStep(d.plan.land, d.plan.land.boundary!.map((p, i) => (i === 9 ? { x: p.x + 3, y: p.y + 2 } : p))), shapeStep(d.plan.land, PLAN_ID, "oval"), shapeStep(d.plan.land, PLAN_ID, "square")]) {
      const e = go(d, step);
      const there = e.plan.items.find((i) => i.id === row.id)!;
      expect(there.label).toBe("Grandmother Ines's oaks");
      if (rowPoints(mine).every((p) => inside(p, landCorners(e.plan.land)))) expect(there.at, "left where it stands while it is inside").toEqual(mine.at);
      // no row of the living fence lies along it
      for (const o of e.plan.items.filter((i) => isFence(i))) {
        const over = rowPoints(o).filter((p) => segDist(p, there.at!, there.row ?? there.at!) < 0.5).length;
        expect(over, `${o.label} lies over the couple's row`).toBeLessThan(3);
      }
    }
  });

  it("a second hedge a person added near the line, under their own name, is never taken away", () => {
    let d = sized(1200);
    const hr = d.plan.items.find(isFence)!;
    const nudge = (p: Point) => ({ x: Math.round((p.x + 0.6) * 10) / 10, y: Math.round((p.y + 0.6) * 10) / 10 });
    d = later(d, { step: "item.add", item: { role: "fence-shrub", plantId: hr.plantId, label: "our second hedge", at: nudge(hr.at!), ...(hr.row ? { row: nudge(hr.row) } : {}), qty: 5, when: "day", gift: { open: true } } });
    const mine = d.plan.items[d.plan.items.length - 1];
    for (const shape of LAND_SHAPES) {
      const e = go(d, shapeStep(d.plan.land, PLAN_ID, shape));
      expect(e.plan.items.find((i) => i.id === mine.id)?.label, shape).toBe("our second hedge");
    }
  });

  it("a design saved before this PR, its fence moved row by row when the land grew (each row its own time), is read the same as a new one", () => {
    let d = started();
    // what the land size choices did before: the frame and the line grew, then every fence row moved outward with its own item.update
    const k = 1.2;
    const land = d.plan.land;
    d = { ...d, plan: { ...d.plan, land: { ...land, widthM: Math.round(land.widthM * k * 10) / 10, depthM: Math.round(land.depthM * k * 10) / 10, boundary: land.boundary!.map((p) => ({ x: Math.round(p.x * k * 10) / 10, y: Math.round(p.y * k * 10) / 10 })), gate: { x: Math.round(land.gate.x * k * 10) / 10, y: Math.round(land.gate.y * k * 10) / 10 } } } };
    const scale = (p: Point) => ({ x: Math.round(p.x * k * 10) / 10, y: Math.round(p.y * k * 10) / 10 });
    let t = 0;
    for (const it of d.plan.items.filter((i) => i.at)) {
      d = applyStep(d, { step: "item.update", id: it.id, patch: { at: scale(it.at!), ...(it.row ? { row: scale(it.row) } : {}) } }, PA, { ...ctx, now: new Date(Date.UTC(2026, 10, 20, 9, 0, t++)).toISOString() }).docs;
    }
    const rows = d.plan.items.filter(isFence);
    expect(rows.length).toBeGreaterThan(10);
    const e = go(d, shapeStep(d.plan.land, PLAN_ID, "bean"));
    // every row of the fence is still the fence: none is dropped from it and left inside, and the fence stands on the new line
    for (const r of rows) {
      const now = e.plan.items.find((i) => i.id === r.id);
      if (now) expect(rowPoints(now).every((p) => loopDist(p, landCorners(e.plan.land)) <= FENCE_M), r.label).toBe(true);
    }
    expect(edgeProblems(e)).toEqual([]);
    expect(edgeWords(d.plan, e.plan)).not.toMatch(/by hand/);
  });

  it("a gate drag moves no row that stood on the line away from either gate", () => {
    for (const d of [started(), sized(1200), sized(300)]) {
      for (const i of [2, 5, 9, 13]) {
        const g = gateOn(d, i);
        const e = go(d, { step: "land.set", gate: g });
        expect(edgeProblems(e), `side ${i}`).toEqual([]);
        const far = (it: Item) => [d.plan.land.gate, e.plan.land.gate].every((q) => segDist(q, it.at!, it.row ?? it.at!) > 8.5);
        for (const it of d.plan.items.filter((x) => isFence(x) && far(x))) {
          const now = e.plan.items.find((x) => x.id === it.id);
          expect(now && placeKey(now), `side ${i}: ${it.label}`).toBe(placeKey(it));
        }
        // only a row that stood wholly in the new gateway, and that nobody chose, is taken away
        const gone = d.plan.items.filter((x) => !e.plan.items.some((y) => y.id === x.id));
        for (const x of gone) expect(rowPoints(x).every((p) => Math.hypot(p.x - g.x, p.y - g.y) < 2.6), `side ${i}: ${x.label} was not in the gateway`).toBe(true);
        if (gone.length) expect(edgeWords(d.plan, e.plan, { gateAsked: true, gate: g })).toMatch(/stood where the gate now is, since no guest had promised/);
      }
    }
  });
});

describe("review: the same change sent twice changes nothing the second time", () => {
  it("for every change the app can send, on three sizes", () => {
    for (const d of [started(), sized(1200), sized(300)]) {
      for (const c of changes(d)) {
        const a = go(d, c.step);
        const b = go(a, c.step);
        expect(b.plan.items.map(placeKey), c.name).toEqual(a.plan.items.map(placeKey));
        expect(b.plan.land.gate, c.name).toEqual(a.plan.land.gate);
      }
    }
  });
  it("when the item limit cuts the rows a refit would add", () => {
    let d = started();
    const room = LIMITS.items - d.plan.items.length - 3;
    const pile = Array.from({ length: room }, (_, k) => ({ role: "seat" as const, label: `seat ${k}`, at: { x: 40 + (k % 30), y: 30 + Math.floor(k / 30) * 0.5 }, qty: 1, when: "day" as const, gift: { open: false } }));
    for (let k = 0; k < pile.length; k += 400) d = go(d, { step: "item.addMany", items: pile.slice(k, k + 400) });
    const step = shapeStep(d.plan.land, PLAN_ID, "oval");
    const a = go(d, step);
    expect(a.plan.items.length).toBeLessThanOrEqual(LIMITS.items);
    const b = go(a, step);
    expect(b.plan.items.map(placeKey)).toEqual(a.plan.items.map(placeKey));
  });
});

/* ---------------- the follow-ups after PR 52 ---------------- */

describe("follow-up 1: a row a person draws is theirs, never mistaken for the living fence", () => {
  const drawn = (d: Docs) => {
    const W = d.plan.land.widthM;
    const D = d.plan.land.depthM;
    // a row of hazels drawn a meter or two in from the east edge, the way the palette's row tool makes it
    return rowItem({ kind: "plant", role: "fence-shrub", plantId: "hazel" }, { x: W - 2, y: D * 0.35 }, { x: W - 2, y: D * 0.65 }, d.plan)!;
  };
  it("is named by the fence, not along it, so the rules leave it where it was drawn and never take it away", () => {
    let d = started();
    const item = drawn(d);
    expect(item.label).toMatch(/^the hazels by the east fence$/);
    d = go(d, { step: "item.add", item });
    const mine = d.plan.items[d.plan.items.length - 1];
    expect(isEdgeRow(mine)).toBe(false);
    for (const step of [shapeStep(d.plan.land, PLAN_ID, "square"), smaller(d), shapeStep(d.plan.land, PLAN_ID, "oval")]) {
      const e = go(d, step);
      const there = e.plan.items.find((i) => i.id === mine.id);
      expect(there, "never taken away").toBeTruthy();
      if (rowPoints(mine).every((p) => inside(p, landCorners(e.plan.land)))) expect(there!.at, "left where it was drawn while inside").toEqual(mine.at);
      expect(edgeProblems(e)).toEqual([]);
    }
  });
  it("a row drawn before this change still carries the old name: it is part of the living fence and is laid on the new line with the rest", () => {
    let d = started();
    const item = { ...drawn(d), label: "the hazels along the east fence" };
    d = go(d, { step: "item.add", item });
    const old = d.plan.items[d.plan.items.length - 1];
    expect(isEdgeRow(old)).toBe(true);
    // the oval needs more stretches than there are rows, so no row is taken away: this one is laid on the line
    const e = go(d, shapeStep(d.plan.land, PLAN_ID, "oval"));
    expect(d.plan.items.filter((i) => !e.plan.items.some((x) => x.id === i.id))).toEqual([]);
    const there = e.plan.items.find((i) => i.id === old.id)!;
    expect(there.at).not.toEqual(old.at);
    expect(rowPoints(there).every((p) => inside(p, landCorners(e.plan.land)) && loopDist(p, landCorners(e.plan.land)) <= FENCE_M)).toBe(true);
    expect(edgeProblems(e)).toEqual([]);
  });

  it("a plant change renames a row of the living fence in its edge form, and a drawn row in its own form", () => {
    let d = started();
    const W = d.plan.land.widthM;
    // a row of the living fence (as the layout names it, with and without the end it is at) and a row drawn by the fence
    const edgeRow = (label: string, y: number) => ({ role: "fence-shrub" as const, plantId: "hazel", label, at: { x: W * 0.3, y }, row: { x: W * 0.6, y }, qty: 9, when: "day" as const, gift: { open: true } });
    d = go(d, { step: "item.add", item: edgeRow("the hazels along the north fence", 1.6) });
    d = go(d, { step: "item.add", item: edgeRow("the other hazels of the north hedge, west end", 2.4) });
    d = go(d, { step: "item.add", item: drawn(d) });
    const [fence, hedge, mine] = d.plan.items.slice(-3);
    expect(mine.label).toBe("the hazels by the east fence");
    const renamed = (it: Item) => {
      const was = autoLabel(it, d.plan);
      return was !== null && was === it.label ? autoLabel({ ...it, plantId: "elderberry" }, d.plan) : null;
    };
    expect(renamed(fence)).toBe("the elderberries along the north fence");
    expect(renamed(hedge)).toBe("the other elderberries of the north hedge, west end");
    expect(renamed(mine)).toBe("the elderberries by the east fence");
    // the drawn row's new name still cannot be taken for the living fence
    expect(isEdgeRow({ ...mine, label: renamed(mine)! })).toBe(false);
    // a name the couple changed is theirs: no rename
    expect(renamed({ ...fence, label: "Grandmother Ines's hazels" })).toBeNull();
  });

  it("whenever stretches are taken away, the sentence says no guest promised them and how to keep one", () => {
    const d = started();
    const e = go(d, shapeStep(d.plan.land, PLAN_ID, "square"));
    expect(edgeWords(d.plan, e.plan)).toMatch(/The fence is shorter now, so I took away \d+ stretches no guest had promised\. A stretch with a name of its own is never taken away\./);
    expect(edgeWords(d.plan, e.plan)).not.toMatch(/nobody had chosen/);
  });
});

describe("follow-up 2: a row of the living fence left where it stood is said, with a count", () => {
  it("a line too small for any stretch: every row stays near where it stood, brought inside, and the sentence counts them from the rule", () => {
    const d = started();
    const rows = d.plan.items.filter(isFence);
    const step = tracedLineStep([{ x: 30, y: 30 }, { x: 31.5, y: 30 }, { x: 31.5, y: 31.5 }, { x: 30, y: 31.5 }]);
    const e = go(d, step);
    const fit = fitToLine(d.plan.land, e.plan.land, d.plan.items, () => 0, { id: () => "x", by: "a", at: "" });
    expect(fit.report.left).toBe(rows.length);
    // none taken away; each brought in toward the middle (a row longer than the land is wide stops at the middle)
    const mid = { x: 30.75, y: 30.75 };
    for (const r of rows) {
      const now = e.plan.items.find((i) => i.id === r.id);
      expect(now, r.label).toBeTruthy();
      const len = Math.hypot((r.row ?? r.at!).x - r.at!.x, (r.row ?? r.at!).y - r.at!.y);
      if (len < 1) expect(rowPoints(now!).every((p) => inside(p, landCorners(e.plan.land))), r.label).toBe(true);
      expect(Math.hypot(now!.at!.x - mid.x, now!.at!.y - mid.y), r.label).toBeLessThan(Math.hypot(r.at!.x - mid.x, r.at!.y - mid.y));
    }
    expect(edgeChange(d.plan, e.plan).left).toBe(fit.report.left);
    expect(edgeWords(d.plan, e.plan)).toContain(`${rows.length} stretches of the living fence had no place along the line, so I left them where they stood, or brought them inside where the line left them out.`);
  });
  it("a line the fence fits leaves no row behind, and says none", () => {
    const d = started();
    const e = go(d, shapeStep(d.plan.land, PLAN_ID, "square"));
    expect(edgeChange(d.plan, e.plan).left).toBe(0);
    expect(edgeWords(d.plan, e.plan)).not.toMatch(/had no place/);
  });
});

describe("follow-up 3: the exact undo looks once more before it patches", () => {
  it("something someone adds while the undo runs stays, and it becomes the put the line back case", async () => {
    let d = started();
    const before = d;
    const step = smaller(d);
    d = go(d, step);
    const after = d.plan.items;
    let injected = false;
    const act = async (s: Step) => {
      try {
        d = go(d, s);
        // right after the land goes back, the other partner adds a bench
        if (s.step === "land.set" && !injected) {
          injected = true;
          d = go(d, { step: "item.add", item: { role: "seat", label: "the bench Rosa placed", at: { x: Math.round(d.plan.land.widthM / 2), y: Math.round(d.plan.land.depthM / 2) }, qty: 1, when: "day", gift: { open: false } } }, PB);
        }
        return {};
      } catch {
        return null;
      }
    };
    const r = await runLandUndo({ added: [], removed: [], changed: [], ties: [], land: landBack(before.plan.land, step)!, before: before.plan.items, after }, d.plan.items, act, async () => d.plan.items);
    expect(r.exact).toBe(false);
    expect(d.plan.items.some((i) => i.label === "the bench Rosa placed")).toBe(true);
    expect(d.plan.land.boundary).toEqual(before.plan.land.boundary);
    expect(edgeProblems(d)).toEqual([]);
  });
  it("the rule's own rows do not count as someone's change", () => {
    let d = started();
    const before = d.plan.items;
    const e = go(d, shapeStep(d.plan.land, PLAN_ID, "oval"));
    const back = go(e, landBack(d.plan.land, shapeStep(d.plan.land, PLAN_ID, "oval"))!);
    expect(changedMeanwhile(before, e.plan.items, back.plan.items)).toBe(false);
  });
});

describe("follow-up 4: the exact undo clears a row the way back gave", () => {
  it("a one plant stretch that the way back gave a row is put back whole, as it was", async () => {
    let d = started();
    const W = d.plan.land.widthM;
    // one hazel of the north hedge, no row
    d = later(d, { step: "item.add", item: { role: "fence-shrub", plantId: "hazel", label: "the hazels of the north hedge, east end", at: { x: W * 0.7, y: 1.6 }, qty: 1, when: "day", gift: { open: true } } });
    const before = d;
    const step = shapeStep(d.plan.land, PLAN_ID, "oval");
    d = go(d, step);
    const after = d.plan.items;
    const r = await runLandUndo({ added: [], removed: [], changed: [], ties: [], land: landBack(before.plan.land, step)!, before: before.plan.items, after }, d.plan.items, actOn(() => d, (x) => (d = x)), async () => d.plan.items);
    expect(r.exact).toBe(true);
    const key = (it: Item) => JSON.stringify([it.role, it.plantId, it.label, it.at, it.row ?? null, it.qty, it.area ?? null, it.path ?? null]);
    expect(d.plan.items.map(key).sort()).toEqual(before.plan.items.map(key).sort());
  });
});

describe("follow-up 5: a line saved before lines were checked, that crosses itself", () => {
  it("a gate drag moves only the gate onto it, changes nothing else, and I say why", () => {
    let d = started();
    const cross = [{ x: 5, y: 5 }, { x: 60, y: 45 }, { x: 60, y: 5 }, { x: 5, y: 45 }];
    d = { ...d, plan: { ...d.plan, land: { ...d.plan.land, boundary: cross, boundarySoft: undefined } } };
    const e = go(d, { step: "land.set", gate: { x: 60, y: 20 } });
    expect(e.plan.items).toEqual(d.plan.items);
    expect(e.plan.land.gate).toEqual({ x: 60, y: 20 });
    expect(edgeWords(d.plan, e.plan, { gateAsked: true, gate: { x: 60, y: 20 } })).toBe("Your line crosses itself, so I moved only the gate onto it. Draw the line again and the living fence will follow it.");
  });
  it("switching between a flowing curve and true corners runs no rule on the fence: nothing moves", () => {
    let d = started();
    const cross = [{ x: 5, y: 5 }, { x: 60, y: 45 }, { x: 60, y: 5 }, { x: 5, y: 45 }];
    d = { ...d, plan: { ...d.plan, land: { ...d.plan.land, boundary: cross, boundarySoft: undefined } } };
    const e = go(d, { step: "land.set", boundarySoft: true });
    expect(e.plan.items).toEqual(d.plan.items);
  });
});
