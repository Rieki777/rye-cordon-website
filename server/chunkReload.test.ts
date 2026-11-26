import { describe, expect, it } from "vitest";
import { isChunkLoadError, shouldAutoReload } from "../client/src/lib/chunkReload";

describe("a page's code failing to load", () => {
  it("is recognized in every browser's words", () => {
    for (const m of [
      "Failed to fetch dynamically imported module: https://multiplayer.earth/assets/Roles-BxW8zNnm.js",
      "Importing a module script failed.",
      "error loading dynamically imported module: https://multiplayer.earth/assets/Roles.js",
      "Unable to preload CSS for /assets/Roles.css",
    ])
      expect(isChunkLoadError(new TypeError(m))).toBe(true);
  });
  it("leaves other errors alone", () => {
    expect(isChunkLoadError(new TypeError("x is undefined"))).toBe(false);
    expect(isChunkLoadError(null)).toBe(false);
  });
});

describe("the automatic reload", () => {
  const store = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
  };
  it("happens once, then not again within 30 seconds, then again after", () => {
    const s = store();
    expect(shouldAutoReload(s, 1_000_000)).toBe(true);
    expect(shouldAutoReload(s, 1_010_000)).toBe(false);
    expect(shouldAutoReload(s, 1_040_000)).toBe(true);
  });
  it("never happens without storage, so it can't loop", () => {
    expect(shouldAutoReload(undefined)).toBe(false);
    const broken = { getItem: () => { throw new Error("blocked"); }, setItem: () => {} };
    expect(shouldAutoReload(broken)).toBe(false);
  });
});
