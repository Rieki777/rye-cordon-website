/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The garden, grown three ways. A mixed polyculture (the default) is a
 * blended tapestry with no beds and no straight lines: patches of many
 * plants grown together, winding foot paths, an edge that is alive. A young
 * forest garden is saplings in turned earth with annuals between them, and
 * it changes with the years: lush annuals at first, then closing crowns and
 * a shaded floor. Rows are straight beds. Each is composed from small
 * paintings at their true size, never one picture stretched, so a long
 * garden and a square one both look right. Each has plain shapes for the
 * first paint and a sketch for ink.
 */

import { memo, useId, type ReactNode } from "react";
import { gardenStyle, type Item, type Season, type Years } from "@shared/wedding/types";
import { larger, type Foot } from "./model";
import { sameItem, type Env } from "./plants";
import { INK, SEPIA, mix, n2, rng, shade } from "./palette";
import { dab, dotsPath, grownEdge as livingEdge, shakyLine } from "./paint";
import { crown } from "./crowns";
import { anyOf, aspectOf, has, painted, type Art } from "./sprites";

interface GardenProps extends Env {
  item: Item;
  foot: Foot;
  /** a young forest garden grows: its trees close in as the years pass */
  years?: Years;
  /** draw fewer, larger pieces: for the small picture in the key */
  coarse?: number;
}

type Rnd = () => number;
type Pt = { x: number; y: number };

const FLOWERS: Record<Season, string[]> = {
  spring: ["#f6d9e4", "#fffaf0", "#b49ac9", "#e9c46a"],
  summer: ["#d0663f", "#e9b54e", "#b49ac9", "#fffaf0"],
  autumn: ["#c9893a", "#b8562f", "#d9a23a", "#8e3b5a"],
  winter: [],
};
/** The ground a garden grows from, by season: fresh green, deep green, straw gold, mulch under frost. */
const BED: Record<Season, string> = { spring: "#b3cf80", summer: "#a2c16a", autumn: "#c4b56c", winter: "#ddd4b6" };
const EARTH: Record<Season, string> = { spring: "#bfa276", summer: "#c2a673", autumn: "#b99a68", winter: "#d8d0bf" };

/** Places for the pieces of a garden: a loose grid, each place nudged off its mark. */
function spots(x0: number, y0: number, gw: number, gh: number, step: number, most: number, rnd: Rnd, jitter = 0.24): { pts: Pt[]; cell: number } {
  let cols = Math.max(1, Math.round(gw / step));
  let rows = Math.max(1, Math.round(gh / step));
  while (cols * rows > most) {
    if (cols >= rows && cols > 1) cols--;
    else if (rows > 1) rows--;
    else break;
  }
  const cw = gw / cols;
  const ch = gh / rows;
  const pts: Pt[] = [];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const p = { x: x0 + (c + 0.5 + (rnd() - 0.5) * 2 * jitter) * cw, y: y0 + (r + 0.5 + (rnd() - 0.5) * 2 * jitter) * ch };
      // a garden is a grown shape with no corners: a piece that would stand out in a corner is drawn in toward the middle
      const nx = (p.x - (x0 + gw / 2)) / (gw / 2);
      const ny = (p.y - (y0 + gh / 2)) / (gh / 2);
      const far = Math.pow(Math.pow(Math.abs(nx), 2.4) + Math.pow(Math.abs(ny), 2.4), 1 / 2.4);
      pts.push(far > 0.86 ? { x: x0 + gw / 2 + ((nx * 0.86) / far) * (gw / 2), y: y0 + gh / 2 + ((ny * 0.86) / far) * (gh / 2) } : p);
    }
  return { pts, cell: Math.min(cw, ch) };
}

