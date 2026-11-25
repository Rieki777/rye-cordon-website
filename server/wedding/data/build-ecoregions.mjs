/*
 * Builds the compact ecoregion lookup the place route reads
 * (ecoregions.bin and ecoregions.json in this folder) from RESOLVE
 * Ecoregions 2017 (CC BY 4.0, Dinerstein et al., BioScience 2017).
 *
 * Run it by hand, rarely; the server never runs it and never needs the
 * shapefile. Steps:
 *
 *   1. Make an empty folder OUTSIDE the repository and download into it:
 *        https://storage.googleapis.com/teow2016/Ecoregions2017.zip  (about 150 MB)
 *      then unzip it there. Treat it as untrusted data: nothing in it is run,
 *      and this script only reads numbers and text out of it, with bounds checks.
 *   2. node server/wedding/data/build-ecoregions.mjs <folder with the unzipped files> [cell, default 0.25]
 *
 * It paints each ecoregion onto a grid of cells (1440 by 720 at 0.25 degrees,
 * the cell's center decides), then writes:
 *   ecoregions.bin   "ECO1", width u16, height u16, then runs of (id, length),
 *                    both as unsigned LEB128 varints, row by row from the
 *                    north-west corner. id 0 means no ecoregion (open sea, ice).
 *   ecoregions.json  { cell, w, h, biomes: [name], regions: [[name, biomeIndex]] }
 *                    where region id n is regions[n - 1].
 * "Rock and Ice" and "Lake" are left empty on purpose.
 */

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dir = process.argv[2];
const cell = Number(process.argv[3] ?? 0.25);
if (!dir || !(cell > 0 && cell <= 2)) {
  console.error("usage: node build-ecoregions.mjs <folder with Ecoregions2017.shp and .dbf> [cell in degrees]");
  process.exit(1);
}
const W = Math.round(360 / cell);
const H = Math.round(180 / cell);

/* ---- the attribute table ---- */
// the attribute table is written in Windows-1252, not UTF-8
const latin = new TextDecoder("windows-1252");
function readDbf(file) {
  const b = readFileSync(file);
  const n = b.readUInt32LE(4);
  const headLen = b.readUInt16LE(8);
  const recLen = b.readUInt16LE(10);
  const fields = [];
  let off = 1;
  for (let p = 32; p + 32 <= headLen && b[p] !== 0x0d; p += 32) {
    const name = b.toString("latin1", p, p + 11).replace(/\0.*$/, "");
    const len = b[p + 16];
    fields.push({ name, off, len });
    off += len;
  }
  const rows = [];
  for (let i = 0; i < n; i++) {
    const base = headLen + i * recLen;
    if (base + recLen > b.length) throw new Error("dbf is cut short");
    const row = {};
    for (const f of fields) row[f.name] = latin.decode(b.subarray(base + f.off, base + f.off + f.len)).trim();
    rows.push(row);
  }
  return rows;
}

/* ---- the shapes ---- */
function* readShp(file) {
  const b = readFileSync(file);
  if (b.readInt32BE(0) !== 9994) throw new Error("not a shapefile");
  let p = 100;
  while (p + 8 <= b.length) {
    const words = b.readInt32BE(p + 4);
    const start = p + 8;
    const end = start + words * 2;
    if (words < 2 || end > b.length) throw new Error("bad record length");
    const type = b.readInt32LE(start);
    if (type === 0) {
      yield [];
    } else if (type === 5 || type === 15 || type === 25) {
      const nParts = b.readInt32LE(start + 36);
      const nPoints = b.readInt32LE(start + 40);
      if (nParts < 0 || nPoints < 0 || nParts > 100000 || nPoints > 20000000) throw new Error("absurd polygon");
      const partsAt = start + 44;
      const ptsAt = partsAt + nParts * 4;
      if (ptsAt + nPoints * 16 > end) throw new Error("polygon runs past its record");
      const rings = [];
      for (let k = 0; k < nParts; k++) {
        const a = b.readInt32LE(partsAt + k * 4);
        const z = k + 1 < nParts ? b.readInt32LE(partsAt + (k + 1) * 4) : nPoints;
        if (a < 0 || z > nPoints || z - a < 3) continue;
        const xs = new Float64Array(z - a);
        const ys = new Float64Array(z - a);
        for (let i = a; i < z; i++) {
          xs[i - a] = b.readDoubleLE(ptsAt + i * 16);
          ys[i - a] = b.readDoubleLE(ptsAt + i * 16 + 8);
        }
        rings.push([xs, ys]);
      }
      yield rings;
    } else {
      throw new Error(`unexpected shape type ${type}`);
    }
    p = end;
  }
}

