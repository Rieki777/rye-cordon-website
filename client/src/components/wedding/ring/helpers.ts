/*
 * Small plain helpers for the second ring: where a partner's drafts are kept
 * on their own phone, how dates are written in words, and the few counts the
 * eve and the living map put into sentences. None of it touches the network.
 */

import { num } from "@/components/wedding/kit/num";
import { sortRounds, type RoundClock } from "@shared/wedding/dayWords";
import { itemName } from "@shared/wedding/geometry";
import { plantById, type RulingId } from "@shared/wedding/plants";
import { RULING_BODIES } from "@shared/wedding/ruling";
import type { Step } from "@shared/wedding/steps";
import { ROLE_KIND, LIMITS, isLine, type AddonId, type Item, type Journal, type Plan, type PlanKind, type Point, type Season, type Seat } from "@shared/wedding/types";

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

/** where the circle's gift pages keep the name a guest gave (`useRememberedName` in circle/ui.tsx) */
export const GIFT_NAME_KEY = "wr-guest-name";

export function readName(planId: string, store: TextStore | null = defaultStore()): string {
  try {
    // the name given on a gift page (the circle keeps it under its own key) serves here too, so nobody types it twice
    return (store?.getItem(nameKey(planId)) || store?.getItem(GIFT_NAME_KEY) || "").slice(0, LIMITS.name);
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

/** What the festivities say once a gathering is on the schedule: "Added to the schedule: The brook game, Saturday, June 12." */
export function addedLine(g: { title: string; date: string }): string {
  return `Added to the schedule: ${g.title}, ${dayWords(g.date)}.`;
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

const plural = (n: number, one: string, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;

/** The morning's count in one plain sentence. */
export function countSentence(c: { day: number; later: number; fence: number }): string {
  if (c.day === 0) {
    return c.later > 0 ? `Nothing is set for the morning yet. ${plural(c.later, "plant")} wait for a later season.` : "Nothing is set for the morning yet.";
  }
  let s = `${plural(c.day, "plant")} ${c.day === 1 ? "goes" : "go"} into the ground on the morning`;
  if (c.fence > 0) s += `, ${num(c.fence)} of them along the fence`;
  s += ".";
  if (c.later > 0) s += ` ${num(c.later)} more ${c.later === 1 ? "waits" : "wait"} for a later season.`;
  return s;
}

export interface Round {
  round: string;
  items: Item[];
  /** plants, counting each item's quantity */
  plants: number;
}

/** The plantings still to come, grouped by their round name: in the order they come when a clock is given, else as the rounds first appear. */
export function groupLater(items: Item[], clock?: RoundClock): Round[] {
  const groups = new Map<string, Round>();
  for (const it of items) {
    if (it.when !== "later") continue;
    const name = it.round?.trim() || "A later season";
    let g = groups.get(name);
    if (!g) groups.set(name, (g = { round: name, items: [], plants: 0 }));
    g.items.push(it);
    if (ROLE_KIND[it.role] === "plant") g.plants += it.qty;
  }
  const out = Array.from(groups.values());
  return clock ? sortRounds(out, (g) => g.round, clock) : out;
}

/** "3 plantings", "3 plantings and 2 places", "2 places and 1 other thing": a creek or an owl box is a place, never a planting. */
export function kindsWords(items: Pick<Item, "role">[], plantsAside?: number): string {
  const plantings = items.filter((i) => ROLE_KIND[i.role] === "plant").length;
  const places = items.filter((i) => ROLE_KIND[i.role] === "place").length;
  const others = items.length - plantings - places;
  const parts: string[] = [];
  if (plantings) parts.push(plantsAside !== undefined ? `${plural(plantings, "planting")} (${plural(plantsAside, "plant")})` : plural(plantings, "planting"));
  if (places) parts.push(plural(places, "place"));
  if (others) parts.push(plural(others, parts.length ? "other thing" : "thing"));
  if (!parts.length) return plural(0, "planting");
  return parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

/**
 * What a later round holds, counting only plants as plants: "3 plantings (40
 * plants)", "1 planting (6 plants) and 5 places".
 */
export const roundWords = (g: Round): string => kindsWords(g.items, g.plants);

/**
 * How much of the day is in the ground, plantings and places told apart:
 * "3 plantings are in the ground", "3 plantings are in the ground and 1 place
 * is done", or "" when nothing is yet.
 */
export function groundWords(items: Pick<Item, "id" | "role">[], ground: Set<string>): string {
  const inGround = items.filter((i) => ground.has(i.id));
  const plantings = inGround.filter((i) => ROLE_KIND[i.role] === "plant").length;
  const places = inGround.length - plantings;
  const parts: string[] = [];
  if (plantings) parts.push(`${plural(plantings, "planting")} ${plantings === 1 ? "is" : "are"} in the ground`);
  if (places) parts.push(`${plural(places, "place")} ${places === 1 ? "is" : "are"} done`);
  return parts.join(" and ");
}

/**
 * The ids in the ground. For a wedding, what the day marked planted. A land
 * design also counts every plant a partner marked "in the ground" on its way
 * to the land (`growing`), so a design with no planting day still grows.
 */
export function inGroundIds(plan: Pick<Plan, "kind" | "items">, planted: string[]): string[] {
  if (plan.kind !== "land") return planted;
  const ids = new Set(planted);
  for (const i of plan.items) if (i.growing === "ground" && ROLE_KIND[i.role] === "plant") ids.add(i.id);
  return Array.from(ids);
}

/** Is this item in the ground: planted on the day, or, on a land design, marked in the ground by a partner. */
export const isInGround = (plan: Pick<Plan, "kind">, item: Pick<Item, "id" | "role" | "growing">, planted: string[]): boolean =>
  planted.includes(item.id) || (plan.kind === "land" && item.growing === "ground" && ROLE_KIND[item.role] === "plant");

/** The items planted on the wedding day, the ones the living map counts (the same ones "plant all" marks). */
export const dayPlantings = (items: Item[]): Item[] => items.filter((i) => i.when === "day" && (ROLE_KIND[i.role] === "plant" || ROLE_KIND[i.role] === "place"));

/** A name with its first letter in capitals, for the start of a sentence ("the Goddess" becomes "The Goddess"). */
export { cap } from "../kit/cap";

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
  const first = h.text.match(/^[\s\S]*?\.(?=\s)/)?.[0] ?? h.text;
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

/* ---------------- notes just for the two partners ---------------- */

/** A note kept just for the two partners: always sent with `private: true`, so a household, a guest or an elder is never sent it. */
export function keepStep(prefix: string, body: string, itemId?: string): Extract<Step, { step: "journal.add" }> {
  const text = `${prefix} ${body.replace(/\s+/g, " ").trim()}`.trim().slice(0, LIMITS.note);
  return { step: "journal.add", text, private: true, ...(itemId ? { itemId } : {}) };
}

/** The private notes that begin with a card's own words, oldest first. */
export function keptNotes(journal: Journal[], prefix: string): Journal[] {
  return journal.filter((j) => j.private && j.text.startsWith(prefix)).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/** What a note says after the card's own words. */
export const afterPrefix = (note: Journal, prefix: string): string => note.text.slice(prefix.length).trim();

/** Whether the child cards are on: the teaching of a tree for each child, or of welcoming a child, is on. */
export const childCardsOn = (addons: Partial<Record<AddonId, boolean>> | undefined): boolean => !!addons?.["child-tree"] || !!addons?.conception;

/** The plants and places a note can be kept on, by name. Lines (paths, creeks) and gifts are left out. */
export function noteTargets(items: Item[], kind: PlanKind | undefined): { id: string; name: string; item: Item }[] {
  return items
    .filter((i) => (ROLE_KIND[i.role] === "plant" || ROLE_KIND[i.role] === "place") && !isLine(i.role))
    .map((i) => ({ id: i.id, name: i.label?.trim() || itemName(i, kind ?? "wedding"), item: i }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** A plant's name on the plan, with the child it is for when its name does not already say so. */
export function treeName(item: Item, kind: PlanKind | undefined): string {
  const name = item.label?.trim() || itemName(item, kind ?? "wedding");
  const child = item.childName?.trim();
  return child && !name.toLowerCase().includes(child.toLowerCase()) ? `${name}, for ${child}` : name;
}

/* ---------------- the ruling bodies of plants ---------------- */

export interface RuledPlant {
  /** the name on the plan */
  name: string;
  qty: number;
  /** the plant of the story or the herbal it is */
  as: string;
}

const hasWord = (text: string, w: string) => new RegExp(`(^|[^a-z])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^a-z])`).test(text);

/** The plants on a plan that belong to each ruling body, by the names the plan gives them. */
export function ruledPlants(items: Item[]): Record<RulingId, RuledPlant[]> {
  const out: Record<RulingId, RuledPlant[]> = { sun: [], moon: [], mercury: [], venus: [], mars: [], jupiter: [], saturn: [] };
  for (const it of items) {
    if (ROLE_KIND[it.role] !== "plant") continue;
    const p = plantById(it.plantId);
    const name = it.label?.trim() || it.custom?.name?.trim() || p?.name || "";
    const text = [p?.name, p?.latin, it.label, it.custom?.name].filter(Boolean).join(" | ").toLowerCase();
    if (!text) continue;
    // a plant of our library carries its body itself (the same data as the tags); only a plant from elsewhere is read by its names
    if (p) {
      if (p.ruling) {
        const list = out[p.ruling];
        const got = list.find((r) => r.name === name);
        if (got) got.qty += it.qty;
        else list.push({ name, qty: it.qty, as: RULING_BODIES.find((b) => b.id === p.ruling)?.plants.find((x) => x.match.some((w) => hasWord(p.name.toLowerCase(), w)))?.name ?? p.name });
      }
      continue;
    }
    let found = false;
    for (const body of RULING_BODIES) {
      if (found) break;
      for (const plant of body.plants) {
        if (plant.not?.some((w) => text.includes(w))) continue;
        if (!plant.match.some((w) => hasWord(text, w))) continue;
        const list = out[body.id];
        const got = list.find((r) => r.name === name);
        if (got) got.qty += it.qty;
        else list.push({ name, qty: it.qty, as: plant.name });
        found = true;
        break;
      }
    }
  }
  return out;
}

/* ---------------- plants to show first ---------------- */

export interface ShowFirst {
  familyTree?: Item;
  childTrees: Item[];
  nearestFruit?: Item;
  inBloom?: Item;
}

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * Plants in this design to walk a child to, in no order: the family tree, each
 * child's tree, the fruit nearest the house (or the gate, or the family tree),
 * and a flower in bloom in this season. Drawn only from the design's own plants.
 */
export function showFirst(plan: Pick<Plan, "items" | "land">, season: Season): ShowFirst {
  const plants = plan.items.filter((i) => ROLE_KIND[i.role] === "plant" && i.at);
  const family = plants.find((i) => i.role === "family-tree");
  const home = plan.items.find((i) => i.role === "house" && i.at)?.at ?? plan.land.gate;
  const fruiting = plants
    .filter((i) => {
      const p = plantById(i.plantId);
      return !!p && (p.harvest.length > 0 || !!p.colors.fruitSeason);
    })
    .sort((a, b) => dist(a.at!, home) - dist(b.at!, home));
  const blooming = plants.find((i) => plantById(i.plantId)?.colors.blossomSeason === season);
  return {
    ...(family ? { familyTree: family } : {}),
    childTrees: plants.filter((i) => i.role === "child-tree" || !!i.childName),
    ...(fruiting[0] ? { nearestFruit: fruiting[0] } : {}),
    ...(blooming ? { inBloom: blooming } : {}),
  };
}
