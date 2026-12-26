/*
 * Guild Builder's puzzle, built from the site's own plant library and guild rules
 * (shared/wedding/plants.ts, shared/wedding/guilds.ts): real hardiness zones,
 * climates, food forest layers and the jobs each plant does.
 *
 * A puzzle is a fruit tree on a piece of land. Four helpers go at its foot. They
 * score by covering the six guild jobs, by stacking three understory layers, and
 * only if they can live on that land. Every deal is checked to have a perfect answer.
 * Pure functions, no React, so the game and the tests share them.
 */

import { CORE_GUILD_JOBS, tooKeenAtFoot } from "@shared/wedding/guilds";
import { lifeAt, PLANTS, plantById, type Plant } from "@shared/wedding/plants";
import { LAYERS, type Climate, type Layer } from "@shared/wedding/types";

export const GUILD_SPOTS = 4;
export const LAYERS_NEEDED = 3;
/** the understory a helper can come from: shrub, herb, ground cover and root */
export const HELPER_LAYERS: Layer[] = [3, 4, 5, 6];
export const JOBS = CORE_GUILD_JOBS;
export type CoreJob = (typeof JOBS)[number]["job"];
const CORE = new Set<string>(JOBS.map((j) => j.job));

export interface Land {
  tree: string;
  climate: Climate;
  zone: number;
}

/** a few real places a fruit tree grows, each one solvable (the tests check) */
export const LANDS: Land[] = [
  { tree: "apple", climate: "temperate", zone: 6 },
  { tree: "pear", climate: "cold", zone: 4 },
  { tree: "sour-cherry", climate: "cold", zone: 5 },
  { tree: "peach", climate: "temperate", zone: 7 },
  { tree: "fig", climate: "mediterranean", zone: 9 },
  { tree: "olive", climate: "mediterranean", zone: 9 },
  { tree: "orange", climate: "subtropical", zone: 10 },
  { tree: "avocado", climate: "subtropical", zone: 10 },
  { tree: "mango", climate: "tropical", zone: 11 },
];

export interface Card {
  id: string;
  name: string;
  latin?: string;
  layer: Layer;
  zones: [number, number];
  climates: Climate[];
  jobs: CoreJob[];
  /** what it costs the guild, and why */
  harm?: number;
  harmWhy?: string;
  /** what its card says before planting: true, and no more than a nursery label would tell you */
  tell?: string;
  /** the tree's own named companions in the library */
  favorite?: boolean;
  /** grown as an annual on this land: sown each year, supporting the guild while the perennials settle */
  annual?: boolean;
  color: string;
}

/** real plants that hurt a young fruit tree when planted at its foot */
const TRAPS: Card[] = [
  {
    id: "lawn-grass",
    name: "Lawn grass",
    latin: "Poa pratensis",
    layer: 5,
    zones: [3, 8],
    climates: ["cold", "temperate", "mediterranean"],
    jobs: [],
    harm: 1,
    harmWhy: "Its dense roots take the water and nitrogen a young tree needs. Grass at the foot is what a guild replaces.",
    tell: "A soft green carpet with dense roots",
    color: "#7cae5a",
  },
  {
    id: "black-walnut",
    name: "Black walnut",
    latin: "Juglans nigra",
    layer: 1,
    zones: [4, 9],
    climates: ["cold", "temperate"],
    jobs: [],
    harm: 2,
    harmWhy: "Its roots give off juglone, which stunts many fruit trees and garden plants nearby.",
    tell: "Tall shade, deep roots, rich nuts",
    color: "#5f8a42",
  },
];

const toCard = (p: Plant, tree: Plant, land: Land): Card => ({
  id: p.id,
  name: p.name,
  latin: p.latin,
  layer: p.layer,
  zones: p.zones,
  annual: lifeAt(p, land) !== "perennial",
  climates: p.climates,
  jobs: p.jobs.filter((j) => CORE.has(j)) as CoreJob[],
  favorite: tree.companions.includes(p.id),
  color: p.colors.blossom ?? p.colors.leaf,
  ...(tooKeenAtFoot(p.id) ? { harm: 1, tell: "Spreads fast", harmWhy: "It spreads by its roots so hard that it takes over the tree's foot and crowds out the other helpers." } : {}),
});

