/*
 * The map's arithmetic: how much room each item takes on the land (its
 * footprint), where its stake number and name go, and what a screen reader
 * hears for it. Pure functions, so the drawing code stays small and the
 * tests can reach them.
 */

import { crownAt, itemName, pathLength, plantPoints } from "@shared/wedding/geometry";
import { BUILDING_LOOKS, GARDEN_STYLES, LAYERS, ROLE_KIND, buildingLook, gardenStyle, isLine, layerInfo, type BuildingLook, type GardenStyle, type Item, type ItemRole, type Layer, type Plan, type Point, type Years } from "@shared/wedding/types";

/** Who has claimed an item, as the screens pass it in. */
export interface ClaimInfo {
  label?: string;
  full: boolean;
  mine?: boolean;
}

export interface ItemAriaExtras {
  spot?: number;
  claim?: ClaimInfo;
  planted?: boolean;
  /** the map shows claims and nobody has claimed this one */
  unclaimed?: boolean;
  /** a land design has no wedding, so its mound is only "The mound" */
  kind?: "wedding" | "land";
}

/** What a screen reader says for an item: its name, its place in the speech, and its state. */
export function itemAria(item: Pick<Item, "role" | "plantId" | "custom" | "label" | "qty" | "when" | "round"> & Pick<Partial<Item>, "layer" | "path" | "style">, extras: ItemAriaExtras = {}): string {
  const name = itemName(item, extras.kind);
  const parts: string[] = [name];
  // a garden says how it is grown: mixed together, among young trees, or in rows
  const grown = gardenStyle(item);
  if (grown) parts.push(GARDEN_PHRASE[grown]);
  const layer = item.role === "layer-plant" ? layerInfo(item.layer) : undefined;
  if (layer && layer.name.toLowerCase() !== name.toLowerCase()) parts.push(LAYER_PHRASE[layer.id]);
  if (isLine(item.role) && item.path && item.path.length > 1) {
    const m = Math.round(pathLength(item.path));
    parts.push(`${m} ${m === 1 ? "meter" : "meters"} long`);
  }
  const label = item.label.trim();
  if (label && label.toLowerCase() !== name.toLowerCase()) parts.push(label);
  if (item.qty > 1) parts.push(`${item.qty} plants`);
  if (extras.spot !== undefined) parts.push(`spot ${extras.spot}`);
  const c = extras.claim;
  if (c) {
    if (c.mine) parts.push("you are bringing it");
    else if (c.label) parts.push(`brought by ${c.label}`);
    else parts.push("claimed");
    if (!c.full) parts.push("some still open");
  } else if (extras.unclaimed) {
    parts.push("not claimed yet");
  }
  if (extras.planted) parts.push("planted");
  if (item.when === "later") {
    const word = item.role === "layer-plant" ? "to plant later" : NEW_ROLES.has(item.role) ? "for later" : "planted later";
    parts.push(item.round ? `${word}, ${item.round}` : word);
  }
  return parts.join(", ");
}

/**
 * The look a house or a building is drawn in. A long one is an earthship
 * unless it was given a pitched roof: the round looks are for homes about
 * as wide as they are deep, or with no size given at all.
 */
export function lookOf(item: Pick<Item, "role"> & Pick<Partial<Item>, "area" | "look">): BuildingLook | undefined {
  const look = buildingLook(item);
  if (!look) return undefined;
  const long = !!item.area && Math.max(item.area.w, item.area.h) / Math.min(item.area.w, item.area.h) > 1.3;
  return long && look !== "pitched" && look !== "earthship" ? "earthship" : look;
}

/** How a garden is grown, as a screen reader says it after the word "Garden". */
export const GARDEN_PHRASE: Record<GardenStyle, string> = {
  polyculture: "a mixed polyculture",
  "young-forest": "a young forest garden",
  rows: "in rows",
};

