/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The nine layer glyphs: one small painting for each layer of a food forest,
 * seen from above, each with its own outline so they tell apart at phone
 * size and in ink. 1 a tall crown with a trunk, 2 a low crown dotted with
 * blossom or fruit, 3 a bushy shrub of a few clumps, 4 a rosette of leaves,
 * 5 a low speckled mat, 6 feathery leaves round a warm root, 7 a vine
 * winding round its pole, 8 a huddle of mushroom caps, 9 a lily pad on
 * water. Painted from the atlas when the art has arrived, in plain shapes
 * until then and in ink. Every number is in meters.
 */

import type { ReactNode } from "react";
import type { Layer, Season } from "@shared/wedding/types";
import { BARE, INK, ROOT_HEART, SEPIA, WATER, mix, n2, shade } from "./palette";
import { dab, dotsPath, scatter } from "./paint";
import { crown, tone } from "./crowns";
import { anyOf, named, painted, type Art } from "./sprites";

export interface GlyphProps {
  layer: Layer;
  cx: number;
  cy: number;
  /** half the drawn width, in meters */
  r: number;
  /** a hundredth of the land's larger side, for fine lines */
  u: number;
  ink: boolean;
  later: boolean;
  season: Season;
  /** the leaf color this season, or null when a deciduous plant stands bare */
  base: string | null;
  /** blossom or fruit color to dot a low tree with, already chosen for the season */
  dot?: string;
  rnd: () => number;
  /** the stream for what changes with the season (tone, painting), so the shapes keep to `rnd` alone; `rnd` when left out */
  paint?: () => number;
  /** a name for the shapes' random wobble, so a patch looks the same each render */
  seed: string;
  art?: Art | null;
  conifer?: boolean;
  /** the plant's name and label, lower case, to find its own painting */
  words?: string;
  blossom?: string;
  fruit?: string;
}

const KIND: Partial<Record<Layer, string>> = { 4: "herb", 5: "cover", 6: "root", 7: "vine", 8: "mushroom", 9: "wet" };
const WET_WORDS: [RegExp, string][] = [
  [/reed|cattail|rush|sedge|bulrush/, "wet.reeds"],
  [/iris|flag/, "wet.iris"],
  [/cress|taro|arrowhead/, "wet.cress"],
  [/lotus/, "wet.lotus"],
];

/** One leaf from the middle outward: a pointed oval, as a path. */
function leafPath(cx: number, cy: number, a: number, from: number, to: number, wide: number): string {
  const x0 = cx + Math.cos(a) * from;
  const y0 = cy + Math.sin(a) * from;
  const x1 = cx + Math.cos(a) * to;
  const y1 = cy + Math.sin(a) * to;
  const mx = (x0 + x1) / 2;
  const my = (y0 + y1) / 2;
  const nx = -Math.sin(a) * wide;
  const ny = Math.cos(a) * wide;
  return `M${n2(x0)} ${n2(y0)}Q${n2(mx + nx)} ${n2(my + ny)} ${n2(x1)} ${n2(y1)}Q${n2(mx - nx)} ${n2(my - ny)} ${n2(x0)} ${n2(y0)}Z`;
}

