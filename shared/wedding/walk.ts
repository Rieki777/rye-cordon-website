/*
 * Walking the land with a phone. A phone knows where it is on the earth in
 * latitude and longitude, and the map knows where things are in meters from
 * its own top left corner. To walk and tap "here", the two have to be tied
 * together once: stand at two spots you can also find on the map, take a
 * reading at each, tap each spot on the map, and the pair of pairs is enough
 * to say how the earth lines up with the picture (a shift, a turn and a
 * scale, with no stretching and no mirror).
 *
 * Everything here is pure: numbers in, numbers out. Reading the phone's
 * location, keeping the fit in this browser and drawing the dot live in the
 * client. Nothing here stores or sends where anyone is. The only thing worth
 * keeping is the fit, and it belongs to one phone.
 */

import type { Point } from "./types";

export interface LatLon {
  lat: number;
  lon: number;
}

/** One reading from the browser's location: where, and how far off it says it could be. */
export interface Reading extends LatLon {
  accuracyM?: number;
}

/** One spot, seen twice: the reading taken standing there, and the place tapped on the map. */
export interface Pair {
  reading: Reading;
  map: Point;
}

/** The mean radius of the earth, in meters. */
export const EARTH_M = 6371008.8;

/** The two spots must be at least this far apart on the ground. */
export const MIN_SEPARATION_M = 20;

/** How far from true meters the map's scale may be: a quarter either way. */
export const SCALE_TOLERANCE = 0.25;

const RAD = Math.PI / 180;

const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
const validLatLon = (p: LatLon) => finite(p.lat) && finite(p.lon) && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180;

/**
 * Where `p` is from `origin`, in meters east and north. Over the few hundred
 * meters of a homestead the earth is flat enough: a degree of latitude is the
 * same length everywhere, and a degree of longitude shrinks with the cosine
 * of the latitude (half as long at 60 degrees north).
 */
export function localMeters(origin: LatLon, p: LatLon): { east: number; north: number } {
  let dLon = p.lon - origin.lon;
  // across the date line the short way round
  if (dLon > 180) dLon -= 360;
  if (dLon < -180) dLon += 360;
  const mid = ((origin.lat + p.lat) / 2) * RAD;
  return { east: dLon * RAD * EARTH_M * Math.cos(mid), north: (p.lat - origin.lat) * RAD * EARTH_M };
}

/** The straight line distance between two readings, in meters. */
export function groundDistance(a: LatLon, b: LatLon): number {
  const v = localMeters(a, b);
  return Math.hypot(v.east, v.north);
}

/**
 * How the ground lines up with the map: the first reading is the origin, and a
 * spot `east` and `north` meters from it lands on the map at
 * `(mx, my) + k * R(theta) * (east, -north)`. The minus is because the map's
 * y grows downward and north grows upward. `k` is near 1 on a map in true
 * meters, and `theta` is how far the map is turned.
 */
export interface Fit {
  v: 1;
  lat0: number;
  lon0: number;
  mx: number;
  my: number;
  k: number;
  theta: number;
  /** how far apart the two tied spots stood on the ground, in meters (fits tied before this was kept lack it) */
  sepM?: number;
  /** the rougher of the two readings, in meters */
  accM?: number;
}

export type FitResult =
  | { ok: true; fit: Fit; scale: number; separationM: number; worstAccuracyM: number | null }
  | { ok: false; reason: "bad-reading" | "too-close" | "same-map-spot" | "bad-scale"; message: string };

const meters = (n: number) => `${Math.round(n)} ${Math.round(n) === 1 ? "meter" : "meters"}`;

/**
 * Tie the map to the land from two spots. Refuses a pair of spots that are
 * too close together (a small error then turns the whole map), and a pair
 * whose distance on the map and on the ground disagree by more than a
 * quarter, which almost always means a different spot was tapped.
 */
export function fitFromPairs(a: Pair, b: Pair): FitResult {
  if (!validLatLon(a.reading) || !validLatLon(b.reading) || !finite(a.map.x) || !finite(a.map.y) || !finite(b.map.x) || !finite(b.map.y)) {
    return { ok: false, reason: "bad-reading", message: "I could not read one of those spots. Please take it again." };
  }
  const g = localMeters(a.reading, b.reading);
  const ground = Math.hypot(g.east, g.north);
  if (ground < MIN_SEPARATION_M) {
    return {
      ok: false,
      reason: "too-close",
      message: `Those two spots are only about ${meters(ground)} apart. I need at least ${MIN_SEPARATION_M} meters between them, so the map can tell which way it is turned. Walk a little farther and take the second spot again.`,
    };
  }
  const mapDx = b.map.x - a.map.x;
  const mapDy = b.map.y - a.map.y;
  const onMap = Math.hypot(mapDx, mapDy);
  if (onMap < 1) {
    return { ok: false, reason: "same-map-spot", message: "You tapped nearly the same place on the map twice. Tap the second spot where you stood the second time." };
  }
  // the ground as a point on the map's own axes: east to the right, south downward
  const zx = g.east;
  const zy = -g.north;
  // the map vector divided by the ground vector, as complex numbers: its length is the scale, its angle the turn
  const re = (mapDx * zx + mapDy * zy) / (zx * zx + zy * zy);
  const im = (mapDy * zx - mapDx * zy) / (zx * zx + zy * zy);
  const k = Math.hypot(re, im);
  if (Math.abs(k - 1) > SCALE_TOLERANCE) {
    return {
      ok: false,
      reason: "bad-scale",
      message: `On the ground you walked about ${meters(ground)}, but on the map those two spots are ${meters(onMap)} apart. That is more than a quarter off. Check that you tapped the same two spots you stood on, or set the picture's scale first.`,
    };
  }
  const acc = [a.reading.accuracyM, b.reading.accuracyM].filter(finite);
  return {
    ok: true,
    fit: { v: 1, lat0: a.reading.lat, lon0: a.reading.lon, mx: a.map.x, my: a.map.y, k, theta: Math.atan2(im, re), sepM: ground, ...(acc.length ? { accM: Math.max(...acc) } : {}) },
    scale: k,
    separationM: ground,
    worstAccuracyM: acc.length ? Math.max(...acc) : null,
  };
}

