/* The words on the present: who it's for, and what it is. A full card before the games, a slim tag once the wheel is up. */

import type { ReactNode } from "react";
import { Bow } from "./art";
import type { GiftConfig } from "./giftLink";
import Wheel from "./Wheel";

/** the title, with its last word (or the name it's for) in the accent */
export function GiftTitle({ gift }: { gift: GiftConfig }) {
  if (gift.name)
    return (
      <>
        {gift.title}, <span className="gf-accent">{gift.name}</span>
      </>
    );
  const [, start, last] = gift.title.match(/^(.*?)(\S+)\s*$/) ?? [undefined, "", gift.title];
  return (
    <>
      {start}
      <span className="gf-accent">{last}</span>
    </>
  );
}

const PLAIN = ["a", "b", "c", "d", "e", "f", "g", "h"];

/** the present, still wrapped: the wheel rises behind the card like a sun, with none of its prizes showing */
export function Present({ eyebrow = "A gift for you", title, long = false, foot, children }: { eyebrow?: string; title: ReactNode; long?: boolean; foot?: ReactNode; children: ReactNode }) {
  return (
    <header className="gf-present">
      <div className="gf-dawn" aria-hidden="true">
        <Wheel options={PLAIN} rotation={-22.5} blank />
      </div>
      <div className="ex-card gf-present-card">
        <span className="gf-ribbon" aria-hidden="true" />
        <Bow />
        <p className="jr-eyebrow gf-eyebrow">{eyebrow}</p>
        <h1 className={`gf-elven gf-h1${long ? " is-long" : ""}`}>{title}</h1>
        <div className="mpe-serif-italic gf-lede">{children}</div>
        {foot}
      </div>
    </header>
  );
}

export const isLong = (g: GiftConfig) => (g.title + (g.name ?? "")).length > 30;
