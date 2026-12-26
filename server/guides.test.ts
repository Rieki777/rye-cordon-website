/*
 * The Toolkit's own files (scripts/make-guides.mjs): the Blueprint as Rye wrote it, and two older files with what
 * was out of date taken out of them. This holds the cards to the files, the Blueprint to its words, and the other two
 * to what they no longer say.
 */

import { readFileSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { FACTS } from "../client/src/data/facts";
import { BLUEPRINT, CARDS, isFile, PDF } from "../client/src/data/toolkit";
import { blocks, chapters, everythingIn, lostIn, plain } from "../scripts/pdf/blueprint.mjs";
import { markOf, readPdf, runTogether, wordsOf } from "../scripts/pdf/file.mjs";
import { linksAstray } from "../scripts/pdf/links.mjs";
import { saidIn, takeApart, tooPale } from "../scripts/pdf/trim.mjs";

const file = (address: string) => readFileSync(path.resolve(import.meta.dirname, "../client/public", `.${address}`));
const card = (id: string) => CARDS.find((c) => c.id === id)!;

const ADDRESS = `${PDF}/${BLUEPRINT.file}.pdf`;
const LIFE_HACK = card("life-hack").href;
const HANDBOOK = "/downloads/hypha-handbook.pdf";

describe("the Toolkit's own files", () => {
  it.each([
    [ADDRESS, "Our NeighbourGood: A Blueprint For Co-Creating Societies Designed for the 21st Century and Beyond", "Rye (Rieki) Cordon"],
    [LIFE_HACK, "Operation Life Hack: A Holistic Approach to Total Transformation", "Rye (Rieki) Cordon"],
    [HANDBOOK, "Hypha Handbook V0.3", "Hypha"],
  ])("%s has a plain name, is whole, light enough for a phone, and says what it is", (address, title, author) => {
    expect(address).toMatch(/^\/downloads\/[a-z-]+\.pdf$/);
    const pdf = file(address);
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.subarray(-6).toString()).toContain("%%EOF");
    expect(pdf.length).toBeLessThan(3.5e6);
    // without a zero near its start git takes it for a text, and breaks it by changing its line ends
    expect(pdf.subarray(0, 8000).includes(0)).toBe(true);
    expect(readPdf(pdf)).toMatchObject({ title, author, language: "en" });
  });

  it.each([
    ["the Blueprint", BLUEPRINT.size, ADDRESS],
    ["Operation Life Hack", card("life-hack").size, LIFE_HACK],
  ])("the card of %s says how long and how heavy its file is", (_, size, address) => {
    const pdf = file(address);
    expect(size).toContain(`${readPdf(pdf).pages} pages · ${(pdf.length / 1e6).toFixed(1)} MB`);
  });
});

describe("the Blueprint", () => {
  const pdf = file(ADDRESS);
  const { bookmarks, links, madeFrom, tagged } = readPdf(pdf);
  const said = wordsOf(pdf);

  it("was made from his words and the paintings as they are now", () => {
    expect(madeFrom, "run node scripts/make-guides.mjs").toBe(markOf(everythingIn));
  });

  it("holds every word of it, in order, with nothing in between, and no heading alone at the foot of a page", () => {
    expect(lostIn(pdf)).toBeUndefined();
    expect(runTogether(pdf)).toEqual([]);
  });

  it("would notice a word that is lost", () => {
    const [first] = blocks.filter((b) => b.kind === "para");
    const whole = first.parts;
    first.parts = [`${plain(whole)} And one more.`];
    expect(lostIn(pdf)).toContain("doesn't go on");
    first.parts = whole;
  });

  it("splits no row of a table", () => {
    const flat = (s: string) => s.replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\s+/g, "").toLowerCase();
    const pages = said.map(flat);
    const tables = blocks.filter((b) => b.kind === "table");
    expect(tables.map((t) => t.rows!.length)).toEqual([10, 11, 10]);
    for (const t of tables) for (const row of t.rows!) {
      const words = flat(row.map((c) => plain(c).split(" / ").join("")).join(""));
      expect(pages.filter((p) => p.includes(words)), plain(row[0])).toHaveLength(1);
    }
  });

  it("says 2017 on its cover, and has none of the notes that were added later", () => {
    expect(said[0]).toContain(`First published ${FACTS.blueprintYear}`);
    const all = said.join(" ");
    for (const later of ["2015", "2026", "Editor", "regencivics.com", "earmark", "due diligence", "Crowd Pooling", "Bibliography", "Max-Neef", "Dual Token"]) expect(all, later).not.toContain(later);
  });

  it("can be found in: a bookmark for every chapter, in order, and the pages the contents name", () => {
    expect(tagged).toBe(true);
    const inside = bookmarks.slice(2);
    expect(bookmarks.slice(0, 2)).toEqual([{ title: "Our NeighbourGood", page: 1 }, { title: "What’s inside", page: 2 }]);
    expect(inside.map((b) => b.title.replace(/[‘’]/g, "'"))).toEqual(chapters.map((c) => c.name));
    const contents = said[1].replace(/[‘’]/g, "'");
    for (const [i, b] of inside.entries()) {
      expect(b.page, b.title).toBeGreaterThanOrEqual(i ? inside[i - 1].page : 3);
      expect(contents.replace(/\s+/g, "")).toContain(`${chapters[i].name.replace(/\s+/g, "")}${b.page}`);
    }
  });

  it("leads to places that are there: this site, his own posts, and none of the addresses that have died", () => {
    for (const to of ["/book", "/games", "/contact", "/blog/onc-new-coin", "/blog/food-rediscoveries", "/blog/lead-with-heart"]) expect(links).toContain(`https://multiplayer.earth${to}`);
    for (const to of links) expect(to).toMatch(/^https:\/\/(?!regencivics\.com|www\.vizenllc|www\.newshub|buildnaturally)/);
  });

  it("opens each of them where its words are, on a page that a paragraph runs on to as well", () => {
    expect(linksAstray(pdf)).toEqual([]);
  });
});