/** What a layer is called in a sentence: "an herb", "a tall tree". */
const LAYER_PHRASE: Record<Layer, string> = {
  1: "a tall tree",
  2: "a low tree",
  3: "a shrub",
  4: "an herb",
  5: "a ground cover",
  6: "a root",
  7: "a vine",
  8: "a mushroom",
  9: "a water plant",
};

/** The roles the land designer added: a later one says "for later" instead of "planted later". */
const NEW_ROLES = new Set<ItemRole>(["layer-plant", "well", "tank", "greywater", "blackwater", "compost", "habitat", "building", "zone", "creek", "swale", "path"]);

/* ---------------- footprints ---------------- */

export type FootShape = "circle" | "ellipse" | "box" | "capsule";

/** The room an item takes: a rotated box or ellipse, with half extents in meters. */
export interface Foot {
  id: string;
  shape: FootShape;
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  /** degrees, for rows */
  angle: number;
  /** where its stake number sits */
  first: Point;
  /** drawn width of one plant, 0 for places */
  crown: number;
  kind: "plant" | "place" | "gift";
}

/**
 * How big each place is, in meters, from the land's shorter side `S`: a share
 * of it, held between what the thing could really be in a backyard and on a
 * hectare. The couple's own `area` always wins.
 */
const clampN = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
function placeSize(role: ItemRole, S: number): [number, number] {
  const sq = (share: number, lo: number, hi: number): [number, number] => {
    const v = clampN(S * share, lo, hi);
    return [v, v];
  };
  const rect = (share: number, lo: number, hi: number, ratio: number): [number, number] => {
    const v = clampN(S * share, lo, hi);
    return [v, v * ratio];
  };
  switch (role) {
    case "pond":
      return rect(0.16, 2, 16, 0.8);
    case "house":
      return rect(0.07, 2.4, 6, 0.8);
    case "garden":
      return rect(0.12, 2, 12, 0.75);
    case "mound":
      return sq(0.055, 1.2, 5.2);
    case "gazebo":
      return sq(0.05, 1.2, 4);
    case "sleep-shelter":
      return rect(0.05, 1.8, 5, 0.6);
    case "bath":
      return sq(0.036, 1.2, 3.6);
    case "hives":
      return sq(0.1, 2, 10);
    case "hens":
      return sq(0.07, 1.8, 6.8);
    case "goats":
      return sq(0.085, 2.2, 8.4);
    case "well":
      return sq(0.022, 0.8, 2);
    case "tank":
      return sq(0.03, 1.2, 3.2);
    case "greywater":
      return rect(0.06, 2, 6, 0.55);
    case "blackwater":
      return sq(0.024, 1, 2.4);
    case "compost":
      return sq(0.03, 1.2, 3);
    case "habitat":
      return sq(0.022, 0.7, 1.8);
    case "building":
      return rect(0.07, 2.4, 8, 0.7);
    case "zone":
      return rect(0.16, 4, 24, 0.7);
    default:
      return sq(0.024, 0.6, 2.4);
  }
}
const ELLIPSE_ROLES = new Set<ItemRole>(["pond"]);
const BOX_ROLES = new Set<ItemRole>(["house", "garden", "sleep-shelter", "greywater", "building", "zone"]);

/** The larger side of the land, which sizes the map's small marks. */
export const larger = (w: number, d: number) => Math.max(w, d, 1);

/** A drawn line's foot: the tightest tilted box around its points, lined up with its first and last point. */
function lineFoot(item: Item, path: Point[], L: number): Foot {
  const a = path[0];
  const b = path[path.length - 1];
  const ang = Math.atan2(b.y - a.y, b.x - a.x);
  const cos = Math.cos(ang);
  const sin = Math.sin(ang);
  let u0 = Infinity;
  let u1 = -Infinity;
  let v0 = Infinity;
  let v1 = -Infinity;
  for (const p of path) {
    const pu = (p.x - a.x) * cos + (p.y - a.y) * sin;
    const pv = -(p.x - a.x) * sin + (p.y - a.y) * cos;
    u0 = Math.min(u0, pu);
    u1 = Math.max(u1, pu);
    v0 = Math.min(v0, pv);
    v1 = Math.max(v1, pv);
  }
  const thick = L * 0.012;
  const cu = (u0 + u1) / 2;
  const cv = (v0 + v1) / 2;
  return {
    id: item.id,
    shape: "capsule",
    cx: a.x + cu * cos - cv * sin,
    cy: a.y + cu * sin + cv * cos,
    rx: (u1 - u0) / 2 + thick,
    ry: (v1 - v0) / 2 + thick,
    angle: (ang * 180) / Math.PI,
    first: a,
    crown: 0,
    kind: "place",
  };
}

