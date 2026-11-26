/*
 * The map's paint box: colors for the ground, the water and the places, a
 * seeded random stream (so a forest looks the same on every render), and a
 * few small color helpers. Pure, no React.
 */

import type { ItemRole, Layer, Point, Season } from "@shared/wedding/types";

export const INK = "#2B2419";
export const PAPER = "#FBF6EA";
export const CREAM = "#FFFDF6";
export const GOLD = "#B8741A";
export const GOLD_LIGHT = "#E9B54E";
/** The gold of a ring drawn on the painting: softer than the border gold, so it belongs to the paint. */
export const RING_GOLD = "#c99a3b";
export const RIVER = "#2C6464";
export const RIVER_DEEP = "#1F4A4A";
/** Bark, from the site's forest palette: elders' pins and care marks. */
export const BARK = "#7a5230";
export const SUGGEST = BARK;

/** The meadow under everything, one pair per season: a ground and a darker wash. */
export const GROUND: Record<Season, { base: string; wash: string; light: string; fleck: string }> = {
  spring: { base: "#d6e6ac", wash: "#b7d489", light: "#eaf2c6", fleck: "#9fbf6c" },
  summer: { base: "#cfe0a8", wash: "#b3cf86", light: "#e3ecbc", fleck: "#98b868" },
  autumn: { base: "#e0d9a6", wash: "#cdbf82", light: "#eee6bd", fleck: "#b9a560" },
  winter: { base: "#e2e6d8", wash: "#cbd5c6", light: "#f1f3ea", fleck: "#b3bfb0" },
};

/** The same ground in dry country (arid and Mediterranean): golden grass, a savanna more than a meadow. */
export const GROUND_DRY: typeof GROUND = {
  spring: { base: "#dfe3a6", wash: "#c4cf88", light: "#eef0c4", fleck: "#a9b56c" },
  summer: { base: "#e6d99a", wash: "#d3c078", light: "#f1e8ba", fleck: "#b9a45c" },
  autumn: { base: "#e3cf94", wash: "#cfb673", light: "#efe2b6", fleck: "#b0965a" },
  winter: { base: "#dcdcbc", wash: "#c6c9a2", light: "#ecebd2", fleck: "#a8ab86" },
};

/** The warm brown of the pen line that runs through the site's paintings. */
export const SEPIA = "#5c4a2e";
/** Small wild things under the trees: berry bushes and wild strawberries. */
export const UNDERSTORY = { berry: "#8e3b5a", strawberry: "#c0392b", flower: "#fffaf0" };

export const WATER = {
  shallow: "#8cc0cd",
  deep: "#5c9aab",
  edge: "#4f8798",
  ice: "#c3dadf",
  ink: "#e3eff1",
};

/** A role's leaf color when the plant library has no color for it. */
export const ROLE_LEAF: Partial<Record<ItemRole, string>> = {
  "family-tree": "#2f5236",
  "great-tree": "#3f6b3c",
  "child-tree": "#7aa04f",
  "fence-tree": "#557f45",
  "fence-shrub": "#6f9440",
  orchard: "#7aa04f",
  berry: "#6f9440",
  groundcover: "#8fb36a",
  companion: "#7fa05a",
};

/** A food forest layer's leaf color when the plant library has no color for the plant. */
export const LAYER_LEAF: Record<Layer, string> = {
  1: "#2f5236",
  2: "#7aa04f",
  3: "#6f9440",
  4: "#7fb05a",
  5: "#8fb36a",
  6: "#6f9a4a",
  7: "#5f8a45",
  8: "#d8bf94",
  9: "#5fa07a",
};
/** The warm heart of a root plant, and the colors of the drawn lines. */
export const ROOT_HEART = "#c9783f";
export const LINE = { creek: "#5c9aab", creekEdge: "#4f8798", creekLight: "#bfe0e8", swale: "#2f8a84", berm: "#a88b5c", path: "#ead9b0", pathEdge: "#c9ac78" };

export const AUTUMN_DEFAULTS = ["#c9893a", "#b8562f", "#d9a23a", "#a8742e"];
export const BARE = "#a39784";

/* ---------------- seeded random ---------------- */

function hash(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** A repeatable stream of numbers in [0, 1), the same for the same seed. */
export function rng(seed: string): () => number {
  let a = hash(seed);
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------------- color helpers ---------------- */

// a map of a thousand plants asks for the same few dozen colors again and again: each is read once
const PARSED = new Map<string, [number, number, number]>();
function parse(hex: string): [number, number, number] {
  const got = PARSED.get(hex);
  if (got) return got;
  const h = hex.replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h.padEnd(6, "0");
  const out: [number, number, number] = [parseInt(full.slice(0, 2), 16), parseInt(full.slice(2, 4), 16), parseInt(full.slice(4, 6), 16)];
  if (PARSED.size > 4000) PARSED.clear();
  PARSED.set(hex, out);
  return out;
}

const to2 = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");

/** Blend two hex colors; t = 0 is all `a`, 1 is all `b`. */
export function mix(a: string, b: string, t: number): string {
  const [r1, g1, b1] = parse(a);
  const [r2, g2, b2] = parse(b);
  return `#${to2(r1 + (r2 - r1) * t)}${to2(g1 + (g2 - g1) * t)}${to2(b1 + (b2 - b1) * t)}`;
}

/** Lighter for t > 0, darker for t < 0. */
export function shade(hex: string, t: number): string {
  return t >= 0 ? mix(hex, "#ffffff", t) : mix(hex, "#000000", -t);
}

/** Round to two decimals, for smaller markup. */
export const n2 = (v: number) => Math.round(v * 100) / 100;

/** A closed, softly wobbling outline, as a smooth path. */
export function blobPath(cx: number, cy: number, rx: number, ry: number, seed: string, wobble = 0.07, n = 18): string {
  const rnd = rng(seed);
  const pts = Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    const k = 1 + (rnd() - 0.5) * 2 * wobble;
    return { x: cx + Math.cos(a) * rx * k, y: cy + Math.sin(a) * ry * k };
  });
  const mid = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const s = mid(pts[n - 1], pts[0]);
  let d = `M${n2(s.x)} ${n2(s.y)}`;
  for (let i = 0; i < n; i++) {
    const m = mid(pts[i], pts[(i + 1) % n]);
    d += `Q${n2(pts[i].x)} ${n2(pts[i].y)} ${n2(m.x)} ${n2(m.y)}`;
  }
  return d + "Z";
}
