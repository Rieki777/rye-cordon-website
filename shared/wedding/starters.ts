/*
 * Starters: the first piece of a land design, from one tree in a pot up to a
 * whole hectare in the books' layout. Each one is a name, one warm line, a
 * size and a way to make its items for a climate, built only from our own
 * plant library so every plant suits the land it is for. Pure and
 * deterministic: no clock, no randomness, no network. In a land design
 * nothing a starter makes is offered as a gift; a wedding (or a couple already
 * together) begun from a starter gets the same things as gifts its guests can
 * bring, the way the books' layout gives them (`starterItems`). From the small yard up, a starter's land is an
 * irregular, softly curved piece of land, never a square, and what is laid
 * out on it follows its line.
 */

import type { ItemIn } from "./steps";
import { booksLayout, forLandDesign, forTogether, organicLand, plantsForLayer, type OrganicLand } from "./land";
import { onTheLand } from "./geometry";
import { plantById, plantPlural, withZone, type Plant } from "./plants";
import { youngForestMix } from "./polyculture";
import type { Climate, Land, Layer, Point } from "./types";

export type StarterId = "pot" | "yard" | "quarter" | "hectare" | "bare";

export interface Starter {
  id: StarterId;
  name: string;
  /** one warm line, in first person */
  line: string;
  widthM: number;
  depthM: number;
  /** the size in words, for the card */
  size: string;
  /**
   * What an organic starter's land is about: its area in square meters and how
   * much wider than deep it is. Absent for the pot, which is only its small map.
   * `widthM` and `depthM` are the frame that gives this area for the starter's own seed.
   */
  organic?: { areaM2: number; aspect: number };
  /** what goes on the map for this land. Empty for bare land. */
  itemsFor: (land: Land) => ItemIn[];
}

/** The smallest land the map holds is 5 by 5 meters. A balcony is smaller, so the pot stands in the middle of the smallest map. */
export const POT_MAP_M = 5;

/**
 * The land fields a design sets for a starter: its frame, its soft line and
 * the gate on the line. `seed` is anything stable about the design (its id), so
 * the same design always has the same shape; leave it out for the starter's own
 * shape. The pot has no line: it is its small square map.
 */
export function starterLandFields(starter: Pick<Starter, "id" | "widthM" | "depthM" | "organic">, seed?: string): Pick<Land, "widthM" | "depthM" | "gate"> & Partial<OrganicLand> {
  if (!starter.organic) return { widthM: starter.widthM, depthM: starter.depthM, gate: { x: starter.widthM / 2, y: starter.depthM } };
  // with no seed, the starter's own shape, whose frame is the starter's widthM by depthM
  return organicLand(seed ?? starter.id, starter.organic.areaM2, starter.organic.aspect);
}

/** A land at its starter size, for a climate. What `itemsFor` is asked with. With a `seed`, the shape that design would have. */
export function starterLand(starter: Pick<Starter, "id" | "widthM" | "depthM" | "organic">, climate: Climate, zone?: number, seed?: string): Land {
  const fields = starterLandFields(starter, seed);
  return {
    mode: "have",
    hemisphere: "N",
    climate,
    ...(zone != null ? { zone } : {}),
    upIs: "N",
    places: [],
    ...fields,
  };
}

const bySmallest = (a: Plant, b: Plant) => a.crownM - b.crownM || a.heightM - b.heightM || a.id.localeCompare(b.id);

/** The small tree or shrub that does well in a pot in this climate: the smallest of the shrubs, else of the low trees, that needs no second plant to fruit. */
export function potTreeFor(land: Land): Plant {
  const shrubs = plantsForLayer(3, land).filter((p) => !p.needsPartner && p.crownM <= 3);
  const low = plantsForLayer(2, land).filter((p) => !p.needsPartner);
  const any = [...plantsForLayer(3, land), ...plantsForLayer(2, land), ...plantsForLayer(1, land)];
  const list = shrubs.length ? shrubs : low.length ? low : any;
  return [...list].sort(bySmallest)[0];
}

