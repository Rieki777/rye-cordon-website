/*
 * The rules of the land: the starter layout for every climate, hemisphere and
 * size, the quiet notes, the walk and speech order, the stake numbers, the
 * walking directions, the planting window and the eve checklist.
 */

import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { inPoly, landArea, matureCrown, onTheLand, organicBoundary, plantPoints } from "../../shared/wedding/geometry";
import {
  LAYOUT_KEY,
  booksLayout,
  companionsFor,
  defaultGate,
  defaultLand,
  landCenter,
  organicLand,
  reshape,
  eveList,
  forLandDesign,
  itemsFromLayout,
  harvestBySeason,
  landNotes,
  layerCounts,
  layerOf,
  leftToClaim,
  plantCounts,
  plantingWindow,
  plantsFor,
  plantsForLayer,
  rowShares,
  speechLines,
  speechText,
  speechMinutes,
  speechOrder,
  spotNumbers,
  walkOrder,
  walkTo,
  type ClaimLike,
} from "../../shared/wedding/land";
import { PLANTS, plantById } from "../../shared/wedding/plants";
import { polycultureFor } from "../../shared/wedding/polyculture";
import { demoDocs } from "../../shared/wedding/demo";
import { itemIn, type ItemIn } from "../../shared/wedding/steps";
import { LAYERS, gardenStyle, type Climate, Compass, Day, Item, ItemRole, Land, Plan, Point } from "../../shared/wedding/types";

const CLIMATES: Climate[] = ["cold", "temperate", "mediterranean", "subtropical", "tropical", "arid"];
const PLANT_ROLES: ItemRole[] = ["family-tree", "great-tree", "fence-tree", "fence-shrub", "orchard", "berry", "groundcover", "child-tree", "companion"];
const SIZES: [number, number][] = [[10, 15], [30, 40], [70, 70], [100, 100]];
const BANNED = ["delve", "tapestry", "foster", "leverage", "vibrant", "crucial", "groundbreaking", "transformative", "testament to", "beacon", "unleash", "seamless", "robust", "comprehensive", "cutting-edge", "empower", "utilize", "embark", "what if", "bride", "groom", "husband", "wife"];

function landOf(over: Partial<Land> = {}): Land {
  const widthM = over.widthM ?? 100;
  const depthM = over.depthM ?? 100;
  return { mode: "have", widthM, depthM, hemisphere: "N", climate: "temperate", zone: 6, upIs: "N", gate: { x: widthM / 2, y: depthM }, places: [], ...over };
}

function plan(land: Land, layout: ItemIn[]): Plan {
  let n = 0;
  const items = itemsFromLayout(layout, { id: () => `t${String(++n).padStart(3, "0")}`, by: "a", at: "2026-11-02T10:00:00.000Z" });
  return {
    v: 1,
    id: "test",
    createdAt: "2026-11-02T10:00:00.000Z",
    updatedAt: "2026-11-02T10:00:00.000Z",
    couple: { seats: { a: { word: "Goddess", name: "Sarah", joined: true }, b: { word: "God", name: "John", joined: true } } },
    land,
    items,
    notes: [],
    elders: { suggestions: [] },
    settings: { showNames: true, speakers: ["a", "b"], crowning: "each", familyDay: "08-29", holidays: false },
  };
}

const emptyDay = (over: Partial<Day> = {}): Day => ({ v: 1, order: [], phase: "before", at: 0, arrived: [], planted: [], eve: {}, ...over });

const hectare = (over: Partial<Land> = {}) => landOf({ waterRunsTo: "SE", windFrom: "W", slopeFaces: "S", ...over });
const hectarePlan = (over: Partial<Land> = {}) => {
  const land = hectare(over);
  return plan(land, booksLayout(land));
};
const by = (p: Plan, role: ItemRole) => p.items.filter((i) => i.role === role);
const rectOf = (i: { at?: Point; area?: { w: number; h: number } }) => ({ x0: (i.at?.x ?? 0) - (i.area?.w ?? 0) / 2, y0: (i.at?.y ?? 0) - (i.area?.h ?? 0) / 2, x1: (i.at?.x ?? 0) + (i.area?.w ?? 0) / 2, y1: (i.at?.y ?? 0) + (i.area?.h ?? 0) / 2 });
const overlap = (a: ReturnType<typeof rectOf>, b: ReturnType<typeof rectOf>) => a.x0 < b.x1 - 0.01 && b.x0 < a.x1 - 0.01 && a.y0 < b.y1 - 0.01 && b.y0 < a.y1 - 0.01;

/** Everything a layout must get right, whatever the land. Returns the problems found. */
function problems(land: Land, layout: ItemIn[]): string[] {
  const out: string[] = [];
  const W = land.widthM;
  const D = land.depthM;
  const tol = 0.001;
  const on = (p: Point) => p.x >= -tol && p.x <= W + tol && p.y >= -tol && p.y <= D + tol;
  const p = plan(land, layout);
  layout.forEach((it, k) => {
    const tag = `${k} ${it.role} "${it.label}"`;
    const parsed = itemIn.safeParse(it);
    if (!parsed.success) out.push(`${tag}: ${parsed.error.issues[0]?.message}`);
    if (it.at && !on(it.at)) out.push(`${tag}: at is off the land`);
    if (it.row && !on(it.row)) out.push(`${tag}: row end is off the land`);
    if (it.at && it.area && !(on({ x: it.at.x - it.area.w / 2, y: it.at.y - it.area.h / 2 }) && on({ x: it.at.x + it.area.w / 2, y: it.at.y + it.area.h / 2 }))) out.push(`${tag}: area is off the land`);
    if (it.plantId) {
      const pl = plantById(it.plantId);
      if (!pl) out.push(`${tag}: no such plant ${it.plantId}`);
      else if (!pl.climates.includes(land.climate)) out.push(`${tag}: ${it.plantId} does not suit ${land.climate}`);
    }
    if (it.partnerOf) {
      if (!LAYOUT_KEY.test(it.partnerOf)) out.push(`${tag}: partnerOf ${it.partnerOf} is not a layout key`);
      else {
        const mate = layout[Number(it.partnerOf.slice(2))];
        const a = plantById(it.plantId)?.partnerGroup;
        const b = plantById(mate?.plantId)?.partnerGroup;
        if (!a || a !== b) out.push(`${tag}: partner group differs (${a} and ${b})`);
        if (mate?.partnerOf !== `bk${String(k).padStart(3, "0")}`) out.push(`${tag}: partner does not point back`);
      }
    }
    if (it.label.length > 120) out.push(`${tag}: label too long`);
  });
  // nothing overlaps the house
  const house = p.items.find((i) => i.role === "house");
  if (house) {
    const hr = rectOf(house);
    for (const i of p.items) {
      if (i.id === house.id || !i.at) continue;
      if (i.area && overlap(rectOf(i), hr)) out.push(`"${i.label}" overlaps the house`);
      for (const pt of plantPoints(i)) {
        if (pt.x > hr.x0 + 0.01 && pt.x < hr.x1 - 0.01 && pt.y > hr.y0 + 0.01 && pt.y < hr.y1 - 0.01) {
          out.push(`a plant of "${i.label}" stands in the house`);
          break;
        }
      }
    }
  } else out.push("no house");
  for (const role of ["garden", "pond", "mound", "family-tree"] as ItemRole[]) if (!p.items.some((i) => i.role === role)) out.push(`no ${role}`);
  // places do not stand on each other
  const places = p.items.filter((i) => ["house", "garden", "pond", "mound", "bath", "gazebo", "sleep-shelter", "hives", "hens", "goats"].includes(i.role) && i.at && i.area);
  for (let a = 0; a < places.length; a++) {
    for (let b = a + 1; b < places.length; b++) {
      if (overlap(rectOf(places[a]), rectOf(places[b]))) out.push(`${places[a].role} overlaps ${places[b].role}`);
    }
  }
  return out;
}

