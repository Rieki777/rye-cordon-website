/*
 * The open plant library, as the designer sees it. Plants come from
 * Permapeople.org (CC BY-SA 4.0), a free text database, so every value is
 * read defensively: what does not parse is dropped, never guessed. This file
 * is types and pure mapping only. The network lives in server/wedding/library.ts.
 */

import type { Layer } from "./types";

export const PERMAPEOPLE_HOST = "https://permapeople.org";

export interface LibraryPlant {
  /** "pp-" plus their numeric id; fits the plantId pattern of an item */
  id: string;
  name: string;
  latin?: string;
  layer?: Layer;
  /** hardiness zones, coldest to warmest */
  zones?: [number, number];
  heightM?: number;
  crownM?: number;
  edible?: boolean;
  edibleParts?: string;
  nitrogen?: boolean;
  nativeTo?: string;
  light?: string;
  water?: string;
  source: "Permapeople.org";
  license: "CC BY-SA 4.0";
  /** the full address of the plant's page on permapeople.org */
  link: string;
}

export interface LibraryAnswer {
  plants: LibraryPlant[];
  /** the library could not be reached; the screen falls back to our own plants */
  offline?: true;
  credit: string;
}

export const LIBRARY_CREDIT = "Plant data from Permapeople.org, CC BY-SA 4.0";

/** the shape a plantId must have; "pp-99" fits */
export const LIBRARY_ID = /^pp-[1-9][0-9]{0,11}$/;

/** Their Layer words (found in live answers, then the likely others) to our nine layers. */
const LAYER_WORDS: Record<string, Layer> = {
  "tall trees": 1,
  "tall tree": 1,
  canopy: 1,
  emergent: 1,
  trees: 2,
  tree: 2,
  "low trees": 2,
  "low tree": 2,
  "small trees": 2,
  "small tree": 2,
  understory: 2,
  shrubs: 3,
  shrub: 3,
  herbs: 4,
  herb: 4,
  herbaceous: 4,
  "ground cover": 5,
  "ground covers": 5,
  groundcover: 5,
  roots: 6,
  root: 6,
  rhizosphere: 6,
  vines: 7,
  vine: 7,
  climbers: 7,
  climber: 7,
  fungi: 8,
  fungus: 8,
  mushrooms: 8,
  mushroom: 8,
  water: 9,
  aquatic: 9,
  "water plants": 9,
  "water plant": 9,
  "aquatic plants": 9,
  floating: 9,
  submerged: 9,
  marginal: 9,
};

/** their word to our layer; unknown words give undefined. A list ("Herbs, Shrubs") gives its first known word. */
export function layerFromPermapeople(value: string): Layer | undefined {
  if (typeof value !== "string") return undefined;
  for (const part of value.split(/[,;/|]/)) {
    const w = part.trim().toLowerCase().replace(/\s+/g, " ");
    if (Object.prototype.hasOwnProperty.call(LAYER_WORDS, w)) return LAYER_WORDS[w];
  }
  return undefined;
}

