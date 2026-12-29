/*
 * The rules of the land: pure functions, no clock, no network. The starter
 * design from the books scaled to any plot, the quiet notes from the land,
 * the walk and speech order, the stake numbers, the walking directions for a
 * guest card, the planting window and the eve checklist. The map, the circle,
 * the day and the print pack all build against the signatures here. Crown
 * sizes, item names and plant positions live in geometry.ts.
 */

import type { ItemIn } from "./steps";
import { CLIMATE_FIRST, NITROGEN_FIXERS, ORCHARD_FIRST, PLANTS, plantById, plantPlural, plantShort, plantWord, type Plant } from "./plants";
import { dist, inPoly, landCorners, landOutline, matureCrown, onTheLand, plantPoints, polyArea, shapeIsSoft, type LandShape } from "./geometry";
import { polycultureFor, sunWindow } from "./polyculture";
import { scentPlan } from "./scent";
import { onePerPerson } from "./claimants";
import { sunLatitude, winterShade, type WinterShade } from "./sun";
import {
  COMPASS,
  ROLE_KIND,
  gardenStyle,
  type Compass,
  type Day,
  type Item,
  type ItemRole,
  type Land,
  type Layer,
  type Plan,
  type Point,
  type Seat,
  type Season,
  layerInfo,
} from "./types";

/** A claim as the rules need it: works for both Claim and ClaimView. */
export interface ClaimLike {
  id: string;
  itemId: string;
  qty: number;
  name?: string;
  createdAt: string;
  pending?: boolean;
  releasedAt?: string;
  /** lane TRUST: the partners' one-way key for who made it (shared/wedding/claimants.ts) */
  who?: string;
}

/** A quiet note from the land. Never a blocker. */
export interface LandNote {
  /** stable, so the UI can let a couple dismiss it: "partner:<itemId>", "pond-high", "bees" */
  id: string;
  /** good: something is right. ask: an open question. care: worth a second look. */
  tone: "good" | "ask" | "care";
  text: string;
  itemId?: string;
}

export interface SpeechLine {
  itemId: string;
  /** the number on the stake, the card and the map */
  spot: number;
  /** "Here will grow the pear, by the pond." */
  text: string;
  /** names of the people bringing it, in claim order */
  bringers: string[];
  claimIds: string[];
}

/** One bringer's stretch of a row: positions `from` to `to`, counted from 1 at the row start. */
export interface RowShare {
  claimId: string;
  from: number;
  to: number;
}

/* ------------------------------------------------------------------ */
/* small helpers                                                       */
/* ------------------------------------------------------------------ */

const idx = (c: Compass) => COMPASS.indexOf(c);
const r1 = (n: number) => Math.round(n * 10) / 10;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y;
const add = (a: Point, b: Point): Point => ({ x: a.x + b.x, y: a.y + b.y });
const sub = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y });
const mul = (a: Point, k: number): Point => ({ x: a.x * k, y: a.y * k });
const len = (a: Point) => Math.hypot(a.x, a.y);

const WORD: Record<Compass, string> = {
  N: "north", NE: "northeast", E: "east", SE: "southeast", S: "south", SW: "southwest", W: "west", NW: "northwest",
};
const NUM_WORD = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
const numWord = (n: number) => NUM_WORD[n] ?? String(n);
const ORDINAL = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth"];

/** The unit vector of a compass direction on the map (x right, y down), given which compass is at the top. */
export function compassVector(c: Compass, upIs: Compass): Point {
  const a = (((idx(c) - idx(upIs)) % 8) + 8) % 8 * (Math.PI / 4);
  return { x: Math.sin(a), y: -Math.cos(a) };
}

/** The nearest compass direction of a map vector. */
function compassOf(v: Point, upIs: Compass): Compass {
  const steps = Math.round(Math.atan2(v.x, -v.y) / (Math.PI / 4));
  return COMPASS[(((steps + idx(upIs)) % 8) + 8) % 8];
}

/** The compass vector of true north, east, south or west on this land's map. */
const northVec = (land: Land) => compassVector("N", land.upIs);
const eastVec = (land: Land) => compassVector("E", land.upIs);
/** The unit vector pointing toward the sun at noon: south in the north, north in the south. */
const sunVec = (land: Land) => compassVector(land.hemisphere === "N" ? "S" : "N", land.upIs);

/* ------------------------------------------------------------------ */
/* the land's own line                                                 */
/* ------------------------------------------------------------------ */

/** The corners of the land's line when it has one (a drawn or a dreamed line), else null: then the land is its rectangle. */
const lineOf = (land: Pick<Land, "boundary">): Point[] | null => (land.boundary && land.boundary.length >= 3 ? land.boundary : null);

/** The line's corners in clockwise order on the map (y runs down the page). */
function clockwise(line: Point[]): Point[] {
  let twice = 0;
  for (let i = 0; i < line.length; i++) {
    const a = line[i];
    const b = line[(i + 1) % line.length];
    twice += a.x * b.y - b.x * a.y;
  }
  return twice >= 0 ? line : [...line].reverse();
}

/** The smallest box around the line, or around the whole rectangle when there is no line. */
function boxOf(land: Pick<Land, "widthM" | "depthM" | "boundary">): { x0: number; y0: number; x1: number; y1: number; w: number; h: number } {
  const line = lineOf(land);
  if (!line) return { x0: 0, y0: 0, x1: land.widthM, y1: land.depthM, w: land.widthM, h: land.depthM };
  const xs = line.map((p) => p.x);
  const ys = line.map((p) => p.y);
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  const x1 = Math.max(...xs);
  const y1 = Math.max(...ys);
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
}

/** The center of the land's area: where the weight of the land is. Its line's center of area, or the middle of the rectangle. */
export function landCenter(land: Pick<Land, "widthM" | "depthM" | "boundary">): Point {
  const line = lineOf(land);
  if (!line) return { x: land.widthM / 2, y: land.depthM / 2 };
  let a2 = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < line.length; i++) {
    const p = line[i];
    const q = line[(i + 1) % line.length];
    const cr = p.x * q.y - q.x * p.y;
    a2 += cr;
    cx += (p.x + q.x) * cr;
    cy += (p.y + q.y) * cr;
  }
  if (Math.abs(a2) < 1e-9) {
    const b = boxOf(land);
    return { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 };
  }
  return { x: cx / (3 * a2), y: cy / (3 * a2) };
}

/** The shorter side of the box around the land: what "small land" and "how far from the middle" are measured against. */
const landSpan = (land: Pick<Land, "widthM" | "depthM" | "boundary">) => {
  const b = boxOf(land);
  return Math.min(b.w, b.h);
};

/** The land's area in square meters: inside its line when it has one. */
const areaOfLand = (land: Pick<Land, "widthM" | "depthM" | "boundary">) => {
  const line = lineOf(land);
  return line ? polyArea(line) : land.widthM * land.depthM;
};

function nearestOnSegment(p: Point, a: Point, b: Point): { at: Point; t: number } {
  const ab = sub(b, a);
  const l2 = dot(ab, ab);
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, dot(sub(p, a), ab) / l2));
  return { at: add(a, mul(ab, t)), t };
}

/** The point of a closed line nearest to `p`, how far round the line it lies (from the first corner, in the order given), and how far off `p` is. */
function nearestOnLoop(p: Point, loop: Point[]): { at: Point; along: number; d: number } {
  let best = { at: loop[0], along: 0, d: Infinity };
  let run = 0;
  for (let i = 0; i < loop.length; i++) {
    const a = loop[i];
    const b = loop[(i + 1) % loop.length];
    const n = nearestOnSegment(p, a, b);
    const d = dist(p, n.at);
    const seg = dist(a, b);
    if (d < best.d) best = { at: n.at, along: run + n.t * seg, d };
    run += seg;
  }
  return best;
}

const loopLength = (loop: Point[]) => loop.reduce((n, p, i) => n + dist(p, loop[(i + 1) % loop.length]), 0);

/** A small repeatable random stream, seeded by a string, so a layout looks the same every time. */
function seededRandom(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h += 0x6d2b79f5;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** How far inside a closed line each point of a grid lies (negative outside), so a footprint can be tested against the line quickly. */
interface EdgeField {
  /** meters inside the line at a point (negative outside), to within the grid's cell */
  at: (p: Point) => number;
  /** the slack the grid's cell size adds to a reading */
  slack: number;
}

function edgeField(loop: Point[]): EdgeField {
  const xs = loop.map((p) => p.x);
  const ys = loop.map((p) => p.y);
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  const w = Math.max(...xs) - x0;
  const h = Math.max(...ys) - y0;
  const step = Math.max(0.25, Math.min(1, Math.min(w, h) / 40), Math.sqrt((w * h) / 40000));
  const nx = Math.ceil(w / step) + 1;
  const ny = Math.ceil(h / step) + 1;
  const vals = new Float32Array(nx * ny);
  for (let iy = 0; iy < ny; iy++) {
    for (let ix = 0; ix < nx; ix++) {
      const p = { x: x0 + ix * step, y: y0 + iy * step };
      const d = nearestOnLoop(p, loop).d;
      vals[iy * nx + ix] = inPoly(p, loop) ? d : -d;
    }
  }
  return {
    slack: step * 0.75,
    at: (p) => {
      const ix = Math.round((p.x - x0) / step);
      const iy = Math.round((p.y - y0) / step);
      if (ix < 0 || iy < 0 || ix >= nx || iy >= ny) return -1;
      return vals[iy * nx + ix];
    },
  };
}

/** What a new design sets for its land: the frame, the soft line inside it and the gate on the line. */
export type OrganicLand = Pick<Land, "widthM" | "depthM" | "boundary" | "boundarySoft" | "gate">;

/** Where the gate goes on a line: the point of the line nearest the bottom middle of the frame. */
function gateOnLine(widthM: number, depthM: number, boundary: Point[]): Point {
  const g = nearestOnLoop({ x: widthM / 2, y: depthM }, boundary).at;
  return { x: Math.round(g.x * 10) / 10, y: Math.round(g.y * 10) / 10 };
}

/**
 * The land a new design begins with: an irregular, wandering-coast, softly curved piece
 * of about a hectare (never a square), with its gate on the line at the south.
 * The frame is adjusted so the land inside the line comes to between 0.9 and
 * 1.1 hectares for any seed. The seed is anything stable about the design, so
 * the same design always has the same shape.
 */
export function defaultLand(seed: string): OrganicLand {
  return organicLand(seed, 10000, 150 / 110);
}

/** An organic land of about `areaM2` square meters, wider than deep by `aspect`. */
export function organicLand(seed: string, areaM2: number, aspect: number): OrganicLand {
  let W = Math.sqrt((areaM2 * aspect) / 0.74);
  let D = W / aspect;
  for (let i = 0; i < 6; i++) {
    W = Math.round(W * 10) / 10;
    D = Math.round(D * 10) / 10;
    const k = Math.sqrt(areaM2 / polyArea(landOutline("coast", W, D, seed)));
    if (Math.abs(k - 1) < 0.002) break;
    W *= k;
    D *= k;
  }
  W = Math.round(W * 10) / 10;
  D = Math.round(D * 10) / 10;
  const boundary = landOutline("coast", W, D, seed);
  return { widthM: W, depthM: D, boundary, boundarySoft: true, gate: gateOnLine(W, D, boundary) };
}

/**
 * A land of a chosen shape for a frame: the line, whether it is drawn soft, and
 * the gate moved onto the new line at the point nearest where it was (or at the
 * south when it was not given). The shape every new design begins with is the
 * wandering coast, so that is the default. The same shape, frame and seed always
 * give the same line.
 */
export function reshape(land: Pick<Land, "widthM" | "depthM"> & { gate?: Point }, seed: string, shape: LandShape = "coast"): OrganicLand {
  const { widthM, depthM } = land;
  const boundary = landOutline(shape, widthM, depthM, seed);
  const soft = shapeIsSoft(shape);
  let gate = gateOnLine(widthM, depthM, boundary);
  if (land.gate) {
    const g = nearestOnLoop(land.gate, boundary).at;
    // a true corner is no place for a gate
    const atCorner = !soft && Math.min(...boundary.map((c) => dist(c, g))) <= 3;
    if (!atCorner) gate = { x: Math.round(g.x * 10) / 10, y: Math.round(g.y * 10) / 10 };
  }
  return { widthM, depthM, boundary, ...(soft ? { boundarySoft: true } : {}), gate };
}

const isPlantRole = (r: ItemRole) => ROLE_KIND[r] === "plant";
const lcFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/* ------------------------------------------------------------------ */
/* plantsFor                                                           */
/* ------------------------------------------------------------------ */

function ranked(role: ItemRole, land: Land): Plant[] {
  const first = role === "orchard" ? [...ORCHARD_FIRST[land.climate], ...CLIMATE_FIRST[land.climate]] : CLIMATE_FIRST[land.climate];
  const rank = (p: Plant) => {
    const i = first.indexOf(p.id);
    return i < 0 ? 1000 + PLANTS.indexOf(p) : i;
  };
  return PLANTS.filter((p) => p.roles.includes(role) && p.climates.includes(land.climate)).sort((a, b) => rank(a) - rank(b));
}

/** The plants that can fill a role on this land, best first. Never empty for plant roles. `maxCrownM` keeps to plants whose mature crown is no wider than that (small land). */
export function plantsFor(role: ItemRole, land: Land, opts: { maxCrownM?: number } = {}): Plant[] {
  if (!isPlantRole(role)) return [];
  let list: Plant[];
  if (role === "child-tree") {
    const seen = new Set<string>();
    list = [...ranked("great-tree", land), ...ranked("orchard", land)].filter((p) => (seen.has(p.id) ? false : (seen.add(p.id), true)));
  } else {
    list = ranked(role, land);
  }
  if (opts.maxCrownM != null && list.some((p) => suitsLand(p, land))) list = list.filter((p) => suitsLand(p, land)); // the zone first, so a small land in a warm zone is not given a cold tree because it is small
  if (opts.maxCrownM != null && list.length) {
    const max = opts.maxCrownM;
    const small = list.filter((p) => p.crownM <= max);
    // never empty: if nothing is small enough, offer the three smallest there are
    list = small.length ? small : [...list].sort((a, b) => a.crownM - b.crownM).slice(0, 3);
  }
  if (land.zone != null) {
    const z = land.zone;
    const fit = list.filter((p) => p.zones[0] <= z && z <= p.zones[1]);
    if (fit.length) return fit;
  }
  return list;
}

const suitsLand = (p: Plant, land: Land) =>
  p.climates.includes(land.climate) && (land.zone == null || (p.zones[0] <= land.zone && land.zone <= p.zones[1]));

/* ------------------------------------------------------------------ */
/* the nine layers                                                     */
/* ------------------------------------------------------------------ */

/** The library's plants of one food forest layer that suit this land, best fits first: the climate's first choices, then the rest. Never empty. */
export function plantsForLayer(layer: Layer, land: Land): Plant[] {
  const first = CLIMATE_FIRST[land.climate];
  const rank = (p: Plant) => {
    const i = first.indexOf(p.id);
    return i < 0 ? 1000 + PLANTS.indexOf(p) : i;
  };
  const list = PLANTS.filter((p) => p.layer === layer && p.climates.includes(land.climate)).sort((a, b) => rank(a) - rank(b));
  if (land.zone != null) {
    const z = land.zone;
    const fit = list.filter((p) => p.zones[0] <= z && z <= p.zones[1]);
    if (fit.length) return fit;
  }
  return list;
}

/** The layer a plant here is filed in when nothing says: the old roles each sit at a sensible layer. */
const ROLE_LAYER: Partial<Record<ItemRole, Layer>> = {
  "family-tree": 1,
  "great-tree": 1,
  orchard: 2,
  "child-tree": 2,
  "fence-tree": 2,
  "fence-shrub": 3,
  berry: 3,
  companion: 4,
  groundcover: 5,
};

/** Which of the nine layers an item belongs to: its own layer, else its library plant's, else the one its old role implies. Places and gifts have none. */
export function layerOf(item: Pick<Item, "role" | "plantId" | "layer">): Layer | undefined {
  if (item.layer) return item.layer;
  if (ROLE_KIND[item.role] !== "plant") return undefined;
  return plantById(item.plantId)?.layer ?? ROLE_LAYER[item.role];
}

/** How many plants stand in each layer: a row or a grove counts every plant in it. */
export function layerCounts(plan: Plan): Record<Layer, number> {
  const out: Record<Layer, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0, 8: 0, 9: 0 };
  for (const it of plan.items) {
    if (ROLE_KIND[it.role] !== "plant") continue;
    const layer = layerOf(it);
    if (layer) out[layer] += it.qty;
  }
  return out;
}

/**
 * The layers a design's own page can show: every plant with a place on the
 * land, and every plant blended into a garden bed. The shared copy and the
 * wholeness gauge both count with this, so a maker and a reader see one number.
 */
export function layersGrowing(items: readonly Pick<Item, "role" | "plantId" | "layer" | "at" | "mix">[]): Set<Layer> {
  const out = new Set<Layer>();
  for (const it of items) {
    if (!it.at) continue;
    const here = it.role === "garden" ? (it.mix ?? []).map((id) => plantById(id)?.layer) : ROLE_KIND[it.role] === "plant" ? [layerOf(it)] : [];
    for (const l of here) if (l) out.add(l);
  }
  return out;
}