describe("plantsFor", () => {
  it("is never empty for a plant role in any climate, with or without a zone", () => {
    for (const climate of CLIMATES) {
      for (const role of PLANT_ROLES) {
        expect(plantsFor(role, landOf({ climate, zone: undefined })).length, `${climate} ${role}`).toBeGreaterThan(0);
        for (const zone of [1, 5, 8, 13]) {
          expect(plantsFor(role, landOf({ climate, zone })).length, `${climate} ${role} zone ${zone}`).toBeGreaterThan(0);
        }
      }
    }
  });

  it("returns only plants of the role and the climate, and keeps to the zone when it can", () => {
    for (const climate of CLIMATES) {
      const land = landOf({ climate, zone: undefined });
      for (const p of plantsFor("orchard", land)) {
        expect(p.roles).toContain("orchard");
        expect(p.climates).toContain(climate);
      }
    }
    for (const p of plantsFor("great-tree", landOf({ climate: "cold", zone: 3 }))) {
      expect(p.zones[0]).toBeLessThanOrEqual(3);
      expect(p.zones[1]).toBeGreaterThanOrEqual(3);
    }
  });

  it("falls back to the whole climate when the zone leaves nothing", () => {
    const withZone = plantsFor("great-tree", landOf({ climate: "tropical", zone: 1 }));
    const without = plantsFor("great-tree", landOf({ climate: "tropical", zone: undefined }));
    expect(withZone.map((p) => p.id)).toEqual(without.map((p) => p.id));
  });

  it("puts the books' own plants first in the cold and temperate north", () => {
    const great = plantsFor("great-tree", landOf({ climate: "temperate", zone: undefined })).map((p) => p.id);
    expect(great.slice(0, 6)).toEqual(["siberian-cedar", "oak", "elm", "maple", "linden", "birch"]);
    const fence = plantsFor("fence-shrub", landOf({ climate: "cold", zone: undefined })).map((p) => p.id);
    expect(fence.slice(0, 4)).toEqual(["raspberry", "gooseberry", "currant", "lilac"]);
    expect(plantsFor("groundcover", landOf({ climate: "temperate", zone: undefined }))[0].id).toBe("wild-strawberry");
    expect(plantsFor("orchard", landOf({ climate: "temperate", zone: undefined })).slice(0, 4).map((p) => p.id)).toEqual(["apple", "pear", "sour-cherry", "european-plum"]);
  });

  it("builds a child's tree list from the great trees and the orchard", () => {
    const ids = plantsFor("child-tree", landOf({ climate: "temperate", zone: undefined })).map((p) => p.id);
    expect(ids).toContain("oak");
    expect(ids).toContain("apple");
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("suits the warm countries with their own trees", () => {
    expect(plantsFor("family-tree", landOf({ climate: "mediterranean", zone: undefined }))[0].id).toBe("olive");
    expect(plantsFor("family-tree", landOf({ climate: "tropical", zone: undefined }))[0].id).toBe("mango");
    expect(plantsFor("family-tree", landOf({ climate: "arid", zone: undefined }))[0].id).toBe("mesquite");
  });

  it("returns nothing for a place or a gift", () => {
    expect(plantsFor("pond", landOf())).toEqual([]);
    expect(plantsFor("feast", landOf())).toEqual([]);
  });
});

describe("booksLayout", () => {
  it("is sound for every climate, both hemispheres and four sizes", () => {
    for (const climate of CLIMATES) {
      for (const hemisphere of ["N", "S"] as const) {
        for (const [widthM, depthM] of SIZES) {
          const land = landOf({ climate, hemisphere, widthM, depthM, zone: undefined, waterRunsTo: "SE", windFrom: "W", slopeFaces: hemisphere === "N" ? "S" : "N" });
          const layout = booksLayout(land);
          expect(problems(land, layout), `${climate} ${hemisphere} ${widthM}x${depthM}`).toEqual([]);
        }
      }
    }
  });

  it("is sound on bare land with nothing known, and with every compass turn", () => {
    const upIs: Compass[] = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
    for (const up of upIs) {
      for (const windFrom of [undefined, "W", "NE"] as (Compass | undefined)[]) {
        for (const waterRunsTo of [undefined, "N", "SW"] as (Compass | undefined)[]) {
          for (const hemisphere of ["N", "S"] as const) {
            const land = landOf({ upIs: up, windFrom, waterRunsTo, hemisphere, widthM: 80, depthM: 120 });
            expect(problems(land, booksLayout(land)), `${up} ${windFrom} ${waterRunsTo} ${hemisphere}`).toEqual([]);
          }
        }
      }
    }
  });

  it("keeps a hectare's wedding day to 350 plants or fewer, for every climate", () => {
    for (const climate of CLIMATES) {
      for (const hemisphere of ["N", "S"] as const) {
        const land = hectare({ climate, hemisphere, zone: undefined });
        const p = plan(land, booksLayout(land));
        const counts = plantCounts(p);
        expect(counts.day, `${climate} ${hemisphere}`).toBeLessThanOrEqual(350);
        expect(counts.day, `${climate} ${hemisphere}`).toBeGreaterThan(40);
      }
    }
  });

  it("draws a whole hectare: fence, woods, open quarter, mound and gifts", () => {
    const p = hectarePlan();
    for (const role of ["house", "garden", "pond", "bath", "gazebo", "sleep-shelter", "hives", "hens", "goats", "mound", "family-tree", "fence-tree", "fence-shrub", "great-tree", "berry", "groundcover", "orchard", "work", "feast", "music", "craft"] as ItemRole[]) {
      expect(by(p, role).length, role).toBeGreaterThan(0);
    }
    expect(by(p, "pond")[0].area).toEqual({ w: 16, h: 16 });
    expect(by(p, "mound")[0].at).toEqual({ x: 50, y: 50 });
    expect(by(p, "work").map((i) => i.label)).toEqual(expect.arrayContaining(["cut the fence trench", "dig the pond"]));
    expect(by(p, "craft").map((i) => i.label)).toEqual(expect.arrayContaining(["the sweet-smelling grasses for the crown", "the embroidered shirt or dress"]));
    // an ordinary orchard: two apples, two pears, a cherry and a plum pair
    const orchard = by(p, "orchard").map((i) => i.plantId);
    expect(orchard.filter((x) => x === "apple")).toHaveLength(2);
    expect(orchard.filter((x) => x === "pear")).toHaveLength(2);
    expect(orchard).toContain("sour-cherry");
    expect(orchard).toContain("european-plum");
  });

  it("puts the open quarter toward the sun, the pond toward the water, the family tree on the pole side", () => {
    const north = hectarePlan({ slopeFaces: undefined, windFrom: undefined, waterRunsTo: "E" });
    for (const role of ["house", "garden", "pond"] as ItemRole[]) expect(by(north, role)[0].at!.y, role).toBeGreaterThan(50);
    expect(by(north, "pond")[0].at!.x).toBeGreaterThan(50);
    expect(by(north, "family-tree")[0].at!.y).toBeLessThan(by(north, "mound")[0].at!.y);
    expect(by(north, "garden")[0].at!.y).toBeGreaterThan(by(north, "house")[0].at!.y);

    const south = hectarePlan({ hemisphere: "S", slopeFaces: undefined, windFrom: undefined, waterRunsTo: undefined });
    for (const role of ["house", "garden", "pond"] as ItemRole[]) expect(by(south, role)[0].at!.y, role).toBeLessThan(50);
    expect(by(south, "family-tree")[0].at!.y).toBeGreaterThan(by(south, "mound")[0].at!.y);

    // the map's top is east, so south is to the right
    const turned = hectarePlan({ upIs: "E", slopeFaces: undefined, windFrom: undefined, waterRunsTo: undefined });
    for (const role of ["house", "garden"] as ItemRole[]) expect(by(turned, role)[0].at!.x, role).toBeGreaterThan(50);
  });

  it("puts the forest on the windward side and a windbreak of evergreens and nitrogen fixers there", () => {
    const p = hectarePlan({ windFrom: "W" });
    expect(by(p, "house")[0].at!.x).toBeGreaterThan(50);
    const west = by(p, "fence-tree").filter((i) => i.at!.x < 5 && i.row!.x < 5);
    expect(west.length).toBeGreaterThan(0);
    for (const i of west) {
      const pl = plantById(i.plantId)!;
      expect(pl.evergreen || ["alder", "italian-alder", "sea-buckthorn", "goumi", "wax-myrtle", "pigeon-pea", "gliricidia", "mesquite"].includes(pl.id), pl.id).toBe(true);
    }
  });

  it("sets the living fence 2 m inside the edge, with two or three species a side and a gap at the gate", () => {
    const land = hectare();
    const p = plan(land, booksLayout(land));
    const rows = by(p, "fence-tree");
    for (const r of rows) {
      const ends = [r.at!, r.row ?? r.at!];
      for (const e of ends) expect(Math.min(e.x, 100 - e.x, e.y, 100 - e.y)).toBeCloseTo(2, 0);
    }
    const sideOf = (r: Item) => (r.at!.y < 5 && (r.row?.y ?? r.at!.y) < 5 ? "top" : r.at!.x > 95 && (r.row?.x ?? r.at!.x) > 95 ? "right" : r.at!.y > 95 && (r.row?.y ?? r.at!.y) > 95 ? "bottom" : "left");
    for (const side of ["top", "right", "bottom", "left"]) {
      const n = rows.filter((r) => sideOf(r) === side).length;
      expect(n, side).toBeGreaterThanOrEqual(2);
      expect(n, side).toBeLessThanOrEqual(3);
    }
    const gate = defaultGate(land);
    expect(gate).toEqual({ x: 50, y: 100 });
    for (const i of p.items.filter((x) => x.role === "fence-tree" || x.role === "fence-shrub")) {
      for (const pt of plantPoints(i)) expect(Math.hypot(pt.x - gate.x, pt.y - gate.y), i.label).toBeGreaterThan(1.9);
    }
  });

  it("keeps fence trees about 1.5 m apart and puts the shrubs between them, later", () => {
    const p = hectarePlan();
    const tree = by(p, "fence-tree").find((i) => i.plantId === "birch" || i.plantId === "rowan" || i.plantId === "hawthorn")!;
    expect(tree.when).toBe("day");
    const pts = plantPoints(tree);
    expect(Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)).toBeCloseTo(1.5, 1);
    for (const s of by(p, "fence-shrub")) {
      expect(s.when).toBe("later");
      expect(s.round).toBeDefined();
    }
    for (const g of by(p, "groundcover")) expect(g.when).toBe("later");
    for (const role of ["family-tree", "orchard", "great-tree"] as ItemRole[]) for (const i of by(p, role)) expect(i.when, i.label).toBe("day");
  });

  it("honors a gate the land already has, and picks the middle of the sunny side if it does not", () => {
    const west = hectarePlan({ gate: { x: 0, y: 30 } });
    const wp = plantPoints;
    for (const i of west.items.filter((x) => x.role === "fence-tree" || x.role === "fence-shrub")) {
      for (const pt of wp(i)) expect(Math.hypot(pt.x - 2, pt.y - 30), i.label).toBeGreaterThan(1.9);
    }
    // a corner is not a gate: the default is used
    const corner = hectarePlan({ gate: { x: 0, y: 0 } });
    expect(plantPoints(by(corner, "fence-tree")[0]).length).toBeGreaterThan(0);
    expect(defaultGate(hectare())).toEqual({ x: 50, y: 100 });
    expect(defaultGate(hectare({ hemisphere: "S" }))).toEqual({ x: 50, y: 0 });
  });

  it("gives every item a good phrase and the right gift settings", () => {
    const p = hectarePlan();
    for (const i of p.items) {
      expect(i.label.length).toBeGreaterThan(3);
      // the family grove (lane GROVE) is a named place nobody brings, like the house
      if (["house", "garden", "mound"].includes(i.role) || (i.role === "zone" && i.grove)) expect(i.gift.open, i.role).toBe(false);
      else expect(i.gift.open, i.label).toBe(true);
      if (["hens", "goats", "hives"].includes(i.role)) expect(i.gift.talkFirst, i.role).toBe(true);
    }
    const labels = p.items.map((i) => i.label);
    expect(new Set(labels).size, "labels are all different").toBe(labels.length);
    expect(labels).toContain("the family cedar");
    expect(labels.some((l) => /^the [a-z ]+ along the \w+ fence(, (\w+ end|middle))?$/.test(l))).toBe(true);
    expect(labels.some((l) => /^the pear by the pond$/.test(l))).toBe(true);
  });

  it("scales small land: a hedge, a guild of three trees, a wildlife pond", () => {
    const small = landOf({ widthM: 30, depthM: 40 });
    const sp = plan(small, booksLayout(small));
    expect(by(sp, "fence-tree")).toHaveLength(0);
    expect(by(sp, "fence-shrub").length).toBeGreaterThan(0);
    for (const h of by(sp, "fence-shrub")) {
      const pts = plantPoints(h);
      if (pts.length > 1) expect(Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)).toBeCloseTo(1, 1);
    }
    expect(sp.items.filter((i) => i.label.endsWith("of the three trees"))).toHaveLength(3);
    const pond = by(sp, "pond")[0];
    expect(pond.area!.w).toBeGreaterThanOrEqual(2);
    expect(pond.area!.w).toBeLessThanOrEqual(3);
    expect(by(sp, "hens").length).toBeGreaterThan(0);

    const tiny = landOf({ widthM: 10, depthM: 15 });
    const tp = plan(tiny, booksLayout(tiny));
    for (const role of ["goats", "hens", "bath"] as ItemRole[]) expect(by(tp, role), role).toHaveLength(0);
    expect(by(tp, "pond")[0].area!.w).toBeLessThanOrEqual(3);
    // a 10 by 15 m yard still gets a hedge 1 m inside the edge
    const edge = by(tp, "fence-shrub").find((i) => i.label.includes("hedge"))!.at!;
    expect(Math.min(edge.x, 10 - edge.x, edge.y, 15 - edge.y)).toBeCloseTo(1, 1);
    // and no trench for a hedge
    expect(by(tp, "work").map((i) => i.label)).toEqual(["dig the pond"]);
  });

  it("keeps the old day count honest when the land is a quarter hectare", () => {
    const land = landOf({ widthM: 70, depthM: 70 });
    const p = plan(land, booksLayout(land));
    expect(by(p, "pond")[0].area!.w).toBeCloseTo(11, 0);
    expect(plantCounts(p).day).toBeLessThan(250);
  });

  it("is the same every time", () => {
    const land = hectare();
    expect(booksLayout(land)).toEqual(booksLayout(land));
  });

  it("uses no dashes, banned words or exclamation marks in what it writes", () => {
    for (const climate of CLIMATES) {
      const land = hectare({ climate });
      const text = booksLayout(land).map((i) => [i.label, i.gift.note ?? "", i.round ?? ""].join(" ")).join("\n").toLowerCase();
      expect(text).not.toMatch(/[–—]/);
      expect(text).not.toContain("!");
      for (const w of BANNED) expect(text, w).not.toContain(w);
    }
  });

  it("resolves partner keys into real ids", () => {
    const land = hectare();
    const layout = booksLayout(land);
    let n = 0;
    const items = itemsFromLayout(layout, { id: () => `x${String(++n).padStart(3, "0")}`, by: "b", at: "2026-11-02T10:00:00.000Z" });
    const paired = items.filter((i) => i.partnerOf);
    expect(paired.length).toBeGreaterThanOrEqual(6);
    for (const i of paired) {
      const mate = items.find((o) => o.id === i.partnerOf);
      expect(mate, i.label).toBeDefined();
      expect(mate!.partnerOf).toBe(i.id);
      expect(i.touchedBy).toBe("b");
    }
  });
});

describe("small land and the forest", () => {
  const crownArea = (p: Plan) =>
    p.items
      .filter((i) => i.plantId && i.qty === 1 && !i.row && !i.area)
      .reduce((n, i) => n + Math.PI * (matureCrown(i) / 2) ** 2, 0);

  it("never plants a crown wider than a third of the shorter side, or crowns over half the land", () => {
    for (const climate of CLIMATES) {
      for (const [widthM, depthM] of [[10, 15], [30, 40]] as [number, number][]) {
        const land = landOf({ climate, widthM, depthM, zone: undefined });
        const p = plan(land, booksLayout(land));
        for (const i of p.items) {
          if (i.plantId) expect(matureCrown(i), `${climate} ${widthM}x${depthM} ${i.label}`).toBeLessThanOrEqual(Math.min(widthM, depthM) / 3 + 1e-9);
        }
        expect(crownArea(p), `${climate} ${widthM}x${depthM}`).toBeLessThanOrEqual((widthM * depthM) / 2);
        expect(by(p, "family-tree"), `${climate} family tree`).toHaveLength(1);
      }
    }
  });

  it("gives a backyard small trees, berries, a hedge and groundcover", () => {
    const land = landOf({ widthM: 10, depthM: 15 });
    const p = plan(land, booksLayout(land));
    expect(by(p, "family-tree")[0].plantId).toBe("serviceberry");
    expect(by(p, "berry").length).toBeGreaterThan(0);
    expect(by(p, "fence-shrub").length).toBeGreaterThan(0);
    expect(by(p, "groundcover").length).toBeGreaterThan(0);
    expect(p.items.some((i) => i.plantId && ["siberian-cedar", "birch", "linden", "oak"].includes(i.plantId))).toBe(false);
  });

  it("keeps a yard under 600 square meters modest: a small basin, no gazebo or sleeping place under 300, a mound off the middle", () => {
    const yard = landOf({ widthM: 10, depthM: 15 });
    const p = plan(yard, booksLayout(yard));
    const pond = by(p, "pond")[0];
    expect(pond.area!.w).toBeGreaterThanOrEqual(1.5);
    expect(pond.area!.w).toBeLessThanOrEqual(2.5);
    for (const role of ["gazebo", "sleep-shelter", "bath", "hens", "goats"] as ItemRole[]) expect(by(p, role), role).toHaveLength(0);
    const m = by(p, "mound")[0];
    expect(Math.abs(m.at!.x - 5) > m.area!.w / 2 || Math.abs(m.at!.y - 7.5) > m.area!.h / 2).toBe(true);
    const mid = landOf({ widthM: 20, depthM: 25 });
    const mp = plan(mid, booksLayout(mid));
    expect(by(mp, "gazebo").length).toBe(1);
    expect(by(mp, "bath")).toHaveLength(0);
  });

  it("plants a hectare as a young forest: 45 to 60 great trees, cedars where they grow, a day near 300", () => {
    for (const climate of CLIMATES) {
      const land = hectare({ climate, zone: undefined });
      const p = plan(land, booksLayout(land));
      const great = by(p, "great-tree").reduce((n, i) => n + i.qty, 0);
      expect(great, climate).toBeGreaterThanOrEqual(40);
      expect(great, climate).toBeLessThanOrEqual(60);
      expect(plantCounts(p).day, climate).toBeLessThanOrEqual(320);
      for (const g of by(p, "great-tree")) {
        const area = g.area!.w * g.area!.h;
        expect(g.qty * 90, `${climate} ${g.label}`).toBeLessThanOrEqual(area * 1.6 + 200);
      }
    }
    for (const climate of ["cold", "temperate"] as Climate[]) {
      const p = plan(hectare({ climate }), booksLayout(hectare({ climate })));
      expect(by(p, "great-tree").some((i) => i.plantId === "siberian-cedar" && i.qty > 1), climate).toBe(true);
    }
    const tp = hectarePlan();
    expect(plantCounts(tp).day).toBeGreaterThan(260);
    expect(plantCounts(tp).day).toBeLessThanOrEqual(320);
    // the quarter hectare scales the same way
    const q = plan(landOf({ widthM: 70, depthM: 70 }), booksLayout(landOf({ widthM: 70, depthM: 70 })));
    expect(by(q, "great-tree").reduce((n, i) => n + i.qty, 0)).toBeGreaterThanOrEqual(18);
  });

  it("splits a grove across the day and the first autumn when the day would pass 320", () => {
    const land = hectare({ climate: "tropical", zone: undefined });
    const p = plan(land, booksLayout(land));
    expect(plantCounts(p).day).toBeLessThanOrEqual(320);
    const part = p.items.filter((i) => i.role === "great-tree" && i.when === "later");
    for (const i of part) expect(i.round).toBe("First autumn");
  });

  it("keeps every fence shrub a real shrub, at least a meter tall, and lavender out of the fence", () => {
    expect(plantById("lavender")!.roles).not.toContain("fence-shrub");
    for (const climate of CLIMATES) {
      for (const i of booksLayout(hectare({ climate, zone: undefined }))) {
        if (i.role === "fence-shrub") expect(plantById(i.plantId)!.heightM, `${climate} ${i.label}`).toBeGreaterThanOrEqual(1);
      }
    }
    const west = hectarePlan({ windFrom: "W" });
    const sorts = by(west, "fence-shrub").map((i) => i.plantId);
    expect(sorts).not.toContain("lavender");
  });
});

describe("plantsFor with a crown limit", () => {
  it("keeps to plants that are small enough, and is never empty", () => {
    for (const climate of CLIMATES) {
      for (const role of PLANT_ROLES) {
        const land = landOf({ climate, zone: undefined });
        expect(plantsFor(role, land, { maxCrownM: 3 }).length, `${climate} ${role}`).toBeGreaterThan(0);
      }
      const small = plantsFor("orchard", landOf({ climate, zone: undefined }), { maxCrownM: 6 });
      const fits = small.filter((p) => p.crownM <= 6);
      if (fits.length) expect(fits.length).toBe(small.length);
    }
    expect(plantsFor("great-tree", landOf({ climate: "temperate", zone: undefined }), { maxCrownM: 12 }).every((p) => p.crownM <= 12)).toBe(true);
  });
});

