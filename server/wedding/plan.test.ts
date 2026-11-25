/*
 * The design stage: the pure rules (labels, counts, moving, who is here) and
 * a server render of the stage in the sample wedding.
 */

import * as React from "react";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Router } from "wouter";
import { describe, expect, it, vi } from "vitest";

// a stand-in for the store, so a test can hand a screen any view it likes (the sample provider still works as before)
const swap = vi.hoisted(() => ({ ctx: null as unknown }));
vi.mock("../../client/src/components/wedding/store", async (original) => {
  const real = await original<typeof import("../../client/src/components/wedding/store")>();
  return { ...real, useWedding: () => (swap.ctx ?? real.useWedding()), usePace: (ms: number) => (swap.ctx ? undefined : real.usePace(ms)) };
});

import DesignStage from "../../client/src/components/wedding/plan/DesignStage";
import ItemPanel from "../../client/src/components/wedding/plan/ItemPanel";
import LayerToggles, { presentLayers, toggleName } from "../../client/src/components/wedding/plan/LayerToggles";
import ListView from "../../client/src/components/wedding/plan/ListView";
import {
  addPoint,
  ago,
  areaItem,
  areaQty,
  copyItem,
  cornerAdd,
  cornerInsert,
  cornerMove,
  cornerRemove,
  countsLine,
  duplicateOf,
  edgeWord,
  keyStep,
  layerDefaultLabel,
  layerPlantItem,
  lineItem,
  movedBy,
  nearestLandmark,
  notesFor,
  paletteFor,
  pathMiddle,
  placeItem,
  plantsForLayerHere,
  roleLabel,
  rowItem,
  rowLabel,
  rowQty,
  scaleMath,
  singleItem,
  singleLabel,
  plantInfo,
  startLayout,
  startRectangle,
  undoPoint,
  whoIsHere,
  withMoved,
  wordsFor,
} from "../../client/src/components/wedding/plan/helpers";
import { SampleProvider, useWedding } from "../../client/src/components/wedding/store";
import { demoDocs } from "../../shared/wedding/demo";
import { itemName, roleName } from "../../shared/wedding/geometry";
import { landNotes, layerCounts } from "../../shared/wedding/land";
import { itemIn as itemSchema, stepSchema } from "../../shared/wedding/steps";
import { LAYERS, LIMITS, type Actor, type Docs, type Item, type Plan, type View } from "../../shared/wedding/types";
import { viewFor } from "../../shared/wedding/view";
import { PA, freshWedding, run } from "./testkit";

// store.tsx has no automatic-runtime pragma, so give its classic JSX the React it asks for
(globalThis as { React?: unknown }).React = React;

const plan = () => demoDocs().plan;
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");

describe("labels", () => {
  it("calls a pear near the pond 'the pear by the pond'", () => {
    const p = plan();
    const pond = p.items.find((i) => i.role === "pond")!;
    const at = { x: (pond.at?.x ?? 0) + (pond.area?.w ?? 16) / 2 + 3, y: pond.at?.y ?? 0 };
    const info = plantInfo({ plantId: "pear" })!;
    expect(singleLabel(info, at, p)).toBe("the pear by the pond");
    expect(nearestLandmark(at, p.items)?.word).toBe("pond");
  });

  it("falls back to a part of the land when no landmark is near", () => {
    const p: Plan = { ...plan(), items: [] };
    const info = plantInfo({ plantId: "pear" })!;
    expect(singleLabel(info, { x: 10, y: 10 }, p)).toBe("the pear in the northwest");
    expect(singleLabel(info, { x: 50, y: 50 }, p)).toBe("the pear in the middle");
  });

  it("names a row along a side of the land as a fence", () => {
    const p: Plan = { ...plan(), items: [] };
    const info = plantInfo({ plantId: "hazel" })!;
    expect(edgeWord({ x: 98, y: 40 }, p.land)).toBe("east");
    expect(rowLabel(info, { x: 98, y: 10 }, { x: 98, y: 90 }, p)).toBe("the hazels along the east fence");
  });

  it("follows which way is up", () => {
    const p: Plan = { ...plan(), items: [] };
    const turned = { ...p.land, upIs: "E" as const };
    expect(edgeWord({ x: 50, y: 1 }, turned)).toBe("east");
  });
});

describe("how many", () => {
  it("fills a row with its length over the spacing, plus one", () => {
    expect(rowQty(30, 3)).toBe(11);
    expect(rowQty(10, 2.5)).toBe(5);
    expect(rowQty(0.5, 3)).toBe(1);
    expect(rowQty(0, 3)).toBe(1);
  });
  it("fills an area from its size and the room each plant takes", () => {
    expect(areaQty(10, 10, 2)).toBe(25);
    expect(areaQty(8, 5, 0.6)).toBe(111);
    expect(areaQty(1, 1, 5)).toBe(1);
    expect(areaQty(400, 400, 0.3)).toBe(2000);
  });
  it("builds a row and an area with those counts", () => {
    const p: Plan = { ...plan(), items: [] };
    const c = { kind: "plant", role: "fence-shrub", plantId: "hazel" } as const;
    const row = rowItem(c, { x: 2, y: 2 }, { x: 2, y: 27 }, p)!;
    expect(row.qty).toBe(rowQty(25, 2.5));
    expect(row.row).toEqual({ x: 2, y: 27 });
    const area = areaItem(c, { x: 50, y: 50 }, p, { w: 10, h: 10 })!;
    expect(area.qty).toBe(areaQty(10, 10, 2.5));
    const one = singleItem({ kind: "plant", role: "orchard", plantId: "pear" }, { x: 40, y: 40 }, p)!;
    expect(one.qty).toBe(1);
    expect(one.when).toBe("day");
    expect(placeItem("pond", { x: 30, y: 30 }, p).area).toBeTruthy();
  });
});

