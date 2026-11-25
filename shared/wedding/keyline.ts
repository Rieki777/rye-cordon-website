/*
 * Keyline, kept honest and simple. P. A. Yeomans, an Australian, taught that a
 * piece of land should be read in a certain order, from what cannot be changed
 * to what changes easily: his "scale of permanence". He also taught the keyline
 * pattern, working with the lines of the land, where the slope eases, to keep
 * rain on the land instead of letting it run off.
 *
 * This file holds that scale as data and a guide that, from the direction the
 * land falls, suggests a first swale on contour, where a pond would hold the
 * most water, and an honest explanation of the keypoint. The data under it is
 * coarse (about 90 meters a cell), so the guide never claims to have found a
 * true contour or a true keypoint: that takes a walk in the rain or a level.
 * Dams, earthworks and anything structural are "something to consider", and a
 * local builder or your council knows what is allowed and safe on your ground.
 *
 * Pure functions: nothing here touches the network, the clock or the disk.
 */

import { inPoly } from "./geometry";
import { compassVector } from "./land";
import { COMPASS, type Compass, type Land, type Point } from "./types";

/* ---------------- the scale of permanence ---------------- */

export interface ScaleStep {
  id: "climate" | "land-shape" | "water" | "ways" | "trees" | "buildings" | "fences" | "soil";
  name: string;
  /** one plain line on why it comes in this place */
  why: string;
}

/** Yeomans' scale of permanence, the order to read and shape a piece of land */
export const SCALE_OF_PERMANENCE: ScaleStep[] = [
  { id: "climate", name: "Climate", why: "It comes first because nobody can change it, and everything else has to live with it." },
  { id: "land-shape", name: "The shape of the land", why: "Hills and valleys change only over ages, and they decide where the water goes." },
  { id: "water", name: "Water", why: "Water follows the land's shape, and a pond or a swale put in the right place can be there for generations." },
  { id: "ways", name: "Ways in", why: "Roads and paths are hard to move once they are made, and they work best when they follow the water and the land." },
  { id: "trees", name: "Trees", why: "A tree takes years to grow and decades to move, so it is planted with the water and the ways already known." },
  { id: "buildings", name: "Buildings", why: "A house stays where it is built, so it comes after the climate, the water and the trees it will live among." },
  { id: "fences", name: "Fences and divisions", why: "Fences are cheap to move, so they follow what the land and the buildings have already settled." },
  { id: "soil", name: "Soil", why: "Soil is the easiest to change and the slowest to build, so it is looked after last and all the time." },
];

/* ---------------- the guide ---------------- */

export const KEYLINE_CAUTION =
  "A swale or a pond is something to consider, not a plan to follow from a phone. The lines here come from coarse open data and a flat guess at the slope, so a real contour will bend where mine does not. Walk your land in the rain, or use a simple level, and ask a local builder or your council what is allowed and safe on your ground.";

export const KEYPOINT_WORDS =
  "The keypoint is the place in a valley where the steep upper slope eases into a gentler one, often where the valley's floor starts to flatten and a pond could sit. Yeomans worked outward from it: the keyline runs along the contour through that point. Finding the true keypoint takes a walk in the rain, to watch where the water slows, or a level to read the ground. A phone and coarse data cannot replace that.";

export interface KeylineGuide {
  /** true when the land's fall is known and steep enough to suggest lines */
  ok: boolean;
  /** why there are no lines, when there are none */
  invite?: string;
  /** the compass direction the ground falls toward, and the percent when it is known */
  falls?: Compass;
  pct?: number;
  /** the unit vector on the map that points downhill, and the one a contour runs along */
  down?: Point;
  along?: Point;
  /** "northeast to southwest" */
  contourWords?: string;
  /** one plain sentence on how to read the lie of the land */
  lieSentence?: string;
  /** a suggested first swale: `path` goes straight into an item with role "swale" */
  swale?: { path: Point[]; lengthM: number; sentence: string };
  /** where a pond would hold the most water: `at` and `area` go straight into an item with role "pond" */
  pond?: { at: Point; area: { w: number; h: number }; sentence: string };
  keypoint: string;
  caution: string;
  scale: ScaleStep[];
}

