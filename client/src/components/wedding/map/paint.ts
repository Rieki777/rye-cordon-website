/*
 * The brush: the shapes the map is painted with, as plain path strings. A
 * leafy crown with a ragged edge, a conifer's star of branches, the bare
 * limbs of a winter tree, loose dabs of wash, a wobbly bank, a hand-ruled
 * box. Every shape takes a seeded random stream, so the same tree is the
 * same tree on every screen, every redraw and every print. Pure, no React.
 */

import { n2 } from "./palette";

type Rnd = () => number;
const TAU = Math.PI * 2;

/** How much drawing a crown gets, from how large it is on the map (its radius in hundredths of the land). */
export function detailOf(k: number): 0 | 1 | 2 | 3 {
  return k < 0.8 ? 0 : k < 1.9 ? 1 : k < 3.6 ? 2 : 3;
}

/**
 * A leafy crown seen from above: a ring of small rounded leaf clumps with a
 * sharp little notch between each, on a base that is never quite a circle.
 * `fine` gives every clump a second, smaller notch, for crowns large enough
 * to show it. The shape keeps to the true size: its edge runs around `r`.
 */
export function leafyPath(cx: number, cy: number, r: number, rnd: Rnd, lobes: number, fine = false): string {
  const p1 = rnd() * TAU;
  const p2 = rnd() * TAU;
  const a0 = rnd() * TAU;
  const step = TAU / lobes;
  const wob = (a: number) => 1 + 0.06 * Math.sin(2 * a + p1) + 0.045 * Math.sin(3 * a + p2);
  const va: number[] = [];
  const vr: number[] = [];
  for (let i = 0; i < lobes; i++) {
    va.push(a0 + (i + (rnd() - 0.5) * 0.5) * step);
    vr.push(r * (0.8 + rnd() * 0.1) * wob(va[i]));
  }
  const at = (a: number, d: number) => `${n2(cx + Math.cos(a) * d)} ${n2(cy + Math.sin(a) * d)}`;
  let d = `M${at(va[0], vr[0])}`;
  for (let i = 0; i < lobes; i++) {
    const j = (i + 1) % lobes;
    const a = va[i];
    const b = j === 0 ? va[0] + TAU : va[j];
    const reach = r * (1.2 + rnd() * 0.2);
    if (fine) {
      const m = a + (b - a) * (0.42 + rnd() * 0.16);
      const nr = r * (0.92 + rnd() * 0.08) * wob(m);
      d += `Q${at((a + m) / 2, reach * wob(a) * 0.98)} ${at(m, nr)}Q${at((m + b) / 2, reach * wob(b))} ${at(b, vr[j])}`;
    } else {
      const m = (a + b) / 2 + (rnd() - 0.5) * 0.3 * step;
      d += `Q${at(m, reach * wob(m))} ${at(b, vr[j])}`;
    }
  }
  return d + "Z";
}

/** Part of a leafy edge, open, for the heavier side of an ink sketch: the clumps from angle `from` over `sweep` radians. */
export function leafyArc(cx: number, cy: number, r: number, rnd: Rnd, lobes: number, from: number, sweep: number): string {
  const count = Math.max(2, Math.round((lobes * sweep) / TAU));
  const step = sweep / count;
  const at = (a: number, d: number) => `${n2(cx + Math.cos(a) * d)} ${n2(cy + Math.sin(a) * d)}`;
  let a = from;
  let d = `M${at(a, r * (0.82 + rnd() * 0.08))}`;
  for (let i = 0; i < count; i++) {
    const b = a + step * (0.85 + rnd() * 0.3);
    d += `Q${at((a + b) / 2, r * (1.2 + rnd() * 0.18))} ${at(b, r * (0.82 + rnd() * 0.08))}`;
    a = b;
  }
  return d;
}

/** A conifer from above: a star of branch tips, some long and some short. */
export function starPath(cx: number, cy: number, r: number, rnd: Rnd, points: number, deep = 0.66): string {
  const a0 = rnd() * TAU;
  const step = TAU / points;
  let d = "";
  for (let i = 0; i < points; i++) {
    const a = a0 + (i + (rnd() - 0.5) * 0.3) * step;
    const tip = r * (0.93 + rnd() * 0.16);
    const dip = r * (deep + rnd() * 0.12);
    d += `${i ? "L" : "M"}${n2(cx + Math.cos(a) * tip)} ${n2(cy + Math.sin(a) * tip)}L${n2(cx + Math.cos(a + step / 2) * dip)} ${n2(cy + Math.sin(a + step / 2) * dip)}`;
  }
  return d + "Z";
}

