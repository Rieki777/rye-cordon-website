/*
 * The small pure rules of the design editor: what to call a new tree, how many
 * plants fill a row or an area, how a keyboard nudge moves an item, who is
 * working beside you, and what the palette offers. No React in here, so the
 * tests can reach all of it.
 */

import { crownAt, dist } from "@shared/wedding/geometry";
import { plantsFor } from "@shared/wedding/land";
import { plantById, plantPlural, plantWord, type Plant } from "@shared/wedding/plants";
import type { ItemIn } from "@shared/wedding/steps";
import { who } from "@shared/wedding/terms";
import { COMPASS, ROLE_KIND, type Compass, type Item, type ItemRole, type Land, type Plan, type Point, type Seat, type Years } from "@shared/wedding/types";

/* ---------------- words ---------------- */

export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const WORD: Record<Compass, string> = { N: "north", NE: "northeast", E: "east", SE: "southeast", S: "south", SW: "southwest", W: "west", NW: "northwest" };
export const r1 = (n: number) => Math.round(n * 10) / 10;

/** The places a couple points at when they say where something is. */
export const LANDMARKS: ItemRole[] = ["pond", "house", "garden", "mound", "gazebo"];
const LANDMARK_WORD: Partial<Record<ItemRole, string>> = { pond: "pond", house: "house", garden: "garden", mound: "mound", gazebo: "gazebo" };
/** About how far a landmark reaches from its middle, so "by the pond" means near its edge. */
const LANDMARK_REACH: Partial<Record<ItemRole, number>> = { pond: 8, house: 3, garden: 6, mound: 2.5, gazebo: 2 };
export const NEAR_M = 12;

export function landmarkWord(role: ItemRole): string | undefined {
  return LANDMARK_WORD[role];
}

/** The closest landmark within about 12 m of a point, or null. */
export function nearestLandmark(point: Point, items: Pick<Item, "id" | "role" | "at" | "area">[]): { id: string; word: string; role: ItemRole; d: number } | null {
  let best: { id: string; word: string; role: ItemRole; d: number } | null = null;
  for (const it of items) {
    const word = LANDMARK_WORD[it.role];
    if (!word || !it.at) continue;
    const reach = it.area ? Math.max(it.area.w, it.area.h) / 2 : (LANDMARK_REACH[it.role] ?? 3);
    const d = Math.max(0, dist(point, it.at) - reach);
    if (d <= NEAR_M && (!best || d < best.d)) best = { id: it.id, word, role: it.role, d };
  }
  return best;
}

/** The compass word of a direction on the map, given which compass is at the top. */
function compassWord(vx: number, vy: number, upIs: Compass): string {
  const steps = Math.round(Math.atan2(vx, -vy) / (Math.PI / 4));
  return WORD[COMPASS[(((steps + COMPASS.indexOf(upIs)) % 8) + 8) % 8]];
}

/** Which part of the land a point is in: "north", "southeast", or "middle". */
export function regionWord(point: Point, land: Pick<Land, "widthM" | "depthM" | "upIs">): string {
  const vx = (point.x - land.widthM / 2) / land.widthM;
  const vy = (point.y - land.depthM / 2) / land.depthM;
  if (Math.hypot(vx, vy) < 0.16) return "middle";
  return compassWord(vx, vy, land.upIs);
}

/** The side of the land a point hugs ("east"), within `within` meters, or null. */
export function edgeWord(point: Point, land: Pick<Land, "widthM" | "depthM" | "upIs">, within = 6): string | null {
  const gaps: { d: number; v: Point }[] = [
    { d: point.y, v: { x: 0, y: -1 } },
    { d: land.depthM - point.y, v: { x: 0, y: 1 } },
    { d: point.x, v: { x: -1, y: 0 } },
    { d: land.widthM - point.x, v: { x: 1, y: 0 } },
  ];
  const near = gaps.reduce((a, b) => (b.d < a.d ? b : a));
  return near.d <= within ? compassWord(near.v.x, near.v.y, land.upIs) : null;
}

