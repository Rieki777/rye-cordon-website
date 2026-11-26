/*
 * What the open data says about a place, as pure functions. The server hands
 * these ten years of daily weather for a pin rounded to a tenth of a degree,
 * and gets back the figures a designer wants: rain and warmth by month, the
 * hardiness zone, the usual last and first frost, where the wind comes from,
 * the Koppen climate class and our own six climates. The same file reads the
 * small ecoregion grid, and understands the ways a person might paste a spot
 * (plain numbers, a Google Maps or OpenStreetMap link). Nothing here touches
 * the network, the clock or the disk, so every piece can be tested alone.
 * Every figure is a long-run average for the area, not a measurement of one
 * piece of land.
 */

import { COMPASS, type Climate, type Compass } from "./types";

/* ---------------- the pin ---------------- */

/** one decimal of a degree is about eleven kilometers: enough to know a place, too coarse to find a door */
export function roundPin(n: number): number {
  const r = Math.round(n * 10) / 10;
  return r === 0 ? 0 : r;
}

export function validPin(lat: unknown, lon: unknown): lat is number {
  return (
    typeof lat === "number" && typeof lon === "number" && Number.isFinite(lat) && Number.isFinite(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180
  );
}

/* ---------------- the weather we are given ---------------- */

/** daily values for whole calendar years, as Open-Meteo gives them. A day with no value is null. */
export interface Daily {
  /** YYYY-MM-DD */
  time: string[];
  /** mean air temperature, Celsius */
  tmean: (number | null)[];
  /** coldest air temperature of the day, Celsius */
  tmin: (number | null)[];
  /** rain and melted snow, millimeters */
  rain: (number | null)[];
  /** the direction the wind blew from most of the day, degrees */
  windDir: (number | null)[];
  /** the day's strongest wind, any unit (used only as a weight) */
  windMax: (number | null)[];
}

const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
// day of year (0 based) at the start of each month, in a year with no leap day
const MONTH_START = MONTH_DAYS.map((_, i) => MONTH_DAYS.slice(0, i).reduce((s, d) => s + d, 0));

const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
const daysIn = (y: number, m: number) => (m === 1 && isLeap(y) ? 29 : MONTH_DAYS[m]);

interface Ymd {
  y: number;
  m: number;
  d: number;
}
function ymd(t: string): Ymd | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  if (!m) return null;
  const out = { y: Number(m[1]), m: Number(m[2]) - 1, d: Number(m[3]) };
  return out.m >= 0 && out.m < 12 && out.d >= 1 && out.d <= 31 ? out : null;
}

const num = (v: number | null | undefined): v is number => typeof v === "number" && Number.isFinite(v);
const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
};
const round1 = (x: number) => Math.round(x * 10) / 10;

/** the days of each calendar year, in order, with their parsed dates */
function byYear(d: Daily): Map<number, { i: number; m: number; d: number }[]> {
  const years = new Map<number, { i: number; m: number; d: number }[]>();
  const n = Math.min(d.time.length, d.tmean.length, d.tmin.length, d.rain.length);
  for (let i = 0; i < n; i++) {
    const p = ymd(d.time[i]);
    if (!p) continue;
    let list = years.get(p.y);
    if (!list) years.set(p.y, (list = []));
    list.push({ i, m: p.m, d: p.d });
  }
  return years;
}

/** a year counts only when most of its days have a value */
const MIN_DAYS = 300;

/* ---------------- rain and warmth by month ---------------- */

/**
 * Average rain (mm) and temperature (C) for each month, January to December,
 * across the years given. A month with a few missing days is scaled up from
 * the days we have; a month with more than a fifth missing is left out of the
 * average. Null when no month of the year has any data.
 */
export function monthlyNormals(d: Daily): { rainMm: number[]; tempC: number[] } | null {
  const rain: number[][] = Array.from({ length: 12 }, () => []);
  const temp: number[][] = Array.from({ length: 12 }, () => []);
  for (const [y, days] of Array.from(byYear(d))) {
    for (let m = 0; m < 12; m++) {
      const inMonth = days.filter((x) => x.m === m);
      const n = daysIn(y, m);
      const need = Math.ceil(n * 0.8);
      const r = inMonth.map((x) => d.rain[x.i]).filter(num);
      const t = inMonth.map((x) => d.tmean[x.i]).filter(num);
      if (r.length >= need) rain[m].push((r.reduce((s, x) => s + x, 0) * n) / r.length);
      if (t.length >= need) temp[m].push(mean(t));
    }
  }
  if (rain.some((x) => !x.length) || temp.some((x) => !x.length)) return null;
  return { rainMm: rain.map((x) => Math.round(mean(x))), tempC: temp.map((x) => round1(mean(x))) };
}

