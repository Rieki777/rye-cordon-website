/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The ground and the plants of the map. The ground is a soft, uneven meadow
 * wash that changes with the season. Every plant is its own crown (see
 * crowns.tsx), a little different from its neighbors in size, tone and
 * shape, from a random stream seeded by the item's id, so a forest is the
 * same forest on every redraw. Each item is its own memoized component:
 * moving one tree redraws only that tree.
 */

import { memo, useId, type ReactNode } from "react";
import { crownAt, matureCrown, plantPoints } from "@shared/wedding/geometry";
import { plantById } from "@shared/wedding/plants";
import type { Item, Point, Season, Years } from "@shared/wedding/types";
import { grownPoint, larger, minCrown, nearestOn, smoothPath } from "./model";
import { AUTUMN_DEFAULTS, GROUND, GROUND_DRY, INK, RING_GOLD, LAYER_LEAF, ROLE_LEAF, SEPIA, UNDERSTORY, mix, n2, rng, shade } from "./palette";
import { dab, dotsPath, grownEdge, tuft } from "./paint";
import { crown } from "./crowns";
import { layerGlyph } from "./glyphs";
import { anyOf, painted, type Art } from "./sprites";

export interface Env {
  season: Season;
  ink: boolean;
  w: number;
  d: number;
  /** the painted art that has arrived, if any */
  art?: Art | null;
  /** dry country (arid or Mediterranean): golden grass in place of green meadow */
  dry?: boolean;
  /** points along the land's soft boundary, when it has one: a row planted beside it follows its curve */
  edge?: Point[] | null;
  /** how far to turn from the top of the map to face the pole, in degrees clockwise */
  pole?: number;
  /** how far to turn from the top of the map to face downhill, when the land's slope is known */
  fall?: number | null;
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
      a.size === b.size &&
      // a home's look and a garden's style are the picture itself: a change must repaint at once
      a.look === b.look &&
      a.style === b.style &&
      a.growing === b.growing &&
      sameList(a.mix, b.mix) &&
      sameList(a.windows, b.windows) &&
      samePath(a.path, b.path))
  );
}

const sameList = (a?: readonly unknown[], b?: readonly unknown[]) => a === b || (!!a && !!b && a.length === b.length && a.every((v, i) => v === b[i]));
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

