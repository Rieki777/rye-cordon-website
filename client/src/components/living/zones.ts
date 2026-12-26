/*
 * Where things can happen on a scroll painting: a small color mask per
 * painting (`/images/paintings/<id>-zones.png`, 180px wide) marks its sky,
 * open meadow, water and soil. Airships launch in the sky, plants and
 * buildings go on meadow, and nothing grows in the air or the roots.
 * Built by `scripts/zones.py`, where a new painting's land is drawn by hand.
 */

import { PAINT_V } from "./forest";

export type Zone = "sky" | "meadow" | "water" | "soil" | "blocked";

const COLORS: Array<[Zone, number, number, number]> = [
  ["sky", 0, 0, 255],
  ["meadow", 0, 255, 0],
  ["water", 0, 255, 255],
  ["soil", 128, 64, 0],
  ["blocked", 0, 0, 0],
];

type ZoneMap = { w: number; h: number; z: Uint8Array };
const maps = new Map<string, ZoneMap>();
const pending = new Map<string, Promise<void>>();

/** load a painting's mask once; resolves when ready (or quietly on failure) */
export function loadZones(id: string): Promise<void> {
  if (maps.has(id)) return Promise.resolve();
  const known = pending.get(id);
  if (known) return known;
  const p = new Promise<void>((resolve) => {
    const img = new Image();
    img.decoding = "async";
    img.fetchPriority = "high"; // 3 KB, and nothing can grow until it's here
    img.onload = () => {
      try {
        const c = document.createElement("canvas");
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        const g = c.getContext("2d", { willReadFrequently: true })!;
        g.drawImage(img, 0, 0);
        const d = g.getImageData(0, 0, c.width, c.height).data;
        const z = new Uint8Array(c.width * c.height);
        for (let i = 0; i < z.length; i++) {
          const r = d[i * 4];
          const gr = d[i * 4 + 1];
          const b = d[i * 4 + 2];
          let best = 4;
          let bd = Infinity;
          COLORS.forEach(([, cr, cg, cb], k) => {
            const dist = (r - cr) ** 2 + (gr - cg) ** 2 + (b - cb) ** 2;
            if (dist < bd) {
              bd = dist;
              best = k;
            }
          });
          z[i] = best;
        }
        maps.set(id, { w: c.width, h: c.height, z });
      } catch {
        /* a blocked canvas read: the fallback rules stay in charge */
      }
      resolve();
    };
    img.onerror = () => resolve();
    img.src = `/images/paintings/${id}-zones.png?v=${PAINT_V}`;
  });
  pending.set(id, p);
  return p;
}

/**
 * The nearest point of a zone to (u, v), searching outward ring by ring up
 * to `maxCells` mask cells (a cell is 8 painting pixels). Lands a little
 * inside the zone, so plants moved together don't stack on one spot.
 * `span` keeps it between two sides of the painting: what a phone shows of it.
 * `apart` are the ones already standing: it keeps `gap` cells away from them where there is room.
 * Null while the mask loads or when nothing is near enough.
 */
export function nearestOf(id: string, u: number, v: number, want: Zone, span: [number, number] = [0, 1], maxCells = 140, apart: Array<[number, number]> = [], gap = 0): [number, number] | null {
  const m = maps.get(id);
  if (!m) return null;
  const k = COLORS.findIndex(([z]) => z === want);
  const cx = Math.min(m.w - 1, Math.max(0, Math.floor(u * m.w)));
  const cy = Math.min(m.h - 1, Math.max(0, Math.floor(v * m.h)));
  const from = Math.max(0, Math.ceil(span[0] * m.w));
  const to = Math.min(m.w - 1, Math.floor(span[1] * m.w) - 1);
  const others = gap ? apart.map(([x, y]) => [x * m.w, y * m.h]) : [];
  const at = (x: number, y: number) => x >= from && y >= 0 && x <= to && y < m.h && m.z[y * m.w + x] === k && others.every(([ox, oy]) => Math.hypot(ox - x - 0.5, oy - y - 0.5) >= gap);
  let best: [number, number] | null = null;
  let bd = Infinity;
  // a ring is square, so the straight-line nearest can sit a few rings out:
  // keep looking until no further ring could hold anything closer
  for (let r = 0; r <= maxCells && r * r < bd; r++) {
    for (let dy = -r; dy <= r; dy++)
      // only the ring itself: all of its top and bottom row, and the two ends of the rows between
      for (let dx = -r; dx <= r; dx += Math.abs(dy) === r ? 1 : Math.max(1, 2 * r)) {
        if (!at(cx + dx, cy + dy)) continue;
        const d = dx * dx + dy * dy;
        if (d < bd) {
          bd = d;
          best = [cx + dx, cy + dy];
        }
      }
  }
  if (best) {
    // step a few cells further in, where the meadow is still meadow
    let [x, y] = best;
    const sx = Math.sign(x - cx);
    const sy = Math.sign(y - cy);
    // (with a distance to keep, the distance spreads them, and they find the same place on every visit)
    const go = 2 + (gap ? 0 : Math.floor(Math.random() * 6));
    for (let i = 0; i < go && at(x + sx, y + sy); i++) {
      x += sx;
      y += sy;
    }
    return [(x + 0.5) / m.w, (y + 0.5) / m.h];
  }
  // no room at that distance: closer together, and at last side by side
  return gap > 1 ? nearestOf(id, u, v, want, span, maxCells, apart, gap / 2) : null;
}

/**
 * Where a saved plant or building goes now: its own spot on the meadow. If the painting changed under it (a page got
 * another painting, a city or a grove came where a meadow was), the nearest meadow, with a little room between those
 * that had to move. `whole` = this painting is new to its garden, so what now lies in its light or its roots moves too;
 * on the older ones it was put there by an early version and quietly returns to the soil (null).
 * If the mask never came, everything stays where you left it: a guess would throw good plants away.
 */
export function settle(id: string, u: number, v: number, sight: [number, number], whole: boolean, standing: Array<[number, number]>): [number, number] | null {
  const z = zoneOf(id, u, v);
  if (!z) return [u, v];
  if (!whole && (z === "sky" || z === "soil")) return null;
  if (z === "meadow" && u >= sight[0] && u <= sight[1]) return [u, v];
  return nearestOf(id, u, v, "meadow", sight, whole ? 400 : 140, standing, whole ? 5 : 0);
}

/** the zone at painting coords (u, v in 0..1), or null while the mask loads */
export function zoneOf(id: string, u: number, v: number): Zone | null {
  const m = maps.get(id);
  if (!m) return null;
  if (u < 0 || u > 1 || v < 0 || v > 1) return v < 0 ? "sky" : "blocked";
  const x = Math.min(m.w - 1, Math.floor(u * m.w));
  const y = Math.min(m.h - 1, Math.floor(v * m.h));
  return COLORS[m.z[y * m.w + x]][0];
}
