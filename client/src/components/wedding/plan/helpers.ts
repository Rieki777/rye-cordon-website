/*
 * The small pure rules of the design editor: what to call a new tree, how many
 * plants fill a row or an area, how a keyboard nudge moves an item, who is
 * working beside you, and what the palette offers. No React in here, so the
 * tests can reach all of it.
 */

import { crownAt, dist, landOutline, onTheLand, pathLength, shapeIsSoft, type LandShape } from "@shared/wedding/geometry";
import { GROVE } from "@shared/wedding/copy";
import { ringOf } from "@shared/wedding/outline";
import { HEALING_SOFT, type HealingWords } from "@shared/wedding/healing";
import { edgeChange, edgeFence, forLandDesign, isEdgeRow, lineRefusal, lineTrouble, forTogether, booksLayout, groveItem, groveRoomFor, landNotes, plantCounts, plantsFor, plantsForLayer, reshape, type LandNote } from "@shared/wedding/land";
import type { LibraryPlant } from "@shared/wedding/library";
import type { Neighbor } from "@shared/wedding/neighbors";
import { PLANTS, layerHint, plantById, plantPlural, plantWord, suitsHere, withZone, type Plant } from "@shared/wedding/plants";
import type { ItemIn, Step } from "@shared/wedding/steps";
import { who } from "@shared/wedding/terms";
import { COMPASS, DEFAULT_GARDEN_STYLE, LAYERS, LIMITS, ROLE_KIND, isLine, layerInfo, type Compass, type Item, type ItemRole, type Land, type LandImage, type Layer, type Plan, type Point, type Seat, type Years, type BuildingLook } from "@shared/wedding/types";

/* ---------------- words ---------------- */

export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const WORD: Record<Compass, string> = { N: "north", NE: "northeast", E: "east", SE: "southeast", S: "south", SW: "southwest", W: "west", NW: "northwest" };
export const r1 = (n: number) => Math.round(n * 10) / 10;

/* ---------------- one wedding, or a homestead on its own ---------------- */

/** a wedding, a land design, or a couple already together who marry a land (no wedding words, but the wedding's rite) */
export type DesignKind = "wedding" | "land" | "together";

/** Which kind of design a plan is: a plan with no kind is a wedding. */
export const kindOf = (plan: Pick<Plan, "kind"> & { couple?: { together?: boolean } }): DesignKind => (plan.kind === "land" ? "land" : plan.couple?.together ? "together" : "wedding");

export interface DesignWords {
  /** a homestead on its own: no guests, no gifts, no wedding day, no speech */
  land: boolean;
  years: string;
  nameHint: string;
  first: string;
  /** the same choice for a thing that is not a plant: a house, a path, music, a day of work */
  firstThing: string;
  later: string;
  laterIn: string;
  roundHint: string;
  smallTitle: string;
  smallAdd: string;
  smallGroup: string;
  mound: string;
  booksHint: string;
  counts: (c: { day: number; later: number }) => string;
  /** the lead under "The shape of your land" */
  shapeLead: string;
}

const WEDDING_WORDS: DesignWords = {
  land: false,
  years: "Years from the wedding",
  nameHint: "The words used when it is named aloud.",
  first: "Planted on the wedding day",
  firstThing: "For the wedding day",
  later: "A later season",
  laterIn: "A later season",
  roundHint: "Such as First anniversary.",
  // the plants at a tree's feet are things placed on the land, in its design; the registry is where they are gifts
  smallTitle: "Plants at its feet",
  smallAdd: "Add plants at its feet",
  smallGroup: "Plants at the trees' feet",
  mound: "Wedding mound",
  booksHint: "A living fence around the edge, forest across most of it, a pond, the house and a garden where vegetables grow among the herbs, the family tree at the heart and the wedding mound. Scaled to your land. Move anything.",
  counts: (c) => countsFor(c, "on the wedding day", "in later seasons"),
  shapeLead: "Pick the shape of the land the wedding grows on. You can change it whenever you like.",
};
/** a couple already together, who marry a land: the wedding's rite, with no wedding in the words */
const TOGETHER_WORDS: DesignWords = {
  ...WEDDING_WORDS,
  years: "Years from the day",
  first: "Planted on the day",
  firstThing: "For the day",
  mound: "Mound",
  booksHint: "A living fence around the edge, forest across most of it, a pond, the house and a garden where vegetables grow among the herbs, the family tree at the heart and a mound beside it. Scaled to your land. Move anything.",
  counts: (c) => countsFor(c, "on the day", "in later seasons"),
  shapeLead: "Pick the shape of your land to begin with. You can change it whenever you like.",
};
const LAND_WORDS: DesignWords = {
  land: true,
  years: "Years from planting",
  nameHint: "The name you will know it by, here and on paper.",
  first: "In the first planting",
  firstThing: "From the start",
  later: "In a later season",
  laterIn: "In a later season",
  roundHint: "Such as The second spring.",
  smallTitle: "Plants at its feet",
  smallAdd: "Add plants at its feet",
  smallGroup: "Plants at the trees' feet",
  mound: "Mound",
  booksHint: "A living fence around the edge, forest across most of it, a pond, the house and a garden where vegetables grow among the herbs, the family tree at the heart and a mound beside it. Scaled to your land. Move anything.",
  counts: (c) => countsFor(c, "in the first planting", "in later seasons"),
  shapeLead: "Pick the shape of your land to begin with. You can change it whenever you like.",
};

/** The words a design uses for itself. Every wedding screen keeps its own; a land design gets a homestead's. */
export function wordsFor(kind: DesignKind | undefined): DesignWords {
  return kind === "land" ? LAND_WORDS : kind === "together" ? TOGETHER_WORDS : WEDDING_WORDS;
}

/** The quiet notes from the land. A land design keeps its own: no speaking spot, and no wedding morning. */
export function notesFor(plan: Plan): LandNote[] {
  const notes = landNotes(plan);
  if (plan.kind !== "land") return notes;
  const day = plantCounts(plan).day;
  return notes
    .filter((n) => n.id !== "mound")
    .map((n) => (n.id === "count" ? { ...n, text: `${day.toLocaleString("en-US")} plants is a lot for one planting. Keep the trees and groves for the first planting and let some wait for a later season.` } : n));
}

/** The books' hectare as a starting point. In a land design its mound is just a mound. */
export function startLayout(land: Land, kind?: DesignKind): ItemIn[] {
  const items = booksLayout(withZone(land));
  // a land design starts with no planting day, so nothing in its layout is a gift
  return kind === "land" ? withoutGifts({ kind: "land" }, forLandDesign(items)) : kind === "together" ? forTogether(items) : items;
}

function countsFor(c: { day: number; later: number }, first: string, later: string): string {
  const n = (v: number) => v.toLocaleString("en-US");
  if (!c.day && !c.later) return "No plants yet.";
  if (!c.later) return `${n(c.day)} ${c.day === 1 ? "plant" : "plants"} ${first}.`;
  if (!c.day) return `${n(c.later)} ${c.later === 1 ? "plant" : "plants"} ${later}.`;
  return `${n(c.day)} ${c.day === 1 ? "plant" : "plants"} ${first}, ${n(c.later)} ${later}.`;
}

/** The places a couple points at when they say where something is. */
export const LANDMARKS: ItemRole[] = ["pond", "house", "garden", "mound", "gazebo"];
const LANDMARK_WORD: Partial<Record<ItemRole, string>> = { pond: "pond", house: "house", garden: "garden", mound: "mound", gazebo: "gazebo" };
/** About how far a landmark reaches from its middle, so "by the pond" means near its edge. */
const LANDMARK_REACH: Partial<Record<ItemRole, number>> = { pond: 8, house: 3, garden: 6, mound: 2.5, gazebo: 2 };
export const NEAR_M = 12;

export function landmarkWord(role: ItemRole): string | undefined {
  return LANDMARK_WORD[role];
}

/** The closest landmark within about 12 m of a point, or null. */
export function nearestLandmark(point: Point, items: Pick<Item, "id" | "role" | "at" | "area">[]): { id: string; word: string; role: ItemRole; d: number } | null {
  let best: { id: string; word: string; role: ItemRole; d: number } | null = null;
  for (const it of items) {
    const word = LANDMARK_WORD[it.role];
    if (!word || !it.at) continue;
    const reach = it.area ? Math.max(it.area.w, it.area.h) / 2 : (LANDMARK_REACH[it.role] ?? 3);
    const d = Math.max(0, dist(point, it.at) - reach);
    if (d <= NEAR_M && (!best || d < best.d)) best = { id: it.id, word, role: it.role, d };
  }
  return best;
}

/** The compass word of a direction on the map, given which compass is at the top. */
function compassWord(vx: number, vy: number, upIs: Compass): string {
  const steps = Math.round(Math.atan2(vx, -vy) / (Math.PI / 4));
  return WORD[COMPASS[(((steps + COMPASS.indexOf(upIs)) % 8) + 8) % 8]];
}

/** Which part of the land a point is in: "north", "southeast", or "middle". */
export function regionWord(point: Point, land: Pick<Land, "widthM" | "depthM" | "upIs">): string {
  const vx = (point.x - land.widthM / 2) / land.widthM;
  const vy = (point.y - land.depthM / 2) / land.depthM;
  if (Math.hypot(vx, vy) < 0.16) return "middle";
  return compassWord(vx, vy, land.upIs);
}