describe("companionsFor", () => {
  it("gives three or four small gifts for an orchard tree, ending in a tree guard", () => {
    const p = hectarePlan();
    const pear = by(p, "orchard").find((i) => i.plantId === "pear")!;
    const gifts = companionsFor(pear, p.land);
    expect(gifts.length).toBeGreaterThanOrEqual(3);
    expect(gifts.length).toBeLessThanOrEqual(4);
    expect(gifts[gifts.length - 1].role).toBe("material");
    expect(gifts[gifts.length - 1].label).toBe(`a tree guard and a bag of wood chips for ${pear.label}`);
    expect(gifts.find((g) => g.plantId === "comfrey")!.label).toBe(`three comfrey plants for ${pear.label}`);
    for (const g of gifts) {
      expect(itemIn.safeParse(g).success, g.label).toBe(true);
      expect(g.companionOf).toBeUndefined();
      expect(g.gift.open).toBe(true);
      if (g.plantId) expect(plantById(g.plantId)!.climates).toContain("temperate");
    }
  });

  it("suits the climate and works for the family tree and a child's tree", () => {
    for (const climate of CLIMATES) {
      const land = hectare({ climate, zone: undefined });
      const p = plan(land, booksLayout(land));
      for (const role of ["family-tree", "orchard"] as ItemRole[]) {
        const tree = by(p, role)[0];
        const gifts = companionsFor(tree, land);
        expect(gifts.length, `${climate} ${role}`).toBeGreaterThanOrEqual(3);
        for (const g of gifts) if (g.plantId) expect(plantById(g.plantId)!.climates, `${climate} ${g.label}`).toContain(climate);
      }
    }
    const land = hectare();
    const child = { ...by(hectarePlan(), "family-tree")[0], role: "child-tree" as ItemRole, label: "the linden for Wren" };
    expect(companionsFor(child, land).length).toBeGreaterThanOrEqual(3);
  });

  it("gives nothing for a place, a fence row or a gift", () => {
    const p = hectarePlan();
    expect(companionsFor(by(p, "pond")[0], p.land)).toEqual([]);
    expect(companionsFor(by(p, "fence-tree")[0], p.land)).toEqual([]);
  });

  it("keeps labels within the limit even for a long tree label", () => {
    const p = hectarePlan();
    const tree = { ...by(p, "orchard")[0], label: "the very long and winding name of this one particular tree that stands at the far end of the south meadow by the pond" };
    for (const g of companionsFor(tree, p.land)) expect(g.label.length).toBeLessThanOrEqual(120);
  });
});

describe("plantCounts", () => {
  it("counts plants on the day and later, and the fence plants set for the day", () => {
    const p = hectarePlan();
    const c = plantCounts(p);
    const sum = (f: (i: Item) => boolean) => p.items.filter(f).reduce((n, i) => n + i.qty, 0);
    expect(c.day).toBe(sum((i) => i.when === "day" && ["family-tree", "great-tree", "fence-tree", "fence-shrub", "orchard", "berry", "groundcover", "child-tree", "companion"].includes(i.role)));
    expect(c.later).toBeGreaterThan(c.day);
    expect(c.fence).toBe(sum((i) => i.when === "day" && (i.role === "fence-tree" || i.role === "fence-shrub")));
    expect(c.fence).toBeLessThanOrEqual(c.day);
  });

  it("does not count places or gifts", () => {
    const p = hectarePlan();
    expect(plantCounts({ ...p, items: p.items.filter((i) => ["pond", "house", "feast", "work"].includes(i.role)) })).toEqual({ day: 0, later: 0, fence: 0 });
  });
});

describe("landNotes", () => {
  const ids = (n: ReturnType<typeof landNotes>) => n.map((x) => x.id);
  const without = (p: Plan, f: (i: Item) => boolean): Plan => ({ ...p, items: p.items.filter((i) => !f(i)) });

  it("is quiet and warm on the starter layout, with at most eight notes", () => {
    const notes = landNotes(hectarePlan());
    expect(notes.length).toBeLessThanOrEqual(8);
    expect(new Set(ids(notes)).size).toBe(notes.length);
    expect(ids(notes)).toContain("partner-ok:" + by(hectarePlan(), "orchard")[0].id);
    expect(ids(notes)).toContain("garden-near");
    expect(ids(notes)).toContain("child");
    expect(ids(notes).filter((i) => i.startsWith("partner:"))).toEqual([]);
    expect(ids(notes)).not.toContain("bees");
    expect(ids(notes)).not.toContain("wind");
    for (const n of notes) {
      expect(n.text).not.toMatch(/[–—]/);
      expect(n.text).not.toContain("!");
      for (const w of BANNED) expect(n.text.toLowerCase(), w).not.toContain(w);
    }
  });

  it("asks for a partner when a tree has none within 30 m, and says when it does", () => {
    const p = hectarePlan();
    const apples = by(p, "orchard").filter((i) => i.plantId === "apple");
    const lone = without(p, (i) => i.id === apples[1].id);
    const notes = landNotes(lone);
    const care = notes.find((n) => n.id === `partner:${apples[0].id}`);
    expect(care?.tone).toBe("care");
    expect(care?.itemId).toBe(apples[0].id);
    expect(care?.text).toContain("30 m");
    // move the partner far away
    const far = { ...p, items: p.items.map((i) => (i.id === apples[1].id ? { ...i, at: { x: 10, y: 10 } } : i)) };
    expect(ids(landNotes(far))).toContain(`partner:${apples[0].id}`);
  });

  it("asks about the pond, and warns when it is not toward the water", () => {
    const p = hectarePlan();
    expect(ids(landNotes(without(p, (i) => i.role === "pond")))).toContain("pond-none");
    expect(landNotes(without(p, (i) => i.role === "pond")).find((n) => n.id === "pond-none")?.tone).toBe("ask");
    const wrong = { ...p, land: { ...p.land, waterRunsTo: "NW" as Compass } };
    const n = landNotes(wrong).find((x) => x.id === "pond-high");
    expect(n?.tone).toBe("care");
    expect(n?.text).toContain("northwest");
    expect(ids(landNotes(p))).not.toContain("pond-high");
  });

  it("watches the garden: far from the house, behind woods, and near", () => {
    const p = hectarePlan();
    const garden = by(p, "garden")[0];
    const moved = { ...p, items: p.items.map((i) => (i.id === garden.id ? { ...i, at: { x: 20, y: 20 } } : i)) };
    const far = landNotes(moved).find((n) => n.id === "garden-far");
    expect(far?.tone).toBe("care");
    expect(ids(landNotes(moved))).not.toContain("garden-near");
    expect(landNotes(p).find((n) => n.id === "garden-near")?.tone).toBe("good");
  });

  it("warns when a tall tree will shade the garden from the sunny side", () => {
    const p = hectarePlan();
    const garden = by(p, "garden")[0];
    const oak: Item = { ...by(p, "orchard")[0], id: "shady", role: "great-tree", plantId: "oak", label: "the oak below the garden", at: { x: garden.at!.x, y: garden.at!.y + garden.area!.h / 2 + 8 }, area: undefined, row: undefined, qty: 1 };
    const note = landNotes({ ...p, items: [...p.items, oak] }).find((n) => n.id === "shade:shady");
    expect(note?.tone).toBe("care");
    expect(note?.text).toContain("shade");
    // the same oak on the shady side of the garden is fine
    const north: Item = { ...oak, id: "calm", at: { x: garden.at!.x, y: garden.at!.y - garden.area!.h / 2 - 8 } };
    expect(ids(landNotes({ ...p, items: [...p.items, north] }))).not.toContain("shade:calm");
  });

  it("asks where the bees live, which tree is each child's, and about the wind, the family tree and the mound", () => {
    const p = hectarePlan();
    const notes = landNotes(without(p, (i) => i.role === "hives" || i.role === "fence-tree" || i.role === "great-tree" || i.role === "family-tree" || i.role === "mound"));
    expect(ids(notes)).toEqual(expect.arrayContaining(["bees", "wind", "family", "mound", "child"]));
    expect(notes.find((n) => n.id === "bees")?.text).toContain("Where will the bees live?");
    expect(notes.find((n) => n.id === "child")?.text).toContain("Which tree will each child call their own?");
    for (const id of ["bees", "wind", "family", "mound", "child"]) expect(notes.find((n) => n.id === id)?.tone).toBe("ask");
    // no child question for a couple who said no children
    expect(ids(landNotes({ ...p, couple: { ...p.couple, children: false } }))).not.toContain("child");
  });

  it("warns when two crowns will overlap by more than half", () => {
    const p = hectarePlan();
    const a: Item = { ...by(p, "orchard")[0], id: "oakA", role: "great-tree", plantId: "oak", label: "the first oak", at: { x: 20, y: 20 }, qty: 1, area: undefined, row: undefined, partnerOf: undefined };
    const b: Item = { ...a, id: "oakB", label: "the second oak", at: { x: 24, y: 20 } };
    const notes = landNotes({ ...p, items: [...p.items, a, b] });
    expect(notes.find((n) => n.id === "overlap:oakA")?.tone).toBe("care");
    const spaced = landNotes({ ...p, items: [...p.items, a, { ...b, at: { x: 40, y: 20 } }] });
    expect(ids(spaced)).not.toContain("overlap:oakA");
  });

  it("warns, with the count, when the wedding day is over about 350 plants", () => {
    const p = hectarePlan();
    const big: Item = { ...by(p, "fence-tree")[0], id: "big", qty: 400 };
    const note = landNotes({ ...p, items: [...p.items, big] }).find((n) => n.id === "count");
    expect(note?.tone).toBe("care");
    expect(note?.text).toMatch(/\d{3} plants/);
    expect(note?.text).toContain("later season");
    expect(ids(landNotes(p))).not.toContain("count");
  });

  it("orders care before good and caps the list", () => {
    const p = hectarePlan();
    const messy = without(p, (i) => i.role === "hives" || i.role === "pond" || i.role === "family-tree" || i.role === "mound");
    const notes = landNotes(messy);
    expect(notes.length).toBeLessThanOrEqual(8);
    const firstGood = notes.findIndex((n) => n.tone === "good");
    if (firstGood >= 0) expect(notes.slice(0, firstGood).every((n) => n.tone !== "good")).toBe(true);
  });
});

describe("walkOrder, speechOrder and spotNumbers", () => {
  const p = hectarePlan();
  const order = walkOrder(p);

  it("lists only wedding day items with a place, each once", () => {
    // the family grove (lane GROVE) is a named area, never a spot to plant on the day
    const expected = p.items.filter((i) => i.when === "day" && i.at && !(i.role === "zone" && i.grove)).map((i) => i.id);
    expect([...order].sort()).toEqual([...expected].sort());
    expect(new Set(order).size).toBe(order.length);
    expect(order).not.toContain(by(p, "feast")[0].id);
    expect(order).not.toContain(by(p, "fence-shrub")[0].id);
  });

  it("starts with the fence rows clockwise from the gate, and ends with the family tree and the mound", () => {
    const byId = new Map(p.items.map((i) => [i.id, i]));
    const first = byId.get(order[0])!;
    expect(first.row).toBeDefined();
    // the gate is at the bottom middle, so the first row begins just to the west of it
    expect(first.at!.y).toBeGreaterThan(90);
    expect(first.at!.x).toBeLessThan(50);
    const rows = order.map((id) => byId.get(id)!).filter((i) => i.row);
    const firstNonRow = order.findIndex((id) => !byId.get(id)!.row);
    expect(order.slice(0, firstNonRow).every((id) => byId.get(id)!.row)).toBe(true);
    expect(rows.length).toBe(firstNonRow);
    expect(byId.get(order[order.length - 1])!.role).toBe("mound");
    expect(byId.get(order[order.length - 2])!.role).toBe("family-tree");
  });

  it("spirals in from the outer band after the fence", () => {
    const byId = new Map(p.items.map((i) => [i.id, i]));
    const rest = order.map((id) => byId.get(id)!).filter((i) => !i.row && i.role !== "family-tree" && i.role !== "mound");
    const depth = (i: Item) => Math.min(i.at!.x, 100 - i.at!.x, i.at!.y, 100 - i.at!.y);
    const bands = rest.map((i) => Math.floor(depth(i) / 12.5));
    for (let k = 1; k < bands.length; k++) expect(bands[k]).toBeGreaterThanOrEqual(bands[k - 1]);
  });

  it("follows the couple's own order when it is valid, then adds what it misses", () => {
    expect(speechOrder(p, emptyDay())).toEqual(order);
    const own = [order[5], "nonsense", order[2], order[5], by(p, "feast")[0].id];
    const got = speechOrder(p, emptyDay({ order: own }));
    expect(got.slice(0, 2)).toEqual([order[5], order[2]]);
    expect(got.length).toBe(order.length);
    expect(new Set(got).size).toBe(got.length);
    expect(got.slice(2)).toEqual(order.filter((id) => id !== order[5] && id !== order[2]));
  });

  it("numbers 1 to n in speech order, or keeps frozen numbers and adds new ones after", () => {
    const plain = spotNumbers(p, emptyDay());
    expect(order.map((id) => plain[id])).toEqual(order.map((_, k) => k + 1));
    const frozen = spotNumbers(p, emptyDay({ spots: { [order[0]]: 7, [order[1]]: 3 } }));
    expect(frozen[order[0]]).toBe(7);
    expect(frozen[order[1]]).toBe(3);
    expect(frozen[order[2]]).toBe(8);
    expect(frozen[order[3]]).toBe(9);
    expect(new Set(Object.values(frozen)).size).toBe(order.length);
    // an item that left the plan loses its number
    const gone = spotNumbers(p, emptyDay({ spots: { zzzz: 4, [order[0]]: 1 } }));
    expect(gone.zzzz).toBeUndefined();
  });

  it("is quick and total on a land with no items", () => {
    const empty = { ...p, items: [] };
    expect(walkOrder(empty)).toEqual([]);
    expect(speechLines(empty, emptyDay(), [])).toEqual([]);
    expect(spotNumbers(empty, emptyDay())).toEqual({});
  });
});

describe("speechLines, speechMinutes, leftToClaim and rowShares", () => {
  const p = hectarePlan();
  const pear = by(p, "orchard").find((i) => i.plantId === "pear")!;
  const pond = by(p, "pond")[0];
  const claim = (id: string, itemId: string, qty: number, name: string | undefined, over: Partial<ClaimLike> = {}): ClaimLike => ({ id, itemId, qty, name, createdAt: `2026-11-0${id.length}T10:00:00.000Z`, ...over });

  it("writes one line per speech item, plants and places in their own words", () => {
    const lines = speechLines(p, emptyDay(), []);
    expect(lines.length).toBe(walkOrder(p).length);
    const pl = lines.find((l) => l.itemId === pear.id)!;
    expect(pl.text).toBe(`Here will grow ${pear.label}.`);
    expect(lines.find((l) => l.itemId === pond.id)!.text).toBe(`Here will be ${pond.label}.`);
    // every path says it the same way: no "Here, the house." left anywhere
    expect(lines.every((l) => !l.text.startsWith("Here, "))).toBe(true);
    expect(speechText({ role: "house", label: "the house" })).toBe("Here will stand the house.");
    expect(speechText({ role: "pond", label: "the pond" })).toBe("Here will be the pond.");
    expect(speechText({ role: "orchard", label: "the pear" })).toBe("Here will grow the pear.");
    expect(lines.map((l) => l.spot)).toEqual(lines.map((_, k) => k + 1));
  });

  it("names the people bringing each, live claims only, in claim order", () => {
    const claims: ClaimLike[] = [
      claim("c1", pear.id, 1, "Rosa", { createdAt: "2026-11-02T09:00:00.000Z" }),
      claim("c2", pear.id, 1, "Anders", { createdAt: "2026-11-01T09:00:00.000Z" }),
      claim("c3", pear.id, 1, "Fiona", { pending: true }),
      claim("c4", pear.id, 1, "Tomas", { releasedAt: "2026-11-03T09:00:00.000Z" }),
      claim("c5", pear.id, 1, undefined),
    ];
    const line = speechLines(p, emptyDay(), claims).find((l) => l.itemId === pear.id)!;
    expect(line.bringers).toEqual(["Anders", "Rosa"]);
    expect(line.claimIds).toEqual(["c2", "c1", "c5"]);
  });

  it("reckons the speech at 12 seconds a line and 10 seconds a bringer, in whole minutes, at least one", () => {
    const line = (n: number) => ({ itemId: "x", spot: 1, text: "t", bringers: Array.from({ length: n }, () => "a"), claimIds: [] });
    expect(speechMinutes([])).toBe(1);
    expect(speechMinutes([line(0)])).toBe(1);
    expect(speechMinutes(Array.from({ length: 5 }, () => line(0)))).toBe(1);
    expect(speechMinutes(Array.from({ length: 6 }, () => line(0)))).toBe(2);
    expect(speechMinutes([line(0), line(0), line(0), line(1)])).toBe(1);
    expect(speechMinutes([line(0), line(0), line(0), line(2)])).toBe(2);
    expect(speechMinutes(Array.from({ length: 10 }, () => line(1)))).toBe(4);
  });

  it("counts what is left to claim, holding pending claims and freeing released ones", () => {
    const row = by(p, "fence-tree")[0];
    expect(leftToClaim(row, [])).toBe(row.qty);
    const claims = [claim("a", row.id, 5, "A"), claim("b", row.id, 4, "B", { pending: true }), claim("c", row.id, 3, "C", { releasedAt: "2026-11-03T00:00:00.000Z" }), claim("d", "other", 9, "D")];
    expect(leftToClaim(row, claims)).toBe(row.qty - 9);
    expect(leftToClaim(row, [claim("z", row.id, row.qty + 20, "Z")])).toBe(0);
  });

  it("gives each bringer a stretch of the row, counted from 1 in claim order", () => {
    const row = by(p, "fence-tree")[0];
    const claims = [
      claim("a", row.id, 12, "A", { createdAt: "2026-11-01T00:00:00.000Z" }),
      claim("b", row.id, 6, "B", { createdAt: "2026-11-02T00:00:00.000Z" }),
      claim("p", row.id, 3, "P", { createdAt: "2026-11-02T01:00:00.000Z", pending: true }),
      claim("r", row.id, 3, "R", { createdAt: "2026-11-02T02:00:00.000Z", releasedAt: "2026-11-04T00:00:00.000Z" }),
      claim("c", row.id, 9, "C", { createdAt: "2026-11-03T00:00:00.000Z" }),
    ];
    expect(rowShares(row, claims)).toEqual([
      { claimId: "a", from: 1, to: 12 },
      { claimId: "b", from: 13, to: 18 },
      { claimId: "c", from: 19, to: row.qty },
    ]);
    expect(rowShares(row, [])).toEqual([]);
  });
});

