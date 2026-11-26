/*
 * Gardens that grow like a forest. We lean toward food that looks like a
 * diverse, healthy forest, meadow or savanna, and away from rows of one crop,
 * so this file builds the plantings that do it:
 *
 *  - `polycultureFor`: a blended guild of thirty or forty annuals and
 *    perennials that suit the land, balanced on purpose.
 *  - `youngForestMix` and `sunWindow`: the annuals to grow between young trees
 *    while the sun still reaches the ground, and an honest guess at how long
 *    that lasts.
 *  - `gardenWords`: the plain words for each of the three garden styles.
 *
 * Everything comes from our own plant library, so every plant suits the land's
 * climate and zone. Nothing is random: the same land and seed always give the
 * same mix. Every claim carries the same modest strength word the guilds use,
 * and nothing promises a harvest or a health benefit. Pure functions with no
 * React and no network. The garden's family tree is the plants' own `family`
 * field, found from each Latin name, so the limit of a quarter from one family
 * is kept exactly.
 */

import { crownAt, matureCrown, plantPoints } from "./geometry";
import type { Strength } from "./guilds";
import { DEFAULT_ZONE, PLANTS, lifeAt, plantById, plantWord, type Plant } from "./plants";
import { LIMITS, ROLE_KIND, SEASONS, type Climate, type GardenStyle, type Item, type Land, type Layer, type Point, type Season, type Years } from "./types";

/* ---------------- what a mix is made of ---------------- */

/** The work a plant does in a mix, said in the guilds' own words. */
export type MixJob = "nitrogen" | "pest" | "deep-roots" | "mulch" | "pollinators" | "ground" | "food" | "scent" | "wildlife";

/** Why one plant is in a mix. */
export interface MixReason {
  id: string;
  /** "Kale" */
  name: string;
  job: MixJob;
  /** a few plain words: "Feeds the soil" */
  title: string;
  /** one plain sentence */
  why: string;
  /** how well the claim is backed, for the jobs that make a claim. Food makes none. */
  strength?: Strength;
}

export interface PolyMix {
  /** plant ids for `Item.mix`, by layer from the shrubs down to the mushrooms */
  ids: string[];
  /** the distinct layers the plants stand in */
  layers: Layer[];
  /** the seasons something is ready to eat, counting what keeps as winter food */
  seasons: Season[];
  /** how many keep through a winter without a freezer */
  keeps: number;
  /** how many are annual or biennial where this land is, and how many are perennial */
  annuals: number;
  perennials: number;
  /** "36 plants, 7 layers, food in four seasons" */
  summary: string;
  /** why each plant is there, in the same order as `ids` */
  reasons: MixReason[];
}

export interface MixOptions {
  /** how many plants. Default 36, or by `areaM2` when that is given. 6 to 40. */
  size?: number;
  /** the patch's size in square meters: a small patch gets fewer plants */
  areaM2?: number;
  /** a different seed gives a different but equally balanced mix */
  seed?: string;
}

const JOB_TITLE: Record<MixJob, string> = {
  nitrogen: "Feeds the soil",
  pest: "Hides plants by scent",
  "deep-roots": "Reaches deep",
  mulch: "Makes mulch",
  pollinators: "Calls the pollinators",
  ground: "Covers the ground",
  food: "Gives food",
  scent: "Brings scent",
  wildlife: "Hosts wild neighbors",
};

const JOB_STRENGTH: Partial<Record<MixJob, Strength>> = {
  nitrogen: "well shown",
  pollinators: "well shown",
  ground: "well shown",
  mulch: "widely practiced",
  scent: "widely practiced",
  wildlife: "widely practiced",
  pest: "tradition says",
  "deep-roots": "tradition says",
};

