/*
 * Wind and scent, as pure functions. `scentPlan(plan)` looks at each house or
 * building with windows that open, works out which windows the usual warm-season
 * breeze comes through, and suggests where a few fragrant plants from the
 * library would send their scent in: upwind of the window, about 5 to 25 meters
 * away, spread across the seasons so something is in bloom for most of the year.
 * `windShelter(plan)` suggests where a windbreak would shelter the house and the
 * garden from the cold-season wind without shading them on the shortest day
 * (it asks `winterShade`).
 *
 * Every result is data: a plain sentence in Rye's first person, points on the
 * map to suggest, and plant ids. Every claim is modest. The wind swings with the
 * weather and the hills, the open data is coarse, and a plant's scent carries
 * a short way on a still evening, so each result says it is a place to start.
 * Nothing here touches the network, the clock or the disk.
 */

import { compassVector } from "./land";
import { onTheLand } from "./geometry";
import { plantById, plantWord, PLANTS, type Plant } from "./plants";
import { sunLatitude, winterShade } from "./sun";
import { COMPASS, type Compass, type Item, type Land, type Point } from "./types";

type PlanLike = { land: Land; items: Item[] };

const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y;
const add = (a: Point, b: Point, k = 1): Point => ({ x: a.x + b.x * k, y: a.y + b.y * k });
const len = (a: Point) => Math.hypot(a.x, a.y);
const r1 = (n: number) => Math.round(n * 10) / 10;
const rot = (v: Point, deg: number): Point => {
  const a = (deg * Math.PI) / 180;
  return { x: v.x * Math.cos(a) - v.y * Math.sin(a), y: v.x * Math.sin(a) + v.y * Math.cos(a) };
};
const WORDS: Record<Compass, string> = { N: "north", NE: "northeast", E: "east", SE: "southeast", S: "south", SW: "southwest", W: "west", NW: "northwest" };
const idx = (c: Compass) => COMPASS.indexOf(c);
/** the smallest turn between two compass points, in degrees (0 to 180) */
const turn = (a: Compass, b: Compass) => {
  const d = Math.abs(idx(a) - idx(b)) % 8;
  return Math.min(d, 8 - d) * 45;
};

