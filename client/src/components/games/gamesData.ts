/*
 * The games in play. One source for the home grid, the /games page and the
 * footer. Facts here are public ones (amora.cr, regencivics.earth/ship, the
 * Village OS readme). Rye's voice. No em-dashes.
 */

export type GameStatus = "hiring" | "sailing" | "live" | "open-source";

export interface GameLink {
  label: string;
  href: string;
}

export interface Game {
  id: string;
  name: string;
  kind: string;
  tagline: string;
  blurb: string;
  status: GameStatus;
  statusLabel: string;
  where: string;
  accent: string; // CSS color used for glows and chips
  links: GameLink[];
  image?: string;
  imageAlt?: string;
  imageSm?: string; // a ~640w version for phones
  imagePosition?: string;
}

export const games: Game[] = [
  {
    id: "amora",
    name: "Amora",
    kind: "Regenerative village game",
    tagline: "A village on the Costa Rican coast, played as one infinite game.",
    blurb:
      "Over 100 hectares of protected land in Dominicalito, held as a whole by the people who live there. The Amora Game is how we organize: circles, roles, quests, moons and seasons, and a ledger every member can read.",
    status: "hiring",
    statusLabel: "Hiring now",
    where: "Dominicalito, Costa Rica",
    accent: "#44702f",
    image: "/images/games/amora-sunset-1.webp",
    imageAlt: "Two people in an acro yoga pose silhouetted against the sun setting over the ocean at Amora",
    imagePosition: "center 32%",
    links: [
      { label: "amora.cr", href: "https://amora.cr" },
      { label: "The Amora Game", href: "https://amora.regencivics.earth" },
      { label: "Open roles", href: "https://amora.regencivics.earth/roles" },
      { label: "Come and meet the village", href: "https://amora.cr/events/" },
    ],
  },
  {
    id: "ship",
    name: "The ReGen Ship",
    kind: "Regenerative pirate ship",
    tagline: "Sail Cascadia, plant as you go.",
    blurb:
      "A 40-foot solar land yacht that regenerates land wherever it goes. It carries seeds, spring water and compost to heal landscapes across the Cascadia bioregion, where it does most of its voyaging. The flagship of a fleet that grows as more ships join.",
    status: "sailing",
    statusLabel: "Booking voyages",
    where: "Cascadia, from Ashland, Oregon",
    accent: "#2c6464",
    image: "/images/games/ship-crater-lake-day.webp",
    imageAlt: "The ReGen Ship parked above Crater Lake on a clear summer day",
    links: [
      { label: "Board the ship", href: "https://regencivics.earth/ship" },
      { label: "The ReGen Ship Quest", href: "https://regencivics.earth/ship/quest" },
      { label: "The ship's story", href: "https://regencivics.earth/blog/the-regen-ship" },
    ],
  },
  {
    id: "regencivics",
    name: "ReGen Civics",
    kind: "Civic game board",
    tagline: "Where land projects design their village economies and play them for real.",
    blurb:
      "The campaign I came back for. Seasons, quests and a shared game board that helps land projects find their people, their money and their governance.",
    status: "live",
    statusLabel: "Season in play",
    where: "Online, everywhere",
    accent: "#4b6b3a",
    image: "/images/games/regencivics-board.webp",
    imageSm: "/images/games/regencivics-board-sm.webp",
    imageAlt: "Watercolor of neighbors around a long table playing a game on a hand-painted map of their watershed, a solarpunk village on the hills behind",
    links: [
      { label: "regencivics.earth", href: "https://regencivics.earth" },
      { label: "Take a quest", href: "https://regencivics.earth/quest" },
      { label: "The map", href: "https://regencivics.earth/map" },
      { label: "Game mechanics", href: "https://regencivics.earth/game-mechanics" },
    ],
  },
  {
    id: "village-os",
    name: "Village OS",
    kind: "The engine underneath",
    tagline: "Free, open source software for running a village.",
    blurb:
      "Quests, visible gratitude, proposals and votes, a living map of the land, and a clear record of who holds which power and how to hand it back. Amora runs on it today, and the ReGen Ship's crew is setting up its own village on it. It's AGPL licensed, so any village can run its own.",
    status: "open-source",
    statusLabel: "Open source",
    where: "Self-hosted, anywhere",
    accent: "#7a5312",
    image: "/images/games/village-os-living-map.webp",
    imageAlt: "The Living Map of Amora in Village OS: the village's districts drawn over satellite imagery of the land in Dominicalito, with Maia the village guide",
    imagePosition: "center center",
    links: [
      { label: "Code on GitHub", href: "https://github.com/ReGen-Civics/village-os" },
      { label: "About Village OS", href: "https://regencivics.earth/village-os" },
      { label: "Amora's Living Map (asks your name first)", href: "https://amora.regencivics.earth/map" },
    ],
  },
];

export const gameById = (id: string) => games.find((g) => g.id === id)!;
