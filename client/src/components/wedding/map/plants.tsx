/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The ground and the plants of the map. Every crown is two or three plain
 * shapes (a main disc, a lighter offset disc, a few dots for blossom or
 * fruit), tinted a little differently from a seeded stream, so a forest has
 * a painted feel with no filters. Each item is its own memoized component:
 * moving one tree redraws only that tree.
 */

import { memo, useId, type ReactNode } from "react";
import { crownAt, plantPoints } from "@shared/wedding/geometry";
import { plantById } from "@shared/wedding/plants";
import type { Item, Season, Years } from "@shared/wedding/types";
import { larger } from "./model";
import { AUTUMN_DEFAULTS, BARE, GROUND, INK, LAYER_LEAF, ROLE_LEAF, mix, n2, rng, shade } from "./palette";
import { layerGlyph } from "./glyphs";

export interface Env {
  season: Season;
  ink: boolean;
  w: number;
  d: number;
}

/** Two items are the same drawing when everything that changes the picture matches. */
export function sameItem(a: Item, b: Item): boolean {
  return (
    a === b ||
    (a.id === b.id &&
      a.role === b.role &&
      a.plantId === b.plantId &&
      a.qty === b.qty &&
      a.when === b.when &&
      a.at?.x === b.at?.x &&
      a.at?.y === b.at?.y &&
      a.row?.x === b.row?.x &&
      a.row?.y === b.row?.y &&
      a.area?.w === b.area?.w &&
      a.area?.h === b.area?.h &&
      a.custom?.name === b.custom?.name &&
      a.custom?.crownM === b.custom?.crownM &&
      a.layer === b.layer &&
      a.label === b.label &&
      samePath(a.path, b.path))
  );
}

const samePath = (a: Item["path"], b: Item["path"]) => a === b || (!!a && !!b && a.length === b.length && a.every((p, i) => p.x === b[i].x && p.y === b[i].y));

/** A picture laid under the ground, in meters. */
export interface GroundPic {
  src: string;
  x: number;
  y: number;
  w: number;
  h: number;
  opacity: number;
}

/* ---------------- the ground ---------------- */

export const Ground = memo(function Ground({ season, ink, w, d, pic }: Env & { pic?: GroundPic }) {
  const L = larger(w, d);
  const grain = `wrg${useId().replace(/\W/g, "")}`;
  const g = GROUND[season];
  const washes: ReactNode[] = [];
  if (!ink) {
    const rnd = rng(`ground:${w}x${d}`);
    const count = Math.max(6, Math.min(18, Math.round((w * d) / 700)));
    for (let i = 0; i < count; i++) {
      const cx = rnd() * w;
      const cy = rnd() * d;
      const rx = L * (0.08 + rnd() * 0.1);
      const ry = rx * (0.55 + rnd() * 0.3);
      const rot = n2(rnd() * 180);
      const tone = rnd() < 0.62 ? g.wash : g.light;
      const t = `rotate(${rot} ${n2(cx)} ${n2(cy)})`;
      washes.push(
        <g key={i} transform={t} fill={tone}>
          <ellipse cx={n2(cx)} cy={n2(cy)} rx={n2(rx)} ry={n2(ry)} opacity={0.16} />
          <ellipse cx={n2(cx)} cy={n2(cy)} rx={n2(rx * 0.78)} ry={n2(ry * 0.78)} opacity={0.2} />
          <ellipse cx={n2(cx)} cy={n2(cy)} rx={n2(rx * 0.5)} ry={n2(ry * 0.5)} opacity={0.24} />
        </g>,
      );
    }
  }
  const pat = L * 0.07;
  const paint = (
    <>
      {washes}
      {!ink && (
        <>
          <defs>
            <pattern id={grain} width={pat} height={pat} patternUnits="userSpaceOnUse">
              {[0, 1, 2, 3, 4, 5].map((i) => {
                const r = rng(`grain:${i}`);
                return <circle key={i} cx={n2(r() * pat)} cy={n2(r() * pat)} r={n2(L * 0.0022)} fill={season === "winter" ? "#ffffff" : g.wash} opacity={0.5} />;
              })}
            </pattern>
          </defs>
          <rect width={w} height={d} fill={`url(#${grain})`} />
        </>
      )}
    </>
  );
  return (
    <g pointerEvents="none">
      <rect width={w} height={d} fill={ink ? "#ffffff" : g.base} />
      {pic && (
        <image
          className="wr-ground-picture"
          href={pic.src}
          x={n2(pic.x)}
          y={n2(pic.y)}
          width={n2(pic.w)}
          height={n2(pic.h)}
          opacity={ink ? Math.min(pic.opacity, 0.35) : pic.opacity}
          preserveAspectRatio="none"
        />
      )}
      {/* with a picture underneath, the painted wash is turned down so the photo reads clearly */}
      {pic ? <g opacity={0.3}>{paint}</g> : paint}
      <rect
        x={n2(L * 0.002)}
        y={n2(L * 0.002)}
        width={n2(w - L * 0.004)}
        height={n2(d - L * 0.004)}
        fill="none"
        stroke={ink ? INK : "#a8946a"}
        strokeWidth={n2(L * (ink ? 0.0035 : 0.0028))}
        strokeDasharray={ink ? undefined : `${n2(L * 0.01)} ${n2(L * 0.008)}`}
        opacity={ink ? 1 : 0.55}
      />
    </g>
  );
});

