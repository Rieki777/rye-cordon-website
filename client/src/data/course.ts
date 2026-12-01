/*
 * Rye's intro course on DAO design and tokenomics, recorded with DAO Universe.
 * These live on DAO Universe's channel, not Rye's, so the reel's YouTube feed
 * never sees them; they join the reel from here. The first is the featured one.
 */

export type CourseVideo = {
  youtubeId: string;
  title: string;
  part: string;
  minutes: number;
  publishedAt: string;
};

export const COURSE: CourseVideo[] = [
  {
    youtubeId: "tJQ5mSx2RlI",
    title: "What role does your DAO play in the ecosystem?",
    part: "DAO design workshop",
    minutes: 42,
    publishedAt: "2026-11-19T23:11:52.000Z",
  },
  {
    youtubeId: "mM8CSPp34lw",
    title: "Tokens are for scaling trust",
    part: "Tokenomics, part 1",
    minutes: 58,
    publishedAt: "2026-11-20T01:06:32.000Z",
  },
  {
    youtubeId: "6Gz_gk8OpjM",
    title: "What is your DAO token for?",
    part: "Tokenomics, part 2",
    minutes: 32,
    publishedAt: "2026-11-20T00:57:47.000Z",
  },
];

export const ytThumb = (id: string, size: "maxresdefault" | "hqdefault" | "mqdefault" = "hqdefault") =>
  `https://i.ytimg.com/vi/${id}/${size}.jpg`;