describe("moving", () => {
  it("steps 1 m, or 5 m with Shift, on the arrow keys only", () => {
    expect(keyStep("ArrowRight", false)).toEqual({ dx: 1, dy: 0 });
    expect(keyStep("ArrowUp", false)).toEqual({ dx: 0, dy: -1 });
    expect(keyStep("ArrowLeft", true)).toEqual({ dx: -5, dy: 0 });
    expect(keyStep("ArrowDown", true)).toEqual({ dx: 0, dy: 5 });
    expect(keyStep("a", false)).toBeNull();
  });
  it("moves a row whole, keeps it on the land, and moves an area by its middle", () => {
    const land = { widthM: 100, depthM: 100 };
    const row = { at: { x: 10, y: 10 }, row: { x: 10, y: 40 } };
    expect(movedBy(row, 5, 5, land)).toEqual({ at: { x: 15, y: 15 }, row: { x: 15, y: 45 } });
    expect(movedBy(row, 0, 200, land)).toEqual({ at: { x: 10, y: 70 }, row: { x: 10, y: 100 } });
    expect(movedBy({ at: { x: 50, y: 50 } }, -80, 0, land)).toEqual({ at: { x: 0, y: 50 } });
  });
  it("shows a moved item in the plan it hands the map, and leaves the real plan alone", () => {
    const p = plan();
    const it = p.items.find((i) => i.at && !i.row)!;
    const moved = withMoved(p, it.id, 3, 0);
    expect(moved.items.find((i) => i.id === it.id)!.at!.x).toBeCloseTo(Math.min(100, it.at!.x + 3), 1);
    expect(p.items.find((i) => i.id === it.id)!.at!.x).toBe(it.at!.x);
  });
});

describe("who is here", () => {
  it("names the other partner and what they are changing, for 30 seconds", () => {
    const p = plan();
    const now = Date.parse("2026-12-01T10:00:00.000Z");
    const it = p.items[0];
    it.touchedBy = "b";
    it.touchedAt = new Date(now - 10_000).toISOString();
    expect(whoIsHere(p, "a", now)).toBe(`John is changing ${it.label}`);
    expect(whoIsHere(p, "b", now)).toBeNull();
    expect(whoIsHere(p, "a", now + 60_000)).toBeNull();
  });
  it("says how long ago in plain words", () => {
    const now = Date.parse("2026-12-01T10:00:00.000Z");
    expect(ago(new Date(now - 5_000).toISOString(), now)).toBe("just now");
    expect(ago(new Date(now - 120_000).toISOString(), now)).toBe("2 minutes ago");
    expect(ago(new Date(now - 3 * 3600_000).toISOString(), now)).toBe("3 hours ago");
  });
  it("writes the gentle count", () => {
    expect(countsLine({ day: 264, later: 1166 })).toBe("264 plants on the wedding day, 1,166 in later seasons.");
    expect(countsLine({ day: 0, later: 0 })).toBe("No plants yet.");
  });
});

describe("the palette", () => {
  it("offers plants that suit the climate, and the places and gifts", () => {
    const land = plan().land;
    const groups = paletteFor(land);
    const names = groups.flatMap((g) => g.entries.map((e) => e.name));
    expect(names).toContain("Pear");
    expect(names).not.toContain("Ceiba");
    expect(groups.map((g) => g.title)).toContain("Gifts with no spot");
    expect(groups.map((g) => g.title)).toContain("Shelter and ways");
  });

  it("offers the nine layers, each with its name and hint", () => {
    const g = paletteFor(plan().land).find((x) => x.title === "Food forest")!;
    expect(g.entries.map((e) => e.name)).toEqual(LAYERS.map((l) => l.name));
    expect(g.entries).toHaveLength(9);
    for (const [i, e] of g.entries.entries()) {
      expect(e.hint).toBe(LAYERS[i].hint);
      expect(e.choice).toEqual({ kind: "layer", role: "layer-plant", layer: LAYERS[i].id });
    }
  });

  it("offers water, soil and waste, shelter and ways, and wildlife", () => {
    const groups = paletteFor(plan().land);
    const names = (title: string) => groups.find((g) => g.title === title)?.entries.map((e) => e.name) ?? [];
    expect(names("Water")).toEqual(["Pond", "Spring or well", "Water tank", "Greywater bed", "Creek", "Swale"]);
    expect(names("Soil and waste")).toEqual(["Compost", "Compost toilet or septic"]);
    expect(names("Shelter and ways")).toEqual(expect.arrayContaining(["House", "Building", "Path", "A named area", "Garden"]));
    expect(names("Wildlife")).toEqual(["A home for wildlife"]);
    const entry = (n: string) => groups.flatMap((g) => g.entries).find((e) => e.name === n)!;
    expect(entry("Creek").choice).toEqual({ kind: "line", role: "creek" });
    expect(entry("Path").choice).toEqual({ kind: "line", role: "path" });
    expect(entry("Compost toilet or septic").choice).toEqual({ kind: "place", role: "blackwater" });
    expect(entry("A named area").choice).toEqual({ kind: "place", role: "zone" });
    expect(entry("A home for wildlife").hint).toMatch(/whose home/);
  });

  it("builds the new places with an area and no gift until the couple open one", () => {
    const p: Plan = { ...plan(), items: [] };
    for (const role of ["well", "tank", "greywater", "blackwater", "compost", "habitat", "building", "zone"] as const) {
      const it = placeItem(role, { x: 40, y: 40 }, p);
      expect(it.area).toBeTruthy();
      expect(it.gift.open).toBe(false);
      expect(itemSchema.safeParse(it).success).toBe(true);
    }
    expect(placeItem("habitat", { x: 1, y: 1 }, p).label).toBe("a home for wildlife");
  });

  it("suggests plants of a layer that suit the climate", () => {
    const land = plan().land;
    for (const layer of [1, 2, 3] as const) expect(plantsForLayerHere(layer, land).length).toBeGreaterThan(0);
    for (const l of LAYERS) for (const pl of plantsForLayerHere(l.id, land)) expect(pl.climates).toContain(land.climate);
  });
});

