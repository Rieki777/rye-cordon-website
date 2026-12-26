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
import GuildSheet, { GuildOffer, guildStep, readStamp, writeStamp } from "../../client/src/components/wedding/plan/GuildSheet";
import ItemPanel from "../../client/src/components/wedding/plan/ItemPanel";
import Palette from "../../client/src/components/wedding/plan/Palette";
import Wholeness from "../../client/src/components/wedding/plan/Wholeness";
import NeighborsPanel, { neighborsLine } from "../../client/src/components/wedding/plan/NeighborsPanel";
import { NEIGHBORS, homesIn, neighborsFor } from "../../shared/wedding/neighbors";
import LayerToggles, { presentLayers, toggleName } from "../../client/src/components/wedding/plan/LayerToggles";
import ListView from "../../client/src/components/wedding/plan/ListView";
import ChildCorner, { HoldToLeave } from "../../client/src/components/wedding/plan/ChildCorner";
import CornerPanel from "../../client/src/components/wedding/plan/CornerPanel";
import { WalkControls, locWords, type WalkApi } from "../../client/src/components/wedding/plan/WalkTool";
import {
  HOLD_MS,
  KID_THINGS,
  OUTSIDE_LINE,
  cleanChildName,
  cornerItem,
  cornerLabel,
  cornerTreeItem,
  cornerView,
  cornersOf,
  fromView,
  holdTimer,
  insideCorner,
  isCorner,
  kidPlace,
  possessive,
  standingIn,
  treeOf,
  undoLast,
  type KidKind,
} from "../../client/src/components/wedding/plan/corner";
import {
  GROWING_STEPS,
  atHome,
  countAtHome,
  choicesToMove,
  clearOldChoices,
  growingAtHome,
  growingKey,
  oldChoices,
  parseGrowing,
  sizeForGrowing,
  type Growing,
} from "../../client/src/components/wedding/plan/growing";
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
  GARDEN_HINT,
  keyStep,
  layerDefaultLabel,
  layerPlantItem,
  lineItem,
  movedBy,
  nearestLandmark,
  notesFor,
  paletteFor,
  homeAction,
  choiceName,
  choiceWords,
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
import GrowsHere from "../../client/src/components/wedding/plan/GrowsHere";
import { LandNotes } from "../../client/src/components/wedding/plan/Notes";
import { HEALING_PARTNERS } from "../../shared/wedding/healingPartners";
import {
  GROW_ANNUALS,
  YOUNG_LEAD,
  addable,
  groupByLayer,
  growAnnualsStep,
  mixRows,
  mixSummary,
  plantMixStep,
  stageNearest,
  styleStep,
  suggestedMix,
  treesNear,
  treesOf,
  windowFor,
  withPlant,
  withoutPlant,
  youngStages,
  youngTreesOf,
} from "../../client/src/components/wedding/plan/garden";
import { gardenWords, mixSizeFor, polycultureFor, youngForestMix } from "../../shared/wedding/polyculture";
import { demoDocs } from "../../shared/wedding/demo";
import { itemName, roleName } from "../../shared/wedding/geometry";
import { defaultPicks, guildFor, guildItems } from "../../shared/wedding/guilds";
import { landNotes, layerCounts } from "../../shared/wedding/land";
import { KEYLINE_CAUTION, KEYPOINT_WORDS, SCALE_OF_PERMANENCE, keylineGuide } from "../../shared/wedding/keyline";
import { scentPlan, windShelter } from "../../shared/wedding/scent";
import { sunHere } from "../../shared/wedding/sun";
import { LAND_SHAPES, landOutline, organicBoundary, shapeIsSoft } from "../../shared/wedding/geometry";
import SunPanel, { KeylineCard, ScentCard, SunCard, WindbreakCard } from "../../client/src/components/wedding/plan/SunPanel";
import WindowsField, { WINDOWS_WHY } from "../../client/src/components/wedding/plan/Windows";
import { AreaGhost } from "../../client/src/components/wedding/plan/LandOverlays";
import LandPanel from "../../client/src/components/wedding/plan/LandPanel";
import { ShapeAsk, ShapeCards } from "../../client/src/components/wedding/plan/ShapePicker";
import { BoundaryControls } from "../../client/src/components/wedding/plan/LandTools";
import { hedgeItem, isRound, pondItem, reshape, sideCell, smoothThrough, spotItem, swaleItem, toggleSide, treeShadeLine, windbreakItem } from "../../client/src/components/wedding/plan/nature";
import { areaDefault, editedLineStep, outsideCount, pickPlan, shapeNow, shapeStep, softShapeStep, tracedLineStep, wordsFor } from "../../client/src/components/wedding/plan/helpers";
import { ORDER_SOURCE, wholeness, wholenessLine } from "../../shared/wedding/wholeness";
import { itemIn as itemSchema, stepSchema } from "../../shared/wedding/steps";
import { GARDEN_STYLES, LAYERS, LIMITS, gardenStyle, layerInfo, type Actor, type Docs, type Item, type Plan, type View } from "../../shared/wedding/types";
import { viewFor } from "../../shared/wedding/view";
import { PA, freshWedding, makeCtx, run } from "./testkit";

// store.tsx has no automatic-runtime pragma, so give its classic JSX the React it asks for
(globalThis as { React?: unknown }).React = React;

