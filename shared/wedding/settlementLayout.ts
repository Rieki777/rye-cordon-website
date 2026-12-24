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

/**
 * The smallest land's long side, by how many lands there are: with a few
 * neighbors every land is drawn larger, so the picture is lands and not an
 * empty meadow; from six on it is the usual size.
 */
export const minSideFor = (lands: number): number => (lands <= 3 ? 88 : lands <= 5 ? 72 : LAYOUT.minSide);

/** A land's box: its own ratio of width to depth, with a long side that grows with the log of its area. `lands`: how many stand on the map. */
export function boxOf(item: Pick<LayoutInput, "w" | "d" | "areaM2">, lands = 99): { w: number; h: number } {
  const w = Math.max(1, item.w);
  const d = Math.max(1, item.d);
  const aspect = Math.min(LAYOUT.maxAspect, Math.max(LAYOUT.minAspect, w / d));
  const area = Math.max(1, item.areaM2 || w * d);
  // 100 square meters (a yard) is the smallest; about three hectares and more the largest
  const t = Math.min(1, Math.max(0, (Math.log10(area) - 2) / 2.5));
  const least = minSideFor(lands);
  const long = least + (LAYOUT.maxSide - least) * t;
  return aspect >= 1 ? { w: long, h: long / aspect } : { w: long * aspect, h: long };
}

const round = (n: number) => Math.round(n * 100) / 100;

/**
 * Place every land. `items` in the order they joined. `firstAt`: the angle at which the first land stands (straight
 * up is minus a quarter turn), for a picture that has to be tall; left out, the ring starts where it always has.
 */
