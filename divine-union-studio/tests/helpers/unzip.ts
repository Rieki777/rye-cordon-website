// A zip read back through its central directory, Zip64 included, for tests
// of what the Studio zips (packages, Resolve bundles). CRCs are checked.
import { crc32, inflateRawSync } from "node:zlib";

export type Unzipped = { name: string; data: Buffer };

export function readZip(buf: Buffer): Unzipped[] {
  const end = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (end < 0) throw new Error("not a zip: no end record");
  let count = buf.readUInt16LE(end + 10);
  let at = buf.readUInt32LE(end + 16);
  const locator = end - 20;
  if (locator >= 0 && buf.readUInt32LE(locator) === 0x07064b50) {
    const rec = Number(buf.readBigUInt64LE(locator + 8));
    count = Number(buf.readBigUInt64LE(rec + 32));
    at = Number(buf.readBigUInt64LE(rec + 48));
  }
  const out: Unzipped[] = [];
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(at) !== 0x02014b50) throw new Error(`central entry ${i} is broken`);
    const method = buf.readUInt16LE(at + 10);
    const crc = buf.readUInt32LE(at + 16);
    let compressed = buf.readUInt32LE(at + 20);
    const nameLen = buf.readUInt16LE(at + 28);
    const extraLen = buf.readUInt16LE(at + 30);
    let local = buf.readUInt32LE(at + 42);
    const name = buf.subarray(at + 46, at + 46 + nameLen).toString("utf8");
    if (compressed === 0xffffffff) {
      const x = at + 46 + nameLen;
      compressed = Number(buf.readBigUInt64LE(x + 12));
      local = Number(buf.readBigUInt64LE(x + 20));
    }
    const bodyAt = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const body = buf.subarray(bodyAt, bodyAt + compressed);
    const data = method === 8 ? inflateRawSync(body) : Buffer.from(body);
    if ((crc32(data) >>> 0) !== crc) throw new Error(`${name}: bad CRC`);
    out.push({ name, data });
    at += 46 + nameLen + extraLen;
  }
  return out;
}
