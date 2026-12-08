// The learning layer for one lane, read fresh on every run: that lane's
// bible files in docs/lanes/<lane>/, its approved canon items, lessons and
// reviews. Nothing from another lane is ever read here (the lane wall).
// Contents are never inlined into code or prompts.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { canonWithStatus } from "./canon.ts";
import type { Db } from "./db/client.ts";
import { examples, quoted, recentFeedback, reviewLine, type FeedbackRow } from "./feedback.ts";
import type { Flag } from "./flags.ts";
import { flagTriggersFor, realOfferLinks } from "./kayfabe.ts";
import { laneDir, laneOf, type Lane, type LaneId } from "./lanes.ts";
import { STORY_BRAIN_STAGES, lessonText, lessonsFor } from "./lessons.ts";

/** The lane files the story brain reads, in prompt order, when they exist. kayfabe.md only in a kayfabe lane. */
export const LANE_FILES = ["bible.md", "canon.md", "voice.md", "what-works.md", "kayfabe.md", "real-offers.md"] as const;
/** The lane's rules for the story brain's own instructions ({{lane_rules}} in prompts/story-brain.md). */
export const LANE_RULES_FILE = "story-brain.md";

export type LaneSection = { heading: string; body: string };

export type LearningDocs = {
  lane: Lane;
  /** The lane's files, each under a heading that names it: "# docs/lanes/divine-union/canon.md". */
  sections: LaneSection[];
  /** canon.md plus approved canon-inbox items, or "" when the lane has neither. */
  canon: string;
  /** The lane's rules for the story brain's instructions, or "" when it has none. */
  rules: string;
  realOffersAvailable: boolean;
  /** The flag word triggers this lane runs (flagTriggersFor). */
  flagTriggers: readonly Flag[];
  /** The lessons from Rye's reviews in this lane, one per line. */
  taste: string;
  /** Rye's last reviews in this lane, one per line, then its latest approved and killed clips. */
  reviews: string;
};

/** The lessons the story brain follows, with Rye's own rules marked as Rye's words. */
async function tasteOf(db: Db, lane: LaneId): Promise<string> {
  const active = await lessonsFor(db, { lane, stage: STORY_BRAIN_STAGES });
  return active.length ? active.map((l) => `- ${lessonText(l, "Rye's own words")}`).join("\n") : "(no lessons yet)";
}

/** An example for the story brain: #3-2: hook "..." (spoken), 8.9s, deadpan. Rye: "..." Laugh types only in a satire lane. */
function exampleLine(r: FeedbackRow, satire: boolean): string {
  const c = r.clip;
  const laugh = satire && "hook_line" in c ? `, ${c.laugh_type ?? "no gold moment"}` : "";
  // M1 1.2: the examples query leaves out plan and piece reviews; this says what one is if it ever gets here.
  const what =
    "kind" in c
      ? `${c.kind === "plan" ? "an order plan" : "a piece"}`
      : "hook_line" in c
        ? `hook "${c.hook_line}" (${c.hook_mode}), ${c.length_sec}s${laugh}`
        : `long-form rough cut, ${c.length_sec}s, title "${c.title}"`;
  return `- ${c.code}: ${what}${r.text ? `. Rye: ${quoted(r.text)}` : ""}`;
}

/** The lane's last 8 reviews, newest first, then its 3 latest approved and killed clips in detail. */
async function reviewsOf(db: Db, lane: Lane): Promise<string> {
  const [recent, approved, killed] = await Promise.all([
    recentFeedback(db, lane.id, 8),
    examples(db, lane.id, "approve", 3),
    examples(db, lane.id, "kill", 3),
  ]);
  if (recent.length === 0) return "(none yet)";
  const detail = (rows: FeedbackRow[]) => (rows.length ? rows.map((r) => exampleLine(r, lane.satire)).join("\n") : "(none yet)");
  const lines = recent.map((r) => `- ${reviewLine(r)}`).join("\n");
  return [lines, `Approved examples:\n${detail(approved)}`, `Killed examples:\n${detail(killed)}`].join("\n\n");
}

