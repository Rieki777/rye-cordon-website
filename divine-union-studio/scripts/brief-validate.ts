// pnpm brief:validate <path>: checks a brief.json against the contract.
// Without the transcript, the word-boundary check is skipped.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { REPO_DOCS_DIR, parsePlatforms } from "../shared/config.ts";
import { validateBrief } from "../shared/contract.ts";
import { DEFAULT_LANE_ID, laneDir, laneOf } from "../shared/lanes.ts";
import { realOffersHaveRows } from "../shared/learning-docs.ts";

const file = process.argv[2];
if (!file) {
  console.error("Usage: pnpm brief:validate <path-to-brief.json>");
  process.exit(2);
}
const brief: unknown = JSON.parse(await readFile(file, "utf8"));
// A brief from before lanes is a Divine Union brief. A lane with no real-offers.md has none.
const lane = laneOf((brief as { lane?: string } | null)?.lane ?? DEFAULT_LANE_ID);
const realOffers = await readFile(path.join(laneDir(REPO_DOCS_DIR, lane), "real-offers.md"), "utf8").catch(() => "");
const result = validateBrief(brief, {
  enabledPlatforms: parsePlatforms(process.env.ENABLED_PLATFORMS ?? "youtube_shorts,tiktok,instagram"),
  realOffersAvailable: realOffersHaveRows(realOffers),
});
if (result.ok) {
  console.log(`OK: ${file}`);
} else {
  console.error(`INVALID: ${file}`);
  for (const error of result.errors) console.error(`- ${error}`);
  process.exit(1);
}