/** A foot path that winds through the garden along its longer side, and a short one that leaves it. */
function windingPath(x0: number, y0: number, gw: number, gh: number, rnd: Rnd): string {
  const wide = gw >= gh;
  const len = wide ? gw : gh;
  const across = wide ? gh : gw;
  const n = Math.max(3, Math.min(6, Math.round(len / (across * 0.8)) + 2));
  const at = (t: number, v: number): Pt => (wide ? { x: x0 + t * gw, y: y0 + v * gh } : { x: x0 + v * gw, y: y0 + t * gh });
  const pts: Pt[] = [];
  for (let i = 0; i < n; i++) pts.push(at(0.07 + (i / (n - 1)) * 0.86 + (rnd() - 0.5) * 0.05, 0.5 + (i % 2 ? 1 : -1) * (0.17 + rnd() * 0.15)));
  let d = `M${n2(pts[0].x)} ${n2(pts[0].y)}`;
  for (let i = 1; i < n - 1; i++) d += `Q${n2(pts[i].x)} ${n2(pts[i].y)} ${n2((pts[i].x + pts[i + 1].x) / 2)} ${n2((pts[i].y + pts[i + 1].y) / 2)}`;
  d += `L${n2(pts[n - 1].x)} ${n2(pts[n - 1].y)}`;
  if (len > across * 1.3 || len > 8) {
    // a side path to the near edge
    const m = pts[Math.floor(n / 2)];
    const e = at(0.5 + (rnd() - 0.5) * 0.3, rnd() < 0.5 ? 0.02 : 0.98);
    d += `M${n2(m.x)} ${n2(m.y)}Q${n2((m.x + e.x) / 2 + (rnd() - 0.5) * across * 0.2)} ${n2((m.y + e.y) / 2)} ${n2(e.x)} ${n2(e.y)}`;
  }
  return d;
}

/** A small leaf, anywhere, pointing anywhere: the mark an ink polyculture is sketched with. */
function looseLeaves(pts: Pt[], size: number, rnd: Rnd): string {
  let d = "";
  for (const p of pts) {
    const a = rnd() * Math.PI * 2;
    const l = size * (0.7 + rnd() * 0.6);
    const ex = p.x + Math.cos(a) * l;
    const ey = p.y + Math.sin(a) * l;
    const nx = -Math.sin(a) * l * 0.34;
    const ny = Math.cos(a) * l * 0.34;
    const mx = (p.x + ex) / 2;
    const my = (p.y + ey) / 2;
    d += `M${n2(p.x)} ${n2(p.y)}Q${n2(mx + nx)} ${n2(my + ny)} ${n2(ex)} ${n2(ey)}Q${n2(mx - nx)} ${n2(my - ny)} ${n2(p.x)} ${n2(p.y)}`;
  }
  return d;
}

const inside = (x0: number, y0: number, gw: number, gh: number, rnd: Rnd, n: number, pad = 0.08): Pt[] =>
  Array.from({ length: n }, () => ({ x: x0 + gw * (pad + rnd() * (1 - 2 * pad)), y: y0 + gh * (pad + rnd() * (1 - 2 * pad)) }));

/** How wide a young forest garden's trees stand, in meters, as the years pass. */
const GROWN: Record<Years, number> = { 0: 0.9, 5: 2.3, 20: 5.2, 50: 6.6, 150: 7.2 };
const FRUIT_LEAF = ["#7aa04f", "#6f9a48", "#5f8a42", "#74a04c"];
const FRUIT_AUTUMN = ["#c9893a", "#d9b446", "#b8562f", "#c9693a"];
const FRUIT_BLOSSOM = ["#f6d9e4", "#fbf6ea", "#f5f2ea", undefined];

function sameGarden(a: GardenProps, b: GardenProps) {
  return sameItem(a.item, b.item) && a.item.style === b.item.style && a.season === b.season && a.ink === b.ink && a.w === b.w && a.d === b.d && a.foot.rx === b.foot.rx && a.foot.ry === b.foot.ry && a.art === b.art && a.years === b.years && a.coarse === b.coarse;
}

