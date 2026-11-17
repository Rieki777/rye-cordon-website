// The learning layer, read fresh on every run. Contents are never inlined
// into code or prompts.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { canonWithStatus } from "./canon.ts";
import type { Db } from "./db/client.ts";
import { examples, quoted, recentFeedback, reviewLine, type FeedbackRow } from "./feedback.ts";
import { DEFAULT_LANE_ID, laneDir, laneOf } from "./lanes.ts";
import { activeLessons, lessonText } from "./lessons.ts";

export type LearningDocs = {
  canon: string;
  voice: string;
  whatWorks: string;
  kayfabe: string;
  realOffers: string;
  realOffersAvailable: boolean;
  /** The lessons from Rye's reviews, one per line. */
  taste: string;
  /** Rye's last reviews, one per line, then the latest approved and killed clips. */
  reviews: string;
};

/** The lessons the story brain follows, with Rye's own rules marked as Rye's words. */
async function tasteOf(db: Db): Promise<string> {
  const active = await activeLessons(db);
  return active.length ? active.map((l) => `- ${lessonText(l, "Rye's own words")}`).join("\n") : "(no lessons yet)";
}

/** An example for the story brain: #3-2: hook "..." (spoken), 8.9s, deadpan. Rye: "..." */
function exampleLine(r: FeedbackRow): string {
  const c = r.clip;
  const what =
    "hook_line" in c
      ? `hook "${c.hook_line}" (${c.hook_mode}), ${c.length_sec}s, ${c.laugh_type ?? "no gold moment"}`
      : `long-form rough cut, ${c.length_sec}s, title "${c.title}"`;
  return `- ${c.code}: ${what}${r.text ? `. Rye: ${quoted(r.text)}` : ""}`;
}

/** The last 8 reviews, newest first, then the 3 latest approved and killed clips in detail. */
async function reviewsOf(db: Db): Promise<string> {
  const [recent, approved, killed] = await Promise.all([recentFeedback(db, 8), examples(db, "approve", 3), examples(db, "kill", 3)]);
  if (recent.length === 0) return "(none yet)";
  const detail = (rows: FeedbackRow[]) => (rows.length ? rows.map(exampleLine).join("\n") : "(none yet)");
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

export async function loadLearningDocs(db: Db, docsDir: string): Promise<LearningDocs> {
  const read = (name: string) => readFile(path.join(laneDir(docsDir, laneOf(DEFAULT_LANE_ID)), name), "utf8");
  const [canon, voice, whatWorks, kayfabe, realOffers] = await Promise.all([
    read("canon.md"),
    read("voice.md"),
    read("what-works.md"),
    read("kayfabe.md"),
    read("real-offers.md"),
  ]);
  const [approved, taste, reviews] = await Promise.all([canonWithStatus(db, "approved"), tasteOf(db), reviewsOf(db)]);
  const inbox = approved.length
    ? `\n\n## Approved from the canon inbox (not yet merged)\n\n${approved.map((i) => `- [${i.type}] ${i.text}`).join("\n")}\n`
    : "";
  return {
    canon: canon + inbox,
    voice,
    whatWorks,
    kayfabe,
    realOffers,
    realOffersAvailable: realOffersHaveRows(realOffers),
    taste,
    reviews,
  };
}
