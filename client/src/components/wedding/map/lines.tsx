/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The drawn lines of the land: a creek, a swale and a path. Each is one
 * item with a list of points. A creek has soft banks, a lighter thread down
 * its middle and small marks of moving water. A swale is a dashed line of
 * water with its earth bank beside it. A path is pale trodden earth, dotted
 * like footsteps. The tap targets are built in LandMap.
 */

import { memo } from "react";
import { INK, LINE, SEPIA, WATER, n2, rng } from "./palette";
import { larger, offsetLine, smoothPath } from "./model";
import { sameItem, type Env } from "./plants";
import type { Item } from "@shared/wedding/types";

interface LineProps extends Env {
  item: Item;
}

export const LineMarks = memo(
  function LineMarks({ item, season, ink, w, d }: LineProps) {
    let pts = item.path;
    if (!pts || pts.length < 2) return null;
    if (pts.length === 2) {
      // two points make a ruled line, and nothing in the wild is ruled: let it bend a little on its way
      const [a, b] = pts;
      const side = (rng(`bend:${item.id}`)() - 0.5) * 0.2;
      pts = [a, { x: (a.x + b.x) / 2 - (b.y - a.y) * side, y: (a.y + b.y) / 2 + (b.x - a.x) * side }, b];
    }
    const u = larger(w, d) / 100;
    const later = item.when === "later";
    const fade = later ? 0.6 : undefined;
    const dd = smoothPath(pts);
    const round = { fill: "none", strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
    let body = null;

    if (item.role === "creek") {
      const ice = season === "winter";
      body = ink ? (
        <>
          <path d={dd} stroke={INK} strokeWidth={n2(1.7 * u)} {...round} />
          <path d={dd} stroke="#ffffff" strokeWidth={n2(1.3 * u)} {...round} />
          <path d={dd} stroke={INK} strokeWidth={n2(0.14 * u)} strokeDasharray={`${n2(1.3 * u)} ${n2(0.9 * u)} ${n2(0.5 * u)} ${n2(0.9 * u)}`} strokeOpacity={0.7} {...round} />
        </>
      ) : (
        <>
          <path d={dd} stroke="#d9c9a0" strokeWidth={n2(2.5 * u)} strokeOpacity={0.6} {...round} />
          <path d={dd} stroke={ice ? "#a9c8cf" : LINE.creekEdge} strokeWidth={n2(1.9 * u)} strokeOpacity={0.9} {...round} />
          <path d={dd} stroke={ice ? WATER.ice : LINE.creek} strokeWidth={n2(1.45 * u)} {...round} />
          <path d={dd} stroke={ice ? "#eef5f6" : LINE.creekLight} strokeWidth={n2(0.7 * u)} strokeOpacity={0.85} {...round} />
          {/* small marks of moving water, off to each side of the middle */}
          {!ice && <path d={smoothPath(offsetLine(pts, 0.28 * u))} stroke="#ffffff" strokeWidth={n2(0.16 * u)} strokeDasharray={`${n2(1.1 * u)} ${n2(2.3 * u)}`} strokeOpacity={0.85} {...round} />}
          {!ice && <path d={smoothPath(offsetLine(pts, -0.3 * u))} stroke={LINE.creekEdge} strokeWidth={n2(0.14 * u)} strokeDasharray={`${n2(0.8 * u)} ${n2(2.6 * u)}`} strokeDashoffset={n2(1.6 * u)} strokeOpacity={0.6} {...round} />}
        </>
      );
    } else if (item.role === "swale") {
      const berm = smoothPath(offsetLine(pts, 1.1 * u));
      body = ink ? (
        <>
          <path d={dd} stroke={INK} strokeWidth={n2(0.5 * u)} strokeDasharray={`${n2(1.8 * u)} ${n2(1 * u)}`} {...round} />
          <path d={berm} stroke={INK} strokeWidth={n2(0.5 * u)} strokeDasharray={`${n2(0.1 * u)} ${n2(0.9 * u)}`} {...round} />
        </>
      ) : (
        <>
          <path d={berm} stroke={LINE.berm} strokeWidth={n2(0.9 * u)} strokeOpacity={0.7} {...round} />
          <path d={berm} stroke="#7a9a4a" strokeWidth={n2(0.5 * u)} strokeDasharray={`${n2(0.1 * u)} ${n2(1.3 * u)}`} strokeOpacity={0.9} {...round} />
          <path d={dd} stroke="#fffdf6" strokeWidth={n2(1.2 * u)} strokeOpacity={0.4} {...round} />
          <path d={dd} stroke={LINE.swale} strokeWidth={n2(0.6 * u)} strokeDasharray={`${n2(1.8 * u)} ${n2(1 * u)}`} {...round} />
        </>
      );
    } else {
      body = ink ? (
        <>
          <path d={dd} stroke={INK} strokeWidth={n2(2.1 * u)} {...round} />
          <path d={dd} stroke="#ffffff" strokeWidth={n2(1.75 * u)} {...round} />
          <path d={dd} stroke={INK} strokeWidth={n2(0.3 * u)} strokeDasharray={`${n2(0.1 * u)} ${n2(1.2 * u)}`} strokeOpacity={0.7} {...round} />
        </>
      ) : (
        <>
          <path d={dd} stroke={LINE.pathEdge} strokeWidth={n2(2.3 * u)} strokeOpacity={0.5} {...round} />
          <path d={dd} stroke={LINE.path} strokeWidth={n2(1.8 * u)} {...round} />
          <path d={smoothPath(offsetLine(pts, 0.35 * u))} stroke="#a3855a" strokeWidth={n2(0.42 * u)} strokeDasharray={`${n2(0.1 * u)} ${n2(1.3 * u)}`} strokeOpacity={0.8} {...round} />
          <path d={smoothPath(offsetLine(pts, -0.35 * u))} stroke={SEPIA} strokeWidth={n2(0.3 * u)} strokeDasharray={`${n2(0.1 * u)} ${n2(1.3 * u)}`} strokeDashoffset={n2(0.65 * u)} strokeOpacity={0.45} {...round} />
        </>
      );
    }
    return (
      <g pointerEvents="none" data-item={item.id} data-line={item.role} opacity={fade}>
        {body}
      </g>
    );
  },
  (a, b) => sameItem(a.item, b.item) && a.season === b.season && a.ink === b.ink && a.w === b.w && a.d === b.d,
);
