/*
 * The wedding day's small pure rules: who reads which line, whose turn it is,
 * how long is left, how a date reads, and which guest cards to print. Kept
 * apart from the screens so they can be tested without a browser. No em dashes.
 */

import { num } from "@/components/wedding/kit/num";
import { itemName } from "@shared/wedding/geometry";
import { plantById, plantShort } from "@shared/wedding/plants";
import { layerOf, rowShares, speechLines, speechMinutes, spotNumbers, walkTo, type ClaimLike, type SpeechLine } from "@shared/wedding/land";
import { laterRounds, roundName, seedCardLine, seedKind } from "@shared/wedding/dayWords";
import { who, namingKind } from "@shared/wedding/terms";
import { onePerPerson } from "@shared/wedding/claimants";
import type { Day, Item, ItemRole, Layer, Plan, Season, Seat } from "@shared/wedding/types";
import { ROLE_KIND, layerInfo } from "@shared/wedding/types";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** "Saturday, March 13, 2027" from "2027-03-13". Empty when there is no valid date. */
export function longDate(ymd: string | undefined, weekday = true): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd ?? "");
  if (!m) return "";
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return "";
  const wd = WEEKDAYS[new Date(Date.UTC(y, mo - 1, d)).getUTCDay()];
  return `${weekday ? `${wd}, ` : ""}${MONTHS[mo - 1]} ${d}, ${y}`;
}

/** "6:10 AM" from "06:10". */
export function clockTime(hm: string | undefined): string {
  const m = /^(\d{2}):(\d{2})$/.exec(hm ?? "");
  if (!m) return "";
  const h = Number(m[1]);
  if (h > 23 || Number(m[2]) > 59) return "";
  return `${h % 12 === 0 ? 12 : h % 12}:${m[2]} ${h < 12 ? "AM" : "PM"}`;
}

/** "Saturday, March 13, 2027, 6:10 AM", with whatever is known. */
export function whenText(day: Pick<Day, "date" | "time">): string {
  return [longDate(day.date), clockTime(day.time)].filter(Boolean).join(", ");
}

/** The season a date falls in for the land's hemisphere (for the map's colors). */
export function seasonOf(ymd: string | undefined, hemisphere: "N" | "S"): Season {
  const m = /^\d{4}-(\d{2})-/.exec(ymd ?? "");
  const month = m ? Number(m[1]) : 4;
  const north: Season = month >= 3 && month <= 5 ? "spring" : month >= 6 && month <= 8 ? "summer" : month >= 9 && month <= 11 ? "autumn" : "winter";
  if (hemisphere === "N") return north;
  return ({ spring: "autumn", summer: "winter", autumn: "spring", winter: "summer" } as const)[north];
}

/** Who reads line `index`: the speakers take turns. `shift` lets the reader pass the turn by hand. */
export function speakerFor(speakers: Seat[], index: number, shift = 0): Seat {
  const list: Seat[] = speakers.length ? speakers : ["a"];
  return list[(((index + shift) % list.length) + list.length) % list.length];
}

/** Whole minutes of speech left from line `at` to the end, counting the line being read. */
export function minutesLeft(lines: SpeechLine[], at: number): number {
  if (at >= lines.length) return 0;
  return speechMinutes(lines.slice(Math.max(0, at)));
}

/** The claim ids of this person on a line who are not yet standing on their spot. */
export function claimsToArrive(line: SpeechLine | undefined, mine: string[], arrived: string[]): string[] {
  if (!line) return [];
  return line.claimIds.filter((id) => mine.includes(id) && !arrived.includes(id));
}

/** Is the line being read one of this person's, and have they not arrived? */
export const isMyTurn = (line: SpeechLine | undefined, mine: string[], arrived: string[]) => claimsToArrive(line, mine, arrived).length > 0;

/** Swap line `index` with its neighbor in the order. Returns the new order of item ids. */
export function moveLine(order: string[], index: number, by: -1 | 1): string[] {
  const j = index + by;
  if (index < 0 || j < 0 || j >= order.length || index >= order.length) return order;
  const out = order.slice();
  [out[index], out[j]] = [out[j], out[index]];
  return out;
}

