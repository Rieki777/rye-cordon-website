import { afterEach, describe, expect, it, vi } from "vitest";
import { askOnce, isChunkLoadError, loadFresh, shouldAutoReload, waiting } from "../client/src/lib/chunkReload";

const store = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};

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

describe("a page whose files did not arrive", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  /** a browser with scripts that came and scripts that did not; `line` says what the site answers now */
  const world = (line: { is: "up" | "dead" | "an error page" }) => {
    vi.useFakeTimers();
    const reload = vi.fn();
    const asked: string[] = [];
    vi.stubGlobal("window", { location: { reload }, sessionStorage: store(), setTimeout: globalThis.setTimeout });
    // one that came, one from the browser's cache as Safari notes it, and two that were lost: Safari keeps no note of those
    const notes: Record<string, object[]> = {
      "/assets/came.js": [{ responseStatus: 200, encodedBodySize: 9 }],
      "/assets/kept.js": [{ encodedBodySize: 0 }],
      "/assets/lost.js": [{ responseStatus: 0, encodedBodySize: 0 }],
    };
    vi.stubGlobal("document", { querySelectorAll: () => ["came", "kept", "lost", "new"].map((n) => ({ href: `/assets/${n}.js` })) });
    vi.spyOn(performance, "getEntriesByName").mockImplementation((url) => (notes[url] ?? []) as never);
    vi.stubGlobal("fetch", async (url: string, how: RequestInit) => {
      asked.push(`${url} ${how.cache}`);
      if (line.is === "dead") throw new TypeError("Failed to fetch");
      return new Response("", { status: line.is === "up" ? 200 : 502 });
    });
    const onDead = vi.fn();
    const go = (more: { still?: () => boolean; byHand?: boolean } = {}) => {
      void loadFresh({ still: () => true, onDead, ...more });
      return vi.advanceTimersByTimeAsync(10);
    };
    return { reload, asked, onDead, go };
  };

  it("is loaded fresh once the site answers, and what was lost is asked for anew (Safari remembers a lost script)", async () => {
    const { reload, asked, onDead, go } = world({ is: "up" });
    await go();
    expect(asked).toEqual(["/robots.txt reload", "/assets/lost.js reload", "/assets/new.js reload"]);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(onDead).not.toHaveBeenCalled();
  });
  it("is not loaded again and again when a file never comes, unless somebody asks for it", async () => {
    const { reload, go } = world({ is: "up" });
    await go();
    await go();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(reload).toHaveBeenCalledTimes(1);
    await go({ byHand: true });
    expect(reload).toHaveBeenCalledTimes(2);
  });
  it("stays as it is on a dead line, says so, and loads when the line is back", async () => {
    const line = { is: "dead" } as { is: "up" | "dead" };
    const { reload, onDead, go } = world(line);
    await go();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(onDead).toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
    line.is = "up";
    await vi.advanceTimersByTimeAsync(4_100);
    expect(reload).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(reload).toHaveBeenCalledTimes(1);
  });
  it("still opens by itself for somebody who left the gap on a dead line and comes back to it", async () => {
    const line = { is: "dead" } as { is: "up" | "dead" };
    let here = true;
    const { reload, go } = world(line);
    await go({ still: () => here });
    here = false;
    await vi.advanceTimersByTimeAsync(5_000);
    line.is = "up";
    await go();
    expect(reload).toHaveBeenCalledTimes(1);
  });
  it("hears a press at once, and a second one doesn't start over while it asks", async () => {
    const { reload } = world({ is: "up" });
    const said: string[] = [];
    const asked: string[] = [];
    let answer = () => {};
    vi.stubGlobal("fetch", (url: string) => (asked.push(url), new Promise((done) => (answer = () => done(new Response(""))))));
    vi.stubGlobal("document", { querySelectorAll: () => [] });
    const wait = waiting((line) => said.push(line));
    wait.begin(true);
    await vi.advanceTimersByTimeAsync(3_000);
    wait.begin(true);
    wait.begin(true);
    expect(said).toEqual(["asking"]);
    expect(asked).toEqual(["/robots.txt"]);
    answer();
    await vi.advanceTimersByTimeAsync(10);
    expect(reload).toHaveBeenCalledTimes(1);
  });
  it("hears the next press after a load that somebody stopped, and says when there is still no answer", async () => {
    const line = { is: "up" } as { is: "up" | "dead" };
    const { reload } = world(line);
    const said: string[] = [];
    const wait = waiting((l) => said.push(l));
    wait.begin(true);
    await vi.advanceTimersByTimeAsync(10);
    expect(reload).toHaveBeenCalledTimes(1); // and the page is still here
    line.is = "dead";
    wait.begin(true);
    await vi.advanceTimersByTimeAsync(10);
    expect(said).toEqual(["asking", "asking", "still"]);
    wait.begin(true);
    expect(said.at(-1)).toBe("asking");
    wait.end();
    line.is = "up";
    await vi.advanceTimersByTimeAsync(60_000);
    expect(reload).toHaveBeenCalledTimes(1);
  });
  it("waits while the site is being replaced: an error page is no answer", async () => {
    const line = { is: "an error page" } as { is: "up" | "an error page" };
    const { reload, go } = world(line);
    await go();
    expect(reload).not.toHaveBeenCalled();
    line.is = "up";
    await vi.advanceTimersByTimeAsync(4_100);
    expect(reload).toHaveBeenCalledTimes(1);
  });
  it("leaves somebody alone who has gone to another page meanwhile", async () => {
    const line = { is: "dead" } as { is: "up" | "dead" };
    let here = true;
    const { reload, asked, go } = world(line);
    await go({ still: () => here });
    here = false;
    line.is = "up";
    const before = asked.length;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(reload).not.toHaveBeenCalled();
    expect(asked.length).toBe(before);
  });
});

describe("the automatic reload", () => {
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
