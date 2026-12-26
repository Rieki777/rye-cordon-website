/*
 * The books on the shelf: what people may do with them, said in the same words
 * everywhere; a story whose facts agree from one book to the next; the pages
 * and paintings of The Long Table; and a book that is held back, which only
 * says that it waits.
 */

import { existsSync, readFileSync } from "fs";
import path from "path";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Route, Router } from "wouter";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { editions, getEdition, readingMinutes, TERMS } from "../client/src/data/books";
import { SOURCES } from "../client/src/data/facts";
import { DAYPARTS, daypartForHour } from "../client/src/hooks/useDaypart";
import { chapterOf, PAUSE, wordsIn } from "../client/src/lib/bookImage";
import { hoursOf, paintingFor } from "../client/src/lib/bookPages";
import Book from "../client/src/pages/Book";
import BookReader from "../client/src/pages/BookReader";
import * as llmsCopy from "../shared/llmsCopy";
import { metaFor } from "../shared/pageMeta";
import { sitemapXml } from "./feeds";
import { HELD, withHeldBook } from "./heldBook.fixture";
import { jsonLdFor } from "./jsonLd";
import { esc, plainPage } from "./plain";

// the pages have no JSX pragma, so under vitest their JSX needs React in scope, and before they are read
await vi.hoisted(async () => {
  (globalThis as { React?: unknown }).React = await import("react");
});
// the letter's form talks to the server, and is no part of what this file looks at
vi.mock("../client/src/components/LetterForm", () => ({ default: () => null }));

const ROOT = path.resolve(import.meta.dirname, "..");
const lookups = { bookEdition: getEdition };
const published = editions.filter((e) => e.status === "published");
const table = getEdition("long-table")!;

/** a page of the site as plain HTML, and what it says of itself to a search engine */
const plain = (address: string) => plainPage(address, metaFor(address, lookups));
const bookNode = (slug: string) =>
  (JSON.parse(jsonLdFor(`/book/${slug}`, metaFor(`/book/${slug}`, lookups)) ?? '{"@graph":[]}')["@graph"] as Array<Record<string, unknown>>).find((n) => n["@type"] === "Book");
/** the words of some HTML, with one space between them */
const said = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");
/** one page of the reader, as it is first drawn */
const reader = (slug: string, page = 1) => {
  vi.stubGlobal("window", { location: { search: page > 1 ? `?p=${page}` : "", pathname: `/book/${slug}`, href: "" } });
  try {
    return renderToStaticMarkup(h(Router, { ssrPath: `/book/${slug}` } as never, h(Route, { path: "/book/:slug" } as never, h(BookReader))));
  } finally {
    vi.unstubAllGlobals();
  }
};
/** the shelf (/book) as it is first drawn, and the card one volume has on it */
const shelf = () => renderToStaticMarkup(h(Router, { ssrPath: "/book" } as never, h(Book)));
const cardOf = (slug: string) => shelf().match(new RegExp(`<section id="${slug}"[\\s\\S]*?</section>`))?.[0] ?? "";
const allOf = (slug: string) => getEdition(slug)!.spreads.flatMap((s) => s.paragraphs).join("\n");

describe("what people may do with the books", () => {
  it("is Rye's own plain words: free to read and to share, not to sell or change", () => {
    expect(TERMS).toBe("Free to read and to share. Please don't sell it or change it.");
  });

  it("is said on the shelf and on every book's page, in the page's own words and to a search engine, and nowhere is it only free to read", () => {
    expect(said(shelf())).toContain(TERMS);
    expect(plain("/book")).toContain(esc(TERMS));
    for (const e of published) {
      expect(plain(`/book/${e.slug}`), e.slug).toContain(esc(TERMS));
      expect(bookNode(e.slug), e.slug).toMatchObject({ isAccessibleForFree: true, copyrightNotice: TERMS });
    }
    for (const at of ["/book", ...published.map((e) => `/book/${e.slug}`)]) {
      const everywhere = `${plain(at)} ${metaFor(at, lookups).description}`;
      expect(everywhere, at).not.toMatch(/Free to read(?! and to share)/);
    }
  });

  it("stands in the reader at the foot of the title page and after the last one, and on every page that is printed", () => {
    const line = (html: string, name: string) => said(html.match(new RegExp(`<p class="${name}">[\\s\\S]*?</p>`))?.[0] ?? "").trim();
    for (const e of published) {
      expect(line(reader(e.slug), "bk-terms"), e.slug).toBe(TERMS);
      expect(line(reader(e.slug, e.spreads.length), "bk-terms"), e.slug).toBe(TERMS);
      expect(line(reader(e.slug, 2), "bk-terms"), e.slug).toBe("");
      expect(line(reader(e.slug, 2), "bk-on-paper"), e.slug).toBe(`From ${e.title}, by Rieki Cordon. ${TERMS} multiplayer.earth/book/${e.slug}`);
    }
  });

  it("is what NOTICE and the files for language models say too, and none of them names a license for the books", () => {
    const share = /two books, A Day in the Life of a ReGen NeighborGood and The Long Table at Ember Glen, may be read and shared freely, as long as nobody sells or changes them/;
    expect(readFileSync(path.join(ROOT, "NOTICE"), "utf8").replace(/\s+/g, " ")).toMatch(share);
    expect(llmsCopy.LICENSE).toMatch(share);
    for (const e of published) expect(JSON.stringify(bookNode(e.slug)), e.slug).not.toMatch(/creative ?commons|CC BY/i);
  });
});