const plan = () => demoDocs().plan;
/** a plain square hectare, for the tests that reason about straight sides */
const SQUARE = () => ({ ...plan().land, widthM: 100, depthM: 100, boundary: undefined, boundarySoft: undefined });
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
    const p: Plan = { ...plan(), items: [], land: SQUARE() };
    const info = plantInfo({ plantId: "pear" })!;
    expect(singleLabel(info, { x: 10, y: 10 }, p)).toBe("the pear in the northwest");
    expect(singleLabel(info, { x: 50, y: 50 }, p)).toBe("the pear in the middle");
  });

  it("names a row along a side of the land as a fence", () => {
    const p: Plan = { ...plan(), items: [], land: SQUARE() };
    const info = plantInfo({ plantId: "hazel" })!;
    expect(edgeWord({ x: 98, y: 40 }, p.land)).toBe("east");
    expect(rowLabel(info, { x: 98, y: 10 }, { x: 98, y: 90 }, p)).toBe("the hazels by the east fence");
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
  it("names the other partner and what they are changing, for a few seconds", () => {
    const p = plan();
    const now = Date.parse("2026-12-01T10:00:00.000Z");
    for (const i of p.items) i.touchedBy = "a";
    const it = p.items[0];
    it.touchedBy = "b";
    it.touchedAt = new Date(now - 5_000).toISOString();
    expect(whoIsHere(p, "a", now)).toBe(`John is changing ${it.label}`);
    expect(whoIsHere(p, "b", now)).toBeNull();
    expect(whoIsHere(p, "a", now + 10_000)).toBeNull();
  });
  it("says nothing after a change that stamped many things at once, like starting a layout", () => {
    const p = plan();
    const now = Date.parse("2026-12-01T10:00:00.000Z");
    const stamp = new Date(now - 2_000).toISOString();
    for (const i of p.items) {
      i.touchedBy = "b";
      i.touchedAt = stamp;
    }
    expect(whoIsHere(p, "a", now)).toBeNull();
    // one thing changed after the layout is named, and only that one
    const one = p.items[3];
    one.touchedAt = new Date(now - 1_000).toISOString();
    expect(whoIsHere(p, "a", now)).toBe(`John is changing ${one.label}`);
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

  it("holds Custom features second: four homes of the looks we lean to, and five things drawn in a shape of their own", () => {
    const g = paletteFor(plan().land, "land").find((x) => x.id === "custom")!;
    expect(g.title).toBe("Custom features");
    expect(g.entries.map((e) => e.name)).toEqual(["Solarpunk ceramic dome", "Earthship", "Cob roundhouse", "Bamboo home", "Water of your own shape", "A swale of your own shape", "A healing whole", "An area of your own shape", "A patch of plants of your own shape"]);
    expect(g.entries.slice(0, 4).map((e) => (e.choice.kind === "place" ? e.choice.look : null))).toEqual(["ceramic-dome", "earthship", "cob-round", "bamboo"]);
    // the partners' palette is given their words (the design stage and its list pass them); with none it is the soft hint
    const whole = paletteFor(plan().land, "land", { healing: HEALING_PARTNERS }).find((x) => x.id === "custom")!.entries.find((e) => e.name === "A healing whole")!;
    expect(whole.hint).toMatch(/microbiology, the life of your soil/);
    expect(whole.hint).toMatch(/Miyawaki/);
    const soft = g.entries.find((e) => e.name === "A healing whole")!;
    expect(soft.hint).toMatch(/Miyawaki/);
    expect(soft.hint).not.toMatch(/humanure/i);
  });

  it("comes in one order for a wedding and a land design: the food forest, Custom features, then water and shelter, then the trees", () => {
    const land = plan().land;
    const wedding = paletteFor(land, "wedding").map((g) => g.id);
    const homestead = paletteFor(land, "land").map((g) => g.id);
    expect(wedding.slice(0, 5)).toEqual(["forest", "custom", "water", "shelter", "great"]);
    expect(homestead).toEqual(wedding.filter((id) => id !== "gifts"));
    expect(wedding.at(-1)).toBe("gifts");
  });

  it("offers the nine layers, each with its name and a hint of plants that suit this land", () => {
    const land = plan().land;
    const g = paletteFor(land).find((x) => x.title === "Food forest")!;
    expect(g.entries.map((e) => e.name)).toEqual(LAYERS.map((l) => l.name));
    expect(g.entries).toHaveLength(9);
    for (const [i, e] of g.entries.entries()) {
      expect(e.hint).toBe(layerHint(LAYERS[i].id, land));
      expect(e.choice).toEqual({ kind: "layer", role: "layer-plant", layer: LAYERS[i].id });
    }
  });

  it("offers water, soil and waste, shelter and ways, and wildlife", () => {
    const groups = paletteFor(plan().land);
    const names = (title: string) => groups.find((g) => g.title === title)?.entries.map((e) => e.name) ?? [];
    expect(names("Water")).toEqual(["Pond", "Spring or well", "Water tank", "Greywater reed bed", "Creek", "Swale"]);
    expect(names("Soil and waste")).toEqual(["Compost", "Compost toilet or septic"]);
    expect(names("Shelter and ways")).toEqual(expect.arrayContaining(["House", "Building", "Path", "A named area", "Garden"]));
    expect(names("Wild neighbors")).toEqual(["A home for wild neighbors"]);
    const entry = (n: string) => groups.flatMap((g) => g.entries).find((e) => e.name === n)!;
    expect(entry("Creek").choice).toEqual({ kind: "line", role: "creek" });
    expect(entry("Path").choice).toEqual({ kind: "line", role: "path" });
    expect(entry("Compost toilet or septic").choice).toEqual({ kind: "place", role: "blackwater" });
    expect(entry("A named area").choice).toEqual({ kind: "place", role: "zone" });
    expect(entry("A home for wild neighbors").hint).toMatch(/whose home/);
  });

  it("builds the new places with an area and no gift until the couple open one", () => {
    const p: Plan = { ...plan(), items: [] };
    for (const role of ["well", "tank", "greywater", "blackwater", "compost", "habitat", "building", "zone"] as const) {
      const it = placeItem(role, { x: 40, y: 40 }, p);
      expect(it.area).toBeTruthy();
      expect(it.gift.open).toBe(false);
      expect(itemSchema.safeParse(it).success).toBe(true);
    }
    expect(placeItem("habitat", { x: 1, y: 1 }, p).label).toBe("a home for wild neighbors");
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
    const land = SQUARE();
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
    for (const w of ["Food forest", "Soil and waste", "Shelter and ways", "Wild neighbors", "Spring or well", "Greywater reed bed", "Compost toilet or septic", "Creek", "Swale", "A home for wild neighbors"]) expect(t).toContain(w);
  });

  it("opens the item panel on a layer plant, with its layer and a way to copy it", () => {
    const p = plan();
    const lp = { ...p.items[0], id: "lp000001", role: "layer-plant", layer: 3, plantId: undefined, label: "a shrub", row: undefined, area: undefined, at: { x: 20, y: 20 } } as Item;
    const t = text(render(h(ItemPanel, { item: lp, plan: { ...p, items: [...p.items, lp] }, seat: "a", years: 20, notes: [], taken: 0, onGone: () => {}, onSelect: () => {}, onStamp: () => {} })));
    expect(t).toContain("Its layer");
    expect(t).toContain("Shrub");
    expect(t).toContain("Duplicate");
    expect(t).toContain("More like this");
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

  it("opens an empty land design on its map with one first step, and the books' layout one quiet tap away", () => {
    // a land design chose bare land or a starter when it was made, so it is never asked again
    const t = tx(drawFor(h(DesignStage), landDocs("none")));
    expect(t).not.toContain("Start with bare land");
    expect(t).toContain("Your first planting");
    expect(t).toContain("Or start from the layout in the books");
    expect(t).not.toMatch(NO_WEDDING);
    // a wedding with nothing placed still chooses how to begin
    const d = demoDocs();
    d.plan.items = [];
    d.circle.claims = [];
    const w = tx(drawFor(h(DesignStage), d));
    expect(w).toContain("Start from the layout in the books");
    expect(w).toContain("Start with bare land");
  });

  it("opens the item panel on a tree, a plant and the mound with no gifts at all", () => {
    const docs = landDocs();
    for (const id of ["pear1", "lp3", "mound1", "small1"]) {
      const t = tx(drawFor(panelFor(docs, id), docs));
      expect(t, id).not.toMatch(NO_WEDDING);
      expect(t, id).not.toContain("As a gift");
      expect(t, id).not.toContain("Guests can bring this");
      expect(t, id).toContain("Its name");
      // the mound is no plant: it is there from the start, and only the plants are "in the first planting"
      expect(t, id).toContain(id === "mound1" ? "From the start" : "In the first planting");
      expect(t, id).toContain("In a later season");
    }
    const tree = tx(drawFor(panelFor(docs, "pear1"), docs));
    expect(tree).toContain("Plants at its feet");
    expect(tree).not.toContain("small gifts");
    const mound = tx(drawFor(panelFor(docs, "mound1"), docs));
    expect(mound).toContain("The mound");
    expect(mound).not.toMatch(/wedding mound/i);
  });

  it("R-21: the list says a healing whole is made together on the day, never that it is offered or not", () => {
    for (const [d, words] of [
      [demoDocs(), "Made together on the wedding day."],
      [(() => { const x = landDocs(); x.plan.plantingDay = true; return x; })(), "Made together on the planting day."],
    ] as const) {
      d.plan.items.push({ ...d.plan.items[0], id: "heal0001", role: "healing", label: "the healing whole", plantId: undefined, row: undefined, area: { w: 8, h: 6 }, at: { x: 30, y: 30 }, qty: 1, gift: { open: false } } as Item);
      const t = tx(drawFor(h(ListView, { plan: d.plan, claims: [], selectedId: null, onEdit: () => {} }), d));
      const at = t.search(/healing whole/i);
      expect(at, t.slice(0, 300)).toBeGreaterThanOrEqual(0);
      const line = t.slice(at, t.indexOf(" Edit", at));
      expect(line).toContain(words);
      expect(line).not.toMatch(/Not offered|Not open to the circle|Open to/);
    }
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
    expect(panel).toContain("The words used when it is named aloud.");
    expect(panel).toContain("Planted on the wedding day");
    expect(panel).toContain("A later season");
    expect(panel).toContain("As a gift");
    // the plants at a tree's feet are part of its design; they are gifts only in the registry
    expect(panel).toContain("at its feet");
    expect(panel).not.toMatch(/small gifts/i);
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
      expect(m![0]).toContain("wr-layer-chip");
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

/* ---------------- guilds and wholeness in the design stage ---------------- */

describe("the guild in the editor", () => {
  const appleOf = (docs: Docs) => docs.plan.items.find((i) => i.id === "i011")!;
  const sheet = (docs: Docs, item: Item) => h(GuildSheet, { item, plan: docs.plan, open: true, onClose: () => {}, onPlanted: () => {} });
  const panel = (docs: Docs, item: Item, over: Record<string, unknown> = {}) =>
    h(ItemPanel, { item, plan: docs.plan, seat: "a", years: 20, notes: [], taken: 0, onGone: () => {}, onSelect: () => {}, onStamp: () => {}, onGuild: () => {}, ...over });

  it("offers 'Want the apple guild?' on a tree, and not on a row or a small plant", () => {
    const docs = demoDocs();
    const t = tx(sampleRender(panel(docs, appleOf(docs))));
    expect(t).toContain("Want the apple guild?");
    expect(t).toContain("A ring of helpers for it, each with a job. You choose them.");
    const hazels = docs.plan.items.find((i) => i.row)!;
    expect(tx(sampleRender(panel(docs, hazels)))).not.toContain("guild?");
    const small = docs.plan.items.find((i) => i.role === "companion")!;
    expect(tx(sampleRender(panel(docs, small)))).not.toContain("guild?");
    // no offer when the screen gives no way to open one
    expect(tx(sampleRender(panel(docs, appleOf(docs), { onGuild: undefined })))).not.toContain("guild?");
  });

  it("says plainly that a plant from the open library has no guild yet", () => {
    const docs = demoDocs();
    const pp = { ...appleOf(docs), plantId: "pp-1234", custom: { name: "Quince", crownM: 4, heightM: 5 } } as Item;
    const t = tx(sampleRender(panel(docs, pp)));
    expect(t).not.toContain("guild?");
    expect(t).toContain("Guild suggestions come from my own library for now");
  });

  it("lists the helpers a guild planted, apart from the small gifts", () => {
    const docs = demoDocs();
    const apple = appleOf(docs);
    const g = guildFor(apple, docs.plan.land)!;
    const helpers = guildItems(g, defaultPicks(g), apple, docs.plan.land).map((it, k) => ({ ...it, id: `hh00000${k}`, touchedBy: "a", touchedAt: "2026-11-25T10:00:00.000Z" }) as Item);
    const next = { ...docs.plan, items: [...docs.plan.items, ...helpers] };
    const t = tx(sampleRender(h(ItemPanel, { item: apple, plan: next, seat: "a", years: 20, notes: [], taken: 0, onGone: () => {}, onSelect: () => {}, onStamp: () => {}, onGuild: () => {} })));
    expect(t).toContain("Its helpers");
    expect(t).toContain("the comfrey by the apple");
  });

  it("opens a sheet with the tree, each job, why, its strength word, choices and a skip", () => {
    const docs = demoDocs();
    const t = tx(sampleRender(sheet(docs, appleOf(docs))));
    expect(t).toContain("The apple guild");
    expect(t).toContain("Feeds the soil");
    expect(t).toContain("Makes mulch");
    expect(t).toContain("Reaches deep");
    expect(t).toContain("Calls the pollinators");
    expect(t).toContain("Covers the ground");
    expect(t).toContain("Hides plants by scent");
    for (const w of ["well shown", "widely practiced", "tradition says"]) expect(t).toContain(w);
    expect(t).toContain("not proven");
    expect(t).toContain("Skip this one");
    expect(t).toContain("Goumi");
    expect(t).toContain("Comfrey");
    expect(t).toContain("Plant this guild");
    expect(t).toContain("Save this guild as a stamp");
    expect(t).toContain("Guild suggestions come from my own library");
    const html = sampleRender(sheet(docs, appleOf(docs)));
    expect(html).toContain('role="img"');
    expect(html).toContain("A drawing of the apple in the middle");
    // every choice is a real button, pressed or not
    expect(html).toMatch(/<button[^>]*class="wr-seg-btn"[^>]*aria-pressed="true"/);
  });

  it("shows slots whose job is done as already here", () => {
    const docs = demoDocs();
    const t = tx(sampleRender(sheet(docs, docs.plan.items.find((i) => i.id === "i010")!)));
    expect(t).toContain("Already here: three comfrey plants for the apple by the garden");
  });

  it("renders for a land design with none of a wedding's words", () => {
    const docs = landDocs();
    const pear = docs.plan.items.find((i) => i.id === "pear1")!;
    const t = tx(drawFor(sheet(docs, pear), docs));
    expect(t).toContain("The pear guild");
    expect(t).not.toMatch(NO_WEDDING);
    const offer = tx(renderToStaticMarkup(h(GuildOffer, { name: "pear", onOpen: () => {}, onDismiss: () => {} })));
    expect(offer).toContain("Want the pear guild?");
    expect(offer).not.toMatch(NO_WEDDING);
    const p = tx(drawFor(panel(docs, pear), docs));
    expect(p).toContain("Want the pear guild?");
    expect(p).not.toMatch(NO_WEDDING);
  });

  it("sends one item.addMany with companionOf set to the tree, and nothing when nothing is picked", () => {
    const docs = demoDocs();
    const apple = appleOf(docs);
    const g = guildFor(apple, docs.plan.land)!;
    const step = guildStep(g, defaultPicks(g), apple, docs.plan.land)!;
    expect(step.step).toBe("item.addMany");
    if (step.step !== "item.addMany") throw new Error("not addMany");
    expect(step.items.length).toBeGreaterThan(3);
    expect(step.items.every((i) => i.companionOf === apple.id && i.role === "layer-plant" && i.when === "later" && i.gift.open === false)).toBe(true);
    expect(stepSchema.safeParse(step).success).toBe(true);
    expect(guildStep(g, {}, apple, docs.plan.land)).toBeNull();
    // the plan takes it as the helpers it is, in one go
    const base = freshWedding();
    const added = run(base, { step: "item.add", item: { role: "orchard", plantId: "apple", label: "the apple", at: { x: 40, y: 40 }, qty: 1, when: "day", gift: { open: true } } }, PA);
    const centre = added.docs.plan.items.find((i) => i.id === added.id)!;
    const g2 = guildFor(centre, added.docs.plan.land)!;
    const step2 = guildStep(g2, defaultPicks(g2), centre, added.docs.plan.land)!;
    const done = run(added.docs, stepSchema.parse(step2), PA, makeCtx(950));
    expect(done.docs.plan.items.length).toBeGreaterThan(added.docs.plan.items.length + 3);
    expect(done.docs.plan.items.filter((i) => i.companionOf === centre.id).length).toBe(step2.step === "item.addMany" ? step2.items.length : -1);
  });

  it("keeps a stamp in this browser only, and shrugs where the browser keeps nothing", () => {
    const g = globalThis as { window?: unknown };
    const before = g.window;
    try {
      expect(readStamp("apple")).toBeNull();
      expect(writeStamp("apple", { mulch: "yarrow" })).toBe(false);
      const store = new Map<string, string>();
      g.window = { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) } };
      expect(writeStamp("apple", { mulch: "yarrow", pest: null })).toBe(true);
      expect(readStamp("apple")).toEqual({ mulch: "yarrow", pest: null });
      expect(readStamp("pear")).toBeNull();
      store.set("wr-guild-stamp-apple", "not json");
      expect(readStamp("apple")).toBeNull();
      expect(readStamp(undefined)).toBeNull();
      g.window = {
        localStorage: {
          getItem: () => {
            throw new Error("blocked");
          },
          setItem: () => {
            throw new Error("blocked");
          },
        },
      };
      expect(readStamp("apple")).toBeNull();
      expect(writeStamp("apple", {})).toBe(false);
    } finally {
      g.window = before;
    }
  });

  it("opens the sheet with last time's picks first, and says so", () => {
    const g = globalThis as { window?: unknown };
    const before = g.window;
    try {
      const store = new Map<string, string>([["wr-guild-stamp-apple", JSON.stringify({ mulch: "yarrow" })]]);
      g.window = { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: () => {} } };
      const docs = demoDocs();
      const t = tx(sampleRender(sheet(docs, appleOf(docs))));
      expect(t).toContain("These are the helpers you used last time");
      expect(t).toContain("Use my suggestions instead");
    } finally {
      g.window = before;
    }
  });
});

describe("the nudge in the quiet notes", () => {
  it("asks about a tree that stands alone, in the notes from the land", () => {
    const t = tx(sampleRender(h(DesignStage)));
    expect(t).toContain("The apple by the sleeping place stands on its own. A ring of helpers could keep it company.");
  });
});

describe("How whole is it?", () => {
  it("is one line while closed, on a wedding and on a land design", () => {
    const html = sampleRender(h(DesignStage));
    const w = tx(html);
    expect(w).toContain("How whole is it?");
    expect(w).toContain(wholenessLine(wholeness(plan())));
    expect(w).toContain("Design in this order");
    expect(w).not.toContain("These gauges show");
    expect(html).toContain('aria-expanded="false"');
    const docs = landDocs();
    const l = tx(drawFor(h(DesignStage), docs));
    expect(l).toContain("How whole is it?");
    expect(l).toContain(wholenessLine(wholeness(docs.plan)));
    expect(l).not.toMatch(NO_WEDDING);
  });

  it("opens to eight gauges, each with a sentence, a next step and a button", () => {
    const html = sampleRender(h(Wholeness, { plan: plan(), onGo: () => {}, defaultOpen: true }));
    const t = tx(html);
    for (const g of wholeness(plan())) {
      expect(t, g.id).toContain(g.title);
      expect(t, g.id).toContain(g.sentence);
    }
    expect(t.match(/Next, a small step:/g)!.length).toBe(8);
    expect(t).toContain("These gauges show how our design is growing whole. They are not grades");
    expect(t).toContain("Nothing to add. Watch how the layers fill in.");
    expect(t).not.toContain("Place a mushroom");
    // no red: the kit's warm red is for care notes only
    expect(html).not.toContain("--wr-warm-red");
    expect(html).not.toContain("--wr-care");
    // the sample has no step left that needs a button; take the mushrooms out of its garden beds and the open layer has one
    const open = { ...plan(), items: plan().items.map((i) => ({ ...i, mix: i.mix?.filter((id) => plantById(id)?.layer !== 8) })) };
    const less = sampleRender(h(Wholeness, { plan: open, onGo: () => {}, defaultOpen: true }));
    expect(tx(less)).toContain("Still open: mushroom.");
    expect(less).toContain('<button type="button" class="wr-btn wr-btn-outline">Place a mushroom</button>');
  });

  it("opens 'Design in this order' with its source, a tick for each and a button that opens the group", () => {
    const html = sampleRender(h(Wholeness, { plan: plan(), onGo: () => {}, defaultOrder: true }));
    const t = tx(html);
    expect(t).toContain(ORDER_SOURCE);
    for (const w of ["1. Climate", "2. The shape of the land", "3. Water", "4. Ways in", "5. Trees", "6. Buildings", "7. Fences and divisions", "8. Soil"]) expect(t).toContain(w);
    // each reason is the scale of permanence's own
    for (const s of SCALE_OF_PERMANENCE) expect(t).toContain(s.why);
    expect(t).toContain("See the sun and wind");
    expect(t).toContain("Open water");
    expect(t).toContain("Open paths");
    expect(t).toContain("something is there");
    expect(t).toContain("nothing yet");
  });

  it("says 'your' and never 'wedding' in a land design, even fully open", () => {
    const docs = landDocs();
    const t = tx(drawFor(h(Wholeness, { plan: docs.plan, onGo: () => {}, defaultOpen: true, defaultOrder: true }), docs));
    expect(t).toContain("These gauges show how your design is growing whole.");
    expect(t).not.toMatch(NO_WEDDING);
  });
});

describe("the palette opens where a next step points", () => {
  it("brings a group heading into reach on the wide palette", () => {
    const groups = paletteFor(plan().land, "wedding");
    const wide = renderToStaticMarkup(h(Palette, { groups, choice: null, onChoose: () => {}, onGift: () => {}, layout: "column", kind: "wedding", show: { id: "water", n: 1 } }));
    expect(wide).toMatch(/<h3 id="pal-water" tabindex="-1"/);
    const strip = renderToStaticMarkup(h(Palette, { groups, choice: null, onChoose: () => {}, onGift: () => {}, layout: "strip", kind: "wedding", show: null }));
    expect(tx(strip)).toContain("Great trees");
  });
});

describe("Wild neighbors", () => {
  const tiny = (docs: Docs): Docs => ({ ...docs, plan: { ...docs.plan, land: { ...docs.plan.land, widthM: 10, depthM: 10, boundary: undefined } } });
  const withPin = (docs: Docs): Docs => ({ ...docs, plan: { ...docs.plan, land: { ...docs.plan.land, facts: { lat: 48.9, lon: 2.4, credit: "x", at: "2026-11-25T00:00:00.000Z" } } } });
  const closedLine = (p: Plan) => {
    const fit = neighborsFor(p.land);
    const homes = fit.filter((n) => homesIn(p).has(n.id)).length;
    return neighborsLine(homes, fit.length - homes);
  };

  it("is one line while closed, on a wedding and on a land design", () => {
    const w = sampleRender(h(DesignStage));
    expect(tx(w)).toContain("Wild neighbors");
    expect(tx(w)).toContain(closedLine(plan()));
    expect(tx(w)).toMatch(/\d+ homes? for wild neighbors, \d+ more who could come/);
    const docs = landDocs();
    const l = tx(drawFor(h(DesignStage), docs));
    expect(l).toContain("Wild neighbors");
    expect(l).toContain(closedLine(docs.plan));
    expect(l).not.toMatch(NO_WEDDING);
    expect(tx(w)).not.toContain("Its work:");
  });

  it("the closed line counts homes and the neighbors still to come", () => {
    expect(neighborsLine(3, 9)).toBe("3 homes for wild neighbors, 9 more who could come");
    expect(neighborsLine(1, 4)).toBe("1 home for wild neighbors, 4 more who could come");
    expect(neighborsLine(0, 12)).toBe("No homes for wild neighbors yet, 12 who could come");
    expect(neighborsLine(5, 0)).toBe("5 homes for wild neighbors, every neighbor on the list is here");
  });

  it("opens to a warm welcome, then cards with the work, the home, the needs and the care", () => {
    const html = sampleRender(h(NeighborsPanel, { plan: plan(), onPlace: () => {}, defaultOpen: true }));
    const t = tx(html);
    expect(t).toContain("The animals who already belong to this place have their own lives here. Owls hunt mice, bats hunt moths, frogs hunt slugs, and bees visit flowers. A home only makes room for them.");
    expect(t).toContain("This list is for our climate in general. Telling the place on the Place stage sharpens it");
    const first = neighborsFor(plan().land)[0];
    expect(t).toContain(first.name);
    expect(t).toContain(first.job);
    expect(t).toContain(first.home);
    expect(t).toContain("It also needs:");
    expect(t).toContain("Take care:");
    expect(t).toContain(first.strength);
    expect(t).toContain("CC BY-SA 4.0");
    expect(html).toMatch(/aria-expanded="true"/);
    expect(t).not.toContain("recorded near you");
  });

  it("shows 'Has a home here' for a neighbor that has a home, and 'Place its home' for the rest", () => {
    const t = tx(sampleRender(h(NeighborsPanel, { plan: plan(), onPlace: () => {}, defaultOpen: true })));
    expect(t).toContain("Place its home");
    const d = landDocs();
    d.plan.items = [...d.plan.items, { id: "owl1", role: "habitat", label: "An owl box", at: { x: 5, y: 5 }, area: { w: 2, h: 2 }, qty: 1, when: "day", gift: { open: false } } as Item];
    d.plan.land = { ...d.plan.land, widthM: 400, depthM: 400, boundary: undefined };
    expect(homesIn(d.plan).has("barn-owl")).toBe(true);
    const all = tx(drawFor(h(NeighborsPanel, { plan: d.plan, onPlace: () => {}, defaultOpen: true, defaultAll: true }), d));
    expect(all).toContain("Has a home here");
    expect(all).toContain("1 home for wild neighbors");
  });

  it("does not show a neighbor the land is too small for", () => {
    const d = tiny(landDocs());
    const fit = neighborsFor(d.plan.land);
    expect(fit.length).toBeGreaterThan(0);
    const t = tx(drawFor(h(NeighborsPanel, { plan: d.plan, onPlace: () => {}, defaultOpen: true }), d));
    expect(t).not.toContain("Barn owls");
    expect(t).not.toContain("Kestrels and small falcons");
    expect(NEIGHBORS.length).toBeGreaterThan(fit.length);
    for (const n of fit) expect(n.minLandM2).toBeLessThanOrEqual(100);
  });

  it("works for a land design and never says wedding there", () => {
    const d = landDocs();
    const t = tx(drawFor(h(NeighborsPanel, { plan: d.plan, onPlace: () => {}, defaultOpen: true }), d));
    expect(t).toContain("have their own lives here");
    expect(t).toContain("This list is for your climate in general.");
    expect(t).not.toMatch(NO_WEDDING);
  });

  it("names the realm and says it is looking when the place is known", () => {
    const d = withPin(landDocs());
    const t = tx(drawFor(h(NeighborsPanel, { plan: d.plan, onPlace: () => {}, defaultOpen: true }), d));
    expect(t).toContain("This list is for Europe and northern Asia, and for your climate.");
    expect(t).toContain("Looking up who has been recorded near you.");
  });

  it("'Place its home' chooses a home for wildlife with the neighbor's label, and a pond or hedge points to what is there", () => {
    const owl = NEIGHBORS.find((n) => n.id === "barn-owl")!;
    const a = homeAction(owl);
    expect(a.choice).toEqual({ kind: "place", role: "habitat", label: "An owl box" });
    expect(a.group).toBe("wild");
    expect(choiceName(a.choice!)).toBe("An owl box");
    // inside a sentence: a plant's proper name and a name somebody typed keep their capitals, the rest is small
    expect(choiceWords(a.choice!)).toBe("an owl box");
    expect(choiceWords({ kind: "plant", plantId: "siberian-cedar" } as Parameters<typeof choiceWords>[0])).toBe("Siberian cedar");
    expect(choiceWords({ kind: "custom", custom: { name: "Rosa's apple" } } as Parameters<typeof choiceWords>[0])).toBe("Rosa's apple");
    // the next tap on the map places a habitat item with that label
    const placed = placeItem("habitat", { x: 20, y: 20 }, plan(), (a.choice as { label?: string }).label);
    expect(placed.role).toBe("habitat");
    expect(placed.label).toBe("An owl box");
    expect(homesIn({ items: [{ ...placed, id: "x" } as Item] }).has("barn-owl")).toBe(true);
    // the palette still offers a plain home for wildlife
    expect(placeItem("habitat", { x: 20, y: 20 }, { ...plan(), items: [] }).label).toBe("a home for wild neighbors");
    const frog = homeAction(NEIGHBORS.find((n) => n.id === "frogs")!);
    expect(frog.go).toEqual({ label: "Show me the pond", group: "water" });
    expect(frog.choice).toBeUndefined();
    const hedge = homeAction(NEIGHBORS.find((n) => n.id === "thrushes")!);
    expect(hedge.go).toEqual({ label: "Show me the living fence", group: "fence" });
    const ids = paletteFor(plan().land, "wedding").map((g) => g.id);
    for (const id of ["water", "fence", "wild"]) expect(ids).toContain(id);
  });
});


/* ---------------- a corner for a child ---------------- */

describe("a corner for a child", () => {
  const land = () => landDocs();
  const withCorner = (name = "Wren", at = { x: 70, y: 70 }) => {
    const d = land();
    const item = cornerItem(name, at, d.plan.land)!;
    d.plan.items.push({ ...(d.plan.items[0] as Item), id: "corner1", row: undefined, path: undefined, plantId: undefined, custom: undefined, layer: undefined, companionOf: undefined, size: undefined, round: undefined, ...item } as Item);
    return d;
  };

  it("is a named area (a zone) that carries the child's name", () => {
    const d = land();
    const item = cornerItem("Wren", { x: 70, y: 70 }, d.plan.land)!;
    expect(item).toMatchObject({ role: "zone", childName: "Wren", label: "Wren's corner", qty: 1, when: "later", gift: { open: false } });
    expect(item.area!.w).toBeGreaterThan(0);
    expect(isCorner({ ...item, role: item.role })).toBe(true);
    expect(isCorner({ role: "zone", at: { x: 1, y: 1 }, area: { w: 2, h: 2 } })).toBe(false);
    expect(isCorner({ role: "pond", childName: "Wren", at: { x: 1, y: 1 }, area: { w: 2, h: 2 } })).toBe(false);
    // the plan keeps it as it is
    const done = run(freshWedding(), stepSchema.parse({ step: "item.add", item }), PA);
    const made = done.docs.plan.items.find((i) => i.id === done.id)!;
    expect(made).toMatchObject({ role: "zone", childName: "Wren", label: "Wren's corner" });
    expect(cornersOf(done.docs.plan).map((c) => c.id)).toEqual([done.id]);
  });

  it("asks for a name and keeps nothing else about the child", () => {
    const d = land();
    expect(cornerItem("", { x: 5, y: 5 }, d.plan.land)).toBeNull();
    expect(cornerItem("   ", { x: 5, y: 5 }, d.plan.land)).toBeNull();
    const item = cornerItem("Wren", { x: 70, y: 70 }, d.plan.land)!;
    expect(Object.keys(item).sort()).toEqual(["area", "at", "childName", "gift", "label", "qty", "role", "when"]);
    expect(cleanChildName("  Little   Wren  ")).toBe("Little Wren");
    expect(cleanChildName("x".repeat(100)).length).toBe(40);
    expect(possessive("Wren")).toBe("Wren's");
    expect(cornerLabel("Chris")).toBe("Chris's corner");
  });

  it("keeps the whole corner on the land, even when tapped at an edge", () => {
    const d = land();
    const item = cornerItem("Wren", { x: 0, y: 0 }, d.plan.land)!;
    const r = { x0: item.at!.x - item.area!.w / 2, y0: item.at!.y - item.area!.h / 2 };
    expect(r.x0).toBeGreaterThanOrEqual(0);
    expect(r.y0).toBeGreaterThanOrEqual(0);
    const far = cornerItem("Wren", { x: 999, y: 999 }, d.plan.land)!;
    expect(far.at!.x + far.area!.w / 2).toBeLessThanOrEqual(d.plan.land.widthM);
    expect(far.at!.y + far.area!.h / 2).toBeLessThanOrEqual(d.plan.land.depthM);
    // a small plot gets a small corner
    const tiny = cornerItem("Wren", { x: 5, y: 5 }, { widthM: 10, depthM: 10 })!;
    expect(tiny.area!.w).toBeLessThanOrEqual(4);
  });

  it("plants the child's own tree in it, linked by the same name", () => {
    const d = withCorner();
    const corner = d.plan.items.find((i) => i.id === "corner1")!;
    const tree = cornerTreeItem(corner, d.plan)!;
    expect(tree).toMatchObject({ role: "child-tree", childName: "Wren", label: "Wren's tree", when: "later", gift: { open: false } });
    expect(insideCorner(corner, tree.at!)).toBe(true);
    expect(treeOf(d.plan, corner)).toBeUndefined();
    d.plan.items.push({ ...(corner as Item), ...tree, id: "tree1" } as Item);
    expect(treeOf(d.plan, corner)?.id).toBe("tree1");
  });

  it("lists what stands in the corner, and not the corner itself or another child's", () => {
    const d = withCorner("Wren", { x: 70, y: 70 });
    const corner = d.plan.items.find((i) => i.id === "corner1")!;
    const base = d.plan.items.find((i) => i.id === "pear1")!;
    d.plan.items.push({ ...base, id: "in1", label: "the plum in the corner", at: { x: 70, y: 70 } } as Item);
    d.plan.items.push({ ...base, id: "out1", label: "the plum outside", at: { x: 10, y: 90 } } as Item);
    d.plan.items.push({ ...corner, id: "corner2", childName: "Ash", label: "Ash's corner", at: { x: 72, y: 72 } } as Item);
    expect(standingIn(d.plan, corner).map((i) => i.id)).toEqual(["in1"]);
    expect(insideCorner(corner, { x: 70, y: 70 })).toBe(true);
    expect(insideCorner(corner, { x: 5, y: 5 })).toBe(false);
  });

  it("shows in the list under its own heading with what stands in it, once", () => {
    const d = withCorner("Wren", { x: 70, y: 70 });
    const base = d.plan.items.find((i) => i.id === "pear1")!;
    d.plan.items.push({ ...base, id: "in1", label: "the plum in the corner", at: { x: 70, y: 70 } } as Item);
    const t = tx(drawFor(h(ListView, { plan: d.plan, claims: [], selectedId: null, onEdit: () => {} }), d));
    expect(t).toContain("A corner for Wren");
    expect(t).toContain("Wren's corner");
    expect(t).toContain("the plum in the corner");
    expect(t.match(/the plum in the corner/g)!.length).toBe(1);
    expect(t.match(/Wren's corner/g)!.length).toBe(1);
    expect(t).not.toMatch(NO_WEDDING);
    // a corner with nothing in it says so
    const empty = tx(drawFor(h(ListView, { plan: withCorner("Ash", { x: 20, y: 80 }).plan, claims: [], selectedId: null, onEdit: () => {} }), withCorner("Ash", { x: 20, y: 80 })));
    expect(empty).toContain("Nothing stands in Ash's corner yet.");
  });

  it("is offered in the design stage as 'A corner for a child', with the name seen by everyone said plainly", () => {
    const d = land();
    const t = tx(drawFor(h(CornerPanel, { plan: d.plan, onPickSpot: () => {}, onHand: () => {}, onSelect: () => {}, defaultOpen: true }), d));
    expect(t).toContain("A corner for a child");
    expect(t).toContain("Everyone who can open this design will see it");
    expect(t).toContain("Draw the corner on the map");
    expect(t).toContain("Add it without the map");
    expect(t).toContain("Book 1, Anastasia: A helper and mentor for your child, pages 79 to 80");
    expect(t).toContain("Book 7, The Energy of Life: Give children their motherland, pages 203 to 208");
    expect(t).not.toMatch(NO_WEDDING);
    // no age, no birthday, no photo
    expect(t).not.toMatch(/\bage\b|birthday|photo|how old/i);
    const full = tx(drawFor(h(DesignStage), d));
    expect(full).toContain("A corner for a child");
  });

  it("offers 'Hand the map to Wren' on a corner, and the child's tree when there is none", () => {
    const d = withCorner();
    const t = tx(drawFor(h(CornerPanel, { plan: d.plan, onPickSpot: () => {}, onHand: () => {}, onSelect: () => {}, defaultOpen: true }), d));
    expect(t).toContain("Hand the map to Wren");
    expect(t).toContain("Plant Wren's tree in it");
    expect(t).toContain("Nothing stands in it yet.");
    expect(t).toContain("1 corner: Wren");
  });
});

describe("what a child's palette places", () => {
  const base = () => {
    const d = landDocs();
    const item = cornerItem("Wren", { x: 70, y: 70 }, d.plan.land)!;
    const corner = { ...(d.plan.items[0] as Item), id: "corner1", ...item } as Item;
    d.plan.items.push(corner);
    return { d, corner };
  };
  const KINDS: KidKind[] = ["tree", "berry", "flowers", "hideout", "pond"];

  it("has six big things, each a real item of a role the design already has", () => {
    expect(KID_THINGS.map((t) => t.name)).toEqual(["A tree", "A berry bush", "Flowers", "A hiding place", "A little pond", "A path"]);
  });

  it("places inside the corner, tagged with the child's name, for a later planting, with the gift closed", () => {
    const { d, corner } = base();
    for (const kind of KINDS) {
      const r = kidPlace(kind, { x: 70, y: 70 }, corner, d.plan);
      expect(r.ok, kind).toBe(true);
      if (!r.ok) continue;
      expect(r.item).toMatchObject({ childName: "Wren", when: "later", gift: { open: false }, qty: 1 });
      expect(r.item.label.startsWith("Wren's ")).toBe(true);
      expect(insideCorner(corner, r.item.at!), kind).toBe(true);
      // the plan accepts it as it is
      const done = run(freshWedding(), stepSchema.parse({ step: "item.add", item: r.item }), PA);
      expect(done.docs.plan.items.find((i) => i.id === done.id)?.childName).toBe("Wren");
    }
  });

  it("says each thing in the child's voice", () => {
    const { d, corner } = base();
    const label = (k: KidKind) => (kidPlace(k, { x: 70, y: 70 }, corner, d.plan) as { ok: true; item: { label: string } }).item.label;
    expect(label("tree")).toBe("Wren's tree");
    expect(label("berry")).toBe("Wren's berry bush");
    expect(label("flowers")).toBe("Wren's flowers");
    expect(label("hideout")).toBe("Wren's hiding place");
    expect(label("pond")).toBe("Wren's little pond");
  });

  it("uses roles that already exist", () => {
    const { d, corner } = base();
    const role = (k: KidKind) => (kidPlace(k, { x: 70, y: 70 }, corner, d.plan) as { ok: true; item: { role: string } }).item.role;
    expect(role("tree")).toBe("child-tree");
    expect(role("berry")).toBe("berry");
    expect(role("flowers")).toBe("layer-plant");
    expect(role("hideout")).toBe("gazebo");
    expect(role("pond")).toBe("pond");
  });

  it("places nothing outside the corner and answers gently", () => {
    const { d, corner } = base();
    for (const kind of [...KINDS, "path" as KidKind]) {
      const r = kidPlace(kind, { x: 5, y: 5 }, corner, d.plan);
      expect(r.ok, kind).toBe(false);
      if (!r.ok) {
        expect(r.reason).toBe("outside");
        expect(r.message).toBe(OUTSIDE_LINE);
      }
    }
    expect(OUTSIDE_LINE).toContain("outside your corner");
    // a hair outside is outside
    const r = corner.at!.x + corner.area!.w / 2;
    expect(kidPlace("tree", { x: r + 0.1, y: 70 }, corner, d.plan).ok).toBe(false);
    expect(kidPlace("tree", { x: r, y: 70 }, corner, d.plan).ok).toBe(true);
  });

  it("keeps a pond or a hiding place wholly inside, even when tapped at the edge", () => {
    const { d, corner } = base();
    const edge = { x: corner.at!.x + corner.area!.w / 2, y: corner.at!.y + corner.area!.h / 2 };
    for (const kind of ["pond", "hideout"] as KidKind[]) {
      const r = kidPlace(kind, edge, corner, d.plan);
      if (!r.ok) throw new Error("outside");
      const it = r.item;
      expect(it.at!.x + it.area!.w / 2).toBeLessThanOrEqual(corner.at!.x + corner.area!.w / 2 + 0.001);
      expect(it.at!.y + it.area!.h / 2).toBeLessThanOrEqual(corner.at!.y + corner.area!.h / 2 + 0.001);
    }
  });

  it("makes a path of two taps, both inside the corner", () => {
    const { d, corner } = base();
    const a = { x: 66, y: 68 };
    const b = { x: 74, y: 72 };
    const r = kidPlace("path", b, corner, d.plan, a);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.item).toMatchObject({ role: "path", label: "Wren's path", childName: "Wren", when: "later", gift: { open: false } });
      expect(r.item.path).toHaveLength(2);
      const done = run(freshWedding(), stepSchema.parse({ step: "item.add", item: r.item }), PA);
      expect(done.docs.plan.items.find((i) => i.id === done.id)?.role).toBe("path");
    }
    expect(kidPlace("path", { x: 5, y: 5 }, corner, d.plan, a).ok).toBe(false);
    expect(kidPlace("path", b, corner, d.plan, null).ok).toBe(false);
    expect(kidPlace("path", { x: 66.1, y: 68 }, corner, d.plan, a).ok).toBe(false);
  });

  it("falls back to a food forest plant when the land has no tree or bush to offer", () => {
    const { d, corner } = base();
    const bare = { ...d.plan, land: { ...d.plan.land, climate: "arid" as const, zone: 1 } };
    for (const k of ["tree", "berry"] as KidKind[]) {
      const r = kidPlace(k, { x: 70, y: 70 }, corner, bare);
      expect(r.ok).toBe(true);
    }
  });

  it("takes back the last thing placed, one at a time", () => {
    expect(undoLast([])).toBeNull();
    expect(undoLast(["a", "b", "c"])).toEqual({ last: "c", rest: ["a", "b"] });
    const one = undoLast(["a"])!;
    expect(one).toEqual({ last: "a", rest: [] });
    expect(undoLast(one.rest)).toBeNull();
    const original = ["a", "b"];
    undoLast(original);
    expect(original).toEqual(["a", "b"]);
  });

  it("removing what a child placed is one item.remove, and the plan lets it go", () => {
    const { d, corner } = base();
    const r = kidPlace("tree", { x: 70, y: 70 }, corner, d.plan);
    if (!r.ok) throw new Error("outside");
    const added = run(d, stepSchema.parse({ step: "item.add", item: r.item }), PA);
    const gone = run(added.docs, stepSchema.parse({ step: "item.remove", id: added.id }), PA);
    expect(gone.docs.plan.items.some((i) => i.id === added.id)).toBe(false);
  });
});

describe("the child's map", () => {
  const corner = () => {
    const d = landDocs();
    const item = cornerItem("Wren", { x: 70, y: 70 }, d.plan.land)!;
    const c = { ...(d.plan.items[0] as Item), id: "corner1", ...item } as Item;
    d.plan.items.push(c, { ...(d.plan.items[1] as Item), id: "near1", label: "the plum", at: { x: 70, y: 72 } } as Item);
    return { d, c };
  };

  it("zooms to the corner and a little around it, and moves what is there", () => {
    const { d, c } = corner();
    const v = cornerView(d.plan, c);
    expect(v.plan.land.widthM).toBeLessThan(d.plan.land.widthM / 2);
    expect(v.plan.land.boundary).toBeUndefined();
    // the corner is drawn by the view's edge, not as an item
    expect(v.plan.items.some((i) => i.id === "corner1")).toBe(false);
    const near = v.plan.items.find((i) => i.id === "near1")!;
    expect(near.at!.x + v.origin.x).toBeCloseTo(70, 0);
    expect(near.at!.y + v.origin.y).toBeCloseTo(72, 0);
    // the corner's rectangle sits inside the view with a margin on every side
    expect(v.rect.x).toBeGreaterThan(0);
    expect(v.rect.y).toBeGreaterThan(0);
    expect(v.rect.x + v.rect.w).toBeLessThan(v.plan.land.widthM);
    // things far away are not in it
    expect(v.plan.items.some((i) => i.id === "lp1")).toBe(false);
  });

  it("turns a tap in the view back into a place on the land", () => {
    const { d, c } = corner();
    const v = cornerView(d.plan, c);
    const back = fromView(v, { x: v.rect.x + v.rect.w / 2, y: v.rect.y + v.rect.h / 2 });
    expect(back.x).toBeCloseTo(70, 0);
    expect(back.y).toBeCloseTo(70, 0);
    expect(insideCorner(c, back)).toBe(true);
    expect(insideCorner(c, fromView(v, { x: 0.1, y: 0.1 }))).toBe(false);
  });

  it("moves the ground picture with the view", () => {
    const { d, c } = corner();
    d.plan.land.image = { id: "img", pxW: 100, pxH: 100, at: { x: 0, y: 0 }, mPerPx: 1, fade: 0.7, scaled: true };
    const v = cornerView(d.plan, c);
    expect(v.plan.land.image!.at.x).toBeCloseTo(-v.origin.x, 1);
    expect(v.plan.land.image!.mPerPx).toBe(1);
  });

  it("opens with six big buttons, the corner's name and a way out that has to be held", () => {
    const { d, c } = corner();
    const html = drawFor(h(ChildCorner, { plan: d.plan, corner: c, onDone: () => {} }), d);
    const t = tx(html);
    expect(t).toContain("Wren's corner");
    for (const k of KID_THINGS) expect(t).toContain(k.name);
    expect(t).toContain("Undo the last one");
    expect(t).toContain("I am done");
    expect(t).toContain("Press and hold for two seconds.");
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('aria-labelledby="kid-title"');
    expect(t).not.toMatch(NO_WEDDING);
    expect(t).not.toMatch(/\bage\b|birthday|photo|how old|surname/i);
  });
});

describe("the hold that hands the map back", () => {
  const fake = () => {
    let now = 0;
    const pending = new Map<number, { at: number; fn: () => void }>();
    let next = 1;
    return {
      timers: {
        set: (fn: () => void, ms: number) => {
          pending.set(next, { at: now + ms, fn });
          return next++;
        },
        clear: (h: number) => void pending.delete(h),
      },
      advance(ms: number) {
        now += ms;
        for (const [id, t] of [...pending]) {
          if (t.at <= now) {
            pending.delete(id);
            t.fn();
          }
        }
      },
      count: () => pending.size,
    };
  };

  it("holds for two seconds, not less", () => {
    expect(HOLD_MS).toBe(2000);
    const f = fake();
    let done = 0;
    const t = holdTimer(() => done++, HOLD_MS, f.timers);
    t.start();
    expect(t.holding).toBe(true);
    f.advance(1999);
    expect(done).toBe(0);
    f.advance(1);
    expect(done).toBe(1);
    expect(t.holding).toBe(false);
  });

  it("does nothing when a finger lifts early, and can try again", () => {
    const f = fake();
    let done = 0;
    const t = holdTimer(() => done++, 2000, f.timers);
    t.start();
    f.advance(1500);
    t.cancel();
    f.advance(5000);
    expect(done).toBe(0);
    expect(t.holding).toBe(false);
    t.start();
    f.advance(2000);
    expect(done).toBe(1);
  });

  it("fires once, however many times it is started", () => {
    const f = fake();
    let done = 0;
    const t = holdTimer(() => done++, 2000, f.timers);
    t.start();
    t.start();
    t.start();
    expect(f.count()).toBe(1);
    f.advance(10000);
    expect(done).toBe(1);
  });

  it("ignores a cancel when nothing is held", () => {
    const f = fake();
    const t = holdTimer(() => {}, 2000, f.timers);
    t.cancel();
    expect(f.count()).toBe(0);
  });

  it("works with the browser's own timers when none are given", () => {
    const t = holdTimer(() => {}, 5);
    t.start();
    expect(t.holding).toBe(true);
    t.cancel();
    expect(t.holding).toBe(false);
  });

  it("is a button that says to hold it, and a plain click does not leave", () => {
    const html = renderToStaticMarkup(h(HoldToLeave, { label: "I am done", onDone: () => {} }));
    const t = tx(html);
    expect(t).toContain("I am done");
    expect(t).toContain("Press and hold for two seconds.");
    expect(html).toContain("min-h-[56px]");
  });
});

/* ---------------- where it is now ---------------- */

describe("growing for our land", () => {
  const items = () => landDocs().plan.items;

  it("has the four words, in order", () => {
    expect(GROWING_STEPS.map((s) => s.label)).toEqual(["Still a seed", "Growing in a pot at home", "Ready to go into the ground", "In the ground"]);
  });

  it("sets how a plant comes only where the plan has a word for it", () => {
    expect(sizeForGrowing("seed")).toBe("seed");
    expect(sizeForGrowing("pot")).toBe("potted");
    expect(sizeForGrowing("ready")).toBe("potted");
    expect(sizeForGrowing("ground")).toBeUndefined();
  });

  it("is at home until it is in the ground", () => {
    expect(atHome("seed") && atHome("pot") && atHome("ready")).toBe(true);
    expect(atHome("ground")).toBe(false);
    expect(atHome(undefined)).toBe(false);
  });

  it("filters to plants still at home, from what each plant says, and only plants", () => {
    const list = items().map((i) => ({ ...i, ...(i.id === "pear1" ? { growing: "pot" as const } : i.id === "lp1" ? { growing: "seed" as const } : i.id === "lp3" ? { growing: "ground" as const } : i.id === "mound1" ? { growing: "pot" as const } : {}) }));
    const home = growingAtHome(list).map((i) => i.id);
    expect(home.sort()).toEqual(["lp1", "pear1"]);
    expect(countAtHome(list)).toBe(2);
    expect(countAtHome(items())).toBe(0);
  });

  it("keeps only known choices when reading back", () => {
    expect(parseGrowing('{"a":"seed","b":"nope","c":"ground"}')).toEqual({ a: "seed", c: "ground" });
    for (const bad of [null, "", "[", 4, [], "[1]"]) expect(parseGrowing(bad as never)).toEqual({});
  });

  it("moves a choice this browser kept onto its plant once, then clears it", () => {
    expect(growingKey("abc")).toBe("wr-growing-abc");
    const store = new Map<string, string>();
    vi.stubGlobal("window", { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) } });
    try {
      store.set("wr-growing-d1", JSON.stringify({ pear1: "pot", lp1: "seed", mound1: "pot", gone: "ready", lp3: "ground" }));
      const old = oldChoices("d1");
      expect(oldChoices("d2")).toEqual({});
      // only plants that are here and have said nothing yet: the mound is no plant, "gone" is not on the plan, lp3 already says
      const list = items().map((i) => (i.id === "lp3" ? { ...i, growing: "ready" as const } : i));
      const moves = choicesToMove(list, old);
      expect(moves.map((m) => m.id).sort()).toEqual(["lp1", "pear1"]);
      expect(moves.find((m) => m.id === "pear1")?.growing).toBe("pot");
      clearOldChoices("d1");
      expect(store.has("wr-growing-d1")).toBe(false);
      expect(choicesToMove(list, oldChoices("d1"))).toEqual([]);
    } finally {
      vi.unstubAllGlobals();
    }
    // no window at all: nothing to move, and nothing throws
    expect(oldChoices("d3")).toEqual({});
    expect(() => clearOldChoices("d3")).not.toThrow();
  });

  it("saves the choice on the plant with one item.update, and a seed or a pot sets how it comes", () => {
    const d = landDocs();
    const pear = d.plan.items.find((i) => i.id === "pear1")!;
    const step = stepSchema.parse({ step: "item.update", id: "pear1", patch: { growing: "pot", ...(sizeForGrowing("pot") ? { size: sizeForGrowing("pot") } : {}) } });
    const done = run(d, step, PA);
    expect(done.docs.plan.items.find((i) => i.id === "pear1")?.growing).toBe("pot");
    expect(done.docs.plan.items.find((i) => i.id === "pear1")?.size).toBe("potted");
    expect(pear.growing).toBeUndefined();
    // the list's filter reads it from the item
    const t = tx(drawFor(h(ListView, { plan: done.docs.plan, claims: [], selectedId: null, onEdit: () => {} }), done.docs));
    expect(t).toContain("Growing in a pot at home.");
  });

  it("puts 'Where it is now' in a plant's panel, with the books' source and where it is kept, and not in a place's", () => {
    const d = landDocs();
    const t = tx(drawFor(panelFor(d, "pear1"), d));
    expect(t).toContain("Where it is now");
    for (const s of GROWING_STEPS) expect(t).toContain(s.label);
    expect(t).toContain("Not said yet");
    expect(t).not.toContain("only on this phone");
    expect(t).not.toContain("stays on this phone");
    expect(t).toContain("Book 5, Who Are We?: Anastasia's Russia");
    expect(t).not.toMatch(NO_WEDDING);
    const mound = tx(drawFor(panelFor(d, "mound1"), d));
    expect(mound).not.toContain("Where it is now");
  });

  it("adds the filter 'Growing at home' to the list, only when there are plants", () => {
    const d = landDocs();
    const t = tx(drawFor(h(ListView, { plan: d.plan, claims: [], selectedId: null, onEdit: () => {} }), d));
    expect(t).toContain("Growing at home");
    expect(t).toContain("Only plants that are still a seed, in a pot, or ready to go into the ground.");
    const none = landDocs();
    none.plan.items = none.plan.items.filter((i) => i.role === "mound");
    expect(tx(drawFor(h(ListView, { plan: none.plan, claims: [], selectedId: null, onEdit: () => {} }), none))).not.toContain("Growing at home");
    // the wedding list has it too
    expect(tx(sampleRender(h(ListView, { plan: plan(), claims: [], selectedId: null, onEdit: () => {} })))).toContain("Growing at home");
  });
});

/* ---------------- walking, in the design stage ---------------- */

describe("walking the land in the design stage", () => {
  const api = (over: Partial<WalkApi> = {}): WalkApi => ({
    fit: null,
    status: "off",
    reading: null,
    tie: null,
    message: "",
    start: () => {},
    stop: () => {},
    startTie: () => {},
    cancelTie: () => {},
    standHere: () => {},
    onTap: () => false,
    forget: () => {},
    readOnce: async () => null,
    overlay: null,
    ...over,
  });
  const land = { widthM: 100, depthM: 100 };
  const fit = { v: 1 as const, lat0: 47.6, lon0: -122.3, mx: 0, my: 0, k: 1, theta: 0 };

  it("explains in one line why it asks, before it asks, and asks only on the tap", () => {
    const t = tx(renderToStaticMarkup(h(WalkControls, { walk: api(), land, chosen: null, onPut: () => {}, onDone: () => {} })));
    expect(t).toContain("I ask where you are only to show you as a dot on this map.");
    expect(t).toContain("I never save it or send it anywhere.");
    expect(t).toContain("Use my location");
    expect(t).not.toContain("Put it here");
  });

  it("asks first to tie the map, then says what to do at each spot", () => {
    const live = { status: "on" as const, reading: { lat: 47.6, lon: -122.3, accuracyM: 6 } };
    const first = tx(renderToStaticMarkup(h(WalkControls, { walk: api(live), land, chosen: null, onPut: () => {}, onDone: () => {} })));
    expect(first).toContain("Good to about 6 meters.");
    expect(first).toContain("Tie the map to the land");
    expect(first).toContain("A phone is fine for trees across a field and too coarse for a small yard, where tapping the picture is better.");
    const tying = tx(renderToStaticMarkup(h(WalkControls, { walk: api({ ...live, tie: { pairs: [], waiting: null } }), land, chosen: null, onPut: () => {}, onDone: () => {} })));
    expect(tying).toContain("Spot 1 of 2.");
    expect(tying).toContain("I am standing here");
    expect(tying).toContain("on this phone, for this design. It goes into the design only if you choose to let people see their own dot, in Share locations.");
    const second = tx(renderToStaticMarkup(h(WalkControls, { walk: api({ ...live, tie: { pairs: [{ reading: live.reading, map: { x: 1, y: 1 } }], waiting: null } }), land, chosen: null, onPut: () => {}, onDone: () => {} })));
    expect(second).toContain("Spot 2 of 2.");
    expect(second).toContain("at least 20 meters from the first");
  });

  it("offers 'Put it here' once tied, and needs something chosen first", () => {
    const live = { status: "on" as const, fit, reading: { lat: 47.6, lon: -122.3, accuracyM: 6 } };
    const none = renderToStaticMarkup(h(WalkControls, { walk: api(live), land, chosen: null, onPut: () => {}, onDone: () => {} }));
    expect(tx(none)).toContain("Choose a plant or a place from the palette");
    expect(none).toMatch(/<button[^>]*disabled[^>]*>Put it here<\/button>/);
    const some = renderToStaticMarkup(h(WalkControls, { walk: api(live), land, chosen: "pear", onPut: () => {}, onDone: () => {} }));
    expect(some).not.toMatch(/<button[^>]*disabled[^>]*>Put it here<\/button>/);
    expect(tx(some)).toContain("Tie the map again");
  });

  it("warns when the phone is too coarse for the land", () => {
    const small = { widthM: 30, depthM: 30 };
    const t = tx(renderToStaticMarkup(h(WalkControls, { walk: api({ status: "on", fit, reading: { lat: 47.6, lon: -122.3, accuracyM: 18 } }), land: small, chosen: null, onPut: () => {}, onDone: () => {} })));
    expect(t).toContain("Fair, to about 18 meters");
    expect(t).toContain("Tapping the picture will be more exact here.");
  });

  it("has kind words when the phone says no or cannot tell", () => {
    expect(locWords("denied")).toContain("said no to location");
    expect(locWords("unavailable")).toContain("Tapping the picture works everywhere");
    expect(locWords("error")).toContain("Try again in the open");
    expect(locWords("on")).toBe("");
    for (const s of ["denied", "unavailable", "error"] as const) {
      const t = tx(renderToStaticMarkup(h(WalkControls, { walk: api({ status: s }), land, chosen: null, onPut: () => {}, onDone: () => {} })));
      expect(t).toContain(locWords(s));
    }
  });

  it("is started from 'Your land' and never reads 'wedding' in a land design", () => {
    const d = landDocs();
    const t = tx(drawFor(h(DesignStage), d));
    expect(t).toContain("Walk the land");
    expect(t).toContain("I ask for your location only when you tap for it.");
    expect(t).not.toMatch(NO_WEDDING);
  });

  it("never reaches for the network or stores a place anyone stood", async () => {
    const { readFileSync } = await import("fs");
    const src = readFileSync(new URL("../../client/src/components/wedding/plan/WalkTool.tsx", import.meta.url), "utf8");
    expect(src).not.toMatch(/\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket/);
    // the only thing written to the browser is the fit
    const writes = src.split(/\r?\n/).filter((l) => l.includes("localStorage.setItem"));
    expect(writes).toHaveLength(1);
    expect(writes[0]).toContain("fitKey(planId)");
    expect(writes[0]).toContain("JSON.stringify(fit)");
    expect(src).toContain("clearWatch");
  });
});

/* ---------------- gardens that grow like a forest ---------------- */

describe("gardens that grow like a forest", () => {
  /** a homestead with a grid of young pears 3.5 m apart and nothing under them, and a garden among them */
  function orchardDocs(style?: "polyculture" | "young-forest" | "rows", mix?: string[]): { docs: Docs; garden: Item } {
    const docs = landDocs("none");
    const base = demoDocs().plan.items.find((i) => i.role === "orchard")!;
    const trees: Item[] = [];
    let k = 0;
    for (const x of [30, 33.5, 37]) {
      for (const y of [30, 33.5, 37]) {
        trees.push({ ...base, id: `t${++k}`, role: "orchard", plantId: "pear", label: `the pear ${k}`, at: { x, y }, row: undefined, area: undefined, qty: 1, when: "day", companionOf: undefined } as Item);
      }
    }
    const garden = { ...base, id: "garden01", role: "garden", plantId: undefined, label: "the garden", at: { x: 33.5, y: 33.5 }, area: { w: 16, h: 16 }, row: undefined, qty: 1, when: "day", ...(style ? { style } : {}), ...(mix ? { mix } : {}) } as Item;
    docs.plan.items = [...trees, garden];
    return { docs, garden };
  }
  const gardenPanel = (docs: Docs, id = "garden01", years: 0 | 5 | 20 | 50 | 150 = 20) => {
    const item = docs.plan.items.find((i) => i.id === id)!;
    return h(ItemPanel, { item, plan: docs.plan, seat: "a", years, notes: [], taken: 0, onGone: () => {}, onSelect: () => {}, onStamp: () => {} });
  };

  it("makes a new garden a mixed polyculture, and says so in one line in the palette", () => {
    const d = landDocs();
    const item = placeItem("garden", { x: 30, y: 40 }, d.plan);
    expect(item.style).toBe("polyculture");
    expect(gardenStyle({ role: "garden", style: item.style })).toBe("polyculture");
    const added = run(d, stepSchema.parse({ step: "item.add", item }), PA);
    const stored = added.docs.plan.items.find((i) => i.id === added.id)!;
    expect(gardenStyle(stored)).toBe("polyculture");
    const entry = paletteFor(d.plan.land, "land").flatMap((g) => g.entries).find((e) => e.key === "place:garden")!;
    expect(entry.hint).toBe(GARDEN_HINT);
    expect(GARDEN_HINT).toMatch(/mixed polyculture/);
    expect(GARDEN_HINT).not.toMatch(/\bbeds?\b|\brows\b/);
    // the wedding's palette says it too, and a place that is not a garden says nothing new
    expect(paletteFor(d.plan.land).flatMap((g) => g.entries).find((e) => e.key === "place:garden")?.hint).toBe(GARDEN_HINT);
    expect(placeItem("pond", { x: 10, y: 10 }, d.plan).style).toBeUndefined();
    const colHtml = renderToStaticMarkup(h(Palette, { groups: paletteFor(d.plan.land, "land"), choice: null, onChoose: () => {}, onGift: () => {}, layout: "column", kind: "land" }));
    expect(tx(colHtml)).toContain(GARDEN_HINT);
  });

  it("opens every palette on the food forest, a wedding's too", () => {
    const land = demoDocs().plan.land;
    for (const kind of ["wedding", "land"] as const) {
      const html = renderToStaticMarkup(h(Palette, { groups: paletteFor(land, kind), choice: null, onChoose: () => {}, onGift: () => {}, layout: "strip", kind }));
      const t = tx(html);
      expect(t, kind).toContain("Tall tree");
      expect(t, kind).toContain("Ground cover");
      expect(t, kind).not.toContain("Siberian cedar");
    }
  });

  it("offers 'What grows here?' with the suggested mix, a plant button and a later button", () => {
    const { docs, garden } = orchardDocs();
    const mix = suggestedMix(docs.plan.land, garden);
    expect(mix.summary).toMatch(/^\d+ plants, \d+ layers, food in (one|two|three|four) seasons?$/);
    const t = tx(drawFor(h(GrowsHere, { item: garden, plan: docs.plan, onDone: () => {} }), docs));
    expect(t).toContain("What grows here?");
    expect(t).toContain(mix.summary);
    expect(t).toContain("Plant this mix");
    expect(t).toContain("I will choose later");
    expect(t).not.toMatch(NO_WEDDING);
  });

  it("plants the mix with one item.update that sets a mix sized by the garden's area", () => {
    const { docs, garden } = orchardDocs();
    const step = plantMixStep(garden, docs.plan.land);
    expect(step.step).toBe("item.update");
    if (step.step !== "item.update") return;
    expect(step.id).toBe("garden01");
    expect(Object.keys(step.patch)).toEqual(["mix"]);
    expect(step.patch.mix).toHaveLength(mixSizeFor(16 * 16));
    expect(stepSchema.safeParse(step).success).toBe(true);
    const small = plantMixStep({ id: "garden01", area: { w: 3, h: 3 } }, docs.plan.land);
    const big = plantMixStep({ id: "garden01", area: { w: 40, h: 30 } }, docs.plan.land);
    const len = (s: typeof step) => (s.step === "item.update" ? (s.patch.mix?.length ?? 0) : 0);
    expect(len(small)).toBeLessThan(len(step));
    expect(len(big)).toBeGreaterThanOrEqual(30);
    expect(len(big)).toBeLessThanOrEqual(LIMITS.mix);
    const done = run(docs, step, PA);
    expect(done.docs.plan.items.find((i) => i.id === "garden01")?.mix).toEqual(step.patch.mix);
    // the offer goes away once a mix is there
    expect(garden.mix).toBeUndefined();
  });

  it("keeps the mix when the style changes, in every direction", () => {
    const { docs } = orchardDocs("polyculture", ["kale", "pea", "comfrey"]);
    let d = docs;
    for (const style of ["young-forest", "rows", "polyculture"] as const) {
      const step = styleStep("garden01", style);
      expect(stepSchema.safeParse(step).success).toBe(true);
      expect(Object.keys((step as { patch: object }).patch)).toEqual(["style"]);
      d = run(d, step, PA).docs;
      const g = d.plan.items.find((i) => i.id === "garden01")!;
      expect(g.style).toBe(style);
      expect(g.mix).toEqual(["kale", "pea", "comfrey"]);
    }
  });

  it("shows a garden's panel with the three styles, the polyculture first and chosen, rows offered plainly", () => {
    const { docs } = orchardDocs();
    const html = drawFor(gardenPanel(docs), docs);
    const t = tx(html);
    expect(t).toContain("How it grows");
    const names = GARDEN_STYLES.map((s) => gardenWords(s).name);
    expect(names).toEqual(["Mixed polyculture", "Young forest garden", "Rows"]);
    expect(names.map((n) => t.indexOf(n)).every((i, k, a) => i >= 0 && (k === 0 || i > a[k - 1]))).toBe(true);
    for (const s of GARDEN_STYLES) {
      expect(t).toContain(gardenWords(s).line);
      expect(t).toContain(`What to expect: ${gardenWords(s).tradeOff}`);
    }
    // the default is already chosen, and nothing else is
    expect(html.match(/type="radio"[^>]*checked/g)).toHaveLength(1);
    expect(html).toMatch(/id="gs-garden01-polyculture"[^>]*checked|checked[^>]*id="gs-garden01-polyculture"/);
    expect(t).not.toMatch(/should|mistake|wrong|avoid|never use rows/i);
    // no mix yet: it says so and offers one
    expect(t).toContain("No plants are chosen for this garden yet.");
    expect(t).toContain("Suggest a mix");
  });

  it("lists the mix by layer, each plant with why it is there, its strength word and how it lives here", () => {
    const land = orchardDocs().docs.plan.land;
    const ids = polycultureFor(land, { areaM2: 256 }).ids.slice(0, 30);
    const { docs } = orchardDocs("polyculture", ids);
    const html = drawFor(gardenPanel(docs), docs);
    const t = tx(html);
    const rows = mixRows(ids, land);
    expect(rows).toHaveLength(ids.length);
    expect(t).toContain(mixSummary(rows));
    for (const l of groupByLayer(rows)) expect(t).toContain(layerInfo(l.layer)!.name);
    for (const r of rows.slice(0, 6)) {
      expect(t).toContain(r.plant.name);
      expect(t).toContain(r.reason.why);
      expect(t).toContain(r.life === "perennial" ? "Perennial" : r.life === "annual" ? "Annual" : "Biennial");
      expect(html).toContain(`Remove ${r.plant.name} from the mix`);
    }
    expect(t).toMatch(/well shown|widely practiced|tradition says/);
    expect(rows.some((r) => r.life !== "perennial") && rows.some((r) => r.life === "perennial")).toBe(true);
    expect(t).toContain("Suggest a mix again");
    expect(t).toContain("no two gardens need be the same");
    expect(t).toContain("Add a plant");
    expect(t).toContain("What it gives by season");
    for (const season of ["spring", "summer", "autumn", "winter"]) expect(t).toContain(`${season}:`);
  });

  it("gives a different mix for a new seed, and offers only plants that suit the land for adding", () => {
    const land = orchardDocs().docs.plan.land;
    const b = polycultureFor(land, { areaM2: 256, seed: "again-abc123" }).ids;
    expect(polycultureFor(land, { areaM2: 256 }).ids).not.toEqual(b);
    const a = b.slice(0, 30);
    const options = addable(land, a);
    expect(options.length).toBeGreaterThan(10);
    for (const p of options) {
      expect(a).not.toContain(p.id);
      expect(p.climates).toContain(land.climate);
    }
    expect(withPlant(a, options[0].id)).toHaveLength(a.length + 1);
    expect(withPlant(a, a[0])).toEqual(a);
    expect(withPlant(Array.from({ length: LIMITS.mix }, (_, i) => `p${i}`), "kale")).toHaveLength(LIMITS.mix);
    expect(withoutPlant(a, a[0])).toHaveLength(a.length - 1);
  });

  it("chooses the trees near a young forest garden for you, and not the ones far off", () => {
    const { docs, garden } = orchardDocs("young-forest");
    expect(treesNear(garden, docs.plan.items).map((t) => t.id).sort()).toEqual(["t1", "t2", "t3", "t4", "t5", "t6", "t7", "t8", "t9"]);
    const far = { ...garden, at: { x: 90, y: 90 }, area: { w: 6, h: 6 } };
    expect(treesNear(far, docs.plan.items)).toEqual([]);
    expect(treesOf(docs.plan.items)).toHaveLength(9);
  });

  it("shows a young forest garden's sun window in plain words with how it was worked out, and three different mixes", () => {
    const { docs, garden } = orchardDocs("young-forest");
    const land = docs.plan.land;
    const trees = treesNear(garden, docs.plan.items);
    const sun = windowFor(trees, land)!;
    expect(sun).toBeTruthy();
    const t = tx(drawFor(gardenPanel(docs), docs));
    expect(t).toContain("The young trees it grows between");
    expect(t).toContain("the pear 1");
    expect(t).toContain("The sun between them");
    expect(t).toContain(sun.none ? "no sunny window" : `stays mostly sunny for ${sun.text}.`);
    expect(t).toContain("How I worked it out");
    expect(t).toContain(sun.how.slice(0, 60));
    // day one, five years and twenty: three mixes, none the same
    const stages = youngStages(land, trees, 256);
    expect(stages.map((s) => s.years)).toEqual([0, 5, 20]);
    const keys = stages.map((s) => s.mix.ids.join(","));
    expect(new Set(keys).size).toBe(3);
    for (const s of stages) {
      expect(t).toContain(s.title);
      expect(t).toContain(s.mix.summary);
    }
    expect(stages[0].mix.sunLovers).toBeGreaterThan(stages[2].mix.sunLovers);
    expect(t).toContain("sun lovers like squash");
    expect(t).not.toMatch(NO_WEDDING);
  });

  it("follows the years control: the mix nearest the years shown is the one marked", () => {
    const { docs, garden } = orchardDocs("young-forest");
    const stages = youngStages(docs.plan.land, treesNear(garden, docs.plan.items), 256);
    expect(stageNearest(stages, 0).years).toBe(0);
    expect(stageNearest(stages, 5).years).toBe(5);
    expect(stageNearest(stages, 20).years).toBe(20);
    expect(stageNearest(stages, 50).years).toBe(20);
    expect(stageNearest(stages, 150).years).toBe(20);
    const at = (y: 0 | 5 | 20) => tx(drawFor(gardenPanel(docs, "garden01", y), docs));
    // the marker follows the control
    const mark = (t: string) => ["Day one", "At 5 years", "At 20 years"].find((w) => t.includes(`${w} closest to your years setting`));
    expect(mark(at(0))).toBe("Day one");
    expect(mark(at(5))).toBe("At 5 years");
    expect(mark(at(20))).toBe("At 20 years");
  });

  it("says plainly when there are no trees to read, and shows no sun window for rows or a polyculture", () => {
    const { docs } = orchardDocs("young-forest");
    docs.plan.items = docs.plan.items.filter((i) => i.role === "garden");
    const t = tx(drawFor(gardenPanel(docs), docs));
    expect(t).toContain("There are no trees on the map yet.");
    expect(t).not.toContain("The sun between them");
    for (const style of ["polyculture", "rows"] as const) {
      const d = orchardDocs(style);
      const x = tx(drawFor(gardenPanel(d.docs), d.docs));
      expect(x).not.toContain("The sun between them");
      expect(x).not.toContain("The young trees it grows between");
    }
  });

  it("raises the sun window note over young trees, with a button that builds the right item.add", () => {
    const { docs } = orchardDocs();
    docs.plan.items = docs.plan.items.filter((i) => i.role !== "garden");
    const note = notesFor(docs.plan).find((n) => n.id === "sun-window");
    expect(note).toBeTruthy();
    const withButton = tx(renderToStaticMarkup(h(LandNotes, { notes: [note!], counts: { day: 9, later: 0 }, kind: "land", onSelect: () => {}, onGrowAnnuals: () => {} })));
    expect(withButton).toContain(GROW_ANNUALS);
    expect(GROW_ANNUALS).toBe("Grow annuals here while the trees are young");
    expect(tx(renderToStaticMarkup(h(LandNotes, { notes: [note!], counts: { day: 9, later: 0 }, kind: "land", onSelect: () => {} })))).not.toContain(GROW_ANNUALS);
    const other = notesFor(docs.plan).find((n) => n.id !== "sun-window");
    if (other) expect(tx(renderToStaticMarkup(h(LandNotes, { notes: [other], counts: { day: 9, later: 0 }, kind: "land", onSelect: () => {}, onGrowAnnuals: () => {} }))).includes(GROW_ANNUALS)).toBe(false);

    const step = growAnnualsStep(docs.plan.items, docs.plan.land)!;
    expect(step.step).toBe("item.add");
    if (step.step !== "item.add") return;
    expect(stepSchema.safeParse(step).success).toBe(true);
    const it = step.item;
    expect(it.role).toBe("garden");
    expect(it.style).toBe("young-forest");
    expect(it.mix!.length).toBeGreaterThanOrEqual(12);
    expect(it.qty).toBe(it.mix!.length);
    // it lies over the trees: the grid is 30 to 37 on both sides
    expect(it.at!.x).toBeGreaterThan(30);
    expect(it.at!.x).toBeLessThan(37);
    expect(it.area!.w).toBeGreaterThanOrEqual(10);
    expect(it.area!.h).toBeGreaterThanOrEqual(10);
    // the mix is the one for day one under those trees
    expect(it.mix).toEqual(youngForestMix(docs.plan.land, youngTreesOf(docs.plan.items), 0, { areaM2: it.area!.w * it.area!.h }).ids);
    const done = run(docs, step, PA);
    const made = done.docs.plan.items.find((i) => i.id === done.id)!;
    expect(made.style).toBe("young-forest");
    expect(made.mix).toEqual(it.mix);
    // once the garden is there the note is gone
    expect(notesFor(done.docs.plan).some((n) => n.id === "sun-window")).toBe(false);
    // no trees, no step
    expect(growAnnualsStep([], docs.plan.land)).toBeNull();
  });

  it("lists a garden as its style with its number of plants, and opens to its mix", () => {
    const land = orchardDocs().docs.plan.land;
    const ids = polycultureFor(land, { areaM2: 256 }).ids;
    const { docs } = orchardDocs("rows", ids);
    const t = tx(drawFor(h(ListView, { plan: docs.plan, claims: [], selectedId: null, onEdit: () => {} }), docs));
    expect(t).toContain(`Garden, rows, ${ids.length} plants.`);
    expect(t).toContain("What grows in it");
    const first = mixRows(ids, land)[0];
    expect(t).toContain(first.plant.name);
    expect(t).toContain(`${layerInfo(first.plant.layer)!.name}:`);
    const none = orchardDocs();
    expect(tx(drawFor(h(ListView, { plan: none.docs.plan, claims: [], selectedId: null, onEdit: () => {} }), none.docs))).toContain("Garden, mixed polyculture, no plants chosen yet.");
  });

  it("shows the annuals for the first years in a young tree's guild as optional and temporary", () => {
    const docs = demoDocs();
    const apple = docs.plan.items.find((i) => i.id === "i011")!;
    const t = tx(sampleRender(h(GuildSheet, { item: apple, plan: docs.plan, open: true, onClose: () => {}, onPlanted: () => {} })));
    expect(t).toContain("Annuals for the first years");
    expect(t).toContain("If you like");
    expect(t).toContain("For a few years");
  });

  it("speaks of forests, meadows and savannas of food on the empty design and in the order guide, and never of beds", () => {
    const empty = tx(drawFor(h(DesignStage), landDocs("none")));
    expect(empty).toContain("forest, a meadow or a savanna");
    expect(empty).toContain("a garden where vegetables grow among the herbs");
    // a reed bed for greywater and wine cap mushroom beds are not garden beds
    expect(empty.replace(/reed bed|wine cap beds/gi, "")).not.toMatch(/\bbeds?\b/i);
    expect(empty).not.toMatch(NO_WEDDING);
    const d = landDocs();
    const order = tx(drawFor(h(Wholeness, { plan: d.plan, onGo: () => {}, defaultOrder: true }), d));
    expect(order).toContain("I lean toward food that grows like a forest, a meadow or a savanna");
    expect(order).not.toMatch(/\bbeds?\b/i);
    const gauges = tx(drawFor(h(Wholeness, { plan: d.plan, onGo: () => {}, defaultOpen: true }), d));
    expect(gauges).toContain("Grows like a forest");
  });

  it("never says wedding on a land design's garden screens", () => {
    const { docs, garden } = orchardDocs("young-forest", polycultureFor(orchardDocs().docs.plan.land, { areaM2: 256 }).ids);
    expect(docs.plan.kind).toBe("land");
    const screens = [
      drawFor(gardenPanel(docs), docs),
      drawFor(h(GrowsHere, { item: { ...garden, mix: undefined }, plan: docs.plan, onDone: () => {} }), docs),
      drawFor(h(ListView, { plan: docs.plan, claims: [], selectedId: null, onEdit: () => {} }), docs),
      drawFor(h(DesignStage), docs),
      drawFor(h(LandNotes, { notes: notesFor(docs.plan), counts: { day: 1, later: 0 }, kind: "land", onSelect: () => {}, onGrowAnnuals: () => {} }), docs),
    ];
    for (const html of screens) expect(tx(html)).not.toMatch(NO_WEDDING);
  });

  it("keeps the new words warm and plain: no dashes, no lecture", () => {
    const words = [GARDEN_HINT, GROW_ANNUALS, YOUNG_LEAD, ...GARDEN_STYLES.flatMap((s) => Object.values(gardenWords(s)))];
    for (const w of words) {
      expect(w).not.toMatch(/[–—]/);
      expect(w).not.toMatch(/\bmust\b|\bshould\b|\bnever\b|\bwrong\b/i);
    }
  });
});

/* ---------------- round 3: the sun, the wind, scent and Keyline ---------------- */

/** a homestead with a house at the middle and the land's wind and slope set as the test says */
function skyDocs(over: { windows?: Compass[]; windFrom?: Compass | null; slopeFaces?: Compass | null; lat?: number; extra?: Item[]; size?: number } = {}): Docs {
  const d = landDocs("none");
  const size = over.size ?? 100;
  d.plan.land = {
    ...d.plan.land,
    widthM: size,
    depthM: size,
    boundary: undefined,
    boundarySoft: undefined,
    facts: over.lat === undefined ? undefined : { lat: over.lat, lon: 2.4, credit: "x", at: "2026-11-25T10:00:00.000Z" },
    windFrom: over.windFrom === null ? undefined : (over.windFrom ?? "W"),
    slopeFaces: over.slopeFaces === null ? undefined : (over.slopeFaces ?? undefined),
    upIs: "N",
  };
  const house = { id: "home1", role: "house", label: "the house", at: { x: size / 2, y: size * 0.6 }, area: { w: 6, h: 6 }, qty: 1, when: "day", gift: { open: false }, touchedBy: "a", touchedAt: "2026-11-25T10:00:00.000Z", ...(over.windows ? { windows: over.windows } : {}) } as Item;
  d.plan.items = [house, ...(over.extra ?? [])];
  return d;
}

type El = React.ReactElement<{ children?: React.ReactNode; onClick?: () => void; "aria-pressed"?: boolean; "aria-label"?: string }>;
/** every real button in an element tree a plain component returned, so a test can press it */
function buttonsIn(node: React.ReactNode, out: El[] = []): El[] {
  if (!node || typeof node !== "object") return out;
  if (Array.isArray(node)) {
    for (const n of node) buttonsIn(n, out);
    return out;
  }
  const el = node as El;
  if (el.type === "button") out.push(el);
  buttonsIn(el.props?.children, out);
  return out;
}

describe("windows on a house", () => {
  it("switches sides on and off, in compass order", () => {
    expect(toggleSide(undefined, "S", true)).toEqual(["S"]);
    expect(toggleSide(["S"], "E", true)).toEqual(["E", "S"]);
    expect(toggleSide(["E", "S"], "S", false)).toEqual(["E"]);
    expect(toggleSide(["E"], "E", true)).toEqual(["E"]);
  });

  it("puts each side where it lies on the map, turned with the map", () => {
    expect(sideCell("N", "N")).toEqual({ col: 1, row: 0 });
    expect(sideCell("SE", "N")).toEqual({ col: 2, row: 2 });
    expect(sideCell("W", "N")).toEqual({ col: 0, row: 1 });
    // with east at the top of the map, the east side is at the top
    expect(sideCell("E", "E")).toEqual({ col: 1, row: 0 });
  });

  it("shows eight toggles around the drawing, and each press sends the sides as item.update windows", () => {
    const docs = skyDocs({ windows: ["S"] });
    const house = docs.plan.items[0];
    const sent: Compass[][] = [];
    const buttons = buttonsIn(WindowsField({ item: house, upIs: "N", onChange: (s) => sent.push(s) }));
    expect(buttons).toHaveLength(8);
    expect(buttons.filter((b) => b.props["aria-pressed"]).map((b) => b.props["aria-label"])).toEqual(["south side"]);
    buttons.find((b) => b.props["aria-label"] === "east side")!.props.onClick!();
    buttons.find((b) => b.props["aria-label"] === "south side")!.props.onClick!();
    expect(sent).toEqual([["E", "S"], []]);
    // the step the panel sends is one small item.update, and the plan keeps it
    const step = stepSchema.parse({ step: "item.update", id: house.id, patch: { windows: sent[0] } });
    expect(run(docs, step, PA).docs.plan.items.find((i) => i.id === house.id)!.windows).toEqual(["E", "S"]);
    const cleared = stepSchema.parse({ step: "item.update", id: house.id, patch: { windows: sent[1] } });
    expect(run(docs, cleared, PA).docs.plan.items.find((i) => i.id === house.id)!.windows).toEqual([]);
  });

  it("asks in a house's panel, with one line on why, and not in a tree's", () => {
    const pear = { id: "pear9", role: "orchard", plantId: "pear", label: "a pear", at: { x: 20, y: 20 }, qty: 1, when: "day", gift: { open: false }, touchedBy: "a", touchedAt: "2026-11-25T10:00:00.000Z" } as Item;
    const docs = skyDocs({ windows: ["S", "W"], extra: [pear] });
    const t = tx(drawFor(panelFor(docs, "home1"), docs));
    expect(t).toContain("Which sides have windows that open?");
    expect(t).toContain(WINDOWS_WHY);
    expect(t).toContain("Windows open on the south and west sides.");
    expect(t).toContain("Make it long");
    expect(t).not.toMatch(NO_WEDDING);
    const tree = tx(drawFor(panelFor(docs, "pear9"), docs));
    expect(tree).not.toContain("Which sides have windows that open?");
    expect(tree).not.toContain("Scent on the breeze");
  });

  it("makes a new building round, and long when asked, and round again", () => {
    const p = skyDocs().plan;
    for (const role of ["house", "building"] as const) {
      const it = placeItem(role, { x: 40, y: 40 }, p);
      expect(isRound(it)).toBe(true);
    }
    const long = reshape({ role: "house", area: { w: 6, h: 6 } });
    expect(long.w).toBeGreaterThan(long.h * 1.4);
    expect(long.w * long.h).toBeCloseTo(36, 0);
    expect(isRound({ area: long })).toBe(false);
    const back = reshape({ role: "house", area: long });
    expect(isRound({ area: back })).toBe(true);
  });
});

describe("scent on the breeze", () => {
  it("invites when there are no windows, in a house's panel and in the Sun, wind and water panel", () => {
    const docs = skyDocs();
    const house = tx(drawFor(panelFor(docs, "home1"), docs));
    expect(house).toContain("Scent on the breeze");
    expect(house).toContain("Tell me which sides of this house have windows that open");
    const panel = tx(drawFor(h(SunPanel, { plan: docs.plan, defaultOpen: true, defaultCards: true }), docs));
    expect(panel).toContain(scentPlan(docs.plan).invite!);
    expect(panel).not.toContain("Plant it here");
  });

  it("invites when the wind is not known, and says nothing else", () => {
    const docs = skyDocs({ windows: ["S"], windFrom: null });
    const t = tx(drawFor(h(ScentCard, { plan: docs.plan, defaultOpen: true }), docs));
    expect(t).toContain("I need to know which way the wind usually blows");
    expect(t).not.toContain("Plant it here");
  });

  it("reads the function's own sentence and honest line, with a Plant it here for each spot", () => {
    const docs = skyDocs({ windows: ["S", "W"] });
    const s = scentPlan(docs.plan).suggestions[0];
    expect(s.spots.length).toBeGreaterThan(1);
    const t = tx(drawFor(h(ScentCard, { plan: docs.plan, defaultOpen: true }), docs));
    expect(t).toContain(s.sentence);
    expect(t).toContain(s.honest);
    expect(t.match(/Plant it here/g)).toHaveLength(s.spots.length);
    for (const spot of s.spots) expect(t).toContain(spot.when);
    expect(t).not.toMatch(NO_WEDDING);
    expect(t).not.toMatch(/[–—]/);
  });

  it("is one quiet line while closed", () => {
    const docs = skyDocs({ windows: ["W"] });
    const t = tx(drawFor(h(ScentCard, { plan: docs.plan, itemId: "home1" }), docs));
    expect(t).toContain("The breeze comes through the west windows");
    expect(t).not.toContain("Plant it here");
  });

  it("Plant it here adds one layer plant of that plant at that spot, on the land", () => {
    const docs = skyDocs({ windows: ["W"] });
    const s = scentPlan(docs.plan).suggestions[0];
    for (const spot of s.spots) {
      const item = spotItem(spot)!;
      expect(item.role).toBe("layer-plant");
      expect(item.plantId).toBe(spot.plantId);
      expect(item.at).toEqual(spot.at);
      const step = stepSchema.parse({ step: "item.add", item });
      const done = run(docs, step, PA);
      const made = done.docs.plan.items.find((i) => i.id === done.id)!;
      expect(made.layer).toBe(plantById(spot.plantId)!.layer);
      expect(made.at).toEqual(spot.at);
      expect(onTheLandOf(docs.plan.land, made.at!)).toBe(true);
    }
    // once a scented plant stands upwind, the plan says so
    const planted = run(docs, stepSchema.parse({ step: "item.add", item: spotItem(s.spots[0]) }), PA).docs;
    expect(scentPlan(planted.plan).suggestions[0].existing.length).toBeGreaterThan(0);
  });
});

describe("shelter from the cold wind, in the editor", () => {
  it("says what the function says, and Draw this windbreak adds one row of its tallest plant along the line", () => {
    const docs = skyDocs({ lat: 45, windFrom: "N" });
    const s = windShelter(docs.plan).suggestions[0];
    expect(s.line).toBeTruthy();
    const t = tx(drawFor(h(WindbreakCard, { plan: docs.plan, defaultOpen: true }), docs));
    expect(t).toContain(s.sentence);
    expect(t).toContain(s.honest);
    expect(t).toContain("Draw this windbreak");
    expect(t).not.toContain("low hedge instead");
    const item = windbreakItem(s, docs.plan)!;
    expect(item.at).toEqual(s.line![0]);
    expect(item.row).toEqual(s.line![s.line!.length - 1]);
    expect(item.plantId).toBe(s.plantIds[0]);
    const done = run(docs, stepSchema.parse({ step: "item.add", item }), PA);
    const made = done.docs.plan.items.find((i) => i.id === done.id)!;
    expect(["fence-tree", "fence-shrub"]).toContain(made.role);
    expect(made.qty).toBeGreaterThan(1);
    expect(onTheLandOf(docs.plan.land, made.at!)).toBe(true);
    expect(onTheLandOf(docs.plan.land, made.row!)).toBe(true);
  });

  it("says plainly when no place clears the winter sun, and offers the low hedge instead", () => {
    const docs = skyDocs({ lat: 45, windFrom: "S", size: 24 });
    docs.plan.items[0].at = { x: 12, y: 12 };
    docs.plan.items[0].area = { w: 8, h: 6 };
    const s = windShelter(docs.plan).suggestions[0];
    expect(s.line).toBeUndefined();
    const t = tx(drawFor(h(WindbreakCard, { plan: docs.plan, defaultOpen: true }), docs));
    expect(t).toContain(s.sentence);
    expect(t).toMatch(/could not find a spot/);
    expect(t).toContain("Draw a low hedge instead");
    expect(t).not.toContain("Draw this windbreak");
    const hedge = hedgeItem(s, docs.plan)!;
    expect(hedge.role).toBe("fence-shrub");
    const done = run(docs, stepSchema.parse({ step: "item.add", item: hedge }), PA);
    const made = done.docs.plan.items.find((i) => i.id === done.id)!;
    expect(onTheLandOf(docs.plan.land, made.at!)).toBe(true);
    expect(onTheLandOf(docs.plan.land, made.row!)).toBe(true);
    // the hedge lies between the wind and the house: south of it, since the wind is from the south
    expect(made.at!.y).toBeGreaterThan(12);
  });

  it("invites when there is no wind to work from, and offers no button", () => {
    const docs = skyDocs({ windFrom: null });
    const t = tx(drawFor(h(WindbreakCard, { plan: docs.plan, defaultOpen: true }), docs));
    expect(t).toContain("I need to know which way the cold wind blows");
    expect(t).not.toContain("Draw this windbreak");
  });
});

describe("the sun, in the editor", () => {
  it("reads the function's lines and draws a small compass", () => {
    const docs = skyDocs({ lat: 45 });
    const here = sunHere(docs.plan.land);
    const html = drawFor(h(SunCard, { land: docs.plan.land }), docs);
    const t = tx(html);
    for (const line of here.lines) expect(t).toContain(line);
    expect(html).toContain('role="img"');
    expect(t).toContain("Midsummer");
    expect(t).toContain("Midwinter");
  });

  it("has its own panel, folded to one line, that opens to the sun and the three cards", () => {
    const docs = skyDocs({ lat: 45, windows: ["S"], slopeFaces: "S" });
    const closed = tx(drawFor(h(SunPanel, { plan: docs.plan }), docs));
    expect(closed).toContain("Sun, wind and water");
    expect(closed).not.toContain("Midsummer");
    const open = tx(drawFor(h(SunPanel, { plan: docs.plan, defaultOpen: true }), docs));
    for (const w of ["The sun", "Shelter from the cold wind", "Scent on the breeze", "How the land lies"]) expect(open).toContain(w);
    expect(tx(sampleRender(h(DesignStage)))).toContain("Sun, wind and water");
  });

  it("says in a tree's panel that it would shade the house at noon on the shortest day, only when the function says so", () => {
    const tree = (at: { x: number; y: number }): Item => ({ id: "oak1", role: "great-tree", plantId: "oak", label: "the oak", at, qty: 1, when: "day", gift: { open: false }, touchedBy: "a", touchedAt: "2026-11-25T10:00:00.000Z" }) as Item;
    // south of the house, the winter sun throws the oak's shadow north, across it
    const shaded = skyDocs({ lat: 45, extra: [tree({ x: 50, y: 75 })] });
    const line = treeShadeLine(shaded.plan, shaded.plan.items[1]);
    expect(line).toMatch(/the oak would shade the house for .* on the shortest day/);
    const t = tx(drawFor(panelFor(shaded, "oak1"), shaded));
    expect(t).toContain(line!);
    expect(t).not.toMatch(/[–—!]/);
    // north of the house, its shadow falls away from it
    const clear = skyDocs({ lat: 45, extra: [tree({ x: 50, y: 20 })] });
    expect(treeShadeLine(clear.plan, clear.plan.items[1])).toBeNull();
    expect(tx(drawFor(panelFor(clear, "oak1"), clear))).not.toContain("on the shortest day");
    // a small plant throws no shadow that matters
    const herb = skyDocs({ lat: 45, extra: [{ ...tree({ x: 50, y: 62 }), id: "herb1", role: "layer-plant", plantId: undefined, layer: 4, label: "the comfrey" } as Item] });
    expect(treeShadeLine(herb.plan, herb.plan.items[1])).toBeNull();
  });
});

describe("Keyline in the editor", () => {
  it("invites the person to say which way the ground falls, and shows nothing else, when the slope is unknown", () => {
    const docs = skyDocs();
    const guide = keylineGuide(docs.plan.land);
    expect(guide.falls).toBeUndefined();
    const t = tx(drawFor(h(KeylineCard, { plan: docs.plan, defaultOpen: true }), docs));
    expect(t).toContain(guide.invite!);
    expect(t).toContain("The place step has a field for which way the ground falls.");
    for (const w of ["Draw the first swale", "Place a pond where water gathers", KEYPOINT_WORDS]) expect(t).not.toContain(w);
  });

  it("shows how the land lies, the keypoint and its caution, and two buttons", () => {
    const docs = skyDocs({ slopeFaces: "SE" });
    const guide = keylineGuide(docs.plan.land);
    expect(guide.ok).toBe(true);
    const t = tx(drawFor(h(KeylineCard, { plan: docs.plan, defaultOpen: true }), docs));
    expect(t).toContain(guide.lieSentence!);
    expect(t).toContain(guide.contourWords!);
    expect(t).toContain(KEYPOINT_WORDS);
    expect(t).toContain(KEYLINE_CAUTION);
    expect(t).toContain("ask a local builder or your council");
    expect(t).toContain("Draw the first swale");
    expect(t).toContain("Place a pond where water gathers");
    expect(t).not.toMatch(NO_WEDDING);
    expect(t).not.toMatch(/[–—]/);
  });

  it("Draw the first swale adds the guide's path as a swale, and the pond is placed from its spot", () => {
    const docs = skyDocs({ slopeFaces: "SE" });
    const guide = keylineGuide(docs.plan.land);
    const swale = swaleItem(guide, docs.plan)!;
    expect(swale.role).toBe("swale");
    expect(swale.path).toEqual(guide.swale!.path);
    expect(swale.at).toEqual(guide.swale!.path[0]);
    const sd = run(docs, stepSchema.parse({ step: "item.add", item: swale }), PA);
    expect(sd.docs.plan.items.find((i) => i.id === sd.id)!.path).toEqual(guide.swale!.path);
    const pond = pondItem(guide, docs.plan)!;
    expect(pond.role).toBe("pond");
    expect(pond.at).toEqual(guide.pond!.at);
    expect(pond.area).toEqual(guide.pond!.area);
    const pd = run(docs, stepSchema.parse({ step: "item.add", item: pond }), PA);
    expect(pd.docs.plan.items.find((i) => i.id === pd.id)!.role).toBe("pond");
    expect(swaleItem({ ...guide, swale: undefined }, docs.plan)).toBeNull();
    expect(pondItem({ ...guide, pond: undefined }, docs.plan)).toBeNull();
  });
});

describe("curvy thinking in the tools", () => {
  it("draws a line as one smooth curve through the tapped points", () => {
    const pts = [{ x: 10, y: 10 }, { x: 30, y: 20 }, { x: 50, y: 10 }, { x: 70, y: 25 }];
    const d = smoothThrough(pts);
    expect(d.startsWith("M10 10")).toBe(true);
    expect(d.match(/C/g)).toHaveLength(3);
    expect(d.endsWith("70 25")).toBe(true);
    expect(d).not.toContain("L");
    expect(smoothThrough(pts.slice(0, 2))).toBe("M10 10L30 20");
  });

  it("draws the soft oval while an area is placed, and sizes new areas a little longer than wide", () => {
    const html = renderToStaticMarkup(h("svg", null, h(AreaGhost, { at: { x: 40, y: 40 }, w: 24, h: 18, landW: 100 })));
    expect(html).toContain("A12 9");
    for (const role of ["great-tree", "orchard", "berry", "groundcover", "child-tree", "hazel"] as const) {
      for (const land of [{ widthM: 100, depthM: 100 }, { widthM: 40, depthM: 90 }, { widthM: 30, depthM: 20 }]) {
        const a = areaDefault(role as never, land);
        expect(a.w, `${role} ${land.widthM}x${land.depthM}`).toBeGreaterThanOrEqual(a.h * 1.19);
      }
    }
  });

  it("starts the property line from a soft shape that is sent as flowing, and a tapped line is sent as traced", () => {
    const docs = skyDocs();
    const soft = softShapeStep(docs.plan.land, docs.plan.id);
    expect(soft).toMatchObject({ step: "land.set", boundarySoft: true });
    expect((soft as { boundary: unknown[] }).boundary).toEqual(shapeStep(docs.plan.land, docs.plan.id, "coast").step === "land.set" ? (shapeStep(docs.plan.land, docs.plan.id, "coast") as { boundary: unknown[] }).boundary : null);
    const afterSoft = run(docs, stepSchema.parse(soft), PA).docs.plan.land;
    expect(afterSoft.boundarySoft).toBe(true);
    expect(afterSoft.boundary!.length).toBeGreaterThan(8);
    // the button says so, and sends the soft step
    let pressed = 0;
    const controls = BoundaryControls({ drawn: 0, editing: false, corners: 0, corner: null, onClose() {}, onUndo() {}, onSoftShape: () => pressed++, onRemoveCorner() {}, onAddAfter() {}, onClear() {}, onDone() {} });
    const html = renderToStaticMarkup(controls as React.ReactElement);
    expect(text(html)).toContain("Start from a soft shape");
    expect(text(html)).not.toMatch(/rectangle/i);
    const start = findElement(controls as React.ReactNode, (e) => e.props.children === "Start from a soft shape");
    start!.props.onClick!();
    expect(pressed).toBe(1);
    // a line tapped corner by corner keeps its true corners, even over a soft one
    const tapped = tracedLineStep([{ x: 10, y: 10 }, { x: 60, y: 12 }, { x: 55, y: 70 }]);
    expect(tapped).toEqual({ step: "land.set", boundary: [{ x: 10, y: 10 }, { x: 60, y: 12 }, { x: 55, y: 70 }] });
    expect(run(run(docs, stepSchema.parse(soft), PA).docs, stepSchema.parse(tapped), PA).docs.plan.land.boundarySoft).toBeUndefined();
    // moving a corner of a soft line keeps it soft, and of a traced one keeps it traced
    const moved = editedLineStep(afterSoft, afterSoft.boundary!);
    expect(moved).toMatchObject({ boundarySoft: true });
    expect(editedLineStep({}, afterSoft.boundary!)).not.toHaveProperty("boundarySoft");
  });

  it("lets the land panel choose between a flowing curve and true corners, and never speaks of a rectangle", () => {
    const docs = skyDocs();
    docs.plan.land.boundary = organicBoundary(100, 100, "x");
    docs.plan.land.boundarySoft = true;
    const html = drawFor(h(LandPanel, { plan: docs.plan, running: null, wide: true, onStart() {}, onFadePreview() {}, onCleared() {} }), docs);
    const t = text(html);
    expect(t).toContain("Draw my line as a flowing curve");
    expect(t).toContain("Draw my line with its true corners");
    expect(html).toMatch(/aria-pressed="true">Draw my line as a flowing curve/);
    expect(t).not.toMatch(/rectangle/i);
    // the one place the word square belongs is its own card, which says it keeps true corners
    expect(t.replace(/Square For square land\. It keeps its true corners\./, "")).not.toMatch(/square/i);
    const bare = skyDocs();
    const noLine = text(drawFor(h(LandPanel, { plan: bare.plan, running: null, wide: true, onStart() {}, onFadePreview() {}, onCleared() {} }), bare));
    expect(noLine).not.toContain("flowing curve");
  });
});

describe("the shape of the land", () => {
  const withLine = (shape: (typeof LAND_SHAPES)[number], n = 0) => {
    const docs = skyDocs();
    docs.plan.land.widthM = 150;
    docs.plan.land.depthM = 110;
    docs.plan.id = "design-a";
    docs.plan.items = [];
    docs.plan.land.boundary = landOutline(shape, 150, 110, n ? `design-a~${n}` : "design-a");
    docs.plan.land.boundarySoft = shapeIsSoft(shape) ? true : undefined;
    return docs;
  };
  const panelHtml = (docs: Docs) => drawFor(h(LandPanel, { plan: docs.plan, running: null, wide: true, onStart() {}, onFadePreview() {}, onCleared() {} }), docs);
  const panelText = (docs: Docs, kind?: "land") => {
    docs.plan.kind = kind ?? "wedding";
    return text(panelHtml(docs));
  };

  it("shows five shapes and Draw my own, the coast marked as how it began, in a wedding and in a land design", () => {
    for (const kind of [undefined, "land"] as const) {
      const t = panelText(withLine("coast"), kind);
      expect(t).toContain("The shape of your land");
      for (const name of ["Wandering coast", "Oblong", "Oval", "Bean", "Square", "Draw my own"]) expect(t).toContain(name);
      expect(t).toContain("How it began");
      expect(t).toContain("For square land. It keeps its true corners.");
      expect(t).not.toMatch(/rectangle/i);
    }
    expect(wordsFor("land").shapeLead).not.toBe(wordsFor("wedding").shapeLead);
    expect(panelText(withLine("coast"))).toContain("Pick the shape of the land the wedding grows on");
  });

  it("keeps every existing control and its text", () => {
    const t = panelText(withLine("oval"));
    for (const w of ["Your land", "A picture under the map", "The property line", "Edit the line", "Draw my line as a flowing curve", "Draw my line with its true corners", "Clear the line", "Walk the land"]) expect(t).toContain(w);
    expect(panelText(skyDocs())).toContain("Draw the property line");
  });

  it("marks the chosen shape, and a line of the person's own as My own line", () => {
    for (const shape of LAND_SHAPES) {
      const docs = withLine(shape);
      expect(shapeNow(docs.plan.land, docs.plan.id)).toEqual({ shape, n: 0 });
      const html = panelHtml(docs);
      const pressedCards = html.match(/data-shape="[a-z]+" aria-pressed="true"/g) ?? [];
      expect(pressedCards, shape).toEqual([`data-shape="${shape}" aria-pressed="true"`]);
      expect(text(html)).toContain("Your shape now");
      expect(text(html)).not.toContain("My own line");
    }
    const docs = withLine("bean");
    docs.plan.land.boundary = docs.plan.land.boundary!.map((p, i) => (i === 3 ? { x: p.x + 2, y: p.y } : p));
    expect(shapeNow(docs.plan.land, docs.plan.id)).toBeNull();
    const t = panelText(docs);
    expect(t).toContain("My own line");
    expect(t).not.toContain("Your shape now");
    // no line at all is no shape either, and another outline of a shape is known only once this tab has tried it
    const bare = skyDocs();
    expect(shapeNow(bare.plan.land, bare.plan.id)).toBeNull();
    const other = withLine("oval", 2);
    expect(shapeNow(other.plan.land, other.plan.id)).toBeNull();
    expect(shapeNow(other.plan.land, other.plan.id, { oval: 2 })).toEqual({ shape: "oval", n: 2 });
  });

  it("knows the sample's own coast", () => {
    const sample = demoDocs();
    expect(shapeNow(sample.plan.land, sample.plan.id)).toEqual({ shape: "coast", n: 0 });
  });

  it("sends one land.set for a pick: the new line, soft but for the square, the frame kept, the gate on the line", () => {
    const docs = withLine("coast");
    for (const shape of LAND_SHAPES) {
      const { step } = pickPlan(docs.plan, shape);
      expect(step).toMatchObject({ step: "land.set", boundarySoft: shapeIsSoft(shape) });
      expect(step).not.toHaveProperty("widthM");
      expect(step).not.toHaveProperty("depthM");
      const after = run(docs, stepSchema.parse(step), PA).docs.plan.land;
      expect(after.widthM).toBe(150);
      expect(after.depthM).toBe(110);
      expect(after.boundary).toEqual(landOutline(shape, 150, 110, "design-a"));
      expect(!!after.boundarySoft).toBe(shapeIsSoft(shape));
      expect(shapeNow(after, "design-a")?.shape).toBe(shape);
    }
    // the same pick again is the same line, and Try another is a different one of the same kind
    expect(pickPlan(docs.plan, "oval").step).toEqual(pickPlan(docs.plan, "oval").step);
    const again = shapeStep(docs.plan.land, "design-a", "oval", 1) as { boundary: unknown };
    expect(again.boundary).not.toEqual((pickPlan(docs.plan, "oval").step as { boundary: unknown }).boundary);
    expect(again.boundary).toEqual(landOutline("oval", 150, 110, "design-a~1"));
  });

  it("counts what would end up outside, says so with two choices, and moves only those just inside the line", () => {
    const docs = withLine("coast");
    const mk = (id: string, at: { x: number; y: number }) => ({ id, role: "garden", label: id, at, qty: 1, when: "day" }) as unknown as Item;
    // a corner of the frame is outside the oval, and the middle never is
    docs.plan.items = [mk("c1", { x: 2, y: 2 }), mk("c2", { x: 148, y: 108 }), mk("mid", { x: 75, y: 55 })];
    expect(outsideCount(docs.plan, landOutline("oval", 150, 110, "design-a"))).toBe(2);
    expect(pickPlan(docs.plan, "oval").outside).toBe(2);
    expect(pickPlan(docs.plan, "square").outside).toBe(0);
    const sent: unknown[] = [];
    const ask = ShapeAsk({ count: 2, onChange: () => sent.push("change"), onKeep: () => sent.push("keep") });
    const t = text(renderToStaticMarkup(ask as React.ReactElement));
    expect(t).toContain("2 things you placed would be outside the new line");
    // lane 2 (Rye, 2026-12-02): nothing is left outside the line; what would be is moved just inside it, and said
    expect(t).toContain("I will move them just inside the line");
    findElement(ask as React.ReactNode, (e) => e.props.children === "Change the shape anyway")!.props.onClick!();
    findElement(ask as React.ReactNode, (e) => e.props.children === "Keep my shape")!.props.onClick!();
    expect(sent).toEqual(["change", "keep"]);
    expect(text(renderToStaticMarkup(ShapeAsk({ count: 1, onChange() {}, onKeep() {} }) as React.ReactElement))).toContain("1 thing you placed would be outside");
    // after the shape is changed anyway, nothing was deleted, the two outside came just inside, and the middle did not move
    const after = run(docs, stepSchema.parse(pickPlan(docs.plan, "oval").step), PA).docs.plan;
    expect(after.items.length).toBe(3);
    expect(after.items[2].at).toEqual({ x: 75, y: 55 });
    expect(after.items.every((i) => onTheLandOf(after.land, i.at!))).toBe(true);
    expect(after.items[0].at).not.toEqual({ x: 2, y: 2 });
  });

  it("starts the corner tool from Draw my own, and a shape from its card", () => {
    const docs = withLine("coast");
    const calls: unknown[] = [];
    const cards = ShapeCards({ land: docs.plan.land, planId: docs.plan.id, now: { shape: "coast", n: 0 }, own: false, hasPicture: true, wide: false, busy: false, onChoose: (s, n) => calls.push([s, n]), onDrawOwn: () => calls.push("own") });
    findElement(cards as React.ReactNode, (e) => e.props["data-shape"] === "own")!.props.onClick!();
    findElement(cards as React.ReactNode, (e) => e.props["data-shape"] === "bean")!.props.onClick!();
    // the shape that is already chosen is left alone
    findElement(cards as React.ReactNode, (e) => e.props["data-shape"] === "coast")!.props.onClick!();
    expect(calls).toEqual(["own", ["bean", 0]]);
    expect(text(renderToStaticMarkup(cards as React.ReactElement))).toContain("Tracing over your picture is the truest shape of all");
    const noPic = renderToStaticMarkup(ShapeCards({ land: docs.plan.land, planId: "design-a", now: null, own: false, hasPicture: false, wide: true, busy: false, onChoose() {}, onDrawOwn() {} }) as React.ReactElement);
    expect(text(noPic)).not.toContain("truest");
    expect(text(noPic)).toContain("Tap each corner of your land in turn");
  });

  it("draws each card from the real outline: a curve for the soft shapes, straight sides for the square", () => {
    const html = panelHtml(withLine("coast"));
    const paths = html.match(/<path d="[^"]+"/g) ?? [];
    expect(paths.filter((d) => d.includes("C")).length).toBeGreaterThanOrEqual(4);
    expect(paths.some((d) => /^<path d="M[\d. ]+(L[\d. ]+){3}Z"$/.test(d))).toBe(true);
  });

  it("uses no dash and no banned words in what it says", () => {
    const t = panelText(withLine("coast")) + text(renderToStaticMarkup(ShapeAsk({ count: 3, onChange() {}, onKeep() {} }) as React.ReactElement)) + wordsFor("land").shapeLead + wordsFor("wedding").shapeLead;
    expect(t).not.toMatch(/[–—]/);
    for (const w of ["foster", "beacon", "empower", "embark", "robust", "comprehensive", "delve", "tapestry", "journey"]) expect(t.toLowerCase()).not.toContain(w);
  });
});

/** the first element in a tree that the test picks out, for a component the test cannot call */
function findElement(node: React.ReactNode, pick: (e: El) => boolean): El | undefined {
  if (!node || typeof node !== "object") return undefined;
  if (Array.isArray(node)) {
    for (const n of node) {
      const f = findElement(n, pick);
      if (f) return f;
    }
    return undefined;
  }
  const el = node as El;
  if (pick(el)) return el;
  return findElement(el.props?.children, pick);
}

describe("a land design never reads wedding in the new cards", () => {
  it("passes through the panel, the house panel, the cards and the stage", () => {
    const docs = skyDocs({ lat: 45, windows: ["S", "W"], slopeFaces: "SE", windFrom: "N" });
    const seen = [
      tx(drawFor(h(SunPanel, { plan: docs.plan, defaultOpen: true, defaultCards: true }), docs)),
      tx(drawFor(panelFor(docs, "home1"), docs)),
      tx(drawFor(h(DesignStage), docs)),
    ].join(" | ");
    expect(seen).not.toMatch(NO_WEDDING);
    expect(seen).not.toMatch(/[–—]/);
    // no engineering claims in our own voice: earthworks are always something to consider
    expect(seen).toMatch(/something to consider/i);
  });
});

import { onTheLand as onTheLandOf } from "../../shared/wedding/geometry";
import { layerHint, plantById } from "../../shared/wedding/plants";
import type { Compass } from "../../shared/wedding/types";

import { PHONE_TABS, SIDE_TABS, rememberKeys } from "../../client/src/components/wedding/plan/StageTabs";
import { readRemembered, writeRemembered, oneOf } from "../../client/src/components/wedding/plan/hooks";
import { asItemIn, landBack, runUndo, saidFor, undoPlanFor } from "../../client/src/components/wedding/plan/undo";
import { PAST_LINE, PIN_LEFT, PIN_MIN_H, PastLineAsk } from "../../client/src/components/wedding/plan/DesignStage";
import HomeLook, { LOOK_WORDS } from "../../client/src/components/wedding/plan/HomeLook";
import { lookSaid } from "../../client/src/components/wedding/plan/ItemPanel";
import { GrownUpExit, exitAnswerOk, exitSum } from "../../client/src/components/wedding/plan/ChildCorner";
import { freeCornerSpot } from "../../client/src/components/wedding/plan/corner";
import { ownMatch } from "../../client/src/components/wedding/plan/WhatIsIt";
import { pastTheLine, scaleStep, sizeWords as sizeWordsOf } from "../../client/src/components/wedding/plan/helpers";
import { BUILDING_LOOKS, DEFAULT_BUILDING_LOOK } from "../../shared/wedding/types";

/* ---------------- the stage, reorganized: tabs, undo, the line, the home's look ---------------- */

describe("the design stage's tabs", () => {
  it("puts a phone's map above one bar of four tabs, Plant open first, and every panel still in the page", () => {
    const html = drawFor(h(DesignStage, { layout: "phone" }), landDocs());
    const t = tx(html);
    expect(html).toContain('role="tablist"');
    expect(html).toContain('aria-label="The design"');
    for (const name of ["Plant", "View", "Land", "Grow"]) expect(html).toMatch(new RegExp(`role="tab"[^>]*>${name}<`));
    expect(html).toMatch(/role="tab" id="phone-tab-plant" aria-selected="true"/);
    expect(html).toMatch(/id="phone-panel-view"[^>]*hidden/);
    expect(html).not.toMatch(/id="phone-panel-plant"[^>]*hidden/);
    // Plant holds the tools and the palette; View the season, the years with their unit, the names, the layers and the key
    expect(t).toContain("Select");
    expect(t).toContain("More tools");
    expect(t).toContain("Food forest");
    expect(t).toContain("Fall");
    expect(t).not.toContain("Autumn");
    expect(t).toContain("Now");
    expect(html).toContain('aria-label="5 years"');
    expect(t).toContain("The map key");
    // Land and Grow hold everything they held before
    for (const w of ["The shape of your land", "A picture under the map", "The property line", "Walk the land", "What the place is like", "How whole is it?", "Sun, wind and water", "Wild neighbors", "A corner for a child", "Quiet notes from the land", "Talking it over"]) expect(t, w).toContain(w);
    // control names that make sense alone
    expect(html).toContain('aria-label="Select a thing"');
    expect(html).toContain('aria-label="More choices: undo, start over"');
    expect(t).toContain("Start this design over");
    expect(t).not.toContain("Day one");
  });

  it("gives a wide screen's right rail Details, Land and Grow, with Details first and nothing selected said plainly", () => {
    const html = drawFor(h(DesignStage, { layout: "wide" }), landDocs());
    expect(html).toContain('aria-label="Beside the map"');
    for (const name of ["Details", "Land", "Grow"]) expect(html).toMatch(new RegExp(`role="tab"[^>]*>${name}<`));
    expect(html).toMatch(/id="side-tab-details" aria-selected="true"/);
    expect(html).toMatch(/id="side-panel-grow"[^>]*hidden/);
    expect(tx(html)).toContain("Nothing chosen yet");
    // the slim bar above the map holds the season, the years, the names and the layers popover
    expect(html).toContain('aria-label="How the map looks"');
    // the button says Key, so the bar is one row; its name is whole for a screen reader
    expect(html).toContain('aria-label="Layers and key"');
  });

  it("opens on the tab the test asks for, as a remembered tab would", () => {
    const html = drawFor(h(DesignStage, { layout: "phone", startTab: "grow" }), landDocs());
    expect(html).toMatch(/role="tab" id="phone-tab-grow" aria-selected="true"/);
    expect(html).toMatch(/id="phone-panel-plant"[^>]*hidden/);
  });

  it("remembers the tab for the life of the browser tab, and lives on with no storage at all", () => {
    const store = new Map<string, string>();
    const g = globalThis as { window?: unknown };
    const was = g.window;
    g.window = { sessionStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) } };
    try {
      writeRemembered(rememberKeys.phone("p1"), "land");
      expect(readRemembered(rememberKeys.phone("p1"), oneOf(PHONE_TABS))).toBe("land");
      writeRemembered(rememberKeys.side("p1"), "grow");
      expect(readRemembered(rememberKeys.side("p1"), oneOf(SIDE_TABS))).toBe("grow");
      // something that is not a tab is never trusted
      store.set(rememberKeys.phone("p1"), JSON.stringify("nowhere"));
      expect(readRemembered(rememberKeys.phone("p1"), oneOf(PHONE_TABS))).toBeNull();
      writeRemembered(rememberKeys.phone("p1"), null);
      expect(store.has(rememberKeys.phone("p1"))).toBe(false);
    } finally {
      g.window = was;
    }
    // no window, no storage: nothing throws, nothing is remembered
    expect(readRemembered("x", oneOf(PHONE_TABS))).toBeNull();
    expect(() => writeRemembered("x", "plant")).not.toThrow();
  });
});

describe("one level of undo", () => {
  const items = () => landDocs().plan.items;

  it("takes back a placing by removing what is new", () => {
    const before = items();
    const added = { ...before[1], id: "new0001", label: "the new apple" } as Item;
    const p = undoPlanFor(before, [...before, added]);
    expect(p.added).toEqual(["new0001"]);
    expect(p.removed).toEqual([]);
    expect(p.changed).toEqual([]);
  });

  it("takes back a move by setting the old spot", () => {
    const before = items();
    const moved = before.map((i) => (i.id === "pear1" ? { ...i, at: { x: 44, y: 44 } } : i));
    const p = undoPlanFor(before, moved);
    expect(p.changed).toEqual([{ id: "pear1", patch: { at: { x: 30, y: 30 } } }]);
  });

  it("takes back a removing by adding it again and tying its small plants to it", async () => {
    const before = items();
    const after = before.filter((i) => i.id !== "pear1").map((i) => (i.companionOf === "pear1" ? { ...i, companionOf: undefined } : i));
    const p = undoPlanFor(before, after);
    expect(p.removed.map((i) => i.id)).toEqual(["pear1"]);
    expect(p.changed).toEqual([]);
    expect(p.ties).toEqual([{ id: "small1", to: "pear1", key: "companionOf" }]);
    const sent: unknown[] = [];
    const n = await runUndo(p, after, async (s) => {
      sent.push(s);
      return s.step === "item.add" ? { id: "back001" } : {};
    });
    expect(n).toBe(2);
    expect(sent[0]).toMatchObject({ step: "item.add", item: { role: "orchard", label: "the pear by the pond", at: { x: 30, y: 30 } } });
    expect((sent[0] as { item: Record<string, unknown> }).item.id).toBeUndefined();
    expect(sent[1]).toEqual({ step: "item.update", id: "small1", patch: { companionOf: "back001" } });
    expect(stepSchema.safeParse(sent[0]).success).toBe(true);
  });

  it("takes back a batch (a guild, a mix) in the same way, and a new home look by setting the old one", () => {
    const before = items();
    const ring = [1, 2, 3].map((k) => ({ ...before[3], id: `g${k}000000`, companionOf: "pear1" }) as Item);
    expect(undoPlanFor(before, [...before, ...ring]).added).toHaveLength(3);
    const house = { ...before[0], id: "house01", role: "house", label: "the house" } as Item;
    const p = undoPlanFor([...before, house], [...before, { ...house, look: "earthship" }]);
    expect(p.changed).toEqual([{ id: "house01", patch: { look: DEFAULT_BUILDING_LOOK } }]);
  });

  it("brings everything back after starting over, in one step that keeps each small plant tied to its tree", async () => {
    const before = items();
    const p = undoPlanFor(before, []);
    const sent: { step: string; items?: { companionOf?: string }[] }[] = [];
    await runUndo(p, [], async (s) => {
      sent.push(s as never);
      return {};
    });
    expect(sent).toHaveLength(1);
    expect(sent[0].step).toBe("item.addMany");
    const small = sent[0].items!.find((i) => i.companionOf);
    expect(small!.companionOf).toMatch(/^bk\d{3}$/);
    expect(stepSchema.safeParse(sent[0]).success).toBe(true);
  });

  it("puts the land back after the scale, a new shape or a line, but has no undo for a removed picture", () => {
    const land = landDocs().plan.land;
    const back = landBack(land, { step: "land.set", widthM: 320, depthM: 240, image: { at: { x: 0, y: 0 }, mPerPx: 1, scaled: true } });
    expect(back).toMatchObject({ step: "land.set", widthM: land.widthM, depthM: land.depthM });
    const shape = landBack(land, { step: "land.set", boundary: [{ x: 1, y: 1 }, { x: 9, y: 1 }, { x: 5, y: 9 }], boundarySoft: true });
    expect(shape).toMatchObject({ step: "land.set", boundary: land.boundary ?? null });
    expect(landBack(land, { step: "land.set", image: null })).toBeNull();
  });

  it("says each change in my own plain words", () => {
    const list = items();
    expect(saidFor({ step: "item.remove", id: "pear1" }, list)).toBe("Removed the pear by the pond.");
    expect(saidFor({ step: "item.update", id: "pear1", patch: { at: { x: 1, y: 1 } } }, list)).toBe("Moved the pear by the pond.");
    expect(saidFor({ step: "item.add", item: asItemIn(list[1]) }, list)).toBe("Placed the pear by the pond.");
    expect(saidFor({ step: "items.replace", items: [] }, list)).toBe("Started the design over.");
  });
});

describe("placing past the line, and the scale", () => {
  it("knows a spot past the land's line, and a land with no line has none to be past", () => {
    const land = landDocs().plan.land;
    expect(land.boundary).toBeTruthy();
    expect(pastTheLine(land, { x: 0.5, y: 0.5 })).toBe(true);
    expect(pastTheLine(land, { x: land.widthM / 2, y: land.depthM / 2 })).toBe(false);
    expect(pastTheLine({ ...land, boundary: undefined }, { x: 0.5, y: 0.5 })).toBe(false);
  });

  it("asks before placing past the line, with one more tap and no alert", () => {
    const html = renderToStaticMarkup(h(PastLineAsk, { onYes: () => {}, onNo: () => {} }));
    expect(PAST_LINE).toBe("That spot is past your line. Place it anyway?");
    expect(tx(html)).toContain(PAST_LINE);
    expect(tx(html)).toContain("Place it anyway");
    expect(tx(html)).toContain("Not there");
    expect(html).not.toContain('role="alert"');
    expect(html).not.toContain("<dialog");
  });

  it("grows an untouched shape with the picture's scale, leaves a drawn line that fits, and says so", () => {
    const d = landDocs();
    const land = { ...d.plan.land, ...(shapeStep(d.plan.land, d.plan.id, "coast") as { boundary: { x: number; y: number }[] }) };
    const grown = scaleStep(land as never, d.plan.id, { mPerPx: 2, widthM: land.widthM * 2, depthM: land.depthM * 2 });
    expect(grown.said).toMatch(/its shape grew with the picture/);
    const b = (grown.step as { boundary: { x: number }[] }).boundary;
    expect(Math.max(...b.map((p) => p.x))).toBeGreaterThan(land.widthM);
    const drawn = { ...land, boundary: [{ x: 5, y: 5 }, { x: 30, y: 5 }, { x: 20, y: 30 }] };
    const kept = scaleStep(drawn as never, d.plan.id, { mPerPx: 2, widthM: land.widthM * 2, depthM: land.depthM * 2 });
    expect(kept.said).toMatch(/I left the line you drew where it was/);
    expect((kept.step as { boundary?: unknown }).boundary).toBeUndefined();
    expect(stepSchema.safeParse(kept.step).success).toBe(true);
  });

  it("says a size to the meter", () => {
    expect(sizeWordsOf({ widthM: 159.5, depthM: 116.9 })).toBe("160 by 117 meters");
  });
});

describe("what kind of home", () => {
  const house = (over: Partial<Item> = {}) => ({ ...landDocs().plan.items[0], id: "house01", role: "house", label: "the house", at: { x: 40, y: 40 }, area: { w: 10, h: 9 }, plantId: undefined, ...over }) as Item;

  it("offers every look, the ceramic dome first and chosen by default, each with a drawing and one warm line", () => {
    const docs = landDocs();
    const it0 = house();
    docs.plan.items.push(it0);
    const html = drawFor(h(ItemPanel, { item: it0, plan: docs.plan, seat: "a", years: 20, notes: [], taken: 0, onGone: () => {}, onSelect: () => {}, onStamp: () => {} }), docs);
    const t = tx(html);
    expect(t).toContain("What kind of home?");
    expect(BUILDING_LOOKS[0]).toBe("ceramic-dome");
    for (const look of BUILDING_LOOKS) {
      expect(t).toContain(LOOK_WORDS[look].name);
      expect(t).toContain(LOOK_WORDS[look].line);
      expect(html).toContain(`data-look="${look}"`);
    }
    expect(html).toMatch(/data-look="ceramic-dome" aria-pressed="true"/);
    expect(html).toMatch(/data-look="earthship" aria-pressed="false"/);
    expect(html.indexOf('data-look="ceramic-dome"')).toBeLessThan(html.indexOf('data-look="earthship"'));
    // one title, the thing's own name, and no "Selected" eyebrow
    expect(t).toContain("The house");
    expect(t).not.toContain("Selected");
  });

  it("sends the chosen look, and says it in my words", () => {
    const picked: string[] = [];
    const el = HomeLook({ item: house({ look: "cob-round" }), onPick: (l) => picked.push(l) });
    const btn = findElement(el as React.ReactNode, (e) => (e.props as { "data-look"?: string })["data-look"] === "earthship");
    btn!.props.onClick!();
    expect(picked).toEqual(["earthship"]);
    expect(lookSaid("the house", "earthship")).toBe("The house is now an earthship.");
    expect(lookSaid("the house", "timber")).toBe("The house is now a timber home.");
    expect(HomeLook({ item: { id: "x", role: "orchard" }, onPick: () => {} })).toBeNull();
  });
});

describe("the child's corner, a free spot and a grown-up's way out", () => {
  it("puts a new corner clear of the mound and inside the line", () => {
    const d = landDocs();
    const at = freeCornerSpot(d.plan);
    const mound = d.plan.items.find((i) => i.role === "mound")!;
    const item = cornerItem("Mira", at, d.plan.land)!;
    const inside = (p: { x: number; y: number }) => Math.abs(p.x - item.at!.x) <= item.area!.w / 2 && Math.abs(p.y - item.at!.y) <= item.area!.h / 2;
    expect(inside(mound.at!)).toBe(false);
    expect(pastTheLine(d.plan.land, at)).toBe(false);
  });

  it("offers a Grown-up exit that asks a small sum, by keyboard and screen reader", () => {
    const html = renderToStaticMarkup(h(GrownUpExit, { onDone: () => {}, seed: 5 }));
    expect(tx(html)).toContain("Grown-up exit");
    expect(html).toContain("<button");
    const { a, b } = exitSum(5);
    expect(a).toBeGreaterThanOrEqual(6);
    expect(b).toBeLessThanOrEqual(9);
    expect(exitAnswerOk(String(a + b), a, b)).toBe(true);
    expect(exitAnswerOk(" 3 ", a, b)).toBe(false);
    expect(exitAnswerOk("", a, b)).toBe(false);
  });
});

describe("naming what was placed", () => {
  it("links a typed name that is exactly one of our plants", () => {
    expect(ownMatch("Pear")?.id).toBe("pear");
    expect(ownMatch("  pear ")?.id).toBe("pear");
    expect(ownMatch("my grandmother's pear")).toBeNull();
  });
});

import { giftFor, noGifts, withoutGifts } from "../../client/src/components/wedding/plan/helpers";

describe("nothing is a gift in a land design with no planting day", () => {
  const tree = { kind: "plant" as const, role: "orchard" as const, plantId: "apple" };
  const build = (p: Plan) => [
    singleItem(tree, { x: 20, y: 20 }, p)!,
    rowItem(tree, { x: 10, y: 10 }, { x: 40, y: 10 }, p)!,
    areaItem(tree, { x: 50, y: 50 }, p)!,
    placeItem("garden", { x: 30, y: 30 }, p),
    placeItem("pond", { x: 30, y: 60 }, p),
    ...startLayout(p.land, p.kind === "land" ? "land" : "wedding"),
  ];

  it("builds every new thing with no gift and no note in a land design", () => {
    const p = landDocs("none").plan;
    expect(noGifts(p)).toBe(true);
    for (const it of build(p)) expect(it.gift, it.label).toEqual({ open: false });
  });

  it("keeps the gifts in a wedding, and in a land design that has called a planting day", () => {
    const wedding = plan();
    expect(noGifts(wedding)).toBe(false);
    expect(rowItem(tree, { x: 10, y: 10 }, { x: 40, y: 10 }, wedding)!.gift).toEqual({ open: true, note: "Any number is welcome. Each person gets their own stretch of the row." });
    expect(areaItem(tree, { x: 50, y: 50 }, wedding)!.gift).toEqual({ open: true, note: "Any number is welcome." });
    const called: Plan = { ...landDocs("none").plan, plantingDay: true };
    expect(noGifts(called)).toBe(false);
    expect(rowItem(tree, { x: 10, y: 10 }, { x: 40, y: 10 }, called)!.gift.open).toBe(true);
    expect(giftFor(called, { open: true })).toEqual({ open: true });
    expect(withoutGifts({ kind: "land" }, [{ gift: { open: true, note: "x" } }])).toEqual([{ gift: { open: false } }]);
  });
});

/* ---------------- the design stage, pass 2: pinned map, halo, placing, Done, sprite tiles ---------------- */

import { doneMeans, tapOnItemPlaces } from "../../client/src/components/wedding/plan/helpers";
import { fullSheetTop, halfTop, sheetTop } from "../../client/src/components/wedding/plan/DetailSheet";
import { moreBelow } from "../../client/src/components/wedding/plan/Rail";
import { EDITOR_MAP_CSS, FOCUS_GOLD, HALO_FILL, HALO_STROKE, haloPad } from "../../client/src/components/wedding/plan/Halo";
import { spriteFor, thumbStyle } from "../../client/src/components/wedding/map/thumb";
import { spriteKindOf } from "../../client/src/components/wedding/plan/Glyph";
import { LookPicture } from "../../client/src/components/wedding/plan/HomeLook";

describe("a tap on something already on the map", () => {
  it("selects it with Select and pins a note to it with Talk", () => {
    expect(tapOnItemPlaces("select")).toBe(false);
    expect(tapOnItemPlaces("talk")).toBe(false);
  });
  it("places on top of it with anything chosen to place, so a shrub can go under a canopy tree", () => {
    for (const t of ["place", "row", "area", "child", "stamp", "corner", "line", "boundary", "scale", "walk"]) expect(tapOnItemPlaces(t), t).toBe(true);
  });
});

describe("Done while a line is being drawn", () => {
  it("keeps a path, creek or swale of two points or more, and asks about one of a single point", () => {
    expect(doneMeans("line", 4, true)).toBe("finish");
    expect(doneMeans("line", 2, true)).toBe("finish");
    expect(doneMeans("line", 1, true)).toBe("ask");
    expect(doneMeans("line", 0, true)).toBe("end");
  });
  it("closes a new property line of three corners or more, and asks about a shorter one", () => {
    expect(doneMeans("boundary", 3, false)).toBe("close");
    expect(doneMeans("boundary", 2, false)).toBe("ask");
    expect(doneMeans("boundary", 0, false)).toBe("end");
    // a line being edited is already kept: Done simply ends the tool
    expect(doneMeans("boundary", 0, true)).toBe("end");
  });
  it("just ends any other tool", () => {
    for (const t of ["place", "scale", "walk", "stamp"]) expect(doneMeans(t, 5, false), t).toBe("end");
  });
});

describe("the phone's half sheet", () => {
  it("never rises over the foot of the map, where the zoom buttons are", () => {
    expect(halfTop(300, 800)).toBe(300);
    // the tabs sit at 300 but the map ends at 380: the sheet starts under the map
    expect(sheetTop(300, 800, 380)).toBe(380);
    // a map that ends higher than the tabs changes nothing
    expect(sheetTop(420, 800, 380)).toBe(420);
    // and the sheet always keeps some room for itself
    expect(sheetTop(300, 664, 640)).toBe(544);
    expect(sheetTop(300, 800)).toBe(300);
  });
  it("starts under the tabs on a short screen too, so they are never covered", () => {
    // 390 by 664: the tabs end at 453, below two thirds of the screen (445)
    expect(halfTop(453, 664)).toBe(453);
    expect(sheetTop(453, 664, 420)).toBe(453);
    // a tab bar lower still leaves the sheet its room
    expect(halfTop(560, 664)).toBe(484);
  });
  it("in the map's full screen starts under the layer's tabs, where More is, even when they sit low (review of PR 78's CI)", () => {
    // 390 by 664, placing: the line with Done is three lines tall and the tabs end at 549; the page's rule (484) would cover More
    expect(fullSheetTop(549, 664, 380)).toBe(549);
    // the tabs higher than the map's foot: the sheet starts under the map
    expect(fullSheetTop(300, 664, 380)).toBe(380);
    // tabs lower still: the sheet keeps 72 px, its title and Close, and opens taller with its own button
    expect(fullSheetTop(600, 664, 380)).toBe(592);
    expect(fullSheetTop(455, 664)).toBe(455);
  });
});

describe("the rails beside the wide map", () => {
  it("fade at the foot only while there is more below", () => {
    expect(moreBelow({ scrollHeight: 1200, scrollTop: 0, clientHeight: 700 })).toBe(true);
    expect(moreBelow({ scrollHeight: 1200, scrollTop: 500, clientHeight: 700 })).toBe(false);
    expect(moreBelow({ scrollHeight: 600, scrollTop: 0, clientHeight: 700 })).toBe(false);
  });
});

describe("the selection on the editing map", () => {
  it("is a soft gold halo, and the map's own ring that covered the thing is put away on this map", () => {
    expect(HALO_FILL).toBe("#f3e2b3");
    expect(HALO_STROKE).toBe("#c99a3b");
    expect(EDITOR_MAP_CSS).toContain(".wr-editor-map .wr-highlight { display: none; }");
    // the keyboard's focus ring turns a gold deep enough to see, and the move grip shows only while it drags
    expect(EDITOR_MAP_CSS).toContain(FOCUS_GOLD);
    expect(EDITOR_MAP_CSS).toContain("[data-dragging] .wr-grip-look { opacity: 1; }");
    expect(EDITOR_MAP_CSS).toContain("prefers-reduced-motion");
  });
  it("reaches about six screen pixels past the thing, more for a big crown", () => {
    expect(haloPad(0.1, 2)).toBeCloseTo(0.6);
    expect(haloPad(0.1, 20)).toBeCloseTo(2.4);
  });
});

describe("the design stage's layout", () => {
  it("pins the map and the tabs on a phone, and lets the panel flow in the page", () => {
    const html = drawFor(h(DesignStage, { layout: "phone" }), landDocs());
    expect(html).toMatch(/data-design-pinned="" class="sticky top-\[var\(--bar\)\]/);
    // the limits under which a short screen lets the map scroll and pins only the tabs
    expect(PIN_MIN_H).toBe(560);
    expect(PIN_LEFT).toBeGreaterThanOrEqual(0.4);
    expect(html).toContain("data-design-panels");
    // no inner scroll box and no fixed height for the panels
    expect(html).not.toContain("h-[calc(100dvh-4rem)]");
    expect(html).not.toMatch(/data-design-panels[^>]*overflow-y-auto/);
    // the map is sized to about min(46dvh, 390px), and the map's editing rules are on the page
    expect(html).toContain("min(46dvh, 390px)");
    expect(html).toContain(".wr-editor-map .wr-highlight");
  });
  it("gives a wide screen three columns, a tall map, rails that stay with a fade, and the way to settings in More", () => {
    const html = drawFor(h(DesignStage, { layout: "wide" }), landDocs());
    expect(html).toContain("grid-cols-[236px_minmax(0,1fr)_330px]");
    expect(html).toContain("100dvh - 330px");
    expect(html).toMatch(/data-design-rail="left"/);
    expect(html).toMatch(/data-design-rail="right"/);
    expect(html).toContain("data-rail-fade");
    expect(html).toContain("Settings, links and your privacy");
    expect(html).toContain('href="/w/test/settings"');
  });
});

describe("a land design's things and the circle", () => {
  it("offers nothing to the circle before a planting day is called", () => {
    const docs = landDocs();
    const t = text(drawFor(panelFor(docs, "pear1"), docs));
    expect(t).not.toContain("Open to the circle");
    expect(t).not.toContain("For the planting day");
  });
  it("offers what a household can bring once a planting day is called, and never says gift or wedding", () => {
    const docs = landDocs();
    docs.plan.plantingDay = true;
    const t = text(drawFor(panelFor(docs, "pear1"), docs));
    expect(t).toContain("For the planting day");
    expect(t).toContain("Open to the circle: a household can bring this");
    expect(t).toContain("Talk it over first");
    expect(t).not.toMatch(NO_WEDDING);
  });
  it("keeps the wedding's own words in a wedding", () => {
    const d = demoDocs();
    const item = d.plan.items.find((i) => i.role === "orchard")!;
    const t = text(drawFor(h(ItemPanel, { item, plan: d.plan, seat: "a", years: 20, notes: [], taken: 0, onGone: () => {}, onSelect: () => {}, onStamp: () => {} }), d));
    expect(t).toContain("As a gift");
    expect(t).toContain("Guests can bring this");
  });
});

describe("tiles from the map's own painting", () => {
  it("finds a painted sprite of a kind, the one nearest a color when given", () => {
    expect(spriteFor("shrub")).toMatch(/^shrub\./);
    expect(spriteFor("no-such-kind")).toBeNull();
    const near = spriteFor("broad", "#4c7a3b")!;
    const far = spriteFor("broad", "#8ab359")!;
    expect(near).not.toBe(far);
  });
  it("crops one sprite whole, its longer side the size asked, from the half-size atlas", () => {
    const name = spriteFor("home-earthship")!;
    const st = thumbStyle(name, 64)!;
    expect(st.backgroundImage).toMatch(/\/images\/space\/homes-sm\.webp/);
    expect(Math.max(parseFloat(st.width), parseFloat(st.height))).toBeCloseTo(64, 0);
    expect(thumbStyle("nothing", 64)).toBeNull();
  });
  it("gives plants and places a sprite, and keeps the small drawing for lines and gifts", () => {
    expect(spriteKindOf({ kind: "layer", role: "layer-plant", layer: 3 })).toBe("shrub");
    expect(spriteKindOf({ kind: "place", role: "pond" })).toBe("pond");
    expect(spriteKindOf({ kind: "place", role: "house" })).toBe("home-ceramic-dome");
    expect(spriteKindOf({ kind: "line", role: "creek" })).toBeNull();
    expect(spriteKindOf({ kind: "gift", role: "orchard" })).toBeNull();
  });
  it("shows each home look as the map paints it", () => {
    for (const look of BUILDING_LOOKS) expect(renderToStaticMarkup(h(LookPicture, { look })), look).toContain("data-sprite=");
  });
});

/* ---------------- lane 5: the item's own tabs, the guild pointer, starters for a wedding ---------------- */

import { GUILD_POINTER, GUILD_STEP, itemTabs, noGuildLine } from "../../client/src/components/wedding/plan/ItemPanel";
import { laidSoFar, landAsBegun, landTied, sendSteps, starterOnLandSteps, starterSteps } from "../../client/src/components/wedding/journey/newBody";
import { STARTER_HELD, letRunGo, runStarter, stoppedWords, withTimeLimit } from "../../client/src/components/wedding/journey/WeddingStarters";
import { STARTERS, starterById, starterItems } from "../../shared/wedding/starters";
import { defaultLand } from "../../shared/wedding/land";
import { ROLE_KIND as LANE5_KIND, type Land } from "../../shared/wedding/types";
import type { Step } from "../../shared/wedding/steps";

describe("lane 5: an item's design details and its registry", () => {
  const kinds = () => {
    const wedding = demoDocs();
    const together = demoDocs();
    together.plan.couple = { ...together.plan.couple, together: true };
    const open = landDocs();
    const called = landDocs();
    called.plan.plantingDay = true;
    return { wedding, together, open, called };
  };
  const anItem = (d: Docs) => d.plan.items.find((i) => i.role === "orchard") ?? d.plan.items.find((i) => i.id === "pear1")!;
  const panelHtml = (d: Docs, item: Item, extra: Record<string, unknown> = {}) =>
    drawFor(h(ItemPanel, { item, plan: d.plan, seat: "a", years: 20, notes: [], taken: 0, onGone: () => {}, onSelect: () => {}, onStamp: () => {}, onGuild: () => {}, ...extra }), d);
  /** the markup of one of the item's tab panels */
  const panelOf = (html: string, tab: "design" | "registry") => {
    const m = html.match(new RegExp(`<div[^>]*data-item-panel="${tab}"[\\s\\S]*?(?=<div[^>]*data-item-panel=|<div[^>]*data-item-foot)`));
    return m ? m[0] : null;
  };
  const tabNames = (html: string) => Array.from(html.matchAll(/<button[^>]*role="tab"[^>]*>([^<]*)<\/button>/g)).map((m) => m[1]);

  it("R-21: a healing whole's registry tab offers nothing to bring and says it is made together on the day, in each kind's words", () => {
    const k = kinds();
    const said = {
      wedding: "A healing whole is not something a guest brings. It is made together on the wedding day.",
      together: "A healing whole is not something a guest brings. It is made together on the planting day.",
      called: "A healing whole is not something a household brings. It is made together on the planting day.",
    } as const;
    for (const name of ["wedding", "together", "called"] as const) {
      const d = k[name];
      const heal = { ...anItem(d), id: "heal0001", role: "healing", label: "the healing whole", plantId: undefined, row: undefined, area: { w: 8, h: 6 }, at: { x: 30, y: 30 }, qty: 1, gift: { open: false } } as Item;
      d.plan.items.push(heal);
      const reg = panelOf(panelHtml(d, heal), "registry");
      expect(reg, name).not.toBeNull();
      const t = text(reg!);
      expect(t, name).toContain(said[name]);
      for (const w of [/Guests can bring this/, /Open to the circle/, /Talk with us first/, /Talk it over first/, /Where to find it/, /A line for whoever brings it/, /Who is bringing it/]) expect(t, `${name} ${w}`).not.toMatch(w);
      if (name === "together") expect(t).not.toMatch(/wedding/i);
    }
  });

  it("names the registry tab for each kind of design, and leaves it out of an open design with no planting day", () => {
    const k = kinds();
    expect(itemTabs(k.wedding.plan)).toEqual({ tabs: ["design", "registry"], names: { design: "Design details", registry: "Wedding registry" } });
    expect(itemTabs(k.together.plan)).toEqual({ tabs: ["design", "registry"], names: { design: "Design details", registry: "Gift registry" } });
    expect(itemTabs(k.called.plan)).toEqual({ tabs: ["design", "registry"], names: { design: "Design details", registry: "Planting day" } });
    expect(itemTabs(k.open.plan)).toEqual({ tabs: ["design"], names: { design: "Design details" } });
    // the one rule for whether a design has gifts at all decides it
    for (const d of Object.values(k)) expect(itemTabs(d.plan).tabs.includes("registry")).toBe(!noGifts(d.plan));
  });

  it("draws the two tabs in the panel itself, and only the details where there is no registry", () => {
    const k = kinds();
    expect(tabNames(panelHtml(k.wedding, anItem(k.wedding)))).toEqual(["Design details", "Wedding registry"]);
    expect(tabNames(panelHtml(k.together, anItem(k.together)))).toEqual(["Design details", "Gift registry"]);
    expect(tabNames(panelHtml(k.called, anItem(k.called)))).toEqual(["Design details", "Planting day"]);
    const open = panelHtml(k.open, anItem(k.open));
    expect(tabNames(open)).toEqual([]);
    expect(open).not.toContain('data-item-panel="registry"');
    expect(open).toContain('data-item-panel="design"');
  });

  it("keeps every gift field in the registry tab and none in the details", () => {
    const k = kinds();
    const GIFT_WORDS = [/As a gift/, /Guests can bring this/, /Talk with us first/, /Talk it over first/, /Open to the circle/, /Where to find it/, /A line for whoever brings it/, /The day, if it has one/, /already being brought/, /For the planting day/];
    for (const [name, d] of Object.entries(k)) {
      for (const item of [anItem(d), ...d.plan.items.filter((i) => LANE5_KIND[i.role] === "gift").slice(0, 1)]) {
        const html = panelHtml(d, item, { taken: 2 });
        const details = panelOf(html, "design");
        expect(details, `${name} ${item.id}`).not.toBeNull();
        for (const w of GIFT_WORDS) expect(text(details!), `${name} ${item.id} ${w}`).not.toMatch(w);
        if (name === "open") continue;
        const registry = panelOf(html, "registry");
        expect(registry, name).not.toBeNull();
        expect(text(registry!), name).toMatch(name === "called" ? /Open to the circle/ : /Guests can bring this/);
        expect(text(registry!), name).toMatch(/A line for whoever brings it/);
        // nothing about the design is in the registry
        for (const w of [/What we call it/, /Its name/, /Which plant/, /Variety/, /Where it stands/, /Duplicate/]) expect(text(registry!), `${name} ${w}`).not.toMatch(w);
      }
    }
  });

  it("says who is bringing it and how many, and links to its own page in the registry", () => {
    const d = demoDocs();
    const item = anItem(d);
    d.circle.claims = [];
    const html = panelHtml(d, { ...item, qty: 3 }, { taken: 2 });
    const reg = text(panelOf(html, "registry")!);
    expect(reg).toMatch(/2 of 3 are already being brought/);
    expect(html).toContain(`href="/w/test/circle/${item.id}"`);
    expect(reg).toContain("See it in the registry");
    const together = demoDocs();
    together.plan.couple = { ...together.plan.couple, together: true };
    expect(text(panelOf(panelHtml(together, anItem(together)), "registry")!)).not.toMatch(/wedding/i);
    const called = landDocs();
    called.plan.plantingDay = true;
    const land = text(panelOf(panelHtml(called, anItem(called)), "registry")!);
    expect(land).toContain("See it in the circle");
    expect(land).not.toMatch(NO_WEDDING);
  });

  it("points to the guild on a tree that could hold one, before its plant is chosen", () => {
    for (const d of [demoDocs(), landDocs()]) {
      const tall: Item = { ...anItem(d), id: "tall1", role: "layer-plant", layer: 1, plantId: undefined, custom: undefined, label: "A tall tree", row: undefined, area: undefined, at: { x: 40, y: 40 } };
      d.plan.items.push(tall);
      const details = text(panelOf(panelHtml(d, tall), "design")!);
      expect(details).toContain(GUILD_POINTER);
      expect(details).toContain("Choose which plant");
      // a herb is never the heart of a guild, so it gets no pointer
      const herb: Item = { ...tall, id: "herb1", layer: 5, label: "An herb" };
      expect(text(panelHtml(d, herb))).not.toContain(GUILD_POINTER);
      // once its plant is chosen, the guild is offered near the top: before the fields about how it comes and where it stands
      const apple: Item = { ...tall, id: "tall2", plantId: "apple" };
      const withPlant = text(panelOf(panelHtml(d, apple), "design")!);
      expect(withPlant).not.toContain(GUILD_POINTER);
      expect(withPlant).toMatch(/Want the apple guild\?/);
      expect(withPlant.indexOf("Want the apple guild?")).toBeLessThan(withPlant.indexOf("Variety"));
    }
  });

  it("offers a wedding and a couple already together the starters a land design gets", () => {
    for (const together of [false, true]) {
      const d = demoDocs();
      d.plan.items = [];
      d.circle.claims = [];
      if (together) d.plan.couple = { ...d.plan.couple, together: true };
      const t = tx(drawFor(h(DesignStage), d));
      // bare land is the card that keeps their land as it is; the other four bring their own
      for (const st of STARTERS) expect(t, st.name).toContain(st.id === "bare" ? "Start with bare land" : st.name);
      expect(t).toContain("Start from the layout in the books");
    }
  });

  it("lays a starter out in a wedding as things guests can bring, the way the books' layout is", () => {
    const d = demoDocs();
    for (const kind of ["wedding", "together", "land"] as const) {
      for (const st of STARTERS) {
        const steps = starterSteps(st, "temperate", { kind, base: d.plan.land });
        const items = steps.flatMap((s) => ("items" in s ? s.items : []));
        if (st.id === "bare") {
          expect(items, `${kind} ${st.id}`).toEqual([]);
          continue;
        }
        const open = items.filter((i) => i.gift.open);
        if (kind === "land") expect(open, `${kind} ${st.id}`).toEqual([]);
        else expect(open.length, `${kind} ${st.id}`).toBeGreaterThan(0);
        if (kind === "together") expect(JSON.stringify(items), st.id).not.toMatch(/wedding/i);
      }
    }
    // a wedding's yard has the wedding's own gifts with no spot on the land (the feast, the music)
    const yard = starterSteps(starterById("yard")!, "temperate", { kind: "wedding", base: d.plan.land }).flatMap((s) => ("items" in s ? s.items : []));
    expect(yard.some((i) => i.role === "feast")).toBe(true);
  });

  it("knows a land still as it began from one someone has drawn or placed", () => {
    const d = demoDocs();
    const fresh = { ...d.plan.land, ...defaultLand(d.plan.id), places: [], image: undefined, fit: undefined };
    expect(landAsBegun(fresh, d.plan.id)).toBe(true);
    expect(landAsBegun({ ...fresh, widthM: fresh.widthM + 3 }, d.plan.id)).toBe(false);
    expect(landAsBegun({ ...fresh, boundary: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }] }, d.plan.id)).toBe(false);
  });
});

