/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The painting of a shape of its own (shared/wedding/outline.ts): a pond, a
 * patch or a healing whole whose line a person drew by hand. Never a polygon:
 * every edge is the soft closed curve through the drawn points (softPath),
 * and what grows at the edge grows along that curve, unevenly, the way a real
 * bank or the rim of a planting looks from above.
 *
 * Everything here is in meters, inside the LandMap's SVG. `u` is the map's
 * unit (a hundredth of the land's longer side), as in places.tsx.
 */

import { memo, type ReactNode } from "react";
import type { Point, Season } from "@shared/wedding/types";
import { inPoly, softPath } from "@shared/wedding/geometry";
import { INK, SEPIA, WATER, mix, n2, rng, shade } from "./palette";
import { dab, dotsPath, leafyPath, shakyLine, tuft } from "./paint";
import { anyOf, has, painted, type Art } from "./sprites";

/* ---------------- the sums of a ring ---------------- */

/** The middle of a ring (the mean of its points: good enough to lean things toward). */
export function ringMiddle(ring: Point[]): Point {
  const x = ring.reduce((s, p) => s + p.x, 0) / ring.length;
  const y = ring.reduce((s, p) => s + p.y, 0) / ring.length;
  return { x, y };
}

/** Which way the ring runs (1 clockwise on the screen, -1 the other way), so "out" is out whichever way it was drawn. */
function turn(ring: Point[]): number {
  let twice = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    twice += a.x * b.y - b.x * a.y;
  }
  return twice >= 0 ? 1 : -1;
}

/** The soft curve through the ring (the same curve softPath draws) as many points, `per` to each side: a ring whose normals turn smoothly. */
export function densify(ring: Point[], per = 5): Point[] {
  const n = ring.length;
  if (n < 3) return ring.slice();
  const out: Point[] = [];
  for (let i = 0; i < n; i++) {
    const p0 = ring[(i - 1 + n) % n];
    const p1 = ring[i];
    const p2 = ring[(i + 1) % n];
    const p3 = ring[(i + 2) % n];
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 };
    const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
    for (let k = 0; k < per; k++) {
      const t = k / per;
      const m = 1 - t;
      out.push({
        x: m * m * m * p1.x + 3 * m * m * t * c1.x + 3 * m * t * t * c2.x + t * t * t * p2.x,
        y: m * m * m * p1.y + 3 * m * m * t * c1.y + 3 * m * t * t * c2.y + t * t * t * p2.y,
      });
    }
  }
  return out;
}

/**
 * The ring moved out (d > 0) or in (d < 0) along its normals, on its soft curve: a band that follows the drawn line,
 * bays and all, without the notches a few far apart points would give. Each normal is read across a few points on
 * either side, so it turns as smoothly as the curve does. Where a tight turn would fold the band back on itself (a
 * small loop, an arrowhead), the folded points are left out, so the band rounds the turn instead.
 */
export function offsetRing(raw: Point[], d: number): Point[] {
  const ring = densify(raw);
  const n = ring.length;
  const s = turn(ring);
  const tangent = (i: number) => {
    const a = ring[(i - 3 + n) % n];
    const b = ring[(i + 3) % n];
    const tx = b.x - a.x;
    const ty = b.y - a.y;
    const len = Math.hypot(tx, ty) || 1;
    return { x: tx / len, y: ty / len };
  };
  // the outward normal of a ring that runs clockwise on the screen (y down) is (ty, -tx)
  const moved = ring.map((p, i) => {
    const t = tangent(i);
    return { x: p.x + s * t.y * d, y: p.y - s * t.x * d };
  });
  const kept: Point[] = [];
  for (let i = 0; i < n; i++) {
    const q = moved[i];
    const last = kept[kept.length - 1];
    if (last) {
      // a step that runs against the curve's own direction is a fold
      const t = tangent(i);
      if ((q.x - last.x) * t.x + (q.y - last.y) * t.y <= 0) continue;
    }
    kept.push(q);
  }
  return kept.length >= 3 ? kept : moved;
}

