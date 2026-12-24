/*
 * lane LOC. "Where your things go": the pure sums and words behind each
 * person's own page, the Share locations sheet and the printed cards. For one
 * person it gathers what they chose (two stretches of one row are one entry),
 * gives each thing its stake number, says the walk from the gate in landmark
 * words first and meters second, and, when the design keeps its fit and the
 * phone knows where it is, how far and which way each spot lies.
 *
 * Everything here is numbers and words in, numbers and words out. Nothing
 * here reads, keeps or sends where a person is.
 */

import { dist, itemName, plantPoints } from "./geometry";
import { insidePoint } from "./outline";
import { compassVector, rowShares, spotNumbers, type ClaimLike } from "./land";
import { dayWords, laterRounds, roundName, type RoundClock } from "./dayWords";
import { namingKind } from "./terms";
import { ROLE_KIND, type Compass, type Day, type Item, type ItemRole, type Land, type Plan, type Point } from "./types";

/* ---------------- small sums ---------------- */

const sub = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y });
const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y;
const len = (a: Point) => Math.hypot(a.x, a.y);

/** Round to the nearest 5 m, or the nearest meter under 10, the way the cards always have. */
export const roundM = (n: number) => (n < 10 ? Math.max(0, Math.round(n)) : Math.round(n / 5) * 5);

const COMPASS8: Compass[] = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
const WORD: Record<Compass, string> = { N: "north", NE: "northeast", E: "east", SE: "southeast", S: "south", SW: "southwest", W: "west", NW: "northwest" };

/** The compass bearing of a map vector on this land, in degrees clockwise from true north. */
export function bearingOf(v: Point, land: Pick<Land, "upIs">): number {
  const n = compassVector("N", land.upIs);
  const e = compassVector("E", land.upIs);
  const deg = (Math.atan2(dot(v, e), dot(v, n)) * 180) / Math.PI;
  return ((deg % 360) + 360) % 360;
}

/** The nearest of the eight compass words for a bearing. */
export const compassWord = (deg: number): string => WORD[COMPASS8[Math.round((((deg % 360) + 360) % 360) / 45) % 8]];

/* ---------------- landmarks ---------------- */

const LANDMARK: Partial<Record<ItemRole, string>> = {
  pond: "the pond",
  house: "the house",
  garden: "the garden",
  mound: "the mound",
  gazebo: "the gazebo",
  bath: "the bath house",
  hives: "the hives",
  hens: "the hen shelter",
  goats: "the goat pen",
  "sleep-shelter": "the sleeping place",
  "family-tree": "the family tree",
  building: "the building",
};

interface Mark {
  id: string;
  name: string;
  at: Point;
}

/** The things on the land a person can find by eye: the pond, the house, the mound. One of each name, the first one. */
export function landmarks(plan: Pick<Plan, "items">): Mark[] {
  const out: Mark[] = [];
  const seen = new Set<string>();
  for (const it of plan.items) {
    const name = LANDMARK[it.role];
    if (!name || !it.at || seen.has(name)) continue;
    seen.add(name);
    // lane 4: a shape of its own is found where it truly is, not at the middle of its box
    out.push({ id: it.id, name, at: insidePoint(it) ?? it.at });
  }
  return out;
}

/** The landmark nearest a point within `within` meters, leaving out the thing itself. */
export function nearMark(plan: Pick<Plan, "items">, at: Point, selfId?: string, within = 15): { name: string; d: number } | null {
  let best: { name: string; d: number } | null = null;
  for (const m of landmarks(plan)) {
    if (m.id === selfId) continue;
    const d = dist(m.at, at);
    if (d <= within && (!best || d < best.d)) best = { name: m.name, d };
  }
  return best;
}

/** "by the pond", "near the house", or "" when nothing is near. */
export function byWords(plan: Pick<Plan, "items">, at: Point | undefined, selfId?: string): string {
  if (!at) return "";
  const m = nearMark(plan, at, selfId);
  return m ? `${m.d <= 5 ? "by" : "near"} ${m.name}` : "";
}

/**
 * The walk from the gate in landmark words: the way a person walks it, toward
 * something they can see. "From the gate, walk toward the pond. It is a little
 * to the left of it." Compass words only when nothing lies on the way.
 */