/** Plants that give food in each season, and how many of those keep through a winter. Only library plants are counted, since only they say when they fruit. */
export function harvestBySeason(plan: Plan): Record<Season, { count: number; keeps: number }> {
  const out: Record<Season, { count: number; keeps: number }> = {
    spring: { count: 0, keeps: 0 },
    summer: { count: 0, keeps: 0 },
    autumn: { count: 0, keeps: 0 },
    winter: { count: 0, keeps: 0 },
  };
  for (const it of plan.items) {
    // a garden's mix counts once for each plant in it, since the mix is the garden's food
    if (it.role === "garden" && it.mix?.length) {
      for (const id of Array.from(new Set(it.mix))) {
        const p = plantById(id);
        if (!p) continue;
        for (const s of p.harvest) {
          out[s].count += 1;
          if (p.keeps) out[s].keeps += 1;
        }
      }
      continue;
    }
    if (ROLE_KIND[it.role] !== "plant") continue;
    const p = plantById(it.plantId);
    if (!p) continue;
    for (const s of p.harvest) {
      out[s].count += it.qty;
      if (p.keeps) out[s].keeps += it.qty;
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* the starter layout                                                  */
/* ------------------------------------------------------------------ */

/** A key a layout item uses to point at its partner: "bk" and its place in the list, three digits. */
export const layoutKey = (index: number) => `bk${String(index).padStart(3, "0")}`;
export const LAYOUT_KEY = /^bk\d{3}$/;

type Tier = "tiny" | "small" | "medium" | "large";
const tierOf = (land: Land): Tier => {
  const a = areaOfLand(land);
  return a < 600 ? "tiny" : a < 2000 ? "small" : a < 6000 ? "medium" : "large";
};

interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
const rectAt = (c: Point, w: number, h: number): Rect => ({ x0: c.x - w / 2, y0: c.y - h / 2, x1: c.x + w / 2, y1: c.y + h / 2 });
const grow = (r: Rect, m: number): Rect => ({ x0: r.x0 - m, y0: r.y0 - m, x1: r.x1 + m, y1: r.y1 + m });
const hits = (a: Rect, b: Rect) => a.x0 < b.x1 - 1e-9 && b.x0 < a.x1 - 1e-9 && a.y0 < b.y1 - 1e-9 && b.y0 < a.y1 - 1e-9;
const area = (r: Rect) => Math.max(0, r.x1 - r.x0) * Math.max(0, r.y1 - r.y0);
const centerOf = (r: Rect): Point => ({ x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2 });
const clampTo = (p: Point, r: Rect): Point => ({ x: Math.min(r.x1, Math.max(r.x0, p.x)), y: Math.min(r.y1, Math.max(r.y0, p.y)) });

/** The spot nearest `pref` where a w by h footprint fits inside `region` and clears every obstacle by `margin`. */
function findSpot(w: number, h: number, pref: Point, region: Rect, obstacles: Rect[], margin: number, ok?: (c: Point, w: number, h: number) => boolean): Point | null {
  const minx = region.x0 + w / 2;
  const maxx = region.x1 - w / 2;
  const miny = region.y0 + h / 2;
  const maxy = region.y1 - h / 2;
  if (minx > maxx + 1e-9 || miny > maxy + 1e-9) return null;
  const step = Math.max(0.25, Math.min(1, Math.min(w, h) / 3));
  let best: Point | null = null;
  let bd = Infinity;
  const test = (x: number, y: number) => {
    const d = (x - pref.x) ** 2 + (y - pref.y) ** 2;
    if (d >= bd) return;
    const r = grow(rectAt({ x, y }, w, h), margin);
    for (const o of obstacles) if (hits(r, o)) return;
    if (ok && !ok({ x, y }, w, h)) return;
    best = { x, y };
    bd = d;
  };
  test(Math.min(maxx, Math.max(minx, pref.x)), Math.min(maxy, Math.max(miny, pref.y)));
  for (let x = minx; x <= maxx + 1e-9; x += step) for (let y = miny; y <= maxy + 1e-9; y += step) test(Math.min(x, maxx), Math.min(y, maxy));
  return best;
}

/** Split a rectangle into pieces that miss every obstacle. Pieces thinner than `minDim` are dropped. */
function carve(rect: Rect, obstacles: Rect[], minDim: number): Rect[] {
  let pieces = [rect];
  for (const o of obstacles) {
    const next: Rect[] = [];
    for (const r of pieces) {
      if (!hits(r, o)) {
        next.push(r);
        continue;
      }
      const cands: Rect[] = [
        { x0: r.x0, y0: r.y0, x1: Math.min(r.x1, o.x0), y1: r.y1 },
        { x0: Math.max(r.x0, o.x1), y0: r.y0, x1: r.x1, y1: r.y1 },
        { x0: Math.max(r.x0, o.x0), y0: r.y0, x1: Math.min(r.x1, o.x1), y1: Math.min(r.y1, o.y0) },
        { x0: Math.max(r.x0, o.x0), y0: Math.max(r.y0, o.y1), x1: Math.min(r.x1, o.x1), y1: r.y1 },
      ];
      for (const c of cands) if (c.x1 - c.x0 >= minDim && c.y1 - c.y0 >= minDim) next.push(c);
    }
    pieces = next;
  }
  return pieces;
}

/** How a tier sizes the things on the land, in meters. */
interface Sizes {
  house: [number, number];
  garden: [number, number];
  pond: number;
  bath: [number, number];
  gazebo: number;
  sleep: number;
  hives: [number, number];
  hens: [number, number];
  goats: [number, number];
  mound: number;
  clearing: [number, number];
  treeGap: number;
}
const SIZES: Record<Tier, Sizes> = {
  large: { house: [9, 7], garden: [22, 14], pond: 16, bath: [3.5, 3], gazebo: 4, sleep: 3.5, hives: [3, 2], hens: [4, 3], goats: [8, 6], mound: 6, clearing: [18, 12], treeGap: 1.2 },
  medium: { house: [7.5, 6], garden: [15, 10], pond: 11, bath: [3, 2.6], gazebo: 3.5, sleep: 3, hives: [2.5, 1.8], hens: [3.5, 2.5], goats: [6, 5], mound: 5, clearing: [14, 10], treeGap: 1.2 },
  small: { house: [5.6, 4.4], garden: [8, 5.5], pond: 3, bath: [2.4, 2.2], gazebo: 2.6, sleep: 2.4, hives: [1.8, 1.4], hens: [2.4, 2], goats: [3.6, 3], mound: 2.6, clearing: [5, 3.6], treeGap: 0.8 },
  tiny: { house: [3.6, 2.8], garden: [3.6, 2.6], pond: 2, bath: [2, 2], gazebo: 2, sleep: 2, hives: [1.2, 1], hens: [2, 1.6], goats: [3, 2.4], mound: 1.6, clearing: [3, 2.2], treeGap: 0.6 },
};

/** An item before it is moved from the quarter frame onto the map. */
interface Draft {
  it: ItemIn;
  /** true: coordinates are in the quarter frame; false: already on the map */
  canon: boolean;
  /** a key for pairing, resolved to `bk000` once the order is final */
  key?: string;
  partner?: string;
  /** the landmark words used to name nearby orchard trees */
  mark?: string;
  /** lane 2: a row of the living fence, and how its name is made, so a refit can name a kept row anew */
  fence?: FenceMeta;
}

const sizeFor = (p: Plant): "bare-root" | "potted" => (p.bareRoot ? "bare-root" : "potted");

function plantItem(role: ItemRole, p: Plant, label: string, qty: number, when: "day" | "later", extra: Partial<ItemIn> = {}): ItemIn {
  return { role, plantId: p.id, label, qty: Math.max(1, Math.min(2000, Math.floor(qty))), when, size: sizeFor(p), gift: { open: true }, ...extra };
}

/** The gate: the land's own if it sits on an edge away from the corners, else the middle of the sunny side. */
export function defaultGate(land: Land): Point {
  const fr = layoutFrame(land);
  const p = fr.toMap({ x: fr.cw / 2, y: fr.cd });
  const line = lineOf(land);
  if (!line) return p;
  const g = nearestOnLoop(p, line).at;
  return { x: r1(g.x), y: r1(g.y) };
}

function gateOf(land: Land): Point {
  const { widthM: W, depthM: D, gate: g } = land;
  const line = lineOf(land);
  if (line) {
    // a gate on the line, and away from a true corner of a traced line, is kept
    const near = nearestOnLoop(g, line);
    const corner = Math.min(...line.map((c) => dist(c, g)));
    if (near.d <= 1.5 && (land.boundarySoft || corner > 3)) return g;
    return defaultGate(land);
  }
  const edge = Math.min(g.x, W - g.x, g.y, D - g.y);
  const corner = Math.min(
    ...[
      { x: 0, y: 0 },
      { x: W, y: 0 },
      { x: 0, y: D },
      { x: W, y: D },
    ].map((c) => dist(c, g)),
  );
  if (g && edge <= 1.5 && corner > 3) return g;
  return defaultGate(land);
}

interface Frame {
  W: number;
  D: number;
  /** extent along the side axis, then along the front axis */
  cw: number;
  cd: number;
  toMap: (p: Point) => Point;
  toArea: (a: { w: number; h: number }) => { w: number; h: number };
  /** the open quarter's corner on the map */
  corner: Point;
  /** unit vectors on the map: toward the sunny edge, and along it */
  F: Point;
  S: Point;
  /** the direction the open quarter faces */
  face: Point;
  /** the frame's own origin on the map, and where a map point lies in the frame */
  origin: Point;
  toFrame: (p: Point) => Point;
}

/**
 * The layout is drawn once in a "quarter frame": the open quarter is the
 * bottom right corner, the sunny edge is the bottom, and the sides run along
 * x. The frame then maps onto the real land, whichever way the compass and
 * the slope turn it.
 */
function layoutFrame(land: Land): Frame {
  const box = boxOf(land);
  const { w: W, h: D } = box;
  const { upIs } = land;
  const sun = sunVec(land);
  let face = sun;
  if (land.slopeFaces) {
    const s = compassVector(land.slopeFaces, upIs);
    if (dot(s, sun) > 0.3) face = s;
  }
  const wind = land.windFrom ? compassVector(land.windFrom, upIs) : { x: 0, y: 0 };
  const water = land.waterRunsTo ? compassVector(land.waterRunsTo, upIs) : { x: 0, y: 0 };
  let best = { cx: 1, cy: 1, score: -Infinity };
  for (const cx of [1, -1]) {
    for (const cy of [1, -1]) {
      const c = { x: cx / Math.SQRT2, y: cy / Math.SQRT2 };
      // facing the sun matters most, then having the forest on the windward side, then the water's side
      const score = dot(c, face) - 0.25 * dot(c, wind) + 0.12 * dot(c, water) + (cx > 0 ? 0.002 : 0) + (cy > 0 ? 0.001 : 0);
      if (score > best.score) best = { cx, cy, score };
    }
  }
  const ex: Point = { x: best.cx, y: 0 };
  const ey: Point = { x: 0, y: best.cy };
  const F = dot(ex, face) > dot(ey, face) ? ex : ey;
  const S = F === ex ? ey : ex;
  const origin: Point = { x: box.x0 + (best.cx > 0 ? 0 : W), y: box.y0 + (best.cy > 0 ? 0 : D) };
  const sideIsX = S.x !== 0;
  const cw = sideIsX ? W : D;
  const cd = sideIsX ? D : W;
  return {
    W,
    D,
    cw,
    cd,
    F,
    S,
    face,
    corner: { x: box.x0 + (best.cx > 0 ? W : 0), y: box.y0 + (best.cy > 0 ? D : 0) },
    origin,
    toFrame: (p) => ({ x: (p.x - origin.x) * S.x + (p.y - origin.y) * S.y, y: (p.x - origin.x) * F.x + (p.y - origin.y) * F.y }),
    toMap: (p) => ({ x: origin.x + S.x * p.x + F.x * p.y, y: origin.y + S.y * p.x + F.y * p.y }),
    toArea: (a) => (sideIsX ? { w: a.w, h: a.h } : { w: a.h, h: a.w }),
  };
}

/** How many plants fit a rectangle at a given spacing. */
const gridCount = (w: number, h: number, s: number) => Math.max(1, Math.floor(w / s)) * Math.max(1, Math.floor(h / s));
/** Mature spacing in a wood: 10 to 12 m between great trees, as a young forest stands. */
const woodSpacing = (p: Plant) => Math.min(12, Math.max(10, p.spacingM, p.crownM * 0.55));
/** Trees of a grove stand on an even grid, so each takes a cell of about the spacing. */
const groveCount = (w: number, h: number, s: number) => Math.max(1, Math.round(w / s)) * Math.max(1, Math.round(h / s));
const shrubSpacing = (p: Plant) => Math.max(p.spacingM, p.crownM * 0.9, 0.5);

/** No plant on small land has a mature crown wider than a third of the shorter side. */
const maxCrownOf = (land: Land) => landSpan(land) / 3;

/** Small trees for a small yard: fruit first, then tall shrubs and light trees, none that need a partner. */
function smallTrees(land: Land): { plant: Plant; role: ItemRole }[] {
  const max = maxCrownOf(land);
  const seen = new Set<string>();
  const out: { plant: Plant; role: ItemRole }[] = [];
  for (const role of ["orchard", "berry", "great-tree", "fence-tree", "fence-shrub"] as ItemRole[]) {
    for (const p of plantsFor(role, land, { maxCrownM: max })) {
      if (p.crownM > max || p.heightM < 3 || p.needsPartner || seen.has(p.id)) continue;
      seen.add(p.id);
      out.push({ plant: p, role });
    }
  }
  return out;
}

/** The tree at the heart: the first family tree, or something small where the land is small. */
function familyPlant(land: Land, tier: Tier): Plant {
  const max = maxCrownOf(land);
  const fam = plantsFor("family-tree", land, { maxCrownM: max });
  if (tier === "tiny" || fam[0].crownM > max) {
    const pool = smallTrees(land);
    if (pool.length) return pool[0].plant;
  }
  if (tier === "small") return [...fam].sort((a, b) => a.crownM - b.crownM)[0];
  return fam[0];
}

/** The fruit trees of the orchard, a pair where a tree needs a partner. */
function orchardPlants(land: Land, tier: Tier): Plant[] {
  const max = maxCrownOf(land);
  const fruit = plantsFor("orchard", land, { maxCrownM: max }).filter((p) => p.heightM <= 12 && p.crownM <= Math.min(8, max) && p.roles[0] !== "fence-shrub");
  const species = tier === "large" || tier === "medium" ? 4 : tier === "small" ? 2 : 0;
  return fruit.slice(0, species);
}

const LANDMARK_WORD: Record<string, string> = {
  pond: "the pond",
  house: "the house",
  garden: "the garden",
  bath: "the bath house",
  gazebo: "the gazebo",
  sleep: "the sleeping place",
  mound: "the mound",
};

function regionName(c: Point, land: Land, center: Point): string {
  const v = sub(c, center);
  if (len(v) < 0.12 * landSpan(land)) return "";
  return WORD[compassOf(v, land.upIs)];
}

/**
 * The books' starter design as a land design holds it: a homestead with no
 * wedding around it. The crown is left out, the feast and the mound lose the
 * word, work parties are "before the planting day", and nothing is offered as
 * a gift until its people call a planting day and open what they wish.
 */
export function forLandDesign(items: ItemIn[]): ItemIn[] {
  return items
    // the crown, the embroidered clothes, the feast, the music and the work party belong to a day with a circle: a land design begins with the land alone
    .filter((i) => ROLE_KIND[i.role] !== "gift")
    .map((i) => {
      const label = i.role === "mound" ? "the mound" : i.role === "feast" ? "the feast" : i.label;
      // a note written for a wedding's circle is not carried into a land design
      const gift = { open: false as const };
      // a later planting is named by its season, never by an anniversary, and carries no note for a circle that does not exist yet
      const round = i.round === "First anniversary" ? "A year on" : i.round;
      return { ...i, label, ...(round ? { round } : {}), gift };
    });
}

/**
 * The books' layout for a couple already together, who marry a land and not each other: the same things, the same
 * gifts for their circle, with no wedding in any name or note.
 */
export function forTogether(items: ItemIn[]): ItemIn[] {
  return items.map((i) => {
    const label = i.role === "mound" ? "the mound" : i.role === "feast" ? "the feast" : i.label;
    const round = i.round === "First anniversary" ? "A year on" : i.round;
    const note = i.gift.note?.replace("before the wedding", "before the day");
    return { ...i, label, ...(round ? { round } : {}), gift: { ...i.gift, ...(note ? { note } : {}) } };
  });
}

/** The starter design from the books, scaled to the land. */
export function booksLayout(land: Land): ItemIn[] {
  const { widthM: W, depthM: D } = land;
  /** the land's own line, when it has one: then everything is laid out inside it */
  const line = lineOf(land);
  const landC = landCenter(land);
  const span = landSpan(land);
  const tier = tierOf(land);
  const sz = SIZES[tier];
  const hedge = tier === "tiny" || tier === "small";
  const inset = fenceInset(land);
  const pad = hedge ? inset + (tier === "tiny" ? 0.8 : 1.2) : inset + 2;
  const fr = layoutFrame(land);
  const { cw, cd } = fr;
  /** the land's center of area in the frame; the middle of the rectangle when there is no line */
  const ctr: Point = line ? fr.toFrame(landC) : { x: cw / 2, y: cd / 2 };
  const field = line ? edgeField(line) : null;
  const rnd = line ? seededRandom(`layout:${line.map((p) => `${p.x},${p.y}`).join(";")}`) : () => 0.5;
  /** whether a footprint in the frame stands inside the line, with `margin` to spare */
  const fits = (r: Rect, margin: number): boolean => {
    if (!field) return true;
    const need = margin + field.slack;
    const nx = Math.max(1, Math.ceil((r.x1 - r.x0) / 2.5));
    const ny = Math.max(1, Math.ceil((r.y1 - r.y0) / 2.5));
    for (let i = 0; i <= nx; i++) {
      for (let j = 0; j <= ny; j++) {
        if (i > 0 && i < nx && j > 0 && j < ny && !(i === Math.round(nx / 2) && j === Math.round(ny / 2))) continue;
        const p = fr.toMap({ x: r.x0 + ((r.x1 - r.x0) * i) / nx, y: r.y0 + ((r.y1 - r.y0) * j) / ny });
        if (field.at(p) < need) return false;
      }
    }
    return true;
  };
  /** the biggest rectangle inside `r` that stands inside the line, or null when none is at least `minDim` each way */
  const largestIn = (r: Rect, margin: number, minDim: number): Rect | null => {
    if (!field) return r;
    const w = r.x1 - r.x0;
    const h = r.y1 - r.y0;
    if (w < minDim || h < minDim) return null;
    const step = Math.max(0.5, Math.min(1.5, Math.min(w, h) / 12));
    const cols = Math.floor(w / step);
    const rows = Math.floor(h / step);
    if (cols < 1 || rows < 1) return null;
    const need = margin + field.slack + step * 0.5;
    const ok: boolean[][] = [];
    for (let j = 0; j < rows; j++) {
      ok.push([]);
      for (let i = 0; i < cols; i++) ok[j].push(field.at(fr.toMap({ x: r.x0 + (i + 0.5) * step, y: r.y0 + (j + 0.5) * step })) >= need);
    }
    // the largest block of cells, by the heights of the columns row by row
    const heights = new Array<number>(cols).fill(0);
    let best = { a: 0, i0: 0, i1: 0, j0: 0, j1: 0 };
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) heights[i] = ok[j][i] ? heights[i] + 1 : 0;
      for (let i = 0; i < cols; i++) {
        let m = heights[i];
        for (let k = i; k < cols && heights[k] > 0; k++) {
          m = Math.min(m, heights[k]);
          const a = m * (k - i + 1);
          if (a > best.a) best = { a, i0: i, i1: k, j0: j - m + 1, j1: j };
        }
      }
    }
    if (!best.a) return null;
    const out: Rect = { x0: r.x0 + best.i0 * step, y0: r.y0 + best.j0 * step, x1: r.x0 + (best.i1 + 1) * step, y1: r.y0 + (best.j1 + 1) * step };
    return out.x1 - out.x0 >= minDim && out.y1 - out.y0 >= minDim ? out : null;
  };
  /** a footprint of about the same size, made longer one way than the other so it reads as grown, not ruled. Only on a land with a line. */
  const organic = (w: number, h: number, key: string, most = 1.35): [number, number] => {
    if (!line) return [w, h];
    const r = seededRandom(`${key}:${w}:${h}:${line.length}:${line[0].x}`)();
    const f = 1 + (most - 1) * (0.45 + 0.55 * r);
    const flip = seededRandom(`flip:${key}:${line[0].y}`)() < 0.5;
    const a = Math.sqrt(f);
    return flip ? [w * a, h / a] : [w / a, h * a];
  };
  const drafts: Draft[] = [];
  const obstacles: Rect[] = [];
  const marks: { rect: Rect; word: string }[] = [];
  const inner: Rect = { x0: pad, y0: pad, x1: cw - pad, y1: cd - pad };
  let center: Point = line ? ctr : tier === "tiny" ? { x: cw / 2 + cw * 0.22, y: cd / 2 + cd * 0.12 } : { x: cw / 2, y: cd / 2 };
  if (line && tier === "tiny") {
    const shifted = { x: ctr.x + cw * 0.12, y: ctr.y + cd * 0.06 };
    if (fits(rectAt(shifted, sz.mound, sz.mound), 0.2)) center = shifted;
  }
  const cx = line ? ctr.x : cw / 2;
  const cy = line ? ctr.y : cd / 2;
  const push = (it: ItemIn, d: Partial<Draft> = {}) => {
    drafts.push({ it, canon: true, ...d });
  };
  const hasBig = tier === "large" || tier === "medium";
  // the open region: a quarter of the land on a hectare, the sunny front on small land
  const open: Rect = hasBig ? { x0: cx, y0: cy, x1: cw - pad, y1: cd - pad } : { x0: pad, y0: cd * 0.34, x1: cw - pad, y1: cd - pad };
  const ow = open.x1 - open.x0;
  const oh = open.y1 - open.y0;
  const at = (u: number, v: number): Point => ({ x: open.x0 + u * ow, y: open.y0 + v * oh });

  // place a footprint, easing the margin and then the size if the land is tight
  const place = (w: number, h: number, pref: Point, region: Rect, margin: number, must = false, extra: Rect[] = [], edge = Math.max(0.5, pad - 0.5), also?: (p: Point, fw: number, fh: number) => boolean): { c: Point; w: number; h: number } | null => {
    const tries: [number, number][] = must
      ? [[1, margin], [1, margin / 2], [1, 0], [0.85, 0], [0.7, 0], [0.55, 0]]
      : [[1, margin], [1, margin / 2], [1, 0]];
    for (const [k, m] of tries) {
      const c = findSpot(w * k, h * k, pref, region, extra.length ? [...obstacles, ...extra] : obstacles, m, line ? (p, fw, fh) => fits(rectAt(p, fw, fh), edge) && (!also || also(p, fw, fh)) : undefined);
      if (c) {
        obstacles.push(rectAt(c, w * k, h * k));
        return { c, w: w * k, h: h * k };
      }
    }
    return null;
  };

  /* --- the mound at the heart, and the family tree on the pole side of it --- */
  const mound = rectAt(center, sz.mound, sz.mound);
  obstacles.push(mound);
  const poleMap = mul(sunVec(land), -1);
  const poleCanon = { x: dot(poleMap, fr.S), y: dot(poleMap, fr.F) };
  const axis: Point = Math.abs(poleCanon.x) > Math.abs(poleCanon.y) ? { x: Math.sign(poleCanon.x), y: 0 } : { x: 0, y: Math.sign(poleCanon.y) || -1 };
  let [clW, clH] = sz.clearing;
  const treeSpot = (k: number, ax: Point): Point => {
    const w = clW * k;
    const h = clH * k;
    const half = ax.x ? w / 2 : h / 2;
    const dd = sz.mound / 2 + sz.treeGap + half;
    return clampTo(add(center, mul(ax, dd)), { x0: inner.x0 + w / 2, y0: inner.y0 + h / 2, x1: inner.x1 - w / 2, y1: inner.y1 - h / 2 });
  };
  let treeAt = treeSpot(1, axis);
  if (line) {
    // the clearing stands inside the line: smaller if it must be, and on the other side of the mound as a last resort
    const tries: [number, Point][] = [];
    for (const k of [1, 0.85, 0.7, 0.55]) tries.push([k, axis]);
    for (const k of [1, 0.7, 0.55]) tries.push([k, mul(axis, -1)], [k, { x: axis.y, y: axis.x }], [k, { x: -axis.y, y: -axis.x }]);
    for (const [k, ax] of tries) {
      const c = treeSpot(k, ax);
      if (fits(rectAt(c, clW * k, clH * k), Math.max(0.5, pad - 0.5))) {
        treeAt = c;
        clW *= k;
        clH *= k;
        break;
      }
    }
  }
  const fam = familyPlant(land, tier);
  const clear = rectAt(treeAt, clW, clH);
  obstacles.push(clear);
  push(plantItem("family-tree", fam, `the family ${plantShort(fam)}`, 1, "day", { at: treeAt }));
  const ground = plantsFor("groundcover", land, { maxCrownM: maxCrownOf(land) })[0];
  if (ground) {
    const gs = Math.max(ground.spacingM, ground.crownM * 1.2, 0.5);
    push(
      plantItem("groundcover", ground, `the ${plantPlural(ground)} under the family ${plantShort(fam)}`, gridCount(clW, clH, gs), "later", {
        at: treeAt,
        area: { w: clW, h: clH },
        round: "First anniversary",
      }),
    );
  }
  push({ role: "mound", label: "the wedding mound", at: center, area: { w: sz.mound, h: sz.mound }, qty: 1, when: "day", gift: { open: false } }, { mark: "mound" });
  marks.push({ rect: mound, word: "mound" });

  /* --- the house, the garden where it can be seen from the house, the pond --- */
  const [hw, hh] = sz.house;
  const house = place(hw, hh, at(0.58, 0.14), open, 1.2, true);
  const houseC = house?.c ?? at(0.6, 0.2);
  const houseRect = rectAt(houseC, house?.w ?? hw, house?.h ?? hh);
  if (house) {
    push({ role: "house", label: "the house", at: house.c, area: { w: house.w, h: house.h }, qty: 1, when: "day", gift: { open: false } });
    marks.push({ rect: rectAt(house.c, house.w, house.h), word: "house" });
  }
  const [gw, gh] = organic(sz.garden[0], sz.garden[1], "garden", 1.4);
  const gardenPref = { x: houseC.x, y: houseRect.y1 + gh / 2 + 2.5 };
  // on a land with a line the sunny side of the garden stays open for as far as a tall fence tree would throw its shade
  const sunClear = (c: Point, fw: number, fh: number): boolean => {
    if (!field) return true;
    for (let x = c.x - fw / 2; x <= c.x + fw / 2 + 1e-9; x += Math.max(2, fw / 6)) {
      const p = fr.toMap({ x, y: c.y + fh / 2 + 15 });
      if (field.at(p) < 1.5 + field.slack) return false;
    }
    return true;
  };
  const garden = (line && place(gw, gh, gardenPref, open, 1, false, [], undefined, sunClear)) || place(gw, gh, gardenPref, open, 1, true);
  if (garden) {
    // in the books vegetables grow among the herbs, the way a forest grows: a mixed polyculture of annuals and perennials
    const mix = polycultureFor(land, { areaM2: garden.w * garden.h, seed: "garden" }).ids;
    push({ role: "garden", label: "the garden", at: garden.c, area: { w: garden.w, h: garden.h }, style: "polyculture", mix, qty: 1, when: "day", gift: { open: false } });
    marks.push({ rect: rectAt(garden.c, garden.w, garden.h), word: "garden" });
  }
  // the pond sits toward the way the water runs, else in the sunny front
  let waterCanon = { x: 0.7, y: 0.7 };
  if (land.waterRunsTo) {
    const wv = compassVector(land.waterRunsTo, land.upIs);
    const c = { x: dot(wv, fr.S), y: dot(wv, fr.F) };
    if (len(c) > 0.01) waterCanon = mul(c, 1 / len(c));
  }
  const pondPref = { x: open.x0 + ow * (0.5 + 0.34 * waterCanon.x), y: open.y0 + oh * (0.5 + 0.34 * waterCanon.y) };
  const [pondW, pondH] = organic(sz.pond, sz.pond, "pond", 1.5);
  const pond = place(pondW, pondH, pondPref, open, 1.5, true);
  if (pond) {
    push({ role: "pond", label: tier === "tiny" || tier === "small" ? "the wild pond" : "the pond", at: pond.c, area: { w: pond.w, h: pond.h }, qty: 1, when: "day", gift: { open: true } });
    marks.push({ rect: rectAt(pond.c, pond.w, pond.h), word: "pond" });
  }
  if (tier !== "tiny" && pond) {
    const [bw, bh] = sz.bath;
    const bath = place(bw, bh, { x: pond.c.x - pond.w / 2 - bw / 2 - 2, y: pond.c.y }, open, 1);
    if (bath) {
      push({ role: "bath", label: "the clay bath house", at: bath.c, area: { w: bath.w, h: bath.h }, qty: 1, when: "day", gift: { open: true } });
      marks.push({ rect: rectAt(bath.c, bath.w, bath.h), word: "bath" });
    }
  }

  /* --- the mound sits in the open on small land, so give it room once the big things stand --- */

  /* --- on small land the forest is a guild of three small trees --- */
  if (!hasBig) {
    const three = smallTrees(land).filter((t) => t.plant.id !== fam.id).slice(0, 3);
    three.forEach(({ plant: p, role }, i) => {
      const spot = place(Math.min(1.6, p.crownM), Math.min(1.6, p.crownM), { x: cw * (0.2 + 0.3 * i), y: cd * 0.15 }, inner, 0.2, true);
      if (spot) push(plantItem(role, p, `the ${plantWord(p)} of the three trees`, 1, "day", { at: spot.c }));
    });
  }

  /* --- the gazebo and the summer sleeping place where forest meets open land --- */
  const meet = hasBig ? { x: cx, y: cd * 0.7 } : { x: cw * 0.5, y: cd * 0.36 };
  const roomy = areaOfLand(land) >= 300;
  const gz = roomy ? place(sz.gazebo, sz.gazebo, meet, inner, 1) : null;
  if (gz) {
    push({ role: "gazebo", label: "the gazebo of living wood", at: gz.c, area: { w: gz.w, h: gz.h }, qty: 1, when: "day", gift: { open: true } });
    marks.push({ rect: rectAt(gz.c, gz.w, gz.h), word: "gazebo" });
  }
  const sl = !roomy ? null : place(sz.sleep, sz.sleep, hasBig ? { x: cx, y: cd * 0.56 } : { x: cw * 0.78, y: cd * 0.36 }, inner, 1);
  if (sl) {
    push({ role: "sleep-shelter", label: "the summer sleeping place", at: sl.c, area: { w: sl.w, h: sl.h }, qty: 1, when: "day", gift: { open: true } });
    marks.push({ rect: rectAt(sl.c, sl.w, sl.h), word: "sleep" });
  }

  /* --- the orchard --- */
  // on a land with a line the open quarter is cut by the curve, so the orchard may reach a little way toward the middle
  const orchardLand = hasBig ? (line ? { ...open, x0: Math.max(inner.x0, open.x0 - 20), y0: open.y0 - 6 } : open) : inner;
  // tall fruit trees stay out of the sun strip in front of the garden, so they never shade its beds
  const shade: Rect[] = garden ? [{ x0: garden.c.x - garden.w / 2 - 4, x1: garden.c.x + garden.w / 2 + 4, y0: garden.c.y + garden.h / 2, y1: garden.c.y + garden.h / 2 + 10 }] : [];
  const orchardPref = hasBig ? at(0.3, 0.62) : { x: cw * 0.3, y: cd * 0.72 };
  const species = orchardPlants(land, tier);
  const orchardTrees: Draft[] = [];
  species.forEach((p, si) => {
    const copies = p.needsPartner ? 2 : 1;
    // each kind has its own corner: the second kind (the pears) stands by the pond when there is one
    const prefs: Point[] = hasBig
      ? [line && garden ? { x: garden.c.x - garden.w / 2 - 4, y: garden.c.y - garden.h / 2 + 1 } : at(0.18, 0.3), pond ? { x: pond.c.x - pond.w / 2 - 6, y: pond.c.y + 2 } : at(0.3, 0.8), at(0.25, 0.78), at(0.12, 0.55)]
      : [orchardPref, orchardPref, orchardPref, orchardPref];
    const pref = prefs[si % prefs.length];
    const keys: string[] = [];
    let lastSpot: Point | null = null;
    for (let n = 0; n < copies; n++) {
      const s = p.spacingM;
      // a pair stands together: the second tree takes the place nearest the first
      const spot = place(s, s, line && lastSpot ? lastSpot : pref, orchardLand, 0.2, false, shade);
      if (spot) lastSpot = spot.c;
      if (!spot) continue;
      const key = `${p.id}-${n}`;
      keys.push(key);
      const d: Draft = { it: plantItem("orchard", p, `the ${plantWord(p)}`, 1, "day", { at: spot.c }), canon: true, key };
      orchardTrees.push(d);
    }
    if (keys.length === 2) {
      orchardTrees[orchardTrees.length - 2].partner = keys[1];
      orchardTrees[orchardTrees.length - 1].partner = keys[0];
    }
  });
  // name each orchard tree for what stands near it: the nearest edge, with the pond and the house first among equals
  const nearName = (c: Point): string => {
    let best: { d: number; word: string } | null = null;
    for (const m of marks) {
      if (m.word === "mound" || m.word === "bath") continue;
      const d = Math.max(0, Math.hypot(Math.max(m.rect.x0 - c.x, 0, c.x - m.rect.x1), Math.max(m.rect.y0 - c.y, 0, c.y - m.rect.y1))) - (m.word === "pond" ? 3 : m.word === "house" ? 1.5 : 0);
      if (d <= 10 && (!best || d < best.d)) best = { d, word: m.word };
    }
    return best ? ` by ${LANDMARK_WORD[best.word]}` : " in the orchard";
  };
  for (const d of orchardTrees) {
    d.it.label = `${d.it.label}${nearName(d.it.at as Point)}`;
    drafts.push(d);
  }

  /* --- the animals and the bees, at the forest edge --- */
  if (tier !== "tiny") {
    const [bw, bh] = sz.hives;
    const hv = place(bw, bh, hasBig ? { x: cw * 0.3, y: cy - 6 } : { x: cw * 0.25, y: cd * 0.3 }, inner, hasBig ? 3 : 0.8);
    if (hv) push({ role: "hives", label: "the log hives in a clearing", at: hv.c, area: { w: hv.w, h: hv.h }, qty: 2, when: "day", gift: { open: true, talkFirst: true } });
    const [hnw, hnh] = organic(sz.hens[0], sz.hens[1], "hens", 1.3);
    const hen = place(hnw, hnh, hasBig ? { x: cx - 7, y: cd * 0.72 } : { x: cw * 0.15, y: cd * 0.62 }, inner, 1);
    if (hen) push({ role: "hens", label: "the hen shelter", at: hen.c, area: { w: hen.w, h: hen.h }, qty: 1, when: "day", gift: { open: true, talkFirst: true } });
    const [gtw, gth] = organic(sz.goats[0], sz.goats[1], "goats", 1.3);
    const goat = place(gtw, gth, hasBig ? { x: cx - 8, y: cd * 0.88 } : { x: cw * 0.15, y: cd * 0.85 }, inner, 1);
    if (goat) push({ role: "goats", label: "the goat pen", at: goat.c, area: { w: goat.w, h: goat.h }, qty: 1, when: "day", gift: { open: true, talkFirst: true } });
  } else {
    const [bw, bh] = sz.hives;
    const hv = place(bw, bh, { x: cw * 0.8, y: cd * 0.25 }, inner, 0.3);
    if (hv) push({ role: "hives", label: "the log hives", at: hv.c, area: { w: hv.w, h: hv.h }, qty: 1, when: "day", gift: { open: true, talkFirst: true } });
  }

  /* --- the berries at the sunny forest edge --- */
  const berries = plantsFor("berry", land, { maxCrownM: maxCrownOf(land) }).filter((p) => p.heightM <= 4);
  if (hasBig) {
    const band = tier === "large" ? 4 : 3;
    const x0 = cx + sz.mound / 2 + 2;
    const x1 = inner.x1;
    const y1 = cy - 1.5;
    const n = Math.min(berries.length, tier === "large" ? 3 : 2);
    const w = (x1 - x0) / Math.max(1, n);
    for (let i = 0; i < n; i++) {
      const p = berries[i];
      const rect: Rect = { x0: x0 + i * w, y0: y1 - band, x1: x0 + (i + 1) * w - 0.8, y1 };
      const pieces = carve(rect, obstacles, 2.5)
        .map((q) => largestIn(q, Math.max(0.5, pad - 0.5), 2.5))
        .filter((q): q is Rect => !!q);
      const piece = pieces.sort((a, b) => area(b) - area(a))[0];
      if (!piece) continue;
      const s = shrubSpacing(p);
      const w2 = piece.x1 - piece.x0;
      const h2 = piece.y1 - piece.y0;
      push(plantItem("berry", p, `the ${plantPlural(p)} at the sunny edge of the woods`, gridCount(w2, h2, s), "later", { at: centerOf(piece), area: { w: r1(w2), h: r1(h2) }, round: "First anniversary" }));
      obstacles.push(piece);
    }
  } else {
    // a guild: a few berries at the foot of the three trees
    const n = Math.min(berries.length, 2);
    for (let i = 0; i < n; i++) {
      const p = berries[i];
      const w = tier === "small" ? 3 : 1.8;
      const h = tier === "small" ? 1.6 : 1.2;
      const spot = place(w, h, { x: cw * (0.3 + 0.4 * i), y: cd * 0.3 }, inner, 0.4);
      if (spot) push(plantItem("berry", p, `the ${plantPlural(p)} by the three trees`, Math.max(2, gridCount(w, h, shrubSpacing(p))), "day", { at: spot.c, area: { w, h } }));
    }
  }

  /* --- the forest: groves on a hectare, a guild of three trees on small land --- */
  if (hasBig) {
    // the family tree's own kind leads: a grove of cedars where the books' tree grows
    const gl = plantsFor("great-tree", land, { maxCrownM: maxCrownOf(land) }).filter((p) => p.id !== fam.id && !p.needsPartner).slice(0, 3);
    const list = [fam, ...gl];
    const A: Rect = { x0: inner.x0, y0: inner.y0, x1: inner.x1, y1: cy - 1.5 };
    const B: Rect = { x0: inner.x0, y0: cy + 1.5, x1: cx - 1.5, y1: inner.y1 };
    const minDim = tier === "large" ? 5 : 4;
    const aSlabs = tier === "large" ? 3 : 2;
    const slabs: Rect[] = [];
    // on a land with a line the cuts fall unevenly, so the woods are not a row of equal boxes
    const cut = (i: number, n: number) => (line && i > 0 && i < n ? (i + (rnd() - 0.5) * 0.7) / n : i / n);
    const aCuts = Array.from({ length: aSlabs + 1 }, (_, i) => cut(i, aSlabs));
    for (let i = 0; i < aSlabs; i++) slabs.push({ x0: A.x0 + (A.x1 - A.x0) * aCuts[i] + (i ? 0.75 : 0), y0: A.y0, x1: A.x0 + (A.x1 - A.x0) * aCuts[i + 1] - (i < aSlabs - 1 ? 0.75 : 0), y1: A.y1 });
    const bSlabs = tier === "large" ? 2 : 1;
    const bCuts = Array.from({ length: bSlabs + 1 }, (_, i) => cut(i, bSlabs));
    for (let i = 0; i < bSlabs; i++) slabs.push({ x0: B.x0, y0: B.y0 + (B.y1 - B.y0) * bCuts[i] + (i ? 0.75 : 0), x1: B.x1, y1: B.y0 + (B.y1 - B.y0) * bCuts[i + 1] - (i < bSlabs - 1 ? 0.75 : 0) });
    const pieces: Rect[] = [];
    for (const sl of slabs) {
      for (const q of carve(sl, obstacles.map((o) => grow(o, 0.5)), minDim)) {
        if (!line) {
          pieces.push(q);
          continue;
        }
        // keep the biggest block of the piece that stands inside the line, then what is left beside it
        const first = largestIn(q, Math.max(0.5, pad - 0.5), minDim);
        if (!first) continue;
        pieces.push(first);
        for (const rest of carve(q, [grow(first, 0.75)], minDim)) {
          const more = largestIn(rest, Math.max(0.5, pad - 0.5), minDim);
          if (more) pieces.push(more);
        }
      }
    }
    pieces.sort((a, b) => area(b) - area(a));
    const used = pieces.slice(0, 12).filter((p) => area(p) >= minDim * minDim);
    used.forEach((piece, i) => {
      const p = list[i % list.length];
      const w = piece.x1 - piece.x0;
      const h = piece.y1 - piece.y0;
      const c = centerOf(piece);
      const mapC = fr.toMap(c);
      const where = regionName(mapC, land, landC);
      const qty = groveCount(w, h, woodSpacing(p));
      const label = `the ${qty > 1 ? plantPlural(p) : plantWord(p)} in the ${where ? `${where} ` : ""}woods`;
      push(plantItem("great-tree", p, label, qty, "day", { at: c, area: { w: r1(w), h: r1(h) } }));
    });
  }

  /* --- put everything on the map --- */
  const out: Draft[] = drafts.map((d) => {
    const it = { ...d.it };
    if (d.canon) {
      if (it.at) it.at = fr.toMap(it.at);
      if (it.row) it.row = fr.toMap(it.row);
      if (it.area) it.area = fr.toArea(it.area);
    }
    return { ...d, it };
  });

  /* --- the living fence, or a hedge of shrubs on small land --- */
  if (line) pullIn(out, land, landC);
  const gate = gateOf(land);
  out.push(...fenceDrafts(land, tier, inset, gate));

  /* --- gifts with no spot on the land --- */
  const perimeter = line ? Math.max(0, loopLength(line) - 8 * inset) : 2 * (W + D - 4 * inset);
  if (tier === "large" || tier === "medium") {
    out.push(plain({ role: "work", label: "cut the fence trench", qty: Math.max(4, Math.min(16, Math.ceil(perimeter / 40))), when: "day", gift: { open: true, note: "A work party before the wedding. Bring a spade and a friend." } }));
  }
  out.push(plain({ role: "work", label: "dig the pond", qty: { large: 8, medium: 6, small: 3, tiny: 2 }[tier], when: "day", gift: { open: true, note: "A work party before the wedding. Bring a spade and a friend." } }));
  out.push(plain({ role: "feast", label: "the wedding feast", qty: 1, when: "day", gift: { open: true, note: "A dish to share after the planting." } }));
  out.push(plain({ role: "music", label: "music for the day", qty: 1, when: "day", gift: { open: true } }));
  // the crown itself is woven by the one who sets it (rite.ts), from what someone brings
  out.push(plain({ role: "craft", label: "the sweet-smelling grasses for the crown", qty: 1, when: "day", gift: { open: true } }));
  out.push(plain({ role: "craft", label: "the embroidered shirt or dress", qty: 1, when: "day", gift: { open: true } }));

  /* --- keep the wedding day to a morning --- */
  capDay(out, land);

  /* --- tidy: round the numbers, name repeats apart, and settle the partner keys --- */
  const numbered = out.map((d, i) => ({ d, i }));
  const keyIndex = new Map<string, number>();
  numbered.forEach(({ d, i }) => d.key && keyIndex.set(d.key, i));
  const seen = new Map<string, number>();
  const result = numbered.map(({ d }) => {
    const it = { ...d.it };
    if (it.at) it.at = { x: r1(it.at.x), y: r1(it.at.y) };
    if (it.row) it.row = { x: r1(it.row.x), y: r1(it.row.y) };
    if (it.area) it.area = { w: Math.max(0.5, r1(it.area.w)), h: Math.max(0.5, r1(it.area.h)) };
    const n = seen.get(it.label) ?? 0;
    seen.set(it.label, n + 1);
    if (n > 0) it.label = it.label.replace(/^the /, it.role === "orchard" ? `the ${ORDINAL[n] ?? "other"} ` : n === 1 ? "the other " : "the further ");
    if (d.partner !== undefined && keyIndex.has(d.partner)) it.partnerOf = layoutKey(keyIndex.get(d.partner) as number);
    if (it.label.length > 120) it.label = it.label.slice(0, 120).trim();
    return it;
  });

  /* --- lane GROVE: the family grove, the clearing around the family tree, last so no other item's place in the list moves --- */
  const famItem = result.find((i) => i.role === "family-tree" && i.at);
  if (famItem?.at) {
    const under = result.find((i) => i.role === "groundcover" && i.area && i.at && i.at.x === famItem.at!.x && i.at.y === famItem.at!.y);
    const room = under?.area ?? fr.toArea({ w: clW, h: clH });
    // the grove reaches a little past the ground cover under the family tree, so its ring of room for the trees to come shows round it,
    // as far as the land's line allows
    const c = famItem.at;
    const fitsAt = (k: number) =>
      Array.from({ length: 24 }, (_, i) => (i / 24) * Math.PI * 2).every((t) => {
        const p = { x: c.x + ((room.w * k) / 2 + 0.6) * Math.cos(t), y: c.y + ((room.h * k) / 2 + 0.6) * Math.sin(t) };
        return p.x >= 0 && p.y >= 0 && p.x <= W && p.y <= D && onTheLand(land, p);
      });
    const k = [1.45, 1.3, 1.15].find(fitsAt) ?? 1;
    result.push(groveItem(c, { w: room.w * k, h: room.h * k }));
  }
  return result;
}

/* ---------------- lane GROVE: the family grove ---------------- */

/** The family grove's own label, and the room a grove placed by hand begins with before a small land scales it. */
export const GROVE_LABEL = "the family grove";
const GROVE_ROOM: [number, number] = [18, 13];

/**
 * The family grove as an item: a named area marked as the grove, centered on
 * the family tree (or where it is placed by hand), a soft clearing with room
 * for the trees to come. It is never a gift.
 */
export function groveItem(at: Point, room: { w: number; h: number }): ItemIn {
  return { role: "zone", grove: true, label: GROVE_LABEL, at: { x: r1(at.x), y: r1(at.y) }, area: { w: Math.max(1.5, r1(room.w)), h: Math.max(1.5, r1(room.h)) }, qty: 1, when: "day", gift: { open: false } };
}

/** The grove a person places from the palette: a clearing scaled to the land, a little longer than wide. */
export function groveRoomFor(land: Pick<Land, "widthM" | "depthM">): { w: number; h: number } {
  const k = Math.min(1, Math.max(0.2, Math.min(land.widthM, land.depthM) / 70));
  return { w: Math.max(3, r1(GROVE_ROOM[0] * k)), h: Math.max(2.2, r1(GROVE_ROOM[1] * k)) };
}

function plain(it: ItemIn): Draft {
  return { it, canon: false };
}

/** If the wedding day grows past about 320 plants, move part of each grove to the first autumn, then fence rows on the pole side. */
function capDay(drafts: Draft[], land: Land): void {
  const LIMIT = 320;
  const count = () => drafts.reduce((n, d) => n + (isPlantRole(d.it.role) && d.it.when === "day" ? d.it.qty : 0), 0);
  if (count() <= LIMIT) return;
  const groves = drafts.filter((d) => d.it.role === "great-tree" && d.it.when === "day" && d.it.qty >= 4);
  for (const d of groves) {
    if (count() <= LIMIT) break;
    const later = Math.floor(d.it.qty / 3);
    d.it.qty -= later;
    drafts.push({ ...d, it: { ...d.it, qty: later, when: "later", round: "First fall", label: `${d.it.label}, the fall planting` } });
  }
  const pole = mul(sunVec(land), -1);
  const centre = landCenter(land);
  const rows = drafts
    .filter((d) => d.it.role === "fence-tree" && d.it.when === "day" && d.it.at)
    .sort((a, b) => dot(sub(b.it.at as Point, centre), pole) - dot(sub(a.it.at as Point, centre), pole));
  for (const d of rows) {
    if (count() <= LIMIT) break;
    d.it.when = "later";
    d.it.round = "First fall";
  }
}

interface FenceSide {
  start: Point;
  dir: Point;
  len: number;
  /** points away from the land */
  normal: Point;
}

const unit = (v: Point): Point => {
  const l = len(v);
  return l < 1e-9 ? { x: 0, y: 0 } : { x: v.x / l, y: v.y / l };
};

/**
 * The sides of the living fence. On a land with a line, one side for each side
 * of the line, each set `inset` meters toward the inside (corners mitered, so
 * the rows meet), in clockwise order. Without a line, the four sides of the
 * rectangle, top first.
 */
function fenceSides(land: Land, inset: number): FenceSide[] {
  const { widthM: W, depthM: D } = land;
  const i = inset;
  const line = lineOf(land);
  if (!line) {
    return [
      { start: { x: i, y: i }, dir: { x: 1, y: 0 }, len: W - 2 * i, normal: { x: 0, y: -1 } },
      { start: { x: W - i, y: i }, dir: { x: 0, y: 1 }, len: D - 2 * i, normal: { x: 1, y: 0 } },
      { start: { x: W - i, y: D - i }, dir: { x: -1, y: 0 }, len: W - 2 * i, normal: { x: 0, y: 1 } },
      { start: { x: i, y: D - i }, dir: { x: 0, y: -1 }, len: D - 2 * i, normal: { x: -1, y: 0 } },
    ];
  }
  const loop = clockwise(line).filter((p, k, all) => dist(p, all[(k + 1) % all.length]) > 0.05);
  const n = loop.length;
  const c = landCenter(land);
  // for a line run clockwise on the map, the inside lies to the right of the way it runs
  const right = (a: Point, b: Point): Point => {
    const d = unit(sub(b, a));
    return { x: -d.y, y: d.x };
  };
  const verts = loop.map((p, k) => {
    const n1 = right(loop[(k - 1 + n) % n], p);
    const n2 = right(p, loop[(k + 1) % n]);
    const miter = mul(add(n1, n2), inset / Math.max(0.3, 1 + dot(n1, n2)));
    const cand = add(p, miter);
    return inPoly(cand, line) ? cand : add(p, mul(unit(sub(c, p)), inset));
  });
  return verts.map((v, k) => {
    const w = verts[(k + 1) % n];
    return { start: v, dir: unit(sub(w, v)), len: dist(v, w), normal: mul(right(v, w), -1) };
  });
}

/** One stretch of the fence: part of one side, between two distances along it. */
interface Stretch {
  k: number;
  a: number;
  b: number;
  word: string;
  note: string;
}

/** The rows of the living fence, around the edge with a gap at the gate. */
function fenceDrafts(land: Land, tier: Tier, inset: number, gate: Point): Draft[] {
  const line = lineOf(land);
  const sides = fenceSides(land, inset);
  const hedge = tier === "tiny" || tier === "small";
  const sun = layoutFrame(land).face;
  const wind = land.windFrom ? compassVector(land.windFrom, land.upIs) : null;
  const maxCrown = maxCrownOf(land);
  const trees = plantsFor("fence-tree", land, { maxCrownM: maxCrown });
  // a shrub in a fence stands at least a meter tall
  const shrubs = plantsFor("fence-shrub", land, { maxCrownM: maxCrown }).filter((p) => p.heightM >= 1);
  const along = (s: FenceSide, t: number) => add(s.start, mul(s.dir, t));
  const center = landCenter(land);
  // the side the gate is on, and how far along it
  let gateSide = 0;
  let gateAt = 0;
  let near = Infinity;
  sides.forEach((s, k) => {
    const t = Math.min(s.len, Math.max(0, dot(sub(gate, s.start), s.dir)));
    const d = dist(gate, along(s, t));
    if (d < near) {
      near = d;
      gateSide = k;
      gateAt = t;
    }
  });
  const g0 = hedge ? 1 : 1.5;
  // each side's stretches, from its start
  const spansOf = (s: FenceSide, k: number): [number, number][] => {
    // a small land's hedge along a curving line: its sides are short, and a short side is planted nearly end to end, so the hedge does not break at every bend
    const usable = line && hedge && s.len < 3 * g0 ? s.len * 0.85 : s.len - g0;
    if (usable <= 0) return [];
    if (line) {
      const n = usable >= 60 ? 3 : usable >= 24 ? 2 : 1;
      let spans: [number, number][] = [];
      for (let j = 0; j < n; j++) spans.push([(usable * j) / n, j < n - 1 ? (usable * (j + 1)) / n - g0 : usable]);
      // the gate is left open on whichever sides it is near: no plant stands within 2.5 m of it
      const t0 = dot(sub(gate, s.start), s.dir);
      const d = Math.abs(dot(sub(gate, s.start), { x: -s.dir.y, y: s.dir.x }));
      if (d < 2.5) {
        const w = Math.sqrt(2.5 * 2.5 - d * d);
        const cut: [number, number][] = [];
        for (const [a, b] of spans) {
          if (b <= t0 - w || a >= t0 + w) cut.push([a, b]);
          else {
            if (a < t0 - w) cut.push([a, t0 - w]);
            if (b > t0 + w) cut.push([t0 + w, b]);
          }
        }
        spans = cut;
      }
      // along a drawn line, a sliver of a stretch is not worth a row
      return spans.filter(([a, b]) => b - a >= 1);
    }
    const spans: [number, number][] = [];
    if (k === gateSide) {
      if (gateAt - 2 >= 0) spans.push([0, gateAt - 2]);
      if (gateAt + 2 <= usable) spans.push([gateAt + 2, usable]);
    } else {
      const n = usable >= 60 ? 3 : usable >= 24 ? 2 : 1;
      for (let j = 0; j < n; j++) {
        const a = (usable * j) / n;
        const b = j < n - 1 ? (usable * (j + 1)) / n - g0 : usable;
        spans.push([a, b]);
      }
    }
    return spans;
  };
  // every stretch in the order the fence is walked: the sides in turn
  let stretches: Stretch[] = [];
  sides.forEach((s, k) => {
    const spans = spansOf(s, k);
    spans.forEach(([a, b], j) => {
      const word = line ? WORD[compassOf(sub(along(s, (a + b) / 2), center), land.upIs)] : WORD[compassOf(s.normal, land.upIs)];
      // when a side has more than one stretch, say which end this one is at
      const note = line || spans.length < 2 ? "" : j === 0 ? `, ${WORD[compassOf(mul(s.dir, -1), land.upIs)]} end` : j === spans.length - 1 ? `, ${WORD[compassOf(s.dir, land.upIs)]} end` : ", middle";
      stretches.push({ k, a, b, word, note });
    });
  });
  if (line && stretches.length) {
    // begin at the first stretch clockwise from a little west of due north, so the north is told of first
    const north = northVec(land);
    const east = eastVec(land);
    const key = (st: Stretch) => {
      const d = sub(along(sides[st.k], (st.a + st.b) / 2), center);
      const ang = Math.atan2(dot(d, east), dot(d, north));
      return (((ang + Math.PI / 8) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    };
    let first = 0;
    stretches.forEach((st, idx) => {
      if (key(st) < key(stretches[first])) first = idx;
    });
    stretches = [...stretches.slice(first), ...stretches.slice(0, first)];
    // stretches that lie on the same side of the land are told apart by their ends, from the first to the last
    const groups = new Map<string, Stretch[]>();
    for (const st of stretches) groups.set(st.word, [...(groups.get(st.word) ?? []), st]);
    for (const list of Array.from(groups.values())) {
      if (list.length < 2) continue;
      const a = list[0];
      const z = list[list.length - 1];
      const run = sub(along(sides[z.k], z.b), along(sides[a.k], a.a));
      list.forEach((st, idx) => {
        st.note =
          idx === 0
            ? `, ${WORD[compassOf(mul(run, -1), land.upIs)]} end`
            : idx === list.length - 1
              ? `, ${WORD[compassOf(run, land.upIs)]} end`
              : list.length === 3
                ? ", middle"
                : `, the ${ORDINAL[idx] ?? "next"} stretch`;
      });
    }
  }
  const out: Draft[] = [];
  let counter = 0;
  const pickFrom = (cands: Plant[], avoid?: string): Plant | undefined => {
    if (!cands.length) return undefined;
    for (let k = 0; k < cands.length; k++) {
      const p = cands[(counter + k) % cands.length];
      if (p.id !== avoid) {
        counter += k + 1;
        return p;
      }
    }
    counter++;
    return cands[counter % cands.length];
  };
  let lastTree: string | undefined;
  const fixers = (list: Plant[]) => {
    const f = list.filter((p) => NITROGEN_FIXERS.has(p.id) || p.evergreen);
    return f.length ? f : list;
  };
  stretches.forEach(({ k, a, b, word: dirWord, note: endNote }, stretch) => {
    const s = sides[k];
    const windward = !!wind && dot(s.normal, wind) > 0.3;
    const sunny = dot(s.normal, sun) > 0.5;
    const treeCands = windward ? fixers(trees) : sunny ? [...trees].sort((x, y) => x.heightM - y.heightM).slice(0, 3) : trees;
    const shrubCands = windward ? fixers(shrubs) : shrubs;
    if (hedge) {
      const p = pickFrom(shrubCands) ?? pickFrom(treeCands);
      if (!p) return;
      const q = Math.max(1, Math.floor((b - a) / 1) + 1);
      const end = a + (q - 1) * 1;
      const meta: FenceMeta = { kind: "hedge", word: dirWord, note: endNote, stretch, len: b - a, from: along(s, a), to: along(s, b) };
      out.push({
        canon: false,
        fence: meta,
        it: plantItem("fence-shrub", p, fenceLabel(meta, plantPlural(p)), q, "day", {
          at: along(s, a),
          ...(q > 1 ? { row: along(s, end) } : {}),
          gift: { open: true, note: "Any number is welcome. Each person gets their own stretch of the hedge." },
        }),
      });
      return;
    }
    const tp = pickFrom(treeCands, lastTree);
    if (!tp) return;
    lastTree = tp.id;
    const g = Math.min(4, Math.max(1.5, tp.spacingM / 2));
    const q = Math.max(1, Math.floor((b - a) / g) + 1);
    const end = a + (q - 1) * g;
    const tmeta: FenceMeta = { kind: "tree", word: dirWord, note: endNote, stretch, len: b - a, from: along(s, a), to: along(s, b) };
    out.push({
      canon: false,
      fence: tmeta,
      it: plantItem("fence-tree", tp, fenceLabel(tmeta, plantPlural(tp)), q, "day", {
        at: along(s, a),
        ...(q > 1 ? { row: along(s, end) } : {}),
        gift: { open: true, note: "Any number is welcome. Each person gets their own stretch of the row." },
      }),
    });
    const sp = pickFrom(shrubCands.filter((p) => p.id !== tp.id));
    if (sp && q > 1) {
      const sq = q - 1;
      const smeta: FenceMeta = { kind: "between", word: dirWord, note: endNote, stretch, len: b - a, from: along(s, a), to: along(s, b) };
      out.push({
        canon: false,
        fence: smeta,
        it: plantItem("fence-shrub", sp, fenceLabel(smeta, plantPlural(sp), plantPlural(tp)), sq, "later", {
          at: along(s, a + g / 2),
          ...(sq > 1 ? { row: along(s, end - g / 2) } : {}),
          round: "First anniversary",
          gift: { open: true, note: "Any number is welcome. Each person gets their own stretch of the row." },
        }),
      });
    }
  });
  return out;
}

/* ------------------------------------------------------------------ */
/* lane 2: the fence, the gate and everything placed follow the line    */
/* ------------------------------------------------------------------ */

/** How a fence row's name is made, kept with a layout's own rows so a refit can name a kept row for where it now stands. */
export interface FenceMeta {
  /** a shrub of a small land's hedge, a fence tree, or the shrubs between the fence trees */
  kind: "hedge" | "tree" | "between";
  /** "north" */
  word: string;
  /** ", west end", or empty */
  note: string;
  /** which stretch of the fence, in the order it is walked */
  stretch: number;
  /** the stretch's length in meters */
  len: number;
  /** where the stretch begins and ends, on the fence's own line */
  from: Point;
  to: Point;
}

/** A fence row's name, as the layout says it. */
function fenceLabel(m: Pick<FenceMeta, "kind" | "word" | "note">, plural: string, treePlural?: string): string {
  if (m.kind === "hedge") return `the ${plural} of the ${m.word} hedge${m.note}`;
  if (m.kind === "between") return `the ${plural} between the ${treePlural ?? "trees"} along the ${m.word} fence${m.note}`;
  return `the ${plural} along the ${m.word} fence${m.note}`;
}

/** How far in from the land's edge the living fence stands: a meter or two, less on small land. */
export function fenceInset(land: Pick<Land, "widthM" | "depthM" | "boundary">): number {
  return lineOf(land) ? (landSpan(land) < 30 ? 1 : 1.5) : Math.min(land.widthM, land.depthM) < 30 ? 1 : 2;
}

const FENCE_ROLES = new Set<ItemRole>(["fence-tree", "fence-shrub"]);
/** A fence row's name still reads the way the layout or the palette named it for an edge ("the hazels along the north fence, west end"). */
const EDGE_NAME = /^the (?:other |further )?.+ (?:along the [a-z]+ fence|of the [a-z]+ hedge)(?:, .+)?$/;
/** A fence row (a real row, with two ends) no further in than this from a line, all along it, runs along that line. */
const ALONG_M = 3;
/** A fence row that follows the line stands within this of where the layout would set it. */
const ON_SLACK_M = 0.7;
/** No fence plant within this of the gate. */
const GATE_CLEAR_M = 2.2;
/** The layout leaves this much open on each side of the gate. */
const GATE_OPEN_LAYOUT_M = 2.5;
/** Along the line, beyond GATE_OPEN_M of the gate, there is a fence row within REACH_M. */
const GATE_OPEN_M = 5;
const REACH_M = 4;
/** A line has room inside it when some point inside stands at least this far from it: a strip under a meter wide is not land. */
const ROOM_M = 0.5;

const isFenceRow = (it: Pick<Item, "role" | "at">) => FENCE_ROLES.has(it.role) && !!it.at;

function segDist(p: Point, a: Point, b: Point): number {
  return dist(p, nearestOnSegment(p, a, b).at);
}
const loopDist = (p: Point, loop: Point[]) => nearestOnLoop(p, loop).d;
function rowPoints(it: Pick<Item, "at" | "row">, n = 6): Point[] {
  const a = it.at as Point;
  const b = it.row ?? a;
  return Array.from({ length: n + 1 }, (_, k) => ({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n }));
}
const rowDist = (p: Point, it: Pick<Item, "at" | "row">) => segDist(p, it.at as Point, it.row ?? (it.at as Point));
const insideLoop = (p: Point, loop: Point[]) => inPoly(p, loop) || loopDist(p, loop) < 0.06;
const samePoint = (a: Point | undefined, b: Point | undefined) => (!a && !b) || (!!a && !!b && Math.abs(a.x - b.x) < 0.01 && Math.abs(a.y - b.y) < 0.01);

/** Why a line cannot be a land's line: it crosses itself, or it leaves no room inside it. */
export type LineTrouble = "crosses" | "no-room";

/**
 * Whether a line can be a land's line. One that crosses or touches itself has
 * no plain inside; one whose corners lie in a row, or that is a strip under a
 * meter wide everywhere, leaves no land inside it to plant. Null when it can.
 * The rules of change refuse such a line (shared/wedding/apply.ts, `land.set`),
 * and the design says why before sending it.
 */
export function lineTrouble(line: Point[], soft = false): LineTrouble | null {
  const pts = line.filter((p, k) => dist(p, line[(k + 1) % line.length]) > 0.05);
  const n = pts.length;
  if (n < 3) return "no-room";
  // a corner the line turns straight back at, so it runs back along itself: a spike with nothing inside it
  for (let k = 0; k < n; k++) {
    const v = pts[k];
    const a = unit(sub(pts[(k - 1 + n) % n], v));
    const b = unit(sub(pts[(k + 1) % n], v));
    if (dot(a, b) > 0.999) return "crosses";
  }
  if (soft && crosses(softPoints(pts))) return "crosses";
  if (crosses(pts)) return "crosses";
  if (polyArea(pts) < 1) return "no-room";
  // some point inside stands ROOM_M or more from the line: try in from the middle of every side, a little way and further
  for (let k = 0; k < n; k++) {
    const a = pts[k];
    const b = pts[(k + 1) % n];
    const d = unit(sub(b, a));
    const nrm = { x: -d.y, y: d.x };
    for (const t of [0.25, 0.5, 0.75]) {
      const m = add(a, mul(sub(b, a), t));
      for (const far of [ROOM_M, 1, 2, 4, 8, 16]) {
        for (const s of [1, -1]) {
          const c = add(m, mul(nrm, far * s));
          if (inPoly(c, pts) && loopDist(c, pts) >= ROOM_M - 1e-6) return null;
        }
      }
    }
  }
  return "no-room";
}

/** What a step can ask of the land's line, and of the frame it has to stay in. */
type LineStep = { boundary?: Point[] | null; boundarySoft?: boolean; widthM?: number; depthM?: number };

/** The land's line as it stands once a step is taken: within the frame, and flowing only when that is asked for. */
export function lineAfter(land: Pick<Land, "widthM" | "depthM" | "boundary" | "boundarySoft">, step: LineStep): Pick<Land, "boundary" | "boundarySoft"> {
  const w = step.widthM ?? land.widthM;
  const d = step.depthM ?? land.depthM;
  const line = step.boundary === undefined ? land.boundary : step.boundary;
  if (!line) return {};
  // a line someone draws or moves is theirs: it keeps its true corners unless they ask for the curve
  const soft = step.boundarySoft ?? (step.boundary === undefined && land.boundarySoft);
  return { boundary: line.map((p) => ({ x: Math.min(Math.max(p.x, 0), w), y: Math.min(Math.max(p.y, 0), d) })), ...(soft ? { boundarySoft: true } : {}) };
}

/**
 * Why a step would be refused for the line it leaves the land with, or null when it is taken. The rules of change ask this
 * (shared/wedding/apply.ts) and the design asks the very same before it sends anything, so the two cannot disagree: the
 * design once looked at a flowing line's corners alone where the rules looked at its curve, and a corner dragged on a phone
 * went back with no reason given. A new line is checked as it will stand. A line that had room is not made one that has none
 * by a smaller frame, or one that crosses itself by being drawn as a curve; a line saved before lines were checked is left alone.
 */
export function lineRefusal(land: Pick<Land, "widthM" | "depthM" | "boundary" | "boundarySoft">, step: LineStep): LineTrouble | null {
  const after = lineAfter(land, step);
  const trouble = after.boundary ? lineTrouble(after.boundary, !!after.boundarySoft) : null;
  if (!trouble || step.boundary) return trouble;
  return land.boundary && !lineTrouble(land.boundary, !!land.boundarySoft) ? trouble : null;
}

/** Whether a closed line of points crosses or touches itself, side against side (sides that meet at a corner apart). */
function crosses(pts: Point[]): boolean {
  const n = pts.length;
  const orient = (a: Point, b: Point, c: Point) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  const within = (a: Point, b: Point, p: Point) => Math.min(a.x, b.x) - 1e-9 <= p.x && p.x <= Math.max(a.x, b.x) + 1e-9 && Math.min(a.y, b.y) - 1e-9 <= p.y && p.y <= Math.max(a.y, b.y) + 1e-9;
  const e = 1e-9;
  const meets = (a: Point, b: Point, c: Point, d: Point) => {
    const o1 = orient(a, b, c);
    const o2 = orient(a, b, d);
    const o3 = orient(c, d, a);
    const o4 = orient(c, d, b);
    if (((o1 > e && o2 < -e) || (o1 < -e && o2 > e)) && ((o3 > e && o4 < -e) || (o3 < -e && o4 > e))) return true;
    return (Math.abs(o1) <= e && within(a, b, c)) || (Math.abs(o2) <= e && within(a, b, d)) || (Math.abs(o3) <= e && within(c, d, a)) || (Math.abs(o4) <= e && within(c, d, b));
  };
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (j === i + 1 || (i === 0 && j === n - 1)) continue;
      if (meets(pts[i], pts[(i + 1) % n], pts[j], pts[(j + 1) % n])) return true;
    }
  }
  return false;
}

/** The flowing curve a soft line is drawn as (geometry.ts, softPath), as points: eight along each side. */
function softPoints(corners: Point[]): Point[] {
  const n = corners.length;
  const out: Point[] = [];
  for (let i = 0; i < n; i++) {
    const p0 = corners[(i - 1 + n) % n];
    const p1 = corners[i];
    const p2 = corners[(i + 1) % n];
    const p3 = corners[(i + 2) % n];
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 };
    const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
    for (let k = 0; k < 8; k++) {
      const t = k / 8;
      const u = 1 - t;
      out.push({ x: u * u * u * p1.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * p2.x, y: u * u * u * p1.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * p2.y });
    }
  }
  return out;
}