/** "by the pond", or "in the north" when no landmark is near. */
export function whereWords(point: Point, plan: Pick<Plan, "items" | "land">): string {
  const near = nearestLandmark(point, plan.items);
  if (near) return `by the ${near.word}`;
  const r = regionWord(point, plan.land);
  return r === "middle" ? "in the middle" : `in the ${r}`;
}

/* ---------------- what a plant is ---------------- */

/** What the editor needs to know about a plant, from the library or the couple's own. */
export interface PlantInfo {
  plantId?: string;
  custom?: { name: string; crownM: number; heightM: number };
  /** "pear", "Siberian cedar" */
  word: string;
  /** "pears", "birches" */
  plural: string;
  spacingM: number;
  bareRoot: boolean;
}

export function plantInfo(src: { plantId?: string; custom?: { name: string; crownM: number; heightM: number } }): PlantInfo | null {
  const p = plantById(src.plantId);
  if (p) return { plantId: p.id, word: plantWord(p), plural: plantPlural(p), spacingM: p.spacingM, bareRoot: p.bareRoot };
  const c = src.custom;
  if (c) {
    const word = c.name.trim().toLowerCase();
    return { custom: c, word, plural: /(s|x|ch|sh)$/.test(word) ? `${word}es` : `${word}s`, spacingM: Math.max(0.3, r1(c.crownM)), bareRoot: false };
  }
  return null;
}

/* ---------------- how many ---------------- */

/** Plants along a row: its length divided by the spacing, plus one. */
export function rowQty(lengthM: number, spacingM: number): number {
  if (!(lengthM > 0) || !(spacingM > 0)) return 1;
  return Math.max(1, Math.min(2000, Math.floor(lengthM / spacingM + 0.0001) + 1));
}

/** Plants in a filled area: its size divided by the room each plant takes. */
export function areaQty(w: number, h: number, spacingM: number): number {
  if (!(w > 0) || !(h > 0) || !(spacingM > 0)) return 1;
  return Math.max(1, Math.min(2000, Math.round((w * h) / (spacingM * spacingM))));
}

export const lengthOf = (a: Point, b: Point) => dist(a, b);

/* ---------------- labels ---------------- */

/** "the pear by the pond": one plant, as a couple would say it aloud. */
export function singleLabel(info: PlantInfo, at: Point, plan: Pick<Plan, "items" | "land">): string {
  return `the ${info.word} ${whereWords(at, plan)}`;
}

/** "the hazels along the east fence": a row. */
export function rowLabel(info: PlantInfo, a: Point, b: Point, plan: Pick<Plan, "items" | "land">): string {
  const ea = edgeWord(a, plan.land, 5);
  const eb = edgeWord(b, plan.land, 5);
  if (ea && ea === eb) return `the ${info.plural} along the ${ea} fence`;
  const near = nearestLandmark(a, plan.items);
  if (near) return `the ${info.plural} in a row by the ${near.word}`;
  return `the ${info.plural} in a row in the ${regionWord({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, plan.land)}`.replace("in the middle", "through the middle");
}

/** "the berries by the pond": an area. */
export function areaLabel(info: PlantInfo, at: Point, plan: Pick<Plan, "items" | "land">): string {
  return `the ${info.plural} ${whereWords(at, plan)}`;
}

/** "Maya's pear by the pond" or "a child's pear in the north". */
export function childLabel(info: PlantInfo, name: string, at: Point, plan: Pick<Plan, "items" | "land">): string {
  const n = name.trim();
  const owner = n ? `${n}'s` : "a child's";
  return `${owner} ${info.word} ${whereWords(at, plan)}`;
}

export const clipLabel = (s: string, max = 120) => (s.length > max ? s.slice(0, max).trim() : s);

/** What an existing item would be called if the couple had not edited it, to tell whether a plant change should rename it. */
export function autoLabel(item: Item, plan: Pick<Plan, "items" | "land">): string | null {
  const info = plantInfo(item);
  if (!info || !item.at) return null;
  const others = { items: plan.items.filter((i) => i.id !== item.id), land: plan.land };
  if (item.row) return clipLabel(rowLabel(info, item.at, item.row, others));
  if (item.role === "child-tree" && item.childName !== undefined) return clipLabel(childLabel(info, item.childName, item.at, others));
  if (item.area) return clipLabel(areaLabel(info, item.at, others));
  return clipLabel(singleLabel(info, item.at, others));
}

