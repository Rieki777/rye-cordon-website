// The learning layer, read fresh on every run. Contents are never inlined
// into code or prompts.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { canonWithStatus } from "./canon.ts";
import type { Db } from "./db/client.ts";

export type LearningDocs = {
  canon: string;
  voice: string;
  whatWorks: string;
  kayfabe: string;
  realOffers: string;
  realOffersAvailable: boolean;
};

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
  const read = (name: string) => readFile(path.join(docsDir, name), "utf8");
  const [canon, voice, whatWorks, kayfabe, realOffers] = await Promise.all([
    read("canon.md"),
    read("voice.md"),
    read("what-works.md"),
    read("kayfabe.md"),
    read("real-offers.md"),
  ]);
  const approved = await canonWithStatus(db, "approved");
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
  };
}
