// The 90-day look back for Check C21 (upgrades v2 item 5): what the lane posted
// to each account in the last DISTINCT_DAYS, as prints the near-duplicate check
// compares. The post history (shared/posts.ts) says what went up; each post's
// words come from its own package's EDL version and its own order, since word
// ids are an order's. A post whose EDL or words can't be read is left out with
// a log line: the look back never stops a piece from being directed.
import { and, eq } from "drizzle-orm";
import { getJson, type BlobStore } from "../../shared/blob.ts";
import type { Db } from "../../shared/db/client.ts";
import { edls } from "../../shared/db/schema.ts";
import { Edl, type WordIndex } from "../../shared/edl.ts";
import { errorText } from "../../shared/notify.ts";
import { getPackage } from "../../shared/packages.ts";
import { resolvePlatform } from "../../shared/platforms.ts";
import { DISTINCT_DAYS, postsSince } from "../../shared/posts.ts";
import { buildOrderSheet } from "../10-plan/plan.ts";
import { wordsOfOrder } from "../11-mine/mine.ts";
import { versionPrint, type PostedPrint } from "./check.ts";

export async function postedPrints(deps: { db: Db; blobs: BlobStore }, lane: string, pieceId: string, now = new Date()): Promise<PostedPrint[]> {
  const rows = await postsSince(deps.db, lane, new Date(now.getTime() - DISTINCT_DAYS * 24 * 3_600_000));
  const words = new Map<string, Promise<WordIndex>>();
  const out: PostedPrint[] = [];
  for (const post of rows) {
    if (post.pieceId === pieceId) continue;
    try {
      const pkg = await getPackage(deps.db, post.packageId);
      if (!pkg) continue;
      const [row] = await deps.db.select().from(edls).where(and(eq(edls.pieceId, post.pieceId), eq(edls.version, pkg.version)));
      if (!row) continue;
      const edl = Edl.parse(await getJson(deps.blobs, row.r2Key));
      const platform = resolvePlatform(post.platform);
      const version = edl.versions.find((v) => v.platform === platform);
      if (!version) continue;
      const key = `${edl.order_id}:${post.pieceId}`;
      if (!words.has(key)) {
        words.set(
          key,
          buildOrderSheet(deps.db, deps.blobs, edl.order_id).then((order) => wordsOfOrder(deps.blobs, order, new Set(Object.values(edl.sources).map((s) => s.source_id)))),
        );
      }
      out.push({ ...versionPrint(edl, version, await words.get(key)!), postedAt: post.postedAt.toISOString() });
    } catch (err) {
      console.warn(`C21's look back skipped post ${post.id} (piece ${post.pieceId}): ${errorText(err)}`);
    }
  }
  return out;
}
