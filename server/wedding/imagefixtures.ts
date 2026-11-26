/*
 * Small, real picture files built in memory for the tests: a PNG (a true
 * image: IHDR, deflated scanlines, IEND, with good checksums), a baseline
 * JPEG (one gray component, its own tiny Huffman tables, so every block is a
 * flat gray), and a WebP (RIFF, VP8X and a VP8L header). Each can carry the
 * hidden things a camera or an editor leaves behind: EXIF with a place in it,
 * XMP, comments and text chunks.
 */

import { deflateSync } from "zlib";

export const SECRET_GPS = "GPS-LAT-46.0371N-LON-8.0129E";

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(b: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const be32 = (n: number) => Uint8Array.from([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
const le32 = (n: number) => Uint8Array.from([n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255]);
const txt = (s: string) => new TextEncoder().encode(s);
export function cat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/* ---------------- PNG ---------------- */

export function chunk(type: string, data: Uint8Array): Uint8Array {
  const td = cat(txt(type), data);
  return cat(be32(data.length), td, be32(crc32(td)));
}

/** A w by h gray PNG. `hidden` adds eXIf, tEXt, iTXt, zTXt and tIME chunks before the image data. */
export function pngOf(w: number, h: number, hidden = false): Uint8Array {
  const ihdr = cat(be32(w), be32(h), Uint8Array.from([8, 0, 0, 0, 0])); // 8 bit gray
  const raw = new Uint8Array((w + 1) * h); // a filter byte of 0 and gray 0 on every row
  const parts = [Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr)];
  if (hidden) {
    parts.push(chunk("eXIf", cat(txt("MM\0*"), txt(SECRET_GPS))));
    parts.push(chunk("tEXt", txt(`Comment\0${SECRET_GPS}`)));
    parts.push(chunk("iTXt", txt(`XML:com.adobe.xmp\0\0\0\0\0<x:xmpmeta>${SECRET_GPS}</x:xmpmeta>`)));
    parts.push(chunk("zTXt", cat(txt("Author\0\0"), deflateSync(txt(SECRET_GPS)))));
    parts.push(chunk("tIME", Uint8Array.from([0x07, 0xea, 11, 25, 10, 0, 0])));
  }
  parts.push(chunk("IDAT", deflateSync(raw)), chunk("IEND", new Uint8Array(0)));
  return cat(...parts);
}

/* ---------------- JPEG ---------------- */

const seg = (marker: number, data: Uint8Array) => cat(Uint8Array.from([0xff, marker, ((data.length + 2) >> 8) & 255, (data.length + 2) & 255]), data);

/**
 * A w by h flat gray baseline JPEG. One component; one Huffman table for DC and
 * one for AC, each holding a single one-bit code (DC difference 0, end of
 * block), so the scan is two zero bits a block. `hidden` adds EXIF (APP1),
 * XMP (another APP1), an ICC profile stub (APP2) and a comment.
 */
export function jpegOf(w: number, h: number, hidden = false): Uint8Array {
  const counts = (n1: number) => Uint8Array.from([n1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const blocks = Math.ceil(w / 8) * Math.ceil(h / 8);
  const bits = blocks * 2;
  const scan = new Uint8Array(Math.ceil(bits / 8));
  // pad the last byte with ones, as the standard asks
  const spare = scan.length * 8 - bits;
  if (spare) scan[scan.length - 1] = (1 << spare) - 1;
  const parts = [
    Uint8Array.from([0xff, 0xd8]),
    seg(0xe0, cat(txt("JFIF\0"), Uint8Array.from([1, 1, 0, 0, 1, 0, 1, 0, 0]))),
  ];
  if (hidden) {
    parts.push(seg(0xe1, cat(txt("Exif\0\0MM\0*"), txt(SECRET_GPS))));
    parts.push(seg(0xe1, txt(`http://ns.adobe.com/xap/1.0/\0<x:xmpmeta>${SECRET_GPS}</x:xmpmeta>`)));
    parts.push(seg(0xe2, txt(`ICC_PROFILE\0\x01\x01${SECRET_GPS}`)));
    parts.push(seg(0xfe, txt(SECRET_GPS)));
  }
  parts.push(
    seg(0xdb, cat(Uint8Array.from([0]), new Uint8Array(64).fill(1))),
    seg(0xc0, Uint8Array.from([8, (h >> 8) & 255, h & 255, (w >> 8) & 255, w & 255, 1, 1, 0x11, 0])),
    seg(0xc4, cat(Uint8Array.from([0x00]), counts(1), Uint8Array.from([0]))),
    seg(0xc4, cat(Uint8Array.from([0x10]), counts(1), Uint8Array.from([0]))),
    seg(0xda, Uint8Array.from([1, 1, 0x00, 0, 63, 0])),
    scan,
    Uint8Array.from([0xff, 0xd9]),
  );
  return cat(...parts);
}

/* ---------------- WebP ---------------- */

export function riffChunk(fourcc: string, data: Uint8Array): Uint8Array {
  return cat(txt(fourcc), le32(data.length), data, data.length & 1 ? new Uint8Array(1) : new Uint8Array(0));
}

/** A w by h WebP: VP8X (with the EXIF and XMP flags set when `hidden`), a VP8L header, and the EXIF and "XMP " chunks. */
export function webpOf(w: number, h: number, hidden = false): Uint8Array {
  const x = new Uint8Array(10);
  x[0] = hidden ? 0x08 | 0x04 : 0;
  x[4] = (w - 1) & 255;
  x[5] = ((w - 1) >> 8) & 255;
  x[6] = ((w - 1) >> 16) & 255;
  x[7] = (h - 1) & 255;
  x[8] = ((h - 1) >> 8) & 255;
  x[9] = ((h - 1) >> 16) & 255;
  const v = ((w - 1) & 0x3fff) | (((h - 1) & 0x3fff) << 14);
  const vp8l = cat(Uint8Array.from([0x2f]), le32(v >>> 0), new Uint8Array(6));
  const chunks = [riffChunk("VP8X", x), riffChunk("VP8L", vp8l)];
  if (hidden) chunks.push(riffChunk("EXIF", cat(txt("MM\0*"), txt(SECRET_GPS))), riffChunk("XMP ", txt(`<x:xmpmeta>${SECRET_GPS}</x:xmpmeta>`)));
  const body = cat(txt("WEBP"), ...chunks);
  return cat(txt("RIFF"), le32(body.length), body);
}

/** Does this file still hold the hidden place? */
export const holdsSecret = (b: Uint8Array): boolean => Buffer.from(b).includes(SECRET_GPS) || Buffer.from(b).includes("Exif");
