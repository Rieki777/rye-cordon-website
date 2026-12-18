// The image's web stage copies only web/ and shared/ before `pnpm web:build`
// (Dockerfile, stage "web"). A page importing anything else builds here, where
// the whole repo is on disk, and fails on Railway: that took a deploy down on
// 2026-11-20. This keeps the pages' imports inside what the stage copies.
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "vitest";

const ROOT = path.join(import.meta.dirname, "..", "..");
const WEB = path.join(ROOT, "web");

async function sources(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    if (e.name === "node_modules" || e.name === "dist") continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...(await sources(p)));
    else if (/\.(ts|tsx)$/.test(e.name) && !/\.test\.tsx?$|test-util/.test(e.name)) out.push(p);
  }
  return out;
}

test("the web pages import only from web/ and shared/, and the image's web stage copies both", async () => {
  const outside: string[] = [];
  for (const file of await sources(WEB)) {
    const text = await readFile(file, "utf8");
    for (const m of text.matchAll(/from\s+"(\.{1,2}\/[^"]+)"/g)) {
      const target = path.relative(ROOT, path.resolve(path.dirname(file), m[1]!)).split(path.sep).join("/");
      if (!target.startsWith("web/") && !target.startsWith("shared/")) outside.push(`${path.relative(ROOT, file)} -> ${target}`);
    }
  }
  expect(outside).toEqual([]);
  const dockerfile = await readFile(path.join(ROOT, "Dockerfile"), "utf8");
  const stage = dockerfile.slice(dockerfile.indexOf("AS web"), dockerfile.indexOf("RUN pnpm web:build"));
  expect(stage).toContain("COPY web ./web");
  expect(stage).toContain("COPY shared ./shared");
});
