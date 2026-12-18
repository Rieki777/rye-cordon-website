// M1 1.1: the drop page's fingerprint, which finds a re-picked file's upload.
// It reads only the first and last MiB, plus the size and lastModified.
import { createHash } from "node:crypto";
import { expect, test } from "vitest";
import { isFingerprint } from "../../shared/orders.ts";
import { FINGERPRINT_SLICE, fingerprint } from "../../web/src/lib/fingerprint.ts";

const MiB = 1024 * 1024;
const bytes = (n: number, seed = 1) => Buffer.from(Array.from({ length: n }, (_, i) => (i * 31 + seed) % 256));
const file = (body: Buffer, lastModified = 1_763_400_000_000) =>
  new File([new Uint8Array(body)], "IMG_0001.MOV", { type: "video/quicktime", lastModified });

test("the same file gives the same fingerprint, in the server's format", async () => {
  const body = bytes(3 * MiB);
  const a = await fingerprint(file(body));
  expect(a).toBe(await fingerprint(file(Buffer.from(body))));
  expect(isFingerprint(a)).toBe(true);
  // It is SHA-256 of head, tail and ":size:lastModified".
  const want = createHash("sha256")
    .update(body.subarray(0, MiB))
    .update(body.subarray(2 * MiB))
    .update(`:${body.length}:1763400000000`)
    .digest("hex");
  expect(a).toBe(want);
});

test("it reads only the first and last MiB; the size and lastModified count", async () => {
  expect(FINGERPRINT_SLICE).toBe(MiB);
  const body = bytes(3 * MiB);
  const base = await fingerprint(file(body));
  const middle = Buffer.from(body);
  middle[Math.floor(1.5 * MiB)] ^= 0xff;
  expect(await fingerprint(file(middle))).toBe(base);
  const start = Buffer.from(body);
  start[0] ^= 0xff;
  expect(await fingerprint(file(start))).not.toBe(base);
  const end = Buffer.from(body);
  end[end.length - 1] ^= 0xff;
  expect(await fingerprint(file(end))).not.toBe(base);
  expect(await fingerprint(file(body, 1))).not.toBe(base);
  expect(await fingerprint(file(body.subarray(0, body.length - 1)))).not.toBe(base);
});

test("a file under a MiB works too", async () => {
  expect(isFingerprint(await fingerprint(file(bytes(10))))).toBe(true);
});
