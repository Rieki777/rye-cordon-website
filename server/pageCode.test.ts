import { existsSync, readFileSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { PAGE_FILES, pageCodeLinks, type Manifest } from "./pageCode";

const client = path.resolve(import.meta.dirname, "../client/src");

describe("each page's code, named in its HTML", () => {
  it("knows the same addresses and files as the app's own routes", () => {
    const src = readFileSync(path.join(client, "routes.tsx"), "utf8");
    const aliases = new Map([...src.matchAll(/const (\w+): Load = \(\) => import\("\.\/pages\/([^"]+)"\)/g)].map((m) => [m[1], m[2]]));
    const routes = [...src.matchAll(/page\("(\/[^"]*)", (?:\(\) => import\("\.\/pages\/([^"]+)"\)|(\w+))\)/g)].map((m) => [m[1], m[2] ?? aliases.get(m[3])]);
    expect(routes.length).toBeGreaterThan(25);
    expect(PAGE_FILES).toEqual(routes);
    for (const [, file] of PAGE_FILES) expect(existsSync(path.join(client, "pages", `${file}.tsx`)), file).toBe(true);
  });

  const built: Manifest = {
    "index.html": { file: "assets/index-1.js", isEntry: true, imports: ["_react.js"], css: ["assets/index-1.css"] },
    "_react.js": { file: "assets/react-1.js" },
    "_kit.js": { file: "assets/kit-1.js", imports: ["_react.js"], css: ["assets/kit-1.css"] },
    "src/pages/Speaking.tsx": { file: "assets/Speaking-1.js", imports: ["_react.js", "_kit.js", "index.html"], css: ["assets/Speaking-1.css"] },
    "src/pages/NotFound.tsx": { file: "assets/NotFound-1.js", imports: ["_kit.js"] },
  };

  it("lists a page's script, its imports and its styles, once, and nothing the main bundle brings", () => {
    const links = pageCodeLinks("/speaking", built);
    expect(links).toEqual([
      '<link rel="preload" as="style" crossorigin href="/assets/Speaking-1.css" />',
      '<link rel="preload" as="style" crossorigin href="/assets/kit-1.css" />',
      '<link rel="modulepreload" crossorigin href="/assets/Speaking-1.js" />',
      '<link rel="modulepreload" crossorigin href="/assets/kit-1.js" />',
    ]);
  });

  it("gives a missing address the not-found page's code, and says nothing without a list", () => {
    expect(pageCodeLinks("/nope", built).join()).toContain("NotFound-1.js");
    expect(pageCodeLinks("/speaking", null)).toEqual([]);
    expect(pageCodeLinks("/games", built)).toEqual([]);
  });
});