describe("one story in two books", () => {
  const NUMBERS: Record<string, number> = { ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15 };

  it("counts the families of Ember Glen the same way everywhere: those who live there and the sites still open make a full village", () => {
    const [, live, full] = allOf("neighborgood").match(/a community of (\d+) human families \(capping at (\d+)\)/)!.map(Number);
    const [, sites] = allOf("neighborgood").match(/with only (\w+) more sites to go/)!;
    expect(live + NUMBERS[sites]).toBe(full);
    const [, cap, sat] = allOf("long-table").match(/capped Ember Glen at (\d+) households, and we sat at (\d+)/)!.map(Number);
    expect([sat, cap]).toEqual([live, full]);
    expect(allOf("long-table")).toContain(`the ${sites} open sites`);
    expect(table.description).toContain(`the land has room for ${sites}`);
    // and the site repeats the book's numbers
    expect(SOURCES.some((s) => s.detail.includes(`The village in my free book has ${live} families, and stops growing at ${full}.`))).toBe(true);
    expect(said(shelf())).toContain(`${live} families live here`);
  });

  it("tells of Bear one way: a cub saved from a forest fire with his mother, and a friend from the boy's first day", () => {
    const day = allOf("neighborgood");
    expect(day).toContain("baby animals rescued from a forest fire: a baby bear");
    expect(day).toContain("we had saved his mother and her cubs from a forest fire a few months before my wife had our son");
    expect(allOf("neighborgood-illustrated")).toContain("rescued from a forest fire: a bear cub");
    expect(allOf("long-table")).toMatch(/pulled from a fire two ridges over, a bear cub/);
    // his family shares the land, so he is no orphan, and he wasn't born there
    for (const e of published) expect(allOf(e.slug), e.slug).not.toMatch(/\borphans?\b|gave birth to cubs/);
  });

  it("offers no audiobook, for as long as there is none", () => {
    for (const e of editions) expect(allOf(e.slug), e.slug).not.toMatch(/audiobook/i);
  });

  it("knows how many words each book has, so the reading time is true", () => {
    for (const e of editions) expect(e.wordCount, e.slug).toBe(e.spreads.reduce((n, s) => n + wordsIn(s.paragraphs), 0));
    expect(wordsIn(["> Two words.", PAUSE, "Three more words."])).toBe(5);
  });
});

