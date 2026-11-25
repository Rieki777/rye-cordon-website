// The words a Blender scene may draw (docs/plans/wp-blender.md, step 3).
// Every string literal in a body is a word the kit might draw (the kit draws
// nothing else), so every one goes through the lane's lint here, before the
// scene runs. Divine Union's is the package lint already in the Studio
// (lintPackageFields: no word that names the joke, no "#satire", nothing of
// Rye, nothing that sells or links) with its flags made refusals, since an
// insert has no review card to carry a flag: a price under the floor, a
// health claim, a money instruction. Every lane: no real brand.
import type { Config } from "../../shared/config.ts";
import { lintPackageFields } from "../../shared/kayfabe.ts";
import { laneOf, type LaneId } from "../../shared/lanes.ts";

/**
 * Real brands and people a product shot or a label is most likely to reach
 * for. A backstop only: the prompt says it first, and Rye sees the preview
 * before anything renders. Ordinary words that are also brands (apple,
 * target, monster) are left out so a golden apple can still be drawn.
 */
export const REAL_NAMES =
  /\b(?:chobani|yoplait|danone|dannon|activia|oikos|fage|siggi'?s|nestl[eé]|coca[- ]?cola|pepsi|starbucks|iphone|macbook|nike|adidas|gucci|chanel|louis vuitton|prada|herm[eè]s|dior|rolex|cartier|tiffany|google|facebook|instagram|tiktok|youtube|netflix|disney|tesla|goop|lululemon|whole foods|trader joe'?s|costco|walmart|kraft|heinz|kellogg'?s|nutella|oreo|red bull|lacroix|evian|fiji water|voss|smartwater|glossier|sephora|dyson|peloton|oprah|gwyneth|paltrow|kardashian|elon musk|taylor swift|beyonc[eé]|tony robbins|deepak chopra|eckhart tolle|dalai lama)\b/i;

/** Why the drawn words can't be drawn, one reason each; empty when they all pass. */
export function textProblems(strings: readonly string[], lane: LaneId, config: Pick<Config, "kayfabe">): string[] {
  const problems: string[] = [];
  const kayfabe = laneOf(lane).kayfabe;
  for (const s of strings) {
    if (!/[\p{L}\p{N}]/u.test(s)) continue;
    const brand = REAL_NAMES.exec(s);
    if (brand) problems.push(`"${s}" names a real brand or person ("${brand[0]}"); every product and name here is made up`);
    if (!kayfabe) continue;
    const lint = lintPackageFields({ on_screen_text: s }, { priceFloorUsd: config.kayfabe.priceFloorUsd, allowedLinks: [] });
    for (const r of [...lint.refused, ...lint.flags]) problems.push(`"${s}": ${r.replace(/^the on screen text /, "")}`);
  }
  return [...new Set(problems)];
}
