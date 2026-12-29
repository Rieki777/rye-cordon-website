/*
 * The map's arithmetic: how much room each item takes on the land (its
 * footprint), where its stake number and name go, and what a screen reader
 * hears for it. Pure functions, so the drawing code stays small and the
 * tests can reach them.
 */

import { crownAt, inPoly, itemName, pathLength, plantPoints } from "@shared/wedding/geometry";
import { insidePoint, ringOf } from "@shared/wedding/outline";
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
export function itemAria(item: Pick<Item, "role" | "plantId" | "custom" | "label" | "qty" | "when" | "round"> & Pick<Partial<Item>, "layer" | "path" | "style" | "gift">, extras: ItemAriaExtras = {}): string {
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
  // only plants are counted as plants: three log hives are three hives, and any other place keeps its number to itself
  if (item.qty > 1 && ROLE_KIND[item.role] === "plant") parts.push(`${item.qty} plants`);
  else if (item.qty > 1 && item.role === "hives") parts.push(`${item.qty} hives`);
  if (extras.spot !== undefined) parts.push(`spot ${extras.spot}`);
  const c = extras.claim;
  if (c) {
    if (c.mine) parts.push("you are bringing it");
    else if (c.label) parts.push(`brought by ${c.label}`);
    else parts.push("chosen");
    if (!c.full) parts.push("some still open");
  } else if (extras.unclaimed && item.gift?.open !== false) {
    parts.push("not chosen yet");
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
  /** lane 4: a shape of its own, in land meters: drawn, hit and outlined by this ring rather than its box */
  ring?: Point[];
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
      const ring = ringOf(item);
      return {
        id: item.id,
        shape: "box",
        cx: at.x,
        cy: at.y,
        rx: item.area.w / 2,
        ry: item.area.h / 2,
        angle: 0,
        // a patch of its own shape is numbered inside its shape
        first: ring ? (insidePoint(item) ?? at) : grownPoint(item, plantPoints(item)[0] ?? at),
        crown,
        kind,
        ...(ring ? { ring } : {}),
      };
    }
    return { id: item.id, shape: "circle", cx: at.x, cy: at.y, rx: crown / 2, ry: crown / 2, angle: 0, first: at, crown, kind };
  }
  // a shape of its own is exactly as large as it was drawn
  const ring = ringOf(item);
  if (ring && item.area) return { id: item.id, shape: "box", cx: at.x, cy: at.y, rx: item.area.w / 2, ry: item.area.h / 2, angle: 0, first: insidePoint(item) ?? at, crown: 0, kind, ring };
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
  /** how many lines the name is written on (one when left out); `text` is then its longest line */
  rows?: number;
}

export interface LabelSpot {
  x: number;
  y: number;
  anchor: "middle" | "start" | "end";
}