/** a lone sentence that never reads as a list: "a, b and c" */
const listWords = (xs: string[]) => (xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/* ---------------- the pieces on the land ---------------- */

const HOUSE_ROLES = new Set(["house", "building"]);
const hasWindows = (it: Item) => HOUSE_ROLES.has(it.role) && !!it.at && !!it.windows?.length;

/** a building's footprint (or a guess of one) */
const sizeOf = (it: Item) => it.area ?? { w: 8, h: 6 };

/** the point on a building's wall where a window on that compass side would be */
function windowPoint(it: Item, side: Compass, upIs: Compass): Point {
  const v = compassVector(side, upIs);
  const { w, h } = sizeOf(it);
  const at = it.at as Point;
  return { x: at.x + (Math.abs(v.x) > 0.3 ? Math.sign(v.x) * (w / 2) : 0), y: at.y + (Math.abs(v.y) > 0.3 ? Math.sign(v.y) * (h / 2) : 0) };
}

/** whether a point is inside something already standing there, with a little room around it */
function crowded(p: Point, items: Item[], skip?: string): boolean {
  for (const it of items) {
    if (it.id === skip || !it.at || it.path || it.role === "zone") continue;
    if (it.area) {
      if (Math.abs(p.x - it.at.x) <= it.area.w / 2 + 1.5 && Math.abs(p.y - it.at.y) <= it.area.h / 2 + 1.5) return true;
    } else if (len({ x: p.x - it.at.x, y: p.y - it.at.y }) < 2) return true;
  }
  return false;
}

/** a spot is usable when it and a meter and a half around it are on the land */
function roomy(land: Land, p: Point): boolean {
  return [p, add(p, { x: 1.5, y: 0 }), add(p, { x: -1.5, y: 0 }), add(p, { x: 0, y: 1.5 }), add(p, { x: 0, y: -1.5 })].every((q) => onTheLand(land, q));
}

/* ---------------- the wind we have ---------------- */

/** where the warm-season wind comes from: the land's own, else the open data's year-round wind */
export function warmWind(land: Land): Compass | undefined {
  return land.windFrom ?? land.facts?.windFrom;
}

/** where the cold-season wind comes from: the open data's cooler months, else the land's own wind */
export function coldWind(land: Land): { from: Compass; cooler: boolean } | undefined {
  if (land.facts?.winterWindFrom) return { from: land.facts.winterWindFrom, cooler: true };
  const w = land.windFrom ?? land.facts?.windFrom;
  return w ? { from: w, cooler: false } : undefined;
}

/* ---------------- scented plants for this climate ---------------- */

const SEASON_ORDER = ["spring", "summer", "autumn", "winter", "warm"] as const;
type Bloom = (typeof SEASON_ORDER)[number];
/** the plants whose scent is best at night, which we say in the words */
const NIGHT = new Set(["jasmine", "honeysuckle"]);

const bloomOf = (p: Plant): Bloom => p.colors.blossomSeason ?? "warm";

/** "lavender through summer" */
export function bloomWords(p: Plant): string {
  const name = plantWord(p);
  if (NIGHT.has(p.id)) return `${name} through the warm nights`;
  switch (bloomOf(p)) {
    case "spring":
      return `${name} in spring`;
    case "summer":
      return p.heightM > 3 ? `${name} in early summer` : `${name} through summer`;
    case "autumn":
      return `${name} into the fall`;
    case "winter":
      return `${name} in winter`;
    default:
      return `${name} through the warm months`;
  }
}

/**
 * Three or four plants from the library with the scent job that suit this land's
 * climate (and its zone, when known), spread across the seasons where the
 * library allows: one for each season that has one, then more, favoring a
 * different kind of plant each time. Low plants come first, tall ones last.
 */
export function scentPlants(land: Pick<Land, "climate" | "zone">, count = 4): Plant[] {
  const ofClimate = PLANTS.filter((p) => p.jobs.includes("scent") && p.climates.includes(land.climate));
  const zoned = land.zone === undefined ? ofClimate : ofClimate.filter((p) => land.zone! >= p.zones[0] && land.zone! <= p.zones[1]);
  const pool = zoned.length >= 2 ? zoned : ofClimate;
  const chosen: Plant[] = [];
  const left = [...pool];
  const take = (p: Plant) => {
    chosen.push(p);
    left.splice(left.indexOf(p), 1);
  };
  // one for each season that has a plant, perennial and woody ones first so the bloom comes back each year
  for (const season of SEASON_ORDER) {
    if (chosen.length >= count) break;
    const here = left.filter((p) => bloomOf(p) === season).sort((a, b) => b.heightM - a.heightM);
    if (here.length) take(here[0]);
  }
  // then more, each of a layer we do not have yet
  while (chosen.length < count && left.length) {
    const seen = new Set(chosen.map((p) => p.layer));
    take(left.find((p) => !seen.has(p.layer)) ?? left[0]);
  }
  return chosen.sort((a, b) => a.heightM - b.heightM);
}

/* ---------------- the scent plan ---------------- */

export interface ScentSpot {
  at: Point;
  /** meters from the window, straight upwind */
  distanceM: number;
  plantId: string;
  name: string;
  /** "lavender through summer" */
  when: string;
}

export interface ScentSuggestion {
  kind: "scent";
  /** the house or building with the windows */
  itemId: string;
  label: string;
  /** where the breeze comes from, and the window side it comes through */
  windFrom: Compass;
  windowSide: Compass;
  /** the other sides of that building the breeze also reaches */
  alsoSides: Compass[];
  /** where that window is on the map */
  windowAt: Point;
  /** the plain sentence for the screen, in Rye's voice, modest about what it knows */
  sentence: string;
  /** a few places on the land to suggest a plant: one per plant, each its own point */
  spots: ScentSpot[];
  plantIds: string[];
  /** what already stands upwind: its own sentence each */
  existing: { itemId: string; label: string; sentence: string }[];
  /** one line on how sure we are */
  honest: string;
}

export interface ScentPlan {
  /** true when there is at least one suggestion */
  ok: boolean;
  /** when there is no plan, the gentle invitation that says what to add */
  invite?: string;
  windFrom?: Compass;
  suggestions: ScentSuggestion[];
}

const HONEST = "The wind swings with the weather and the hills, and a plant's scent carries only a short way, so this is a place to start. Stand there on a breezy evening and see.";

/** how many plants in a mix or a patch have scent, by id */
const scentIdsOf = (it: Item): string[] => {
  const ids = [it.plantId, ...(it.mix ?? [])].filter((x): x is string => !!x);
  return ids.filter((id) => plantById(id)?.jobs.includes("scent"));
};

/**
 * For each house or building with windows: which window the usual breeze comes
 * through, where fragrant plants would send their scent in, and what is
 * already there. No windows, or no known wind, gives a gentle invitation and
 * no suggestions.
 */
export function scentPlan(plan: PlanLike): ScentPlan {
  const { land, items } = plan;
  const wind = warmWind(land);
  const houses = items.filter(hasWindows);
  if (!items.some((it) => HOUSE_ROLES.has(it.role) && it.at)) {
    return { ok: false, invite: "Put a house on the map, and tell me which sides have windows that open, and I'll look for where a fragrant plant would send its scent in.", suggestions: [] };
  }
  if (!houses.length) {
    return { ok: false, invite: "Tell me which sides of your house have windows that open, and I'll look for where a fragrant plant would send its scent in.", suggestions: [] };
  }
  if (!wind) {
    return { ok: false, invite: "I need to know which way the wind usually blows. Look up your place, or set the wind yourself, and I'll look for where a fragrant plant would reach your windows.", suggestions: [] };
  }
  const wv = compassVector(wind, land.upIs); // toward where the wind comes from
  const plants = scentPlants(land);
  const suggestions: ScentSuggestion[] = [];

  for (const house of houses) {
    const sides = Array.from(new Set(house.windows ?? [])).sort((a, b) => turn(a, wind) - turn(b, wind) || idx(a) - idx(b));
    const best = sides[0];
    const gap = turn(best, wind);
    if (gap > 90) {
      // no window faces the breeze: the scent has to wrap around the building, so keep the plants close to the nearest window
      suggestions.push(far(house, best, wind, land, plants));
      continue;
    }
    const base = windowPoint(house, best, land.upIs);
    const spots = placeSpots(land, items, house, base, wv, plants);
    const also = sides.filter((s) => s !== best && turn(s, wind) <= 45);
    const existing = existingUpwind(items, house, base, wv);
    const side = WORDS[best];
    const names = spots.map((s) => s.when);
    const reach = spots.length ? `${Math.round(Math.min(...spots.map((s) => s.distanceM)))} to ${Math.round(Math.max(...spots.map((s) => s.distanceM)))} meters` : "a few meters";
    const lead = `On most days the breeze here comes from the ${WORDS[wind]}, so the ${side} windows of ${house.label || "the house"} are the ones it comes through.`;
    const body = spots.length
      ? ` I'd put fragrant plants upwind of them, ${reach} out: ${listWords(names)}.`
      : " I could not find a free spot upwind on your land. A pot or two by the window would still help.";
    const ex = existing.length ? ` ${existing[0].sentence}` : "";
    suggestions.push({
      kind: "scent",
      itemId: house.id,
      label: house.label || "the house",
      windFrom: wind,
      windowSide: best,
      alsoSides: also,
      windowAt: base,
      sentence: lead + body + ex,
      spots,
      plantIds: spots.map((s) => s.plantId),
      existing,
      honest: HONEST,
    });
  }
  return { ok: suggestions.length > 0, windFrom: wind, suggestions };
}

/** no window faces into the breeze: say so, and put the plants right by the window nearest to it */
function far(house: Item, side: Compass, wind: Compass, land: Land, plants: Plant[]): ScentSuggestion {
  const base = windowPoint(house, side, land.upIs);
  const out = compassVector(side, land.upIs);
  const spots: ScentSpot[] = [];
  plants.slice(0, 2).forEach((p, i) => {
    const at = add(base, out, 4 + i * 3);
    if (roomy(land, at)) spots.push({ at, distanceM: 4 + i * 3, plantId: p.id, name: p.name, when: bloomWords(p) });
  });
  return {
    kind: "scent",
    itemId: house.id,
    label: house.label || "the house",
    windFrom: wind,
    windowSide: side,
    alsoSides: [],
    windowAt: base,
    sentence: `On most days the breeze here comes from the ${WORDS[wind]}, and none of the windows I know about face into it. ${spots.length ? `A fragrant plant just outside the ${WORDS[side]} window, like ${listWords(spots.map((s) => s.when))}, would still scent the air on quiet days.` : "A pot or two by a window would still scent the air on quiet days."}`,
    spots,
    plantIds: spots.map((s) => s.plantId),
    existing: [],
    honest: HONEST,
  };
}

/** a spot upwind for each plant, the low ones near the window and the tall ones out toward 25 meters */
function placeSpots(land: Land, items: Item[], house: Item, base: Point, wv: Point, plants: Plant[]): ScentSpot[] {
  const n = plants.length;
  const side: Point = { x: -wv.y, y: wv.x };
  const out: ScentSpot[] = [];
  const taken: Point[] = [];
  plants.forEach((p, i) => {
    // nearer to farther: about 6, 11, 17 and 23 meters
    const want = n <= 1 ? 8 : 6 + (i * 17) / (n - 1);
    const lateral = [0, 3, -3, 5, -5, 7, -7].map((l) => (i % 2 ? -l : l));
    for (const dEnd of [0, -1, -2, -3, -4, -5, 1, 2, 3]) {
      const d = want + dEnd * 1.2;
      if (d < 5 || d > 25) continue;
      for (const l of lateral) {
        const at = add(add(base, wv, d), side, l);
        const q = { x: r1(at.x), y: r1(at.y) };
        if (!roomy(land, q) || crowded(q, items, house.id) || taken.some((t) => len({ x: t.x - q.x, y: t.y - q.y }) < 3)) continue;
        taken.push(q);
        out.push({ at: q, distanceM: Math.round(d), plantId: p.id, name: p.name, when: bloomWords(p) });
        return;
      }
    }
  });
  return out;
}

/** scented plants that already stand upwind of a window, within 3 to 30 meters */
function existingUpwind(items: Item[], house: Item, base: Point, wv: Point): ScentSuggestion["existing"] {
  const out: ScentSuggestion["existing"] = [];
  for (const it of items) {
    if (it.id === house.id || !it.at || it.path) continue;
    const ids = scentIdsOf(it);
    if (!ids.length) continue;
    const v = { x: it.at.x - base.x, y: it.at.y - base.y };
    const d = len(v);
    if (d < 3 || d > 30 || dot(v, wv) / d < 0.5) continue;
    const name = (plantById(ids[0]) ? plantWord(plantById(ids[0]) as Plant) : it.label);
    const what = it.mix?.length || it.role === "garden" ? `The ${name} in ${it.label || "your garden"}` : `Your ${it.label || name}`;
    out.push({ itemId: it.id, label: it.label || name, sentence: `${what} already stands upwind, about ${Math.round(d)} meters away, so some of its scent will reach the window.` });
  }
  return out.sort((a, b) => a.sentence.localeCompare(b.sentence)).slice(0, 3);
}

/* ---------------- wind shelter ---------------- */

export interface ShelterSuggestion {
  kind: "windbreak";
  /** what it shelters: a house or garden, by item id */
  protects: string[];
  label: string;
  /** where the cold wind comes from */
  windFrom: Compass;
  /** the line to draw for a windbreak, crosswind, a few points. Absent when no spot would not shade the house in winter. */
  line?: Point[];
  /** the plants from the library that make a good windbreak here, tallest first */
  plantIds: string[];
  /** the tallest one's full height in meters, and how far its shelter reaches downwind (about ten times its height) */
  heightM?: number;
  reachM?: number;
  /** the sun on the shortest day does not reach the house through it */
  clearOfWinterSun: boolean;
  sentence: string;
  honest: string;
}

export interface ShelterPlan {
  ok: boolean;
  invite?: string;
  suggestions: ShelterSuggestion[];
}

const SHELTER_HONEST = "A windbreak takes years to reach its height, and the shelter it gives is patchy near its ends. This is a first look from open data. Something to consider, and a local nursery or builder can say what suits your ground.";

/** windbreak plants for this land, evergreens first, and the ones nearest a good 15 meters tall */
export function windbreakPlants(land: Pick<Land, "climate" | "zone">): Plant[] {
  const all = PLANTS.filter((p) => p.jobs.includes("windbreak") && p.climates.includes(land.climate) && (p.layer === 1 || p.layer === 2 || p.layer === 3));
  const zoned = land.zone === undefined ? all : all.filter((p) => land.zone! >= p.zones[0] && land.zone! <= p.zones[1]);
  const pool = zoned.length ? zoned : all;
  return [...pool].sort((a, b) => Number(b.evergreen) - Number(a.evergreen) || Math.abs(a.heightM - 15) - Math.abs(b.heightM - 15));
}

/** is a point downwind of a line of trees, within ten times their height, and not far to either side? */
function sheltered(line: Point[], wv: Point, heightM: number, p: Point): boolean {
  const mid = { x: (line[0].x + line[line.length - 1].x) / 2, y: (line[0].y + line[line.length - 1].y) / 2 };
  const v = { x: p.x - mid.x, y: p.y - mid.y };
  const down = -dot(v, wv);
  const across = Math.abs(v.x * -wv.y + v.y * wv.x);
  return down > 0 && down <= heightM * 10 && across <= len({ x: line[0].x - line[line.length - 1].x, y: line[0].y - line[line.length - 1].y }) / 2 + heightM;
}

/**
 * Where a windbreak would shelter the house and the garden from the cold
 * season's wind without shading them on the shortest day: a line across the
 * wind, upwind of the house, tried at a few distances and angles until the sun
 * at noon in midwinter gets past it (`winterShade`). Without a house or a garden,
 * or without a known wind, it gives an invitation and nothing else.
 */
export function windShelter(plan: PlanLike): ShelterPlan {
  const { land, items } = plan;
  const wind = coldWind(land);
  const houses = items.filter((it) => HOUSE_ROLES.has(it.role) && it.at);
  const gardens = items.filter((it) => it.role === "garden" && it.at);
  if (!houses.length && !gardens.length) {
    return { ok: false, invite: "Put a house or a garden on the map, and I'll look for where a windbreak would shelter it from the cold wind.", suggestions: [] };
  }
  if (!wind) {
    return { ok: false, invite: "I need to know which way the cold wind blows. Look up your place, or set the wind yourself, and I'll look for where a windbreak would help.", suggestions: [] };
  }
  const { lat } = sunLatitude(land);
  const wv = compassVector(wind.from, land.upIs);
  const plants = windbreakPlants(land);
  const out: ShelterSuggestion[] = [];
  const done = new Set<string>();

  const targets = [...houses, ...gardens];
  for (const t of targets) {
    if (done.has(t.id)) continue;
    const also = targets.filter((o) => o.id !== t.id && !done.has(o.id));
    const result = shelterFor(land, t, also, wind, wv, plants, lat);
    // anything else that stands in this line's shelter is covered by it
    const covered = result.line && result.heightM ? also.filter((o) => sheltered(result.line as Point[], wv, result.heightM as number, o.at as Point)).map((o) => o.id) : [];
    result.protects.push(...covered);
    for (const id of [t.id, ...covered]) done.add(id);
    out.push(result);
  }
  return { ok: out.length > 0, suggestions: out };
}

function footprintCorners(it: Item): Point[] {
  const at = it.at as Point;
  const { w, h } = sizeOf(it);
  return [at, { x: at.x - w / 2, y: at.y - h / 2 }, { x: at.x + w / 2, y: at.y - h / 2 }, { x: at.x - w / 2, y: at.y + h / 2 }, { x: at.x + w / 2, y: at.y + h / 2 }];
}

function shelterFor(land: Land, target: Item, others: Item[], wind: { from: Compass; cooler: boolean }, wv: Point, plants: Plant[], lat: number): ShelterSuggestion & { protects: string[] } {
  const label = target.label || (target.role === "garden" ? "the garden" : "the house");
  const spots = [target, ...others.filter((o) => len({ x: (o.at as Point).x - (target.at as Point).x, y: (o.at as Point).y - (target.at as Point).y }) < 40)];
  const when = wind.cooler ? "In the cooler months the wind here most often comes from" : "On most days the wind here comes from";
  const lead = `${when} the ${WORDS[wind.from]}.`;
  const base = { kind: "windbreak" as const, protects: [target.id], label, windFrom: wind.from, honest: SHELTER_HONEST };
  const { real } = sunLatitude(land);
  const sunNote = real ? "" : " I am guessing at the winter sun until I have a place.";

  const trees = plants.length ? plants : [];
  for (const tree of trees) {
    const H = tree.heightM;
    const crown = Math.max(tree.crownM, 2);
    const mate = plants.find((p) => p.id !== tree.id && p.layer === 1 && p.heightM < H && p.heightM >= 6);
    const shrub = plants.find((p) => p.layer <= 3 && p.layer >= 2 && p.heightM >= 2 && p.heightM <= 8 && p.id !== tree.id);
    const ids = [tree.id, ...(mate ? [mate.id] : []), ...(shrub ? [shrub.id] : [])];
    for (const turnDeg of [0, 20, -20, 40, -40, 60, -60]) {
      const dir = rot(wv, turnDeg);
      for (let d = Math.max(8, H); d <= Math.min(6 * H, 80); d += 4) {
        const centre = add(target.at as Point, dir, d);
        const cross: Point = { x: -dir.y, y: dir.x };
        const half = Math.min(18, Math.max(7, sizeOf(target).w));
        let line: Point[] | undefined;
        for (const shrink of [1, 0.8, 0.6, 0.45]) {
          const pts = [-1, -0.5, 0, 0.5, 1].map((s) => {
            const bow = 1.6 * (1 - s * s); // a gentle curve that holds the wind in its arm
            const p = add(add(centre, cross, s * half * shrink), dir, bow);
            return { x: r1(p.x), y: r1(p.y) };
          });
          if (pts.every((p) => roomy(land, p) && !crowded(p, others.concat(target), undefined))) {
            line = pts;
            break;
          }
        }
        if (!line) continue;
        const shades = spots.some((s) => footprintCorners(s).some((c) => line!.some((p) => winterShade({ at: p, heightM: H, crownM: crown, evergreen: tree.evergreen }, c, lat, land.upIs).shades)));
        if (shades) continue;
        const reach = Math.round(H * 10);
        return {
          ...base,
          line,
          plantIds: ids,
          heightM: H,
          reachM: reach,
          clearOfWinterSun: true,
          sentence: `${lead} A windbreak of ${listWords(ids.map((id) => plantWord(plantById(id) as Plant)))}, planted in a gentle line across the wind about ${Math.round(d)} meters from ${label}, would take the edge off it. Full grown it is about ${H} meters tall and its shelter reaches a good way downwind. Placed there, the winter noon sun should still get past it.${sunNote}`,
        };
      }
    }
  }
  return {
    ...base,
    plantIds: plants.slice(0, 3).map((p) => p.id),
    clearOfWinterSun: false,
    sentence: `${lead} I could not find a spot on this land for a tall windbreak that leaves ${label} in the winter sun. A low hedge close to the windward side would shelter it without taking the light.${sunNote}`,
  };
}
