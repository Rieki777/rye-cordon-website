/*
 * The paintings behind the pages: each one is whole (its files, its mask, the
 * color ground it loads over), every place in the bar has one of its own, and
 * a garden planted on another painting comes back on open ground.
 */

import { readFileSync, statSync } from "fs";
import path from "path";
import { inflateSync } from "zlib";
import { beforeAll, describe, expect, it } from "vitest";
import { SHAPES, hangOver, nearness, worldFor, type PaintingId } from "../client/src/components/living/world";
import { loadZones, settle, zoneOf } from "../client/src/components/living/zones";

const CLIENT = path.resolve(import.meta.dirname, "../client");
const DIR = path.join(CLIENT, "public/images/paintings");
const IDS = Object.keys(SHAPES) as PaintingId[];
const read = (file: string) => readFileSync(path.join(CLIENT, "src", file), "utf8");
const CSS = read("styles/frame.css");

/** a small PNG (8 bits a channel, no interlacing) as RGBA */
function png(file: string) {
  const b = readFileSync(file);
  const w = b.readUInt32BE(16);
  const h = b.readUInt32BE(20);
  const kind = b[25];
  expect([b[24], b[28]]).toEqual([8, 0]);
  const parts: Buffer[] = [];
  let palette = Buffer.alloc(0);
  for (let at = 8; at < b.length; ) {
    const n = b.readUInt32BE(at);
    const type = b.toString("latin1", at + 4, at + 8);
    const data = b.subarray(at + 8, at + 8 + n);
    if (type === "IDAT") parts.push(data);
    if (type === "PLTE") palette = Buffer.from(data);
    at += 12 + n;
  }
  const raw = inflateSync(Buffer.concat(parts));
  const bpp = { 2: 3, 3: 1, 6: 4 }[kind]!;
  const row = w * bpp;
  const px = Buffer.alloc(row * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (row + 1)];
    for (let x = 0; x < row; x++) {
      const a = x >= bpp ? px[y * row + x - bpp] : 0;
      const u = y ? px[(y - 1) * row + x] : 0;
      const c = y && x >= bpp ? px[(y - 1) * row + x - bpp] : 0;
      const p = a + u - c;
      const paeth = Math.abs(p - a) <= Math.abs(p - u) && Math.abs(p - a) <= Math.abs(p - c) ? a : Math.abs(p - u) <= Math.abs(p - c) ? u : c;
      px[y * row + x] = raw[y * (row + 1) + 1 + x] + [0, a, u, (a + u) >> 1, paeth][f];
    }
  }
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const [r, g, bl] = kind === 3 ? palette.subarray(px[i] * 3) : px.subarray(i * bpp);
    data.set([r, g, bl, 255], i * 4);
  }
  return { w, h, data };
}

/** the width and height written in a WebP file */
function webpSize(file: string) {
  const b = readFileSync(file);
  if (b.toString("latin1", 12, 16) === "VP8X") return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1];
  return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
}

// the page reads a mask through a picture and a canvas: here both read the file
beforeAll(async () => {
  const g = globalThis as Record<string, unknown>;
  class Picture {
    onload?: () => void;
    naturalWidth = 0;
    naturalHeight = 0;
    seen?: ReturnType<typeof png>;
    set src(url: string) {
      this.seen = png(path.join(CLIENT, "public", url.split("?")[0]));
      [this.naturalWidth, this.naturalHeight] = [this.seen.w, this.seen.h];
      queueMicrotask(() => this.onload?.());
    }
  }
  const was = [g.Image, g.document];
  g.Image = Picture;
  g.document = {
    createElement: () => {
      let seen: Picture["seen"];
      return { getContext: () => ({ drawImage: (img: Picture) => (seen = img.seen), getImageData: () => seen }) };
    },
  };
  await Promise.all(IDS.map(loadZones));
  [g.Image, g.document] = was;
});

describe("the paintings", () => {
  it.each(IDS)("%s has every file, a mask of its own shape and its colors in frame.css", (id) => {
    for (const f of ["full.webp", "full.avif", "mobile.webp", "mobile.avif", "phone.avif", "xl.avif", "zones.png"]) {
      const kb = statSync(path.join(DIR, `${id}-${f}`)).size / 1024;
      expect(kb, `${id}-${f}`).toBeGreaterThan(0.5);
      // decoration never weighs more than this, on any screen
      expect(kb, `${id}-${f}`).toBeLessThan(620);
    }
    const { w, h } = SHAPES[id];
    for (const f of ["full.webp", "mobile.webp"]) {
      const [fw, fh] = webpSize(path.join(DIR, `${id}-${f}`));
      expect(Math.abs(fh - (fw * h) / w), `${id}-${f} is ${fw}x${fh}`).toBeLessThan(2);
    }
    const mask = png(path.join(DIR, `${id}-zones.png`));
    expect(mask.w).toBe(180);
    expect(Math.abs(mask.h - (180 * h) / w)).toBeLessThanOrEqual(1);
    expect(CSS).toMatch(new RegExp(`\\.fj-track\\.is-${id} \\{ background: linear-gradient\\(#`));
    // the frame it hangs in has its shape too
    const ratio = h > 3000 ? /\.fj-track \{[^}]*aspect-ratio: 1440 \/ 5494/ : new RegExp(`\\.is-${id}\\b[^{]*\\{[^}]*aspect-ratio: ${w} / ${h}`);
    expect(CSS).toMatch(ratio);
  });

  it.each(IDS)("%s has open land and sky, and soil only where it says so", (id) => {
    const { data } = png(path.join(DIR, `${id}-zones.png`));
    const n = { sky: 0, meadow: 0, soil: 0 };
    for (let i = 0; i < data.length; i += 4) {
      const c = `${data[i]},${data[i + 1]},${data[i + 2]}`;
      if (c === "0,0,255") n.sky++;
      if (c === "0,255,0") n.meadow++;
      if (c === "128,64,0") n.soil++;
    }
    const all = data.length / 4;
    expect(n.meadow / all).toBeGreaterThan(0.06);
    expect(n.sky / all).toBeGreaterThan(0.02);
    expect(n.soil / all > 0.1).toBe(SHAPES[id].soil);
  });

  it("gives every place in the site bar a painting its neighbours don't have", () => {
    const nav = read("components/Layout.tsx").match(/const NAV = \[([\s\S]*?)\n\];/)![1];
    const hrefs = [...nav.matchAll(/href: "([^"]+)"/g)].map((m) => m[1]);
    expect(hrefs.length).toBeGreaterThan(5);
    const shown = hrefs.map((h) => worldFor(h)?.painting ?? h);
    shown.forEach((p, i) => i && expect(p, `${hrefs[i - 1]} and ${hrefs[i]}`).not.toBe(shown[i - 1]));
    // Rye's words, 2026-12-25: "I wanted them to have multiple like it did before"
    expect(new Set(shown).size).toBeGreaterThanOrEqual(6);
  });

  it("keeps the places Rye knows: the redwoods, the valley, the village and the library", () => {
    const at = (p: string) => worldFor(p)?.painting;
    expect([at("/blog"), at("/blog/lead-with-heart"), at("/speaking")]).toEqual(["redwoods", "redwoods", "redwoods"]);
    expect([at("/book"), at("/book/neighborgood"), at("/journey"), at("/resources")]).toEqual(["valley", "valley", "village", "library"]);
    expect([worldFor("/gift"), worldFor("/space"), worldFor("/speaking/one-sheet")]).toEqual([{ painting: "golden", ground: false }, null, null]);
  });
});

