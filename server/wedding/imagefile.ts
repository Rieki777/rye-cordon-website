/*
 * What a picture file says about itself, and a copy of it with everything
 * hidden inside taken out. The browser already makes a picked picture small
 * and plain, but a picture sent straight to the server can carry EXIF (with
 * the place it was taken), XMP, comments and text chunks, and a ground
 * picture becomes public when its people share it with the picture ticked.
 * So the server does it again, on the bytes, for the ground picture and for
 * journal photos, before anything is stored. Pure functions, no dependency.
 *
 * JPEG: keeps the start, APP0 (JFIF), an Adobe APP14 (a few bytes that say
 * how the colors were coded, needed to decode some files and holding nothing
 * else), the tables and frame headers, and the image data; drops APP1 to
 * APP15 otherwise and every comment. PNG: drops eXIf, tEXt, zTXt, iTXt and
 * tIME. WebP: drops EXIF and "XMP " and clears their flags in VP8X. All three
 * stop at the file's own end, so nothing hangs on behind it.
 *
 * The true width and height come from the frame header (JPEG), IHDR (PNG) or
 * the VP8, VP8L or VP8X header (WebP).
 */

export type ImageType = "image/jpeg" | "image/png" | "image/webp";

export interface CleanImage {
  type: ImageType;
  body: Uint8Array;
  w: number;
  h: number;
}

const u16 = (b: Uint8Array, i: number) => (b[i] << 8) | b[i + 1];
const u32 = (b: Uint8Array, i: number) => ((b[i] << 24) >>> 0) + (b[i + 1] << 16) + (b[i + 2] << 8) + b[i + 3];
const le24 = (b: Uint8Array, i: number) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16);
const le32 = (b: Uint8Array, i: number) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;
const ascii = (b: Uint8Array, i: number, n: number) => String.fromCharCode(...Array.from(b.subarray(i, i + n)));

function join(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/* ---------------- JPEG ---------------- */

// frame headers that carry the size: baseline, extended, progressive, lossless, and the arithmetic ones
const SOF = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);

function cleanJpeg(b: Uint8Array): CleanImage | null {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null;
  const parts: Uint8Array[] = [b.subarray(0, 2)];
  let i = 2;
  let w = 0;
  let h = 0;
  while (i < b.length) {
    if (b[i] !== 0xff) return null;
    // fill bytes before a marker
    while (b[i] === 0xff && b[i + 1] === 0xff) i++;
    const m = b[i + 1];
    if (m === undefined) return null;
    if (m === 0xd9) {
      parts.push(b.subarray(i, i + 2));
      break;
    }
    if (m === 0x01 || (m >= 0xd0 && m <= 0xd7)) {
      parts.push(b.subarray(i, i + 2));
      i += 2;
      continue;
    }
    if (i + 4 > b.length) return null;
    const len = u16(b, i + 2);
    if (len < 2 || i + 2 + len > b.length) return null;
    const seg = b.subarray(i, i + 2 + len);
    if (m === 0xda) {
      // the scan: its data runs to the next marker that is not a restart or a stuffed byte
      let j = i + 2 + len;
      while (j + 1 < b.length && !(b[j] === 0xff && b[j + 1] !== 0x00 && !(b[j + 1] >= 0xd0 && b[j + 1] <= 0xd7))) j++;
      if (j + 1 >= b.length) return null;
      parts.push(b.subarray(i, j));
      i = j;
      continue;
    }
    if (SOF.has(m)) {
      if (len < 7) return null;
      h = u16(b, i + 5);
      w = u16(b, i + 7);
    }
    const adobe = m === 0xee && len >= 7 && ascii(b, i + 4, 5) === "Adobe";
    const hidden = m === 0xfe || (m >= 0xe1 && m <= 0xef && !adobe);
    if (!hidden) parts.push(seg);
    i += 2 + len;
  }
  if (parts[parts.length - 1]?.[1] !== 0xd9 || !w || !h) return null;
  return { type: "image/jpeg", body: join(parts), w, h };
}

/* ---------------- PNG ---------------- */

const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
/**
 * The chunks a still PNG needs to look right, and nothing else. Anything an
 * app hid in a chunk of its own (C2PA's caBX with the device and the place,
 * text, times, private chunks) is not on the list, so it goes. Animation
 * chunks (acTL, fcTL, fdAT) are not kept either: the first frame stays.
 */
const PNG_KEEP = new Set(["IHDR", "PLTE", "IDAT", "IEND", "tRNS", "gAMA", "cHRM", "sRGB", "iCCP", "sBIT", "pHYs"]);