/* ---------------- hardiness zone ---------------- */

// USDA zones in Celsius: zone 1 is below -45.6, then each zone is a ten Fahrenheit band (about 5.6 C) wide, up to 13 from 15.6 on
const ZONE_FLOORS = [-45.6, -40, -34.4, -28.9, -23.3, -17.8, -12.2, -6.7, -1.1, 4.4, 10, 15.6];

/** the zone for an average coldest night of the year, in Celsius */
export function zoneFromColdest(c: number): number {
  const t = Math.round(c * 10) / 10;
  return 1 + ZONE_FLOORS.filter((f) => t >= f).length;
}

/** the average of each year's coldest night, and the zone it gives. Null when no year has enough days. */
export function hardiness(d: Daily): { zone: number; coldestC: number } | null {
  const lows: number[] = [];
  for (const days of Array.from(byYear(d).values())) {
    const v = days.map((x) => d.tmin[x.i]).filter(num);
    if (v.length >= MIN_DAYS) lows.push(Math.min(...v));
  }
  if (!lows.length) return null;
  const coldestC = round1(mean(lows));
  return { zone: zoneFromColdest(coldestC), coldestC };
}

/* ---------------- frost ---------------- */

const mmdd = (doy: number): string => {
  const m = MONTH_START.findLastIndex((s) => s <= doy);
  return `${String(m + 1).padStart(2, "0")}-${String(doy - MONTH_START[m] + 1).padStart(2, "0")}`;
};
const doyOf = (m: number, day: number) => MONTH_START[m] + Math.min(day, MONTH_DAYS[m]) - 1;

/**
 * The usual last frost of spring and first frost of autumn, as MM-DD: the
 * median over the years of the last and first day the air fell to 0 C or
 * lower. Where fewer than half the years ever freeze, there are none. In the
 * north the cold season straddles New Year, so spring is the first half of
 * the calendar year and autumn the second. In the south it sits in the middle
 * of the calendar year, so the first frost of a year is the autumn one and the
 * last is the spring one, and the frost-free window runs across New Year.
 */
export function frostDates(d: Daily, hemisphere: "N" | "S"): { lastFrost?: string; firstFrost?: string } {
  const lasts: number[] = [];
  const firsts: number[] = [];
  let years = 0;
  for (const days of Array.from(byYear(d).values())) {
    const have = days.filter((x) => num(d.tmin[x.i]));
    if (have.length < MIN_DAYS) continue;
    years++;
    const cold = have.filter((x) => (d.tmin[x.i] as number) <= 0);
    if (hemisphere === "N") {
      const spring = cold.filter((x) => x.m < 6);
      const autumn = cold.filter((x) => x.m >= 6);
      if (spring.length) lasts.push(Math.max(...spring.map((x) => doyOf(x.m, x.d))));
      if (autumn.length) firsts.push(Math.min(...autumn.map((x) => doyOf(x.m, x.d))));
    } else if (cold.length) {
      const all = cold.map((x) => doyOf(x.m, x.d));
      lasts.push(Math.max(...all));
      firsts.push(Math.min(...all));
    }
  }
  const half = years / 2;
  if (!years || lasts.length < half || firsts.length < half || !lasts.length || !firsts.length) return {};
  return { lastFrost: mmdd(median(lasts)), firstFrost: mmdd(median(firsts)) };
}

/** day of the year, 0 to 364, of an MM-DD in a year with no leap day. Null when it is not a date. */
export function dayOfYear(md: string): number | null {
  const m = /^(\d{2})-(\d{2})$/.exec(md);
  if (!m) return null;
  const mo = Number(m[1]) - 1;
  const da = Number(m[2]);
  return mo >= 0 && mo < 12 && da >= 1 && da <= MONTH_DAYS[mo] ? MONTH_START[mo] + da - 1 : null;
}

