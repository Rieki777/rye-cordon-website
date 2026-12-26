/*
 * What the books do not say, kept from coming back. The app was first written
 * from a condensed file that holds many things no book tells. In December 2026
 * every sentence was read against the books (shared/wedding/canon.ts is the
 * checked source). This reads every line of Space of Love that a person can
 * see, and stops the worst of the old claims: trees as a vow or a witness, a
 * list of seven conditions, forty days of letting go, eight holidays, plants
 * the books give to Venus, Mars or Mercury, words no book has, and chapters
 * that do not exist.
 */

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import * as canon from "../../shared/wedding/canon";
import { CONDITIONS } from "../../shared/wedding/copy";

const ROOT = resolve(__dirname, "../..");
const files = (dir: string): string[] =>
  readdirSync(join(ROOT, dir)).flatMap((name) => {
    const at = `${dir}/${name}`;
    if (statSync(join(ROOT, at)).isDirectory()) return files(at);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [at] : [];
  });

const FILES = [
  ...files("shared/wedding"),
  ...files("client/src/components/wedding"),
  ...files("client/src/pages/wedding"),
  ...files("client/src/components/games"),
  "shared/pageMeta.ts",
  "server/wedding/reading.ts",
  "server/plain.ts",
];

/** Every line a person may read: the code's own comments are left out, because they may name what is not said. */
const LINES = FILES.flatMap((file) =>
  readFileSync(join(ROOT, file), "utf8")
    .split(/\r?\n/)
    .map((text, i) => ({ at: `${file}:${i + 1}`, text }))
    .filter(({ text }) => !/^\s*(\*|\/\/|\/\*|\{\/\*)/.test(text)),
);
const found = (re: RegExp) => LINES.filter((l) => re.test(l.text)).map((l) => `${l.at}: ${re.exec(l.text)![0]}`);
/** the same inside one sentence, so two true sentences side by side are never read as one claim */
const inOneSentence = (...res: RegExp[]) =>
  LINES.flatMap((l) => l.text.split(/(?<=[.?])\s/).filter((s) => res.every((re) => re.test(s))).map((s) => `${l.at}: ${s.trim().slice(0, 160)}`));

const BOOKS = /\b(books?|Anastasia|Vedruss)\b/i;

describe("nothing is told as the books' that no book tells", () => {
  it("reads the whole of Space of Love", () => {
    expect(FILES.length).toBeGreaterThan(150);
    expect(LINES.some((l) => l.text.includes("This wheel is the app's own"))).toBe(true);
  });

  it("makes no vow and no witness of the trees or the planting", () => {
    expect(found(/\btrees? (are|is|were|was) (the|a|your|our) (vow|witness)/i)).toEqual([]);
    expect(found(/\bplanting (is|was) the vow/i)).toEqual([]);
    expect(inOneSentence(/\b(tree|trees|planting)\b/i, /\bwitness/i, /\bstand/i)).toEqual([]);
    expect(inOneSentence(BOOKS, /\bno vows\b/i)).toEqual([]);
  });

  it("gives the books no list of seven conditions", () => {
    expect(found(/seven conditions/i)).toEqual([]);
    expect(inOneSentence(BOOKS, /\bconditions?\b.*\b(love|stay)\b/i)).toEqual([]);
  });

  it("gives the books no forty days, no eight holidays and no ten days of games", () => {
    expect(found(/forty days of letting go|fortieth day/i)).toEqual([]);
    expect(inOneSentence(BOOKS, /\bforty[ -]days?\b/i)).toEqual([]);
    expect(inOneSentence(BOOKS, /\beight\b.*\b(holidays?|gatherings?|days)\b/i)).toEqual([]);
    expect(inOneSentence(BOOKS, /\bten days\b/i)).toEqual([]);
  });

  it("gives the books no plants of Venus, Mars, Mercury, Jupiter or Saturn", () => {
    expect(inOneSentence(BOOKS, /\b(Venus|Mars|Mercury|Jupiter|Saturn)\b/)).toEqual([]);
    expect(found(/ruling bod(y|ies)[^.]*\bthe books\b/i)).toEqual([]);
  });

  it("puts no invented words and no invented custom in the books' mouth", () => {
    expect(found(/take you into my kin/i)).toEqual([]);
    expect(found(/held between the lips/i)).toEqual([]);
    expect(inOneSentence(BOOKS, /six weeks/i)).toEqual([]);
    expect(inOneSentence(BOOKS, /(raises?|raised) a simple shelter/i)).toEqual([]);
    expect(inOneSentence(BOOKS, /young tree is planted over/i)).toEqual([]);
  });

  it("cites no chapter that does not exist", () => {
    expect(found(/the deep teaching|the final teaching|the full teaching|On the raising of children|What Man was made for|On what fertilizes|The reconciling with the dead|The dug-out/i)).toEqual([]);
  });
});

describe("the panels name where they come from", () => {
  it("gives every panel its pages (Book 10 and the chapters added to Book 1 have none), and each question its own", () => {
    const panels = [...Object.values(canon.PANELS), canon.HOLIDAYS_PANEL, canon.WELCOME_PANEL, canon.WORDS_PANEL, canon.SCHOOL_PANEL, canon.RULING_PANEL, canon.SETTLEMENT_PANEL];
    const lines = [...panels.flatMap((p) => p.source), ...Object.values(canon.SOURCES), ...Object.values(canon.CHILD_SOURCES), ...CONDITIONS.map((c) => c.source)];
    for (const s of lines) expect(s, s).toMatch(/\bpages? \d+|^Book 10, Anasta: |the chapters added in 2021$/);
  });

  it("tells a couple that the wheel of the year, the questions and the elders' step are not from a list in the books", () => {
    expect(canon.HOLIDAYS_PANEL.paraphrase[0]).toContain("The books give no count of them and no calendar");
    expect(canon.PANELS["forty-days"].paraphrase.join(" ")).toContain("three nights under the stars");
    expect(canon.PANELS.kin.paraphrase.join(" ")).toMatch(/asks the child to agree.*The child answers/);
  });
});