/** The side of the land a point hugs ("east"), within `within` meters, or null. */
export function edgeWord(point: Point, land: Pick<Land, "widthM" | "depthM" | "upIs">, within = 6): string | null {
  const gaps: { d: number; v: Point }[] = [
    { d: point.y, v: { x: 0, y: -1 } },
    { d: land.depthM - point.y, v: { x: 0, y: 1 } },
    { d: point.x, v: { x: -1, y: 0 } },
    { d: land.widthM - point.x, v: { x: 1, y: 0 } },
  ];
  const near = gaps.reduce((a, b) => (b.d < a.d ? b : a));
  return near.d <= within ? compassWord(near.v.x, near.v.y, land.upIs) : null;
}

/** "by the pond", or "in the north" when no landmark is near. */
export function whereWords(point: Point, plan: Pick<Plan, "items" | "land">): string {
  const near = nearestLandmark(point, plan.items);
  if (near) return `by the ${near.word}`;
  const r = regionWord(point, plan.land);
  return r === "middle" ? "in the middle" : `in the ${r}`;
}

/* ---------------- what a plant is ---------------- */

/** What the editor needs to know about a plant, from the library or the couple's own. */
export interface PlantInfo {
  plantId?: string;
  custom?: { name: string; crownM: number; heightM: number };
  /** "pear", "Siberian cedar" */
  word: string;
  /** "pears", "birches" */
  plural: string;
  spacingM: number;
  bareRoot: boolean;
}

export function plantInfo(src: { plantId?: string; custom?: { name: string; crownM: number; heightM: number } }): PlantInfo | null {
  const p = plantById(src.plantId);
  if (p) return { plantId: p.id, word: plantWord(p), plural: plantPlural(p), spacingM: p.spacingM, bareRoot: p.bareRoot };
  const c = src.custom;
  if (c) {
    const word = c.name.trim().toLowerCase();
    return { custom: c, word, plural: /(s|x|ch|sh)$/.test(word) ? `${word}es` : `${word}s`, spacingM: Math.max(0.3, r1(c.crownM)), bareRoot: false };
  }
  return null;
}

/* ---------------- how many ---------------- */

/** Plants along a row: its length divided by the spacing, plus one. */
export function rowQty(lengthM: number, spacingM: number): number {
  if (!(lengthM > 0) || !(spacingM > 0)) return 1;
  return Math.max(1, Math.min(2000, Math.floor(lengthM / spacingM + 0.0001) + 1));
}

/** Plants in a filled area: its size divided by the room each plant takes. */
export function areaQty(w: number, h: number, spacingM: number): number {
  if (!(w > 0) || !(h > 0) || !(spacingM > 0)) return 1;
  return Math.max(1, Math.min(2000, Math.round((w * h) / (spacingM * spacingM))));
}

export const lengthOf = (a: Point, b: Point) => dist(a, b);

/* ---------------- labels ---------------- */

/** "the pear by the pond": one plant, as a couple would say it aloud. */
export function singleLabel(info: PlantInfo, at: Point, plan: Pick<Plan, "items" | "land">): string {
  return `the ${info.word} ${whereWords(at, plan)}`;
}

/** A name of the living fence, in parts: "other " or "further ", the plant's plural, and the rest ("along the north fence, west end"). */
const EDGE_PARTS = /^the ((?:other |further ))?(.+?) ((?:between the .+ )?along the [a-z]+ fence(?:, .+)?|of the [a-z]+ hedge(?:, .+)?)$/;

/** "the hazels by the east fence": a row. */
export function rowLabel(info: PlantInfo, a: Point, b: Point, plan: Pick<Plan, "items" | "land">): string {
  const ea = edgeWord(a, plan.land, 5);
  const eb = edgeWord(b, plan.land, 5);
  // "by", never "along": a row a person draws is theirs, and the rules know the living fence by "along the ... fence" (land.ts, EDGE_NAME)
  if (ea && ea === eb) return `the ${info.plural} by the ${ea} fence`;
  const near = nearestLandmark(a, plan.items);
  if (near) return `the ${info.plural} in a row by the ${near.word}`;
  return `the ${info.plural} in a row in the ${regionWord({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, plan.land)}`.replace("in the middle", "through the middle");
}

/** "the berries by the pond": an area. */
export function areaLabel(info: PlantInfo, at: Point, plan: Pick<Plan, "items" | "land">): string {
  return `the ${info.plural} ${whereWords(at, plan)}`;
}

/** "Maya's pear by the pond" or "a child's pear in the north". */
export function childLabel(info: PlantInfo, name: string, at: Point, plan: Pick<Plan, "items" | "land">): string {
  const n = name.trim();
  const owner = n ? `${n}'s` : "a child's";
  return `${owner} ${info.word} ${whereWords(at, plan)}`;
}

export const clipLabel = (s: string, max = 120) => (s.length > max ? s.slice(0, max).trim() : s);

/** What an existing item would be called if the couple had not edited it, to tell whether a plant change should rename it. */
export function autoLabel(item: Item, plan: Pick<Plan, "items" | "land">): string | null {
  const info = plantInfo(item);
  if (!info || !item.at) return null;
  // a row of the living fence keeps its edge form with the plant's name in it ("the birches along the north fence, west end"),
  // so a plant change renames it and it stays part of the fence; a row a person drew keeps the "by the fence" form below
  if (isEdgeRow(item)) {
    const m = item.label.match(EDGE_PARTS);
    if (m) return clipLabel(`the ${m[1] ?? ""}${info.plural} ${m[3]}`);
  }
  const others = { items: plan.items.filter((i) => i.id !== item.id), land: plan.land };
  if (item.row) return clipLabel(rowLabel(info, item.at, item.row, others));
  if (item.role === "child-tree" && item.childName !== undefined) return clipLabel(childLabel(info, item.childName, item.at, others));
  if (item.area) return clipLabel(areaLabel(info, item.at, others));
  return clipLabel(singleLabel(info, item.at, others));
}

/* ---------------- moving ---------------- */

/** The key a keyboard move answers to, in meters: 1 m, or 5 m with Shift. Null for any other key. */
export function keyStep(key: string, shift: boolean): { dx: number; dy: number } | null {
  const s = shift ? 5 : 1;
  switch (key) {
    case "ArrowLeft":
      return { dx: -s, dy: 0 };
    case "ArrowRight":
      return { dx: s, dy: 0 };
    case "ArrowUp":
      return { dx: 0, dy: -s };
    case "ArrowDown":
      return { dx: 0, dy: s };
    default:
      return null;
  }
}

const clampTo = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Move an item by dx, dy meters and keep it on the land. A row moves whole
 * (both ends by the same amount), a line moves all of its points by the same
 * amount, and an area moves by its middle, so each keeps its shape. Returns
 * the new `at` and, for a row, `row`, and for a line, `path`.
 */
export function movedBy(item: Pick<Item, "at" | "row"> & Partial<Pick<Item, "path">>, dx: number, dy: number, land: Pick<Land, "widthM" | "depthM">): { at: Point; row?: Point; path?: Point[] } | null {
  if (!item.at) return null;
  const xs = [item.at.x, ...(item.row ? [item.row.x] : []), ...(item.path ?? []).map((q) => q.x)];
  const ys = [item.at.y, ...(item.row ? [item.row.y] : []), ...(item.path ?? []).map((q) => q.y)];
  const mx = clampTo(dx, -Math.min(...xs), land.widthM - Math.max(...xs));
  const my = clampTo(dy, -Math.min(...ys), land.depthM - Math.max(...ys));
  const out: { at: Point; row?: Point; path?: Point[] } = { at: { x: r1(item.at.x + mx), y: r1(item.at.y + my) } };
  if (item.row) out.row = { x: r1(item.row.x + mx), y: r1(item.row.y + my) };
  if (item.path) out.path = item.path.map((q) => ({ x: r1(q.x + mx), y: r1(q.y + my) }));
  return out;
}

/** The same move, as the part of the plan the map draws. */
export function withMoved(plan: Plan, id: string, dx: number, dy: number): Plan {
  const it = plan.items.find((i) => i.id === id);
  if (!it) return plan;
  const m = movedBy(it, dx, dy, plan.land);
  if (!m) return plan;
  return { ...plan, items: plan.items.map((i) => (i.id === id ? { ...i, at: m.at, ...(m.row ? { row: m.row } : {}), ...(m.path ? { path: m.path } : {}) } : i)) };
}

/** Keep a tapped point on the land, to a tenth of a meter. */
export function onLand(p: Point, land: Pick<Land, "widthM" | "depthM">): Point {
  return { x: r1(clampTo(p.x, 0, land.widthM)), y: r1(clampTo(p.y, 0, land.depthM)) };
}

/* ---------------- who is here ---------------- */

export const HERE_MS = 8_000;

/**
 * "John is changing the hazels", when the other partner touched one thing in
 * the last few seconds. A change that stamped several things at the same
 * moment (starting a layout, a guild, starting over) is not someone editing
 * one of them, so it never counts; and it only ever names one thing.
 */
