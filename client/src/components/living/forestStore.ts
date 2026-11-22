/*
 * The forest remembers you. What you planted, the airships you met and the
 * village you built are kept in localStorage under one versioned key, so the
 * land looks the same when you come back. Every read and write is wrapped:
 * private windows and blocked storage just mean a fresh forest.
 */

import { BUILDINGS, PLANTS, SHIPS } from "./forest";

export const FOREST_KEY = "mpe-forest-v1";

/** s = size (screen scale baked in), f = flipped */
export type SavedPlant = { id: string; u: number; v: number; s: number; f: boolean };
export type SavedBuilding = { id: string; u: number; v: number; s: number };
export type ForestSave = {
  v: 1;
  plants: SavedPlant[];
  /** every plant found, including ones that have since returned to the soil */
  found: string[];
  ships: string[];
  village: SavedBuilding[];
};

export const emptyForest = (): ForestSave => ({ v: 1, plants: [], found: [], ships: [], village: [] });

const PLANT_IDS = new Set(PLANTS.map((p) => p.id));
const SHIP_IDS = new Set(SHIPS.map((s) => s.id));
const BUILDING_IDS = new Set(BUILDINGS.map((b) => b.id));
const num = (x: unknown, lo: number, hi: number) => typeof x === "number" && Number.isFinite(x) && x >= lo && x <= hi;
const MAX = 200;

/** Parse and clean a saved forest. Anything unknown or malformed is dropped. */
export function parseForest(raw: string | null): ForestSave {
  const out = emptyForest();
  if (!raw) return out;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return out;
  }
  if (!data || typeof data !== "object" || (data as { v?: unknown }).v !== 1) return out;
  const d = data as Record<string, unknown>;
  const list = (x: unknown) => (Array.isArray(x) ? x.slice(0, MAX) : []);
  for (const p of list(d.plants)) {
    const q = p as Record<string, unknown>;
    if (q && typeof q.id === "string" && PLANT_IDS.has(q.id) && num(q.u, -0.1, 1.1) && num(q.v, 0, 1.05) && num(q.s, 0.2, 3)) {
      out.plants.push({ id: q.id, u: q.u as number, v: q.v as number, s: q.s as number, f: q.f === true });
    }
  }
  for (const b of list(d.village)) {
    const q = b as Record<string, unknown>;
    if (q && typeof q.id === "string" && BUILDING_IDS.has(q.id) && num(q.u, -0.1, 1.1) && num(q.v, 0, 1.05) && num(q.s, 0.2, 3)) {
      out.village.push({ id: q.id, u: q.u as number, v: q.v as number, s: q.s as number });
    }
  }
  const found = new Set(list(d.found).filter((id): id is string => typeof id === "string" && PLANT_IDS.has(id)));
  out.plants.forEach((p) => found.add(p.id));
  out.found = Array.from(found);
  out.ships = Array.from(new Set(list(d.ships).filter((id): id is string => typeof id === "string" && SHIP_IDS.has(id))));
  return out;
}

export function loadForest(): ForestSave {
  try {
    return parseForest(localStorage.getItem(FOREST_KEY));
  } catch {
    return emptyForest();
  }
}

export function saveForest(s: ForestSave) {
  try {
    if (!s.plants.length && !s.found.length && !s.ships.length && !s.village.length) localStorage.removeItem(FOREST_KEY);
    else localStorage.setItem(FOREST_KEY, JSON.stringify(s));
  } catch {
    /* storage blocked or full */
  }
}

export function clearForest() {
  try {
    localStorage.removeItem(FOREST_KEY);
  } catch {
    /* storage blocked */
  }
}

/** The counts the field guide and the base camp score card show. */
export function forestSummary(s: ForestSave = loadForest()) {
  const layers = new Set(s.found.map((id) => PLANTS.find((p) => p.id === id)!.layer)).size;
  return { ids: s.found, n: s.found.length, layers, ships: s.ships, village: s.village.length };
}