describe("a food forest plant", () => {
  it("is placed by its layer, for a later season, and not yet offered as a gift", () => {
    const it = layerPlantItem(2, { x: 30, y: 30 });
    expect(it).toMatchObject({ role: "layer-plant", layer: 2, qty: 1, when: "later", gift: { open: false }, label: "a low tree" });
    expect(layerDefaultLabel(4)).toBe("an herb");
    expect(layerDefaultLabel(8)).toBe("a mushroom");
  });

  it("sends an item.add with the layer, and the plan keeps it", () => {
    const docs = freshWedding();
    const step = stepSchema.parse({ step: "item.add", item: layerPlantItem(7, { x: 12, y: 20 }) });
    const done = run(docs, step, PA);
    const made = done.docs.plan.items.find((i) => i.id === done.id)!;
    expect(made.role).toBe("layer-plant");
    expect(made.layer).toBe(7);
    expect(made.plantId).toBeUndefined();
  });

  it("is named by a suggestion (plant and label) or by typing (label only)", () => {
    const docs = freshWedding();
    const added = run(docs, stepSchema.parse({ step: "item.add", item: layerPlantItem(2, { x: 12, y: 20 }) }), PA);
    const pick = plantsForLayerHere(2, added.docs.plan.land)[0];
    const named = run(added.docs, stepSchema.parse({ step: "item.update", id: added.id, patch: { plantId: pick.id, label: pick.name } }), PA);
    expect(named.docs.plan.items[0]).toMatchObject({ plantId: pick.id, label: pick.name });
    const typed = run(added.docs, stepSchema.parse({ step: "item.update", id: added.id, patch: { label: "Grandmother's quince" } }), PA);
    expect(typed.docs.plan.items[0].label).toBe("Grandmother's quince");
    expect(typed.docs.plan.items[0].plantId).toBeUndefined();
  });
});

describe("lines", () => {
  const p: Plan = { ...plan(), items: [] };
  it("never sends fewer than two points", () => {
    expect(lineItem("creek", [], p)).toBeNull();
    expect(lineItem("creek", [{ x: 5, y: 5 }], p)).toBeNull();
    expect(lineItem("pond", [{ x: 5, y: 5 }, { x: 9, y: 9 }], p)).toBeNull();
    const two = lineItem("swale", [{ x: 5, y: 5 }, { x: 25, y: 9 }], p)!;
    expect(two.path).toHaveLength(2);
    expect(two.at).toEqual({ x: 5, y: 5 });
    expect(two.row).toBeUndefined();
    expect(stepSchema.safeParse({ step: "item.add", item: two }).success).toBe(true);
  });
  it("draws point by point, ignores a double tap, stops at the limit, and takes the last point back", () => {
    let path = addPoint([], { x: 1, y: 1 });
    expect(addPoint(path, { x: 1, y: 1 })).toHaveLength(1);
    path = addPoint(path, { x: 4, y: 4 });
    expect(path).toHaveLength(2);
    expect(undoPoint(path)).toEqual([{ x: 1, y: 1 }]);
    expect(undoPoint([])).toEqual([]);
    let long = path;
    for (let i = 0; i < 100; i++) long = addPoint(long, { x: 5 + i * 0.3, y: 8 });
    expect(long).toHaveLength(LIMITS.pathPoints);
  });
  it("names a second one 'another' and moves as a whole", () => {
    const first = lineItem("path", [{ x: 5, y: 5 }, { x: 25, y: 9 }], p)!;
    expect(first.label).toBe("the path");
    const docs = freshWedding();
    const added = run(docs, stepSchema.parse({ step: "item.add", item: first }), PA);
    expect(lineItem("path", [{ x: 5, y: 5 }, { x: 9, y: 9 }], added.docs.plan)!.label).toBe("another path");
    const line = added.docs.plan.items[0];
    const m = movedBy(line, 10, 5, added.docs.plan.land)!;
    expect(m.path).toEqual([{ x: 15, y: 10 }, { x: 35, y: 14 }]);
    const moved = run(added.docs, stepSchema.parse({ step: "item.update", id: line.id, patch: { at: m.at } }), PA);
    expect(moved.docs.plan.items[0].path).toEqual(m.path);
    const shown = withMoved(added.docs.plan, line.id, 10, 5);
    expect(shown.items[0].path).toEqual(m.path);
    expect(added.docs.plan.items[0].path![0]).toEqual({ x: 5, y: 5 });
  });
  it("puts its grip halfway along", () => {
    expect(pathMiddle([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }])).toEqual({ x: 10, y: 0 });
    expect(pathMiddle([{ x: 0, y: 0 }, { x: 10, y: 0 }])).toEqual({ x: 5, y: 0 });
  });
});

