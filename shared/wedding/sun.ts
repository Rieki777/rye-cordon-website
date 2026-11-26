/*
 * Where the sun is, as pure functions: its direction and height for a latitude,
 * a calendar day and an hour; the four key days of the year; the shadow a tree
 * throws; and whether a tree shades a spot on the shortest day.
 *
 * The method is the standard low-precision one that SunCalc (BSD-2, Vladimir
 * Agafonkin) and the NOAA solar calculator use, written again here from the
 * astronomy: the sun's mean anomaly and the equation of the center give its
 * ecliptic longitude, the tilt of the earth gives its declination, and the
 * hour angle (fifteen degrees for every hour from solar noon) gives its height
 * and direction at a latitude. It is good to a fraction of a degree, far finer
 * than a first look at a piece of land needs.
 *
 * Time is solar time: 12 is the moment the sun is highest, wherever the clock
 * on the wall says it is, so no time zone or longitude is needed. Directions
 * are degrees clockwise from true north. Nothing here touches the network, the
 * clock or the disk.
 */

import { COMPASS, type Compass, type Point } from "./types";

const RAD = Math.PI / 180;
const DAY_MS = 86_400_000;
const J1970 = 2440588;
const J2000 = 2451545;
const OBLIQUITY = 23.4397 * RAD;
/** the sun's top edge on the horizon, with the usual bending of light by the air */
const HORIZON = -0.833;

const mod = (n: number, m: number) => ((n % m) + m) % m;

/** the compass name of a bearing in degrees, to the nearest of eight */
export function bearingCompass(deg: number): Compass {
  return COMPASS[Math.round(mod(deg, 360) / 45) % 8];
}

/** days since the year 2000 began, at noon UTC of the calendar day of a date */
function daysSince2000(date: Date): number {
  const noon = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 12);
  return noon / DAY_MS - 0.5 + J1970 - J2000;
}

/** the sun's declination in radians on a calendar day (UTC date of `date`) */
export function declination(date: Date): number {
  const d = daysSince2000(date);
  const M = RAD * (357.5291 + 0.98560028 * d); // mean anomaly
  const C = RAD * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M)); // equation of the center
  const P = RAD * 102.9372; // perihelion of the earth
  const L = M + C + P + Math.PI; // ecliptic longitude
  return Math.asin(Math.sin(OBLIQUITY) * Math.sin(L));
}

export interface SunPlace {
  /** degrees above the horizon (negative: below it) */
  altitudeDeg: number;
  /** degrees clockwise from true north */
  azimuthDeg: number;
}

/** the sun's height and direction at a latitude, on a calendar day, at a solar hour (12 is solar noon) */
export function sunPosition(lat: number, date: Date, hour: number): SunPlace {
  const phi = lat * RAD;
  const dec = declination(date);
  const H = (hour - 12) * 15 * RAD;
  const alt = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H));
  const az = Math.atan2(-Math.cos(dec) * Math.sin(H), Math.sin(dec) * Math.cos(phi) - Math.cos(dec) * Math.sin(phi) * Math.cos(H));
  return { altitudeDeg: alt / RAD, azimuthDeg: mod(az / RAD, 360) };
}

/** a calendar day as a Date at noon UTC, so no time zone moves it */
export const calendarDay = (year: number, month1: number, day: number) => new Date(Date.UTC(year, month1 - 1, day, 12));

export interface KeyDays {
  /** the longest day: June 21 in the north, December 21 in the south */
  midsummer: Date;
  /** the shortest day: December 21 in the north, June 21 in the south */
  midwinter: Date;
  marchEquinox: Date;
  septemberEquinox: Date;
}

/** the solstices and equinoxes (on their usual dates, the 21st and 20th) as seen from a latitude */
export function keyDays(lat: number, year = 2026): KeyDays {
  const june = calendarDay(year, 6, 21);
  const december = calendarDay(year, 12, 21);
  return {
    midsummer: lat >= 0 ? june : december,
    midwinter: lat >= 0 ? december : june,
    marchEquinox: calendarDay(year, 3, 20),
    septemberEquinox: calendarDay(year, 9, 22),
  };
}