/**
 * The fence rows that belong to the land's edge, known by their name alone: a
 * fence row whose name still reads the way the layout or the palette named it
 * for an edge ("the hazels along the north fence") follows the line wherever
 * it stands. A fence row the couple has named is theirs: it is never moved
 * along the line or taken away (only brought inside if a line leaves it out),
 * and no row of the living fence is laid over it.
 */
export function edgeFence<T extends Pick<Item, "role" | "at" | "label">>(items: T[]): T[] {
  return items.filter(isEdgeRow);
}

/** One fence row of the living fence, known by its name (see `edgeFence`). */
export const isEdgeRow = (it: Pick<Item, "role" | "at" | "label">): boolean => isFenceRow(it) && EDGE_NAME.test(it.label);

/** The fence rows the couple named: theirs, left where they stand. */
const ownFence = <T extends Pick<Item, "role" | "at" | "label">>(items: T[]): T[] => items.filter((it) => isFenceRow(it) && !EDGE_NAME.test(it.label));

/** Whether a fence row stands where the living fence of this land stands: inside its line, a meter or two in from it, and clear of the gate. */
function rowOnLine(it: Pick<Item, "at" | "row">, loop: Point[], inset: number, gate: Point): boolean {
  return rowPoints(it).every((p) => insideLoop(p, loop) && loopDist(p, loop) <= inset + ON_SLACK_M) && rowDist(gate, it) >= GATE_CLEAR_M;
}