export function whoIsHere(plan: Plan, seat: Seat, nowMs: number): string | null {
  const them: Seat = seat === "a" ? "b" : "a";
  const byStamp = new Map<string, Item[]>();
  for (const it of plan.items) {
    if (it.touchedBy !== them || !it.touchedAt) continue;
    const t = Date.parse(it.touchedAt);
    if (Number.isNaN(t) || nowMs - t > HERE_MS || t - nowMs > HERE_MS) continue;
    const list = byStamp.get(it.touchedAt) ?? [];
    list.push(it);
    byStamp.set(it.touchedAt, list);
  }
  let latest: Item | null = null;
  let at = 0;
  for (const [stamp, list] of Array.from(byStamp)) {
    // many things at one moment is a change to the whole design, not one thing being edited
    if (list.length > 1) continue;
    const t = Date.parse(stamp);
    if (t >= at) {
      latest = list[0];
      at = t;
    }
  }
  if (!latest) return null;
  return `${cap(who(plan, them).call)} is changing ${latest.label}`;
}

/** "just now", "2 minutes ago", "3 hours ago", "5 days ago". */
export function ago(iso: string, nowMs: number): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "a while ago";
  const s = Math.max(0, Math.round((nowMs - t) / 1000));
  if (s < 45) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return m === 1 ? "a minute ago" : `${m} minutes ago`;
  const h = Math.round(m / 60);
  if (h < 24) return h === 1 ? "an hour ago" : `${h} hours ago`;
  const d = Math.round(h / 24);
  return d === 1 ? "yesterday" : `${d} days ago`;
}

/** "John changed this 2 minutes ago", or "You changed this ...". */
export function touchedLine(plan: Plan, item: Pick<Item, "touchedBy" | "touchedAt">, seat: Seat, nowMs: number): string {
  const by = item.touchedBy === seat ? "You" : cap(who(plan, item.touchedBy).call);
  return `${by} changed this ${ago(item.touchedAt, nowMs)}.`;
}

/* ---------------- the count ---------------- */

export function countsLine(c: { day: number; later: number }, kind?: DesignKind): string {
  return wordsFor(kind).counts(c);
}

/* ---------------- the palette ---------------- */

/** What the palette hands to the tools. */
export type Choice =
  /** `remembrance`: the tree placed from "Place a remembrance tree" on the living map */
  | { kind: "plant"; role: ItemRole; plantId: string; remembrance?: boolean }
  | { kind: "custom"; role: ItemRole; custom: { name: string; crownM: number; heightM: number } }
  /** a place on the land; `label` is what to call it on the map, for a home made for one wild neighbor */
  | { kind: "place"; role: ItemRole; label?: string; /** lane GROVE: the family grove, placed by one tap around the family tree */ grove?: boolean; /** lane 4: a home of this look (Custom features) */ look?: BuildingLook }
  /** lane 4: a thing drawn by hand in a shape of its own; "patch" is a patch of plants, the plant picked as it is drawn */
  | { kind: "shape"; role: ShapeRole }
  /** a food forest layer: the plant is named after it is placed */
  /** `plantId`: a plant the "By ruling body" filter offers, placed already named */
  | { kind: "layer"; role: "layer-plant"; layer: Layer; plantId?: string }
  /** a creek, swale or path: drawn point by point */
  | { kind: "line"; role: ItemRole }
  | { kind: "gift"; role: ItemRole };

export interface PaletteEntry {
  key: string;
  name: string;
  color: string;
  /** a few words under the name: which plants belong to a layer, whose home a habitat is */
  hint?: string;
  choice: Choice;
}
export interface PaletteGroup {
  id: string;
  title: string;
  entries: PaletteEntry[];
}

/** The places of the wedding's own homestead, listed after the house in "Shelter and ways". */
export const PLACE_ROLES: ItemRole[] = ["pond", "house", "garden", "mound", "gazebo", "sleep-shelter", "bath", "hives", "hens", "goats"];
export const WATER_PLACES: ItemRole[] = ["pond", "well", "tank", "greywater"];
export const SOIL_PLACES: ItemRole[] = ["compost", "blackwater"];
export const SHELTER_PLACES: ItemRole[] = ["house", "building", "zone", "garden", "mound", "gazebo", "sleep-shelter", "bath", "hives", "hens", "goats"];
export const GIFT_ROLES: ItemRole[] = ["work", "material", "tool", "animal", "feast", "music", "craft"];

const PLACE_COLOR: Partial<Record<ItemRole, string>> = {
  pond: "#7FB6C4",
  house: "#A98467",
  garden: "#8DB36B",
  mound: "#9C8A5B",
  gazebo: "#6E9A55",
  "sleep-shelter": "#B08B5C",
  bath: "#C99A6B",
  hives: "#D9A23A",
  hens: "#C98B5A",
  goats: "#9A8F7A",
  well: "#6FA8C7",
  tank: "#7C9CB0",
  greywater: "#8FB8A8",
  blackwater: "#8A7A5C",
  compost: "#7A5E3E",
  habitat: "#6E8F5A",
  building: "#B48A6A",
  zone: "#A8C18A",
  creek: "#5FA3C4",
  swale: "#7BAE9A",
  path: "#C2A878",
};

/** One color for each of the nine layers in the palette. */
const LAYER_COLOR: Record<Layer, string> = { 1: "#3F6F3A", 2: "#6E9A4B", 3: "#8DB36B", 4: "#A9C97A", 5: "#B9D28F", 6: "#B98B5E", 7: "#8A6FA8", 8: "#C9B79B", 9: "#6FB1C4" };

export const ROLE_TITLE: Record<string, string> = {
  custom: "Custom features",
  family: "The family tree, at the heart",
  great: "Great trees, for the great grandchildren",
  fruit: "Fruit",
  fence: "The living fence",
  berries: "Berries and groundcover",
  forest: "Food forest",
  water: "Water",
  soil: "Soil and waste",
  shelter: "Shelter and ways",
  wild: "Wild neighbors",
  gifts: "Gifts with no spot",
};

/** The plain name of a place or gift in the palette. */
export function roleLabel(role: ItemRole, kind?: DesignKind): string {
  const names: Partial<Record<ItemRole, string>> = {
    pond: "Pond",
    house: "House",
    garden: "Garden",
    mound: wordsFor(kind).mound,
    gazebo: "Gazebo of living wood",
    "sleep-shelter": "Summer sleeping place",
    bath: "Clay bath house",
    hives: "Log hives",
    hens: "Hen shelter",
    goats: "Goat pen",
    "layer-plant": "Food forest plant",
    well: "Spring or well",
    tank: "Water tank",
    greywater: "Greywater reed bed",
    blackwater: "Compost toilet or septic",
    compost: "Compost",
    habitat: "A home for wild neighbors",
    building: "Building",
    zone: "A named area",
    healing: "Healing whole",
    creek: "Creek",
    swale: "Swale",
    path: "Path",
    work: "Helping hands",
    material: "Materials",
    tool: "Tools",
    animal: "An animal",
    feast: "The feast",
    music: "Music",
    craft: "Something made by hand",
  };
  return names[role] ?? role;
}

function plantEntries(role: ItemRole, land: Land, seen: Set<string>): PaletteEntry[] {
  const out: PaletteEntry[] = [];
  for (const p of plantsFor(role, withZone(land)).filter((q) => suitsHere(q, land))) {
    if (seen.has(p.id)) continue;
    seen.add(p.id);
    out.push({ key: `${role}:${p.id}`, name: p.name, color: p.colors.leaf, choice: { kind: "plant", role, plantId: p.id } });
  }
  return out;
}

