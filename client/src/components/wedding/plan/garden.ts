/*
 * Gardens that grow like a forest, in the editor. Pure rules the garden's
 * panel, the "What grows here?" offer and the sun window note's button share:
 * the steps they send, which trees a young forest garden grows between, why a
 * plant is in a mix, and the words for the years. Nothing here touches the
 * network or the page.
 *
 * Everything comes from `shared/wedding/polyculture.ts`, so every plant suits
 * the land and the same land with the same seed always gives the same mix.
 */

import { plantPoints } from "@shared/wedding/geometry";
import { layerOf } from "@shared/wedding/land";
import { PLANTS, lifeAt, plantById, plantWord, type Life, type Plant } from "@shared/wedding/plants";
import { polycultureFor, sunWindow, youngForestMix, type MixReason, type PolyMix, type SunWindow, type YoungMix } from "@shared/wedding/polyculture";
import type { Strength } from "@shared/wedding/guilds";
import type { ItemIn, Step } from "@shared/wedding/steps";
import { DEFAULT_GARDEN_STYLE, LIMITS, ROLE_KIND, gardenStyle, type GardenStyle, type Item, type Land, type Layer, type Plan, type Point, type Years } from "@shared/wedding/types";

/** The square meters a garden holds. A garden with no size yet counts as a modest patch. */
export function gardenAreaM2(item: Pick<Item, "area">): number {
  return item.area ? Math.max(1, item.area.w * item.area.h) : 40;
}

/** The style a garden has, saying the default plainly. */
export const styleOf = (item: Pick<Item, "role" | "style">): GardenStyle => gardenStyle({ role: "garden", style: item.style }) ?? DEFAULT_GARDEN_STYLE;

/** A new seed for "Suggest a mix again": a different but equally balanced mix each time it is asked. */
export const freshSeed = (n: number): string => `again-${n}`;

/* ---------------- the offer, right after a garden is placed ---------------- */

/** The mix to suggest for a garden: a polyculture sized by its area. */
export function suggestedMix(land: Land, item: Pick<Item, "area">, seed?: string): PolyMix {
  return polycultureFor(land, { areaM2: gardenAreaM2(item), ...(seed ? { seed } : {}) });
}

/** "Plant this mix": one `item.update` that sets the garden's `mix`, sized by its area. */
export function plantMixStep(item: Pick<Item, "id" | "area">, land: Land, seed?: string): Step {
  return { step: "item.update", id: item.id, patch: { mix: suggestedMix(land, item, seed).ids } };
}

/* ---------------- young trees, and the sun between them ---------------- */

/** How near a tree's points must be to a garden's edge for the garden to grow between them, in meters. */
const NEAR_M = 5;

/** A tree a young forest garden could grow between: a tree or low tree with a place, or a row or a grove of them. */
export function isTree(item: Item): boolean {
  if (ROLE_KIND[item.role] !== "plant" || !item.at || item.role === "companion") return false;
  const layer = layerOf(item);
  return layer !== undefined && layer <= 2;
}

/** Every tree of the plan a young forest garden could grow between. */
export const treesOf = (items: Item[]): Item[] => items.filter(isTree);

/** The trees whose points are inside this garden or near its edge: they are chosen for you. */
export function treesNear(garden: Pick<Item, "at" | "area">, items: Item[]): Item[] {
  if (!garden.at) return [];
  const w = (garden.area?.w ?? 10) / 2 + NEAR_M;
  const h = (garden.area?.h ?? 8) / 2 + NEAR_M;
  const at = garden.at;
  return treesOf(items).filter((t) => plantPoints(t).some((p) => Math.abs(p.x - at.x) <= w && Math.abs(p.y - at.y) <= h));
}

/** What to call each tree in the list: its own label, with where it stands when several are called the same. */
export function treeNames(trees: Item[]): Record<string, string> {
  const count = new Map<string, number>();
  for (const t of trees) count.set(t.label, (count.get(t.label) ?? 0) + 1);
  const out: Record<string, string> = {};
  for (const t of trees) out[t.id] = (count.get(t.label) ?? 0) > 1 && t.at ? `${t.label}, ${Math.round(t.at.x)} m across, ${Math.round(t.at.y)} m down` : t.label;
  return out;
}

/** The sun window for the chosen trees, or null when none are chosen. */
export function windowFor(trees: Item[], land: Land): SunWindow | null {
  return trees.length ? sunWindow(trees, land) : null;
}

/** The three moments a young forest garden is shown at: the first year, five years on, and twenty. */
export const YOUNG_YEARS: Years[] = [0, 5, 20];