export interface Box {
  /** whose box this is: a thing's own box never pushes its own name away */
  id?: string;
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
    // (a hand-lettered name runs a little wider than it looks: measured generously, so two names never touch)
    const wide = r.text.length * size * 0.46 + size * 0.3;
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
      return { x0, y0: c.y - h * 0.8, x1: x0 + wide, y1: c.y + h * 0.25 + ((r.rows ?? 1) - 1) * h };
    };
    let pick = cands[0];
    let pickBox = boxOf(pick);
    let found = false;
    for (const c of cands) {
      const b = boxOf(c);
      const inside = b.y0 >= 0.2 && b.y1 <= bounds.d - 0.2;
      if (inside && taken.every((t) => (t.id !== undefined && t.id === r.id) || !hit(t, b))) {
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
  /** which of the plain marks are really on this map, so the key lists nothing that is not drawn */
  has: { tree: boolean; row: boolean; grove: boolean; pond: boolean; places: boolean; pot: boolean };
  /** lane GROVE: the plan has a family grove (listed on its own line, not as a named area) */
  familyGrove?: boolean;
}

/** The pot's small land: a few meters across, no line round it, a plant in a pot on it. It is drawn as a paved round, with no gate. */
export function potLand(plan: Pick<Plan, "items" | "land">): boolean {
  return Math.max(plan.land.widthM, plan.land.depthM) <= 8 && !(plan.land.boundary && plan.land.boundary.length >= 3) && plan.items.some((i) => i.size === "potted" || i.growing === "pot");
}

const KEY_PLACES: ItemRole[] = ["well", "tank", "greywater", "blackwater", "compost", "habitat", "building", "zone", "healing"];
const KEY_LINES: ItemRole[] = ["creek", "swale", "path"];

export function keyFacts(plan: Pick<Plan, "items" | "land">, ground?: string | null): KeyFacts {
  const layers = new Set<Layer>();
  const roles = new Set<ItemRole>();
  const gardens = new Set<GardenStyle>();
  const looks = new Set<BuildingLook>();
  let familyGrove = false;
  for (const it of plan.items) {
    // lane GROVE: the family grove has its own line in the key; it is not counted as a named area
    if (it.role === "zone" && it.grove) familyGrove = true;
    else if (it.role === "layer-plant" && it.layer && layerInfo(it.layer)) layers.add(it.layer);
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
    has: {
      tree: plan.items.some((i) => ROLE_KIND[i.role] === "plant" && !i.row && !i.area && !(i.role === "layer-plant" && (i.layer ?? 1) > 3)),
      row: plan.items.some((i) => ROLE_KIND[i.role] === "plant" && !!i.row),
      grove: plan.items.some((i) => ROLE_KIND[i.role] === "plant" && !!i.area && i.qty > 1),
      pond: roles.has("pond"),
      places: (["mound", "gazebo", "sleep-shelter", "bath", "hives", "hens", "goats"] as ItemRole[]).some((r) => roles.has(r)),
      pot: potLand(plan),
    },
    ...(familyGrove ? { familyGrove: true } : {}),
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

/* ---------------- patches that are grown, not ruled ---------------- */

/**
 * Where a plant of a grove or a patch is drawn. The plan places them on a
 * loose grid inside a rectangle; the map pulls that rectangle into a rounded,
 * slightly uneven shape (its own for each item), so no patch has corners.
 * Every plant is still drawn: only its place on the paper moves, by a little.
 */
export function grownPoint(item: Pick<Item, "id" | "at" | "area">, p: Point): Point {
  if (!item.at || !item.area) return p;
  const hx = item.area.w / 2;
  const hy = item.area.h / 2;
  const nx = (p.x - item.at.x) / hx;
  const ny = (p.y - item.at.y) / hy;
  const r = Math.hypot(nx, ny);
  if (r < 0.001) return p;
  const c = Math.abs(nx / r);
  const s = Math.abs(ny / r);
  // how far the edge is this way: on the square, and on the rounded shape the patch grows into
  const square = 1 / Math.max(c, s);
  const round = Math.pow(Math.pow(c, 2.6) + Math.pow(s, 2.6), -1 / 2.6);
  let h = 2166136261;
  for (let i = 0; i < item.id.length; i++) h = Math.imul(h ^ item.id.charCodeAt(i), 16777619);
  const a = Math.atan2(ny, nx);
  const uneven = 1 + 0.07 * Math.sin(3 * a + (h % 628) / 100) + 0.04 * Math.sin(5 * a + ((h >>> 8) % 628) / 100);
  const k = (round / square) * uneven;
  return { x: item.at.x + nx * k * hx, y: item.at.y + ny * k * hy };
}

/* ---------------- numbered spots that never sit on each other ---------------- */

export interface SpotWish {
  id: string;
  x: number;
  y: number;
  /** yours, or the one being pointed at: it is always a full numbered disc */
  first?: boolean;
}
export interface SpotPlace {
  x: number;
  y: number;
  /** a full numbered disc, or a small quiet dot */
  as: "disc" | "dot";
  /** where the stake really is, when the disc had to move aside (print draws a leader line back to it) */
  from?: Point;
}

/**
 * Decide how each stake is shown so that no disc ever covers another.
 * `quiet`: only the first ones are discs, the rest are dots (a whole land on a phone).
 * `fit`: a disc where there is room, a dot where there is not (zoomed in, or a large screen).
 * `print`: every stake is a disc; one that would cover another moves to the nearest free place.
 */
export function planSpots(wishes: SpotWish[], r: number, mode: "quiet" | "fit" | "print", bounds: { w: number; d: number }, keepOff: Box[] = []): Map<string, SpotPlace> {
  if (mode === "print") return placePrintSpots(wishes, r, bounds, 2.3, keepOff);
  const out = new Map<string, SpotPlace>();
  const discs: Point[] = [];
  const free = (p: Point) => discs.every((q) => Math.hypot(q.x - p.x, q.y - p.y) >= r * 2.08);
  const ordered = [...wishes].sort((a, b) => Number(!!b.first) - Number(!!a.first));
  for (const s of ordered) {
    const here = { x: s.x, y: s.y };
    if (mode === "quiet" && !s.first) {
      out.set(s.id, { ...here, as: "dot" });
      continue;
    }
    if (free(here)) {
      discs.push(here);
      out.set(s.id, { ...here, as: "disc" });
      continue;
    }
    out.set(s.id, { ...here, as: "dot" });
  }
  return out;
}

/**
 * Where each number goes on a printed map, where every stake gets a full
 * numbered disc and the middle of a design is often crowded. In order (the
 * first ones first, then as given), each number:
 *
 * 1. stays on its stake when it covers no other number and no leader line;
 * 2. or is nudged a little (less than its own radius), so it still sits on
 *    its stake and needs no line;
 * 3. or moves out in rings to the nearest free place, on a leader line back
 *    to the stake. Of the places in the nearest ring with room, the one whose
 *    line crosses the fewest other numbers wins;
 * 4. or, in a cluster too tight for that, goes to the nearest free place
 *    anywhere on the map, still on a leader line.
 *
 * Numbers keep a little paper between them (`gap` times the radius from
 * center to center). It uses no randomness: the same design always prints
 * the same way.
 */
export function placePrintSpots(wishes: SpotWish[], r: number, bounds: { w: number; d: number }, gap = 2.3, keepOff: Box[] = []): Map<string, SpotPlace> {
  const out = new Map<string, SpotPlace>();
  const discs: Point[] = [];
  const leaders: [Point, Point][] = [];
  const inside = (c: Point) => c.x >= r && c.y >= r && c.x <= bounds.w - r && c.y <= bounds.d - r;
  // a disc may not cover another disc, nor sit on a leader line already drawn, nor on what the map keeps clear (the
  // gate and its name, lane 4, CP-F12)
  const offBox = (c: Point, b: Box) => Math.hypot(Math.max(b.x0 - c.x, 0, c.x - b.x1), Math.max(b.y0 - c.y, 0, c.y - b.y1));
  const free = (c: Point) => inside(c) && discs.every((q) => Math.hypot(q.x - c.x, q.y - c.y) >= r * gap) && leaders.every(([a, b]) => toSegment(c, a, b) >= r * 1.05) && keepOff.every((b) => offBox(c, b) >= r * 1.1);
  // how many numbers a new leader line would run under
  const crossings = (a: Point, b: Point) => discs.reduce((n, q) => n + (toSegment(q, a, b) < r * 1.05 ? 1 : 0), 0);
  const ordered = wishes.map((s, i) => ({ s, i })).sort((a, b) => Number(!!b.s.first) - Number(!!a.s.first) || a.i - b.i).map(({ s }) => s);
  const put = (id: string, at: Point, from?: Point) => {
    discs.push(at);
    if (from) leaders.push([from, at]);
    out.set(id, { x: at.x, y: at.y, as: "disc", from });
  };
  for (const s of ordered) {
    const here = { x: s.x, y: s.y };
    if (free(here)) {
      put(s.id, here);
      continue;
    }
    // a small nudge, so the disc still sits on its stake
    let nudged: Point | null = null;
    for (const k of [0.45, 0.85]) {
      for (let j = 0; j < 8 && !nudged; j++) {
        const a = (j / 8) * Math.PI * 2;
        const c = { x: s.x + Math.cos(a) * r * k, y: s.y + Math.sin(a) * r * k };
        if (free(c)) nudged = c;
      }
      if (nudged) break;
    }
    if (nudged) {
      put(s.id, nudged);
      continue;
    }
    // rings outward: the nearest ring with room, and in it the line that crosses the fewest numbers
    let best: { c: Point; x: number } | null = null;
    for (let ring = 1; ring <= 12 && !best; ring++) {
      const far = r * (1.1 + ring * 1.15);
      const turns = 8 + ring * 4;
      for (let k = 0; k < turns; k++) {
        const a = (k / turns) * Math.PI * 2 + ring * 0.4;
        const c = { x: s.x + Math.cos(a) * far, y: s.y + Math.sin(a) * far };
        if (!free(c)) continue;
        const x = crossings(here, c);
        if (!best || x < best.x) best = { c, x };
        if (x === 0) break;
      }
    }
    // a cluster too tight for that: the nearest free place anywhere, on a grid of half a disc
    if (!best) {
      let near: { c: Point; far: number } | null = null;
      const step = r * 0.5;
      for (let y = r; y <= bounds.d - r; y += step)
        for (let x = r; x <= bounds.w - r; x += step) {
          const c = { x, y };
          const far = Math.hypot(x - s.x, y - s.y);
          if ((!near || far < near.far) && free(c)) near = { c, far };
        }
      if (near) best = { c: near.c, x: 0 };
    }
    // a map with no room at all left (never on a real design): the number stays on its stake
    if (best) put(s.id, best.c, here);
    else put(s.id, here);
  }
  return out;
}

/* ---------------- what a finger means ---------------- */

/** How far a point is outside an item's true footprint, in meters: 0 when it is on it. */
function outside(f: Foot, p: Point, path: Point[] | undefined, thin: number): number {
  if (path && path.length >= 2) {
    let best = Infinity;
    for (let i = 1; i < path.length; i++) best = Math.min(best, toSegment(p, path[i - 1], path[i]));
    return Math.max(0, best - thin);
  }
  // a shape of its own: inside its ring, or how far from its line
  if (f.ring && f.ring.length >= 3) {
    if (inPoly(p, f.ring)) return 0;
    let best = Infinity;
    for (let i = 0; i < f.ring.length; i++) best = Math.min(best, toSegment(p, f.ring[i], f.ring[(i + 1) % f.ring.length]));
    return best;
  }
  const rad = (-f.angle * Math.PI) / 180;
  const dx = p.x - f.cx;
  const dy = p.y - f.cy;
  const x = dx * Math.cos(rad) - dy * Math.sin(rad);
  const y = dx * Math.sin(rad) + dy * Math.cos(rad);
  if (f.shape === "circle" || f.shape === "ellipse") {
    const k = Math.hypot(x / f.rx, y / f.ry);
    return k <= 1 ? 0 : (k - 1) * Math.min(f.rx, f.ry);
  }
  if (f.shape === "capsule") {
    const half = Math.max(0, f.rx - f.ry);
    return Math.max(0, Math.hypot(Math.max(0, Math.abs(x) - half), y) - f.ry);
  }
  return Math.hypot(Math.max(0, Math.abs(x) - f.rx), Math.max(0, Math.abs(y) - f.ry));
}
function toSegment(p: Point, a: Point, b: Point): number {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / (vx * vx + vy * vy || 1)));
  return Math.hypot(p.x - (a.x + vx * t), p.y - (a.y + vy * t));
}

/**
 * The thing a tap means. Of everything the finger is truly on, the smallest
 * wins: a tree in a garden, not the garden; the open middle of a garden, not
 * the fence row that crosses it (a row or a line counts only close to the
 * row or the line itself). When the finger is on nothing, the nearest thing
 * within `reach` meters wins, so small things keep a full tap target.
 */
export function pickAt(p: Point, feet: Foot[], items: Map<string, Pick<Item, "role" | "path">>, reach: number, u: number): string | null {
  let on: { id: string; size: number } | null = null;
  let near: { id: string; far: number; size: number } | null = null;
  for (const f of feet) {
    const it = items.get(f.id);
    const path = it && isLine(it.role) ? it.path : undefined;
    const far = outside(f, p, path, 1.2 * u);
    const size = path ? pathLength(path) * 2.4 * u : f.shape === "capsule" ? f.rx * f.ry * 4 * 0.5 : f.shape === "box" ? f.rx * f.ry * 4 : Math.PI * f.rx * f.ry;
    if (far === 0) {
      if (!on || size < on.size) on = { id: f.id, size };
    } else if (far <= reach && (!near || far < near.far - 0.01 || (Math.abs(far - near.far) <= 0.01 && size < near.size))) near = { id: f.id, far, size };
  }
  return on?.id ?? near?.id ?? null;
}

/** The size of an item's footprint, so the largest tap targets can be laid down first and the smallest end up on top. */
export const footSize = (f: Foot) => f.rx * f.ry;

/**
 * Where the arrow keys go: from one thing to the nearest thing in that
 * direction, staying close to the line of travel. Null when there is nothing
 * further that way. (On a map, arrows.ts sets into these steps what they miss.)
 */
export function stepFocus(from: string, dx: number, dy: number, feet: Foot[]): string | null {
  const cur = feet.find((f) => f.id === from);
  if (!cur) return feet[0]?.id ?? null;
  let best: { id: string; score: number } | null = null;
  for (const f of feet) {
    if (f.id === from) continue;
    const along = (f.cx - cur.cx) * dx + (f.cy - cur.cy) * dy;
    if (along <= 0.01) continue;
    const across = Math.abs((f.cx - cur.cx) * dy - (f.cy - cur.cy) * dx);
    if (across > along * 2.5) continue;
    const score = along + across * 2;
    if (!best || score < best.score) best = { id: f.id, score };
  }
  return best?.id ?? null;
}

/**
 * lane 4 (CP-F2): whether any of a thing's room lies inside a window on the land (a map drawn zoomed to the walk), so the
 * keyboard reaches only what the map shows. A shape of its own is read by its ring; any other by its box, turned at its
 * angle.
 */
export function footInWindow(f: Foot, win: { x: number; y: number; w: number; h: number }): boolean {
  let x0: number, x1: number, y0: number, y1: number;
  if (f.ring?.length) {
    x0 = Math.min(...f.ring.map((p) => p.x));
    x1 = Math.max(...f.ring.map((p) => p.x));
    y0 = Math.min(...f.ring.map((p) => p.y));
    y1 = Math.max(...f.ring.map((p) => p.y));
  } else {
    // its box turned at its angle, held tight: a long thin thing at a slant reaches no further than it does (the read of
    // PR 101: the half diagonal took a 30 m swale outside the window in)
    const a = (f.angle * Math.PI) / 180;
    const c = Math.abs(Math.cos(a));
    const n = Math.abs(Math.sin(a));
    const hx = f.rx * c + f.ry * n;
    const hy = f.rx * n + f.ry * c;
    x0 = f.cx - hx;
    x1 = f.cx + hx;
    y0 = f.cy - hy;
    y1 = f.cy + hy;
  }
  return x1 > win.x && x0 < win.x + win.w && y1 > win.y && y0 < win.y + win.h;
}

/* ---------------- a map on paper ---------------- */

const ROUND_M = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000];
/** A length in round meters for a scale bar: about a fifth of the land's width. */
export function scaleBar(widthM: number): number {
  let pick = ROUND_M[0];
  for (const m of ROUND_M) if (m <= widthM * 0.26) pick = m;
  return pick;
}

