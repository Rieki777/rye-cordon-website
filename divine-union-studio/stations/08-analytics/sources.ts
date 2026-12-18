// Where a post's numbers come from (upgrades v2 item 9): one MetricsSource per
// account. YouTube reads its own APIs (youtube.ts), one channel per lane.
//
// The seam for the rest: TikTok, Instagram and Facebook numbers wait for
// Upload-Post's analytics (item 7). When it is connected, an Upload-Post
// source implements MetricsSource for those accounts and joins the list in
// metricsSources(); the digest, the snapshots and the outlier notes take it
// as they are. Until then the digest says those numbers come with Upload-Post
// (UPLOAD_POST_ACCOUNTS in digest.ts).
import type { Config } from "../../shared/config.ts";
import { laneOf, type LaneId } from "../../shared/lanes.ts";
import { refreshTokenVar } from "./youtube-auth.ts";
import type { YouTubeState } from "./digest.ts";
import { youtubeVideoId } from "./video-id.ts";
import { ANALYTICS_SCOPE, YouTubeClient, readYouTube, type VideoNumbers, type YouTubeProblem } from "./youtube.ts";

export type PostToRead = { postId: number; url: string | null; postedAt: Date };
export type SourceRead = { byPost: Map<number, VideoNumbers>; state: YouTubeState };

export interface MetricsSource {
  /** The account it reads (posts.account). */
  readonly account: string;
  /** The lane's posts on this account: their numbers, and how the source stands for the lane. */
  read(lane: LaneId, posts: readonly PostToRead[], now: Date, signal: AbortSignal): Promise<SourceRead>;
}

/** The one line Rye reads when YouTube is connected but something is wrong. */
export function problemLine(lane: LaneId, p: YouTubeProblem): string {
  const tag = laneOf(lane).tags[0];
  switch (p.kind) {
    case "auth":
      return `YouTube turned down this lane's token. Run pnpm youtube:auth ${tag}, then paste the new one into ${refreshTokenVar(lane)}.`;
    case "scope":
      return p.scope === ANALYTICS_SCOPE
        ? `YouTube Analytics isn't allowed for this channel, so views only. Run pnpm youtube:auth ${tag} again and tick every box.`
        : `The YouTube token can't read video counts. Run pnpm youtube:auth ${tag} again and tick every box.`;
    case "failed":
      return "YouTube didn't answer, so these are the last numbers read.";
  }
}

export type YouTubeSourceOptions = { fetchImpl?: typeof fetch; sleep?: (ms: number) => Promise<void> };

export function youtubeSource(config: Config["youtube"], opts: YouTubeSourceOptions = {}): MetricsSource {
  return {
    account: "youtube",
    async read(lane, posts, now, signal) {
      const refreshToken = config?.refreshTokens[lane];
      if (!config || !refreshToken) return { byPost: new Map(), state: { state: "not_connected" } };
      const videos = posts.flatMap((p) => {
        const videoId = youtubeVideoId(p.url);
        return videoId ? [{ postId: p.postId, videoId, postedAt: p.postedAt }] : [];
      });
      const byPost = new Map<number, VideoNumbers>();
      if (videos.length === 0) return { byPost, state: { state: "connected" } };
      const client = new YouTubeClient({ auth: { clientId: config.clientId, clientSecret: config.clientSecret, refreshToken }, fetchImpl: opts.fetchImpl, sleep: opts.sleep });
      const r = await readYouTube(client, videos, now, signal);
      for (const v of videos) {
        const got = r.videos.get(v.videoId);
        if (got) byPost.set(v.postId, got);
      }
      if (r.problem) console.error(`YouTube numbers for ${lane}: ${r.problem.kind}${"message" in r.problem ? `: ${r.problem.message}` : ""}`);
      return { byPost, state: r.problem ? { state: "problem", line: problemLine(lane, r.problem) } : { state: "connected" } };
    },
  };
}

/** Every source the digest reads, by account. Upload-Post's joins here. */
export function metricsSources(config: Pick<Config, "youtube">, opts: YouTubeSourceOptions = {}): MetricsSource[] {
  return [youtubeSource(config.youtube, opts)];
}
