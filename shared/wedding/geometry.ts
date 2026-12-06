/*
 * Small shared measurements the map and the rules both need: how wide a
 * crown is after so many years, what an item is called, and where each plant
 * of a row or a filled area stands. Pure, and the same on server and client.
 */

import { plantById } from "./plants";
import { ROLE_KIND, layerInfo, type Item, type ItemRole, type Land, type Point, type Years } from "./types";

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
  "layer-plant": "Food forest plant",
  well: "Spring or well",
  tank: "Water tank",
  greywater: "Greywater bed",
  blackwater: "Compost toilet or septic",
  compost: "Compost",
  habitat: "A home for wild neighbors",
  building: "Building",
  zone: "Area",
  healing: "Healing whole",
  creek: "Creek",
  swale: "Swale",
  path: "Path",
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

type Sized = Pick<Item, "role" | "plantId" | "custom"> & Pick<Partial<Item>, "layer">;

/** The plain name of a role. A land design has no wedding, so its mound is just "The mound". */
export function roleName(role: ItemRole, kind?: "wedding" | "land"): string {
  return role === "mound" && kind === "land" ? "The mound" : ROLE_NAME[role];
}

/** The plain name of what an item is: "Pear", "Pond", "Helping hands". A food forest plant with no library match is named by its layer. */
export function itemName(item: Sized, kind?: "wedding" | "land"): string {
  return plantById(item.plantId)?.name ?? item.custom?.name ?? (item.role === "layer-plant" ? layerInfo(item.layer)?.name : undefined) ?? roleName(item.role, kind);
}

/** Crown width of one plant at maturity, in meters. Zero for things that are not plants. */
export function matureCrown(item: Sized): number {
  if (ROLE_KIND[item.role] !== "plant") return 0;
  return plantById(item.plantId)?.crownM ?? item.custom?.crownM ?? (item.role === "layer-plant" ? layerInfo(item.layer)?.crownM : undefined) ?? ROLE_CROWN[item.role] ?? 2;
}

/** Crown width of one plant after `years`, in meters. A sapling is never drawn smaller than 0.6 m. */
export function crownAt(item: Sized, years: Years): number {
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

/* ---------------- the property line and drawn lines ---------------- */

/**
 * A soft, irregular, oblong outline inside a rectangle: the shape a new design
 * begins with, because land in the wild has no straight sides. Built from a
 * few slow waves around an oval, so it flows, and seeded, so the same design
 * always has the same shape. It covers about two thirds of the rectangle.
 */
export function organicBoundary(widthM: number, depthM: number, seed: string, corners = 16): Point[] {
  const rnd = seeded(`shape:${seed}`);
  const cx = widthM / 2;
  const cy = depthM / 2;
  const rx = (widthM / 2) * 0.97;
  const ry = (depthM / 2) * 0.97;
  const a2 = rnd() * Math.PI * 2;
  const a3 = rnd() * Math.PI * 2;
  const a5 = rnd() * Math.PI * 2;
  const m2 = 0.06 + rnd() * 0.04;
  const m3 = 0.04 + rnd() * 0.03;
  const m5 = 0.015 + rnd() * 0.015;
  const most = m2 + m3 + m5;
  const out: Point[] = [];
  for (let i = 0; i < corners; i++) {
    const t = (i / corners) * Math.PI * 2;
    const k = 1 - most + m2 * Math.cos(2 * t + a2) + m3 * Math.cos(3 * t + a3) + m5 * Math.cos(5 * t + a5);
    const x = Math.min(widthM, Math.max(0, cx + rx * k * Math.cos(t)));
    const y = Math.min(depthM, Math.max(0, cy + ry * k * Math.sin(t)));
    out.push({ x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 });
  }
  return out;
}

/** The shapes a person can pick for their land before they have a line of their own. */
export type LandShape = "oblong" | "oval" | "bean" | "coast" | "square";
export const LAND_SHAPES: LandShape[] = ["oblong", "oval", "bean", "coast", "square"];

/**
 * The outline of a land of a chosen shape inside a rectangle. "oblong" is the
 * shape every new design begins with. "oval" is calm, "bean" has one sheltered
 * bay, "coast" wanders the most, and "square" is the plain rectangle with true
 * corners, for people whose land is one. All but the square are soft: the map
 * draws them as one flowing curve.
 */
export function landOutline(shape: LandShape, widthM: number, depthM: number, seed: string, corners = 16): Point[] {
  if (shape === "oblong") return organicBoundary(widthM, depthM, seed, corners);
  if (shape === "square") {
    return [
      { x: 0, y: 0 },
      { x: widthM, y: 0 },
      { x: widthM, y: depthM },
      { x: 0, y: depthM },
    ];
  }
  const rnd = seeded(`shape:${shape}:${seed}`);
  const cx = widthM / 2;
  const cy = depthM / 2;
  const rx = (widthM / 2) * 0.97;
  const ry = (depthM / 2) * 0.97;
  const turn = rnd() * Math.PI * 2;
  // the bay of a bean sits on a long side, a little off its middle
  const bayAt = (rnd() < 0.5 ? Math.PI / 2 : -Math.PI / 2) + (rnd() - 0.5) * 0.9;
  const waves =
    shape === "oval"
      ? [0.015, 0.012, 0.006]
      : shape === "bean"
        ? [0.03, 0.02, 0.01]
        : [0.09 + rnd() * 0.04, 0.07 + rnd() * 0.03, 0.04 + rnd() * 0.02];
  const most = waves[0] + waves[1] + waves[2];
  const out: Point[] = [];
  for (let i = 0; i < corners; i++) {
    const t = (i / corners) * Math.PI * 2;
    let k = 1 - most + waves[0] * Math.cos(2 * t + turn) + waves[1] * Math.cos(3 * t + turn * 1.7) + waves[2] * Math.cos(5 * t + turn * 2.3);
    if (shape === "bean") {
      let dt = t - bayAt;
      while (dt > Math.PI) dt -= Math.PI * 2;
      while (dt < -Math.PI) dt += Math.PI * 2;
      k -= 0.26 * Math.exp(-(dt * dt) / (2 * 0.42 * 0.42));
    }
    const x = Math.min(widthM, Math.max(0, cx + rx * k * Math.cos(t)));
    const y = Math.min(depthM, Math.max(0, cy + ry * k * Math.sin(t)));
    out.push({ x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 });
  }
  return out;
}

/** Whether a chosen shape is drawn as one flowing curve. Only the square keeps true corners. */
export const shapeIsSoft = (shape: LandShape) => shape !== "square";

/**
 * A closed line through the corners as one flowing curve (Catmull-Rom turned
 * into cubic curves), as an SVG path in meters. For a soft, dreamed boundary
 * and for anything else that should read as grown, not ruled.
 */
export function softPath(corners: Point[]): string {
  const n = corners.length;
  if (n < 3) return "";
  const r = (v: number) => Math.round(v * 100) / 100;
  let d = `M${r(corners[0].x)} ${r(corners[0].y)}`;
  for (let i = 0; i < n; i++) {
    const p0 = corners[(i - 1 + n) % n];
    const p1 = corners[i];
    const p2 = corners[(i + 1) % n];
    const p3 = corners[(i + 2) % n];
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 };
    const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
    d += `C${r(c1.x)} ${r(c1.y)} ${r(c2.x)} ${r(c2.y)} ${r(p2.x)} ${r(p2.y)}`;
  }
  return `${d}Z`;
}