const WORDS: Record<Compass, string> = { N: "north", NE: "northeast", E: "east", SE: "southeast", S: "south", SW: "southwest", W: "west", NW: "northwest" };
const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y;
const r1 = (n: number) => Math.round(n * 10) / 10;
const rect = (c: Point, w: number, h: number): Point[] => [
  { x: c.x - w / 2, y: c.y - h / 2 },
  { x: c.x + w / 2, y: c.y - h / 2 },
  { x: c.x + w / 2, y: c.y + h / 2 },
  { x: c.x - w / 2, y: c.y + h / 2 },
];

/** the land's corners: its drawn line, or the whole rectangle */
const corners = (land: Pick<Land, "widthM" | "depthM" | "boundary">): Point[] =>
  land.boundary && land.boundary.length >= 3
    ? land.boundary
    : [{ x: 0, y: 0 }, { x: land.widthM, y: 0 }, { x: land.widthM, y: land.depthM }, { x: 0, y: land.depthM }];

/**
 * The chords of the land along one contour: the line {p : p . down = t} cut by
 * the property line, as pairs of points ordered along `along`. The longest
 * chord is first.
 */
function chordsAt(poly: Point[], down: Point, along: Point, t: number): [Point, Point][] {
  const hits: number[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const ta = dot(a, down) - t;
    const tb = dot(b, down) - t;
    if (ta === tb || ta > 0 === tb > 0) continue;
    const k = ta / (ta - tb);
    hits.push(dot({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }, along));
  }
  hits.sort((x, y) => x - y);
  const chords: [Point, Point][] = [];
  for (let i = 0; i + 1 < hits.length; i += 2) {
    const at = (s: number): Point => ({ x: down.x * t + along.x * s, y: down.y * t + along.y * s });
    chords.push([at(hits[i]), at(hits[i + 1])]);
  }
  return chords.sort((a, b) => Math.hypot(b[1].x - b[0].x, b[1].y - b[0].y) - Math.hypot(a[1].x - a[0].x, a[1].y - a[0].y));
}

/** how steep the land is, from the land's own fields or the place facts */
function lieOf(land: Land): { falls?: Compass; pct?: number } {
  const falls = land.slopeFaces ?? land.facts?.slopeFaces;
  const pct = land.facts?.slopePct;
  return { ...(falls ? { falls } : {}), ...(pct !== undefined ? { pct } : {}) };
}

/**
 * From the way the land falls, what a keyline reading suggests: the direction
 * a contour runs (across the fall), a first swale as a gentle curve on contour
 * a third of the way down the land, where a pond would hold the most water
 * (low on the land, leaning toward where water runs), and an honest account of
 * the keypoint. Every point is inside the property line. With no known fall,
 * or ground that is close to flat, there are no lines, only the invitation.
 */
