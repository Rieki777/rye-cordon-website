/** @jsxRuntime automatic @jsxImportSource react */
/*
 * Lane GROVE: the family grove, painted. A clearing of paler meadow around
 * the family tree whose edge wanders and fades into the land, with no line
 * round it; small flowers in the grass; and, where the trees to come will
 * stand, a pale dab of turned meadow with a few blades of grass. Never a row,
 * never a box, never a ring that reads as a target. In ink it is one fine
 * wavering line and a few grass flicks at each place. A key swatch uses the
 * same drawing, small.
 */

import { memo } from "react";
import { groveRing } from "@shared/wedding/grove";
import type { Item, Season } from "@shared/wedding/types";
import { larger, type Foot } from "./model";
import { INK, blobPath, n2, rng } from "./palette";
import { dab, dotsPath, tuft } from "./paint";
import type { Env } from "./plants";

interface GroveProps extends Env {
  item: Item;
  foot: Foot;
}

/** The clearing's grass, a little paler and warmer than the meadow round it, season by season. */
const MEADOW: Record<Season, { wash: string; light: string; blade: string; deep: string; flowers: string[] }> = {
  spring: { wash: "#d6e8a8", light: "#eef4cc", blade: "#7fa456", deep: "#86ab58", flowers: ["#fffaf0", "#f3c9d6", "#f0d86a"] },
  summer: { wash: "#cfe2a0", light: "#e8f0c4", blade: "#6f9a4a", deep: "#7aa24e", flowers: ["#fffaf0", "#f0d86a", "#b49ac9"] },
  autumn: { wash: "#e6d79c", light: "#f3e8c0", blade: "#a8964a", deep: "#b3a052", flowers: ["#e8c46a", "#d9a05a"] },
  winter: { wash: "#e9e7d8", light: "#f6f5ec", blade: "#b3ad94", deep: "#bdb8a0", flowers: [] },
};

/** The pale ochre of ground that feet have worn: the round the family tree stands on, and each place kept for a tree to come. */
export const TRODDEN = "#e6d6a8";

