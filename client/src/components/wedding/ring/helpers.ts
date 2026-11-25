/*
 * Small plain helpers for the second ring: where a partner's drafts are kept
 * on their own phone, how dates are written in words, and the few counts the
 * eve and the living map put into sentences. None of it touches the network.
 */

import { plantById } from "@shared/wedding/plants";
import { ROLE_KIND, LIMITS, type Item, type Season, type Seat } from "@shared/wedding/types";

/* ---------------- what stays on this phone ---------------- */

/** The three calls of the browser's storage that we use. A test can hand in its own. */
export interface TextStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** The browser's storage, or null when there is none or it is blocked. */
export function defaultStore(): TextStore | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

export const draftKey = (planId: string, seat: Seat) => `wr-reflect-${planId}-${seat}`;
export const nameKey = (planId: string) => `wr-name-${planId}`;

const CONDITION_ID = /^[1-7]$/;

/** The drafts saved under `key`, or nothing when the store is blocked or holds something odd. */
export function readDraft(key: string, store: TextStore | null = defaultStore()): Record<string, string> {
  try {
    const raw = store?.getItem(key);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [id, text] of Object.entries(parsed)) {
      if (CONDITION_ID.test(id) && typeof text === "string") out[id] = text.slice(0, LIMITS.answer);
    }
    return out;
  } catch {
    return {};
  }
}

/** Save the drafts. Returns false when the store would not take them (nothing is remembered then). */
export function writeDraft(key: string, drafts: Record<string, string>, store: TextStore | null = defaultStore()): boolean {
  try {
    if (!store) return false;
    if (Object.values(drafts).every((t) => t === "")) store.removeItem(key);
    else store.setItem(key, JSON.stringify(drafts));
    return true;
  } catch {
    return false;
  }
}

/** What is sent when a partner shares: only conditions that have words, trimmed. */
export function cleanAnswers(drafts: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const id of Object.keys(drafts).sort()) {
    const t = drafts[id]?.trim();
    if (CONDITION_ID.test(id) && t) out[id] = t.slice(0, LIMITS.answer);
  }
  return out;
}

export function readName(planId: string, store: TextStore | null = defaultStore()): string {
  try {
    return (store?.getItem(nameKey(planId)) ?? "").slice(0, LIMITS.name);
  } catch {
    return "";
  }
}

export function writeName(planId: string, name: string, store: TextStore | null = defaultStore()): void {
  try {
    store?.setItem(nameKey(planId), name.slice(0, LIMITS.name));
  } catch {
    /* a blocked store just means the name is not remembered */
  }
}

/* ---------------- dates in words ---------------- */

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** "2027-02-27" as "Saturday, February 27". Anything that is not a real date comes back as it was. */
export function dayWords(ymd: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return ymd;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return ymd;
  return `${WEEKDAYS[dt.getUTCDay()]}, ${MONTHS[mo - 1]} ${d}`;
}

/** "08-29" as "August 29". */
export function monthDay(mmdd: string): string {
  const m = /^(\d{2})-(\d{2})$/.exec(mmdd);
  if (!m) return mmdd;
  const [mo, d] = [Number(m[1]), Number(m[2])];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return mmdd;
  return `${MONTHS[mo - 1]} ${d}`;
}

/** "06:10" as "6:10 AM". */
export function timeWords(hm: string): string {
  const m = /^(\d{2}):(\d{2})$/.exec(hm);
  if (!m) return hm;
  const h = Number(m[1]);
  if (h > 23 || Number(m[2]) > 59) return hm;
  return `${h % 12 === 0 ? 12 : h % 12}:${m[2]} ${h < 12 ? "AM" : "PM"}`;
}

/** The day a note was written, on the reader's own calendar: "June 12". */
export function stampWords(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "";
  return `${MONTHS[dt.getMonth()]} ${dt.getDate()}`;
}

