// pnpm brief:validate <path>: checks a brief.json against the contract.
// Without the transcript, the word-boundary check is skipped.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { REPO_DOCS_DIR, parsePlatforms } from "../shared/config.ts";
import { validateBrief } from "../shared/contract.ts";
import { realOffersHaveRows } from "../shared/learning-docs.ts";

const file = process.argv[2];
if (!file) {
  console.error("Usage: pnpm brief:validate <path-to-brief.json>");
  process.exit(2);
}
const brief: unknown = JSON.parse(await readFile(file, "utf8"));
const realOffers = await readFile(path.join(REPO_DOCS_DIR, "real-offers.md"), "utf8");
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
