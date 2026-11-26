/*
 * A hand-made hectare for the map tests and for looking at the map by eye:
 * four fence rows of 60, three groves, berries, a pond, a house, a garden,
 * a mound, a family tree, six fruit trees, hives, a gazebo and more.
 */

import type { ClaimInfo, Pin } from "../../client/src/components/wedding/map/LandMap";
import type { Item, ItemRole, Layer, Plan, Point } from "../../shared/wedding/types";

let n = 0;
function item(id: string, role: ItemRole, over: Partial<Item> & { at: Point }): Item {
  n++;
  return {
    id,
    role,
    label: over.label ?? `the ${id}`,
    qty: 1,
    when: "day",
    gift: { open: true },
    touchedBy: "a",
    touchedAt: "2026-11-01T00:00:00Z",
    ...over,
  };
}

export function fixtureItems(): Item[] {
  return [
    item("fence-n", "fence-tree", { plantId: "birch", at: { x: 4, y: 3 }, row: { x: 96, y: 3 }, qty: 60, label: "the north fence" }),
    item("fence-e", "fence-shrub", { plantId: "lilac", at: { x: 97, y: 7 }, row: { x: 97, y: 95 }, qty: 60, label: "the east fence" }),
    item("fence-s", "fence-tree", { plantId: "birch", at: { x: 96, y: 97 }, row: { x: 4, y: 97 }, qty: 60, label: "the south fence" }),
    item("fence-w", "fence-shrub", { plantId: "raspberry", at: { x: 3, y: 95 }, row: { x: 3, y: 7 }, qty: 60, label: "the west fence" }),
    item("oaks", "great-tree", { plantId: "oak", at: { x: 30, y: 28 }, area: { w: 30, h: 24 }, qty: 26, label: "the oak grove" }),
    item("cedars", "great-tree", { plantId: "siberian-cedar", at: { x: 22, y: 76 }, area: { w: 24, h: 22 }, qty: 24, label: "the cedar grove" }),
    item("birches", "great-tree", { plantId: "birch", at: { x: 72, y: 22 }, area: { w: 30, h: 22 }, qty: 28, label: "the birch grove" }),
    item("berries", "berry", { plantId: "raspberry", at: { x: 14, y: 50 }, area: { w: 10, h: 14 }, qty: 22, label: "the berry patch" }),
    item("comfrey", "groundcover", { plantId: "comfrey", at: { x: 58, y: 40 }, area: { w: 8, h: 6 }, qty: 12, label: "the comfrey" }),
    item("pond", "pond", { at: { x: 74, y: 68 }, area: { w: 16, h: 13 }, qty: 1, label: "the pond" }),
    item("house", "house", { at: { x: 80, y: 86 }, label: "the house" }),
    item("garden", "garden", { at: { x: 62, y: 86 }, area: { w: 12, h: 9 }, label: "the garden" }),
    item("mound", "mound", { at: { x: 50, y: 52 }, label: "the mound" }),
    item("family", "family-tree", { plantId: "siberian-cedar", at: { x: 44, y: 44 }, label: "the family tree" }),
    item("apple1", "orchard", { plantId: "apple", at: { x: 58, y: 56 }, label: "the apple by the path" }),
    item("pear1", "orchard", { plantId: "pear", at: { x: 66, y: 53 }, label: "the pear by the pond" }),
    item("apple2", "orchard", { plantId: "apple", at: { x: 56, y: 66 } }),
    item("pear2", "orchard", { plantId: "pear", at: { x: 88, y: 55 } }),
    item("apple3", "orchard", { plantId: "apple", at: { x: 88, y: 68 } }),
    item("pear3", "orchard", { plantId: "pear", at: { x: 56, y: 78 }, when: "later", round: "First anniversary" }),
    item("hives", "hives", { at: { x: 12, y: 28 }, qty: 3, label: "the hives" }),
    item("gazebo", "gazebo", { at: { x: 38, y: 70 }, label: "the gazebo" }),
    item("sleep", "sleep-shelter", { at: { x: 36, y: 84 }, label: "the summer sleeping place" }),
    item("bath", "bath", { at: { x: 86, y: 44 }, label: "the clay bath house" }),
    item("hens", "hens", { at: { x: 14, y: 64 }, label: "the hens" }),
    item("goats", "goats", { at: { x: 92, y: 30 }, label: "the goats" }),
    item("mystery", "orchard", { plantId: "not-in-the-library", at: { x: 46, y: 70 }, label: "a plum from a friend" }),
    item("custom", "fence-shrub", { custom: { name: "Sea buckthorn", crownM: 3, heightM: 4 }, at: { x: 40, y: 12 }, label: "the buckthorn" }),
    item("child", "child-tree", { plantId: "oak", at: { x: 52, y: 32 }, label: "Anna's oak", childName: "Anna" }),
  ];
}

