// /bible du: one lane's live bible as a single Markdown file, to paste or
// upload into any other session (ChatGPT, Claude, a writer) so everyone starts
// from the same page. Rye, 2026-11-25: "yes build /bible du".
//
// It holds what the Studio's own runs read for that lane, and only that lane
// (the lane wall): the lane files with approved canon-inbox items, the story
// brain's lane rules, the miner's and critic's rubrics, and the lessons from
// Rye's reviews. Never the lane's source/ folder: that is raw material, not
// the bible. Lane docs hold no keys or contact details by rule.
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Db } from "./db/client.ts";
import { loadLearningDocs } from "./learning-docs.ts";
import { laneDir, laneOf, type LaneId } from "./lanes.ts";

/** Rubrics the miner and the critic read, after the story brain's files. */
const RUBRIC_FILES = ["mining.md", "critic.md"] as const;

async function readIfThere(file: string): Promise<string | null> {
  try {
    return await readFile(file, "utf8");
  } catch (err) {
    if ((err as { code?: string }).code === "ENOENT") return null;
    throw err;
  }
}

/** The file name the bible is sent as: the-most-divine-union-bible-2026-11-25.md. */
export function bibleFileName(laneId: LaneId, now: Date): string {
  const slug = laneOf(laneId)
    .label.toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `${slug}-bible-${now.toISOString().slice(0, 10)}.md`;
}

/** One lane's bible as one Markdown document. */
export async function laneBible(db: Db, docsDir: string, laneId: LaneId, now: Date): Promise<string> {
  const lane = laneOf(laneId);
  const docs = await loadLearningDocs(db, docsDir, lane.id);
  const dir = laneDir(docsDir, lane);
  const rubrics = await Promise.all(RUBRIC_FILES.map(async (name) => ({ name, body: await readIfThere(path.join(dir, name)) })));
  const date = now.toISOString().slice(0, 10);
  const parts: string[] = [
    `# ${lane.label}: the live bible (${date})`,
    [
      "This is the Studio's live bible for this lane, exported with /bible. It is what the Studio itself reads on every run.",
      "",
      "How to use it:",
      "- Rye's own words win. Lines marked with Rye's name and a date are his decisions.",
      "- The idea pool in canon.md is proposed, never canon, until Rye approves it.",
      kayfabeLine(lane.kayfabe),
      "- Send new ideas back to the Studio's Telegram bot with /idea <text>, or to Rye. They join this file once Rye approves them.",
      "- This copy goes stale as the show grows. Send /bible again for a fresh one.",
    ]
      .filter((l) => l !== null)
      .join("\n"),
  ];
  for (const s of docs.sections) parts.push(`${s.heading}\n\n${s.body.trim()}`);
  if (docs.rules.trim()) parts.push(`# ${lane.docsDir}/story-brain.md\n\n${docs.rules.trim()}`);
  for (const r of rubrics) if (r.body?.trim()) parts.push(`# ${lane.docsDir}/${r.name}\n\n${r.body.trim()}`);
  parts.push(`# What Rye's reviews taught the Studio\n\n${docs.taste}`);
  return `${parts.join("\n\n---\n\n")}\n`;
}

function kayfabeLine(kayfabe: boolean): string | null {
  return kayfabe ? "- kayfabe.md is the hard line. Nothing written for this lane may cross it, however good the bit." : null;
}
