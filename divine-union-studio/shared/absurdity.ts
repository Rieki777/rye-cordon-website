// The absurdity floor (Rye, 2026-11-17; docs/lanes/divine-union/kayfabe.md):
// in Divine Union the absurdity is the tell. Every price a clip says or
// captions is so high, or in so absurd a unit, that it could only be satire.
// No imports, so config.ts can check the bio tell with it.

/** DU_PRICE_FLOOR_USD's default: a price under this, in a normal unit, is too plausible. */
export const DEFAULT_PRICE_FLOOR_USD = 11111;

/** KAYFABE_BIO_TELL's default: the account's in-world absurd bio line. Rye can change it. */
export const DEFAULT_BIO_TELL = "11,111 lifetimes together. Field Adjacency from $111,111.";

export type Price = { match: string; usd: number; index: number };
export type Hit = { match: string; index: number };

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

// "$40", "$1.5 million", "40 dollars", "forty bucks", "40 USD". A bare
// number ("four hundred. Per aura.") is not a price the code can see.
// WP 1.6b review: euros and pounds too ("€40", "£1,200", "40 euros"), held to
// the same floor as dollars, one for one (the floor is about plausibility,
// not the exchange rate).
const PRICE = new RegExp(
  String.raw`[$€£]\s?(${DIGITS})(${MULT})?|(?:\b(${DIGITS})(${MULT})?|(${WORDS}))\s+(?:dollars?|bucks|usd|euros?|eur|pounds?|quid|gbp)\b`,
  "gi",
);

function multiplier(mult: string | undefined): number {
  const m = (mult ?? "").trim().toLowerCase();
  return m === "k" || m === "thousand" ? 1e3 : m === "m" || m === "million" ? 1e6 : m === "bn" || m === "billion" ? 1e9 : 1;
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

/** Every dollar amount in a text, in order. */
export function pricesIn(text: string): Price[] {
  return [...text.matchAll(PRICE)].map((m) => {
    const digits = m[1] ?? m[3];
    const usd =
      digits !== undefined ? Number(digits.replaceAll(",", "")) * multiplier(m[2] ?? m[4]) : wordsToNumber(m[5] ?? "");
    return { match: m[0], usd, index: m.index };
  });
}

const ABSURD_UNIT =
  /\b(?:per|an?|each|every)\s+(?:auras?|lifetimes?|past li(?:fe|ves)|breaths?|incarnations?|souls?|heartbeats?|chakras?)\b|\b(?:abundance|gratitude)\s+units?\b/i;
const COSMIC_TIME = /\b(?:lifetimes?|incarnations?|a?eons?|millenni(?:a|um)|centur(?:y|ies))\b/i;
const EARTHLY_TIME = /\b(?:minutes?|hours?|days?|weeks?|months?|years?)\b/i;
const PROXIMITY = /\b(?:sit(?:ting)?\s+(?:near|with|beside)\s+us|near\s+us|in\s+our\s+(?:field|presence|aura)|adjacen(?:t|cy)|proximity)\b/i;

/** How far around a price its unit or duration may sit, in characters. */
const REACH = 60;

/** True when the words after a price make it absurd: an absurd unit, or an absurd duration. */
function absurdAfter(after: string): boolean {
  return ABSURD_UNIT.test(after) || COSMIC_TIME.test(after) || (EARTHLY_TIME.test(after) && PROXIMITY.test(after));
}

/**
 * The first price that is too plausible: under the floor, with no absurd
 * unit just before it and no absurd unit or duration just after it. The
 * words between it and the next or previous price belong to it, never to
 * that other price. Null when every price clears.
 */
export function plausiblePrice(text: string, floorUsd: number): Hit | null {
  const prices = pricesIn(text);
  for (const [i, p] of prices.entries()) {
    if (p.usd >= floorUsd) continue;
    const prev = prices[i - 1];
    const next = prices[i + 1];
    const end = p.index + p.match.length;
    const before = text.slice(Math.max(prev ? prev.index + prev.match.length : 0, p.index - REACH / 2), p.index);
    const after = text.slice(end, Math.min(next ? next.index : text.length, end + REACH));
    // Before the price, only a unit counts ("Each aura is $40"); a duration there belongs to something else.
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
 */
export const EXPLICIT_TELL =
  /comed(?:ically|ic|ies|y|iennes?|ians?)|satir(?:ically|ical|ic|ists?|i[sz](?:ed|es|ing|e)|es?)|parod(?:ying|ied|ies|ists?|ic|y)|spoof|just\s*kidding|\bjk\b/i;
/** "$11,111": how the floor reads on a card. */
export const usd = (n: number): string => `$${n.toLocaleString("en-US")}`;

const norm = (s: string): string => s.replace(/\s+/g, " ").trim().toLowerCase();

/** The bio guard (CLAUDE.md non-negotiable 2): the bio carries the tell. The M3 publisher runs this. */
export function bioHasTell(bio: string, tell: string): boolean {
  return norm(tell) !== "" && norm(bio).includes(norm(tell));
}