/** The palette for this land: plants by role (best for the climate first), then places, then gifts. */
/** `healing`: the healing whole's words for the one reading the palette (the partners' own, from healingPartners.ts) */
export function paletteFor(land: Land, kind?: DesignKind, opts: { hasGrove?: boolean; healing?: HealingWords } = {}): PaletteGroup[] {
  const homestead = kind === "land";
  const groups: PaletteGroup[] = [];
  const add = (id: string, entries: PaletteEntry[]) => entries.length && groups.push({ id, title: ROLE_TITLE[id], entries });
  add("great", plantEntries("great-tree", land, new Set()));
  add("fruit", plantEntries("orchard", land, new Set()));
  const fence = new Set<string>();
  add("fence", [...plantEntries("fence-tree", land, fence), ...plantEntries("fence-shrub", land, fence)]);
  const berries = new Set<string>();
  add("berries", [...plantEntries("berry", land, berries), ...plantEntries("groundcover", land, berries)]);
  const place = (role: ItemRole): PaletteEntry => ({ key: `place:${role}`, name: roleLabel(role, kind), color: PLACE_COLOR[role] ?? "#B9A77F", ...(role === "garden" ? { hint: GARDEN_HINT } : {}), choice: { kind: "place", role } });
  const line = (role: ItemRole): PaletteEntry => ({ key: `line:${role}`, name: roleLabel(role), color: PLACE_COLOR[role] ?? "#B9A77F", hint: LINE_HINT[role], choice: { kind: "line", role } });
  add(
    "forest",
    LAYERS.map((l) => ({ key: `layer:${l.id}`, name: l.name, color: LAYER_COLOR[l.id], hint: layerHint(l.id, land), choice: { kind: "layer", role: "layer-plant", layer: l.id } as Choice })),
  );
  add("water", [...WATER_PLACES.map(place), line("creek"), line("swale")]);
  add("soil", SOIL_PLACES.map(place));
  const shelter = SHELTER_PLACES.filter((r) => !(homestead && r === "mound"));
  // lane GROVE: a design with no family grove is offered one
  const grove: PaletteEntry[] = opts.hasGrove ? [] : [{ key: "place:grove", name: GROVE.name, color: "#A9C97A", hint: GROVE.paletteHint, choice: { kind: "place", role: "zone", label: GROVE.label, grove: true } }];
  add("shelter", [...shelter.slice(0, 2).map(place), line("path"), ...shelter.slice(2).map(place), ...grove]);
  add("wild", [{ ...place("habitat"), hint: "Say whose home it is: an owl box, a brush pile for hedgehogs." }]);
  // lane 4: homes of the looks we lean to, and the things drawn by hand in a shape of their own
  add("custom", [
    ...CUSTOM_HOMES.map((h): PaletteEntry => ({ key: `home:${h.look}`, name: h.name, color: PLACE_COLOR.house ?? "#A98467", hint: h.hint, choice: { kind: "place", role: "house", look: h.look } })),
    ...SHAPES.map((sh): PaletteEntry => ({ key: `shape:${sh.role}`, name: sh.name, color: sh.color, hint: sh.role === "healing" && opts.healing ? opts.healing.hint : sh.hint, choice: { kind: "shape", role: sh.role } })),
  ]);
  // a homestead on its own has no guests to bring gifts
  if (!homestead)
    add(
      "gifts",
      GIFT_ROLES.map((role) => ({ key: `gift:${role}`, name: roleLabel(role), color: "#D9A23A", choice: { kind: "gift", role } as Choice })),
    );
  // the same order in a wedding and in a land design: the food forest first, then water and shelter, which are as
  // much of a homestead as its trees, then the trees, the fence, the soil and the wild
  return PALETTE_ORDER.flatMap((id) => groups.filter((g) => g.id === id));
}

/** The order of the palette's groups, for every kind of design: the food forest first, then what a person makes their own. */
export const PALETTE_ORDER = ["forest", "custom", "water", "shelter", "great", "fruit", "fence", "berries", "soil", "wild", "gifts"];

/** The things drawn by hand in a shape of their own. */
export type ShapeRole = "pond" | "swale" | "healing" | "zone" | "patch";


/** The palette's shapes of their own, in order. */
export const SHAPES: { role: ShapeRole; name: string; hint: string; color: string }[] = [
  { role: "pond", name: "Water of your own shape", hint: "Draw around it. Its edge grows mossy and reedy, alive.", color: "#7FB6C4" },
  { role: "swale", name: "A swale of your own shape", hint: "Draw it along the contour, where the ground is level, so it slows the rain and lets it soak in.", color: "#7BAE9A" },
  // its hint here is the soft one; the partners' palette is given their own words (paletteFor's `healing`)
  { role: "healing", name: HEALING_SOFT.name, hint: HEALING_SOFT.hint, color: "#5f7f45" },
  { role: "zone", name: "An area of your own shape", hint: "A clearing, a pasture, a wild corner: draw its edge, then name it.", color: "#A8C18A" },
  { role: "patch", name: "A patch of plants of your own shape", hint: "Draw the patch, then pick its plant beside the map.", color: "#8DB36B" },
];

/** The homes we lean to, each placed as a house of that look. */
export const CUSTOM_HOMES: { look: BuildingLook; name: string; hint: string }[] = [
  { look: "ceramic-dome", name: "Solarpunk ceramic dome", hint: "A rounded home of fired earth, glazed by the sun." },
  { look: "earthship", name: "Earthship", hint: "Tucked into a bank of earth, its glass face to the sun." },
  { look: "cob-round", name: "Cob roundhouse", hint: "Earth and straw shaped by hand, under a living roof." },
  { look: "bamboo", name: "Bamboo home", hint: "Light and airy, woven from cane that grows back fast." },
];

/** The one line the garden's palette entry says: it places a mixed polyculture, not beds. */
export const GARDEN_HINT = "Places a mixed polyculture, a meadow of food. Change how it grows any time.";

const LINE_HINT: Partial<Record<ItemRole, string>> = {
  creek: "Tap point after point along the water.",
  swale: "A ditch along the contour that slows rain. Something to ask a local builder about.",
  path: "Tap point after point along the way people walk.",
};

export function choiceName(c: Choice, kind?: DesignKind): string {
  if (c.kind === "layer") return (c.plantId && plantById(c.plantId)?.name) || layerInfo(c.layer)?.name || "food forest plant";
  if (c.kind === "plant") return plantById(c.plantId)?.name ?? "plant";
  if (c.kind === "custom") return c.custom.name;
  if (c.kind === "place" && c.label) return c.label;
  if (c.kind === "place" && c.look) return CUSTOM_HOMES.find((h) => h.look === c.look)?.name ?? roleLabel(c.role, kind);
  if (c.kind === "shape") return SHAPES.find((s) => s.role === c.role)?.name ?? "a shape of your own";
  return roleLabel(c.role, kind);
}

/** What the palette holds, as it reads inside a sentence: "birch", "Siberian cedar", "the pond". A name somebody typed stays as they typed it. */
export function choiceWords(c: Choice, kind?: DesignKind): string {
  const plant = (c.kind === "plant" || c.kind === "layer") && c.plantId ? plantById(c.plantId) : undefined;
  if (plant) return plantWord(plant);
  return c.kind === "custom" ? c.custom.name : choiceName(c, kind).toLowerCase();
}

export const isPlantChoice = (c: Choice | null): c is Extract<Choice, { kind: "plant" | "custom" }> => !!c && (c.kind === "plant" || c.kind === "custom");

/* ---------------- building items ---------------- */

const sizeFor = (info: PlantInfo): "bare-root" | "potted" => (info.bareRoot ? "bare-root" : "potted");

/** Default room for each place, in meters, before the land's size scales it. */
const PLACE_AREA: Partial<Record<ItemRole, [number, number]>> = {
  pond: [16, 13],
  house: [6, 6],
  garden: [12, 9],
  mound: [5, 5],
  gazebo: [4, 4],
  "sleep-shelter": [5, 3],
  bath: [4, 4],
  hives: [10, 10],
  hens: [7, 7],
  goats: [8, 8],
  well: [2, 2],
  tank: [3, 3],
  greywater: [5, 3],
  blackwater: [3, 3],
  compost: [3, 2],
  habitat: [2, 2],
  building: [7, 7],
  zone: [24, 18],
  healing: [4, 3],
};
const PLACE_GIFT: Partial<Record<ItemRole, ItemIn["gift"]>> = {
  house: { open: false },
  garden: { open: false },
  mound: { open: false },
  hives: { open: true, talkFirst: true },
  hens: { open: true, talkFirst: true },
  goats: { open: true, talkFirst: true },
  well: { open: false },
  tank: { open: false },
  greywater: { open: false },
  blackwater: { open: false },
  compost: { open: false },
  habitat: { open: false },
  building: { open: false },
  zone: { open: false },
  healing: { open: false },
};
/** "the pond", but never "the a home for wild neighbors": a name that already has its article keeps it. */
export const withThe = (name: string): string => (/^(a|an|the|another|more|my|our) /i.test(name) ? name : `the ${name}`);

/** "another pond", but "more log hives": a plural name cannot take "another". */
export const anotherOf = (word: string): string => (/[^s]s$/i.test(word.trim()) ? `more ${word}` : `another ${word}`);

const PLACE_BASE: Partial<Record<ItemRole, string>> = { habitat: "a home for wild neighbors", zone: "a named area", building: "a building" };

/** The room a new place takes, scaled down on a small plot. */
export function placeArea(role: ItemRole, land: Pick<Land, "widthM" | "depthM">): { w: number; h: number } {
  const [w, h] = PLACE_AREA[role] ?? [3, 3];
  const k = clampTo(Math.max(land.widthM, land.depthM) / 100, 0.25, 1);
  return { w: Math.max(1.5, r1(w * k)), h: Math.max(1.5, r1(h * k)) };
}

/** A starting size for a filled area of plants, kept inside the land. */
export function areaDefault(role: ItemRole, land: Pick<Land, "widthM" | "depthM">): { w: number; h: number } {
  const base: Partial<Record<ItemRole, [number, number]>> = {
    "great-tree": [24, 20],
    "family-tree": [24, 20],
    orchard: [20, 16],
    "fence-tree": [20, 6],
    "fence-shrub": [20, 4],
    berry: [8, 5],
    groundcover: [8, 5],
    "child-tree": [12, 10],
  };
  const [w, h] = base[role] ?? [10, 8];
  const wide = Math.min(w, land.widthM * 0.6);
  // an area is a little longer than wide, the way a grown patch lies, never a square
  const deep = Math.min(h, land.depthM * 0.6, wide / 1.2);
  return { w: r1(wide), h: r1(deep) };
}

/** What a builder needs to know about the design to decide whether a new thing is offered as a gift. */
export type GiftPlan = Partial<Pick<Plan, "kind" | "plantingDay">>;

/** True when nothing here is a gift: a land design that has not called a planting day has no one to bring anything. */
export const noGifts = (plan: GiftPlan) => plan.kind === "land" && !plan.plantingDay;