describe("walkTo", () => {
  it("gives compass directions from the gate and the nearest landmark", () => {
    const p = hectarePlan();
    const pear = by(p, "orchard").find((i) => i.plantId === "pear" && i.label.includes("pond"))!;
    const text = walkTo(pear, p);
    expect(text).toMatch(/^From the gate, walk about \d+ m (north|south)( and \d+ m (east|west))?\./);
    expect(text).toMatch(/ It is (beside|near) the [a-z ]+\./);
    expect(text).not.toMatch(/[–—]/);
  });

  it("uses the true compass even when the map is turned, and rounds to 5 m", () => {
    const land = hectare({ upIs: "E", gate: { x: 50, y: 100 } });
    const p = plan(land, []);
    const item: Item = { id: "t1", role: "orchard", plantId: "apple", label: "the apple", at: { x: 70, y: 60 }, qty: 1, when: "day", gift: { open: true }, touchedBy: "a", touchedAt: "x" };
    // map up is east, so map right is south and map up (negative y) is east: 40 m up is 40 m east, 20 m right is 20 m south
    expect(walkTo(item, p)).toMatch(/^From the gate, walk about 20 m south and 40 m east\./);
    const odd: Item = { ...item, at: { x: 50 + 3, y: 100 - 13 } };
    expect(walkTo(odd, p)).toMatch(/walk about 3 m south and 15 m east\./);
  });

  it("says so when the gift is at the gate or has no place", () => {
    const p = hectarePlan();
    const gift = by(p, "feast")[0];
    expect(walkTo(gift, p)).toContain("bring it to the gate");
    const here: Item = { ...by(p, "orchard")[0], at: { x: 50.5, y: 99.5 } };
    expect(walkTo(here, p)).toContain("right by the gate");
  });

  it("says which way a row runs", () => {
    const p = hectarePlan();
    expect(walkTo(by(p, "fence-tree")[0], p)).toMatch(/The row runs (north|south|east|west|northeast|northwest|southeast|southwest) from there\./);
  });
});

describe("plantingWindow", () => {
  const w = (climate: Climate, hemisphere: "N" | "S", date: string) => plantingWindow(landOf({ climate, hemisphere }), date);

  it("suits cold and temperate lands while the trees sleep and the ground is workable", () => {
    for (const climate of ["cold", "temperate"] as Climate[]) {
      expect(w(climate, "N", "2026-11-05").level).toBe("fine");
      expect(w(climate, "N", "2026-10-20").level).toBe("fine");
      expect(w(climate, "N", "2027-03-13").level).toBe("fine");
      expect(w(climate, "N", "2027-04-10").level).toBe("fine");
      expect(w(climate, "N", "2027-07-15").level).toBe("strong");
      expect(w(climate, "N", "2027-08-20").level).toBe("strong");
      expect(w(climate, "N", "2027-01-10").level).toBe("soft");
      expect(w(climate, "N", "2027-05-25").level).toBe("soft");
    }
  });

  it("shifts six months in the south", () => {
    expect(w("temperate", "S", "2027-05-05").level).toBe("fine");
    expect(w("temperate", "S", "2027-09-13").level).toBe("fine");
    expect(w("temperate", "S", "2027-01-15").level).toBe("strong");
    expect(w("temperate", "S", "2027-07-10").level).toBe("soft");
    expect(w("temperate", "S", "2027-11-25").level).toBe("soft");
  });

  it("plants in the cool wet season in the Mediterranean and the cool season in dry lands", () => {
    expect(w("mediterranean", "N", "2027-01-15").level).toBe("fine");
    expect(w("mediterranean", "N", "2026-11-20").level).toBe("fine");
    expect(w("mediterranean", "N", "2027-07-20").level).toBe("strong");
    expect(w("mediterranean", "S", "2027-07-20").level).toBe("fine");
    expect(w("arid", "N", "2027-01-15").level).toBe("fine");
    expect(w("arid", "N", "2027-07-01").level).toBe("strong");
    expect(w("arid", "S", "2027-01-01").level).toBe("strong");
  });

  it("is easy in the subtropics, soft only in the hottest months", () => {
    expect(w("subtropical", "N", "2027-03-01").level).toBe("fine");
    expect(w("subtropical", "N", "2027-12-01").level).toBe("fine");
    expect(w("subtropical", "N", "2027-07-20").level).toBe("soft");
    expect(w("subtropical", "S", "2027-01-20").level).toBe("soft");
  });

  it("only ever notes the start of the rains in the tropics, never a strong warning", () => {
    for (const hemisphere of ["N", "S"] as const) {
      for (let m = 1; m <= 12; m++) {
        for (const d of [1, 15, 28]) {
          const r = w("tropical", hemisphere, `2027-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`);
          expect(r.level).not.toBe("strong");
          if (r.level === "soft") expect(r.reason.toLowerCase()).toContain("rains");
        }
      }
    }
  });

  it("gives one plain sentence as the reason, for every climate and every month", () => {
    for (const climate of CLIMATES) {
      for (const hemisphere of ["N", "S"] as const) {
        for (let m = 1; m <= 12; m++) {
          const r = w(climate, hemisphere, `2027-${String(m).padStart(2, "0")}-10`);
          expect(["fine", "soft", "strong"]).toContain(r.level);
          expect(r.reason.endsWith("."), r.reason).toBe(true);
          expect(r.reason.slice(0, -1)).not.toContain(".");
          expect(r.reason).not.toMatch(/[–—!]/);
        }
      }
    }
  });
});

describe("eveList", () => {
  it("lists the eve's work with stable keys", () => {
    const keys = eveList(hectarePlan()).map((e) => e.key);
    expect(keys).toEqual(["stakes", "holes", "trench", "water", "branches", "mound", "soak", "garland", "print"]);
    for (const e of eveList(hectarePlan())) {
      expect(e.key).toMatch(/^[a-z][a-z0-9-]{1,30}$/);
      expect(e.text.endsWith(".")).toBe(true);
      expect(e.text).not.toMatch(/[–—]/);
    }
    expect(eveList(hectarePlan()).find((e) => e.key === "stakes")?.text).toBe("Stake every spot with its number.");
  });

  it("leaves out the trench with no fence rows, the mound with no mound, and the soak with no bare root", () => {
    const p = hectarePlan();
    const bare = { ...p, items: p.items.filter((i) => !i.row && i.role !== "mound").map((i) => ({ ...i, size: "potted" as const, plantId: i.plantId ? "siberian-cedar" : undefined })) };
    const keys = eveList(bare).map((e) => e.key);
    expect(keys).not.toContain("trench");
    expect(keys).not.toContain("mound");
    expect(keys).not.toContain("soak");
    expect(keys).toEqual(["stakes", "holes", "water", "branches", "garland", "print"]);
  });

  it("weaves a garland for each crown that is set, and none for a planting day, which prints its naming", () => {
    const p = hectarePlan();
    const said = (plan: typeof p) => eveList(plan).map((e) => e.text).join(" ");
    const crowned = (crowning: "a" | "each") => said({ ...p, kind: "wedding", settings: { ...p.settings, crowning } });
    expect(crowned("a")).toContain("Weave the garland for the crown");
    expect(crowned("a")).toContain("the rite and the stake labels");
    expect(crowned("each")).toContain("Weave the two garlands for the crowns");
    const land = said({ ...p, kind: "land" });
    expect(land).not.toMatch(/garland|crown|rite/);
    expect(land).toContain("the naming and the stake labels");
  });
});

describe("the library and the layout agree", () => {
  it("only ever offers plants the library has, for every plant in a layout", () => {
    const ids = new Set(PLANTS.map((p) => p.id));
    for (const climate of CLIMATES) {
      for (const it of booksLayout(hectare({ climate, zone: undefined }))) if (it.plantId) expect(ids.has(it.plantId), it.plantId).toBe(true);
    }
  });
});

/* ------------------------------------------------------------------ */
/* the land designer: layers, lines, places and the new notes          */
/* ------------------------------------------------------------------ */

const piece = (over: Pick<ItemIn, "role" | "label"> & Partial<ItemIn>): ItemIn => ({ qty: 1, when: "day", gift: { open: false }, ...over });
const designPlan = (items: ItemIn[], over: Partial<Land> = {}) => plan(hectare(over), items);
const LINES_AND_PLACES: ItemIn[] = [
  piece({ role: "creek", label: "the creek", at: { x: 20, y: 20 }, path: [{ x: 20, y: 20 }, { x: 25, y: 40 }, { x: 22, y: 60 }] }),
  piece({ role: "swale", label: "the swale", at: { x: 30, y: 30 }, path: [{ x: 30, y: 30 }, { x: 50, y: 31 }] }),
  piece({ role: "path", label: "the path to the gate", at: { x: 40, y: 40 }, path: [{ x: 40, y: 40 }, { x: 50, y: 60 }, { x: 50, y: 99 }] }),
  piece({ role: "well", label: "the well", at: { x: 60, y: 20 }, area: { w: 2, h: 2 } }),
  piece({ role: "tank", label: "the rain tank", at: { x: 62, y: 30 }, area: { w: 3, h: 3 } }),
  piece({ role: "greywater", label: "the greywater bed", at: { x: 64, y: 40 }, area: { w: 4, h: 3 } }),
  piece({ role: "blackwater", label: "the compost toilet", at: { x: 80, y: 80 }, area: { w: 2, h: 2 } }),
  piece({ role: "compost", label: "the compost bays", at: { x: 70, y: 50 }, area: { w: 2, h: 2 } }),
  piece({ role: "habitat", label: "an owl box in the old birch", at: { x: 10, y: 50 } }),
  piece({ role: "building", label: "the workshop", at: { x: 72, y: 20 }, area: { w: 5, h: 4 } }),
  piece({ role: "zone", label: "the kitchen garden", at: { x: 40, y: 70 }, area: { w: 10, h: 8 } }),
];

describe("plantsForLayer", () => {
  it("offers at least four plants of the layer that suit the climate, for every layer and climate", () => {
    for (const climate of CLIMATES) {
      for (const { id } of LAYERS) {
        const list = plantsForLayer(id, landOf({ climate, zone: undefined }));
        expect(list.length, `${climate} ${id}`).toBeGreaterThanOrEqual(4);
        for (const p of list) {
          expect(p.layer, p.id).toBe(id);
          expect(p.climates, p.id).toContain(climate);
        }
        expect(new Set(list.map((p) => p.id)).size).toBe(list.length);
      }
    }
  });

  it("puts the climate's first choices first", () => {
    expect(plantsForLayer(1, landOf({ climate: "cold", zone: undefined }))[0].id).toBe("siberian-cedar");
    expect(plantsForLayer(2, landOf({ climate: "temperate", zone: undefined }))[0].id).toBe("rowan");
    expect(plantsForLayer(6, landOf({ climate: "tropical", zone: undefined }))[0].id).toBe("sweet-potato");
  });

  it("keeps to the zone when it is set, and never comes back empty", () => {
    for (const climate of CLIMATES) {
      for (const zone of [3, 6, 9, 11]) {
        for (const { id } of LAYERS) {
          const list = plantsForLayer(id, landOf({ climate, zone }));
          expect(list.length, `${climate} z${zone} layer ${id}`).toBeGreaterThan(0);
        }
      }
    }
    const z = plantsForLayer(1, landOf({ climate: "temperate", zone: 5 }));
    for (const p of z) expect(p.zones[0] <= 5 && 5 <= p.zones[1], p.id).toBe(true);
  });
});

describe("layerOf", () => {
  const base = { role: "layer-plant" as ItemRole };
  it("says the item's own layer first, then the library plant's, then the old role's", () => {
    expect(layerOf({ ...base, layer: 4 })).toBe(4);
    expect(layerOf({ ...base, layer: 4, plantId: "apple" })).toBe(4);
    expect(layerOf({ ...base, plantId: "apple" })).toBe(2);
    expect(layerOf({ role: "orchard", plantId: "apple" })).toBe(2);
    expect(layerOf({ role: "great-tree", plantId: "oak" })).toBe(1);
  });

  it("gives the old roles a sensible layer when no plant is named", () => {
    const want: [ItemRole, number][] = [["family-tree", 1], ["great-tree", 1], ["orchard", 2], ["child-tree", 2], ["fence-tree", 2], ["fence-shrub", 3], ["berry", 3], ["companion", 4], ["groundcover", 5]];
    for (const [role, layer] of want) expect(layerOf({ role }), role).toBe(layer);
  });

  it("gives places, lines and gifts no layer, and a layer plant with nothing to go on none either", () => {
    for (const role of ["pond", "house", "well", "creek", "compost", "habitat", "feast", "work"] as ItemRole[]) expect(layerOf({ role }), role).toBeUndefined();
    expect(layerOf({ ...base })).toBeUndefined();
  });
});

