/*
 * The /storage read proxy: a stored file answers a Range request the way a PDF viewer
 * expects, and a picture is served as the picture its first bytes say it is.
 */

import express from "express";
import { Readable } from "stream";
import type { AddressInfo } from "net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { existsSync, readdirSync, readFileSync, statSync } from "fs";
import path from "path";
import { MOVED_PDFS, registerStorageRoutes, setStorageClientForTests, singleRange, sniffImageType } from "./storage";

const bytes = (...s: (string | number[])[]) =>
  Uint8Array.from(s.flatMap((p) => (typeof p === "string" ? p.split("").map((c) => c.charCodeAt(0)) : p)));

describe("sniffImageType", () => {
  it("reads a picture's type from its first bytes", () => {
    expect(sniffImageType(bytes("RIFF", [1, 2, 3, 4], "WEBPVP8 "))).toBe("image/webp");
    expect(sniffImageType(bytes([0x89], "PNG\r\n", [0x1a, 0x0a]))).toBe("image/png");
    expect(sniffImageType(bytes([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]))).toBe("image/jpeg");
    expect(sniffImageType(bytes("GIF89a", [1, 0]))).toBe("image/gif");
  });
  it("says nothing about bytes that are not a picture", () => {
    expect(sniffImageType(bytes("%PDF-1.7\n"))).toBeNull();
    expect(sniffImageType(bytes("RIFF", [1, 2, 3, 4], "WAVEfmt "))).toBeNull();
    expect(sniffImageType(new Uint8Array())).toBeNull();
  });
});

describe("singleRange", () => {
  it("passes one byte range on and ignores anything else", () => {
    expect(singleRange("bytes=0-0")).toBe("bytes=0-0");
    expect(singleRange("bytes=100-")).toBe("bytes=100-");
    expect(singleRange("bytes=-500")).toBe("bytes=-500");
    expect(singleRange("bytes=0-10,20-30")).toBeNull();
    expect(singleRange("bytes=-")).toBeNull();
    expect(singleRange("items=0-1")).toBeNull();
    expect(singleRange(undefined)).toBeNull();
  });
});

// a bucket of three files, answering the way S3 does, including a Range
const FILES: Record<string, { type: string; body: Uint8Array }> = {
  "multiplayer/legacy/doc.pdf": { type: "application/pdf", body: bytes("%PDF-1.7 0123456789abcdefghij") },
  "multiplayer/legacy/webp-named-jpg.jpg": { type: "image/jpeg", body: bytes("RIFF", [9, 0, 0, 0], "WEBPVP8 xxxxxxxx") },
  "multiplayer/legacy/real.jpg": { type: "image/jpeg", body: bytes([0xff, 0xd8, 0xff, 0xe0], "JFIF-and-the-rest") },
};
const fakeClient = {
  async send(cmd: { input: { Key: string; Range?: string }; constructor: { name: string } }) {
    const f = FILES[cmd.input.Key];
    if (!f) throw Object.assign(new Error("none"), { name: "NoSuchKey" });
    if (cmd.constructor.name === "HeadObjectCommand") return { ContentType: f.type, ContentLength: f.body.length };
    let body = f.body;
    let contentRange: string | undefined;
    const r = cmd.input.Range?.match(/^bytes=(\d*)-(\d*)$/);
    if (r) {
      const total = f.body.length;
      let a = r[1] === "" ? total - Number(r[2]) : Number(r[1]);
      let b = r[1] === "" || r[2] === "" ? total - 1 : Math.min(Number(r[2]), total - 1);
      if (a >= total) throw Object.assign(new Error("range"), { name: "InvalidRange" });
      body = f.body.slice(a, b + 1);
      contentRange = `bytes ${a}-${b}/${total}`;
    }
    return {
      ContentType: f.type,
      ContentLength: body.length,
      ContentRange: contentRange,
      Body: Object.assign(Readable.from([Buffer.from(body)]), { transformToByteArray: async () => body }),
    };
  },
};