export interface SunDay {
  /** the sun's height at solar noon, in degrees */
  noonAltitudeDeg: number;
  /** the compass bearing of the sunrise and sunset, degrees from north. Absent when the sun does not rise or set that day. */
  sunriseDeg?: number;
  sunsetDeg?: number;
  sunrise?: Compass;
  sunset?: Compass;
  /** hours between sunrise and sunset; 0 in the polar night, 24 in the midnight sun */
  dayHours: number;
}

/** the sun for one day: noon height, where it rises and sets, and how long the day is */
export function sunDay(lat: number, date: Date): SunDay {
  const phi = lat * RAD;
  const dec = declination(date);
  const noon = sunPosition(lat, date, 12);
  const cosH0 = (Math.sin(HORIZON * RAD) - Math.sin(phi) * Math.sin(dec)) / (Math.cos(phi) * Math.cos(dec));
  if (!Number.isFinite(cosH0) || cosH0 >= 1) return { noonAltitudeDeg: noon.altitudeDeg, dayHours: 0 };
  if (cosH0 <= -1) return { noonAltitudeDeg: noon.altitudeDeg, dayHours: 24 };
  const half = Math.acos(cosH0) / RAD / 15; // hours from solar noon to sunset
  const rise = sunPosition(lat, date, 12 - half).azimuthDeg;
  const set = sunPosition(lat, date, 12 + half).azimuthDeg;
  return {
    noonAltitudeDeg: noon.altitudeDeg,
    sunriseDeg: rise,
    sunsetDeg: set,
    sunrise: bearingCompass(rise),
    sunset: bearingCompass(set),
    dayHours: 2 * half,
  };
}

export interface Shadow {
  /** meters */
  lengthM: number;
  /** the bearing the shadow points toward, degrees from north */
  towardDeg: number;
  toward: Compass;
}

/** the shadow of something `heightM` tall; null when the sun is lower than 2 degrees (the shadow would reach past counting) */
export function shadowOf(heightM: number, lat: number, date: Date, hour: number): Shadow | null {
  const s = sunPosition(lat, date, hour);
  if (!(heightM > 0) || s.altitudeDeg < 2) return null;
  const towardDeg = mod(s.azimuthDeg + 180, 360);
  return { lengthM: heightM / Math.tan(s.altitudeDeg * RAD), towardDeg, toward: bearingCompass(towardDeg) };
}

/** the shortest day of the year at a latitude */
export const shortestDay = (lat: number, year = 2026): Date => keyDays(lat, year).midwinter;

/* ---------------- shade on the shortest day ---------------- */

export interface ShadeTree {
  /** where its trunk stands, in meters on the map */
  at: Point;
  heightM: number;
  /** the width of its crown; a tree with none given is taken as a quarter of its height */
  crownM?: number;
  /** an evergreen holds its leaves in winter; a bare tree still lets some light through. Default true (the worst case). */
  evergreen?: boolean;
}

export interface WinterShade {
  /** whether the tree's shadow reaches the spot at some time between 9 and 3 on the shortest day */
  shades: boolean;
  /** roughly how many of those midday hours (9 to 3 solar time), to the nearest half hour */
  hours: number;
  /** the shadow's length at noon, in meters (0 when the sun is too low to say) */
  noonShadowM: number;
  evergreen: boolean;
}

/** the map vector (x right, y down) of a bearing, when `upIs` is at the top of the map */
export function mapVector(bearingDeg: number, upIs: Compass = "N"): Point {
  const a = (bearingDeg - COMPASS.indexOf(upIs) * 45) * RAD;
  return { x: Math.sin(a), y: -Math.cos(a) };
}

/**
 * Does a tree shade a spot at midday on the shortest day, and for about how
 * many hours? The tree's shadow is a strip as wide as its crown, running from
 * its trunk away from the sun. `upIs` says which compass direction is at the
 * top of the map (default north). A first look, never a survey: the real
 * shade depends on the slope, the crown's shape and the neighbors.
 */