describe("layerCounts", () => {
  it("counts plants, not items, in each layer, and leaves places and lines out", () => {
    const p = designPlan([
      piece({ role: "layer-plant", label: "the chestnut", layer: 1, at: { x: 10, y: 10 }, qty: 1 }),
      piece({ role: "layer-plant", label: "the garlic bed", layer: 6, at: { x: 20, y: 10 }, qty: 40, area: { w: 3, h: 1.5 } }),
      piece({ role: "orchard", plantId: "apple", label: "the apple", at: { x: 30, y: 10 }, qty: 2, row: { x: 40, y: 10 } }),
      piece({ role: "fence-shrub", plantId: "raspberry", label: "the raspberries", at: { x: 50, y: 10 }, qty: 6, row: { x: 60, y: 10 } }),
      ...LINES_AND_PLACES,
    ]);
    const c = layerCounts(p);
    expect(Object.keys(c).map(Number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(c).toEqual({ 1: 1, 2: 2, 3: 6, 4: 0, 5: 0, 6: 40, 7: 0, 8: 0, 9: 0 });
  });

  it("is all zero for a plan with no plants", () => {
    expect(Object.values(layerCounts(designPlan(LINES_AND_PLACES))).every((n) => n === 0)).toBe(true);
  });

  it("counts every plant of the starter layout in some layer", () => {
    const p = hectarePlan();
    const total = Object.values(layerCounts(p)).reduce((a, b) => a + b, 0);
    const c = plantCounts(p);
    expect(total).toBe(c.day + c.later);
  });
});

describe("harvestBySeason", () => {
  it("counts the plants that give food in each season, and how many of those keep", () => {
    const p = designPlan([
      piece({ role: "orchard", plantId: "apple", label: "the apple", at: { x: 10, y: 10 }, qty: 3 }),
      piece({ role: "berry", plantId: "raspberry", label: "the raspberries", at: { x: 20, y: 10 }, qty: 5 }),
      piece({ role: "layer-plant", plantId: "garlic", layer: 6, label: "the garlic", at: { x: 30, y: 10 }, qty: 10 }),
      piece({ role: "great-tree", plantId: "oak", label: "the oak", at: { x: 40, y: 10 }, qty: 1 }),
      piece({ role: "pond", label: "the pond", at: { x: 50, y: 50 }, area: { w: 8, h: 8 } }),
    ]);
    const h = harvestBySeason(p);
    expect(Object.keys(h)).toEqual(["spring", "summer", "autumn", "winter"]);
    expect(h.autumn).toEqual({ count: 3, keeps: 3 });
    expect(h.summer).toEqual({ count: 15, keeps: 10 });
    expect(h.spring).toEqual({ count: 0, keeps: 0 });
    expect(h.winter).toEqual({ count: 0, keeps: 0 });
  });

  it("counts nothing for a plant the library does not know, and nothing for no plants", () => {
    const p = designPlan([piece({ role: "layer-plant", layer: 3, label: "our own bush", custom: { name: "Our bush", crownM: 1, heightM: 1 }, at: { x: 5, y: 5 } })]);
    expect(Object.values(harvestBySeason(p)).every((s) => s.count === 0 && s.keeps === 0)).toBe(true);
  });
});

describe("lines and places in the old rules", () => {
  const withDay = (...extra: ItemIn[]) => designPlan([...booksLayout(hectare()).slice(0, 0), ...extra]);

  it("keeps lines and the new places out of the walk, the speech, the stake numbers and the counts, even on the day", () => {
    const base = hectarePlan();
    const more = designPlan([...booksLayout(hectare()), ...LINES_AND_PLACES]);
    expect(more.items.length).toBe(base.items.length + LINES_AND_PLACES.length);
    expect(walkOrder(more).length).toBe(walkOrder(base).length);
    const day = emptyDay();
    expect(speechOrder(more, day).length).toBe(speechOrder(base, day).length);
    expect(Object.keys(spotNumbers(more, day)).length).toBe(Object.keys(spotNumbers(base, day)).length);
    expect(speechLines(more, day, []).length).toBe(speechLines(base, day, []).length);
    expect(plantCounts(more)).toEqual(plantCounts(base));
    expect(eveList(more)).toEqual(eveList(base));
    const walked = new Set(walkOrder(more));
    for (const it of more.items.filter((i) => LINES_AND_PLACES.some((l) => l.label === i.label))) expect(walked.has(it.id), it.label).toBe(false);
    // the numbers on the stakes run 1..n with no gaps
    expect(speechLines(more, day, []).map((l) => l.spot)).toEqual(speechLines(more, day, []).map((_, k) => k + 1));
  });

  it("keeps each line and place out on its own, too", () => {
    for (const one of LINES_AND_PLACES) {
      const p = withDay(one);
      expect(walkOrder(p), one.role).toEqual([]);
      expect(speechLines(p, emptyDay(), []), one.role).toEqual([]);
      expect(plantCounts(p), one.role).toEqual({ day: 0, later: 0, fence: 0 });
      expect(eveList(p).map((e) => e.key), one.role).toEqual(["stakes", "holes", "water", "branches", "garland", "print"]);
    }
  });

  it("lets a layer plant in, as a plant, when it is planted on the day", () => {
    const p = withDay(
      piece({ role: "layer-plant", label: "a sweet chestnut for the grandchildren", layer: 1, plantId: "sweet-chestnut", at: { x: 30, y: 30 }, size: "bare-root" }),
      piece({ role: "layer-plant", label: "the garlic bed", layer: 6, plantId: "garlic", at: { x: 40, y: 30 }, qty: 12, area: { w: 2, h: 1 }, when: "later" }),
      LINES_AND_PLACES[0],
    );
    const lines = speechLines(p, emptyDay(), []);
    expect(lines).toHaveLength(1);
    expect(lines[0].text).toBe("Here will grow a sweet chestnut for the grandchildren.");
    expect(lines[0].spot).toBe(1);
    expect(plantCounts(p)).toEqual({ day: 1, later: 12, fence: 0 });
    expect(eveList(p).map((e) => e.key)).toContain("soak");
    expect(walkTo(p.items[0], p)).toContain("From the gate");
  });

  it("walks a line from its first point, with nothing breaking", () => {
    const p = withDay(LINES_AND_PLACES[0]);
    expect(walkTo(p.items[0], p).length).toBeGreaterThan(10);
  });
});

describe("companionsFor a layer plant", () => {
  const item = (over: Partial<ItemIn>): Item => designPlan([piece({ role: "layer-plant", label: "the apple by the gate", at: { x: 40, y: 40 }, ...over })]).items[0];

  it("gives a tree or shrub of the layers a few small gifts at its foot, when it names a library plant", () => {
    const apple = item({ layer: 2, plantId: "apple" });
    const gifts = companionsFor(apple, hectare());
    expect(gifts.length).toBe(4);
    expect(gifts.filter((g) => g.role === "companion")).toHaveLength(3);
    expect(gifts.filter((g) => g.role === "material")).toHaveLength(1);
    for (const g of gifts) {
      expect(g.label).toContain("the apple by the gate");
      expect(itemIn.safeParse({ ...g, gift: { open: true } }).success, g.label).toBe(true);
    }
    expect(gifts.find((g) => g.plantId === "comfrey")).toBeDefined();
    expect(companionsFor(item({ layer: 3, plantId: "hazel" }), hectare()).length).toBeGreaterThan(0);
  });

  it("still offers companions for a tree layer plant with no library plant, and none for the low layers", () => {
    expect(companionsFor(item({ layer: 1 }), hectare()).length).toBeGreaterThan(0);
    for (const layer of [4, 5, 6, 7, 8, 9] as const) expect(companionsFor(item({ layer, plantId: "garlic" }), hectare()), `layer ${layer}`).toEqual([]);
  });
});

describe("the notes of the land designer", () => {
  const ids = (n: ReturnType<typeof landNotes>) => n.map((x) => x.id);
  const square = [{ x: 10, y: 10 }, { x: 90, y: 10 }, { x: 90, y: 90 }, { x: 10, y: 90 }];

  it("tells when something stands outside the property line, and only then", () => {
    const inside = piece({ role: "orchard", plantId: "apple", label: "the apple", at: { x: 40, y: 40 }, when: "later" });
    const outside = piece({ role: "orchard", plantId: "apple", label: "the pear by the road", at: { x: 4, y: 40 }, when: "later" });
    const p = designPlan([inside, outside], { boundary: square });
    const notes = landNotes(p);
    const out = notes.find((n) => n.id === `outside:${p.items[1].id}`);
    expect(out?.tone).toBe("care");
    expect(out?.itemId).toBe(p.items[1].id);
    expect(out?.text).toContain("outside the property line");
    expect(ids(notes)).not.toContain(`outside:${p.items[0].id}`);
    // no line drawn: no note
    expect(ids(landNotes({ ...p, land: { ...p.land, boundary: undefined } })).filter((i) => i.startsWith("outside:"))).toEqual([]);
    // an item right on the line is on the land
    const edge = designPlan([piece({ role: "orchard", plantId: "apple", label: "the apple on the line", at: { x: 10, y: 40 }, when: "later" })], { boundary: square });
    expect(ids(landNotes(edge)).filter((i) => i.startsWith("outside:"))).toEqual([]);
  });

  it("checks the far end of a row and every point of a line", () => {
    const row = piece({ role: "fence-tree", plantId: "birch", label: "the birches", at: { x: 20, y: 20 }, row: { x: 5, y: 20 }, qty: 4, when: "later" });
    const creek = piece({ role: "creek", label: "the creek", at: { x: 50, y: 20 }, path: [{ x: 50, y: 20 }, { x: 50, y: 50 }, { x: 50, y: 95 }], when: "later" });
    const p = designPlan([row, creek], { boundary: square });
    expect(ids(landNotes(p))).toEqual(expect.arrayContaining([`outside:${p.items[0].id}`, `outside:${p.items[1].id}`]));
  });

  it("never says more than two items are outside, so the side list stays calm", () => {
    const many = Array.from({ length: 6 }, (_, k) => piece({ role: "orchard", plantId: "apple", label: `apple ${k}`, at: { x: 2, y: 5 + k * 3 }, when: "later" }));
    expect(ids(landNotes(designPlan(many, { boundary: square }))).filter((i) => i.startsWith("outside:"))).toHaveLength(2);
  });

  it("asks what keeps through winter, in a cold or temperate land that has food and nothing that keeps", () => {
    const fresh = [piece({ role: "berry", plantId: "raspberry", label: "the raspberries", at: { x: 10, y: 10 }, qty: 4, when: "later" })];
    for (const climate of ["cold", "temperate"] as const) {
      const n = landNotes(designPlan(fresh, { climate, zone: undefined })).find((x) => x.id === "keeps");
      expect(n?.tone, climate).toBe("ask");
      expect(n?.text).toContain("keep");
    }
    expect(ids(landNotes(designPlan(fresh, { climate: "tropical", zone: undefined })))).not.toContain("keeps");
    expect(ids(landNotes(designPlan(fresh, { climate: "mediterranean", zone: undefined })))).not.toContain("keeps");
    // add something that keeps, and the question goes away
    const keeping = [...fresh, piece({ role: "layer-plant", plantId: "garlic", layer: 6, label: "the garlic", at: { x: 20, y: 10 }, qty: 20, when: "later" })];
    expect(ids(landNotes(designPlan(keeping, { climate: "cold", zone: undefined })))).not.toContain("keeps");
    // no food at all, no question
    const none = [piece({ role: "great-tree", plantId: "oak", label: "the oak", at: { x: 30, y: 30 }, when: "later" })];
    expect(ids(landNotes(designPlan(none, { climate: "cold", zone: undefined })))).not.toContain("keeps");
  });

  it("asks about water when there are trees and no pond, well, tank, creek or swale", () => {
    const tree = piece({ role: "layer-plant", plantId: "oak", layer: 1, label: "the oak", at: { x: 30, y: 30 }, when: "later" });
    expect(landNotes(designPlan([tree])).find((n) => n.id === "water-none")?.tone).toBe("ask");
    for (const water of ["well", "tank", "creek", "swale", "pond"] as const) {
      const one = piece({ role: water, label: `the ${water}`, at: { x: 60, y: 60 }, when: "later", ...(water === "creek" || water === "swale" ? { path: [{ x: 60, y: 60 }, { x: 70, y: 65 }] } : {}) });
      expect(ids(landNotes(designPlan([tree, one]))), water).not.toContain("water-none");
    }
    // a bed of herbs is not a tree
    const herb = piece({ role: "layer-plant", plantId: "sage", layer: 4, label: "the sage", at: { x: 30, y: 30 }, when: "later" });
    expect(ids(landNotes(designPlan([herb])))).not.toContain("water-none");
    // the starter layout has its pond
    expect(ids(landNotes(hectarePlan()))).not.toContain("water-none");
  });

  it("treads gently on a toilet or septic piece close to water: a thing to consider, never a rule", () => {
    const loo = (x: number) => piece({ role: "blackwater", label: "the compost toilet", at: { x, y: 50 }, area: { w: 2, h: 2 }, when: "later" });
    const well = piece({ role: "well", label: "the well", at: { x: 40, y: 50 }, area: { w: 1.5, h: 1.5 }, when: "later" });
    const near = designPlan([well, loo(55)]);
    const note = landNotes(near).find((n) => n.id === `blackwater:${near.items[1].id}`);
    expect(note?.tone).toBe("care");
    expect(note?.itemId).toBe(near.items[1].id);
    expect(note?.text).toContain("Many places ask for 30 meters or more");
    expect(note?.text).toContain("something to consider");
    expect(note?.text).toContain("a local builder or your council");
    expect(note?.text).toContain("about 15 m from the well");
    expect(note?.text).not.toMatch(/\b(must|illegal|required by law|the law)\b/i);
    const far = designPlan([well, loo(80)]);
    expect(ids(landNotes(far)).filter((i) => i.startsWith("blackwater:"))).toEqual([]);
  });

  it("measures the toilet's distance to a pond's edge and to the nearest point of a creek", () => {
    const loo = piece({ role: "blackwater", label: "the septic piece", at: { x: 50, y: 50 }, area: { w: 2, h: 2 }, when: "later" });
    const pond = piece({ role: "pond", label: "the pond", at: { x: 50, y: 78 }, area: { w: 10, h: 10 }, when: "later" });
    const a = designPlan([loo, pond]);
    expect(landNotes(a).find((n) => n.id.startsWith("blackwater:"))?.text).toContain("from the pond");
    const creek = piece({ role: "creek", label: "the creek", at: { x: 40, y: 0 }, path: [{ x: 40, y: 0 }, { x: 40, y: 100 }], when: "later" });
    const b = designPlan([loo, creek]);
    expect(landNotes(b).find((n) => n.id.startsWith("blackwater:"))?.text).toContain("about 10 m from the creek");
    const c = designPlan([loo, { ...creek, path: [{ x: 5, y: 0 }, { x: 5, y: 100 }], at: { x: 5, y: 0 } }]);
    expect(ids(landNotes(c)).filter((i) => i.startsWith("blackwater:"))).toEqual([]);
  });

  it("writes every new note in the house voice", () => {
    const loo = piece({ role: "blackwater", label: "the compost toilet", at: { x: 55, y: 50 }, area: { w: 2, h: 2 }, when: "later" });
    const well = piece({ role: "well", label: "the well", at: { x: 40, y: 50 }, when: "later" });
    const out = piece({ role: "layer-plant", plantId: "oak", layer: 1, label: "the oak by the road", at: { x: 3, y: 50 }, when: "later" });
    const fresh = piece({ role: "berry", plantId: "raspberry", label: "the raspberries", at: { x: 20, y: 20 }, qty: 4, when: "later" });
    const all = [
      ...landNotes(designPlan([loo, well, out, fresh], { boundary: square, climate: "cold", zone: undefined })),
      ...landNotes(designPlan([out], { climate: "cold", zone: undefined })),
    ];
    expect(ids(all)).toEqual(expect.arrayContaining(["water-none", "keeps"]));
    expect(all.some((n) => n.id.startsWith("outside:"))).toBe(true);
    expect(all.some((n) => n.id.startsWith("blackwater:"))).toBe(true);
    for (const n of all) {
      expect(n.text, n.id).not.toMatch(/[–—]/);
      expect(n.text, n.id).not.toContain("!");
      for (const w of BANNED) expect(n.text.toLowerCase(), `${n.id} ${w}`).not.toContain(w);
      expect(n.text, n.id).not.toMatch(/\b(colour|neighbour|metre|grey)\b/);
    }
  });

  it("lets a layer plant of the tall layers shade, crowd and shelter like any tree", () => {
    const oak = piece({ role: "layer-plant", plantId: "oak", layer: 1, label: "the old oak", at: { x: 40, y: 40 }, when: "later" });
    const oak2 = piece({ role: "layer-plant", plantId: "oak", layer: 1, label: "the second oak", at: { x: 43, y: 40 }, when: "later" });
    const p = designPlan([oak, oak2]);
    expect(ids(landNotes(p)).some((i) => i.startsWith("overlap:"))).toBe(true);
    // a tall layer plant on the windward edge counts as a windbreak
    const wall = piece({ role: "layer-plant", plantId: "oak", layer: 1, label: "the windbreak oak", at: { x: 3, y: 50 }, when: "later" });
    expect(ids(landNotes(designPlan([wall]))), "wind").not.toContain("wind");
    expect(ids(landNotes(designPlan([{ ...wall, at: { x: 60, y: 50 } }]))), "wind").toContain("wind");
  });
});

describe("the books' layout as a land design holds it", () => {
  it("never says wedding, leaves the crown out, and offers nothing as a gift", async () => {
    const { booksLayout, forLandDesign } = await import("../../shared/wedding/land");
    const land = { mode: "have", widthM: 100, depthM: 100, hemisphere: "N", climate: "temperate", zone: 6, upIs: "N", gate: { x: 50, y: 100 }, places: [] } as Parameters<typeof booksLayout>[0];
    const items = forLandDesign(booksLayout(land));
    const text = items.map((i) => [i.label, i.gift.note ?? "", i.round ?? ""].join(" ")).join("\n").toLowerCase();
    expect(text).not.toMatch(/wedding|crown\b/);
    expect(items.some((i) => i.gift.open)).toBe(false);
    expect(items.some((i) => i.role === "mound" && i.label === "the mound")).toBe(true);
    // the crown and the embroidered clothes stay with a wedding
    expect(items.some((i) => i.role === "craft")).toBe(false);
    expect(items.length).toBe(booksLayout(land).filter((i) => !["craft", "feast", "music", "work", "material", "tool", "animal"].includes(i.role)).length);
  });
});

describe("food that grows like a forest", () => {
  const closed = { open: false };
  const garden = (style: "rows" | "polyculture" | "young-forest" | undefined, extra: Partial<ItemIn> = {}): ItemIn => ({ role: "garden", label: "the garden", at: { x: 30, y: 30 }, area: { w: 10, h: 6 }, ...(style ? { style } : {}), qty: 1, when: "day", gift: closed, ...extra });
  const house: ItemIn = { role: "house", label: "the house", at: { x: 30, y: 20 }, area: { w: 6, h: 5 }, qty: 1, when: "day", gift: closed };
  /** a square of young fruit trees, `s` meters apart, with nothing between them */
  const youngTrees = (s: number): ItemIn[] =>
    [0, 1, 2, 3].map((k) => ({ role: "orchard" as const, plantId: "apple", label: `the apple ${k}`, at: { x: 60 + (k % 2) * s, y: 60 + Math.floor(k / 2) * s }, qty: 1, when: "day" as const, gift: closed }));
  const notes = (items: ItemIn[], over: Partial<Land> = {}) => landNotes(plan(landOf(over), items));
  const ids = (items: ItemIn[], over: Partial<Land> = {}) => notes(items, over).map((n) => n.id);

  it("plants the books' garden as a mixed polyculture with a mix, in every climate and size", () => {
    for (const climate of CLIMATES) {
      for (const [widthM, depthM] of SIZES) {
        const land = landOf({ climate, widthM, depthM, zone: undefined });
        const gardens = booksLayout(land).filter((i) => i.role === "garden");
        expect(gardens, `${climate} ${widthM}`).toHaveLength(1);
        const g = gardens[0];
        expect(g.style, `${climate} ${widthM}`).toBe("polyculture");
        expect(gardenStyle(g)).toBe("polyculture");
        expect(g.mix!.length, `${climate} ${widthM}`).toBeGreaterThanOrEqual(12);
        expect(g.mix!.length).toBeLessThanOrEqual(40);
        expect(new Set(g.mix).size).toBe(g.mix!.length);
        for (const id of g.mix!) expect(plantById(id)!.climates, `${climate} ${id}`).toContain(climate);
        expect(itemIn.safeParse(g).success).toBe(true);
        // a small garden holds fewer plants than a large one
        expect(g.mix!.length).toBe(polycultureFor(land, { areaM2: g.area!.w * g.area!.h, seed: "garden" }).ids.length);
      }
    }
    const tiny = booksLayout(landOf({ widthM: 10, depthM: 15 })).find((i) => i.role === "garden")!;
    const big = booksLayout(landOf({ widthM: 100, depthM: 100 })).find((i) => i.role === "garden")!;
    expect(tiny.mix!.length).toBeLessThan(big.mix!.length);
    expect(big.mix!.length).toBeGreaterThanOrEqual(30);
  });

  it("counts a garden's mix in the harvest, once for each plant", () => {
    const land = landOf({ climate: "temperate" });
    const mix = polycultureFor(land).ids;
    const none = harvestBySeason(plan(land, [house]));
    const withMix = harvestBySeason(plan(land, [garden("polyculture", { mix })]));
    for (const s of ["spring", "summer", "autumn", "winter"] as const) {
      expect(none[s].count).toBe(0);
      expect(withMix[s].count, s).toBe(mix.filter((id) => plantById(id)!.harvest.includes(s)).length);
      expect(withMix[s].keeps, s).toBe(mix.filter((id) => plantById(id)!.harvest.includes(s) && plantById(id)!.keeps).length);
    }
    expect(withMix.summer.count).toBeGreaterThan(3);
    // a garden in rows holds no mix, so it adds nothing here
    const rows = harvestBySeason(plan(land, [garden("rows")]));
    expect(rows.summer.count).toBe(0);
    // the same plant twice in a mix still counts once
    const twice = harvestBySeason(plan(land, [garden("polyculture", { mix: [mix[0], mix[0]] })]));
    expect(twice.spring.count + twice.summer.count + twice.autumn.count + twice.winter.count).toBe(plantById(mix[0])!.harvest.length);
  });

  it("does not ask what keeps through a cold winter when a garden's mix already holds something that does", () => {
    const land = landOf({ climate: "cold", zone: 4 });
    const withKeepers = landNotes(plan(land, [house, garden("polyculture", { mix: polycultureFor(land).ids })]));
    expect(withKeepers.map((n) => n.id)).not.toContain("keeps");
    const soft = landNotes(plan(land, [house, garden("polyculture", { mix: ["lettuce", "spinach", "radish"] })]));
    expect(soft.map((n) => n.id)).toContain("keeps");
  });

  it("gives a design whose only food is a garden in rows one gentle invitation to a few trees and a mixed patch", () => {
    const list = notes([house, garden("rows")]);
    const note = list.find((n) => n.id === "rows-only")!;
    expect(note).toBeDefined();
    expect(note.tone).toBe("ask");
    expect(note.text).toMatch(/fruit trees/);
    expect(note.text).toMatch(/mixed patch/);
    expect(note.text).toMatch(/Rows are a fine choice too/);
    expect(note.text.toLowerCase()).not.toMatch(/\b(should|must|wrong|mistake|bad)\b/);
    expect(note.text).not.toMatch(/[–—]|!/);
    expect(list.filter((n) => n.id === "rows-only")).toHaveLength(1);
    expect(list.length).toBeLessThanOrEqual(8);
  });

  it("stays quiet about rows when there is other food, or a mixed garden, or no garden at all", () => {
    expect(ids([house, garden("rows"), ...youngTrees(6)])).not.toContain("rows-only");
    expect(ids([house, garden("rows"), { role: "berry", plantId: "raspberry", label: "the raspberries", at: { x: 10, y: 10 }, qty: 3, when: "day", gift: closed }])).not.toContain("rows-only");
    expect(ids([house, garden("rows"), garden("polyculture", { at: { x: 50, y: 50 }, mix: polycultureFor(landOf()).ids })])).not.toContain("rows-only");
    expect(ids([house, garden(undefined, { mix: polycultureFor(landOf()).ids })])).not.toContain("rows-only");
    expect(ids([house])).not.toContain("rows-only");
    expect(landNotes(plan(landOf(), [])).map((n) => n.id)).not.toContain("rows-only");
  });

  it("tells young trees with bare ground between them how long the sun lasts, and what to grow meanwhile", () => {
    const trees = youngTrees(6);
    const note = notes([house, ...trees]).find((n) => n.id === "sun-window")!;
    expect(note).toBeDefined();
    expect(note.tone).toBe("ask");
    expect(note.itemId).toBeTruthy();
    expect(note.text).toMatch(/6 m apart/);
    expect(note.text).toMatch(/mostly sunny for about \d+( to \d+)? years/);
    expect(note.text).toMatch(/squash, beans and greens/);
    expect(note.text).not.toMatch(/[–—]|!/);
    // wider spacing says a longer time
    const years = (s: number) => Number(notes([house, ...youngTrees(s)]).find((n) => n.id === "sun-window")!.text.match(/for about (?:\d+ to )?(\d+) years/)![1]);
    expect(years(7)).toBeGreaterThanOrEqual(years(4));
  });

  it("does not offer the sun window where the ground is already planted, or already a young forest garden, or the crowns touch", () => {
    const trees = youngTrees(6);
    expect(ids([house, ...trees, garden("young-forest", { at: { x: 63, y: 63 } })])).not.toContain("sun-window");
    const understory: ItemIn[] = [0, 1, 2].map((k) => ({ role: "layer-plant", layer: 4, plantId: "comfrey", label: `the comfrey ${k}`, at: { x: 62 + k, y: 63 }, qty: 1, when: "later", gift: closed }));
    expect(ids([house, ...trees, ...understory])).not.toContain("sun-window");
    expect(ids([house, ...youngTrees(1)])).not.toContain("sun-window");
    expect(ids([house])).not.toContain("sun-window");
  });

  it("never gives more notes than the cap, however much is true", () => {
    const many = [house, garden("rows"), ...youngTrees(6)];
    expect(notes(many).length).toBeLessThanOrEqual(8);
    expect(landNotes(demoDocs().plan).length).toBeLessThanOrEqual(8);
  });
});

describe("the shape a new design begins with", () => {
  it("is an irregular oblong that stays on the land, is the same for the same seed, and differs between seeds", async () => {
    const { organicBoundary, polyArea, softPath } = await import("../../shared/wedding/geometry");
    const a = organicBoundary(150, 110, "design-one");
    expect(a).toEqual(organicBoundary(150, 110, "design-one"));
    expect(a).not.toEqual(organicBoundary(150, 110, "design-two"));
    expect(a.length).toBe(16);
    for (const p of a) {
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(150);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeLessThanOrEqual(110);
    }
    const share = polyArea(a) / (150 * 110);
    expect(share).toBeGreaterThan(0.45);
    expect(share).toBeLessThan(0.8);
    // no two sides are straight continuations of each other: the outline wanders
    const d0 = Math.hypot(a[0].x - 75, a[0].y - 55);
    expect(a.some((p) => Math.abs(Math.hypot(p.x - 75, p.y - 55) - d0) > 4)).toBe(true);
    expect(softPath(a)).toMatch(/^M[\d. ]+C.*Z$/);
  });
});

/* ------------------------------------------------------------------ */
/* round 8: curvy thinking                                             */
/* ------------------------------------------------------------------ */

const ROLE_KIND_PLANT = new Set<ItemRole>(["family-tree", "great-tree", "fence-tree", "fence-shrub", "orchard", "berry", "groundcover", "child-tree", "companion", "layer-plant"]);
const forLandDesignFn = (layout: ItemIn[]) => forLandDesign(layout);

const SEEDS = Array.from({ length: 20 }, (_, k) => `seed-${k}`);

/** how far a point is from the nearest part of a closed line */
function offLine(p: Point, line: Point[]): number {
  let best = Infinity;
  for (let k = 0; k < line.length; k++) {
    const a = line[k];
    const b = line[(k + 1) % line.length];
    const l2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
    const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / l2));
    best = Math.min(best, Math.hypot(p.x - (a.x + (b.x - a.x) * t), p.y - (a.y + (b.y - a.y) * t)));
  }
  return best;
}