/**
 * The scale of a printed map in plain words: "1 cm is about 8 m". Give it the
 * land's width in meters and the width the map is printed at, in centimeters.
 */
export function scaleNote(widthM: number, printedCm: number): string {
  const m = widthM / Math.max(0.1, printedCm);
  const round = m >= 10 ? Math.round(m) : m >= 2 ? Math.round(m * 2) / 2 : Math.round(m * 10) / 10;
  return `1 cm is about ${round} m`;
}

/** How far to turn from the top of the map to face a compass direction, in degrees clockwise, when the top of the map is `upIs`. */
export function bearing(to: string, upIs: string): number {
  const A: Record<string, number> = { N: 0, NE: 45, E: 90, SE: 135, S: 180, SW: 225, W: 270, NW: 315 };
  return (((A[to] ?? 0) - (A[upIs] ?? 0)) % 360 + 360) % 360;
}

/* ---------------- the living fence as one hedge ---------------- */

/**
 * Where the living fence runs, as one line or a few: along the land's edge,
 * inside it by as far as the fence rows stand, wherever a fence row is near,
 * with a way through at the gate. The map paints the hedge once along this,
 * so on a small yard and on a hectare alike it is one soft band and never a
 * chain of separate pieces. Null when the fence does not follow the edge.
 */