export function layerGlyph(g: GlyphProps): ReactNode {
  const { layer, cx, cy, r, u, ink, later, season, base, rnd, art } = g;
  const paint = g.paint ?? rnd;

  // the three woody layers are crowns: tall, low, and bushy
  if (layer <= 3) {
    const trunk = layer === 1 && !ink && base !== null ? <circle cx={n2(cx)} cy={n2(cy)} r={n2(Math.max(r * 0.07, 0.1 * u))} fill={SEPIA} opacity={0.7} /> : null;
    const sparse = layer === 2 && ink ? <path d={dotsPath(scatter(cx, cy, r, rnd, 4, 0.55))} stroke={INK} strokeWidth={n2(Math.max(0.26 * u, Math.min(0.6 * u, r * 0.2)))} strokeLinecap="round" fill="none" /> : null;
    return crown({
      cx,
      cy,
      r: layer === 1 ? r : r * 0.96,
      u,
      rnd,
      paint: g.paint,
      geo: g.paint && !ink ? g.seed : undefined,
      season,
      ink,
      later,
      leaf: base,
      shrub: layer === 3,
      conifer: g.conifer,
      blossom: g.blossom ?? (layer === 2 && season === "spring" ? g.dot : undefined),
      fruit: g.fruit ?? (layer === 2 && season !== "spring" ? g.dot : undefined),
      art,
      layer,
      extra: trunk ?? sparse,
    });
  }

  const bare = !ink && base === null;
  const mark = { className: "wr-mark", "data-layer": layer, "data-r": n2(r) };
  const dash = later ? `${n2(r * 0.4)} ${n2(r * 0.3)}` : undefined;

  /* ---- painted from the atlas ---- */
  if (art && !ink && !bare) {
    const kind = KIND[layer] as string;
    const words = g.words ?? "";
    let name = named(art, kind, words);
    if (!name && layer === 9) name = WET_WORDS.find(([re]) => re.test(words))?.[1] ?? "wet.lily";
    if (!name) name = anyOf(art, kind, paint);
    if (name && art.cut[name]) {
      // no two neighbors alike: each is turned its own way
      if (!later) return painted(art, name, cx, cy, { size: r * 2.3, turn: Math.floor(rnd() * 4), ...mark });
      return (
        <g {...mark}>
          {painted(art, name, cx, cy, { size: r * 2.3, opacity: 0.55 })}
          <circle cx={n2(cx)} cy={n2(cy)} r={n2(r)} fill="none" stroke={SEPIA} strokeOpacity={0.8} strokeWidth={n2(Math.max(0.1 * u, r * 0.05))} strokeDasharray={dash} />
        </g>
      );
    }
  }

  /* ---- plain shapes, and ink ---- */
  const main = ink ? "#ffffff" : bare ? BARE : tone(base as string, paint);
  const light = ink ? "#ffffff" : shade(main, 0.26);
  const edge = ink ? INK : bare ? BARE : mix(shade(main, -0.34), SEPIA, 0.35);
  const fo = ink ? 1 : bare ? 0.2 : later ? 0.55 : 0.9;
  const eo = ink ? 1 : bare ? 0.5 : later ? 0.9 : 0.6;
  const sw = n2(ink ? Math.max(0.12 * u, Math.min(0.2 * u, r * 0.07)) : Math.max(0.08 * u, r * 0.05));
  const fine = n2(sw * 0.7);
  const at = (a: number, d: number) => ({ x: cx + Math.cos(a) * d, y: cy + Math.sin(a) * d });
  const spin = rnd() * Math.PI * 2;
  let body: ReactNode = null;

  switch (layer) {
    case 4: {
      // an herb: a rosette of pointed leaves
      const n = 8;
      let a = "";
      let b = "";
      for (let i = 0; i < n; i++) {
        const ang = spin + ((i + (rnd() - 0.5) * 0.3) / n) * Math.PI * 2;
        const d = leafPath(cx, cy, ang, r * 0.08, r * (0.82 + rnd() * 0.2), r * (0.2 + rnd() * 0.08));
        if (i % 2) b += d;
        else a += d;
      }
      body = (
        <>
          <path d={a} fill={main} fillOpacity={fo} stroke={edge} strokeOpacity={eo} strokeWidth={fine} strokeLinejoin="round" strokeDasharray={dash} />
          <path d={b} fill={light} fillOpacity={fo} stroke={edge} strokeOpacity={eo} strokeWidth={fine} strokeLinejoin="round" strokeDasharray={dash} />
          <circle cx={n2(cx)} cy={n2(cy)} r={n2(r * 0.13)} fill={!ink && g.dot && !bare ? g.dot : edge} opacity={ink ? 1 : 0.85} />
        </>
      );
      break;
    }
    case 5: {
      // ground cover: a low mat with a wandering edge, speckled
      body = (
        <>
          <path d={dab(cx, cy, r * 1.0, r * 0.82, rnd, 11, 0.2)} fill={main} fillOpacity={ink ? 1 : fo * 0.7} stroke={edge} strokeOpacity={eo} strokeWidth={fine} strokeDasharray={ink ? `${n2(r * 0.25)} ${n2(r * 0.18)}` : dash} />
          <path d={dotsPath(scatter(cx, cy, r, rnd, 9, 0.7))} stroke={ink ? INK : shade(main, -0.28)} strokeWidth={n2(Math.max(0.2 * u, r * 0.13))} strokeLinecap="round" fill="none" opacity={bare ? 0.5 : 0.9} />
          {!ink && <path d={dotsPath(scatter(cx, cy, r, rnd, 6, 0.7))} stroke={g.dot && !bare ? g.dot : light} strokeWidth={n2(Math.max(0.18 * u, r * 0.12))} strokeLinecap="round" fill="none" opacity={0.95} />}
        </>
      );
      break;
    }
    case 6: {
      // a root: a few feathery leaves round a warm heart
      const heart = ink ? "#ffffff" : bare ? BARE : ROOT_HEART;
      let d = "";
      for (let i = 0; i < 5; i++) {
        const ang = spin + ((i + (rnd() - 0.5) * 0.3) / 5) * Math.PI * 2;
        d += leafPath(cx, cy, ang, r * 0.2, r * (0.9 + rnd() * 0.15), r * 0.13);
      }
      body = (
        <>
          <path d={d} fill={main} fillOpacity={fo} stroke={edge} strokeOpacity={eo} strokeWidth={fine} strokeLinejoin="round" strokeDasharray={dash} />
          <circle cx={n2(cx)} cy={n2(cy)} r={n2(r * 0.34)} fill={heart} fillOpacity={bare ? 0.35 : later ? 0.7 : 1} stroke={ink ? INK : shade(ROOT_HEART, -0.35)} strokeWidth={ink ? sw : fine} strokeOpacity={bare ? 0.5 : 0.85} />
          {ink && <circle cx={n2(cx)} cy={n2(cy)} r={n2(r * 0.12)} fill={INK} />}
        </>
      );
      break;
    }
    case 7: {
      // a vine: a tendril winding out from its pole, with leaves along it
      let d = "";
      const turns = 1.9;
      const steps = 26;
      let leaves = "";
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const ang = spin + t * turns * Math.PI * 2;
        const p = at(ang, r * (0.2 + 0.74 * t));
        d += `${i ? "L" : "M"}${n2(p.x)} ${n2(p.y)}`;
        if (i > 3 && i % 4 === 0) leaves += leafPath(p.x, p.y, ang + (i % 8 ? 0.5 : -0.5), 0, r * 0.34, r * 0.13);
      }
      const stem = ink ? INK : bare ? BARE : mix(edge, "#6b4a2b", 0.4);
      body = (
        <>
          {!ink && <circle cx={n2(cx)} cy={n2(cy)} r={n2(r)} fill={main} opacity={bare ? 0.08 : 0.16} />}
          <path d={d} fill="none" stroke={stem} strokeWidth={n2(Math.max(0.12 * u, r * 0.08))} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={dash} opacity={ink ? 1 : bare ? 0.7 : 0.9} />
          {!bare && <path d={leaves} fill={ink ? "#ffffff" : main} fillOpacity={fo} stroke={edge} strokeOpacity={eo} strokeWidth={fine} strokeLinejoin="round" />}
          <circle cx={n2(cx)} cy={n2(cy)} r={n2(Math.max(r * 0.17, 0.14 * u))} fill={ink ? INK : "#c9a06b"} stroke={ink ? INK : "#6b4a2b"} strokeWidth={fine} />
        </>
      );
      break;
    }
    case 8: {
      // mushrooms: a huddle of round caps, each with a paler crown
      const caps = [
        { x: -0.36, y: 0.08, k: 0.46 },
        { x: 0.3, y: -0.2, k: 0.54 },
        { x: 0.12, y: 0.5, k: 0.36 },
      ];
      const rim = ink ? INK : bare ? BARE : "#7a5230";
      body = (
        <>
          {caps.map((c, i) => {
            const x = cx + c.x * r;
            const y = cy + c.y * r;
            const rr = r * c.k;
            return (
              <g key={i}>
                <path d={dab(x, y, rr, rr * 0.94, rnd, 7, 0.08)} fill={i === 1 ? light : main} fillOpacity={fo} stroke={rim} strokeOpacity={ink ? 1 : 0.8} strokeWidth={sw} strokeDasharray={dash} />
                <circle cx={n2(x - rr * 0.1)} cy={n2(y - rr * 0.1)} r={n2(rr * 0.3)} fill={ink ? INK : shade(main, -0.2)} opacity={ink ? 1 : 0.6} />
              </g>
            );
          })}
        </>
      );
      break;
    }
    case 9:
    default: {
      // a water plant: a lily pad with a notch, on a little water
      const notch = 0.6;
      const pr = r * 0.86;
      const s = at(spin, pr);
      const e = at(spin + Math.PI * 2 - notch, pr);
      const vein = at(spin + Math.PI, pr * 0.8);
      const bloom = at(spin + Math.PI, pr * 0.25);
      body = (
        <>
          {ink ? (
            <path d={dab(cx, cy, r * 1.06, r * 1.0, rnd, 9, 0.1)} fill="none" stroke={INK} strokeWidth={fine} strokeDasharray={`${n2(r * 0.22)} ${n2(r * 0.16)}`} opacity={0.7} />
          ) : (
            <path d={dab(cx, cy, r * 1.08, r * 1.02, rnd, 9, 0.1)} fill={season === "winter" ? WATER.ice : WATER.shallow} opacity={0.6} />
          )}
          <path d={`M${n2(cx)} ${n2(cy)}L${n2(s.x)} ${n2(s.y)}A${n2(pr)} ${n2(pr)} 0 1 1 ${n2(e.x)} ${n2(e.y)}Z`} fill={main} fillOpacity={fo} stroke={edge} strokeOpacity={eo} strokeWidth={sw} strokeLinejoin="round" strokeDasharray={dash} />
          <path d={`M${n2(cx)} ${n2(cy)}L${n2(vein.x)} ${n2(vein.y)}`} stroke={edge} strokeWidth={fine} opacity={0.5} fill="none" />
          {!ink && !bare && <circle cx={n2(bloom.x)} cy={n2(bloom.y)} r={n2(r * 0.17)} fill="#f7f1e3" stroke="#d8a8b5" strokeWidth={fine} />}
        </>
      );
    }
  }
  return <g {...mark}>{body}</g>;
}
