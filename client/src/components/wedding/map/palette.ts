/*
 * The map's paint box: colors for the ground, the water and the places, a
 * seeded random stream (so a forest looks the same on every render), and a
 * few small color helpers. Pure, no React.
 */

import type { ItemRole, Season } from "@shared/wedding/types";

export const INK = "#2B2419";
export const PAPER = "#FBF6EA";
export const CREAM = "#FFFDF6";
export const GOLD = "#B8741A";
export const GOLD_LIGHT = "#E9B54E";
export const RIVER = "#2C6464";
export const RIVER_DEEP = "#1F4A4A";
export const SUGGEST = "#C4572F";

/** The meadow under everything, one pair per season: a ground and a darker wash. */
export const GROUND: Record<Season, { base: string; wash: string; light: string }> = {
  spring: { base: "#d3e4a8", wash: "#bcd78f", light: "#e3efbd" },
  summer: { base: "#cfe0a8", wash: "#b9d38f", light: "#dfeab8" },
  autumn: { base: "#ddd9a2", wash: "#cfc78a", light: "#e8e3b4" },
  winter: { base: "#dde3d2", wash: "#cdd6c5", light: "#e9eee0" },
};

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

function parse(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h.padEnd(6, "0");
  return [parseInt(full.slice(0, 2), 16), parseInt(full.slice(2, 4), 16), parseInt(full.slice(4, 6), 16)];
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