/** the land a new design begins on, as a land to lay out, with the usual sun, wind and water */
const softLand = (seed: string, over: Partial<Land> = {}): Land =>
  landOf({ ...defaultLand(seed), waterRunsTo: "SE", windFrom: "W", slopeFaces: "S", ...over });

/** what a layout must get right on a land with a line: everything inside it, fence rows hugging it, the gate open */
function problemsOnLine(land: Land, layout: ItemIn[]): string[] {
  const out: string[] = [];
  const line = land.boundary as Point[];
  layout.forEach((it, k) => {
    const tag = `${k} ${it.role} "${it.label}"`;
    const parsed = itemIn.safeParse(it);
    if (!parsed.success) out.push(`${tag}: ${parsed.error.issues[0]?.message}`);
    const pts: Point[] = [it.at, it.row].filter((q): q is Point => !!q);
    if (it.at && it.area) {
      for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) pts.push({ x: it.at.x + (dx * it.area.w) / 2, y: it.at.y + (dy * it.area.h) / 2 });
    }
    pts.push(...plantPoints({ id: "x", at: it.at, row: it.row, area: it.area, qty: it.qty }));
    for (const q of pts) if (!inPoly(q, line)) out.push(`${tag}: ${JSON.stringify(q)} is outside the line`);
    if ((it.role === "fence-tree" || it.role === "fence-shrub") && it.at) {
      for (const e of [it.at, it.row ?? it.at]) if (offLine(e, line) > 3) out.push(`${tag}: a row end is ${offLine(e, line).toFixed(1)} m from the line`);
    }
  });
  // the gate is open
  const gate = land.gate;
  for (const it of layout.filter((x) => x.role === "fence-tree" || x.role === "fence-shrub")) {
    for (const q of plantPoints({ id: "x", at: it.at, row: it.row, area: it.area, qty: it.qty })) if (Math.hypot(q.x - gate.x, q.y - gate.y) < 1.9) out.push(`${it.label} stands in the gate`);
  }
  // nothing on the house, nothing on another place
  const p = plan(land, layout);
  const house = p.items.find((i) => i.role === "house");
  if (!house) out.push("no house");
  for (const role of ["garden", "pond", "mound", "family-tree"] as ItemRole[]) if (!p.items.some((i) => i.role === role)) out.push(`no ${role}`);
  const places = p.items.filter((i) => ["house", "garden", "pond", "mound", "bath", "gazebo", "sleep-shelter", "hives", "hens", "goats"].includes(i.role) && i.at && i.area);
  for (let a = 0; a < places.length; a++) {
    for (let b = a + 1; b < places.length; b++) if (overlap(rectOf(places[a]), rectOf(places[b]))) out.push(`${places[a].role} overlaps ${places[b].role}`);
  }
  return out;
}

