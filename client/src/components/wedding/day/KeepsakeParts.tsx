/*
 * What goes into the keepsake book, worked out from a partner's view without
 * drawing anything, so a test can read it. The book is made from everyone's
 * contributions, but nothing private ever goes in: no private note, no kin,
 * no optional teaching, no email address. "Our words" go in only when the
 * partners tick them. Each section is listed only when there is something to
 * show, and a section left unticked is left out of the book.
 */

import { itemName } from "@shared/wedding/geometry";
import { handsFor } from "@/components/wedding/circle/helpers";
import { dayWords, isCare } from "@shared/wedding/dayWords";
import { coupleTitle, noteBy, namingKind } from "@shared/wedding/terms";
import { loveTelling } from "@shared/wedding/love/story";
import { VOW_PARTS, type Journal, type Seat, type View, type VowPart } from "@shared/wedding/types";
import { clockTime, longDate, printName, scrub, scrubLines } from "./logic";

export type KeepsakeId = "cover" | "map" | "met" | "households" | "brought" | "rhymes" | "songs" | "journal" | "words" | "closing";

export interface KeepsakeSection {
  id: KeepsakeId;
  title: string;
  hint: string;
  /** how many things it holds, when that reads well */
  count?: number;
  /** ticked at first. "Our words" starts unticked: the partners tick them in. */
  defaultOn: boolean;
}

export interface KeepsakeVows {
  seat: Seat;
  parts: { part: VowPart; text: string }[];
  /** first words of their own: what they said when they chose each other */
  first?: string;
}

export interface KeepsakeEntry {
  id: string;
  /** a printed name, never an address */
  name: string;
  /** the tree or place it is about, or "The whole land" */
  about: string;
  when: string;
  text: string;
  photo?: { id: string; w: number; h: number };
}

export interface KeepsakeData {
  land: boolean;
  /** "The wedding day", "The day" for a couple already together, or "The planting day" */
  dayName: string;
  heading: string;
  /** a couple's names alone, for the cover and the signature. A land design signs with its own name. */
  names: string;
  when: string;
  place: string;
  met: string;
  /** what the couple said to each household, in their words, for the households they chose to keep in */
  households: { id: string; name: string; praise: string; opened: boolean }[];
  brought: { key: string; title: string; rows: { name: string; what: string }[] }[];
  rhymes: { id: string; name: string; text: string }[];
  songs: { id: string; title: string }[];
  /** the notes with no photo, then the notes with one, each oldest first */
  notes: KeepsakeEntry[];
  photos: KeepsakeEntry[];
  words: KeepsakeVows[];
  closing: string;
}

const day = (iso: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? longDate(`${m[1]}-${m[2]}-${m[3]}`, false) : "";
};

const clean = (s: string | undefined) => scrub(s).trim();

/** `leftOut` is the households the couple took out of the book. They stay in "what everyone brought" by the name their friends gave. */
export function keepsakeData(view: View, leftOut: readonly string[] = []): KeepsakeData {
  const { plan, circle, day: theDay, after } = view;
  const w = dayWords(plan);
  const items = new Map(plan.items.map((i) => [i.id, i]));
  const household = new Map(circle.households.map((h) => [h.id, h]));

  const met = w.land ? "" : scrubLines(loveTelling(plan));

  const households = circle.households
    .filter((h) => !leftOut.includes(h.id))
    .map((h) => ({ id: h.id, name: printName(h.name), praise: scrubLines(h.praise), opened: !!h.openedAt }))
    .filter((h) => h.praise);

  // what everyone brought, grouped by household: the trees, the feast, the gazebo and the days of work
  const groups = new Map<string, { key: string; title: string; rows: { name: string; what: string }[] }>();
  // lane TRUST: one person who brings two stretches of one row is one line
  const named = new Set<string>();
  for (const c of circle.claims) {
    if (c.pending) continue;
    const once = `${c.who ?? c.id}|${c.itemId}`;
    if (named.has(once)) continue;
    named.add(once);
    const item = items.get(c.itemId);
    // care after a birth is the household's own, and has no page in a book that is passed around
    if (!item || isCare(item)) continue;
    const hh = c.householdId ? household.get(c.householdId) : undefined;
    const key = hh ? hh.id : c.byCouple ? "couple" : "others";
    const title = hh ? printName(hh.name) : c.byCouple ? clean(w.host) || "Us" : "Friends and family";
    const g = groups.get(key) ?? { key, title, rows: [] };
    const what = clean(item.label) || itemName(item, namingKind(plan));
    const hands = item.role === "work" ? circle.claims.filter((o) => !o.pending && `${o.who ?? o.id}|${o.itemId}` === once).reduce((n, o) => n + o.qty, 0) : 0;
    g.rows.push({ name: printName(c.name), what: hands ? handsFor(what, hands) : what });
    groups.set(key, g);
  }
  const order = (k: string) => (k === "couple" ? 0 : k === "others" ? 2 : 1);
  const brought = Array.from(groups.values()).sort((a, b) => order(a.key) - order(b.key) || a.title.localeCompare(b.title));

  const rhymes = circle.rhymes.filter((r) => !r.hidden).map((r) => ({ id: r.id, name: printName(r.name), text: scrubLines(r.text) })).filter((r) => r.text);
  const songs = circle.songs.map((s) => ({ id: s.id, title: clean(s.title) })).filter((s) => s.title);

  // a note between the two partners never goes in, and neither does a note that says nothing once scrubbed
  const entry = (j: Journal): KeepsakeEntry => {
    const item = j.itemId ? items.get(j.itemId) : undefined;
    return {
      id: j.id,
      name: j.by === "partner" && plan.kind === "land" ? scrub(noteBy(plan, j)) : printName(j.name),
      about: item ? clean(item.label) || itemName(item, namingKind(plan)) : "The whole land",
      when: day(j.createdAt),
      text: scrubLines(j.text),
      ...(j.photo ? { photo: { ...j.photo } } : {}),
    };
  };
  const shared = after.journal.filter((j) => !j.private).slice().sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const notes = shared.filter((j) => !j.photo).map(entry).filter((e) => e.text);
  const photos = shared.filter((j) => j.photo).map(entry);

  const words: KeepsakeVows[] = [];
  const seats: Seat[] = plan.settings.speakers[0] === "b" ? ["b", "a"] : ["a", "b"];
  for (const seat of seats) {
    const vows = plan.couple.seats[seat].vows;
    const parts = VOW_PARTS.filter((p) => vows?.[p]?.trim()).map((part) => ({ part, text: vows?.[part]?.trim() ?? "" }));
    const first = plan.couple.seats[seat].ownWords?.trim();
    if (parts.length || first) words.push({ seat, parts, ...(first ? { first } : {}) });
  }

  const date = longDate(theDay.date);
  return {
    land: w.land,
    dayName: w.dayName,
    heading: clean(w.heading),
    names: clean(w.land ? w.heading : coupleTitle(plan)),
    when: [date, clockTime(theDay.time)].filter(Boolean).join(", "),
    place: clean(theDay.placeName),
    met,
    households,
    brought,
    rhymes,
    songs,
    notes,
    photos,
    words,
    closing: "These trees are in the ground, and this land is begun, because of the people in this book. Thank you.",
  };
}