export function landmarkWalk(item: Pick<Item, "id" | "at"> & Pick<Partial<Item>, "outline" | "role">, plan: Pick<Plan, "items" | "land"> & Pick<Partial<Plan>, "kind">): string {
  const gate = plan.land.gate;
  const at = insidePoint(item);
  // a day of work is not a thing anyone can carry to the gate, and a planting day has no gifts, only what people bring
  if (!at) return item.role === "work" ? (plan.kind === "land" ? "Come to the gate. Your hands are what you bring." : "Come to the gate. Your hands are the gift.") : "It has no spot on the land, so bring it to the gate.";
  const to = sub(at, gate);
  const d = len(to);
  if (d < 3) return "It is right by the gate.";
  const near = nearMark(plan, at, item.id);
  // a landmark on the way: within 30 degrees of the line from the gate, and not far past the spot
  let way: { m: Mark; angle: number; along: number } | null = null;
  for (const m of landmarks(plan)) {
    if (m.id === item.id) continue;
    const v = sub(m.at, gate);
    const lv = len(v);
    if (lv < 4) continue;
    const angle = (Math.acos(Math.max(-1, Math.min(1, dot(v, to) / (lv * d)))) * 180) / Math.PI;
    if (angle > 30 || lv > d * 1.8) continue;
    if (!way || angle < way.angle) way = { m, angle, along: lv };
  }
  if (way) {
    const v = sub(way.m.at, gate);
    // on screen y grows downward: a positive cross product is to the right of the way
    const cross = (v.x * to.y - v.y * to.x) / len(v);
    const side = Math.abs(cross) < 3 ? "" : cross > 0 ? "right" : "left";
    const off = dist(way.m.at, at);
    if (off <= 5) return `From the gate, walk to ${way.m.name}. It is right by ${way.m.name}.`;
    if (way.along < d - 3) return `From the gate, walk toward ${way.m.name} and on past it${side ? `, keeping a little to the ${side}` : ""}.`;
    return `From the gate, walk toward ${way.m.name}, and stop before you reach it${side ? `, a little to the ${side}` : ""}.`;
  }
  const head = compassWord(bearingOf(to, plan.land));
  return near ? `From the gate, walk ${head}. It is ${near.d <= 5 ? "beside" : "near"} ${near.name}.` : `From the gate, walk ${head}.`;
}

/** The meters, second: "About 45 m from the gate: 45 m north and 5 m east." */
export function metersWalk(item: Pick<Item, "at"> & Pick<Partial<Item>, "outline">, land: Pick<Land, "gate" | "upIs">): string {
  const at = insidePoint(item);
  if (!at) return "";
  const v = sub(at, land.gate);
  const n = dot(v, compassVector("N", land.upIs));
  const e = dot(v, compassVector("E", land.upIs));
  const parts: string[] = [];
  if (roundM(Math.abs(n)) >= 2) parts.push(`${roundM(Math.abs(n)).toLocaleString("en-US")} m ${n >= 0 ? "north" : "south"}`);
  if (roundM(Math.abs(e)) >= 2) parts.push(`${roundM(Math.abs(e)).toLocaleString("en-US")} m ${e >= 0 ? "east" : "west"}`);
  const total = roundM(len(v));
  if (total < 2) return "At the gate.";
  return `About ${total.toLocaleString("en-US")} m from the gate${parts.length ? `: ${parts.join(" and ")}` : ""}.`;
}

/* ---------------- a gift of hands ---------------- */

/** The two work parties the app itself opens, also when more words were added ("dig the pond with the diggers"). */
const BEFORE_THE_DAY = /^(dig the pond|cut the fence trench)\b/i;
/** The note the app gives them. It stays with a party that was given a new name, and the guest reads it there. */
const BEFORE_NOTE = /^a work party before\b/i;

/** Work that is done on another day than the day itself: it has a date of its own, or it is one of the app's two work parties, by its name or its note. */
export function isOtherDay(item: Pick<Item, "role" | "label" | "gift">, day: Pick<Day, "date">): boolean {
  if (item.role !== "work") return false;
  return item.gift.date ? item.gift.date !== day.date : BEFORE_THE_DAY.test(item.label.trim()) || BEFORE_NOTE.test(item.gift.note?.trim() ?? "");
}