describe("duplicate and stamp", () => {
  const pear = () => plan().items.find((i) => i.role === "orchard" && i.at && !i.row && !i.area)!;
  it("copies a little to the side and keeps the fields", () => {
    const it = pear();
    const copy = duplicateOf(it, plan().land)!;
    expect(copy.at).toEqual({ x: it.at!.x + 3, y: it.at!.y + 3 });
    expect(copy).toMatchObject({ role: it.role, plantId: it.plantId, label: it.label, qty: it.qty, when: it.when, size: it.size, gift: it.gift });
    expect(stepSchema.safeParse({ step: "item.add", item: copy }).success).toBe(true);
  });
  it("goes the other way at an edge, and keeps a layer plant's layer", () => {
    const land = plan().land;
    const edge = { ...pear(), at: { x: land.widthM - 1, y: 40 } } as Item;
    expect(duplicateOf(edge, land)!.at!.x).toBe(land.widthM - 1 - 3);
    const lp = { ...pear(), role: "layer-plant", layer: 5, plantId: undefined, label: "clover" } as Item;
    expect(duplicateOf(lp, land)).toMatchObject({ role: "layer-plant", layer: 5, label: "clover" });
  });
  it("stamps the same thing wherever it is tapped, with a row keeping its length", () => {
    const land = plan().land;
    const it = pear();
    const stamped = copyItem(it, { x: 70, y: 20 }, land)!;
    expect(stamped).toMatchObject({ role: it.role, plantId: it.plantId, label: it.label, size: it.size, at: { x: 70, y: 20 } });
    const row = { ...it, at: { x: 10, y: 10 }, row: { x: 10, y: 40 } } as Item;
    expect(copyItem(row, { x: 50, y: 50 }, land)).toMatchObject({ at: { x: 50, y: 50 }, row: { x: 50, y: 80 } });
    expect(copyItem(row, { x: 50, y: 90 }, land)!.row).toEqual({ x: 50, y: 100 });
  });
  it("does not copy lines or gifts", () => {
    const line = { ...pear(), role: "creek", path: [{ x: 1, y: 1 }, { x: 5, y: 5 }] } as Item;
    expect(copyItem(line, { x: 10, y: 10 }, plan().land)).toBeNull();
    expect(copyItem({ ...pear(), role: "work" } as Item, { x: 10, y: 10 }, plan().land)).toBeNull();
  });
});

describe("the scale of a picture", () => {
  const img = { pxW: 2000, pxH: 1000, mPerPx: 0.05 };
  it("grows the picture by the real distance over the distance on the map", () => {
    // the pins are 50 m apart on the map and really 25 m apart: the picture is twice too big
    const r = scaleMath(img, { x: 10, y: 10 }, { x: 40, y: 50 }, 25)!;
    expect(r.mPerPx).toBeCloseTo(0.05 * (25 / 50), 10);
    expect(r.fullWidthM).toBeCloseTo(2000 * r.mPerPx, 10);
    expect(r.widthM).toBeCloseTo(50, 8);
    expect(r.depthM).toBeCloseTo(25, 8);
    expect(r.tooLarge).toBe(false);
    const double = scaleMath(img, { x: 0, y: 0 }, { x: 10, y: 0 }, 20)!;
    expect(double.mPerPx).toBeCloseTo(0.1, 10);
  });
  it("keeps the land inside the limits", () => {
    const small = scaleMath({ pxW: 100, pxH: 100, mPerPx: 0.05 }, { x: 0, y: 0 }, { x: 10, y: 0 }, 1)!;
    expect(small.widthM).toBe(LIMITS.landMinM);
    expect(small.depthM).toBe(LIMITS.landMinM);
    expect(small.tooLarge).toBe(false);
  });
  it("says so when the picture is larger than the largest land", () => {
    const big = scaleMath(img, { x: 0, y: 0 }, { x: 10, y: 0 }, 500)!;
    expect(big.fullWidthM).toBeGreaterThan(LIMITS.landMaxM);
    expect(big.tooLarge).toBe(true);
    expect(big.widthM).toBe(LIMITS.landMaxM);
    expect(big.depthM).toBeLessThanOrEqual(LIMITS.landMaxM);
  });
  it("refuses numbers that cannot make a scale", () => {
    expect(scaleMath(img, { x: 3, y: 3 }, { x: 3, y: 3 }, 10)).toBeNull();
    expect(scaleMath(img, { x: 0, y: 0 }, { x: 5, y: 0 }, 0)).toBeNull();
    expect(scaleMath(img, { x: 0, y: 0 }, { x: 5, y: 0 }, -4)).toBeNull();
    expect(scaleMath(img, { x: 0, y: 0 }, { x: 5, y: 0 }, Number.NaN)).toBeNull();
    expect(scaleMath(img, { x: 0, y: 0 }, { x: 0.001, y: 0 }, 5000)).toBeNull();
  });
  it("makes one land.set the plan accepts, with the picture's own size", () => {
    const r = scaleMath({ pxW: 800, pxH: 600, mPerPx: 0.125 }, { x: 0, y: 0 }, { x: 20, y: 0 }, 40)!;
    const step = stepSchema.safeParse({ step: "land.set", widthM: r.widthM, depthM: r.depthM, image: { at: { x: 0, y: 0 }, mPerPx: r.mPerPx, scaled: true } });
    expect(step.success).toBe(true);
    expect(r.widthM).toBeCloseTo(800 * 0.25, 8);
    expect(r.depthM).toBeCloseTo(600 * 0.25, 8);
  });
});

