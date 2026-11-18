// WP 1.6b: the package zip, read back through its central directory.
import { crc32, inflateRawSync } from "node:zlib";
import { expect, test } from "vitest";
import { entryName, zip } from "../../stations/16-package/zip.ts";

/** Every entry of a zip: name, method, and the bytes its CRC vouches for. */
function unzip(buf: Buffer): { name: string; method: number; data: Buffer }[] {
  const end = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const count = buf.readUInt16LE(end + 10);
  let at = buf.readUInt32LE(end + 16);
  const out = [];
  for (let i = 0; i < count; i++) {
    expect(buf.readUInt32LE(at)).toBe(0x02014b50);
    const method = buf.readUInt16LE(at + 10);
    const crc = buf.readUInt32LE(at + 16);
    const size = buf.readUInt32LE(at + 20);
    const nameLen = buf.readUInt16LE(at + 28);
    const local = buf.readUInt32LE(at + 42);
    const name = buf.subarray(at + 46, at + 46 + nameLen).toString("utf8");
    const localNameLen = buf.readUInt16LE(local + 26);
    const body = buf.subarray(local + 30 + localNameLen, local + 30 + localNameLen + size);
    const data = method === 8 ? inflateRawSync(body) : Buffer.from(body);
    expect(crc32(data) >>> 0).toBe(crc);
    out.push({ name, method, data });
    at += 46 + nameLen;
  }
  return out;
}

test("a zip of a video, a cover and text files reads back byte for byte", () => {
  const video = Buffer.from(Array.from({ length: 5000 }, (_, i) => i % 251));
  const files = [
    { name: "tiktok.mp4", data: video },
    { name: "cover.jpg", data: Buffer.from([0xff, 0xd8, 0xff, 0xd9]) },
    { name: "caption.txt", data: Buffer.from("Your aura is overdue. 🌙\n\n#aura #ministry") },
    { name: "meta.json", data: Buffer.from(JSON.stringify({ a: 1 }, null, 2)) },
  ];
  const back = unzip(zip(files));
  expect(back.map((e) => [e.name, e.method])).toEqual([
    ["tiktok.mp4", 0],
    ["cover.jpg", 0],
    ["caption.txt", 8],
    ["meta.json", 8],
  ]);
  for (const [i, e] of back.entries()) expect(e.data.equals(files[i]!.data)).toBe(true);
});

test("names are safe and unique", () => {
  expect(entryName("\\captions\\en.srt")).toBe("captions/en.srt");
  expect(() => entryName("../x")).toThrow();
  expect(() => zip([{ name: "a.txt", data: Buffer.from("1") }, { name: "a.txt", data: Buffer.from("2") }])).toThrow(/twice/);
});
