// The absurdity floor (Rye, 2026-11-17; docs/lanes/divine-union/kayfabe.md):
// in Divine Union the absurdity is the tell. Every price a clip says or
// captions is so high, or in so absurd a unit, that it could only be satire.
// No imports, so config.ts can check the bio tell with it.

/** DU_PRICE_FLOOR_USD's default: a price under this, in a normal unit, is too plausible. */
export const DEFAULT_PRICE_FLOOR_USD = 11111;

/** KAYFABE_BIO_TELL's default: the account's in-world absurd bio line. Rye can change it. */
export const DEFAULT_BIO_TELL = "11,111 lifetimes together. Field Adjacency from $111,111.";

export type Price = {
  match: string;
  usd: number;
  index: number;
  /** Letters standing in for digits ("$4O"): flagged whatever it adds up to. */
  disguised?: boolean;
};
export type Hit = { match: string; index: number };

// ---- Plain text: what every detector reads (red-team M6, M7) ---------------------------

/** Invisible characters a writer can hide inside a word ("co​medy"). */
const INVISIBLE = /[­͏؜ᅟᅠ឴឵᠋-᠎​-‏‪-‮⁠-⁯ㅤ︀-️﻿]/g;

/** Cyrillic and Greek letters that read as Latin ones ("cоmedy" is "comedy"). */
const LOOKALIKES: Record<string, string> = {
  // Cyrillic
  "а": "a", "в": "b", "е": "e", "ё": "e", "к": "k", "м": "m", "н": "h", "о": "o", "р": "p", "с": "c",
  "т": "t", "у": "y", "х": "x", "ѕ": "s", "і": "i", "ї": "i", "ј": "j", "ԁ": "d", "ӏ": "l", "ү": "y", "ɡ": "g",
  "А": "A", "В": "B", "Е": "E", "К": "K", "М": "M", "Н": "H", "О": "O", "Р": "P", "С": "C", "Т": "T",
  "У": "Y", "Х": "X", "Ѕ": "S", "І": "I", "Ј": "J", "Ү": "Y", "Ӏ": "I",
  // Greek
  "α": "a", "β": "b", "γ": "y", "ε": "e", "ι": "i", "κ": "k", "ν": "v", "ο": "o", "ρ": "p", "τ": "t",
  "υ": "u", "χ": "x", "ω": "w", "ί": "i", "ό": "o", "έ": "e", "ά": "a",
  "Α": "A", "Β": "B", "Ε": "E", "Ζ": "Z", "Η": "H", "Ι": "I", "Κ": "K", "Μ": "M", "Ν": "N", "Ο": "O",
  "Ρ": "P", "Τ": "T", "Υ": "Y", "Χ": "X",
};
const LOOKALIKE = new RegExp(`[${Object.keys(LOOKALIKES).join("")}]`, "g");

/**
 * Text as a detector reads it: NFKC (full-width "＄４０" is "$40"), no
 * invisible characters, Cyrillic and Greek look-alikes as Latin letters.
 * Idempotent. Case is kept (Rye's name is read by its capital).
 */
export function plainText(text: string): string {
  return text.normalize("NFKC").replace(INVISIBLE, "").replace(LOOKALIKE, (c) => LOOKALIKES[c] ?? c);
}

// ---- Prices -------------------------------------------------------------------------------

const DIGITS = String.raw`(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?`;
const MULT = String.raw`(?:\s?(?:k|m|bn)\b|\s+(?:thousand|million|billion)\b)`;

const UNITS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50,
  sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};
const SCALES: Record<string, number> = { thousand: 1e3, million: 1e6, billion: 1e9 };
const NUMBER_WORDS = [...Object.keys(UNITS), "hundred", ...Object.keys(SCALES)].sort((a, b) => b.length - a.length).join("|");
const WORDS = String.raw`\b(?:${NUMBER_WORDS})(?:[\s-]+(?:and\s+)?(?:${NUMBER_WORDS}))*`;