export interface YoungStage {
  years: Years;
  /** "Day one", "At 5 years", "At 20 years" */
  title: string;
  mix: YoungMix;
  /** the light has not changed since the stage before, so the mix is the same */
  sameAsBefore: boolean;
}

/** What the mix is at day one, five years and twenty, for the chosen trees. */
export function youngStages(land: Land, trees: Item[], areaM2: number, seed?: string): YoungStage[] {
  const stages = YOUNG_YEARS.map((years) => ({
    years,
    title: years === 0 ? "Day one" : `At ${years} years`,
    mix: youngForestMix(land, trees, years, { areaM2, ...(seed ? { seed } : {}) }),
  }));
  return stages.map((s, i) => ({ ...s, sameAsBefore: i > 0 && s.mix.ids.join(",") === stages[i - 1].mix.ids.join(",") }));
}

/** The stage the design's years control points at: the nearest of the three. */
export function stageNearest(stages: YoungStage[], years: Years): YoungStage {
  return stages.reduce((best, s) => (Math.abs(s.years - years) < Math.abs(best.years - years) ? s : best), stages[0]);
}

/** Why the three mixes differ, said once, kindly. */
export const YOUNG_LEAD = "While the trees are small the ground is bright, so sun lovers like squash, beans and corn do well. As the crowns close, the mix moves to plants that take shade: greens, alliums, berries, herbs and mushrooms.";

/* ---------------- the sun window note's button ---------------- */

/** The button on the sun window note. */
export const GROW_ANNUALS = "Grow annuals here while the trees are young";

/** The trees the sun window note speaks of: the same young trees `landNotes` reads. */
export function youngTreesOf(items: Item[]): Item[] {
  return items.filter((i) => !!i.at && (i.role === "orchard" || i.role === "child-tree" || (i.role === "layer-plant" && layerOf(i) === 2)));
}

const r1 = (n: number) => Math.round(n * 10) / 10;

/** The garden's size between these trees: their spread, with a little room around it, kept on the land. */
function boxAround(points: Point[], land: Pick<Land, "widthM" | "depthM">): { at: Point; area: { w: number; h: number } } {
  const pad = 2;
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const x0 = Math.max(0, Math.min(...xs) - pad);
  const x1 = Math.min(land.widthM, Math.max(...xs) + pad);
  const y0 = Math.max(0, Math.min(...ys) - pad);
  const y1 = Math.min(land.depthM, Math.max(...ys) + pad);
  const w = Math.min(land.widthM, Math.min(LIMITS.landMaxM, Math.max(4, x1 - x0)));
  const h = Math.min(land.depthM, Math.min(LIMITS.landMaxM, Math.max(4, y1 - y0)));
  return { at: { x: r1((x0 + x1) / 2), y: r1((y0 + y1) / 2) }, area: { w: r1(w), h: r1(h) } };
}

/**
 * A young forest garden over these young trees, with its mix for the first
 * years: one new garden, ready for one `item.add`. Null when there are no
 * trees with a place.
 */
export function youngForestItem(trees: Item[], land: Land): ItemIn | null {
  const placed = trees.filter((t) => !!t.at);
  if (!placed.length) return null;
  const points = placed.flatMap((t) => plantPoints(t));
  const { at, area } = boxAround(points, land);
  const mix = youngForestMix(land, placed, 0, { areaM2: area.w * area.h });
  return {
    role: "garden",
    label: "the young forest garden",
    at,
    area,
    qty: Math.max(1, mix.ids.length),
    when: "day",
    style: "young-forest",
    mix: mix.ids,
    gift: { open: false },
  };
}

/** The one step the sun window note's button sends. */
export function growAnnualsStep(items: Item[], land: Land): Step | null {
  const item = youngForestItem(youngTreesOf(items), land);
  return item ? { step: "item.add", item } : null;
}

/* ---------------- the mix as a list ---------------- */

export interface MixRow {
  plant: Plant;
  /** "annual", "biennial" or "perennial" where this land is */
  life: Life;
  reason: MixReason;
}