/** Area inside a closed line of corners, in square meters. */
export function polyArea(corners: Point[]): number {
  let twice = 0;
  for (let i = 0; i < corners.length; i++) {
    const a = corners[i];
    const b = corners[(i + 1) % corners.length];
    twice += a.x * b.y - b.x * a.y;
  }
  return Math.abs(twice) / 2;
}

/** Whether a point lies inside a closed line of corners. */
export function inPoly(p: Point, corners: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = corners.length - 1; i < corners.length; j = i++) {
    const a = corners[i];
    const b = corners[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Length of a line drawn point by point, in meters. */
export function pathLength(points: Point[]): number {
  let m = 0;
  for (let i = 1; i < points.length; i++) m += dist(points[i - 1], points[i]);
  return m;
}

/** The land's corners: its drawn property line, or the whole rectangle. */
export function landCorners(land: Pick<Land, "widthM" | "depthM" | "boundary">): Point[] {
  if (land.boundary && land.boundary.length >= 3) return land.boundary;
  return [{ x: 0, y: 0 }, { x: land.widthM, y: 0 }, { x: land.widthM, y: land.depthM }, { x: 0, y: land.depthM }];
}

/** The land's area in square meters, inside its property line when one is drawn. */
export const landArea = (land: Pick<Land, "widthM" | "depthM" | "boundary">) => polyArea(landCorners(land));

/** Whether a point is on the land, inside its property line when one is drawn. */
export const onTheLand = (land: Pick<Land, "widthM" | "depthM" | "boundary">, p: Point) => inPoly(p, landCorners(land));

/** An area in plain words: "640 m²", "1.2 hectares (3 acres)". */
export function areaWords(m2: number): string {
  if (m2 < 2000) return `${Math.round(m2).toLocaleString("en-US")} m²`;
  const ha = m2 / 10000;
  const ac = m2 / 4046.86;
  // two decimals under ten, so 0.95 and 1.05 hectares do not both read as "1 hectare"
  const r = (n: number) => (n < 10 ? Math.round(n * 100) / 100 : Math.round(n));
  return `${r(ha)} ${r(ha) === 1 ? "hectare" : "hectares"} (${r(ac)} ${r(ac) === 1 ? "acre" : "acres"})`;
}