/** Whether the land's edge has fence along it everywhere except at the gate. */
function lineCovered(rows: Pick<Item, "at" | "row">[], loop: Point[], gate: Point): boolean {
  for (let i = 0; i < loop.length; i++) {
    const a = loop[i];
    const b = loop[(i + 1) % loop.length];
    const n = Math.max(1, Math.ceil(dist(a, b) / 2));
    for (let k = 0; k < n; k++) {
      const p = { x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n };
      if (dist(p, gate) < GATE_OPEN_M) continue;
      if (!rows.some((it) => rowDist(p, it) <= REACH_M)) return false;
    }
  }
  return true;
}

/** Whether every row of the living fence stands on the land's line and the line has fence all along it, gate apart (a row the couple named covers its own stretch). */
function fenceFits(land: Land, gate: Point, rows: Pick<Item, "at" | "row">[], own: Pick<Item, "at" | "row">[] = []): boolean {
  const loop = landCorners(land);
  const inset = fenceInset(land);
  return rows.every((it) => rowOnLine(it, loop, inset, gate)) && lineCovered([...rows, ...own], loop, gate);
}

/**
 * True when a design's living fence does not stand on its line: a row of it
 * follows an earlier line, or the gate is off the line. A design saved before
 * the fence learned to follow its line can show this; "Put the fence back on
 * the line" mends it.
 */
