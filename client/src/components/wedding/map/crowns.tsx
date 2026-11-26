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
  /**
   * A second random stream for what changes with the season: the tone of the leaf, where blossom and fruit are dabbed,
   * which painting is picked. With it, `rnd` draws only the shape, so a crown has the same outline in every season and
   * a season change repaints colors instead of rebuilding shapes. Left out, `rnd` does both (as it always did).
   */
  paint?: () => number;
  /** a name for this crown's shape (its plant and place), under which the plain-shape outline is kept once worked out */
  geo?: string;
  /**
   * Where a very small crown (a plant of a dense patch) puts its blossom and fruit dots, by color, instead of drawing
   * them itself: the patch draws them all as one path, so a season change adds or takes away one path, not hundreds.
   * Those dots are always 0.26 of `u` wide.
   */
  dots?: (color: string, pts: { x: number; y: number }[]) => void;
  /** the same for a very small bare crown's limbs in winter: the patch draws them all as one path */
  limbs?: (limbs: string, twigs: string, later: boolean) => void;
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
  /** in print, one of a patch of very small plants: a single dot, so the patch is a stipple and not a scribble */
  stipple?: boolean;
  /** a young tree standing alone: where there is a painting of a sapling on its disc of turned earth, use it */
  sapling?: boolean;
  /** one more mark drawn on top, inside the crown's own group */
  extra?: ReactNode;
}

/** A slightly different green for every plant: a touch lighter or darker, a touch warmer or cooler. */
export function tone(color: string, rnd: () => number): string {
  const t = shade(color, (rnd() - 0.5) * 0.2);
  const k = rnd();
  return k < 0.5 ? mix(t, "#d2c04a", (0.5 - k) * 0.18) : mix(t, "#2f6a5a", (k - 0.5) * 0.18);
}

/** The plain-shape outline of a crown: its shadow, its body, and the darker and lighter clumps on it. */
interface PlainShapes {
  shadow: string;
  outline: string;
  inner1: string;
  inner2: string;
}

/**
 * Plain-shape outlines already worked out, by a crown's `geo` name and size. They do not change with the season, so a
 * season change finds them here instead of drawing every leaf clump again. Cleared when it grows large.
 */
const SHAPES = new Map<string, PlainShapes>();
const SHAPES_MOST = 40000;

function plainShapes(cx: number, cy: number, r: number, rnd: () => number, level: 0 | 1 | 2 | 3, lobes: number, conifer: boolean, shrub: boolean, later: boolean): PlainShapes {
  // in the order they were always drawn, so a crown keeps the shape it had
  const outline = conifer ? starPath(cx, cy, r * 1.03, rnd, [7, 9, 12, 15][level]) : leafyPath(cx, cy, r, rnd, lobes, level >= 2);
  const shadow = (level >= 2 || (conifer && level >= 1)) && !later ? dabs(cx + r * 0.14, cy + r * 0.17, r, rnd, 1, 0.92, 0) : "";
  if (conifer) return { shadow, outline, inner1: starPath(cx, cy, r * 0.62, rnd, [5, 7, 8, 10][level], 0.5), inner2: level >= 1 ? starPath(cx, cy, r * 0.3, rnd, 5, 0.45) : "" };
  if (level === 0 && !shrub) {
    // a sapling is a few leaves round a stem, never a blob: three leaves, each its own length
    const a0 = rnd() * 6.28;
    let leaves = "";
    let veins = "";
    for (let k = 0; k < 3; k++) {
      const a = a0 + (k / 3) * 6.28 + (rnd() - 0.5) * 0.5;
      const len = r * (0.95 + rnd() * 0.35);
      const ex = cx + Math.cos(a) * len;
      const ey = cy + Math.sin(a) * len;
      const nx = -Math.sin(a) * len * 0.34;
      const ny = Math.cos(a) * len * 0.34;
      const mx = (cx + ex) / 2;
      const my = (cy + ey) / 2;
      leaves += `M${n2(cx)} ${n2(cy)}Q${n2(mx + nx)} ${n2(my + ny)} ${n2(ex)} ${n2(ey)}Q${n2(mx - nx)} ${n2(my - ny)} ${n2(cx)} ${n2(cy)}Z`;
      veins += `M${n2(cx)} ${n2(cy)}L${n2(cx + Math.cos(a) * len * 0.7)} ${n2(cy + Math.sin(a) * len * 0.7)}`;
    }
    return { shadow, outline: leaves, inner1: veins, inner2: "" };
  }
  if (level === 0) return { shadow, outline, inner1: dabs(cx, cy, r, rnd, 1, 0.42, 0.2, -0.14), inner2: "" };
  return { shadow, outline, inner1: dabs(cx, cy, r, rnd, [0, 3, 5, 7][level], shrub ? 0.3 : 0.25, 0.6, 0.07), inner2: dabs(cx, cy, r, rnd, [0, 3, 5, 8][level], shrub ? 0.3 : 0.24, 0.58, -0.1) };
}