/* ---------------- wind ---------------- */

/** the eight-point name of a bearing in degrees (0 is north, the direction the wind comes from) */
export function compassOf(deg: number): Compass {
  return COMPASS[((Math.round((((deg % 360) + 360) % 360) / 45) % 8) + 8) % 8];
}

/**
 * Where the wind most often comes from: each day votes for its main
 * direction, counted by how strong that day's wind was. `months` limits the
 * vote to those months (0 is January).
 */
export function prevailingWind(d: Daily, months?: ReadonlySet<number>): Compass | undefined {
  const weight = new Array<number>(8).fill(0);
  let any = false;
  const n = Math.min(d.time.length, d.windDir.length);
  for (let i = 0; i < n; i++) {
    const dir = d.windDir[i];
    if (!num(dir)) continue;
    const p = ymd(d.time[i]);
    if (!p || (months && !months.has(p.m))) continue;
    const w = num(d.windMax[i]) && (d.windMax[i] as number) > 0 ? (d.windMax[i] as number) : 1;
    weight[COMPASS.indexOf(compassOf(dir))] += w;
    any = true;
  }
  if (!any) return undefined;
  return COMPASS[weight.indexOf(Math.max(...weight))];
}

/** the six coldest months by temperature */
export function coldHalf(tempC: number[]): Set<number> {
  return new Set(
    tempC
      .map((t, m) => ({ t, m }))
      .sort((a, b) => a.t - b.t || a.m - b.m)
      .slice(0, 6)
      .map((x) => x.m),
  );
}

/* ---------------- the lie of the land ---------------- */

/** the grid is this many points on a side, this many meters apart, centered on the rounded pin */
export const GRID_N = 5;
export const GRID_STEP_M = 90;
/** under this many percent we call the ground flat and say no way it falls */
export const FLAT_PCT = 2;

const M_PER_DEG = 111_320;

/**
 * The points to ask the elevation service about: a square grid centered on the
 * (already rounded) pin, row by row from the north-west corner. Each point is
 * worked out from the rounded pin, so nothing finer than it is ever sent.
 */
export function elevationPoints(lat: number, lon: number, n = GRID_N, stepM = GRID_STEP_M): { lat: number; lon: number }[] {
  const out: { lat: number; lon: number }[] = [];
  const mid = (n - 1) / 2;
  const dLat = stepM / M_PER_DEG;
  const dLon = stepM / (M_PER_DEG * Math.max(0.05, Math.cos((lat * Math.PI) / 180)));
  for (let row = 0; row < n; row++) {
    for (let col = 0; col < n; col++) {
      const la = lat + (mid - row) * dLat;
      const lo = lon + (col - mid) * dLon;
      out.push({ lat: Math.round(la * 1e5) / 1e5, lon: Math.round(lo * 1e5) / 1e5 });
    }
  }
  return out;
}

/** a height that is a real height of the earth's surface: in meters, between the Dead Sea shore and the top of the world */
const plausible = (h: unknown): h is number => typeof h === "number" && Number.isFinite(h) && h > -500 && h < 9000;

export interface Slope {
  /** how steep, as meters of fall in 100 meters, rounded */
  slopePct: number;
  /** the compass direction the ground falls toward. Absent when it is flat (under 2 percent). */
  slopeFaces?: Compass;
}

/**
 * Fit a flat plane to a square grid of heights (row by row from the north-west
 * corner, `stepM` meters apart) by least squares and read the lie of the land
 * from it: the steepness is the plane's gradient as a percent, and the ground
 * falls toward the side the plane is lowest. Heights that are missing are
 * skipped; fewer than 60 percent of the points give null, since the plane would
 * be a guess. Under 2 percent the ground is called flat and no direction is
 * given, because the numbers cannot tell a gentle fall from noise.
 */
