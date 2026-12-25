import { describe, expect, it, vi } from "vitest";
import { askOnce, isChunkLoadError, shouldAutoReload } from "../client/src/lib/chunkReload";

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

describe("a page asked for by a link and again by the router", () => {
  it("is one request, so the second asker waits for the stylesheet too", async () => {
    let arrive = (_: string) => {};
    const load = vi.fn(() => new Promise<string>((done) => (arrive = done)));
    const ask = askOnce(load);
    const [hover, press] = [ask(), ask()];
    arrive("the page");
    expect(await Promise.all([hover, press])).toEqual(["the page", "the page"]);
    expect(await ask()).toBe("the page");
    expect(load).toHaveBeenCalledTimes(1);
  });
  it("stays lost when its stylesheet was lost: the build's loader would hand it over bare the second time", async () => {
    const lost = new Error("Unable to preload CSS for /assets/Reel.css");
    const load = vi.fn().mockRejectedValueOnce(lost).mockResolvedValue("a page without its styles");
    const ask = askOnce(load);
    await expect(ask()).rejects.toBe(lost);
    await expect(ask()).rejects.toBe(lost);
    expect(load).toHaveBeenCalledTimes(1);
    expect(isChunkLoadError(lost)).toBe(true); // and that is what loads the page fresh
  });
  it("is asked for again when only its code was lost", async () => {
    const load = vi.fn().mockRejectedValueOnce(new TypeError("Failed to fetch dynamically imported module: /assets/Reel.js")).mockResolvedValue("the page");
    const ask = askOnce(load);
    await expect(ask()).rejects.toThrow("Failed to fetch");
    expect(await ask()).toBe("the page");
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