/** One loose dab of wash: a small closed blob that is never the same twice. */
export function dab(cx: number, cy: number, rx: number, ry: number, rnd: Rnd, n = 6, wobble = 0.22): string {
  const a0 = rnd() * TAU;
  const pts: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = a0 + (i / n) * TAU;
    const k = 1 + (rnd() - 0.5) * 2 * wobble;
    pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]);
  }
  let d = `M${n2((pts[n - 1][0] + pts[0][0]) / 2)} ${n2((pts[n - 1][1] + pts[0][1]) / 2)}`;
  for (let i = 0; i < n; i++) {
    const q = pts[(i + 1) % n];
    d += `Q${n2(pts[i][0])} ${n2(pts[i][1])} ${n2((pts[i][0] + q[0]) / 2)} ${n2((pts[i][1] + q[1]) / 2)}`;
  }
  return d + "Z";
}

/** A few dabs scattered inside a crown, as one path: the darker hollows or the sunlit tops. */
export function dabs(cx: number, cy: number, r: number, rnd: Rnd, count: number, size: number, spread = 0.62, lean = 0): string {
  let d = "";
  for (let i = 0; i < count; i++) {
    const a = rnd() * TAU;
    const k = Math.sqrt(rnd()) * spread;
    const s = r * size * (0.7 + rnd() * 0.6);
    d += dab(cx + Math.cos(a) * r * k + lean * r, cy + Math.sin(a) * r * k + lean * r, s, s * (0.7 + rnd() * 0.5), rnd, 5);
  }
  return d;
}

/** Points scattered in a disc, for blossom, fruit and specks. */
export function scatter(cx: number, cy: number, r: number, rnd: Rnd, count: number, spread = 0.74): { x: number; y: number }[] {
  return Array.from({ length: count }, () => {
    const a = rnd() * TAU;
    const k = Math.sqrt(rnd()) * spread;
    return { x: cx + Math.cos(a) * r * k, y: cy + Math.sin(a) * r * k };
  });
}

/** Round dots as one path (zero-length strokes with round caps). */
export const dotsPath = (pts: { x: number; y: number }[]) => pts.map((p) => `M${n2(p.x)} ${n2(p.y)}h0`).join("");

/**
 * The bare limbs of a deciduous tree in winter, seen from above: limbs that
 * bend a little as they leave the trunk and fork twice. Two paths, so the
 * limbs can be drawn heavier than the twigs.
 */
export function branches(cx: number, cy: number, r: number, rnd: Rnd, level: number): { limbs: string; twigs: string } {
  const n = level === 0 ? 3 : level === 1 ? 5 : level === 2 ? 6 : 7;
  const a0 = rnd() * TAU;
  let limbs = "";
  let twigs = "";
  for (let i = 0; i < n; i++) {
    const a = a0 + ((i + (rnd() - 0.5) * 0.5) / n) * TAU;
    const len = r * (0.74 + rnd() * 0.26);
    const bend = (rnd() - 0.5) * 0.5;
    const mx = cx + Math.cos(a + bend) * len * 0.5;
    const my = cy + Math.sin(a + bend) * len * 0.5;
    const ex = cx + Math.cos(a) * len;
    const ey = cy + Math.sin(a) * len;
    limbs += `M${n2(cx)} ${n2(cy)}Q${n2(mx)} ${n2(my)} ${n2(ex)} ${n2(ey)}`;
    if (level === 0) continue;
    const forks = level >= 2 ? [0.42, 0.68] : [0.6];
    for (const t of forks) {
      // a point on the limb, close enough to the curve for a twig to start from
      const fx = cx + (mx - cx) * t * 1.1 + (ex - mx) * t * t;
      const fy = cy + (my - cy) * t * 1.1 + (ey - my) * t * t;
      for (const side of [-1, 1]) {
        const ta = a + side * (0.5 + rnd() * 0.4);
        const tl = len * (0.3 + rnd() * 0.16) * (1.15 - t * 0.5);
        const tx = fx + Math.cos(ta) * tl;
        const ty = fy + Math.sin(ta) * tl;
        twigs += `M${n2(fx)} ${n2(fy)}L${n2(tx)} ${n2(ty)}`;
        if (level === 3) {
          const sa = ta + side * (0.4 + rnd() * 0.3);
          twigs += `M${n2(fx + (tx - fx) * 0.6)} ${n2(fy + (ty - fy) * 0.6)}l${n2(Math.cos(sa) * tl * 0.5)} ${n2(Math.sin(sa) * tl * 0.5)}`;
        }
      }
    }
  }
  return { limbs, twigs };
}