describe("The Long Table, on the shelf", () => {
  it("is Volume II. Like every volume after the first it has a card, with a way in and its reading time", () => {
    expect([table.volume, table.status]).toEqual(["Volume II", "published"]);
    for (const e of published.filter((x) => x.volume !== "Volume I")) {
      const card = cardOf(e.slug);
      expect(card, e.slug).toContain(`href="/book/${e.slug}"`);
      expect(said(card), e.slug).toContain(`Read ${e.volume} · ${readingMinutes(e)} min`);
      expect(said(card), e.slug).toContain(e.description);
    }
  });

  it("has a title, a description and a picture of its own, and stands in the sitemap", () => {
    const meta = metaFor("/book/long-table", lookups);
    expect(meta.title).toBe("The Long Table at Ember Glen, the governance story | multiplayer.earth");
    expect(meta.description).toBe(table.description);
    expect(existsSync(path.join(ROOT, "client/public", new URL(meta.image!).pathname))).toBe(true);
    expect(sitemapXml()).toContain("<loc>https://multiplayer.earth/book/long-table</loc>");
    expect(bookNode("long-table")).toMatchObject({ name: table.title, alternativeHeadline: "The governance story", wordCount: table.wordCount });
    // two editions of one book are told apart as editions
    expect(bookNode("neighborgood")).toMatchObject({ bookEdition: "The complete edition" });
  });

  it("opens each part with the painting made for it, the cover first and then the day in order", () => {
    const paintings = table.spreads.map((s) => paintingFor(s)?.src.match(/([^/]+)\.webp$/)?.[1] ?? null);
    expect(paintings).toEqual([
      "cover-long-table",
      null, // the premise stands alone
      "ch1-dawn-waking",
      "ch2-garden-trellis",
      "ch3-game-board",
      "ch4-earthship-build",
      "ch5-sweat-lodge",
      "ch6-assembly-decision",
      "ch7-fire-wolf-howl",
      "ch8-walking-home",
    ]);
    // and the walk home is told under its own painting
    expect(table.spreads.at(-1)!.paragraphs[0]).toMatch(/^We walked home under a sky with no light to spoil it/);
  });

  it("walks from dawn to night, and says the part of the day where the story names no hour", () => {
    const parts = hoursOf(table).map(daypartForHour);
    expect([...parts].sort((a, b) => DAYPARTS.indexOf(a) - DAYPARTS.indexOf(b))).toEqual(parts);
    expect(new Set(parts)).toEqual(new Set(DAYPARTS));
    expect(said(reader("long-table", 3))).toContain("dawn · 2 min · 3 of 10");
    expect(said(reader("long-table", 8))).toContain("dusk · 12 min · 8 of 10");
    // a page that is no scene has no time of day, and a chapter with a clock keeps it
    expect(said(reader("long-table", 2))).toContain(" 2 of 10");
    expect(said(reader("long-table", 2))).not.toContain("dawn · 2 of 10");
    expect(said(reader("neighborgood", 3))).toContain("6:00 am · ");
  });

  it("sets a pause as a small sprig and the saying at its front apart, never as the marks they are written with", () => {
    const pages = table.spreads.map((_, i) => reader("long-table", i + 1));
    expect(pages[0]).toContain("<blockquote><p><span>Democracy works best when no one at the table is hungry.");
    const pauses = table.spreads.map((s) => s.paragraphs.filter((p) => p === PAUSE).length);
    expect(pauses.reduce((a, b) => a + b)).toBe(4);
    pages.forEach((html, i) => {
      expect(html.match(/<hr class="fj-sprig"\/>/g)?.length ?? 0, table.spreads[i].title).toBe(pauses[i]);
      expect(said(html), table.spreads[i].title).not.toMatch(/---|&gt; /);
    });
    const words = plain("/book/long-table");
    expect(words.match(/<hr \/>/g)).toHaveLength(4);
    expect(words).toContain("<blockquote><p>Democracy works best");
    expect(words).not.toMatch(/<p>(?:---|&gt; )/);
  });

  it("is the next book after the first one's last page, and the first is the next after it", () => {
    const lastOf = (slug: string) => reader(slug, getEdition(slug)!.spreads.length);
    expect(lastOf("neighborgood")).toContain('href="/book/long-table"');
    expect(lastOf("long-table")).toContain('href="/book/neighborgood"');
  });

  it("has a whole title on its page and a short one on the button that leads there", () => {
    expect(reader("long-table", 5)).toMatch(/<h1[^>]*>The Game Board: everything the village holds, visible to everyone<\/h1>/);
    expect(reader("long-table", 4)).toMatch(/<small>Next:<\/small> <b>The Game Board<\/b>/);
  });

  it("is told nowhere as a story that waits or that was sent to a contest", () => {
    const everywhere = [plain("/book"), plain("/book/long-table"), JSON.stringify(table), JSON.stringify(bookNode("long-table"))].join("\n");
    expect(everywhere).not.toMatch(/protopian|\bprize\b|contest|held back|isn't on the shelf/i);
  });
});

describe("the shelf and the reader on the narrowest screen, in very large letters, and on paper", () => {
  const css = readFileSync(path.join(ROOT, "client/src/styles/shelf.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  /** all that the stylesheet says of a selector */
  const rule = (selector: string) =>
    [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter((m) => m[1].trim() === selector)
      .map((m) => m[2])
      .join(" ");

  it("keep words together only while they fit, so none run off the paper", () => {
    for (const e of published) expect(reader(e.slug), e.slug).not.toContain("whitespace-nowrap");
    expect(rule(".bk-way small")).toMatch(/display: inline-block/);
    expect(rule(".bk-way small")).not.toMatch(/nowrap/);
    // Next goes under Back when its longest word has no room beside it, and in the contents the hour goes over the name
    expect(rule(".bk-turn")).toMatch(/flex-wrap: wrap/);
    expect(rule(".bk-next")).toMatch(/min-width: min-content/);
    expect(rule(".bk-row-name")).toMatch(/grid-area: 2 \/ 1 \/ auto \/ -1/);
    // two rows of buttons at the foot of the screen would hide the picture book's words, so there they end the page instead
    expect(css).toMatch(/@media \(min-height: 500px\) and \(min-width: 17em\) \{\s*\.is-picture \.bk-turn[^{]*\{ position: sticky/);
  });

  it("print the sprig between two scenes, which paper would leave out", () => {
    expect(readFileSync(path.join(ROOT, "client/src/styles/journal.css"), "utf8")).toMatch(/\.fj-sprig \{[^}]*[^-]print-color-adjust: exact/);
  });
});

describe("every painting in the books", () => {
  it("is there, and is described for people who hear it", () => {
    for (const e of published) {
      for (const s of e.spreads) {
        const painting = paintingFor(s);
        if (!painting) continue;
        expect(existsSync(path.join(ROOT, "client/public", painting.src)), painting.src).toBe(true);
        // a page without a description of its own would only repeat its title
        expect(painting.alt, s.id).not.toBe(chapterOf(s.title).name);
        expect(painting.alt.length, s.id).toBeGreaterThan(40);
      }
    }
  });
});

describe("a book that is held back", () => {
  it("has a quieter card with its reason, and no way into it", () => {
    expect(cardOf(HELD.slug)).toBe("");
    const card = withHeldBook(() => cardOf(HELD.slug));
    expect(card).toContain("bk-held");
    expect(said(card)).toContain("Volume IX · Held back for now");
    expect(said(card)).toContain(HELD.withheldNote);
    expect(card).not.toContain(`href="/book/${HELD.slug}`);
  });

  it("has a page that says why it waits, and shows none of its words", () => {
    const html = withHeldBook(() => reader(HELD.slug));
    expect(said(html)).toContain("Held back for now");
    expect(said(html)).toContain(HELD.withheldNote);
    expect(said(html)).not.toContain(HELD.spreads[0].paragraphs[0]);
    withHeldBook(() => {
      const words = plain(`/book/${HELD.slug}`);
      expect(words).toContain(esc(HELD.withheldNote!));
      expect(words).not.toContain(esc(HELD.spreads[0].paragraphs[0]));
      expect(words).not.toContain(esc(TERMS));
    });
  });

  it("is in no sitemap, and is no book yet to a search engine", () => {
    withHeldBook(() => {
      expect(sitemapXml()).not.toContain(HELD.slug);
      expect(bookNode(HELD.slug)).toBeUndefined();
    });
  });

  describe("on the built site", () => {
    let close = () => {};
    let base = "";
    beforeAll(async () => {
      const [{ default: express }, { serveStatic }, os, fs] = await Promise.all([import("express"), import("./_core/vite"), import("os"), import("fs")]);
      const dist = fs.mkdtempSync(path.join(os.tmpdir(), "heldbook-"));
      fs.copyFileSync(path.join(ROOT, "client/index.html"), path.join(dist, "index.html"));
      const app = express();
      serveStatic(app, { distDir: dist });
      const server = app.listen(0);
      await new Promise((r) => server.once("listening", r));
      base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
      close = () => {
        server.close();
        fs.rmSync(dist, { recursive: true, force: true });
      };
    });
    afterAll(() => close());

    it("answers, with nothing for a search result, while a published one has its one address and may be listed", async () => {
      editions.push(HELD);
      try {
        const held = await fetch(`${base}/book/${HELD.slug}`);
        expect(held.status).toBe(200);
        const html = await held.text();
        expect(html).toContain('<meta name="robots" content="noindex" />');
        expect(html).not.toContain('rel="canonical"');
        const open = await (await fetch(`${base}/book/long-table`)).text();
        expect(open).toContain('<link rel="canonical" href="https://multiplayer.earth/book/long-table" />');
        expect(open).not.toContain('content="noindex"');
      } finally {
        editions.splice(editions.indexOf(HELD), 1);
      }
    });
  });
});