export const Garden = memo(function Garden({ item, foot, season, ink, w, d, art, years = 20, coarse = 1 }: GardenProps) {
  const u = larger(w, d) / 100;
  const style = gardenStyle(item) ?? "polyculture";
  const { cx, cy } = foot;
  const x0 = cx - foot.rx;
  const y0 = cy - foot.ry;
  const gw = foot.rx * 2;
  const gh = foot.ry * 2;
  const area = gw * gh;
  const rnd = rng(`garden:${item.id}`);
  const later = item.when === "later";
  const winter = season === "winter";
  const dash = later ? `${n2(1.2 * u)} ${n2(0.8 * u)}` : undefined;
  const small = Math.min(gw, gh);
  const clip = `wrc${useId().replace(/\W/g, "")}`;
  let body: ReactNode;

  if (style === "rows") body = rows();
  else if (style === "young-forest") body = youngForest();
  else body = polyculture();

  return (
    <g pointerEvents="none" data-item={item.id} data-garden={style} opacity={later ? 0.6 : undefined}>
      {body}
    </g>
  );

  /* ---------------- a mixed polyculture ---------------- */

  function polyculture(): ReactNode {
    const edge = livingEdge(cx, cy, foot.rx * 1.02, foot.ry * 1.03, rnd, Math.max(11, Math.min(22, Math.round((gw + gh) / (2.4 * u)))), 0.12, 0.8);
    const path = windingPath(x0, y0, gw, gh, rnd);
    if (ink) {
      const n = Math.max(8, Math.min(70, Math.round(area / (5 * u * u))));
      return (
        <>
          <path d={edge} fill="#ffffff" stroke={INK} strokeWidth={n2(0.2 * u)} strokeLinejoin="round" strokeDasharray={dash ?? `${n2(1.6 * u)} ${n2(0.5 * u)}`} />
          <path d={looseLeaves(inside(x0, y0, gw, gh, rnd, n), 0.95 * u, rnd)} fill="#ffffff" stroke={INK} strokeWidth={n2(0.11 * u)} strokeLinejoin="round" />
          <path d={dotsPath(inside(x0, y0, gw, gh, rnd, Math.round(n * 0.7)))} stroke={INK} strokeWidth={n2(0.26 * u)} strokeLinecap="round" fill="none" />
          <path d={path} fill="none" stroke="#ffffff" strokeWidth={n2(0.9 * u)} strokeLinecap="round" />
          <path d={path} fill="none" stroke={INK} strokeWidth={n2(0.22 * u)} strokeLinecap="round" strokeDasharray={`${n2(0.1 * u)} ${n2(0.7 * u)}`} />
        </>
      );
    }
    const bed = BED[season];
    const trail = (
      <>
        <path d={path} fill="none" stroke={winter ? "#efe6cc" : "#e8d9ae"} strokeWidth={n2(Math.max(0.55 * u, Math.min(0.9 * u, small * 0.09)))} strokeLinecap="round" strokeLinejoin="round" strokeOpacity={0.9} />
        <path d={path} fill="none" stroke="#a3855a" strokeWidth={n2(0.2 * u)} strokeLinecap="round" strokeDasharray={`${n2(0.1 * u)} ${n2(0.7 * u)}`} strokeOpacity={0.7} />
      </>
    );
    const kind = `poly-${season}`;
    if (art && anyOf(art, kind, rng("probe"))) {
      // patches of many plants grown together, each at its true size, overlapping like a meadow
      const piece = Math.min(Math.max(4.6, 2.8 * u) * coarse, small * 0.86);
      const { pts } = spots(x0 + gw * 0.04, y0 + gh * 0.04, gw * 0.92, gh * 0.92, piece * 0.68, 48, rnd);
      return (
        <>
          <path d={edge} fill={bed} fillOpacity={0.8} />
          {pts.map((p, i) => painted(art, anyOf(art, kind, rnd) as string, p.x, p.y, { size: piece * (0.96 + rnd() * 0.26), turn: Math.floor(rnd() * 4) }, i))}
          {trail}
          {later && <path d={edge} fill="none" stroke={SEPIA} strokeWidth={n2(0.25 * u)} strokeDasharray={dash} />}
        </>
      );
    }
    // plain shapes: washes of leaf, darker and lighter, and flowers through all of it
    const many = Math.max(6, Math.min(60, Math.round(area / (5 * u * u))));
    const leaf = winter ? "#b9b48a" : season === "autumn" ? "#a8a04a" : "#6f9a48";
    const clumps = (n: number, size: number) =>
      inside(x0, y0, gw, gh, rnd, n)
        .map((p) => dab(p.x, p.y, size * u * (0.7 + rnd() * 0.7), size * u * (0.6 + rnd() * 0.6), rnd, 6, 0.28))
        .join("");
    return (
      <>
        <path d={edge} fill={bed} fillOpacity={0.92} stroke={mix(shade(bed, -0.4), SEPIA, 0.4)} strokeOpacity={0.6} strokeWidth={n2(0.18 * u)} strokeLinejoin="round" strokeDasharray={dash} />
        <path d={clumps(many, 1.1)} fill={shade(leaf, -0.18)} fillOpacity={0.5} />
        <path d={clumps(many, 0.95)} fill={shade(leaf, 0.22)} fillOpacity={0.55} />
        <path d={clumps(Math.round(many * 0.5), 0.8)} fill={winter ? "#e9dfc2" : mix(leaf, "#2f6a5a", 0.3)} fillOpacity={0.5} />
        {trail}
        {FLOWERS[season].map((c, ci) => (
          <path key={ci} d={dotsPath(inside(x0, y0, gw, gh, rnd, Math.round(many * 0.45)))} stroke={c} strokeWidth={n2((0.42 + (ci % 2) * 0.18) * u)} strokeLinecap="round" fill="none" />
        ))}
      </>
    );
  }

  /* ---------------- a young forest garden ---------------- */

  function youngForest(): ReactNode {
    const youngNow = years <= 5;
    const edge = livingEdge(cx, cy, foot.rx * 1.02, foot.ry * 1.03, rnd, Math.max(11, Math.min(22, Math.round((gw + gh) / (2.4 * u)))), 0.11, 0.8);
    // the trees stand where they were planted, whatever the year
    const grid = spots(x0 + gw * 0.06, y0 + gh * 0.06, gw * 0.88, gh * 0.88, Math.max(5.2, 3.6 * u) * coarse, 20, rnd, 0.2);
    const across = Math.max(Math.min(GROWN[years], grid.cell * 1.36), youngNow ? 1.3 * u : 2 * u);
    const trees = grid.pts.map((p, i) => {
      const tr = rng(`tree:${item.id}:${i}`);
      const pick = Math.floor(tr() * FRUIT_LEAF.length);
      const leaf = winter ? null : season === "autumn" ? FRUIT_AUTUMN[pick] : season === "spring" ? mix(FRUIT_LEAF[pick], "#b8d870", 0.28) : FRUIT_LEAF[pick];
      const r = (across * (0.86 + tr() * 0.28)) / 2;
      // blossom, fruit and leaf tone have their own stream, so each tree keeps its shape through the year
      return crown({ cx: p.x, cy: p.y, r, u, rnd: tr, paint: rng(`tree:${item.id}:${i}:paint`), geo: ink ? undefined : `tree:${item.id}:${i}`, season, ink, later: false, leaf, blossom: !ink && season === "spring" ? FRUIT_BLOSSOM[pick] : undefined, fruit: !ink && season === "autumn" && pick % 2 === 0 ? "#c43d2a" : undefined, art, plain: true }, `t${i}`);
    });
    const ringR = Math.max(across * 0.85, 1 * u, youngNow && years === 0 ? 1.15 : 0);
    const between = spots(x0 + gw * 0.03, y0 + gh * 0.03, gw * 0.94, gh * 0.94, Math.max(3.3, 2.4 * u) * coarse, 40, rnd, 0.3);
    if (ink) {
      // sapling rings with dots between, or closed crowns over a quiet floor
      return (
        <>
          <path d={edge} fill="#ffffff" stroke={INK} strokeWidth={n2(0.2 * u)} strokeLinejoin="round" strokeDasharray={dash ?? `${n2(0.9 * u)} ${n2(0.6 * u)}`} />
          <path d={dotsPath(inside(x0, y0, gw, gh, rnd, Math.max(6, Math.min(60, Math.round(area / ((youngNow ? 5 : 12) * u * u))))))} stroke={INK} strokeWidth={n2(0.24 * u)} strokeLinecap="round" fill="none" />
          {youngNow && grid.pts.map((p, i) => <circle key={i} cx={n2(p.x)} cy={n2(p.y)} r={n2(ringR)} fill="#ffffff" stroke={INK} strokeWidth={n2(0.12 * u)} />)}
          {trees}
        </>
      );
    }
    const earth = EARTH[season];
    const floorKind = winter ? "floor-winter" : season === "autumn" ? "floor-autumn" : "floor-green";
    const annualKind = `annual-${season}`;
    let ground: ReactNode;
    if (youngNow && art && anyOf(art, annualKind, rng("probe"))) {
      const piece = Math.min(Math.max(3.6, 2.6 * u) * coarse, small * 0.8);
      ground = between.pts.map((p, i) => painted(art, anyOf(art, annualKind, rnd) as string, p.x, p.y, { size: piece * (0.9 + rnd() * 0.3), turn: Math.floor(rnd() * 4) }, i));
    } else if (!youngNow && art && anyOf(art, floorKind, rng("probe"))) {
      const piece = Math.min(Math.max(5.4, 3.4 * u) * coarse, small * 0.9);
      ground = spots(x0 + gw * 0.05, y0 + gh * 0.05, gw * 0.9, gh * 0.9, piece * 0.8, 24, rnd, 0.3).pts.map((p, i) => painted(art as Art, anyOf(art, floorKind, rnd) as string, p.x, p.y, { size: piece * (0.9 + rnd() * 0.3), turn: Math.floor(rnd() * 4) }, i));
    } else {
      // plain shapes: sprawling annuals on turned earth, or low shade plants once the crowns have closed
      const green = winter ? "#c9c2a0" : youngNow ? (season === "autumn" ? "#b0a850" : "#7fae56") : "#5d7f4a";
      const n = Math.max(4, Math.min(44, Math.round(area / ((youngNow ? 7 : 14) * u * u))));
      const clumps = (count: number, size: number) =>
        inside(x0, y0, gw, gh, rnd, count)
          .map((p) => dab(p.x, p.y, size * u * (0.7 + rnd() * 0.7), size * u * (0.6 + rnd() * 0.6), rnd, 6, 0.3))
          .join("");
      ground = (
        <>
          <path d={clumps(n, 1.25)} fill={shade(green, -0.12)} fillOpacity={0.55} />
          <path d={clumps(n, 1)} fill={shade(green, 0.2)} fillOpacity={0.55} />
          {!winter && <path d={dotsPath(inside(x0, y0, gw, gh, rnd, Math.round(n * 0.6)))} stroke={youngNow ? (season === "autumn" ? "#d0792b" : "#e9c46a") : "#c9b68a"} strokeWidth={n2(0.46 * u)} strokeLinecap="round" fill="none" />}
        </>
      );
    }
    return (
      <>
        <path d={edge} fill={youngNow ? earth : mix(earth, "#6f8a4a", winter ? 0.15 : 0.45)} fillOpacity={youngNow ? 0.62 : 0.5} stroke={mix(shade(earth, -0.35), SEPIA, 0.4)} strokeOpacity={0.45} strokeWidth={n2(0.16 * u)} strokeLinejoin="round" strokeDasharray={dash} />
        {ground}
        {youngNow && <path d={dotsPath(grid.pts)} fill="none" stroke={winter ? "#bfb49c" : "#8f6f43"} strokeOpacity={0.62} strokeWidth={n2(ringR * 2)} strokeLinecap="round" />}
        {youngNow && <path d={dotsPath(grid.pts)} fill="none" stroke={winter ? "#e4dccb" : "#c9ad7c"} strokeOpacity={0.85} strokeWidth={n2(ringR * 1.5)} strokeLinecap="round" />}
        {trees}
      </>
    );
  }

  /* ---------------- straight beds ---------------- */

  function rows(): ReactNode {
    // even straight beds sit in a plot with a soft, grown edge, never a ruled box
    // (a small plot is a grown round of beds; a large one keeps more of its corners, so little of it is lost)
    const full = Math.max(0.4, Math.min(0.74, 0.86 - Math.max(gw, gh) / (40 * u)));
    const edge = livingEdge(cx, cy, foot.rx * (1 + full * 0.14), foot.ry * (1 + full * 0.14), rnd, 14, 0.03 + full * 0.07, full);
    const name = has(art, `rows.${season}.0`) ? `rows.${season}.0` : has(art, "garden.1") ? "garden.1" : null;
    if (!ink && art && name) {
      // the painting keeps its own proportions: a long garden is several of it, end to end
      const a = aspectOf(name);
      const cols = Math.max(1, Math.round(gw / gh / a));
      const down = Math.max(1, Math.round((gh / gw) * a));
      const tiles: ReactNode[] = [];
      for (let r = 0; r < down; r++) for (let c = 0; c < cols; c++) tiles.push(painted(art, name, x0 + ((c + 0.5) * gw) / cols, y0 + ((r + 0.5) * gh) / down, { w: (gw / cols) * 1.04, h: (gh / down) * 1.05 }, `${r}.${c}`));
      const fromSeason = name.startsWith("rows.");
      return (
        <>
          <clipPath id={clip}>
            <path d={edge} />
          </clipPath>
          <path d={edge} fill={winter ? "#cfc4a4" : "#8a6a48"} fillOpacity={0.5} stroke={winter ? "#b9ad8f" : "#7fa858"} strokeOpacity={0.5} strokeWidth={n2(0.7 * u)} strokeLinejoin="round" />
          <g clipPath={`url(#${clip})`}>{tiles}</g>
          {winter && !fromSeason && <path d={edge} fill="#efe9d6" fillOpacity={0.66} />}
          {season === "autumn" && !fromSeason && <path d={edge} fill="#c9a04a" fillOpacity={0.2} />}
          {later && <path d={edge} fill="none" stroke={SEPIA} strokeWidth={n2(0.25 * u)} strokeDasharray={dash} />}
        </>
      );
    }
    // beds: rows that waver a little, as a spade leaves them
    let beds = "";
    const gap = Math.max(1.1 * u, gh / 7);
    for (let y = y0 + gap; y < y0 + gh - gap * 0.4; y += gap) beds += shakyLine(x0 + 0.7 * u, y, x0 + gw - 0.7 * u, y + (rnd() - 0.5) * 0.3 * u, rnd, 0.25 * u);
    if (ink) {
      const n = Math.max(6, Math.min(40, Math.round(area / (9 * u * u))));
      return (
        <>
          <path d={edge} fill="#ffffff" stroke={INK} strokeWidth={n2(0.26 * u)} strokeLinejoin="round" strokeDasharray={dash} />
          <path d={beds} fill="none" stroke={INK} strokeWidth={n2(0.12 * u)} strokeOpacity={0.6} strokeLinecap="round" />
          <path d={dotsPath(inside(x0, y0, gw, gh, rnd, n))} stroke={INK} strokeWidth={n2(0.3 * u)} strokeLinecap="round" fill="none" />
        </>
      );
    }
    const many = Math.max(5, Math.min(20, Math.round(area / (16 * u * u))));
    const green = winter ? "#d9d0b4" : season === "autumn" ? "#b4b866" : "#a5c36a";
    return (
      <>
        <path d={edge} fill={green} fillOpacity={0.94} stroke={mix(shade(green, -0.4), SEPIA, 0.4)} strokeWidth={n2(0.22 * u)} strokeLinejoin="round" strokeDasharray={dash} />
        <path d={dab(cx - gw * 0.12, cy - gh * 0.1, gw * 0.3, gh * 0.3, rnd, 8, 0.25)} fill={shade(green, 0.2)} fillOpacity={0.5} />
        <path d={beds} fill="none" stroke={winter ? "#a8946a" : "#6f8f3f"} strokeWidth={n2(0.22 * u)} strokeLinecap="round" strokeOpacity={0.6} />
        {FLOWERS[season].map((c, ci) => (
          <path key={ci} d={dotsPath(inside(x0, y0, gw, gh, rnd, many))} stroke={c} strokeWidth={n2((0.5 + (ci % 2) * 0.2) * u)} strokeLinecap="round" fill="none" />
        ))}
      </>
    );
  }
}, sameGarden);
