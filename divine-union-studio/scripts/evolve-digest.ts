// pnpm evolve:digest [YYYY-MM]: writes docs/evolve/inputs/YYYY-MM.json, the
// month's feedback, lesson changes, stage metrics, spend and backlog, for the
// scheduled Evolve review. Without a month, last month in TZ. Read-only: it
// reads DATABASE_URL in a read-only transaction and never migrates.
import { REPO_DOCS_DIR } from "../shared/config.ts";
import { makeDb } from "../shared/db/client.ts";
import { writeDigest } from "../shared/digest.ts";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set");
  process.exit(2);
}
const month = process.argv[2];
const timeZone = process.env.TZ?.trim() || "America/Los_Angeles";
const { db, pool } = makeDb(url);
try {
  const file = await writeDigest(db, { month, timeZone, docsDir: REPO_DOCS_DIR });
  console.log(`Wrote ${file}.`);
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  await pool.end();
}
