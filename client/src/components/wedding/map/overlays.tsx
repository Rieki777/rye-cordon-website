/** @jsxRuntime automatic @jsxImportSource react */
/*
 * What is drawn on top of the land itself: claimed glows and rings, stake
 * numbers, names, planted dots, the highlight ring and the pins. Each layer
 * is memoized on its own, so tapping an item redraws only the ring.
 */

import { memo, useId, type ReactNode, type SVGAttributes } from "react";
import type { Point } from "@shared/wedding/types";
import type { ClaimInfo, Foot, LabelSpot } from "./model";
import { rng } from "./palette";
import { clip } from "./model";
import { CREAM, GOLD, GOLD_LIGHT, INK, RIVER, SUGGEST, n2 } from "./palette";

export interface Pin {
  id: string;
  at: Point;
  kind: "note" | "suggestion";
  label?: string;
}

/** Which side of its pin a label goes on: the side with room for it. */
export function pinOnLeft(p: Pin, s: number, size: number, w: number): boolean {
  const wide = Math.min(p.label?.length ?? 0, 30) * size * 0.4;
  return p.at.x + 2.2 * s + wide > w - 0.3 && p.at.x - 2.2 * s - wide > 0.3 ? true : p.at.x > w * 0.8;
}

/** A foot's outline as an SVG shape, grown by `pad` meters. */
export function FootShape({ foot, pad = 0, corner, grown, ...rest }: { foot: Foot; pad?: number; corner?: number; grown?: boolean } & SVGAttributes<SVGElement>) {
  if (foot.shape === "circle" || foot.shape === "ellipse") {
    return <ellipse cx={n2(foot.cx)} cy={n2(foot.cy)} rx={n2(foot.rx + pad)} ry={n2(foot.ry + pad)} {...(rest as SVGAttributes<SVGEllipseElement>)} />;
  }
  const rx = foot.rx + pad;
  const ry = foot.ry + pad;
  // a glow or a ring round an area is rounded like the area itself; a tap target keeps its full corners
  const r = foot.shape === "capsule" ? ry : (corner ?? (grown ? Math.min(rx, ry) * 0.62 : Math.min(ry, 1.2 + pad)));
  return (
    <rect
      x={n2(foot.cx - rx)}
      y={n2(foot.cy - ry)}
      width={n2(rx * 2)}
      height={n2(ry * 2)}
      rx={n2(r)}
      transform={foot.angle ? `rotate(${n2(foot.angle)} ${n2(foot.cx)} ${n2(foot.cy)})` : undefined}
      {...(rest as SVGAttributes<SVGRectElement>)}
    />
  );
}

/* ---------------- glows and rings ---------------- */

export const GlowLayer = memo(function GlowLayer({ feet, claimed, u }: { feet: Foot[]; claimed: Record<string, ClaimInfo>; u: number }) {
  // one warm light, shared by every claimed plant: bright at the heart, gone at the rim
  const glow = `wrgl${useId().replace(/\W/g, "")}`;
  const out: ReactNode[] = [];
  for (const f of feet) {
    const c = claimed[f.id];
    if (!c) continue;
    const k = c.mine ? 1.35 : 1;
    if (f.shape === "box" || f.shape === "capsule") {
      // a grove or a row: a soft gold outline and a faint wash, so the plants stay clear
      const pad = Math.max(1 * u, f.crown * 0.5);
      out.push(
        <g key={f.id} fill={GOLD_LIGHT} stroke={GOLD_LIGHT}>
          <FootShape grown foot={f} pad={pad} fillOpacity={0.09 * k} strokeOpacity={0.75} strokeWidth={n2(0.6 * u * k)} strokeLinejoin="round" />
        </g>,
      );
      continue;
    }
    const base = Math.max(1.6 * u, f.crown * 0.42);
    out.push(<FootShape grown key={f.id} foot={f} pad={base * (c.mine ? 2.3 : 1.9)} fill={`url(#${glow})`} fillOpacity={c.mine ? 1 : 0.9} />);
  }
  return (
    <g pointerEvents="none">
      <defs>
        <radialGradient id={glow}>
          <stop offset="0" stopColor="#ffe9a8" stopOpacity={0.95} />
          <stop offset="0.5" stopColor="#ffdc86" stopOpacity={0.8} />
          <stop offset="0.78" stopColor={GOLD_LIGHT} stopOpacity={0.36} />
          <stop offset="1" stopColor={GOLD_LIGHT} stopOpacity={0} />
        </radialGradient>
      </defs>
      {out}
    </g>
  );
});