describe("defaultLand: the land a new design begins on", () => {
  it("is a soft, oblong, irregular piece of about a hectare, with a gate on its line, for twenty seeds", () => {
    for (const seed of SEEDS) {
      const d = defaultLand(seed);
      const ha = landArea(d) / 10000;
      expect(ha, seed).toBeGreaterThanOrEqual(0.9);
      expect(ha, seed).toBeLessThanOrEqual(1.1);
      expect(d.boundarySoft, seed).toBe(true);
      expect(d.boundary!.length, seed).toBeGreaterThanOrEqual(12);
      // wider than deep, and never a square
      expect(d.widthM, seed).toBeGreaterThan(d.depthM * 1.15);
      for (const q of d.boundary!) {
        expect(q.x).toBeGreaterThanOrEqual(0);
        expect(q.x).toBeLessThanOrEqual(d.widthM);
        expect(q.y).toBeGreaterThanOrEqual(0);
        expect(q.y).toBeLessThanOrEqual(d.depthM);
      }
      // the gate is on the line, on its southern side, near the middle of the bottom
      expect(offLine(d.gate, d.boundary!), seed).toBeLessThan(0.15);
      expect(d.gate.y, seed).toBeGreaterThan(d.depthM * 0.75);
      expect(Math.abs(d.gate.x - d.widthM / 2), seed).toBeLessThan(d.widthM * 0.25);
      expect(onTheLand(landOf({ ...d }), d.gate) || offLine(d.gate, d.boundary!) < 0.15).toBe(true);
    }
  });

  it("is the same for the same seed, differs between seeds, and the frame is about 150 by 110", () => {
    expect(JSON.stringify(defaultLand("x"))).toBe(JSON.stringify(defaultLand("x")));
    expect(JSON.stringify(defaultLand("x").boundary)).not.toBe(JSON.stringify(defaultLand("y").boundary));
    const w = SEEDS.map((x) => defaultLand(x).widthM);
    const h = SEEDS.map((x) => defaultLand(x).depthM);
    expect(Math.min(...w)).toBeGreaterThan(130);
    expect(Math.max(...w)).toBeLessThan(190);
    expect(Math.min(...h)).toBeGreaterThan(95);
    expect(Math.max(...h)).toBeLessThan(140);
  });

  it("begins on the wandering coast, drawn soft", async () => {
    const { landOutline } = await import("../../shared/wedding/geometry");
    for (const seed of SEEDS) {
      const d = defaultLand(seed);
      expect(d.boundary, seed).toEqual(landOutline("coast", d.widthM, d.depthM, seed));
    }
  });

  it("reshapes each shape for any frame: the frame kept, the right softness, the gate on the line", async () => {
    const { LAND_SHAPES, landOutline, shapeIsSoft } = await import("../../shared/wedding/geometry");
    for (const shape of LAND_SHAPES) {
      for (const [widthM, depthM] of [[40, 30], [120, 80], [300, 150]]) {
        const r = reshape({ widthM, depthM }, "seed-0", shape);
        expect(r.widthM).toBe(widthM);
        expect(r.depthM).toBe(depthM);
        expect(r.boundarySoft, shape).toBe(shapeIsSoft(shape) ? true : undefined);
        expect(r.boundary, shape).toEqual(landOutline(shape, widthM, depthM, "seed-0"));
        expect(offLine(r.gate, r.boundary!), shape).toBeLessThan(0.15);
      }
    }
    // the default is the coast every design begins on
    expect(reshape({ widthM: 120, depthM: 80 }, "s").boundary).toEqual(landOutline("coast", 120, 80, "s"));
    // the same shape: its area scales with the frame
    const a = landArea(reshape({ widthM: 60, depthM: 40 }, "s", "oval"));
    const b = landArea(reshape({ widthM: 120, depthM: 80 }, "s", "oval"));
    expect(b / a).toBeGreaterThan(3.9);
    expect(b / a).toBeLessThan(4.1);
  });

  it("moves the gate to the point of the new line nearest where it was, and never leaves it on a true corner", () => {
    const old = { widthM: 150, depthM: 110, gate: { x: 20, y: 108 } };
    for (const shape of ["oblong", "oval", "bean", "coast", "square"] as const) {
      const r = reshape(old, "seed-2", shape);
      expect(offLine(r.gate, r.boundary!), shape).toBeLessThan(0.15);
      expect(Math.hypot(r.gate.x - old.gate.x, r.gate.y - old.gate.y), shape).toBeLessThan(40);
    }
    const sq = reshape({ widthM: 100, depthM: 100, gate: { x: 99, y: 99 } }, "s", "square");
    expect(Math.min(...sq.boundary!.map((c) => Math.hypot(c.x - sq.gate.x, c.y - sq.gate.y)))).toBeGreaterThan(3);
  });

  it("is the same line again for the same seed, and a different one for another", () => {
    for (const shape of ["oblong", "oval", "bean", "coast"] as const) {
      const f = { widthM: 150, depthM: 110 };
      expect(reshape(f, "a", shape).boundary).toEqual(reshape(f, "a", shape).boundary);
      expect(reshape(f, "a", shape).boundary).not.toEqual(reshape(f, "a~1", shape).boundary);
    }
  });

  it("makes an organic land of any size, to its area", () => {
    for (const area of [150, 1000, 5000]) {
      const l = organicLand("seed-1", area, 1.3);
      expect(landArea(l) / area).toBeGreaterThan(0.97);
      expect(landArea(l) / area).toBeLessThan(1.03);
    }
  });
});

describe("booksLayout on a land with a line", () => {
  it("lays everything inside the line, for six climates, both hemispheres, several seeds", () => {
    for (const climate of CLIMATES) {
      for (const hemisphere of ["N", "S"] as const) {
        for (const seed of SEEDS.slice(0, 4)) {
          const land = softLand(seed, { climate, hemisphere, zone: undefined, slopeFaces: hemisphere === "N" ? "S" : "N" });
          expect(problemsOnLine(land, booksLayout(land)), `${climate} ${hemisphere} ${seed}`).toEqual([]);
        }
      }
    }
  });

  it("keeps every item inside the coast, fence rows on the line and the gate open, for six climates and twenty seeds", () => {
    for (const climate of CLIMATES) {
      for (const seed of SEEDS) {
        const land = softLand(seed, { climate, zone: undefined });
        expect(problemsOnLine(land, booksLayout(land)), `${climate} ${seed}`).toEqual([]);
      }
    }
  });

  it("keeps every item inside any shape a person picks later, with the layout made for it", async () => {
    const { LAND_SHAPES } = await import("../../shared/wedding/geometry");
    for (const shape of LAND_SHAPES) {
      for (const climate of ["cold", "tropical", "arid"] as Climate[]) {
        for (const seed of SEEDS.slice(0, 6)) {
          const land = landOf({ ...reshape({ widthM: 150, depthM: 110 }, seed, shape), climate, zone: undefined, waterRunsTo: "SE", windFrom: "W", slopeFaces: "S" });
          expect(problemsOnLine(land, booksLayout(land)), `${shape} ${climate} ${seed}`).toEqual([]);
        }
      }
    }
  });

  it("is sound on twenty seeds, with every compass turn, wind and water", () => {
    const ups: Compass[] = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
    SEEDS.forEach((seed, k) => {
      const land = softLand(seed, { upIs: ups[k % 8], windFrom: [undefined, "W", "NE", "S"][k % 4] as Compass | undefined, waterRunsTo: [undefined, "N", "SW", "SE"][k % 4] as Compass | undefined });
      expect(problemsOnLine(land, booksLayout(land)), `${seed} up ${land.upIs}`).toEqual([]);
    });
  });

  it("lays a traced line with true corners inside it too, and a land of any size", () => {
    const traced: Point[][] = [
      [{ x: 5, y: 8 }, { x: 95, y: 3 }, { x: 110, y: 70 }, { x: 40, y: 90 }, { x: 8, y: 60 }],
      [{ x: 2, y: 2 }, { x: 78, y: 2 }, { x: 78, y: 58 }, { x: 2, y: 58 }],
      [{ x: 10, y: 10 }, { x: 45, y: 5 }, { x: 60, y: 40 }, { x: 30, y: 55 }],
    ];
    for (const line of traced) {
      const land = landOf({ widthM: 120, depthM: 100, boundary: line, gate: line[0], waterRunsTo: "SE", windFrom: "W" });
      expect(problemsOnLine(land, booksLayout(land)), JSON.stringify(line[0])).toEqual([]);
    }
    for (const area of [200, 1000, 3000, 10000, 40000]) {
      const o = organicLand("size", area, 1.4);
      const land = landOf({ ...o });
      expect(problemsOnLine(land, booksLayout(land)), `${area}`).toEqual([]);
    }
  });

  it("runs one row for each side of the line, with a gap at the gate and about a meter and a half of inset", () => {
    const land = softLand("seed-3");
    const line = land.boundary!;
    const layout = booksLayout(land);
    const rows = layout.filter((i) => i.role === "fence-tree" && i.row);
    expect(rows.length).toBeGreaterThanOrEqual(line.length - 2);
    for (const r of rows) {
      for (const e of [r.at!, r.row!]) {
        expect(offLine(e, line), r.label).toBeGreaterThan(0.8);
        expect(offLine(e, line), r.label).toBeLessThan(2.6);
      }
    }
    const gate = land.gate;
    for (const i of layout.filter((x) => x.role === "fence-tree" || x.role === "fence-shrub")) {
      for (const q of plantPoints({ id: "x", at: i.at, row: i.row, area: i.area, qty: i.qty })) expect(Math.hypot(q.x - gate.x, q.y - gate.y), i.label).toBeGreaterThan(1.9);
    }
    // a gap at the gate: nothing stands in the stretch around it
    const near = layout.filter((x) => x.role === "fence-tree").flatMap((x) => plantPoints({ id: "x", at: x.at, row: x.row, area: x.area, qty: x.qty })).filter((q) => Math.hypot(q.x - gate.x, q.y - gate.y) < 2.4);
    expect(near).toEqual([]);
  });

  it("alternates trees and shrubs the same way, names each stretch by where it lies, and never calls two the same", () => {
    const land = softLand("seed-3");
    const layout = booksLayout(land);
    const rows = layout.filter((i) => i.role === "fence-tree");
    for (const r of rows) {
      const k = layout.indexOf(r);
      const shrub = layout[k + 1];
      if (r.qty > 1) {
        expect(shrub.role, r.label).toBe("fence-shrub");
        expect(shrub.when).toBe("later");
        expect(shrub.qty).toBe(r.qty - 1);
      }
      expect(r.label, r.label).toMatch(/^the .+ along the (north|northeast|east|southeast|south|southwest|west|northwest) fence/);
      expect(r.when).toBe("day");
    }
    const labels = layout.map((i) => i.label);
    expect(new Set(labels).size).toBe(labels.length);
    // the first stretch is the first one after due north, so it begins the walk
    expect(rows[0].label).toMatch(/along the north fence/);
  });

  it("uses the line's own center and the books' relations: the open home quarter toward the sun, the pond toward the water, the family tree on the pole side, the forest across the land", () => {
    for (const seed of SEEDS.slice(0, 8)) {
      const land = softLand(seed);
      const p = plan(land, booksLayout(land));
      const c = landCenter(land);
      const one = (role: ItemRole) => by(p, role)[0];
      expect(one("mound").at!.x, seed).toBeCloseTo(c.x, 0);
      expect(one("mound").at!.y, seed).toBeCloseTo(c.y, 0);
      // the sun is south: house, garden and pond are on the southern half; the family tree is north of the mound
      for (const role of ["house", "garden", "pond"] as ItemRole[]) expect(one(role).at!.y, `${seed} ${role}`).toBeGreaterThan(c.y);
      expect(one("family-tree").at!.y, seed).toBeLessThan(one("mound").at!.y);
      // the water runs southeast: the pond is on that side, the garden is in view of the house
      expect(one("pond").at!.x + one("pond").at!.y, seed).toBeGreaterThan(c.x + c.y);
      expect(Math.hypot(one("house").at!.x - one("garden").at!.x, one("house").at!.y - one("garden").at!.y), seed).toBeLessThan(25);
      // the forest covers most of the land: a good share of the area is under groves
      const woods = by(p, "great-tree").reduce((n, i) => n + (i.area ? i.area.w * i.area.h : 0), 0);
      expect(woods / landArea(land), seed).toBeGreaterThan(0.2);
    }
  });

  it("makes its areas longer one way than the other, so they read as grown and not ruled", () => {
    for (const seed of SEEDS.slice(0, 6)) {
      const p = plan(softLand(seed), booksLayout(softLand(seed)));
      for (const role of ["garden", "pond"] as ItemRole[]) {
        const a = by(p, role)[0].area!;
        expect(Math.abs(a.w - a.h) / Math.max(a.w, a.h), `${seed} ${role}`).toBeGreaterThan(0.04);
      }
      // the groves are different sizes, never a row of equal boxes
      const sizes = by(p, "great-tree").map((i) => `${Math.round(i.area!.w)}x${Math.round(i.area!.h)}`);
      expect(new Set(sizes).size, seed).toBeGreaterThan(Math.floor(sizes.length / 2));
    }
  });

  it("keeps the counts in the old ranges", () => {
    for (const climate of CLIMATES) {
      for (const seed of SEEDS.slice(0, 5)) {
        const land = softLand(seed, { climate, zone: undefined });
        const p = plan(land, booksLayout(land));
        const c = plantCounts(p);
        expect(c.day, `${climate} ${seed}`).toBeLessThanOrEqual(350);
        expect(c.day, `${climate} ${seed}`).toBeGreaterThan(40);
        expect(by(p, "great-tree").reduce((n, i) => n + i.qty, 0), `${climate} ${seed}`).toBeGreaterThanOrEqual(25);
        expect(by(p, "great-tree").reduce((n, i) => n + i.qty, 0), `${climate} ${seed}`).toBeLessThanOrEqual(80);
        expect(by(p, "orchard").length, climate).toBeGreaterThanOrEqual(5);
        expect(by(p, "orchard").length, climate).toBeLessThanOrEqual(9);
        expect(by(p, "hives")[0].qty).toBe(2);
        expect(by(p, "work").map((i) => i.label)).toEqual(expect.arrayContaining(["cut the fence trench", "dig the pond"]));
      }
    }
  });

  it("lets no two tree crowns crowd, as the old layout did not, and the quiet notes stay quiet", () => {
    for (const climate of CLIMATES) {
      for (const seed of SEEDS.slice(0, 5)) {
        const land = softLand(seed, { climate, zone: undefined });
        const p = plan(land, booksLayout(land));
        const bad = landNotes(p).filter((n) => n.id.startsWith("overlap:") || n.id.startsWith("outside:"));
        expect(bad, `${climate} ${seed}`).toEqual([]);
        // crowns over the land stay under half of it, and none is wider than a third of the shorter side
        const crown = p.items.filter((i) => i.plantId && i.qty === 1 && !i.row && !i.area).reduce((n, i) => n + Math.PI * (matureCrown(i) / 2) ** 2, 0);
        expect(crown, `${climate} ${seed}`).toBeLessThanOrEqual(landArea(land) / 2);
        for (const i of p.items) if (ROLE_KIND_PLANT.has(i.role)) expect(matureCrown(i), i.label).toBeLessThanOrEqual(Math.min(land.widthM, land.depthM) / 3);
      }
    }
  });

  it("is the same every time, and gives another layout for another shape", () => {
    const land = softLand("seed-5");
    expect(JSON.stringify(booksLayout(land))).toBe(JSON.stringify(booksLayout(softLand("seed-5"))));
    expect(JSON.stringify(booksLayout(land))).not.toBe(JSON.stringify(booksLayout(softLand("seed-6"))));
  });

  it("writes only plain words: no dashes, no banned words, no exclamation marks, no wedding word in a land design", () => {
    const land = softLand("seed-7");
    const text = JSON.stringify(booksLayout(land).map((i) => [i.label, i.gift.note]));
    expect(text).not.toMatch(/[–—]/);
    expect(text).not.toContain("!");
    for (const w of BANNED) expect(text.toLowerCase(), w).not.toContain(w);
    const forLand = JSON.stringify(forLandDesignOf(booksLayout(land)).map((i) => i.label));
    expect(forLand).not.toMatch(/wedding|crown\b/);
  });

  it("honors a gate on the line, and finds the sunny side's nearest point when the gate is somewhere else", () => {
    const land = softLand("seed-8");
    const g = defaultGate(land);
    expect(offLine(g, land.boundary!)).toBeLessThan(0.15);
    expect(g.y).toBeGreaterThan(land.depthM * 0.7);
    // a gate somewhere on the western side stays there
    const west = land.boundary!.reduce((a, b) => (b.x < a.x ? b : a));
    const westGate = { x: west.x, y: west.y };
    const turned = { ...land, gate: westGate };
    const layout = booksLayout(turned);
    for (const i of layout.filter((x) => x.role === "fence-tree" || x.role === "fence-shrub")) {
      for (const q of plantPoints({ id: "x", at: i.at, row: i.row, area: i.area, qty: i.qty })) expect(Math.hypot(q.x - westGate.x, q.y - westGate.y), i.label).toBeGreaterThan(1.9);
    }
    // a gate far from the line is not a gate: the default is used
    const lost = booksLayout({ ...land, gate: landCenter(land) });
    expect(problemsOnLine({ ...land, gate: landCenter(land) }, lost)).toEqual([]);
  });
});