/** "Saturday, February 20" */
const dateSay = (ymd: string) => {
  const d = new Date(`${ymd}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
};

/* ---------------- one person's things ---------------- */

export interface Stretch {
  from: number;
  to: number;
}

export interface MyThing {
  item: Item;
  /** this person's claims on it (one entry however many they made) */
  claimIds: string[];
  /** how many they bring, all claims together */
  qty: number;
  /** the stake number: the day's own, or its round's own list for a later season */
  spot?: number;
  /** "your pear" */
  what: string;
  /** "Spot 14, by the pond: your pear" */
  title: string;
  /** landmark words first */
  walk: string;
  /** meters second */
  meters: string;
  /** null for the day itself, else the later round's name */
  round: string | null;
  /** waiting for an answer from the people designing it */
  pending: boolean;
  /** a row: this person's stretch or stretches, merged where they touch */
  stretches: Stretch[];
  /** a row: the stretch in words, and which end to count from */
  stretchWords: string;
  /** a row: where its first plant stands (the end to count from) */
  start?: Point;
  /** a row: the points of this person's own plants, for the map */
  stretchPts: Point[];
}

type ClaimIn = ClaimLike & { mine?: boolean };

/** Join stretches that touch or overlap: 1 to 3 and 4 to 5 are 1 to 5. */
export function mergeStretches(list: Stretch[]): Stretch[] {
  const sorted = [...list].sort((a, b) => a.from - b.from);
  const out: Stretch[] = [];
  for (const s of sorted) {
    const last = out[out.length - 1];
    if (last && s.from <= last.to + 1) last.to = Math.max(last.to, s.to);
    else out.push({ ...s });
  }
  return out;
}

/** Which end of a row to count from, in words: "the end nearer the gate", or "the north end". */
export function startEndWords(item: Pick<Item, "at" | "row">, land: Pick<Land, "gate" | "upIs">): string {
  if (!item.at || !item.row) return "";
  const a = dist(item.at, land.gate);
  const b = dist(item.row, land.gate);
  if (a + 2 < b) return "the end nearer the gate";
  if (b + 2 < a) return "the end farther from the gate";
  return `the ${compassWord(bearingOf(sub(item.at, item.row), land))} end`;
}

function stretchSay(item: Item, stretches: Stretch[], startWords: string): string {
  if (!item.row || !stretches.length) return "";
  const of = `of ${item.qty}`;
  const count = startWords ? `, counting from ${startWords}` : "";
  if (stretches.length === 1 && stretches[0].from === 1 && stretches[0].to === item.qty) return `You plant the whole row, ${item.qty} plants.`;
  const one = (s: Stretch) => (s.from === s.to ? `plant ${s.from}` : `plants ${s.from} to ${s.to}`);
  if (stretches.length === 1) {
    const s = stretches[0];
    return s.from === s.to ? `Your plant is number ${s.from} ${of} in the row${count}.` : `Your stretch is plants ${s.from} to ${s.to} ${of} in the row${count}.`;
  }
  const list = stretches.map(one);
  return `Your stretches are ${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}, ${of} in the row${count}.`;
}

/** The stake numbers of one later round, on its own list from 1, the way its own planting day reads them. */
export function roundSpots(plan: Plan, day: Day, round: string): Record<string, number> {
  const items = plan.items.filter((i) => ROLE_KIND[i.role] === "plant" && i.when === "later" && roundName(i) === round);
  const asDay: Plan = { ...plan, items: items.map((i) => ({ ...i, when: "day" as const })) };
  return spotNumbers(asDay, { ...day, order: [], spots: undefined });
}

const lower = (s: string) => (s.length > 1 && s[1] === s[1].toLowerCase() ? s.charAt(0).toLowerCase() + s.slice(1) : s);

/**
 * One person's things, the day's first in stake order, then each later
 * round. `claims` are the ones this person holds (a household's or a guest's
 * view marks them `mine`; the people designing it pass one person's claims).
 * Released claims are left out; one waiting for an answer is kept and says so.
 */
export function myThings(plan: Plan, day: Day, claims: ClaimIn[], allClaims: ClaimLike[] = claims, gatherings?: RoundClock["gatherings"]): { day: MyThing[]; later: { round: string; things: MyThing[] }[] } {
  const live = claims.filter((c) => !c.releasedAt);
  const byItem = new Map<string, ClaimIn[]>();
  for (const c of live) byItem.set(c.itemId, [...(byItem.get(c.itemId) ?? []), c]);
  const items = new Map(plan.items.map((i) => [i.id, i]));
  const daySpots = spotNumbers(plan, day);
  const roundCache = new Map<string, Record<string, number>>();
  const spotOf = (item: Item, round: string | null) => {
    if (round === null) return daySpots[item.id];
    if (ROLE_KIND[item.role] !== "plant") return undefined;
    if (!roundCache.has(round)) roundCache.set(round, roundSpots(plan, day, round));
    return roundCache.get(round)![item.id];
  };
  const kind = namingKind(plan);
  const out: MyThing[] = [];
  for (const [itemId, mine] of Array.from(byItem.entries())) {
    const item = items.get(itemId);
    if (!item) continue;
    const round = item.when === "later" ? roundName(item) : null;
    const spot = item.at ? spotOf(item, round) : undefined;
    // "your pear", never "your the pear"
    const label = lower(item.label.trim() || itemName(item, kind));
    const name = label.replace(/^(the|a|an|our|my) /i, "");
    const qty = mine.reduce((n, c) => n + c.qty, 0);
    const what = `your ${name}`;
    const by = byWords(plan, insidePoint(item), item.id);
    const other = isOtherDay(item, day);
    const onDate = other && item.gift.date ? dateSay(item.gift.date) : "";
    const work = `${onDate || (plan.kind === "land" ? "Helping hands" : "A gift of hands")}: ${label}`;
    const title = other || (item.role === "work" && !item.at) ? work : spot !== undefined ? `Spot ${spot}${by ? `, ${by}` : ""}: ${what}` : item.at ? `${cap(by || "on the land")}: ${what}` : `At the gate: ${what}`;
    const ids = new Set(mine.map((c) => c.id));
    const stretches = item.row ? mergeStretches(rowShares(item, allClaims.filter((c) => !c.pending || ids.has(c.id))).filter((s) => ids.has(s.claimId)).map((s) => ({ from: s.from, to: s.to }))) : [];
    const startWords = item.row ? startEndWords(item, plan.land) : "";
    const pts = item.row ? plantPoints(item) : [];
    out.push({
      item,
      claimIds: mine.map((c) => c.id),
      qty,
      spot,
      what,
      title,
      walk: !other ? landmarkWalk(item, plan) : onDate ? `This one is done together on ${onDate}.` : `This one is done before the day. ${dayWords(plan).guest.tellWhen}`,
      meters: metersWalk(item, plan.land),
      round,
      pending: mine.every((c) => !!c.pending),
      stretches,
      stretchWords: stretchSay(item, stretches, startWords),
      ...(item.row && item.at ? { start: item.at } : {}),
      stretchPts: stretches.flatMap((s) => pts.slice(s.from - 1, s.to)),
    });
  }
  const order = (a: MyThing, b: MyThing) => (a.spot ?? 1e6) - (b.spot ?? 1e6) || (a.item.id < b.item.id ? -1 : 1);
  const dayList = out.filter((t) => t.round === null).sort(order);
  const later = laterRounds(plan.items, { date: day.date, hemisphere: plan.land.hemisphere, gatherings })
    .map((r) => ({ round: r.name, things: out.filter((t) => t.round === r.name).sort(order) }))
    .filter((r) => r.things.length);
  // a thing for later that is not a plant (a tool, a day of work) has no round list of its own: it goes under its round name all the same
  for (const t of out) {
    if (t.round === null) continue;
    const r = later.find((x) => x.round === t.round);
    if (!r) later.push({ round: t.round, things: [t] });
    else if (!r.things.includes(t)) r.things.push(t);
  }
  return { day: dayList, later };
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/* ---------------- the map, closed in on one person's spots ---------------- */

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * The part of the map to open on: the gate and these points with room around
 * them, never smaller than `minM` across, in the shape `aspect` (width over
 * depth), kept on the land's own rectangle as far as it can be.
 */
export function boxAround(points: Point[], land: Pick<Land, "widthM" | "depthM">, aspect = 1.3, minM = 30): Box {
  const W = land.widthM;
  const D = land.depthM;
  if (!points.length) return { x: 0, y: 0, w: W, h: D };
  let x0 = Math.min(...points.map((p) => p.x));
  let x1 = Math.max(...points.map((p) => p.x));
  let y0 = Math.min(...points.map((p) => p.y));
  let y1 = Math.max(...points.map((p) => p.y));
  const pad = Math.max(6, 0.18 * Math.max(x1 - x0, y1 - y0));
  x0 -= pad;
  x1 += pad;
  y0 -= pad;
  y1 += pad;
  let w = Math.max(x1 - x0, minM);
  let h = Math.max(y1 - y0, minM / aspect);
  if (w / h < aspect) w = h * aspect;
  else h = w / aspect;
  // never more than the whole land, in the land's own shape when it comes to that
  if (w >= W * 0.92 || h >= D * 0.92) return { x: 0, y: 0, w: W, h: D };
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const x = Math.min(Math.max(0, cx - w / 2), Math.max(0, W - w));
  const y = Math.min(Math.max(0, cy - h / 2), Math.max(0, D - h));
  const r = (n: number) => Math.round(n * 10) / 10;
  return { x: r(x), y: r(y), w: r(w), h: r(h) };
}

/* ---------------- where I am, toward my spot ---------------- */

/**
 * How far and which way a spot lies from where the phone is. With the
 * phone's heading (degrees from north) it says ahead, left, right or behind;
 * without it, a compass word. Inside the phone's own uncertainty it says
 * the person is about there.
 */
export function towardWords(from: Point, to: Point, land: Pick<Land, "upIs">, headingDeg: number | null, accuracyM = 0): string {
  const v = sub(to, from);
  const d = len(v);
  if (d <= Math.max(3, accuracyM)) return "You are about there.";
  const m = roundM(d);
  const b = bearingOf(v, land);
  if (headingDeg === null || !Number.isFinite(headingDeg)) return `About ${m.toLocaleString("en-US")} m to the ${compassWord(b)}.`;
  let rel = (((b - headingDeg) % 360) + 360) % 360;
  if (rel > 180) rel -= 360;
  const side = rel < 0 ? "left" : "right";
  const a = Math.abs(rel);
  const way = a <= 25 ? "straight ahead" : a <= 70 ? `ahead and to your ${side}` : a <= 110 ? `to your ${side}` : a <= 155 ? `behind you, to your ${side}` : "behind you";
  return `About ${m.toLocaleString("en-US")} m, ${way}.`;
}

/** Land too small for a phone's location to find one spot: then the numbered stakes are the surer guide. */
export const smallLand = (land: Pick<Land, "widthM" | "depthM">, accuracyM?: number | null) => Math.min(land.widthM, land.depthM) < 30 || (typeof accuracyM === "number" && accuracyM > 10 && accuracyM >= Math.min(land.widthM, land.depthM) / 6);

/* ---------------- the share ---------------- */

/** The message a host sends with a person's own link: short, and in the hosts' voice. */
export function shareMessage(plan: Pick<Plan, "kind" | "couple">, url: string, name?: string): string {
  const day = plan.kind === "land" ? "the planting day" : "the day";
  const hi = name?.trim() ? `${name.trim().split(/\s+/)[0]}, here` : "Here";
  return `${hi} is where your things go on ${day}: ${url}`;
}

/**
 * The open link, sent to every guest who chose from it at once. A guest has no link of their own: the page that
 * shows their things opens only on the phone they chose with, so the message says so and promises no page of their own.
 */
export function openLinkMessage(plan: Pick<Plan, "kind" | "couple">, url: string): string {
  const day = plan.kind === "land" ? "the planting day" : "the day";
  return `The link for ${day}: ${url} Open it in the same browser you chose your things in, and it shows where they go on the land.`;
}

/** A person's page, from their own link: `/w?to=day#<key>` opens straight on "Where your things go". */
export const pageLink = (origin: string, key: string) => `${origin.replace(/\/$/, "")}/w?to=day#${key}`;

/* ---------------- one line per person ---------------- */

/**
 * One line per person: the one shared helper, `onePerPerson` in `shared/wedding/claimants.ts`
 * (lane TRUST), with the same signature, so the lead can point callers at the
 * shared one on merge. One line per person, in the order each first appears,
 * with their quantities summed. By default it merges only by the partners'
 * `who` key; a claim with none stands alone.
 */
export { onePerPerson, type PersonLine } from "./claimants";
