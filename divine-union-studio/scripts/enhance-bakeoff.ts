// pnpm enhance:bakeoff <orderId> [lane] [sourceId ...]: the enhance bake-off
// on an order's normalized sources (stations/13-enhance/bakeoff.ts). Tier B
// is a paid Auphonic call per source (about $0.01 for 20 s) when
// AUPHONIC_API_KEY is set, booked in the ledger like any other. Prints where
// the manifest went and each sample's blind order. Once 1.1's orders table
// merges, the order's number works here too.
import { R2BlobStore } from "../shared/blob.ts";
import { loadConfig } from "../shared/config.ts";
import { makeDb } from "../shared/db/client.ts";
import { isLaneId } from "../shared/lanes.ts";
import { buildAdapters } from "../shared/providers/index.ts";
import { ProviderLayer } from "../shared/providers/layer.ts";
import { MediaTools } from "../stations/09-normalize/tools.ts";
import { manifestKeyOf, runBakeoff } from "../stations/13-enhance/bakeoff.ts";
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
  console.log(`Bake-off for ${orderId} (${lane}): ${m.samples.length} sources. Manifest: ${manifestKeyOf(orderId)}`);
  for (const s of m.samples) console.log(`  ${s.sourceId} ${s.inSec}-${s.outSec} s: ${s.blind.map((id, i) => `${String.fromCharCode(65 + i)}=${id}`).join(" ")}`);
  for (const n of m.notes) console.log(`  note: ${n}`);
} finally {
  await pool.end();
}
