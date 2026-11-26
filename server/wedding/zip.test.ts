/*
 * The store-only zip writer (zip.ts): what it writes is a plain zip a
 * standard unzip reads. Checked two ways: by reading the central directory
 * back here, byte by byte, and with the system's own `unzip` when the
 * machine has one (Linux, macOS and Git for Windows all do).
 */

import { spawnSync } from "child_process";
import { mkdtempSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import path from "path";
import { describe, expect, it } from "vitest";
import { crc32, zipWriter } from "./zip";

async function build(files: { name: string; bytes: Uint8Array }[]) {
  const chunks: Buffer[] = [];
  const zip = zipWriter(async (c) => {
    chunks.push(Buffer.from(c));
  });
  for (const f of files) await zip.add(f.name, f.bytes, new Date("2026-11-26T10:20:30Z"));
  await zip.finish();
  return { bytes: Buffer.concat(chunks), chunks: chunks.length, written: zip.written };
}

/** read a zip back through its central directory, as an unzip does */
function readZip(buf: Buffer): Map<string, Buffer> {
  const end = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  expect(end).toBeGreaterThan(-1);
  const count = buf.readUInt16LE(end + 10);
  const cdSize = buf.readUInt32LE(end + 12);
  let p = buf.readUInt32LE(end + 16);
  expect(p + cdSize).toBe(end);
  const out = new Map<string, Buffer>();
  for (let i = 0; i < count; i++) {
    expect(buf.readUInt32LE(p)).toBe(0x02014b50);
    const crc = buf.readUInt32LE(p + 16);
    const size = buf.readUInt32LE(p + 20);
    const nlen = buf.readUInt16LE(p + 28);
    const at = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nlen).toString("utf8");
    expect(buf.readUInt32LE(at)).toBe(0x04034b50);
    const lnlen = buf.readUInt16LE(at + 26);
    const data = buf.subarray(at + 30 + lnlen, at + 30 + lnlen + size);
    expect(crc32(data)).toBe(crc);
    out.set(name, data);
    p += 46 + nlen;
  }
  return out;
}

const hasUnzip = spawnSync("unzip", ["-v"]).status === 0;

describe("the zip writer", () => {
  it("knows its CRC-32", () => {
    expect(crc32(Buffer.from("123456789"))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array())).toBe(0);
  });

  it("writes each file as it is added, and the directory reads every file back whole", async () => {
    const pic = Buffer.alloc(70_000, 7);
    const { bytes, chunks, written } = await build([
      { name: "design.json", bytes: Buffer.from('{"a":1}') },
      { name: "photos/2026-11-26-abc.jpg", bytes: pic },
      { name: "README.txt", bytes: Buffer.from("Hello, Gärten.\r\n") },
    ]);
    expect(written).toBe(bytes.length);
    // a header and the bytes for each file, a record for each in the directory, and the end
    expect(chunks).toBe(3 * 2 + 3 + 1);
    const files = readZip(bytes);
    expect(Array.from(files.keys())).toEqual(["design.json", "photos/2026-11-26-abc.jpg", "README.txt"]);
    expect(files.get("photos/2026-11-26-abc.jpg")!.equals(pic)).toBe(true);
    expect(files.get("README.txt")!.toString("utf8")).toBe("Hello, Gärten.\r\n");
  });

  it("refuses a name that climbs out, the same name twice, and anything after the end", async () => {
    const zip = zipWriter(async () => {});
    await expect(zip.add("../evil", Buffer.from("x"))).rejects.toThrow();
    await expect(zip.add("/abs", Buffer.from("x"))).rejects.toThrow();
    await expect(zip.add("a\\b", Buffer.from("x"))).rejects.toThrow();
    await zip.add("a.txt", Buffer.from("x"));
    await expect(zip.add("a.txt", Buffer.from("y"))).rejects.toThrow();
    await zip.finish();
    await expect(zip.add("b.txt", Buffer.from("x"))).rejects.toThrow();
  });

  it.skipIf(!hasUnzip)("is read by a standard unzip", async () => {
    const { bytes } = await build([
      { name: "design.json", bytes: Buffer.from(JSON.stringify({ plan: { name: "Cedar Hollow" } })) },
      { name: "photos/one.jpg", bytes: Buffer.alloc(5000, 3) },
      { name: "README.txt", bytes: Buffer.from("What each file is.\r\n") },
    ]);
    const dir = mkdtempSync(path.join(tmpdir(), "wr-zip-"));
    try {
      const file = path.join(dir, "test.zip");
      writeFileSync(file, bytes);
      const t = spawnSync("unzip", ["-t", file], { encoding: "utf8" });
      expect(t.stdout).toMatch(/No errors detected/);
      expect(t.status).toBe(0);
      const p = spawnSync("unzip", ["-p", file, "design.json"], { encoding: "utf8" });
      expect(JSON.parse(p.stdout)).toEqual({ plan: { name: "Cedar Hollow" } });
      const l = spawnSync("unzip", ["-l", file], { encoding: "utf8" });
      expect(l.stdout).toContain("photos/one.jpg");
      expect(l.stdout).toContain("README.txt");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
