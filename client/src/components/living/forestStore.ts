/*
 * The forest remembers you. What you planted, the airships you met and the
 * village you built are kept in localStorage under one versioned key per
 * garden (every painted page is its own garden), so the land looks the same
 * when you come back. What you've found and the airships you've met are one
 * collection across every garden: 27 plants and 7 airships, found once,
 * anywhere. Every read and write is wrapped: private windows and blocked
 * storage just mean a fresh forest.
 */

import { GARDENS } from "@shared/gardens";
import { BUILDINGS, PLANTS, SHIPS } from "./forest";

export const FOREST_KEY = "mpe-forest-v1";
/** every garden, plus the two shared painting gardens of an earlier version (read and cleared, never written) */
export const LANDS = [...GARDENS, "golden", "cascadia"] as const;
/** the home page keeps the original key, so old gardens come back */
export const forestKey = (garden = "home") => (garden === "home" ? FOREST_KEY : `${FOREST_KEY}-${garden}`);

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

const read = (land: string) => {
  try {
    return parseForest(localStorage.getItem(forestKey(land)));
  } catch {
    return emptyForest();
  }
};

/** one garden's plants and village, with what you've found and met in every garden */
export function loadForest(land = "home"): ForestSave {
  const s = read(land);
  const found = new Set(s.found);
  const ships = new Set(s.ships);
  for (const other of LANDS) {
    if (other === land) continue;
    const o = read(other);
    o.found.forEach((id) => found.add(id));
    o.ships.forEach((id) => ships.add(id));
  }
  s.found = Array.from(found);
  s.ships = Array.from(ships);
  return s;
}

export function saveForest(s: ForestSave, land = "home") {
  try {
    const key = forestKey(land);
    if (!s.plants.length && !s.found.length && !s.ships.length && !s.village.length) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(s));
  } catch {
    /* storage blocked or full */
  }
}

/** back to the soil in every garden: the collection is one forest */
export function clearForest() {
  try {
    for (const land of LANDS) localStorage.removeItem(forestKey(land));
  } catch {
    /* storage blocked */
  }
}

/**
 * The whole forest, every garden added up: plants growing and buildings
 * standing, and how many gardens have something in them. `except` leaves one
 * garden out, for the page that's counting its own live.
 */
export function forestTally(except?: string) {
  let plants = 0;
  let buildings = 0;
  let gardens = 0;
  for (const land of LANDS) {
    if (land === except) continue;
    const s = read(land);
    plants += s.plants.length;
    buildings += s.village.length;
    if (s.plants.length || s.village.length) gardens++;
  }
  return { plants, buildings, gardens };
}

/** The counts the field guide and the base camp score card show. */
export function forestSummary(s: ForestSave = loadForest()) {
  const layers = new Set(s.found.map((id) => PLANTS.find((p) => p.id === id)!.layer)).size;
  return { ids: s.found, n: s.found.length, layers, ships: s.ships, village: s.village.length };
}