export function fixturePlan(): {
  plan: Plan;
  spots: Record<string, number>;
  claimed: Record<string, ClaimInfo>;
  planted: string[];
  pins: Pin[];
} {
  const items = fixtureItems();
  const plan = {
    v: 1,
    id: "fixture",
    createdAt: "2026-11-01T00:00:00Z",
    updatedAt: "2026-11-01T00:00:00Z",
    couple: { seats: { a: { word: "God", joined: true }, b: { word: "Goddess", joined: true } } },
    land: {
      mode: "have",
      widthM: 100,
      depthM: 100,
      hemisphere: "N",
      climate: "temperate",
      upIs: "N",
      gate: { x: 50, y: 98 },
      places: [],
    },
    items,
    notes: [],
    elders: { suggestions: [] },
    settings: { showNames: true, speakers: ["a", "b"], crowning: "each", familyDay: "08-29", holidays: false },
  } as Plan;
  const spots: Record<string, number> = {};
  items.forEach((it, i) => (spots[it.id] = i + 1));
  const claimed: Record<string, ClaimInfo> = {
    "fence-n": { label: "Ana", full: false },
    oaks: { label: "the Okafors", full: true },
    family: { label: "Grandpa Ivo", full: true },
    apple1: { label: "Rosa", full: true },
    pear1: { label: "Maria", full: true, mine: true },
    apple2: { label: "Theo", full: true },
    apple3: { label: "Mila", full: true },
    hives: { label: "Sam", full: true },
    gazebo: { label: "Lena", full: true },
    berries: { label: "Joy and Tom", full: false },
  };
  const planted = ["family", "apple1", "pear1", "mound", "fence-s"];
  const pins: Pin[] = [
    { id: "p1", at: { x: 68, y: 90 }, kind: "suggestion", label: "Move the garden 4 m east?" },
    { id: "p2", at: { x: 40, y: 56 }, kind: "note", label: "Where will the bees live?" },
  ];
  return { plan, spots, claimed, planted, pins };
}

/**
 * A small farm for the land designer: a drawn property line, a picture under
 * the map, all nine layers (one of each, a row, and a patch), the three lines,
 * and every new place. 80 by 60 meters.
 */
export function designerItems(): Item[] {
  const L = (id: string, layer: Layer, at: Point, over: Partial<Item> = {}) =>
    item(id, "layer-plant", { layer, at, label: over.label ?? `layer ${layer} plant`, ...over });
  const line = (id: string, role: ItemRole, path: Point[], label: string): Item => item(id, role, { at: path[0], path, label });
  return [
    item("zone-veg", "zone", { at: { x: 22, y: 40 }, area: { w: 24, h: 14 }, label: "the kitchen garden" }),
    item("zone-wild", "zone", { at: { x: 66, y: 12 }, area: { w: 20, h: 14 }, label: "the wild corner" }),
    line("creek1", "creek", [{ x: 2, y: 24 }, { x: 14, y: 20 }, { x: 28, y: 27 }, { x: 44, y: 22 }, { x: 60, y: 29 }, { x: 78, y: 26 }], "the creek"),
    line("swale1", "swale", [{ x: 10, y: 34 }, { x: 26, y: 31 }, { x: 42, y: 33 }, { x: 56, y: 36 }], "the swale"),
    line("path1", "path", [{ x: 40, y: 58 }, { x: 40, y: 46 }, { x: 48, y: 38 }, { x: 62, y: 34 }], "the path"),
    L("l1", 1, { x: 12, y: 8 }, { label: "the walnut", custom: { name: "Walnut", crownM: 9, heightM: 18 } }),
    L("l2", 2, { x: 24, y: 10 }, { label: "the apple", plantId: "apple" }),
    L("l3", 3, { x: 34, y: 10 }, { label: "the currant", custom: { name: "Currant", crownM: 2, heightM: 1.6 } }),
    L("l4", 4, { x: 44, y: 10 }, { label: "the comfrey", plantId: "comfrey" }),
    L("l5", 5, { x: 52, y: 10 }, { label: "the clover" }),
    L("l6", 6, { x: 58, y: 10 }, { label: "the garlic" }),
    L("l7", 7, { x: 12, y: 18 }, { label: "the grape" }),
    L("l8", 8, { x: 20, y: 17 }, { label: "the shiitake" }),
    L("l9", 9, { x: 52, y: 26 }, { label: "the lotus" }),
    L("lrow", 3, { x: 8, y: 46 }, { row: { x: 36, y: 46 }, qty: 8, label: "the hazel row", custom: { name: "Hazel", crownM: 2.4, heightM: 3 } }),
    L("lpatch", 4, { x: 22, y: 40 }, { area: { w: 14, h: 6 }, qty: 14, label: "the herb bed", plantId: "comfrey" }),
    L("llater", 2, { x: 30, y: 52 }, { label: "the plum", when: "later", round: "Next spring" }),
    item("well1", "well", { at: { x: 6, y: 30 }, label: "the well" }),
    item("tank1", "tank", { at: { x: 70, y: 40 }, label: "the water tank" }),
    item("grey1", "greywater", { at: { x: 66, y: 48 }, label: "the reed bed" }),
    item("black1", "blackwater", { at: { x: 74, y: 52 }, label: "the compost toilet" }),
    item("compost1", "compost", { at: { x: 56, y: 46 }, label: "the compost" }),
    item("habitat1", "habitat", { at: { x: 60, y: 22 }, label: "an owl nest box" }),
    item("habitat2", "habitat", { at: { x: 14, y: 54 }, label: "a bundle of sticks for bees" }),
    item("building1", "building", { at: { x: 50, y: 52 }, label: "the tool shed" }),
  ];
}

export function designerPlan(): Plan {
  const { plan } = fixturePlan();
  return {
    ...plan,
    id: "designer",
    kind: "land",
    land: {
      ...plan.land,
      widthM: 80,
      depthM: 60,
      gate: { x: 40, y: 59 },
      boundary: [{ x: 4, y: 5 }, { x: 70, y: 3 }, { x: 77, y: 30 }, { x: 72, y: 56 }, { x: 8, y: 57 }, { x: 2, y: 30 }],
      image: { id: "pic1", pxW: 800, pxH: 600, at: { x: 0, y: 0 }, mPerPx: 0.1, fade: 0.8, scaled: true },
    },
    items: designerItems(),
  };
}
