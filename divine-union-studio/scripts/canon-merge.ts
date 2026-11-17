// pnpm canon:merge: folds approved canon-inbox items into each lane's
// docs/lanes/<lane>/canon.md and marks them merged. Review the diff, then
// commit the canon files. A lane without a canon.md gets one.
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { canonWithStatus, markMerged, mergeIntoCanon } from "../shared/canon.ts";
import { REPO_DOCS_DIR } from "../shared/config.ts";
import { makeDb } from "../shared/db/client.ts";
import { LANES, laneDir } from "../shared/lanes.ts";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set");
  process.exit(2);
}
const { db, pool } = makeDb(url);
try {
  const today = new Date().toISOString().slice(0, 10);
  let total = 0;
  for (const lane of LANES) {
    const items = await canonWithStatus(db, "approved", lane.id);
    if (items.length === 0) continue;
    const file = path.join(laneDir(REPO_DOCS_DIR, lane), "canon.md");
    const current = await readFile(file, "utf8").catch(() => `# Canon: ${lane.name}\n`);
    await writeFile(file, mergeIntoCanon(current, items, today));
    await markMerged(db, items.map((i) => i.id));
    console.log(`Merged ${items.length} item(s) into ${lane.docsDir}/canon.md.`);
    total += items.length;
  }
  console.log(total ? "Review the diff and commit it." : "Nothing approved to merge.");
} finally {
  await pool.end();
}