/** Where a reading falls on the map, in map meters. */
export function toMap(fit: Fit, p: LatLon): Point {
  const v = localMeters({ lat: fit.lat0, lon: fit.lon0 }, p);
  const zx = v.east;
  const zy = -v.north;
  const c = Math.cos(fit.theta);
  const s = Math.sin(fit.theta);
  return { x: fit.mx + fit.k * (c * zx - s * zy), y: fit.my + fit.k * (s * zx + c * zy) };
}

/** Which latitude and longitude a point on the map stands for. The way back from `toMap`. */
export function fromMap(fit: Fit, m: Point): LatLon {
  const dx = (m.x - fit.mx) / fit.k;
  const dy = (m.y - fit.my) / fit.k;
  const c = Math.cos(fit.theta);
  const s = Math.sin(fit.theta);
  const zx = c * dx + s * dy;
  const zy = -s * dx + c * dy;
  const north = -zy;
  const lat = fit.lat0 + (north / EARTH_M) / RAD;
  const mid = ((fit.lat0 + lat) / 2) * RAD;
  const lon = fit.lon0 + (zx / (EARTH_M * Math.cos(mid))) / RAD;
  return { lat, lon };
}

/** The reading's own error, as meters on the map. */
export const accuracyOnMap = (fit: Fit, accuracyM: number) => accuracyM * fit.k;

/** The tenth of a meter the plan keeps. */
const tenth = (n: number) => Math.round(n * 10) / 10;

/**
 * Where "Put it here" puts something: the reading on the map, to a tenth of a
 * meter. It says no when you are standing off the picture, because a tree
 * dropped at the edge would not be where you stood.
 */
export function placeAtReading(fit: Fit, reading: LatLon, land: { widthM: number; depthM: number }): { ok: true; at: Point } | { ok: false; message: string } {
  if (!validLatLon(reading)) return { ok: false, message: "I do not have a reading yet." };
  const p = toMap(fit, reading);
  if (!(p.x >= 0 && p.y >= 0 && p.x <= land.widthM && p.y <= land.depthM)) {
    return { ok: false, message: "You are standing off the edge of the map. Walk onto the land, or tie the map to the land again." };
  }
  return { ok: true, at: { x: tenth(p.x), y: tenth(p.y) } };
}

/* ---------------- how good the reading is ---------------- */

/**
 * The accuracy a phone reports, in plain words. It is the radius of a circle
 * the phone is fairly sure it is inside, so it is never promised to the meter.
 */
export function accuracyWords(accuracyM: number | null | undefined): string {
  if (!finite(accuracyM) || accuracyM < 0) return "I do not have a reading yet.";
  const n = Math.max(1, Math.round(accuracyM));
  const m = `${n} ${n === 1 ? "meter" : "meters"}`;
  if (accuracyM <= 8) return `Good to about ${m}`;
  if (accuracyM <= 25) return `Fair, to about ${m}`;
  return `Rough, to about ${m}. Try again in the open, away from walls and trees`;
}

/** The plain line that says what a phone is good for. */
export const PHONE_LINE = "A phone is fine for trees across a field and too coarse for a small yard, where tapping the picture is better.";

/** Whether the reading is too coarse for this land: its circle is a tenth of the land's short side or more, and over 10 meters. */
export function tooCoarse(accuracyM: number | null | undefined, land: { widthM: number; depthM: number }): boolean {
  if (!finite(accuracyM)) return false;
  return accuracyM > 10 && accuracyM >= Math.min(land.widthM, land.depthM) / 10;
}

/* ---------------- keeping the fit on this phone ---------------- */

/** Where this browser keeps the fit for one design. It is never sent anywhere. */
export const fitKey = (planId: string) => `wr-walk-fit-${planId}`;