/* ---- paint ---- */
const meta = readDbf(path.join(dir, "Ecoregions2017.dbf"));
const grid = new Uint16Array(W * H);
const biomes = [];
const regions = [];
let n = 0;
for (const rings of readShp(path.join(dir, "Ecoregions2017.shp"))) {
  const row = meta[n++];
  if (!row) throw new Error("more shapes than rows");
  const name = row.ECO_NAME;
  if (!name || name === "Rock and Ice" || name === "Lake" || name === "N/A") continue;
  let bi = biomes.indexOf(row.BIOME_NAME);
  if (bi < 0) bi = biomes.push(row.BIOME_NAME) - 1;
  regions.push([name, bi]);
  const id = regions.length;
  // where each ring crosses the middle of each row of cells
  const cross = new Map();
  for (const [xs, ys] of rings) {
    for (let i = 0, m = xs.length; i < m; i++) {
      const j = i + 1 === m ? 0 : i + 1;
      const y1 = ys[i];
      const y2 = ys[j];
      if (y1 === y2) continue;
      const x1 = xs[i];
      const x2 = xs[j];
      const lo = Math.min(y1, y2);
      const hi = Math.max(y1, y2);
      const r0 = Math.max(0, Math.floor((90 - hi) / cell - 0.5));
      const r1 = Math.min(H - 1, Math.ceil((90 - lo) / cell - 0.5));
      for (let r = r0; r <= r1; r++) {
        const y = 90 - (r + 0.5) * cell;
        // each edge counts for the rows whose center latitude is in [lo, hi)
        if (!(y >= lo && y < hi)) continue;
        const x = x1 + ((y - y1) / (y2 - y1)) * (x2 - x1);
        let list = cross.get(r);
        if (!list) cross.set(r, (list = []));
        list.push(x);
      }
    }
  }
  for (const [r, list] of cross) {
    list.sort((a, b) => a - b);
    for (let k = 0; k + 1 < list.length; k += 2) {
      const c0 = Math.max(0, Math.ceil((list[k] + 180) / cell - 0.5));
      const c1 = Math.min(W - 1, Math.ceil((list[k + 1] + 180) / cell - 0.5) - 1);
      for (let c = c0; c <= c1; c++) grid[r * W + c] = id;
    }
  }
}
if (n !== meta.length) throw new Error("shape and row counts differ");

/* ---- write ---- */
const head = Buffer.alloc(8);
head.write("ECO1", 0, "latin1");
head.writeUInt16LE(W, 4);
head.writeUInt16LE(H, 6);
const bytes = [];
const varint = (v) => {
  while (v >= 0x80) {
    bytes.push((v & 0x7f) | 0x80);
    v = Math.floor(v / 128);
  }
  bytes.push(v);
};
for (let i = 0; i < grid.length; ) {
  let j = i + 1;
  while (j < grid.length && grid[j] === grid[i]) j++;
  varint(grid[i]);
  varint(j - i);
  i = j;
}
const here = path.dirname(fileURLToPath(import.meta.url));
writeFileSync(path.join(here, "ecoregions.bin"), Buffer.concat([head, Buffer.from(bytes)]));
writeFileSync(path.join(here, "ecoregions.json"), JSON.stringify({ cell, w: W, h: H, biomes, regions }) + "\n");
console.log(`${regions.length} ecoregions, ${biomes.length} biomes, ${bytes.length + 8} bytes of grid`);