/** Currency signs, after NFKC (full-width ones fold into these). */
const SIGN = "[$€£¥]";
/** Currency names after an amount. "grand" is a thousand, unless it names a thing ("one grand prize"). */
const NAME = String.raw`(?:dollars?|bucks|usd|euros?|eur|pounds?|quid|gbp|yen|jpy|grand(?!\s+(?:prize|piano|canyon|opening|finale|tour|total|jury|slam|master|scheme|design|entrance|ballroom|daughters?|sons?|child(?:ren)?|parents?|father|mother|marshal)\b))\b`;
/** Currency codes before an amount ("USD 40"). */
const CODE = String.raw`\b(?:usd|eur|gbp|jpy|cad|aud)`;

// "$40", "US$40", "USD 40", "40$", "40 €", "$1.5 million", "40 dollars", "forty bucks", "40usd",
// "2 grand", "¥4000". A bare number ("four hundred. Per aura.") is not a price the code can see.
// WP 1.6b review: euros and pounds are held to the floor one for one (the floor is about
// plausibility, not the exchange rate). Red-team M6: the yen reads at a hundredth of a
// dollar, so "¥4000" is $40 and a yen price still has to be absurd.
const PRICE = new RegExp(
  [
    String.raw`(${SIGN})\s?(${DIGITS})(${MULT})?`,
    String.raw`(${CODE})\s?(${DIGITS})(${MULT})?\b`,
    String.raw`\b(${DIGITS})(${MULT})?\s?(${SIGN})(?!\s?\d)`,
    String.raw`(?:\b(${DIGITS})(${MULT})?\s*|(${WORDS})\s+)(${NAME})`,
  ].join("|"),
  "gi",
);

/** A sign then digits with letters standing in for some ("$4O", "$1l,OOO"). */
const DISGUISED = new RegExp(String.raw`${SIGN}\s?(?=[\dOoIl,.]*\d)(?=[\dOoIl,.]*[OoIl])[\dOoIl][\dOoIl,.]*(?![\p{L}\p{N}])`, "gu");

function multiplier(mult: string | undefined): number {
  const m = (mult ?? "").trim().toLowerCase();
  return m === "k" || m === "thousand" ? 1e3 : m === "m" || m === "million" ? 1e6 : m === "bn" || m === "billion" ? 1e9 : 1;
}

/** Dollars per unit of a currency: the yen at a hundredth, a "grand" at a thousand, the rest one for one. */
function rate(currency: string | undefined): number {
  const c = (currency ?? "").trim().toLowerCase();
  return c === "¥" || c === "yen" || c === "jpy" ? 0.01 : c === "grand" ? 1e3 : 1;
}

/** "eleven thousand one hundred eleven" to 11111. */
function wordsToNumber(text: string): number {
  let total = 0;
  let current = 0;
  for (const word of text.toLowerCase().split(/[\s-]+/)) {
    if (word === "and") continue;
    if (word in UNITS) current += UNITS[word] ?? 0;
    else if (word === "hundred") current = (current || 1) * 100;
    else if (word in SCALES) {
      total += (current || 1) * (SCALES[word] ?? 1);
      current = 0;
    }
  }
  return total + current;
}

const num = (digits: string): number => Number(digits.replaceAll(",", ""));

/** Every price in a text, in order. Read on plainText(text): each match and index is in that text. */
export function pricesIn(text: string): Price[] {
  const plain = plainText(text);
  const disguised: Price[] = [...plain.matchAll(DISGUISED)].map((m) => ({
    match: m[0],
    usd: num(m[0].replace(/^\D+?(?=[\dOoIl])/, "").replace(/[Oo]/g, "0").replace(/[Il]/g, "1")) * rate(m[0][0]),
    index: m.index,
    disguised: true,
  }));
  const inDisguise = (i: number) => disguised.some((d) => i >= d.index && i < d.index + d.match.length);
  const plainPrices: Price[] = [...plain.matchAll(PRICE)]
    .filter((m) => !inDisguise(m.index))
    .map((m) => {
      let usd: number;
      if (m[2] !== undefined) usd = num(m[2]) * multiplier(m[3]) * rate(m[1]);
      else if (m[5] !== undefined) usd = num(m[5]) * multiplier(m[6]) * rate(m[4]);
      else if (m[7] !== undefined) usd = num(m[7]) * multiplier(m[8]) * rate(m[9]);
      else usd = (m[10] !== undefined ? num(m[10]) * multiplier(m[11]) : wordsToNumber(m[12] ?? "")) * rate(m[13]);
      return { match: m[0], usd, index: m.index };
    });
  return [...disguised, ...plainPrices].sort((a, b) => a.index - b.index);
}

