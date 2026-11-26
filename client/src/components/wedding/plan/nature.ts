/*
 * The small pure rules behind the sun, wind, scent and Keyline cards: which
 * sides of a house have windows, what "Plant it here" and "Draw this
 * windbreak" add, the swale and the pond from the Keyline guide, a gentle
 * curve through tapped points, and the one calm line about a tree's winter
 * shade. No React in here, so the tests can reach all of it.
 */

import { compassVector, winterShadeOf, winterShadeSentence, type ShadedPlace } from "@shared/wedding/land";
import { onTheLand } from "@shared/wedding/geometry";
import { plantById, plantWord } from "@shared/wedding/plants";
import { coldWind, windbreakPlants, type ScentSpot, type ShelterSuggestion } from "@shared/wedding/scent";
import type { KeylineGuide } from "@shared/wedding/keyline";
import type { ItemIn } from "@shared/wedding/steps";
import { COMPASS, type Compass, type Item, type Land, type Plan, type Point } from "@shared/wedding/types";
import { layerPlantItem, placeItem, r1, rowItem, type GiftPlan } from "./helpers";

export const SIDE_WORD: Record<Compass, string> = { N: "north", NE: "northeast", E: "east", SE: "southeast", S: "south", SW: "southwest", W: "west", NW: "northwest" };

/* ---------------- windows ---------------- */

/** a house or a building can have windows that open */
export const hasWindowsRole = (item: Pick<Item, "role">) => item.role === "house" || item.role === "building";

/** the sides after one is switched on or off, in compass order */
export function toggleSide(sides: Compass[] | undefined, side: Compass, on: boolean): Compass[] {
  const set = new Set(sides ?? []);
  if (on) set.add(side);
  else set.delete(side);
  return COMPASS.filter((c) => set.has(c));
}

/** where a side sits around the drawing of a building, when `upIs` is at the top of the map: column and row, each 0 to 2 */
export function sideCell(side: Compass, upIs: Compass): { col: number; row: number } {
  const v = compassVector(side, upIs);
  const q = (n: number) => (Math.abs(n) < 0.3 ? 1 : n > 0 ? 2 : 0);
  return { col: q(v.x), row: q(v.y) };
}

/* ---------------- plants from the scent card ---------------- */

/** "Plant it here": one layer plant of the suggested plant at its spot, named for the plant */
export function spotItem(spot: ScentSpot): ItemIn | null {
  const plant = plantById(spot.plantId);
  if (!plant) return null;
  return { ...layerPlantItem(plant.layer, spot.at, plantWord(plant)), plantId: plant.id };
}

/* ---------------- a windbreak ---------------- */

const roleFor = (layer: number): "fence-tree" | "fence-shrub" => (layer <= 2 ? "fence-tree" : "fence-shrub");

/**
 * "Draw this windbreak": one row of the tallest suggested plant from the first
 * to the last point of the suggested line. The model holds a row as two ends,
 * so the bow in the line cannot be kept: the row is the chord, and the plants
 * in it are the ones that grow up there.
 */
export function windbreakItem(s: ShelterSuggestion, plan: Pick<Plan, "items" | "land"> & GiftPlan): ItemIn | null {
  if (!s.line || s.line.length < 2) return null;
  const plant = plantById(s.plantIds[0]);
  if (!plant) return null;
  const a = s.line[0];
  const b = s.line[s.line.length - 1];
  const item = rowItem({ kind: "plant", role: roleFor(plant.layer), plantId: plant.id }, a, b, plan);
  return item ? { ...item, label: `a windbreak of ${plant.name.toLowerCase()}` } : null;
}

/**
 * The low hedge, when no tall windbreak clears the winter sun: a row of a low
 * shrub close to the windward side of the house or garden it protects, across
 * the wind. Null when the spot would not sit on the land.
 */