describe("the property line", () => {
  const square = [{ x: 10, y: 10 }, { x: 90, y: 10 }, { x: 90, y: 90 }, { x: 10, y: 90 }];
  it("adds corners one tap at a time, up to the limit, ignoring a double tap", () => {
    let c = cornerAdd([], { x: 1, y: 1 });
    c = cornerAdd(c, { x: 1, y: 1 });
    expect(c).toHaveLength(1);
    c = cornerAdd(c, { x: 9, y: 1 });
    expect(c).toHaveLength(2);
    for (let i = 0; i < 200; i++) c = cornerAdd(c, { x: 10 + i * 0.5, y: 5 + i });
    expect(c).toHaveLength(LIMITS.boundaryCorners);
  });
  it("adds a corner in the middle of a side, including the closing side", () => {
    expect(cornerInsert(square, 0)).toEqual([square[0], { x: 50, y: 10 }, square[1], square[2], square[3]]);
    expect(cornerInsert(square, 3)).toEqual([...square, { x: 10, y: 50 }]);
    expect(cornerInsert(square, 9)).toBe(square);
  });
  it("removes a corner but never goes below three", () => {
    const three = cornerRemove(square, 1);
    expect(three).toEqual([square[0], square[2], square[3]]);
    expect(cornerRemove(three, 0)).toBe(three);
    expect(cornerRemove(square, -1)).toBe(square);
  });
  it("moves one corner and leaves the rest", () => {
    const moved = cornerMove(square, 2, { x: 80, y: 95 });
    expect(moved[2]).toEqual({ x: 80, y: 95 });
    expect(moved[0]).toEqual(square[0]);
    expect(square[2]).toEqual({ x: 90, y: 90 });
  });
  it("starts from a rectangle the plan accepts, and is set and cleared with one land.set each", () => {
    const docs = freshWedding();
    const rect = startRectangle(docs.plan.land);
    expect(rect).toHaveLength(4);
    const set = run(docs, stepSchema.parse({ step: "land.set", boundary: rect }), PA);
    expect(set.docs.plan.land.boundary).toEqual(rect);
    const cleared = run(set.docs, stepSchema.parse({ step: "land.set", boundary: null }), PA);
    expect(cleared.docs.plan.land.boundary).toBeUndefined();
  });
});

/* ---------------- the stage, rendered on the server ---------------- */

function ListOfSample() {
  const { view } = useWedding();
  const claims = view.circle.claims.map((c) => ({ id: c.id, itemId: c.itemId, qty: c.qty, createdAt: c.createdAt, pending: c.pending }));
  return h(ListView, { plan: view.plan, claims, selectedId: null, onEdit: () => {} });
}