/** "Maria", "Maria and Theo", "Maria, Theo and Sam" */
export function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/**
 * Printed pages never carry an email address or a phone number, even if a
 * person typed one where a name goes. Words that look like either are dropped.
 */
export function scrub(text: string | undefined): string {
  if (!text) return "";
  // a run of digits with spaces, dots, dashes or brackets between them that adds up to a phone number
  const noPhones = text.replace(/[+(]?\d[\d\s().-]{4,}\d/g, (m) => (m.replace(/\D/g, "").length >= 7 ? " " : m));
  return noPhones
    .split(/\s+/)
    .filter((w) => w && !w.includes("@") && w.replace(/\D/g, "").length < 7)
    .join(" ");
}

/** A name for paper: scrubbed, and never empty. */
export const printName = (name: string | undefined) => scrub(name) || "A guest";

/** The plant's care line for a card, or "" when the library has none. */
export const careLine = (item: Item) => plantById(item.plantId)?.care ?? "";

/** The short word for a stake label: "cedar", "pear", "pond". */
export function stakeName(item: Item, kind?: Plan["kind"]): string {
  const plant = plantById(item.plantId);
  if (plant) {
    const short = plantShort(plant);
    // "strawberry tree" cut to "tree" says nothing on a stake: a name that ends in the kind of thing it is keeps its whole name
    return STAKE_KIND_WORDS.has(short) ? plant.name.toLowerCase() : short;
  }
  return scrub(itemName(item, kind)).toLowerCase();
}
const STAKE_KIND_WORDS = new Set(["tree", "bush", "plant", "vine", "grass", "mushroom", "flower", "berry", "fruit", "nut", "root", "weed"]);

/** The stretch of a row a bringer plants, in words, or "" when the item is not a row. */
export function stretchText(item: Item, claims: ClaimLike[], claimId: string): string {
  if (!item.row) return "";
  const s = rowShares(item, claims).find((r) => r.claimId === claimId);
  if (!s) return "";
  if (s.from === 1 && s.to === item.qty) return `You plant the whole row, ${num(item.qty)} plants.`;
  return s.from === s.to ? `Your plant is number ${s.from} of ${num(item.qty)} in the row.` : `Your stretch is plants ${s.from} to ${s.to} of ${num(item.qty)} in the row.`;
}

/** The short seed line for a printed card, or "" when the item is not a seed or a bare root plant. */
export function seedLineFor(item: Pick<Item, "role" | "size" | "plantId">): string {
  const kind = seedKind(item);
  return kind ? seedCardLine(kind) : "";
}

/**
 * The speech lines of one later round, numbered from 1 on their own. The
 * round's plants are set down as if they were planted on a day of their own,
 * so the same walk order and the same words serve a second planting day. The
 * model has no field for which round a reader is on, so this reading is local
 * to a phone and nothing about it is saved.
 */
export function roundLines(plan: Plan, day: Day, claims: ClaimLike[], round: string): { lines: SpeechLine[]; items: Item[] } {
  const items = plan.items.filter((i) => ROLE_KIND[i.role] === "plant" && i.when === "later" && roundName(i) === round);
  const asDay: Plan = { ...plan, items: items.map((i) => ({ ...i, when: "day" as const })) };
  const own: Day = { ...day, order: [], spots: undefined };
  return { lines: speechLines(asDay, own, claims), items };
}

/** The round named by the last part of a day address ("r2" is the second round), or undefined. */
export function roundFromId(items: Item[], id: string | undefined): string | undefined {
  const m = /^r(\d{1,3})$/.exec(id ?? "");
  return m ? laterRounds(items)[Number(m[1]) - 1]?.name : undefined;
}

export interface GuestCard {
  claimId: string;
  itemId: string;
  /** the stake number, or undefined for a gift with no place on the land */
  spot?: number;
  name: string;
  label: string;
  walk: string;
  care: string;
  /** the books' seed line for a seed or a bare root plant, or "" for anything else */
  seed: string;
  stretch: string;
}

/**
 * One card for each live claim on a wedding day item. A claim that is
 * waiting for the couple's yes, or has been released, never gets one.
 * Cards come in stake order.
 */
export function guestCards(plan: Plan, day: Day, claims: (ClaimLike & { pending?: boolean; releasedAt?: string })[]): GuestCard[] {
  const spots = spotNumbers(plan, day);
  const byId = new Map(plan.items.map((i) => [i.id, i]));
  const cards: GuestCard[] = [];
  for (const c of claims) {
    if (c.pending || c.releasedAt) continue;
    const item = byId.get(c.itemId);
    if (!item || item.when !== "day") continue;
    cards.push({
      claimId: c.id,
      itemId: item.id,
      spot: spots[item.id],
      name: printName(c.name),
      label: scrub(item.label) || itemName(item, namingKind(plan)),
      walk: walkTo(item, plan),
      care: careLine(item),
      seed: seedLineFor(item),
      stretch: stretchText(item, claims, c.id),
    });
  }
  return cards.sort((a, b) => (a.spot ?? 1e6) - (b.spot ?? 1e6) || (a.claimId < b.claimId ? -1 : 1));
}

/** The things that go in the ground on the day, in stake order, for the planting tick list. */
export function plantingItems(plan: Plan, day: Day): { item: Item; spot?: number }[] {
  const spots = spotNumbers(plan, day);
  return plan.items
    .filter((i) => i.when === "day" && (ROLE_KIND[i.role] === "plant" || ROLE_KIND[i.role] === "place"))
    .map((item) => ({ item, spot: spots[item.id] }))
    .sort((a, b) => (a.spot ?? 1e6) - (b.spot ?? 1e6));
}

/** Things that stand, or lie, on the land and are raised or built rather than planted: a house, a pond, a hen house. */
export const isPlace = (item: Pick<Item, "role"> | undefined): boolean => !!item && ROLE_KIND[item.role] === "place";

/**
 * The speech as the day stage and the print pack read it: the same lines as
 * `speechLines`, which now words a place as a place ("Here will stand the
 * house.", "Here will be the pond.") on every path.
 */
export function dayLines(plan: Plan, day: Day, claims: ClaimLike[]): SpeechLine[] {
  return speechLines(plan, day, claims);
}

/** "56 plants to name" counted truthfully: the plants and the places in the speech, each counted for what it is. */
export function lineCounts(lines: SpeechLine[], plan: Plan): { plants: number; places: number } {
  const byId = new Map(plan.items.map((i) => [i.id, i]));
  let places = 0;
  for (const l of lines) if (isPlace(byId.get(l.itemId))) places++;
  return { plants: lines.length - places, places };
}

/** "40 plants and 16 places", "12 plants", "3 places". */
export function countWords(c: { plants: number; places: number }): string {
  const parts: string[] = [];
  if (c.plants || !c.places) parts.push(`${num(c.plants)} ${c.plants === 1 ? "plant" : "plants"}`);
  if (c.places) parts.push(`${num(c.places)} ${c.places === 1 ? "place" : "places"}`);
  return parts.join(" and ");
}

/** What the planting day's tick list holds: the plants that go in the ground, and apart from them the places that are raised or built. */
export function plantingSplit(plan: Plan, day: Day): { plants: { item: Item; spot?: number }[]; places: { item: Item; spot?: number }[] } {
  const all = plantingItems(plan, day);
  return { plants: all.filter((r) => !isPlace(r.item)), places: all.filter((r) => isPlace(r.item)) };
}

export const linesFor = dayLines;

/** "Maria brings it." / "Maria and Theo bring it." / "No one has claimed this one." */
export function bringersText(names: string[]): string {
  if (!names.length) return "No one is bringing this one yet.";
  return `${joinNames(names)} ${names.length === 1 ? "brings" : "bring"} it.`;
}

/** A first letter capital, for a name that starts a sentence: "the Goddess" becomes "The Goddess". */
import { cap } from "../kit/cap";
export { cap };

/** How the partner in `seat` is called when they speak: "John", or "The God". */
export const speakerName = (plan: Plan, seat: Seat) => cap(who(plan, seat).call);

/* ---------------- the plant list ---------------- */

const FORM_WORD: Record<NonNullable<Item["size"]>, string> = { "bare-root": "Bare root", potted: "Potted", seed: "Seeds", cutting: "Cuttings" };

/** One plant, or one row of plants, on the plant list. */
export interface PlantRow {
  itemId: string;
  /** the stake number, when it has one */
  spot?: number;
  name: string;
  qty: number;
  /** "Bare root", "Potted" and so on, or "" when the couple have not said */
  form: string;
  /** who is bringing it, as printed names */
  bringers: string[];
  /** how many nobody has taken yet */
  open: number;
}

export interface PlantGroup {
  key: string;
  title: string;
  rows: PlantRow[];
  /** plants in the group, counting each one in a row */
  total: number;
  open: number;
}

/**
 * Every plant on the plan as the wedding day's inventory: the day's plants
 * first in stake order, then each later planting by its round. A claim that
 * is waiting for the couple's yes, or has been released, is not a bringer.
 */
export function plantList(plan: Plan, day: Day, claims: (ClaimLike & { pending?: boolean; releasedAt?: string })[]): PlantGroup[] {
  const spots = spotNumbers(plan, day);
  const liveClaims = claims.filter((c) => !c.pending && !c.releasedAt);
  const rowOf = (item: Item): PlantRow => {
    const mine = liveClaims.filter((c) => c.itemId === item.id).sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0));
    const taken = mine.reduce((n, c) => n + c.qty, 0);
    const name = scrub(item.label) || itemName(item, namingKind(plan));
    return {
      itemId: item.id,
      spot: spots[item.id],
      name: item.variety ? `${name}, ${scrub(item.variety)}` : name,
      qty: item.qty,
      form: item.size ? FORM_WORD[item.size] : "",
      // lane TRUST: one person who brings two stretches is one name on the list
      bringers: onePerPerson(mine).map((p) => printName(p.name)),
      open: Math.max(0, item.qty - taken),
    };
  };
  const plants = plan.items.filter((i) => ROLE_KIND[i.role] === "plant").map((i) => ({ item: i, row: rowOf(i) }));
  const bySpot = (a: PlantRow, b: PlantRow) => (a.spot ?? 1e6) - (b.spot ?? 1e6) || a.name.localeCompare(b.name);
  const make = (key: string, title: string, rows: PlantRow[]): PlantGroup => ({
    key,
    title,
    rows: rows.sort(bySpot),
    total: rows.reduce((n, r) => n + r.qty, 0),
    open: rows.reduce((n, r) => n + r.open, 0),
  });
  const groups: PlantGroup[] = [];
  const onDay = plants.filter((p) => p.item.when === "day").map((p) => p.row);
  if (onDay.length) groups.push(make("day", "Planted on the day", onDay));
  const rounds = new Map<string, PlantRow[]>();
  for (const p of plants.filter((x) => x.item.when === "later")) {
    const r = p.item.round?.trim() || "Planted in a later season";
    rounds.set(r, [...(rounds.get(r) ?? []), p.row]);
  }
  Array.from(rounds.entries()).forEach(([title, rows]) => groups.push(make(`later-${title}`, title, rows)));
  return groups;
}

/** The layer an older plant role belongs to. */
export interface LayerGroup {
  layer: Layer;
  name: string;
  /** plants in the layer */
  count: number;
  rows: { itemId: string; name: string; qty: number }[];
}

/** A land design's plants grouped by the nine layers, tall trees first. Layers with no plants are left out. */
export function plantsByLayer(plan: Plan): LayerGroup[] {
  const out = new Map<Layer, LayerGroup>();
  for (const item of plan.items) {
    if (ROLE_KIND[item.role] !== "plant") continue;
    const layer = layerOf(item);
    const info = layerInfo(layer);
    if (!layer || !info) continue;
    const g = out.get(layer) ?? { layer, name: info.name, count: 0, rows: [] };
    g.count += item.qty;
    g.rows.push({ itemId: item.id, name: scrub(item.label) || itemName(item, namingKind(plan)), qty: item.qty });
    out.set(layer, g);
  }
  return Array.from(out.values()).sort((a, b) => a.layer - b.layer);
}
