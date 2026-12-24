/*
 * How whole a design is. Gauges, never a score: each one says where the design
 * stands, how far along the way it is, and one small next step. Nothing here
 * grades a person or declares a design failed. A design grows whole over
 * years, and an empty gauge is just somewhere to start.
 *
 * The eight gauges are the nine layers, the harvest year, how much of the food
 * grows like a forest, water, soil
 * builders, bloom for the bees, homes for wild neighbors and shelter from the
 * wind. After them comes "Design in this order", Yeomans' scale of permanence
 * (climate, the shape of the land, water, ways in, trees, buildings, fences and
 * soil), with a tick for each kind of thing the design already holds.
 *
 * Pure functions with no React and no network. The wording works for a wedding
 * and for a land design alike, so it never names a wedding.
 */

import { plantPoints } from "./geometry";
import { CLIMATE_FIRST, PLANTS, layerHint, layerHintPlants, lifeAt, plantById, plantWord, suitsHere, type Plant } from "./plants";
import { compassVector, harvestBySeason, layerCounts, layerOf, layersGrowing } from "./land";
import { SCALE_OF_PERMANENCE, type ScaleStep } from "./keyline";
import { coldWind, windShelter } from "./scent";
import { LAYERS, ROLE_KIND, SEASONS, gardenStyle, type Compass, type Land, type Layer, type Plan, type Season } from "./types";

/** Where a next step can take the person: a palette group, and a layer to choose in it. */
export interface GaugeGo {
  label: string;
  /** the palette group's id: "forest", "water", "soil", "shelter", "wild", "fruit", "fence" */
  group: string;
  layer?: Layer;
}

export type GaugeId = "layers" | "harvest" | "forest" | "water" | "soil" | "bloom" | "habitat" | "wind";

export interface Gauge {
  id: GaugeId;
  title: string;
  value: number;
  target: number;
  /** what the value counts, for a screen reader: "layers" */
  unit: string;
  /** where it stands, in plain words */
  sentence: string;
  /** one small next step */
  next: string;
  /** a button for the next step, when it can be acted on */
  go?: GaugeGo;
  /** the gauge is full: value has reached target */
  whole: boolean;
  /** what the ring shows: how full it is (0 to 1, never more) and its few characters ("6", "70%"), or nothing when it is full and a tick says so */
  ring: { share: number; text: string };
  /** the gauge read aloud in one plain phrase: "6 of 9 layers", "70 percent of the food grows like a forest" */
  said: string;
  /** the library plants the next step names, each one suited to the land */
  suggests?: string[];
}

type Raw = Omit<Gauge, "ring" | "said"> & { ring?: Gauge["ring"]; said?: string };

/** The ring and the spoken line for a gauge that counts toward a soft target. A count past its target fills the ring and is said as it is. */
function finish(g: Raw): Gauge {
  const share = g.target > 0 ? Math.max(0, Math.min(1, g.value / g.target)) : 0;
  const text = g.whole ? "" : g.value > 99 ? `${Math.round(share * 100)}%` : String(g.value);
  const n = (x: number) => x.toLocaleString("en-US");
  const said = g.value <= g.target ? `${n(g.value)} of ${n(g.target)} ${g.unit}` : `${n(g.value)} ${g.unit}, more than the ${n(g.target)} it asks for`;
  return { ...g, ring: g.ring ?? { share, text }, said: g.said ?? said };
}

/** the season as running copy says it: American "fall" for the code's "autumn" */
const SEASON_NAME: Record<Season, string> = { spring: "spring", summer: "summer", autumn: "fall", winter: "winter" };
const COMPASS_WORD: Record<Compass, string> = { N: "north", NE: "northeast", E: "east", SE: "southeast", S: "south", SW: "southwest", W: "west", NW: "northwest" };
const NUM = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
const num = (n: number) => NUM[n] ?? String(n);

