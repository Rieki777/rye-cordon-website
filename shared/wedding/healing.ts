/*
 * Lane 4: the words a healing whole is told in, for a reader. Rye's own words
 * (a dense Miyawaki planting of native trees round a pit of the household's own
 * humanure and compost) are for the partners. Anyone else (a guest, a household,
 * an elder, a printed page, a public copy) reads a softer telling that names
 * what they can see, by his ruling R-18: "Soften it for guests". Its name stays
 * "A healing whole" for everyone. The partners' own words are in healingPartners.ts, which only the partners'
 * screens' code imports, so a public page's JavaScript never holds them; everything here is for anyone.
 */

export interface HealingWords {
  /** the name, the same for every reader */
  name: string;
  /** the palette's line under the name */
  hint: string;
  /** the line at the top of its details */
  about: string;
  /** the map key's line */
  key: string;
}

/** the softer telling, for everyone who is not a partner (R-18, R-20: kept exactly) */
export const HEALING_SOFT: HealingWords = {
  name: "A healing whole",
  hint: "A very dense planting of native trees, Miyawaki style, around a compost pit at its heart, so the life of the soil is in the ground.",
  about: "A healing whole: native trees planted close together, Miyawaki style, around a compost pit at its heart.",
  key: "A healing whole: native trees planted close around a compost pit",
};


/**
 * R-21: a healing whole is never a gift. Rye: "no a guest wouldn't bring a healing whole, that's something that would be
 * made on the wedding day." Where a gift would be offered, this is said instead: whole, and short for a list. A couple
 * already together, and an open design with a planting day, hear it of their planting day, never of a wedding.
 */
export function healingMadeOnTheDay(kind: "wedding" | "together" | "land"): { line: string; short: string } {
  if (kind === "wedding") return { line: "A healing whole is not something a guest brings. It is made together on the wedding day.", short: "Made together on the wedding day" };
  if (kind === "together") return { line: "A healing whole is not something a guest brings. It is made together on the planting day.", short: "Made together on the planting day" };
  return { line: "A healing whole is not something a household brings. It is made together on the planting day.", short: "Made together on the planting day" };
}
