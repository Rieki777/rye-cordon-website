/*
 * After `vite build`: a Brotli copy of every script and stylesheet, made at the
 * strongest setting (the server's own compression has to be quick, so it is
 * about 15% larger). server/_core/vite.ts sends them to browsers that take them.
 */

import { readdirSync, readFileSync, writeFileSync } from "fs";
import path from "path";
import { brotliCompressSync, constants } from "zlib";

const dir = path.resolve(import.meta.dirname, "../dist/public/assets");
let before = 0;
let after = 0;
for (const f of readdirSync(dir)) {
  if (!/\.(?:js|css)$/.test(f)) continue;
  const raw = readFileSync(path.join(dir, f));
  if (raw.length < 1024) continue;
  const br = brotliCompressSync(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_SIZE_HINT]: raw.length } });
  writeFileSync(path.join(dir, `${f}.br`), br);
  before += raw.length;
  after += br.length;
}
console.log(`compressed: ${Math.round(before / 1024)} KB of scripts and styles to ${Math.round(after / 1024)} KB`);
