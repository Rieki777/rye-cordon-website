// A package's zip (WP 1.6b), written with Node alone (zlib's deflate and
// CRC-32, no dependency): the platform file, cover, caption.txt, captions
// files and meta.json, so Rye can post by hand until M3 publishes. Video is
// stored as is (already compressed); text is deflated. Zip64 is not written:
// a file over 4 GB is refused, the TikTok limit and over any short's size.
import { crc32, deflateRawSync } from "node:zlib";

export type ZipEntry = { name: string; data: Buffer; date?: Date };

const MAX = 0xffffffff;
/** Extensions already compressed: stored, not deflated. */
const STORED = /\.(mp4|mov|m4a|jpg|jpeg|png|webp|zip)$/i;

function dosTime(d: Date): { time: number; date: number } {
  const year = Math.max(1980, d.getUTCFullYear());
  return {
    time: (d.getUTCHours() << 11) | (d.getUTCMinutes() << 5) | Math.floor(d.getUTCSeconds() / 2),
    date: ((year - 1980) << 9) | ((d.getUTCMonth() + 1) << 5) | d.getUTCDate(),
  };
}

/** A safe entry name: forward slashes, no leading slash, no "..". */
export function entryName(name: string): string {
  const n = name.replace(/\\/g, "/").replace(/^\/+/, "");
  if (n === "" || n.split("/").some((p) => p === ".." || p === "")) throw new Error(`zip: bad entry name ${name}`);
  return n;
}

export function zip(entries: readonly ZipEntry[]): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  const seen = new Set<string>();
  for (const e of entries) {
    const name = Buffer.from(entryName(e.name), "utf8");
    if (seen.has(name.toString())) throw new Error(`zip: ${e.name} twice`);
    seen.add(name.toString());
    if (e.data.length > MAX) throw new Error(`zip: ${e.name} is over 4 GB`);
    const store = STORED.test(e.name);
    const body = store ? e.data : deflateRawSync(e.data);
    const crc = crc32(e.data) >>> 0;
    const { time, date } = dosTime(e.date ?? new Date(Date.UTC(2026, 0, 1)));
    const method = store ? 0 : 8;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // UTF-8 names
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(date, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(e.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt16LE(time, 12);
    central.writeUInt16LE(date, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(e.data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, name, body);
    centrals.push(central, name);
    offset += local.length + name.length + body.length;
    if (offset > MAX) throw new Error("zip: over 4 GB in all");
  }
  const dir = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, dir, end]);
}