export const RingLayer = memo(function RingLayer({ feet, claimed, u, ink }: { feet: Foot[]; claimed: Record<string, ClaimInfo>; u: number; ink: boolean }) {
  const out: ReactNode[] = [];
  for (const f of feet) {
    const c = claimed[f.id];
    if (!c || (c.full && !c.mine)) continue;
    const pad = Math.max(0.9 * u, f.crown * 0.3);
    const stroke = ink ? INK : GOLD;
    out.push(
      <g key={f.id} fill="none">
        {!ink && <FootShape grown foot={f} pad={pad} stroke={CREAM} strokeWidth={n2((c.mine ? 1.1 : 0.8) * u)} opacity={0.8} />}
        <FootShape
          foot={f}
          pad={pad}
          stroke={stroke}
          strokeWidth={n2((c.mine ? 0.55 : 0.32) * u)}
          strokeDasharray={c.full ? undefined : `${n2(1.1 * u)} ${n2(0.8 * u)}`}
          strokeLinecap="round"
        />
      </g>,
    );
  }
  return <g pointerEvents="none">{out}</g>;
});

/* ---------------- numbers and names ---------------- */

export interface Disc {
  id: string;
  n: number;
  x: number;
  y: number;
  dashed: boolean;
}

export const SpotsLayer = memo(function SpotsLayer({ discs, r, font, u, ink }: { discs: Disc[]; r: number; font: number; u: number; ink: boolean }) {
  return (
    <g pointerEvents="none" fontFamily="Newsreader, Georgia, serif" fontWeight={700} textAnchor="middle">
      {discs.map((s) => {
        const digits = String(s.n).length;
        const rr = digits > 2 ? r * 1.22 : r;
        const fs = digits > 2 ? font * 0.84 : font;
        return (
          <g key={s.id}>
            {!ink && !s.dashed && <circle cx={n2(s.x + rr * 0.1)} cy={n2(s.y + rr * 0.16)} r={n2(rr * 1.04)} fill="#3a2f22" fillOpacity={0.22} />}
            <circle cx={n2(s.x)} cy={n2(s.y)} r={n2(rr)} fill={ink ? "#ffffff" : CREAM} fillOpacity={s.dashed && !ink ? 0.88 : 1} stroke={INK} strokeWidth={n2((ink ? 0.3 : s.dashed ? 0.2 : 0.28) * u)} strokeDasharray={s.dashed && !ink ? `${n2(0.7 * u)} ${n2(0.5 * u)}` : undefined} />
            <text x={n2(s.x)} y={n2(s.y + fs * 0.34)} fontSize={n2(fs)} fill={INK}>
              {s.n}
            </text>
          </g>
        );
      })}
    </g>
  );
});

export interface Name {
  id: string;
  text: string;
  spot: LabelSpot;
  mine: boolean;
}

export const NamesLayer = memo(function NamesLayer({ names, size, ink }: { names: Name[]; size: number; ink: boolean }) {
  return (
    <g pointerEvents="none" fontFamily="Caveat, 'Segoe Print', cursive" fontSize={n2(size)} fontWeight={600}>
      {names.map((n) => (
        <text
          key={n.id}
          x={n2(n.spot.x)}
          y={n2(n.spot.y)}
          textAnchor={n.spot.anchor}
          fill={ink ? INK : "#3a2f22"}
          stroke={CREAM}
          strokeWidth={n2(size * 0.3)}
          strokeLinejoin="round"
          paintOrder="stroke"
        >
          {clip(n.text, 24)}
        </text>
      ))}
    </g>
  );
});

/* ---------------- planted, highlight, pins ---------------- */

export const PlantedLayer = memo(function PlantedLayer({ dots, r, u }: { dots: Point[]; r: number; u: number }) {
  return (
    <g pointerEvents="none" fill={GOLD_LIGHT} stroke={INK} strokeWidth={n2(0.14 * u)}>
      <path d={dots.map((p) => `M${n2(p.x)} ${n2(p.y)}h0`).join("")} fill="none" stroke={CREAM} strokeWidth={n2(r * 2.9)} strokeLinecap="round" strokeOpacity={0.75} />
      {dots.map((p, i) => (
        <circle key={i} cx={n2(p.x)} cy={n2(p.y)} r={n2(r)} />
      ))}
    </g>
  );
});