describe("lane 5: a starter that stops part way says so, and the young garden is a gift too", () => {
  const ok = async () => ({});
  it("sends the steps in order and stops at the first one refused", async () => {
    const sent: string[] = [];
    const steps = [{ step: "land.set" }, { step: "items.replace", items: [1, 2, 3] }, { step: "item.addMany", items: [4, 5] }] as unknown as Step[];
    const next = await sendSteps(steps, 0, async (s) => (sent.push(s.step), s.step === "item.addMany" ? null : {}));
    expect(next).toBe(2);
    expect(sent).toEqual(["land.set", "items.replace", "item.addMany"]);
    expect(await sendSteps(steps, 2, ok)).toBe(3);
    expect(laidSoFar(steps, 2)).toEqual({ laid: 3, total: 5 });
  });

  it("tells the person how far it got, and never says nothing is lost once something changed", () => {
    const steps = [{ step: "land.set" }, { step: "items.replace", items: new Array(400).fill(0) }, { step: "item.addMany", items: new Array(50).fill(0) }] as unknown as Step[];
    const name = "A full hectare";
    expect(stoppedWords({ name, steps, next: 0 }).says).toBe("A call did not go through. I could not lay out A full hectare just now. Nothing on your design changed.");
    expect(stoppedWords({ name, steps, next: 1 }).says).toBe("A call did not go through. Your land now has the size and shape of A full hectare, but I could not lay out its things yet.");
    const part = stoppedWords({ name, steps, next: 2 });
    expect(part.says).toBe("A call did not go through. I laid out 400 of the 450 things in A full hectare. The other 50 are not on your land yet.");
    for (const n of [1, 2]) expect(stoppedWords({ name, steps, next: n }).says).not.toMatch(/nothing is lost|nothing on your design changed/i);
    // started again over a partial layout and refused before its first item call: the things laid before are still there
    expect(stoppedWords({ name, steps, next: 1 }, 400).says).toBe(
      "A call did not go through. Your land has the size and shape of A full hectare, and the 400 things laid out before are still on it. The things of A full hectare are not laid out yet.",
    );
    expect(stoppedWords({ name, steps, next: 0 }, 400).says).toBe("A call did not go through. Nothing changed: the 400 things laid out before are still on your land.");
    // a call that never answered is said as that, not as refused
    expect(stoppedWords({ name, steps, next: 1, silent: true }).says).toMatch(/^A call did not answer within 45 seconds, so I stopped waiting for it\. It may still go through\. Your land now has/);
  });

  it("stops waiting for a call that never answers, and keeps the run stopped so the person is told", async () => {
    let silent = 0;
    const never = () => new Promise<unknown>(() => {});
    expect(await withTimeLimit(never, 20, () => silent++)({ step: "land.set" } as unknown as Step)).toBeNull();
    expect(silent).toBe(1);
    expect(await withTimeLimit(async () => ({ ok: 1 }), 1000, () => silent++)({ step: "land.set" } as unknown as Step)).toEqual({ ok: 1 });
    expect(silent).toBe(1);
    const steps = [{ step: "land.set" }, { step: "items.replace", items: [1] }] as unknown as Step[];
    let n = 0;
    await runStarter("silentplan", "A small yard", steps, 0, () => (n++ === 0 ? Promise.resolve({}) : never()), 20);
    const d = demoDocs();
    d.plan.id = "silentplan";
    try {
      const t = tx(drawFor(h(DesignStage), d));
      expect(t).toContain("A call did not answer within 45 seconds");
      expect(t).toContain("Finish laying it out");
    } finally {
      letRunGo("silentplan");
    }
  });

  it("takes the books' layout and bare land out of play while a run is held, and says why", async () => {
    const d = demoDocs();
    d.circle.claims = [];
    d.plan.items = [];
    const before = drawFor(h(DesignStage), d);
    expect(before).not.toContain(STARTER_HELD);
    await runStarter(d.plan.id, "A small yard", [{ step: "land.set" }, { step: "items.replace", items: [1] }] as unknown as Step[], 0, async (s) => (s.step === "land.set" ? {} : null));
    try {
      const html = drawFor(h(DesignStage), d);
      for (const name of ["Start from the layout in the books", "Start with bare land"]) {
        const b = html.match(new RegExp(`<button[^>]*>(?:(?!</button>)[\s\S])*${name}(?:(?!</button>)[\s\S])*</button>`))?.[0] ?? "";
        expect(b, name).toMatch(/\sdisabled=""/);
      }
      expect(text(html).split(STARTER_HELD).length - 1).toBe(2);
    } finally {
      letRunGo(d.plan.id);
    }
  });

  it("keeps the starting page, with its notice and the ways on, after a run stops part way, though things are already on the land", async () => {
    const d = demoDocs();
    d.circle.claims = [];
    const steps = starterSteps(starterById("hectare")!, d.plan.land.climate, { kind: "wedding", base: d.plan.land });
    let calls = 0;
    await runStarter(d.plan.id, "A full hectare", [...steps, ...steps.slice(1).map((s) => ({ ...s, step: "item.addMany" }) as Step)], 0, async () => (++calls <= 2 ? {} : null));
    try {
      // the demo design already has things on it: without the run held, it would open on the map
      expect(d.plan.items.length).toBeGreaterThan(0);
      const t = tx(drawFor(h(DesignStage), d));
      expect(t).toContain("Or begin with a starter");
      expect(t).toMatch(/A call did not go through\. I laid out \d+ of the \d+ things in A full hectare\. The other \d+ are not on your land yet\./);
      for (const b of ["Finish laying it out", "Start it again", "Keep what is there"]) expect(t).toContain(b);
      expect(t).not.toMatch(/nothing is lost/i);
    } finally {
      letRunGo(d.plan.id);
    }
    // once the person says, the design opens as it is
    expect(tx(drawFor(h(DesignStage), d))).not.toContain("Or begin with a starter");
  });

  it("lays the young forest garden out as a gift in a wedding, as every plant of the starter is, and closed in an open design", () => {
    const d = demoDocs();
    for (const kind of ["wedding", "together", "land"] as const) {
      const items = starterSteps(starterById("hectare")!, "temperate", { kind, base: d.plan.land }).flatMap((s) => ("items" in s ? s.items : []));
      const young = items.filter((i) => i.style === "young-forest");
      expect(young.length, kind).toBe(1);
      expect(young[0].gift.open, kind).toBe(kind !== "land");
    }
  });

  it("keeps the place a couple found when a starter brings its size, and keeps land tied to the ground as it is", () => {
    const d = demoDocs();
    const found = { ...d.plan.land, ...defaultLand(d.plan.id), places: [], image: undefined, fit: undefined, hemisphere: "S" as const, zone: 9, facts: { zone: 9 } as Land["facts"] };
    expect(landAsBegun(found, d.plan.id)).toBe(true);
    const [set] = starterSteps(starterById("yard")!, found.climate, { kind: "wedding", base: found });
    expect(set.step).toBe("land.set");
    // only the size, the line and the gate go: the hemisphere and the zone of the place found stay
    expect(set).not.toHaveProperty("hemisphere");
    expect(set).not.toHaveProperty("zone");
    expect((set as { climate?: string }).climate).toBe(found.climate);
    // walked or pictured land is the real land: a starter lays only its things on it, and asks first
    const walked = { ...found, fit: { v: 1, lat0: 0, lon0: 0, mx: 1, my: 1, k: 1, theta: 0, sepM: 10, at: "2026-12-01" } } as Land;
    expect(landTied(walked)).toBe(true);
    expect(landAsBegun(walked, d.plan.id)).toBe(false);
    // the ask says the yard, the quarter acre and the hectare lay the same layout on such land: true
    const same = ["yard", "quarter", "hectare"].map((id) => JSON.stringify(starterOnLandSteps(starterById(id)!, walked, "wedding")));
    expect(new Set(same).size).toBe(1);
    const on = starterOnLandSteps(starterById("hectare")!, walked, "wedding");
    expect(on.map((s) => s.step)).toEqual(["items.replace"]);
    expect(on.flatMap((s) => ("items" in s ? s.items : []))).toEqual(starterItems(starterById("hectare")!, walked, "wedding"));
  });

  it("promises a guild only where I know one, and says plainly when I do not", () => {
    expect(GUILD_STEP).toMatch(/^Choose which plant it is\. If I know helpers for it that suit your land, I will offer its guild\.$/);
    expect(noGuildLine("pawpaw")).toBe("I have no guild for pawpaw on your land yet: none of the helpers I know suit it here. You can still ring it with helpers of your own from the plants beside the map.");
  });
});

describe("lane 5: the list says what is open to the circle once a planting day is called", () => {
  it("shows each row's circle status in an open design with a planting day, and none without", () => {
    const docs = landDocs();
    const none = tx(drawFor(h(ListView, { plan: docs.plan, claims: [], selectedId: null, onEdit: () => {} }), docs));
    expect(none).not.toContain("Open to the circle");
    docs.plan.plantingDay = true;
    docs.plan.items[1] = { ...docs.plan.items[1], gift: { open: false } };
    const called = tx(drawFor(h(ListView, { plan: docs.plan, claims: [], selectedId: null, onEdit: () => {} }), docs));
    expect(called).toContain("Open, with a talk first.");
    expect(called).toContain("Not open to the circle.");
    expect(called).not.toMatch(NO_WEDDING);
  });
});
