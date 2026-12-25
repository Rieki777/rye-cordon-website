/*
 * Every source file is used by something. Sixty files once sat here that no
 * page reached (a whole kit of buttons and dialogs from the first template),
 * and each search and each type check had to walk past them.
 */

import { existsSync, readdirSync, readFileSync, statSync } from "fs";
import path from "path";
import { expect, it } from "vitest";

const root = path.resolve(import.meta.dirname, "..");
const src = path.join(root, "client/src");

function find(from: string, spec: string): string | null {
  const p = spec.startsWith("@/")
    ? path.join(src, spec.slice(2))
    : spec.startsWith("@shared/")
      ? path.join(root, "shared", spec.slice(8))
      : spec.startsWith(".")
        ? path.resolve(path.dirname(from), spec)
        : null;
  if (!p) return null;
  for (const end of ["", ".ts", ".tsx", "/index.ts", "/index.tsx"]) if (existsSync(p + end) && statSync(p + end).isFile()) return path.normalize(p + end);
  return null;
}

const reached = new Set<string>();
function walk(file: string) {
  if (reached.has(file)) return;
  reached.add(file);
  if (!/\.(?:tsx?|css)$/.test(file)) return;
  for (const m of readFileSync(file, "utf8").matchAll(/(?:from|import|import\(|@import)\s*["'(]*\s*["']([^"'\n]+)["']/g)) {
    const next = find(file, m[1]);
    if (next) walk(next);
  }
}
const all = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = path.join(dir, f);
    return statSync(p).isDirectory() ? all(p) : /\.(?:tsx?|css)$/.test(f) && !/\.d\.ts$/.test(f) ? [p] : [];
  });

it("no source file is left that no page, server or test reaches", () => {
  const files = [...all(src), ...all(path.join(root, "shared")), ...all(path.join(root, "server"))];
  walk(path.join(src, "main.tsx"));
  walk(path.join(root, "server/_core/index.ts"));
  // a test may lean on a helper of its own
  for (const f of files) if (/\.test\.tsx?$/.test(f)) walk(f);
  expect(files.filter((f) => !reached.has(f)).map((f) => path.relative(root, f).replace(/\\/g, "/"))).toEqual([]);
});