export function fenceOffLine(plan: Pick<Plan, "land" | "items">): boolean {
  const land = plan.land;
  const loop = landCorners(land);
  if (loopDist(land.gate, loop) > 0.3) return true;
  const rows = edgeFence(plan.items);
  if (!rows.length) return false;
  const inset = fenceInset(land);
  return rows.some((it) => !rowPoints(it).every((p) => insideLoop(p, loop) && loopDist(p, loop) <= inset + ON_SLACK_M));
}

/**
 * Where the gate goes on a line: where it was asked to be (or where it was)
 * when that is on the line, else the nearest point of the line. On a line with
 * true corners it keeps 3 m from a corner, when the side is long enough.
 */
export function gateOnEdge(land: Pick<Land, "widthM" | "depthM" | "boundary" | "boundarySoft">, want: Point): Point {
  const loop = landCorners(land);
  const near = nearestOnLoop(want, loop);
  if (near.d <= 0.1) return { x: want.x, y: want.y };
  let g = near.at;
  const soft = !!land.boundarySoft && !!lineOf(land);
  if (!soft) {
    // which side it fell on, and how far along
    for (let i = 0; i < loop.length; i++) {
      const a = loop[i];
      const b = loop[(i + 1) % loop.length];
      if (segDist(g, a, b) > 1e-6) continue;
      const L = dist(a, b);
      if (L < 6.2) break;
      const t = dist(a, g);
      const k = Math.min(L - 3, Math.max(3, t));
      g = add(a, mul(unit(sub(b, a)), k));
      break;
    }
  }
  return { x: r1(g.x), y: r1(g.y) };
}

/** What changed when the land's line changed, so the person can be told. */
export interface LineFitReport {
  /** "none": no living fence; "kept": it already stood on the line; "moved": it was laid along the line, or opened and closed for the gate */
  fence: "none" | "kept" | "moved";
  /** how many of its rows stood away from the line before (moved there by hand, or left by an earlier line) and were laid on it */
  away: number;
  /** rows of the living fence that could not be laid along the line (no stretch for them), left where they stood or brought just inside */
  left: number;
  /** the line, saved before lines were checked, crosses itself or leaves no room: only the gate was moved onto it, nothing else */
  troubled: boolean;
  /** the line stayed and only the gate moved: the fence was opened where the gate now stands, and closed where it stood */
  opened: boolean;
  closed: boolean;
  /** fence rows added, and rows nobody had promised that were taken away */
  added: number;
  removed: string[];
  /** the names of things moved inside the line */
  pulled: string[];
  /** the names of things that could not be brought fully inside */
  outside: string[];
}

export interface LineFit {
  items: Item[];
  gate: Point;
  report: LineFitReport;
}