export function layoutSettlement(items: LayoutInput[], firstAt?: number): SettlementLayout {
  const clearingR = LAYOUT.clearingR + LAYOUT.clearingPerDomain * items.length;
  const boxes = items.map((it) => {
    const b = boxOf(it, items.length);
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
    const offset = ki === 0 && firstAt !== undefined ? firstAt - (2 * Math.PI * a[0]) / A : -Math.PI / 2 + ki * 0.37;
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

/* ---------------- the same picture in a frame of another shape ---------------- */

export interface FrameShape {
  /** never narrower than this ratio of width to height: the frame on a page keeps one width, whatever the number of lands */
  min?: number;
  /** exactly this ratio: a card's picture fills its card */
  exact?: number;
  /** let every land grow, all by the same share and up to this many times, while each still stands clear of the others, of the clearing and of the frame */
  grow?: number;
}

/**
 * The same layout fitted to a frame of another shape. A wider frame is
 * filled by moving the lands apart sideways from the clearing (never closer,
 * so nothing can come to overlap), not by leaving a band of empty meadow at
 * each side; a taller one gets meadow above and below. Then, if asked, every
 * land grows by one common share for as long as there is room, so a
 * settlement of two or three lands is a picture of lands and not of grass.
 * Pure: the same layout and shape always give the same answer.
 */
export function frameLayout(L: SettlementLayout, shape: FrameShape): SettlementLayout {
  let width = L.width;
  let height = L.height;
  const want = shape.exact ?? (shape.min !== undefined && width / height < shape.min ? shape.min : undefined);
  if (want !== undefined) {
    if (width / height < want) width = height * want;
    else height = width / want;
  }
  if (want === undefined && !((shape.grow ?? 1) > 1)) return L;
  const M = LAYOUT.margin;
  const { cx: ccx, cy: ccy, r: cr } = L.clearing;
  // how far the lands move apart sideways: found by halving, until the picture is as wide as the frame
  const span = (sx: number) => {
    let x0 = ccx - cr;
    let x1 = ccx + cr;
    for (const c of L.cells) {
      const x = ccx + (c.labelX - ccx) * sx;
      x0 = Math.min(x0, x - c.r);
      x1 = Math.max(x1, x + c.r);
    }
    return { x0, x1 };
  };
  let sx = 1;
  if (L.cells.length && width - L.width > 0.5) {
    let lo = 1;
    let hi = 6;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      const e = span(mid);
      if (e.x1 - e.x0 <= width - 2 * M) lo = mid;
      else hi = mid;
    }
    sx = lo;
  }
  const e = span(sx);
  const dx = (width - (e.x1 - e.x0)) / 2 - e.x0;
  const dy = (height - L.height) / 2;
  const nx = (x: number) => ccx + (x - ccx) * sx + dx;
  let cells = L.cells.map((c) => {
    const mx = nx(c.labelX);
    return { ...c, x: mx - c.w / 2, y: c.y + dy, cx: mx, cy: c.cy + dy, labelX: mx, labelY: c.labelY + dy };
  });
  const clearing = { cx: ccx + dx, cy: ccy + dy, r: cr };
  // growing: every land by the same share, about its own middle, its name still under it
  const top = shape.grow ?? 1;
  if (top > 1 && cells.length) {
    const gap = LAYOUT.gap * 0.55;
    const boxAt = (c: Cell, f: number) => ({ x0: c.cx - (c.w * f) / 2, x1: c.cx + (c.w * f) / 2, y0: c.cy - (c.h * f) / 2, y1: c.cy + (c.h * f) / 2 + LAYOUT.label });
    const fits = (f: number) => {
      const bs = cells.map((c) => boxAt(c, f));
      for (let i = 0; i < bs.length; i++) {
        const q = bs[i];
        if (q.x0 < M * 0.6 || q.y0 < M * 0.6 || q.x1 > width - M * 0.6 || q.y1 > height - M * 0.6) return false;
        // clear of the clearing: the nearest point of the box to its middle
        const px = Math.max(q.x0, Math.min(q.x1, clearing.cx));
        const py = Math.max(q.y0, Math.min(q.y1, clearing.cy));
        if (Math.hypot(px - clearing.cx, py - clearing.cy) < clearing.r + gap) return false;
        for (let j = i + 1; j < bs.length; j++) {
          const o = bs[j];
          if (q.x0 < o.x1 + gap && o.x0 < q.x1 + gap && q.y0 < o.y1 + gap && o.y0 < q.y1 + gap) return false;
        }
      }
      return true;
    };
    let f = 1;
    if (fits(1)) {
      let lo = 1;
      let hi = top;
      for (let i = 0; i < 24; i++) {
        const mid = (lo + hi) / 2;
        if (fits(mid)) lo = mid;
        else hi = mid;
      }
      f = lo;
    }
    if (f > 1.001) cells = cells.map((c) => ({ ...c, w: c.w * f, h: c.h * f, x: c.cx - (c.w * f) / 2, y: c.cy - (c.h * f) / 2, labelY: c.cy + (c.h * f) / 2 + 4 }));
  }
  // and the clearing itself widens into the room the lands leave round it (never more than double), with its house, school and grove:
  // with many lands the ring is wide, and a clearing kept small in its middle would be a speck
  let cg = 1;
  if (top > 1) {
    let room = Math.min(clearing.cx, clearing.cy, width - clearing.cx, height - clearing.cy) - M * 0.6;
    for (const c of cells) {
      const px = Math.max(c.x, Math.min(c.x + c.w, clearing.cx));
      const py = Math.max(c.y, Math.min(c.y + c.h + LAYOUT.label, clearing.cy));
      room = Math.min(room, Math.hypot(px - clearing.cx, py - clearing.cy) - LAYOUT.gap * 0.8);
    }
    cg = Math.max(1, Math.min(2, room / cr));
  }
  const spot = (q: CommonSpot): CommonSpot => {
    // (about the clearing's middle, so each stays where it stood within the clearing)
    const mx = ccx + (q.x + q.w / 2 - ccx) * cg + dx;
    const my = ccy + (q.y + q.h / 2 - ccy) * cg + dy;
    return { x: round(mx - (q.w * cg) / 2), y: round(my - (q.h * cg) / 2), w: round(q.w * cg), h: round(q.h * cg) };
  };
  return {
    width: round(width),
    height: round(height),
    clearing: { cx: round(clearing.cx), cy: round(clearing.cy), r: round(cr * cg) },
    common: { house: spot(L.common.house), school: spot(L.common.school), grove: spot(L.common.grove) },
    cells: cells.map((c) => ({ ...c, x: round(c.x), y: round(c.y), w: round(c.w), h: round(c.h), cx: round(c.cx), cy: round(c.cy), labelX: round(c.labelX), labelY: round(c.labelY) })),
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
/** A name with the places it may be written, best first; `must` names are never left out. */
export interface NameAsk {
  id: string;
  w: number;
  h: number;
  /** lower goes first */
  rank: number;
  /** where it may go: the middle of the top of the name, best first */
  spots: { x: number; y: number }[];
  /** a common place's name is always written: if every spot is taken it goes where it covers least */
  must?: boolean;
}

const area = (a: NameBox, b: { x: number; y: number; w: number; h: number }) => {
  // (a name's x is its middle; a thing's box here is given the same way)
  const ox = Math.max(0, Math.min(a.x + a.w / 2, b.x + b.w / 2) - Math.max(a.x - a.w / 2, b.x - b.w / 2));
  const oy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  return ox * oy;
};

/**
 * Where each name goes. In order of rank and then of the list, a name takes
 * the first of its spots where it lies inside the frame (moved sideways to
 * fit), on none of the things given (the common house, school and grove: a
 * name is beside what it names, never on it) and on no name already written.
 * A `must` name with no free spot goes where it covers least; any other name
 * with no free spot is left to a tap. No name is ever cut by the frame.
 */
export function seatNames(
  names: NameAsk[],
  frame: { w: number; h: number },
  things: { x: number; y: number; w: number; h: number }[] = [],
  pad = 2,
): Map<string, { x: number; y: number }> {
  const order = names.map((n, i) => ({ n, i })).sort((a, b) => a.n.rank - b.n.rank || a.i - b.i);
  const shown: NameBox[] = [];
  const out = new Map<string, { x: number; y: number }>();
  for (const { n } of order) {
    if (n.w + 2 * pad > frame.w) continue;
    let best: { box: NameBox; cost: number } | null = null;
    for (const s of n.spots) {
      const x = Math.min(frame.w - pad - n.w / 2, Math.max(pad + n.w / 2, s.x));
      const y = Math.min(frame.h - pad - n.h, Math.max(pad, s.y));
      const box: NameBox = { id: n.id, x, y, w: n.w, h: n.h, rank: n.rank };
      // a thing's box is given by its top left corner
      const onThings = things.reduce((sum, t) => sum + area(box, { x: t.x + t.w / 2, y: t.y, w: t.w, h: t.h }), 0);
      const onNames = shown.reduce((sum, o) => sum + (overlaps(o, box, pad) ? area(box, o) + 1 : 0), 0);
      const cost = onThings + onNames * 4;
      if (cost === 0) {
        best = { box, cost };
        break;
      }
      if (n.must && (!best || cost < best.cost)) best = { box, cost };
    }
    if (!best) continue;
    shown.push(best.box);
    out.set(n.id, { x: round(best.box.x), y: round(best.box.y) });
  }
  return out;
}

export function placeNames(names: NameBox[], pad = 2): Set<string> {
  const order = names.map((n, i) => ({ n, i })).sort((a, b) => a.n.rank - b.n.rank || a.i - b.i);
  const shown: NameBox[] = [];
  for (const { n } of order) if (!shown.some((s) => overlaps(s, n, pad))) shown.push(n);
  return new Set(shown.map((s) => s.id));
}
