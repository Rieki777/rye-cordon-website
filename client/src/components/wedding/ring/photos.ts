/*
 * The small pure rules behind photos in the journal and the page for each
 * tree: which notes carry a photo, how the photos of one tree fall into years
 * (the "one photo a year" row), how long a tree has stood, and how its crown
 * grows. Kept apart from the screens so a test can run them without a
 * browser. No network, no em dashes.
 */

import { stampWords } from "./helpers";
import { crownAt, matureCrown } from "@shared/wedding/geometry";
import { YEARS, type Item, type Journal, type Years } from "@shared/wedding/types";

export const PHOTO = {
  /** the long side of a photo after the phone has made it smaller */
  maxPx: 1600,
  /** the kind line over the add-a-note form: it asks, and never requires */
  kind: "Add a photo if you like. Before anything is planted is a fine time for the first one. A note needs no photo.",
  kindLand: "Add a photo if you like, from the first day. Before anything is planted is a fine time for the first one. A note needs no photo.",
  library: "Choose a photo",
  camera: "Take a photo",
  change: "Choose another",
  remove: "Leave the photo out",
  sending: "Getting your photo ready",
  notPicture: "That file did not open as a photo. Please try another.",
  refused: "The photo could not be sent just now. You can still add the note without it.",
  full: "This design holds as many photos as it can. You can still add the note without one, or remove an older photo to make room.",
};

/** the year a note was written, from its stamp */
export const yearOf = (iso: string): number => {
  const y = Number(iso.slice(0, 4));
  return Number.isFinite(y) && y > 1000 ? y : 0;
};

/** "June 12, 2027" for a note, so notes from different years read apart */
export const stampLong = (iso: string): string => {
  const d = stampWords(iso);
  const y = yearOf(iso);
  return d && y ? `${d}, ${y}` : d;
};

/** the notes that carry a photo, oldest first */
export const withPhotos = (notes: Journal[]): Journal[] => notes.filter((n) => n.photo).sort((a, b) => a.createdAt.localeCompare(b.createdAt));

/** one tree's notes, oldest first */
export const notesOf = (journal: Journal[], itemId: string): Journal[] => journal.filter((j) => j.itemId === itemId).sort((a, b) => a.createdAt.localeCompare(b.createdAt));

/** the notes about the whole land (no tree), oldest first */
export const landNotes = (journal: Journal[]): Journal[] => journal.filter((j) => !j.itemId).sort((a, b) => a.createdAt.localeCompare(b.createdAt));

export interface YearTile {
  year: number;
  /** the newest note with a photo from this year, or none for an empty year */
  note?: Journal;
}

/**
 * The "one photo a year" row: every year from `from` to `to`, each with the
 * newest photo of that year. A photo from outside the range stretches the
 * range so nothing is ever left out. Oldest year first.
 */
export function yearRow(notes: Journal[], from: number, to: number): YearTile[] {
  const photos = withPhotos(notes);
  let lo = from;
  let hi = Math.max(from, to);
  for (const n of photos) {
    const y = yearOf(n.createdAt);
    if (y && y < lo) lo = y;
    if (y > hi) hi = y;
  }
  const out: YearTile[] = [];
  for (let y = lo; y <= hi; y++) {
    const inYear = photos.filter((n) => yearOf(n.createdAt) === y);
    out.push({ year: y, ...(inYear.length ? { note: inYear[inYear.length - 1] } : {}) });
  }
  return out;
}

/** the year a tree went into the ground: the day's date when it was planted, else nothing */
export function plantedYear(planted: boolean, dayDate: string | undefined): number | undefined {
  if (!planted) return undefined;
  const y = Number(/^(\d{4})-/.exec(dayDate ?? "")?.[1]);
  return Number.isFinite(y) && y > 1000 ? y : undefined;
}

/** whole years a tree has stood, never below 0 */
export const ageYears = (planted: number | undefined, nowYear: number): number | undefined => (planted === undefined ? undefined : Math.max(0, nowYear - planted));

/**
 * The first year the row starts from: the planting year, else the first
 * note's year, else the year of the wedding or planting day when that day is
 * still to come (a 2027 wedding never shows an empty 2026), else this year.
 */
export function rowStart(planted: number | undefined, notes: Journal[], nowYear: number, dayYear?: number): number {
  if (planted !== undefined) return Math.min(planted, nowYear);
  const first = notes.map((n) => yearOf(n.createdAt)).filter(Boolean).sort((a, b) => a - b)[0];
  if (first) return Math.min(first, nowYear);
  return dayYear !== undefined && dayYear > nowYear ? dayYear : nowYear;
}

/** the year of a day written as "2027-06-12", or nothing */
export function yearOfDay(ymd: string | undefined): number | undefined {
  const y = Number(/^(\d{4})-/.exec(ymd ?? "")?.[1]);
  return Number.isFinite(y) && y > 1000 ? y : undefined;
}

export interface Growth {
  years: Years;
  crownM: number;
}

/** the crown at each stop of the map's year slider, for a plant. Empty for anything that is not a plant. */
export function growth(item: Item): Growth[] {
  if (!matureCrown(item)) return [];
  return YEARS.map((years) => ({ years, crownM: crownAt(item, years) }));
}

/** the stop on the slider a tree of this age has reached: the largest stop at or under its age */
export function stopFor(age: number): Years {
  let at: Years = 0;
  for (const y of YEARS) if (y <= age) at = y;
  return at;
}

/** "2 m", "0.6 m" */
export const meters = (m: number): string => `${Math.round(m * 10) / 10} m`;

/** "1 year", "5 years" */
export const yearsWords = (n: number): string => (n === 1 ? "1 year" : `${n} years`);

/** the names of the people bringing a plant: live claims only, each name once */
export function bringersOf(claims: { itemId: string; name?: string; pending?: boolean }[], itemId: string): { names: string[]; count: number } {
  const mine = claims.filter((c) => c.itemId === itemId && !c.pending);
  const names = Array.from(new Set(mine.map((c) => c.name?.trim()).filter((n): n is string => !!n)));
  return { names, count: mine.length };
}
