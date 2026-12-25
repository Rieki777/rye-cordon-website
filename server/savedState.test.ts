import { describe, expect, it } from "vitest";
import { neverSaved, readSaved } from "./savedState";

const fail = (e: unknown) => async () => {
  throw e;
};
const list = (raw: unknown) => raw as string[];

describe("reading what the site saved", () => {
  it("gives the empty value only when the file was never written", async () => {
    expect(await readSaved(fail(Object.assign(new Error("x"), { name: "NoSuchKey" })), list, [])).toEqual([]);
    expect(await readSaved(fail({ $metadata: { httpStatusCode: 404 } }), list, [])).toEqual([]);
    expect(await readSaved(async () => '["a"]', list, [])).toEqual(["a"]);
  });

  it("throws on a hiccup, so an empty list is never saved over the real one", async () => {
    for (const e of [new Error("socket hang up"), Object.assign(new Error("x"), { name: "TimeoutError" }), { $metadata: { httpStatusCode: 503 } }]) {
      expect(neverSaved(e)).toBe(false);
      await expect(readSaved(fail(e), list, [])).rejects.toBe(e);
    }
    await expect(readSaved(async () => '["cut off', list, [])).rejects.toThrow();
  });
});
