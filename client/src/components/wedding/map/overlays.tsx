/** @jsxRuntime automatic @jsxImportSource react */
/*
 * What is drawn on top of the land itself: claimed glows and rings, stake
 * numbers, names, planted dots, the highlight ring and the pins. Each layer
 * is memoized on its own, so tapping an item redraws only the ring.
 */

import { memo, useEffect, useId, useState, type ReactNode, type Ref, type SVGAttributes } from "react";
import type { Point } from "@shared/wedding/types";
import type { ClaimInfo, Foot, LabelSpot } from "./model";
import { BARK, rng } from "./palette";
import { clip } from "./model";
import { CREAM, GOLD_LIGHT, INK, RING_GOLD, RIVER, SUGGEST, n2 } from "./palette";
import { grownEdge } from "./paint";
import { softPath } from "@shared/wedding/geometry";
import { offsetRing } from "./shapes";

export interface Pin {
  id: string;
  at: Point;
  /** "place": a private place a family keeps on its own map (a cot, a place to play): a small quiet mark drawn by hand, never a map pin */
  kind: "note" | "suggestion" | "place";
  label?: string;
}

/** Which side of its pin a label goes on: the side with room for it. */
export function pinOnLeft(p: Pin, s: number, size: number, w: number): boolean {
  const wide = Math.min(p.label?.length ?? 0, 20) * size * 0.4;
  return p.at.x + 2.2 * s + wide > w - 0.3 && p.at.x - 2.2 * s - wide > 0.3 ? true : p.at.x > w * 0.8;
}

