/*
 * The year of the eight holidays, with real dates. Pure: no clock, no network.
 * The four sun days (the two equinoxes and two solstices) come from Jean
 * Meeus's mean-event series with its periodic terms, which keeps them within
 * a few minutes of the almanac for the years 1000 to 3000. The four days
 * between are the midpoints of the two sun days either side. In the southern
 * hemisphere the seasons swap, so the planting holiday falls in September.
 * A date is a plain "YYYY-MM-DD". With a longitude the date is the one on the
 * land's own mean solar clock, without it the date is the one in UTC, so a
 * holiday can sit a day either way for someone far from Greenwich.
 * No em-dashes.
 */

import { LIVING } from "./copy";
import type { Season } from "./types";

export type Hemisphere = "N" | "S";

/** One of the eight, with its date in a given year. */
export interface YearHoliday {
  id: string;
  name: string;
  /** "the spring equinox", "midway between summer and autumn" */
  when: string;
  /** what the day is for, and what the books tell near its season */
  text: string;
  /** "sun" for an equinox or solstice, "between" for the four midpoints */
  kind: "sun" | "between";
  /** YYYY-MM-DD */
  date: string;
}

/** Something in the year's round: one of the eight, or My Family Day. */
export interface RoundEntry {
  id: string;
  name: string;
  date: string;
  holiday?: YearHoliday;
  familyDay?: boolean;
}

const MS_DAY = 86400000;
/** the Julian day of 1970-01-01T00:00Z */
const UNIX_JD = 2440587.5;

/* Meeus, Astronomical Algorithms, chapter 27, table 27.A and 27.C */
const MEAN: Record<"mar" | "jun" | "sep" | "dec", [number, number, number, number, number, number]> = {
  mar: [2451623.80984, 365242.37404, 0.05169, -0.00411, -0.00057, 0],
  jun: [2451716.56767, 365241.62603, 0.00325, 0.00888, -0.0003, 0],
  sep: [2451810.21715, 365242.01767, -0.11575, 0.00337, 0.00078, 0],
  dec: [2451900.05952, 365242.74049, -0.06223, -0.00823, 0.00032, 0],
};
const PERIODIC: [number, number, number][] = [
  [485, 324.96, 1934.136], [203, 337.23, 32964.467], [199, 342.08, 20.186], [182, 27.85, 445267.112],
  [156, 73.14, 45036.886], [136, 171.52, 22518.443], [77, 222.54, 65928.934], [74, 296.72, 3034.906],
  [70, 243.58, 9037.513], [58, 119.81, 33718.147], [52, 297.17, 150.678], [50, 21.02, 2281.226],
  [45, 247.54, 29929.562], [44, 325.15, 31555.956], [29, 60.93, 4443.417], [18, 155.12, 67555.328],
  [17, 288.79, 4562.452], [16, 198.04, 62894.029], [14, 199.76, 31436.921], [12, 95.39, 14577.848],
  [12, 287.11, 31931.756], [12, 320.81, 34777.259], [9, 227.73, 1222.114], [8, 15.45, 16859.074],
];
const RAD = Math.PI / 180;

type Term = keyof typeof MEAN;

/** The moment of an equinox or solstice, in milliseconds since 1970 (UTC). */
function termMs(year: number, term: Term): number {
  const y = (year - 2000) / 1000;
  const [a, b, c, d, e] = MEAN[term];
  const jde0 = a + b * y + c * y * y + d * y ** 3 + e * y ** 4;
  const t = (jde0 - 2451545) / 36525;
  const w = 35999.373 * t - 2.47;
  const dl = 1 + 0.0334 * Math.cos(w * RAD) + 0.0007 * Math.cos(2 * w * RAD);
  let s = 0;
  for (const [A, B, C] of PERIODIC) s += A * Math.cos((B + C * t) * RAD);
  const jde = jde0 + (0.00001 * s) / dl;
  // dynamical time runs about a minute ahead of the clock in these years
  const jd = jde - 69 / 86400;
  return (jd - UNIX_JD) * MS_DAY;
}

const pad = (n: number, w = 2) => String(n).padStart(w, "0");

/* ---- lane TRUST: the land's own clock, the same for everyone in its circle ---- */

