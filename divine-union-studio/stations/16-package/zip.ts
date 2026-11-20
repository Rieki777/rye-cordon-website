// A package's zip (WP 1.6b), written with Node alone (zlib's deflate and
// CRC-32, no dependency): the platform file, cover, caption.txt, captions
// files and meta.json, so Rye can post by hand until M3 publishes. Video is
// stored as is (already compressed); text is deflated. Zip64 is not written:
// a file over 4 GB is refused, the TikTok limit and over any short's size.
import { once } from "node:events";
import { createReadStream, createWriteStream } from "node:fs";
import { crc32, deflateRawSync } from "node:zlib";

export type ZipEntry = { name: string; data: Buffer; date?: Date };

// ---- Streaming ----------------------------------------------------------------------------

/** A file entry streamed from disk (the video), or a small one in memory (text, covers). */
export type ZipSource = { name: string; path: string; date?: Date } | ZipEntry;

/**
 * Writes the zip to outPath without holding a file entry in memory (WP 1.6b
 * review): a file is stored as it streams from disk, its CRC-32 computed
 * chunk by chunk, and its sizes and CRC follow it in a data descriptor (and
 * in the central directory). In-memory entries are written as zip() writes
 * them. Returns the zip's size in bytes.
 */
export async function zipToFile(entries: readonly ZipSource[], outPath: string): Promise<number> {
  const out = createWriteStream(outPath);
  let offset = 0;
  const write = async (b: Buffer) => {
    offset += b.length;
    if (!out.write(b)) await once(out, "drain");
  };
  const centrals: Buffer[] = [];
  const seen = new Set<string>();
  try {
    for (const e of entries) {
      const nameStr = entryName(e.name);
      if (seen.has(nameStr)) throw new Error(`zip: ${e.name} twice`);
      seen.add(nameStr);
      const name = Buffer.from(nameStr, "utf8");
      const { time, date } = dosTime(e.date ?? new Date(Date.UTC(2026, 0, 1)));
      const start = offset;
      let crc = 0;
      let size = 0;
      let compressed = 0;
      let method = 0;
      const streamed = "path" in e;
      const flags = streamed ? 0x0808 : 0x0800;
      if (streamed) {
        await write(localHeader(name, flags, 0, time, date, 0, 0, 0));
        for await (const chunk of createReadStream(e.path, { highWaterMark: 1024 * 1024 })) {
          const b = chunk as Buffer;
          crc = crc32(b, crc);
          size += b.length;
          if (offset + b.length > MAX) throw new Error(`zip: ${e.name} takes it over 4 GB`);
          await write(b);
        }
        compressed = size;
        const desc = Buffer.alloc(16);
        desc.writeUInt32LE(0x08074b50, 0);
        desc.writeUInt32LE(crc >>> 0, 4);
        desc.writeUInt32LE(compressed, 8);
        desc.writeUInt32LE(size, 12);
        await write(desc);
      } else {
        const store = STORED.test(e.name);
        const body = store ? e.data : deflateRawSync(e.data);
        crc = crc32(e.data) >>> 0;
        size = e.data.length;
        compressed = body.length;
        method = store ? 0 : 8;
        await write(localHeader(name, flags, method, time, date, crc, compressed, size));
        await write(body);
      }
      const central = Buffer.alloc(46);
      central.writeUInt32LE(0x02014b50, 0);
      central.writeUInt16LE(20, 4);
      central.writeUInt16LE(20, 6);
      central.writeUInt16LE(flags, 8);
      central.writeUInt16LE(method, 10);
      central.writeUInt16LE(time, 12);
      central.writeUInt16LE(date, 14);
      central.writeUInt32LE(crc >>> 0, 16);
      central.writeUInt32LE(compressed, 20);
      central.writeUInt32LE(size, 24);
      central.writeUInt16LE(name.length, 28);
      central.writeUInt32LE(start, 42);
      centrals.push(central, name);
    }
    const dir = Buffer.concat(centrals);
    const dirAt = offset;
    await write(dir);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(entries.length, 8);
    end.writeUInt16LE(entries.length, 10);
    end.writeUInt32LE(dir.length, 12);
    end.writeUInt32LE(dirAt, 16);
    await write(end);
  } finally {
    await new Promise<void>((resolve, reject) => out.end((err?: Error | null) => (err ? reject(err) : resolve())));
  }
  return offset;
}

function localHeader(name: Buffer, flags: number, method: number, time: number, date: number, crc: number, compressed: number, size: number): Buffer {
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(flags, 6);
  local.writeUInt16LE(method, 8);
  local.writeUInt16LE(time, 10);
  local.writeUInt16LE(date, 12);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(compressed, 18);
  local.writeUInt32LE(size, 22);
  local.writeUInt16LE(name.length, 26);
  return Buffer.concat([local, name]);
}

// ---- In memory (small zips, tests) --------------------------------------------------------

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