/** A foot's outline as an SVG shape, grown by `pad` meters. */
export function FootShape({ foot, pad = 0, corner, grown, ...rest }: { foot: Foot; pad?: number; corner?: number; grown?: boolean } & SVGAttributes<SVGElement>) {
  // lane 4: a shape of its own is outlined by its soft curve, grown out by `pad` along the curve itself, bays and all
  if (foot.ring && foot.ring.length >= 3) {
    return <path d={softPath(pad ? offsetRing(foot.ring, pad) : foot.ring)} {...(rest as SVGAttributes<SVGPathElement>)} />;
  }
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

/** The outline of a grove or a patch as a hand would draw it round the plants: a loop that wavers, never a ruled box. */
function handLoop(f: Foot, pad: number): string {
  // a loop drawn by hand round the group: it rounds the corners off, as the grove itself does, and wanders a little, so it is never a ruled box
  const long = f.shape === "capsule";
  return grownEdge(f.cx, f.cy, f.rx + pad, f.ry + pad * (long ? 1.25 : 1), rng(`loop:${f.id}`), long ? 18 : 13, long ? 0.05 : 0.075, long ? 0.6 : 0.78);
}
/** A row lies at its own angle: its loop is turned to lie along it. */
const loopTurn = (f: Foot) => (f.angle ? `rotate(${n2(f.angle)} ${n2(f.cx)} ${n2(f.cy)})` : undefined);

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
        <g key={f.id} fill={GOLD_LIGHT} stroke={RING_GOLD}>
          <path d={handLoop(f, pad)} transform={loopTurn(f)} fillOpacity={0.09 * k} strokeOpacity={0.7} strokeWidth={n2(0.42 * u * k)} strokeLinejoin="round" />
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
    const stroke = ink ? INK : RING_GOLD;
    if (!ink && (f.shape === "box" || f.shape === "capsule")) {
      // a grove or a patch with room still in it: a quiet hand-drawn loop of gold dashes, no cream casing
      out.push(<path key={f.id} d={handLoop(f, pad)} transform={loopTurn(f)} fill="none" stroke={stroke} strokeOpacity={0.8} strokeWidth={n2((c.mine ? 0.5 : 0.3) * u)} strokeDasharray={c.full ? undefined : `${n2(1.1 * u)} ${n2(0.9 * u)}`} strokeLinecap="round" strokeLinejoin="round" />);
      continue;
    }
    out.push(
      <g key={f.id} fill="none">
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
  /** a small quiet dot in place of the numbered disc, where a disc would crowd the map */
  dot?: boolean;
  /** where the stake really is, when the disc was moved aside in print */
  from?: Point;
  /** yours, or the one being pointed at: the strongest disc on the map, by gold and glow */
  first?: boolean;
  /** the largest this disc may be drawn, so it is never larger than the thing it marks */
  cap?: number;
}

/**
 * How a spot sits on the painting: a small disc of warm paper the land shows
 * through a little, a thin bark ring, a feathered edge, a number in warm
 * ink. An open spot is paler with a fine dash; a brought one is warmer; your
 * own or the highlighted one is the strongest, by gold and glow. Print keeps
 * its own crisp black on white.
 */
export const SPOT = {
  /** how large a disc is drawn against the room it was given */
  scale: 0.86,
  paper: "#fbf3dc",
  brought: "#fff0c6",
  /** how solid the disc is: the rest is the painting under it */
  fill: 0.86,
  open: 0.72,
  ring: BARK,
  ringOpacity: 0.6,
  ringWidth: 0.15,
  dashWidth: 0.11,
  dashOpacity: 0.5,
  /** the number: warm dark ink, a little lighter in weight */
  ink: "#3b2a17",
  weight: 600,
  /** the feathered edge round a disc */
  halo: 0.55,
  /** the old hard drop shadow, gone */
  shadow: 0,
  /** the pale edge round a written name, as a share of its size */
  nameHalo: 0.2,
  nameHaloOpacity: 0.82,
};

export const SpotsLayer = memo(function SpotsLayer({ discs, r, font, u, ink, dotR = r * 0.36, faint }: { discs: Disc[]; r: number; font: number; u: number; ink: boolean; dotR?: number; /** draw the dots this wide, plain and quiet, with no rim */ faint?: number }) {
  const S = SPOT;
  const id = `wrsp${useId().replace(/\W/g, "")}`;
  const at = (list: Disc[]) => list.map((sp) => `M${n2(sp.x)} ${n2(sp.y)}h0`).join("");
  const dots = discs.filter((sp) => sp.dot);
  return (
    <g pointerEvents="none" fontFamily="Newsreader, Georgia, serif" fontWeight={ink ? 700 : S.weight} textAnchor="middle">
      {!ink && (
        <defs>
          <radialGradient id={`${id}h`}>
            <stop offset="0.55" stopColor={S.paper} stopOpacity={S.halo} />
            <stop offset="1" stopColor={S.paper} stopOpacity={0} />
          </radialGradient>
          <radialGradient id={`${id}g`}>
            <stop offset="0.5" stopColor="#ffe08a" stopOpacity={0.85} />
            <stop offset="1" stopColor={GOLD_LIGHT} stopOpacity={0} />
          </radialGradient>
        </defs>
      )}
      {/* leader lines first, so every disc sits on top of them */}
      {discs.some((sp) => sp.from) && (
        <path d={discs.filter((sp) => sp.from).map((sp) => `M${n2(sp.from!.x)} ${n2(sp.from!.y)}L${n2(sp.x)} ${n2(sp.y)}`).join("")} className="wr-leader" fill="none" stroke={INK} strokeWidth={n2(0.14 * u)} />
      )}
      {dots.length > 0 && faint && (
        // other people's spots, where only my own should be read: a small quiet dot, with no rim
        <g className="wr-spot-dots wr-spot-faint" fill="none" strokeLinecap="round">
          <path d={at(dots)} stroke="#8a7a55" strokeOpacity={0.5} strokeWidth={n2(faint)} />
        </g>
      )}
      {dots.length > 0 && !faint && (
        <g className="wr-spot-dots" fill="none" strokeLinecap="round">
          {/* a soft pale edge, a thin bark rim, and a drop of paper: warmer for a brought spot, paler for an open one */}
          <path d={at(dots)} stroke={S.paper} strokeWidth={n2(dotR * 2 + 0.9 * u)} strokeOpacity={S.halo * 0.5} />
          <path d={at(dots)} stroke={S.ring} strokeWidth={n2(dotR * 2 + 0.2 * u)} strokeOpacity={S.ringOpacity * 0.85} />
          <path d={at(dots.filter((sp) => !sp.dashed))} stroke={S.brought} strokeWidth={n2(dotR * 2 - 0.06 * u)} />
          <path d={at(dots.filter((sp) => sp.dashed))} stroke={S.paper} strokeWidth={n2(dotR * 2 - 0.06 * u)} strokeOpacity={0.92} />
        </g>
      )}
      {discs.filter((sp) => !sp.dot).map((sp) => {
        const digits = String(sp.n).length;
        if (ink) {
          const rr = digits > 2 ? r * 1.22 : r;
          const fs = digits > 2 ? font * 0.84 : font;
          return (
            <g key={sp.id}>
              <circle cx={n2(sp.x)} cy={n2(sp.y)} r={n2(rr)} fill="#ffffff" stroke={INK} strokeWidth={n2(0.3 * u)} />
              <text x={n2(sp.x)} y={n2(sp.y + fs * 0.34)} fontSize={n2(fs)} fill={INK}>
                {sp.n}
              </text>
            </g>
          );
        }
        // a little smaller than the room it was given, and never larger than the thing it marks
        const rr = Math.min(r * S.scale, sp.cap ?? Infinity) * (digits > 2 ? 1.2 : 1);
        // (never under about nine pixels when the whole land is on a phone)
        const fs = (font / r) * rr * (digits > 2 ? 0.88 : 1.08);
        const open = sp.dashed && !sp.first;
        return (
          <g key={sp.id} className={sp.first ? "wr-spot wr-spot-first" : "wr-spot"}>
            {S.shadow > 0 && !open && <circle cx={n2(sp.x + rr * 0.1)} cy={n2(sp.y + rr * 0.16)} r={n2(rr * 1.04)} fill="#3a2f22" fillOpacity={S.shadow} />}
            <circle cx={n2(sp.x)} cy={n2(sp.y)} r={n2(rr * (sp.first ? 1.9 : 1.5))} fill={`url(#${id}${sp.first ? "g" : "h"})`} />
            <circle
              cx={n2(sp.x)}
              cy={n2(sp.y)}
              r={n2(rr)}
              fill={sp.first ? "#fff0c0" : open ? S.paper : S.brought}
              fillOpacity={sp.first ? 0.97 : open ? S.open : S.fill}
              stroke={sp.first ? RING_GOLD : S.ring}
              strokeOpacity={sp.first ? 1 : open ? S.dashOpacity : S.ringOpacity}
              strokeWidth={n2((sp.first ? 0.3 : open ? S.dashWidth : S.ringWidth) * u)}
              strokeDasharray={open ? `${n2(0.5 * u)} ${n2(0.5 * u)}` : undefined}
              strokeLinecap="round"
            />
            <text x={n2(sp.x)} y={n2(sp.y + fs * 0.34)} fontSize={n2(fs)} fill={S.ink} fontWeight={sp.first ? 700 : undefined}>
              {sp.n}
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
  /** the name on two lines, when it was too long for one */
  lines?: string[];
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
          fill={ink ? INK : SPOT.ink}
          stroke={ink ? "#ffffff" : SPOT.paper}
          strokeOpacity={ink ? undefined : SPOT.nameHaloOpacity}
          strokeWidth={n2(size * (ink ? 0.3 : SPOT.nameHalo))}
          strokeLinejoin="round"
          paintOrder="stroke"
        >
          {n.lines && n.lines.length > 1
            ? n.lines.map((line, i) => (
                <tspan key={i} x={n2(n.spot.x)} dy={i ? n2(size * 1.02) : undefined}>
                  {clip(line, 24)}
                </tspan>
              ))
            : clip(n.text, 24)}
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

export const HighlightLayer = memo(function HighlightLayer({ feet, ids, u, ink, ringed }: { feet: Foot[]; ids: string[]; u: number; ink: boolean; ringed?: string[] }) {
  const set = new Set(ids);
  // a thing that already wears a gold ring of its own (the family tree) is lit by the soft glow alone: one ring, never a target
  const own = new Set(ringed ?? []);
  return (
    <g pointerEvents="none" fill="none">
      {feet
        .filter((f) => set.has(f.id))
        .map((f) => {
          const pad = Math.max(1.5 * u, f.crown * 0.2);
          return (
            <g key={f.id} className="wr-highlight">
              {!ink && <FootShape grown foot={f} pad={pad + 0.5 * u} fill={GOLD_LIGHT} fillOpacity={0.12} stroke={GOLD_LIGHT} strokeWidth={n2(2.6 * u)} strokeOpacity={0.3} />}
              {ink && <FootShape grown foot={f} pad={pad} fill="none" stroke="#ffffff" strokeWidth={n2(1.5 * u)} strokeOpacity={0.9} />}
              {(ink || !own.has(f.id)) && <FootShape grown foot={f} pad={pad} stroke={ink ? INK : RING_GOLD} strokeOpacity={ink ? 1 : 0.85} strokeWidth={n2((ink ? 0.7 : 0.6) * u)} />}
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
        const color = p.kind === "note" ? RIVER : BARK;
        const left = pinOnLeft(p, s, size, w);
        const place = p.kind === "place";
        return (
          <g key={p.id} className={`wr-pin wr-pin-${p.kind}`}>
            {place ? (
              // a small cross, as a pencil marks a spot on a map of one's own: two strokes that bend a little, bark on a breath of warm paper
              <g transform={`translate(${n2(p.at.x)} ${n2(p.at.y)}) scale(${n2(s)})`} fill="none" strokeLinecap="round" strokeLinejoin="round">
                <path d="M-1.9 -0.3 C-1.7 -1.6 -0.4 -2 0.5 -1.8 C1.6 -1.5 2 -0.4 1.7 0.6 C1.4 1.7 0.1 2 -0.8 1.6 C-1.6 1.2 -2 0.5 -1.9 -0.3Z" fill="#fffaf0" fillOpacity={0.78} />
                <path d="M-1.05 -1 Q-0.1 -0.25 1 1.05M1.05 -0.95 Q0.2 0.1 -1 1" stroke="#fffaf0" strokeWidth={0.95} strokeOpacity={0.9} />
                <path d="M-1.05 -1 Q-0.1 -0.25 1 1.05M1.05 -0.95 Q0.2 0.1 -1 1" stroke={BARK} strokeWidth={0.42} />
              </g>
            ) : (
              <g transform={`translate(${n2(p.at.x)} ${n2(p.at.y)}) scale(${n2(s)})`}>
                <path d="M0 0 l-1.7 -3.8 a2 2 0 1 1 3.4 0 z" fill={color} stroke="#fffaf0" strokeWidth={0.4} strokeLinejoin="round" />
                <circle cx={0} cy={-4.9} r={0.7} fill="#fffaf0" />
              </g>
            )}
            {p.label && (
              <text
                x={n2(p.at.x + (left ? -2.2 : 2.2) * s * (place ? 1.25 : 1))}
                y={n2(p.at.y - (place ? -0.5 : 3.6) * s)}
                textAnchor={left ? "end" : "start"}
                fontFamily="Caveat, 'Segoe Print', cursive"
                fontSize={n2(size)}
                fontWeight={600}
                fill={p.kind === "note" ? "#1F4A4A" : "#5c3d22"}
                stroke={CREAM}
                strokeWidth={n2(size * 0.3)}
                strokeLinejoin="round"
                paintOrder="stroke"
              >
                {clip(p.label, 20)}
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
  /** the rows of the living fence: mushrooms glow along its foot */
  hedges?: Foot[];
  /** the great trees standing alone: mushrooms glow under them */
  greats?: Foot[];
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
  // glowing mushrooms: little troops of two or three caps, under the groves and the great trees and along the foot of the hedge
  const caps: Point[] = [];
  const small: Point[] = [];
  const troop = (x: number, y: number) => {
    caps.push({ x, y });
    const n = 1 + Math.floor(rnd() * 2);
    for (let k = 0; k < n; k++) small.push({ x: x + (rnd() - 0.5) * 1.5 * u, y: y + (rnd() - 0.5) * 1.5 * u });
  };
  for (const g of spots.groves) {
    const n = Math.max(2, Math.min(7, Math.round((g.rx * g.ry) / (55 * u * u))));
    for (let i = 0; i < n; i++) troop(g.cx + (rnd() - 0.5) * g.rx * 1.7, g.cy + (rnd() - 0.5) * g.ry * 1.7);
  }
  for (const g of (spots.greats ?? []).slice(0, 14)) troop(g.cx + (rnd() - 0.5) * g.rx * 1.2, g.cy + (0.3 + rnd() * 0.5) * g.ry);
  const hedges = spots.hedges ?? [];
  const perHedge = Math.max(1, Math.min(3, Math.round(18 / Math.max(1, hedges.length))));
  hedges.forEach((h, i) => {
    if (hedges.length > 18 && i % Math.ceil(hedges.length / 18)) return;
    const a = (h.angle * Math.PI) / 180;
    for (let k = 0; k < perHedge; k++) {
      const t = (rnd() - 0.5) * 1.7 * Math.max(0, h.rx - h.ry);
      const side = (rnd() < 0.5 ? -1 : 1) * (h.ry + 0.7 * u);
      troop(h.cx + Math.cos(a) * t - Math.sin(a) * side, h.cy + Math.sin(a) * t + Math.cos(a) * side);
    }
  });
  const stars: Point[] = [];
  for (const p of spots.ponds) for (let i = 0; i < 6; i++) stars.push({ x: p.cx + (rnd() - 0.5) * p.rx * 1.1, y: p.cy + (rnd() - 0.5) * p.ry * 1.0 });
  return (
    <g pointerEvents="none" className="wr-dusk">
      <defs>
        <linearGradient id={`${id}v`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#3b3560" stopOpacity={0.46} />
          <stop offset="0.6" stopColor="#3b3560" stopOpacity={0.38} />
          <stop offset="1" stopColor="#4a3f6a" stopOpacity={0.34} />
        </linearGradient>
        <radialGradient id={`${id}s`} cx="0" cy="0.8" r="0.95">
          <stop offset="0" stopColor="#ffb46e" stopOpacity={0.16} />
          <stop offset="0.5" stopColor="#ff9a6a" stopOpacity={0.05} />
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
      {/* the evening is laid over the painting as a tint that darkens it: the greens stay green, the hedge keeps its crowns */}
      <rect className="wr-dusk-veil" width={w} height={d} fill={`url(#${id}v)`} style={{ mixBlendMode: "multiply" }} />
      {/* the last of the sun, low in the west */}
      <rect width={w} height={d} fill={`url(#${id}s)`} />
      {spots.ponds.map((p) => (
        <ellipse key={p.id} cx={n2(p.cx)} cy={n2(p.cy)} rx={n2(p.rx * 1.25)} ry={n2(p.ry * 1.25)} fill={`url(#${id}p)`} fillOpacity={Math.min(1, 0.9 * glow)} />
      ))}
      <path d={dots(stars)} stroke="#ffffff" strokeWidth={n2(0.28 * u)} strokeLinecap="round" fill="none" strokeOpacity={0.9} />
      {/* glowing mushrooms under the trees: a soft halo and a bright cap */}
      <g className="wr-glowcaps" fill="none" strokeLinecap="round">
        <path d={dots(caps)} stroke="#9fd3c7" strokeWidth={n2(2.6 * u)} strokeOpacity={Math.min(0.5, 0.24 * glow)} />
        <path d={dots([...caps, ...small])} stroke="#9fd3c7" strokeWidth={n2(1.1 * u)} strokeOpacity={0.5} />
        <path d={dots(caps)} stroke="#f6e7b0" strokeWidth={n2(0.72 * u)} />
        <path d={dots(small)} stroke="#f6e7b0" strokeWidth={n2(0.44 * u)} />
        <path d={dots(caps)} stroke="#fffdf0" strokeWidth={n2(0.26 * u)} />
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

/* ---------------- a name, when asked for ---------------- */

/** Break a sentence into lines of about `most` letters, at spaces. */
export function wrapWords(text: string, most: number, lines = 5): string[] {
  const out: string[] = [];
  let cur = "";
  for (const word of text.trim().split(/\s+/)) {
    if (cur && (cur + " " + word).length > most) {
      out.push(cur);
      cur = word;
    } else cur = cur ? `${cur} ${word}` : word;
  }
  if (cur) out.push(cur);
  if (out.length > lines) {
    const kept = out.slice(0, lines);
    kept[lines - 1] = `${kept[lines - 1].slice(0, most - 3)}...`;
    return kept;
  }
  return out;
}

/**
 * A note set for a card on a map `w` by `d`: all of its words, in letters as large as `size` allows, with lines as long as
 * suits that land (long and shallow, or deep and narrow). Where the letters would be too small to read, they stop shrinking
 * and the note ends in dots: zoomed in, the map has room for more of it. A long note is set in one weight, and a pasted
 * link goes on over as many lines as it needs, so it doesn't make all the other words small.
 */
export function fitNote(text: string, w: number, d: number, size: number): { lines: string[]; heads: number; size: number } {
  const long = text.trim().length > 90;
  // how wide a letter is, and what the card leaves free around its words (Callout)
  const letter = long ? 0.4 : 0.5;
  const set = (most: number, rows: number) => {
    const lines = wrapWords(text.replace(new RegExp(`\\S{${Math.max(most, 30)}}(?=\\S)`, "g"), "$& "), most, rows);
    const widest = Math.max(...lines.map((l) => l.length));
    return { lines, heads: long ? 0 : 1, size: Math.min(size, d / (lines.length * 1.2 + 1.4), w / (widest * letter + 2)) };
  };
  const best = (long ? [42, 34, 27, 21, 16, 56, 72] : [30, 22, 16]).map((most) => set(most, 99)).reduce((a, b) => (b.size > a.size ? b : a));
  const least = size * 0.7;
  if (best.size >= least) return best;
  return set(Math.max(10, Math.floor((w / least - 2) / letter)), Math.max(1, Math.floor((d / least - 1.4) / 1.2)));
}

/**
 * A small card pinned to a thing on the map, saying what it is: shown when
 * someone taps a plant, a place, a spot or a pin, and put away when they tap
 * elsewhere. It is announced politely to a screen reader, keeps inside the
 * map, and sits above the thing unless there is no room there.
 */
/** The page's own body serif, so a card on the map is set in the same face as the words around the map. */
const SERIF = { fontFamily: "var(--wr-serif, Newsreader, Georgia, serif)" };
const PAPER = "#fbf6ea";

export interface CalloutAction {
  label: string;
  run: () => void;
  /** the least height of the button, in meters (a 44 px target on screen) */
  minH: number;
  btnRef?: Ref<SVGGElement>;
  /** Escape on the button: put the card away */
  onEscape?: () => void;
}

/** `heads`: how many of the lines are the thing's name (a long name takes two) */
export function Callout({ x, y, clear, lines, heads = 1, size, w, d, action }: { x: number; y: number; clear: number; lines: string[]; heads?: number; size: number; w: number; d: number; action?: CalloutAction }) {
  const pad = size * 0.5;
  const step = size * 1.2;
  // the button sits under the words, a filled pill as tall as a fingertip
  const btnH = action ? Math.max(size * 1.9, action.minH) : 0;
  // the same look as the page's own secondary button: mono capitals in an outlined pill
  const btnFont = Math.min(size * 0.82, btnH * 0.4);
  const btnW = action ? action.label.length * btnFont * 0.74 + btnFont * 2.6 : 0;
  const wide = Math.min(w - size, Math.max(btnW, ...lines.map((l, i) => l.length * size * (i < heads ? 0.6 : 0.47))) + pad * 2);
  const tall = lines.length * step + pad * 1.4 + (action ? btnH + pad * 0.6 : 0);
  const above = y - clear - tall - size * 0.7 > 0;
  const x0 = Math.max(size * 0.3, Math.min(w - wide - size * 0.3, x - wide / 2));
  const y0 = above ? y - clear - tall - size * 0.6 : Math.min(d - tall - size * 0.3, y + clear + size * 0.6);
  const tipY = above ? y0 + tall : y0;
  const tipX = Math.max(x0 + size * 0.6, Math.min(x0 + wide - size * 0.6, x));
  const bx = x0 + pad;
  const by = y0 + pad * 0.7 + lines.length * step + pad * 0.3;
  return (
    <g className="wr-callout-wrap">
    <g className="wr-callout" role="status" aria-live="polite" pointerEvents="none">
      {/* a card of warm paper with a soft shadow under it, not a box of interface over the painting */}
      <rect x={n2(x0 - size * 0.12)} y={n2(y0 + size * 0.2)} width={n2(wide + size * 0.24)} height={n2(tall + size * 0.2)} rx={n2(size * 1.05)} fill="#3c2814" fillOpacity={0.07} />
      <rect x={n2(x0)} y={n2(y0 + size * 0.14)} width={n2(wide)} height={n2(tall)} rx={n2(size * 0.95)} fill="#3c2814" fillOpacity={0.11} />
      <path d={`M${n2(tipX - size * 0.45)} ${n2(tipY)}L${n2(tipX)} ${n2(tipY + (above ? 1 : -1) * size * 0.55)}L${n2(tipX + size * 0.45)} ${n2(tipY)}Z`} fill={PAPER} stroke={BARK} strokeOpacity={0.45} strokeWidth={n2(size * 0.045)} strokeLinejoin="round" />
      <rect x={n2(x0)} y={n2(y0)} width={n2(wide)} height={n2(tall)} rx={n2(size * 0.95)} fill={PAPER} stroke={BARK} strokeOpacity={0.45} strokeWidth={n2(size * 0.045)} />
      <path d={`M${n2(tipX - size * 0.38)} ${n2(tipY)}H${n2(tipX + size * 0.38)}`} stroke={PAPER} strokeWidth={n2(size * 0.12)} />
      {lines.map((line, i) => (
        <text key={i} x={n2(x0 + pad)} y={n2(y0 + pad * 0.6 + step * (i + 0.78))} style={SERIF} fontSize={n2(size * (i < heads ? 0.96 : 0.82))} fontWeight={i < heads ? 600 : 400} fill={SPOT.ink}>
          {line}
        </text>
      ))}
    </g>
    {action ? (
      <g
        ref={action.btnRef}
        className="wr-callout-btn"
        role="button"
        tabIndex={0}
        aria-label={action.label}
        pointerEvents="all"
        onClick={(e) => {
          e.stopPropagation();
          action.run();
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " " || e.key === "Spacebar") {
            e.preventDefault();
            e.stopPropagation();
            action.run();
          } else if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            action.onEscape?.();
          }
        }}
      >
        <rect x={n2(bx)} y={n2(by)} width={n2(Math.min(btnW, wide - pad * 2))} height={n2(btnH)} rx={n2(btnH / 2)} fill={PAPER} stroke="#2f5236" strokeWidth={n2(size * 0.09)} />
        <text x={n2(bx + Math.min(btnW, wide - pad * 2) / 2)} y={n2(by + btnH / 2 + btnFont * 0.35)} textAnchor="middle" style={{ fontFamily: "var(--wr-mono, 'IBM Plex Mono', monospace)", letterSpacing: "0.1em", textTransform: "uppercase" }} fontSize={n2(btnFont)} fontWeight={500} fill="#2f5236">
          {action.label}
        </text>
      </g>
    ) : null}
    </g>
  );
}

/* ---------------- what a printed map carries ---------------- */

/** A scale bar in round meters and a north arrow, drawn inside an ink map, so every printed map has them. */
export const PrintFurniture = memo(function PrintFurniture({ w, d, u, bar, north }: { w: number; d: number; u: number; bar: number; north: number }) {
  const x = 2.2 * u;
  const y = d - 2.6 * u;
  const ax = x + bar + 5.4 * u;
  const ay = y - 1.6 * u;
  return (
    <g className="wr-print-furniture" pointerEvents="none" data-scale={bar}>
      <rect x={n2(x - 1.2 * u)} y={n2(y - 4.4 * u)} width={n2(bar + 9.6 * u)} height={n2(6.2 * u)} rx={n2(0.6 * u)} fill="#ffffff" stroke={INK} strokeWidth={n2(0.18 * u)} />
      <path d={`M${n2(x)} ${n2(y - 0.9 * u)}V${n2(y)}H${n2(x + bar)}V${n2(y - 0.9 * u)}M${n2(x + bar / 2)} ${n2(y - 0.5 * u)}V${n2(y)}`} fill="none" stroke={INK} strokeWidth={n2(0.28 * u)} strokeLinejoin="round" />
      <text x={n2(x + bar / 2)} y={n2(y - 1.5 * u)} textAnchor="middle" fontFamily="'IBM Plex Mono', monospace" fontSize={n2(1.9 * u)} fontWeight={500} fill={INK}>
        {bar} m
      </text>
      <g transform={`rotate(${north} ${n2(ax)} ${n2(ay)})`}>
        <path d={`M${n2(ax)} ${n2(ay - 2.2 * u)}L${n2(ax + 1.1 * u)} ${n2(ay + 1.5 * u)}L${n2(ax)} ${n2(ay + 0.8 * u)}L${n2(ax - 1.1 * u)} ${n2(ay + 1.5 * u)}Z`} fill={INK} />
      </g>
      <text x={n2(ax + 2.2 * u)} y={n2(ay + 0.7 * u)} textAnchor="middle" fontFamily="'IBM Plex Mono', monospace" fontSize={n2(1.9 * u)} fontWeight={500} fill={INK}>
        N
      </text>
    </g>
  );
});

/**
 * The way past the map for someone using a keyboard: the first thing the Tab
 * key reaches, hidden until it has the focus.
 */
/** The skip link's size on the screen, in pixels: as tall as any tap target of the app (44), its words 18 px. */
const SKIP_PX = { h: 44, w: 132, text: 18, pad: 12 };

/** Where the skip link's box is drawn: its corner in the map's own units, and the map's units per screen pixel. */
export type SkipBox = { x: number; y: number; u: number };

/**
 * "Skip the map": the first stop in the map for a keyboard, unseen until it has focus.
 * Lane 4 (QA3-02, QA3-07): it rests at the top-left of what the picture shows (`origin`: the view's own corner when the map
 * shows only part of the land, a box or a spot). Once it has focus it moves to the top-left of what is on the screen now:
 * the frame's window when the map is zoomed or moved, else the map itself, held below the site's own bar and inside the
 * screen, and placed again when the screen turns or changes size. It is sized in screen pixels, as big as a tap target,
 * whatever the land's size or the zoom. The link stays first in the map, for the keyboard; the picture of it a person sees
 * is drawn last, over the map (`onShown` hands its box to <SkipShown> at the map's end), since an SVG paints in order.
 * (Safari's getScreenCTM inside transformed boxes has not been tried.)
 */
export function SkipLink({ size, onSkip, origin = { x: 0, y: 0 }, onShown }: { size: number; onSkip: () => void; origin?: Point; onShown?: (box: SkipBox | null) => void }) {
  const [el, setEl] = useState<SVGAElement | null>(null);
  const [at, setAt] = useState<{ x: number; y: number; u: number } | null>(null);
  // `reveal`: on focus and when the screen changes size, a map with no room for the link on the screen is brought into
  // sight; never on a scroll, which is the person moving the page (PR 89's read: it trapped the page at the map)
  const place = (a: SVGAElement, reveal = false) => {
    const svg = a.ownerSVGElement;
    const m = svg?.getScreenCTM();
    if (!svg || !m) return;
    const view = svg.closest(".wr-frame-view") ?? svg;
    const win = view.getBoundingClientRect();
    // below the site's own bar (not while the map is full screen, which lies over it), and the whole box on the screen
    const bar = document.documentElement.hasAttribute("data-wr-map-full") ? null : document.querySelector("[data-site-bar], body header.fixed");
    const barBottom = bar ? bar.getBoundingClientRect().bottom : 0;
    // no room for it in what the map shows on the screen (a phone turned with the map below the fold): the map is brought
    // into sight first, and the scroll that makes places it again
    if (reveal && Math.min(win.bottom, window.innerHeight) - Math.max(win.top, barBottom) < SKIP_PX.h + 16) view.scrollIntoView({ block: "nearest" });
    const top = Math.max(win.top, 0, barBottom) + 8;
    const left = Math.max(win.left, 0) + 8;
    const x = Math.max(0, Math.min(left, window.innerWidth - SKIP_PX.w - 8));
    const y = Math.max(0, Math.min(top, window.innerHeight - SKIP_PX.h - 8));
    const corner = new DOMPoint(x, y).matrixTransform(m.inverse());
    setAt({ x: corner.x, y: corner.y, u: 1 / Math.hypot(m.a, m.b) });
  };
  // while it has focus, a screen that turns or changes size, or a page that scrolls, places it again
  useEffect(() => {
    if (!at || !el) return;
    const turned = () => place(el, true);
    // a scroll places it again once a frame at most, and never moves the page itself
    let frame = 0;
    const scrolled = () => {
      if (!frame) frame = requestAnimationFrame(() => {
        frame = 0;
        place(el);
      });
    };
    window.addEventListener("resize", turned);
    window.addEventListener("scroll", scrolled, true);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("resize", turned);
      window.removeEventListener("scroll", scrolled, true);
    };
  }, [!!at, el]); // eslint-disable-line react-hooks/exhaustive-deps
  // at rest it is drawn at the land's name size (unseen); focused, at its screen size
  const box: SkipBox = at ?? { x: origin.x + size * 0.4, y: origin.y + size * 0.4, u: (size * 1.9) / SKIP_PX.h };
  useEffect(() => {
    onShown?.(at ? box : null);
  }, [at?.x, at?.y, at?.u]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <a
      ref={(a) => setEl(a as unknown as SVGAElement | null)}
      className="wr-skip"
      href="#after-the-map"
      aria-label="Skip the map"
      onFocus={(e) => place(e.currentTarget as unknown as SVGAElement, true)}
      onBlur={() => setAt(null)}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onSkip();
      }}
    >
      <SkipPicture box={box} />
    </a>
  );
}

/**
 * The link's box and words, drawn in screen pixels and scaled to the map: words set in the map's own tiny units take
 * Chrome's glyph widths at that tiny size, about 30% wider than at 18 px, and ran past the box (lane 4, PR 86's re-read).
 */
function SkipPicture({ box }: { box: SkipBox }) {
  return (
    <g transform={`translate(${n2(box.x)} ${n2(box.y)}) scale(${box.u})`}>
      <rect x={0} y={0} width={SKIP_PX.w} height={SKIP_PX.h} rx={SKIP_PX.h * 0.2} fill={CREAM} stroke={INK} strokeWidth={1.5} />
      <text x={SKIP_PX.pad} y={SKIP_PX.h / 2} dominantBaseline="central" fontFamily="Newsreader, Georgia, serif" fontSize={SKIP_PX.text} fontWeight={600} fill={INK}>
        Skip the map
      </text>
    </g>
  );
}

/** The focused skip link as a person sees it: drawn last, over the map, where the link is; a click on it skips too. */
export function SkipShown({ box, onSkip }: { box: SkipBox | null; onSkip: () => void }) {
  if (!box) return null;
  return (
    <g data-wr-skip-shown="" aria-hidden="true" style={{ cursor: "pointer" }} onPointerDown={(e) => e.preventDefault()} onClick={(e) => {
        e.stopPropagation();
        onSkip();
      }}>
      <SkipPicture box={box} />
    </g>
  );
}