describe("the design stage", () => {
  const render = (child: React.ReactElement) =>
    renderToStaticMarkup(h(Router, { ssrPath: "/games/wedding/sample/design" } as never, h(SampleProvider, null, child)));

  it("shows the palette for the sample's climate and the quiet notes from the land", () => {
    const html = render(h(DesignStage));
    const t = text(html);
    expect(t).toContain("Great trees, for the great grandchildren");
    expect(t).toContain("Siberian cedar");
    expect(t).not.toContain("Ceiba");
    expect(t).toContain("Chosen for your climate. Add your own plant any time.");
    expect(t).toContain("Quiet notes from the land");
    const notes = landNotes(plan());
    expect(notes.length).toBeGreaterThan(0);
    expect(t).toContain(text(notes[0].text));
    expect(t).toMatch(/\d+ plants on the wedding day/);
    expect(html).toContain("<h1");
  });

  it("shows the land panel, the nine layers and the new groups", () => {
    const t = text(render(h(DesignStage)));
    expect(t).toContain("Your land");
    expect(t).toContain("Your bioregion or ecoregion, if you know it");
    expect(t).toContain("Names");
    for (const l of LAYERS) expect(t).toContain(l.name);
    for (const w of ["Food forest", "Soil and waste", "Shelter and ways", "Wildlife", "Spring or well", "Greywater bed", "Compost toilet or septic", "Creek", "Swale", "A home for wildlife"]) expect(t).toContain(w);
  });

  it("opens the item panel on a layer plant, with its layer and a way to copy it", () => {
    const p = plan();
    const lp = { ...p.items[0], id: "lp000001", role: "layer-plant", layer: 3, plantId: undefined, label: "a shrub", row: undefined, area: undefined, at: { x: 20, y: 20 } } as Item;
    const t = text(render(h(ItemPanel, { item: lp, plan: { ...p, items: [...p.items, lp] }, seat: "a", years: 20, notes: [], taken: 0, onGone: () => {}, onSelect: () => {}, onStamp: () => {} })));
    expect(t).toContain("Its layer");
    expect(t).toContain("Shrub");
    expect(t).toContain("Duplicate");
    expect(t).toContain("Place more like this");
    expect(t).toContain("How many plants");
  });

  it("opens the item panel on a line with no row, showing its length and no copy buttons", () => {
    const p = plan();
    const line = { ...p.items[0], id: "ln000001", role: "creek", path: [{ x: 10, y: 10 }, { x: 40, y: 10 }], at: { x: 10, y: 10 }, label: "the creek", row: undefined, area: undefined, plantId: undefined } as Item;
    const t = text(render(h(ItemPanel, { item: line, plan: { ...p, items: [...p.items, line] }, seat: "a", years: 20, notes: [], taken: 0, onGone: () => {}, onSelect: () => {}, onStamp: () => {} })));
    expect(t).toContain("30 meters long, drawn with 2 points");
    expect(t).not.toContain("Duplicate");
    expect(t).not.toContain("How many");
  });

  it("lists a layer plant and a line without crashing", () => {
    const p = plan();
    const lp = { ...p.items[0], id: "lp000001", role: "layer-plant", layer: 1, plantId: undefined, label: "the big walnut", row: undefined, area: undefined } as Item;
    const line = { ...p.items[0], id: "ln000001", role: "path", path: [{ x: 10, y: 10 }, { x: 40, y: 10 }], label: "the path", row: undefined, area: undefined, plantId: undefined } as Item;
    function Both() {
      return h(ListView, { plan: { ...p, items: [...p.items, lp, line] }, claims: [], selectedId: null, onEdit: () => {} });
    }
    const t = text(render(h(Both)));
    expect(t).toContain("the big walnut");
    expect(t).toContain("Tall tree layer");
    expect(t).toContain("the path");
    expect(t).toContain("30 m long, 2 points");
  });

  it("lists every item of the plan in the list view", () => {
    const t = text(render(h(ListOfSample)));
    const p = plan();
    for (const it of p.items) expect(t).toContain(it.label);
    expect(t).toContain("Add something without the map");
  });
});

/* ---------------- a land design is not a wedding ---------------- */

const tx = (html: string) => text(html.replace(/<!--[\s\S]*?-->/g, ""));
const sampleRender = (child: React.ReactElement) => renderToStaticMarkup(h(Router, { ssrPath: "/games/wedding/sample/design" } as never, h(SampleProvider, null, child)));
const NO_WEDDING = /wedding|speech|guest|gift|beloved|bride|groom|husband|wife/i;
const A: Actor = { role: "partner", seat: "a", guestId: "t-a" };

/** the sample, made into a homestead on its own: a mound from the books, a pear with its small plants, plants in three layers */
function landDocs(items?: "none"): Docs {
  const d = demoDocs();
  const base = d.plan.items.find((i) => i.role === "orchard") ?? d.plan.items[0];
  const mk = (id: string, over: Partial<Item>): Item => ({ ...base, id, row: undefined, area: undefined, plantId: undefined, custom: undefined, layer: undefined, companionOf: undefined, qty: 1, when: "later", gift: { open: true, talkFirst: true, findIt: "a nursery" }, ...over }) as Item;
  d.plan.kind = "land";
  d.plan.name = "Hillside homestead";
  d.plan.notes = [];
  d.plan.elders = { ...d.plan.elders, suggestions: [] };
  d.circle.claims = [];
  d.plan.items =
    items === "none"
      ? []
      : [
          mk("mound1", { role: "mound", label: "the mound", at: { x: 50, y: 50 }, area: { w: 5, h: 5 }, when: "day" }),
          mk("pear1", { role: "orchard", plantId: "pear", label: "the pear by the pond", at: { x: 30, y: 30 }, when: "day" }),
          mk("small1", { role: "companion", label: "comfrey for the pear", at: { x: 31, y: 31 }, companionOf: "pear1" }),
          mk("lp1", { role: "layer-plant", layer: 1, label: "the walnut", at: { x: 10, y: 10 } }),
          mk("lp3", { role: "layer-plant", layer: 3, label: "the currant", at: { x: 20, y: 10 }, qty: 14 }),
          mk("lp4", { role: "layer-plant", layer: 4, label: "the comfrey patch", at: { x: 40, y: 10 }, qty: 3 }),
        ];
  return d;
}

function ctxFor(view: View) {
  return { view, act: async () => null, busy: false, error: null, clearError() {}, links: async () => null, refresh: async () => {}, pace: () => () => {}, sample: false, base: "/w/test", ground: null, setGround: async () => false };
}
function drawFor(el: React.ReactElement, docs: Docs): string {
  swap.ctx = ctxFor(viewFor(docs, A));
  try {
    return renderToStaticMarkup(h(Router, { ssrPath: "/w/test/design" } as never, el));
  } finally {
    swap.ctx = null;
  }
}
const panelFor = (docs: Docs, id: string) => {
  const item = docs.plan.items.find((i) => i.id === id)!;
  return h(ItemPanel, { item, plan: docs.plan, seat: "a", years: 20, notes: [], taken: 0, onGone: () => {}, onSelect: () => {}, onStamp: () => {} });
};