/** "a", "a and b", "a, b and c" */
const list = (words: string[]) => (words.length <= 1 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const suits = (p: Plant, land: Land) => suitsHere(p, land);

/** Plants of our library that suit the land and pass a test, the climate's own first choices first. */
function suggest(land: Land, ok: (p: Plant) => boolean, n = 2): Plant[] {
  const first = CLIMATE_FIRST[land.climate];
  const rank = (p: Plant) => {
    const i = first.indexOf(p.id);
    return i < 0 ? 1000 + PLANTS.indexOf(p) : i;
  };
  return PLANTS.filter((p) => suits(p, land) && ok(p))
    .sort((a, b) => rank(a) - rank(b))
    .slice(0, n);
}
const names = (ps: Plant[]) => list(ps.map(plantWord));

const WATER_HOLD = new Set(["pond", "tank", "well", "creek", "swale"]);
const WATER_SLOW = new Set(["swale", "pond"]);
const WATER_ALL = new Set(["pond", "tank", "well", "creek", "swale", "greywater"]);
const HOMES = new Set(["habitat"]);

/* ---------------- the gauges ---------------- */

export function wholeness(plan: Plan): Gauge[] {
  const land = plan.land;
  const plants = plan.items.filter((i) => ROLE_KIND[i.role] === "plant");
  const roles = new Set(plan.items.map((i) => i.role));
  const count = (pred: (i: Plan["items"][number]) => boolean) => plan.items.filter(pred).reduce((n, i) => n + i.qty, 0);
  // the plants each gauge names, so a check can see every suggestion suits the land
  const offered = new Map<GaugeId, string[]>();
  const offer = (id: GaugeId, ps: Plant[]): Plant[] => {
    offered.set(id, [...(offered.get(id) ?? []), ...ps.map((p) => p.id)]);
    return ps;
  };

  /* ---- layers ---- */
  const growing = layersGrowing(plan.items);
  const filled = LAYERS.filter((l) => growing.has(l.id));
  const empty = LAYERS.filter((l) => !growing.has(l.id));
  const layers: Raw = (() => {
    const value = filled.length;
    const whole = value === 9;
    // a gentle order to suggest: the small and quick layers first, the tall trees last
    const ORDER: Layer[] = [4, 5, 3, 6, 7, 2, 8, 1, 9];
    const pick = ORDER.map((id) => empty.find((l) => l.id === id)).find(Boolean);
    if (pick) offer("layers", layerHintPlants(pick.id, land));
    return {
      id: "layers",
      title: "Layers",
      value,
      target: 9,
      unit: "layers",
      // a plant with no place on the land yet is there, and fills no layer
      sentence: !value
        ? `Nothing is ${plants.length ? "growing on the land" : "planted"} yet, so all nine layers are open.`
        : whole
          ? "All nine layers have something growing."
          : `${cap(num(value))} of the nine layers ${value === 1 ? "has" : "have"} something growing. Still open: ${list(empty.map((l) => l.name.toLowerCase()))}.`,
      next: pick ? `Try a ${pick.name.toLowerCase()}: ${layerHint(pick.id, land)}.` : "Nothing to add. Watch how the layers fill in.",
      ...(pick ? { go: { label: `Place a ${pick.name.toLowerCase()}`, group: "forest", layer: pick.id } } : {}),
      whole,
    };
  })();

  /* ---- the harvest year ---- */
  const harvest: Raw = (() => {
    const by = harvestBySeason(plan);
    const fed = SEASONS.filter((s) => by[s].count > 0);
    const bare = SEASONS.filter((s) => by[s].count === 0);
    const leansOnStorage = land.climate === "cold" || land.climate === "temperate";
    const keeps = SEASONS.some((s) => by[s].keeps > 0);
    const needsKeeper = leansOnStorage && !keeps;
    const whole = fed.length === 4 && !needsKeeper;
    const food = fed.length === 0;
    let sentence: string;
    if (food) sentence = "No food plants yet, so the year is open.";
    else if (!bare.length) sentence = "Something to eat in every season.";
    else sentence = `Food in ${num(fed.length)} of the four seasons. Nothing yet in ${list(bare.map((s) => SEASON_NAME[s]))}.`;
    if (leansOnStorage && !food) sentence += keeps ? " Some of it keeps through winter." : " Nothing here keeps through winter yet, and a land like this leans on what is stored in fall.";

    let next: string;
    let go: GaugeGo | undefined;
    if (bare.length) {
      const s = bare[0];
      const picks = offer("harvest", suggest(land, (p) => p.harvest.includes(s) && p.id !== "culantro"));
      next = picks.length ? `For ${SEASON_NAME[s]}, try ${names(picks)}.` : `Look for a plant that gives food in ${SEASON_NAME[s]}.`;
      if (picks.length) go = { label: `Place a ${LAYERS[picks[0].layer - 1].name.toLowerCase()}`, group: "forest", layer: picks[0].layer };
    } else if (needsKeeper) {
      const picks = offer("harvest", suggest(land, (p) => p.keeps && p.harvest.includes("autumn")));
      next = picks.length ? `Add something that keeps without a freezer, such as ${names(picks)}.` : "Add something that keeps without a freezer: nuts, apples, squash or garlic.";
      if (picks.length) go = { label: `Place a ${LAYERS[picks[0].layer - 1].name.toLowerCase()}`, group: "forest", layer: picks[0].layer };
    } else {
      next = "Nothing to add. Look again after a season of growth.";
    }
    return { id: "harvest", title: "The harvest year", value: fed.length, target: 4, unit: "seasons with food", sentence, next, ...(go ? { go } : {}), whole };
  })();

  /* ---- grows like a forest ---- */
  const forest: Raw = (() => {
    // food from perennials and mixed plantings, against food from single-crop rows. A planting counts for at most ten, so one grove does not drown the rest.
    let mixed = 0;
    let rows = 0;
    const weight = (qty: number) => Math.min(10, Math.max(1, qty));
    for (const i of plan.items) {
      if (i.role === "garden") {
        if (gardenStyle(i) === "rows") rows += Math.min(40, Math.max(1, Math.round(((i.area?.w ?? 4) * (i.area?.h ?? 4)) / 4)));
        else mixed += Math.min(40, new Set((i.mix ?? []).filter((id) => (plantById(id)?.harvest.length ?? 0) > 0)).size);
        continue;
      }
      if (ROLE_KIND[i.role] !== "plant") continue;
      const p = plantById(i.plantId);
      if (!p || !p.harvest.length) continue;
      // an annual in a line or a block of its own is a single-crop row; one in a tree's guild or standing alone is part of a mixed planting
      const inRows = lifeAt(p, land) !== "perennial" && !i.companionOf && (!!i.row || (!!i.area && i.qty > 1));
      if (inRows) rows += weight(i.qty);
      else mixed += weight(i.qty);
    }
    const total = mixed + rows;
    const pct = total ? Math.round((100 * mixed) / total) : 0;
    const target = 70;
    const whole = total > 0 && pct >= target;
    let sentence: string;
    if (!total) sentence = "No food is planted yet, so it can start the way a forest grows.";
    else if (!rows) sentence = "All of the food here comes from perennials and mixed plantings, the way a forest gives it.";
    else if (!mixed) sentence = "The food here grows in single-crop rows so far.";
    else sentence = `About ${pct} in every hundred food plants here are perennials or part of a mixed planting. The rest grow in single-crop rows.`;
    let next: string;
    let go: GaugeGo | undefined;
    if (!total) {
      next = "Start with a few fruit trees and a mixed patch of annuals and perennials, the way a meadow grows.";
      go = { label: "Open trees", group: "fruit" };
    } else if (rows && !whole) {
      const picks = offer("forest", suggest(land, (p) => lifeAt(p, land) === "perennial" && p.harvest.length > 0 && p.layer >= 2 && p.layer <= 3 && !p.spreads && !p.needsPartner));
      next = `A mixed patch can grow beside your rows, or in place of one, whenever you like.${picks.length ? ` A few perennials such as ${names(picks)} would add food that comes back each year.` : ""} Rows are a fine choice too.`;
      go = { label: "Open trees", group: "fruit" };
    } else {
      next = "Nothing to add. Watch how it fills in.";
    }
    return {
      id: "forest",
      title: "Grows like a forest",
      value: pct,
      target,
      unit: "percent of the food from perennials and mixed plantings",
      sentence,
      next,
      ...(go ? { go } : {}),
      whole,
      // a share is said as a share, with the hope (most of it) in words, never "70 of 70 percent"
      ring: { share: pct / 100, text: whole ? "" : `${pct}%` },
      said: total ? `${pct} percent of the food grows like a forest, and I hope for most of it` : "No food planted yet",
    };
  })();

  /* ---- water ---- */
  const water: Raw = (() => {
    const holds = Array.from(WATER_HOLD).filter((r) => roles.has(r as never));
    const slows = Array.from(WATER_SLOW).filter((r) => roles.has(r as never));
    const value = (holds.length ? 1 : 0) + (slows.length ? 1 : 0);
    const asked = " Anything dug is something to ask a local builder or your council about.";
    // each piece of water is named once, with what it does: a pond both holds and slows
    const DOES: Record<string, string> = { pond: "a pond holds it and slows it", tank: "a tank holds it", well: "a spring or well holds it", creek: "a creek carries it", swale: "a swale slows it and lets it soak in" };
    const doing = Array.from(new Set([...holds, ...slows])).map((r) => DOES[r] ?? `a ${r}`);
    let sentence: string;
    let next: string;
    if (value === 2) {
      sentence = `Water is held and slowed here: ${list(doing)}.`;
      next = "Nothing to add. Watch where the rain runs after a storm.";
    } else if (value === 1) {
      sentence = `Water is held here (${list(doing)}), but nothing slows the rain across the land yet.`;
      next = `A swale or a pond would slow it. A swale is a shallow ditch dug level along the slope, so the rain soaks in instead of running off.${asked}`;
    } else {
      sentence = "Nothing holds or slows water yet.";
      next = `Start with water: a pond, a tank or a swale, which is a shallow ditch dug level along the slope so the rain soaks in.${asked}`;
    }
    return {
      id: "water",
      title: "Water",
      value,
      target: 2,
      unit: "ways of caring for water",
      sentence,
      next,
      ...(value < 2 ? { go: { label: "Open water", group: "water" } } : {}),
      whole: value === 2,
      said: value === 2 ? "Water is held and slowed" : value === 1 ? "Water is held, and not yet slowed" : "Nothing holds or slows water yet",
    };
  })();

  /* ---- soil builders ---- */
  const soil: Raw = (() => {
    const total = count((i) => ROLE_KIND[i.role] === "plant");
    const helpers = count((i) => {
      const p = plantById(i.plantId);
      return ROLE_KIND[i.role] === "plant" && !!p && (p.jobs.includes("nitrogen") || p.jobs.includes("mulch"));
    });
    const fruit = count((i) => {
      const p = plantById(i.plantId);
      const layer = layerOf(i);
      return ROLE_KIND[i.role] === "plant" && !!p && p.harvest.length > 0 && !!layer && layer <= 2;
    });
    // a rule of thumb: one helper for every two or three fruit trees
    const target = Math.max(1, Math.ceil(fruit / 3));
    const whole = total > 0 && helpers >= target;
    const n = (x: number) => x.toLocaleString("en-US");
    const helped = helpers === 1 ? "1 plant feeds the soil or makes mulch" : `${n(helpers)} plants feed the soil or make mulch`;
    let sentence: string;
    if (!total) sentence = "Nothing is planted yet.";
    else if (!fruit) sentence = `${helpers ? `${cap(helped)}.` : "No plant here feeds the soil or makes mulch yet."} Once fruit trees go in, one helper for every two or three of them is a good rule of thumb.`;
    else if (whole) sentence = `${cap(helped)}, plenty for the ${fruit === 1 ? "one fruit tree" : `${n(fruit)} fruit trees`} here. One helper for every two or three trees is a good rule of thumb.`;
    else sentence = `The ${fruit === 1 ? "fruit tree here would like a helper" : `${n(fruit)} fruit trees here would like about ${n(target)} helpers`} that feed the soil or make mulch, one for every two or three trees. ${helpers ? `So far ${helped}.` : "There are none yet."}`;
    let next = "Nothing to add. The helpers will feed the soil over the seasons.";
    let go: GaugeGo | undefined;
    if (!whole) {
      const fix = suggest(land, (p) => p.jobs.includes("nitrogen") && p.layer >= 3 && p.layer <= 5, 1);
      // a plant that does both jobs is named once
      const mulch = suggest(land, (p) => p.jobs.includes("mulch") && p.layer >= 3 && p.layer <= 4 && !fix.includes(p), 1);
      const both = offer("soil", [...fix, ...mulch]);
      next = both.length ? `Add a helper: ${names(both)}. A tree's guild, the small group of helper plants around it, is a quick way to do it.` : "Add a plant that feeds the soil or makes mulch.";
      if (both.length) go = { label: `Place a ${LAYERS[both[0].layer - 1].name.toLowerCase()}`, group: "forest", layer: both[0].layer };
    }
    return {
      id: "soil",
      title: "Soil builders",
      value: helpers,
      target,
      unit: "soil helpers",
      sentence,
      next,
      ...(go ? { go } : {}),
      whole,
      said: !fruit ? `${n(helpers)} soil ${helpers === 1 ? "helper" : "helpers"}` : whole ? `${n(helpers)} soil ${helpers === 1 ? "helper" : "helpers"}, plenty for the fruit trees` : `${n(helpers)} soil ${helpers === 1 ? "helper" : "helpers"}, and about ${n(target)} would suit the fruit trees`,
    };
  })();

  /* ---- bloom for the bees ---- */
  const bloom: Raw = (() => {
    const seasons = new Set<Season>();
    let callers = 0;
    for (const i of plants) {
      const p = plantById(i.plantId);
      if (!p) continue;
      if (p.colors.blossomSeason) seasons.add(p.colors.blossomSeason);
      if (p.jobs.includes("pollinators")) callers += i.qty;
    }
    const fed = SEASONS.filter((s) => seasons.has(s));
    const bare = SEASONS.filter((s) => !seasons.has(s));
    // a cold winter has little in blossom, so three seasons is a fine whole there
    const target = land.climate === "cold" ? 3 : 4;
    const value = fed.length;
    const whole = value >= target;
    let sentence: string;
    if (!fed.length) sentence = "No plant with a known blossom season yet.";
    else if (!bare.length) sentence = "Something is in blossom in every season.";
    else sentence = `Something is in blossom in ${list(fed.map((s) => SEASON_NAME[s]))}. Nothing yet in ${list(bare.map((s) => SEASON_NAME[s]))}.`;
    if (callers) sentence += ` ${callers.toLocaleString("en-US")} ${callers === 1 ? "plant calls" : "plants call"} pollinators.`;
    let next = "Nothing to add. Watch who visits.";
    let go: GaugeGo | undefined;
    if (!whole) {
      const s = bare[0];
      const picks = offer("bloom", suggest(land, (p) => p.colors.blossomSeason === s && p.layer <= 5));
      next = picks.length ? `For blossom in ${SEASON_NAME[s]}, try ${names(picks)}.` : `Look for a plant that blossoms in ${SEASON_NAME[s]}.`;
      if (picks.length) go = { label: `Place a ${LAYERS[picks[0].layer - 1].name.toLowerCase()}`, group: "forest", layer: picks[0].layer };
    }
    return { id: "bloom", title: "Bloom for the bees", value, target, unit: "seasons in blossom", sentence, next, ...(go ? { go } : {}), whole };
  })();

  /* ---- homes for wild neighbors ---- */
  const habitat: Raw = (() => {
    const homes = count((i) => HOMES.has(i.role));
    const pond = roles.has("pond");
    const hedge = roles.has("fence-tree") || roles.has("fence-shrub");
    const parts: string[] = [];
    if (homes) parts.push(homes === 1 ? "one made home" : `${num(homes)} made homes`);
    if (pond) parts.push("a pond");
    if (hedge) parts.push("a living fence");
    const value = homes + (pond ? 1 : 0) + (hedge ? 1 : 0);
    const target = 3;
    const sentence = parts.length ? `Homes for wild neighbors: ${list(parts)}.` : "No homes for wild neighbors yet.";
    return {
      id: "habitat",
      title: "Homes for wild neighbors",
      value,
      target,
      unit: "homes for wild neighbors",
      sentence,
      next: value >= target ? "Nothing to add. Leave a corner wild as well, and see who comes." : "Add a home: an owl box, a brush pile, a bat box or a frog corner. Wild animals live their own lives and eat what they eat. A home only makes room for them, and I hope they stay.",
      ...(value < target ? { go: { label: "Open wild neighbors", group: "wild" } } : {}),
      whole: value >= target,
    };
  })();

  /* ---- shelter from the wind ---- */
  const wind: Raw = (() => {
    // the cold season's wind is the one a windbreak is for: the open data's cooler months, else the land's own
    const from = coldWind(land)?.from;
    if (!from) {
      return {
        id: "wind",
        title: "Shelter from wind",
        value: 0,
        target: 1,
        unit: "wind side with shelter",
        sentence: "I do not know which way the wind comes from yet.",
        next: "Say where the wind comes from in the land's details, and I can look for shelter on that side.",
        whole: false,
        ring: { share: 0, text: "" },
        said: "The wind's direction is not known yet",
      };
    }
    const v = compassVector(from, land.upIs);
    const half = Math.abs(v.x) * (land.widthM / 2) + Math.abs(v.y) * (land.depthM / 2);
    const mid = { x: land.widthM / 2, y: land.depthM / 2 };
    let value = 0;
    for (const i of plants) {
      const p = plantById(i.plantId);
      if (!p || !p.jobs.includes("windbreak")) continue;
      for (const pt of plantPoints(i)) {
        const along = ((pt.x - mid.x) * v.x + (pt.y - mid.y) * v.y) / Math.max(1, half);
        if (along >= 0.4) value++;
      }
    }
    const target = 5;
    const side = COMPASS_WORD[from];
    const picks = offer("wind", suggest(land, (p) => p.jobs.includes("windbreak") && p.layer <= 3 && p.crownM <= 8));
    const shelter = windShelter(plan).suggestions[0];
    const next = (() => {
      if (value >= target) return "Nothing to add. A row takes a few years to give real shelter.";
      const plain = `Plant a row along the ${side} edge. ${picks.length ? `${cap(names(picks))} do this well.` : ""}`.trim();
      if (!shelter) return plain;
      if (shelter.line && shelter.clearOfWinterSun) {
        const plants = offer("wind", shelter.plantIds.map((id) => plantById(id)).filter((p): p is Plant => !!p).slice(0, 2));
        return `A gentle line of ${names(plants)} across the wind has a place on your land that leaves the winter sun on ${shelter.label}.`;
      }
      return `I could not find a place for a tall windbreak that leaves the winter sun, so a low hedge on the ${side} side would shelter without taking the light.`;
    })();
    return {
      id: "wind",
      title: "Shelter from wind",
      value,
      target,
      unit: "windbreak plants on the windward side",
      sentence: value ? `${value.toLocaleString("en-US")} windbreak ${value === 1 ? "plant stands" : "plants stand"} on the ${side} side, where the wind comes from.` : `Nothing shelters the ${side} side yet, where the wind comes from.`,
      next,
      ...(value < target ? { go: { label: "Open the living fence", group: "fence" } } : {}),
      whole: value >= target,
    };
  })();

  return [layers, harvest, forest, water, soil, bloom, habitat, wind].map(finish).map((g) => (offered.has(g.id) ? { ...g, suggests: offered.get(g.id) } : g));
}

/** The one line the panel shows while it is closed: "6 of 9 layers, food in 3 seasons". */
export function wholenessLine(gauges: Gauge[]): string {
  const layers = gauges.find((g) => g.id === "layers");
  const harvest = gauges.find((g) => g.id === "harvest");
  const n = layers?.value ?? 0;
  const f = harvest?.value ?? 0;
  return `${n} of 9 layers, ${f ? `food in ${f} ${f === 1 ? "season" : "seasons"}` : "no food yet"}`;
}

/** How many gauges are full. Said as a plain count, never as a grade. */
export const wholeCount = (gauges: Gauge[]) => gauges.filter((g) => g.whole).length;

/* ---------------- design in this order ---------------- */

export interface OrderStep {
  id: ScaleStep["id"];
  title: string;
  why: string;
  /** the design already holds something of this kind */
  done: boolean;
  /** the palette group that holds it, or "sun" for the Sun, wind and water panel */
  group: string;
  button: string;
}

/** Said once above the list: where the order comes from. A paraphrase, not a quote. */
export const ORDER_SOURCE =
  "The order follows P. A. Yeomans' Keyline scale of permanence, from what is hardest to change to what is easiest, woven with what the Ringing Cedars books ask of a family's land.";

/** what each step of the scale has for a button, and where it opens */
const ORDER_BUTTONS: Record<ScaleStep["id"], { group: string; button: string }> = {
  climate: { group: "sun", button: "See the sun and wind" },
  "land-shape": { group: "sun", button: "See how the land lies" },
  water: { group: "water", button: "Open water" },
  ways: { group: "shelter", button: "Open paths" },
  trees: { group: "fruit", button: "Open trees" },
  buildings: { group: "shelter", button: "Open buildings" },
  fences: { group: "fence", button: "Open the living fence" },
  soil: { group: "soil", button: "Open soil" },
};

/** The steps are Yeomans' scale of permanence, in his order, with his reasons put plainly. */
export function designOrder(plan: Plan): OrderStep[] {
  const roles = new Set(plan.items.map((i) => i.role));
  const any = (...r: string[]) => r.some((x) => roles.has(x as never));
  const counts = layerCounts(plan);
  const land = plan.land;
  const helpers = plan.items.some((i) => {
    const p = plantById(i.plantId);
    return !!p && (p.jobs.includes("nitrogen") || p.jobs.includes("mulch"));
  });
  const done: Record<ScaleStep["id"], boolean> = {
    climate: !!land.facts || land.zone != null,
    "land-shape": !!(land.slopeFaces ?? land.facts?.slopeFaces),
    water: any("pond", "tank", "well", "creek", "swale", "greywater"),
    ways: any("path"),
    trees: counts[1] + counts[2] > 0,
    buildings: any("house", "building", "sleep-shelter", "bath", "gazebo", "hens", "goats", "hives"),
    fences: any("fence-tree", "fence-shrub", "zone"),
    soil: any("compost", "blackwater") || helpers,
  };
  return SCALE_OF_PERMANENCE.map((s) => ({ id: s.id, title: s.name, why: s.why, done: done[s.id], ...ORDER_BUTTONS[s.id] }));
}