/** The angle round the land's middle, clockwise from a little west of north, that the fence is walked in. */
function walkKey(land: Land, center: Point): (p: Point) => number {
  const north = northVec(land);
  const east = eastVec(land);
  return (p) => {
    const d = sub(p, center);
    const ang = Math.atan2(dot(d, east), dot(d, north));
    return (((ang + Math.PI / 8) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  };
}
const midOf = (it: Pick<ItemIn, "at" | "row">) => (it.row ? { x: ((it.at as Point).x + it.row.x) / 2, y: ((it.at as Point).y + it.row.y) / 2 } : (it.at as Point));

/** Split a fence stretch in two, end to end. */
function splitDraft(d: Draft): [Draft, Draft] {
  const it = d.it;
  const a = it.at as Point;
  const b = it.row ?? a;
  const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const q1 = Math.max(1, Math.ceil(it.qty / 2));
  const q2 = Math.max(1, it.qty - q1);
  const f = d.fence;
  const fm = f ? { x: (f.from.x + f.to.x) / 2, y: (f.from.y + f.to.y) / 2 } : m;
  const half = (from: Point, to: Point, qty: number, ff: Point, ft: Point): Draft => ({ ...d, fence: f ? { ...f, from: ff, to: ft, len: dist(ff, ft) } : undefined, it: { ...it, at: from, row: to, qty } });
  return [half(a, m, q1, f?.from ?? a, fm), half(m, b, q2, fm, f?.to ?? b)];
}
const draftLen = (d: Draft) => d.fence?.len ?? dist(d.it.at as Point, d.it.row ?? (d.it.at as Point));

/** How far apart the trees of a fence row stand, for a plant from the library: as the layout sets them. */
const treeGap = (p: Plant | undefined) => (p ? Math.min(4, Math.max(1.5, p.spacingM / 2)) : undefined);

/**
 * Where a row stands on a stretch of the fence, and how many plants it holds,
 * spaced for its own plant: a hedge a plant to the meter, a row of trees at its
 * tree's spacing, and the shrubs between the trees one between each pair.
 */
function placeOn(slot: Draft, plantId: string | undefined, treeGaps: Map<number, number>): { at: Point; row?: Point; qty: number } {
  const m = slot.fence;
  const base = { at: slot.it.at as Point, ...(slot.it.row ? { row: slot.it.row } : {}), qty: slot.it.qty };
  if (!m) return base;
  const L = dist(m.from, m.to);
  const dir = L > 1e-6 ? unit(sub(m.to, m.from)) : { x: 1, y: 0 };
  const at = (t: number) => add(m.from, mul(dir, t));
  if (m.kind === "between") {
    const g = treeGaps.get(m.stretch);
    if (g === undefined) return base;
    const q = Math.max(1, Math.floor(L / g + 1e-6));
    return { at: at(g / 2), ...(q > 1 ? { row: at(g / 2 + (q - 1) * g) } : {}), qty: q };
  }
  const g = m.kind === "hedge" ? 1 : treeGap(plantById(plantId));
  if (g === undefined) return base;
  if (m.kind === "tree") treeGaps.set(m.stretch, g);
  const q = Math.max(1, Math.floor(L / g + 1e-6) + 1);
  return { at: at(0), ...(q > 1 ? { row: at((q - 1) * g) } : {}), qty: q };
}

/** "the other hazels of the north hedge", for a second row that takes a row's name. */
function anotherName(label: string, taken: Set<string>): string {
  if (!/^the /.test(label)) return label;
  const bare = label.replace(/^the (?:other |further )/, "the ");
  for (const pre of ["the other ", "the further "]) {
    const l = bare.replace(/^the /, pre);
    if (!taken.has(l)) {
      taken.add(l);
      return l.length > 120 ? l.slice(0, 120).trim() : l;
    }
  }
  return label;
}

/** A new fence row like `from`: its plant, gift, season and round. */
function rowLike(from: Item, make: { id: () => string; by: Seat; at: string }, label: string, place: { at: Point; row?: Point; qty: number }): Item {
  const it: Item = { id: make.id(), role: from.role, label, qty: place.qty, when: from.when, gift: { ...from.gift }, touchedBy: make.by, touchedAt: make.at, at: place.at };
  if (place.row) it.row = place.row;
  if (from.plantId) it.plantId = from.plantId;
  else if (from.custom) it.custom = { ...from.custom };
  if (from.size) it.size = from.size;
  if (from.variety) it.variety = from.variety;
  if (from.round) it.round = from.round;
  return it;
}

/** The rows of the living fence that stood away from the line a design had before: outside it, or further in than the fence stands. */
function awayFrom(before: Land, rows: Item[]): Item[] {
  const loop = landCorners(before);
  const inset = fenceInset(before);
  return rows.filter((it) => !rowPoints(it).every((p) => insideLoop(p, loop) && loopDist(p, loop) <= inset + ON_SLACK_M + 0.5));
}

const sameLineAs = (a: Land, b: Land) => a.widthM === b.widthM && a.depthM === b.depthM && JSON.stringify(a.boundary ?? null) === JSON.stringify(b.boundary ?? null) && !!a.boundarySoft === !!b.boundarySoft;

/**
 * The one rule for a change to the land's line, run by the server and the
 * browser alike (shared/wedding/apply.ts, `land.set`). Given the land before
 * and after, and the items:
 *
 * - The gate goes onto the new line: where it was put, if that is still on the
 *   line, else the nearest point of it.
 * - When the line stays and only the gate moves, the fence is opened where the
 *   gate now stands (a row in its way is cut back, its far piece a row of its
 *   own) and closed where the gate stood (a row of the plant beside it). Every
 *   other row stays where it is.
 * - Otherwise the living fence (the fence rows that belong to the edge, see
 *   `edgeFence`) is laid along the new line, unless it already stands on it.
 *   Each kept row keeps its id, its plant, its gift, its season and any name
 *   the couple gave it, and is spaced for its own plant; a name the layout
 *   made is said again for where the row now stands. Where more rows are
 *   needed they are added with the plant of the row beside them. Where fewer
 *   fit, rows the layout named that nobody has promised are taken away; a row a
 *   guest has promised, or one the couple named, is never taken away, and a
 *   promised row never holds fewer plants than are promised (the stretches are
 *   split to make room for it, and no row is laid over another).
 * - Anything else that the new line leaves outside is moved straight in toward
 *   the middle of the land until it stands inside; nothing inside is moved.
 * - A work party to cut the fence trench, still at the size the layout gave
 *   it, is sized for the new length of fence.
 *
 * A design with no living fence gets none. Pure: the same input always gives
 * the same output, and the input is never touched.
 */
export function fitToLine(before: Land, after: Land, items: Item[], held: (id: string) => number, make: { id: () => string; by: Seat; at: string; most?: number }): LineFit {
  const gate = gateOnEdge(after, after.gate);
  const loop = landCorners(after);
  const report: LineFitReport = { fence: "none", away: 0, left: 0, troubled: false, opened: false, closed: false, added: 0, removed: [], pulled: [], outside: [] };
  // a line saved before lines were checked that crosses itself, or has no room inside: it has no plain inside to lay a fence
  // along or to bring things into, so only the gate goes onto it (a new line like this is refused by land.set)
  if (lineOf(after) && lineTrouble(loop, !!after.boundarySoft)) {
    report.troubled = true;
    return { items: items.map((it) => ({ ...it })), gate, report };
  }
  const rows = edgeFence(items);
  const own = ownFence(items);
  const edgeIds = new Set(rows.map((r) => r.id));
  let out: Item[] = items.map((it) => ({ ...it }));
  const touch = (it: Item) => {
    it.touchedBy = make.by;
    it.touchedAt = make.at;
  };
  const take = (refit: { kept: Item[]; added: Item[]; removed: string[] }) => {
    report.fence = "moved";
    report.added = refit.added.length;
    report.removed = refit.removed;
    const gone = new Set(refit.removed);
    const byId = new Map(refit.kept.map((it) => [it.id, it]));
    out = out.filter((it) => !gone.has(it.id)).map((it) => byId.get(it.id) ?? it);
    out.push(...refit.added);
    for (const id of Array.from(gone)) edgeIds.delete(id);
    for (const it of refit.added) edgeIds.add(it.id);
  };

  if (rows.length) {
    if (fenceFits(after, gate, rows, own)) report.fence = "kept";
    else {
      const beforeGate = gateOnEdge(before, before.gate);
      const away = awayFrom(before, rows);
      let done = false;
      if (sameLineAs(before, after) && !away.length) {
        // the line stays: only the gate moved. Open and close the fence for it, row by row, and leave the rest where it stands
        const local = gateRefit(after, beforeGate, gate, rows, held, make, out.length);
        if (local) {
          const byId = new Map(local.kept.map((it) => [it.id, it]));
          const now = [...rows.filter((r) => !local.removed.includes(r.id)).map((r) => byId.get(r.id) ?? r), ...local.added];
          const inset = fenceInset(after);
          if (now.every((it) => rowOnLine(it, loop, inset, gate)) && (lineCovered([...now, ...own], loop, gate) || !lineCovered([...rows, ...own], loop, beforeGate))) {
            take(local);
            report.opened = local.opened;
            report.closed = local.closed;
            done = true;
          }
        }
      }
      const refit = done ? null : refitRows(after, gate, out.filter((it) => edgeIds.has(it.id)), own, held, make, out.length);
      if (!refit && !done) {
        // no stretch of fence fits this land: the rows stay where they stood (anything outside is brought in, below), and I say so
        report.left = rows.length;
        for (const r of rows) edgeIds.delete(r.id);
      }
      if (refit) {
        take(refit);
        report.away = away.length;
        report.left = refit.left.length;
        for (const id of refit.left) edgeIds.delete(id);
        // the work party that cuts the trench follows the length of the fence, while it is still at the size the layout gave it
        const trench = (l: Land) => {
          const t = tierOf(l);
          if (t !== "large" && t !== "medium") return null;
          const ln = lineOf(l);
          const i = fenceInset(l);
          const perimeter = ln ? Math.max(0, loopLength(ln) - 8 * i) : 2 * (l.widthM + l.depthM - 4 * i);
          return Math.max(4, Math.min(16, Math.ceil(perimeter / 40)));
        };
        const was = trench(before);
        const now = trench(after);
        for (const it of out) {
          if (it.role !== "work" || it.label !== "cut the fence trench" || it.qty !== was || now === null || now === was) continue;
          it.qty = Math.max(held(it.id), now);
          touch(it);
        }
      }
    }
  }

  // anything else the new line leaves outside comes straight in toward the middle; nothing inside moves
  const center = landCenter(after);
  const line = lineOf(after);
  const ok = (p: Point) => insideLoop(p, loop) && p.x >= 0 && p.y >= 0 && p.x <= after.widthM && p.y <= after.depthM;
  const roomy = (p: Point) => ok(p) && (!line || loopDist(p, loop) >= 0.3);
  for (const it of out) {
    if (!it.at || edgeIds.has(it.id)) continue;
    if (pointsOf(it).every(ok)) continue;
    if (it.path && it.path.length) {
      // a creek, swale or path: each point past the line comes in to just inside it
      it.path = it.path.map((p) => {
        if (roomy(p)) return p;
        let q = nearestOnLoop(p, loop).at;
        const toward = unit(sub(center, q));
        for (let k = 0; k < 40 && !roomy(q); k++) q = add(q, mul(toward, 0.25));
        return { x: r1(q.x), y: r1(q.y) };
      });
      it.at = it.path[0];
      touch(it);
      report.pulled.push(it.label);
      continue;
    }
    let guard = 0;
    while (!pointsOf(it).every(roomy) && guard++ < 600) {
      const far = dist(center, it.at as Point);
      if (far < 0.05) break;
      const delta = mul(unit(sub(center, it.at as Point)), Math.min(0.5, far));
      it.at = add(it.at as Point, delta);
      if (it.row) it.row = add(it.row, delta);
    }
    it.at = { x: r1((it.at as Point).x), y: r1((it.at as Point).y) };
    if (it.row) it.row = { x: r1(it.row.x), y: r1(it.row.y) };
    touch(it);
    report.pulled.push(it.label);
    if (!pointsOf(it).every(ok)) report.outside.push(it.label);
  }
  return { items: out, gate, report };
}

/** The points of a placed thing that must lie inside the line: its place, its row's end, its path, and the edges of its area. */
function pointsOf(it: Pick<Item, "at" | "row" | "path" | "area" | "outline">): Point[] {
  const at = it.at as Point;
  const pts = [at];
  if (it.row) pts.push(it.row);
  if (it.path) pts.push(...it.path);
  // lane 4: a shape of its own must stand inside with every point of its ring; it moves whole, with its `at`
  if (it.outline && it.outline.length >= 3) return [...pts, ...it.outline.map((q) => ({ x: at.x + q.x, y: at.y + q.y }))];
  if (it.area) pts.push({ x: at.x - it.area.w / 2, y: at.y }, { x: at.x + it.area.w / 2, y: at.y }, { x: at.x, y: at.y - it.area.h / 2 }, { x: at.x, y: at.y + it.area.h / 2 });
  return pts;
}

/**
 * The gate moved along a line that stays as it was. A row in the gate's way is
 * cut back to clear it, its plants keeping their places, and what lies beyond
 * the gate becomes a row of its own; where the gate stood, a row of the plant
 * beside it closes the gap. Every other row is left as it is. Null when that
 * cannot be done this way (a promised or named row that would have nothing left).
 */
function gateRefit(land: Land, beforeGate: Point, gate: Point, rows: Item[], held: (id: string) => number, make: { id: () => string; by: Seat; at: string; most?: number }, count: number): { kept: Item[]; added: Item[]; removed: string[]; opened: boolean; closed: boolean } | null {
  const loop = landCorners(land);
  const inset = fenceInset(land);
  const kept: Item[] = [];
  const added: Item[] = [];
  const removed: string[] = [];
  const room = () => (make.most ?? Infinity) - count - added.length + removed.length;
  const taken = new Set(rows.map((r) => r.label));
  let opened = false;
  for (const r of rows) {
    if (rowDist(gate, r) >= GATE_OPEN_LAYOUT_M) continue;
    opened = true;
    const a = r.at as Point;
    const b = r.row ?? a;
    const L = dist(a, b);
    const mayGo = held(r.id) <= 0 && EDGE_NAME.test(r.label);
    if (L < 0.05) {
      if (!mayGo) return null;
      removed.push(r.id);
      continue;
    }
    const dir = unit(sub(b, a));
    const g = r.qty > 1 ? L / (r.qty - 1) : L;
    const t = dot(sub(gate, a), dir);
    const off = Math.abs(dot(sub(gate, a), { x: -dir.y, y: dir.x }));
    const w = Math.sqrt(Math.max(0, GATE_OPEN_LAYOUT_M * GATE_OPEN_LAYOUT_M - off * off));
    // the plants of the row keep their places: each piece holds the ones that stand clear of the gate
    const pieces: { at: Point; row?: Point; qty: number; len: number }[] = [];
    for (const [p0, p1] of [
      [0, Math.min(L, t - w)],
      [Math.max(0, t + w), L],
    ] as [number, number][]) {
      if (p1 < p0) continue;
      const start = Math.ceil(p0 / g - 1e-6) * g;
      if (start > p1 + 1e-6) continue;
      const q = Math.floor((p1 - start) / g + 1e-6) + 1;
      const s = add(a, mul(dir, start));
      const e = add(a, mul(dir, start + (q - 1) * g));
      pieces.push({ at: { x: r1(s.x), y: r1(s.y) }, ...(q > 1 ? { row: { x: r1(e.x), y: r1(e.y) } } : {}), qty: q, len: (q - 1) * g });
    }
    if (!pieces.length) {
      if (!mayGo) return null;
      removed.push(r.id);
      continue;
    }
    pieces.sort((x, y) => y.len - x.len);
    const [main, rest] = pieces;
    const it: Item = { ...r, at: main.at, qty: Math.max(held(r.id), main.qty) };
    if (main.row) it.row = main.row;
    else delete it.row;
    it.touchedBy = make.by;
    it.touchedAt = make.at;
    kept.push(it);
    if (rest && room() > 0) added.push(rowLike(r, make, anotherName(r.label, taken), rest));
  }

  // where the gate stood: the row ends nearest it, one each way round the line, and a row of the plant beside them between
  let closed = false;
  if (dist(beforeGate, gate) > 0.05 && room() > 0) {
    const total = loopLength(loop);
    const g0 = nearestOnLoop(beforeGate, loop).along;
    const wrap = (s: number) => ((((s - g0) % total) + total * 1.5) % total) - total / 2;
    const byId = new Map(kept.map((k) => [k.id, k]));
    const standing = [...rows.filter((r) => !removed.includes(r.id)).map((r) => byId.get(r.id) ?? r), ...added];
    let left: { p: Point; s: number; it: Item } | null = null;
    let right: { p: Point; s: number; it: Item } | null = null;
    for (const it of standing) {
      for (const p of [it.at as Point, ...(it.row ? [it.row] : [])]) {
        const s = wrap(nearestOnLoop(p, loop).along);
        if (s < 0 && (!left || s > left.s)) left = { p, s, it };
        if (s > 0 && (!right || s < right.s)) right = { p, s, it };
      }
    }
    const sNow = wrap(nearestOnLoop(gate, loop).along);
    if (left && right && right.s - left.s <= 4 * GATE_OPEN_LAYOUT_M + 8 && !(sNow > left.s && sNow < right.s)) {
      const src = left.it.role === "fence-tree" || right.it.role !== "fence-tree" ? left.it : right.it;
      const sl = dist(src.at as Point, src.row ?? (src.at as Point));
      const g = src.qty > 1 ? sl / (src.qty - 1) : src.role === "fence-tree" ? (treeGap(plantById(src.plantId)) ?? 2) : 1;
      const span = dist(left.p, right.p);
      const dir = span > 1e-6 ? unit(sub(right.p, left.p)) : { x: 1, y: 0 };
      const inner = span - 2 * g;
      let place: { at: Point; row?: Point; qty: number };
      if (inner < 0) place = { at: add(left.p, mul(dir, span / 2)), qty: 1 };
      else {
        const q = Math.floor(inner / g + 1e-6) + 1;
        const s = add(left.p, mul(dir, g + (inner - (q - 1) * g) / 2));
        place = { at: s, ...(q > 1 ? { row: add(s, mul(dir, (q - 1) * g)) } : {}), qty: q };
      }
      const fill = rowLike(src, make, anotherName(src.label, taken), { at: { x: r1(place.at.x), y: r1(place.at.y) }, ...(place.row ? { row: { x: r1(place.row.x), y: r1(place.row.y) } } : {}), qty: place.qty });
      if (rowOnLine(fill, loop, inset, gate)) {
        added.push(fill);
        closed = true;
      }
    }
  }
  return { kept, added, removed, opened, closed };
}

/** The stretches of fence the layout would make for this land, less those where a row the couple named already stands (theirs: no row of the living fence is laid over it). */
function fenceSlots(land: Land, gate: Point, own: Pick<Item, "at" | "row">[]): Draft[] {
  const mineThere = (d: Draft) => {
    const pts = rowPoints(d.it);
    return pts.filter((p) => own.some((o) => rowDist(p, o) <= 1.2)).length * 2 >= pts.length;
  };
  return fenceDrafts(land, tierOf(land), fenceInset(land), gate).filter((d) => !mineThere(d));
}

/**
 * Lay the given fence rows along the land's line: the stretches the layout
 * would make for it, each given to a kept row in the order the fence is walked.
 * Null when no fence fits this land at all (then the rows are left as they are).
 */
function refitRows(land: Land, gate: Point, rows: Item[], own: Item[], held: (id: string) => number, make: { id: () => string; by: Seat; at: string; most?: number }, count: number): { kept: Item[]; added: Item[]; removed: string[]; left: string[] } | null {
  const drafts = fenceSlots(land, gate, own);
  if (!drafts.length) return null;
  const key = walkKey(land, landCenter(land));
  const kept: Item[] = [];
  const added: Item[] = [];
  const removed: string[] = [];
  const left: string[] = [];
  const room = Math.max(0, (make.most ?? Infinity) - count);
  /** which row (kept or new) stands on each slot, to name the shrubs between the trees after the tree of their stretch */
  const treeOn = new Map<number, string>();
  const treeGaps = new Map<number, number>();
  const named: { it: Item; meta: FenceMeta; slot: Draft }[] = [];
  type FenceRole = "fence-tree" | "fence-shrub";
  const ROLES: FenceRole[] = ["fence-tree", "fence-shrub"];
  /** a row that is never taken away: one a guest has promised, or one the couple named */
  const fixed = (r: Item) => held(r.id) > 0 || !EDGE_NAME.test(r.label);
  const pools: Record<FenceRole, Draft[]> = { "fence-tree": drafts.filter((d) => d.it.role === "fence-tree"), "fence-shrub": drafts.filter((d) => d.it.role === "fence-shrub") };
  const need = (role: FenceRole) => rows.filter((r) => r.role === role && fixed(r)).length;
  const longest = (list: Draft[]) => list.reduce((best, d, i) => (draftLen(d) > draftLen(list[best]) ? i : best), 0);
  // a place for every row that stays: the longest stretches are split; a small land's hedge lends a stretch to a promised row of
  // trees (a stretch of hedge, never the shrubs between trees, so no row is laid over another)
  for (const role of ROLES) {
    const other: FenceRole = role === "fence-tree" ? "fence-shrub" : "fence-tree";
    let guard = 0;
    while (pools[role].length < need(role) && guard++ < 400) {
      const mine = pools[role];
      if (mine.length) {
        const i = longest(mine);
        pools[role] = [...mine.slice(0, i), ...splitDraft(mine[i]), ...mine.slice(i + 1)];
        continue;
      }
      const lend = pools[other].filter((d) => d.fence?.kind !== "between");
      if (!lend.length) break;
      const j = pools[other].indexOf(lend[longest(lend)]);
      if (pools[other].length - 1 < need(other)) {
        pools[other] = [...pools[other].slice(0, j), ...splitDraft(pools[other][j]), ...pools[other].slice(j + 1)];
        continue;
      }
      const d = pools[other][j];
      pools[other] = [...pools[other].slice(0, j), ...pools[other].slice(j + 1)];
      pools[role] = [...pools[role], { ...d, it: { ...d.it, role }, fence: d.fence ? { ...d.fence, kind: role === "fence-tree" ? "tree" : "hedge" } : undefined }];
    }
  }

  for (const role of ROLES) {
    const slots = [...pools[role]].sort((a, b) => key(midOf(a.it)) - key(midOf(b.it)));
    if (!slots.length) continue;
    const mine = rows.filter((r) => r.role === role).sort((a, b) => key(midOf(a)) - key(midOf(b)));
    // which rows stay: all of them when there is room, else every fixed one and an even spread of the rest
    let stay = mine;
    if (mine.length > slots.length) {
      const keep = mine.filter(fixed);
      const free = mine.filter((r) => !fixed(r));
      const want = Math.max(0, slots.length - keep.length);
      const pick = new Set<string>(keep.map((r) => r.id));
      for (let i = 0; i < want; i++) pick.add(free[Math.floor((i * free.length) / want)].id);
      stay = mine.filter((r) => pick.has(r.id));
      for (const r of mine) if (!pick.has(r.id)) removed.push(r.id);
    }
    // more promised rows than stretches even after splitting (no stretch to borrow): those past the last stretch are left where they stand, never laid over another row
    if (stay.length > slots.length) {
      for (const r of stay.slice(slots.length)) left.push(r.id);
      stay = stay.slice(0, slots.length);
    }
    const taken = new Set<number>();
    stay.forEach((r, i) => {
      const at = Math.min(slots.length - 1, Math.round((i * slots.length) / stay.length));
      taken.add(at);
      const slot = slots[at];
      const place = placeOn(slot, r.custom ? undefined : r.plantId, treeGaps);
      const it: Item = { ...r, at: place.at, qty: Math.max(held(r.id), place.qty) };
      if (place.row) it.row = place.row;
      else delete it.row;
      it.touchedBy = make.by;
      it.touchedAt = make.at;
      kept.push(it);
      if (slot.fence) {
        if (role === "fence-tree") treeOn.set(slot.fence.stretch, plantPluralOf(it));
        if (EDGE_NAME.test(r.label)) named.push({ it, meta: slot.fence, slot });
      }
    });
    // stretches left over get a new row, of the plant of the row nearest before it (or the layout's own pick when there is none)
    slots.forEach((slot, j) => {
      if (taken.has(j) || added.length >= room) return;
      let near: Item | undefined;
      for (let k = j - 1; k >= 0 && !near; k--) near = kept.find((x) => x.role === role && x.at === slots[k].it.at);
      near ??= kept.find((x) => x.role === role) ?? kept[0] ?? rows[0];
      const src = slot.it;
      const from = near && near.role === role ? near : null;
      const place = placeOn(slot, from ? (from.custom ? undefined : from.plantId) : src.plantId, treeGaps);
      const it: Item = {
        id: make.id(),
        role,
        label: src.label,
        qty: place.qty,
        when: near?.when ?? src.when,
        gift: { ...(near?.gift ?? src.gift) },
        touchedBy: make.by,
        touchedAt: make.at,
        at: place.at,
      };
      if (place.row) it.row = place.row;
      if (from?.plantId) it.plantId = from.plantId;
      else if (from?.custom) it.custom = { ...from.custom };
      else if (src.plantId) it.plantId = src.plantId;
      if (from?.size ?? src.size) it.size = from?.size ?? src.size;
      if (from?.variety) it.variety = from.variety;
      const round = near?.round ?? src.round;
      if (round) it.round = round;
      added.push(it);
      if (slot.fence) {
        if (role === "fence-tree") treeOn.set(slot.fence.stretch, plantPluralOf(it));
        named.push({ it, meta: slot.fence, slot });
      }
    });
  }

  // names the layout made are said again for where each row now stands, told apart as the layout tells repeats apart
  const seen = new Map<string, number>();
  for (const { it, meta } of named.sort((a, b) => key(midOf(a.slot.it)) - key(midOf(b.slot.it)) || (a.it.role === "fence-tree" ? -1 : 1))) {
    let label = fenceLabel(meta, plantPluralOf(it), treeOn.get(meta.stretch));
    const n = seen.get(label) ?? 0;
    seen.set(label, n + 1);
    if (n > 0) label = label.replace(/^the /, n === 1 ? "the other " : "the further ");
    it.label = label.length > 120 ? label.slice(0, 120).trim() : label;
  }
  // r1 every place, as the layout does
  for (const it of [...kept, ...added]) {
    it.at = { x: r1((it.at as Point).x), y: r1((it.at as Point).y) };
    if (it.row) it.row = { x: r1(it.row.x), y: r1(it.row.y) };
  }
  return { kept, added, removed, left };
}

/** What a change to the land did to its edge and to what stood near it, read from the design before and after it: what was done, not what might have been. */
export interface EdgeChange {
  /** the living fence: none, left as it stood, or moved (laid along the line, or opened and closed for the gate) */
  fence: "none" | "kept" | "moved";
  /** the line and the frame stayed as they were */
  sameLine: boolean;
  /** how many rows of the living fence stood away from the line before (moved by hand, or left by an earlier line) and now stand on it */
  away: number;
  /** rows of the living fence that do not stand on the line after the change: there was no stretch for them */
  left: number;
  /** the line crosses itself or has no room (saved before lines were checked): only the gate moved */
  troubled: boolean;
  /** the line stayed, the gate moved, and only rows near the gate (where it stood and where it stands) changed */
  atGate: boolean;
  /** a row was added where the gate stood */
  closed: boolean;
  added: number;
  removed: number;
  /** the gate is not where it was (or where it was asked to go) */
  gateMoved: boolean;
  pulled: string[];
  outside: string[];
}

/** What one change to the land did, worked out from the design before it and after it. */
export function edgeChange(before: Pick<Plan, "land" | "items">, after: Pick<Plan, "land" | "items">, asked?: Point): EdgeChange {
  const rows = edgeFence(before.items);
  const ids = new Set(rows.map((r) => r.id));
  const was = new Map(before.items.map((i) => [i.id, i]));
  const now = new Map(after.items.map((i) => [i.id, i]));
  const movedRows = rows.filter((r) => {
    const n = now.get(r.id);
    return !n || !samePoint(n.at, r.at) || !samePoint(n.row, r.row) || n.qty !== r.qty;
  });
  const newRows = after.items.filter((i) => isFenceRow(i) && !was.has(i.id));
  const removed = rows.filter((r) => !now.has(r.id)).length;
  const sameLine = sameLineAs(before.land, after.land);
  const away = new Set(awayFrom(before.land, rows).map((r) => r.id));
  const loop = landCorners(after.land);
  const gates = [before.land.gate, after.land.gate];
  const nearGate = (it: Pick<Item, "at" | "row">) => gates.some((g) => rowDist(g, it) <= GATE_OPEN_LAYOUT_M + 6);
  const fence = !rows.length ? "none" : movedRows.length || newRows.length ? "moved" : "kept";
  const atGate = fence === "moved" && sameLine && !samePoint(before.land.gate, after.land.gate) && movedRows.every((r) => nearGate(now.get(r.id) ?? r) || nearGate(r)) && newRows.every((r) => nearGate(r));
  const closed = atGate && newRows.some((r) => rowDist(before.land.gate, r) <= GATE_OPEN_LAYOUT_M + 6);
  const pulled: string[] = [];
  const outside: string[] = [];
  for (const it of after.items) {
    const old = was.get(it.id);
    if (!old || !it.at || ids.has(it.id)) continue;
    if (samePoint(old.at, it.at) && samePoint(old.row, it.row) && JSON.stringify(old.path ?? null) === JSON.stringify(it.path ?? null)) continue;
    // lane 4: a shape a person drew by hand is named first, so a sentence that names only a few never leaves it out
    const put = it.outline ? "unshift" : "push";
    pulled[put](it.label);
    if (!pointsOf(it).every((p) => insideLoop(p, loop))) outside[put](it.label);
  }
  const target = asked ?? before.land.gate;
  const troubled = !!lineOf(after.land) && !!lineTrouble(loop, !!after.land.boundarySoft);
  // rows left where they stood, by the rule's own reckoning (fitToLine): the fence did not fit the new line, and the land has no
  // stretch for any row. (Promised rows past the last stretch are the rule's other case; it cannot arise while a stretch can be split.)
  const own = ownFence(before.items);
  const afterGate = gateOnEdge(after.land, after.land.gate);
  const left = troubled || atGate || !rows.length || fenceFits(after.land, afterGate, rows, own) || fenceSlots(after.land, afterGate, own).length ? 0 : rows.filter((r) => now.has(r.id)).length;
  return {
    fence,
    sameLine,
    away: movedRows.filter((r) => away.has(r.id) && now.has(r.id)).length,
    left,
    troubled,
    atGate,
    closed,
    added: newRows.length,
    removed,
    gateMoved: Math.abs(after.land.gate.x - target.x) > 0.5 || Math.abs(after.land.gate.y - target.y) > 0.5,
    pulled,
    outside,
  };
}

/** "hazels", for a plant from the library or the couple's own. */
function plantPluralOf(it: Pick<Item, "plantId" | "custom">): string {
  const p = plantById(it.plantId);
  if (p) return plantPlural(p);
  const w = (it.custom?.name ?? "plants").trim().toLowerCase();
  return /(s|x|ch|sh)$/.test(w) ? `${w}es` : `${w}s`;
}

/**
 * Where something has ended up outside the line (or too close to it), bring it
 * back: move it toward the center of area, a little at a time, until it and
 * every corner of its area and the end of its row stand inside. A safety net:
 * the layout already places everything inside.
 */
function pullIn(drafts: Draft[], land: Land, center: Point): void {
  const line = lineOf(land);
  if (!line) return;
  const inside = (p: Point) => inPoly(p, line) && nearestOnLoop(p, line).d >= 0.3;
  const points = (it: ItemIn): Point[] => {
    const at = it.at as Point;
    const pts = [at];
    if (it.row) pts.push(it.row);
    if (it.area) {
      const { w, h } = it.area;
      pts.push({ x: at.x - w / 2, y: at.y - h / 2 }, { x: at.x + w / 2, y: at.y - h / 2 }, { x: at.x - w / 2, y: at.y + h / 2 }, { x: at.x + w / 2, y: at.y + h / 2 });
    }
    return pts;
  };
  for (const d of drafts) {
    const it = d.it;
    if (!it.at) continue;
    let guard = 0;
    while (!points(it).every(inside) && guard++ < 300) {
      const toward = unit(sub(center, it.at));
      const step = Math.min(0.5, Math.max(0.05, dist(center, it.at)));
      const delta = mul(toward, step);
      it.at = add(it.at, delta);
      if (it.row) it.row = add(it.row, delta);
      // a long way on and still outside: let the area shrink to fit
      if (guard > 150 && it.area) it.area = { w: it.area.w * 0.95, h: it.area.h * 0.95 };
    }
  }
}

/** Give every item of a layout a real id and turn its `bk000` partner keys into those ids. */
export function itemsFromLayout(layout: ItemIn[], make: { id: () => string; by: Seat; at: string }): Item[] {
  const ids = layout.map(() => make.id());
  const resolve = (k: string | undefined) => {
    if (!k) return undefined;
    if (!LAYOUT_KEY.test(k)) return k;
    return ids[Number(k.slice(2))];
  };
  return layout.map((l, i) => ({
    ...l,
    id: ids[i],
    partnerOf: resolve(l.partnerOf),
    companionOf: resolve(l.companionOf),
    touchedBy: make.by,
    touchedAt: make.at,
  }));
}

/* ------------------------------------------------------------------ */
/* companions                                                          */
/* ------------------------------------------------------------------ */

const article = (w: string) => (/^[aeiou]/i.test(w) ? "an" : "a");

/** Small gifts for the foot of a tree (comfrey, chives, a tree guard, mulch). `companionOf` is left for the caller to set. */
export function companionsFor(item: Item, land: Land): ItemIn[] {
  const layerTree = item.role === "layer-plant" && (layerOf(item) ?? 9) <= 3;
  if (item.role !== "orchard" && item.role !== "family-tree" && item.role !== "child-tree" && !layerTree) return [];
  const plant = plantById(item.plantId);
  const own = (plant?.companions ?? []).map((id) => plantById(id)).filter((p): p is Plant => !!p && suitsLand(p, land));
  const list: Plant[] = [...own];
  if (list.length < 3) {
    for (const p of plantsFor("companion", land)) {
      if (list.length >= 3) break;
      if (!list.some((q) => q.id === p.id) && p.id !== plant?.id) list.push(p);
    }
  }
  const picks = list.slice(0, 3);
  const trim = (s: string) => (s.length > 120 ? s.slice(0, 120).trim() : s);
  const out: ItemIn[] = picks.map((p, k) => {
    const qty = p.crownM <= 1.2 ? 3 : 1;
    const label = qty === 1 ? `${article(plantWord(p))} ${plantWord(p)} for ${item.label}` : `${numWord(qty)} ${plantPlural(p)} for ${item.label}`;
    const angle = (k / Math.max(1, picks.length)) * Math.PI * 2 + Math.PI / 4;
    let base = item.at
      ? {
          x: Math.min(land.widthM - 0.3, Math.max(0.3, item.at.x + Math.cos(angle) * 1.4)),
          y: Math.min(land.depthM - 0.3, Math.max(0.3, item.at.y + Math.sin(angle) * 1.4)),
        }
      : undefined;
    // on a land with a line, a gift never lands outside it: it stands at the tree's own foot instead
    if (base && item.at && lineOf(land) && !onTheLand(land, base)) base = { x: item.at.x, y: item.at.y };
    return {
      role: "companion",
      plantId: p.id,
      label: trim(label),
      qty,
      when: item.when,
      size: sizeFor(p),
      gift: { open: true },
      ...(base ? { at: { x: r1(base.x), y: r1(base.y) } } : {}),
    };
  });
  out.push({ role: "material", label: trim(`a tree guard and a bag of wood chips for ${item.label}`), qty: 1, when: item.when, gift: { open: true } });
  return out;
}

/* ------------------------------------------------------------------ */
/* counts                                                              */
/* ------------------------------------------------------------------ */

/** Plants in the ground on the day and later, for the gentle count. `fence` is the fence plants set for the day. */
export function plantCounts(plan: Plan): { day: number; later: number; fence: number } {
  let day = 0;
  let later = 0;
  let fence = 0;
  for (const it of plan.items) {
    if (ROLE_KIND[it.role] !== "plant") continue;
    if (it.when === "day") {
      day += it.qty;
      if (it.role === "fence-tree" || it.role === "fence-shrub") fence += it.qty;
    } else later += it.qty;
  }
  return { day, later, fence };
}

/* ------------------------------------------------------------------ */
/* quiet notes                                                         */
/* ------------------------------------------------------------------ */

const heightOf = (it: Item): number => plantById(it.plantId)?.heightM ?? it.custom?.heightM ?? (it.role === "layer-plant" ? layerInfo(it.layer)?.heightM : undefined) ?? (it.role === "family-tree" || it.role === "great-tree" ? 20 : it.role === "orchard" ? 6 : 3);

/** Distance from a point to the segment a to b. */
function distToSegment(p: Point, a: Point, b: Point): number {
  const ab = sub(b, a);
  const l2 = dot(ab, ab);
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, dot(sub(p, a), ab) / l2));
  return dist(p, add(a, mul(ab, t)));
}

