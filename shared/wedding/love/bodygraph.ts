/*
 * Where the bodygraph's nine centers and 64 gates sit on the page (lane 6a).
 *
 * The layout is the usual Human Design bodygraph, drawn new for this app: Head
 * and Ajna at the top, the Throat, the G diamond with the Heart beside it, the
 * Spleen and Solar Plexus at either side, the Sacral and the Root at the
 * bottom. Each gate sits on the edge of its own center facing the center its
 * channel leads to, so every channel can be drawn as one soft line between two
 * gate points. Pure numbers: server/wedding/loveBodygraph.test.ts checks that
 * every gate of ./geneKeys.ts CENTERS has a point inside its own center, and
 * that no two centers' boxes touch, since a center is what a finger taps: the
 * gates inside it are then chosen from a list beside the drawing.
 */

import type { Center } from "./geneKeys";

export const BODYGRAPH_VIEW = { w: 320, h: 530 } as const;

export type Pt = readonly [number, number];

/** Each center's outline: a polygon, drawn with rounded joins. */
export const CENTER_SHAPES: Record<Center, readonly Pt[]> = {
  Head: [[160, 16], [196, 78], [124, 78]],
  Ajna: [[122, 100], [198, 100], [160, 160]],
  Throat: [[124, 176], [196, 176], [196, 248], [124, 248]],
  G: [[160, 262], [194, 300], [160, 338], [126, 300]],
  Heart: [[232, 290], [262, 340], [202, 340]],
  Spleen: [[20, 348], [82, 390], [20, 432]],
  SolarPlexus: [[300, 348], [300, 432], [238, 390]],
  Sacral: [[128, 372], [192, 372], [192, 434], [128, 434]],
  Root: [[128, 458], [192, 458], [192, 518], [128, 518]],
};

/** A point a fraction t along the edge from p to q, pulled a little toward the shape's middle. */
function along(shape: readonly Pt[], from: number, to: number, t: number, pull = 0.18): Pt {
  const p = shape[from], q = shape[to];
  const cx = shape.reduce((s, v) => s + v[0], 0) / shape.length;
  const cy = shape.reduce((s, v) => s + v[1], 0) / shape.length;
  const x = p[0] + (q[0] - p[0]) * t, y = p[1] + (q[1] - p[1]) * t;
  return [Math.round((x + (cx - x) * pull) * 10) / 10, Math.round((y + (cy - y) * pull) * 10) / 10];
}

const S = CENTER_SHAPES;

/** Where each gate's mark sits. */
export const GATE_POINTS: Record<number, Pt> = {
  // Head, along its base
  64: [140, 70], 61: [160, 70], 63: [180, 70],
  // Ajna: three along the top, two on the sides, one at the tip
  47: [139, 107], 24: [160, 107], 4: [181, 107], 17: [145, 128], 11: [175, 128], 43: [160, 146],
  // Throat
  62: [140, 184], 23: [160, 184], 56: [180, 184],
  16: [132, 202], 20: [132, 226],
  35: [188, 196], 12: [188, 213], 45: [188, 230],
  31: [143, 240], 8: [160, 240], 33: [176, 240],
  // G
  1: [160, 271], 7: [146, 285], 13: [174, 285], 10: [134, 300], 25: [186, 300], 15: [146, 315], 46: [174, 315], 2: [160, 329],
  // Heart
  21: [232, 304], 51: [220, 318], 26: [212, 334], 40: [251, 334],
  // Spleen: the upper edge toward the Throat and the Heart, the lower edge toward the Root
  48: along(S.Spleen, 0, 1, 0.14), 57: along(S.Spleen, 0, 1, 0.38), 44: along(S.Spleen, 0, 1, 0.62), 50: along(S.Spleen, 0, 1, 0.86),
  32: along(S.Spleen, 1, 2, 0.25), 28: along(S.Spleen, 1, 2, 0.5), 18: along(S.Spleen, 1, 2, 0.75),
  // Solar Plexus, the mirror of the Spleen
  36: along(S.SolarPlexus, 0, 2, 0.14), 22: along(S.SolarPlexus, 0, 2, 0.38), 37: along(S.SolarPlexus, 0, 2, 0.62), 6: along(S.SolarPlexus, 0, 2, 0.86),
  49: along(S.SolarPlexus, 2, 1, 0.25), 55: along(S.SolarPlexus, 2, 1, 0.5), 30: along(S.SolarPlexus, 2, 1, 0.75),
  // Sacral
  5: [143, 379], 14: [160, 379], 29: [177, 379],
  34: [135, 392], 27: [135, 415], 59: [185, 404],
  42: [143, 427], 3: [160, 427], 9: [177, 427],
  // Root
  53: [143, 465], 60: [160, 465], 52: [177, 465],
  54: [135, 478], 38: [135, 494], 58: [135, 509],
  19: [185, 478], 39: [185, 494], 41: [185, 509],
};

/** A few channels bow out so they do not cross a center. Everything else is drawn with a slight hand drawn curve. */
export const CHANNEL_BOW: Record<string, number> = {
  "20-34": 34,
  "10-34": 6,
  "20-57": -8,
  "26-44": -4,
  "35-36": -10,
  "12-22": -8,
};

/** A soft path between two gate points: a quadratic curve bowed `bow` units to the left of travel. */
export function channelPath(a: Pt, b: Pt, bow: number): string {
  const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const len = Math.hypot(dx, dy) || 1;
  const cx = mx + (-dy / len) * bow, cy = my + (dx / len) * bow;
  const r = (n: number) => Math.round(n * 10) / 10;
  return `M${r(a[0])} ${r(a[1])} Q${r(cx)} ${r(cy)} ${r(b[0])} ${r(b[1])}`;
}

/** The point halfway along that curve, where the two halves of a channel meet. */
export function channelMid(a: Pt, b: Pt, bow: number): Pt {
  const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const len = Math.hypot(dx, dy) || 1;
  const cx = mx + (-dy / len) * bow, cy = my + (dx / len) * bow;
  // a quadratic curve at t = 0.5
  return [0.25 * a[0] + 0.5 * cx + 0.25 * b[0], 0.25 * a[1] + 0.5 * cy + 0.25 * b[1]];
}

/** Is a point inside a polygon (or on its edge, within a hair)? */
export function inside(pt: Pt, poly: readonly Pt[]): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > pt[1] !== yj > pt[1] && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

/** The middle of a center's outline, for its label. */
export function centerMiddle(c: Center): Pt {
  const s = CENTER_SHAPES[c];
  return [s.reduce((t, v) => t + v[0], 0) / s.length, s.reduce((t, v) => t + v[1], 0) / s.length];
}
