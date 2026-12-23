/*
 * A shape of its own: a closed line a person drew by hand around a pond, a
 * named area, a garden, a patch of plants or a healing whole. It is kept on
 * the item as `outline`, a ring of points given as offsets in meters from the
 * item's `at`, closed (the last point joins the first). While a thing has one,
 * `at` is the middle of the ring's bounding box and `area` is that box, so
 * everything that knows only `at` and `area` (sizes, counts, the nearest
 * landmark, the speech) still sees the right place and size. A thing with no
 * outline is drawn exactly as before.
 *
 * Here are the rules a ring keeps, the way a drawn line becomes one, and the
 * small sums the map and the list need. Pure: no browser, no store.
 */

import type { ItemRole, Point } from "./types";
import { ROLE_KIND } from "./types";
import { inPoly, polyArea } from "./geometry";

export const OUTLINE = {
  /** the fewest points a ring may have */
  min: 3,
  /** the most: enough for any hand drawn shape once it is simplified */
  max: 64,
  /** a shape smaller than this across, either way, is too small to draw by hand: a tap places one instead */
  smallestM: 1.5,
  /** how far a simplified ring may stray from what the hand drew */
  simplifyM: 0.5,
  /** points of a drawn line closer than this to the one before are dropped */
  stepM: 0.25,
} as const;

/** The places that may have a shape of their own. Plants may too, when they are a patch (see `outlineAllowed`). */
export const OUTLINE_PLACES: string[] = ["pond", "greywater", "zone", "garden", "healing"];

/** Single trees, which are never a patch. */
const SINGLE_PLANTS = new Set(["family-tree", "child-tree", "companion"]);

/** Whether a thing of this role may carry a shape of its own: the places above, and a patch of plants (never a row). */
export function outlineAllowed(item: { role: ItemRole | string; row?: Point }): boolean {
  if (OUTLINE_PLACES.includes(item.role)) return true;
  const kind = (ROLE_KIND as Record<string, string>)[item.role];
  return kind === "plant" && !SINGLE_PLANTS.has(item.role) && !item.row;
}

const r2 = (v: number) => Math.round(v * 100) / 100;
const d2 = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** The distance from p to the segment a b. */
function toSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len)) : 0;
  return Math.hypot(a.x + t * dx - p.x, a.y + t * dy - p.y);
}

/** Douglas Peucker on an open run of points. */
function simplifyRun(pts: Point[], tol: number): Point[] {
  if (pts.length <= 2) return pts.slice();
  let far = -1;
  let at = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = toSegment(pts[i], pts[0], pts[pts.length - 1]);
    if (d > far) {
      far = d;
      at = i;
    }
  }
  if (far <= tol) return [pts[0], pts[pts.length - 1]];
  const left = simplifyRun(pts.slice(0, at + 1), tol);
  const right = simplifyRun(pts.slice(at), tol);
  return [...left.slice(0, -1), ...right];
}

/** A closed ring simplified so no point strays more than `tol` from it: split at the point farthest from the first, each half simplified. */
export function simplifyRing(ring: Point[], tol: number): Point[] {
  if (ring.length <= OUTLINE.min) return ring.slice();
  let far = 0;
  for (let i = 1; i < ring.length; i++) if (d2(ring[i], ring[0]) > d2(ring[far], ring[0])) far = i;
  if (far === 0) return ring.slice(0, 1);
  const a = simplifyRun(ring.slice(0, far + 1), tol);
  const b = simplifyRun([...ring.slice(far), ring[0]], tol);
  return [...a.slice(0, -1), ...b.slice(0, -1)];
}

/**
 * What a hand drew (points in land meters, in the order drawn) as a ring the
 * app keeps: points too close together dropped, a last point that came back
 * to the first dropped, then simplified until it has at most `OUTLINE.max`.
 */
export function cleanDrawn(raw: Point[]): Point[] {
  const pts: Point[] = [];
  for (const p of raw) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    if (!pts.length || d2(pts[pts.length - 1], p) >= OUTLINE.stepM) pts.push({ x: p.x, y: p.y });
  }
  while (pts.length > OUTLINE.min && d2(pts[pts.length - 1], pts[0]) < OUTLINE.simplifyM) pts.pop();
  let tol: number = OUTLINE.simplifyM;
  let ring = simplifyRing(pts, tol);
  while (ring.length > OUTLINE.max) {
    tol *= 1.5;
    ring = simplifyRing(pts, tol);
  }
  return ring;
}

/**
 * What a hand drew along a line that stays open (a swale along the contour), as the points a line keeps: points too
 * close together dropped, then simplified until it has at most `most` points. Fewer than two points, or a line under
 * the smallest size, comes back empty.
 */
export function cleanOpen(raw: Point[], most = 60): Point[] {
  const pts = openRun(raw);
  if (!pts.length) return [];
  let tol: number = OUTLINE.simplifyM;
  let line = simplifyRun(pts, tol);
  while (line.length > most) {
    tol *= 1.5;
    line = simplifyRun(pts, tol);
  }
  return line;
}

/**
 * Points tapped one by one for a line that stays open (a swale tapped point by point), as the points the line keeps.
 * Each was put there on purpose, so none is simplified away, however nearly straight they lie (a hand's wobble is what
 * `cleanOpen` smooths); only a tap on the point just tapped is dropped, and at most `most` are kept, the first ones.
 * Fewer than two points, or a line under the smallest size, comes back empty, as a drawn one does.
 */
export function cleanTapped(raw: Point[], most = 60): Point[] {
  return openRun(raw).slice(0, most);
}