/** Basil where it grows, strawberry where it does, otherwise the smallest herb or ground cover that suits. */
export function footPlantFor(land: Land): Plant {
  const herbs = [...plantsForLayer(4, land), ...plantsForLayer(5, land)];
  for (const id of ["holy-basil", "wild-strawberry"]) {
    const p = herbs.find((h) => h.id === id);
    if (p) return p;
  }
  if (herbs.length) return [...herbs].sort(bySmallest)[0];
  return [...plantsForLayer(3, land)].sort(bySmallest)[0];
}

const closed = { open: false } as const;

function onePot(land: Land): ItemIn[] {
  const tree = potTreeFor(withZone(land));
  const foot = footPlantFor(withZone(land));
  const c = land.widthM / 2;
  const d = land.depthM / 2;
  return [
    { role: "layer-plant", layer: tree.layer as Layer, plantId: tree.id, label: `${tree.name} in a pot`, at: { x: c, y: d }, qty: 1, when: "day", size: "potted", gift: { ...closed } },
    { role: "layer-plant", layer: foot.layer as Layer, plantId: foot.id, label: `${foot.name} at its feet`, at: { x: c + 0.9, y: d + 0.8 }, qty: 1, when: "day", size: "potted", gift: { ...closed } },
  ];
}

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
const boxAt = (c: Point, w: number, h: number): Box => ({ x0: c.x - w / 2, y0: c.y - h / 2, x1: c.x + w / 2, y1: c.y + h / 2 });
const overlaps = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * The books' young fruit trees stand wide apart, so for the first years the
 * ground between them is bright. Where there is room, the starter lays a young
 * forest garden there: annuals and short lived plants that suit the sun now and
 * give way to shade lovers as the crowns close. The first kind of fruit tree
 * with a free place gets it. Nothing else on the land is touched.
 */
function withYoungGarden(land: Land, items: ItemIn[]): ItemIn[] {
  const orchard = items.filter((i) => i.role === "orchard" && i.at && i.plantId);
  if (orchard.length < 2) return items;
  const blockers: Box[] = items.filter((i) => i.role !== "orchard" && i.at && i.area).map((i) => boxAt(i.at as Point, (i.area as { w: number; h: number }).w, (i.area as { w: number; h: number }).h));
  // the kind with the most trees first, since the garden lies between them
  const count = (id: string) => orchard.filter((i) => i.plantId === id).length;
  const kinds = Array.from(new Set(orchard.map((i) => i.plantId as string))).sort((a, b) => count(b) - count(a));
  for (const id of kinds) {
    const plant = plantById(id);
    const mine = orchard.filter((i) => i.plantId === id);
    if (!plant) continue;
    const xs = mine.map((i) => (i.at as Point).x);
    const ys = mine.map((i) => (i.at as Point).y);
    const c = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
    const w0 = Math.max(Math.max(...xs) - Math.min(...xs) + plant.spacingM, 6);
    const h0 = Math.max(Math.max(...ys) - Math.min(...ys) + plant.spacingM, 6);
    for (const k of [1, 0.8, 0.6, 0.45, 0.35]) {
      const w = round1(w0 * k);
      const h = round1(h0 * k);
      const box = boxAt(c, w, h);
      const corners = [
        { x: box.x0, y: box.y0 },
        { x: box.x1, y: box.y0 },
        { x: box.x0, y: box.y1 },
        { x: box.x1, y: box.y1 },
        { x: c.x, y: c.y },
      ];
      const inside = box.x0 >= 1 && box.y0 >= 1 && box.x1 <= land.widthM - 1 && box.y1 <= land.depthM - 1 && corners.every((q) => onTheLand(land, q));
      if (!inside || blockers.some((b) => overlaps(box, b))) continue;
      const mix = youngForestMix(land, mine, 0, { areaM2: w * h, seed: "young" }).ids;
      return [
        ...items,
        {
          role: "garden",
          label: `the young forest garden between the ${plantPlural(plant)}`,
          at: { x: round1(c.x), y: round1(c.y) },
          area: { w, h },
          style: "young-forest",
          mix,
          qty: 1,
          when: "later",
          gift: { ...closed },
        },
      ];
    }
  }
  return items;
}

