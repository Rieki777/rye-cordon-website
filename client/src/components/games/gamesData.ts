/*
 * The games in play. One source for home, the /games page, the footer and the
 * words the server writes into the HTML. Facts here are public ones (amora.cr,
 * regencivics.earth/ship, the Village OS readme). Rye's voice. No em-dashes.
 */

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
  statusLabel: string;
  where: string;
  accent: string; // the game's own color
  links: GameLink[];
  image?: string;
  imageAlt?: string;
  imageSm?: string; // a phone-sized copy
}

export const games: Game[] = [
  {
    id: "amora",
    name: "Amora",
    kind: "Regenerative village game",
    tagline: "A village on the Costa Rican coast, played as one infinite game.",
    blurb:
      "A village we're building on over 100 hectares of protected land in Dominicalito, held as a whole. The Amora Game is how we organize: circles, roles, quests, moons and seasons, and a ledger every member can read.",
    statusLabel: "Hiring now",
    where: "Dominicalito, Costa Rica",
    accent: "#44702f",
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
      "A 40-foot solar land yacht that carries seeds, spring water and compost across the Cascadia bioregion. She's the flagship of a fleet that grows as more ships join. Rent a voyage and come plant with us.",
    statusLabel: "Booking voyages",
    where: "Cascadia, from Ashland, Oregon",
    accent: "#2c6464",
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
    statusLabel: "In play",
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
    statusLabel: "Open source",
    where: "Self-hosted, anywhere",
    accent: "#7a5230",
    image: "/images/games/village-os-living-map.webp",
    imageSm: "/images/games/village-os-living-map-sm.webp",
    imageAlt: "The Living Map of Amora in Village OS: the village's districts drawn over satellite imagery of the land in Dominicalito, with Maia the village guide",
    links: [
      { label: "Code on GitHub", href: "https://github.com/ReGen-Civics/village-os" },
      { label: "About Village OS", href: "https://regencivics.earth/village-os" },
      { label: "Amora's Living Map (asks your name first)", href: "https://amora.regencivics.earth/map" },
    ],
  },
];

export const gameById = (id: string) => games.find((g) => g.id === id)!;