/** A box drawn by hand: corners that are not quite square and sides that bow a hair. */
export function wobblyBox(x0: number, y0: number, w: number, h: number, rnd: Rnd, wob: number, round = 0): string {
  const j = () => (rnd() - 0.5) * 2 * wob;
  const c = Math.min(round, w / 2, h / 2);
  const p = [
    [x0 + c + j(), y0 + j()],
    [x0 + w - c + j(), y0 + j()],
    [x0 + w + j(), y0 + c + j()],
    [x0 + w + j(), y0 + h - c + j()],
    [x0 + w - c + j(), y0 + h + j()],
    [x0 + c + j(), y0 + h + j()],
    [x0 + j(), y0 + h - c + j()],
    [x0 + j(), y0 + c + j()],
  ];
  const corner = [
    [x0 + w, y0],
    [x0 + w, y0 + h],
    [x0, y0 + h],
    [x0, y0],
  ];
  let d = `M${n2(p[0][0])} ${n2(p[0][1])}`;
  for (let s = 0; s < 4; s++) {
    const a = p[s * 2];
    const b = p[s * 2 + 1];
    const next = p[(s * 2 + 2) % 8];
    // the side bows a little, then the corner turns
    d += `Q${n2((a[0] + b[0]) / 2 + j())} ${n2((a[1] + b[1]) / 2 + j())} ${n2(b[0])} ${n2(b[1])}`;
    d += c > 0 ? `Q${n2(corner[s][0])} ${n2(corner[s][1])} ${n2(next[0])} ${n2(next[1])}` : `L${n2(next[0])} ${n2(next[1])}`;
  }
  return d + "Z";
}

/** Short level strokes inside an oval, of uneven length: an ink hatch for water. */
export function waterHatch(cx: number, cy: number, rx: number, ry: number, rnd: Rnd, rows: number): string {
  let d = "";
  for (let i = 0; i < rows; i++) {
    const t = ((i + 0.5) / rows) * 2 - 1;
    const y = cy + t * ry * 0.82;
    const half = rx * Math.sqrt(Math.max(0, 1 - t * t)) * 0.84;
    let x = cx - half + rnd() * half * 0.3;
    while (x < cx + half) {
      const len = half * (0.16 + rnd() * 0.3);
      const end = Math.min(cx + half, x + len);
      if (end - x > half * 0.06) d += `M${n2(x)} ${n2(y)}H${n2(end)}`;
      x = end + half * (0.1 + rnd() * 0.22);
    }
  }
  return d;
}

/** A line that wavers a little, as a hand draws it, from one point to another. */
export function shakyLine(x1: number, y1: number, x2: number, y2: number, rnd: Rnd, shake: number): string {
  const mx = (x1 + x2) / 2 + (rnd() - 0.5) * 2 * shake;
  const my = (y1 + y2) / 2 + (rnd() - 0.5) * 2 * shake;
  return `M${n2(x1)} ${n2(y1)}Q${n2(mx)} ${n2(my)} ${n2(x2)} ${n2(y2)}`;
}

/** A small tuft: a few short blades from one foot, for grass, reeds and herbs. */
export function tuft(x: number, y: number, h: number, rnd: Rnd, blades = 3, fan = 0.5, up = -Math.PI / 2): string {
  let d = "";
  for (let i = 0; i < blades; i++) {
    const a = up + (blades === 1 ? 0 : (i / (blades - 1) - 0.5) * 2 * fan) + (rnd() - 0.5) * 0.2;
    const len = h * (0.7 + rnd() * 0.5);
    d += `M${n2(x)} ${n2(y)}l${n2(Math.cos(a) * len)} ${n2(Math.sin(a) * len)}`;
  }
  return d;
}

/**
 * An edge that is alive: a rounded patch whose outline wanders in and out,
 * never a ruled box. `square` says how far it fills its corners: 1 is an
 * oval, smaller is fuller, so the patch still honors its width and height.
 */
export function grownEdge(cx: number, cy: number, rx: number, ry: number, rnd: Rnd, n: number, wobble: number, square = 0.6): string {
  const pts: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const k = 1 + (rnd() - 0.5) * 2 * wobble;
    pts.push([cx + Math.sign(c) * Math.pow(Math.abs(c), square) * rx * k, cy + Math.sign(s) * Math.pow(Math.abs(s), square) * ry * k]);
  }
  let d = `M${n2((pts[n - 1][0] + pts[0][0]) / 2)} ${n2((pts[n - 1][1] + pts[0][1]) / 2)}`;
  for (let i = 0; i < n; i++) {
    const q = pts[(i + 1) % n];
    d += `Q${n2(pts[i][0])} ${n2(pts[i][1])} ${n2((pts[i][0] + q[0]) / 2)} ${n2((pts[i][1] + q[1]) / 2)}`;
  }
  return d + "Z";
}
