/*
 * A small zip writer: files are stored as they are (no compression), which
 * is right for pictures that are already compressed and keeps the code
 * short. Each file is written to the sink the moment it is added, so a zip of
 * many photos never sits whole in memory: only one file at a time does, plus
 * a few dozen bytes per file for the directory at the end.
 *
 * The format is the plain PKZIP one every unzip reads: a local header and the
 * bytes for each file, then the central directory and its end record. Names
 * are UTF-8 (flag bit 11). No ZIP64: a design's files stay far below 4 GB and
 * 65,535 entries, and add() refuses anything that would not fit.
 */

const TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

/** The CRC-32 of some bytes, as zip uses it. */
export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** A moment as the two 16-bit numbers zip keeps: the time, then the date. */
function dosTime(d: Date): [number, number] {
  const year = Math.max(1980, Math.min(2107, d.getUTCFullYear()));
  const time = (d.getUTCHours() << 11) | (d.getUTCMinutes() << 5) | Math.floor(d.getUTCSeconds() / 2);
  const date = ((year - 1980) << 9) | ((d.getUTCMonth() + 1) << 5) | d.getUTCDate();
  return [time & 0xffff, date & 0xffff];
}

/** Where the bytes go. It resolves once the sink can take more. */
export type ZipSink = (chunk: Buffer) => Promise<void>;

const MAX_ENTRIES = 0xffff;
const MAX_OFFSET = 0xffffffff;

interface Entry {
  name: Buffer;
  crc: number;
  size: number;
  offset: number;
  time: number;
  date: number;
}

export interface ZipWriter {
  /** write one file now. A name is a relative path with forward slashes. */
  add(name: string, bytes: Uint8Array, when?: Date): Promise<void>;
  /** write the directory and the end record. Nothing may be added after. */
  finish(): Promise<void>;
  /** bytes written so far */
  readonly written: number;
}

export function zipWriter(sink: ZipSink): ZipWriter {
  const entries: Entry[] = [];
  let offset = 0;
  let done = false;
  const seen = new Set<string>();

  const put = async (b: Buffer) => {
    await sink(b);
    offset += b.length;
  };

  return {
    get written() {
      return offset;
    },
    async add(name, bytes, when = new Date()) {
      if (done) throw new Error("zip: finished");
      if (!name || name.startsWith("/") || name.includes("\\") || name.split("/").some((p) => p === ".." || p === "")) throw new Error("zip: bad name");
      if (seen.has(name)) throw new Error("zip: same name twice");
      if (entries.length >= MAX_ENTRIES - 1 || offset + 30 + Buffer.byteLength(name) + bytes.length > MAX_OFFSET) throw new Error("zip: too large");
      seen.add(name);
      const nameBuf = Buffer.from(name, "utf8");
      const crc = crc32(bytes);
      const [time, date] = dosTime(when);
      const head = Buffer.alloc(30);
      head.writeUInt32LE(0x04034b50, 0);
      head.writeUInt16LE(10, 4); // version needed: 1.0, stored
      head.writeUInt16LE(0x0800, 6); // names are UTF-8
      head.writeUInt16LE(0, 8); // stored
      head.writeUInt16LE(time, 10);
      head.writeUInt16LE(date, 12);
      head.writeUInt32LE(crc, 14);
      head.writeUInt32LE(bytes.length, 18);
      head.writeUInt32LE(bytes.length, 22);
      head.writeUInt16LE(nameBuf.length, 26);
      head.writeUInt16LE(0, 28);
      const at = offset;
      await put(Buffer.concat([head, nameBuf]));
      await put(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength));
      entries.push({ name: nameBuf, crc, size: bytes.length, offset: at, time, date });
    },
    async finish() {
      if (done) return;
      done = true;
      const start = offset;
      for (const e of entries) {
        const c = Buffer.alloc(46);
        c.writeUInt32LE(0x02014b50, 0);
        c.writeUInt16LE(20, 4); // made by: 2.0
        c.writeUInt16LE(10, 6); // needed: 1.0
        c.writeUInt16LE(0x0800, 8);
        c.writeUInt16LE(0, 10);
        c.writeUInt16LE(e.time, 12);
        c.writeUInt16LE(e.date, 14);
        c.writeUInt32LE(e.crc, 16);
        c.writeUInt32LE(e.size, 20);
        c.writeUInt32LE(e.size, 24);
        c.writeUInt16LE(e.name.length, 28);
        c.writeUInt16LE(0, 30); // extra
        c.writeUInt16LE(0, 32); // comment
        c.writeUInt16LE(0, 34); // disk
        c.writeUInt16LE(0, 36); // internal attributes
        c.writeUInt32LE(0, 38); // external attributes
        c.writeUInt32LE(e.offset, 42);
        await put(Buffer.concat([c, e.name]));
      }
      const size = offset - start;
      const end = Buffer.alloc(22);
      end.writeUInt32LE(0x06054b50, 0);
      end.writeUInt16LE(0, 4);
      end.writeUInt16LE(0, 6);
      end.writeUInt16LE(entries.length, 8);
      end.writeUInt16LE(entries.length, 10);
      end.writeUInt32LE(size, 12);
      end.writeUInt32LE(start, 16);
      end.writeUInt16LE(0, 20);
      await put(end);
    },
  };
}