/** Points along the ring about `step` meters apart, each with its outward direction (an angle). */
export function alongRing(ring: Point[], step: number): { p: Point; out: number }[] {
  const n = ring.length;
  const s = turn(ring);
  const out: { p: Point; out: number }[] = [];
  for (let i = 0; i < n; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const k = Math.max(1, Math.round(len / step));
    const ang = Math.atan2(s * -(b.x - a.x), s * (b.y - a.y));
    for (let j = 0; j < k; j++) out.push({ p: { x: a.x + ((b.x - a.x) * j) / k, y: a.y + ((b.y - a.y) * j) / k }, out: ang });
  }
  return out;
}

/** Up to `count` points inside the ring, spread evenly with a little shake (a jittered grid), seeded so they never jump. */
export function insideRing(ring: Point[], count: number, rnd: () => number, keepOff = 0): Point[] {
  const xs = ring.map((p) => p.x);
  const ys = ring.map((p) => p.y);
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  const w = Math.max(...xs) - x0;
  const h = Math.max(...ys) - y0;
  const inner = keepOff > 0 ? offsetRing(ring, -keepOff) : ring;
  const cell = Math.sqrt((w * h) / Math.max(1, count * 1.6));
  const pts: Point[] = [];
  for (let y = y0 + cell / 2; y < y0 + h; y += cell) {
    for (let x = x0 + cell / 2; x < x0 + w; x += cell) {
      const p = { x: x + (rnd() - 0.5) * cell * 0.8, y: y + (rnd() - 0.5) * cell * 0.8 };
      if (inPoly(p, inner)) pts.push(p);
    }
  }
  // a seeded shuffle, so a cap keeps an even spread and not the top rows
  for (let i = pts.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [pts[i], pts[j]] = [pts[j], pts[i]];
  }
  return pts.slice(0, count);
}

/** The ring's box: its smaller side, for sizing what grows inside it. */
function smallSide(ring: Point[]): number {
  const xs = ring.map((p) => p.x);
  const ys = ring.map((p) => p.y);
  return Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
}

export interface ShapeProps {
  /** the item's id, for the seed and the clip */
  id: string;
  /** the ring in land meters */
  ring: Point[];
  u: number;
  season: Season;
  ink: boolean;
  /** planted in a later season: drawn paler, with a dashed line */
  later?: boolean;
  /** the map's paintings, when they have arrived: a drawn pond then wears the same painted water and reeds as any pond */
  art?: Art | null;
}

/* ---------------- the living edge of water ---------------- */

/** Moss, reeds and rushes all along a drawn bank, a few stones, further out on one side than the other: the same paintings a pond's edge uses, when they have arrived. */
function livingEdge(ring: Point[], u: number, seed: string, season: Season, ink: boolean, art?: Art | null): ReactNode {
  const rnd = rng(`edge:${seed}`);
  const lean = rnd() * 6.28;
  const kind = season === "winter" ? "edge-winter" : "edge";
  if (!ink && art && anyOf(art, kind, rng("probe"))) {
    const out: ReactNode[] = [];
    alongRing(ring, 1.45 * u).forEach(({ p, out: o }, k) => {
      if (rnd() < 0.14) return;
      const far = (k % 3 === 2 ? 0.4 + rnd() * 0.8 : rnd() * 0.4) * u + 0.6 * u * Math.max(0, Math.cos(o - lean)) * rnd();
      out.push(painted(art, anyOf(art, kind, rnd) as string, p.x + Math.cos(o) * far, p.y + Math.sin(o) * far, { size: (1.5 + rnd() * 1.6) * u }, k));
    });
    return out;
  }
  let greens = "";
  let blades = "";
  const stones: Point[] = [];
  alongRing(ring, 1.45 * u).forEach(({ p, out }, k) => {
    if (rnd() < 0.14) return;
    const far = (k % 3 === 2 ? 0.5 + rnd() * 0.9 : rnd() * 0.5) * u + 0.6 * u * Math.max(0, Math.cos(out - lean)) * rnd();
    const x = p.x + Math.cos(out) * far;
    const y = p.y + Math.sin(out) * far;
    const size = (1.5 + rnd() * 1.6) * u;
    if (ink) blades += tuft(x, y, 0.8 * u, rnd, 3, 0.8, out - Math.PI / 2);
    else {
      if (k % 5 === 4) stones.push({ x, y });
      greens += dab(x, y, size * 0.42, size * 0.36, rnd, 6, 0.3);
      blades += tuft(x, y, size * 0.6, rnd, 3, 0.9, out - Math.PI / 2);
    }
  });
  if (ink) return <path d={blades} fill="none" stroke={INK} strokeWidth={n2(0.12 * u)} strokeLinecap="round" />;
  return (
    <>
      <path d={greens} fill={season === "winter" ? "#c9d2c0" : season === "autumn" ? "#9aa552" : "#6f9a4a"} fillOpacity={0.85} />
      <path d={blades} fill="none" stroke={season === "winter" ? "#aab5a2" : "#4f7a3a"} strokeWidth={n2(0.14 * u)} strokeLinecap="round" />
      <path d={dotsPath(stones)} fill="none" stroke="#9a9484" strokeWidth={n2(0.6 * u)} strokeLinecap="round" />
    </>
  );
}

