/*
 * The wedding rite's own writing rules, checked over every screen and shared
 * file of the feature. The site's copy test already bans dashes and Rye's
 * older banned words everywhere. This adds the rest of the brief's list, and
 * the feature's own promises: no gendered words for the partners, no money,
 * and no raw HTML from anything a person typed.
 *
 * The last block reads every string a person can read in the app's files
 * (string literals, template text and JSX text, found by TypeScript's own
 * parser, never by a pattern over code) and holds them all to two rules the
 * copy test used to check only in copy.ts and canon.ts: no exclamation marks,
 * and no wedding, couple, beloved, God or Goddess said to a land design or a
 * settlement.
 */

import { readdirSync, readFileSync, statSync } from "fs";
import path from "path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { demoDocs } from "../../shared/wedding/demo";
import { dayWords } from "../../shared/wedding/dayWords";
import { SETTLE_COPY } from "../../shared/wedding/settlementCopy";
import { LAND_PRINT } from "../../shared/wedding/wordsCopy";
import { LAND_COPY, NEW_WAY } from "../../shared/wedding/copy";
import { READING } from "../../shared/wedding/love/copy";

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

/* ---------------- every string a person reads ---------------- */

interface Said {
  file: string;
  line: number;
  text: string;
}

/** Calls whose string arguments are never read by a person: class names and the console (and RegExp, below). */
const NOT_SAID = /^(cn|clsx|console\.\w+)$/;

/**
 * Every string a person can read in one source file: string literals, the
 * text parts of template literals and JSX text. Imports, exports, class name
 * attributes, console messages and the sources of regular expressions are
 * left out, since nobody reads them.
 */
function saidIn(file: string, src = readFileSync(file, "utf8")): Said[] {
  const kind = file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, kind);
  const out: Said[] = [];
  const visit = (n: ts.Node) => {
    if (ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) return;
    if (ts.isJsxAttribute(n) && /^(className|class)$/.test(n.name.getText(sf))) return;
    if (ts.isCallExpression(n) && NOT_SAID.test(n.expression.getText(sf))) return;
    // the source of a regular expression is a pattern, not words
    if ((ts.isNewExpression(n) || ts.isCallExpression(n)) && n.expression.getText(sf) === "RegExp") return;
    let text: string | null = null;
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n)) text = n.text;
    else if (ts.isJsxText(n)) text = n.text.replace(/\s+/g, " ").trim();
    if (text) out.push({ file: rel(file), line: sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1, text });
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}

/**
 * Whether a string carries an exclamation mark a person would read. Every
 * "!" counts (after a letter, a digit, a quote, or alone, as in the tail of
 * `Welcome, ${name}!`), except the two marks Tailwind uses inside a class
 * name: "!m-0" (a word that starts with "!" and a small letter) and
 * "min-h-11!" (a hyphenated class word that ends in "!").
 */
const TAILWIND_BANG = [/^!+[a-z[]/, /^[a-z][a-z0-9:[\]./%&_]*-[a-z0-9[\]./%]+!$/];
const bang = (text: string) => text.split(/\s+/).some((w) => w.includes("!") && !TAILWIND_BANG.some((re) => re.test(w)));
/** Words a land design or a settlement must never be told. */
const LAND_WORDS = /\bwedding\b|\bthe couple\b|\bbeloved\b|\bGoddess\b|\bGod\b|\bbride\b|\bmarry\b/i;
/** Prose has a space in it; a lone token ("wedding", "our-wedding", a route) is a value or a key. */
const prose = (s: Said) => /\p{L}\s+\p{L}/u.test(s.text);

/** Every string value in an object, and in what its functions return when given two names. */
function stringsOf(value: unknown, at: string, out: { at: string; text: string }[] = [], depth = 0): { at: string; text: string }[] {
  if (depth > 6) return out;
  if (typeof value === "string") out.push({ at, text: value });
  else if (typeof value === "function") {
    try {
      stringsOf((value as (a: string, b: string) => unknown)("Sam", "Alex"), `${at}()`, out, depth + 1);
    } catch {
      /* a function that needs other arguments says nothing here */
    }
  } else if (Array.isArray(value)) value.forEach((v, i) => stringsOf(v, `${at}[${i}]`, out, depth + 1));
  else if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) stringsOf(v, `${at}.${k}`, out, depth + 1);
  return out;
}