/**
 * The smallest a plant is ever drawn, in meters, so it can still be seen and
 * told apart on a phone: a sapling on a hectare is a speck otherwise. The
 * small plants of a food forest (herbs, ground cover, roots, vines,
 * mushrooms, water plants) get a little more room, because their paintings
 * are how one layer is told from another.
 */
export function minCrown(item: Pick<Item, "role" | "layer">, L: number): number {
  if (item.role !== "layer-plant") return L * 0.0125;
  return L * ((item.layer ?? 1) >= 4 ? 0.034 : 0.024);
}

export function footOf(item: Item, years: Years, w: number, d: number): Foot | null {
  const L = larger(w, d);
  if (isLine(item.role) && item.path && item.path.length >= 2) return lineFoot(item, item.path, L);
  if (!item.at) return null;
  const kind = ROLE_KIND[item.role];
  const { at } = item;
  if (kind === "plant") {
    // a food forest plant is drawn a little larger at the smallest sizes, so its glyph can be read
    const crown = Math.max(crownAt(item, years), minCrown(item, L));
    if (item.row) {
      const dx = item.row.x - at.x;
      const dy = item.row.y - at.y;
      const len = Math.hypot(dx, dy);
      return {
        id: item.id,
        shape: "capsule",
        cx: at.x + dx / 2,
        cy: at.y + dy / 2,
        rx: len / 2 + crown / 2,
        ry: crown / 2,
        angle: (Math.atan2(dy, dx) * 180) / Math.PI,
        first: at,
        crown,
        kind,
      };
    }
    if (item.area) {
      return {
        id: item.id,
        shape: "box",
        cx: at.x,
        cy: at.y,
        rx: item.area.w / 2,
        ry: item.area.h / 2,
        angle: 0,
        first: plantPoints(item)[0] ?? at,
        crown,
        kind,
      };
    }
    return { id: item.id, shape: "circle", cx: at.x, cy: at.y, rx: crown / 2, ry: crown / 2, angle: 0, first: at, crown, kind };
  }
  let [pw, ph] = placeSize(item.role, Math.min(w, d));
  if (item.area) {
    pw = item.area.w;
    ph = item.area.h;
  }
  // on a very large land a place still has to be seen
  const grow = Math.max(1, (L * 0.02) / Math.max(pw, ph));
  pw *= grow;
  ph *= grow;
  const shape: FootShape = ELLIPSE_ROLES.has(item.role) ? "ellipse" : BOX_ROLES.has(item.role) ? "box" : "circle";
  const rx = shape === "circle" ? Math.min(pw, ph) / 2 : pw / 2;
  const ry = shape === "circle" ? rx : ph / 2;
  return { id: item.id, shape, cx: at.x, cy: at.y, rx, ry, angle: 0, first: at, crown: 0, kind };
}

/** A plain bounding radius, for rings and glows around a foot. */
export function footRadius(f: Foot): number {
  return Math.max(f.rx, f.ry);
}

/* ---------------- numbers and names ---------------- */

interface Disc {
  x: number;
  y: number;
}