export function fitSlope(heights: readonly (number | null | undefined)[], n = GRID_N, stepM = GRID_STEP_M): Slope | null {
  if (heights.length !== n * n) return null;
  const mid = (n - 1) / 2;
  // x runs east, y runs north, both in meters from the middle of the grid
  const pts: { x: number; y: number; z: number }[] = [];
  heights.forEach((h, i) => {
    if (plausible(h)) pts.push({ x: ((i % n) - mid) * stepM, y: (mid - Math.floor(i / n)) * stepM, z: h });
  });
  if (pts.length < Math.ceil(n * n * 0.6)) return null;
  const k = pts.length;
  let sx = 0, sy = 0, sz = 0, sxx = 0, syy = 0, sxy = 0, sxz = 0, syz = 0;
  for (const p of pts) {
    sx += p.x;
    sy += p.y;
    sz += p.z;
    sxx += p.x * p.x;
    syy += p.y * p.y;
    sxy += p.x * p.y;
    sxz += p.x * p.z;
    syz += p.y * p.z;
  }
  // the normal equations for z = a x + b y + c, solved by Cramer's rule
  const det = (m: number[][]) =>
    m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
  const D = det([[sxx, sxy, sx], [sxy, syy, sy], [sx, sy, k]]);
  if (Math.abs(D) < 1e-9) return null;
  const a = det([[sxz, sxy, sx], [syz, syy, sy], [sz, sy, k]]) / D;
  const b = det([[sxx, sxz, sx], [sxy, syz, sy], [sx, sz, k]]) / D;
  const pct = Math.hypot(a, b) * 100;
  const slopePct = Math.round(pct);
  if (pct < FLAT_PCT) return { slopePct };
  // downhill is opposite the gradient: a bearing clockwise from north
  const bearing = (Math.atan2(-a, -b) * 180) / Math.PI;
  return { slopePct, slopeFaces: compassOf(bearing) };
}

/** the heights out of an elevation answer, a missing or wild one as null; null when the body is not the list we asked for */
export function heightsFrom(body: unknown, count = GRID_N * GRID_N): (number | null)[] | null {
  const e = (body as { elevation?: unknown } | null)?.elevation;
  if (!Array.isArray(e) || e.length !== count) return null;
  return e.map((h) => (plausible(h) ? h : null));
}

/** how steep, in a word */
export function steepness(pct: number): string {
  if (pct < FLAT_PCT) return "flat";
  if (pct <= 8) return "gently";
  if (pct <= 15) return "moderately";
  if (pct <= 30) return "steeply";
  return "very steeply";
}

/** the lie of the land in one plain sentence for the screen */
export function slopeWords(pct: number | undefined, faces: Compass | undefined): string {
  if (pct === undefined) return "";
  if (pct < FLAT_PCT || !faces) return "The ground around here is close to flat.";
  return `The ground falls ${steepness(pct)} to ${COMPASS_WORDS[faces]}, about ${pct} in 100.`;
}

/** what the number can and cannot tell you, for under the sentence */
export const SLOPE_CAUTION =
  "I read this at your spot from open height data with cells about 90 meters across. It is good for the general fall of the land and no more: a first look, never a survey. Walk your own ground, and after a rain, to see where the water really goes.";

/** shown instead of a slope when none was read at the person's own spot */
export const SLOPE_INVITE =
  "I have not read how the ground slopes at your spot. Tick the box above and look your place up from where you stand, or set which way it falls in the fields below.";

/* ---------------- Koppen ---------------- */

/**
 * The Koppen-Geiger class from twelve monthly means and totals (the standard
 * rules of Peel and others, as used by Beck and others): A tropical, B dry,
 * C temperate, D cold, E polar, with the usual second and third letters.
 */
