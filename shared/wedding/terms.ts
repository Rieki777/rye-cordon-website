/*
 * The God and Goddess wording helper. Each partner chose the word they are
 * called by on the first screen; every later screen, the speech, the
 * invitations and the print pack ask this file how to name them.
 * No em-dashes.
 */

import type { Plan, Seat, Word } from "./types";

type Couple = Pick<Plan, "couple">;

export const other = (seat: Seat): Seat => (seat === "a" ? "b" : "a");

export interface Who {
  word: Word;
  name?: string;
  /** how to refer to them in a sentence: "Sarah", or "the Goddess" when no name was given */
  call: string;
  /** how they are named where there is room for one name: "Sarah", or "Goddess" when no name was given */
  full: string;
}

export function who(plan: Couple, seat: Seat): Who {
  const s = plan.couple.seats[seat];
  const name = s.name?.trim() || undefined;
  return { word: s.word, name, call: name ?? `the ${s.word}`, full: name ?? s.word };
}

/**
 * One person designing a land on their own: nobody has joined them yet. Every
 * screen asks this before it says "the two of you", "us" or "our". A wedding
 * is always two people, even before the second one opens the link.
 */
export const designingAlone = (plan: Pick<Plan, "couple" | "kind">): boolean => plan.kind === "land" && !plan.couple.seats.b.joined;

/** "Sarah and John", "Sarah and a God", or "A Goddess and a God" */
export function coupleTitle(plan: Couple): string {
  const a = who(plan, "a");
  const b = who(plan, "b");
  if (a.name && b.name) return `${a.name} and ${b.name}`;
  if (a.name) return `${a.name} and a ${b.word}`;
  if (b.name) return `A ${a.word} and ${b.name}`;
  return `A ${a.word} and a ${b.word}`;
}

/**
 * For print and headings: "Sarah and John, Space of Love design". God and
 * Goddess stand where we would otherwise say he or she. Once a name is given,
 * the name is what we use.
 */
export function coupleFull(plan: Couple): string {
  return `${coupleTitle(plan)}, Space of Love design`;
}

/** The name of a design: a land design's own name, or the couple's heading. */
export function designTitle(plan: Pick<Plan, "couple" | "kind" | "name">): string {
  if (plan.kind === "land") return plan.name?.trim() || "A land design";
  return coupleFull(plan);
}

/** How `seat` is spoken of by their beloved: "my beloved Goddess" */
export const beloved = (plan: Couple, seat: Seat) => `my beloved ${who(plan, seat).word}`;

/**
 * The opening words from the books, with God and Goddess placed to match the
 * couple. Seat a speaks first and seat b answers.
 */
export function booksWords(plan: Couple, seat: Seat): string {
  const to = who(plan, other(seat)).word;
  return seat === "a"
    ? `With you, my beautiful ${to}, I could create a Space of Love to last forever.`
    : `My ${to}, I am ready to help you in your grand co-creation.`;
}

/** What this partner says: their own words if they wrote some, else the words from the books. */
export function openingWords(plan: Couple, seat: Seat): string {
  return plan.couple.seats[seat].ownWords?.trim() || booksWords(plan, seat);
}

/** Spoken on the mound after the last plant is named, by `seat` about the other. */
export function togetherWords(plan: Couple, seat: Seat): string {
  const o = who(plan, other(seat));
  const named = o.name ? `${beloved(plan, other(seat))}, ${o.name}` : beloved(plan, other(seat));
  return `I did not create this Space of Love alone. Here is ${named}, who created it with me.`;
}

/** "Sarah crowns John." or "Sarah and John crown each other." */
export function crownLine(plan: Pick<Plan, "couple" | "settings">): string {
  const c = plan.settings.crowning;
  const a = who(plan, "a").call;
  const b = who(plan, "b").call;
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  if (c === "each") return `${cap(a)} and ${b} crown each other.`;
  return c === "a" ? `${cap(a)} crowns ${b}.` : `${cap(b)} crowns ${a}.`;
}

/** A first name for the map: "Rosa" from "Rosa Lindqvist". Households keep their whole name. */
export function firstName(name: string): string {
  const n = name.trim();
  if (/^the\s/i.test(n) || /\bfamily\b/i.test(n)) return n;
  return n.split(/\s+/)[0] ?? n;
}
