/*
 * Copy lint: the site's writing rules, checked on every test run.
 * No em or en dashes anywhere in the site's source, and none of the banned
 * words in the copy Rye writes today. His archived posts (blogPosts.ts) keep
 * their original wording.
 */

import { readdirSync, readFileSync, statSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "..");
const DIRS = ["client/src", "shared"];

function files(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) out.push(...files(p));
    else if (/\.(tsx?|css)$/.test(name)) out.push(p);
  }
  return out;
}

const ALL = DIRS.flatMap((d) => files(path.join(ROOT, d)));
const rel = (p: string) => path.relative(ROOT, p).split(path.sep).join("/");

const BANNED = [
  "delve",
  "tapestry",
  "leverage",
  "vibrant",
  "crucial",
  "groundbreaking",
  "transformative",
  "testament to",
  "unleash",
  "seamless",
  "cutting-edge",
  "utilize",
  "join us on",
  "be part of something",
  "together we can",
];
// the archive and the few components with old copy we haven't rewritten yet
const ARCHIVE = new Set(["client/src/data/blogPosts.ts"]);

/** the visible text in a source file: string literals and JSX text, not code or comments */
function copyOf(src: string) {
  const noComments = src.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
  const strings = noComments.match(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`/g) ?? [];
  const jsxText = noComments.match(/>([^<>{}]+)</g) ?? [];
  return [...strings, ...jsxText].join("\n");
}

describe("copy rules", () => {
  it("has no em or en dashes in the site's source", () => {
    const hits = ALL.filter((f) => /[\u2013\u2014]/.test(readFileSync(f, "utf8"))).map(rel);
    expect(hits).toEqual([]);
  });

  it("has no leftover merge conflict markers", () => {
    // a stray "=======" once broke a CSS rule silently, so check every source file
    const hits = ALL.filter((f) => /^(<{7}|={7}|>{7})( |$)/m.test(readFileSync(f, "utf8"))).map(rel);
    expect(hits).toEqual([]);
  });

  it("uses none of the banned words in current copy", () => {
    const hits: string[] = [];
    for (const f of ALL) {
      if (ARCHIVE.has(rel(f)) || f.endsWith(".css")) continue;
      // the HEART acronym (Holism, Ecocentrism, Altruism, Regenerative, Transformative) is a name, not copy
      const text = copyOf(readFileSync(f, "utf8"))
        .toLowerCase()
        .replace(/regenerative,? (and )?transformative/g, "");
      for (const w of BANNED) if (new RegExp(`\\b${w}\\b`).test(text)) hits.push(`${rel(f)}: ${w}`);
    }
    expect(hits).toEqual([]);
  });
});
