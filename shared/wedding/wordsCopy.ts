/*
 * The words of the "Our words" stage, its print page, the plant list page and
 * the land design print. The rite itself, line by line, is in rite.ts and
 * follows the books. The four parts here are no part of the rite: they are
 * for a couple who want to say more, and every one is optional.
 * The voice speaks for the two partners or plainly to them, without
 * contractions, and never in anybody's name.
 * No em-dashes.
 */

import { who, other } from "./terms";
import type { Plan, Seat, VowPart } from "./types";

/** The page of the rite: what stands around its lines. */
export const RITE_PAGE = {
  books: "In the books, the two marry each other aloud, before everyone. Each is asked and each answers, one crowns the other, and all who came are the witnesses.",
  ready: "Every line stands ready. Yours are in the handwriting, and you can say any of them your way.",
  private: "Only the two of you can read this page.",
  together: "You chose each other long ago. This day is for the land the two of you are marrying, and for the life you will tend on it. The ones who ask may well be your own children.",
  title: "The rite",
  /** the few lines at the top that say who does what, as a program names its players */
  cast: "Who speaks",
  tells: "Tells the land",
  tellBoth: "Tell the land in turns",
  crowns: "Sets the crown",
  crownEach: "Crown each other",
  asksFor: (family: string) => `Asks for ${family}`,
  unnamed: "Not named yet",
  settings: "Change who tells and who crowns",
  nameAsker: "Name who asks",
  changeAsker: "Change the name",
  askerLabel: (family: string) => `Who asks for ${family}?`,
  askerHint: "A mother, a father, or whoever speaks for your family. In the books a mother asks on one side, and a father on the other.",
  /** where the whole land is told, plant by plant */
  telling: "The telling itself is on your paper, every plant in the order of the walk.",
  tellingLink: "See your paper",
  mine: "Say it my way",
  change: "Change it",
  back: "Back to the given line",
  done: "Done",
  yourWay: "Your line, said your way",
  emptied: "Leave it empty and the given line comes back.",
  addLabel: "What will you add to the land?",
  addHint: (them: string) => `A tree, a bench, a drift of flowers: something of your own that ${them} does not know of. ${them.charAt(0).toUpperCase()}${them.slice(1)} is told only that there will be something.`,
  addOpen: "Add something of my own",
  addNone: "This is the moment to add something of your own to the land, if you like.",
  addKept: "Your surprise. Only you can read this.",
  addTheirs: (them: string) => `Here ${them} adds something to the land. It is a surprise, and you will hear it on the day.`,
  addTheirsMay: (them: string) => `If ${them} wants to add something to the land, this is the moment.`,
  /** a surprise written before the crown changed hands: kept, and out of the rite for now */
  addWaits: "What you wrote to add on the day is kept. It comes back into the rite when you are the one who sets the crown.",
  more: "Here is room for anything more the two of you want to say.",
  witness: "Everyone who came is a witness.",
} as const;

/** The four parts, under the rite. */
export const MORE = {
  title: "More that you want to say",
  lead: "Four places for words of your own, if you want them: to each other, to the land, to the life here, to God as you see God. Say them on the mound, before your last words to each other.",
  write: "Write this",
  start: "A line to begin from. Change it as you like.",
  begin: "Begin with this line",
} as const;

/** The first words, on the first pages: they belong to the day two people choose each other. */
export const FIRST_WORDS = {
  title: "Your first words to each other",
  when: "In the books, two people say these words when they choose each other, long before the day everyone comes. Say them to each other now.",
  together: "In the books, two people say these words when they choose each other. You did that long ago. Say them again, the way you speak after all these years.",
  label: "What you say to your beloved",
  asSaid: "As each of you says them",
  /** on paper, and in the keepsake book: only the words they wrote themselves */
  printed: "When we chose each other",
} as const;

export interface PartCopy {
  title: string;
  /** a short label for the day reader and the print page */
  short: string;
}

export const PART_COPY: Record<VowPart, PartCopy> = {
  you: { title: "To each other", short: "To each other" },
  land: { title: "To the land", short: "To the land" },
  life: { title: "To the life we will tend here", short: "To the life we tend here" },
  god: { title: "To God, as we see God", short: "To God, as we see God" },
};

/** The kind question over each text area. `call` is how the beloved is named: "Sarah", or "your beloved". */
export function partPrompt(part: VowPart, call: string): string {
  switch (part) {
    case "you":
      return `What do you want ${call} to hear from you on the mound? Say it the way you would say it at the kitchen table.`;
    case "land":
      return "Speak to the ground itself. What do you promise it, and what do you ask of it?";
    case "life":
      return "The trees, the bees, the birds, the soil, the children who will play here. What do you say to all of them?";
    case "god":
      return "However you see God, or the great mystery, or the love that holds it all. What would you say?";
  }
}

/** A line to begin from, for each part. All of them are the app's own. */
export function starterFor(part: VowPart, plan: Pick<Plan, "couple">, seat: Seat): string {
  switch (part) {
    case "you":
      return `${who(plan, other(seat)).full}, everything I love about this land has you in it. I will walk it with you in every weather, and I will keep choosing you.`;
    case "land":
      return "Land, I am planting here with my whole heart. I will walk you in every season, learn what you need, and leave you more alive than I found you.";
    case "life":
      return "To every plant, insect, bird and creature who will live here: you are welcome. I will make room for you, and I will take no more than I need.";
    case "god":
      return "However I name you, I give thanks for this day and for this land. Be with us, and with all the life we will tend here.";
  }
}

/** The rite on paper, to read from on the mound. */
export const RITE_PRINT = {
  title: "The rite",
  hint: "The whole day to read from, in large type: the telling, then every line in its order and who says it.",
  /** beside the surprise, on the paper of the one who wrote it */
  secret: (them: string) => `This stands only on your paper. ${them.charAt(0).toUpperCase()}${them.slice(1)} does not know it.`,
  /** over the Print button, for the one who wrote it: the two papers are not alike */
  twoPapers: (them: string) => `Your surprise stands on the paper you print here. ${them.charAt(0).toUpperCase()}${them.slice(1)} can print one from ${them === "your beloved" ? "their" : `${them}'s`} own page, and that one only says that there is a surprise.`,
  /** on the other's paper, in its place */
  surprise: (them: string) => `Here ${them} adds something to the land. It is a surprise.`,
  more: "Here is room for anything more the two of you want to say.",
  moreSheet: "Here each of you says what is on the sheet called Our words.",
  asks: "Cards for the two who ask",
  asksHint: "One for each family: when to come to the mound, and their questions only.",
  asksHead: "For the two who ask · cut along the dashes",
} as const;

export const WORDS_PRINT = {
  title: "Our words",
  hint: "Each of you, part by part, in large type to read from.",
} as const;

/** The plant list page of the print pack. */
export const PLANT_LIST = {
  title: "The plant list",
  hint: "Every plant for the day: how many, its form, and who is bringing it.",
  open: "Still open",
  day: "Planted on the day",
  later: "Planted in a later season",
  none: "No plants are in the design yet.",
} as const;

/** The print stage for a land design, where nothing speaks of a wedding. */
export const LAND_PRINT = {
  title: "Print",
  lead: "Print your design to carry to the land: the map in ink, how big the land is, and every plant by its layer.",
  hand: "Paper works when there is no signal.",
  layers: "The plants, by layer",
  none: "No plants are on the design yet.",
} as const;