describe("a quick walk between pages", () => {
  const first = [{ id: "golden" as const, n: 0 }];

  it("keeps the painting you were looking at while the next ones are still on their way", () => {
    const seen = new Set([0]);
    const to = hangOver(hangOver(first, "redwoods", seen), "valley", seen);
    expect(to.map((h) => h.id)).toEqual(["golden", "valley"]);
  });

  it("going back fades the old painting in again over the half shown one", () => {
    const seen = new Set([0, 1]);
    const back = hangOver(hangOver(first, "valley", seen), "golden", seen);
    expect(back.map((h) => h.id)).toEqual(["golden", "valley", "golden"]);
    expect(new Set(back.map((h) => h.n)).size).toBe(3);
  });

  it("a page with the same painting changes nothing on the wall", () => {
    expect(hangOver(first, "golden", new Set([0]))).toBe(first);
  });
});

describe("a garden on another painting", () => {
  const NEW = IDS.filter((id) => SHAPES[id].near);
  const ALL: [number, number] = [0.01, 0.99];

  it.each(NEW)("%s: whatever was planted anywhere stands on open ground, with some room", (id) => {
    const standing: Array<[number, number]> = [];
    const moved: Array<[number, number]> = [];
    // 72 plants all over the old painting: in what is now a river, a roof, the light, the soil
    for (let i = 0; i < 72; i++) {
      const [u, v] = [((i * 37) % 72) / 72 + 0.005, i / 72 + 0.005];
      const at = settle(id, u, v, ALL, true, standing)!;
      expect(at, `${u}, ${v}`).not.toBeNull();
      expect(zoneOf(id, ...at)).toBe("meadow");
      if (zoneOf(id, u, v) === "meadow") expect(at).toEqual([u, v]);
      else moved.push(at);
      standing.push(at);
    }
    expect(moved.length).toBeGreaterThan(20);
    // they didn't all go to one spot
    expect(new Set(moved.map((p) => p.map((n) => n.toFixed(2)).join())).size).toBeGreaterThan(moved.length * 0.8);
  });

  it("the valley: a plant from the middle of the river, a green roof or the lake finds the grass", () => {
    const { data, w } = png(path.join(DIR, "valley-zones.png"));
    const zone = (u: number, v: number) => data.subarray((Math.floor(v * 322) * w + Math.floor(u * w)) * 4).subarray(0, 3).join();
    // the river's bend, the roof of the great house, the canoe, the dog, the couple on the path
    const awkward: Array<[number, number]> = [[0.37, 0.4], [0.62, 0.62], [0.24, 0.89], [0.76, 0.825], [0.22, 0.67]];
    for (const [u, v] of awkward) {
      expect(zone(u, v)).not.toBe("0,255,0");
      expect(zoneOf("valley", ...settle("valley", u, v, ALL, true, [])!)).toBe("meadow");
    }
  });

  it("a phone brings them into its own sight", () => {
    for (const id of NEW) {
      const at = settle(id, 0.03, 0.2, [0.35, 0.78], true, [])!;
      expect(at[0]).toBeGreaterThan(0.34);
      expect(at[0]).toBeLessThan(0.79);
    }
  });

  it("the older paintings keep their rule: what an early version put in the sky or the roots is gone", () => {
    expect(zoneOf("golden", 0.5, 0.05)).toBe("sky");
    expect(settle("golden", 0.5, 0.05, ALL, false, [])).toBeNull();
  });

  it("what grows far off stays small", () => {
    expect(nearness("golden", 0.5)).toBe(1);
    expect(nearness("valley", 0.05)).toBeLessThan(0.5);
    expect(nearness("valley", 0.9)).toBeGreaterThan(0.8);
    // nothing so small that a saved garden would drop it (forestStore keeps 0.2 and up; a phone plants at 0.62)
    for (const id of NEW) for (let v = 0; v <= 1; v += 0.01) expect(nearness(id, v) * 0.62 * 0.9).toBeGreaterThan(0.2);
  });
});
