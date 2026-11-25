/*
 * Starters: the first piece of a land design, from one tree in a pot up to a
 * whole hectare in the books' layout. Each one is a name, one warm line, a
 * size and a way to make its items for a climate, built only from our own
 * plant library so every plant suits the land it is for. Pure and
 * deterministic: no clock, no randomness, no network. Nothing a starter
 * makes is offered as a gift.
 */

import type { ItemIn } from "./steps";
import { booksLayout, forLandDesign, plantsForLayer } from "./land";
import { plantById, plantPlural, type Plant } from "./plants";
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
  /** what goes on the map for this land. Empty for bare land. */
  itemsFor: (land: Land) => ItemIn[];
}

/** The smallest land the map holds is 5 by 5 meters. A balcony is smaller, so the pot stands in the middle of the smallest map. */
export const POT_MAP_M = 5;

/** A land at its starter size, for a climate. What `itemsFor` is asked with. */
export function starterLand(starter: Pick<Starter, "widthM" | "depthM">, climate: Climate, zone?: number): Land {
  return {
    mode: "have",
    widthM: starter.widthM,
    depthM: starter.depthM,
    hemisphere: "N",
    climate,
    ...(zone != null ? { zone } : {}),
    upIs: "N",
    gate: { x: starter.widthM / 2, y: starter.depthM },
    places: [],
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
  const tree = potTreeFor(land);
  const foot = footPlantFor(land);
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
    for (const k of [1, 0.8, 0.6]) {
      const w = round1(w0 * k);
      const h = round1(h0 * k);
      const box = boxAt(c, w, h);
      const inside = box.x0 >= 1 && box.y0 >= 1 && box.x1 <= land.widthM - 1 && box.y1 <= land.depthM - 1;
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

/** The books' layout as a land design holds it, with a young forest garden between the young fruit trees where there is room. */
const books = (land: Land): ItemIn[] => withYoungGarden(land, forLandDesign(booksLayout(land)));

export const STARTERS: Starter[] = [
  {
    id: "pot",
    name: "One tree in a pot",
    line: "A balcony or a windowsill is enough. One small tree or shrub that suits where you live, with basil or strawberry at its feet.",
    widthM: POT_MAP_M,
    depthM: POT_MAP_M,
    size: "A balcony, about 2 by 2 meters, on the smallest map",
    itemsFor: onePot,
  },
  {
    id: "yard",
    name: "A small yard",
    line: "About the size of a backyard, with a living fence, a few trees and a corner for the bees.",
    widthM: 10,
    depthM: 15,
    size: "10 by 15 meters",
    itemsFor: books,
  },
  {
    id: "quarter",
    name: "A quarter acre",
    line: "Room for an orchard, a pond and a place to sit with the people you love.",
    widthM: 32,
    depthM: 32,
    size: "32 by 32 meters",
    itemsFor: books,
  },
  {
    id: "hectare",
    name: "A full hectare",
    line: "The books' own layout: a family tree, a living fence, a forest, a pond, bees, a gazebo and a bath house.",
    widthM: 100,
    depthM: 100,
    size: "100 by 100 meters",
    itemsFor: books,
  },
  {
    id: "bare",
    name: "Bare land",
    line: "A hectare with nothing on it yet. I will draw it myself.",
    widthM: 100,
    depthM: 100,
    size: "100 by 100 meters, empty",
    itemsFor: () => [],
  },
];

export const starterById = (id: string | null | undefined): Starter | undefined => STARTERS.find((s) => s.id === id);