describe("the rest of the rules, on a land with a line", () => {
  const demo = demoDocs();

  it("walks every wedding day item once, along the line from the gate, then in to the mound", () => {
    for (const seed of SEEDS.slice(0, 6)) {
      const land = softLand(seed);
      const p = plan(land, booksLayout(land));
      const order = walkOrder(p);
      const day = p.items.filter((i) => i.when === "day" && i.at && !["well", "tank", "greywater", "blackwater", "compost", "habitat", "building", "zone", "creek", "swale", "path"].includes(i.role));
      expect(order.length, seed).toBe(day.length);
      expect(new Set(order).size, seed).toBe(order.length);
      expect(new Set(order)).toEqual(new Set(day.map((i) => i.id)));
      // the rows come first, ending with the family tree and the mound
      const rowIds = new Set(p.items.filter((i) => i.row && i.when === "day").map((i) => i.id));
      const firstNonRow = order.findIndex((id) => !rowIds.has(id));
      expect(order.slice(0, firstNonRow).every((id) => rowIds.has(id)), seed).toBe(true);
      expect(order.slice(-2)).toEqual([by(p, "family-tree")[0].id, by(p, "mound")[0].id]);
    }
  });

  it("runs the rows clockwise round the line from the gate", () => {
    const land = softLand("seed-9");
    const p = plan(land, booksLayout(land));
    const rows = walkOrder(p).filter((id) => p.items.find((i) => i.id === id)?.row);
    const c = landCenter(land);
    const angle = (q: Point) => Math.atan2(q.y - c.y, q.x - c.x);
    const gateA = angle(land.gate);
    const sweep = rows.map((id) => {
      const a = angle(p.items.find((i) => i.id === id)!.at!);
      return (((a - gateA) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    });
    // a clockwise run on the page has a growing angle, so the sweep rises, with at most one wrap
    let drops = 0;
    for (let k = 1; k < sweep.length; k++) if (sweep[k] < sweep[k - 1] - 0.35) drops++;
    expect(drops).toBeLessThanOrEqual(1);
  });

  it("answers the notes, the speech and the directions on an irregular land, with the center of area", () => {
    const land = softLand("seed-10");
    const p = plan(land, booksLayout(land));
    expect(landNotes(p).length).toBeLessThanOrEqual(8);
    const lines = speechLines(p, emptyDay(), []);
    expect(lines.length).toBe(walkOrder(p).length);
    for (const i of p.items) expect(walkTo(i, p).length).toBeGreaterThan(5);
    // the pond note reads the water against the center of area, not the middle of the frame
    const pond = by(p, "pond")[0];
    expect(landNotes(p).some((n) => n.id === "pond-high")).toBe(false);
    const away = { ...p, items: p.items.map((i) => (i.id === pond.id ? { ...i, at: { x: 2 * landCenter(land).x - pond.at!.x, y: 2 * landCenter(land).y - pond.at!.y } } : i)) };
    expect(landNotes(away).some((n) => n.id === "pond-high")).toBe(true);
  });

  it("reads the wind against the edge of the line, not the rectangle", () => {
    const land = softLand("seed-11", { windFrom: "W" });
    const p = plan(land, booksLayout(land));
    // the living fence on the windward side shields it, so no wind question is asked
    expect(landNotes(p).some((n) => n.id === "wind")).toBe(false);
    const bare = { ...p, items: p.items.filter((i) => i.role !== "fence-tree" && i.role !== "great-tree" && i.role !== "family-tree") };
    expect(landNotes(bare).some((n) => n.id === "wind")).toBe(true);
  });

  it("keeps the sample on the soft land with its labels, roles, quantities and gifts", () => {
    const items = demo.plan.items;
    const must: [string, ItemRole][] = [
      ["the apple by the garden", "orchard"],
      ["the apple by the sleeping place", "orchard"],
      ["the pear by the pond", "orchard"],
      ["the family cedar", "family-tree"],
      ["the birches along the north fence, west end", "fence-tree"],
    ];
    for (const [label, role] of must) {
      const it = items.find((i) => i.label === label);
      expect(it, label).toBeDefined();
      expect(it!.role).toBe(role);
      expect(it!.gift.open, label).toBe(true);
    }
    expect(items.find((i) => i.label === "the birches along the north fence, west end")!.qty).toBeGreaterThanOrEqual(21);
    expect(items.find((i) => i.role === "child-tree")!.id).toBe("i063");
    expect(items.find((i) => i.id === "i010")!.label).toBe("the apple by the garden");
    expect(items.find((i) => i.id === "i012")!.label).toBe("the pear by the pond");
  });
});

/** a pure fence of the books' own words; used to check the land design's wording */
const forLandDesignOf = (layout: ItemIn[]) => forLandDesignFn(layout);

describe("no line: the old layout is unchanged, to the byte", () => {
  it("gives the same layouts and gates as before for four sizes, six climates, both hemispheres and three turns", () => {
    const DIGESTS: Record<string, string> = {
      // these lands all say zone 6. Eggplant, okra, mung bean, sesame, melon and watermelon now begin at zone 7, so they left the
      // gardens' mixes in every climate but cold (whose layouts are unchanged to the byte). On the small lands a size limited pick
      // now keeps to the zone first, so a zone 6 Mediterranean, subtropical or arid yard no longer gets an olive or a macadamia
      // that zone 6 cannot hold. The cold, temperate and tropical trees did not move.
      "10x15": "ea67a3d7ef6edcb0",
      "30x40": "bf182b7c41ec7d10",
      // the small layouts name their pond "the wild pond"; the 70 by 70 and 100 by 100 layouts' words changed (the shrubs between the fence trees, and the first fall); nothing else did
      "70x70": "b263839d62cea5d9",
      "100x100": "ec057827e6b129c6",
    };
    // lane GROVE: every layout now ends with the family grove around the family tree. With the grove taken off the end,
    // each layout is the same to the byte as before (the digests above); the layout with it has the digests below.
    const WITH_GROVE: Record<string, string> = {
      "10x15": "ee36ca982d5e0b87",
      "30x40": "3aeaffcddc7cd114",
      "70x70": "b16db58102d7469b",
      "100x100": "b15f899de628dbf5",
    };
    for (const [w, d] of SIZES) {
      const all: string[] = [];
      const whole: string[] = [];
      for (const climate of CLIMATES) {
        for (const hemisphere of ["N", "S"] as const) {
          for (const upIs of ["N", "E", "SW"] as Compass[]) {
            const land = landOf({ widthM: w, depthM: d, climate, hemisphere, upIs, waterRunsTo: "SE", windFrom: "W", slopeFaces: hemisphere === "N" ? "S" : "N" });
            const layout = booksLayout(land);
            const last = layout[layout.length - 1];
            expect(last.role === "zone" && last.grove, `${w}x${d}: the grove comes last`).toBe(true);
            // the gift for the crown has a new name (the crown is woven by the one who sets it); under its old name every byte is the same
            const asBefore = (v: unknown) => JSON.stringify(v).replace('"the sweet-smelling grasses for the crown"', '"the crown"');
            all.push(asBefore([layout.slice(0, -1), defaultGate(land)]));
            whole.push(asBefore([layout, defaultGate(land)]));
          }
        }
      }
      expect(createHash("sha1").update(all.join("|")).digest("hex").slice(0, 16), `${w}x${d}`).toBe(DIGESTS[`${w}x${d}`]);
      expect(createHash("sha1").update(whole.join("|")).digest("hex").slice(0, 16), `${w}x${d} with the grove`).toBe(WITH_GROVE[`${w}x${d}`]);
    }
  });
});

describe("the winter shade and the scent notes", () => {
  const seen = { touchedBy: "a" as const, touchedAt: "2026-11-02T10:00:00.000Z" };
  const home = (windows?: Compass[]): Item => ({ id: "h1", role: "house", label: "the house", at: { x: 50, y: 60 }, area: { w: 6, h: 6 }, qty: 1, when: "day", gift: { open: false }, ...(windows ? { windows } : {}), ...seen }) as Item;
  const oak = (at: Point): Item => ({ id: "o1", role: "great-tree", plantId: "oak", label: "the oak", at, qty: 1, when: "day", gift: { open: false }, ...seen }) as Item;
  const world = (items: Item[], over: Partial<Land> = {}): Plan => ({ ...plan(landOf({ windFrom: "W", facts: { lat: 45, lon: 2, credit: "x", at: "2026-11-02T10:00:00.000Z" }, ...over }), []), items });

  it("says once, gently, that a grown tree would shade the house in winter, with the tree to look at", () => {
    const notes = landNotes(world([home(), oak({ x: 50, y: 75 })]));
    const n = notes.find((x) => x.id === "shade:o1")!;
    expect(n.itemId).toBe("o1");
    expect(n.tone).toBe("ask");
    expect(n.text).toMatch(/the oak would shade the house for .* on the shortest day/);
    expect(n.text).toMatch(/a spot a little farther away/);
    expect(notes.filter((x) => x.id.startsWith("shade:"))).toHaveLength(1);
  });

  it("says nothing when the tree's shadow falls away from the house", () => {
    expect(landNotes(world([home(), oak({ x: 50, y: 20 })])).some((x) => x.id.startsWith("shade:"))).toBe(false);
  });

  it("says a house with windows has nothing fragrant upwind, with the house to look at, and not when it has", () => {
    const notes = landNotes(world([home(["W"])]));
    const n = notes.find((x) => x.id === "scent:h1")!;
    expect(n.itemId).toBe("h1");
    expect(n.tone).toBe("ask");
    expect(n.text).toMatch(/breeze here comes from the west, and nothing fragrant stands upwind of the windows of the house/);
    expect(n.text).toMatch(/Sun, wind and water/);
    // no windows, no note
    expect(landNotes(world([home()])).some((x) => x.id.startsWith("scent:"))).toBe(false);
    // a lavender upwind of the window answers it
    const lavender = { id: "l1", role: "layer-plant", layer: 3, plantId: "lavender", label: "lavender", at: { x: 40, y: 60 }, qty: 1, when: "day", gift: { open: false }, ...seen } as Item;
    expect(landNotes(world([home(["W"]), lavender])).some((x) => x.id.startsWith("scent:"))).toBe(false);
    // and no wind to read, no note
    expect(landNotes(world([home(["W"])], { windFrom: undefined, facts: undefined })).some((x) => x.id.startsWith("scent:"))).toBe(false);
  });

  it("stays inside the cap of eight, in a calm voice, with at most two of the new notes", () => {
    const crowd: Item[] = [home(["W"]), oak({ x: 50, y: 75 }), oak({ x: 52, y: 78 }), ...Array.from({ length: 6 }, (_, k) => ({ ...oak({ x: 10 + k * 5, y: 10 }), id: `o${k + 5}`, plantId: "walnut" }) as Item)];
    for (const items of [crowd, [home(["W"]), oak({ x: 50, y: 75 })], []]) {
      const notes = landNotes(world(items));
      expect(notes.length).toBeLessThanOrEqual(8);
      expect(notes.filter((x) => x.id.startsWith("shade:") || x.id.startsWith("scent:")).length).toBeLessThanOrEqual(2);
      for (const x of notes.filter((n) => n.id.startsWith("shade:") || n.id.startsWith("scent:"))) {
        expect(x.text).not.toMatch(/[–—!]/);
        expect(x.text).not.toMatch(/wedding|bride|groom/i);
      }
    }
  });
});

describe("the shapes a person can pick for their land", () => {
  it("gives five different outlines that stay on the land, each the same for the same seed", async () => {
    const { LAND_SHAPES, landOutline, polyArea, shapeIsSoft, organicBoundary } = await import("../../shared/wedding/geometry");
    const seen = new Set<string>();
    for (const shape of LAND_SHAPES) {
      const a = landOutline(shape, 160, 117, "pick");
      expect(a).toEqual(landOutline(shape, 160, 117, "pick"));
      for (const p of a) {
        expect(p.x).toBeGreaterThanOrEqual(0);
        expect(p.x).toBeLessThanOrEqual(160);
        expect(p.y).toBeGreaterThanOrEqual(0);
        expect(p.y).toBeLessThanOrEqual(117);
      }
      seen.add(JSON.stringify(a));
      const share = polyArea(a) / (160 * 117);
      if (shape === "square") expect(share).toBe(1);
      else expect(share).toBeGreaterThan(0.4);
      expect(shapeIsSoft(shape)).toBe(shape !== "square");
    }
    expect(seen.size).toBe(5);
    expect(landOutline("oblong", 160, 117, "pick")).toEqual(organicBoundary(160, 117, "pick"));
    // an oval is calmer than a coast: its corners keep closer to one distance from the middle
    const spread = (pts: { x: number; y: number }[]) => {
      const r = pts.map((p) => Math.hypot((p.x - 80) / 80, (p.y - 58.5) / 58.5));
      return Math.max(...r) - Math.min(...r);
    };
    expect(spread(landOutline("oval", 160, 117, "pick"))).toBeLessThan(spread(landOutline("coast", 160, 117, "pick")));
  });
});