export function hedgeRuns(edge: Point[], rows: { a: Point; b: Point }[], gate: Point, u: number, least = 0, bridge = 0): Point[][] | null {
  const n = edge.length;
  if (n < 3 || !rows.length) return null;
  // samples along every fence row
  const samples: Point[] = [];
  for (const r of rows) {
    const k = Math.max(2, Math.ceil(Math.hypot(r.b.x - r.a.x, r.b.y - r.a.y) / (1.2 * u)));
    for (let i = 0; i <= k; i++) samples.push({ x: r.a.x + ((r.b.x - r.a.x) * i) / k, y: r.a.y + ((r.b.y - r.a.y) * i) / k });
  }
  // how far inside the line the fence stands: the middle of what the rows say
  const far = samples.map((q) => nearestOn(edge, q).far).sort((x, y) => x - y);
  const inset = far[Math.floor(far.length / 2)];
  if (inset > 12 * u) return null;
  let twice = 0;
  for (let i = 0; i < n; i++) twice += edge[i].x * edge[(i + 1) % n].y - edge[(i + 1) % n].x * edge[i].y;
  const turn = twice > 0 ? 1 : -1;
  const ring = edge.map((q, i) => {
    const a = edge[(i - 1 + n) % n];
    const b = edge[(i + 1) % n];
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    // the inward side of the line, whichever way round it was drawn
    return { x: q.x - ((b.y - a.y) / len) * inset * turn, y: q.y + ((b.x - a.x) / len) * inset * turn };
  });
  const reach = inset * 0.5 + 3.2 * u;
  const atGate = ring.map((q) => Math.hypot(q.x - gate.x, q.y - gate.y) <= 2.6 * u + inset);
  const keep = ring.map((q, i) => !atGate[i] && samples.some((s2) => Math.hypot(s2.x - q.x, s2.y - q.y) < reach));
  if (!keep.some(Boolean)) return null;
  // a fence planted in stretches is still one hedge: a short way between two stretches is closed (never the way through at the gate)
  if (bridge > 0 && keep.some((k) => !k)) {
    const first = keep.indexOf(true);
    const far = (i: number, j: number) => Math.hypot(ring[i].x - ring[j].x, ring[i].y - ring[j].y);
    for (let step = 0; step < n; ) {
      const at = (first + step) % n;
      if (keep[at]) {
        step++;
        continue;
      }
      let m = 0;
      let len = 0;
      let open = false;
      while (m < n && !keep[(at + m) % n]) {
        open = open || atGate[(at + m) % n];
        len += far((at + m - 1 + n) % n, (at + m) % n);
        m++;
      }
      len += far((at + m - 1 + n) % n, (at + m) % n);
      if (!open && len <= bridge) for (let k = 0; k < m; k++) keep[(at + k) % n] = true;
      step += m;
    }
  }
  // walk the ring from a place where the hedge is not, so no run is cut in two at the start
  const start = keep.indexOf(false);
  const runs: Point[][] = [];
  if (start < 0) return [[...ring, ring[0], ring[1]]];
  let cur: Point[] = [];
  for (let k = 1; k <= n; k++) {
    const i = (start + k) % n;
    if (keep[i]) cur.push(ring[i]);
    else if (cur.length) {
      if (cur.length > 1) runs.push(cur);
      cur = [];
    }
  }
  if (cur.length > 1) runs.push(cur);
  // a stretch too short to read as a hedge is left out (three clumps of leaf alone look like a boulder): its row keeps its own band
  const long = runs.filter((r) => r.reduce((sum, q, i) => (i ? sum + Math.hypot(q.x - r[i - 1].x, q.y - r[i - 1].y) : 0), 0) >= least);
  return long.length ? long : null;
}
