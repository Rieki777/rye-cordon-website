/*
 * Small crops of the map's painted sprites, for a tile or a card outside the
 * map (the palette, the home looks). It only reads the atlas catalog and
 * returns CSS for a box of a given size, using the half-size atlases the map
 * already loads on a phone. A kind the catalog no longer has gives null, so
 * the caller keeps its own drawing.
 */

import { ATLASES, SPRITES } from "./atlas";

const BASE = "/images/space/";

function hexRgb(c: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(c.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** The name of a painted sprite of this kind, the one nearest the color when one is given. */
export function spriteFor(kind: string, color?: string): string | null {
  const names = Object.keys(SPRITES).filter((n) => SPRITES[n].k === kind);
  if (!names.length) return null;
  const want = color ? hexRgb(color) : null;
  if (!want) return names[0];
  let best = names[0];
  let far = Infinity;
  for (const n of names) {
    const c = hexRgb(SPRITES[n].c);
    if (!c) continue;
    const d = (c[0] - want[0]) ** 2 + (c[1] - want[1]) ** 2 + (c[2] - want[2]) ** 2;
    if (d < far) {
      far = d;
      best = n;
    }
  }
  return best;
}

/**
 * CSS for an element that shows one sprite whole, its longer side `size`
 * pixels. The element is exactly the sprite's shape, so nothing of the
 * neighbors in the atlas shows; center it in its own box.
 */
export function thumbStyle(name: string, size: number): Record<string, string> | null {
  const s = SPRITES[name];
  if (!s) return null;
  const atlas = ATLASES[s.a];
  const [x, y, w, h] = s.r;
  const k = size / Math.max(w, h);
  const px = (v: number) => `${Math.round(v * 100) / 100}px`;
  return {
    backgroundImage: `url(${BASE}${s.a}-sm.webp)`,
    backgroundRepeat: "no-repeat",
    backgroundSize: `${px(atlas.w * k)} ${px(atlas.h * k)}`,
    backgroundPosition: `${px(-x * k)} ${px(-y * k)}`,
    width: px(w * k),
    height: px(h * k),
  };
}