/* ---------------- a pond of its own shape ---------------- */

export const ShapedPond = memo(function ShapedPond({ id, ring, u, season, ink, later, art }: ShapeProps) {
  const rnd = rng(`pond:${id}`);
  const winter = season === "winter";
  const dash = later ? `${n2(1.2 * u)} ${n2(0.8 * u)}` : undefined;
  const small = smallSide(ring);
  const bank = softPath(ring);
  // with the paintings in: the same painted water as any pond, drawn larger than the shape and kept inside its curve, so
  // the drawn pond and the one the app placed are one painting; then the same reeds and moss along the drawn bank
  const pick = `pond.${Math.floor(rng(`pondpick:${id}`)() * 3)}`;
  if (!ink && has(art, pick)) {
    const frozen = pick.replace("pond", "pondice");
    const icy = winter && has(art, frozen);
    const xs = ring.map((p) => p.x);
    const ys = ring.map((p) => p.y);
    const bw = Math.max(...xs) - Math.min(...xs);
    const bh = Math.max(...ys) - Math.min(...ys);
    const clip = `wr-pond-${id.replace(/[^A-Za-z0-9_-]/g, "")}`;
    return (
      <g pointerEvents="none" data-item={id} data-shaped="" data-painted="" opacity={later ? 0.6 : undefined}>
        <clipPath id={clip}>
          <path d={softPath(offsetRing(ring, 0.25 * u))} />
        </clipPath>
        <g clipPath={`url(#${clip})`}>{painted(art, icy ? frozen : pick, (Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2, { w: bw * 1.7, h: bh * 1.7 })}</g>
        <path d={bank} fill="none" stroke={mix(WATER.edge, SEPIA, 0.45)} strokeOpacity={0.28} strokeWidth={n2(0.45 * u)} strokeLinejoin="round" strokeDasharray={dash} />
        {livingEdge(ring, u, id, season, false, art)}
      </g>
    );
  }
  if (ink) {
    return (
      <g pointerEvents="none" data-item={id}>
        <path d={bank} fill={WATER.ink} stroke={INK} strokeWidth={n2(0.28 * u)} strokeLinejoin="round" strokeDasharray={dash} />
        <path d={softPath(offsetRing(ring, -small * 0.08))} fill="none" stroke={INK} strokeWidth={n2(0.1 * u)} strokeOpacity={0.5} />
        {livingEdge(ring, u, id, season, true)}
      </g>
    );
  }
  const m = ringMiddle(ring);
  const lilies = winter
    ? []
    : insideRing(ring, Math.max(2, Math.min(9, Math.round(smallSide(ring) / (3 * u)))), rnd, small * 0.2).map((p, i) => {
        const a = rnd() * 6.28;
        const pr = (0.55 + rnd() * 0.3) * u;
        return (
          <g key={i}>
            <path d={`M${n2(p.x)} ${n2(p.y)}L${n2(p.x + Math.cos(a) * pr)} ${n2(p.y + Math.sin(a) * pr)}A${n2(pr)} ${n2(pr)} 0 1 1 ${n2(p.x + Math.cos(a - 0.7) * pr)} ${n2(p.y + Math.sin(a - 0.7) * pr)}Z`} fill="#86ad6e" stroke="#5f8a4c" strokeWidth={n2(0.08 * u)} />
            {i % 3 !== 2 && <circle cx={n2(p.x + 0.12 * u)} cy={n2(p.y - 0.1 * u)} r={n2(0.3 * u)} fill="#fdf6ea" stroke="#d8a8b5" strokeWidth={n2(0.09 * u)} />}
          </g>
        );
      });
  return (
    <g pointerEvents="none" data-item={id} data-shaped="" opacity={later ? 0.6 : undefined}>
      {/* a little sand and mud around the water, then deep water at the bank, shallower toward the middle, and its light */}
      <path d={softPath(offsetRing(ring, 0.6 * u))} fill="#d9c9a0" fillOpacity={0.55} />
      <path d={bank} fill={winter ? "#b4cdd3" : WATER.deep} stroke={mix(WATER.edge, SEPIA, 0.3)} strokeWidth={n2(0.3 * u)} strokeLinejoin="round" strokeDasharray={dash} />
      <path d={softPath(offsetRing(ring, -small * 0.1))} fill={winter ? WATER.ice : WATER.shallow} fillOpacity={0.9} />
      <path d={softPath(offsetRing(ring, -small * 0.26))} fill={winter ? "#eef5f6" : "#b9e0e2"} fillOpacity={0.6} />
      <path d={shakyLine(m.x - small * 0.2, m.y - small * 0.12, m.x + small * 0.02, m.y - small * 0.18, rnd, small * 0.02)} fill="none" stroke="#ffffff" strokeOpacity={0.6} strokeWidth={n2(0.22 * u)} strokeLinecap="round" />
      {lilies}
      {livingEdge(ring, u, id, season, false)}
    </g>
  );
});

/* ---------------- a patch of its own shape: an area, a garden, plants ---------------- */

/**
 * The ground of a patch, with a feathered rim that follows the drawn line (a
 * few soft bands, never one hard stroke). What grows in it is drawn by the
 * plant and garden painters, clipped to the same curve with `ShapeClip`.
 */
export const ShapedPatch = memo(function ShapedPatch({ id, ring, u, ink, later, color }: ShapeProps & { color: string }) {
  const d = softPath(ring);
  const dash = later ? `${n2(1.2 * u)} ${n2(0.8 * u)}` : undefined;
  if (ink) return <path pointerEvents="none" data-item={id} d={d} fill="none" stroke={INK} strokeWidth={n2(0.2 * u)} strokeDasharray={dash ?? `${n2(0.9 * u)} ${n2(0.5 * u)}`} />;
  return (
    <g pointerEvents="none" data-item={id} data-shaped="" opacity={later ? 0.7 : undefined}>
      {[1.1, 0.7, 0.35].map((k, i) => (
        <path key={i} d={softPath(offsetRing(ring, k * u))} fill={color} fillOpacity={0.1 + i * 0.06} />
      ))}
      <path d={d} fill={color} fillOpacity={0.34} stroke={shade(color, -0.25)} strokeOpacity={0.35} strokeWidth={n2(0.18 * u)} strokeDasharray={dash} />
    </g>
  );
});

/** A clip path of the ring's soft curve, for painting what grows inside it (plants, a garden) and nothing past its line. */
export function ShapeClip({ id, ring, children }: { id: string; ring: Point[]; children: ReactNode }) {
  const clip = `wr-shape-${id.replace(/[^A-Za-z0-9_-]/g, "")}`;
  return (
    <>
      <clipPath id={clip}>
        <path d={softPath(ring)} />
      </clipPath>
      <g clipPath={`url(#${clip})`}>{children}</g>
    </>
  );
}

/* ---------------- a healing whole ---------------- */

/** deep greens, darker than the food forest's crowns beside it: a young forest packed close, never a flower bed */
const CROWNS = ["#2b4a2f", "#355c36", "#3f6b3c", "#2f5236", "#46703f", "#264229", "#3a5f3a"];
const AUTUMN = ["#8a4f24", "#a8642c", "#6f5a24", "#4f6332", "#933b22", "#3f6b3c", "#2f5236"];

/**
 * A healing whole: young native trees and shrubs planted very close together,
 * Miyawaki style, all through the drawn shape, on dark mulched ground, around
 * a pit at its middle that holds humanure and compost. From above: a packed
 * quilt of small crowns of many greens, thinning to the rim, and the dark pit.
 */
export const HealingWhole = memo(function HealingWhole({ id, ring, u, season, ink, later }: ShapeProps) {
  const rnd = rng(`whole:${id}`);
  const m = ringMiddle(ring);
  const small = smallSide(ring);
  // the pit is the one clear accent: never smaller than about a map unit, so it still shows when the whole is a few
  // millimeters on a phone's map, and never more than a third of the shape
  const pitR = Math.max(small * 0.11, Math.min(0.9 * u, small * 0.16, 2.2));
  const d = softPath(ring);
  const dash = later ? `${n2(1.2 * u)} ${n2(0.8 * u)}` : undefined;
  const crownR = Math.max(0.45 * u, Math.min(0.9, small / 10));
  // packed close, as the method plants them; capped so a large one stays light to draw
  const count = Math.max(8, Math.min(240, Math.round((small * small) / (crownR * crownR * 2.2))));
  const crowns = insideRing(ring, count, rnd, crownR * 0.4).filter((p) => Math.hypot(p.x - m.x, p.y - m.y) > pitR + crownR * 0.6);
  if (ink) {
    return (
      <g pointerEvents="none" data-item={id}>
        <path d={d} fill="none" stroke={INK} strokeWidth={n2(0.24 * u)} strokeDasharray={dash} />
        <path d={crowns.map((p) => `M${n2(p.x + crownR * 0.7)} ${n2(p.y)}a${n2(crownR * 0.7)} ${n2(crownR * 0.7)} 0 1 0 0.01 0`).join("")} fill="none" stroke={INK} strokeWidth={n2(0.08 * u)} />
        <circle cx={n2(m.x)} cy={n2(m.y)} r={n2(pitR)} fill={INK} fillOpacity={0.55} />
      </g>
    );
  }
  const greens = season === "autumn" ? AUTUMN : CROWNS;
  const bare = season === "winter";
  return (
    <g pointerEvents="none" data-item={id} data-shaped="" opacity={later ? 0.65 : undefined}>
      {/* the mulched ground, a little wider than the planting, and the deep shade under a canopy packed this close */}
      <path d={softPath(offsetRing(ring, 0.5 * u))} fill="#5a4630" fillOpacity={0.35} />
      <path d={d} fill="#4f3f2c" fillOpacity={0.88} stroke="#2a2118" strokeOpacity={0.5} strokeWidth={n2(0.16 * u)} strokeDasharray={dash} />
      {!bare && <path d={softPath(offsetRing(ring, -crownR * 0.3))} fill="#1f3322" fillOpacity={0.3} />}
      {/* the crowns, smallest to the rim, each a soft leafy round */}
      {crowns.map((p, i) => {
        const r = crownR * (0.7 + rnd() * 0.6);
        const c = greens[i % greens.length];
        // each crown lit from the upper left, so a packed canopy reads as many young trees and not one dark mass
        return (
          <g key={i}>
            <path d={leafyPath(p.x, p.y, bare ? r * 0.6 : r, rnd, 7)} fill={bare ? "#8a7a62" : c} fillOpacity={bare ? 0.55 : 0.97} stroke={shade(bare ? "#8a7a62" : c, -0.35)} strokeWidth={n2(0.05 * u)} />
            {!bare && <circle cx={n2(p.x - r * 0.28)} cy={n2(p.y - r * 0.3)} r={n2(r * 0.42)} fill={shade(c, 0.35)} fillOpacity={0.55} />}
          </g>
        );
      })}
      {/* the pit at the middle: a straw rim, the dark compost, a few crumbs of it */}
      <circle cx={n2(m.x)} cy={n2(m.y)} r={n2(pitR * 1.22)} fill="#e2c27a" stroke="#f3e2b3" strokeWidth={n2(0.12 * u)} />
      <circle cx={n2(m.x)} cy={n2(m.y)} r={n2(pitR)} fill="#3b2a1c" />
      <path d={dotsPath(Array.from({ length: 6 }, () => ({ x: m.x + (rnd() - 0.5) * pitR, y: m.y + (rnd() - 0.5) * pitR })))} fill="none" stroke="#7a5a3a" strokeWidth={n2(0.18 * u)} strokeLinecap="round" />
    </g>
  );
});