export function winterShade(tree: ShadeTree, target: Point, lat: number, upIs: Compass = "N"): WinterShade {
  const date = shortestDay(lat);
  const crown = tree.crownM ?? tree.heightM / 4;
  const reach = Math.max(crown / 2, 0.5);
  let steps = 0;
  for (let q = 0; q <= 24; q++) {
    const hour = 9 + q * 0.25; // every quarter hour from 9 to 3
    const sh = shadowOf(tree.heightM, lat, date, hour);
    if (!sh) continue;
    const v = mapVector(sh.towardDeg, upIs);
    // the point on the shadow's line that is nearest the spot, kept between the trunk and the tip
    const rx = target.x - tree.at.x;
    const ry = target.y - tree.at.y;
    const t = Math.min(sh.lengthM, Math.max(0, rx * v.x + ry * v.y));
    const d = Math.hypot(rx - v.x * t, ry - v.y * t);
    if (d <= reach) steps++;
  }
  const hours = Math.round((steps * 0.25 * 2)) / 2;
  const noon = shadowOf(tree.heightM, lat, date, 12);
  return { shades: steps > 0, hours, noonShadowM: noon ? noon.lengthM : 0, evergreen: tree.evergreen !== false };
}

/* ---------------- words ---------------- */

const WORDS: Record<Compass, string> = {
  N: "north",
  NE: "northeast",
  E: "east",
  SE: "southeast",
  S: "south",
  SW: "southwest",
  W: "west",
  NW: "northwest",
};
export const directionWord = (c: Compass): string => WORDS[c];

/** the latitude to work from: the place's own when there is one, else a middling one for the hemisphere */
export function sunLatitude(land: { hemisphere: "N" | "S"; facts?: { lat: number } }): { lat: number; real: boolean } {
  if (land.facts && Number.isFinite(land.facts.lat)) return { lat: land.facts.lat, real: true };
  return { lat: land.hemisphere === "S" ? -40 : 40, real: false };
}

export interface SunHere {
  /** false when there is no place: the numbers are for a middling latitude and say so */
  real: boolean;
  lat: number;
  midsummer: SunDay;
  midwinter: SunDay;
  equinox: SunDay;
  /** the shadow of a ten meter tree at noon on the shortest day; null in the polar night */
  tenMeterTree: Shadow | null;
  /** plain sentences for the screen */
  lines: string[];
}

const nearest = (n: number) => `${Math.round(n)}`;

/** the sun at a place in plain words, for the place stage and the land notes */
export function sunHere(land: { hemisphere: "N" | "S"; facts?: { lat: number } }): SunHere {
  const { lat, real } = sunLatitude(land);
  const days = keyDays(lat);
  const midsummer = sunDay(lat, days.midsummer);
  const midwinter = sunDay(lat, days.midwinter);
  const equinox = sunDay(lat, days.marchEquinox);
  const tree = shadowOf(10, lat, days.midwinter, 12);
  const lines: string[] = [];
  if (midsummer.sunrise && midsummer.sunset) {
    lines.push(`At midsummer the sun rises in the ${directionWord(midsummer.sunrise)} and sets in the ${directionWord(midsummer.sunset)}, and at noon it stands about ${nearest(midsummer.noonAltitudeDeg)} degrees high.`);
  } else if (midsummer.dayHours >= 24) {
    lines.push("At midsummer the sun does not set at all here.");
  }
  if (midwinter.sunrise && midwinter.sunset) {
    lines.push(`At midwinter it rises in the ${directionWord(midwinter.sunrise)}, sets in the ${directionWord(midwinter.sunset)}, and at noon stands only about ${nearest(midwinter.noonAltitudeDeg)} degrees high.`);
  } else if (midwinter.dayHours <= 0) {
    lines.push("At midwinter the sun does not rise here at all.");
  }
  if (tree) {
    lines.push(`A tree 10 meters tall throws a shadow about ${nearest(tree.lengthM)} meters long at noon on the shortest day, pointing ${directionWord(tree.toward)}.`);
  }
  if (!real) {
    lines.push(`These are for a middling place in the ${land.hemisphere === "S" ? "southern" : "northern"} half of the world. I need a place for the real numbers.`);
  }
  return { real, lat, midsummer, midwinter, equinox, tenMeterTree: tree, lines };
}