/** Nudge stake discs apart so two neighbors never sit on top of each other. */
export function placeDiscs(wanted: { id: string; x: number; y: number }[], r: number): Map<string, Disc> {
  const placed: Disc[] = [];
  const out = new Map<string, Disc>();
  const step = r * 2.15;
  const tries: [number, number][] = [
    [0, 0], [1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1], [2, 0], [0, 2], [-2, 0], [0, -2],
  ];
  for (const w of wanted) {
    let pick: Disc = { x: w.x, y: w.y };
    for (const [tx, ty] of tries) {
      const c = { x: w.x + tx * step, y: w.y + ty * step };
      if (placed.every((p) => Math.hypot(p.x - c.x, p.y - c.y) >= r * 2.05)) {
        pick = c;
        break;
      }
    }
    placed.push(pick);
    out.set(w.id, pick);
  }
  return out;
}

export interface LabelRequest {
  id: string;
  text: string;
  /** the point the name belongs to */
  x: number;
  y: number;
  /** how far from that point the name must stay clear */
  clear: number;
}

export interface LabelSpot {
  x: number;
  y: number;
  anchor: "middle" | "start" | "end";
}

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
const hit = (a: Box, b: Box) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

/**
 * Put each name below its item, or above, or beside it, whichever is free of
 * the stake discs and the other names. Names are set in the order given.
 */
export function placeLabels(
  reqs: LabelRequest[],
  size: number,
  obstacles: Box[],
  bounds: { w: number; d: number },
  /** `drop`: leave a name out when there is no free spot for it, instead of writing it over its neighbors */
  opts: { drop?: boolean } = {},
): Map<string, LabelSpot> {
  const out = new Map<string, LabelSpot>();
  const taken: Box[] = [...obstacles];
  const h = size * 1.05;
  const gap = size * 0.25;
  for (const r of reqs) {
    const wide = r.text.length * size * 0.4;
    const cands: LabelSpot[] = [
      { x: r.x, y: r.y + r.clear + gap + h * 0.8, anchor: "middle" },
      { x: r.x, y: r.y - r.clear - gap, anchor: "middle" },
      { x: r.x + r.clear + gap, y: r.y + h * 0.3, anchor: "start" },
      { x: r.x - r.clear - gap, y: r.y + h * 0.3, anchor: "end" },
      { x: r.x, y: r.y + r.clear + gap + h * 1.8, anchor: "middle" },
    ];
    const boxOf = (c: LabelSpot): Box => {
      let x0 = c.anchor === "middle" ? c.x - wide / 2 : c.anchor === "start" ? c.x : c.x - wide;
      x0 = Math.max(0.4, Math.min(bounds.w - wide - 0.4, x0));
      return { x0, y0: c.y - h * 0.8, x1: x0 + wide, y1: c.y + h * 0.25 };
    };
    let pick = cands[0];
    let pickBox = boxOf(pick);
    let found = false;
    for (const c of cands) {
      const b = boxOf(c);
      const inside = b.y0 >= 0.2 && b.y1 <= bounds.d - 0.2;
      if (inside && taken.every((t) => !hit(t, b))) {
        pick = c;
        pickBox = b;
        found = true;
        break;
      }
    }
    if (opts.drop && !found) continue;
    // keep the chosen name on the land: shift the anchor so the box fits
    const mid = (pickBox.x0 + pickBox.x1) / 2;
    const fixed: LabelSpot =
      pick.anchor === "middle"
        ? { ...pick, x: mid }
        : pick.anchor === "start"
          ? { ...pick, x: pickBox.x0 }
          : { ...pick, x: pickBox.x1 };
    out.set(r.id, fixed);
    taken.push(pickBox);
  }
  return out;
}

/** Cut a long name so it never runs across the map. */
export const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}...` : s);

/* ---------------- drawn lines ---------------- */

const rd = (v: number) => Math.round(v * 100) / 100;
const mid2 = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/** A line through its points as a soft path: straight for two points, gently rounded for more. */
export function smoothPath(pts: Point[]): string {
  if (pts.length === 0) return "";
  let d = `M${rd(pts[0].x)} ${rd(pts[0].y)}`;
  if (pts.length === 2) return `${d}L${rd(pts[1].x)} ${rd(pts[1].y)}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const m = mid2(pts[i], pts[i + 1]);
    d += `Q${rd(pts[i].x)} ${rd(pts[i].y)} ${rd(m.x)} ${rd(m.y)}`;
  }
  const last = pts[pts.length - 1];
  return `${d}L${rd(last.x)} ${rd(last.y)}`;
}

