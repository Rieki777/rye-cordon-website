/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The nine layer glyphs: one small drawing for each layer of a food forest,
 * seen from above, each with its own outline so they tell apart at phone
 * size and in ink. 1 a scalloped crown, 2 a plain round crown with blossom or
 * fruit, 3 a tight cluster of rounds, 4 a rosette of leaves, 5 a speckled low
 * patch, 6 a few narrow leaves around a warm root heart, 7 a spiral around a
 * pole, 8 a few capped mushrooms, 9 a lily pad with a notch. Plain shapes
 * only, no filters, and every number is in meters.
 */

import type { ReactNode } from "react";
import type { Layer, Season } from "@shared/wedding/types";
import { BARE, INK, ROOT_HEART, WATER, blobPath, n2, shade } from "./palette";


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
  /** a name for the shapes' random wobble, so a patch looks the same each render */
  seed: string;
}

const dots = (pts: { x: number; y: number }[]) => pts.map((p) => `M${n2(p.x)} ${n2(p.y)}h0`).join("");

export function layerGlyph(g: GlyphProps): ReactNode {
  const { layer, cx, cy, r, u, ink, later, season, base, rnd } = g;
  const bare = !ink && base === null;
  const main = ink ? "#ffffff" : bare ? BARE : shade(base as string, (rnd() - 0.5) * 0.18);
  const light = ink ? "#ffffff" : shade(main, 0.24);
  const edge = ink ? INK : bare ? BARE : shade(main, -0.3);
  const fo = ink ? 1 : bare ? 0.2 : later ? 0.55 : 0.9;
  const eo = ink ? 1 : bare ? 0.5 : later ? 0.9 : 0.5;
  const sw = n2(ink ? 0.2 * u : Math.max(0.08 * u, r * 0.05));
  const fine = n2(sw * 0.6);
  const dash = later ? `${n2(r * 0.4)} ${n2(r * 0.3)}` : undefined;
  const at = (a: number, d: number) => ({ x: cx + Math.cos(a) * d, y: cy + Math.sin(a) * d });
  const spin = rnd() * Math.PI * 2;
  let body: ReactNode = null;

  switch (layer) {
    case 1: {
      // a big layered crown: a scalloped edge, a lighter second ring, a trunk dot
      const lobes = 7;
      body = (
        <>
          {Array.from({ length: lobes }, (_, i) => {
            const p = at(spin + (i / lobes) * Math.PI * 2, r * 0.64);
            return <circle key={i} cx={n2(p.x)} cy={n2(p.y)} r={n2(r * 0.38)} fill={main} fillOpacity={fo} stroke={edge} strokeOpacity={eo} strokeWidth={sw} strokeDasharray={dash} />;
          })}
          <circle cx={n2(cx)} cy={n2(cy)} r={n2(r * 0.7)} fill={main} fillOpacity={fo} />
          <circle cx={n2(cx)} cy={n2(cy)} r={n2(r * 0.46)} fill={ink ? "none" : light} fillOpacity={ink ? 1 : 0.55} stroke={ink ? INK : "none"} strokeOpacity={0.7} strokeWidth={fine} />
          <circle cx={n2(cx)} cy={n2(cy)} r={n2(Math.max(r * 0.09, 0.1 * u))} fill={edge} opacity={bare ? 0.6 : 0.85} />
        </>
      );
      break;
    }
    case 2: {
      // a smaller plain round crown, with blossom or fruit in season
      const spots = Array.from({ length: 4 }, () => at(rnd() * Math.PI * 2, Math.sqrt(rnd()) * r * 0.62));
      body = (
        <>
          <circle cx={n2(cx)} cy={n2(cy)} r={n2(r * 0.94)} fill={main} fillOpacity={fo} stroke={edge} strokeOpacity={eo} strokeWidth={sw} strokeDasharray={dash} />
          {!ink && <circle cx={n2(cx - r * 0.2)} cy={n2(cy - r * 0.2)} r={n2(r * 0.56)} fill={light} opacity={bare ? 0.1 : 0.5} />}
          {ink && <path d={`M${n2(cx - r * 0.5)} ${n2(cy - r * 0.1)}a${n2(r * 0.52)} ${n2(r * 0.52)} 0 0 1 ${n2(r * 0.5)} ${n2(-r * 0.5)}`} fill="none" stroke={INK} strokeWidth={fine} opacity={0.7} strokeLinecap="round" />}
          {(g.dot || ink) && !bare && (
            <path d={dots(spots)} stroke={ink ? INK : g.dot} strokeWidth={n2(Math.max(0.3 * u, Math.min(0.75 * u, r * 0.26)))} strokeLinecap="round" fill="none" />
          )}
        </>
      );
      break;
    }
    case 3: {
      // a shrub: a tight cluster of small rounds
      const cells = [{ x: cx, y: cy, k: 0.42 }, ...Array.from({ length: 5 }, (_, i) => ({ ...at(spin + (i / 5) * Math.PI * 2 + (rnd() - 0.5) * 0.3, r * 0.56), k: 0.34 + rnd() * 0.06 }))];
      body = (
        <>
          {cells.map((c, i) => (
            <circle key={i} cx={n2(c.x)} cy={n2(c.y)} r={n2(r * c.k * 1.18)} fill={i === 0 ? light : main} fillOpacity={fo} stroke={edge} strokeOpacity={eo} strokeWidth={sw} strokeDasharray={dash} />
          ))}
        </>
      );
      break;
    }
    case 4: {
      // an herb: a rosette of leaves round an open middle
      const n = 8;
      body = (
        <>
          {Array.from({ length: n }, (_, i) => {
            const a = spin + (i / n) * Math.PI * 2;
            const p = at(a, r * 0.52);
            return <ellipse key={i} cx={n2(p.x)} cy={n2(p.y)} rx={n2(r * 0.5)} ry={n2(r * 0.2)} transform={`rotate(${n2((a * 180) / Math.PI)} ${n2(p.x)} ${n2(p.y)})`} fill={i % 2 ? light : main} fillOpacity={fo} stroke={edge} strokeOpacity={eo} strokeWidth={fine} strokeDasharray={dash} />;
          })}
          <circle cx={n2(cx)} cy={n2(cy)} r={n2(r * 0.12)} fill={edge} opacity={0.7} />
        </>
      );
      break;
    }
    case 5: {
      // ground cover: a low speckled patch with a wobbly edge
      const speck = Array.from({ length: 9 }, () => at(rnd() * Math.PI * 2, Math.sqrt(rnd()) * r * 0.7));
      const speck2 = Array.from({ length: 6 }, () => at(rnd() * Math.PI * 2, Math.sqrt(rnd()) * r * 0.7));
      body = (
        <>
          <path d={blobPath(cx, cy, r * 0.98, r * 0.78, g.seed, 0.16, 12)} fill={main} fillOpacity={ink ? 0 : fo * 0.62} stroke={edge} strokeOpacity={ink ? 1 : eo} strokeWidth={fine} strokeDasharray={ink ? `${n2(r * 0.25)} ${n2(r * 0.18)}` : dash} />
          <path d={dots(speck)} stroke={ink ? INK : shade(main, -0.25)} strokeWidth={n2(Math.max(0.2 * u, r * 0.13))} strokeLinecap="round" fill="none" opacity={bare ? 0.5 : 0.9} />
          {!ink && <path d={dots(speck2)} stroke={light} strokeWidth={n2(Math.max(0.18 * u, r * 0.11))} strokeLinecap="round" fill="none" opacity={0.95} />}
        </>
      );
      break;
    }
    case 6: {
      // a root: a few narrow leaves round a warm heart
      const heart = ink ? INK : bare ? BARE : ROOT_HEART;
      body = (
        <>
          {Array.from({ length: 4 }, (_, i) => {
            const a = spin + (i / 4) * Math.PI * 2;
            const p = at(a, r * 0.56);
            return <ellipse key={i} cx={n2(p.x)} cy={n2(p.y)} rx={n2(r * 0.48)} ry={n2(r * 0.14)} transform={`rotate(${n2((a * 180) / Math.PI)} ${n2(p.x)} ${n2(p.y)})`} fill={main} fillOpacity={fo} stroke={edge} strokeOpacity={eo} strokeWidth={fine} strokeDasharray={dash} />;
          })}
          <circle cx={n2(cx)} cy={n2(cy)} r={n2(r * 0.34)} fill={heart} fillOpacity={bare ? 0.35 : later ? 0.7 : 1} stroke={ink ? INK : shade(ROOT_HEART, -0.35)} strokeWidth={fine} strokeOpacity={bare ? 0.5 : 0.8} />
        </>
      );
      break;
    }
    case 7: {
      // a vine: a spiral tendril round a pole
      let d = "";
      const turns = 2.1;
      const steps = 30;
      const leaves: { x: number; y: number }[] = [];
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const p = at(spin + t * turns * Math.PI * 2, r * (0.14 + 0.84 * t));
        d += `${i ? "L" : "M"}${n2(p.x)} ${n2(p.y)}`;
        if (i > 4 && i % 6 === 0) leaves.push(p);
      }
      const stem = ink ? INK : bare ? BARE : edge;
      body = (
        <>
          {!ink && <circle cx={n2(cx)} cy={n2(cy)} r={n2(r)} fill={main} opacity={bare ? 0.08 : 0.2} />}
          <path d={d} fill="none" stroke={stem} strokeWidth={n2(Math.max(0.12 * u, r * 0.1))} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={dash} opacity={ink ? 1 : bare ? 0.7 : 0.9} />
          {leaves.map((p, i) => (
            <circle key={i} cx={n2(p.x)} cy={n2(p.y)} r={n2(r * 0.15)} fill={ink ? "#ffffff" : light} fillOpacity={bare ? 0.2 : 1} stroke={edge} strokeOpacity={eo} strokeWidth={fine} />
          ))}
          <circle cx={n2(cx)} cy={n2(cy)} r={n2(Math.max(r * 0.13, 0.12 * u))} fill={ink ? INK : "#6b4a2b"} />
        </>
      );
      break;
    }
    case 8: {
      // mushrooms: a few capped rounds, spotted
      const caps = [
        { x: -0.34, y: 0.1, k: 0.46 },
        { x: 0.3, y: -0.16, k: 0.52 },
        { x: 0.1, y: 0.5, k: 0.34 },
      ];
      body = (
        <>
          {caps.map((c, i) => {
            const x = cx + c.x * r;
            const y = cy + c.y * r;
            const rr = r * c.k;
            return (
              <g key={i}>
                <circle cx={n2(x)} cy={n2(y)} r={n2(rr)} fill={i === 1 ? light : main} fillOpacity={fo} stroke={ink ? INK : bare ? BARE : "#8a6a3c"} strokeOpacity={ink ? 1 : 0.8} strokeWidth={sw} strokeDasharray={dash} />
                <circle cx={n2(x)} cy={n2(y)} r={n2(rr * 0.26)} fill={ink ? INK : bare ? BARE : "#8a6a3c"} opacity={0.85} />
                {!ink && rr > 0.5 * u && <path d={dots([{ x: x - rr * 0.5, y: y - rr * 0.1 }, { x: x + rr * 0.1, y: y + rr * 0.52 }, { x: x + rr * 0.5, y: y - rr * 0.3 }])} stroke="#fffaf0" strokeWidth={n2(Math.max(0.14 * u, rr * 0.16))} strokeLinecap="round" fill="none" opacity={0.9} />}
              </g>
            );
          })}
        </>
      );
      break;
    }
    case 9:
    default: {
      // a water plant: a lily pad with a notch, on a ring of water
      const a0 = spin;
      const notch = 0.6;
      const pr = r * 0.88;
      const s = at(a0, pr);
      const e = { x: cx + Math.cos(a0 + Math.PI * 2 - notch) * pr, y: cy + Math.sin(a0 + Math.PI * 2 - notch) * pr };
      const vein = at(a0 + Math.PI, pr * 0.8);
      body = (
        <>
          {ink ? (
            <circle cx={n2(cx)} cy={n2(cy)} r={n2(r * 1.05)} fill="none" stroke={INK} strokeWidth={fine} strokeDasharray={`${n2(r * 0.22)} ${n2(r * 0.16)}`} opacity={0.7} />
          ) : (
            <circle cx={n2(cx)} cy={n2(cy)} r={n2(r * 1.05)} fill={season === "winter" ? WATER.ice : WATER.shallow} opacity={0.55} />
          )}
          <path d={`M${n2(cx)} ${n2(cy)}L${n2(s.x)} ${n2(s.y)}A${n2(pr)} ${n2(pr)} 0 1 1 ${n2(e.x)} ${n2(e.y)}Z`} fill={main} fillOpacity={fo} stroke={edge} strokeOpacity={eo} strokeWidth={sw} strokeLinejoin="round" strokeDasharray={dash} />
          <path d={`M${n2(cx)} ${n2(cy)}L${n2(vein.x)} ${n2(vein.y)}`} stroke={edge} strokeWidth={fine} opacity={0.5} fill="none" />
          {!ink && !bare && <circle cx={n2(cx + Math.cos(a0 + Math.PI) * pr * 0.25)} cy={n2(cy + Math.sin(a0 + Math.PI) * pr * 0.25)} r={n2(r * 0.16)} fill="#f7f1e3" stroke="#d8a8b5" strokeWidth={fine} />}
        </>
      );
    }
  }
  return (
    <g className="wr-mark" data-layer={layer}>
      {body}
    </g>
  );
}