/** The order a plant's reason is chosen in when nothing in particular brought it: the scarce jobs first. */
const JOB_ORDER: MixJob[] = ["nitrogen", "pest", "deep-roots", "mulch", "pollinators", "ground", "food", "scent", "wildlife"];

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const NUM_WORD = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const numWord = (n: number) => NUM_WORD[n] ?? String(n);
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const list = (words: string[]) => (words.length <= 1 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`);

const suits = (p: Plant, land: Land) => p.climates.includes(land.climate) && (land.zone == null || (p.zones[0] <= land.zone && land.zone <= p.zones[1]));

/** A small repeatable number between 0 and 1 for a string, so ties break the same way every time. */
function unit(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h ^= h >>> 15;
  h = Math.imul(h, 2246822519);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

/** The seasons a plant puts food on the table, counting what keeps as winter food. */
const feeds = (p: Plant): Season[] => (p.harvest.length ? (p.keeps && !p.harvest.includes("winter") ? [...p.harvest, "winter"] : p.harvest) : []);

/** How many plants a patch of this many square meters holds: 30 to 40 from about 30 m2 up, fewer below. */
export function mixSizeFor(areaM2: number): number {
  return clamp(Math.round(8 + 4 * Math.sqrt(Math.max(0, areaM2))), 12, LIMITS.mix);
}

/* ---------------- choosing, with every need met on purpose ---------------- */

interface Need {
  key: string;
  /** the job a plant picked for this need is said to do, when it names one */
  job?: MixJob;
  count: number;
  test: (p: Plant) => boolean;
}

interface Choice {
  plant: Plant;
  job?: MixJob;
}

interface ChooseOptions {
  seed: string;
  land: Land;
  /** the share of annual and biennial plants to aim for */
  annualShare: number;
  /** the share of the mix to aim for in each layer */
  layerShare: Partial<Record<Layer, number>>;
  /** the most plants one layer may give */
  layerCap?: Partial<Record<Layer, number>>;
  /** a nudge for a plant, for what the caller cares about besides the needs */
  bonus?: (p: Plant) => number;
}

const CORE_JOBS: MixJob[] = ["nitrogen", "pest", "deep-roots", "mulch", "pollinators", "ground"];

/**
 * Pick `n` plants one at a time. Each round, a plant scores for every need still
 * open that it meets (a scarce need counts for more), for the layer and the
 * kind of life the mix is short of, and for being from a family not yet used
 * much. No family ever gives more than a quarter. Ties break by a seeded
 * number, so the same inputs give the same mix.
 */
function choose(pool: Plant[], n: number, needs: Need[], o: ChooseOptions): Choice[] {
  const picked: Choice[] = [];
  const left = new Set(pool);
  const have = needs.map(() => 0);
  const family = new Map<string, number>();
  const layerHave = new Map<Layer, number>();
  let annuals = 0;
  const familyCap = Math.max(2, Math.floor(n / 4));
  while (picked.length < n && left.size) {
    // how many of the plants still left could meet each open need
    const avail = needs.map((nd, i) => (have[i] < nd.count ? Array.from(left).filter(nd.test).length : 0));
    let best: { p: Plant; score: number; job?: MixJob } | null = null;
    for (const p of Array.from(left)) {
      const fam = family.get(p.family) ?? 0;
      if (fam >= familyCap) continue;
      const lay = layerHave.get(p.layer) ?? 0;
      if (o.layerCap && o.layerCap[p.layer] != null && lay >= (o.layerCap[p.layer] as number)) continue;
      let score = 0;
      let job: MixJob | undefined;
      let jobScore = -1;
      needs.forEach((nd, i) => {
        if (have[i] >= nd.count || !nd.test(p)) return;
        const w = 10 + 24 / Math.max(1, avail[i]);
        score += w;
        if (nd.job && w > jobScore) {
          jobScore = w;
          job = nd.job;
        }
      });
      const share = (o.layerShare[p.layer] ?? 0.02) * n;
      score += clamp((share - lay) * 3, -9, 6);
      if (picked.length >= 3) {
        const frac = annuals / picked.length;
        const annual = lifeAt(p, o.land) !== "perennial";
        score += (annual ? o.annualShare - frac : frac - o.annualShare) * 10;
      }
      score += p.jobs.filter((j) => CORE_JOBS.includes(j as MixJob)).length * 0.8;
      if (p.harvest.length) score += 1.5;
      score -= fam * 2.5;
      score += unit(`${o.seed}|${o.land.climate}|${p.id}`) * 2.5;
      if (o.bonus) score += o.bonus(p);
      if (!best || score > best.score || (score === best.score && p.id < best.p.id)) best = { p, score, job };
    }
    if (!best) break;
    const p = best.p;
    left.delete(p);
    needs.forEach((nd, i) => {
      if (have[i] < nd.count && nd.test(p)) have[i]++;
    });
    family.set(p.family, (family.get(p.family) ?? 0) + 1);
    layerHave.set(p.layer, (layerHave.get(p.layer) ?? 0) + 1);
    if (lifeAt(p, o.land) !== "perennial") annuals++;
    picked.push({ plant: p, ...(best.job ? { job: best.job } : {}) });
  }
  return picked;
}

/** The seasons the pool can feed at all, so a mix asks only for what the land gives. */
const seasonsOf = (pool: Plant[]) => SEASONS.filter((s) => pool.some((p) => feeds(p).includes(s)));

function reasonFor(p: Plant, hint: MixJob | undefined, extra?: string): MixReason {
  const job = hint ?? JOB_ORDER.find((j) => (j === "food" ? p.harvest.length > 0 : p.jobs.includes(j))) ?? "wildlife";
  const w = cap(plantWord(p));
  const lower = plantWord(p);
  const why: Record<MixJob, string> = {
    nitrogen: `${w} teams up with soil bacteria to make nitrogen for its neighbors.`,
    pest: `Growers say the strong scent of ${lower} confuses the insects that find their food by smell.`,
    "deep-roots": `${w} sends deep roots down, and they open the soil for shallower roots to share.`,
    mulch: `${w} has big leaves or stalks I can cut back and lay down as mulch.`,
    pollinators: `The flowers of ${lower} keep bees and other pollinators near.`,
    ground: `${w} covers bare soil, so weeds have less room.`,
    food: `${w} gives food in ${list(p.harvest)}${p.keeps ? ", and it keeps through winter" : ""}.`,
    scent: `${w} brings fragrance on the air.`,
    wildlife: `${w} feeds or shelters birds and insects.`,
  };
  const strength = JOB_STRENGTH[job];
  return { id: p.id, name: p.name, job, title: JOB_TITLE[job], why: extra ? `${why[job]} ${extra}` : why[job], ...(strength ? { strength } : {}) };
}

/* ---------------- the mixed polyculture ---------------- */

/**
 * A blended guild for a garden of this land, with no rows: annuals and
 * perennials together, in layers from the shrubs to the mushrooms.
 *
 * It covers every job (nitrogen, pollinators, ground cover, deep roots, mulch,
 * pest confusers), fills at least five layers, gives food in every season the
 * land's own plants allow with plenty that keeps where winters are cold, never
 * takes more than a quarter of the plants from one botanical family, and
 * leaves out anything that spreads hard enough to take over a patch, and
 * anything that needs a second plant to fruit.
 */
export function polycultureFor(land: Land, opts: MixOptions = {}): PolyMix {
  const n = clamp(Math.round(opts.size ?? (opts.areaM2 != null ? mixSizeFor(opts.areaM2) : 36)), 6, LIMITS.mix);
  const seed = opts.seed ?? "";
  const pool = PLANTS.filter(
    (p) =>
      p.layer >= 2 &&
      p.layer <= 8 &&
      suits(p, land) &&
      !p.spreads &&
      !p.needsPartner &&
      (p.layer !== 2 || (n >= 30 && p.crownM <= 4.5)) &&
      (p.layer !== 3 || p.crownM <= 3.2),
  );
  const scale = n / 36;
  const k = (base: number) => Math.max(1, Math.round(base * scale));
  const cold = land.climate === "cold" || land.climate === "temperate";
  const fed = seasonsOf(pool);
  const needs: Need[] = [
    { key: "nitrogen", job: "nitrogen", count: k(3), test: (p) => p.jobs.includes("nitrogen") },
    { key: "nitrogen-perennial", job: "nitrogen", count: pool.some((p) => p.jobs.includes("nitrogen") && p.life === "perennial") ? 1 : 0, test: (p) => p.jobs.includes("nitrogen") && p.life === "perennial" },
    { key: "pest", job: "pest", count: k(3), test: (p) => p.jobs.includes("pest") },
    { key: "deep-roots", job: "deep-roots", count: k(2), test: (p) => p.jobs.includes("deep-roots") },
    { key: "mulch", job: "mulch", count: k(2), test: (p) => p.jobs.includes("mulch") },
    { key: "pollinators", job: "pollinators", count: k(4), test: (p) => p.jobs.includes("pollinators") },
    { key: "ground", job: "ground", count: k(3), test: (p) => p.jobs.includes("ground") },
    { key: "keeps", job: "food", count: k(cold ? 5 : 3), test: (p) => p.keeps },
    ...fed.map((s): Need => ({ key: `season:${s}`, job: "food", count: k(4), test: (p) => feeds(p).includes(s) })),
    ...([3, 4, 5, 6, 7] as Layer[]).map((l): Need => ({ key: `layer:${l}`, count: n >= 24 ? 2 : 1, test: (p) => p.layer === l })),
    { key: "layer:8", count: n >= 24 ? 1 : 0, test: (p) => p.layer === 8 },
  ];
  const picked = choose(pool, Math.min(n, pool.length), needs, {
    seed,
    land,
    annualShare: 0.45,
    layerShare: { 2: 0.03, 3: 0.17, 4: 0.27, 5: 0.14, 6: 0.14, 7: 0.14, 8: 0.05 },
    layerCap: { 2: 2, 8: 2 },
  });
  picked.sort((a, b) => a.plant.layer - b.plant.layer || a.plant.name.localeCompare(b.plant.name));
  const plants = picked.map((c) => c.plant);
  const layers = Array.from(new Set(plants.map((p) => p.layer))).sort((a, b) => a - b) as Layer[];
  const seasons = SEASONS.filter((s) => plants.some((p) => feeds(p).includes(s)));
  const annuals = plants.filter((p) => lifeAt(p, land) !== "perennial").length;
  return {
    ids: plants.map((p) => p.id),
    layers,
    seasons,
    keeps: plants.filter((p) => p.keeps).length,
    annuals,
    perennials: plants.length - annuals,
    summary: `${plants.length} plants, ${layers.length} layers, food in ${numWord(seasons.length)} ${seasons.length === 1 ? "season" : "seasons"}`,
    reasons: picked.map((c) => reasonFor(c.plant, c.job)),
  };
}

/* ---------------- the sun between young trees ---------------- */

/** An item the sun window can read: a tree, a row or a grove of them. An Item fits, and so does a starter's item before it has an id. */
export type TreeLike = Pick<Item, "role" | "qty"> & Partial<Pick<Item, "id" | "plantId" | "custom" | "layer" | "at" | "row" | "area">>;

/** Where a tree sits among the nine layers, enough to tell a tree from a shrub. */
function treeLayer(t: TreeLike): number {
  if (t.layer) return t.layer;
  const p = plantById(t.plantId);
  if (p) return p.layer;
  return t.role === "family-tree" || t.role === "great-tree" ? 1 : t.role === "orchard" || t.role === "child-tree" || t.role === "fence-tree" ? 2 : 9;
}

const ANCHORS: Years[] = [0, 5, 20, 50, 150];

/** How wide this tree's crown is after any number of years, between the years the map knows. */
function crownCurve(t: TreeLike): (years: number) => number {
  const sized = { role: t.role, plantId: t.plantId, custom: t.custom, layer: t.layer };
  const values = ANCHORS.map((a) => crownAt(sized, a));
  return (y) => {
    if (y >= 150) return values[4];
    for (let i = 1; i < ANCHORS.length; i++) {
      if (y <= ANCHORS[i]) {
        const t0 = ANCHORS[i - 1];
        const f = (y - t0) / (ANCHORS[i] - t0);
        return values[i - 1] + (values[i] - values[i - 1]) * f;
      }
    }
    return values[4];
  };
}

/** Shade reaches past a crown when the sun is low, so a cold land counts each crown wider. */
const SHADE_REACH: Record<Climate, number> = { cold: 1.4, temperate: 1.25, mediterranean: 1.15, subtropical: 1.1, arid: 1.1, tropical: 1 };

/** The ground is "mostly sunny" under this share of crown cover, and "mostly shaded" over the next. */
const FADING = 0.25;
const SHADED = 0.5;
/** The longest window said in numbers. */
const FAR = 60;

interface Stand {
  /** the median distance from each tree to its nearest neighbor, meters */
  spacingM: number;
  /** the average crown after the given years, meters */
  crown: (years: number) => number;
}

/** What the trees stand like: their spacing and how fast their crowns grow. Null when there are no trees. */
function standOf(trees: readonly TreeLike[]): Stand | null {
  const kept = trees.filter((t) => ROLE_KIND[t.role] === "plant" && !!t.at && (treeLayer(t) <= 2 || t.role === "orchard" || t.role === "child-tree") && matureCrown({ role: t.role, plantId: t.plantId, custom: t.custom, layer: t.layer }) > 0);
  if (!kept.length) return null;
  const pts: Point[] = [];
  let weight = 0;
  const curves = kept.map((t, i) => {
    const mine = plantPoints({ id: t.id ?? `tree${i}`, at: t.at, row: t.row, area: t.area, qty: t.qty });
    pts.push(...mine);
    weight += mine.length;
    return { curve: crownCurve(t), n: mine.length, t };
  });
  const step = Math.max(1, Math.ceil(pts.length / 240));
  const sample = pts.filter((_, i) => i % step === 0);
  let spacing: number;
  if (sample.length >= 2) {
    const nearest = sample.map((a, i) => Math.min(...sample.map((b, j) => (i === j ? Infinity : Math.hypot(a.x - b.x, a.y - b.y)))));
    nearest.sort((x, y) => x - y);
    spacing = nearest[Math.floor(nearest.length / 2)];
  } else {
    const t = kept[0];
    spacing = plantById(t.plantId)?.spacingM ?? matureCrown({ role: t.role, plantId: t.plantId, custom: t.custom, layer: t.layer }) * 0.75;
  }
  spacing = Math.max(0.3, spacing);
  return { spacingM: spacing, crown: (y) => curves.reduce((s, c) => s + c.curve(y) * c.n, 0) / Math.max(1, weight) };
}

/** The share of the ground between the trees that their crowns, with their reach, cover after this many years. */
function coverAt(stand: Stand, land: Land, years: number): number {
  const c = stand.crown(years) * SHADE_REACH[land.climate];
  return Math.min(1, (Math.PI * (c / 2) ** 2) / (stand.spacingM * stand.spacingM));
}

export interface SunWindow {
  /** true when the crowns already shade the ground, so there is no sunny window */
  none: boolean;
  /** the range, in years from planting: the ground starts to fade about here, and is mostly shaded by there */
  fromYears: number;
  toYears: number;
  /** "about 4 to 6 years" */
  text: string;
  /** the plain statement of how it was worked out */
  how: string;
  /** how far apart the trees stand, meters */
  spacingM: number;
}

const r1 = (n: number) => Math.round(n * 10) / 10;

/**
 * An honest guess at how long the ground between young trees stays mostly
 * sunny, from the trees' spacing and how wide their crowns grow year by year.
 * Wider spacing gives longer. Null when there are no trees to read.
 */
export function sunWindow(trees: readonly TreeLike[], land: Land): SunWindow | null {
  const stand = standOf(trees);
  if (!stand) return null;
  let lo = -1;
  let hi = -1;
  for (let y = 0; y <= FAR; y++) {
    const cover = coverAt(stand, land, y);
    if (lo < 0 && cover >= FADING) lo = y;
    if (hi < 0 && cover >= SHADED) {
      hi = y;
      break;
    }
  }
  const reach = SHADE_REACH[land.climate];
  const how =
    `I worked it out from how far apart the trees stand, about ${r1(stand.spacingM)} m, and how wide their crowns grow year by year, about ${r1(stand.crown(5))} m across at five years and ${r1(stand.crown(20))} m at twenty. ` +
    `The ground counts as mostly sunny while the crowns cover under a quarter of it, and as mostly shaded once they cover half. ` +
    (reach > 1 ? `Since the sun sits lower here, I counted each crown about ${Math.round((reach - 1) * 100)} percent wider than it is. ` : "") +
    "Real shade also depends on the trees you choose, the slope and how far from the equator you are, so watch the light and treat this as a guess.";
  if (hi === 0) {
    return { none: true, fromYears: 0, toYears: 0, text: "none, since the crowns already shade the ground", how, spacingM: r1(stand.spacingM) };
  }
  if (hi < 0) {
    return { none: false, fromYears: Math.max(1, lo < 0 ? FAR : lo), toYears: FAR, text: `more than ${FAR} years`, how, spacingM: r1(stand.spacingM) };
  }
  const from = Math.max(1, Math.min(lo < 0 ? hi : lo, hi));
  const to = Math.max(from, hi);
  return { none: false, fromYears: from, toYears: to, text: from === to ? `about ${to} years` : `about ${from} to ${to} years`, how, spacingM: r1(stand.spacingM) };
}

export interface YoungMix {
  /** plant ids for `Item.mix` */
  ids: string[];
  /** "sun": the crowns are small and the ground is bright. "turning": the light is thinning. "shade": the crowns have closed. */
  phase: "sun" | "turning" | "shade";
  /** how much of the ground the crowns cover at that time, in percent */
  coverPct: number;
  /** how many of the plants take part shade, and how many want the open sun */
  partShade: number;
  sunLovers: number;
  summary: string;
  reasons: MixReason[];
}

/**
 * For the first years of a food forest: the annuals and short lived plants to
 * grow between the young trees while the sun still reaches the ground. As the
 * crowns close, the mix moves from the sun lovers (squash, corn, tomatoes) to
 * the plants that take part shade (leafy greens, alliums, berries, herbs,
 * mushrooms). With no trees it stays a sunny mix.
 */
export function youngForestMix(land: Land, trees: readonly TreeLike[], years: Years, opts: MixOptions = {}): YoungMix {
  const stand = standOf(trees);
  const cover = stand ? coverAt(stand, land, years) : 0;
  const phase: YoungMix["phase"] = cover < FADING ? "sun" : cover < SHADED ? "turning" : "shade";
  const wanted = clamp(Math.round(opts.size ?? (opts.areaM2 != null ? mixSizeFor(opts.areaM2) : 24)), 6, LIMITS.mix);
  const pool = PLANTS.filter(
    (p) =>
      p.layer >= 3 &&
      p.layer <= 8 &&
      suits(p, land) &&
      !p.spreads &&
      !p.needsPartner &&
      p.crownM <= (lifeAt(p, land) === "perennial" ? 2.5 : 3.2) &&
      (lifeAt(p, land) !== "perennial" || p.layer <= 6 || p.layer === 8) &&
      (phase !== "shade" || p.light === "part"),
  );
  const n = Math.min(wanted, pool.length);
  const k = (base: number) => Math.max(1, Math.round((base * n) / 24));
  const fed = seasonsOf(pool);
  const needs: Need[] = [
    { key: "nitrogen", job: "nitrogen", count: k(2), test: (p) => p.jobs.includes("nitrogen") },
    { key: "pest", job: "pest", count: k(2), test: (p) => p.jobs.includes("pest") },
    { key: "pollinators", job: "pollinators", count: k(3), test: (p) => p.jobs.includes("pollinators") },
    { key: "ground", job: "ground", count: k(2), test: (p) => p.jobs.includes("ground") },
    { key: "keeps", job: "food", count: k(3), test: (p) => p.keeps },
    ...fed.map((s): Need => ({ key: `season:${s}`, job: "food", count: k(3), test: (p) => feeds(p).includes(s) })),
    ...([3, 4, 5, 6] as Layer[]).map((l): Need => ({ key: `layer:${l}`, count: n >= 12 ? 1 : 0, test: (p) => p.layer === l })),
  ];
  const picked = choose(pool, n, needs, {
    seed: opts.seed ?? "young",
    land,
    annualShare: phase === "sun" ? 0.7 : phase === "turning" ? 0.45 : 0.2,
    layerShare: { 3: 0.14, 4: 0.26, 5: 0.2, 6: 0.16, 7: 0.1, 8: 0.06 },
    bonus: (p) => (phase === "sun" ? (p.light === "sun" ? 2.5 : -1) : phase === "turning" ? (p.light === "part" ? 3 : 0) : 0),
  });
  picked.sort((a, b) => a.plant.layer - b.plant.layer || a.plant.name.localeCompare(b.plant.name));
  const plants = picked.map((c) => c.plant);
  const partShade = plants.filter((p) => p.light === "part").length;
  const sunLovers = plants.length - partShade;
  const light: Record<YoungMix["phase"], string> = {
    sun: "The crowns are still small, so the ground is bright.",
    turning: "The light is thinning as the crowns grow, so this one still does well.",
    shade: "The crowns have closed, so this one takes the shade.",
  };
  const summary: Record<YoungMix["phase"], string> = {
    sun: `${plants.length} plants for the sunny first years`,
    turning: `${plants.length} plants for the years the light is thinning`,
    shade: `${plants.length} plants for the shade of closing crowns`,
  };
  return {
    ids: plants.map((p) => p.id),
    phase,
    coverPct: Math.round(cover * 100),
    partShade,
    sunLovers,
    summary: summary[phase],
    reasons: picked.map((c) => reasonFor(c.plant, c.job, lightLine(c.plant, light[phase]))),
  };
}

/** The light line fits only a plant it is true for: a sun lover in the open, a shade taker under crowns. */
function lightLine(p: Plant, line: string): string {
  return line.startsWith("The crowns have closed") && p.light !== "part" ? "" : line;
}

/* ---------------- the words for each garden style ---------------- */

export interface GardenWords {
  /** the style's own name */
  name: string;
  /** one warm line */
  line: string;
  /** one honest trade-off, said kindly */
  tradeOff: string;
}

const WORDS: Record<GardenStyle, GardenWords> = {
  polyculture: {
    name: "Mixed polyculture",
    line: "Polyculture means many kinds of plants grown together. Here it is thirty or forty annuals and perennials mixed like a meadow, with no cut beds, so something is nearly always in flower or ready to pick.",
    tradeOff: "It looks wild at first, and it takes a season or two to learn where everything is, so picking is more of a stroll than a straight line.",
  },
  "young-forest": {
    name: "Young forest garden",
    line: "Food plants grown between the young trees, so you can eat well from the land while the trees grow and the sun still reaches the ground.",
    tradeOff: "The light fades as the crowns close, so the plants change every few years, from sun lovers to the ones that like shade.",
  },
  rows: {
    name: "Rows",
    line: "Straight lines of one crop each, easy to sow, weed and walk, and easy to read at a glance.",
    tradeOff: "More soil stays bare between the lines, so rows often ask for more weeding and watering, and a whole row tends to struggle together in a hard week.",
  },
};

/** The name, one warm line and one honest trade-off for a garden style. */
export const gardenWords = (style: GardenStyle): GardenWords => WORDS[style];

/** A plant's zone used when the land has none, for callers that want the same guess this file makes. */
export const zoneOf = (land: Pick<Land, "climate" | "zone">): number => land.zone ?? DEFAULT_ZONE[land.climate];