/** every understory plant in the library that does at least one guild job, perennial or annual */
const POOL = PLANTS.filter((p) => HELPER_LAYERS.includes(p.layer) && p.jobs.some((j) => CORE.has(j)));

export const suits = (c: Pick<Card, "zones" | "climates">, land: Land) => land.zone >= c.zones[0] && land.zone <= c.zones[1] && c.climates.includes(land.climate);

export interface Verdict {
  card: Card;
  lives: boolean;
  /** jobs it brought that nothing before it had */
  added: CoreJob[];
  line: string;
}

export interface GuildResult {
  jobs: Set<CoreJob>;
  layers: Set<Layer>;
  harm: number;
  score: number;
  verdicts: Verdict[];
}

export const MAX_SCORE = JOBS.length + LAYERS_NEEDED;
export const guildSeeds = (score: number) => (score >= MAX_SCORE ? 2 : score >= 5 ? 1 : 0);

const layerName = (l: Layer) => LAYERS.find((x) => x.id === l)?.name ?? "Plant";
const jobTitle = (j: CoreJob) => JOBS.find((x) => x.job === j)!.title.toLowerCase();
/** a climate inside a sentence */
export const climateWord = (c: Climate) => (c === "mediterranean" ? "Mediterranean" : c);

/** score the four helpers the way the land would: only what lives does its jobs */
export function scoreGuild(picked: Card[], land: Land): GuildResult {
  const jobs = new Set<CoreJob>();
  const layers = new Set<Layer>();
  let harm = 0;
  const verdicts: Verdict[] = [];
  for (const card of picked) {
    if (card.harm) {
      harm += card.harm;
      verdicts.push({ card, lives: false, added: [], line: `${card.name}: ${card.harmWhy} It costs the guild ${card.harm === 1 ? "one point" : `${card.harm} points`}.` });
      continue;
    }
    if (!suits(card, land)) {
      const why =
        land.zone < card.zones[0]
          ? `it is hardy only to zone ${card.zones[0]}, and zone ${land.zone} winters would kill it`
          : land.zone > card.zones[1]
            ? `it grows in zones ${card.zones[0]} to ${card.zones[1]}, and zone ${land.zone} is too warm for it`
            : `it is not suited to ${climateWord(land.climate)} land`;
      verdicts.push({ card, lives: false, added: [], line: `${card.name} would not survive here: ${why}.` });
      continue;
    }
    const added = card.jobs.filter((j) => !jobs.has(j));
    card.jobs.forEach((j) => jobs.add(j));
    const newLayer = HELPER_LAYERS.includes(card.layer) && !layers.has(card.layer);
    if (HELPER_LAYERS.includes(card.layer)) layers.add(card.layer);
    const did = added.length ? added.map(jobTitle).join(", ") : "nothing new, its jobs were already done";
    verdicts.push({ card, lives: true, added, line: `${card.name} thrives (${layerName(card.layer).toLowerCase()}${card.annual ? ", sown each year" : ""}${newLayer ? ", a new layer" : ""}): ${did}.` });
  }
  const score = Math.max(0, jobs.size + Math.min(LAYERS_NEEDED, layers.size) - harm);
  return { jobs, layers, harm, score, verdicts };
}

/** every way to choose four from a list, stopping at the first that passes */
function findFour<T>(list: T[], ok: (four: T[]) => boolean): T[] | null {
  const n = list.length;
  for (let a = 0; a < n; a++)
    for (let b = a + 1; b < n; b++)
      for (let c = b + 1; c < n; c++)
        for (let d = c + 1; d < n; d++) {
          const four = [list[a], list[b], list[c], list[d]];
          if (ok(four)) return four;
        }
  return null;
}

