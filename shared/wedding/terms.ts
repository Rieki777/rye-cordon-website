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
  /** how to refer to them in a sentence: "Sarah", or "the Goddess" when no name was given ("the first Goddess" when that word would mean both of them) */
  call: string;
  /** how they are named where there is room for one name: "Sarah", or "Goddess" when no name was given */
  full: string;
}

export function who(plan: Couple, seat: Seat): Who {
  const s = plan.couple.seats[seat];
  const name = s.name?.trim() || undefined;
  const o = plan.couple.seats[other(seat)];
  // two people with the same word and no name yet: "the Goddess takes the Goddess by the hand" would tell nobody who does what
  const which = !name && o?.word === s.word && !o.name?.trim() ? (seat === "a" ? "first " : "second ") : "";
  return { word: s.word, name, call: name ?? `the ${which}${s.word}`, full: name ?? s.word };
}

/** How one of the two is told of the other: "John", or "your beloved" while no name is given. */
export const toldOf = (plan: Couple, seat: Seat): string => who(plan, seat).name ?? "your beloved";

/**
 * One person designing a land on their own: nobody has joined them yet. Every
 * screen asks this before it says "the two of you", "us" or "our". A wedding
 * is always two people, even before the second one opens the link.
 */
export const designingAlone = (plan: Pick<Plan, "couple" | "kind">): boolean => plan.kind === "land" && !plan.couple.seats.b.joined;

/**
 * "Sarah and John", or "A Goddess and a God" before any name is given. While
 * only one name is given, that one name stands alone ("Sarah"), never "Sarah
 * and a God": the second is named once they give a name.
 */
export function coupleTitle(plan: Couple): string {
  const a = who(plan, "a");
  const b = who(plan, "b");
  if (a.name && b.name) return `${a.name} and ${b.name}`;
  if (a.name) return a.name;
  if (b.name) return b.name;
  return `A ${a.word} and a ${b.word}`;
}

/**
 * The kind of words a design's things are named in. A land design, and a
 * couple already together who marry a land (`couple.together`), have no
 * wedding: their mound is "The mound", never "The wedding mound".
 */
export const namingKind = (plan: { kind?: Plan["kind"]; couple?: { together?: boolean } }): "wedding" | "land" => (plan.kind === "land" || plan.couple?.together ? "land" : "wedding");

/** A design with no wedding in it: a land design, or a couple already together marrying a land. */
export const noWedding = (plan: { kind?: Plan["kind"]; couple?: { together?: boolean } }): boolean => namingKind(plan) === "land";

/** How a wedding's own sentences are said for a couple already together: the day, the mound, their Space of Love. */
const UNWED: [RegExp, string][] = [
  [/\bThe wedding day\b/g, "The day"],
  [/\bthe wedding day\b/g, "the day"],
  [/\bwedding mound\b/g, "mound"],
  [/\bAfter the wedding\b/g, "After the day"],
  [/\bbefore the wedding\b/g, "before the day"],
  [/\bEvery wedding\b/g, "Every Space of Love"],
  [/\bThis wedding\b/g, "This Space of Love"],
  [/\bthis wedding\b/g, "this Space of Love"],
  [/\bYour wedding\b/g, "Your Space of Love"],
  [/\byour wedding\b/g, "your Space of Love"],
  [/\bthe whole wedding\b/g, "the whole Space of Love"],
  [/\bour wedding\b/g, "our Space of Love"],
  [/\bA wedding\b/g, "A Space of Love"],
  [/\btheir own wedding\b/g, "their own Space of Love"],
  [/\bthe wedding\b/g, "the day"],
];

/**
 * A wedding's sentence as a couple already together hears it. They chose each
 * other long ago and marry a land, so nothing they read says wedding. Every
 * other design gets the sentence as it is.
 */
export function unwed(plan: { kind?: Plan["kind"]; couple?: { together?: boolean } }, text: string): string {
  if (plan.kind === "land" || !plan.couple?.together) return text;
  return UNWED.reduce((t, [re, to]) => t.replace(re, to), text);
}

/* ---- lane TRUST: the names a design laid out before the "together" fix still holds ---- */

/** The names a thing was given by the books' layout, as a couple already together says them. Whole names first, then the sentences. */
const UNWED_THING: [RegExp, string][] = [
  [/\bthe wedding feast\b/g, "the feast"],
  [/\bThe wedding feast\b/g, "The feast"],
  [/\bwedding feast\b/g, "feast"],
  [/\bthe wedding mound\b/g, "the mound"],
  [/\bThe wedding mound\b/g, "The mound"],
];
const UNWED_ROUND: [RegExp, string][] = [
  [/^\s*First anniversary\s*$/i, "A year on"],
  [/\bfirst anniversary\b/g, "a year on"],
  [/\bFirst anniversary\b/g, "A year on"],
];

/**
 * A thing's label, later round and gift note as a couple already together
 * reads them, on screen and on paper. A design laid out before this was fixed
 * keeps "the wedding mound", "the wedding feast" and "First anniversary" in
 * its stored data; nothing stored is rewritten, the words are mended where
 * they are read (shared/wedding/view.ts). Every other design is returned as it is.
 */
export function unwedItem<T extends { label: string; round?: string; gift?: { note?: string } }>(plan: { kind?: Plan["kind"]; couple?: { together?: boolean } }, item: T): T {
  if (plan.kind === "land" || !plan.couple?.together) return item;
  const thing = (t: string) => unwed(plan, UNWED_THING.reduce((s, [re, to]) => s.replace(re, to), t));
  const out = { ...item, label: thing(item.label) };
  if (item.round !== undefined) out.round = UNWED_ROUND.reduce((s, [re, to]) => s.replace(re, to), thing(item.round));
  if (item.gift?.note !== undefined) out.gift = { ...item.gift, note: thing(item.gift.note) };
  return out;
}

/**
 * Who signed a note, as the reader sees it. A wedding signs with the partner's
 * name or their word ("the Goddess"). A land design never shows a seat word:
 * a partner's note is signed with their name when there is one, "me" for the
 * one reading their own note, and nothing at all otherwise (""). A household's
 * or a guest's note keeps the name they wrote.
 */
export function noteBy(plan: Pick<Plan, "couple" | "kind">, note: { by: "partner" | "guest"; seat?: Seat; name: string }, reader?: Seat): string {
  if (note.by !== "partner" || plan.kind !== "land") return note.name;
  const seat = note.seat;
  const name = seat ? plan.couple.seats[seat].name?.trim() : undefined;
  if (name) return name;
  return seat && reader && seat === reader ? "me" : "";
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
 * The first words from the books, with God and Goddess placed to match the
 * couple: what two people say when they choose each other, long before the
 * day. Seat a speaks first and seat b answers.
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

/** Said on the mound once the land is told, by the one who told it, about the one who inspired it. */
export function togetherWords(plan: Couple, seat: Seat): string {
  const o = who(plan, other(seat));
  const named = o.name ? `${beloved(plan, other(seat))}, ${o.name}` : beloved(plan, other(seat));
  // a couple already together has years behind them, and the line says so
  return `I did not create this Space of Love alone. Here beside me${plan.couple.together ? ", as in all our years," : ""} is the one who inspired it: ${named}.`;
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