export const HighlightLayer = memo(function HighlightLayer({ feet, ids, u, ink }: { feet: Foot[]; ids: string[]; u: number; ink: boolean }) {
  const set = new Set(ids);
  return (
    <g pointerEvents="none" fill="none">
      {feet
        .filter((f) => set.has(f.id))
        .map((f) => {
          const pad = Math.max(1.5 * u, f.crown * 0.2);
          return (
            <g key={f.id} className="wr-highlight">
              {!ink && <FootShape grown foot={f} pad={pad + 0.5 * u} fill="none" stroke={GOLD_LIGHT} strokeWidth={n2(2.6 * u)} strokeOpacity={0.3} />}
              <FootShape grown foot={f} pad={pad} fill={ink ? "none" : GOLD_LIGHT} fillOpacity={0.12} stroke="#ffffff" strokeWidth={n2(1.5 * u)} strokeOpacity={0.9} />
              <FootShape grown foot={f} pad={pad} stroke={ink ? INK : GOLD} strokeWidth={n2((ink ? 0.7 : 0.75) * u)} />
            </g>
          );
        })}
    </g>
  );
});

export const PinsLayer = memo(function PinsLayer({ pins, s, size, w }: { pins: Pin[]; s: number; size: number; w: number }) {
  return (
    <g pointerEvents="none">
      {pins.map((p) => {
        const color = p.kind === "note" ? RIVER : SUGGEST;
        const left = pinOnLeft(p, s, size, w);
        return (
          <g key={p.id} className={`wr-pin wr-pin-${p.kind}`}>
            <g transform={`translate(${n2(p.at.x)} ${n2(p.at.y)}) scale(${n2(s)})`}>
              <path d="M0 0 l-1.7 -3.8 a2 2 0 1 1 3.4 0 z" fill={color} stroke="#fffaf0" strokeWidth={0.4} strokeLinejoin="round" />
              <circle cx={0} cy={-4.9} r={0.7} fill="#fffaf0" />
            </g>
            {p.label && (
              <text
                x={n2(p.at.x + (left ? -2.2 : 2.2) * s)}
                y={n2(p.at.y - 3.6 * s)}
                textAnchor={left ? "end" : "start"}
                fontFamily="Caveat, 'Segoe Print', cursive"
                fontSize={n2(size)}
                fontWeight={600}
                fill={p.kind === "note" ? "#1F4A4A" : "#8a3419"}
                stroke={CREAM}
                strokeWidth={n2(size * 0.3)}
                strokeLinejoin="round"
                paintOrder="stroke"
              >
                {clip(p.label, 30)}
              </text>
            )}
          </g>
        );
      })}
    </g>
  );
});

/* ---------------- dusk: the evening before ---------------- */

/** Long soft shadows falling east, laid on the ground before anything is planted on it. */
export const DuskShadows = memo(function DuskShadows({ feet, u }: { feet: Foot[]; u: number }) {
  let d = "";
  let n = 0;
  for (const f of feet) {
    // only what stands up casts a shadow: trees and buildings, not a pond, a garden or a grove's whole plot
    if (f.shape !== "circle" || n > 500) continue;
    n++;
    const r = Math.min(Math.max(f.rx, f.ry, 0.8 * u), 6 * u);
    const rx = r * 1.7;
    const ry = Math.max(f.ry, 0.6 * u) * 0.8;
    const cx = f.cx + r * 1.2;
    const cy = f.cy + r * 0.3;
    d += `M${n2(cx - rx)} ${n2(cy)}a${n2(rx)} ${n2(ry)} 0 1 0 ${n2(rx * 2)} 0a${n2(rx)} ${n2(ry)} 0 1 0 ${n2(-rx * 2)} 0Z`;
  }
  return <path className="wr-dusk-shadows" d={d} fill="#2a2a4a" fillOpacity={0.2} pointerEvents="none" />;
});

/** What stands where at dusk: the places that carry a lantern, the water, the groves. */
export interface DuskSpots {
  lanterns: { x: number; y: number; r: number }[];
  ponds: Foot[];
  groves: Foot[];
}

/**
 * The evening light itself, laid over the painted land: a veil of dusk, warm
 * lantern light at the house and the mound, a glow on the pond with the
 * first stars in it, glowing mushrooms under the groves, and fireflies over
 * the meadow. The fireflies drift in a few groups, so a great many of them
 * cost almost nothing; they hold still for anyone who asks for less motion.
 * `glow` turns the lights up or down.
 */