/** True once real-offers.md has a table row that is not the "(Rye fills in)" placeholder. */
export function realOffersHaveRows(md: string): boolean {
  const rows = md
    .split("\n")
    .filter((l) => l.trim().startsWith("|"))
    .slice(2);
  return rows.some((row) => {
    const offer = row.split("|")[1]?.trim() ?? "";
    return offer !== "" && !offer.startsWith("(");
  });
}

/**
 * Red-team H1: the hosts a lane's packages may link to, from its
 * real-offers.md link column (realOfferLinks). No file, or no row: none, so
 * no link is allowed at all.
 */
export async function allowedLinksFor(docsDir: string, laneId: LaneId): Promise<string[]> {
  const md = await readIfThere(path.join(laneDir(docsDir, laneOf(laneId)), "real-offers.md"));
  return md === null ? [] : realOfferLinks(md);
}

/** What {{lane_rules}} says for a lane with no story-brain.md of its own. */
export const DEFAULT_LANE_RULES =
  "Follow this lane's bible. Its banned moves are the lane's hard rules; its audience, promise and tone decide what works.";

/**
 * A prompt from prompts/ filled in for one lane: {{lane_name}}, {{lane_tone}}
 * and {{lane_rules}}. Throws on any placeholder left over.
 */
export function lanePrompt(template: string, docs: Pick<LearningDocs, "lane" | "rules">): string {
  // Replacement functions, so "$&" or "$'" in a lane's text is never read as a pattern.
  const rules = docs.rules.trim() || DEFAULT_LANE_RULES;
  const filled = template
    .replaceAll("{{lane_name}}", () => docs.lane.name)
    .replaceAll("{{lane_tone}}", () => docs.lane.tone)
    .replaceAll("{{lane_rules}}", () => rules);
  const left = /\{\{[^}]*\}\}/.exec(filled);
  if (left) throw new Error(`Prompt placeholder ${left[0]} has no value`);
  return filled;
}

/** A lane file's text, or null when the lane has no such file. */
async function readIfThere(file: string): Promise<string | null> {
  try {
    return await readFile(file, "utf8");
  } catch (err) {
    if ((err as { code?: string }).code === "ENOENT") return null;
    throw err;
  }
}

/** One lane's learning docs. docsDir is the project's docs/ folder. Throws if the lane has no bible files at all. */
export async function loadLearningDocs(db: Db, docsDir: string, laneId: LaneId): Promise<LearningDocs> {
  const lane = laneOf(laneId);
  const dir = laneDir(docsDir, lane);
  const names = LANE_FILES.filter((name) => name !== "kayfabe.md" || lane.kayfabe);
  const [texts, rules, approved, taste, reviews] = await Promise.all([
    Promise.all(names.map((name) => readIfThere(path.join(dir, name)))),
    readIfThere(path.join(dir, LANE_RULES_FILE)),
    canonWithStatus(db, "approved", lane.id),
    tasteOf(db, lane.id),
    reviewsOf(db, lane),
  ]);
  const files = new Map(names.flatMap((name, i) => (texts[i] === null || texts[i] === undefined ? [] : [[name, texts[i]] as const])));
  if (files.size === 0) throw new Error(`Lane ${lane.id} has no bible: nothing in ${lane.docsDir}/`);
  const inbox = approved.length
    ? `\n\n## Approved from the canon inbox (not yet merged)\n\n${approved.map((i) => `- [${i.type}] ${i.text}`).join("\n")}\n`
    : "";
  const canonFile = files.get("canon.md");
  const canon = canonFile !== undefined ? canonFile + inbox : inbox.trimStart();
  if (canon) files.set("canon.md", canon);
  const sections = names.flatMap((name) => {
    const body = files.get(name);
    return body === undefined ? [] : [{ heading: `# ${lane.docsDir}/${name}`, body }];
  });
  const realOffers = files.get("real-offers.md");
  return {
    lane,
    sections,
    canon,
    rules: rules ?? "",
    realOffersAvailable: realOffers !== undefined && realOffersHaveRows(realOffers),
    flagTriggers: flagTriggersFor(lane, files.get("bible.md") ?? ""),
    taste,
    reviews,
  };
}
