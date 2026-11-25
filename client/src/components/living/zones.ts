/*
 * Where things can happen on a scroll painting: a small color mask per
 * painting (`/images/paintings/<id>-zones.png`, 180px wide) marks its sky,
 * open meadow, water and soil. Airships launch in the sky, plants and
 * buildings go on meadow, and nothing grows in the air or the roots.
 * Built by `scripts/zones.py`; new paintings can ship a hand-painted mask.
 */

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
    img.src = `/images/paintings/${id}-zones.png`;
  });
  pending.set(id, p);
  return p;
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
