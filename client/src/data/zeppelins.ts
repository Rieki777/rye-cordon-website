/*
 * The film airships: they fly in as you reach a section, each carrying a
 * theater screen with a film about that section. Add one by adding an entry.
 * A live stream that has ended plays nothing: use the recorded film's id.
 * youtubeId null shows the poster with "landing soon".
 */

export type SpriteId = "zep1" | "zep2" | "zep3" | "zep4" | "zep5" | "zep6";

export type Zeppelin = {
  id: string;
  section: string; // the waypoint id it flies in beside
  from: "left" | "right"; // where it flies in from
  dock?: "left" | "right"; // where it parks beside the card on wide screens (default right)
  width?: number; // its width on wide screens, in px (default 510)
  card?: number; // how wide the card is that it parks beside, in px: where the land beside it is narrow, it shrinks to fit
  sprite: SpriteId;
  title: string;
  caption: string; // on the slip of paper under it; a long one says where its line breaks
  youtubeId: string | null;
  poster: string;
  link?: { label: string; href: string };
};

// where the blank screen sits inside each sprite: [x, y, w, h] as fractions
export const SPRITES: Record<SpriteId, { src: string; w: number; h: number; screen: readonly [number, number, number, number]; faces: "left" | "right"; round?: boolean }> = {
  zep1: { src: "/images/plants/zep1-2.webp", w: 1000, h: 545, screen: [0.3406, 0.6927, 0.3018, 0.2266], faces: "right" },
  zep2: { src: "/images/plants/zep2-2.webp", w: 1000, h: 545, screen: [0.3345, 0.6478, 0.2795, 0.265], faces: "left" },
  zep3: { src: "/images/plants/zep3-2.webp", w: 800, h: 1072, screen: [0.272, 0.7762, 0.4126, 0.1858], faces: "right" },
  zep4: { src: "/images/plants/zep4-2.webp", w: 1000, h: 502, screen: [0.3068, 0.6662, 0.3113, 0.3], faces: "left", round: true },
  zep5: { src: "/images/plants/zep5-2.webp", w: 1000, h: 636, screen: [0.2062, 0.7034, 0.4004, 0.214], faces: "right" },
  zep6: { src: "/images/plants/zep6-2.webp", w: 1000, h: 686, screen: [0.3002, 0.7106, 0.3463, 0.215], faces: "right" },
};

const yt = (id: string) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

export const ZEPPELINS: Zeppelin[] = [
  {
    id: "amora",
    section: "amora",
    from: "left",
    dock: "left",
    width: 400,
    card: 900,
    sprite: "zep4",
    title: "ReGen Civics, episode 5: Launching your village",
    caption: "how a village launches",
    youtubeId: "IiGZBOB8QlM",
    poster: yt("IiGZBOB8QlM"),
    link: { label: "See Amora's open roles", href: "https://amora.regencivics.earth/roles" },
  },
  {
    id: "ship",
    section: "ship",
    from: "left",
    card: 760,
    sprite: "zep1",
    // the ship's own film replaces this when Rye sends it (set youtubeId and title)
    title: "SEEDS Equinox Gathering: bioregional tools for a regenerative world",
    caption: "bioregional tools for the voyage",
    youtubeId: "0BglGyCaR0E",
    poster: yt("0BglGyCaR0E"),
    link: { label: "Board the ship", href: "https://regencivics.earth/ship" },
  },
  // the rest stop: two airships pass each other
  {
    id: "founder",
    section: "play",
    from: "left",
    sprite: "zep5",
    title: "Helping humans birth healthy organizations",
    caption: "a podcast on\nhealthy organizations",
    youtubeId: "-y4dZd8nPAo",
    poster: yt("-y4dZd8nPAo"),
  },
  {
    id: "village",
    section: "play",
    from: "right",
    sprite: "zep6",
    title: "Many ways to play the Infinite Game",
    caption: "many ways to play the game",
    youtubeId: "FMcxxaX61xA",
    poster: yt("FMcxxaX61xA"),
  },
  {
    id: "regencivics",
    section: "regencivics",
    from: "right",
    card: 700,
    sprite: "zep2",
    title: "Intro: ReGen Civics quests and games",
    caption: "how the civic game works",
    youtubeId: "U5ZTTy0SCaA",
    poster: yt("U5ZTTy0SCaA"),
    link: { label: "Take a quest", href: "https://regencivics.earth/quest" },
  },
  {
    id: "village-os",
    section: "village-os",
    from: "left",
    dock: "left",
    width: 310,
    card: 700,
    sprite: "zep3",
    title: "Journey to ReGenerative Civilization: the incubator, edited",
    caption: "open source games\nfor land projects",
    youtubeId: "JS8YoJE1PUI",
    poster: yt("JS8YoJE1PUI"),
    link: { label: "About Village OS", href: "https://regencivics.earth/village-os" },
  },
];

export const zeppelin = (id: string) => ZEPPELINS.find((z) => z.id === id)!;

/** The films someone has watched, from what their browser kept: each once, and only films still in the fleet, whatever was saved. */
export function filmsFrom(raw: string | null): string[] {
  let kept: unknown;
  try {
    kept = JSON.parse(raw ?? "[]");
  } catch {
    return [];
  }
  return ZEPPELINS.filter((z) => z.youtubeId && Array.isArray(kept) && kept.includes(z.id)).map((z) => z.id);
}