/** A fit read back from storage, or null when it is not one. Anything odd is dropped. */
export function parseFit(raw: unknown): Fit | null {
  let v: unknown = raw;
  if (typeof raw === "string") {
    try {
      v = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (o.v !== 1) return null;
  const { lat0, lon0, mx, my, k, theta } = o;
  if (!finite(lat0) || !finite(lon0) || !finite(mx) || !finite(my) || !finite(k) || !finite(theta)) return null;
  if (Math.abs(lat0) > 90 || Math.abs(lon0) > 180 || k < 1 - SCALE_TOLERANCE || k > 1 + SCALE_TOLERANCE) return null;
  const out: Fit = { v: 1, lat0, lon0, mx, my, k, theta };
  if (finite(o.sepM) && o.sepM > 0) out.sepM = o.sepM;
  if (finite(o.accM) && o.accM >= 0) out.accM = o.accM;
  return out;
}

/* ---------------- lane LOC: the fit kept with the design, and what it is good for ---------------- */

/** The fit a design keeps (`land.fit`), as the sums here read it. */
export const fitOfLand = (kept: { lat0: number; lon0: number; mx: number; my: number; k: number; theta: number; sepM?: number; accM?: number } | undefined | null): Fit | null =>
  kept ? parseFit({ v: 1, lat0: kept.lat0, lon0: kept.lon0, mx: kept.mx, my: kept.my, k: kept.k, theta: kept.theta, sepM: kept.sepM, accM: kept.accM }) : null;

/** What a `land.fit` step sends for a fit tied on this phone. A fit tied before the distance was kept counts the shortest tie allowed. */
export function fitToKeep(fit: Fit): { v: 1; lat0: number; lon0: number; mx: number; my: number; k: number; theta: number; sepM: number; accM?: number } {
  const r = (n: number, k: number) => Math.round(n * 10 ** k) / 10 ** k;
  return {
    v: 1,
    lat0: r(fit.lat0, 7),
    lon0: r(fit.lon0, 7),
    mx: r(fit.mx, 2),
    my: r(fit.my, 2),
    k: r(fit.k, 5),
    theta: r(fit.theta, 5),
    sepM: r(Math.max(1, fit.sepM ?? MIN_SEPARATION_M), 1),
    ...(fit.accM !== undefined ? { accM: r(fit.accM, 1) } : {}),
  };
}

export interface FitQuality {
  /** how far the map's distance between the two spots disagrees with the ground's, in meters */
  mismatchM: number;
  /** the map against the land, in percent: below zero the map is smaller than the land */
  percent: number;
  /** the map's scale was never set from a picture of the land */
  unscaled: boolean;
  /** one plain paragraph */
  words: string;
  /** say it as a warning */
  warn: boolean;
}

/**
 * How good a fit is. Two spots always make a fit, so what it knows is how far
 * the map's own distance between them was from the ground's (the scale `k`).
 * A map whose size was typed or dreamed, never set from a picture, is
 * stretched by the fit to make up the difference.
 */
export function fitQuality(fit: Pick<Fit, "k" | "sepM" | "accM">, land: { image?: { scaled?: boolean } }): FitQuality {
  const sep = fit.sepM ?? MIN_SEPARATION_M;
  const mismatchM = Math.abs(fit.k - 1) * sep;
  const percent = Math.round((fit.k - 1) * 100);
  const unscaled = !land.image?.scaled;
  const m = (n: number) => `${Math.max(1, Math.round(n))} ${Math.max(1, Math.round(n)) === 1 ? "meter" : "meters"}`;
  const parts: string[] = [];
  parts.push(`Over the ${m(sep)} between the two spots you tied, the map and the land agree to within about ${m(mismatchM)}.`);
  if (Math.abs(percent) >= 3) parts.push(`The map is about ${Math.abs(percent)} percent ${percent < 0 ? "smaller" : "larger"} than the land, so a spot far from those two may sit a little off.`);
  if (fit.accM !== undefined && fit.accM > 15) parts.push(`The phone was only sure to about ${m(fit.accM)} when you tied it, so tying it again in the open would help.`);
  if (unscaled) parts.push("The map's scale was never set from a picture of the land, so the fit stretches the map to match. Set the scale in The land, or tie it again from two spots far apart.");
  return { mismatchM, percent, unscaled, words: parts.join(" "), warn: unscaled || Math.abs(percent) >= 3 || (fit.accM ?? 0) > 15 };
}

/** A plain link that opens Google Maps at a point. No key and no script: Google Maps then shows the person's own blue dot. */
export function googleMapsUrl(p: LatLon): string {
  return `https://www.google.com/maps/search/?api=1&query=${p.lat.toFixed(6)},${p.lon.toFixed(6)}`;
}

/** Where a spot on the map is on the earth, as a Google Maps link, or null when there is no fit. */
export const mapsLinkAt = (fit: Fit | null, m: Point | undefined): string | null => (fit && m ? googleMapsUrl(fromMap(fit, m)) : null);

/** The way the phone points (a compass heading, 0 is north) as an angle on the map, in degrees clockwise from the top. */
export function headingOnMap(headingDeg: number, upIs: string): number {
  const UP: Record<string, number> = { N: 0, NE: 45, E: 90, SE: 135, S: 180, SW: 225, W: 270, NW: 315 };
  return (((headingDeg - (UP[upIs] ?? 0)) % 360) + 360) % 360;
}
