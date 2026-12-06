/*
 * Lane 4, R-18: the healing whole in Rye's own words, for the partners: a dense Miyawaki planting of native trees round a
 * pit of the household's own humanure and compost. Kept apart from healing.ts so that only the partners' screens' code
 * imports it (the design stage, its palette, its list and its map key) and a public page's JavaScript never holds it.
 */
import { HEALING_SOFT, type HealingWords } from "./healing";

export const HEALING_PARTNERS: HealingWords = {

  name: "A healing whole",

  hint: "A very dense planting of native trees, Miyawaki style, around a pit of your own humanure and compost, so your own microbiology, the life of your soil, is in the ground.",

  about: "A healing whole: native trees planted close together, Miyawaki style, around a pit at the middle that holds your own humanure and compost, so your own microbiology, the life of your soil, is in the ground.",

  key: "A healing whole: native trees planted close around a pit of humanure and compost",

};

/** The healing whole's words for a reader: the partners' own, or the softer telling for everyone else. */
export function healingWords(partner: boolean): HealingWords {
  return partner ? HEALING_PARTNERS : HEALING_SOFT;
}