/** The keys of one object literal assigned to a name in a file, such as the refusal codes `TROUBLE` has words for. */
function literalKeys(file: string, name: string): string[] {
  const sf = ts.createSourceFile(file, readFileSync(path.join(ROOT, file), "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found: string[] = [];
  const visit = (n: ts.Node) => {
    if (ts.isVariableDeclaration(n) && n.name.getText(sf) === name && n.initializer && ts.isObjectLiteralExpression(n.initializer)) {
      for (const p of n.initializer.properties) if (ts.isPropertyAssignment(p)) found.push(p.name.getText(sf).replace(/^["']|["']$/g, ""));
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return found;
}

/** The strings of one object literal (or array) assigned to a name in a file, such as `TROUBLE` in store.tsx. */
function literalStrings(file: string, name: string): string[] {
  const sf = ts.createSourceFile(file, readFileSync(path.join(ROOT, file), "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found: string[] = [];
  const visit = (n: ts.Node) => {
    if (ts.isVariableDeclaration(n) && n.name.getText(sf) === name && n.initializer) {
      const grab = (m: ts.Node) => {
        if (ts.isStringLiteral(m) || ts.isNoSubstitutionTemplateLiteral(m)) {
          // keys are property names, not words a person reads
          if (!(ts.isPropertyAssignment(m.parent) && m.parent.name === m)) found.push(m.text);
        }
        ts.forEachChild(m, grab);
      };
      grab(n.initializer);
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return found;
}

/**
 * Screen strings, outside the words files, that say "wedding" or "the
 * couple", each read and found to reach only a wedding (or a couple already
 * together through unwed()): the sample, which is a wedding; pages land
 * designs never have (conditions, eve, our words); a branch taken only when
 * the design is not a land design; and the books' own chapter titles. Matched
 * by their first sixty letters. A new one fails here until someone has read
 * where it shows and added it with the same care.
 */
const WEDDING_ONLY: [string, string][] = [
  // the sample is a wedding
  ["circle/VisitingStage.tsx", "This is the sample wedding, so this link goes nowhere."],
  ["circle/VisitingStage.tsx", "This is the sample wedding, so this link goes nowhere. In a "],
  ["journey/Shell.tsx", "A sample wedding"],
  ["journey/Shell.tsx", "A sample wedding. Nothing here is saved."],
  ["journey/Shell.tsx", "The sample wedding cannot be reported. In a real wedding, th"],
  ["journey/parts.tsx", "This is the sample, so it has no real links. In your own wed"],
  ["journey/SampleSwitch.tsx", "See the sample wedding as"],
  ["journey/SampleSwitch.tsx", "The couple"],
  // the sample's welcome, at its bare address (R-36)
  ["pages/Sample.tsx", "'s wedding"],
  ["pages/Sample.tsx", "A sample wedding. Nothing here is saved."],
  ["pages/Sample.tsx", "As the couple"],
  ["pages/Sample.tsx", "Walk through a sample wedding · Space of Love"],
  ["pages/Sample.tsx", "What an elder sees: the land the couple designed, where a tap leaves a thought f"],
  ["pages/Wedding.tsx", "The sample wedding, Space of Love"],
  // pages a land design never has (shared/wedding/stages.ts)
  ["ring/ConditionsStage.tsx", "This page is for the couple"],
  ["ring/EveStage.tsx", "This page is for the couple"],
  ["words/WordsStage.tsx", "This page is for the couple"],
  // the land design's branch says its own words; a couple already together hears these through unwed()
  ["journey/SettingsStage.tsx", "Come and choose a tree for our wedding."],
  ["journey/SettingsStage.tsx", "Everything stays private until you choose. A wedding shares "],
  ["journey/SettingsStage.tsx", "Keep it like a house key. It opens your wedding as you."],
  ["journey/SettingsStage.tsx", "One zip file with the whole wedding in it: the design, the c"],
  ["journey/SettingsStage.tsx", "The wedding day"],
  ["journey/Shell.tsx", "This wedding is private. What you see here was meant for you"],
  ["ring/AddonBlock.tsx", "Keep this with your wedding"],
  ["ring/ConditionsStage.tsx", "Keep this with your wedding"],
  ["ring/EveStage.tsx", "Once the wedding has a date, this page can say how the seaso"],
  ["ring/LivingStage.tsx", "Keep this with your wedding"],
  // a wedding that is not a couple already together (the together branch has its own words)
  ["journey/SettingsStage.tsx", "Come and plan our wedding with me."],
  ["journey/StoryStage.tsx", "Come and plan our wedding with me."],
  ["journey/StoryStage.tsx", "It works once. The first person to open it becomes your belo"],
  ["pages/New.tsx", "Begin a wedding · Space of Love"],
  ["pages/New.tsx", "Come and plan our wedding with me."],
  ["pages/New.tsx", "It works once. The first person to open it becomes your belo"],
  ["pages/New.tsx", "Your wedding"],
  ["pages/New.tsx", "Your wedding now exists, and it is private. Two links belong"],
  ["ring/LivingStage.tsx", "wedding day"],
  ["ring/TreePage.tsx", "wedding day"],
  ["day/PrintPack.tsx", "The wedding day map"],
  // naming the kind of a design, beside "A land design" and "A Space of Love"
  ["journey/OnThisDevice.tsx", "A wedding"],
  ["journey/TakeIntoWedding.tsx", "I do not see a wedding of yours in this browser. If you have"],
  ["journey/TakeIntoWedding.tsx", "In a wedding of yours"],
  ["journey/TakeIntoWedding.tsx", "a wedding"],
  ["pages/Library.tsx", ", from a wedding's land"],
  ["pages/Library.tsx", "From a wedding"],
  ["pages/SharedDesign.tsx", "A design from a wedding, shared"],
  ["pages/SharedDesign.tsx", "Only the land is shared. Nothing of the wedding or its peopl"],
  // the books' own chapter titles
  ["journey/PlaceStage.tsx", "Book 6, The Book of Kin: The history of mankind, as told by"],
  ["journey/PlaceStage.tsx", "Book 8 part 2, Rites of Love: The wedding rite (pages 13"],
];

const short = (p: string) => p.replace(/^client\/src\/components\/wedding\//, "").replace(/^client\/src\/pages\/wedding\//, "pages/");
const SAID = ALL.filter((f) => /\.tsx?$/.test(f)).flatMap((f) => saidIn(f));

describe("every string a person reads in the app", () => {
  it("finds the strings, and finds a planted exclamation mark and a planted wedding", () => {
    expect(SAID.length).toBeGreaterThan(5000);
    // the reader is proved on planted lines before any zero is trusted
    const planted = saidIn(
      "planted.tsx",
      "const a = <p className=\"!m-0 min-h-11!\">Welcome home!</p>; const b = cn(\"!px-2\"); const k = \"wr-eyebrow !m-0\"; " +
        "const t = `Welcome, ${name}!`; const n = \"Plant 3!\"; const c = { \"not-allowed\": \"That one is for the couple to do.\" };",
    );
    // a "!" after a letter, alone in a template's tail, and after a digit are all found; Tailwind's marks are not
    expect(planted.filter((s) => bang(s.text)).map((s) => s.text)).toEqual(["Welcome home!", "!", "Plant 3!"]);
    expect(planted.filter((s) => prose(s) && LAND_WORDS.test(s.text)).map((s) => s.text)).toEqual(["That one is for the couple to do."]);
  });

  it("has no exclamation marks anywhere in the app's words", () => {
    expect(SAID.filter((s) => bang(s.text)).map((s) => `${s.file}:${s.line}: ${s.text}`)).toEqual([]);
  });

  it("tells a land design, one person or two, nothing of a wedding, a couple or a beloved in the day's words", () => {
    const plan = demoDocs().plan;
    const two = { ...plan, kind: "land" as const, name: "The hill" };
    const alone = { ...two, couple: { ...plan.couple, seats: { ...plan.couple.seats, b: { ...plan.couple.seats.b, joined: false } } } };
    for (const p of [two, alone]) {
      const said = stringsOf(dayWords(p), "dayWords");
      expect(said.length).toBeGreaterThan(60);
      expect(said.filter((s) => LAND_WORDS.test(s.text)).map((s) => `${s.at}: ${s.text}`)).toEqual([]);
    }
    // a couple already together marries a land: their day's words never say wedding
    const together = stringsOf(dayWords({ ...plan, couple: { ...plan.couple, together: true } }), "dayWords");
    expect(together.filter((s) => /\bwedding\b/i.test(s.text)).map((s) => `${s.at}: ${s.text}`)).toEqual([]);
  });

  it("tells every kind of design the same true refusals, with no couple in them", () => {
    const trouble = literalStrings("client/src/components/wedding/store.tsx", "TROUBLE");
    // one sentence for every refusal the screens know (api.ts), however many there come to be
    const known = literalStrings("client/src/components/wedding/api.ts", "KNOWN");
    expect(known.length).toBeGreaterThan(5);
    expect(literalKeys("client/src/components/wedding/store.tsx", "TROUBLE").sort()).toEqual([...known].sort());
    expect(trouble.length).toBe(known.length);
    expect(trouble.filter((t) => LAND_WORDS.test(t))).toEqual([]);
    // no promise of printed pages a land design never made
    expect(trouble.filter((t) => /printed/i.test(t))).toEqual([]);
    const settle = literalStrings("client/src/pages/wedding/Settlement.tsx", "TROUBLE");
    expect(settle.length).toBeGreaterThan(3);
    expect(settle.filter((t) => LAND_WORDS.test(t))).toEqual([]);
  });

  it("has words for every refusal the reading can send, the per-connection limit among them", () => {
    // the codes the server's reading route can refuse with, read from its own type
    const sf = ts.createSourceFile("reading.ts", readFileSync(path.join(ROOT, "server/wedding/reading.ts"), "utf8"), ts.ScriptTarget.Latest, true);
    const codes: string[] = [];
    sf.forEachChild((n) => {
      if (ts.isTypeAliasDeclaration(n) && n.name.text === "ReadingRefusal" && ts.isUnionTypeNode(n.type))
        for (const t of n.type.types) if (ts.isLiteralTypeNode(t) && ts.isStringLiteral(t.literal)) codes.push(t.literal.text);
    });
    expect(codes.length).toBeGreaterThan(8);
    // "address-limit" (one connection's day, whatever the design asked) and "offline" (the page's own) have words too
    const missing = [...codes, "address-limit", "offline"].filter((c) => !READING.refused[c]?.trim());
    expect(missing).toEqual([]);
    expect(READING.refused["address-limit"]).toContain("for any design");
    expect(READING.refused["address-limit"]).toContain("Try again tomorrow");
  });

  it("tells a settlement, a land design's own words, its first page and its print nothing of a wedding or a couple", () => {
    const said = [...stringsOf(SETTLE_COPY, "SETTLE_COPY"), ...stringsOf(LAND_PRINT, "LAND_PRINT"), ...stringsOf(LAND_COPY, "LAND_COPY"), ...stringsOf(NEW_WAY.land, "NEW_WAY.land")];
    expect(said.length).toBeGreaterThan(130);
    expect(said.filter((s) => LAND_WORDS.test(s.text)).map((s) => `${s.at}: ${s.text}`)).toEqual([]);
    // a couple already together marries a land: their first page never says wedding
    const together = stringsOf(NEW_WAY.together, "NEW_WAY.together");
    expect(together.length).toBeGreaterThan(5);
    expect(together.filter((s) => /wedding/i.test(s.text)).map((s) => `${s.at}: ${s.text}`)).toEqual([]);
  });

  it("says wedding or the couple on a screen only where it has been read to reach only a wedding", () => {
    const screens = SAID.filter((s) => s.file.endsWith(".tsx") && !/\/wedding\/(plan|map)\//.test(s.file) && prose(s) && /\bwedding\b|\bthe couple\b/i.test(s.text));
    const known = (s: Said) => WEDDING_ONLY.some(([f, t]) => short(s.file) === f && s.text.startsWith(t));
    expect(screens.filter((s) => !known(s)).map((s) => `${s.file}:${s.line}: ${s.text.slice(0, 80)}`)).toEqual([]);
    // and the list holds nothing that is no longer on any screen
    const stale = WEDDING_ONLY.filter(([f, t]) => !screens.some((s) => short(s.file) === f && s.text.startsWith(t)));
    expect(stale).toEqual([]);
  });
});
