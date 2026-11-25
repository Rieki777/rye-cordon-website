/*
 * The map's arithmetic: how much room each item takes on the land (its
 * footprint), where its stake number and name go, and what a screen reader
 * hears for it. Pure functions, so the drawing code stays small and the
 * tests can reach them.
 */

import { crownAt, itemName, plantPoints } from "@shared/wedding/geometry";
import { ROLE_KIND, type Item, type ItemRole, type Point, type Years } from "@shared/wedding/types";

/** Who has claimed an item, as the screens pass it in. */
export interface ClaimInfo {
  label?: string;
  full: boolean;
  mine?: boolean;
}

export interface ItemAriaExtras {
  spot?: number;
  claim?: ClaimInfo;
  planted?: boolean;
  /** the map shows claims and nobody has claimed this one */
  unclaimed?: boolean;
}

/** What a screen reader says for an item: its name, its place in the speech, and its state. */
export function itemAria(item: Pick<Item, "role" | "plantId" | "custom" | "label" | "qty" | "when" | "round">, extras: ItemAriaExtras = {}): string {
  const name = itemName(item);
  const parts: string[] = [name];
  const label = item.label.trim();
  if (label && label.toLowerCase() !== name.toLowerCase()) parts.push(label);
  if (item.qty > 1) parts.push(`${item.qty} plants`);
  if (extras.spot !== undefined) parts.push(`spot ${extras.spot}`);
  const c = extras.claim;
  if (c) {
    if (c.mine) parts.push("you are bringing it");
    else if (c.label) parts.push(`brought by ${c.label}`);
    else parts.push("claimed");
    if (!c.full) parts.push("some still open");
  } else if (extras.unclaimed) {
    parts.push("not claimed yet");
  }
  if (extras.planted) parts.push("planted");
  if (item.when === "later") parts.push(item.round ? `planted later, ${item.round}` : "planted later");
  return parts.join(", ");
}

/* ---------------- footprints ---------------- */

export type FootShape = "circle" | "ellipse" | "box" | "capsule";

/** The room an item takes: a rotated box or ellipse, with half extents in meters. */
export interface Foot {
  id: string;
  shape: FootShape;
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  /** degrees, for rows */
  angle: number;
  /** where its stake number sits */
  first: Point;
  /** drawn width of one plant, 0 for places */
  crown: number;
  kind: "plant" | "place" | "gift";
}

/**
 * How big each place is, in meters, from the land's shorter side `S`: a share
 * of it, held between what the thing could really be in a backyard and on a
 * hectare. The couple's own `area` always wins.
 */
const clampN = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
function placeSize(role: ItemRole, S: number): [number, number] {
  const sq = (share: number, lo: number, hi: number): [number, number] => {
    const v = clampN(S * share, lo, hi);
    return [v, v];
  };
  const rect = (share: number, lo: number, hi: number, ratio: number): [number, number] => {
    const v = clampN(S * share, lo, hi);
    return [v, v * ratio];
  };
  switch (role) {
    case "pond":
      return rect(0.16, 2, 16, 0.8);
    case "house":
      return rect(0.07, 2.4, 6, 0.8);
    case "garden":
      return rect(0.12, 2, 12, 0.75);
    case "mound":
      return sq(0.055, 1.2, 5.2);
    case "gazebo":
      return sq(0.05, 1.2, 4);
    case "sleep-shelter":
      return rect(0.05, 1.8, 5, 0.6);
    case "bath":
      return sq(0.036, 1.2, 3.6);
    case "hives":
      return sq(0.1, 2, 10);
    case "hens":
      return sq(0.07, 1.8, 6.8);
    case "goats":
      return sq(0.085, 2.2, 8.4);
    default:
      return sq(0.024, 0.6, 2.4);
  }
}
const ELLIPSE_ROLES = new Set<ItemRole>(["pond"]);
const BOX_ROLES = new Set<ItemRole>(["house", "garden", "sleep-shelter"]);

/** The larger side of the land, which sizes the map's small marks. */
export const larger = (w: number, d: number) => Math.max(w, d, 1);

