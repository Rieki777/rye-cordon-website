// Station 8: the weekly numbers digest (upgrades v2 item 9,
// docs/plans/2026-11-21-upgrades-v2.md). Until a publisher exists, the posts
// are the ones Rye marked posted (shared/posts.ts), and the numbers come from
// YouTube's own APIs (sources.ts). One run:
//
//   1. reads the numbers of each lane's posts from the last READ_DAYS that
//      have a link, and saves them as today's snapshot (shared/post-metrics.ts)
//   2. sets each post old enough to judge against its lane's median and turns
//      clear outliers into taste notes for the lessons run (outliers.ts)
//   3. builds the digest from the newest snapshots (digest.ts) and sends it
//
// The weekly job and /numbers both run it (app/numbers-jobs.ts). With
// YouTube not connected it still runs, on the post history alone.
import { asc, eq } from "drizzle-orm";
import type { Config } from "../../shared/config.ts";
import type { Db } from "../../shared/db/client.ts";
import { orders, packages, pieces, posts, renders } from "../../shared/db/schema.ts";
import { isHandFinished } from "../../shared/final-gate.ts";
import { LANE_IDS, laneOf, type LaneId } from "../../shared/lanes.ts";
import type { Messenger } from "../../shared/messenger.ts";
import { effectiveFields } from "../../shared/packages.ts";
import { latestSnapshots, saveSnapshot, type PostMetricsRow } from "../../shared/post-metrics.ts";
import type { PostRow } from "../../shared/posts.ts";
import { pieceCode } from "../10-plan/recovery.ts";
import { dayOf } from "../17-handpost/today.ts";
import { postCode } from "../17-handpost/station.ts";
import { DAY_MS, TOO_NEW_DAYS, digestMessage, formatOf, laneDigest, weeksOf, type DigestPost, type YouTubeState } from "./digest.ts";
import { JUDGE_AFTER_DAYS, judgedPostIds, outliersOf, recordOutliers } from "./outliers.ts";
import { metricsSources, type MetricsSource } from "./sources.ts";

/** Numbers are read again for posts up to this old: the judged week, the judging, and a trend. */
export const READ_DAYS = 35;
/** A lane's median is over its posts from this far back. */
export const PEER_DAYS = 90;

export type AnalyticsDeps = {
  db: Db;
  messenger: Messenger;
  config: Pick<Config, "posting" | "youtube">;
  /** Unset: the real ones (sources.ts). Tests reach a fake Google through googleFetch instead. */
  sources?: readonly MetricsSource[];
  /** The fetch YouTube is read with. Unset: the global fetch. */
  googleFetch?: typeof fetch;
};

type LanePost = PostRow & { code: string; title: string | null; handFinished: boolean };

const ageDays = (p: { postedAt: Date }, now: Date): number => Math.floor((now.getTime() - p.postedAt.getTime()) / DAY_MS);

/** The lane's posts, oldest first, with the piece's code and the package's title (Rye's edits on top). */
async function lanePosts(db: Db, lane: LaneId): Promise<LanePost[]> {
  const rows = await db
    .select({ post: posts, seq: orders.seq, n: pieces.n, pkg: packages, renderFlags: renders.flags })
    .from(posts)
    .leftJoin(pieces, eq(pieces.id, posts.pieceId))
    .leftJoin(orders, eq(orders.id, posts.orderId))
    .leftJoin(packages, eq(packages.id, posts.packageId))
    // The Resolve room: the render the package plays says whether it was finished by hand.
    .leftJoin(renders, eq(renders.id, packages.renderId))
    .where(eq(posts.lane, lane))
    .orderBy(asc(posts.postedAt), asc(posts.id));
  return rows.map((r) => {
    const fields = r.pkg ? effectiveFields(r.pkg) : null;
    const firstLine = fields?.description.split("\n")[0]?.trim() || null;
    return {
      ...r.post,
      code: r.seq !== null && r.n !== null ? postCode(r.seq, { id: r.post.pieceId, n: r.n }) : pieceCode({ id: r.post.pieceId, n: 0 }),
      title: fields?.title ?? firstLine,
      handFinished: isHandFinished({ flags: r.renderFlags ?? [] }),
    };
  });
}

export type LaneRun = { lane: LaneId; lines: string[] | null; youtube: YouTubeState; notes: number };

