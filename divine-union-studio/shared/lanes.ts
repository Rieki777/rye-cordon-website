// The lanes: one engagement each, with its own audience, bible and lessons.
// Lanes share the engine and nothing the audience sees. Every agent run
// loads exactly one lane's docs and lessons (docs/plans/2026-11-17-the-studio.md,
// section 3). A lane's bible lives in docs/lanes/<id>/.
import path from "node:path";
import { z } from "zod";

export const LANE_IDS = ["divine-union", "regen-civics"] as const;
export type LaneId = (typeof LANE_IDS)[number];

/**
 * Lanes that merged into another. Their name still works wherever a lane
 * comes in (a hashtag, a command, DEFAULT_LANE, a stored brief or job) and
 * means the lane they joined. Migrations 0013_seeds_merge and the Rye fold
 * moved the stored rows (docs/plans/wp-l-seeds-merge.md, docs/plans/wp-l-rye-fold.md).
 */
export const MERGED_LANES = {
  // "ReGen Civics is my evolution of SEEDS." (Rye, 2026-11-17)
  seeds: { into: "regen-civics", name: "SEEDS", on: "2026-11-17" },
  // Regen Civics covers "all things regeneration including the regen ship, my site, and more." (Rye, 2026-11-22)
  rye: { into: "regen-civics", name: "Rye", on: "2026-11-22" },
} as const satisfies Record<string, { into: LaneId; name: string; on: string }>;
export type MergedLane = keyof typeof MERGED_LANES;

/** What a lane makes by default. The order planner (1.2) picks per piece. */
export const FORMATS = ["short", "longform", "episode", "explainer"] as const;
export type Format = (typeof FORMATS)[number];

export type Lane = {
  id: LaneId;
  /** The full name, as the prompts say it. */
  name: string;
  /** The short name on cards and in replies. */
  label: string;
  tone: string;
  /**
   * The kayfabe rules: the deterministic flag scan (with the absurdity
   * floor's price_too_plausible) and kayfabe.md in the prompt. No caption
   * carries an explicit tell (Rye, 2026-11-17).
   */
  kayfabe: boolean;
  /** Satire fields: every gold moment names its laugh type. */
  satire: boolean;
  /** Where its bible lives, from the project folder. */
  docsDir: string;
  defaultFormats: readonly Format[];
  /** Hashtags (without #) that send an upload here, besides the lane's id. The first is the one replies use. */
  tags: readonly string[];
  /** Series that run inside the lane, each with the tag that picks it. */
  series: readonly string[];
};

/** The tag that picks a series, and the series and lane it means. */
const SERIES_TAGS: Record<string, { lane: LaneId; series: string }> = {
  ship: { lane: "regen-civics", series: "ReGen Ship" },
  // A working name until Rye names the series.
  priestess: { lane: "regen-civics", series: "Priestess" },
  // M1 1.2: Amora content is a series on Regen Civics (decision 2026-11-17).
  amora: { lane: "regen-civics", series: "Amora" },
};

/** Every series tag, in order: what the help text lists. */
export const seriesTags = (): { tag: string; lane: LaneId; series: string }[] =>
  Object.entries(SERIES_TAGS).map(([tag, s]) => ({ tag, ...s }));

export const LANES: readonly Lane[] = [
  {
    id: "divine-union",
    name: "The Most Divine Union",
    label: "Divine Union",
    // QA M11: the tone reaches every prompt, so it carries the intent without the word that names the joke.
    tone: "deadpan and fully sincere in-world; the claims are absurd, the delivery never winks",
    kayfabe: true,
    satire: true,
    docsDir: "docs/lanes/divine-union",
    defaultFormats: ["short", "longform"],
    tags: ["du"],
    series: [],
  },
  {
    id: "regen-civics",
    name: "Regen Civics",
    label: "Regen Civics",
    tone: "sincere",
    kayfabe: false,
    satire: false,
    docsDir: "docs/lanes/regen-civics",
    defaultFormats: ["explainer", "short", "longform", "episode"],
    tags: ["civics", "regen"],
    series: ["ReGen Ship", "Priestess", "Amora"],
  },
];

/** Untagged uploads go here unless DEFAULT_LANE says otherwise. */
export const DEFAULT_LANE_ID: LaneId = "divine-union";

export const isLaneId = (id: string): id is LaneId => (LANE_IDS as readonly string[]).includes(id);

/** The lane a stored or typed name means: a lane's id, or a merged lane's new home. Null for neither. */
export function resolveLane(name: string | null | undefined): LaneId | null {
  if (!name) return null;
  if (isLaneId(name)) return name;
  return (MERGED_LANES as Record<string, { into: LaneId }>)[name]?.into ?? null;
}