export function footOf(item: Item, years: Years, w: number, d: number): Foot | null {
  if (!item.at) return null;
  const L = larger(w, d);
  const kind = ROLE_KIND[item.role];
  const { at } = item;
  if (kind === "plant") {
    const crown = Math.max(crownAt(item, years), L * 0.0125);
    if (item.row) {
      const dx = item.row.x - at.x;
      const dy = item.row.y - at.y;
      const len = Math.hypot(dx, dy);
      return {
        id: item.id,
        shape: "capsule",
        cx: at.x + dx / 2,
        cy: at.y + dy / 2,
        rx: len / 2 + crown / 2,
        ry: crown / 2,
        angle: (Math.atan2(dy, dx) * 180) / Math.PI,
        first: at,
        crown,
        kind,
      };
    }
    if (item.area) {
      return {
        id: item.id,
        shape: "box",
        cx: at.x,
        cy: at.y,
        rx: item.area.w / 2,
        ry: item.area.h / 2,
        angle: 0,
        first: plantPoints(item)[0] ?? at,
        crown,
        kind,
      };
    }
    return { id: item.id, shape: "circle", cx: at.x, cy: at.y, rx: crown / 2, ry: crown / 2, angle: 0, first: at, crown, kind };
  }
  let [pw, ph] = placeSize(item.role, Math.min(w, d));
  if (item.area) {
    pw = item.area.w;
    ph = item.area.h;
  }
  // on a very large land a place still has to be seen
  const grow = Math.max(1, (L * 0.02) / Math.max(pw, ph));
  pw *= grow;
  ph *= grow;
  const shape: FootShape = ELLIPSE_ROLES.has(item.role) ? "ellipse" : BOX_ROLES.has(item.role) ? "box" : "circle";
  const rx = shape === "circle" ? Math.min(pw, ph) / 2 : pw / 2;
  const ry = shape === "circle" ? rx : ph / 2;
  return { id: item.id, shape, cx: at.x, cy: at.y, rx, ry, angle: 0, first: at, crown: 0, kind };
}

/** A plain bounding radius, for rings and glows around a foot. */
export function footRadius(f: Foot): number {
  return Math.max(f.rx, f.ry);
}

/* ---------------- numbers and names ---------------- */

interface Disc {
  x: number;
  y: number;
}

/** Nudge stake discs apart so two neighbors never sit on top of each other. */
export function placeDiscs(wanted: { id: string; x: number; y: number }[], r: number): Map<string, Disc> {
  const placed: Disc[] = [];
  const out = new Map<string, Disc>();
  const step = r * 2.15;
  const tries: [number, number][] = [
    [0, 0], [1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1], [2, 0], [0, 2], [-2, 0], [0, -2],
  ];
  for (const w of wanted) {
    let pick: Disc = { x: w.x, y: w.y };
    for (const [tx, ty] of tries) {
      const c = { x: w.x + tx * step, y: w.y + ty * step };
      if (placed.every((p) => Math.hypot(p.x - c.x, p.y - c.y) >= r * 2.05)) {
        pick = c;
        break;
      }
    }
    placed.push(pick);
    out.set(w.id, pick);
  }
  return out;
}

export interface LabelRequest {
  id: string;
  text: string;
  /** the point the name belongs to */
  x: number;
  y: number;
  /** how far from that point the name must stay clear */
  clear: number;
}

export interface LabelSpot {
  x: number;
  y: number;
  anchor: "middle" | "start" | "end";
}

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
const hit = (a: Box, b: Box) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

/**
 * Put each name below its item, or above, or beside it, whichever is free of
 * the stake discs and the other names. Names are set in the order given.
 */
export function placeLabels(
  reqs: LabelRequest[],
  size: number,
  obstacles: Box[],
  bounds: { w: number; d: number },
): Map<string, LabelSpot> {
  const out = new Map<string, LabelSpot>();
  const taken: Box[] = [...obstacles];
  const h = size * 1.05;
  const gap = size * 0.25;
  for (const r of reqs) {
    const wide = r.text.length * size * 0.4;
    const cands: LabelSpot[] = [
      { x: r.x, y: r.y + r.clear + gap + h * 0.8, anchor: "middle" },
      { x: r.x, y: r.y - r.clear - gap, anchor: "middle" },
      { x: r.x + r.clear + gap, y: r.y + h * 0.3, anchor: "start" },
      { x: r.x - r.clear - gap, y: r.y + h * 0.3, anchor: "end" },
      { x: r.x, y: r.y + r.clear + gap + h * 1.8, anchor: "middle" },
    ];
    const boxOf = (c: LabelSpot): Box => {
      let x0 = c.anchor === "middle" ? c.x - wide / 2 : c.anchor === "start" ? c.x : c.x - wide;
      x0 = Math.max(0.4, Math.min(bounds.w - wide - 0.4, x0));
      return { x0, y0: c.y - h * 0.8, x1: x0 + wide, y1: c.y + h * 0.25 };
    };
    let pick = cands[0];
    let pickBox = boxOf(pick);
    for (const c of cands) {
      const b = boxOf(c);
      const inside = b.y0 >= 0.2 && b.y1 <= bounds.d - 0.2;
      if (inside && taken.every((t) => !hit(t, b))) {
        pick = c;
        pickBox = b;
        break;
      }
    }
    // keep the chosen name on the land: shift the anchor so the box fits
    const mid = (pickBox.x0 + pickBox.x1) / 2;
    const fixed: LabelSpot =
      pick.anchor === "middle"
        ? { ...pick, x: mid }
        : pick.anchor === "start"
          ? { ...pick, x: pickBox.x0 }
          : { ...pick, x: pickBox.x1 };
    out.set(r.id, fixed);
    taken.push(pickBox);
  }
  return out;
}

/** Cut a long name so it never runs across the map. */
export const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}...` : s);