export const GrovePatch = memo(function GrovePatch({ item, foot, ink, w, d, season }: GroveProps) {
  const u = larger(w, d) / 100;
  const { cx, cy, rx, ry } = foot;
  const seed = `grove:${item.id}`;
  const rnd = rng(seed);
  const small = Math.min(rx, ry);
  // the edge wanders: many points, each pushed in or out, drawn as one soft curve
  const outer = blobPath(cx, cy, rx, ry, seed, 0.22, 28);
  const ring = groveRing({ at: { x: cx, y: cy }, area: { w: rx * 2, h: ry * 2 } });
  const room = Math.max(0.3, small * 0.17);
  // a few blades of grass at each place kept for a tree to come
  let flicks = "";
  // (small and fine: two or three little tufts, each of thin blades of their own lengths, leaning their own way; never a chevron)
  for (const p of ring) {
    const tufts = 2 + Math.floor(rnd() * 2);
    for (let k = 0; k < tufts; k++) {
      const a = rnd() * Math.PI * 2;
      const far = room * (0.25 + rnd() * 0.55);
      flicks += tuft(p.x + Math.cos(a) * far, p.y + Math.sin(a) * far * 0.8 + room * 0.2, room * (0.36 + rnd() * 0.22), rnd, 3 + Math.floor(rnd() * 2), 0.42, -Math.PI / 2 + (rnd() - 0.5) * 0.7);
    }
  }
  if (ink) {
    return (
      <g pointerEvents="none" data-item={item.id} data-grove="true" fill="none" stroke={INK} strokeLinecap="round" strokeLinejoin="round">
        {/* one fine line, lifted here and there, as a pen draws the edge of a clearing */}
        <path d={outer} strokeWidth={n2(0.16 * u)} strokeDasharray={`${n2(small * 0.5)} ${n2(small * 0.12)} ${n2(small * 0.24)} ${n2(small * 0.1)}`} />
        <path d={flicks} strokeWidth={n2(Math.max(0.06 * u, Math.min(0.1 * u, room * 0.05)))} strokeOpacity={0.75} />
      </g>
    );
  }
  const m = MEADOW[season] ?? MEADOW.summer;
  // the clearing fades into the land: a wide faint wash, the clearing itself, and a lighter middle, none of them with a line
  const feather = blobPath(cx, cy, rx * 1.12, ry * 1.12, `${seed}:feather`, 0.2, 24);
  const middle = blobPath(cx + rx * 0.04, cy - ry * 0.03, rx * 0.74, ry * 0.72, `${seed}:middle`, 0.24, 22);
  let dabsOf = "";
  for (const p of ring) dabsOf += dab(p.x, p.y, room * (0.95 + rnd() * 0.3), room * (0.8 + rnd() * 0.25), rnd, 7, 0.22);
  // small flowers scattered in the grass, thicker toward the edge, never in a ring
  const specks = m.flowers.map(() => [] as { x: number; y: number }[]);
  const count = Math.max(6, Math.min(46, Math.round((rx * ry) / (u * u * 3.2))));
  for (let i = 0; i < count && specks.length; i++) {
    const a = rnd() * Math.PI * 2;
    const far = 0.3 + Math.sqrt(rnd()) * 0.66;
    specks[i % specks.length].push({ x: cx + Math.cos(a) * rx * far, y: cy + Math.sin(a) * ry * far });
  }
  const speck = Math.max(0.1 * u, Math.min(0.34 * u, small * 0.035));
  // round the clearing the grass stands taller: loose clumps of a deeper green just past its edge, more here and none there
  let rim = "";
  const clumps = Math.max(10, Math.min(40, Math.round((rx + ry) / (0.9 * Math.max(u, small * 0.12)))));
  for (let i = 0; i < clumps; i++) {
    if (rnd() < 0.22) continue;
    const a = (i / clumps) * Math.PI * 2 + (rnd() - 0.5) * 0.3;
    const far = 1.02 + rnd() * 0.16;
    const size = small * (0.1 + rnd() * 0.1);
    rim += dab(cx + Math.cos(a) * rx * far, cy + Math.sin(a) * ry * far, size * (1 + rnd() * 0.6), size * (0.7 + rnd() * 0.4), rnd, 6, 0.3);
  }
  return (
    <g pointerEvents="none" data-item={item.id} data-grove="true">
      <path d={rim} fill={m.deep} fillOpacity={0.3} />
      <path d={feather} fill={m.wash} fillOpacity={0.3} />
      <path d={outer} fill={m.wash} fillOpacity={0.62} />
      <path d={middle} fill={m.light} fillOpacity={0.5} />
      <path d={dabsOf} fill={TRODDEN} fillOpacity={0.62} />
      <path d={flicks} fill="none" stroke={m.blade} strokeOpacity={0.62} strokeWidth={n2(Math.max(0.045 * u, Math.min(0.1 * u, room * 0.055)))} strokeLinecap="round" />
      {specks.map((pts, i) => (
        <path key={i} d={dotsPath(pts)} fill="none" stroke={m.flowers[i]} strokeOpacity={0.9} strokeWidth={n2(speck)} strokeLinecap="round" />
      ))}
    </g>
  );
});

/** The trodden round the family tree stands on, in its grove: worn ochre ground with a soft edge, under the tree, in place of a ring of gold. */
export function TroddenRound({ x, y, r, seed, faint }: { x: number; y: number; r: number; seed: string; faint?: boolean }) {
  return (
    <g className="wr-family" data-trodden="true" pointerEvents="none">
      <path d={blobPath(x, y, r * 1.14, r * 1.04, `${seed}:worn2`, 0.2, 16)} fill={TRODDEN} fillOpacity={faint ? 0.16 : 0.28} />
      <path d={blobPath(x + r * 0.04, y + r * 0.03, r * 0.84, r * 0.76, `${seed}:worn`, 0.22, 14)} fill="#eadcb2" fillOpacity={faint ? 0.26 : 0.46} />
    </g>
  );
}

/** A gold ring at a spot: the next free place in the grove, or the spot a person picked. Drawn over the map. */
export function SpotRing({ x, y, r }: { x: number; y: number; r: number }) {
  return (
    <g pointerEvents="none" data-spot-ring="true">
      <circle cx={n2(x)} cy={n2(y)} r={n2(r * 1.25)} fill="none" stroke="#fffaf0" strokeWidth={n2(r * 0.5)} strokeOpacity={0.8} />
      <circle cx={n2(x)} cy={n2(y)} r={n2(r)} fill="none" stroke="#c99a3b" strokeWidth={n2(r * 0.32)} />
      <circle cx={n2(x)} cy={n2(y)} r={n2(r * 0.18)} fill="#c99a3b" />
    </g>
  );
}
