/*
 * The open roles board: the ways in to each of Rye's games, in one place.
 * Add a role by adding one entry: each links to the game's own door, where
 * you can take it. A voyage on the ship is something you rent, so it stands
 * apart from the roles and is never counted as one.
 */

import { gameById } from "../components/games/gamesData";

export type GameId = "amora" | "ship" | "regencivics" | "villageos";

/** a game's name, colour and status are its own (components/games/gamesData.ts), so /roles and /games can't drift apart */
const own = (id: string) => {
  const g = gameById(id);
  return { name: g.name, color: g.accent, status: g.statusLabel };
};
export const GAMES: Record<GameId, { name: string; color: string; status: string }> = {
  amora: own("amora"),
  ship: own("ship"),
  regencivics: own("regencivics"),
  villageos: own("village-os"),
};

/** one line of what to know at a glance, and where to follow it up */
export type Fact = { k: string; v: string; href?: string };

export type Role = {
  id: string;
  game: GameId;
  title: string;
  body: string;
  kind: "Roles" | "Crew" | "Contributor";
  /** how I name it in the question I ask you on /contact: "What would you like to know about ..." */
  ask: string;
  /** what the main button does */
  action: string;
  href: string;
  /** where it is, and what you get in exchange as soon as the game says so ({ k: "Exchange", v: "..." }) */
  facts: Fact[];
  /** what the door asks of you first, said right above its button */
  doorNote?: string;
  /** painted: a watercolor with torn white edges, so it is shown a little larger than its frame */
  picture: { src: string; srcSet: string; width: number; height: number; alt: string; position?: string; painted?: boolean };
  /** across the whole board, its picture beside its words */
  wide?: boolean;
};

export const ROLES: Role[] = [
  // one card for all of Amora: its own board is where a seat opens and fills, so a list kept here would go stale
  {
    id: "amora",
    game: "amora",
    title: "A seat at Amora",
    body: "Stewards for the land, the building, the books, the kitchen and the gatherings of a village being built. Amora keeps its own board, so it always shows which seats are open today.",
    kind: "Roles",
    ask: "a seat at Amora",
    action: "See what's open today",
    href: "https://amora.regencivics.earth/roles",
    facts: [
      { k: "Where", v: "Near Dominicalito, Costa Rica, and some work from anywhere" },
      { k: "Visit", v: "Free tours and potlucks", href: "https://amora.cr/events/" },
    ],
    doorNote: "Amora asks your name and email first, then shows you every role.",
    picture: {
      src: "/images/games/amora-ridge.webp",
      srcSet: "/images/games/amora-ridge-sm.webp 480w, /images/games/amora-ridge.webp 800w",
      width: 800,
      height: 1000,
      alt: "Two people sitting on the ridge at Amora, looking out over the forest to the ocean",
      position: "50% 84%",
    },
    wide: true,
  },
  {
    id: "rc-crew",
    game: "regencivics",
    title: "Crew quests in your bioregion",
    body: "Quests that need a few people saying yes: river cleanups, seed swaps, community meals, work parties.",
    kind: "Crew",
    ask: "crew quests in your bioregion",
    action: "Find a crew",
    href: "https://regencivics.earth/multiplayer",
    facts: [{ k: "Where", v: "Your bioregion, found online" }],
    picture: {
      src: "/images/games/regencivics-board.webp",
      srcSet: "/images/games/regencivics-board-sm.webp 640w, /images/games/regencivics-board.webp 1280w",
      width: 1280,
      height: 714,
      alt: "Watercolor of neighbors around a long table playing a game on a hand-painted map of their watershed",
      painted: true,
    },
  },
  {
    id: "vos-dev",
    game: "villageos",
    title: "Village OS contributor",
    body: "Help build the open engine villages run their games on: quests, roles, seasons and the ledger.",
    kind: "Contributor",
    ask: "contributing to Village OS",
    action: "See the code",
    href: "https://github.com/ReGen-Civics/village-os",
    facts: [{ k: "Where", v: "Remote, on GitHub" }],
    picture: {
      src: "/images/games/village-os-map.webp",
      srcSet: "/images/games/village-os-map-sm.webp 640w, /images/games/village-os-map.webp 1224w",
      width: 1224,
      height: 689,
      alt: "Amora's living map in Village OS: small painted buildings and named places over the forest seen from the air",
    },
  },
];

/** a week or a moon on the ship: rented, so it lives beside the roles */
export const VOYAGE = {
  id: "ship-voyage",
  title: "Sail a voyage",
  body: "Rent the ship for a week, or up to a full lunar cycle, and plant your way across Cascadia. She carries the seeds, the spring water and the compost.",
  action: "Board the ship",
  href: "https://regencivics.earth/ship",
  facts: [
    { k: "Where", v: "Cascadia, from Ashland, Oregon" },
    { k: "Aboard", v: "Built for a couple, with room for four" },
    { k: "Price", v: "Weeks and prices are on her own page" },
  ] satisfies Fact[],
};

/** Amora once had a card for each seat: a link someone saved then still asks about Amora */
const now = (id: string | null) => (id?.startsWith("amora-") ? "amora" : id);

/**
 * What someone asks about when they arrive on /contact from the board
 * (/contact?path=crew&role=...): a label, and a first question that names it,
 * so I know what they mean without them having to say it.
 */
export function askAbout(id: string | null): { id: string; label: string; prompt: string } | null {
  if (id === VOYAGE.id) return { id, label: "A voyage on the ReGen Ship", prompt: "What would you like to know about sailing a voyage on the ReGen Ship?" };
  const role = ROLES.find((r) => r.id === now(id));
  if (!role) return null;
  const game = GAMES[role.game].name;
  return {
    id: role.id,
    label: role.title.includes(game) ? role.title : `${role.title}, ${game}`,
    prompt: `What would you like to know about ${role.ask}, and what draws you in?`,
  };
}
