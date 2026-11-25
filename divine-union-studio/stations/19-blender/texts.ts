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
import { drawnText, type SceneSpec } from "./spec.ts";

/**
 * Real brands and people a product shot or a label is most likely to reach
 * for. A backstop only: the prompt says it first, and Rye sees the preview
 * before anything renders. Ordinary words that are also brands (apple,
 * target, monster) are left out so a golden apple can still be drawn.
 */
export const REAL_NAMES =
  /\b(?:chobani|yoplait|danone|dannon|activia|oikos|fage|siggi'?s|nestl[eé]|coca[- ]?cola|pepsi|starbucks|iphone|macbook|nike|adidas|gucci|chanel|louis vuitton|prada|herm[eè]s|dior|rolex|cartier|tiffany|google|facebook|instagram|tiktok|youtube|netflix|disney|tesla|goop|lululemon|whole foods|trader joe'?s|costco|walmart|kraft|heinz|kellogg'?s|nutella|oreo|red bull|lacroix|evian|fiji water|voss|smartwater|glossier|sephora|dyson|peloton|oprah|gwyneth|paltrow|kardashian|elon musk|taylor swift|beyonc[eé]|tony robbins|deepak chopra|eckhart tolle|dalai lama)\b/i;

/** A currency sign or a currency word. */
export const CURRENCY = /\p{Sc}|\b(?:usd|dollars?|bucks|eur|euros?|gbp|pounds? sterling|yen|cents?)\b/iu;

/** Why one string can't be drawn in this lane, one reason each. */
function wordProblems(s: string, lane: LaneId, config: Pick<Config, "kayfabe">, where = `"${s}"`): string[] {
  const out: string[] = [];
  const brand = REAL_NAMES.exec(s);
  if (brand) out.push(`${where} names a real brand or person ("${brand[0]}"); every product and name here is made up`);
  if (!laneOf(lane).kayfabe) return out;
  const lint = lintPackageFields({ on_screen_text: s }, { priceFloorUsd: config.kayfabe.priceFloorUsd, allowedLinks: [] });
  for (const r of [...lint.refused, ...lint.flags]) out.push(`${where}: ${r.replace(/^the on screen text /, "")}`);
  return out;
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

/** Every reason a spec's words can't be drawn: each word, then (kayfabe) all of them joined, then the counter rule. */
export function specTextProblems(spec: SceneSpec, lane: LaneId, config: Pick<Config, "kayfabe">): string[] {
  const { texts, counters } = drawnText(spec);
  const problems = textProblems([...texts, ...counters], lane, config);
  const all = [...texts, ...counters];
  if (laneOf(lane).kayfabe && all.length > 1 && problems.length === 0) {
    for (const joined of [all.join(" "), all.join("")]) problems.push(...wordProblems(joined, lane, config, "the words read together"));
  }
  const money = texts.find((t) => CURRENCY.test(t));
  if (counters.length && money) problems.push(`a counter can't share the scene with "${money}": a counting number beside a currency reads as a price`);
  return [...new Set(problems)];
}