function shuffle<T>(xs: T[], rnd: () => number): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export interface Deal {
  land: Land;
  tree: Plant;
  hand: Card[];
  /** one perfect answer, shown after a near miss */
  answer: string[];
}

/**
 * Deal a puzzle: a land, a perfect answer hidden in the hand, and decoys that
 * tempt: plants doing several jobs that would die on this land, single-job plants
 * that do live, and the traps.
 */
export function dealGuild(rnd: () => number = Math.random, landIndex?: number): Deal {
  const order = landIndex === undefined ? shuffle(LANDS, rnd) : [LANDS[landIndex]];
  for (const land of order) {
    const tree = plantById(land.tree)!;
    const cards = POOL.filter((p) => p.id !== tree.id).map((p) => toCard(p, tree, land));
    const living = shuffle(
      cards.filter((c) => !c.harm && suits(c, land)),
      rnd,
    );
    const answer = findFour(living, (four) => scoreGuild(four, land).score === MAX_SCORE);
    if (!answer) continue;
    const taken = new Set(answer.map((c) => c.id));
    const names = new Set(answer.map((c) => c.name));
    const pick = (from: Card[], n: number) => {
      const out: Card[] = [];
      for (const c of from) {
        if (out.length >= n) break;
        if (taken.has(c.id) || names.has(c.name)) continue;
        out.push(c);
        taken.add(c.id);
        names.add(c.name);
      }
      return out;
    };
    // tempting: two or more jobs, but this land would kill them
    const dying = pick(
      shuffle(
        cards.filter((c) => !c.harm && !suits(c, land) && c.jobs.length >= 2),
        rnd,
      ),
      3,
    );
    // honest but thin: they live here and do one job
    const thin = pick(
      shuffle(
        living.filter((c) => c.jobs.length === 1),
        rnd,
      ),
      3,
    );
    // more that live here, so the answer is not simply the only living cards
    const more = pick(
      shuffle(
        living.filter((c) => c.jobs.length >= 2),
        rnd,
      ),
      1,
    );
    // annuals that live here: they support a guild in its first years, alongside the perennials
    const annuals = pick(
      shuffle(
        living.filter((c) => c.annual),
        rnd,
      ),
      2,
    );
    const mint = cards.find((c) => c.id === "mint");
    const traps = [...TRAPS, ...(mint && !taken.has("mint") ? [mint] : [])];
    const hand = shuffle([...answer, ...dying, ...thin, ...more, ...annuals, ...traps], rnd);
    return { land, tree, hand, answer: answer.map((c) => c.id) };
  }
  throw new Error("no guild puzzle could be dealt");
}

/** the single trade that would have made this guild perfect, when there is one */
export function oneSwap(picked: Card[], hand: Card[], land: Land): { out: Card; into: Card } | null {
  for (const out of picked) {
    for (const into of hand) {
      if (picked.includes(into)) continue;
      if (scoreGuild([...picked.filter((c) => c !== out), into], land).score >= MAX_SCORE) return { out, into };
    }
  }
  return null;
}

/** what the guild earned, in one line that adds up: jobs and layers, less what the harmful plants took */
export function scoreLine(r: GuildResult): string {
  const sum = `${r.jobs.size} of ${JOBS.length} jobs and ${Math.min(LAYERS_NEEDED, r.layers.size)} of ${LAYERS_NEEDED} layers`;
  return `${sum}${r.harm ? `, less ${r.harm} for the harm done` : ""}: ${r.score}\u00a0of\u00a0${MAX_SCORE}\u00a0points.`;
}

/** the jobs nobody took on */
export const missingLine = (r: GuildResult) => `Missing: ${JOBS.filter((j) => !r.jobs.has(j.job)).map((j) => j.title.toLowerCase()).join(", ")}.`;

export const perfectLine = (tree: Plant) => `A perfect guild: all six jobs, three layers, and every plant at home on the land. The ${tree.name.toLowerCase()} will thrive for decades.`;

export const climateLabel = (c: Climate) => (c === "mediterranean" ? "Mediterranean" : c[0].toUpperCase() + c.slice(1));
export const layerLabel = layerName;