export function koppen(rainMm: number[], tempC: number[], hemisphere: "N" | "S"): string {
  const Tann = mean(tempC);
  const Pann = rainMm.reduce((s, x) => s + x, 0);
  const Thot = Math.max(...tempC);
  const Tcold = Math.min(...tempC);
  const Tmon10 = tempC.filter((t) => t >= 10).length;
  const Pdry = Math.min(...rainMm);
  const summer = hemisphere === "N" ? [3, 4, 5, 6, 7, 8] : [9, 10, 11, 0, 1, 2];
  const winter = hemisphere === "N" ? [9, 10, 11, 0, 1, 2] : [3, 4, 5, 6, 7, 8];
  const sum = (ms: number[]) => ms.reduce((s, m) => s + rainMm[m], 0);
  const Psummer = sum(summer);
  const Pwinter = sum(winter);
  const Psdry = Math.min(...summer.map((m) => rainMm[m]));
  const Pswet = Math.max(...summer.map((m) => rainMm[m]));
  const Pwdry = Math.min(...winter.map((m) => rainMm[m]));
  const Pwwet = Math.max(...winter.map((m) => rainMm[m]));

  // E: polar
  if (Thot < 10) return Thot > 0 ? "ET" : "EF";

  // B: dry
  const threshold = Pann > 0 && Pwinter >= 0.7 * Pann ? 2 * Tann : Pann > 0 && Psummer >= 0.7 * Pann ? 2 * Tann + 28 : 2 * Tann + 14;
  if (Pann < 10 * threshold) {
    const kind = Pann < 5 * threshold ? "W" : "S";
    return `B${kind}${Tann >= 18 ? "h" : "k"}`;
  }

  // A: tropical
  if (Tcold >= 18) {
    if (Pdry >= 60) return "Af";
    if (Pann >= 25 * (100 - Pdry)) return "Am";
    return "Aw";
  }

  // C and D: the second letter is the dry season, the third the summer heat
  const second = Psdry < 40 && Psdry < Pwwet / 3 ? "s" : Pwdry < Pswet / 10 ? "w" : "f";
  const cold = Tcold <= 0;
  const third = Thot >= 22 ? "a" : Tmon10 >= 4 ? "b" : cold && Tcold < -38 ? "d" : "c";
  return `${cold ? "D" : "C"}${second}${third}`;
}

/**
 * Our own six climates, from the Koppen class and the zone: tropical (A),
 * arid (B), mediterranean (Cs), subtropical (Cfa, Cwa), cold (Dfc, Dfd, Dwc,
 * Dwd, E, and any D in zone 4 or colder), and temperate for everything else.
 */
export function ourClimate(k: string, zone?: number): Climate {
  if (k.startsWith("A")) return "tropical";
  if (k.startsWith("B")) return "arid";
  if (k.startsWith("E")) return "cold";
  if (k === "Cfa" || k === "Cwa") return "subtropical";
  if (k.startsWith("Cs")) return "mediterranean";
  if (k.startsWith("D") && (/^D[fw][cd]$/.test(k) || (zone !== undefined && zone <= 4))) return "cold";
  return "temperate";
}

/* ---------------- all of it together ---------------- */

export interface ClimateFacts {
  rainMm: number[];
  tempC: number[];
  zone: number;
  lastFrost?: string;
  firstFrost?: string;
  windFrom?: Compass;
  winterWindFrom?: Compass;
  koppen: string;
  climate: Climate;
}

/** ten years of daily weather in, the figures out. Null when there is too little data to say. */
export function climateFacts(d: Daily, lat: number): ClimateFacts | null {
  const hemisphere = lat < 0 ? "S" : "N";
  const normals = monthlyNormals(d);
  const cold = hardiness(d);
  if (!normals || !cold) return null;
  const windFrom = prevailingWind(d);
  const winter = prevailingWind(d, coldHalf(normals.tempC));
  const k = koppen(normals.rainMm, normals.tempC, hemisphere);
  return {
    ...normals,
    zone: cold.zone,
    ...frostDates(d, hemisphere),
    ...(windFrom ? { windFrom } : {}),
    // only worth saying when the cold months blow from somewhere else
    ...(winter && winter !== windFrom ? { winterWindFrom: winter } : {}),
    koppen: k,
    climate: ourClimate(k, cold.zone),
  };
}

/** the credit line, naming every source that was used */
export function placeCredit(used: { weather: boolean; ecoregion: boolean }): string {
  const parts: string[] = [];
  if (used.weather) parts.push("Climate, heights and slope from Open-Meteo (weather data from ERA5 and heights from the Copernicus DEM, Copernicus), CC BY 4.0.");
  if (used.ecoregion) parts.push("Ecoregion from RESOLVE Ecoregions 2017, CC BY 4.0.");
  return parts.join(" ");
}

/* ---------------- the ecoregion grid ---------------- */

export interface EcoGrid {
  w: number;
  h: number;
  /** degrees per cell */
  cell: number;
  /** ecoregion id of each cell, row by row from the north-west corner. 0 is none. */
  ids: Uint16Array;
}
export interface EcoTable {
  biomes: string[];
  /** region id n is regions[n - 1]: its name and the index of its biome */
  regions: [string, number][];
}

