/*
 * The wedding rite's own writing rules, checked over every screen and shared
 * file of the feature. The site's copy test already bans dashes and Rye's
 * older banned words everywhere. This adds the rest of the brief's list, and
 * the feature's own promises: no gendered words for the partners, no money,
 * and no raw HTML from anything a person typed.
 */

import { readdirSync, readFileSync, statSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "../..");
const DIRS = ["client/src/components/wedding", "client/src/pages/wedding", "shared/wedding", "client/src/styles"];

function files(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) out.push(...files(p));
    else if (/\.(tsx?|css)$/.test(name)) out.push(p);
  }
  return out;
}

const ALL = DIRS.flatMap((d) => files(path.join(ROOT, d))).filter((p) => !p.includes(`styles${path.sep}`) || /wedding/.test(path.basename(p)));
const rel = (p: string) => path.relative(ROOT, p).split(path.sep).join("/");

/** the visible text of a source file: string literals and JSX text, with comments and imports dropped */
function copyOf(src: string) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/(^|[^:"'`])\/\/.*$/gm, "$1")
    .replace(/^\s*import[\s\S]*?from\s+["'][^"']+["'];?\s*$/gm, " ")
    .replace(/import\(\s*["'][^"']+["']\s*\)/g, " ");
}

const EXTRA_BANNED = ["foster", "beacon", "empower", "embark", "robust", "comprehensive", "what if", "not just", "more than just", "delve", "tapestry", "journey"];
const GENDERED = ["bride", "groom", "husband", "wife", "wives", "husbands"];
const MONEY = ["venmo", "paypal", "cash fund", "honeymoon fund", "donate", "price", "pay us"];

describe("the wedding rite's writing rules", () => {
  it("finds the feature's files", () => {
    expect(ALL.length).toBeGreaterThan(40);
  });

  it("uses none of the brief's banned words", () => {
    const hits: string[] = [];
    for (const f of ALL) {
      const text = copyOf(readFileSync(f, "utf8")).toLowerCase();
      for (const w of EXTRA_BANNED) {
        if (new RegExp(`\\b${w}\\b`).test(text)) hits.push(`${rel(f)}: ${w}`);
      }
    }
    expect(hits).toEqual([]);
  });

  it("never names a partner by a gendered word, outside the books' own chapter titles", () => {
    const hits: string[] = [];
    for (const f of ALL) {
      // canon.ts cites a chapter whose title is the books' own
      const text = copyOf(readFileSync(f, "utf8"))
        .replace(/A nuptial rite for women with children/g, "")
        .toLowerCase();
      for (const w of GENDERED) {
        if (new RegExp(`\\b${w}\\b`).test(text)) hits.push(`${rel(f)}: ${w}`);
      }
    }
    expect(hits).toEqual([]);
  });

  it("has no money words on any screen", () => {
    const hits: string[] = [];
    for (const f of ALL.filter((p) => p.endsWith(".tsx"))) {
      const text = copyOf(readFileSync(f, "utf8")).toLowerCase();
      for (const w of MONEY) if (text.includes(w)) hits.push(`${rel(f)}: ${w}`);
    }
    expect(hits).toEqual([]);
  });

  it("never renders typed text as HTML", () => {
    const hits = ALL.filter((f) => /dangerouslySetInnerHTML|\.innerHTML\s*=/.test(readFileSync(f, "utf8"))).map(rel);
    expect(hits).toEqual([]);
  });

  it("only the settings download calls fetch from a screen", () => {
    const hits = ALL.filter((f) => f.endsWith(".tsx") && /\bfetch\(/.test(readFileSync(f, "utf8")))
      .map(rel)
      .filter((f) => !/store\.tsx$|journey\/SettingsStage\.tsx$/.test(f));
    expect(hits).toEqual([]);
  });
});
