/*
 * Wind and scent: which windows the breeze comes through, where scented plants
 * would send their fragrance in (upwind, 5 to 25 meters, on the land, with the
 * plants of the climate spread across the seasons), and where a windbreak would
 * shelter a house from the cold wind without shading it in winter.
 */

import { describe, expect, it } from "vitest";
import { onTheLand } from "../../shared/wedding/geometry";
import { compassVector } from "../../shared/wedding/land";
import { plantById } from "../../shared/wedding/plants";
import { bloomWords, scentPlan, scentPlants, windbreakPlants, windShelter, warmWind, coldWind } from "../../shared/wedding/scent";
import { winterShade } from "../../shared/wedding/sun";
import type { Climate, Compass, Item, Land, PlaceFacts, Point } from "../../shared/wedding/types";

const FACTS = (lat: number, over: Partial<PlaceFacts> = {}): PlaceFacts => ({ lat, lon: 2.4, credit: "x", at: "2026-11-25T10:00:00.000Z", ...over });

function land(over: Partial<Land> = {}): Land {
  return { mode: "have", widthM: 100, depthM: 100, hemisphere: "N", climate: "temperate", upIs: "N", gate: { x: 50, y: 100 }, places: [], ...over };
}

let n = 0;
function item(role: Item["role"], at: Point, over: Partial<Item> = {}): Item {
  return { id: `i${++n}`, role, label: role === "house" ? "the house" : role, at, qty: 1, when: "day", ...over } as Item;
}

const wind = (l: Land) => compassVector(l.windFrom as Compass, l.upIs);
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

describe("the scented plants of a climate", () => {
  it("are the library's own, of the land's climate, three or four, across the seasons", () => {
    for (const climate of ["cold", "temperate", "mediterranean", "subtropical", "arid"] as Climate[]) {
      const ps = scentPlants({ climate });
      expect(ps.length, climate).toBeGreaterThanOrEqual(3);
      expect(ps.length, climate).toBeLessThanOrEqual(4);
      for (const p of ps) {
        expect(p.jobs).toContain("scent");
        expect(p.climates).toContain(climate);
      }
      const seasons = new Set(ps.map((p) => p.colors.blossomSeason ?? "warm"));
      expect(seasons.size, `${climate}: ${[...seasons]}`).toBeGreaterThanOrEqual(2);
    }
  });
  it("spreads a temperate land over spring, summer and more", () => {
    const ps = scentPlants({ climate: "temperate" });
    const seasons = ps.map((p) => p.colors.blossomSeason);
    expect(seasons).toContain("spring");
    expect(seasons).toContain("summer");
    expect(new Set(ps.map((p) => p.layer)).size).toBeGreaterThanOrEqual(2);
  });
  it("keeps to the zone when it is known, and still answers a tropical land from what the library has", () => {
    const warm = scentPlants({ climate: "mediterranean", zone: 9 });
    for (const p of warm) expect(9).toBeGreaterThanOrEqual(p.zones[0]);
    expect(scentPlants({ climate: "tropical" }).length).toBeGreaterThanOrEqual(2);
  });
  it("puts the low ones first and the tall ones last", () => {
    const hs = scentPlants({ climate: "temperate" }).map((p) => p.heightM);
    expect(hs).toEqual([...hs].sort((a, b) => a - b));
  });
  it("says when each blooms in a few plain words", () => {
    expect(bloomWords(plantById("lavender")!)).toBe("lavender through summer");
    expect(bloomWords(plantById("jasmine")!)).toBe("jasmine through the warm nights");
    expect(bloomWords(plantById("lilac")!)).toBe("lilac in spring");
    expect(bloomWords(plantById("lemongrass")!)).toBe("lemongrass through the warm months");
  });
});