/* ---------------- plants ---------------- */

interface PlantProps extends Env {
  item: Item;
  years: Years;
}

/** The leaf color for one plant this season, or null when a deciduous plant stands bare. */
function leafFor(leaf: string, evergreen: boolean, autumn: string | undefined, small: boolean, season: Season, rnd: () => number): string | null {
  switch (season) {
    case "spring":
      return evergreen ? leaf : mix(leaf, "#b8d870", 0.28);
    case "summer":
      return leaf;
    case "autumn":
      if (evergreen) return mix(leaf, "#6b5d3a", 0.14);
      if (autumn) return autumn;
      return small ? mix(leaf, "#b79a55", 0.5) : AUTUMN_DEFAULTS[Math.floor(rnd() * AUTUMN_DEFAULTS.length)];
    case "winter":
      return evergreen ? mix(leaf, "#9db0a0", 0.12) : null;
  }
}

const dotsPath = (pts: { x: number; y: number }[]) => pts.map((p) => `M${n2(p.x)} ${n2(p.y)}h0`).join("");

export const PlantMarks = memo(
  function PlantMarks({ item, season, years, ink, w, d }: PlantProps) {
    const L = larger(w, d);
    const u = L / 100;
    const plant = plantById(item.plantId);
    const pts = plantPoints(item);
    const nominal = Math.max(crownAt(item, years), L * (item.role === "layer-plant" ? 0.024 : 0.0125));
    const isLayer = item.role === "layer-plant" && !!item.layer;
    const leaf = plant?.colors.leaf ?? (isLayer ? LAYER_LEAF[item.layer!] : undefined) ?? ROLE_LEAF[item.role] ?? "#5f8a45";
    // mushrooms have no leaf to lose
    const evergreen = plant?.evergreen ?? (isLayer && item.layer === 8);
    const small = nominal < 2.5 * u;
    const later = item.when === "later";
    const many = pts.length > 1;
    const blossomHere = !ink && plant?.colors.blossom && plant.colors.blossomSeason === season ? plant.colors.blossom : undefined;
    const fruitHere = !ink && plant?.colors.fruit && plant.colors.fruitSeason === season ? plant.colors.fruit : undefined;
    const marks: ReactNode[] = [];

    pts.forEach((p, i) => {
      const rnd = rng(`${item.id}:${i}`);
      const r = (nominal * (many ? 0.84 + rnd() * 0.32 : 1)) / 2;
      const base = leafFor(leaf, evergreen, plant?.colors.autumn, small, season, rnd);
      const key = i;

      if (isLayer) {
        const dot = blossomHere ?? fruitHere ?? (plant ? undefined : season === "spring" ? "#f6d9e4" : season === "summer" || season === "autumn" ? "#d0663f" : undefined);
        marks.push(<g key={key}>{layerGlyph({ layer: item.layer!, cx: p.x, cy: p.y, r, u, ink, later, season, base, dot, rnd, seed: `${item.id}:${i}` })}</g>);
        return;
      }

      if (ink) {
        marks.push(
          <g key={key}>
            <circle className="wr-mark" cx={n2(p.x)} cy={n2(p.y)} r={n2(r)} fill="#ffffff" stroke={INK} strokeWidth={n2(0.2 * u)} strokeDasharray={later ? `${n2(r * 0.4)} ${n2(r * 0.3)}` : undefined} />
            {r > 1.3 * u && <circle cx={n2(p.x)} cy={n2(p.y)} r={n2(r * 0.55)} fill="none" stroke={INK} strokeWidth={n2(0.1 * u)} opacity={0.6} />}
            {evergreen && <circle cx={n2(p.x)} cy={n2(p.y)} r={n2(Math.max(0.28 * u, r * 0.16))} fill={INK} />}
          </g>,
        );
        return;
      }

      if (base === null) {
        // a bare winter tree: a faint crown and a few pale branches
        const spokes = r < 0.9 * u ? 3 : 5;
        let dd = "";
        for (let k = 0; k < spokes; k++) {
          const a = (k / spokes) * Math.PI * 2 + rnd() * 0.9;
          const len = r * (0.72 + rnd() * 0.3);
          const ex = p.x + Math.cos(a) * len;
          const ey = p.y + Math.sin(a) * len;
          dd += `M${n2(p.x)} ${n2(p.y)}L${n2(ex)} ${n2(ey)}`;
          if (r >= 1.3 * u) {
            const fx = p.x + Math.cos(a) * len * 0.62;
            const fy = p.y + Math.sin(a) * len * 0.62;
            for (const turn of [-0.55, 0.55]) {
              dd += `M${n2(fx)} ${n2(fy)}L${n2(fx + Math.cos(a + turn) * len * 0.42)} ${n2(fy + Math.sin(a + turn) * len * 0.42)}`;
            }
          }
        }
        marks.push(
          <g key={key} opacity={later ? 0.6 : 1}>
            <circle className="wr-mark" cx={n2(p.x)} cy={n2(p.y)} r={n2(r)} fill={BARE} opacity={0.16} stroke={BARE} strokeOpacity={0.45} strokeWidth={n2(0.1 * u)} strokeDasharray={later ? `${n2(r * 0.35)} ${n2(r * 0.25)}` : undefined} />
            <path d={dd} fill="none" stroke="#8f8470" strokeWidth={n2(Math.max(0.15 * u, r * 0.045))} strokeLinecap="round" opacity={0.85} />
          </g>,
        );
        return;
      }

      const main = shade(base, (rnd() - 0.5) * 0.18);
      const light = shade(main, 0.24);
      const edge = shade(main, -0.3);
      const a = rnd() * Math.PI * 2;
      const off = r * 0.22;
      const dots: ReactNode[] = [];
      const spread = (n: number) =>
        Array.from({ length: n }, () => {
          const ang = rnd() * Math.PI * 2;
          const rr = Math.sqrt(rnd()) * r * 0.72;
          return { x: p.x + Math.cos(ang) * rr, y: p.y + Math.sin(ang) * rr };
        });
      if (blossomHere) {
        const n = Math.max(2, Math.min(6, Math.round(r * 1.6)));
        dots.push(<path key="b" d={dotsPath(spread(n))} stroke={blossomHere} strokeWidth={n2(Math.max(0.35 * u, Math.min(0.75 * u, r * 0.3)))} strokeLinecap="round" fill="none" />);
      }
      if (fruitHere) {
        const n = Math.max(2, Math.min(4, Math.round(r)));
        dots.push(<path key="f" d={dotsPath(spread(n))} stroke={fruitHere} strokeWidth={n2(Math.max(0.4 * u, Math.min(0.8 * u, r * 0.3)))} strokeLinecap="round" fill="none" />);
      }
      marks.push(
        <g key={key}>
          <circle
            className="wr-mark"
            cx={n2(p.x)}
            cy={n2(p.y)}
            r={n2(r)}
            fill={main}
            fillOpacity={later ? 0.55 : 0.9}
            stroke={edge}
            strokeOpacity={later ? 0.9 : 0.45}
            strokeWidth={n2(Math.max(0.1 * u, r * 0.05))}
            strokeDasharray={later ? `${n2(r * 0.4)} ${n2(r * 0.3)}` : undefined}
          />
          {r > 0.9 * u && <circle cx={n2(p.x - Math.cos(a) * off)} cy={n2(p.y - Math.sin(a) * off)} r={n2(r * 0.6)} fill={light} opacity={later ? 0.3 : 0.5} />}
          {dots}
        </g>,
      );
    });

    // a soft wash under a whole grove or patch, so it reads as one place
    let wash: ReactNode = null;
    if (!ink && item.area && item.at && many) {
      const c = shade(leafFor(leaf, evergreen, plant?.colors.autumn, small, season, rng(item.id)) ?? "#b9ad8f", -0.1);
      const { x, y } = item.at;
      wash = (
        <g fill={c} opacity={later ? 0.6 : 1}>
          <rect x={n2(x - item.area.w * 0.54)} y={n2(y - item.area.h * 0.54)} width={n2(item.area.w * 1.08)} height={n2(item.area.h * 1.08)} rx={n2(Math.min(item.area.w, item.area.h) * 0.4)} opacity={0.09} />
          <rect x={n2(x - item.area.w * 0.46)} y={n2(y - item.area.h * 0.46)} width={n2(item.area.w * 0.92)} height={n2(item.area.h * 0.92)} rx={n2(Math.min(item.area.w, item.area.h) * 0.4)} opacity={0.11} />
        </g>
      );
    }

    return (
      <g pointerEvents="none" data-item={item.id}>
        {wash}
        {marks}
      </g>
    );
  },
  (a, b) => sameItem(a.item, b.item) && a.season === b.season && a.years === b.years && a.ink === b.ink && a.w === b.w && a.d === b.d,
);