/** The gift settings a new thing starts with: as the builder says in a wedding or once a planting day is called, and never a gift otherwise. */
export function giftFor(plan: GiftPlan, gift: ItemIn["gift"]): ItemIn["gift"] {
  return noGifts(plan) ? { open: false } : gift;
}

/** Every item in a step that adds things, with no gift where there can be none. */
export function withoutGifts<T extends { gift: ItemIn["gift"] }>(plan: GiftPlan, items: T[]): T[] {
  return noGifts(plan) ? items.map((i) => ({ ...i, gift: { open: false } })) : items;
}

export function singleItem(choice: Extract<Choice, { kind: "plant" | "custom" }>, at: Point, plan: Pick<Plan, "items" | "land"> & GiftPlan): ItemIn | null {
  const info = plantInfo(choice.kind === "plant" ? { plantId: choice.plantId } : { custom: choice.custom });
  if (!info) return null;
  // a remembrance tree is an ordinary tree with one private mark, and never a gift for someone to bring
  if (choice.kind === "plant" && choice.remembrance)
    return {
      role: choice.role,
      plantId: info.plantId!,
      label: clipLabel(singleLabel(info, at, plan)),
      at,
      qty: 1,
      when: "day",
      size: sizeFor(info),
      remembrance: true,
      gift: { open: false },
    };
  return {
    role: choice.role,
    ...(info.plantId ? { plantId: info.plantId } : { custom: info.custom }),
    label: clipLabel(singleLabel(info, at, plan)),
    at,
    qty: 1,
    when: "day",
    size: sizeFor(info),
    gift: giftFor(plan, { open: true }),
  };
}

export function childItem(choice: Extract<Choice, { kind: "plant" | "custom" }>, name: string, at: Point, plan: Pick<Plan, "items" | "land"> & GiftPlan): ItemIn | null {
  const info = plantInfo(choice.kind === "plant" ? { plantId: choice.plantId } : { custom: choice.custom });
  if (!info) return null;
  const n = name.trim();
  return {
    role: "child-tree",
    ...(info.plantId ? { plantId: info.plantId } : { custom: info.custom }),
    label: clipLabel(childLabel(info, n, at, plan)),
    at,
    qty: 1,
    when: "day",
    size: sizeFor(info),
    ...(n ? { childName: n } : {}),
    gift: giftFor(plan, { open: true }),
  };
}

export function rowItem(choice: Extract<Choice, { kind: "plant" | "custom" }>, a: Point, b: Point, plan: Pick<Plan, "items" | "land"> & GiftPlan): ItemIn | null {
  const info = plantInfo(choice.kind === "plant" ? { plantId: choice.plantId } : { custom: choice.custom });
  if (!info) return null;
  return {
    role: choice.role,
    ...(info.plantId ? { plantId: info.plantId } : { custom: info.custom }),
    label: clipLabel(rowLabel(info, a, b, plan)),
    at: a,
    row: b,
    qty: rowQty(lengthOf(a, b), info.spacingM),
    when: "day",
    size: sizeFor(info),
    gift: giftFor(plan, { open: true, note: "Any number is welcome. Each person gets their own stretch of the row." }),
  };
}

export function areaItem(choice: Extract<Choice, { kind: "plant" | "custom" }>, at: Point, plan: Pick<Plan, "items" | "land"> & GiftPlan, size?: { w: number; h: number }): ItemIn | null {
  const info = plantInfo(choice.kind === "plant" ? { plantId: choice.plantId } : { custom: choice.custom });
  if (!info) return null;
  const area = size ?? areaDefault(choice.role, plan.land);
  return {
    role: choice.role,
    ...(info.plantId ? { plantId: info.plantId } : { custom: info.custom }),
    label: clipLabel(areaLabel(info, at, plan)),
    at,
    area,
    qty: areaQty(area.w, area.h, info.spacingM),
    when: "day",
    size: sizeFor(info),
    gift: giftFor(plan, { open: true, note: "Any number is welcome." }),
  };
}

/** A place (pond, house, garden...) at a point. */
export function placeItem(role: ItemRole, at: Point, plan: Pick<Plan, "items" | "land"> & GiftPlan, label?: string): ItemIn {
  const word = roleLabel(role, kindOf(plan)).toLowerCase();
  const exists = plan.items.some((i) => i.role === role);
  const named = PLACE_BASE[role];
  const base = named ? (exists ? anotherOf(named.replace(/^an? /, "")) : named) : role === "mound" ? (kindOf(plan) === "wedding" ? "the wedding mound" : "the mound") : role === "sleep-shelter" ? "the summer sleeping place" : role === "gazebo" ? "the gazebo of living wood" : exists ? anotherOf(word) : `the ${word}`;
  return {
    role,
    label: clipLabel(label?.trim() || base),
    at,
    area: placeArea(role, plan.land),
    qty: 1,
    when: "day",
    gift: giftFor(plan, PLACE_GIFT[role] ?? { open: true }),
    // a new garden is a mixed polyculture, the way food grows like a forest
    ...(role === "garden" ? { style: DEFAULT_GARDEN_STYLE } : {}),
  };
}

/** lane GROVE: the family grove placed by a tap. It centers on the family tree when the tap is near one. */
export function groveChoiceItem(at: Point, plan: Pick<Plan, "items" | "land">): ItemIn {
  const room = groveRoomFor(plan.land);
  const reach = Math.max(room.w, room.h) * 0.75;
  const tree = plan.items.filter((i) => i.role === "family-tree" && i.at).sort((a, b) => dist(a.at!, at) - dist(b.at!, at))[0];
  return groveItem(tree?.at && dist(tree.at, at) <= reach ? tree.at : at, room);
}

/**
 * A place chosen from the palette, as it stands where it is put: the family grove round the family tree, a home of its
 * look, a home named for one wild neighbor with its name. The map and the List view both place through this.
 */
export function placeChoiceItem(c: Extract<Choice, { kind: "place" }>, at: Point, plan: Pick<Plan, "items" | "land"> & GiftPlan): ItemIn {
  if (c.grove) return groveChoiceItem(at, plan);
  const placed = placeItem(c.role, at, plan, c.label);
  return c.look ? { ...placed, look: c.look } : placed;
}

/** A gift with no spot on the land. */
export function giftItem(role: ItemRole): ItemIn {
  const word = roleLabel(role);
  return {
    role,
    label: role === "feast" ? "the wedding feast" : role === "music" ? "music for the day" : role === "craft" ? "something made by hand" : word.toLowerCase(),
    qty: 1,
    when: "day",
    gift: { open: true, ...(role === "animal" ? { talkFirst: true } : {}) },
  };
}

/** The sentence for the crown of an item, or null for things that are not plants. */
export function crownSentence(item: Pick<Item, "role" | "plantId" | "custom">, years: Years): string | null {
  if (ROLE_KIND[item.role] !== "plant") return null;
  const c = crownAt(item, years);
  if (!c) return null;
  const size = c < 1 ? `${Math.round(c * 100)} cm` : `${r1(c)} m`;
  const when = years === 0 ? "on day one" : `at ${years} years`;
  return `About ${size} across ${when}.`;
}

/** The plant a select can offer in place of this item's plant. */
export function swapChoices(item: Pick<Item, "role" | "plantId">, land: Land): Plant[] {
  return plantsFor(item.role, withZone(land)).filter((p) => suitsHere(p, land));
}


/* ---------------- food forest layers ---------------- */

const article = (name: string) => (/^[aeiou]/i.test(name) || /^herb/i.test(name) ? "an" : "a");

/** What a layer plant is called before it is named: "a low tree". */
export function layerDefaultLabel(layer: Layer): string {
  const name = (layerInfo(layer)?.name ?? "plant").toLowerCase();
  return `${article(name)} ${name}`;
}

/** A food forest plant at a point. The couple name it right after. New ones wait for a later season and are not offered as gifts until the couple say so. */
export function layerPlantItem(layer: Layer, at: Point, label?: string): ItemIn {
  return { role: "layer-plant", layer, label: clipLabel(label?.trim() || layerDefaultLabel(layer)), at, qty: 1, when: "later", gift: { open: false } };
}

const ROOT_WORDS = /garlic|carrot|ginger|potato|beet|onion|horseradish|yam|radish|turnip/;
const VINE_WORDS = /grape|kiwi|passion|bean|hops|vine/;
const FUNGI_WORDS = /mushroom|shiitake|oyster|wine cap/;
const WATER_WORDS = /lotus|cattail|taro|watercress|water chestnut/;

/** A best guess at which of the nine layers a library plant belongs to. */
export function layerGuess(p: Pick<Plant, "name" | "heightM" | "roles">): Layer {
  const n = p.name.toLowerCase();
  if (FUNGI_WORDS.test(n)) return 8;
  if (WATER_WORDS.test(n)) return 9;
  if (VINE_WORDS.test(n)) return 7;
  if (ROOT_WORDS.test(n)) return 6;
  if (p.heightM >= 10) return 1;
  if ((p.roles.includes("fence-shrub") || p.roles.includes("berry")) && p.heightM <= 6) return 3;
  if (p.heightM >= 3) return 2;
  if (p.heightM >= 1) return 3;
  if (p.heightM >= 0.3) return 4;
  return 5;
}

