// pnpm canon:merge: folds approved canon-inbox items into docs/canon.md and
// marks them merged. Review the diff, then commit docs/canon.md.
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { canonWithStatus, markMerged, mergeIntoCanon } from "../shared/canon.ts";
import { REPO_DOCS_DIR } from "../shared/config.ts";
import { makeDb } from "../shared/db/client.ts";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set");
  process.exit(2);
}
const { db, pool } = makeDb(url);
try {
  const items = await canonWithStatus(db, "approved");
  if (items.length === 0) {
    console.log("Nothing approved to merge.");
  } else {
    const file = path.join(REPO_DOCS_DIR, "canon.md");
    const today = new Date().toISOString().slice(0, 10);
    await writeFile(file, mergeIntoCanon(await readFile(file, "utf8"), items, today));
    await markMerged(db, items.map((i) => i.id));
    console.log(`Merged ${items.length} item(s) into docs/canon.md. Review the diff and commit it.`);
  }
} finally {
  await pool.end();
}
