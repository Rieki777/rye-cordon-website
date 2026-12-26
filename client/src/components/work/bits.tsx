/*
 * Small pieces for the Work with me page: "me as" titles, character sheets,
 * price tags, the moon's phases, and the line under a button that says what
 * happens next. Rye's voice. No em-dashes.
 */

import type { CSSProperties, ReactNode } from "react";
import { asWho, characters, smallImage, type Character, type PathId } from "@/components/quest/questData";
import { OFFERS } from "@/data/facts";

const NUMERALS = ["I", "II", "III", "IV", "V", "VI"];

/** where a character stands on the trail: the order is questData's, on every page */
export const numeral = (id: PathId) => NUMERALS[characters.findIndex((c) => c.id === id)];

/** the characters with a price on them */
const PRICED: Partial<Record<PathId, { price: string; length: string }>> = { village: OFFERS.village, seeker: OFFERS.guide, couple: OFFERS.couple };

/** a character's painting at its two sizes */
export const srcSet = (c: Character) => `${smallImage(c)} 560w, ${c.image} 1100w`;

/** a character's price and length, or what kind of door it is. A narrow line breaks at the dot, never inside a number. */
export function Tag({ c }: { c: Character }) {
  const offer = PRICED[c.id];
  if (!offer) return <>{c.tags[0]}</>;
  return (
    <>
      <span className="ww-whole">{offer.price} ·</span> <span className="ww-whole">{offer.length}</span>
    </>
  );
}

/** "me as" in Rye's hand, then the character's name */
export function MeAs({ c }: { c: Character }) {
  return (
    <h2 className="ww-meas" id={`${c.id}-title`}>
      <span className="mpe-hand ww-meas-hand">{asWho(c)}</span> <span className="mpe-display ww-meas-name">{c.name}</span>
    </h2>
  );
}

/** a character sheet: the stats of the game you'd be playing with me */
export function Sheet({ stats }: { stats: Array<{ k: string; v: ReactNode }> }) {
  return (
    <dl className="ww-sheet" style={{ ["--n" as string]: stats.length } as CSSProperties}>
      {stats.map((s) => (
        <div key={s.k}>
          <dt>{s.k}</dt>
          <dd>{s.v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** a paper price tag on a string */
export function PriceTag({ price, line, className = "" }: { price: string; line: string; className?: string }) {
  return (
    <p className={`ww-tag ${className}`}>
      <span className="ww-tag-hole" aria-hidden="true" />
      <span className="ww-tag-price">{price}</span> <span className="ww-tag-line">{line}</span>
    </p>
  );
}

/** an address as you'd copy it from paper: a link prints as where it goes (data-paper, in work.css) */
export const onPaper = (href: string) => href.replace(/^https:\/\//, "");

/** what pressing the button above it leads to */
export function Next({ children }: { children: ReactNode }) {
  return <p className="ww-next">{children}</p>;
}

/** the same three steps wait behind every priced button */
export const PLAN_FIRST = "A note from you, then a free call, then a written plan before you decide.";

/** the moon at a given phase: 0 is new, 1 is full. Lit from the right. */
export function Moon({ phase }: { phase: number }) {
  const r = 22;
  const rx = Math.abs(1 - 2 * phase) * r;
  return (
    <svg className="ww-moon" width="72" height="72" viewBox="-30 -30 60 60" aria-hidden="true">
      <circle r="28" fill="none" stroke="#f3c873" strokeOpacity=".55" strokeWidth=".8" strokeDasharray="1.2 3" />
      <circle r={r} fill="#1d3322" stroke="#f8f2e3" strokeOpacity=".7" strokeWidth="1" />
      {phase >= 1 ? (
        <circle className="ww-moon-lit" r={r} fill="#f3c873" />
      ) : (
        <path className="ww-moon-lit" d={`M0 ${-r} A${r} ${r} 0 0 1 0 ${r} A${rx.toFixed(2)} ${r} 0 0 ${phase > 0.5 ? 1 : 0} 0 ${-r} Z`} fill="#f3c873" />
      )}
    </svg>
  );
}