describe("GET /storage", () => {
  let server: ReturnType<ReturnType<typeof express>["listen"]>;
  let base = "";
  beforeAll(async () => {
    process.env.AWS_BUCKET_NAME = "test-bucket";
    setStorageClientForTests(fakeClient as never);
    const app = express();
    registerStorageRoutes(app);
    server = app.listen(0);
    await new Promise((r) => server.once("listening", r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => {
    server.close();
    setStorageClientForTests(null);
  });

  it("serves the whole file, and says it can be fetched in parts", async () => {
    const res = await fetch(`${base}/storage/multiplayer/legacy/doc.pdf`);
    expect(res.status).toBe(200);
    expect(res.headers.get("accept-ranges")).toBe("bytes");
    expect(res.headers.get("content-type")).toBe("application/pdf");
    expect((await res.arrayBuffer()).byteLength).toBe(FILES["multiplayer/legacy/doc.pdf"].body.length);
  });

  it("answers a Range request with just those bytes (206 and Content-Range)", async () => {
    const res = await fetch(`${base}/storage/multiplayer/legacy/doc.pdf`, { headers: { Range: "bytes=0-0" } });
    expect(res.status).toBe(206);
    expect(res.headers.get("content-range")).toBe(`bytes 0-0/${FILES["multiplayer/legacy/doc.pdf"].body.length}`);
    expect(res.headers.get("content-length")).toBe("1");
    expect(await res.text()).toBe("%");
    const tail = await fetch(`${base}/storage/multiplayer/legacy/doc.pdf`, { headers: { Range: "bytes=-5" } });
    expect(tail.status).toBe(206);
    expect((await tail.text()).length).toBe(5);
  });

  it("says so when the bytes asked for are past the end", async () => {
    const res = await fetch(`${base}/storage/multiplayer/legacy/doc.pdf`, { headers: { Range: "bytes=9999-" } });
    expect(res.status).toBe(416);
    expect(res.headers.get("content-range")).toBe(`bytes */${FILES["multiplayer/legacy/doc.pdf"].body.length}`);
  });

  it("serves a WebP file stored under a .jpg name as image/webp, and a real JPEG as image/jpeg", async () => {
    const webp = await fetch(`${base}/storage/multiplayer/legacy/webp-named-jpg.jpg`);
    expect(webp.headers.get("content-type")).toBe("image/webp");
    await webp.arrayBuffer();
    const jpeg = await fetch(`${base}/storage/multiplayer/legacy/real.jpg`);
    expect(jpeg.headers.get("content-type")).toBe("image/jpeg");
    await jpeg.arrayBuffer();
  });

  it("leads an old address of a book or a guide to the file that took its place, which is there", async () => {
    const ours = Object.entries(MOVED_PDFS).filter(([, to]) => to.startsWith("/"));
    expect(ours).toHaveLength(6);
    for (const [id, to] of ours) {
      const res = await fetch(`${base}/storage/multiplayer/legacy/${id}.pdf`, { redirect: "manual" });
      expect(res.status, id).toBe(301);
      expect(res.headers.get("location"), id).toBe(to);
      expect(existsSync(path.resolve(import.meta.dirname, "../client/public", `.${to}`)), to).toBe(true);
    }
  });

  it("leads the address of a handout that isn't ours to its author's own site, and never hands the file on", async () => {
    // even while the bucket still holds it, and whichever part of it is asked for
    FILES["multiplayer/legacy/KGuZbIegxKFTRAhi.pdf"] = { type: "application/pdf", body: bytes("%PDF-1.7 hers") };
    for (const headers of [{}, { Range: "bytes=0-0" }]) {
      const res = await fetch(`${base}/storage/multiplayer/legacy/KGuZbIegxKFTRAhi.pdf`, { redirect: "manual", headers });
      expect(res.status).toBe(301);
      expect(res.headers.get("location")).toBe("https://www.therawkey.com/");
      expect(await res.text()).not.toContain("%PDF");
    }
    delete FILES["multiplayer/legacy/KGuZbIegxKFTRAhi.pdf"];
  });

  it("still answers 404 for a file that is not there, and outside the site's own prefix", async () => {
    expect((await fetch(`${base}/storage/multiplayer/legacy/none.pdf`)).status).toBe(404);
    expect((await fetch(`${base}/storage/multiplayer/legacy/constructor.pdf`, { redirect: "manual" })).status).toBe(404);
    expect((await fetch(`${base}/storage/other/doc.pdf`)).status).toBe(404);
  });
});

describe("the PDFs under random letters", () => {
  const src = path.resolve(import.meta.dirname, "../client/src");
  const walk = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(path.join(dir, f)).isDirectory() ? walk(path.join(dir, f)) : /\.tsx?$/.test(f) ? [path.join(dir, f)] : []));
  const all = walk(src).map((f) => readFileSync(f, "utf8")).join("\n");

  it("have all moved on, so nobody saves one", () => {
    const linked = Array.from(all.matchAll(/([A-Za-z]{16})\.pdf|file: "([A-Za-z]{16})"/g), (m) => m[1] ?? m[2]);
    expect(linked.filter((id) => !Object.hasOwn(MOVED_PDFS, id))).toEqual([]);
  });

  it("aren't offered by the site when they were somebody else's", () => {
    expect(all).not.toMatch(/KGuZbIegxKFTRAhi|Getting Started with the Terrain Model Diet/);
  });
});