/** the facet word for a layer, where they have one (no live word is known for mushrooms or water plants) */
export function permapeopleLayer(layer: Layer): string | undefined {
  switch (layer) {
    case 1:
      return "Tall trees";
    case 2:
      return "Trees";
    case 3:
      return "Shrubs";
    case 4:
      return "Herbs";
    case 5:
      return "Ground cover";
    case 6:
      return "Roots";
    case 7:
      return "Vines";
    default:
      return undefined;
  }
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** "10.0" 10, "5" 5, "0.5-1" 1 (the grown size is the larger end), "20cm" 0.2, "1,5" 1.5. Junk gives undefined. */
function metersOf(v: string): number | undefined {
  const s = v.trim().toLowerCase().replace(/\([^)]*\)/g, " ").replace(/,/g, ".");
  if (/ft|feet|foot|inch|yd|["″']/.test(s)) return undefined;
  const nums = Array.from(s.matchAll(/(\d+(?:\.\d+)?|\.\d+)\s*(cm|m)?/g));
  if (!nums.length || nums.length > 3) return undefined;
  const vals = nums.map((m) => {
    const x = Number(m[1]);
    return m[2] === "cm" ? x / 100 : x;
  });
  const big = Math.max(...vals);
  return Number.isFinite(big) && big > 0 ? big : undefined;
}

function zonesOf(v: string): [number, number] | undefined {
  const nums = Array.from(v.matchAll(/\d{1,2}/g)).map((m) => Number(m[0]));
  if (!nums.length || nums.length > 2) return undefined;
  const lo = Math.min(...nums);
  const hi = Math.max(...nums);
  if (lo < 1 || hi > 13) return undefined;
  return [lo, hi];
}

function yes(v: string): boolean | undefined {
  const s = v.trim().toLowerCase();
  if (s === "true" || s === "yes" || s === "y") return true;
  if (s === "false" || s === "no" || s === "n") return false;
  return undefined;
}

/** free text, one line, no control characters, cut to `max` */
function text(v: unknown, max: number): string | undefined {
  if (typeof v !== "string") return undefined;
  // eslint-disable-next-line no-control-regex
  const s = v.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
  if (!s) return undefined;
  return s.length > max ? s.slice(0, max).trim() : s;
}

function isObj(x: unknown): x is Record<string, unknown> {
  return typeof x === "object" && x !== null && !Array.isArray(x);
}

/** the address of the plant's page; only permapeople.org addresses are kept */
function linkOf(raw: Record<string, unknown>): string | undefined {
  const l = typeof raw.link === "string" ? raw.link.trim() : "";
  if (l.startsWith("/plants/") && !l.includes("..") && !/[\s<>"']/.test(l)) return PERMAPEOPLE_HOST + l;
  if (l.startsWith(PERMAPEOPLE_HOST + "/plants/") && !/[\s<>"']/.test(l)) return l;
  const slug = typeof raw.slug === "string" ? raw.slug.trim() : "";
  if (/^[a-z0-9][a-z0-9-]{0,200}$/i.test(slug)) return `${PERMAPEOPLE_HOST}/plants/${slug}`;
  return undefined;
}

/** Their record marks a variety of a plant ("Golden Delicious" of apple). */
export function isVariety(raw: unknown): boolean {
  return isObj(raw) && raw.type === "Variety";
}

/** One of their plants, mapped to ours; null when it has no usable name, id or page. */
export function fromPermapeople(raw: unknown): LibraryPlant | null {
  if (!isObj(raw)) return null;
  const idNum = typeof raw.id === "number" ? raw.id : typeof raw.id === "string" && /^\d+$/.test(raw.id) ? Number(raw.id) : NaN;
  if (!Number.isSafeInteger(idNum) || idNum < 1 || idNum > 999999999999) return null;
  const latin = text(raw.scientific_name, 120);
  const name = text(raw.name, 80) ?? latin?.slice(0, 80);
  if (!name) return null;
  const link = linkOf(raw);
  if (!link) return null;

  const fields = new Map<string, string>();
  if (Array.isArray(raw.data)) {
    for (const d of raw.data) {
      if (!isObj(d) || typeof d.key !== "string") continue;
      const v = typeof d.value === "string" ? d.value : typeof d.value === "number" || typeof d.value === "boolean" ? String(d.value) : "";
      const k = d.key.trim().toLowerCase();
      if (v && !fields.has(k)) fields.set(k, v);
    }
  }
  const f = (k: string) => fields.get(k);

  const out: LibraryPlant = {
    id: `pp-${idNum}`,
    name,
    source: "Permapeople.org",
    license: "CC BY-SA 4.0",
    link,
  };
  if (latin && latin.toLowerCase() !== name.toLowerCase()) out.latin = latin;
  const layerWord = f("layer");
  const layer = layerWord ? layerFromPermapeople(layerWord) : undefined;
  if (layer) out.layer = layer;
  const zones = f("usda hardiness zone") ? zonesOf(f("usda hardiness zone")!) : undefined;
  if (zones) out.zones = zones;
  const h = f("height") ? metersOf(f("height")!) : undefined;
  if (h !== undefined) out.heightM = clamp(h, 0.1, 80);
  const w = f("width") ? metersOf(f("width")!) : undefined;
  if (w !== undefined) out.crownM = clamp(w, 0.2, 40);
  const edible = f("edible") ? yes(f("edible")!) : undefined;
  if (edible !== undefined) out.edible = edible;
  const parts = text(f("edible parts"), 80);
  if (parts) out.edibleParts = parts;
  const n = f("nitrogen fixing") ? yes(f("nitrogen fixing")!) : undefined;
  if (n !== undefined) out.nitrogen = n;
  const native = text(f("native to"), 120);
  if (native) out.nativeTo = native;
  const light = text(f("light requirement"), 60);
  if (light) out.light = light;
  const water = text(f("water requirement"), 60);
  if (water) out.water = water;
  return out;
}