/** A plain function, not a component: a forest of a thousand crowns is a thousand small groups and nothing more. */
export function crown(p: CrownProps, key?: string | number): ReactNode {
  const { cx, cy, r, u, rnd, ink, later, leaf, shrub = false, conifer = false, art } = p;
  // what changes with the season comes from its own stream when there is one, so the shape stays put
  const paint = p.paint ?? rnd;
  const size = detailOf(r / u);
  // while the paintings are on their way, a quick shape holds the place
  const quick = !!art && art.wait;
  const level = quick ? (Math.min(size, 1) as 0 | 1) : size;
  const lobes = shrub ? [5, 6, 8, 10][level] : [7, 9, 12, 15][level];
  // the smallest plants are too small for a dashed edge: it would only be noise
  const dash = later && size >= 1 ? `${n2(r * 0.42)} ${n2(r * 0.3)}` : undefined;
  const mark = p.plain ? {} : { className: "wr-mark", "data-layer": p.layer, "data-r": n2(r) };

  /* ---- ink: a loose scalloped outline, heavier on the shaded side ---- */
  if (ink && p.stipple && size === 0) return <circle key={key} {...mark} cx={n2(cx)} cy={n2(cy)} r={n2(0.13 * u)} fill={INK} />;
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

  // the smallest plants of a patch hand their blossom and fruit dots to the patch, which draws them as one path per color
  const pool = size === 0 && !ink ? p.dots : undefined;
  let blossomDabs: ReactNode = null;
  let fruitDabs: ReactNode = null;
  if (p.blossom) {
    const pts = scatter(cx, cy, r, paint, Math.max(size ? 3 : 1, Math.min(shrub ? 9 : 12, Math.round((r / u) * 3.2))), 0.78);
    if (pool) pool(p.blossom, pts);
    else blossomDabs = <path d={dotsPath(pts)} stroke={p.blossom} strokeWidth={n2(Math.max((size ? 0.34 : 0.26) * u, Math.min(0.8 * u, r * 0.3)))} strokeLinecap="round" fill="none" />;
  }
  if (p.fruit) {
    const pts = scatter(cx, cy, r, paint, Math.max(size ? 2 : 1, Math.min(8, Math.round((r / u) * 2.2))), 0.72);
    if (pool) pool(p.fruit, pts);
    else fruitDabs = <path d={dotsPath(pts)} stroke={p.fruit} strokeWidth={n2(Math.max((size ? 0.36 : 0.26) * u, Math.min(0.7 * u, r * 0.26)))} strokeLinecap="round" fill="none" />;
  }
  const laterRing = later ? <circle cx={n2(cx)} cy={n2(cy)} r={n2(r)} fill="none" stroke={SEPIA} strokeOpacity={0.8} strokeWidth={n2(Math.max(0.1 * u, r * 0.05))} strokeDasharray={dash} /> : null;
  const turn = Math.floor(rnd() * 4);

  /* ---- a young tree on its own: the painted sapling ---- */
  if (art && p.sapling && size <= 1 && leaf !== null && !conifer) {
    const name = anyOf(art, "sapling", paint);
    if (name) {
      return (
        <g key={key} {...mark}>
          {painted(art, name, cx, cy, { size: Math.max(r * 3.2, 2.3 * u), turn, opacity: later ? 0.6 : undefined })}
          {laterRing}
          {p.extra}
        </g>
      );
    }
  }

  /* ---- painted from the atlas ---- */
  if (art && size >= 1) {
    let name: string | null = null;
    let dabsToo = true;
    if (leaf === null) name = anyOf(art, "bare", paint);
    else if (conifer) name = anyOf(art, "conifer", paint);
    else {
      if (p.blossom && p.season === "spring") {
        name = nearest(art, "blossom", p.blossom, paint, 70);
        dabsToo = !name;
      }
      if (!name) name = nearest(art, shrub ? "shrub" : "broad", leaf, paint);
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
    // a very small bare plant of a patch hands its limbs to the patch too (they are always 0.15 of `u` wide there)
    const limbsTo = size === 0 && !ink ? p.limbs : undefined;
    if (limbsTo) limbsTo(b.limbs, b.twigs, later);
    return (
      <g key={key} {...mark} opacity={later ? 0.6 : undefined}>
        {/* no grey disc behind a bare tree: only the faintest breath of its crown, and nothing at all for the smallest */}
        <path d={leafyPath(cx, cy, r, rnd, lobes)} fill={BARE} fillOpacity={size ? 0.05 : 0} stroke={BARE} strokeOpacity={size ? 0.14 : 0} strokeWidth={n2(0.1 * u)} strokeDasharray={dash} />
        {!limbsTo && <path d={b.limbs} fill="none" stroke="#8f8470" strokeWidth={n2(wide)} strokeLinecap="round" strokeOpacity={0.9} />}
        {!limbsTo && b.twigs && <path d={b.twigs} fill="none" stroke="#8f8470" strokeWidth={n2(wide * 0.6)} strokeLinecap="round" strokeOpacity={0.8} />}
        {blossomDabs}
        {p.extra}
      </g>
    );
  }

  /* ---- painted in plain shapes ---- */
  // a needle tree is a soft dark green, never a black star
  const main = conifer ? mix(tone(leaf, paint), "#4f7a55", 0.45) : tone(leaf, paint);
  const edge = mix(shade(main, -0.34), SEPIA, 0.35);
  // the outline does not depend on the season: worked out once for each crown that has a name for its shape
  let shapes: PlainShapes | undefined;
  const geoKey = p.geo ? `${p.geo}|${n2(cx)},${n2(cy)},${n2(r)}|${level}${lobes}${conifer ? "c" : ""}${shrub ? "s" : ""}${later ? "l" : ""}` : "";
  if (geoKey) shapes = SHAPES.get(geoKey);
  if (!shapes) {
    shapes = plainShapes(cx, cy, r, rnd, level, lobes, conifer, shrub, later);
    if (geoKey) {
      if (SHAPES.size >= SHAPES_MOST) SHAPES.clear();
      SHAPES.set(geoKey, shapes);
    }
  }
  const body = <path d={shapes.outline} fill={main} fillOpacity={later ? 0.55 : p.soft ? 0.74 : 0.9} stroke={edge} strokeOpacity={later && size ? 0.9 : size ? 0.55 : 0.35} strokeWidth={n2(Math.max(0.09 * u, r * 0.045))} strokeLinejoin="round" strokeDasharray={dash} />;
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
      {shapes.shadow && <path d={shapes.shadow} fill="#3a4a2a" fillOpacity={0.12} />}
      {body}
      {conifer ? (
        <>
          <path d={shapes.inner1} fill={shade(main, -0.2)} fillOpacity={later ? 0.2 : 0.34} />
          {shapes.inner2 && <path d={shapes.inner2} fill={shade(main, 0.26)} fillOpacity={later ? 0.4 : 0.75} />}
        </>
      ) : level === 0 && !shrub ? (
        <path d={shapes.inner1} fill="none" stroke={edge} strokeOpacity={0.5} strokeWidth={n2(0.07 * u)} strokeLinecap="round" />
      ) : level === 0 ? (
        <path d={shapes.inner1} fill={shade(main, 0.28)} fillOpacity={later ? 0.3 : 0.55} />
      ) : (
        <>
          <path d={shapes.inner1} fill={shade(main, -0.26)} fillOpacity={later ? 0.2 : 0.42} />
          <path d={shapes.inner2} fill={shade(main, 0.3)} fillOpacity={later ? 0.3 : 0.5} />
        </>
      )}
      {blossomDabs}
      {fruitDabs}
      {p.extra}
    </g>
  );
}