/** "SEEDS is part of Regen Civics now (since 2026-11-17).", for a merged lane's name or tag. Null otherwise. */
export function mergedNote(arg: string): string | null {
  const key = arg.trim().replace(/^#/, "").toLowerCase();
  const merged = (MERGED_LANES as Record<string, { into: LaneId; name: string; on: string }>)[key];
  return merged ? `${merged.name} is part of ${laneOf(merged.into).label} now (since ${merged.on}).` : null;
}

/**
 * A stored lane field (a brief, order.json, an EDL in R2): a lane's id, or a
 * merged lane's name read as the lane it joined. R2 holds JSON no migration reaches.
 */
export const StoredLaneId = z.preprocess((v) => (typeof v === "string" ? (resolveLane(v) ?? v) : v), z.enum(LANE_IDS));

/** A lane by its id, or by a merged lane's name (which means the lane it joined). */
export function laneOf(id: string): Lane {
  const resolved = resolveLane(id);
  const lane = LANES.find((l) => l.id === resolved);
  if (!lane) throw new Error(`Unknown lane ${id}. Lanes: ${LANE_IDS.join(", ")}`);
  return lane;
}

/** The lane's folder: docsDir is the project's docs/ folder (config.docsDir). */
export function laneDir(docsDir: string, lane: Lane): string {
  return path.join(docsDir, ...lane.docsDir.split("/").slice(1));
}

/** A lane and, inside it, a series (or null). What uploads, briefs and cards carry. */
export type LaneTag = { lane: LaneId; series: string | null };

/** A tag (without #): a series tag, a lane's id or a merged lane's name, or one of its tags. */
function tagged(tag: string): LaneTag | null {
  const t = tag.toLowerCase();
  const series = SERIES_TAGS[t];
  if (series) return { lane: series.lane, series: series.series };
  const named = resolveLane(t);
  if (named) return { lane: named, series: null };
  const lane = LANES.find((l) => l.tags.includes(t));
  return lane ? { lane: lane.id, series: null } : null;
}

/** One lane hashtag found in a text, as written. */
export type FoundTag = LaneTag & { tag: string };

/**
 * Every lane hashtag in a caption or note, in order. A tag stuck to a word,
 * another #, or a slash (site.com/#civics) is not a lane tag.
 */
export function laneTagsIn(text: string | null | undefined): FoundTag[] {
  const found: FoundTag[] = [];
  for (const m of (text ?? "").matchAll(/(?<![\p{L}\p{N}_#/])#([\p{L}\p{N}_-]+)/gu)) {
    const hit = tagged(m[1] ?? "");
    if (hit) found.push({ tag: m[0], ...hit });
  }
  return found;
}

/**
 * The lane the tags pick: the first tag's lane, with a series from any tag
 * in that lane (#civics ... #ship is the ReGen Ship). Null without a tag.
 */
export function laneFromText(text: string | null | undefined): LaneTag | null {
  const found = laneTagsIn(text);
  const first = found[0];
  if (!first) return null;
  const series = found.find((f) => f.lane === first.lane && f.series !== null)?.series ?? null;
  return { lane: first.lane, series };
}

/** Tags that picked another lane than the winner's, and so were ignored. */
export function ignoredTags(text: string | null | undefined): string[] {
  const found = laneTagsIn(text);
  const first = found[0];
  return first ? [...new Set(found.filter((f) => f.lane !== first.lane).map((f) => f.tag))] : [];
}

/** A lane named in a command: its id, a merged lane's name, or a tag, with or without #. */
export function parseLaneArg(arg: string): LaneId | null {
  const a = arg.trim().replace(/^#/, "").toLowerCase();
  if (!a) return null;
  return tagged(a)?.lane ?? null;
}

/**
 * M1 1.2: whether footage from one lane may be routed to another. The kayfabe
 * wall runs both ways (red team, 2026-11-19): Divine Union footage never goes
 * to a sincere lane, and a model never moves sincere footage into Divine
 * Union, whatever a brief says. Rye starts a Divine Union order for that.
 */
export function mayRoute(from: LaneId, to: LaneId): boolean {
  return laneOf(from).kayfabe === laneOf(to).kayfabe;
}

/** "Divine Union", or "Regen Civics: ReGen Ship" for a series. */
export function laneLabel(tag: LaneTag): string {
  const label = laneOf(tag.lane).label;
  return tag.series ? `${label}: ${tag.series}` : label;
}
