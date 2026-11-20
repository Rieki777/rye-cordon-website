/*
 * Video zeppelins: big airships that fly in as you reach a section, each
 * carrying a theater screen with a video about that section. Add one by
 * adding an entry. youtubeId null shows the poster with "landing soon".
 */

export type Zeppelin = {
  section: string; // the waypoint id it flies in beside
  from: "left" | "right"; // where it flies in from
  sprite: "zep1" | "zep2";
  title: string;
  caption: string;
  youtubeId: string | null;
  poster: string;
  link?: { label: string; href: string };
};

// where the blank screen sits inside each sprite: [x, y, w, h] as fractions
export const SPRITES = {
  zep1: { src: "/images/plants/zep1.webp", w: 1000, h: 545, screen: [0.3406, 0.6927, 0.3018, 0.2266], faces: "right" },
  zep2: { src: "/images/plants/zep2.webp", w: 1000, h: 545, screen: [0.3345, 0.6478, 0.2795, 0.265], faces: "left" },
} as const;

export const ZEPPELINS: Zeppelin[] = [
  {
    section: "ship",
    from: "left",
    sprite: "zep1",
    title: "The ReGen Ship",
    caption: "the ship's film is on its way",
    youtubeId: null, // Rye is sending this one
    poster: "/images/games/ship-panorama.webp",
    link: { label: "Board the ship", href: "https://regencivics.earth/ship" },
  },
  {
    section: "regencivics",
    from: "right",
    sprite: "zep2",
    title: "Intro: ReGen Civics quests and games",
    caption: "how the civic game works",
    youtubeId: "U5ZTTy0SCaA",
    poster: "https://i.ytimg.com/vi/U5ZTTy0SCaA/hqdefault.jpg",
    link: { label: "Take a quest", href: "https://regencivics.earth/quest" },
  },
];
