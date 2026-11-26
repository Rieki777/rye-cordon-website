/*
 * Where each domain sits on a settlement's map (lane SETTLE). It is a
 * picture of neighbors, not a survey: each land keeps its own shape, drawn at
 * a size that grows gently with its area (a yard is never a speck beside a
 * hectare), and they stand in rings around the common clearing, which is
 * always open in the middle. Two domains or thirty, nothing overlaps and the
 * names have room under each land.
 *
 * Pure and stable: the same domains in the same order always give the same
 * picture, and the order is the order they joined, so a new neighbor takes
 * the next place and the others only slide a little along their ring.
 */

export interface LayoutInput {
  id: string;
  /** the land's width and depth in meters: only their ratio is kept */
  w: number;
  d: number;
  areaM2: number;
}

export interface Cell {
  id: string;
  /** the land's box, top left corner and size, in map units */
  x: number;
  y: number;
  w: number;
  h: number;
  /** the middle of the land */
  cx: number;
  cy: number;
  /** the room a land and its name take: a circle around the middle */
  r: number;
  /** where its name goes: the middle of the line under the land */
  labelX: number;
  labelY: number;
  ring: number;
}

export interface CommonSpot {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SettlementLayout {
  width: number;
  height: number;
  clearing: { cx: number; cy: number; r: number };
  common: { house: CommonSpot; school: CommonSpot; grove: CommonSpot };
  cells: Cell[];
}

export const LAYOUT = {
  /** the clearing, before it widens a little for each neighbor */
  clearingR: 56,
  clearingPerDomain: 1.2,
  /** the space kept between two lands */
  gap: 14,
  /** the room under a land for its name */
  label: 16,
  /** a land's long side: the smallest yard and the largest land */
  minSide: 56,
  maxSide: 112,
  /** the margin around the whole picture */
  margin: 12,
  /** a land's shape is kept within these ratios of width to depth */
  minAspect: 1 / 6,
  maxAspect: 6,
} as const;

/** How many lands each ring holds: 6, then 12, then 18, and on. */
export const ringCapacity = (k: number) => 6 * k;

/** A land's box: its own ratio of width to depth, with a long side that grows with the log of its area. */
export function boxOf(item: Pick<LayoutInput, "w" | "d" | "areaM2">): { w: number; h: number } {
  const w = Math.max(1, item.w);
  const d = Math.max(1, item.d);
  const aspect = Math.min(LAYOUT.maxAspect, Math.max(LAYOUT.minAspect, w / d));
  const area = Math.max(1, item.areaM2 || w * d);
  // 100 square meters (a yard) is the smallest; about three hectares and more the largest
  const t = Math.min(1, Math.max(0, (Math.log10(area) - 2) / 2.5));
  const long = LAYOUT.minSide + (LAYOUT.maxSide - LAYOUT.minSide) * t;
  return aspect >= 1 ? { w: long, h: long / aspect } : { w: long * aspect, h: long };
}

const round = (n: number) => Math.round(n * 100) / 100;

/** Place every land. `items` in the order they joined. */
export function layoutSettlement(items: LayoutInput[]): SettlementLayout {
  const clearingR = LAYOUT.clearingR + LAYOUT.clearingPerDomain * items.length;
  const boxes = items.map((it) => {
    const b = boxOf(it);
    // the circle that holds the land and the name under it
    const r = Math.hypot(b.w, b.h + LAYOUT.label) / 2;
    return { it, b, r };
  });

  // split into rings, inner first
  const rings: (typeof boxes)[] = [];
  let at = 0;
  for (let k = 1; at < boxes.length; k++) {
    rings.push(boxes.slice(at, at + ringCapacity(k)));
    at += ringCapacity(k);
  }

  const placed: { id: string; cx: number; cy: number; r: number; b: { w: number; h: number }; ring: number }[] = [];
  let prevR = 0;
  let prevMax = 0;
  rings.forEach((ring, ki) => {
    const maxR = Math.max(...ring.map((x) => x.r));
    let R = ki === 0 ? clearingR + LAYOUT.gap + maxR : prevR + prevMax + LAYOUT.gap + maxR;
    const n = ring.length;
    const a = ring.map((x) => x.r + LAYOUT.gap / 2);
    const A = a.reduce((s, v) => s + 2 * v, 0);
    // widen the ring until each land stands clear of the next
    if (n > 1) {
      for (let tries = 0; tries < 400; tries++) {
        let ok = true;
        for (let i = 0; i < n; i++) {
          const s = a[i] + a[(i + 1) % n];
          if (2 * R * Math.sin(Math.min(Math.PI / 2, (Math.PI * s) / A)) < s - 1e-9) {
            ok = false;
            break;
          }
        }
        if (ok) break;
        R *= 1.03;
      }
    }
    // each ring starts a little further round, so the rings do not line up in spokes
    const offset = -Math.PI / 2 + ki * 0.37;
    let cum = 0;
    ring.forEach((x, i) => {
      const angle = offset + (2 * Math.PI * (cum + a[i])) / A;
      cum += 2 * a[i];
      placed.push({ id: x.it.id, cx: R * Math.cos(angle), cy: R * Math.sin(angle), r: x.r, b: x.b, ring: ki + 1 });
    });
    prevR = R;
    prevMax = maxR;
  });

  // the whole picture's box, with the clearing in it
  let x0 = -clearingR;
  let y0 = -clearingR;
  let x1 = clearingR;
  let y1 = clearingR;
  for (const p of placed) {
    x0 = Math.min(x0, p.cx - p.r);
    y0 = Math.min(y0, p.cy - p.r);
    x1 = Math.max(x1, p.cx + p.r);
    y1 = Math.max(y1, p.cy + p.r);
  }
  const ox = LAYOUT.margin - x0;
  const oy = LAYOUT.margin - y0;
  const cx = round(ox);
  const cy = round(oy);
  const cells: Cell[] = placed.map((p) => {
    const mx = p.cx + ox;
    const my = p.cy + oy;
    // the land sits a little above the middle of its circle, its name under it
    const top = my - (p.b.h + LAYOUT.label) / 2;
    return {
      id: p.id,
      x: round(mx - p.b.w / 2),
      y: round(top),
      w: round(p.b.w),
      h: round(p.b.h),
      cx: round(mx),
      cy: round(top + p.b.h / 2),
      r: round(p.r),
      labelX: round(mx),
      labelY: round(top + p.b.h + 4),
      ring: p.ring,
    };
  });
  const r = clearingR;
  const spot = (fx: number, fy: number, w: number, h: number): CommonSpot => ({ x: round(cx + fx * r - w / 2), y: round(cy + fy * r - h / 2), w: round(w), h: round(h) });
  return {
    width: round(x1 - x0 + 2 * LAYOUT.margin),
    height: round(y1 - y0 + 2 * LAYOUT.margin),
    clearing: { cx, cy, r: round(r) },
    common: {
      house: spot(-0.44, -0.2, r * 0.38, r * 0.34),
      school: spot(0.44, -0.16, r * 0.4, r * 0.3),
      grove: spot(0, 0.42, r * 0.7, r * 0.42),
    },
    cells,
  };
}

/* ---------------- names that do not collide ---------------- */

export interface NameBox {
  id: string;
  /** the middle of the top of the name */
  x: number;
  y: number;
  w: number;
  h: number;
  /** lower goes first */
  rank: number;
}

const overlaps = (a: NameBox, b: NameBox, pad: number) =>
  Math.abs(a.x - b.x) * 2 < a.w + b.w + 2 * pad && a.y < b.y + b.h + pad && b.y < a.y + a.h + pad;

/**
 * Which names fit. Greedy, in order of rank and then of the list: a name is
 * shown only when it does not touch one already shown. The rest are left to a
 * tap, which opens the land with its name.
 */
export function placeNames(names: NameBox[], pad = 2): Set<string> {
  const order = names.map((n, i) => ({ n, i })).sort((a, b) => a.n.rank - b.n.rank || a.i - b.i);
  const shown: NameBox[] = [];
  for (const { n } of order) if (!shown.some((s) => overlaps(s, n, pad))) shown.push(n);
  return new Set(shown.map((s) => s.id));
}
