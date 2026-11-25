/*
 * Small shared measurements the map and the rules both need: how wide a
 * crown is after so many years, what an item is called, and where each plant
 * of a row or a filled area stands. Pure, and the same on server and client.
 */

import { plantById } from "./plants";
import { ROLE_KIND, type Item, type ItemRole, type Point, type Years } from "./types";

/** Share of the mature crown reached at day one, 5, 20, 50 and 150 years. */
const GROWTH: Record<"slow" | "medium" | "fast", [number, number, number, number, number]> = {
  slow: [0.05, 0.18, 0.5, 0.85, 1],
  medium: [0.08, 0.35, 0.8, 1, 1],
  fast: [0.1, 0.5, 0.95, 1, 1],
};
const YEAR_INDEX: Record<Years, number> = { 0: 0, 5: 1, 20: 2, 50: 3, 150: 4 };

/** Mature crown width when neither the library nor the couple says: by role. */
const ROLE_CROWN: Partial<Record<ItemRole, number>> = {
  "family-tree": 12,
  "great-tree": 12,
  "child-tree": 8,
  "fence-tree": 6,
  orchard: 6,
  "fence-shrub": 2,
  berry: 1.2,
  companion: 0.8,
  groundcover: 0.6,
};

export const ROLE_NAME: Record<ItemRole, string> = {
  "family-tree": "The family tree",
  "great-tree": "Great tree",
  "fence-tree": "Fence tree",
  "fence-shrub": "Fence shrub",
  orchard: "Fruit tree",
  berry: "Berry bush",
  groundcover: "Groundcover",
  "child-tree": "A tree for a child",
  companion: "Companion plant",
  pond: "Pond",
  house: "House",
  garden: "Garden",
  mound: "The wedding mound",
  gazebo: "Gazebo of living wood",
  "sleep-shelter": "Summer sleeping place",
  bath: "Clay bath house",
  hives: "Log hives",
  hens: "Hen shelter",
  goats: "Goat pen",
  work: "Helping hands",
  material: "Materials",
  tool: "Tools",
  animal: "Animals",
  feast: "The feast",
  music: "Music",
  craft: "Made by hand",
};

/** The plain name of what an item is: "Pear", "Pond", "Helping hands". */
export function itemName(item: Pick<Item, "role" | "plantId" | "custom">): string {
  return plantById(item.plantId)?.name ?? item.custom?.name ?? ROLE_NAME[item.role];
}

/** Crown width of one plant at maturity, in meters. Zero for things that are not plants. */
export function matureCrown(item: Pick<Item, "role" | "plantId" | "custom">): number {
  if (ROLE_KIND[item.role] !== "plant") return 0;
  return plantById(item.plantId)?.crownM ?? item.custom?.crownM ?? ROLE_CROWN[item.role] ?? 2;
}

/** Crown width of one plant after `years`, in meters. A sapling is never drawn smaller than 0.6 m. */
export function crownAt(item: Pick<Item, "role" | "plantId" | "custom">, years: Years): number {
  const full = matureCrown(item);
  if (!full) return 0;
  const growth = plantById(item.plantId)?.growth ?? "medium";
  return Math.max(Math.min(0.6, full), full * GROWTH[growth][YEAR_INDEX[years]]);
}

/** A small repeatable random stream, seeded by a string, so a forest looks the same on every screen. */
function seeded(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h += 0x6d2b79f5;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Where each plant of an item stands. A row spreads `qty` plants evenly from
 * `at` to `row`. A filled area scatters them on a loose grid, the same way
 * every time. Anything else is one point. An item with no place gives none.
 */
export function plantPoints(item: Pick<Item, "id" | "at" | "row" | "area" | "qty">): Point[] {
  if (!item.at) return [];
  const { at, row, area } = item;
  const qty = Math.max(1, Math.floor(item.qty));
  if (row) {
    if (qty === 1) return [at];
    return Array.from({ length: qty }, (_, i) => {
      const t = i / (qty - 1);
      return { x: at.x + (row.x - at.x) * t, y: at.y + (row.y - at.y) * t };
    });
  }
  if (area && qty > 1) {
    const rnd = seeded(item.id);
    const cols = Math.max(1, Math.ceil(Math.sqrt((qty * area.w) / area.h)));
    const rows = Math.max(1, Math.ceil(qty / cols));
    const cw = area.w / cols;
    const ch = area.h / rows;
    const out: Point[] = [];
    for (let r = 0; r < rows && out.length < qty; r++) {
      for (let c = 0; c < cols && out.length < qty; c++) {
        out.push({
          x: at.x - area.w / 2 + (c + 0.5 + (rnd() - 0.5) * 0.7) * cw,
          y: at.y - area.h / 2 + (r + 0.5 + (rnd() - 0.5) * 0.7) * ch,
        });
      }
    }
    return out;
  }
  return [at];
}

/** Straight line distance in meters. */
export const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
