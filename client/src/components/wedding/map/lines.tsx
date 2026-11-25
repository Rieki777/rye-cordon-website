/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The drawn lines of the land: a creek, a swale and a path. Each is one
 * item with a list of points, painted as a soft line a little thicker than a
 * hair, so it reads on a phone. The tap targets are built in LandMap.
 */

import { memo } from "react";
import { INK, LINE, WATER, n2 } from "./palette";
import { larger, offsetLine, smoothPath } from "./model";
import { sameItem, type Env } from "./plants";
import type { Item } from "@shared/wedding/types";

interface LineProps extends Env {
  item: Item;
}

export const LineMarks = memo(
  function LineMarks({ item, season, ink, w, d }: LineProps) {
    const pts = item.path;
    if (!pts || pts.length < 2) return null;
    const u = larger(w, d) / 100;
    const later = item.when === "later";
    const fade = later ? 0.6 : 1;
    const dd = smoothPath(pts);
    const round = { fill: "none", strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
    let body = null;

    if (item.role === "creek") {
      const ice = season === "winter";
      body = ink ? (
        <>
          <path d={dd} stroke={INK} strokeWidth={n2(1.6 * u)} {...round} />
          <path d={dd} stroke="#ffffff" strokeWidth={n2(1.1 * u)} {...round} />
          <path d={dd} stroke={INK} strokeWidth={n2(0.18 * u)} strokeDasharray={`${n2(1.4 * u)} ${n2(1.1 * u)}`} opacity={0.7} {...round} />
        </>
      ) : (
        <>
          <path d={dd} stroke={ice ? "#a9c8cf" : LINE.creekEdge} strokeWidth={n2(1.9 * u)} opacity={0.85} {...round} />
          <path d={dd} stroke={ice ? WATER.ice : LINE.creek} strokeWidth={n2(1.45 * u)} {...round} />
          <path d={dd} stroke={ice ? "#eef5f6" : LINE.creekLight} strokeWidth={n2(0.6 * u)} opacity={0.9} {...round} />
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
          <path d={berm} stroke={LINE.berm} strokeWidth={n2(0.8 * u)} opacity={0.65} {...round} />
          <path d={dd} stroke="#fffdf6" strokeWidth={n2(1.2 * u)} opacity={0.35} {...round} />
          <path d={dd} stroke={LINE.swale} strokeWidth={n2(0.6 * u)} strokeDasharray={`${n2(1.8 * u)} ${n2(1 * u)}`} {...round} />
        </>
      );
    } else {
      body = ink ? (
        <>
          <path d={dd} stroke={INK} strokeWidth={n2(2.1 * u)} {...round} />
          <path d={dd} stroke="#ffffff" strokeWidth={n2(1.75 * u)} {...round} />
        </>
      ) : (
        <>
          <path d={dd} stroke={LINE.pathEdge} strokeWidth={n2(2.2 * u)} opacity={0.55} {...round} />
          <path d={dd} stroke={LINE.path} strokeWidth={n2(1.8 * u)} {...round} />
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