/** The sections this view could print: only the ones with something to show. A land design is never offered "how we met". */
export function keepsakeSections(view: View): KeepsakeSection[] {
  if (view.role !== "partner") return [];
  const d = keepsakeData(view);
  const out: KeepsakeSection[] = [
    { id: "cover", title: "The cover", hint: "The name, the date and the place.", defaultOn: true },
    { id: "map", title: "The map", hint: "The land in ink, every spot numbered.", defaultOn: true },
  ];
  const add = (s: KeepsakeSection, show: boolean) => {
    if (show) out.push(s);
  };
  add({ id: "met", title: "How we met", hint: "The story you wrote for yourselves. It is only here if you tick it, and no one else has been sent it.", defaultOn: false }, !!d.met);
  add({ id: "households", title: "What we said to each household", hint: "Your words to each household, with its name over them. You can leave any household out.", count: d.households.length, defaultOn: true }, d.households.length > 0);
  add({ id: "brought", title: "What everyone brought", hint: "Grouped by household.", count: d.brought.reduce((n, g) => n + g.rows.length, 0), defaultOn: true }, d.brought.length > 0);
  add({ id: "rhymes", title: "The rhymes", hint: "The ones guests wrote for the festivities.", count: d.rhymes.length, defaultOn: true }, d.rhymes.length > 0);
  add({ id: "songs", title: "The songs", hint: "The titles, with no links.", count: d.songs.length, defaultOn: true }, d.songs.length > 0);
  add({ id: "journal", title: "The journal and its photos", hint: "Notes from the day and after, two photos to a page.", count: d.notes.length + d.photos.length, defaultOn: true }, d.notes.length + d.photos.length > 0);
  add({ id: "words", title: "Our words", hint: "What each of you wrote to say. Only if you tick it.", defaultOn: false }, d.words.length > 0);
  out.push({ id: "closing", title: "A closing page", hint: "A thank you.", defaultOn: true });
  return out;
}

/** The sections that are ticked in, in book order. `choice` holds only what a person changed. */
export function keepsakeOn(view: View, choice: Partial<Record<KeepsakeId, boolean>>): Record<KeepsakeId, boolean> {
  const on = Object.fromEntries(
    (["cover", "map", "met", "households", "brought", "rhymes", "songs", "journal", "words", "closing"] as KeepsakeId[]).map((id) => [id, false]),
  ) as Record<KeepsakeId, boolean>;
  for (const s of keepsakeSections(view)) on[s.id] = choice[s.id] ?? s.defaultOn;
  return on;
}

/** how many photos the ticked book needs to load before it prints */
/** the households whose words could go in the book, each with its name and whether it has opened its invitation */
export const keepsakeHouseholds = (view: View) => keepsakeData(view).households;

export const photosNeeded = (view: View, on: Record<KeepsakeId, boolean>): number => (on.journal ? keepsakeData(view).photos.length : 0);
