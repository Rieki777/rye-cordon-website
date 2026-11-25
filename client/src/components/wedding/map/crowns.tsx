/** @jsxRuntime automatic @jsxImportSource react */
/*
 * One crown, seen from above, three ways: painted from the atlas when the
 * art has arrived, painted in plain shapes until then (a ragged leafy edge,
 * darker hollows, sunlit tops), and sketched in ink for print. A tree, a
 * shrub and a conifer each get their own outline, a deciduous plant stands
 * bare in winter, and blossom and fruit are dabbed on in the plant's own
 * colors. The size is always the true crown, in meters.
 */

import type { ReactNode } from "react";
import type { Season } from "@shared/wedding/types";
import { BARE, INK, SEPIA, mix, n2, shade } from "./palette";
import { branches, dabs, detailOf, dotsPath, leafyArc, leafyPath, scatter, starPath } from "./paint";
import { anyOf, nearest, painted, type Art } from "./sprites";

export interface CrownProps {
  cx: number;
  cy: number;
  /** half the crown's width, in meters */
  r: number;
  /** a hundredth of the land's larger side */
  u: number;
  rnd: () => number;
  season: Season;
  ink: boolean;
  later: boolean;
  /** the leaf color this season, or null when it stands bare */
  leaf: string | null;
  /** a low, bushy plant: fewer, rounder clumps */
  shrub?: boolean;
  /** a needle tree: a star of branches */
  conifer?: boolean;
  blossom?: string;
  fruit?: string;
  art?: Art | null;
  /** the food forest layer, written on the mark for layer plants */
  layer?: number;
  /** one of a close row: sketch it lightly in ink, so a hedge does not turn into a black band */
  light?: boolean;
  /** planted later but part of a row whose rhythm should still read: a little lighter, with no ring of its own */
  soft?: boolean;
  /** part of a larger painting (a tree inside a garden), not a plant of its own: leave off the plant's mark */
  plain?: boolean;
  /** one more mark drawn on top, inside the crown's own group */
  extra?: ReactNode;
}

/** A slightly different green for every plant: a touch lighter or darker, a touch warmer or cooler. */
export function tone(color: string, rnd: () => number): string {
  const t = shade(color, (rnd() - 0.5) * 0.2);
  const k = rnd();
  return k < 0.5 ? mix(t, "#d2c04a", (0.5 - k) * 0.18) : mix(t, "#2f6a5a", (k - 0.5) * 0.18);
}