describe("the scent plan", () => {
  const house = item("house", { x: 50, y: 50 }, { area: { w: 10, h: 8 }, windows: ["SW", "S", "NE"] });
  const l = land({ windFrom: "SW" });

  it("finds the window the breeze comes through and spots upwind of it, 5 to 25 meters out, on the land", () => {
    const plan = scentPlan({ land: l, items: [house] });
    expect(plan.ok).toBe(true);
    expect(plan.windFrom).toBe("SW");
    const s = plan.suggestions[0];
    expect(s.kind).toBe("scent");
    expect(s.itemId).toBe(house.id);
    expect(s.windowSide).toBe("SW");
    expect(s.alsoSides).toContain("S");
    expect(s.spots.length).toBeGreaterThanOrEqual(3);
    const w = wind(l);
    for (const sp of s.spots) {
      const v = { x: sp.at.x - s.windowAt.x, y: sp.at.y - s.windowAt.y };
      expect(dist(sp.at, s.windowAt), sp.name).toBeGreaterThanOrEqual(4.5);
      expect(dist(sp.at, s.windowAt), sp.name).toBeLessThanOrEqual(26);
      // upwind: the same side of the window the wind comes from
      expect((v.x * w.x + v.y * w.y) / Math.hypot(v.x, v.y), sp.name).toBeGreaterThan(0.7);
      expect(onTheLand(l, sp.at)).toBe(true);
    }
    // on the map the southwest is down and to the left of the house
    expect(s.windowAt.x).toBeLessThan(50);
    expect(s.windowAt.y).toBeGreaterThan(50);
  });

  it("chooses the plants of the climate across the seasons and says so in a plain, modest sentence", () => {
    const s = scentPlan({ land: l, items: [house] }).suggestions[0];
    expect(s.plantIds.length).toBeGreaterThanOrEqual(3);
    const seasons = new Set<string>();
    for (const id of s.plantIds) {
      const p = plantById(id)!;
      expect(p.jobs).toContain("scent");
      expect(p.climates).toContain("temperate");
      seasons.add(p.colors.blossomSeason ?? "warm");
    }
    expect(seasons.size).toBeGreaterThanOrEqual(2);
    expect(s.sentence).toMatch(/^On most days the breeze here comes from the southwest/);
    expect(s.sentence).toMatch(/southwest windows of the house/);
    expect(s.sentence).toMatch(/lavender through summer|lilac in spring/);
    expect(s.honest).toMatch(/place to start/);
    expect(s.sentence).not.toMatch(/[–—]/);
    // low plants stand nearer the window than tall ones
    const d = s.spots.map((sp) => sp.distanceM);
    expect(d).toEqual([...d].sort((a, b) => a - b));
  });

  it("uses the open data's wind when the land has none of its own", () => {
    const bare = land({ facts: FACTS(48.9, { windFrom: "W" }) });
    expect(warmWind(bare)).toBe("W");
    expect(warmWind(land({ windFrom: "N", facts: FACTS(48.9, { windFrom: "W" }) }))).toBe("N");
    const plan = scentPlan({ land: bare, items: [house] });
    expect(plan.windFrom).toBe("W");
    expect(plan.suggestions[0].windowSide).toBe("SW");
  });

  it("follows the top of the map: the same wind and window put the spots on another side", () => {
    const flipped = land({ windFrom: "SW", upIs: "S" });
    const s = scentPlan({ land: flipped, items: [house] }).suggestions[0];
    expect(s.windowAt.y).toBeLessThan(50); // with south at the top, southwest is up and to the right
    expect(s.windowAt.x).toBeGreaterThan(50);
    for (const sp of s.spots) expect(sp.at.y).toBeLessThan(s.windowAt.y + 1);
  });

  it("stays inside a drawn property line", () => {
    const boundary = [{ x: 20, y: 30 }, { x: 80, y: 25 }, { x: 85, y: 75 }, { x: 40, y: 80 }, { x: 15, y: 60 }];
    const tight = land({ windFrom: "SW", boundary });
    const s = scentPlan({ land: tight, items: [house] }).suggestions[0];
    expect(s.spots.length).toBeGreaterThan(0);
    for (const sp of s.spots) expect(onTheLand(tight, sp.at)).toBe(true);
  });

  it("keeps clear of what already stands there, and says what already scents the window", () => {
    const pond = item("pond", { x: 40, y: 62 }, { area: { w: 14, h: 10 } });
    const lav = item("layer-plant", { x: 36, y: 66 }, { plantId: "lavender", label: "the lavender", layer: 4 });
    const s = scentPlan({ land: l, items: [house, pond, lav] }).suggestions[0];
    for (const sp of s.spots) {
      expect(Math.abs(sp.at.x - 40) > 7 || Math.abs(sp.at.y - 62) > 5).toBe(true);
    }
    expect(s.existing).toHaveLength(1);
    expect(s.existing[0].itemId).toBe(lav.id);
    expect(s.existing[0].sentence).toMatch(/already stands upwind/);
    expect(s.sentence).toContain("already stands upwind");
    // a scented plant behind the house, or a plain one, is not counted
    const behind = item("layer-plant", { x: 62, y: 38 }, { plantId: "lavender", label: "back lavender", layer: 4 });
    const oak = item("great-tree", { x: 38, y: 64 }, { plantId: "oak", label: "the oak" });
    expect(scentPlan({ land: l, items: [house, behind, oak] }).suggestions[0].existing).toEqual([]);
  });

  it("counts a scented plant in a garden's mix", () => {
    const bed = item("garden", { x: 36, y: 66 }, { area: { w: 6, h: 5 }, mix: ["lavender", "carrot"], label: "the herb bed" });
    const s = scentPlan({ land: l, items: [house, bed] }).suggestions[0];
    expect(s.existing[0].sentence).toMatch(/lavender in the herb bed/);
  });

  it("with no windows set gives a gentle invitation and no plan", () => {
    const bare = item("house", { x: 50, y: 50 }, { area: { w: 10, h: 8 } });
    const plan = scentPlan({ land: l, items: [bare] });
    expect(plan.ok).toBe(false);
    expect(plan.suggestions).toEqual([]);
    expect(plan.invite).toMatch(/Tell me which sides of your house have windows that open/);
    const none = scentPlan({ land: l, items: [item("house", { x: 50, y: 50 }, { windows: [] })] });
    expect(none.ok).toBe(false);
    expect(none.invite).toMatch(/windows/);
  });

  it("with no house on the map invites a house, and with no wind invites a look-up", () => {
    const noHouse = scentPlan({ land: l, items: [item("pond", { x: 50, y: 50 })] });
    expect(noHouse.ok).toBe(false);
    expect(noHouse.invite).toMatch(/Put a house on the map/);
    const noWind = scentPlan({ land: land(), items: [house] });
    expect(noWind.ok).toBe(false);
    expect(noWind.suggestions).toEqual([]);
    expect(noWind.invite).toMatch(/which way the wind usually blows/);
  });

  it("is honest when no window faces the breeze", () => {
    const sheltered = item("house", { x: 50, y: 50 }, { area: { w: 10, h: 8 }, windows: ["NE"] });
    const s = scentPlan({ land: l, items: [sheltered] }).suggestions[0];
    expect(s.sentence).toMatch(/none of the windows I know about face into it/);
    expect(s.windowSide).toBe("NE");
  });

  it("works in a warm climate and in the southern half of the world", () => {
    const south = land({ hemisphere: "S", climate: "subtropical", windFrom: "SE", facts: FACTS(-33.9) });
    const s = scentPlan({ land: south, items: [item("house", { x: 50, y: 50 }, { area: { w: 10, h: 8 }, windows: ["SE", "NW"] })] }).suggestions[0];
    expect(s.windowSide).toBe("SE");
    for (const id of s.plantIds) expect(plantById(id)!.climates).toContain("subtropical");
  });

  it("covers every building with windows, each its own suggestion", () => {
    const shed = item("building", { x: 20, y: 20 }, { area: { w: 5, h: 4 }, windows: ["W"], label: "the studio" });
    const plan = scentPlan({ land: l, items: [house, shed] });
    expect(plan.suggestions.map((x) => x.label)).toEqual(["the house", "the studio"]);
  });
});