export const DuskLayer = memo(function DuskLayer({ w, d, u, spots, glow = 1 }: { w: number; d: number; u: number; spots: DuskSpots; glow?: number }) {
  const id = `wrdk${useId().replace(/\W/g, "")}`;
  const rnd = rng(`dusk:${w}x${d}`);
  const dots = (pts: Point[]) => pts.map((p) => `M${n2(p.x)} ${n2(p.y)}h0`).join("");
  // fireflies: over the whole land, and thick over the water
  const many = Math.max(60, Math.min(260, Math.round(((w * d) / (u * u) / 55) * glow)));
  const groups: Point[][] = [[], [], [], [], [], []];
  for (let i = 0; i < many; i++) groups[i % 6].push({ x: rnd() * w, y: rnd() * d });
  for (const p of spots.ponds) for (let i = 0; i < 14 * glow; i++) groups[i % 6].push({ x: p.cx + (rnd() - 0.5) * p.rx * 2.8, y: p.cy + (rnd() - 0.5) * p.ry * 2.8 });
  const caps: Point[] = [];
  for (const g of spots.groves) {
    const n = Math.max(3, Math.min(12, Math.round((g.rx * g.ry) / (30 * u * u))));
    for (let i = 0; i < n; i++) caps.push({ x: g.cx + (rnd() - 0.5) * g.rx * 1.7, y: g.cy + (rnd() - 0.5) * g.ry * 1.7 });
  }
  const stars: Point[] = [];
  for (const p of spots.ponds) for (let i = 0; i < 6; i++) stars.push({ x: p.cx + (rnd() - 0.5) * p.rx * 1.1, y: p.cy + (rnd() - 0.5) * p.ry * 1.0 });
  return (
    <g pointerEvents="none" className="wr-dusk">
      <defs>
        <linearGradient id={`${id}v`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#2e3470" stopOpacity={0.5} />
          <stop offset="0.5" stopColor="#5d477c" stopOpacity={0.4} />
          <stop offset="1" stopColor="#c47a58" stopOpacity={0.32} />
        </linearGradient>
        <radialGradient id={`${id}s`} cx="0" cy="0.8" r="0.95">
          <stop offset="0" stopColor="#ffb46e" stopOpacity={0.42} />
          <stop offset="0.5" stopColor="#ff9a6a" stopOpacity={0.14} />
          <stop offset="1" stopColor="#ff9a6a" stopOpacity={0} />
        </radialGradient>
        <radialGradient id={`${id}l`}>
          <stop offset="0" stopColor="#fff0b8" stopOpacity={0.95} />
          <stop offset="0.3" stopColor="#ffd27a" stopOpacity={0.6} />
          <stop offset="1" stopColor="#ffb84a" stopOpacity={0} />
        </radialGradient>
        <radialGradient id={`${id}p`}>
          <stop offset="0" stopColor="#e6f4ff" stopOpacity={0.5} />
          <stop offset="1" stopColor="#9fc4e8" stopOpacity={0} />
        </radialGradient>
      </defs>
      <rect className="wr-dusk-veil" width={w} height={d} fill={`url(#${id}v)`} />
      {/* the last of the sun, low in the west */}
      <rect width={w} height={d} fill={`url(#${id}s)`} />
      {spots.ponds.map((p) => (
        <ellipse key={p.id} cx={n2(p.cx)} cy={n2(p.cy)} rx={n2(p.rx * 1.25)} ry={n2(p.ry * 1.25)} fill={`url(#${id}p)`} fillOpacity={Math.min(1, 0.9 * glow)} />
      ))}
      <path d={dots(stars)} stroke="#ffffff" strokeWidth={n2(0.28 * u)} strokeLinecap="round" fill="none" strokeOpacity={0.9} />
      {/* glowing mushrooms under the trees: a soft halo and a bright cap */}
      <g className="wr-glowcaps" fill="none" strokeLinecap="round">
        <path d={dots(caps)} stroke="#7ff0c8" strokeWidth={n2(2.2 * u)} strokeOpacity={Math.min(0.5, 0.22 * glow)} />
        <path d={dots(caps)} stroke="#d6fff0" strokeWidth={n2(0.5 * u)} />
      </g>
      {spots.lanterns.map((l, i) => (
        <g key={i} className="wr-lantern">
          <circle cx={n2(l.x)} cy={n2(l.y)} r={n2(l.r * (0.8 + 0.3 * glow))} fill={`url(#${id}l)`} />
          <circle cx={n2(l.x)} cy={n2(l.y)} r={n2(0.45 * u)} fill="#fff6d0" />
        </g>
      ))}
      {groups.map((g, i) => (
        <g key={i} className={`wr-fireflies wr-ff-${i}`} fill="none" strokeLinecap="round">
          <path d={dots(g)} stroke="#ffe680" strokeWidth={n2(1.1 * u)} strokeOpacity={0.28} />
          <path d={dots(g)} stroke="#fffbd0" strokeWidth={n2(0.3 * u)} />
        </g>
      ))}
    </g>
  );
});