function cleanPng(b: Uint8Array): CleanImage | null {
  if (b.length < 8 + 25 || !PNG_SIG.every((x, n) => b[n] === x)) return null;
  const parts: Uint8Array[] = [b.subarray(0, 8)];
  let i = 8;
  let w = 0;
  let h = 0;
  let ended = false;
  let first = true;
  while (i + 12 <= b.length) {
    const len = u32(b, i);
    const type = ascii(b, i + 4, 4);
    const end = i + 12 + len;
    if (len > b.length || end > b.length) return null;
    if (first) {
      if (type !== "IHDR" || len !== 13) return null;
      w = u32(b, i + 8);
      h = u32(b, i + 12);
      first = false;
    }
    if (PNG_KEEP.has(type)) parts.push(b.subarray(i, end));
    i = end;
    if (type === "IEND") {
      ended = true;
      break;
    }
  }
  if (!ended || !w || !h) return null;
  return { type: "image/png", body: join(parts), w, h };
}

/* ---------------- WebP ---------------- */

/** The chunks a still WebP needs, and nothing else (EXIF, XMP and any chunk of an app's own go). */
const WEBP_KEEP = new Set(["VP8X", "VP8 ", "VP8L", "ALPH", "ICCP"]);
/** an animated WebP keeps its pictures in these; with them gone nothing would be left, so it is refused */
const WEBP_MOVING = new Set(["ANIM", "ANMF"]);

function cleanWebp(b: Uint8Array): CleanImage | null {
  if (b.length < 20 || ascii(b, 0, 4) !== "RIFF" || ascii(b, 8, 4) !== "WEBP") return null;
  const riffEnd = 8 + le32(b, 4);
  if (riffEnd > b.length || riffEnd < 20) return null;
  const chunks: Uint8Array[] = [];
  let i = 12;
  let w = 0;
  let h = 0;
  let vp8x: Uint8Array | null = null;
  let picture = false;
  while (i + 8 <= riffEnd) {
    const fourcc = ascii(b, i, 4);
    if (WEBP_MOVING.has(fourcc)) return null;
    if (fourcc === "VP8 " || fourcc === "VP8L") picture = true;
    const size = le32(b, i + 4);
    const end = i + 8 + size + (size & 1);
    if (i + 8 + size > riffEnd) return null;
    const data = b.subarray(i + 8, i + 8 + size);
    if (fourcc === "VP8X") {
      if (size < 10) return null;
      w = le24(data, 4) + 1;
      h = le24(data, 7) + 1;
    } else if (fourcc === "VP8 " && !w) {
      if (size < 10 || data[3] !== 0x9d || data[4] !== 0x01 || data[5] !== 0x2a) return null;
      w = (data[6] | (data[7] << 8)) & 0x3fff;
      h = (data[8] | (data[9] << 8)) & 0x3fff;
    } else if (fourcc === "VP8L" && !w) {
      if (size < 5 || data[0] !== 0x2f) return null;
      const bits = le32(data, 1);
      w = (bits & 0x3fff) + 1;
      h = ((bits >>> 14) & 0x3fff) + 1;
    }
    if (WEBP_KEEP.has(fourcc)) {
      const chunk = Uint8Array.from(b.subarray(i, Math.min(end, riffEnd)));
      if (fourcc === "VP8X") vp8x = chunk;
      chunks.push(chunk);
    }
    i = end;
  }
  if (!w || !h || !picture) return null;
  // the VP8X flags must no longer promise what was taken out: EXIF is bit 3, XMP bit 2, animation bit 1
  if (vp8x) vp8x[8] &= ~(0x08 | 0x04 | 0x02);
  const body = join([Uint8Array.from(b.subarray(0, 12)), ...chunks]);
  const n = body.length - 8;
  body[4] = n & 255;
  body[5] = (n >>> 8) & 255;
  body[6] = (n >>> 16) & 255;
  body[7] = (n >>> 24) & 255;
  return { type: "image/webp", body, w, h };
}

/* ---------------- all three ---------------- */

/** What kind of picture these bytes are, its true size, and a copy with nothing hidden in it. Null when it is not a picture we can read. */
export function cleanImage(b: Uint8Array): CleanImage | null {
  try {
    if (b[0] === 0xff && b[1] === 0xd8) return cleanJpeg(b);
    if (b[0] === 0x89 && b[1] === 0x50) return cleanPng(b);
    if (b[0] === 0x52 && b[1] === 0x49) return cleanWebp(b);
  } catch {
    return null;
  }
  return null;
}

/**
 * A picture as it may be stored: cleaned, its size read from the file, and
 * that size the same as the one the browser declared and within `maxPx`.
 * Null when any of that is not so.
 */
export function acceptImage(b: Uint8Array, declared: { w: number; h: number }, maxPx: number): CleanImage | null {
  const c = cleanImage(b);
  if (!c) return null;
  if (c.w !== declared.w || c.h !== declared.h || c.w > maxPx || c.h > maxPx) return null;
  return c;
}