/** The books' layout as a land design holds it, with a young forest garden between the young fruit trees where there is room. A land with no zone yet is planted for its climate's usual zone. */
const books = (land: Land): ItemIn[] => withYoungGarden(land, forLandDesign(booksLayout(withZone(land))));

/** The frame of an organic starter's own shape. */
const frameOf = (id: string, areaM2: number, aspect: number) => {
  const l = organicLand(id, areaM2, aspect);
  return { widthM: l.widthM, depthM: l.depthM, organic: { areaM2, aspect } };
};

export const STARTERS: Starter[] = [
  {
    id: "pot",
    name: "One tree in a pot",
    line: "A balcony or a windowsill is enough. One small tree or shrub that suits where you live, with basil or strawberry at its feet.",
    widthM: POT_MAP_M,
    depthM: POT_MAP_M,
    size: "A balcony or a windowsill, on the smallest map I draw",
    itemsFor: onePot,
  },
  {
    id: "yard",
    name: "A small yard",
    line: "About the size of a backyard, with a living fence, a few trees and a corner for the bees.",
    ...frameOf("yard", 150, 1.4),
    size: "About 150 square meters, a soft oblong",
    itemsFor: books,
  },
  {
    id: "quarter",
    name: "A quarter acre",
    line: "Room for an orchard, a pond and a place to sit with the people you love.",
    ...frameOf("quarter", 1000, 1.3),
    size: "About 1,000 square meters, a quarter acre, a soft oblong",
    itemsFor: books,
  },
  {
    id: "hectare",
    name: "A full hectare",
    line: "The books' own layout: a family tree, a living fence, a forest, a pond, bees, a gazebo and a bath house.",
    ...frameOf("hectare", 10000, 150 / 110),
    size: "About a hectare (2.5 acres), a soft oblong",
    itemsFor: books,
  },
  {
    id: "bare",
    name: "Bare land",
    line: "A hectare with nothing on it yet. I will draw it myself.",
    ...frameOf("bare", 10000, 150 / 110),
    size: "About a hectare (2.5 acres), a soft oblong, empty",
    itemsFor: () => [],
  },
];

/** Which kind of design a starter is laid out for. */
export type StarterKind = "wedding" | "together" | "land";

/**
 * What a starter puts on the land for each kind of design. A land design gets
 * `itemsFor`, with nothing offered as a gift. A wedding gets the books' layout
 * as the books give it, with its gifts open to guests and its gifts with no
 * spot (the work parties, the feast, the music, the crown), the same as
 * "Start from the layout in the books"; a couple already together gets that
 * with no wedding in any name or note. The pot's tree and the plant at its feet
 * are gifts in a wedding too, the way every plant of the books' layout is, and
 * so is the young forest garden laid between the fruit trees.
 */
export function starterItems(starter: Pick<Starter, "id" | "itemsFor">, land: Land, kind: StarterKind = "land"): ItemIn[] {
  if (kind === "land") return starter.itemsFor(land);
  if (starter.id === "bare") return [];
  if (starter.id === "pot") return onePot(land).map((i) => ({ ...i, gift: { open: true } }));
  const laid = booksLayout(withZone(land));
  const base = kind === "together" ? forTogether(laid) : laid;
  // the young forest garden is plants, like the books' trees and rows: in a wedding it is a gift guests can bring
  // (for the fall, when it is planted), not the one thing of the starter's plants left closed
  return withYoungGarden(land, base).map((i, n) => (n < base.length ? i : { ...i, gift: { open: true } }));
}

export const starterById = (id: string | null | undefined): Starter | undefined => STARTERS.find((s) => s.id === id);
