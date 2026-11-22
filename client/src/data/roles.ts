/*
 * The open roles board: every role open across Rye's games, in one place.
 * Add a role by adding one entry. Characters fill roles, so each role links
 * to the game's own door where you can take it.
 */

export type GameId = "amora" | "ship" | "regencivics" | "villageos";

export const GAMES: Record<GameId, { name: string; place: string; color: string; status: string; door: string; doorLabel: string }> = {
  amora: {
    name: "Amora",
    place: "Dominicalito, Costa Rica",
    color: "#4f7a3a",
    status: "Hiring now",
    door: "https://amora.regencivics.earth/roles",
    doorLabel: "See every Amora role",
  },
  ship: {
    name: "The ReGen Ship",
    place: "Cascadia, from Ashland, Oregon",
    color: "#2c6464",
    status: "Booking voyages",
    door: "https://regencivics.earth/ship",
    doorLabel: "Board the ship",
  },
  regencivics: {
    name: "ReGen Civics",
    place: "Online, everywhere",
    color: "#4b6b3a",
    status: "Season in play",
    door: "https://regencivics.earth/multiplayer",
    doorLabel: "Find a crew near you",
  },
  villageos: {
    name: "Village OS",
    place: "Remote, on GitHub",
    color: "#7a5230",
    status: "Open source",
    door: "https://github.com/ReGen-Civics/village-os",
    doorLabel: "See the code",
  },
};

export type Role = {
  id: string;
  game: GameId;
  title: string;
  body: string;
  kind: "Role" | "Crew" | "Voyage" | "Contributor";
  href: string;
};

export const ROLES: Role[] = [
  {
    id: "amora-legal-finance",
    game: "amora",
    title: "Legal, Finance & Structure Steward",
    body: "Lead finance at Amora, and the legal and structure work with licensed counsel. A founding-team role in the Anchor Circle.",
    kind: "Role",
    href: "https://amora.regencivics.earth/roles",
  },
  {
    id: "amora-land-building",
    game: "amora",
    title: "Regenerative Land & Building Steward",
    body: "Hold the land and the building of the village, from the first homes to the food forest. A founding-team role in the Anchor Circle.",
    kind: "Role",
    href: "https://amora.regencivics.earth/roles",
  },
  {
    id: "amora-community",
    game: "amora",
    title: "Community Building Steward (Marketing, Sales & Events)",
    body: "Bring the next families and players into the village: stories, gatherings and the welcome. A founding-team role in the Anchor Circle.",
    kind: "Role",
    href: "https://amora.regencivics.earth/roles",
  },
  {
    id: "ship-voyage",
    game: "ship",
    title: "Voyage crew",
    body: "A week to a full lunar cycle on the ship, planting seeds, spring water and compost across Cascadia.",
    kind: "Voyage",
    href: "https://regencivics.earth/ship",
  },
  {
    id: "rc-crew",
    game: "regencivics",
    title: "Crew quests in your bioregion",
    body: "Quests that need a few people saying yes: river cleanups, seed swaps, community meals, work parties.",
    kind: "Crew",
    href: "https://regencivics.earth/multiplayer",
  },
  {
    id: "vos-dev",
    game: "villageos",
    title: "Village OS contributor",
    body: "Help build the open engine villages run their games on: quests, roles, seasons and the ledger.",
    kind: "Contributor",
    href: "https://github.com/ReGen-Civics/village-os",
  },
];
