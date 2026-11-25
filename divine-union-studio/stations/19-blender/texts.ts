// The words a Blender scene may draw (docs/plans/wp-blender.md, step 3).
// The kit draws only the spec's text, product labels and counters, so those
// values are read here straight from the JSON, before anything is paid for.
// Divine Union's check is the package lint already in the Studio
// (lintPackageFields: no word that names the joke, no "#satire", nothing of
// Rye, nothing that sells or links) with its flags made refusals, since an
// insert has no review card to carry a flag: a price under the floor, a
// health claim, a money instruction. A kayfabe lane's words are also linted
// joined together, so a tell split across two labels is still a tell. Every
// lane: no real brand, no string of only symbols, and no counter beside a
// currency sign (a counting number next to "$" is a price).
import type { Config } from "../../shared/config.ts";
import { lintPackageFields } from "../../shared/kayfabe.ts";
import { laneOf, type LaneId } from "../../shared/lanes.ts";
import { drawnInReadingOrder, drawnText, type SceneSpec } from "./spec.ts";

/**
 * Real brands and people a product shot or a label is most likely to reach
 * for. A backstop only: the prompt says it first, and Rye sees the preview
 * before anything renders. Ordinary words that are also brands (apple,
 * target, monster) are left out so a golden apple can still be drawn.
 */
export const REAL_NAMES =
  /\b(?:chobani|yoplait|danone|dannon|activia|oikos|fage|siggi'?s|nestl[eé]|coca[- ]?cola|pepsi|starbucks|iphone|macbook|nike|adidas|gucci|chanel|louis vuitton|prada|herm[eè]s|dior|rolex|cartier|tiffany|google|facebook|instagram|tiktok|youtube|netflix|disney|tesla|goop|lululemon|whole foods|trader joe'?s|costco|walmart|kraft|heinz|kellogg'?s|nutella|oreo|red bull|lacroix|evian|fiji water|voss|smartwater|glossier|sephora|dyson|peloton|oprah|gwyneth|paltrow|kardashian|elon musk|taylor swift|beyonc[eé]|tony robbins|deepak chopra|eckhart tolle|dalai lama)\b/i;

/** Currency words, singular and plural, and codes. */
const MONEY_WORDS =
  String.raw`usd|eur|gbp|inr|jpy|cny|rmb|aud|cad|chf|mxn|btc|dollars?|bucks?|quid|euros?|pounds?|pence|penny|pennies|cents?|rupees?|yen|yuan|renminbi|pesos?|francs?|krona|kronor|krone|lira|lire|rubles?|roubles?|reais|rand|bitcoins?|satoshis?`;
/** A currency sign or a currency word. */
export const CURRENCY = new RegExp(String.raw`\p{Sc}|\b(?:${MONEY_WORDS})\b`, "iu");
const MONEY_WORD_ALL = new RegExp(String.raw`\b(?:${MONEY_WORDS})\b`, "giu");
/** Text with every currency word written as "$", so a price in any unit reads as a price ("4.99 BUCK" is "4.99 $"). */
export const moneyView = (s: string): string => s.replace(MONEY_WORD_ALL, "$");

/** At most this many drawn strings (texts, labels and counters) in a kayfabe lane's scene, so every reading of them is checked. */
export const KAYFABE_MAX_WORDS = 3;

/** Every order of the strings (at most KAYFABE_MAX_WORDS, so at most 6). */
function orders(items: readonly string[]): string[][] {
  if (items.length <= 1) return [[...items]];
  return items.flatMap((first, i) => orders([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [first, ...rest]));
}

/** Why one string can't be drawn in this lane, one reason each. */
function wordProblems(s: string, lane: LaneId, config: Pick<Config, "kayfabe">, where = `"${s}"`): string[] {
  const out: string[] = [];
  const brand = REAL_NAMES.exec(s);
  if (brand) out.push(`${where} names a real brand or person ("${brand[0]}"); every product and name here is made up`);
  if (!laneOf(lane).kayfabe) return out;
  // As written, and with every currency word as "$", so "4.99 BUCK" is a price like "$4.99".
  for (const view of new Set([s, moneyView(s)])) {
    const lint = lintPackageFields({ on_screen_text: view }, { priceFloorUsd: config.kayfabe.priceFloorUsd, allowedLinks: [] });
    for (const r of [...lint.refused, ...lint.flags]) out.push(`${where}: ${r.replace(/^the on screen text /, "")}`);
  }
  return [...new Set(out)];
}

/** Why these words can't be drawn, one reason each; empty when they all pass. */
export function textProblems(strings: readonly string[], lane: LaneId, config: Pick<Config, "kayfabe">): string[] {
  const problems: string[] = [];
  for (const s of strings) {
    if (!/[\p{L}\p{N}]/u.test(s)) {
      problems.push(`"${s}" is only symbols; draw words or nothing`);
      continue;
    }
    problems.push(...wordProblems(s, lane, config));
  }
  return [...new Set(problems)];
}

/**
 * Every reason a spec's words can't be drawn: each word, then (kayfabe) the
 * words read together, then the counter rule. A viewer can read the words in
 * any order, so a kayfabe lane's scene draws at most KAYFABE_MAX_WORDS of them
 * and every order is linted, with and without spaces, plus the order they sit
 * in on screen. A price in any currency word counts ("4.99 BUCK").
 */
export function specTextProblems(spec: SceneSpec, lane: LaneId, config: Pick<Config, "kayfabe">): string[] {
  const { texts, counters } = drawnText(spec);
  const all = [...texts, ...counters];
  const problems = textProblems(all, lane, config);
  if (laneOf(lane).kayfabe) {
    if (all.length > KAYFABE_MAX_WORDS) {
      problems.push(`it draws ${all.length} words or numbers; a ${laneOf(lane).label} scene draws at most ${KAYFABE_MAX_WORDS}`);
    } else if (problems.length === 0) {
      const readings = new Set<string>();
      for (const order of [drawnInReadingOrder(spec), ...orders(all)]) for (const sep of [" ", ""]) readings.add(order.join(sep));
      for (const joined of readings) problems.push(...wordProblems(joined, lane, config, "the words read together"));
    }
  }
  const money = texts.find((t) => CURRENCY.test(t));
  if (counters.length && money) problems.push(`a counter can't share the scene with "${money}": a counting number beside a currency reads as a price`);
  return [...new Set(problems)];
}
