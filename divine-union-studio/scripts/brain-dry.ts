// pnpm brain:dry <source_id | 42>: runs the story brain on a transcribed
// upload and prints the brief. Writes nothing except the cost log: its run
// goes through the ledger like every paid call, tagged manual, so /costs shows it.
import { SdkAgentRunner } from "../shared/agent.ts";
import { R2BlobStore } from "../shared/blob.ts";
import { loadConfig } from "../shared/config.ts";
import { makeDb } from "../shared/db/client.ts";
import { parseCode } from "../shared/ids.ts";
import { findUploadBySeq } from "../shared/repo.ts";
import { storyBrainStation } from "../stations/03-story-brain/station.ts";

const arg = process.argv[2];
if (!arg) {
  console.error("Usage: pnpm brain:dry <source_id or upload number>");
  process.exit(2);
}
const config = loadConfig();
const { db, pool } = makeDb(config.databaseUrl);
try {
  const code = /^[0-9A-Z]{26}$/.test(arg) ? null : parseCode(arg);
  const sourceId = code ? (await findUploadBySeq(db, code.seq))?.sourceId : arg;
  if (!sourceId) throw new Error(`No upload ${arg}`);
  const { brief } = await storyBrainStation(
    { db, blobs: new R2BlobStore(config.r2), agent: new SdkAgentRunner(), config },
    sourceId,
    { dryRun: true, manual: true },
  );
  console.log(JSON.stringify(brief, null, 2));
} finally {
  await pool.end();
}
