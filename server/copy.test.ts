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
const ARCHIVE = new Set(["client/src/data/blogPosts.ts", "client/src/data/blogIndex.ts"]);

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

/*
 * No exclamation marks on the main site. The Space of Love app holds itself to this
 * in server/wedding/copy.test.ts; this holds the site's own pages, components, data
 * and page titles to it. Exempt, by name: Rye's book text (data/books.ts), his
 * guide (data/heartGuide.ts), his archive (data/blogPosts.ts), and the titles of
 * videos that are quoted as they were published.
 */
const NO_BANG_EXEMPT_FILES = new Set(["client/src/data/books.ts", "client/src/data/heartGuide.ts", "client/src/data/blogPosts.ts", "client/src/data/blogIndex.ts"]);
const QUOTED_TITLES = ["Global Green New Deal!"];
const isMainSite = (r: string) =>
  (/^client\/src\/(pages|components|data)\//.test(r) || r === "shared/pageMeta.ts") &&
  !/^client\/src\/(pages|components)\/wedding\//.test(r) &&
  !/^client\/src\/components\/wedding\//.test(r) &&
  !/^client\/src\/components\/ui\//.test(r) && // the shadcn kit: class names, no copy
  !/\.css$/.test(r);

// a sentence-ending mark follows a letter, a digit, a quote or a bracket, and ends the
// text or is followed by a space or a closing quote; a Tailwind `!important` mark
// (`!py-2.5`, `p-0!`) or code (`!x`, `)!,`) is not one
const BANG = /[\p{L}\p{N}"'’”)\]]!(?=\s|$|["'’”)\]<])/u;

/** every line of visible copy in a source text that carries an exclamation mark */
export function bangsIn(src: string): string[] {
  let text = copyOf(src);
  for (const t of QUOTED_TITLES) text = text.split(t).join("");
  return text.split("\n").filter((l) => BANG.test(l));
}

describe("no exclamation marks on the main site", () => {
  it("finds a planted exclamation mark, in a string and in JSX text", () => {
    expect(bangsIn(`const a = "Welcome!";`)).toEqual([`"Welcome!"`]);
    expect(bangsIn(`<p>Hello there!</p>`).length).toBe(1);
    expect(bangsIn(`const t = "Global Green New Deal!";`)).toEqual([]);
    expect(bangsIn(`const ok = !a && b !== c;`)).toEqual([]);
  });

  it("has none in the pages, components, data and page titles", () => {
    const hits: string[] = [];
    for (const f of ALL) {
      const r = rel(f);
      if (!isMainSite(r) || NO_BANG_EXEMPT_FILES.has(r)) continue;
      for (const line of bangsIn(readFileSync(f, "utf8"))) hits.push(`${r}: ${line.trim().slice(0, 100)}`);
    }
    // client/index.html carries copy too (the page title, the description, the text shown without scripts)
    const html = readFileSync(path.join(ROOT, "client/index.html"), "utf8")
      .replace(/<!--[\s\S]*?-->/g, "")
      .replace(/<script[\s\S]*?<\/script>/g, "")
      .replace(/<style[\s\S]*?<\/style>/g, "");
    for (const m of html.matchAll(/(?:content="([^"]*)"|>([^<>]+)<)/g)) {
      const t = m[1] ?? m[2] ?? "";
      if (BANG.test(t)) hits.push(`client/index.html: ${t.trim().slice(0, 100)}`);
    }
    expect(hits).toEqual([]);
  });
});