/* ---------------- moving ---------------- */

/** The key a keyboard move answers to, in meters: 1 m, or 5 m with Shift. Null for any other key. */
export function keyStep(key: string, shift: boolean): { dx: number; dy: number } | null {
  const s = shift ? 5 : 1;
  switch (key) {
    case "ArrowLeft":
      return { dx: -s, dy: 0 };
    case "ArrowRight":
      return { dx: s, dy: 0 };
    case "ArrowUp":
      return { dx: 0, dy: -s };
    case "ArrowDown":
      return { dx: 0, dy: s };
    default:
      return null;
  }
}

const clampTo = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Move an item by dx, dy meters and keep it on the land. A row moves whole
 * (both ends by the same amount) and an area by its middle, so each keeps its
 * shape. Returns the new `at` and, for a row, `row`.
 */
export function movedBy(item: Pick<Item, "at" | "row">, dx: number, dy: number, land: Pick<Land, "widthM" | "depthM">): { at: Point; row?: Point } | null {
  if (!item.at) return null;
  const xs = [item.at.x, ...(item.row ? [item.row.x] : [])];
  const ys = [item.at.y, ...(item.row ? [item.row.y] : [])];
  const mx = clampTo(dx, -Math.min(...xs), land.widthM - Math.max(...xs));
  const my = clampTo(dy, -Math.min(...ys), land.depthM - Math.max(...ys));
  const out: { at: Point; row?: Point } = { at: { x: r1(item.at.x + mx), y: r1(item.at.y + my) } };
  if (item.row) out.row = { x: r1(item.row.x + mx), y: r1(item.row.y + my) };
  return out;
}

/** The same move, as the part of the plan the map draws. */
export function withMoved(plan: Plan, id: string, dx: number, dy: number): Plan {
  const it = plan.items.find((i) => i.id === id);
  if (!it) return plan;
  const m = movedBy(it, dx, dy, plan.land);
  if (!m) return plan;
  return { ...plan, items: plan.items.map((i) => (i.id === id ? { ...i, at: m.at, ...(m.row ? { row: m.row } : {}) } : i)) };
}

/** Keep a tapped point on the land, to a tenth of a meter. */
export function onLand(p: Point, land: Pick<Land, "widthM" | "depthM">): Point {
  return { x: r1(clampTo(p.x, 0, land.widthM)), y: r1(clampTo(p.y, 0, land.depthM)) };
}

/* ---------------- who is here ---------------- */

export const HERE_MS = 30_000;

/** "John is changing the hazels", when the other partner touched something in the last 30 seconds. */
export function whoIsHere(plan: Plan, seat: Seat, nowMs: number): string | null {
  const them: Seat = seat === "a" ? "b" : "a";
  let latest: Item | null = null;
  let at = 0;
  for (const it of plan.items) {
    if (it.touchedBy !== them) continue;
    const t = Date.parse(it.touchedAt);
    if (Number.isNaN(t) || nowMs - t > HERE_MS || t - nowMs > HERE_MS) continue;
    if (t >= at) {
      latest = it;
      at = t;
    }
  }
  if (!latest) return null;
  return `${cap(who(plan, them).call)} is changing ${latest.label}`;
}

/** "just now", "2 minutes ago", "3 hours ago", "5 days ago". */
export function ago(iso: string, nowMs: number): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "a while ago";
  const s = Math.max(0, Math.round((nowMs - t) / 1000));
  if (s < 45) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return m === 1 ? "a minute ago" : `${m} minutes ago`;
  const h = Math.round(m / 60);
  if (h < 24) return h === 1 ? "an hour ago" : `${h} hours ago`;
  const d = Math.round(h / 24);
  return d === 1 ? "yesterday" : `${d} days ago`;
}

