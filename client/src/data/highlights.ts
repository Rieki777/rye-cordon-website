/*
 * Rye's known top performers, for the "Highlights" in Field notes.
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
  yt("A4wkSnXnNdU", "How to do a DHO/DAO: Guide for groups building new paradigm organizations", 3632),
  yt("rJolxcG7lj4", "Regenerative villages: Journey to Regenerative Civilizations, episode 11", 3558),
  yt("QoPxiz0iq50", "What If We Owned Our Financial System Directly?", 2800),
  yt("2I5GCXk5igY", "SEEDS: A New Currency Rewarding Good Deeds", 1700),
  yt("ybuzVmtQ4Rw", "Enter the Regenerative Renaissance", 1700),
  yt("3MounsvZFPk", "Global Green New Deal!", 1600),
];

export function compact(n: number) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1).replace(/\.0$/, "")}K`;
  return String(n);
}
