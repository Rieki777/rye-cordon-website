/*
 * The open roles board: the ways in to each of Rye's games, in one place.
 * Add a role by adding one entry: each links to the game's own door, where
 * you can take it. A voyage on the ship is something you rent, so it stands
 * apart from the roles and is never counted as one.
 */

export type GameId = "amora" | "ship" | "regencivics" | "villageos";

export const GAMES: Record<GameId, { name: string; place: string; color: string; status: string; doorNote?: string }> = {
  amora: {
    name: "Amora",
    place: "Dominicalito, Costa Rica",
    color: "#44702f",
    status: "Hiring now",
    doorNote: "Amora asks your name and email first, then shows you every role.",
  },
  ship: {
    name: "The ReGen Ship",
    place: "Cascadia, from Ashland, Oregon",
    color: "#2c6464",
    status: "Booking voyages",
  },
  regencivics: {
    name: "ReGen Civics",
    place: "Online, everywhere",
    color: "#4b6b3a",
    status: "In play",
  },
  villageos: {
    name: "Village OS",
    place: "Remote, on GitHub",
    color: "#7a5230",
    status: "Open source",
  },
};

export type Role = {
  id: string;
  game: GameId;
  title: string;
  body: string;
  kind: "Role" | "Crew" | "Contributor";
  /** beside the kind: true of a few roles, so it is said in two words there */
  team?: string;
  /** how I name it in the question I ask you on /contact: "What would you like to know about ..." */
  ask: string;
  /** what the main button does */
  action: string;
  href: string;
  where?: string; // from the game's own role page
  commitment?: string;
};

export const ROLES: Role[] = [
  // one card for all of Amora: its own board is where a seat opens and fills, so a list kept here would go stale
  {
    id: "amora",
    game: "amora",
    title: "A seat at Amora",
    body: "Stewards for the land, the building, the books, the kitchen and the gatherings of a village being built. Amora keeps its own board, so it always shows which seats are open today.",
    kind: "Role",
    ask: "the roles at Amora",
    action: "See what's open today",
    href: "https://amora.regencivics.earth/roles",
    where: "Near Dominicalito, and some work from anywhere",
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
  },
];

/** a week or a moon on the ship: rented, so it lives beside the roles */
export const VOYAGE = {
  id: "ship-voyage",
  title: "Sail a voyage",
  body: "Rent the ship for a week, or up to a full lunar cycle, and plant your way across Cascadia. She carries the seeds, the spring water and the compost.",
  action: "Board the ship",
  href: "https://regencivics.earth/ship",
};

/**
 * What someone asks about when they arrive on /contact from the board
 * (/contact?path=crew&role=...): a label, and a first question that names it,
 * so I know what they mean without them having to say it.
 */
export function askAbout(id: string | null): { id: string; label: string; prompt: string } | null {
  if (id === VOYAGE.id) return { id, label: "A voyage on the ReGen Ship", prompt: "What would you like to know about sailing a voyage on the ReGen Ship?" };
  const role = ROLES.find((r) => r.id === id);
  if (!role) return null;
  const title = role.title.replace(/ \(.*\)$/, "");
  const game = GAMES[role.game].name;
  return {
    id: role.id,
    label: title.includes(game) ? title : `${title}, ${game}`,
    prompt: `What would you like to know about ${role.ask}, and what draws you to it?`,
  };
}