/** "John changed this 2 minutes ago", or "You changed this ...". */
export function touchedLine(plan: Plan, item: Pick<Item, "touchedBy" | "touchedAt">, seat: Seat, nowMs: number): string {
  const by = item.touchedBy === seat ? "You" : cap(who(plan, item.touchedBy).call);
  return `${by} changed this ${ago(item.touchedAt, nowMs)}.`;
}

/* ---------------- the count ---------------- */

export function countsLine(c: { day: number; later: number }): string {
  const n = (v: number) => v.toLocaleString("en-US");
  if (!c.day && !c.later) return "No plants yet.";
  if (!c.later) return `${n(c.day)} ${c.day === 1 ? "plant" : "plants"} on the wedding day.`;
  if (!c.day) return `${n(c.later)} ${c.later === 1 ? "plant" : "plants"} in later seasons.`;
  return `${n(c.day)} ${c.day === 1 ? "plant" : "plants"} on the wedding day, ${n(c.later)} in later seasons.`;
}

/* ---------------- the palette ---------------- */

/** What the palette hands to the tools. */
export type Choice =
  | { kind: "plant"; role: ItemRole; plantId: string }
  | { kind: "custom"; role: ItemRole; custom: { name: string; crownM: number; heightM: number } }
  | { kind: "place"; role: ItemRole }
  | { kind: "gift"; role: ItemRole };

export interface PaletteEntry {
  key: string;
  name: string;
  color: string;
  choice: Choice;
}
export interface PaletteGroup {
  id: string;
  title: string;
  entries: PaletteEntry[];
}

export const PLACE_ROLES: ItemRole[] = ["pond", "house", "garden", "mound", "gazebo", "sleep-shelter", "bath", "hives", "hens", "goats"];
export const GIFT_ROLES: ItemRole[] = ["work", "material", "tool", "animal", "feast", "music", "craft"];

const PLACE_COLOR: Partial<Record<ItemRole, string>> = {
  pond: "#7FB6C4",
  house: "#A98467",
  garden: "#8DB36B",
  mound: "#9C8A5B",
  gazebo: "#6E9A55",
  "sleep-shelter": "#B08B5C",
  bath: "#C99A6B",
  hives: "#D9A23A",
  hens: "#C98B5A",
  goats: "#9A8F7A",
};

export const ROLE_TITLE: Record<string, string> = {
  family: "The family tree, at the heart",
  great: "Great trees, for the great grandchildren",
  fruit: "Fruit",
  fence: "The living fence",
  berries: "Berries and groundcover",
  water: "Water, home and bees",
  gifts: "Gifts with no spot",
};

/** The plain name of a place or gift in the palette. */
export function roleLabel(role: ItemRole): string {
  const names: Partial<Record<ItemRole, string>> = {
    pond: "Pond",
    house: "House",
    garden: "Garden",
    mound: "Wedding mound",
    gazebo: "Gazebo of living wood",
    "sleep-shelter": "Summer sleeping place",
    bath: "Clay bath house",
    hives: "Log hives",
    hens: "Hen shelter",
    goats: "Goat pen",
    work: "Helping hands",
    material: "Materials",
    tool: "Tools",
    animal: "An animal",
    feast: "The feast",
    music: "Music",
    craft: "Something made by hand",
  };
  return names[role] ?? role;
}

function plantEntries(role: ItemRole, land: Land, seen: Set<string>): PaletteEntry[] {
  const out: PaletteEntry[] = [];
  for (const p of plantsFor(role, land)) {
    if (seen.has(p.id)) continue;
    seen.add(p.id);
    out.push({ key: `${role}:${p.id}`, name: p.name, color: p.colors.leaf, choice: { kind: "plant", role, plantId: p.id } });
  }
  return out;
}

