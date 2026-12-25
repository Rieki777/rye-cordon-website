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
import { FUNGI } from "./mycelium";

export const FOREST_KEY = "mpe-forest-v1";
/** when the whole forest was last cleared: a tab open on another page's garden hears of it by this key */
export const CLEARED_KEY = "mpe-forest-cleared";
/** every garden, plus the two shared painting gardens of an earlier version (read and cleared, never written) */
export const LANDS = [...GARDENS, "golden", "cascadia"] as const;
/** the home page keeps the original key, so old gardens come back */
export const forestKey = (garden = "home") => (garden === "home" ? FOREST_KEY : `${FOREST_KEY}-${garden}`);

/** s = size (screen scale baked in), f = flipped */
export type SavedPlant = { id: string; u: number; v: number; s: number; f: boolean };
export type SavedBuilding = { id: string; u: number; v: number; s: number };
/** a mycelial network: which fungus, its two spores, and the seed that drew it */
export type SavedNet = { k: string; a: [number, number]; b: [number, number]; s: number };
export type ForestSave = {
  v: 1;
  plants: SavedPlant[];
  /** every plant found, including ones that have since returned to the soil */
  found: string[];
  ships: string[];
  village: SavedBuilding[];
  /** this garden's mycelial networks */
  nets: SavedNet[];
  /** every fungus found, one collection like the airships */
  fungi: string[];
};

export const emptyForest = (): ForestSave => ({ v: 1, plants: [], found: [], ships: [], village: [], nets: [], fungi: [] });

const PLANT_IDS = new Set(PLANTS.map((p) => p.id));
const SHIP_IDS = new Set(SHIPS.map((s) => s.id));
const BUILDING_IDS = new Set(BUILDINGS.map((b) => b.id));
const FUNGUS_IDS = new Set(FUNGI.map((f) => f.id));
const MAX_NETS = 24;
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
  const pt = (x: unknown): x is [number, number] => Array.isArray(x) && x.length === 2 && num(x[0], -0.1, 1.1) && num(x[1], 0, 1.05);
  for (const nRaw of list(d.nets).slice(-MAX_NETS)) {
    const q = nRaw as Record<string, unknown>;
    if (q && typeof q.k === "string" && FUNGUS_IDS.has(q.k) && pt(q.a) && pt(q.b) && num(q.s, 0, 4294967295)) {
      out.nets.push({ k: q.k, a: [q.a[0], q.a[1]], b: [q.b[0], q.b[1]], s: Math.floor(q.s as number) });
    }
  }
  const fungi = new Set(list(d.fungi).filter((id): id is string => typeof id === "string" && FUNGUS_IDS.has(id)));
  out.nets.forEach((n) => fungi.add(n.k));
  out.fungi = Array.from(fungi);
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
  const fungi = new Set(s.fungi);
  for (const other of LANDS) {
    if (other === land) continue;
    const o = read(other);
    o.found.forEach((id) => found.add(id));
    o.ships.forEach((id) => ships.add(id));
    o.fungi.forEach((id) => fungi.add(id));
  }
  s.found = Array.from(found);
  s.ships = Array.from(ships);
  s.fungi = Array.from(fungi);
  return s;
}

export function saveForest(save: ForestSave, land = "home") {
  try {
    const key = forestKey(land);
    // nothing at all is a cleared land, not a smaller one
    if ([save.plants, save.found, save.ships, save.village, save.nets, save.fungi].every((list) => !list?.length)) return localStorage.removeItem(key);
    // what was found stays found: another tab may have written more since this one last looked
    const was = read(land);
    const both = (a: string[] | undefined, b: string[]) => Array.from(new Set([...(a ?? []), ...b]));
    const s = { ...save, found: both(save.found, was.found), ships: both(save.ships, was.ships), fungi: both(save.fungi, was.fungi) };
    localStorage.setItem(key, JSON.stringify(s));
  } catch {
    /* storage blocked or full */
  }
}

/** whether this browser keeps what is grown here: not in every private window, nor where its storage is full or refused */
export function keeps() {
  try {
    localStorage.setItem("mpe-keeps", "1");
    localStorage.removeItem("mpe-keeps");
    return true;
  } catch {
    return false;
  }
}

/** back to the soil in every garden: the collection is one forest */
export function clearForest() {
  try {
    for (const land of LANDS) localStorage.removeItem(forestKey(land));
    localStorage.setItem(CLEARED_KEY, String(Date.now()));
  } catch {
    /* storage blocked */
  }
}

/** the kinds of building in a village, each once */
const kindsOf = (village: SavedBuilding[]) => Array.from(new Set(village.map((b) => b.id)));

/**
 * The whole forest, every garden added up: plants growing, buildings standing
 * and which kinds they are, and how many gardens have something in them.
 * `except` leaves one garden out, for the page that's counting its own live.
 */
export function forestTally(except?: string) {
  let plants = 0;
  let buildings = 0;
  let networks = 0;
  let gardens = 0;
  const kinds = new Set<string>();
  for (const land of LANDS) {
    if (land === except) continue;
    const s = read(land);
    plants += s.plants.length;
    buildings += s.village.length;
    networks += s.nets.length;
    kindsOf(s.village).forEach((id) => kinds.add(id));
    if (s.plants.length || s.village.length || s.nets.length) gardens++;
  }
  return { plants, buildings, networks, gardens, kinds: Array.from(kinds) };
}

/** how many of the gardens anyone can walk into have nothing growing yet; `tended` is the one that's counting itself */
export function bareGardens(tended?: string) {
  const hidden = ["inbox", "lost"];
  return GARDENS.filter((land) => {
    if (hidden.includes(land) || land === tended) return false;
    const s = read(land);
    return !s.plants.length && !s.village.length && !s.nets.length;
  }).length;
}

/** The counts the field guide and the base camp score card show. */
export function forestSummary(s: ForestSave = loadForest()) {
  const layers = new Set(s.found.map((id) => PLANTS.find((p) => p.id === id)!.layer)).size;
  return { ids: s.found, n: s.found.length, layers, ships: s.ships, village: s.village.length, kinds: kindsOf(s.village), fungi: s.fungi, nets: s.nets.length };
}
