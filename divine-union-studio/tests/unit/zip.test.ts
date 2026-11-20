// WP 1.6b: the package zip, read back through its central directory.
import { crc32, inflateRawSync } from "node:zlib";
import { expect, test } from "vitest";
import { createWriteStream } from "node:fs";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { entryName, zip, zipToFile } from "../../stations/16-package/zip.ts";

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

test("zipToFile streams a big file through, its CRC computed as it goes: the file is never held in memory", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "zip-"));
  try {
    const big = path.join(dir, "big.mp4");
    const size = 128 * 1024 * 1024;
    // A file made a chunk at a time, so the test doesn't hold it either.
    const chunk = Buffer.alloc(1024 * 1024);
    for (let i = 0; i < chunk.length; i++) chunk[i] = (i * 31) % 251;
    const ws = createWriteStream(big);
    for (let i = 0; i < size / chunk.length; i++) if (!ws.write(chunk)) await new Promise<void>((r) => ws.once("drain", () => r()));
    await new Promise<void>((r) => ws.end(r));
    const before = process.memoryUsage().arrayBuffers;
    let peak = before;
    const timer = setInterval(() => (peak = Math.max(peak, process.memoryUsage().arrayBuffers)), 5);
    const out = path.join(dir, "out.zip");
    const bytes = await zipToFile([{ name: "tiktok.mp4", path: big }, { name: "caption.txt", data: Buffer.from("Your aura is overdue.\n") }], out);
    clearInterval(timer);
    // Never the whole file at once (what is left over is buffers the GC hasn't taken back yet).
    expect(peak - before).toBeLessThan(size / 2);
    expect(bytes).toBe((await stat(out)).size);
    // Read back: the central directory's sizes and CRC hold, and the big entry is the file.
    const buf = await readFile(out);
    const back = unzip(buf);
    expect(back.map((e) => [e.name, e.method, e.data.length])).toEqual([
      ["tiktok.mp4", 0, size],
      ["caption.txt", 8, 22],
    ]);
    expect(back[0]!.data.subarray(0, chunk.length).equals(chunk)).toBe(true);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("names are safe and unique", () => {
  expect(entryName("\\captions\\en.srt")).toBe("captions/en.srt");
  expect(() => entryName("../x")).toThrow();
  expect(() => zip([{ name: "a.txt", data: Buffer.from("1") }, { name: "a.txt", data: Buffer.from("2") }])).toThrow(/twice/);
});