function readVarint(b: Uint8Array, at: { p: number }): number | null {
  let v = 0;
  let scale = 1;
  for (let i = 0; i < 5; i++) {
    if (at.p >= b.length) return null;
    const x = b[at.p++];
    v += (x & 0x7f) * scale;
    if (x < 0x80) return v;
    scale *= 128;
  }
  return null;
}

/**
 * Read the grid file: "ECO1", width and height as 16 bit numbers, then runs
 * of (id, length) as varints. Anything that does not add up gives null: the
 * file is data, and we never trust its sizes.
 */
export function decodeEcoGrid(bytes: Uint8Array): EcoGrid | null {
  if (bytes.length < 10 || bytes[0] !== 0x45 || bytes[1] !== 0x43 || bytes[2] !== 0x4f || bytes[3] !== 0x31) return null;
  const w = bytes[4] | (bytes[5] << 8);
  const h = bytes[6] | (bytes[7] << 8);
  if (w < 2 || h < 2 || w * h > 4_000_000) return null;
  const ids = new Uint16Array(w * h);
  const at = { p: 8 };
  let i = 0;
  while (i < ids.length) {
    const id = readVarint(bytes, at);
    const run = readVarint(bytes, at);
    if (id === null || run === null || run < 1 || id > 65535 || i + run > ids.length) return null;
    if (id) ids.fill(id, i, i + run);
    i += run;
  }
  return { w, h, cell: 360 / w, ids };
}

/**
 * The ecoregion id at a spot. When the cell is open sea or ice, the nearest
 * land cell within one step answers, so a shore pin still finds its region.
 * 0 when there is none.
 */
export function ecoAt(g: EcoGrid, lat: number, lon: number): number {
  const col = Math.min(g.w - 1, Math.max(0, Math.floor((lon + 180) / g.cell)));
  const row = Math.min(g.h - 1, Math.max(0, Math.floor((90 - lat) / g.cell)));
  const here = g.ids[row * g.w + col];
  if (here) return here;
  const cx = -180 + (col + 0.5) * g.cell;
  const cy = 90 - (row + 0.5) * g.cell;
  let best = 0;
  let bestD = Infinity;
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      const r = row + dr;
      if (r < 0 || r >= g.h) continue;
      const c = (col + dc + g.w) % g.w;
      const id = g.ids[r * g.w + c];
      if (!id) continue;
      const d = Math.hypot(lon - (cx + dc * g.cell), lat - (cy - dr * g.cell));
      if (d < bestD) {
        bestD = d;
        best = id;
      }
    }
  }
  return best;
}

/** the names for an ecoregion id, or null */
export function ecoNames(t: EcoTable, id: number): { ecoregion: string; biome?: string } | null {
  const r = t.regions[id - 1];
  if (!r) return null;
  const biome = t.biomes[r[1]];
  return { ecoregion: r[0], ...(biome ? { biome } : {}) };
}

/* ---------------- a pin from what a person pastes ---------------- */

export type PinRead = { ok: true; lat: number; lon: number } | { ok: false; why: "empty" | "short" | "bad" | "range" };

const N = String.raw`[-+]?\d{1,3}(?:\.\d+)?`;
const PLAIN = new RegExp(String.raw`^\(?\s*(${N})\s*°?\s*([NSns])?\s*(?:[,;]\s*|\s+)(${N})\s*°?\s*([EWew])?\s*\)?$`);

function plain(text: string): PinRead | null {
  const m = PLAIN.exec(text.trim());
  if (!m) return null;
  let lat = Number(m[1]);
  let lon = Number(m[3]);
  if (m[2] && /s/i.test(m[2])) lat = -Math.abs(lat);
  if (m[4] && /w/i.test(m[4])) lon = -Math.abs(lon);
  return finish(lat, lon);
}

function finish(lat: number, lon: number): PinRead {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return { ok: false, why: "bad" };
  return validPin(lat, lon) ? { ok: true, lat, lon } : { ok: false, why: "range" };
}