export function keylineGuide(land: Land): KeylineGuide {
  const { falls, pct } = lieOf(land);
  const common = { keypoint: KEYPOINT_WORDS, caution: KEYLINE_CAUTION, scale: SCALE_OF_PERMANENCE };
  if (!falls) {
    const flat = pct !== undefined && pct < 2;
    return {
      ok: false,
      ...(pct !== undefined ? { pct } : {}),
      invite: flat
        ? "Read at your spot, the ground looks close to flat, so there is no real contour to follow. If your own land slopes, set which way it falls and I'll suggest a first swale."
        : "I need to know which way your land falls. Look your place up with the box ticked to read the slope at your spot, or set which way it falls yourself after a walk in the rain, and I'll suggest a first swale on contour.",
      ...common,
    };
  }
  const down = compassVector(falls, land.upIs);
  const along = { x: -down.y, y: down.x };
  const poly = corners(land);
  const ts = poly.map((p) => dot(p, down));
  const t0 = Math.min(...ts);
  const t1 = Math.max(...ts);
  const i = COMPASS.indexOf(falls);
  const [c1, c2] = [(i + 2) % 8, (i + 6) % 8].sort((a, b) => a - b);
  const contourWords = `${WORDS[COMPASS[c1]]} to ${WORDS[COMPASS[c2]]}`;
  const lieSentence = `The ground falls to the ${WORDS[falls]}${pct !== undefined ? `, about ${pct} in 100` : ""}, so a line on contour runs ${contourWords}, across the fall.`;
  const out: KeylineGuide = { ok: false, falls, ...(pct !== undefined ? { pct } : {}), down, along, contourWords, lieSentence, ...common };

  // the swale: the longest chord a third of the way down
  const swaleT = t0 + (t1 - t0) / 3;
  const chord = chordsAt(poly, down, along, swaleT)[0];
  if (chord) {
    const [a, b] = chord;
    const full = Math.hypot(b.x - a.x, b.y - a.y);
    const inset = Math.max(3, full * 0.08);
    if (full > inset * 2 + 4) {
      const L = full - inset * 2;
      const u = { x: (b.x - a.x) / full, y: (b.y - a.y) / full };
      const start = { x: a.x + u.x * inset, y: a.y + u.y * inset };
      const build = (bow: number): Point[] =>
        [0, 1 / 6, 2 / 6, 3 / 6, 4 / 6, 5 / 6, 1].map((s) => {
          const lift = bow * Math.sin(Math.PI * s);
          return { x: r1(start.x + u.x * L * s + down.x * lift), y: r1(start.y + u.y * L * s + down.y * lift) };
        });
      // a slight bow, as a real contour has, kept only if every point stays on the land
      const bow = Math.min(3, L * 0.04);
      let path = build(bow);
      if (!path.every((p) => inPoly(p, poly))) path = build(0);
      if (path.every((p) => inPoly(p, poly))) {
        const lengthM = Math.round(path.slice(1).reduce((s, p, k) => s + Math.hypot(p.x - path[k].x, p.y - path[k].y), 0));
        out.swale = {
          path,
          lengthM,
          sentence: `A first swale to consider: a shallow, level ditch on contour about a third of the way down your land, ${lengthM} meters long, running ${contourWords}. It would slow the rain and let it soak in, where it now runs off. Real contours bend with the land, so walk it in the rain to see where mine is wrong, and ask a local builder or your council before anything is dug.`,
        };
        out.ok = true;
      }
    }
  }

  // the pond: low on the land, leaning toward where the water runs
  const waterV = land.waterRunsTo ? compassVector(land.waterRunsTo, land.upIs) : down;
  const lean = Math.max(-1, Math.min(1, dot(waterV, along)));
  const size = { w: 12, h: 9 };
  for (const frac of [0.82, 0.74, 0.66, 0.58]) {
    const chords = chordsAt(poly, down, along, t0 + (t1 - t0) * frac);
    const c = chords[0];
    if (!c) continue;
    const mid = { x: (c[0].x + c[1].x) / 2, y: (c[0].y + c[1].y) / 2 };
    const half = Math.hypot(c[1].x - c[0].x, c[1].y - c[0].y) / 2;
    for (const k of [0.3, 0.2, 0.1, 0]) {
      const at = { x: r1(mid.x + along.x * half * k * lean), y: r1(mid.y + along.y * half * k * lean) };
      if (rect(at, size.w + 4, size.h + 4).every((p) => inPoly(p, poly))) {
        out.pond = {
          at,
          area: size,
          sentence: `A pond would hold the most water low on the land, toward the ${WORDS[land.waterRunsTo ?? falls]}, where the water runs. A dam or a pond is something to consider with a local builder or your council, never something to dig from a phone drawing.`,
        };
        out.ok = true;
        break;
      }
    }
    if (out.pond) break;
  }
  if (!out.ok) out.invite = "The land is too small or too narrow for me to fit a swale across it. A walk in the rain will show you where the water goes.";
  return out;
}