const ABSURD_UNIT =
  /\b(?:per|an?|each|every)\s+(?:auras?|lifetimes?|past li(?:fe|ves)|breaths?|incarnations?|souls?|heartbeats?|chakras?)\b|\b(?:abundance|gratitude)\s+units?\b/i;
const COSMIC_TIME = /\b(?:lifetimes?|incarnations?|a?eons?|millenni(?:a|um)|centur(?:y|ies))\b/i;
const EARTHLY_TIME = /\b(?:minutes?|hours?|days?|weeks?|months?|years?)\b/i;
const PROXIMITY = /\b(?:sit(?:ting)?\s+(?:near|with|beside)\s+us|near\s+us|in\s+our\s+(?:field|presence|aura)|adjacen(?:t|cy)|proximity)\b/i;

/** How far around a price its unit or duration may sit, in characters. */
const REACH = 60;

/** A sentence's end: stops followed by a space or the end, or a line break. */
const SENTENCE_END = /[.!?…]+(?=\s|$)|\n/g;

/** True when the words after a price make it absurd: an absurd unit, or an absurd duration. */
function absurdAfter(after: string): boolean {
  return ABSURD_UNIT.test(after) || COSMIC_TIME.test(after) || (EARTHLY_TIME.test(after) && PROXIMITY.test(after));
}

const hasWord = (s: string): boolean => /[\p{L}\p{N}]/u.test(s);

/**
 * The words after a price that may hold its unit: up to the next price, and
 * up to its sentence's end. A price that ends its own sentence ("$400. Per
 * aura.", "$40. Four hours, you sit near us.") takes the next sentence too.
 */
function windowAfter(text: string, end: number, next: Price | undefined): string {
  const after = text.slice(end, Math.min(next ? next.index : text.length, end + REACH));
  const stops = [...after.matchAll(SENTENCE_END)];
  const first = stops[0];
  if (!first) return after;
  if (hasWord(after.slice(0, first.index))) return after.slice(0, first.index);
  const second = stops[1];
  return second ? after.slice(0, second.index) : after;
}

/** Where the sentence holding index starts. */
function sentenceStart(text: string, index: number): number {
  let start = 0;
  for (const m of text.slice(0, index).matchAll(SENTENCE_END)) start = m.index + m[0].length;
  return start;
}

/**
 * The first price that is too plausible: under the floor, with no absurd
 * unit just before it and no absurd unit or duration just after it; or a
 * disguised one. The words between two prices belong to the first (red-team
 * M6: "$400 per aura or $40 an hour" flags the $40), and a unit window never
 * runs past its own sentence ("$40 an hour. Results last lifetimes." flags).
 * Read on plainText(text). Null when every price clears.
 */
export function plausiblePrice(text: string, floorUsd: number): Hit | null {
  const plain = plainText(text);
  const prices = pricesIn(plain);
  for (const [i, p] of prices.entries()) {
    if (p.disguised) return { match: p.match, index: p.index };
    if (p.usd >= floorUsd) continue;
    const prev = prices[i - 1];
    const from = sentenceStart(plain, p.index);
    // Before the price, only a unit counts ("Each aura is $40"), and only with no earlier price in its sentence.
    const before = prev && prev.index >= from ? "" : plain.slice(Math.max(from, p.index - REACH / 2), p.index);
    const after = windowAfter(plain, p.index + p.match.length, prices[i + 1]);
    if (!ABSURD_UNIT.test(before) && !absurdAfter(after)) return { match: p.match, index: p.index };
  }
  return null;
}

/**
 * Words that name the joke (WP K: the absurdity is the tell). Nothing a
 * Divine Union viewer reads may carry them: Check (C14), the brand kit's own
 * lines and the package lint (shared/kayfabe.ts) all refuse them.
 *
 * Stems, with no word boundary, so a compound hashtag is caught
 * (#darkcomedytok, #parodyvideo; WP 1.6b review). Decided: "comed" alone is
 * not a tell ("comedown" passes); only comed + y, ies, ic, ian(s), ically,
 * ienne(s) is. "jk" counts only as a word ("jerky" passes).
 *
 * Red-team M7 (2026-11-19): mockumentary, kayfabe, joke(s) ("joker"
 * passes), standup (run together; "stand up" passes), and the Spanish,
 * Italian and French forms (comedia, comédie, parodia, sátira). Read through
 * tellsIn(), never on raw text: it undoes the disguises first.
 */
