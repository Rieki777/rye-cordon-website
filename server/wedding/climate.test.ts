/*
 * Every plant the app suggests fits the land's climate and zone. For each
 * climate, with no zone and with a few real ones, every suggestion surface
 * (the layer hints, the palette, the naming sheet, the garden mixes, the guild
 * offers, the wholeness next steps, the scent and windbreak picks, the
 * starters and the books' layout) offers only plants that suit the land, and
 * never an empty list. A person can still place any plant by typing its name:
 * nothing here takes a plant out of the library.
 */

import { describe, expect, it } from "vitest";
import { paletteFor, plantsForLayerHere, startLayout, swapChoices } from "../../client/src/components/wedding/plan/helpers";
import { guildFor } from "../../shared/wedding/guilds";
import { plantsFor } from "../../shared/wedding/land";
import { PLANTS, layerHint, layerHintPlants, plantById, suitsHere, withZone, zoneHere } from "../../shared/wedding/plants";
import { polycultureFor, youngForestMix } from "../../shared/wedding/polyculture";
import { scentPlants, windbreakPlants } from "../../shared/wedding/scent";
import { STARTERS, starterLand } from "../../shared/wedding/starters";
import { LAYERS, type Climate, type Item, type ItemRole, type Land, type Plan } from "../../shared/wedding/types";
import { wholeness } from "../../shared/wedding/wholeness";

/** each climate with no zone (its usual one is assumed), and with zones a real land of that climate has */
const TABLE: [Climate, (number | undefined)[]][] = [
  ["cold", [undefined, 3, 4, 5]],
  ["temperate", [undefined, 5, 6, 7, 8]],
  ["mediterranean", [undefined, 8, 9, 10]],
  ["subtropical", [undefined, 8, 9, 10]],
  ["tropical", [undefined, 10, 11, 12]],
  ["arid", [undefined, 8, 9, 10]],
];

/** plants that want warmth a cold or cool temperate garden (zone 6 and colder) does not have */
const NOT_FOR_COLD = ["tea", "mango", "papaya", "coffee", "taro", "malabar-spinach", "passion-fruit", "lemongrass", "sweet-potato", "ginger", "okra", "eggplant", "melon", "watermelon", "sesame", "mung-bean", "jasmine", "banana", "avocado"];
/** plants of the cold and temperate north that a lowland tropical garden does not suit */
const NOT_FOR_TROPICS = ["apple", "siberian-cedar", "pear", "sour-cherry", "currant", "gooseberry", "rhubarb", "walnut", "oak"];

function landOf(climate: Climate, zone: number | undefined): Land {
  return { mode: "have", widthM: 40, depthM: 30, hemisphere: "N", climate, ...(zone != null ? { zone } : {}), upIs: "N", windFrom: "W", gate: { x: 20, y: 30 }, places: [] };
}

let n = 0;
const item = (over: Partial<Item>): Item => ({ id: `c${++n}`, role: "layer-plant", label: "a plant", at: { x: 20, y: 15 }, qty: 1, when: "later", gift: { open: false }, touchedBy: "a", touchedAt: "2026-11-25T10:00:00.000Z", ...over }) as Item;
const planOf = (land: Land, items: Item[]): Plan => ({ kind: "land", land, items }) as unknown as Plan;

/** every surface's suggestions for this land, each as a named list of plant ids */
function surfaces(land: Land): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const l of LAYERS) {
    out[`hint ${l.key}`] = layerHintPlants(l.id, land).map((p) => p.id);
    out[`naming sheet ${l.key}`] = plantsForLayerHere(l.id, land).map((p) => p.id);
  }
  for (const g of paletteFor(land, "land")) {
    const ids = g.entries.flatMap((e) => (e.choice.kind === "plant" ? [e.choice.plantId] : []));
    if (ids.length) out[`palette ${g.id}`] = ids;
  }
  for (const role of ["great-tree", "orchard", "fence-tree", "fence-shrub", "berry", "groundcover"] as ItemRole[]) out[`swap ${role}`] = swapChoices({ role }, land).map((p) => p.id);
  out.polyculture = polycultureFor(land).ids;
  out["small polyculture"] = polycultureFor(land, { areaM2: 12 }).ids;
  out["young forest, sunny"] = youngForestMix(land, [], 0).ids;
  // young trees close together, so the mix moves to the plants that take shade
  const fruit = plantsFor("orchard", withZone(land))[0];
  const tree = plantsFor("great-tree", withZone(land))[0];
  const grove = [0, 1, 2, 3].map((k) => item({ role: "orchard", plantId: fruit.id, at: { x: 10 + (k % 2) * 3, y: 10 + Math.floor(k / 2) * 3 } }));
  out["young forest, shaded"] = youngForestMix(land, grove, 20).ids;
  for (const center of [item({ role: "orchard", plantId: fruit.id }), item({ role: "great-tree", plantId: tree.id })]) {
    const g = guildFor(center, land);
    if (g) out[`guild of ${center.plantId}`] = g.slots.flatMap((s) => s.candidates);
  }
  // wholeness on an empty land, on a land with one fruit tree, and with a row of annuals
  const plans = [
    planOf(land, []),
    planOf(land, [item({ role: "orchard", plantId: fruit.id })]),
    planOf(land, [item({ role: "orchard", plantId: fruit.id }), item({ role: "layer-plant", plantId: PLANTS.find((p) => suitsHere(p, land) && p.life === "annual" && p.harvest.length > 0)!.id, row: { x: 30, y: 15 }, qty: 12 })]),
  ];
  out.wholeness = plans.flatMap((p) => wholeness(p).flatMap((g) => g.suggests ?? []));
  out.scent = scentPlants(land).map((p) => p.id);
  out.windbreak = windbreakPlants(land).map((p) => p.id);
  for (const s of STARTERS) {
    if (s.id === "bare") continue;
    const items = s.itemsFor(starterLand(s, land.climate, land.zone));
    out[`starter ${s.id}`] = items.flatMap((i) => [...(i.plantId ? [i.plantId] : []), ...(i.mix ?? [])]);
  }
  out["the books' layout"] = startLayout({ ...land, widthM: 100, depthM: 100, gate: { x: 50, y: 100 } }, "land").flatMap((i) => [...(i.plantId ? [i.plantId] : []), ...(i.mix ?? [])]);
  return out;
}