/** Plants of our own library that suit this land's climate and a layer, best fits first. */
export function plantsForLayerHere(layer: Layer, land: Land): Plant[] {
  return plantsForLayer(layer, withZone(land)).slice(0, 12);
}

/**
 * What choosing a plant from the open library sets on an item: its id (so the
 * credit can be shown), its name, and its size, with the layer's usual size
 * where the library gave none.
 */
export function libraryPatch(p: LibraryPlant, layer: Layer | undefined): { plantId: string; label: string; custom: { name: string; crownM: number; heightM: number } } {
  const usual = layerInfo(layer);
  return {
    plantId: p.id,
    label: clipLabel(p.name),
    custom: { name: p.name.slice(0, LIMITS.name), crownM: p.crownM ?? usual?.crownM ?? 2, heightM: p.heightM ?? usual?.heightM ?? 2 },
  };
}

/** Whether an item's plant came from the open library (Permapeople.org), which asks for credit wherever it shows. */
export const fromLibrary = (item: Pick<Item, "plantId">) => !!item.plantId?.startsWith("pp-");

/* ---------------- lines: creek, swale, path ---------------- */

const LINE_WORD: Partial<Record<ItemRole, string>> = { creek: "creek", swale: "swale", path: "path" };

/** Add a point to a line being drawn. Stops at the most points a line may have, and ignores a tap on the last point. */
export function addPoint(path: Point[], p: Point): Point[] {
  if (path.length >= LIMITS.pathPoints) return path;
  const last = path[path.length - 1];
  if (last && dist(last, p) < 0.05) return path;
  return [...path, p];
}

/** Take back the last point. */
export const undoPoint = (path: Point[]): Point[] => path.slice(0, -1);

/** The item for a drawn line, or null when it has fewer than two points. */
export function lineItem(role: ItemRole, path: Point[], plan: Pick<Plan, "items" | "land">): ItemIn | null {
  if (!isLine(role) || path.length < 2) return null;
  const pts = path.slice(0, LIMITS.pathPoints).map((p) => onLand(p, plan.land));
  const word = LINE_WORD[role] ?? "line";
  const exists = plan.items.some((i) => i.role === role);
  return { role, label: clipLabel(exists ? anotherOf(word) : `the ${word}`), at: pts[0], path: pts, qty: 1, when: "day", gift: { open: false } };
}

/** "34 m long, 5 points". */
export function lineWords(path: Point[]): string {
  return `${r1(pathLength(path))} m long, ${path.length} points`;
}

/* ---------------- copies and stamps ---------------- */

/**
 * A copy of a plant or place with its middle at `to`: the same role, layer,
 * plant, label, size and gift. A row keeps its length and direction. Lines
 * and gifts with no spot are not copied (null).
 */
export function copyItem(item: Item, to: Point, land: Pick<Land, "widthM" | "depthM">): ItemIn | null {
  if (!item.at || isLine(item.role) || ROLE_KIND[item.role] === "gift") return null;
  const at = onLand(to, land);
  const out: ItemIn = {
    role: item.role,
    label: item.label,
    at,
    qty: item.qty,
    when: item.when,
    gift: { ...item.gift },
  };
  if (item.plantId) out.plantId = item.plantId;
  if (item.custom) out.custom = { ...item.custom };
  if (item.layer) out.layer = item.layer;
  if (item.size) out.size = item.size;
  if (item.variety) out.variety = item.variety;
  if (item.round) out.round = item.round;
  if (item.area) out.area = { ...item.area };
  // lane 4: a copy keeps the shape drawn by hand (it rides with its spot) and a home keeps its look
  if (item.outline) out.outline = item.outline.map((q) => ({ ...q }));
  if (item.look) out.look = item.look;
  if (item.row) {
    const m = movedBy(item, at.x - item.at.x, at.y - item.at.y, land);
    if (m) {
      out.at = m.at;
      if (m.row) out.row = m.row;
    }
  }
  return out;
}

/** A copy a little to the side of the original: 3 meters (more for a wide area) down and across, the other way when that runs off the land. */
export function duplicateOf(item: Item, land: Pick<Land, "widthM" | "depthM">): ItemIn | null {
  const from = item.at;
  if (!from) return null;
  const step = Math.max(3, item.area ? Math.round(item.area.w / 2 + 1) : 3);
  const tries: [number, number][] = [[step, step], [-step, step], [step, -step], [-step, -step]];
  const fits = (dx: number, dy: number) => {
    const m = movedBy(item, dx, dy, land);
    return !!m && Math.abs(m.at.x - from.x - dx) < 0.11 && Math.abs(m.at.y - from.y - dy) < 0.11;
  };
  const [dx, dy] = tries.find(([a, b]) => fits(a, b)) ?? tries[0];
  return copyItem(item, { x: from.x + dx, y: from.y + dy }, land);
}

/* ---------------- the ground picture and its scale ---------------- */

const MIN_M_PER_PX = 0.002;
const MAX_M_PER_PX = 50;

export interface ScaleResult {
  /** the new meters of land per pixel of picture */
  mPerPx: number;
  /** the land's new size: the whole picture, kept within the limits */
  widthM: number;
  depthM: number;
  /** the whole picture's size in meters, before the limits */
  fullWidthM: number;
  fullDepthM: number;
  /** the picture is larger than the largest land: crop it closer */
  tooLarge: boolean;
}

/**
 * Two pins on the map are `a` and `b`; the person says they are `real` meters
 * apart. The picture grows or shrinks by real over what the pins measure now.
 * Null when the numbers cannot work (no distance, or a scale the map cannot hold).
 */
export function scaleMath(img: Pick<LandImage, "pxW" | "pxH" | "mPerPx">, a: Point, b: Point, real: number): ScaleResult | null {
  const d = dist(a, b);
  if (!(d > 0) || !Number.isFinite(real) || !(real > 0)) return null;
  const mPerPx = img.mPerPx * (real / d);
  if (!(mPerPx >= MIN_M_PER_PX && mPerPx <= MAX_M_PER_PX)) return null;
  const fullWidthM = img.pxW * mPerPx;
  const fullDepthM = img.pxH * mPerPx;
  const fit = (v: number) => Math.min(LIMITS.landMaxM, Math.max(LIMITS.landMinM, v));
  return { mPerPx, widthM: fit(fullWidthM), depthM: fit(fullDepthM), fullWidthM, fullDepthM, tooLarge: fullWidthM > LIMITS.landMaxM || fullDepthM > LIMITS.landMaxM };
}

/* ---------------- the property line ---------------- */

const mid = (a: Point, b: Point): Point => ({ x: r1((a.x + b.x) / 2), y: r1((a.y + b.y) / 2) });

/** Add a corner at the end of a line being drawn. Stops at the most corners a property line may have. */
export function cornerAdd(corners: Point[], p: Point): Point[] {
  if (corners.length >= LIMITS.boundaryCorners) return corners;
  const last = corners[corners.length - 1];
  if (last && dist(last, p) < 0.05) return corners;
  return [...corners, p];
}

/** The middle of the side that runs from corner i to the next one. */
export const sideMiddle = (corners: Point[], i: number): Point => mid(corners[i], corners[(i + 1) % corners.length]);

/** Add a corner in the middle of the side after corner i. The new corner is number i + 1. */
export function cornerInsert(corners: Point[], i: number): Point[] {
  if (corners.length >= LIMITS.boundaryCorners || i < 0 || i >= corners.length) return corners;
  return [...corners.slice(0, i + 1), sideMiddle(corners, i), ...corners.slice(i + 1)];
}

/** Take away corner i. A property line never has fewer than three corners, so below that nothing changes. */
export function cornerRemove(corners: Point[], i: number): Point[] {
  if (corners.length <= 3 || i < 0 || i >= corners.length) return corners;
  return corners.filter((_, j) => j !== i);
}

/** Move corner i to a point. */
export function cornerMove(corners: Point[], i: number, to: Point): Point[] {
  if (i < 0 || i >= corners.length) return corners;
  return corners.map((c, j) => (j === i ? to : c));
}

/** A rectangle a tenth in from each edge: a start a keyboard can reach. */
export function startRectangle(land: Pick<Land, "widthM" | "depthM">): Point[] {
  const x = r1(land.widthM * 0.1);
  const y = r1(land.depthM * 0.1);
  return [{ x, y }, { x: r1(land.widthM - x), y }, { x: r1(land.widthM - x), y: r1(land.depthM - y) }, { x, y: r1(land.depthM - y) }];
}

/** "Start from a soft shape": a flowing, oblong outline for this land's size, kept as a dreamed line that draws as one curve. */
export const softShapeStep = (land: Pick<Land, "widthM" | "depthM"> & { gate?: Point }, seed: string): Step => {
  // the same shape a new design begins with: the wandering coast, drawn from this design's own seed
  const r = reshape(land, landSeed(seed), BEGAN_AS);
  return { step: "land.set", boundary: r.boundary, boundarySoft: true, gate: r.gate };
};

/** True when a spot is outside the land's own line (a land with no line has none to be past). */
export const pastTheLine = (land: Pick<Land, "widthM" | "depthM" | "boundary">, p: Point): boolean => !!land.boundary && !onTheLand(land, p);