/* ---------------- sentences and groups ---------------- */

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The morning's count in one plain sentence. */
export function countSentence(c: { day: number; later: number; fence: number }): string {
  if (c.day === 0) {
    return c.later > 0 ? `Nothing is set for the morning yet. ${plural(c.later, "plant")} wait for a later season.` : "Nothing is set for the morning yet.";
  }
  let s = `${plural(c.day, "plant")} ${c.day === 1 ? "goes" : "go"} into the ground on the morning`;
  if (c.fence > 0) s += `, ${c.fence} of them along the fence`;
  s += ".";
  if (c.later > 0) s += ` ${c.later} more ${c.later === 1 ? "waits" : "wait"} for a later season.`;
  return s;
}

export interface Round {
  round: string;
  items: Item[];
  /** plants, counting each item's quantity */
  plants: number;
}

/** The plantings still to come, grouped by their round name, in the order the rounds first appear. */
export function groupLater(items: Item[]): Round[] {
  const groups = new Map<string, Round>();
  for (const it of items) {
    if (it.when !== "later") continue;
    const name = it.round?.trim() || "Later";
    let g = groups.get(name);
    if (!g) groups.set(name, (g = { round: name, items: [], plants: 0 }));
    g.items.push(it);
    if (ROLE_KIND[it.role] === "plant") g.plants += it.qty;
  }
  return Array.from(groups.values());
}

/** The items planted on the wedding day, the ones the living map counts (the same ones "plant all" marks). */
export const dayPlantings = (items: Item[]): Item[] => items.filter((i) => i.when === "day" && (ROLE_KIND[i.role] === "plant" || ROLE_KIND[i.role] === "place"));

/** A name with its first letter in capitals, for the start of a sentence ("the Goddess" becomes "The Goddess"). */
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** A link is shown only when it is a plain web address. */
export function safeUrl(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : null;
  } catch {
    return null;
  }
}

/* ---------------- the year and the days after ---------------- */

/** Today as YYYY-MM-DD on this phone's own calendar. */
export function todayYmd(now: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

/** "Saturday, March 20, 2027": a day with its year, for the dates of the holidays. */
export function dayYear(ymd: string): string {
  const words = dayWords(ymd);
  return words === ymd ? ymd : `${words}, ${ymd.slice(0, 4)}`;
}

export interface GatheringDraft {
  date: string;
  title: string;
  note: string;
}

/** What "Call a gathering for this" puts in the form: the day, the holiday's name and one line to start the note. */
export function gatheringFromHoliday(h: { name: string; date: string; text: string }): GatheringDraft {
  const first = h.text.split(/(?<=\.)\s/)[0] ?? h.text;
  return { date: h.date, title: h.name.slice(0, LIMITS.name), note: first.slice(0, LIMITS.note) };
}

/** Whether the care cards are shown, kept in this browser only. Off unless it says so. */
export const careKey = (planId: string, seat: Seat) => `wr-care-${planId}-${seat}`;

export function readCare(key: string, store: TextStore | null = defaultStore()): boolean {
  try {
    return store?.getItem(key) === "on";
  } catch {
    return false;
  }
}

export function writeCare(key: string, on: boolean, store: TextStore | null = defaultStore()): boolean {
  try {
    if (!store) return false;
    if (on) store.setItem(key, "on");
    else store.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

export interface RipeItem {
  name: string;
  qty: number;
  keeps: boolean;
}

/** The plants in a design that give food in a season, by their names on the plan, with how many of each. */
export function ripeNow(items: Item[], season: Season): RipeItem[] {
  const out = new Map<string, RipeItem>();
  for (const it of items) {
    if (ROLE_KIND[it.role] !== "plant") continue;
    const p = plantById(it.plantId);
    if (!p || !p.harvest.includes(season)) continue;
    const name = it.label?.trim() || p.name;
    const got = out.get(name);
    if (got) got.qty += it.qty;
    else out.set(name, { name, qty: it.qty, keeps: p.keeps });
  }
  return Array.from(out.values()).sort((a, b) => a.name.localeCompare(b.name));
}
