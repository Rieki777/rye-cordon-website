/** @jsxRuntime automatic @jsxImportSource react */
/*
 * Lane GROVE: the family grove, painted. A soft, uneven clearing of meadow
 * around the family tree, a paler trodden heart, and a loose ring of small
 * dashed circles where the trees to come will stand. Never a row and never a
 * box. In ink it is a fine wavering line and the same small circles. A key
 * swatch uses the same drawing, small.
 */

import { memo } from "react";
import { groveRing } from "@shared/wedding/grove";
import type { Item } from "@shared/wedding/types";
import { larger, type Foot } from "./model";
import { GOLD, INK, SEPIA, blobPath, n2, rng } from "./palette";
import { dabs } from "./paint";
import type { Env } from "./plants";

interface GroveProps extends Env {
  item: Item;
  foot: Foot;
}

const MEADOW: Record<string, string> = { spring: "#b9d68f", summer: "#a9c97a", autumn: "#d2bd78", winter: "#c9c3a8" };

export const GrovePatch = memo(function GrovePatch({ item, foot, ink, w, d, season }: GroveProps) {
  const u = larger(w, d) / 100;
  const { cx, cy, rx, ry } = foot;
  const seed = `grove:${item.id}`;
  const rnd = rng(seed);
  const outer = blobPath(cx, cy, rx, ry, seed, 0.13, 20);
  const heart = blobPath(cx, cy, rx * 0.5, ry * 0.48, `${seed}:heart`, 0.16, 14);
  const ring = groveRing({ at: { x: cx, y: cy }, area: { w: rx * 2, h: ry * 2 } });
  const room = Math.max(0.3, Math.min(rx, ry) * 0.16);
  const dash = `${n2(0.5 * u)} ${n2(0.45 * u)}`;
  if (ink) {
    return (
      <g pointerEvents="none" data-item={item.id} data-grove="true">
        <path d={outer} fill="none" stroke={INK} strokeWidth={n2(0.2 * u)} strokeLinejoin="round" />
        {ring.map((p, i) => (
          <circle key={i} cx={n2(p.x)} cy={n2(p.y)} r={n2(room)} fill="none" stroke={INK} strokeWidth={n2(0.14 * u)} strokeDasharray={dash} />
        ))}
      </g>
    );
  }
  const meadow = MEADOW[season] ?? MEADOW.summer;
  return (
    <g pointerEvents="none" data-item={item.id} data-grove="true">
      <path d={outer} fill={meadow} fillOpacity={0.42} stroke={SEPIA} strokeOpacity={0.35} strokeWidth={n2(0.18 * u)} strokeLinejoin="round" />
      <path d={heart} fill="#efe4bf" fillOpacity={0.55} />
      <path d={dabs(cx, cy, Math.min(rx, ry) * 0.9, rnd, 14, Math.max(0.12, Math.min(rx, ry) * 0.05))} fill="#fff6d8" fillOpacity={0.5} />
      {ring.map((p, i) => (
        <circle key={i} cx={n2(p.x)} cy={n2(p.y)} r={n2(room)} fill="#fffaf0" fillOpacity={0.35} stroke={GOLD} strokeOpacity={0.7} strokeWidth={n2(0.14 * u)} strokeDasharray={dash} />
      ))}
    </g>
  );
});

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