describe("the cold wind", () => {
  it("is the open data's cooler-month wind, else the land's own", () => {
    expect(coldWind(land({ windFrom: "SW", facts: FACTS(45, { winterWindFrom: "N" }) }))).toEqual({ from: "N", cooler: true });
    expect(coldWind(land({ windFrom: "SW" }))).toEqual({ from: "SW", cooler: false });
    expect(coldWind(land())).toBeUndefined();
  });
  it("picks windbreak plants of the climate, evergreens and taller first", () => {
    const ps = windbreakPlants({ climate: "mediterranean" });
    expect(ps.length).toBeGreaterThan(0);
    for (const p of ps) expect(p.jobs).toContain("windbreak");
    expect(ps[0].evergreen).toBe(true);
  });
});

describe("shelter from the cold wind", () => {
  const home = item("house", { x: 50, y: 60 }, { area: { w: 10, h: 8 } });

  it("puts a windbreak upwind of the house, on the land, and says it clears the winter sun", () => {
    const l = land({ facts: FACTS(45, { winterWindFrom: "N" }) });
    const plan = windShelter({ land: l, items: [home] });
    expect(plan.ok).toBe(true);
    const s = plan.suggestions[0];
    expect(s.kind).toBe("windbreak");
    expect(s.windFrom).toBe("N");
    expect(s.protects).toContain(home.id);
    expect(s.line!.length).toBeGreaterThanOrEqual(3);
    for (const p of s.line!) {
      expect(onTheLand(l, p)).toBe(true);
      expect(p.y).toBeLessThan(60); // north of the house
    }
    expect(s.clearOfWinterSun).toBe(true);
    expect(s.plantIds.length).toBeGreaterThan(0);
    for (const id of s.plantIds) expect(plantById(id)!.jobs).toContain("windbreak");
    expect(s.sentence).toMatch(/cooler months the wind here most often comes from the north/);
    expect(s.sentence).toMatch(/winter noon sun should still get past it/);
    expect(s.honest).toMatch(/Something to consider/);
    expect(s.sentence).not.toMatch(/[–—]/);
  });

  it("never draws a windbreak that shades the house at noon on the shortest day", () => {
    for (const from of ["N", "NE", "E", "SE", "S", "SW", "W", "NW"] as Compass[]) {
      const l = land({ facts: FACTS(45, { winterWindFrom: from }) });
      const s = windShelter({ land: l, items: [home] }).suggestions[0];
      if (!s.line) {
        expect(s.clearOfWinterSun, from).toBe(false);
        continue;
      }
      const tree = plantById(s.plantIds[0])!;
      for (const p of s.line) {
        expect(onTheLand(l, p), from).toBe(true);
        expect(winterShade({ at: p, heightM: tree.heightM, crownM: tree.crownM }, home.at as Point, 45).shades, `${from} ${JSON.stringify(p)}`).toBe(false);
      }
    }
  });

  it("is about the south in the southern half of the world: wind from the north is the warm wind, wind from the south the cold", () => {
    const l = land({ hemisphere: "S", facts: FACTS(-40, { winterWindFrom: "S" }) });
    const s = windShelter({ land: l, items: [home] }).suggestions[0];
    expect(s.line).toBeTruthy();
    for (const p of s.line!) expect(p.y).toBeGreaterThan(60); // south is down the map, upwind of the house
  });

  it("shelters a garden downwind of the same line, too", () => {
    const l = land({ facts: FACTS(45, { winterWindFrom: "N" }) });
    const bed = item("garden", { x: 50, y: 72 }, { area: { w: 8, h: 5 }, label: "the garden" });
    const plan = windShelter({ land: l, items: [home, bed] });
    expect(plan.suggestions).toHaveLength(1);
    expect(plan.suggestions[0].protects).toEqual([home.id, bed.id]);
  });

  it("stays inside a drawn property line", () => {
    const boundary = [{ x: 10, y: 10 }, { x: 90, y: 15 }, { x: 92, y: 90 }, { x: 15, y: 88 }];
    const l = land({ boundary, facts: FACTS(45, { winterWindFrom: "N" }) });
    const s = windShelter({ land: l, items: [home] }).suggestions[0];
    for (const p of s.line ?? []) expect(onTheLand(l, p)).toBe(true);
  });

  it("with no house or garden, or no wind, gives an invitation and no plan", () => {
    const none = windShelter({ land: land({ windFrom: "N" }), items: [] });
    expect(none.ok).toBe(false);
    expect(none.invite).toMatch(/Put a house or a garden on the map/);
    const calm = windShelter({ land: land(), items: [home] });
    expect(calm.ok).toBe(false);
    expect(calm.invite).toMatch(/which way the cold wind blows/);
    expect(calm.suggestions).toEqual([]);
  });

  it("is honest on land with no room for a tall line, and offers a low hedge instead", () => {
    const l = land({ widthM: 24, depthM: 24, facts: FACTS(45, { winterWindFrom: "S" }) });
    const little = item("house", { x: 12, y: 12 }, { area: { w: 8, h: 6 } });
    const s = windShelter({ land: l, items: [little] }).suggestions[0];
    expect(s.line).toBeUndefined();
    expect(s.clearOfWinterSun).toBe(false);
    expect(s.sentence).toMatch(/could not find a spot/);
    expect(s.sentence).toMatch(/low hedge/);
  });

  it("says it is guessing at the sun when there is no place", () => {
    const l = land({ windFrom: "N" });
    const s = windShelter({ land: l, items: [home] }).suggestions[0];
    expect(s.sentence).toMatch(/guessing at the winter sun/);
  });
});