const SHORT_HOSTS = /^(?:goo\.gl|maps\.app\.goo\.gl|g\.co|bit\.ly|tinyurl\.com|t\.co|apple\.co)$/i;
const GOOGLE_HOST = /^(?:www\.|maps\.)?google\.[a-z.]{2,6}$/i;
const OSM_HOST = /^(?:www\.)?(?:openstreetmap\.org|osm\.org)$/i;
const APPLE_HOST = /^maps\.apple\.com$/i;

/**
 * Read a spot from text a person pasted: two numbers ("12.34, -56.78" or
 * "12.34 -56.78", with N S E W if they like), or a link from Google Maps,
 * OpenStreetMap or Apple Maps. Short links hide their spot, so they are
 * refused with `why: "short"`. Nothing is fetched: only numbers already in
 * the text are read.
 */
export function parsePin(input: string): PinRead {
  const text = (input ?? "").trim();
  if (!text) return { ok: false, why: "empty" };
  if (text.length > 2000) return { ok: false, why: "bad" };
  const direct = plain(text);
  if (direct) return direct;

  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return { ok: false, why: "bad" };
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return { ok: false, why: "bad" };
  const host = url.hostname.toLowerCase();
  if (SHORT_HOSTS.test(host)) return { ok: false, why: "short" };

  const param = (...names: string[]): PinRead | null => {
    for (const n of names) {
      const v = url.searchParams.get(n);
      const r = v ? plain(v) : null;
      if (r) return r;
    }
    return null;
  };
  const pair = (a: string | undefined, b: string | undefined): PinRead | null => (a !== undefined && b !== undefined ? finish(Number(a), Number(b)) : null);

  if (GOOGLE_HOST.test(host)) {
    let path = url.pathname + url.hash;
    try {
      path = decodeURIComponent(path);
    } catch {
      /* keep it as it is */
    }
    // the place's own pin, then the middle of the view, then a search or center parameter
    const d = new RegExp(String.raw`!3d(${N})!4d(${N})`).exec(path);
    if (d) return finish(Number(d[1]), Number(d[2]));
    const at = new RegExp(String.raw`@(${N}),(${N})`).exec(path);
    if (at) return finish(Number(at[1]), Number(at[2]));
    const q = param("q", "ll", "query", "center", "sll", "destination", "daddr");
    if (q) return q;
    return { ok: false, why: "bad" };
  }
  if (OSM_HOST.test(host)) {
    // a marker is the spot they meant; the middle of the view is the next best
    const mark = pair(url.searchParams.get("mlat") ?? undefined, url.searchParams.get("mlon") ?? undefined);
    if (mark) return mark;
    const map = new RegExp(String.raw`map=\d{1,2}(?:\.\d+)?/(${N})/(${N})`).exec(url.hash.replace(/^#/, "") || url.search);
    if (map) return finish(Number(map[1]), Number(map[2]));
    const view = pair(url.searchParams.get("lat") ?? undefined, url.searchParams.get("lon") ?? undefined);
    if (view) return view;
    return { ok: false, why: "bad" };
  }
  if (APPLE_HOST.test(host)) return param("ll", "sll", "coordinate", "q") ?? { ok: false, why: "bad" };
  return { ok: false, why: "bad" };
}

/* ---------------- words and a little arithmetic for the screen ---------------- */

export const COMPASS_WORDS: Record<Compass, string> = {
  N: "the north",
  NE: "the northeast",
  E: "the east",
  SE: "the southeast",
  S: "the south",
  SW: "the southwest",
  W: "the west",
  NW: "the northwest",
};

export const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "04-12" as "April 12", or "" when it is not a date */
export function frostWords(md: string | undefined): string {
  const doy = md ? dayOfYear(md) : null;
  if (doy === null || !md) return "";
  return `${MONTH_NAMES[Number(md.slice(0, 2)) - 1]} ${Number(md.slice(3))}`;
}

/** how many days lie between the last frost and the first, going forward through the year (it may wrap New Year) */
export function frostFreeDays(lastFrost: string | undefined, firstFrost: string | undefined): number | null {
  const a = lastFrost ? dayOfYear(lastFrost) : null;
  const b = firstFrost ? dayOfYear(firstFrost) : null;
  if (a === null || b === null) return null;
  return (b - a + 365) % 365;
}
