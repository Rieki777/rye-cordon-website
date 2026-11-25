/*
 * The rules of the land: the starter layout for every climate, hemisphere and
 * size, the quiet notes, the walk and speech order, the stake numbers, the
 * walking directions, the planting window and the eve checklist.
 */

import { describe, expect, it } from "vitest";
import { matureCrown, plantPoints } from "../../shared/wedding/geometry";
import {
  LAYOUT_KEY,
  booksLayout,
  companionsFor,
  defaultGate,
  eveList,
  itemsFromLayout,
  landNotes,
  leftToClaim,
  plantCounts,
  plantingWindow,
  plantsFor,
  rowShares,
  speechLines,
  speechMinutes,
  speechOrder,
  spotNumbers,
  walkOrder,
  walkTo,
  type ClaimLike,
} from "../../shared/wedding/land";
import { PLANTS, plantById } from "../../shared/wedding/plants";
import { itemIn, type ItemIn } from "../../shared/wedding/steps";
import type { Climate, Compass, Day, Item, ItemRole, Land, Plan, Point } from "../../shared/wedding/types";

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
    expect(by(p, "craft").map((i) => i.label)).toEqual(expect.arrayContaining(["the crown", "the embroidered shirt or dress"]));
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
      if (["house", "garden", "mound"].includes(i.role)) expect(i.gift.open, i.role).toBe(false);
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
    const expected = p.items.filter((i) => i.when === "day" && i.at).map((i) => i.id);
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
    expect(lines.find((l) => l.itemId === pond.id)!.text).toBe(`Here, ${pond.label}.`);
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
    expect(keys).toEqual(["stakes", "holes", "trench", "water", "branches", "mound", "soak", "print"]);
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
    expect(keys).toEqual(["stakes", "holes", "water", "branches", "print"]);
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
