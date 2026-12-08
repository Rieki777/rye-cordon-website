/*
 * Lane 4: a piece of the editor drawn once, into a box of its own, and the box moved between its place on the page and
 * its place in the map's full screen layer. React never draws the piece again on the way, so whatever it holds is kept:
 * a group open in the palette, a name half typed, a tab chosen, a distance typed in a tool.
 *
 * The piece is drawn with createPortal(piece, box); each place it may sit is a <MovableSpot box={box} />. Drawing a spot
 * moves the box into it; only one spot for a box is drawn at a time. The box is `display: contents`, so the piece lays out
 * as if it stood where the spot is. Where there is no page to make a box in (a server render, the tests), the spot on the
 * page is given the piece itself and draws it in place.
 *
 * One thing to know before giving the editor's outer wrappers a handler of their own (none has one today): while a piece
 * sits in the map's full screen layer, the second read of PR 74 measured its events reaching handlers on those wrappers
 * twice under React 19.2.1.
 */

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

/** A box for one piece, made once for the life of the screen. */
export function useMovable(): HTMLDivElement | null {
  const [box] = useState(() => {
    if (typeof document === "undefined") return null;
    const el = document.createElement("div");
    el.style.display = "contents";
    return el;
  });
  return box;
}

/** Where a piece's box sits now: drawing this puts the box here, taking it from wherever it was. `children`: the piece, drawn in place when there is no box. */
export function MovableSpot({ box, className, children }: { box: HTMLElement | null; className?: string; children?: ReactNode }) {
  const at = useRef<HTMLDivElement>(null);
  // after every draw, so a spot drawn in the same moment another goes away always ends up holding the box
  useLayoutEffect(() => {
    const el = at.current;
    if (el && box && box.parentNode !== el) el.appendChild(box);
  });
  if (!box) return <>{children ?? null}</>;
  return <div ref={at} className={className ?? "contents"} />;
}