/** A plain function, not a component: a forest of a thousand crowns is a thousand small groups and nothing more. */
export function crown(p: CrownProps, key?: string | number): ReactNode {
  const { cx, cy, r, u, rnd, ink, later, leaf, shrub = false, conifer = false, art } = p;
  const size = detailOf(r / u);
  // while the paintings are on their way, a quick shape holds the place
  const quick = !!art && art.wait;
  const level = quick ? (Math.min(size, 1) as 0 | 1) : size;
  const lobes = shrub ? [5, 6, 8, 10][level] : [7, 9, 12, 15][level];
  // the smallest plants are too small for a dashed edge: it would only be noise
  const dash = later && size >= 1 ? `${n2(r * 0.42)} ${n2(r * 0.3)}` : undefined;
  const mark = p.plain ? {} : { className: "wr-mark", "data-layer": p.layer, "data-r": n2(r) };

  /* ---- ink: a loose scalloped outline, heavier on the shaded side ---- */
  if (ink) {
    const fine = n2(Math.max(0.12 * u, Math.min(0.2 * u, r * 0.07)));
    const outline = conifer ? starPath(cx, cy, r * 1.02, rnd, [7, 9, 12, 14][level]) : leafyPath(cx, cy, r, rnd, lobes, level >= 3);
    const heavy = level >= 1 && !later && !conifer && !p.light ? leafyArc(cx, cy, r * 0.99, rnd, lobes, 0.15 + rnd() * 0.3, 1.9) : "";
    let inside = "";
    if (conifer) {
      // a conifer: short strokes out from the trunk
      const n = level >= 2 ? 6 : 4;
      const a0 = rnd() * Math.PI;
      for (let i = 0; i < n; i++) {
        const a = a0 + (i / n) * Math.PI * 2;
        inside += `M${n2(cx + Math.cos(a) * r * 0.16)} ${n2(cy + Math.sin(a) * r * 0.16)}L${n2(cx + Math.cos(a) * r * 0.56)} ${n2(cy + Math.sin(a) * r * 0.56)}`;
      }
    } else if (level >= 2 && !shrub && !p.light) {
      // a second, smaller ring of leaf clumps, left open like a quick sketch
      inside = leafyArc(cx - r * 0.06, cy - r * 0.06, r * 0.5, rnd, 7, rnd() * 6, 3.6);
    }
    return (
      <g key={key} {...mark}>
        <path d={outline} fill="#ffffff" stroke={INK} strokeWidth={fine} strokeLinejoin="round" strokeDasharray={dash} />
        {heavy && <path d={heavy} fill="none" stroke={INK} strokeWidth={n2(fine * 2.1)} strokeLinecap="round" strokeLinejoin="round" />}
        {inside && <path d={inside} fill="none" stroke={INK} strokeWidth={n2(fine * 0.8)} strokeLinecap="round" strokeOpacity={0.75} />}
        {shrub ? (
          level >= 1 && <path d={dotsPath(scatter(cx, cy, r, rnd, 3, 0.5))} stroke={INK} strokeWidth={n2(fine * 1.5)} strokeLinecap="round" fill="none" />
        ) : (
          <circle cx={n2(cx)} cy={n2(cy)} r={n2(Math.max(0.16 * u, r * (conifer ? 0.13 : 0.07)))} fill={INK} />
        )}
        {p.extra}
      </g>
    );
  }

  const blossomDabs = p.blossom ? <path d={dotsPath(scatter(cx, cy, r, rnd, Math.max(size ? 3 : 1, Math.min(shrub ? 9 : 12, Math.round((r / u) * 3.2))), 0.78))} stroke={p.blossom} strokeWidth={n2(Math.max((size ? 0.34 : 0.26) * u, Math.min(0.8 * u, r * 0.3)))} strokeLinecap="round" fill="none" /> : null;
  const fruitDabs = p.fruit ? (
    <path d={dotsPath(scatter(cx, cy, r, rnd, Math.max(size ? 2 : 1, Math.min(8, Math.round((r / u) * 2.2))), 0.72))} stroke={p.fruit} strokeWidth={n2(Math.max((size ? 0.36 : 0.26) * u, Math.min(0.7 * u, r * 0.26)))} strokeLinecap="round" fill="none" />
  ) : null;
  const laterRing = later ? <circle cx={n2(cx)} cy={n2(cy)} r={n2(r)} fill="none" stroke={SEPIA} strokeOpacity={0.8} strokeWidth={n2(Math.max(0.1 * u, r * 0.05))} strokeDasharray={dash} /> : null;
  const turn = Math.floor(rnd() * 4);

  /* ---- painted from the atlas ---- */
  if (art && size >= 1) {
    let name: string | null = null;
    let dabsToo = true;
    if (leaf === null) name = anyOf(art, "bare", rnd);
    else if (conifer) name = anyOf(art, "conifer", rnd);
    else {
      if (p.blossom && p.season === "spring") {
        name = nearest(art, "blossom", p.blossom, rnd, 70);
        dabsToo = !name;
      }
      if (!name) name = nearest(art, shrub ? "shrub" : "broad", leaf, rnd);
    }
    if (name) {
      const bare = leaf === null;
      const span = r * (bare ? 2.16 : conifer ? 2.42 : 2.14);
      const top = (dabsToo && blossomDabs) || (!bare && fruitDabs) || laterRing || p.extra;
      // most crowns are one picture and nothing else
      if (!top) return painted(art, name, cx, cy, { size: span, turn, opacity: p.soft ? 0.8 : undefined, className: p.plain ? undefined : "wr-mark", "data-layer": p.layer }, key);
      return (
        <g key={key} {...mark}>
          {painted(art, name, cx, cy, { size: span, turn, opacity: later ? 0.55 : p.soft ? 0.8 : undefined })}
          {laterRing}
          {dabsToo && blossomDabs}
          {!bare && fruitDabs}
          {p.extra}
        </g>
      );
    }
  }

  /* ---- winter in plain shapes: bare limbs ---- */
  if (leaf === null) {
    const b = branches(cx, cy, r, rnd, level);
    const wide = Math.max(0.15 * u, r * 0.05);
    return (
      <g key={key} {...mark} opacity={later ? 0.6 : undefined}>
        <path d={leafyPath(cx, cy, r, rnd, lobes)} fill={BARE} fillOpacity={0.13} stroke={BARE} strokeOpacity={0.4} strokeWidth={n2(0.1 * u)} strokeDasharray={dash} />
        <path d={b.limbs} fill="none" stroke="#8f8470" strokeWidth={n2(wide)} strokeLinecap="round" strokeOpacity={0.9} />
        {b.twigs && <path d={b.twigs} fill="none" stroke="#8f8470" strokeWidth={n2(wide * 0.6)} strokeLinecap="round" strokeOpacity={0.8} />}
        {blossomDabs}
        {p.extra}
      </g>
    );
  }

  /* ---- painted in plain shapes ---- */
  const main = tone(leaf, rnd);
  const edge = mix(shade(main, -0.34), SEPIA, 0.35);
  const outline = conifer ? starPath(cx, cy, r * 1.03, rnd, [7, 9, 12, 15][level]) : leafyPath(cx, cy, r, rnd, lobes, level >= 2);
  const body = <path d={outline} fill={main} fillOpacity={later ? 0.55 : p.soft ? 0.74 : 0.9} stroke={edge} strokeOpacity={later && size ? 0.9 : size ? 0.55 : 0.35} strokeWidth={n2(Math.max(0.09 * u, r * 0.045))} strokeLinejoin="round" strokeDasharray={dash} />;
  if (quick) {
    return (
      <g key={key} {...mark}>
        {body}
        {p.extra}
      </g>
    );
  }
  return (
    <g key={key} {...mark}>
      {level >= 2 && !later && <path d={dabs(cx + r * 0.14, cy + r * 0.17, r, rnd, 1, 0.92, 0)} fill="#3a4a2a" fillOpacity={0.12} />}
      {body}
      {conifer ? (
        <>
          <path d={starPath(cx, cy, r * 0.62, rnd, [5, 7, 8, 10][level], 0.5)} fill={shade(main, -0.24)} fillOpacity={later ? 0.3 : 0.55} />
          {level >= 1 && <path d={starPath(cx, cy, r * 0.3, rnd, 5, 0.45)} fill={shade(main, 0.26)} fillOpacity={later ? 0.4 : 0.75} />}
        </>
      ) : level === 0 ? (
        <path d={dabs(cx, cy, r, rnd, 1, 0.42, 0.2, -0.14)} fill={shade(main, 0.28)} fillOpacity={later ? 0.3 : 0.55} />
      ) : (
        <>
          <path d={dabs(cx, cy, r, rnd, [0, 3, 5, 7][level], shrub ? 0.3 : 0.25, 0.6, 0.07)} fill={shade(main, -0.26)} fillOpacity={later ? 0.2 : 0.42} />
          <path d={dabs(cx, cy, r, rnd, [0, 3, 5, 8][level], shrub ? 0.3 : 0.24, 0.58, -0.1)} fill={shade(main, 0.3)} fillOpacity={later ? 0.3 : 0.5} />
        </>
      )}
      {blossomDabs}
      {fruitDabs}
      {p.extra}
    </g>
  );
}