const CAP = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const list = (words: string[]) => (words.length <= 1 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`);

const STRENGTH_OF: Record<string, Strength | undefined> = {
  nitrogen: "well shown",
  pollinators: "well shown",
  ground: "well shown",
  mulch: "widely practiced",
  scent: "widely practiced",
  wildlife: "widely practiced",
  pest: "tradition says",
  "deep-roots": "tradition says",
};
const JOB_TITLE: Record<string, string> = {
  nitrogen: "Feeds the soil",
  pest: "Confuses pests",
  "deep-roots": "Reaches deep",
  mulch: "Makes mulch",
  pollinators: "Calls the pollinators",
  ground: "Covers the ground",
  food: "Gives food",
  scent: "Brings scent",
  wildlife: "Hosts wild neighbors",
};
const JOB_ORDER = ["nitrogen", "pest", "deep-roots", "mulch", "pollinators", "ground", "food", "scent", "wildlife"] as const;

/** Why any plant of the library is in a mix, in the guilds' words, with the same modest strength word. Food makes no claim. */
export function whyInMix(p: Plant): MixReason {
  const job = JOB_ORDER.find((j) => (j === "food" ? p.harvest.length > 0 : (p.jobs as string[]).includes(j))) ?? "wildlife";
  const w = CAP(plantWord(p));
  const lower = plantWord(p);
  const why: Record<(typeof JOB_ORDER)[number], string> = {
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
  const strength = STRENGTH_OF[job];
  return { id: p.id, name: p.name, job, title: JOB_TITLE[job], why: why[job], ...(strength ? { strength } : {}) };
}

/** The plants of a mix as rows, from the shrubs down to the mushrooms. Ids the library no longer knows are left out. */
export function mixRows(mix: string[] | undefined, land: Land): MixRow[] {
  const rows: MixRow[] = [];
  for (const id of mix ?? []) {
    const plant = plantById(id);
    if (plant) rows.push({ plant, life: lifeAt(plant, land), reason: whyInMix(plant) });
  }
  return rows.sort((a, b) => a.plant.layer - b.plant.layer || a.plant.name.localeCompare(b.plant.name));
}

export interface MixGroup {
  layer: Layer;
  rows: MixRow[];
}

/** The mix's rows grouped by layer. */
export function groupByLayer(rows: MixRow[]): MixGroup[] {
  const out: MixGroup[] = [];
  for (const r of rows) {
    const last = out[out.length - 1];
    if (last && last.layer === r.plant.layer) last.rows.push(r);
    else out.push({ layer: r.plant.layer, rows: [r] });
  }
  return out;
}

/** What a mix gives by season: the plants that are ready in each, counting what keeps as winter food. */
export function bySeason(rows: MixRow[]): { season: "spring" | "summer" | "autumn" | "winter"; names: string[] }[] {
  return (["spring", "summer", "autumn", "winter"] as const).map((season) => ({
    season,
    names: rows.filter((r) => r.plant.harvest.includes(season) || (season === "winter" && r.plant.keeps && r.plant.harvest.length > 0)).map((r) => r.plant.name),
  }));
}

/** "36 plants, 7 layers, food in four seasons" for any mix, in the same words the suggestion uses. */
export function mixSummary(rows: MixRow[]): string {
  const layers = new Set(rows.map((r) => r.plant.layer)).size;
  const seasons = bySeason(rows).filter((s) => s.names.length).length;
  const num = ["no", "one", "two", "three", "four"];
  return `${rows.length} ${rows.length === 1 ? "plant" : "plants"}, ${layers} ${layers === 1 ? "layer" : "layers"}, food in ${num[seasons] ?? seasons} ${seasons === 1 ? "season" : "seasons"}`;
}

/** The library plants that suit this land and could be added to a mix, by layer, leaving out any already there. */
export function addable(land: Land, mix: string[] | undefined): Plant[] {
  const have = new Set(mix ?? []);
  return PLANTS.filter(
    (p) =>
      p.layer >= 2 &&
      p.layer <= 8 &&
      !have.has(p.id) &&
      !p.needsPartner &&
      p.climates.includes(land.climate) &&
      (land.zone == null || (p.zones[0] <= land.zone && land.zone <= p.zones[1])),
  ).sort((a, b) => a.layer - b.layer || a.name.localeCompare(b.name));
}

/* ---------------- the steps a garden's panel sends ---------------- */

/** Changing how a garden grows changes only that: the mix stays. */
export const styleStep = (id: string, style: GardenStyle): Step => ({ step: "item.update", id, patch: { style } });

/** Set the whole mix. */
export const mixStep = (id: string, mix: string[]): Step => ({ step: "item.update", id, patch: { mix } });

/** The mix without one plant. */
export const withoutPlant = (mix: string[] | undefined, plantId: string): string[] => (mix ?? []).filter((x) => x !== plantId);

/** The mix with one more plant, up to forty and never twice. */
export function withPlant(mix: string[] | undefined, plantId: string): string[] {
  const have = mix ?? [];
  return have.includes(plantId) || have.length >= LIMITS.mix ? have : [...have, plantId];
}

/** Whether a plan has a garden that grows in this style. */
export const hasGardenIn = (plan: Pick<Plan, "items">, style: GardenStyle): boolean => plan.items.some((i) => i.role === "garden" && styleOf(i) === style);