/** The palette for this land: plants by role (best for the climate first), then places, then gifts. */
export function paletteFor(land: Land): PaletteGroup[] {
  const groups: PaletteGroup[] = [];
  const add = (id: string, entries: PaletteEntry[]) => entries.length && groups.push({ id, title: ROLE_TITLE[id], entries });
  add("great", plantEntries("great-tree", land, new Set()));
  add("fruit", plantEntries("orchard", land, new Set()));
  const fence = new Set<string>();
  add("fence", [...plantEntries("fence-tree", land, fence), ...plantEntries("fence-shrub", land, fence)]);
  const berries = new Set<string>();
  add("berries", [...plantEntries("berry", land, berries), ...plantEntries("groundcover", land, berries)]);
  add(
    "water",
    PLACE_ROLES.map((role) => ({ key: `place:${role}`, name: roleLabel(role), color: PLACE_COLOR[role] ?? "#B9A77F", choice: { kind: "place", role } as Choice })),
  );
  add(
    "gifts",
    GIFT_ROLES.map((role) => ({ key: `gift:${role}`, name: roleLabel(role), color: "#D9A23A", choice: { kind: "gift", role } as Choice })),
  );
  return groups;
}

export function choiceName(c: Choice): string {
  if (c.kind === "plant") return plantById(c.plantId)?.name ?? "plant";
  if (c.kind === "custom") return c.custom.name;
  return roleLabel(c.role);
}

export const isPlantChoice = (c: Choice | null): c is Extract<Choice, { kind: "plant" | "custom" }> => !!c && (c.kind === "plant" || c.kind === "custom");

/* ---------------- building items ---------------- */

const sizeFor = (info: PlantInfo): "bare-root" | "potted" => (info.bareRoot ? "bare-root" : "potted");

/** Default room for each place, in meters, before the land's size scales it. */
const PLACE_AREA: Partial<Record<ItemRole, [number, number]>> = {
  pond: [16, 13],
  house: [6, 5],
  garden: [12, 9],
  mound: [5, 5],
  gazebo: [4, 4],
  "sleep-shelter": [5, 3],
  bath: [4, 4],
  hives: [10, 10],
  hens: [7, 7],
  goats: [8, 8],
};
const PLACE_GIFT: Partial<Record<ItemRole, ItemIn["gift"]>> = {
  house: { open: false },
  garden: { open: false },
  mound: { open: false },
  hives: { open: true, talkFirst: true },
  hens: { open: true, talkFirst: true },
  goats: { open: true, talkFirst: true },
};

/** The room a new place takes, scaled down on a small plot. */
export function placeArea(role: ItemRole, land: Pick<Land, "widthM" | "depthM">): { w: number; h: number } {
  const [w, h] = PLACE_AREA[role] ?? [3, 3];
  const k = clampTo(Math.max(land.widthM, land.depthM) / 100, 0.25, 1);
  return { w: Math.max(1.5, r1(w * k)), h: Math.max(1.5, r1(h * k)) };
}

/** A starting size for a filled area of plants, kept inside the land. */
export function areaDefault(role: ItemRole, land: Pick<Land, "widthM" | "depthM">): { w: number; h: number } {
  const base: Partial<Record<ItemRole, [number, number]>> = {
    "great-tree": [24, 20],
    "family-tree": [24, 20],
    orchard: [20, 16],
    "fence-tree": [20, 6],
    "fence-shrub": [20, 4],
    berry: [8, 5],
    groundcover: [8, 5],
    "child-tree": [12, 10],
  };
  const [w, h] = base[role] ?? [10, 8];
  return { w: r1(Math.min(w, land.widthM * 0.6)), h: r1(Math.min(h, land.depthM * 0.6)) };
}

export function singleItem(choice: Extract<Choice, { kind: "plant" | "custom" }>, at: Point, plan: Pick<Plan, "items" | "land">): ItemIn | null {
  const info = plantInfo(choice.kind === "plant" ? { plantId: choice.plantId } : { custom: choice.custom });
  if (!info) return null;
  return {
    role: choice.role,
    ...(info.plantId ? { plantId: info.plantId } : { custom: info.custom }),
    label: clipLabel(singleLabel(info, at, plan)),
    at,
    qty: 1,
    when: "day",
    size: sizeFor(info),
    gift: { open: true },
  };
}