export const Ground = memo(function Ground({ season, ink, w, d, pic, art, dry, fade }: Env & { pic?: GroundPic; fade?: boolean }) {
  const L = larger(w, d);
  const u = L / 100;
  const grain = `wrg${useId().replace(/\W/g, "")}`;
  const g = (dry ? GROUND_DRY : GROUND)[season];
  const meadow = !ink && !pic ? art?.ground : undefined;
  let paint: ReactNode = null;
  if (!ink && !meadow) {
    // loose pools of darker and lighter wash, each one its own shape
    const rnd = rng(`ground:${w}x${d}`);
    const count = Math.max(7, Math.min(16, Math.round((w * d) / 700)));
    let dark = "";
    let darkCore = "";
    let light = "";
    for (let i = 0; i < count; i++) {
      const cx = rnd() * w;
      const cy = rnd() * d;
      const rx = L * (0.09 + rnd() * 0.11);
      const ry = rx * (0.55 + rnd() * 0.35);
      if (i % 3 === 2) light += dab(cx, cy, rx, ry, rnd, 9, 0.3);
      else {
        dark += dab(cx, cy, rx, ry, rnd, 9, 0.3);
        darkCore += dab(cx + rx * 0.1, cy + ry * 0.08, rx * 0.6, ry * 0.6, rnd, 8, 0.32);
      }
    }
    const pat = L * 0.09;
    const fr = rng("grain");
    let flecks = "";
    let ticks = "";
    for (let i = 0; i < 7; i++) flecks += `M${n2(fr() * pat)} ${n2(fr() * pat)}h0`;
    for (let i = 0; i < 4; i++) ticks += tuft(fr() * pat * 0.9, pat * 0.1 + fr() * pat * 0.85, L * 0.007, fr, 2, 0.4);
    paint = (
      <>
        <path d={dark} fill={g.wash} opacity={0.3} />
        <path d={darkCore} fill={g.wash} opacity={0.26} />
        <path d={light} fill={g.light} opacity={0.5} />
        <defs>
          <pattern id={grain} width={n2(pat)} height={n2(pat)} patternUnits="userSpaceOnUse">
            <path d={flecks} stroke={season === "winter" ? "#ffffff" : g.fleck} strokeWidth={n2(L * 0.0042)} strokeLinecap="round" opacity={0.55} />
            <path d={ticks} stroke={g.fleck} strokeWidth={n2(L * 0.0016)} strokeLinecap="round" fill="none" opacity={0.6} />
          </pattern>
        </defs>
        <rect width={w} height={d} fill={`url(#${grain})`} />
      </>
    );
  }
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
      {meadow && <image className="wr-meadow" href={meadow} width={w} height={d} preserveAspectRatio="xMidYMid slice" />}
      {/* with a picture underneath, the painted wash is turned down so the photo reads clearly */}
      {pic ? <g opacity={0.3}>{paint}</g> : paint}
      {/* paint pools a little darker where the paper ends */}
      {!ink && !pic && !fade && <rect width={w} height={d} fill="none" stroke={g.wash} strokeWidth={n2(7 * u)} opacity={0.28} />}
      {/* land with no line round it is not a square: the meadow thins out into bare paper toward the edges */}
      {!ink && !pic && fade &&
        [1, 0.972, 0.944].map((k, i) => (
          <path key={k} d={`M0 0H${w}V${d}H0Z${grownEdge(w / 2, d / 2, (w / 2) * k * 1.01, (d / 2) * k * 1.01, rng(`fade:${w}x${d}:${i}`), 18, 0.022, 0.4)}`} fillRule="evenodd" fill="#fbf6ea" fillOpacity={[0.5, 0.42, 0.34][i]} />
        ))}
      {(ink || pic || !fade) && (
      <rect
        x={n2(0.25 * u)}
        y={n2(0.25 * u)}
        width={n2(w - 0.5 * u)}
        height={n2(d - 0.5 * u)}
        fill="none"
        stroke={ink ? INK : SEPIA}
        strokeWidth={n2((ink ? 0.35 : 0.3) * u)}
        opacity={ink ? 1 : 0.55}
      />
      )}
    </g>
  );
});

/* ---------------- plants ---------------- */

interface PlantProps extends Env {
  item: Item;
  years: Years;
}

