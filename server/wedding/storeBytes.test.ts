/*
 * Binary objects in all three stores. The real R2 bucket cannot be reached
 * from tests, so the r2 store runs against a small fake of the S3 client that
 * keeps the same promises the bucket does (commands in, bodies and types out,
 * NoSuchKey on a missing object, paged listing). The fake is shared with the
 * text calls, so the old and new paths are checked against the same thing.
 */

import { mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import path from "path";
import { afterAll, describe, expect, it, vi } from "vitest";

const bucketData = vi.hoisted(() => new Map<string, { body: Uint8Array; type: string }>());

vi.mock("../voiceQuest", () => ({
  bucket: () => "test-bucket",
  s3: () => ({
    async send(cmd: { constructor: { name: string }; input: Record<string, any> }) {
      const i = cmd.input;
      if (i.Bucket !== "test-bucket") throw new Error("wrong bucket");
      switch (cmd.constructor.name) {
        case "PutObjectCommand": {
          const body = typeof i.Body === "string" ? new TextEncoder().encode(i.Body) : Uint8Array.from(i.Body);
          bucketData.set(i.Key, { body, type: i.ContentType });
          return {};
        }
        case "GetObjectCommand": {
          const o = bucketData.get(i.Key);
          if (!o) throw Object.assign(new Error("missing"), { name: "NoSuchKey", $metadata: { httpStatusCode: 404 } });
          return {
            ContentType: o.type,
            Body: { transformToByteArray: async () => o.body, transformToString: async () => new TextDecoder().decode(o.body) },
          };
        }
        case "DeleteObjectCommand":
          bucketData.delete(i.Key);
          return {};
        case "ListObjectsV2Command": {
          const keys = Array.from(bucketData.keys()).filter((k) => k.startsWith(i.Prefix ?? ""));
          return { Contents: keys.map((Key) => ({ Key })), IsTruncated: false };
        }
        default:
          throw new Error("unexpected command " + cmd.constructor.name);
      }
    },
  }),
}));

import { fileStore, memoryStore, r2Store, sniffImage, type WeddingStore } from "./store";

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 0, 255, 128]);
const tmp = mkdtempSync(path.join(tmpdir(), "wedding-bytes-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

function contract(kind: string, make: () => WeddingStore) {
  describe(`${kind} store, binary objects`, () => {
    const key = "weddings/wid12345/ground-abc_DEF-123";
    it("round trips every byte value and the type", async () => {
      const s = make();
      const all = Uint8Array.from({ length: 256 }, (_, n) => n);
      all.set(PNG);
      await s.putBytes(key, all, "image/png");
      const got = await s.getBytes(key);
      expect(got?.contentType).toBe("image/png");
      expect(Array.from(got!.body)).toEqual(Array.from(all));
    });
    it("is null when missing, listed under its wedding, and gone after del", async () => {
      const s = make();
      expect(await s.getBytes("weddings/wid12345/ground-none")).toBeNull();
      await s.put("weddings/wid12345/plan.json", "{}");
      await s.putBytes(key, PNG, "image/png");
      expect((await s.list("weddings/wid12345/")).sort()).toEqual([key, "weddings/wid12345/plan.json"].sort());
      await s.del(key);
      expect(await s.getBytes(key)).toBeNull();
      expect(await s.list("weddings/wid12345/")).toEqual(["weddings/wid12345/plan.json"]);
      expect(await s.get("weddings/wid12345/plan.json")).toBe("{}");
    });
    it("replaces what it holds under a key", async () => {
      const s = make();
      await s.putBytes(key, PNG, "image/png");
      await s.putBytes(key, Uint8Array.from([0xff, 0xd8, 0xff, 1]), "image/jpeg");
      const got = await s.getBytes(key);
      expect(got?.contentType).toBe("image/jpeg");
      expect(Array.from(got!.body)).toEqual([0xff, 0xd8, 0xff, 1]);
    });
    it("still refuses a key that climbs out of weddings/", async () => {
      const s = make();
      for (const bad of ["weddings/../x", "multiplayer/ground-x", "weddings//a", "weddings/a/./b", "../weddings/x"]) {
        await expect(s.putBytes(bad, PNG, "image/png")).rejects.toThrow("bad store key");
        await expect(s.getBytes(bad)).rejects.toThrow("bad store key");
        await expect(s.del(bad)).rejects.toThrow("bad store key");
      }
    });
  });
}

contract("memory", () => memoryStore());
contract("file", () => fileStore(mkdtempSync(path.join(tmp, "s-"))));
contract("r2", () => {
  bucketData.clear();
  return r2Store();
});

describe("r2 store", () => {
  it("writes the type the bytes were detected as, under weddings/ only", async () => {
    bucketData.clear();
    const s = r2Store();
    await s.putBytes("weddings/w1/ground-x", PNG, "image/png");
    expect(Array.from(bucketData.keys())).toEqual(["weddings/w1/ground-x"]);
    expect(bucketData.get("weddings/w1/ground-x")?.type).toBe("image/png");
  });
});

describe("sniffImage", () => {
  it("knows the three kinds by their first bytes and nothing else", () => {
    expect(sniffImage(Uint8Array.from([0xff, 0xd8, 0xff]))).toBe("image/jpeg");
    expect(sniffImage(PNG)).toBe("image/png");
    expect(sniffImage(new TextEncoder().encode("RIFF1234WEBPVP8 "))).toBe("image/webp");
    expect(sniffImage(new TextEncoder().encode("RIFF1234WAVEfmt "))).toBeNull();
    expect(sniffImage(new TextEncoder().encode("GIF89a......"))).toBeNull();
    expect(sniffImage(new Uint8Array(0))).toBeNull();
  });
});