/** One lane: read, save, judge, build. lines is null for a lane with no posts at all. */
export async function runLane(deps: AnalyticsDeps, lane: LaneId, now: Date, signal: AbortSignal): Promise<LaneRun> {
  const { db } = deps;
  const timeZone = deps.config.posting.timeZone;
  const all = await lanePosts(db, lane);
  const sources = deps.sources ?? metricsSources(deps.config, { fetchImpl: deps.googleFetch });
  const asOf = dayOf(now, timeZone).key;
  let youtube: YouTubeState = { state: "not_connected" };

  // 1. Read and save today's numbers.
  const recent = all.filter((p) => p.postedAt <= now && ageDays(p, now) <= READ_DAYS);
  for (const source of sources) {
    const mine = recent.filter((p) => p.account === source.account && p.url);
    const read = await source.read(lane, mine.map((p) => ({ postId: p.id, url: p.url, postedAt: p.postedAt })), now, signal);
    if (source.account === "youtube") youtube = read.state;
    for (const p of mine) {
      const got = read.byPost.get(p.id);
      if (got) await saveSnapshot(db, { postId: p.id, lane, platform: p.platform, asOf, ageDays: ageDays(p, now), metrics: got.metrics, source: got.source });
    }
  }

  // 2. Judge the posts old enough, once each, against the lane's median.
  const peerPool = all.filter((p) => ageDays(p, now) <= PEER_DAYS);
  const latest = await latestSnapshots(db, peerPool.map((p) => p.id));
  const mature = (p: LanePost, days: number): PostMetricsRow | undefined => {
    const s = latest.get(p.id);
    return s && s.ageDays >= days ? s : undefined;
  };
  const candidates = recent.filter((p) => ageDays(p, now) >= JUDGE_AFTER_DAYS && mature(p, JUDGE_AFTER_DAYS));
  const done = await judgedPostIds(db, candidates.map((p) => p.id));
  let notes = 0;
  for (const p of candidates) {
    if (done.has(p.id)) continue;
    const format = formatOf(p.platform);
    const peers = peerPool.filter((o) => o.id !== p.id && o.account === p.account && formatOf(o.platform) === format).flatMap((o) => {
      const s = mature(o, TOO_NEW_DAYS);
      return s ? [s.metrics] : [];
    });
    const found = outliersOf(format, latest.get(p.id)!.metrics, peers);
    if (!found.length) continue;
    await recordOutliers(db, lane, { id: p.id, code: p.code, platform: p.platform, title: p.title, ageDays: ageDays(p, now) }, found, now);
    notes++;
  }

  // 3. The digest, from the newest numbers.
  if (all.length === 0) return { lane, lines: null, youtube, notes };
  const { thisWeek, judged } = weeksOf(now, timeZone);
  const asDigest = (p: LanePost): DigestPost => ({
    id: p.id,
    code: p.code,
    platform: p.platform,
    account: p.account,
    title: p.title,
    url: p.url,
    postedAt: p.postedAt,
    metrics: latest.get(p.id)?.metrics ?? null,
    ...(p.handFinished ? { handFinished: true } : {}),
  });
  const within = (r: { from: Date; to: Date }) => all.filter((p) => p.postedAt >= r.from && p.postedAt < r.to).map(asDigest);
  const lines = laneDigest({
    lane,
    now,
    timeZone,
    thisWeek: within(thisWeek),
    judged: within(judged),
    total: all.length,
    noLink: all.filter((p) => !p.url).map(asDigest),
    youtube,
  });
  return { lane, lines, youtube, notes };
}

/** Whether any lane's channel is connected. */
export const youtubeConfigured = (config: Pick<Config, "youtube">): boolean => Object.keys(config.youtube?.refreshTokens ?? {}).length > 0;

/**
 * The digest for every lane with posts, or one lane (/numbers civics), sent
 * to Rye as one message. Returns the message and how many notes the numbers made.
 */
export async function runNumbers(deps: AnalyticsDeps, opts: { lane?: LaneId | null; now?: Date; signal?: AbortSignal } = {}): Promise<{ text: string; notes: number }> {
  const now = opts.now ?? new Date();
  const signal = opts.signal ?? new AbortController().signal;
  const lanes = opts.lane ? [opts.lane] : LANE_IDS;
  const runs: LaneRun[] = [];
  for (const lane of lanes) runs.push(await runLane(deps, lane, now, signal));
  const sections = runs.flatMap((r) => (r.lines ? [r.lines] : []));
  // One lane asked for by name answers even when it has nothing.
  if (opts.lane && sections.length === 0) sections.push([`${laneOf(opts.lane).label}: no posts marked yet.`]);
  const text = digestMessage({ now, timeZone: deps.config.posting.timeZone, youtubeConfigured: youtubeConfigured(deps.config), lanes: sections });
  await deps.messenger.send(text);
  return { text, notes: runs.reduce((n, r) => n + r.notes, 0) };
}