/** The leaf color for one plant this season, or null when a deciduous plant stands bare. */
export function leafFor(leaf: string, evergreen: boolean, autumn: string | undefined, small: boolean, season: Season, rnd: () => number): string | null {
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

/** A living fence is a polyculture too: its shrubs are of many greens, in flower and in fruit by turns. */
const HEDGE_GREEN = ["#74a04c", "#4d7a3c", "#5f8a42", "#8ab45a", "#6f9a48"];
const HEDGE_AUTUMN = ["#d9b446", "#c9893a", "#b8562f", "#a89a52", "#c9693a"];
const HEDGE_BLOSSOM = ["#f5f2ea", "#f3c9d6", "#b49ac9", "#e8c43a"];
const HEDGE_FRUIT = ["#b32d3a", "#5a3a6a", "#d1502f", "#3f4a7a"];

/** Needle trees get a star of branches instead of a leafy crown. */
export const CONIFER = /cedar|pine(?!apple)|spruce|(^|[\s-])fir($|[\s-])|larch|juniper|yew|cypress|hemlock|redwood|sequoia|thuja/;
const SHRUB_ROLES = new Set(["fence-shrub", "berry", "groundcover", "companion"]);

export const PlantMarks = memo(
  function PlantMarks({ item, season, years, ink, w, d, art, edge }: PlantProps) {
    const L = larger(w, d);
    const u = L / 100;
    const plant = plantById(item.plantId);
    // a grove or a patch is a grown shape: every plant of it is drawn, pulled in from the corners of its plot
    const pts = item.area ? plantPoints(item).map((p) => grownPoint(item, p)) : plantPoints(item);
    const nominal = Math.max(crownAt(item, years), minCrown(item, L));
    const isLayer = item.role === "layer-plant" && !!item.layer;
    const leaf = plant?.colors.leaf ?? (isLayer ? LAYER_LEAF[item.layer!] : undefined) ?? ROLE_LEAF[item.role] ?? "#5f8a45";
    // mushrooms have no leaf to lose
    const evergreen = plant?.evergreen ?? (isLayer && item.layer === 8);
    const small = nominal < 2.5 * u;
    const later = item.when === "later";
    const many = pts.length > 1;
    const blossomHere = !ink && plant?.colors.blossom && plant.colors.blossomSeason === season ? plant.colors.blossom : undefined;
    const fruitHere = !ink && plant?.colors.fruit && plant.colors.fruitSeason === season ? plant.colors.fruit : undefined;
    const words = `${plant?.id ?? ""} ${item.custom?.name ?? ""}`.toLowerCase();
    const conifer = CONIFER.test(words);
    const shrub = SHRUB_ROLES.has(item.role) || (plant?.layer ?? 1) >= 3;
    const marks: ReactNode[] = [];
    // a young tree stands in a ring of turned earth, so a new planting can be seen and the years read at a glance
    const woody = isLayer ? item.layer! <= 2 : !shrub;
    const young = !ink && woody && crownAt(item, years) < matureCrown(item) * 0.3;
    const drawn: { x: number; y: number }[] = [];
    // a row planted later keeps its rhythm: each plant a little lighter, and one dashed line for the whole row
    const inRow = many && !!item.row;
    // a row of shrubs is one flowing hedge; a row of trees stands up out of it
    const hedge = inRow && shrub && !isLayer;
    const rowPts: Point[] = [];
    // the blossom and fruit dots of the patch's smallest plants, by color, drawn as one path each
    const pooled = new Map<string, Point[]>();
    const pool = many && !ink ? (color: string, pts: Point[]) => pooled.set(color, [...(pooled.get(color) ?? []), ...pts]) : undefined;
    // and in winter the bare limbs of those smallest plants, as one path (a fainter one for plants that come later)
    const limbs = { now: "", later: "", nowTwigs: "", laterTwigs: "" };
    const limbPool = many && !ink ? (d: string, twigs: string, isLater: boolean) => void (isLater ? ((limbs.later += d), (limbs.laterTwigs += twigs)) : ((limbs.now += d), (limbs.nowTwigs += twigs))) : undefined;

    // a row is planted by hand: no two plants stand quite on the string
    const along = item.row && item.at ? Math.atan2(item.row.y - item.at.y, item.row.x - item.at.x) + Math.PI / 2 : 0;
    // and a row never runs ruler-straight: it wanders a little, and beside a soft boundary it bows to follow the curve
    const wr = rng(`${item.id}:wander`);
    // (a row inside the land, of ground cover or berries, is a gentle S; a fence keeps closer to its line)
    const fence = item.role === "fence-tree" || item.role === "fence-shrub";
    const wave = fence ? { phase: wr() * 6.28, turns: 1.2 + wr() * 1.6, reach: Math.min(nominal * 0.42, 1.25 * u) } : { phase: wr() * 6.28, turns: 0.7 + wr() * 0.6, reach: Math.min(Math.max(nominal * 0.9, 1.2 * u), 2.6 * u) };
    let bow: Point = { x: 0, y: 0 };
    if (edge && edge.length && item.row && item.at && many) {
      const a = nearestOn(edge, item.at);
      const b = nearestOn(edge, item.row);
      const mid = { x: (item.at.x + item.row.x) / 2, y: (item.at.y + item.row.y) / 2 };
      const m = nearestOn(edge, mid);
      if (a.far < 9 * u && b.far < 9 * u && m.far > 0.01) {
        // keep the middle of the row as far from the line as its two ends are
        const push = Math.max(-5 * u, Math.min(5 * u, m.far - (a.far + b.far) / 2));
        bow = { x: ((m.at.x - mid.x) / m.far) * push, y: ((m.at.y - mid.y) / m.far) * push };
      }
    }

    pts.forEach((pt, i) => {
      const seed = `${item.id}:${i}`;
      const rnd = rng(seed);
      // the season's colors and pictures come from a stream of their own, so every shape stays the same from season to season
      const paint = rng(`${seed}:paint`);
      // a hedge is kept a little narrower than its shrubs would grow alone, so the trees of the fence stand clear above it
      const r = (nominal * (many ? (inRow && !fence ? 0.8 + rnd() * 0.4 : 0.84 + rnd() * 0.32) : 1) * (hedge ? 0.82 : 1)) / 2;
      const base = leafFor(leaf, evergreen, plant?.colors.autumn, small, season, paint);
      let p = pt;
      if (item.row && many) {
        const t = pts.length > 1 ? i / (pts.length - 1) : 0;
        const off = (rnd() - 0.5) * nominal * 0.16 + Math.sin(wave.phase + t * wave.turns * 6.28) * wave.reach;
        const arch = 4 * t * (1 - t);
        p = { x: pt.x + Math.cos(along) * off + bow.x * arch, y: pt.y + Math.sin(along) * off + bow.y * arch };
      }

      if (young) drawn.push(p);
      if (inRow) rowPts.push(p);
      // in a hedge no two neighbors are the same shrub: the green, the blossom and the fruit all vary along it
      let leafHere = base;
      let blossomP = blossomHere;
      let fruitP = fruitHere;
      if (hedge && !ink && base !== null) {
        const k = Math.floor(paint() * HEDGE_GREEN.length);
        leafHere = season === "autumn" ? HEDGE_AUTUMN[k] : season === "spring" ? mix(HEDGE_GREEN[k], "#b8d870", 0.25) : HEDGE_GREEN[k];
        const turn = paint();
        if (season === "spring" && turn < 0.42) blossomP = HEDGE_BLOSSOM[Math.floor(turn * 9.5)];
        if ((season === "summer" || season === "autumn") && turn < 0.4) fruitP = HEDGE_FRUIT[Math.floor(turn * 10)];
      }
      // in autumn a row of one kind of tree is still three colors of leaf, never one crown stamped thirty times
      if (inRow && !hedge && !ink && season === "autumn" && base !== null && !evergreen) {
        const k = paint();
        leafHere = k < 0.4 ? base : k < 0.72 ? "#c9772f" : "#9c8a3a";
      }
      if (isLayer) {
        const dot = blossomHere ?? fruitHere ?? (plant ? undefined : season === "spring" ? "#f6d9e4" : season === "summer" || season === "autumn" ? "#d0663f" : undefined);
        marks.push(<g key={i}>{layerGlyph({ layer: item.layer!, cx: p.x, cy: p.y, r, u, ink, later, season, base, dot, rnd, paint, seed, art, conifer, words: `${words} ${item.label.toLowerCase()}`, blossom: blossomHere, fruit: fruitHere })}</g>);
        return;
      }
      marks.push(crown({ cx: p.x, cy: p.y, r, u, rnd, paint, geo: ink ? undefined : seed, dots: pool, limbs: limbPool, season, ink, leaf: leafHere, shrub, conifer, blossom: blossomP, fruit: fruitP, art, sapling: young && !many, light: inRow, later: later && (ink || !inRow), soft: later && inRow }, i));
    });

    // a soft wash under a whole grove or patch, so it reads as one place, and the small wild things that grow there
    let wash: ReactNode = null;
    let wild: ReactNode = null;
    if (!ink && item.area && item.at && many) {
      const rnd = rng(`${item.id}:wash`);
      const c = shade(leafFor(leaf, evergreen, plant?.colors.autumn, small, season, rng(item.id)) ?? "#b9ad8f", -0.1);
      const { x, y } = item.at;
      const { w: aw, h: ah } = item.area;
      // the painted meadow already has its own pools of color, so the wash is only for the plain ground
      wash = art?.ground ? null : (
        <g fill={c} opacity={later ? 0.6 : undefined}>
          <path d={dab(x, y, aw * 0.56, ah * 0.56, rnd, 11, 0.16)} fillOpacity={0.08} />
          <path d={dab(x + aw * 0.03, y + ah * 0.02, aw * 0.42, ah * 0.42, rnd, 9, 0.24)} fillOpacity={0.09} />
        </g>
      );
      if (!isLayer && !shrub && nominal > 2.4 * u && season !== "winter" && !later) {
        const n = Math.max(2, Math.min(14, Math.round((aw * ah) / (L * L * 0.009))));
        const spot = () => ({ x: x + (rnd() - 0.5) * aw * 0.96, y: y + (rnd() - 0.5) * ah * 0.96 });
        // a berry bush is a small dark tuft with two or three berries on it, never a plain dot
        const bushes = Array.from({ length: n }, spot);
        const berries = bushes.flatMap((b) => [0, 1, 2].slice(0, 2 + Math.floor(rnd() * 2)).map(() => ({ x: b.x + (rnd() - 0.5) * 0.9 * u, y: b.y + (rnd() - 0.5) * 0.9 * u })));
        wild = (
          <g fill="none" strokeLinecap="round">
            <path d={bushes.map((b) => dab(b.x, b.y, 0.72 * u, 0.62 * u, rnd, 5, 0.3)).join("")} fill="#5d7f4a" fillOpacity={0.55} />
            <path d={dotsPath(berries)} stroke={UNDERSTORY.berry} strokeWidth={n2(0.42 * u)} strokeOpacity={0.9} />
            <path d={dotsPath(Array.from({ length: Math.ceil(n * 0.8) }, spot))} stroke={season === "spring" ? UNDERSTORY.flower : UNDERSTORY.strawberry} strokeWidth={n2(0.38 * u)} strokeOpacity={0.85} />
          </g>
        );
      }
    }

    // the hedge itself: one soft band of leaf under its shrubs, so they flow into each other; and under a row of trees, the shade that lifts them above it
    let band: ReactNode = null;
    if (inRow && rowPts.length > 1 && !isLayer) {
      const dd = smoothPath(rowPts);
      const wide = Math.max(nominal * 0.94, 1.4 * u);
      if (hedge) {
        const green = season === "winter" ? "#a39c86" : season === "autumn" ? "#a8964a" : season === "spring" ? "#7fa856" : "#5f8a42";
        band = ink ? (
          <g fill="none" strokeLinecap="round" strokeLinejoin="round" data-hedge="true">
            <path d={dd} stroke={INK} strokeWidth={n2(wide)} />
            <path d={dd} stroke="#ffffff" strokeWidth={n2(wide - 0.34 * u)} />
          </g>
        ) : (
          <g fill="none" strokeLinecap="round" strokeLinejoin="round" data-hedge="true" opacity={later ? 0.85 : undefined}>
            <path d={dd} stroke={shade(green, -0.22)} strokeWidth={n2(wide)} strokeOpacity={season === "winter" ? 0.4 : 0.88} />
            <path d={dd} stroke={shade(green, 0.12)} strokeWidth={n2(wide * 0.6)} strokeOpacity={season === "winter" ? 0.3 : 0.8} />
          </g>
        );
      } else if (!ink && !young) {
        band = <path d={dotsPath(rowPts.map((p) => ({ x: p.x + nominal * 0.2, y: p.y + nominal * 0.24 })))} fill="none" stroke="#2f3a22" strokeOpacity={season === "winter" && !evergreen ? 0.06 : 0.3} strokeWidth={n2(nominal * 1.04)} strokeLinecap="round" />;
      }
    }
    // a young tree is never alone on a lawn: herbs and ground covers are planted round its feet
    let guild: ReactNode = null;
    if (young && !inRow && season !== "winter" && drawn.length) {
      const gr = rng(`${item.id}:guild`);
      const reach = Math.max(nominal * 0.85, 0.95 * u);
      let tufts = "";
      const specks: { x: number; y: number }[] = [];
      for (const p of drawn) {
        const n = 4 + Math.floor(gr() * 2);
        const a0 = gr() * 6.28;
        for (let k = 0; k < n; k++) {
          const a = a0 + (k / n) * 6.28 + (gr() - 0.5) * 0.6;
          const far = reach * (0.8 + gr() * 0.5);
          const x = p.x + Math.cos(a) * far;
          const y = p.y + Math.sin(a) * far;
          tufts += dab(x, y, 0.42 * u * (0.7 + gr() * 0.6), 0.36 * u * (0.7 + gr() * 0.6), gr, 5, 0.3);
          if (k % 2 === 0) specks.push({ x: x + (gr() - 0.5) * 0.4 * u, y: y + (gr() - 0.5) * 0.4 * u });
        }
      }
      guild = (
        <g opacity={later ? 0.5 : undefined}>
          <path d={tufts} fill={season === "autumn" ? "#8f9a4a" : "#5f8f45"} fillOpacity={0.8} />
          <path d={dotsPath(specks)} fill="none" stroke={season === "spring" ? "#fffaf0" : season === "summer" ? "#b49ac9" : "#d9a23a"} strokeWidth={n2(0.3 * u)} strokeLinecap="round" />
        </g>
      );
    }
    // under a grove of trees the ground is forest floor: leaf mould and ferns, fallen leaves and mushrooms in autumn
    let floor: ReactNode = null;
    if (art && !ink && item.area && item.at && many && !isLayer && !shrub && nominal > 2.4 * u && !later) {
      const kind = season === "winter" ? "floor-winter" : season === "autumn" ? "floor-autumn" : "floor-green";
      if (anyOf(art, kind, rng("probe"))) {
        const fr = rng(`${item.id}:floor`);
        const { w: aw, h: ah } = item.area;
        const n = Math.max(1, Math.min(10, Math.round((aw * ah) / (70 * u * u))));
        const size = Math.max(4.4 * u, Math.min(7.5 * u, Math.min(aw, ah) * 0.42));
        // kept well inside the grove, so the floor shows between the crowns and not out on the meadow
        floor = Array.from({ length: n }, (_, k) => painted(art, anyOf(art, kind, fr) as string, item.at!.x + (fr() - 0.5) * aw * 0.62, item.at!.y + (fr() - 0.5) * ah * 0.62, { size: size * (young ? 0.6 : 0.85 + fr() * 0.3), turn: Math.floor(fr() * 4), opacity: 0.78 }, `f${k}`));
      }
    }

    // the smallest start of all: one tree in a pot. On a land of a few meters, a potted tree stands in its terracotta pot.
    let pot: ReactNode = null;
    if (!ink && item.size === "potted" && !many && item.at && woody && L <= 8) {
      // a pot is small, and the crown soon hides it from above: so it stands on a round of paving, which says "balcony" at any age
      const pr = Math.max(0.55, Math.min(0.95, nominal * 0.56));
      const pr0 = rng(`${item.id}:terrace`);
      const terrace = (
        <g key="terrace" className="wr-terrace">
          <path d={grownEdge(item.at.x, item.at.y, L * 0.34, L * 0.34, pr0, 14, 0.03, 0.9)} fill="#e6d8ba" fillOpacity={0.9} stroke="#b9a77f" strokeOpacity={0.6} strokeWidth={n2(0.1 * u)} />
          <path d={Array.from({ length: 16 }, () => { const a = pr0() * 6.28; const k = 0.2 + Math.sqrt(pr0()) * 0.72; return dab(item.at!.x + Math.cos(a) * L * 0.34 * k, item.at!.y + Math.sin(a) * L * 0.34 * k, L * 0.05, L * 0.04, pr0, 6, 0.2); }).join("")} fill="#d6c7a4" fillOpacity={0.55} stroke="#a8946a" strokeOpacity={0.35} strokeWidth={n2(0.06 * u)} />
        </g>
      );
      pot =
        art && anyOf(art, "pot", rng("probe")) ? (
          <g key="pot">
            {terrace}
            {painted(art, "pot.1", item.at.x, item.at.y, { size: pr * 2.5 })}
          </g>
        ) : (
          <g key="pot">
            {terrace}
            <circle cx={n2(item.at.x)} cy={n2(item.at.y)} r={n2(pr * 1.16)} fill="#b9643c" stroke="#8a4a2b" strokeWidth={n2(0.12 * u)} />
            <circle cx={n2(item.at.x)} cy={n2(item.at.y)} r={n2(pr * 0.92)} fill="#4a3a2a" />
          </g>
        );
    }

    // low plants grown close (ground cover, berries, herbs) share one soft bed of their own leaf, so the patch reads as a patch
    let bed: ReactNode = null;
    if (!ink && item.area && item.at && many && shrub && !isLayer) {
      const tint = leafFor(leaf, evergreen, plant?.colors.autumn, small, season, rng(item.id)) ?? "#b9ad8f";
      bed = <path d={grownEdge(item.at.x, item.at.y, item.area.w * 0.53, item.area.h * 0.53, rng(`${item.id}:bed`), 16, 0.05, 0.77)} fill={shade(tint, 0.16)} fillOpacity={later ? 0.18 : 0.34} />;
    }

    return (
      <g pointerEvents="none" data-item={item.id}>
        {wash}
        {bed}
        {floor}
        {band}
        {young && !(inRow && later) && <path d={dotsPath(drawn)} fill="none" stroke={season === "winter" ? "#d9d2c2" : "#b99a6a"} strokeOpacity={later ? 0.3 : inRow ? 0.4 : 0.55} strokeWidth={n2(inRow ? Math.max(nominal * 1.2, 1.2 * u) : Math.max(nominal * 1.7, 1.9 * u))} strokeLinecap="round" />}
        {guild}
        {later && inRow && !ink && item.at && item.row && (
          <path d={`M${n2(item.at.x)} ${n2(item.at.y)}L${n2(item.row.x)} ${n2(item.row.y)}`} fill="none" stroke={SEPIA} strokeOpacity={0.4} strokeWidth={n2(0.11 * u)} strokeDasharray={`${n2(0.7 * u)} ${n2(1.1 * u)}`} strokeLinecap="round" />
        )}
        {pot}
        {marks}
        {limbs.now && <path d={limbs.now} fill="none" stroke="#8f8470" strokeWidth={n2(0.15 * u)} strokeLinecap="round" strokeOpacity={0.9} />}
        {limbs.later && <path d={limbs.later} fill="none" stroke="#8f8470" strokeWidth={n2(0.15 * u)} strokeLinecap="round" strokeOpacity={0.9} opacity={0.6} />}
        {limbs.nowTwigs && <path d={limbs.nowTwigs} fill="none" stroke="#8f8470" strokeWidth={n2(0.09 * u)} strokeLinecap="round" strokeOpacity={0.8} />}
        {limbs.laterTwigs && <path d={limbs.laterTwigs} fill="none" stroke="#8f8470" strokeWidth={n2(0.09 * u)} strokeLinecap="round" strokeOpacity={0.8} opacity={0.6} />}
        {/* blossom and berries are small dots over the leaves, about a third of the plants at a time, never a field of one color */}
        {Array.from(pooled.entries()).map(([color, pts]) => (
          <path key={color} d={dotsPath(pts.length > 24 ? pts.filter((_, k) => k % 3 === 0) : pts)} stroke={color} strokeWidth={n2(0.24 * u)} strokeLinecap="round" fill="none" strokeOpacity={0.9} />
        ))}
        {/* the family tree wears a thin band of gold, as it does in the couple's own drawing */}
        {!ink && item.role === "family-tree" && item.at && !many && (
          <circle cx={n2(item.at.x)} cy={n2(item.at.y)} r={n2(Math.max(nominal * 0.56, 1.1 * u))} fill="none" stroke={RING_GOLD} strokeWidth={n2(0.3 * u)} strokeOpacity={later ? 0.5 : 0.9} />
        )}
        {wild}
      </g>
    );
  },
  (a, b) => sameItem(a.item, b.item) && a.season === b.season && a.years === b.years && a.ink === b.ink && a.w === b.w && a.d === b.d && a.art === b.art && a.edge === b.edge,
);
