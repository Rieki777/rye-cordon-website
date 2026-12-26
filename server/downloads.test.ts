/*
 * The files people download and keep (client/public/downloads, laid out by
 * scripts/make-pdfs.mjs from the book and the guide in client/src/data). A link
 * to one never leads nowhere, and a file never falls behind the words it was
 * made from: this reads both and holds one against the other.
 */

import { existsSync, readdirSync, readFileSync, statSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { editions, getEdition, TERMS } from "../client/src/data/books";
import { guideLines, heartGuide, SIGNS } from "../client/src/data/heartGuide";
import { chapterOf } from "../client/src/lib/bookImage";
import { everythingIn, plainWords, runsOf } from "../client/src/lib/bookPages";
import { bare, markOf, readPdf, runTogether, wordsOf } from "../scripts/pdf/file.mjs";
import { CARDS, isFile } from "../client/src/data/toolkit";
import { publicPages } from "../shared/pageMeta";

const ROOT = path.resolve(import.meta.dirname, "..");
const SRC = path.join(ROOT, "client/src");
const DOWNLOADS = path.join(ROOT, "client/public/downloads");
const REMAKE = "what it is made from has changed: run node scripts/make-pdfs.mjs";

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = path.join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(f) ? [p] : [];
  });

/** every /downloads address in the site's source, with the words around it */
const links = walk(SRC).flatMap((f) => {
  const src = readFileSync(f, "utf8");
  return Array.from(src.matchAll(/\/downloads\/([\w.-]+)/g), (m) => ({ from: path.relative(ROOT, f), name: m[1], near: src.slice(Math.max(0, m.index - 400), m.index + 400), at: Math.min(400, m.index) }));
});
const linked = Array.from(new Set(links.map((l) => l.name)));
const file = (name: string) => readFileSync(path.join(DOWNLOADS, name));

const DAY = "a-day-in-the-life-of-a-regen-neighborgood.pdf";
const ILLUSTRATED = "a-day-in-the-life-illustrated.pdf";
const HEART = "lead-with-heart.pdf";
/** made by scripts/make-guides.mjs, and held to their words in guides.test.ts */
const GUIDES = ["hypha-handbook.pdf", "neighbourgood-blueprint.pdf", "operation-life-hack.pdf"];

describe("the files the site gives away", () => {
  it("links to the two books and the guides, and to nothing that isn't there", () => {
    expect(linked.sort()).toEqual([ILLUSTRATED, DAY, HEART, ...GUIDES].sort());
    for (const { name, from } of links) expect(existsSync(path.join(DOWNLOADS, name)), `${name}, linked from ${from}`).toBe(true);
  });

  it("keeps no file that no page offers", () => {
    expect(readdirSync(DOWNLOADS).filter((f) => !linked.includes(f))).toEqual([]);
  });

  it.each([DAY, ILLUSTRATED, HEART])("%s is a whole PDF, light enough for a phone, and says what it is", (name) => {
    const pdf = file(name);
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.subarray(-6).toString()).toContain("%%EOF");
    expect(pdf.length).toBeLessThan(name === HEART ? 1e6 : 9e6);
    const { title, author, language, tagged, pages } = readPdf(pdf);
    expect(author).toBe("Rye (Rieki) Cordon");
    expect(title).toContain(name === HEART ? heartGuide.title : getEdition("neighborgood")?.title);
    expect(language).toBe("en");
    expect(tagged).toBe(true);
    expect(pages).toBeGreaterThan(4);
  });

  it("says a file's true length and weight beside its link", () => {
    let said = 0;
    for (const { name, near, at, from } of links) {
      const nearest = Array.from(near.matchAll(/(\d+) pages\W{1,3}([\d.]+) MB/g)).sort((a, b) => Math.abs(a.index - at) - Math.abs(b.index - at))[0];
      if (!nearest) continue;
      said++;
      const pdf = file(name);
      const truth = `${from} says ${nearest[0]} beside ${name}, which has ${readPdf(pdf).pages} pages and weighs ${(pdf.length / 1e6).toFixed(1)} MB`;
      expect(Number(nearest[1]), truth).toBe(readPdf(pdf).pages);
      expect(Math.abs(Number(nearest[2]) - pdf.length / 1e6), truth).toBeLessThan(0.1);
    }
    expect(said).toBeGreaterThan(1);
  });
});

/** a book chapter by chapter, as its file has it after the contents page: the hour, the name, the paragraphs */
const chaptersOf = (slug: string) =>
  getEdition(slug)!.spreads.slice(1).flatMap((s) => {
    const { clock, name } = chapterOf(s.title);
    return [clock?.toUpperCase() ?? "", name, ...s.paragraphs.map(plainWords)];
  });