export function childItem(choice: Extract<Choice, { kind: "plant" | "custom" }>, name: string, at: Point, plan: Pick<Plan, "items" | "land">): ItemIn | null {
  const info = plantInfo(choice.kind === "plant" ? { plantId: choice.plantId } : { custom: choice.custom });
  if (!info) return null;
  const n = name.trim();
  return {
    role: "child-tree",
    ...(info.plantId ? { plantId: info.plantId } : { custom: info.custom }),
    label: clipLabel(childLabel(info, n, at, plan)),
    at,
    qty: 1,
    when: "day",
    size: sizeFor(info),
    ...(n ? { childName: n } : {}),
    gift: { open: true },
  };
}

export function rowItem(choice: Extract<Choice, { kind: "plant" | "custom" }>, a: Point, b: Point, plan: Pick<Plan, "items" | "land">): ItemIn | null {
  const info = plantInfo(choice.kind === "plant" ? { plantId: choice.plantId } : { custom: choice.custom });
  if (!info) return null;
  return {
    role: choice.role,
    ...(info.plantId ? { plantId: info.plantId } : { custom: info.custom }),
    label: clipLabel(rowLabel(info, a, b, plan)),
    at: a,
    row: b,
    qty: rowQty(lengthOf(a, b), info.spacingM),
    when: "day",
    size: sizeFor(info),
    gift: { open: true, note: "Any number is welcome. Each person gets their own stretch of the row." },
  };
}

export function areaItem(choice: Extract<Choice, { kind: "plant" | "custom" }>, at: Point, plan: Pick<Plan, "items" | "land">, size?: { w: number; h: number }): ItemIn | null {
  const info = plantInfo(choice.kind === "plant" ? { plantId: choice.plantId } : { custom: choice.custom });
  if (!info) return null;
  const area = size ?? areaDefault(choice.role, plan.land);
  return {
    role: choice.role,
    ...(info.plantId ? { plantId: info.plantId } : { custom: info.custom }),
    label: clipLabel(areaLabel(info, at, plan)),
    at,
    area,
    qty: areaQty(area.w, area.h, info.spacingM),
    when: "day",
    size: sizeFor(info),
    gift: { open: true, note: "Any number is welcome." },
  };
}

/** A place (pond, house, garden...) at a point. */
export function placeItem(role: ItemRole, at: Point, plan: Pick<Plan, "items" | "land">): ItemIn {
  const word = roleLabel(role).toLowerCase();
  const exists = plan.items.some((i) => i.role === role);
  const base = role === "mound" ? "the wedding mound" : role === "sleep-shelter" ? "the summer sleeping place" : role === "gazebo" ? "the gazebo of living wood" : `${exists ? "another" : "the"} ${word}`;
  return {
    role,
    label: clipLabel(base),
    at,
    area: placeArea(role, plan.land),
    qty: 1,
    when: "day",
    gift: PLACE_GIFT[role] ?? { open: true },
  };
}

/** A gift with no spot on the land. */
export function giftItem(role: ItemRole): ItemIn {
  const word = roleLabel(role);
  return {
    role,
    label: role === "feast" ? "the wedding feast" : role === "music" ? "music for the day" : role === "craft" ? "something made by hand" : word.toLowerCase(),
    qty: 1,
    when: "day",
    gift: { open: true, ...(role === "animal" ? { talkFirst: true } : {}) },
  };
}

/** The sentence for the crown of an item, or null for things that are not plants. */
export function crownSentence(item: Pick<Item, "role" | "plantId" | "custom">, years: Years): string | null {
  if (ROLE_KIND[item.role] !== "plant") return null;
  const c = crownAt(item, years);
  if (!c) return null;
  const size = c < 1 ? `${Math.round(c * 100)} cm` : `${r1(c)} m`;
  const when = years === 0 ? "on day one" : `at ${years} years`;
  return `About ${size} across ${when}.`;
}

/** The plant a select can offer in place of this item's plant. */
export function swapChoices(item: Pick<Item, "role" | "plantId">, land: Land): Plant[] {
  return plantsFor(item.role, land);
}