export const EXPLICIT_TELL =
  /comed(?:ically|ic|ies|y|iennes?|ians?|ia|ie)|satir(?:ically|ical|ic|ists?|i[sz](?:ed|es|ing|e)|es?|a)|parod(?:ying|ied|ies|ists?|ic|y|ia)|spoof|just\s*kidding|\bjk\b|mockumentar(?:y|ies)|kayfabe|\bjokes?(?!r)|stand-?up(?![\p{L}])/iu;

/**
 * Words that read as the joke (red-team M7). Rye ruled on 2026-11-21 that all
 * four give it away, so KAYFABE_EXTRA_TELLS defaults to them; setting it to
 * another list replaces them.
 */
export const EXTRA_TELL_CANDIDATES = ["funny", "skit", "sketch", "humor"] as const;

let extraTells: readonly string[] = [];
let extraPattern: RegExp | null = null;

/** The words KAYFABE_EXTRA_TELLS adds (config.ts sets them at boot): whole words, any case, "#" optional. */
export function setExtraTells(words: readonly string[]): void {
  extraTells = [...new Set(words.map((w) => w.trim().replace(/^#+/, "").toLowerCase()).filter((w) => w !== ""))];
  const escaped = extraTells.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  extraPattern = escaped.length ? new RegExp(`(?<![\\p{L}\\p{N}])(?:${escaped.join("|")})(?![\\p{L}\\p{N}])`, "giu") : null;
}

/** The extra tells in force. */
export const currentExtraTells = (): readonly string[] => extraTells;

/** Leetspeak, read back as letters, inside a word that has letters ("sat1re", "c0m3dy"). */
const LEET: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "8": "b", "@": "a", $: "s" };
/** Single letters with up to three separators between them, three or more ("c o m e d y", "s.a.t.i.r.e"). */
const SPACED = /(?<![\p{L}\p{N}])\p{L}(?:[\s.\-_*·|/]{1,3}\p{L}(?![\p{L}\p{N}])){2,}/gu;

/**
 * Text as the name check reads it (shared/kayfabe.ts identityIn): plainText,
 * accents off, spaced-out letters run together ("R y e" is "Rye"). Case kept.
 */
export function letterView(text: string): string {
  return plainText(text)
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .normalize("NFC")
    .replace(SPACED, (m) => m.replace(/[^\p{L}]/gu, ""));
}

/**
 * Text as the tell check reads it: plainText (NFKC, no invisible characters,
 * look-alikes as Latin), lowercase, accents off, leetspeak digits as letters
 * inside words, and spaced-out letters run together.
 */
export function tellView(text: string): string {
  return plainText(text)
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[\p{L}\p{N}@$]+/gu, (w) => (/\p{L}.*\p{L}/u.test(w) && /[0134578@$]/.test(w) ? w.replace(/[0134578@$]/g, (c) => LEET[c] ?? c) : w))
    .replace(SPACED, (m) => m.replace(/[^\p{L}]/gu, ""));
}

/** Every word in a text that names the joke, as the check reads it (lowercase), each once. Empty: none. */
export function tellsIn(text: string): string[] {
  const view = tellView(text);
  const found = [...view.matchAll(new RegExp(EXPLICIT_TELL.source, "giu"))].map((m) => m[0]);
  if (extraPattern) found.push(...[...view.matchAll(extraPattern)].map((m) => m[0]));
  return [...new Set(found.map((t) => t.replace(/\s+/g, " ")))];
}
/** "$11,111": how the floor reads on a card. */
export const usd = (n: number): string => `$${n.toLocaleString("en-US")}`;

const norm = (s: string): string => s.replace(/\s+/g, " ").trim().toLowerCase();

/** The bio guard (CLAUDE.md non-negotiable 2): the bio carries the tell. The M3 publisher runs this. */
export function bioHasTell(bio: string, tell: string): boolean {
  return norm(tell) !== "" && norm(bio).includes(norm(tell));
}