/** Distance from a point to a line drawn point by point. */
function distToPath(p: Point, path: Point[]): number {
  if (path.length === 1) return dist(p, path[0]);
  let best = Infinity;
  for (let i = 1; i < path.length; i++) best = Math.min(best, distToSegment(p, path[i - 1], path[i]));
  return best;
}

/** Distance from a point to the edge of a closed line of corners. */
function distToLoop(p: Point, corners: Point[]): number {
  return distToPath(p, [...corners, corners[0]]);
}

function samplePoints(it: Item, max = 14): Point[] {
  const pts = plantPoints(it);
  if (pts.length <= max) return pts;
  const step = pts.length / max;
  return Array.from({ length: max }, (_, k) => pts[Math.floor(k * step)]);
}

/* ---------------- winter shade from a grown tree, and scent upwind ---------------- */

/** a tree tall enough to throw a shadow that matters on the shortest day */
const SHADING_M = 5;

/** how tall a plant item grows: from the library, its own measure, or its layer's usual height */
function treeHeightOf(it: Item): number {
  return plantById(it.plantId)?.heightM ?? it.custom?.heightM ?? (it.role === "layer-plant" ? layerInfo(it.layer)?.heightM : undefined) ?? 0;
}

export interface ShadedPlace {
  /** the house or garden that would lose the winter sun */
  target: Item;
  shade: WinterShade;
  heightM: number;
}

/**
 * Whether one grown tree would shade a house or a garden at midday on the
 * shortest day, by `winterShade`, for each house and garden within reach.
 * Only a tree tall enough to matter, with a place, is asked. A first look,
 * never a survey.
 */
export function winterShadeOf(plan: Pick<Plan, "land" | "items">, tree: Item): ShadedPlace[] {
  const heightM = treeHeightOf(tree);
  if (!tree.at || ROLE_KIND[tree.role] !== "plant" || heightM < SHADING_M) return [];
  const { lat } = sunLatitude(plan.land);
  const crownM = matureCrown(tree) || heightM / 4;
  const evergreen = plantById(tree.plantId)?.evergreen;
  const trunks = samplePoints(tree, 6);
  const out: ShadedPlace[] = [];
  for (const target of plan.items) {
    if (!target.at || target.id === tree.id || (target.role !== "house" && target.role !== "building" && target.role !== "garden")) continue;
    if (dist(tree.at, target.at) > heightM * 5 + 30) continue;
    const { w, h } = target.area ?? { w: 6, h: 6 };
    const spots: Point[] = [target.at, { x: target.at.x - w / 2, y: target.at.y }, { x: target.at.x + w / 2, y: target.at.y }, { x: target.at.x, y: target.at.y - h / 2 }, { x: target.at.x, y: target.at.y + h / 2 }];
    let best: WinterShade | null = null;
    for (const at of trunks) {
      for (const spot of spots) {
        const s = winterShade({ at, heightM, crownM, ...(evergreen === undefined ? {} : { evergreen }) }, spot, lat, plan.land.upIs);
        if (s.shades && (!best || s.hours > best.hours)) best = s;
      }
    }
    if (best) out.push({ target, shade: best, heightM });
  }
  return out;
}

/** the hours of winter shade in plain words */
export function shadeHoursWords(hours: number): string {
  if (hours <= 0.5) return "a short while around noon";
  const n = Math.round(hours);
  return `about ${n === 1 ? "an hour" : `${n} hours`} around noon`;
}

/** one calm sentence on what a grown tree would do to the winter sun at a house or garden */
export function winterShadeSentence(treeLabel: string, s: ShadedPlace): string {
  const name = s.target.label || (s.target.role === "garden" ? "the garden" : "the house");
  const bare = s.shade.evergreen ? "" : " It drops its leaves in winter, so some light would still come through.";
  return `Grown to about ${Math.round(s.heightM)} meters, ${treeLabel} would shade ${name} for ${shadeHoursWords(s.shade.hours)} on the shortest day.${bare} If you want that winter sun, a spot a little farther away would leave it.`;
}

const SIDE_WORD: Record<Compass, string> = { N: "north", NE: "northeast", E: "east", SE: "southeast", S: "south", SW: "southwest", W: "west", NW: "northwest" };

/** The quiet notes for the side list, most useful first. */
export function landNotes(plan: Plan): LandNote[] {
  const { land, items } = plan;
  const notes: { rank: number; note: LandNote }[] = [];
  const add2 = (rank: number, note: LandNote) => notes.push({ rank, note });
  const byRole = (r: ItemRole) => items.filter((i) => i.role === r);
  const named = (it: Item) => cap(it.label);
  // "The raspberries of the north hedge" stand; "The pear" stands: the label's first word says which
  const stands = (it: Item) => {
    const label = it.label.trim();
    const first = label.replace(/^(the|some|\d+)\s+/i, "").split(/\s+/)[0] ?? "";
    return /^(the|some|\d+)\s/i.test(label) && /[^s]s$/i.test(first) ? "stand" : "stands";
  };

  // trees that need a partner
  let goodPartner = false;
  for (const it of items) {
    const p = plantById(it.plantId);
    if (!p?.needsPartner || !p.partnerGroup || !it.at || ROLE_KIND[it.role] !== "plant") continue;
    if (it.qty >= 2 && (it.row || it.area)) continue;
    const mates = items.filter((o) => o.id !== it.id && o.at && plantById(o.plantId)?.partnerGroup === p.partnerGroup);
    const close = mates.some((o) => samplePoints(o, 30).some((pt) => dist(pt, it.at as Point) <= 30));
    if (!close) {
      add2(1, {
        id: `partner:${it.id}`,
        tone: "care",
        itemId: it.id,
        text: `${named(it)} needs a partner of its kind within about 30 m to fruit. Add a second ${plantWord(p)} (a different variety, if it is a fruit tree) and it can.`,
      });
    } else if (!goodPartner) {
      goodPartner = true;
      add2(13, { id: `partner-ok:${it.id}`, tone: "good", itemId: it.id, text: `${named(it)} has a partner close by, so it can fruit.` });
    }
  }

  // how many plants on the wedding day
  const counts = plantCounts(plan);
  if (counts.day > 350) {
    add2(2, {
      id: "count",
      tone: "care",
      text: `${counts.day} plants is a lot for one morning. Keep the trees and groves for the day and let some wait for a later season, such as one side of the fence or the shrubs between the fence trees.`,
    });
  }

  // the pond
  const pond = byRole("pond")[0];
  if (!pond?.at) {
    add2(7, { id: "pond-none", tone: "ask", text: "Where will the water be? A pond, even a small one, is part of the books' design." });
  } else if (land.waterRunsTo) {
    const v = sub(pond.at, landCenter(land));
    const w = compassVector(land.waterRunsTo, land.upIs);
    if (len(v) > 0.06 * landSpan(land) && dot(mul(v, 1 / len(v)), w) < 0.3) {
      add2(3, {
        id: "pond-high",
        tone: "care",
        itemId: pond.id,
        text: `You said water runs toward the ${WORD[land.waterRunsTo]}, but the pond is on the other side of the land. Water settles in low ground, so is there a lower place for it?`,
      });
    }
  }

  // the garden and the house
  const house = byRole("house")[0];
  const garden = byRole("garden")[0];
  if (house?.at && garden?.at) {
    const d = dist(house.at, garden.at);
    const trees = items.filter((i) => (i.role === "great-tree" || i.role === "family-tree") && i.at);
    let blocked = false;
    for (let t = 0; t <= 1.0001 && !blocked; t += 0.04) {
      const p = { x: house.at.x + (garden.at.x - house.at.x) * t, y: house.at.y + (garden.at.y - house.at.y) * t };
      blocked = trees.some((tr) => {
        if (tr.area) return Math.abs(p.x - (tr.at as Point).x) <= tr.area.w / 2 && Math.abs(p.y - (tr.at as Point).y) <= tr.area.h / 2;
        return dist(p, tr.at as Point) <= 2.5;
      });
    }
    if (d > 25 || blocked) {
      add2(4, {
        id: "garden-far",
        tone: "care",
        itemId: garden.id,
        text: `The garden is about ${Math.round(d / 5) * 5 || 5} m from the house${blocked ? ", with trees between" : ""}. A garden you can see from the house gets the most care. Could it come closer?`,
      });
    } else {
      add2(14, { id: "garden-near", tone: "good", itemId: garden.id, text: "The garden is close to the house and in plain view, so it will have your eye every day." });
    }
    // shade from a tall tree on the sunny side
    const s = sunVec(land);
    const perp = { x: -s.y, y: s.x };
    const gw = garden.area?.w ?? 6;
    const gh = garden.area?.h ?? 6;
    const hs = Math.abs(s.x) * gw / 2 + Math.abs(s.y) * gh / 2;
    const hl = Math.abs(perp.x) * gw / 2 + Math.abs(perp.y) * gh / 2;
    let shaded = 0;
    for (const it of items) {
      if (shaded >= 2) break;
      if (ROLE_KIND[it.role] !== "plant" || !it.at) continue;
      const h = heightOf(it);
      if (h < 6) continue;
      const crown = matureCrown(it);
      const hit = samplePoints(it).some((pt) => {
        const v = sub(pt, garden.at as Point);
        const a = dot(v, s);
        return a > hs && a - hs < h && Math.abs(dot(v, perp)) < hl + 0.25 * crown;
      });
      if (hit) {
        shaded++;
        add2(5, {
          id: `shade:${it.id}`,
          tone: "care",
          itemId: it.id,
          text: `${named(it)} will grow tall on the sunny side of the garden, and its shade may reach the beds in time. You could plant it farther off, or choose a lower tree.`,
        });
      }
    }
  }

  // crowns that will crowd each other
  const singles = items.filter((i) => ROLE_KIND[i.role] === "plant" && i.at && !i.row && !i.area && i.qty === 1 && (["family-tree", "great-tree", "orchard", "child-tree"].includes(i.role) || (i.role === "layer-plant" && (layerOf(i) ?? 9) <= 2)));
  let crowded = 0;
  for (let a = 0; a < singles.length && crowded < 2; a++) {
    for (let b = a + 1; b < singles.length && crowded < 2; b++) {
      const A = singles[a];
      const B = singles[b];
      const ra = matureCrown(A) / 2;
      const rb = matureCrown(B) / 2;
      if (dist(A.at as Point, B.at as Point) < Math.max(ra, rb)) {
        crowded++;
        add2(6, {
          id: `overlap:${A.id}`,
          tone: "care",
          itemId: A.id,
          text: `${named(A)} and ${B.label} stand so close that their crowns will crowd each other at full size. A few meters apart would give both room.`,
        });
      }
    }
  }

  // things left out
  if (!byRole("family-tree").length) add2(8, { id: "family", tone: "ask", text: "Which tree will stand at the heart, as your family tree?" });
  if (!byRole("mound").length) add2(9, { id: "mound", tone: "ask", text: "Where will you stand to speak? In the books it is a small mound in the middle of the land, with flowers on it." });
  if (land.windFrom) {
    const wv = compassVector(land.windFrom, land.upIs);
    // how far the land reaches from its center toward the wind
    const wLine = lineOf(land);
    const windEdge = wLine ? Math.max(...wLine.map((c) => dot(sub(c, landCenter(land)), wv))) : Math.abs(wv.x) * land.widthM / 2 + Math.abs(wv.y) * land.depthM / 2;
    const shielded = items.some((i) => {
      if (!i.at || ROLE_KIND[i.role] !== "plant" || !(["fence-tree", "great-tree", "family-tree"].includes(i.role) || (i.role === "layer-plant" && (layerOf(i) ?? 9) <= 2)) || heightOf(i) < 6) return false;
      const pts = samplePoints(i, 6);
      return pts.some((pt) => {
        const v = sub(pt, landCenter(land));
        // on the windward half, and within 15 m of the edge it blows from
        const edge = windEdge;
        return dot(v, wv) > edge - 15 && dot(v, wv) > 0;
      });
    });
    if (!shielded) {
      add2(10, { id: "wind", tone: "ask", text: `The wind comes from the ${WORD[land.windFrom]}. Is there a windbreak on that side? A row of tall evergreens, or a thick fence of mixed trees, can slow it.` });
    }
  }
  if (!byRole("hives").length) add2(11, { id: "bees", tone: "ask", text: "Where will the bees live? Two or three log hives among the trees are in the books' design." });
  if (!byRole("child-tree").length && plan.couple.children !== false) {
    add2(12, { id: "child", tone: "ask", text: "Which tree will each child call their own? In the books it is planted when a child is first hoped for." });
  }

  // anything standing outside the property line they drew
  if (land.boundary && land.boundary.length >= 3) {
    let outside = 0;
    for (const it of items) {
      if (outside >= 2) break;
      const pts = it.path?.length ? it.path : [it.at, it.row].filter((p): p is Point => !!p);
      if (!pts.some((p) => !onTheLand(land, p) && distToLoop(p, land.boundary as Point[]) > 0.5)) continue;
      outside++;
      add2(3.2, {
        id: `outside:${it.id}`,
        tone: "care",
        itemId: it.id,
        text: `${named(it)} ${stands(it)} outside the property line you drew. Is that on purpose, or could it move inside?`,
      });
    }
  }

  // a toilet or septic piece close to water that is drawn from or that runs off
  for (const bw of byRole("blackwater")) {
    if (!bw.at) continue;
    let near: { d: number; word: string } | null = null;
    for (const o of items) {
      if (!o.at || (o.role !== "well" && o.role !== "pond" && o.role !== "creek")) continue;
      const d = o.role === "creek" ? distToPath(bw.at, o.path?.length ? o.path : [o.at]) : Math.max(0, dist(bw.at, o.at) - (o.area ? Math.min(o.area.w, o.area.h) / 2 : 0));
      if (d < 30 && (!near || d < near.d)) near = { d, word: o.role === "well" ? "the well" : o.role === "pond" ? "the pond" : "the creek" };
    }
    if (near) {
      add2(1.5, {
        id: `blackwater:${bw.id}`,
        tone: "care",
        itemId: bw.id,
        text: `${named(bw)} is about ${Math.max(1, roundM(near.d))} m from ${near.word}. Many places ask for 30 meters or more between a toilet or septic piece and water, so this is something to consider. Please check with a local builder or your council about what applies where you live.`,
      });
    }
  }

  // trees with no water anywhere on the plan
  const hasTrees = items.some((i) => ROLE_KIND[i.role] === "plant" && (layerOf(i) ?? 9) <= 2);
  if (hasTrees && !items.some((i) => i.role === "pond" || i.role === "well" || i.role === "tank" || i.role === "creek" || i.role === "swale")) {
    add2(7.5, { id: "water-none", tone: "ask", text: "Young trees need water in their first dry summers. Where will it come from: a well, a tank, a creek, a swale or a pond?" });
  }

  // food that is all best eaten fresh, in a land with a cold winter
  if (land.climate === "cold" || land.climate === "temperate") {
    const food = items.filter((i) => (ROLE_KIND[i.role] === "plant" && (plantById(i.plantId)?.harvest.length ?? 0) > 0) || (i.role === "garden" && !!i.mix?.some((id) => (plantById(id)?.harvest.length ?? 0) > 0)));
    const keeps = (i: Item) => (i.role === "garden" ? !!i.mix?.some((id) => plantById(id)?.keeps) : !!plantById(i.plantId)?.keeps);
    if (food.length && !food.some(keeps)) {
      add2(11.5, {
        id: "keeps",
        tone: "ask",
        text: "Everything planned for the table is best eaten fresh. What will carry you through the winter? Walnuts, apples, squash, garlic and dried beans all keep without a freezer.",
      });
    }
  }

  // food that grows like a forest: a gentle invitation when the only food is a garden in rows
  const rowGardens = byRole("garden").filter((g) => gardenStyle(g) === "rows");
  const otherFood = items.some(
    (i) =>
      (ROLE_KIND[i.role] === "plant" && ((plantById(i.plantId)?.harvest.length ?? 0) > 0 || i.role === "orchard" || i.role === "berry")) ||
      (i.role === "garden" && gardenStyle(i) !== "rows" && !!i.mix?.length),
  );
  if (rowGardens.length && !otherFood) {
    add2(9.5, {
      id: "rows-only",
      tone: "ask",
      itemId: rowGardens[0].id,
      text: "The food here grows in rows for now. If you like, a few fruit trees and a mixed patch beside them would let it grow more like a forest, with something to pick in more seasons. Rows are a fine choice too.",
    });
  }

  // young trees with bare ground between them: how long the sun lasts there, and what to grow meanwhile
  const youngTrees = items.filter((i) => !!i.at && (i.role === "orchard" || i.role === "child-tree" || (i.role === "layer-plant" && layerOf(i) === 2)));
  if (youngTrees.length && !items.some((i) => i.role === "garden" && gardenStyle(i) === "young-forest")) {
    const treePts = youngTrees.flatMap((t) => samplePoints(t, 30));
    const sun = treePts.length >= 3 ? sunWindow(youngTrees, land) : null;
    if (sun && !sun.none && sun.spacingM >= 2.5 && sun.spacingM <= 15 && sun.toYears < 60) {
      const understory = items.filter((i) => !!i.at && ((ROLE_KIND[i.role] === "plant" && (layerOf(i) ?? 9) >= 3 && (layerOf(i) ?? 9) <= 7) || i.role === "garden"));
      const near = understory.filter((u) => treePts.some((t) => dist(t, u.at as Point) <= 5));
      if (near.length < 3) {
        add2(8.5, {
          id: "sun-window",
          tone: "ask",
          itemId: youngTrees[0].id,
          text: `The young trees stand about ${roundM(sun.spacingM)} m apart, so the ground between them stays mostly sunny for ${sun.text}. Meanwhile you could grow squash, beans and greens there, and let the mix shift to shade lovers as the crowns close.`,
        });
      }
    }
  }

  // a grown tree that would shade a house or the garden in winter: one gentle note, for the first that does
  for (const it of items) {
    if (!it.at || ROLE_KIND[it.role] !== "plant") continue;
    const hit = winterShadeOf(plan, it)[0];
    if (!hit) continue;
    add2(10, { id: `shade:${it.id}`, tone: "ask", itemId: it.id, text: winterShadeSentence(it.label, hit) });
    break;
  }

  // a house with windows that open and nothing fragrant upwind of them
  const scent = scentPlan(plan).suggestions.find((s) => s.spots.length > 0 && s.existing.length === 0);
  if (scent) {
    add2(10.5, {
      id: `scent:${scent.itemId}`,
      tone: "ask",
      itemId: scent.itemId,
      text: `The breeze here comes from the ${SIDE_WORD[scent.windFrom]}, and nothing fragrant stands upwind of the windows of ${scent.label} yet. The Sun, wind and water panel has a few places to start.`,
    });
  }

  return notes
    .map((n, i) => ({ ...n, i }))
    .sort((a, b) => a.rank - b.rank || a.i - b.i)
    .slice(0, 8)
    .map((n) => n.note);
}