/** The same line moved sideways by `off` meters (to the right of the way it runs when off is positive, on a map). */
export function offsetLine(pts: Point[], off: number): Point[] {
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { x: p.x + (-(b.y - a.y) / len) * off, y: p.y + ((b.x - a.x) / len) * off };
  });
}

/** The point halfway along a line, for its label. */
export function midOfLine(pts: Point[]): Point {
  const half = pathLength(pts) / 2;
  let run = 0;
  for (let i = 1; i < pts.length; i++) {
    const seg = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    if (run + seg >= half && seg > 0) {
      const t = (half - run) / seg;
      return { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * t, y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * t };
    }
    run += seg;
  }
  return pts[0];
}

/* ---------------- what the key shows ---------------- */

/** The new things a plan holds, so the key lists only what is really on the map. */
export interface KeyFacts {
  layers: Layer[];
  lines: ItemRole[];
  places: ItemRole[];
  boundary: boolean;
  picture: boolean;
  /** the ways the plan's gardens are grown, in the order the key lists them */
  gardens: GardenStyle[];
  /** the looks of the plan's houses and buildings, as they are drawn */
  looks: BuildingLook[];
}

const KEY_PLACES: ItemRole[] = ["well", "tank", "greywater", "blackwater", "compost", "habitat", "building", "zone"];
const KEY_LINES: ItemRole[] = ["creek", "swale", "path"];

export function keyFacts(plan: Pick<Plan, "items" | "land">, ground?: string | null): KeyFacts {
  const layers = new Set<Layer>();
  const roles = new Set<ItemRole>();
  const gardens = new Set<GardenStyle>();
  const looks = new Set<BuildingLook>();
  for (const it of plan.items) {
    if (it.role === "layer-plant" && it.layer && layerInfo(it.layer)) layers.add(it.layer);
    else roles.add(it.role);
    const grown = gardenStyle(it);
    if (grown) gardens.add(grown);
    const look = lookOf(it);
    if (look) looks.add(look);
  }
  return {
    layers: LAYERS.map((l) => l.id).filter((id) => layers.has(id)),
    lines: KEY_LINES.filter((r) => roles.has(r)),
    places: KEY_PLACES.filter((r) => roles.has(r)),
    boundary: !!plan.land.boundary && plan.land.boundary.length >= 3,
    picture: !!ground && !!plan.land.image,
    gardens: GARDEN_STYLES.filter((g) => gardens.has(g)),
    looks: BUILDING_LOOKS.filter((l) => looks.has(l)),
  };
}

/* ---------------- the soft edge of the land ---------------- */

/** Points along a soft boundary (the same curve `softPath` draws), close enough together to measure a distance to it. */
export function softPoints(corners: Point[], per = 5): Point[] {
  const n = corners.length;
  const out: Point[] = [];
  if (n < 3) return out;
  for (let i = 0; i < n; i++) {
    const p0 = corners[(i - 1 + n) % n];
    const p1 = corners[i];
    const p2 = corners[(i + 1) % n];
    const p3 = corners[(i + 2) % n];
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 };
    const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
    for (let k = 0; k < per; k++) {
      const t = k / per;
      const m = 1 - t;
      out.push({ x: m * m * m * p1.x + 3 * m * m * t * c1.x + 3 * m * t * t * c2.x + t * t * t * p2.x, y: m * m * m * p1.y + 3 * m * m * t * c1.y + 3 * m * t * t * c2.y + t * t * t * p2.y });
    }
  }
  return out;
}

/** The nearest of a set of points to `p`, and how far away it is. */
export function nearestOn(points: Point[], p: Point): { at: Point; far: number } {
  let at = points[0];
  let far = Infinity;
  for (const q of points) {
    const d = Math.hypot(q.x - p.x, q.y - p.y);
    if (d < far) {
      far = d;
      at = q;
    }
  }
  return { at, far };
}