/**
 * The land's clock, as every role's view carries it (`View.clock`): how many
 * minutes the land's day runs ahead of UTC. It comes from the land's own
 * longitude, rounded to the quarter hour, so it says no more about where the
 * land is than a time zone does. Absent when the design has no place.
 */
export interface LandClock {
  offsetMin: number;
}

/** Where a date is counted: a longitude (the land's mean solar clock), the land's clock, or nothing (UTC). */
export type DayAt = number | LandClock | undefined;

/** The land's clock from its longitude, rounded to the quarter hour; undefined without one. */
export function clockFromLon(lon: number | undefined): LandClock | undefined {
  if (typeof lon !== "number" || !Number.isFinite(lon)) return undefined;
  const q = Math.max(-720, Math.min(840, Math.round((lon * 4) / 15) * 15));
  // -0 reads oddly in a view
  return { offsetMin: q === 0 ? 0 : q };
}

/** Minutes ahead of UTC for a place to count dates at. */
function shiftOf(at: DayAt): number {
  if (typeof at === "number") return Number.isFinite(at) ? (at / 15) * 60 : 0;
  if (at && Number.isFinite(at.offsetMin)) return at.offsetMin;
  return 0;
}

/** The calendar day of a moment, on the land's mean solar clock when a longitude is given, or on the land's clock. */
function dayOf(ms: number, at?: DayAt): string {
  const d = new Date(ms + shiftOf(at) * 60000);
  return `${pad(d.getUTCFullYear(), 4)}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/**
 * Today on the land, as YYYY-MM-DD. With the land's clock everyone in the
 * circle reads the same date wherever their phone is; without one (a design
 * with no place) it is today on this phone's own calendar, as before.
 */
export function landToday(clock: LandClock | undefined, now: Date = new Date()): string {
  if (clock && Number.isFinite(clock.offsetMin)) return dayOf(now.getTime(), clock);
  return `${pad(now.getFullYear(), 4)}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/**
 * A moment whose own calendar day, on this phone, is today on the land: noon
 * of that day. For older helpers that count from a phone's local date
 * (`daysUntil` in dayWords.ts), so they count on the land's clock too.
 */
export function landNoon(clock: LandClock | undefined, now: Date = new Date()): Date {
  if (!clock) return now;
  const [y, m, d] = landToday(clock, now).split("-").map(Number);
  return new Date(y, m - 1, d, 12);
}

/** Whole days from today on the land to a YYYY-MM-DD date; null when it is not a date. Negative once it has passed. */
export function daysToGo(ymd: string | undefined, clock: LandClock | undefined, now: Date = new Date()): number | null {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return null;
  return daysBetween(landToday(clock, now), ymd);
}

/** The four sun days of a year: March, June, September and December, as YYYY-MM-DD. */
export function sunDays(year: number, lon?: DayAt): Record<Term, string> {
  return {
    mar: dayOf(termMs(year, "mar"), lon),
    jun: dayOf(termMs(year, "jun"), lon),
    sep: dayOf(termMs(year, "sep"), lon),
    dec: dayOf(termMs(year, "dec"), lon),
  };
}

/** Which month's event is the spring equinox, the summer solstice, the autumn equinox and the winter solstice. */
const ORDER: Record<Hemisphere, Term[]> = {
  N: ["mar", "jun", "sep", "dec"],
  S: ["sep", "dec", "mar", "jun"],
};
const SEASONS: Season[] = ["spring", "summer", "autumn", "winter"];

interface Event {
  ms: number;
  /** 0 spring equinox, 1 summer solstice, 2 autumn equinox, 3 winter solstice */
  k: number;
}

/** Every sun day from the year before to the year after, in time order, each named by its place in the seasons. */
function events(year: number, hemisphere: Hemisphere): Event[] {
  const out: Event[] = [];
  for (let y = year - 1; y <= year + 1; y++) {
    for (const term of ["mar", "jun", "sep", "dec"] as Term[]) {
      out.push({ ms: termMs(y, term), k: ORDER[hemisphere].indexOf(term) });
    }
  }
  return out.sort((a, b) => a.ms - b.ms);
}

/** The eight holidays that fall in a calendar year, in date order. */
export function holidaysOf(year: number, hemisphere: Hemisphere = "N", lon?: DayAt): YearHoliday[] {
  const ev = events(year, hemisphere);
  const out: YearHoliday[] = [];
  const copy = LIVING.holidays;
  for (let i = 0; i < ev.length - 1; i++) {
    const sun = ev[i];
    const sunDay = dayOf(sun.ms, lon);
    // the sun day itself is copy entry 2k, the midpoint after it is 2k+1
    if (Number(sunDay.slice(0, 4)) === year) out.push({ ...entry(copy[sun.k * 2], "sun"), date: sunDay });
    const mid = dayOf((sun.ms + ev[i + 1].ms) / 2, lon);
    if (Number(mid.slice(0, 4)) === year) out.push({ ...entry(copy[sun.k * 2 + 1], "between"), date: mid });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

function entry(c: (typeof LIVING.holidays)[number], kind: "sun" | "between"): Omit<YearHoliday, "date"> {
  return { id: c.id, name: c.name, when: c.when, text: c.text, kind };
}

/** Whole days from one YYYY-MM-DD to another. Negative when `to` is earlier. */
export function daysBetween(from: string, to: string): number {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.round((b - a) / MS_DAY);
}

/** "08-29" in a given year as YYYY-MM-DD. February 29 becomes February 28 in a year without one. */
export function familyDayOn(mmdd: string, year: number): string {
  const m = /^(\d{2})-(\d{2})$/.exec(mmdd);
  if (!m) return `${pad(year, 4)}-08-29`;
  let [mo, d] = [Number(m[1]), Number(m[2])];
  if (mo < 1 || mo > 12) mo = 8;
  const last = new Date(Date.UTC(year, mo, 0)).getUTCDate();
  if (d < 1 || d > last) d = Math.min(Math.max(d, 1), last);
  return `${pad(year, 4)}-${pad(mo)}-${pad(d)}`;
}

/**
 * The next `count` things in the year's round on or after `today`: the eight
 * holidays and, when `familyDay` is given, My Family Day. Each has its date.
 */
export function roundFrom(today: string, hemisphere: Hemisphere = "N", opts: { familyDay?: string; lon?: DayAt; count?: number } = {}): RoundEntry[] {
  const year = Number(today.slice(0, 4));
  const all: RoundEntry[] = [];
  for (const y of [year, year + 1]) {
    for (const h of holidaysOf(y, hemisphere, opts.lon)) all.push({ id: h.id, name: h.name, date: h.date, holiday: h });
    if (opts.familyDay) all.push({ id: `family-day-${y}`, name: "My Family Day", date: familyDayOn(opts.familyDay, y), familyDay: true });
  }
  const upcoming = all.filter((e) => e.date >= today).sort((a, b) => a.date.localeCompare(b.date) || Number(!!a.familyDay) - Number(!!b.familyDay));
  const per = 8 + (opts.familyDay ? 1 : 0);
  return upcoming.slice(0, opts.count ?? per);
}

/** The next of the eight holidays on or after `today`, and how many days away it is (0 is today). */
export function nextHoliday(today: string, hemisphere: Hemisphere = "N", lon?: DayAt): { holiday: YearHoliday; daysAway: number } {
  const year = Number(today.slice(0, 4));
  const list = [...holidaysOf(year, hemisphere, lon), ...holidaysOf(year + 1, hemisphere, lon)];
  const holiday = list.find((h) => h.date >= today) ?? list[list.length - 1];
  return { holiday, daysAway: daysBetween(today, holiday.date) };
}

/** The season it is on a day, counted from the sun days, and flipped in the southern hemisphere. */
export function seasonOn(today: string, hemisphere: Hemisphere = "N", lon?: DayAt): Season {
  const year = Number(today.slice(0, 4));
  const ev = events(year, hemisphere);
  let k = ev[0].k;
  for (const e of ev) {
    if (dayOf(e.ms, lon) <= today) k = e.k;
    else break;
  }
  return SEASONS[k];
}

/** "in 12 days", "tomorrow", "today" */
export function awayWords(days: number): string {
  if (days <= 0) return "today";
  if (days === 1) return "tomorrow";
  return `in ${days} days`;
}