/** The points of an open line that may be kept: points too close to the one before dropped; empty if under two points or the smallest size. */
function openRun(raw: Point[]): Point[] {
  const pts: Point[] = [];
  for (const p of raw) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    if (!pts.length || d2(pts[pts.length - 1], p) >= OUTLINE.stepM) pts.push({ x: p.x, y: p.y });
  }
  if (pts.length < 2) return [];
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += d2(pts[i - 1], pts[i]);
  return len < OUTLINE.smallestM ? [] : pts;
}

/** Whether the segments a b and c d cross (touching at an end does not count). */
function crosses(a: Point, b: Point, c: Point, d: Point): boolean {
  const side = (p: Point, q: Point, r: Point) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const s1 = side(a, b, c);
  const s2 = side(a, b, d);
  const s3 = side(c, d, a);
  const s4 = side(c, d, b);
  return s1 * s2 < 0 && s3 * s4 < 0;
}

/** Why a ring cannot be kept, or null when it can: too few points, too small to see, or a line that crosses itself. */
export type RingTrouble = "few" | "small" | "crosses";

export function ringTrouble(ring: Point[]): RingTrouble | null {
  if (ring.length < OUTLINE.min) return "few";
  const xs = ring.map((p) => p.x);
  const ys = ring.map((p) => p.y);
  if (Math.max(...xs) - Math.min(...xs) < OUTLINE.smallestM || Math.max(...ys) - Math.min(...ys) < OUTLINE.smallestM) return "small";
  // a crossing first: a figure of eight's two halves cancel in the area sum, and it would be called small
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue; // the two sides that meet at the first point
      if (crosses(ring[i], ring[(i + 1) % n], ring[j], ring[(j + 1) % n])) return "crosses";
    }
  }
  if (polyArea(ring) < (OUTLINE.smallestM * OUTLINE.smallestM) / 2) return "small";
  return null;
}

/** The words for a ring that cannot be kept. */
export const RING_WORDS: Record<RingTrouble, string> = {
  few: "That shape needs at least three points. Draw it again, all the way round.",
  small: "That shape is too small to keep. Draw it larger, round the whole of it.",
  crosses: "That line crosses itself. Draw it again as one loop.",
};

/** A ring in land meters as what an item keeps: `at` the middle of its box, `area` the box, `outline` the offsets from `at`. */
export function toOutline(ring: Point[]): { at: Point; area: { w: number; h: number }; outline: Point[] } {
  const xs = ring.map((p) => p.x);
  const ys = ring.map((p) => p.y);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const y0 = Math.min(...ys);
  const y1 = Math.max(...ys);
  const at = { x: r2((x0 + x1) / 2), y: r2((y0 + y1) / 2) };
  return { at, area: { w: r2(x1 - x0), h: r2(y1 - y0) }, outline: ring.map((p) => ({ x: r2(p.x - at.x), y: r2(p.y - at.y) })) };
}

/** The ring of a thing in land meters, or null when it has no shape of its own. */
export function ringOf(item: { at?: Point; outline?: Point[] }): Point[] | null {
  if (!item.at || !item.outline || item.outline.length < OUTLINE.min) return null;
  const { at } = item;
  return item.outline.map((p) => ({ x: at.x + p.x, y: at.y + p.y }));
}

/**
 * The same thing kept in step: given its `at` and its `outline` (offsets), the
 * outline recentred on the middle of its box, `at` moved there and `area` the
 * box. What the reducer stores whenever an outline is set, so the three never
 * disagree. Null when there is no outline.
 */
export function inStep(item: { at?: Point; outline?: Point[] }): { at: Point; area: { w: number; h: number }; outline: Point[] } | null {
  const ring = ringOf(item);
  return ring ? toOutline(ring) : null;
}

/** The ground a shape truly covers, in square meters (not its box). */
export function ringArea(item: { at?: Point; outline?: Point[] }): number | null {
  const ring = ringOf(item);
  return ring ? polyArea(ring) : null;
}

/**
 * The spot of a thing to walk to, to number or to name things by: its `at`, unless it has a shape of its own whose
 * middle of the box lies outside it (a crescent pond's middle is dry land). Then the point inside the shape that is
 * furthest from its edge, found on a small grid. Undefined for a thing with no spot.
 */
export function insidePoint(item: { at?: Point; outline?: Point[] }): Point | undefined {
  const ring = ringOf(item);
  if (!ring || !item.at) return item.at;
  if (inPoly(item.at, ring)) return item.at;
  const xs = ring.map((p) => p.x);
  const ys = ring.map((p) => p.y);
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  const w = Math.max(...xs) - x0;
  const h = Math.max(...ys) - y0;
  let best: { p: Point; d: number } | null = null;
  for (let i = 1; i < 16; i++) {
    for (let j = 1; j < 16; j++) {
      const p = { x: x0 + (w * i) / 16, y: y0 + (h * j) / 16 };
      if (!inPoly(p, ring)) continue;
      let d = Infinity;
      for (let k = 0; k < ring.length; k++) d = Math.min(d, toSegment(p, ring[k], ring[(k + 1) % ring.length]));
      if (!best || d > best.d) best = { p, d };
    }
  }
  return best ? { x: r2(best.p.x), y: r2(best.p.y) } : item.at;
}

/** A shape scaled about its middle by k (for an area whose size is set by a number). */
export function scaledOutline(outline: Point[], kx: number, ky: number): Point[] {
  return outline.map((p) => ({ x: r2(p.x * kx), y: r2(p.y * ky) }));
}