export function hedgeItem(s: ShelterSuggestion, plan: Pick<Plan, "items" | "land"> & GiftPlan): ItemIn | null {
  const target = plan.items.find((i) => i.id === s.protects[0] && i.at);
  if (!target?.at) return null;
  const wind = coldWind(plan.land);
  if (!wind) return null;
  const low = windbreakPlants(plan.land)
    .filter((p) => p.layer === 3)
    .sort((a, b) => a.heightM - b.heightM)[0];
  if (!low) return null;
  const toward = compassVector(wind.from, plan.land.upIs);
  const cross = { x: -toward.y, y: toward.x };
  const { w, h } = target.area ?? { w: 6, h: 6 };
  const out = Math.abs(toward.x) * (w / 2) + Math.abs(toward.y) * (h / 2) + 3;
  const half = Math.max(5, Math.min(12, Math.max(w, h)));
  const mid = { x: target.at.x + toward.x * out, y: target.at.y + toward.y * out };
  const a = { x: r1(mid.x - cross.x * half), y: r1(mid.y - cross.y * half) };
  const b = { x: r1(mid.x + cross.x * half), y: r1(mid.y + cross.y * half) };
  if (![a, b, mid].every((p) => onTheLand(plan.land, p))) return null;
  const item = rowItem({ kind: "plant", role: "fence-shrub", plantId: low.id }, a, b, plan);
  return item ? { ...item, label: `a low hedge of ${low.name.toLowerCase()}` } : null;
}

/* ---------------- keyline ---------------- */

/** "Draw the first swale": the guide's own path, as a line */
export function swaleItem(guide: KeylineGuide, plan: Pick<Plan, "items" | "land"> & GiftPlan): ItemIn | null {
  if (!guide.swale || guide.swale.path.length < 2) return null;
  const path = guide.swale.path;
  const exists = plan.items.some((i) => i.role === "swale");
  return { role: "swale", label: exists ? "another swale" : "the first swale", at: path[0], path, qty: 1, when: "day", gift: { open: false } };
}

/** "Place a pond where water gathers": the guide's own spot and size */
export function pondItem(guide: KeylineGuide, plan: Pick<Plan, "items" | "land"> & GiftPlan): ItemIn | null {
  if (!guide.pond) return null;
  return { ...placeItem("pond", guide.pond.at, plan), area: guide.pond.area };
}

/* ---------------- a gentle curve through points ---------------- */

const r2 = (v: number) => Math.round(v * 100) / 100;

/**
 * An open line as one smooth curve that passes through every point (a
 * Catmull-Rom curve turned into cubic pieces), as an SVG path in meters. Two
 * points make a short straight piece, since there is nothing to bend.
 */
export function smoothThrough(pts: Point[]): string {
  if (pts.length === 0) return "";
  let d = `M${r2(pts[0].x)} ${r2(pts[0].y)}`;
  if (pts.length === 1) return d;
  if (pts.length === 2) return `${d}L${r2(pts[1].x)} ${r2(pts[1].y)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    d += `C${r2(p1.x + (p2.x - p0.x) / 6)} ${r2(p1.y + (p2.y - p0.y) / 6)} ${r2(p2.x - (p3.x - p1.x) / 6)} ${r2(p2.y - (p3.y - p1.y) / 6)} ${r2(p2.x)} ${r2(p2.y)}`;
  }
  return d;
}

/** the soft outline of an oval of a width and a depth around a middle, as one closed curve in meters */
export function ovalPath(at: Point, w: number, h: number): string {
  const rx = w / 2;
  const ry = h / 2;
  return `M${r2(at.x - rx)} ${r2(at.y)}A${r2(rx)} ${r2(ry)} 0 1 1 ${r2(at.x + rx)} ${r2(at.y)}A${r2(rx)} ${r2(ry)} 0 1 1 ${r2(at.x - rx)} ${r2(at.y)}Z`;
}

/* ---------------- buildings: round by default, long when asked ---------------- */

/** a building whose width and depth are about the same is drawn round */
export const isRound = (item: Pick<Item, "area">) => !item.area || Math.abs(item.area.w - item.area.h) / Math.max(item.area.w, item.area.h) < 0.15;

/** the new size for "Make it long", or for "Make it round" when it is already long: the same room, the long side about half again the short one */
export function reshape(item: Pick<Item, "area" | "role">): { w: number; h: number } {
  const w = item.area?.w ?? 6;
  const h = item.area?.h ?? 6;
  if (isRound(item)) {
    const room = w * h;
    const long = Math.sqrt(room * 1.6);
    return { w: r1(long), h: r1(room / long) };
  }
  const side = r1(Math.sqrt(w * h));
  return { w: side, h: side };
}

/* ---------------- a tree's winter shade ---------------- */

/** one calm sentence on what a grown tree does to the winter sun at a house or a garden, or null when it does nothing */
export function treeShadeLine(plan: Pick<Plan, "items" | "land">, tree: Item): string | null {
  const hit: ShadedPlace | undefined = winterShadeOf(plan, tree)[0];
  return hit ? winterShadeSentence(tree.label, hit) : null;
}

export type { Land };