const withoutSigns = (line: string) => Object.keys(SIGNS).reduce((t, sign) => t.split(sign).join(""), line);

describe("a speech that runs on", () => {
  it("is one run from its first quote mark to its last, and nothing else in the books is", () => {
    const long = editions.flatMap((e) => e.spreads.flatMap((s) => runsOf(s.paragraphs).filter((run) => run.length > 1)));
    expect(long.map((run) => [run.length, run[0].slice(0, 16), run.at(-1)!.slice(-15)])).toEqual([[6, '"My lowest point', "pursuit of it.”"]]);
    for (const e of editions) for (const s of e.spreads) expect(runsOf(s.paragraphs).flat(), s.id).toEqual(s.paragraphs);
  });
});

describe("a file and the words it was made from", () => {
  it.each([
    [DAY, () => chaptersOf("neighborgood")],
    [ILLUSTRATED, () => chaptersOf("neighborgood-illustrated")],
    [HEART, () => guideLines.map(withoutSigns)],
  ])("%s holds every paragraph, in order, once, with nothing in between", (name, lines) => {
    const said = bare(wordsOf(file(name)).join(" "));
    let at = 0;
    for (const line of lines()) {
      const found = said.indexOf(bare(line), at);
      expect(found, `${name}: "${line.slice(0, 80)}"`).toBeGreaterThanOrEqual(at);
      at = found + bare(line).length;
    }
    expect(said.split(bare(lines().join(" "))).length - 1, name).toBe(1);
  });

  it.each([
    [DAY, "neighborgood"],
    [ILLUSTRATED, "neighborgood-illustrated"],
  ])("%s has the title page's words too, and says there what people may do with it", (name, slug) => {
    const front = bare(wordsOf(file(name))[1]);
    for (const p of getEdition(slug)!.spreads[0].paragraphs) expect(front).toContain(bare(p));
    expect(front).toContain(bare(TERMS));
    // "free to read" alone was the whole of it before
    expect(bare(wordsOf(file(name)).join(" "))).not.toMatch(/Freetoread(?!andtoshare)/);
  });

  it.each([
    [DAY, () => everythingIn(getEdition("neighborgood")!)],
    [ILLUSTRATED, () => everythingIn(getEdition("neighborgood-illustrated")!)],
    [HEART, () => heartGuide],
  ])("%s was made from the data as it is now, pictures and all", (name, made) => {
    expect(readPdf(file(name)).madeFrom, `${name}: ${REMAKE}`).toBe(markOf(made()));
  });

  it.each([DAY, ILLUSTRATED, HEART])("%s keeps its words apart for the PDF reader in Chrome, so they can be found, copied and read aloud", (name) => {
    expect(runTogether(file(name))).toEqual([]);
  });

  it.each([
    [DAY, "neighborgood"],
    [ILLUSTRATED, "neighborgood-illustrated"],
  ])("%s has a bookmark for every chapter, in the order of the day", (name, slug) => {
    const { bookmarks, pages } = readPdf(file(name));
    const chapters = getEdition(slug)!.spreads.slice(1).map((s) => chapterOf(s.title));
    // after the cover and the contents, and before goodnight
    const inside = bookmarks.slice(2, -1);
    expect(inside.map((b) => b.title)).toEqual(chapters.map((c) => (c.clock ? `${c.clock} ${c.name}` : c.name)));
    for (const [i, b] of inside.entries()) expect(b.page, b.title).toBeGreaterThan(i ? inside[i - 1].page : 3);
    expect(bookmarks.at(-1)).toEqual({ title: "Goodnight, neighbor.", page: pages });
  });

  it("leads back to the site, and nowhere that is gone", () => {
    for (const name of [DAY, ILLUSTRATED]) {
      const { links: out } = readPdf(file(name));
      for (const to of ["/book", "/contact", "/space"]) expect(out, name).toContain(`https://multiplayer.earth${to}`);
      for (const to of out) expect(to, name).toMatch(/^https:\/\/(multiplayer\.earth|regencivics\.earth|youtu\.be)\b/);
    }
    // the address the book gave for ReGen Civics before is dead
    expect(JSON.stringify(editions)).not.toContain("regencivics.com");
  });

  it("are saved from the Toolkit's cards, and its pages open", () => {
    const own = CARDS.filter((c) => c.href.startsWith("/"));
    expect(own.some((c) => isFile(c.href)) && own.some((c) => !isFile(c.href))).toBe(true);
    for (const c of own) {
      if (isFile(c.href)) expect(c.action, c.title).toMatch(/^Download/);
      else expect(publicPages(), c.title).toContain(c.href);
    }
  });
});
