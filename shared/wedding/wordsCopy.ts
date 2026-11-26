/*
 * The words of the "Our words" stage, its print page, the plant list page and
 * the land design print. The voice is Rye's, in the first person. The books
 * have no vows: the planting is the vow. The four parts are our own weaving
 * around the books' words, for a couple who want to say more. The starting
 * lines below are ours, never the books', and the screen says so. Every part
 * is optional.
 * No em-dashes.
 */

import { togetherWords } from "./terms";
import type { Plan, Seat, VowPart } from "./types";

export const WORDS_NOTE = {
  from: "A note from Rye",
  books: "In the books there are no vows. The planting is the vow, and the trees are the witness.",
  ours: "These four parts are my own weaving around the books' words, for a couple who want to say more. Nothing here is required.",
  optional: "Every part is optional. Write one, write all four, or leave them all empty and let the planting speak.",
  private: "Only the two of you can read these before the day. Guests never see them.",
  together:
    "You chose each other long ago, so there is nothing to prove to one another. Let your words to each other be about what you are marrying now: this land, and the life you will tend on it.",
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

/** The kind question over each text area. `call` is how the beloved is named: "Sarah", or "the Goddess". */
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

/** Starting lines that are ours. The line for `you` is the books' own, so it comes from terms.ts. */
export const OUR_STARTERS: Record<Exclude<VowPart, "you">, string> = {
  land: "Land, I am planting here with my whole heart. I will walk you in every season, learn what you need, and leave you more alive than I found you.",
  life: "To every plant, insect, bird and creature who will live here: you are welcome. I will make room for you, and I will take no more than I need.",
  god: "However I name you, I give thanks for this day and for this land. Be with us, and with all the life we will tend here.",
};

/** The starting line for a part. For `you` it is the books' line, spoken after the last plant is named. */
export function starterFor(part: VowPart, plan: Pick<Plan, "couple">, seat: Seat): string {
  return part === "you" ? togetherWords(plan, seat) : OUR_STARTERS[part];
}

/** Whose words a starting line are: the books' own, or ours. */
export const starterSource = (part: VowPart): "books" | "ours" => (part === "you" ? "books" : "ours");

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
