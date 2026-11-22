// pnpm decisions: prints every decision Rye has answered on Telegram, as JSON,
// so the coordinator (a Claude Code session) can pick up his answers.
// Read-only: it reads DATABASE_URL in a read-only transaction and never
// migrates, so it is safe to point at the production database.
import { makeDb } from "../shared/db/client.ts";
import { answeredDecisions } from "../shared/decisions.ts";
import { readOnly } from "../shared/digest.ts";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set");
  process.exit(2);
}
const { db, pool } = makeDb(url);
try {
  const answered = await readOnly(db, (tx) => answeredDecisions(tx));
  console.log(JSON.stringify(answered, null, 2));
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  await pool.end();
}