describe("a land design's words", () => {
  it("wordsFor gives a homestead its own words and a wedding its old ones", () => {
    expect(wordsFor("wedding").years).toBe("Years from the wedding");
    expect(wordsFor(undefined)).toBe(wordsFor("wedding"));
    const w = wordsFor("land");
    expect([w.years, w.first, w.later]).toEqual(["Years from planting", "In the first planting", "In a later season"]);
    expect(w.counts({ day: 12, later: 30 })).toBe("12 plants in the first planting, 30 in later seasons.");
    expect(w.counts({ day: 1, later: 0 })).toBe("1 plant in the first planting.");
    expect(w.counts({ day: 0, later: 0 })).toBe("No plants yet.");
    expect(countsLine({ day: 12, later: 30 })).toBe("12 plants on the wedding day, 30 in later seasons.");
    expect(countsLine({ day: 12, later: 30 }, "land")).toBe("12 plants in the first planting, 30 in later seasons.");
  });

  it("names the mound for the kind of design", () => {
    expect(roleName("mound")).toBe("The wedding mound");
    expect(roleName("mound", "wedding")).toBe("The wedding mound");
    expect(roleName("mound", "land")).toBe("The mound");
    expect(itemName({ role: "mound" })).toBe("The wedding mound");
    expect(itemName({ role: "mound" }, "land")).toBe("The mound");
    expect(roleLabel("mound")).toBe("Wedding mound");
    expect(roleLabel("mound", "land")).toBe("Mound");
    const p = landDocs().plan;
    expect(placeItem("mound", { x: 10, y: 10 }, p).label).toBe("the mound");
    expect(placeItem("mound", { x: 10, y: 10 }, { ...p, kind: undefined }).label).toBe("the wedding mound");
  });

  it("starts from the books' layout with a plain mound, and a wedding keeps the wedding mound", () => {
    const land = demoDocs().plan.land;
    expect(startLayout(land, "land").find((i) => i.role === "mound")?.label).toBe("the mound");
    expect(startLayout(land, "wedding").find((i) => i.role === "mound")?.label).toBe("the wedding mound");
    expect(startLayout(land).map((i) => i.label)).toEqual(startLayout(land, "wedding").map((i) => i.label));
  });

  it("offers a land design the food forest first, no gifts and no mound", () => {
    const land = demoDocs().plan.land;
    const groups = paletteFor(land, "land");
    expect(groups[0].id).toBe("forest");
    expect(groups[0].title).toBe("Food forest");
    expect(groups.map((g) => g.title)).not.toContain("Gifts with no spot");
    const names = groups.flatMap((g) => g.entries.map((e) => e.name));
    expect(names.join(" | ")).not.toMatch(/mound|gift/i);
    expect(groups.some((g) => g.entries.some((e) => e.choice.kind === "gift"))).toBe(false);
    expect(names).toContain("Pond");
    // a wedding's palette is as it was
    const wedding = paletteFor(land);
    expect(wedding.map((g) => g.title)).toContain("Gifts with no spot");
    expect(wedding.flatMap((g) => g.entries.map((e) => e.name))).toContain("Wedding mound");
    expect(paletteFor(land, "wedding")).toEqual(wedding);
  });

  it("keeps the wedding-only notes out of a land design", () => {
    const d = landDocs();
    d.plan.items = d.plan.items.filter((i) => i.role !== "mound");
    expect(landNotes(d.plan).some((n) => n.id === "mound")).toBe(true);
    expect(notesFor(d.plan).some((n) => n.id === "mound")).toBe(false);
    const w = { ...d.plan, kind: undefined };
    expect(notesFor(w).map((n) => n.id)).toEqual(landNotes(w).map((n) => n.id));
    const crowded = { ...d.plan, items: [{ ...d.plan.items[0], id: "big", qty: 400, when: "day" as const }] };
    const note = notesFor(crowded).find((n) => n.id === "count");
    expect(note?.text).toContain("first planting");
    expect(note?.text).not.toMatch(NO_WEDDING);
  });
});