describe("Operation Life Hack", () => {
  const pdf = takeApart(file(LIFE_HACK));
  const said = pdf.pages.map((p: number) => Array.from(pdf.drawing(p).matchAll(/\(((?:[^\\()]|\\.)*)\) Tj/g), (m) => m[1]).join(" "));

  it("no longer sells the packages of an earlier year, and has the rest of the guide", () => {
    const all = said.join(" ");
    for (const old of ["$", "Package", "Investment", "refund", "Weekly in-person"]) expect(all, old).not.toContain(old);
    for (const kept of ["The Philosophy", "The Holistic Overview", "What You Get", "The Methodology", "Month 12", "Key Methods & Modalities", "What I Bring", "let's talk"]) expect(all).toContain(kept);
    expect(all).toContain("1-on-1 coaching sessions on a day and time of your choosing.");
  });

  it("carries nothing of what was taken out: it was written anew, with no older layer under it", () => {
    for (const address of [LIFE_HACK, HANDBOOK]) expect(file(address).toString("latin1").split("%%EOF"), address).toHaveLength(2);
  });
});

describe("the Hypha Handbook", () => {
  const pdf = takeApart(file(HANDBOOK));
  const said: string[][] = saidIn(pdf);

  it("speaks to its readers, not to its editors, and has no list that was never filled in", () => {
    const all = said.flat();
    for (const words of all) expect(words).not.toMatch(/COMMENT (?:ON|ANY)|ANY OTHER HIGH LEVERAGE|insert link|^B\d:$/);
    // the yellow behind those notes went with them
    for (const p of pdf.pages) expect(pdf.drawing(p)).not.toContain("1 1 0 rg");
    expect(all).toContainEqual(expect.stringMatching(/^We read somewhere that if all forms of compensation \(including gifts/));
  });

  it("has words in its tables that can be read: at least 4.5 to 1", () => {
    expect(said[35]).toContain("$15,833");
    expect(tooPale(pdf)).toEqual([]);
  });

  it("still has what it drew beside its words: the marker behind a heading, and the line over a footnote", () => {
    expect(pdf.drawing(pdf.pages[4])).toContain("-48 0 44.234558 25.6 re\nf");
    expect(pdf.drawing(pdf.pages[23])).toContain("96 792.5 m\n288 792.5 l\nS");
  });

  it("numbers its pages from the second to the last", () => {
    expect(said.slice(1).map((p) => p.at(-1))).toEqual(Array.from({ length: said.length - 1 }, (_, i) => String(i + 2)));
  });

  it("kept what stood beside what went: two short pages joined their neighbors", () => {
    expect(said[41]).toEqual(expect.arrayContaining(["Seeds of Wisdom and Tips from Members", "Known (yet to be solved) Challenges", "A global and decentralized team"]));
    expect(said.at(-1)!.slice(0, 2)).toEqual(["Example Circle 1: A “Regenerative Finance” Circle", "Walking through 2 example circles."]);
    expect(said[46]).toContainEqual(expect.stringMatching(/^B7: Full stack developer/));
  });

  it("has a word in each of its bookmarks, in the order of the pages", () => {
    const { bookmarks, pages } = readPdf(file(HANDBOOK));
    expect(bookmarks.length).toBeGreaterThan(15);
    for (const [i, b] of bookmarks.entries()) {
      expect(b.title.trim()).not.toBe("");
      expect(b.page).toBeGreaterThanOrEqual(i ? bookmarks[i - 1].page : 1);
    }
    expect(bookmarks.at(-1)!.page).toBeLessThanOrEqual(pages);
  });
});

describe("a guide that isn't ours", () => {
  it("is read on her own site: the card leads there, and saves nothing", () => {
    const { href, size, kind, title } = card("terrain-model");
    expect(href).toBe("https://www.therawkey.com/");
    expect(isFile(href)).toBe(false);
    expect(size).toBe("therawkey.com");
    expect(`${kind} ${size} ${title}`).not.toMatch(/PDF|pages|MB/);
  });
});
