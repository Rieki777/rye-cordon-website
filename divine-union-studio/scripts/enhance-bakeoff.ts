// pnpm enhance:bakeoff <orderId> [lane] [sourceId ...]: the enhance bake-off
// on an order's normalized sources (stations/13-enhance/bakeoff.ts), as a
// WP 0.8 trial on the enhance station. Tier B is a paid Auphonic call per
// source (about $0.01 for 20 s) when AUPHONIC_API_KEY is set, booked in the
// ledger under the trial and held to its cap. Prints the trial and its
// compare gates. Once 1.1's orders table merges, the order's number works here too.
import { R2BlobStore } from "../shared/blob.ts";
import { loadConfig } from "../shared/config.ts";
import { makeDb } from "../shared/db/client.ts";
import { isLaneId } from "../shared/lanes.ts";
import { buildAdapters } from "../shared/providers/index.ts";
import { ProviderLayer } from "../shared/providers/layer.ts";
import { MediaTools } from "../stations/09-normalize/tools.ts";
import { runBakeoff } from "../stations/13-enhance/bakeoff.ts";
import { deepFilterFrom } from "../stations/13-enhance/voice.ts";

const [orderId, laneArg, ...sourceIds] = process.argv.slice(2);
if (!orderId) {
  console.error("Usage: pnpm enhance:bakeoff <orderId> [lane] [sourceId ...]");
  process.exit(2);
}
const lane = laneArg && isLaneId(laneArg) ? laneArg : "divine-union";
const config = loadConfig();
const { db, pool } = makeDb(config.databaseUrl);
const blobs = new R2BlobStore(config.r2);
try {
  const providers = new ProviderLayer({
    db,
    timeZone: config.timezone,
    budgets: config.budgets,
    blobs,
    adapters: buildAdapters(config.providers.keys),
    routes: config.providers.routes,
    downloadCaps: config.providers.downloadCaps,
  });
  const m = await runBakeoff({ db, blobs, tools: new MediaTools(), providers, deepFilter: deepFilterFrom() }, { orderId, lane, sourceIds });
  console.log(`Bake-off for ${orderId} (${lane}): trial ${m.trial.id} on enhance, ${m.pairs.length} blind pairs. Rye judges them in the review room's Compare view.`);
  // The gates only, never which side is which: the pairs stay blind until Rye picks.
  for (const p of m.pairs) console.log(`  ${p.sourceId}: compare gate ${p.gateId}`);
  for (const n of m.notes) console.log(`  note: ${n}`);
} finally {
  await pool.end();
}