describe("a land design's screens", () => {
  it("shows the design stage with none of a wedding's words, and the food forest group first", () => {
    const docs = landDocs();
    const html = drawFor(h(DesignStage), docs);
    const t = tx(html);
    expect(t).not.toMatch(NO_WEDDING);
    expect(t).toContain("Years from planting");
    expect(t).toMatch(/\d+ plants? in the first planting, \d+ in later seasons/);
    expect(t).not.toContain("Gifts with no spot");
    expect(t).not.toContain("Wedding mound");
    expect(t).toContain("A child's tree");
    expect(html).toContain("Food forest");
    // the strip's first tab, which is open, is the food forest
    expect(html.indexOf("Food forest")).toBeLessThan(html.indexOf("Fruit"));
  });

  it("starts a land design from the books' hectare without a wedding day", () => {
    const t = tx(drawFor(h(DesignStage), landDocs("none")));
    expect(t).toContain("Start from the layout in the books");
    expect(t).toContain("Start with bare land");
    expect(t).not.toMatch(NO_WEDDING);
    expect(t).toContain("a mound beside it");
  });

  it("opens the item panel on a tree, a plant and the mound with no gifts at all", () => {
    const docs = landDocs();
    for (const id of ["pear1", "lp3", "mound1", "small1"]) {
      const t = tx(drawFor(panelFor(docs, id), docs));
      expect(t, id).not.toMatch(NO_WEDDING);
      expect(t, id).not.toContain("As a gift");
      expect(t, id).not.toContain("Guests can bring this");
      expect(t, id).toContain("What we call it");
      expect(t, id).toContain("In the first planting");
      expect(t, id).toContain("In a later season");
    }
    const tree = tx(drawFor(panelFor(docs, "pear1"), docs));
    expect(tree).toContain("Plants at its feet");
    expect(tree).not.toContain("small gifts");
    const mound = tx(drawFor(panelFor(docs, "mound1"), docs));
    expect(mound).toContain("The mound");
    expect(mound).not.toMatch(/wedding mound/i);
  });

  it("lists a land design with no gift group, status or wedding day", () => {
    const docs = landDocs();
    docs.plan.items.push({ ...docs.plan.items[3], id: "gift1", role: "work", at: undefined, label: "helping hands" } as Item);
    const t = tx(drawFor(h(ListView, { plan: docs.plan, claims: [], selectedId: null, onEdit: () => {} }), docs));
    expect(t.replace("helping hands", "")).not.toMatch(NO_WEDDING);
    expect(t).toContain("In the first planting.");
    expect(t).toContain("In a later season.");
    expect(t).toContain("Plants at the trees' feet");
    expect(t).not.toContain("Gifts with no spot");
    expect(t).not.toContain("Open to guests");
    expect(t).not.toContain("Not offered");
    // the add menu offers no gifts and no wedding mound
    expect(t).not.toContain("Wedding mound");
  });

  it("leaves every wedding screen as it was", () => {
    const html = sampleRender(h(DesignStage));
    const t = tx(html);
    expect(t).toContain("Years from the wedding");
    expect(t).toContain("Gifts with no spot");
    expect(t).toContain("Wedding mound");
    expect(t).toMatch(/\d+ plants on the wedding day/);
    const lp = tx(sampleRender(h(ListView, { plan: plan(), claims: [], selectedId: null, onEdit: () => {} })));
    expect(lp).toContain("Planted on the wedding day.");
    expect(lp).toMatch(/Open to guests|Not offered to guests/);
    const orchard = plan().items.find((i) => i.role === "orchard")!;
    const panel = tx(sampleRender(h(ItemPanel, { item: orchard, plan: plan(), seat: "a", years: 20, notes: [], taken: 0, onGone: () => {}, onSelect: () => {}, onStamp: () => {} })));
    expect(panel).toContain("The words the speech will use.");
    expect(panel).toContain("Planted on the wedding day");
    expect(panel).toContain("A later season");
    expect(panel).toContain("As a gift");
    expect(panel).toContain("Its small gifts");
  });
});

describe("the layers control", () => {
  it("lists only the layers the plan has plants in, with their counts", () => {
    const docs = landDocs();
    const counts = layerCounts(docs.plan);
    const found = presentLayers(counts);
    expect(found.map((l) => l.id)).toEqual([1, 2, 3, 4]);
    expect(found.find((l) => l.id === 3)).toEqual({ id: 3, name: "Shrub", count: 14 });
    expect(toggleName(found.find((l) => l.id === 3)!)).toBe("Show shrub, 14 plants");
    expect(toggleName({ id: 1, name: "Tall tree", count: 1 })).toBe("Show tall tree, 1 plant");
    expect(presentLayers(layerCounts({ ...docs.plan, items: [] }))).toEqual([]);
  });

  it("shows one 44 px toggle for each, all on, in the design stage", () => {
    const docs = landDocs();
    const html = drawFor(h(DesignStage), docs);
    expect(html).toContain('aria-label="Layers"');
    for (const name of ["Show tall tree, 1 plant", "Show low tree, 1 plant", "Show shrub, 14 plants", "Show herb, 4 plants"]) {
      const m = html.match(new RegExp(`<button[^>]*aria-label="${name}"[^>]*>`));
      expect(m, name).not.toBeNull();
      expect(m![0]).toContain('aria-pressed="true"');
      expect(m![0]).toContain("wr-seg-btn");
    }
    // the layers with no plants are not offered, and nothing is hidden, so there is no "Show all"
    expect(html).not.toContain("Show ground cover");
    expect(html).not.toContain("Show vine");
    expect(html).not.toContain(">Show all<");
  });

  it("offers Show all, and the Layers control is the same in a wedding", () => {
    const hidden = tx(renderToStaticMarkup(h(LayerToggles, { layers: presentLayers(layerCounts(landDocs().plan)), hidden: [3], onToggle: () => {}, onShowAll: () => {} })));
    expect(hidden).toContain("Show all");
    const html = renderToStaticMarkup(h(LayerToggles, { layers: presentLayers(layerCounts(landDocs().plan)), hidden: [3], onToggle: () => {}, onShowAll: () => {} }));
    expect(html).toMatch(/aria-label="Show shrub, 14 plants"[^>]*aria-pressed="false"|aria-pressed="false"[^>]*aria-label="Show shrub, 14 plants"/);
    expect(renderToStaticMarkup(h(LayerToggles, { layers: [], hidden: [], onToggle: () => {}, onShowAll: () => {} }))).toBe("");
    expect(sampleRender(h(DesignStage))).toContain('aria-label="Layers"');
  });
});