describe("every plant the app suggests suits the land", () => {
  for (const [climate, zones] of TABLE) {
    for (const zone of zones) {
      it(`${climate}, ${zone == null ? "no zone" : `zone ${zone}`}`, () => {
        const land = landOf(climate, zone);
        const all = surfaces(land);
        for (const [surface, ids] of Object.entries(all)) {
          // the swap select may come up empty for a role nothing in the library fills at this zone (a ground cover at zone 10): the panel then hides it and the person types a name
          if (!surface.startsWith("swap")) expect(ids.length, `${surface} is empty`).toBeGreaterThan(0);
          const wrong = ids.filter((id) => !suitsHere(plantById(id)!, land));
          expect(wrong, `${surface} offers plants that do not suit ${climate} zone ${zoneHere(land)}`).toEqual([]);
        }
        const offered = new Set(Object.values(all).flat());
        if ((climate === "cold" || climate === "temperate") && zoneHere(land) <= 6) expect(NOT_FOR_COLD.filter((id) => offered.has(id))).toEqual([]);
        if (climate === "tropical") expect(NOT_FOR_TROPICS.filter((id) => offered.has(id))).toEqual([]);
        for (const l of LAYERS) expect(layerHint(l.id, land), l.key).toMatch(/^[A-Z][^,]*(, [^,]+)*$/);
      });
    }
  }

  it("names temperate and tropical plants in the hints, each for its own land", () => {
    const temperate = landOf("temperate", 6);
    expect(layerHint(1, temperate)).toBe("Walnut, sweet chestnut, oak, linden");
    expect(layerHint(9, temperate)).toBe("Watercress, cattail, arrowhead, wild rice");
    const tropical = landOf("tropical", undefined);
    expect(layerHint(1, tropical)).toBe("Mango, breadfruit, tamarind, ceiba");
    expect(layerHint(2, tropical)).not.toMatch(/apple|pear|cherry|plum/i);
  });

  it("keeps a warm temperate garden's summer annuals for the zones with the summer for them", () => {
    // okra, eggplant and melon are fine as summer annuals at zone 7 and up
    const warm = new Set(polycultureFor(landOf("temperate", 8)).ids.concat(youngForestMix(landOf("temperate", 8), [], 0).ids));
    const cool = new Set(polycultureFor(landOf("temperate", 6)).ids.concat(youngForestMix(landOf("temperate", 6), [], 0).ids));
    for (const id of ["okra", "eggplant", "melon", "sesame", "mung-bean"]) expect(cool.has(id), id).toBe(false);
    expect(["okra", "eggplant", "melon", "sesame", "mung-bean", "watermelon"].some((id) => warm.has(id))).toBe(true);
  });

  it("leans on food that stores through winter in the cold and temperate mixes", () => {
    for (const land of [landOf("cold", undefined), landOf("temperate", 6)]) {
      const mix = polycultureFor(land);
      expect(mix.keeps, land.climate).toBeGreaterThanOrEqual(10);
      expect(mix.ids.filter((id) => plantById(id)!.keeps && plantById(id)!.harvest.includes("autumn")).length, land.climate).toBeGreaterThanOrEqual(5);
    }
  });

  it("takes no plant out of the library", () => {
    for (const id of NOT_FOR_COLD.concat(NOT_FOR_TROPICS)) expect(plantById(id), id).toBeDefined();
  });
});