/** A line tapped corner by corner is a traced one: it keeps its true corners, so no flag is sent. */
export const tracedLineStep = (corners: Point[]): Step => ({ step: "land.set", boundary: corners });

/** Moving a corner of a flowing line keeps it flowing, and moving a corner of a traced line keeps its corners. */
export const editedLineStep = (land: Pick<Land, "boundarySoft">, corners: Point[]): Step => ({ step: "land.set", boundary: corners, ...(land.boundarySoft ? { boundarySoft: true } : {}) });

/** "the pond", "the pond and the house", "the pond, the house and 3 more". */
export function namesWords(names: string[]): string {
  const list = names.map((n) => n.trim()).filter(Boolean);
  if (list.length <= 1) return list[0] ?? "";
  if (list.length <= 3) return `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;
  return `${list.slice(0, 2).join(", ")} and ${list.length - 2} more`;
}

/**
 * Why the rules would refuse a change to the land for the line it leaves (the very rule they use), in my own words, or empty
 * when they take it. Said before anything is sent.
 */
export function lineRefusedWords(land: Land, step: Step): string {
  if (step.step !== "land.set") return "";
  const t = lineRefusal(land, step);
  // the corners are well as they stand, and only the curve through them is not
  if (t === "crosses" && step.boundary === undefined && step.boundarySoft) return "Drawn as a flowing curve, your line crosses itself, so I left it with its true corners. Move a corner, then try the curve again.";
  if (t === "crosses") return "That line crosses itself, so I cannot tell which side is your land. Move a corner so the line goes round once.";
  if (t === "no-room") return "That line leaves no room inside it. Spread the corners out so there is land between them.";
  return "";
}

const stretches = (n: number) => (n === 1 ? "1 stretch" : `${n} stretches`);

/**
 * What a change to the land did to the edge and to what stood near it, in my
 * own words: the living fence laid along the new line (or opened and closed
 * for the gate), what was added and what was taken away, the gate moved onto
 * the line, and what was moved inside. Read from the design before the change
 * and after it, so it says what was done (shared/wedding/land.ts, edgeChange).
 * Empty when the change moved nothing.
 */
export function edgeWords(before: Pick<Plan, "items" | "land">, after: Pick<Plan, "items" | "land">, opts: { gateAsked?: boolean; gate?: Point } = {}): string {
  const c = edgeChange(before, after, opts.gateAsked ? opts.gate : undefined);
  const out: string[] = [];
  if (c.troubled) {
    // a line saved before lines were checked: the rules move only the gate onto it
    const t = lineTrouble(after.land.boundary ?? [], !!after.land.boundarySoft);
    out.push(`Your line ${t === "crosses" ? "crosses itself" : "leaves no room inside it"}, so I moved only the gate onto it. Draw the line again and the living fence will follow it.`);
    return out.join(" ");
  }
  // a stretch taken away was no guest's promise; one the couple drew or named under a name of its own is never taken away
  const keepTip = "A stretch with a name of its own is never taken away.";
  if (c.fence === "moved") {
    if (c.atGate) out.push(c.closed ? "I opened the living fence where the gate now stands, and closed it where the gate stood." : "I opened the living fence where the gate now stands.");
    else if (c.sameLine) out.push("I put the living fence back on your line.");
    else out.push("I moved the living fence onto the new line.");
    // a row moved off the line keeps its place only under a name of its own: say how many went back, and how to keep one
    if (c.away && !c.atGate) out.push(`${c.away === 1 ? "1 stretch of the living fence stood" : `${c.away} stretches of the living fence stood`} away from the line, and I laid ${c.away === 1 ? "it" : "them"} back on it. To keep a stretch where you put it, give it a name of its own.`);
    const added = c.atGate ? 0 : c.added;
    if (c.atGate && c.removed) out.push(`${c.removed === 1 ? "I took away the stretch that stood where the gate now is, since no guest had promised it." : `I took away the ${c.removed} stretches that stood where the gate now is, since no guest had promised them.`} ${keepTip}`);
    else if (added && c.removed) out.push(`I added ${stretches(added)} of the same plants and took away ${stretches(c.removed)} no guest had promised. ${keepTip}`);
    else if (added) out.push(`The fence is longer now, so I added ${stretches(added)} of the same plants.`);
    else if (c.removed) out.push(`The fence is shorter now, so I took away ${stretches(c.removed)} no guest had promised. ${keepTip}`);
  }
  // rows with no stretch along the line stay near where they stood, and are counted
  if (c.left) out.push(`${c.left === 1 ? "1 stretch of the living fence had no place along the line, so I left it where it stood, or brought it inside if the line left it out." : `${c.left} stretches of the living fence had no place along the line, so I left them where they stood, or brought them inside where the line left them out.`}`);
  if (c.gateMoved && !(opts.gateAsked && !opts.gate)) out.push("The gate moved onto the line.");
  // lane 4: a shape of one's own that a much smaller frame could no longer hold went back to an oval (apply.ts, land.set):
  // a drawn shape never goes without a word, and Undo of the change brings it back
  const drawn = new Set(before.items.filter((i) => i.outline).map((i) => i.id));
  const lost = after.items.filter((i) => !i.outline && drawn.has(i.id)).map((i) => i.label);
  // the report names what moved, not which one: a thing that lost its shape is said once, under the lost shapes, and
  // another of the same name that only moved is still said
  const unsaid = [...lost];
  const pulled = c.pulled.filter((n) => {
    if (c.outside.includes(n)) return false;
    const at = unsaid.indexOf(n);
    if (at < 0) return true;
    unsaid.splice(at, 1);
    return false;
  });
  if (pulled.length) out.push(`I moved ${namesWords(pulled)} inside the line.`);
  if (c.outside.length) out.push(`${cap(namesWords(c.outside))} ${c.outside.length === 1 ? "is" : "are"} too big to fit inside the line, so ${c.outside.length === 1 ? "it reaches" : "they reach"} past it.`);
  if (lost.length) out.push(`The land became too small for the shape you drew for ${namesWords(lost)}, so I drew ${lost.length === 1 ? "it in its plain shape" : "them in their plain shapes"} again. Undo brings ${lost.length === 1 ? "its shape" : "their shapes"} back.`);
  return out.join(" ");
}

/* ---------------- the shape of the land ---------------- */

/** The shape every new design begins with. */
export const BEGAN_AS: LandShape = "coast";

/** The order the cards come in, and what each says. */
export const SHAPE_CARDS: { shape: LandShape; name: string; line: string }[] = [
  { shape: "coast", name: "Wandering coast", line: "A line that wanders, like a shore." },
  { shape: "oblong", name: "Oblong", line: "Long and softly uneven." },
  { shape: "oval", name: "Oval", line: "Calm and rounded, with no sharp turns." },
  { shape: "bean", name: "Bean", line: "Rounded, with one sheltered bay on a long side." },
  { shape: "square", name: "Square", line: "For square land. It keeps its true corners." },
];

/** The seed of a shape: the design's own id (the sample uses the one it was made with), and a counter for "Try another". */
export const landSeed = (planId: string) => (planId === "demo" ? "sample" : planId);
export const outlineSeed = (planId: string, n: number) => (n > 0 ? `${landSeed(planId)}~${n}` : landSeed(planId));

/** How many other outlines of a shape this tab has tried, kept in this browser tab only. */
export type ShapeTries = Partial<Record<LandShape, number>>;
const triesKey = (planId: string) => `wr-shape-tries:${planId}`;
export function readTries(planId: string): ShapeTries {
  try {
    const v = JSON.parse(window.sessionStorage.getItem(triesKey(planId)) ?? "{}") as ShapeTries;
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}
export function writeTries(planId: string, tries: ShapeTries): void {
  try {
    window.sessionStorage.setItem(triesKey(planId), JSON.stringify(tries));
  } catch {
    /* no room, or no storage: the counter starts again, nothing is lost */
  }
}

const sameLine = (a: Point[], b: Point[]) => a.length === b.length && a.every((p, i) => Math.abs(p.x - b[i].x) < 0.06 && Math.abs(p.y - b[i].y) < 0.06);

/** Which shape the land's line is, and which outline of it: null for a line someone drew or changed. A land with no line is no shape either. */
export function shapeNow(land: Pick<Land, "widthM" | "depthM" | "boundary">, planId: string, tries: ShapeTries = {}): { shape: LandShape; n: number } | null {
  const line = land.boundary;
  if (!line) return null;
  for (const { shape } of SHAPE_CARDS) {
    const most = shape === "square" ? 0 : Math.max(0, Math.min(200, tries[shape] ?? 0));
    for (let n = 0; n <= most; n++) {
      if (sameLine(line, landOutline(shape, land.widthM, land.depthM, outlineSeed(planId, n)))) return { shape, n };
    }
  }
  return null;
}

/** The one step that gives the land a shape: the new line, drawn soft except the square, and the gate moved onto it. */
export function shapeStep(land: Pick<Land, "widthM" | "depthM" | "gate">, planId: string, shape: LandShape, n = 0): Step {
  const r = reshape(land, outlineSeed(planId, n), shape);
  return { step: "land.set", boundary: r.boundary, boundarySoft: shapeIsSoft(shape), gate: r.gate };
}

/**
 * How many things would end up outside a new line, and so be moved just inside
 * it. A line counts if any of its points would. The living fence is not
 * counted: it follows the line wherever it goes. Nothing is moved by counting.
 */
export function outsideCount(plan: Pick<Plan, "items" | "land">, boundary: Point[]): number {
  const frame = { widthM: plan.land.widthM, depthM: plan.land.depthM, boundary };
  const fence = new Set(edgeFence(plan.items).map((it) => it.id));
  let n = 0;
  for (const it of plan.items) {
    if (fence.has(it.id)) continue;
    // lane 4: a shape of its own counts when any point of its ring would be outside
    const pts = it.path?.length ? it.path : (ringOf(it) ?? (it.at ? [it.at] : []));
    if (pts.some((p) => !onTheLand(frame, p))) n++;
  }
  return n;
}

/** What picking a shape would do: the one step to send, and how many placed things would end up outside its line. */
export function pickPlan(plan: Pick<Plan, "id" | "items" | "land">, shape: LandShape, n = 0): { step: Step; outside: number } {
  const step = shapeStep(plan.land, plan.id, shape, n);
  return { step, outside: step.step === "land.set" && step.boundary ? outsideCount(plan, step.boundary) : 0 };
}

/** "100 by 100 meters", without the long tails a scaled picture leaves. */
export function sizeWords(land: Pick<Land, "widthM" | "depthM">): string {
  return `${Math.round(land.widthM).toLocaleString("en-US")} by ${Math.round(land.depthM).toLocaleString("en-US")} meters`;
}

/** The size as a summary says it: the smallest map, square and with no line, is the one tree in a pot, so it says so. */
export function summarySize(land: Pick<Land, "widthM" | "depthM" | "boundary">): string | null {
  return !land.boundary && land.widthM === 5 && land.depthM === 5 ? "a pot on a step or a windowsill" : null;
}

/** The point halfway along a line: where its grip sits. */
export function pathMiddle(path: Point[]): Point {
  const total = pathLength(path);
  if (path.length < 2 || total === 0) return path[0] ?? { x: 0, y: 0 };
  let left = total / 2;
  for (let i = 1; i < path.length; i++) {
    const seg = dist(path[i - 1], path[i]);
    if (left <= seg && seg > 0) {
      const t = left / seg;
      return { x: path[i - 1].x + (path[i].x - path[i - 1].x) * t, y: path[i - 1].y + (path[i].y - path[i - 1].y) * t };
    }
    left -= seg;
  }
  return path[path.length - 1];
}

/* ---------------- a remembrance tree ---------------- */

/**
 * What "Place a remembrance tree" on the living map chooses in the design: a
 * great tree that suits this land, the first the library offers for it,
 * marked as a remembrance so the next tap on the map places it.
 */
export function remembranceChoice(land: Land): Extract<Choice, { kind: "plant" }> | null {
  const tree = plantsFor("great-tree", land)[0];
  return tree ? { kind: "plant", role: "great-tree", plantId: tree.id, remembrance: true } : null;
}

/* ---------------- wild neighbors ---------------- */

/**
 * What "Place its home" does for a wild neighbor: a home for wildlife that
 * carries the neighbor's own label (so the next tap on the map places it), or,
 * for one that lives in a pond or a hedge, a pointer to the palette group we
 * already have for that.
 */
export function homeAction(n: Pick<Neighbor, "via" | "homeLabel">): { choice: Choice; group: string; go?: undefined } | { choice?: undefined; group: string; go: { label: string; group: string } } {
  if (n.via === "pond") return { group: "water", go: { label: "Show me the pond", group: "water" } };
  if (n.via === "hedgerow") return { group: "fence", go: { label: "Show me the living fence", group: "fence" } };
  return { group: "wild", choice: { kind: "place", role: "habitat", label: n.homeLabel } };
}

/* ---------------- setting the scale, and the land as it was ---------------- */

const clampIn = (p: Point, w: number, d: number): Point => ({ x: r1(Math.min(w, Math.max(0, p.x))), y: r1(Math.min(d, Math.max(0, p.y))) });

/**
 * The one step that sets a picture's scale, and what it says. The land takes
 * the picture's size. A line that is still one of the shapes to pick from
 * grows with it, so it keeps its place over the picture. A line the person
 * drew stays where it is when it still fits, and is stretched to fit when it
 * does not, and either way it is said plainly.
 */
export function scaleStep(land: Land, planId: string, r: Pick<ScaleResult, "mPerPx" | "widthM" | "depthM">): { step: Step; said: string } {
  const base = { step: "land.set" as const, widthM: r.widthM, depthM: r.depthM, image: { at: { x: 0, y: 0 }, mPerPx: r.mPerPx, scaled: true } };
  const size = sizeWords(r);
  const now = land.boundary ? shapeNow(land, planId) : null;
  if (land.boundary && now) {
    const s = shapeStep({ widthM: r.widthM, depthM: r.depthM, gate: { x: (land.gate.x * r.widthM) / land.widthM, y: (land.gate.y * r.depthM) / land.depthM } }, planId, now.shape, now.n);
    if (s.step === "land.set") return { step: { ...base, boundary: s.boundary, boundarySoft: s.boundarySoft, gate: s.gate }, said: `The scale is set. Your land is now ${size}, and its shape grew with the picture.` };
  }
  if (land.boundary) {
    const fits = land.boundary.every((p) => p.x <= r.widthM && p.y <= r.depthM);
    if (fits) return { step: { ...base, ...(land.gate ? { gate: clampIn(land.gate, r.widthM, r.depthM) } : {}) }, said: `The scale is set. Your land is now ${size}. I left the line you drew where it was, so move its corners onto the picture if they no longer sit right.` };
    const kx = r.widthM / land.widthM;
    const ky = r.depthM / land.depthM;
    const boundary = land.boundary.map((p) => clampIn({ x: p.x * kx, y: p.y * ky }, r.widthM, r.depthM));
    const gate = land.gate ? clampIn({ x: land.gate.x * kx, y: land.gate.y * ky }, r.widthM, r.depthM) : undefined;
    return {
      step: { ...base, boundary, ...(land.boundarySoft ? { boundarySoft: true } : {}), ...(gate ? { gate } : {}) },
      said: `The scale is set. Your land is now ${size}. The line you drew did not fit, so I stretched it with the land. Check its corners against the picture.`,
    };
  }
  return { step: { ...base, ...(land.gate ? { gate: clampIn(land.gate, r.widthM, r.depthM) } : {}) }, said: `The scale is set. Your land is now ${size}.` };
}

/** The land as it was before a picture changed its size: kept in this browser, so it can be put back after the picture goes. */
export interface LandBefore {
  widthM: number;
  depthM: number;
  boundary?: Point[];
  boundarySoft?: boolean;
  gate?: Point;
}
const beforeKey = (planId: string) => `wr-land-before:${planId}`;
export function rememberLandBefore(planId: string, land: Land): void {
  try {
    if (window.localStorage.getItem(beforeKey(planId))) return; // the first size is the one worth keeping
    const keep: LandBefore = { widthM: land.widthM, depthM: land.depthM, boundary: land.boundary, boundarySoft: land.boundarySoft, gate: land.gate };
    window.localStorage.setItem(beforeKey(planId), JSON.stringify(keep));
  } catch {
    /* no storage: the way back is only the undo */
  }
}
export function readLandBefore(planId: string): LandBefore | null {
  try {
    const v = JSON.parse(window.localStorage.getItem(beforeKey(planId)) ?? "null") as LandBefore | null;
    return v && typeof v.widthM === "number" && typeof v.depthM === "number" ? v : null;
  } catch {
    return null;
  }
}
export function forgetLandBefore(planId: string): void {
  try {
    window.localStorage.removeItem(beforeKey(planId));
  } catch {
    /* nothing to forget */
  }
}
/** The step that puts the land back to the size and line it had before. */
export function landBackStep(b: LandBefore): Step {
  return { step: "land.set", widthM: b.widthM, depthM: b.depthM, boundary: b.boundary ?? null, ...(b.boundary && b.boundarySoft ? { boundarySoft: true } : {}), ...(b.gate ? { gate: b.gate } : {}) };
}

/* ---------------- what a tap and a Done mean while a tool is on ---------------- */

/**
 * A tap on something already on the map, while a tool is on: with Select it
 * selects the thing and with Talk it pins a note to it; with anything chosen
 * to place (or a line being drawn) it is a tap on the land at that spot, so a
 * shrub can go under a canopy tree. Designers stack layers.
 */
export function tapOnItemPlaces(tool: string): boolean {
  return tool !== "select" && tool !== "talk";
}

/**
 * What "Done" does with a line being drawn: a path, creek or swale with two
 * points or more is kept ("finish"), a new property line with three corners or
 * more is closed ("close"), one too short to keep is asked about ("ask"), and
 * anything else simply ends the tool ("end"). Nothing drawn is thrown away
 * without a word.
 */
export function doneMeans(tool: string, points: number, hasBoundary: boolean): "finish" | "close" | "ask" | "end" {
  if (tool === "line") return points >= 2 ? "finish" : points === 1 ? "ask" : "end";
  if (tool === "boundary" && !hasBoundary) return points >= 3 ? "close" : points > 0 ? "ask" : "end";
  return "end";
}
