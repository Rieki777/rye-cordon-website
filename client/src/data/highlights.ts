/*
 * Rye's known top performers, for "Most watched" at base camp, under the names
 * the Media page gives them (components/reel/useReel.ts).
 * Views are a snapshot (refreshed live when YOUTUBE_API_KEY is set on the
 * server). Newer videos from the reel compete by their live view counts.
 * LinkedIn posts can join with { platform: "LinkedIn", impressions } once
 * the analytics export is in.
 */

export type Highlight = {
  id: string;
  title: string;
  url: string;
  youtubeId?: string;
  thumbnail?: string;
  platform: string;
  views: number;
};

const yt = (id: string, title: string, views: number): Highlight => ({
  id: `yt:${id}`,
  title,
  url: `https://www.youtube.com/watch?v=${id}`,
  youtubeId: id,
  thumbnail: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
  platform: "YouTube",
  views,
});

export const TOP: Highlight[] = [
  yt("WXWBSffxT88", "What is SEEDS?", 10056),
  yt("A4wkSnXnNdU", "How to do a DHO or DAO: a guide for new paradigm organizations", 3632),
  yt("rJolxcG7lj4", "Regenerative villages: Journey to Regenerative Civilizations, episode 11", 3558),
  yt("QoPxiz0iq50", "What if we owned our financial system directly?", 2800),
  yt("2I5GCXk5igY", "SEEDS: a new currency rewarding good deeds", 1700),
  yt("ybuzVmtQ4Rw", "Enter the Regenerative Renaissance", 1700),
  yt("3MounsvZFPk", "Global Green New Deal", 1600),
];

/** 10,056 is "10K" and 3,558 is "3.5K": rounded down, so a count is never more than it is */
export function compact(n: number) {
  if (n >= 1_000_000) return `${Math.floor(n / 100_000) / 10}M`;
  if (n >= 1000) return `${Math.floor(n / 100) / 10}K`;
  return String(n);
}