/* ------------------------------------------------------------------ */
/* the walk and the speech                                             */
/* ------------------------------------------------------------------ */

/** How far round the edge a point is, going clockwise from the top left corner (or, on a land with a line, from the line's first corner after clockwise ordering). */
function perimeterAt(p: Point, W: number, D: number, line?: Point[] | null): number {
  if (line) return nearestOnLoop(p, line).along;
  const d = [p.y, W - p.x, D - p.y, p.x];
  const k = d.indexOf(Math.min(...d));
  if (k === 0) return p.x;
  if (k === 1) return W + p.y;
  if (k === 2) return W + D + (W - p.x);
  return 2 * W + D + (D - p.y);
}

/** Water, waste, soil and shelter pieces and drawn lines are not stakes in the planting walk or lines in the speech. */
const OFF_THE_WALK = new Set<ItemRole>(["well", "tank", "greywater", "blackwater", "compost", "habitat", "building", "zone", "creek", "swale", "path"]);

/** Item ids for the speech: wedding day items with a place, clockwise along the fence from the gate, then spiraling in to the mound. */
export function walkOrder(plan: Plan): string[] {
  const { land } = plan;
  const { widthM: W, depthM: D } = land;
  const gate = land.gate;
  const raw = lineOf(land);
  // along a line of the land's own, the walk runs clockwise round that line
  const line = raw ? clockwise(raw) : null;
  const day = plan.items.filter((i) => i.when === "day" && i.at && !OFF_THE_WALK.has(i.role));
  const total = line ? loopLength(line) : 2 * (W + D);
  const gateP = perimeterAt(gate, W, D, line);
  const rows = day
    .filter((i) => i.row)
    .map((i) => ({ i, k: (((perimeterAt(i.at as Point, W, D, line) - gateP) % total) + total) % total }))
    .sort((a, b) => a.k - b.k);
  const rest = day.filter((i) => !i.row && i.role !== "family-tree" && i.role !== "mound");
  const center = landCenter(land);
  const bandW = Math.max(5, landSpan(land) / 8);
  const gateAngle = Math.atan2(gate.y - center.y, gate.x - center.x);
  const spiral = rest
    .map((i) => {
      const p = i.at as Point;
      const depth = line ? nearestOnLoop(p, line).d : Math.min(p.x, W - p.x, p.y, D - p.y);
      const a = Math.atan2(p.y - center.y, p.x - center.x);
      const rel = (((a - gateAngle) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
      return { i, band: Math.floor(depth / bandW), rel };
    })
    .sort((a, b) => a.band - b.band || a.rel - b.rel || (a.i.id < b.i.id ? -1 : 1));
  const family = day.filter((i) => i.role === "family-tree");
  const mounds = day.filter((i) => i.role === "mound");
  return [...rows.map((r) => r.i), ...spiral.map((s) => s.i), ...family, ...mounds].map((i) => i.id);
}

/** The order the speech uses: the couple's own order if they set one (kept valid), else the walk order. */
export function speechOrder(plan: Plan, day: Day): string[] {
  const walk = walkOrder(plan);
  const valid = new Set(walk);
  const seen = new Set<string>();
  const own = (day.order ?? []).filter((id) => valid.has(id) && !seen.has(id) && (seen.add(id), true));
  return [...own, ...walk.filter((id) => !seen.has(id))];
}

/** Stake numbers by item id: the frozen ones from the eve if set (new items get the next numbers), else 1..n in speech order. */
export function spotNumbers(plan: Plan, day: Day): Record<string, number> {
  const order = speechOrder(plan, day);
  const frozen = day.spots ?? {};
  const out: Record<string, number> = {};
  let next = Math.max(0, ...Object.values(frozen)) + 1;
  for (const id of order) {
    if (frozen[id] !== undefined) out[id] = frozen[id];
  }
  if (!Object.keys(frozen).length) next = 1;
  for (const id of order) {
    if (out[id] === undefined) out[id] = next++;
  }
  return out;
}

const live = (c: ClaimLike) => !c.releasedAt && !c.pending;

/** The roles that are water or ground: they are "here will be", not "here will stand". */
const LIES = new Set<string>(["pond", "creek", "swale", "path", "garden", "zone", "greywater", "blackwater"]);

/**
 * One line of the speech. A plant is named the way it always was ("Here will
 * grow the pear."). A place is not a plant: "Here will stand the house." and
 * "Here will be the pond.", so a house is never named like a tree.
 */
export function speechText(item: Pick<Item, "role" | "label">): string {
  if (ROLE_KIND[item.role] === "plant") return `Here will grow ${item.label}.`;
  return `Here will ${LIES.has(item.role) ? "be" : "stand"} ${item.label}.`;
}

export function speechLines(plan: Plan, day: Day, claims: ClaimLike[]): SpeechLine[] {
  const spots = spotNumbers(plan, day);
  const byId = new Map(plan.items.map((i) => [i.id, i]));
  return speechOrder(plan, day).flatMap((id) => {
    const item = byId.get(id);
    if (!item) return [];
    const mine = claims
      .map((c, k) => ({ c, k }))
      .filter(({ c }) => c.itemId === id && live(c))
      .sort((a, b) => (a.c.createdAt < b.c.createdAt ? -1 : a.c.createdAt > b.c.createdAt ? 1 : a.k - b.k))
      .map(({ c }) => c);
    return [
      {
        itemId: id,
        spot: spots[id],
        text: speechText(item),
        // lane TRUST: one person who brings two stretches is named once
        bringers: onePerPerson(mine).map((p) => p.name).filter((n): n is string => !!n),
        claimIds: mine.map((c) => c.id),
      },
    ];
  });
}

/** How long the speech takes to read aloud, in whole minutes. */
export function speechMinutes(lines: SpeechLine[]): number {
  const seconds = lines.length * 12 + lines.reduce((n, l) => n + l.bringers.length * 10, 0);
  return Math.max(1, Math.ceil(seconds / 60));
}

/** How many of an item nobody is bringing yet. */
export function leftToClaim(item: Item, claims: ClaimLike[]): number {
  const taken = claims.filter((c) => c.itemId === item.id && !c.releasedAt).reduce((n, c) => n + c.qty, 0);
  return Math.max(0, item.qty - taken);
}

export function rowShares(item: Item, claims: ClaimLike[]): RowShare[] {
  const mine = claims
    .map((c, k) => ({ c, k }))
    .filter(({ c }) => c.itemId === item.id && live(c))
    .sort((a, b) => (a.c.createdAt < b.c.createdAt ? -1 : a.c.createdAt > b.c.createdAt ? 1 : a.k - b.k))
    .map(({ c }) => c);
  const out: RowShare[] = [];
  let pos = 0;
  for (const c of mine) {
    const from = pos + 1;
    if (from > item.qty) break;
    const to = Math.min(item.qty, pos + Math.max(1, c.qty));
    out.push({ claimId: c.id, from, to });
    pos = to;
  }
  return out;
}

const LANDMARK_NAME: Partial<Record<ItemRole, string>> = {
  pond: "the pond",
  house: "the house",
  garden: "the garden",
  mound: "the mound",
  gazebo: "the gazebo",
  bath: "the bath house",
  hives: "the hives",
  hens: "the hen shelter",
  goats: "the goat pen",
  "sleep-shelter": "the sleeping place",
  "family-tree": "the family tree",
};

/** Round to the nearest 5 m, or the nearest meter when it is under 10. */
const roundM = (n: number) => (n < 10 ? Math.round(n) : Math.round(n / 5) * 5);

/** Plain walking directions for a guest card: "From the gate, walk about 40 m north and 20 m east. It is beside the pond." */
export function walkTo(item: Item, plan: Plan): string {
  const { land } = plan;
  if (!item.at) return "It has no spot on the land, so bring it to the gate.";
  const d = sub(item.at, land.gate);
  const north = dot(d, northVec(land));
  const east = dot(d, eastVec(land));
  const parts: string[] = [];
  const n = roundM(Math.abs(north));
  const e = roundM(Math.abs(east));
  if (n >= 2) parts.push(`${n} m ${north >= 0 ? "north" : "south"}`);
  if (e >= 2) parts.push(`${e} m ${east >= 0 ? "east" : "west"}`);
  let text = parts.length ? `From the gate, walk about ${parts.join(" and ")}.` : "It is right by the gate.";
  let best: { d: number; name: string } | null = null;
  for (const o of plan.items) {
    const name = LANDMARK_NAME[o.role];
    if (!name || o.id === item.id || !o.at) continue;
    const dd = dist(o.at, item.at);
    if (dd <= 15 && (!best || dd < best.d)) best = { d: dd, name };
  }
  if (best) text += ` It is ${best.d <= 5 ? "beside" : "near"} ${best.name}.`;
  if (item.row) {
    const dir = compassOf(sub(item.row, item.at), land.upIs);
    text += ` The row runs ${WORD[dir]} from there.`;
  }
  return text;
}

/* ------------------------------------------------------------------ */
/* planting window                                                     */
/* ------------------------------------------------------------------ */

/** Is this a good date to plant, for this climate and hemisphere? `date` is YYYY-MM-DD. */
export function plantingWindow(land: Land, date: string): { level: "fine" | "soft" | "strong"; reason: string } {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const month = m ? Math.min(12, Math.max(1, Number(m[2]))) : 1;
  const dayOfMonth = m ? Math.min(31, Math.max(1, Number(m[3]))) : 1;
  const south = land.hemisphere === "S";
  // measure the season as it would fall in the north: month 3.0 is the first of March
  const shifted = south ? ((month - 1 + 6) % 12) + 1 : month;
  const t = shifted + (dayOfMonth - 1) / 31;
  const within = (a: number, b: number) => (a <= b ? t >= a && t < b : t >= a || t < b);
  const r = (level: "fine" | "soft" | "strong", reason: string) => ({ level, reason });

  switch (land.climate) {
    case "cold":
    case "temperate":
      if (within(10.5, 12)) return r("fine", "The trees are going to sleep and the ground is still workable, so roots can settle before winter.");
      if (within(3, 4.5)) return r("fine", "The ground is waking up and can be dug, so roots can settle before the heat of summer.");
      if (within(6.5, 9.5)) return r("strong", "It is the heat of summer, and young trees dry out and struggle in it.");
      if (within(4.5, 6.5)) return r("soft", "The trees are in leaf and the days are warming, so every plant will need steady watering.");
      if (within(9.5, 10.5)) return r("soft", "The ground is often still dry and warm, so the plants will need water until the rains come.");
      return r("soft", "The ground may be frozen or soaked, which makes digging hard and hurts young roots.");
    case "mediterranean":
      if (within(10.5, 12) || within(12, 3.5)) return r("fine", "The cool, wet months let roots settle before the dry summer.");
      if (within(6, 9.5)) return r("strong", "The summer is hot and dry, and young plants will struggle without daily water.");
      return r("soft", "The wet season is ending or has not begun, so the plants will need watering by hand.");
    case "arid":
      if (within(10.5, 12) || within(12, 3)) return r("fine", "The cool season is the gentlest time for roots in dry country.");
      if (within(6, 9.5)) return r("strong", "The summer heat is too hard on young plants in dry country.");
      return r("soft", "The days are warming or cooling, so water deeply and often until the plants settle.");
    case "subtropical":
      if (within(6.5, 9.5)) return r("soft", "These are the hottest months, and young plants will need extra water and shade.");
      return r("fine", "Most of the year suits planting here, since the ground rarely freezes.");
    case "tropical": {
      const wet = south ? within(5, 11) : within(5, 11); // shifted months: the wet season of the land's own hemisphere
      if (wet) return r("fine", "The rains are the best time to plant, and this is the season they usually fall.");
      return r("soft", "Planting at the start of the rains is best, so check when your wet season begins, or plan to water often.");
    }
  }
}

/* ------------------------------------------------------------------ */
/* the eve                                                             */
/* ------------------------------------------------------------------ */

/** The eve checklist for this plan. Keys are stable and match Day.eve. */
export function eveList(plan: Plan): { key: string; text: string }[] {
  const out: { key: string; text: string }[] = [
    { key: "stakes", text: "Stake every spot with its number." },
    { key: "holes", text: "Open the holes, each one wide enough for the roots." },
  ];
  if (plan.items.some((i) => i.row)) out.push({ key: "trench", text: "Cut the fence trench along the edge." });
  out.push({ key: "water", text: "Set out water, buckets and mulch where the planting will be." });
  out.push({ key: "branches", text: "Mark the edge of the land with dry branches." });
  if (plan.items.some((i) => i.role === "mound")) out.push({ key: "mound", text: "Shape the mound." });
  const bare = plan.items.some((i) => ROLE_KIND[i.role] === "plant" && i.when === "day" && (i.size ? i.size === "bare-root" : !!plantById(i.plantId)?.bareRoot));
  if (bare) out.push({ key: "soak", text: "Soak the bare root trees in water overnight." });
  // the crown is a garland woven by the one who sets it (rite.ts); a planting day has none
  if (plan.kind !== "land") out.push({ key: "garland", text: plan.settings.crowning === "each" ? "Weave the two garlands for the crowns, from sweet-smelling grasses." : "Weave the garland for the crown from sweet-smelling grasses." });
  out.push({ key: "print", text: `Print the pack: the map, a card for each person bringing something, the ${plan.kind === "land" ? "naming" : "rite"} and the stake labels.` });
  return out;
}
