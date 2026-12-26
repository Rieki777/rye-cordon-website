/*
 * llms.txt and llms-full.txt, the two files a language model reads. What they
 * must hold: every public page, every writing and every published edition of
 * the book, by its full address. What they must never hold: a private
 * address, the text of a writing or of the book, a price, words about health,
 * or an address that nobody put in the site's data.
 */

import { readFileSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { blogPosts } from "../client/src/data/blogPosts";
import { editions } from "../client/src/data/books";
import * as facts from "../client/src/data/facts";
import * as roles from "../client/src/data/roles";
import * as story from "../client/src/data/story";
import * as gamesData from "../client/src/components/games/gamesData";
import * as questData from "../client/src/components/quest/questData";
import * as speaker from "../client/src/components/speaking/speakerData";
import * as copy from "../shared/llmsCopy";
import { SITE, metaFor, publicPages } from "../shared/pageMeta";
import { DOOR, SPACE } from "../shared/wedding/copy";
import { HELD } from "./heldBook.fixture";
import { CARRIED_PAGES, carriedWords, llmsFullText, llmsText, markdownOf } from "./llms";
import { plainPage } from "./plain";

const { FACTS, SOURCES } = facts;
const { games } = gamesData;
const { characters } = questData;

const ROOT = path.resolve(import.meta.dirname, "..");
const source = (file: string) => readFileSync(path.join(ROOT, file), "utf8");
const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();

// no book is held back today, so the rules for one are held to an example: it stands on the shelf for all of this file
editions.push(HELD);

const llms = llmsText();
const full = llmsFullText();
const BOTH: Array<[string, string]> = [
  ["llms.txt", llms],
  ["llms-full.txt", full],
];

/** the marks neither file may hold, called by their numbers so that this file holds none either */
const EM_DASH = String.fromCharCode(0x2014);
const EN_DASH = String.fromCharCode(0x2013);
const EXCLAMATION = String.fromCharCode(33);

const published = editions.filter((e) => e.status === "published");
const withheld = editions.filter((e) => (e.status === "published") === false);

/** the part of llms.txt under one of its second-level headings, line by line */
const listUnder = (title: string) =>
  (llms.split(/^## /m).find((s) => s.startsWith(`${title}\n`)) ?? "")
    .split("\n")
    .slice(1)
    .map((l) => l.trim())
    .filter(Boolean);

/** one line of a list: "- [name](full address)", then ": a note" or nothing */
const ITEM = /^- \[(?:[^\]\\]|\\.)+\]\(https?:\/\/[^)\s]+\)(?:: \S.*)?$/;

/** the sections of llms-full.txt that follow llms.txt: each opens with a first-level heading */
const sections = full.slice(llms.trimEnd().length).split(/\n\n(?=# )/);
/** the section of one public page: its heading, a blank line, its address, a blank line, then what the file holds of it */
const sectionOf = (p: string) => (sections.find((s) => s.split("\n")[2] === `Source: ${metaFor(p).canonical}`) ?? "").trim();

/* ---------- the addresses a text holds ---------- */

/** every full address in a text, without the full stop or comma that may follow it */
const addressesIn = (text: string) => [...new Set((text.match(/(?:https?:\/\/|mailto:)[^\s)\]"'`<>]+/g) ?? []).map((u) => u.replace(/[.,;:]+$/, "")))];

/** every data module server/llms.ts draws from, as one text */
const DATA = JSON.stringify([blogPosts, editions, { ...facts }, { ...roles }, { ...story }, { ...gamesData }, { ...questData }, { ...speaker }, SPACE, DOOR]);
const DATA_ADDRESSES = new Set(DATA.match(/https?:\/\/[^"\\\s]+/g) ?? []);
/** the only addresses the two files may add to the data's own */
const ADDED = ["https://regencivics.earth", "https://regencivics.earth/llms.txt", "https://regencivics.earth/village-os"];
const fromTheData = (u: string) => u === SITE || u.startsWith(`${SITE}/`) || DATA_ADDRESSES.has(u) || ADDED.includes(u);

/** the private addresses: a wedding or a design and all under it, the voice inbox, the gift pages, a private settlement and the page that begins one */
const PRIVATE = ["/w", "/inbox", "/letters", "/gift", "/gift1", "/space/s", "/space/settlement"];
/** the private addresses a text names: after the site's name or at the start of a word, and ending there, so /w never matches /work-with-me */
const privateIn = (text: string) =>
  PRIVATE.filter((p) => new RegExp(`(?:^|multiplayer\\.earth|[\\s("'\`\\[<>*=\u201C\u2018])${p}(?=[/?#)\\]\\s"'\`*<>.,;:\u201D\u2019]|$)`, "m").test(text));

/* ---------- what the two files never carry: the rules of server/llms.ts, written a second time ---------- */

const MONEY = [
  /[$€£¥₡₿]\s?\d/,
  /\b(?:USD|EUR|GBP|CRC)\s?\d/,
  /\d[\d,.]*\+?\s?(?:k|m|bn|thousand|million|billion)?\s?(?:USD|EUR|GBP|CRC|dollars?|euros?|colones)\b/i,
  /\b(?:hundred|thousand|million|billion)\s+(?:dollars?|euros?)\b/i,
];
const TERMS = /\b(?:refund\w*|prorated|money[- ]back|term sheet|valuations?|(?:pre|post)-money|convertible note)\b|\d[\d.,]*\s?% (?:equity|stake)\b/i;
const TOKENS = /\b\d[\d,.]*\+?\s?(?:k|m|bn|thousand|million|billion)?\s+(?:\S{2,12}\s+)?tokens?\b/i;
const SEEDS_AFTER_A_NUMBER = /\b(\d[\d,.]*)\s+(?:Seeds|SEEDS)\b(?:\s+(\w+))?/g;
const tokenAmount = (s: string) =>
  TOKENS.test(s) ||
  Array.from(s.matchAll(SEEDS_AFTER_A_NUMBER)).some(([, amount, next = ""]) => /^(?:19|20)\d\d$/.test(amount) === false && /^(?:citizens?|members?|films?)$/.test(next) === false);
const FOUNDER = /\b(?:co-?)?found(?:er|ed)\b[^.\n]{0,40}\bAmora\b|\bAmora\b[^.\n]{0,40}\b(?:co-?)?found(?:er|ed)\b/i;
const HEALTH =
  /\b(?:health|healthcare|medical|medicines?|medications?|doctors?|trauma\w*|fasting|diet\w*|detox\w*|sickness|diseases?|illness(?:es)?|diagnos\w*|cure[sd]?|therap\w+|nutrition\w*|symptoms?|hormon\w+|allerg\w+|immun\w+|cancer\w*|wellness|well[- ]?being|terrain model|natural hygiene|blood work|holistic coaching|body,? (?:and )?mind|mind,? (?:and )?body|(?:your|my|our|their) (?:own )?bod(?:y|ies))\b/i;
const LIVE = /\bread live\b|\blive count\b|\bcount(?:ed)?\b[^.]*\blive\b|\b\d[\d,]*\+?\s+land projects?\b/i;

/** true of words that stay out wherever they stand, a name included. Words are weighed on one line, with plain spaces between them. */
const nowhere = (words: string) => {
  const s = oneLine(words);
  return MONEY.some((re) => re.test(s)) || TERMS.test(s) || tokenAmount(s) || FOUNDER.test(s);
};
const ofHealth = (words: string) => HEALTH.test(oneLine(words));
/** true of words that stay out of a note and out of a line of a page */
const barred = (words: string) => nowhere(words) || ofHealth(words) || LIVE.test(oneLine(words));

/** the talks and the sources that go out whole, and the data's own lines that stay out whatever words they use */
const talksOut = speaker.TALKS.filter((t) => barred(`${t.title} ${t.subtitle} ${t.description}`));
const sourcesOut = SOURCES.filter((s) => barred(`${s.claim} ${s.detail}`));
const heldBack = [
  ...speaker.LONG_BIO.split("\n"),
  ...characters.map((c) => c.promise ?? ""),
  ...characters.filter((c) => [c.calling, c.blurb, ...c.tags, ...c.prompts].some(ofHealth)).flatMap((c) => [c.blurb, ...c.prompts]),
  ...talksOut.flatMap((t) => [t.subtitle, t.description]),
  ...sourcesOut.map((s) => s.detail),
  ...blogPosts.filter((b) => b.category === "health").map((b) => b.excerpt),
  ...withheld.flatMap((e) => [published.some((p) => p.title === e.title) ? "" : e.title, e.description, ...(e.withheldNote ?? "").split(/(?<=[.?])\s+/)]),
]
  .map(oneLine)
  .filter((s) => s.length >= 8);

/** true of a note or a line that the files leave out, or that they write without its exclamation mark */
const excused = (s: string) => barred(s) || heldBack.some((held) => oneLine(s).includes(held)) || s.includes(EXCLAMATION);

/**
 * The data's own lines that must stay out of both files, picked by where they
 * sit in the data and by no list of words: a check against them can fail where
 * the lists of words above have a gap.
 */
const MUST_STAY_OUT = (
  [
    ...speaker.LONG_BIO.split("\n").map((s) => ["the long bio", s]),
    ...characters.flatMap((c) => [
      [`${c.id}: its price`, c.offer?.price],
      [`${c.id}: its refund`, c.promise],
    ]),
    ...characters.filter((c) => c.id === "seeker").flatMap((c) => [c.blurb, ...c.prompts].map((s) => ["the Guide's own words", s])),
    ...speaker.TALKS.filter((t) => /\bhealth\b/i.test(t.title)).flatMap((t) => [t.title, t.subtitle, t.description].map((s) => ["the talk on health", s])),
    ...blogPosts.filter((b) => b.category === "health").map((b) => [`${b.slug}: its excerpt`, b.excerpt]),
    ...withheld.flatMap((e) => [e.description, ...(e.withheldNote ?? "").split(/(?<=[.?])\s+/)].map((s) => [`${e.slug}: withheld`, s])),
    // the story's closing line, for as long as it names health in so many letters
    ...(story.STORY_END.line.toLowerCase().includes("health") ? [["the story's closing line", story.STORY_END.line]] : []),
  ] as Array<[string, string | undefined]>
).flatMap(([what, s]): Array<[string, string]> => (s && oneLine(s).length >= 8 ? [[what, oneLine(s)]] : []));

/** a name the way the lists give it: as it is, or its address in its place when it holds words that stay out everywhere */
const listed = (name: string, url: string) => `- [${nowhere(name) ? url.replace(/^https?:\/\//, "").replace(/\/$/, "") : oneLine(name)}](${url})`;

/** a line without the title it opens with and without its addresses: what is left is what the files say in words */
const wordsBesideTitles = (line: string) =>
  line
    .replace(/^- \[(?:[^\]\\]|\\.)+\]/, "- ")
    .replace(/\]\([^)\s]+\)/g, "]")
    .replace(/(?:https?:\/\/|mailto:)\S+/g, "");

/* ---------- the words of a page that the files should hold ---------- */

const unescaped = (s: string) => s.replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const wordsOf = (html: string) => oneLine(unescaped(html.replace(/<[^>]+>/g, "")));

/**
 * The long runs of plain words in a page's HTML that the files should hold:
 * none from a paragraph or a list item that is left out, and none under a
 * heading that is left out or that opens a talk or a source that goes out whole.
 */
function runsToCarry(html: string): string[] {
  const goesWhole = new Set([...talksOut.map((t) => t.title), ...sourcesOut.map((s) => s.claim)].map(oneLine));
  const runs: string[] = [];
  let leaving = 0;
  const blocks = html.replace(/<nav\b[\s\S]*$/, "").matchAll(/<(h[123]|p|li)\b[^>]*>([\s\S]*?)(?=<\/?(?:h[1-6]|p|li|ul|ol|blockquote|table|tr|article|hr)\b|$)/g);
  for (const [, tag, inner] of blocks) {
    const words = wordsOf(inner);
    // a line is weighed with the addresses of its links, as server/llms.ts writes it
    const line = `${words} ${[...inner.matchAll(/href="([^"]*)"/g)].map((m) => unescaped(m[1])).join(" ")}`;
    if (tag.startsWith("h")) {
      const depth = Number(tag.slice(1));
      if (leaving === 0 || depth <= leaving) leaving = excused(line) || goesWhole.has(words) ? depth : 0;
      continue;
    }
    if (leaving > 0 || excused(line)) continue;
    for (const run of inner.split(/<[^>]+>/).map((s) => oneLine(unescaped(s)))) if (run.length >= 60) runs.push(run);
  }
  return runs;
}

/** the sentences of a text that are plain words from end to end, at least 80 characters long */
const plainSentences = (text: string) =>
  text
    .split(/\n+/)
    .flatMap((line) => line.split(/(?<=[.?])\s+/))
    .map((s) => s.trim())
    .filter((s) => s.length >= 80 && /^[A-Z][A-Za-z0-9 ,;:'’()-]+[.?]$/.test(s));
const middleOf = (list: string[]) => list[Math.floor(list.length / 2)];

describe("llms.txt", () => {
  it("opens the way llmstxt.org asks: one title, a summary, then lists of links under second-level headings", () => {
    expect(llms.startsWith("# multiplayer.earth\n\n> ")).toBe(true);
    expect(llms.match(/^# /gm)).toHaveLength(1);
    expect(llms).not.toMatch(/^#{3,} /m);
    const [intro, ...parts] = llms.split(/^## /m);
    expect(intro).toContain(`\n\n${speaker.SHORT_BIO}\n\n`);
    expect(parts.map((s) => s.split("\n")[0])).toEqual([
      "Pages",
      "The games",
      "Writings",
      "The free books",
      "Work with Rye",
      "Sources for the numbers",
      "Feeds and files for machines",
      "Optional",
    ]);
    // under a heading there is nothing but a list of links
    const odd = parts.flatMap((s) => s.split("\n").slice(1).map((l) => l.trim()).filter(Boolean)).filter((l) => ITEM.test(l) === false);
    expect(odd).toEqual([]);
  });

  it("says whose Village OS it is the first time it names it", () => {
    expect(llms.indexOf("Village OS")).toBeGreaterThan(0);
    expect(llms.indexOf("Village OS")).toBe(llms.indexOf("Village OS by ReGen Civics"));
  });

  it("quotes a line of the data only while the data still says it", () => {
    /** a sentence of shared/llmsCopy.ts up to the word in braces that the data fills in */
    const opens = (sentence: string) => sentence.split("{")[0];
    const said = (sentence: string, line: string | undefined) => {
      if (line && excused(line) === false) expect(llms, sentence).toContain(`${opens(sentence)}${line}"`);
      else expect(llms, sentence).not.toContain(opens(sentence));
    };
    // the home page's first line, which the site is named after
    const opening = markdownOf(plainPage("/", metaFor("/"))).split("\n")[0].replace(/^# /, "");
    said(copy.NAME_FROM, /multiplayer/i.test(opening) && /earth/i.test(opening) ? opening : undefined);
    // Village OS and Space of Love, each in the data's own line
    said(copy.VILLAGE_OS_LINE, oneLine(games.find((g) => g.id === "village-os")?.tagline ?? ""));
    said(copy.SPACE_OF_LOVE_SAYS, oneLine(SPACE.lead));
    // the ship is called a land yacht only while the games data calls it one
    said(copy.SHIP, oneLine(games.find((g) => g.id === "ship")?.blurb ?? "").match(/\b(?:solar )?land yacht\b/i)?.[0]);
    // the two addresses of Amora are told apart only while the games data links both
    const at = (host: string) => games.find((g) => g.id === "amora")?.links.find((l) => l.href.replace(/\/$/, "") === `https://${host}`)?.href;
    const [own, game] = [at("amora.cr"), at("amora.regencivics.earth")];
    if (own && game) expect(llms).toContain(copy.AMORA_ADDRESSES.replace("{own}", `[amora.cr](${own})`).replace("{game}", `[amora.regencivics.earth](${game})`));
    else expect(llms).not.toContain(opens(copy.AMORA_ADDRESSES));
  });

  it("says of Amora what the story says: a village in Costa Rica where Rye holds roles and builds the game", () => {
    // this one fails on purpose when the story changes: the sentence is ours, and it is about a real place and a real person
    const told = JSON.stringify(story.CHAPTERS);
    expect(told).toMatch(/Amora\b[^.]*\bvillage\b/);
    expect(told).toMatch(/Costa Rica/);
    expect(told).toMatch(/\bI hold\b[^.]*\broles?\b/);
    expect(told).toMatch(/\bI build\b[^.]*\bAmora Game\b/);
    expect(llms).toContain(copy.AMORA);
  });

  it("says nothing of its own about what the games are: the first thing it is not ends with the line the site is named after", () => {
    const opening = markdownOf(plainPage("/", metaFor("/"))).split("\n")[0].replace(/^# /, "");
    const first = llms.split("\n").find((l) => l.startsWith(`- ${copy.NOT_A_GAME}`));
    expect([`- ${copy.NOT_A_GAME}`, `- ${copy.NOT_A_GAME} ${copy.NAME_FROM.replace("{line}", opening)}`]).toContain(first);
  });

  it("lists each page by its own title and description, each game by its first link, each writing newest first", () => {
    const line = (under: string, head: string) => listUnder(under).find((l) => l === head || l.startsWith(`${head}: `));
    for (const p of publicPages()) {
      const meta = metaFor(p);
      const head = listed(meta.title, meta.canonical);
      expect([head, `${head}: ${oneLine(meta.description)}`], p).toContain(line("Pages", head));
    }
    for (const g of games) {
      const first = g.links[0]?.href ?? `/games#${g.id}`;
      const head = listed(g.name, first.startsWith("/") ? `${SITE}${first}` : first);
      expect([head, `${head}: ${oneLine(g.tagline)}`], g.id).toContain(line("The games", head));
    }
    expect(listUnder("The games").at(-1)).toContain(`(${SITE}/games)`);
    const dates = listUnder("Writings").map((l) => /\): (\d{4}-\d{2}-\d{2})\./.exec(l)?.[1] ?? "no date");
    expect(dates).toHaveLength(blogPosts.length);
    expect([...dates].sort().reverse()).toEqual(dates);
  });

  it("gives a writing that the site files under health its title and its date, and nothing more", () => {
    for (const b of blogPosts.filter((x) => x.category === "health")) {
      expect(listUnder("Writings"), b.slug).toContain(`${listed(b.title, `${SITE}/blog/${b.slug}`)}: ${b.date.slice(0, 10)}.`);
    }
  });

  it("names both authors of a writing that Rye wrote with somebody", () => {
    const shared = blogPosts.filter((b) => b.with);
    expect(shared.length).toBeGreaterThan(0);
    for (const b of shared) expect(llms.split("\n").find((l) => l.includes(`/blog/${b.slug})`)), b.slug).toContain(`${b.date.slice(0, 10)}. By Rye (Rieki) Cordon and ${b.with}.`);
  });

  it("lets a title stand as a name: health in it stays, a price gives its place to the address, and the date always stands", () => {
    const figure = Object.values(FACTS).find((v) => /[+%]/.test(v) && speaker.SHORT_BIO.includes(v) === false);
    const probe = (slug: string, title: string, excerpt: string, date: string) => ({ ...blogPosts[0], slug, title, excerpt, date, category: "philosophy" as const });
    const probes = [
      probe("a-probe-on-fasting", "What Fasting Taught Me About My Health", "A probe.", "2031-01-05"),
      probe("a-probe-on-prices", "Why I charge US$5", "A second probe.", "2031-01-06"),
      probe("a-probe-on-figures", "A third probe", `It repeats ${figure ?? "no figure"}.`, "2031-01-07"),
      probe("a-probe-on-coaching", "A fourth probe", "It tells you what to eat on a fasting day.", "2031-01-08"),
    ];
    blogPosts.push(...probes);
    try {
      const lines = llmsText().split("\n");
      expect(lines).toContain(`- [What Fasting Taught Me About My Health](${SITE}/blog/a-probe-on-fasting): 2031-01-05. A probe.`);
      expect(lines).toContain(`- [multiplayer.earth/blog/a-probe-on-prices](${SITE}/blog/a-probe-on-prices): 2031-01-06. A second probe.`);
      if (figure) expect(lines).toContain(`- [A third probe](${SITE}/blog/a-probe-on-figures): 2031-01-07.`);
      expect(lines).toContain(`- [A fourth probe](${SITE}/blog/a-probe-on-coaching): 2031-01-08.`);
    } finally {
      blogPosts.splice(blogPosts.length - probes.length, probes.length);
    }
    expect(llmsText()).toBe(llms);
  });

  it("names each way to work with Rye by its name and calling alone", () => {
    const lines = listUnder("Work with Rye");
    expect(lines).toHaveLength(characters.length);
    characters.forEach((c, i) => {
      const name = listed(c.name, `${SITE}/contact?path=${c.id}`);
      expect([name, `${name}: ${oneLine(c.calling)}`], c.id).toContain(lines[i]);
    });
  });

  it("restates none of the site's numbers, apart from the ones in the short bio", () => {
    const figures = [...Object.values(FACTS).filter((v) => /[+%]/.test(v)), ...SOURCES.map((s) => s.claim)].map(oneLine).filter((v) => oneLine(speaker.SHORT_BIO).includes(v) === false);
    expect(figures.length).toBeGreaterThan(0);
    expect(figures.filter((words) => llms.includes(words))).toEqual([]);
  });

  it("says about the licenses what NOTICE says", () => {
    const notice = source("NOTICE").replace(/\s+/g, " ");
    for (const name of ["AGPL-3.0-or-later", "CC BY-SA 4.0"]) {
      expect(notice, name).toContain(name);
      expect(llms, name).toContain(name);
    }
    expect(notice).toMatch(/all rights reserved: Rye Cordon's own writings, photographs, portrait, voice recordings and paintings/);
    expect(llms).toContain("All rights are reserved in Rye Cordon's own writings, photographs, portrait, voice recordings and paintings");
    // and, right after that, what is given all the same: the books may be passed on
    const books = /two books, [^.]+, may be read and shared freely, as long as nobody sells or changes them\./;
    expect(notice.match(books)?.[0]).toBeTruthy();
    expect(llms).toContain(notice.match(books)![0]);
    for (const e of published) expect(notice.match(books)![0], e.slug).toContain(e.title);
  });

  it("is written, where the words are ours, without a question and without the words that say little", () => {
    // the data's own titles and excerpts keep their words: this holds the sentences in shared/llmsCopy.ts
    const worn = "delve tapestry foster leverage crucial robust comprehensive seamless unlock empower utilize vibrant groundbreaking transformative cutting-edge genuinely honestly straightforward".split(" ");
    const ours = source("shared/llmsCopy.ts").toLowerCase();
    expect(worn.filter((word) => new RegExp(`\\b${word}`).test(ours))).toEqual([]);
    expect(ours).not.toContain("?");
  });

  it("stays short", () => {
    expect(llms.length).toBeLessThan(40_000);
  });
});

describe("llms.txt and llms-full.txt", () => {
  it("say the same thing on every call", () => {
    expect(llmsText()).toBe(llms);
    expect(llmsFullText()).toBe(full);
  });

  it("link every public page, every writing and every published edition of the book by its full address", () => {
    const wanted = [
      ...publicPages().map((p) => metaFor(p).canonical),
      ...blogPosts.map((b) => `${SITE}/blog/${b.slug}`),
      ...published.map((e) => `${SITE}/book/${e.slug}`),
    ];
    expect(wanted.length).toBe(publicPages().length + blogPosts.length + published.length);
    expect(published.length).toBeGreaterThan(0);
    for (const [name, text] of BOTH) expect(wanted.filter((u) => text.includes(`](${u})`) === false), name).toEqual([]);
  });

  it("know a private address when they see one", () => {
    expect(privateIn(`${SITE}/w`)).toEqual(["/w"]);
    expect(privateIn(`see ${SITE}/w/AbCdEfGh1234/design`)).toEqual(["/w"]);
    expect(privateIn("[the inbox](/inbox)")).toEqual(["/inbox"]);
    expect(privateIn(`${SITE}/gift1.`)).toEqual(["/gift1"]);
    expect(privateIn(`${SITE}/space/s/AbCdEfGhIjKl and ${SITE}/space/settlement/new`)).toEqual(["/space/s", "/space/settlement"]);
    // in code marks, in pointed brackets, in bold, after an equals sign
    expect(privateIn("The private designs live under `/w`.")).toEqual(["/w"]);
    expect(privateIn(`<${SITE}/inbox>`)).toEqual(["/inbox"]);
    expect(privateIn(`**${SITE}/gift**`)).toEqual(["/gift"]);
    expect(privateIn(`${SITE}/contact?next=/inbox`)).toEqual(["/inbox"]);
    expect(privateIn(`${SITE}/work-with-me ${SITE}/blog/greatest-gift ${SITE}/blog/gift-economy ${SITE}/space/library ${SITE}/games/wedding`)).toEqual([]);
  });

  it("never give a private address, and never speak of a page that is not there", () => {
    for (const [name, text] of BOTH) {
      expect(privateIn(text), name).toEqual([]);
      expect(text, name).not.toMatch(/\b404\b|page not found/i);
      // the ways into a private design, as the data holds them
      for (const way of SPACE.ways) expect(text, `${name}: ${way.href}`).not.toContain(way.href);
    }
  });

  it("hold no em dash, no en dash and no exclamation mark, and neither do the files that make them", () => {
    const marks = [
      { name: "em dash", sign: EM_DASH },
      { name: "en dash", sign: EN_DASH },
      { name: "exclamation mark", sign: EXCLAMATION },
    ];
    const texts: Array<[string, string]> = [...BOTH, ["shared/llmsCopy.ts", source("shared/llmsCopy.ts")]];
    const hits = texts.flatMap(([file, text]) => marks.filter((m) => text.includes(m.sign)).map((m) => `${file}: ${m.name}`));
    // code may use the exclamation mark as a sign, and never a dash
    for (const file of ["server/llms.ts", "server/llms.test.ts"]) {
      for (const m of marks.slice(0, 2)) if (source(file).includes(m.sign)) hits.push(`${file}: ${m.name}`);
    }
    expect(hits).toEqual([]);
  });

  it("add three addresses of their own and no more", () => {
    expect([copy.REGEN_CIVICS, copy.REGEN_CIVICS_LLMS, copy.VILLAGE_OS_HOME]).toEqual(ADDED);
    expect(addressesIn(source("shared/llmsCopy.ts")).sort()).toEqual([...ADDED].sort());
  });

  it("give no address that is not this site's, the data's, or one of those three", () => {
    expect(addressesIn(llms).length).toBeGreaterThan(50);
    expect(addressesIn(full).length).toBeGreaterThanOrEqual(addressesIn(llms).length);
    for (const [name, text] of BOTH) expect(addressesIn(text).filter((u) => fromTheData(u) === false), name).toEqual([]);
  });

  it("never name a price or a founder of Amora", () => {
    const named: Array<[string, RegExp]> = [
      ["a dollar sign and a digit", /\$\d/],
      ["founder of Amora", /founder of Amora/],
      ["founded Amora", /founded Amora/],
    ];
    const hits = BOTH.flatMap(([name, text]) => named.filter(([, re]) => re.test(text)).map(([words]) => `${name}: ${words}`));
    expect(hits).toEqual([]);
  });

  it("carry no amount of money, no term of a sale and no number that is read live", () => {
    const hits = BOTH.flatMap(([name, text]) =>
      text
        .split("\n")
        .filter((line) => nowhere(line) || LIVE.test(line))
        .map((line) => `${name}: ${line.slice(0, 90)}`),
    );
    expect(hits).toEqual([]);
    // the source whose number is read live is left out whole, and the rest of the sources stay
    for (const s of sourcesOut) expect(sectionOf("/sources"), s.claim).not.toContain(oneLine(s.claim));
    if (CARRIED_PAGES.includes("/sources")) {
      for (const s of SOURCES.filter((x) => sourcesOut.includes(x) === false)) expect(sectionOf("/sources"), s.claim).toContain(oneLine(s.claim));
    }
  });

  it("carry no words about health or medicine: a title stands as a name, and nothing beside it speaks of them", () => {
    const hits = BOTH.flatMap(([name, text]) =>
      text
        .split("\n")
        .filter((line) => HEALTH.test(wordsBesideTitles(line)))
        .map((line) => `${name}: ${line.slice(0, 90)}`),
    );
    expect(hits).toEqual([]);
  });

  it("hold none of the data's own lines that must stay out, whatever words those lines use", () => {
    expect(MUST_STAY_OUT.length).toBeGreaterThan(10);
    const hits = BOTH.flatMap(([name, text]) => MUST_STAY_OUT.filter(([, s]) => text.includes(s)).map(([what, s]) => `${name}: ${what}: ${s.slice(0, 60)}`));
    expect(hits).toEqual([]);
  });

  it("list no edition of the book that is not published", () => {
    expect(withheld).toContain(HELD);
    for (const [name, text] of BOTH) {
      for (const e of withheld) {
        expect(text, `${name}: ${e.slug}`).not.toContain(e.slug);
        expect(text, `${name}: ${e.title}`).not.toContain(oneLine(e.title));
        if (e.withheldNote) expect(text, `${name}: its note`).not.toContain(oneLine(e.withheldNote));
      }
    }
  });
});

describe("llms-full.txt", () => {
  it("starts with the whole of llms.txt", () => {
    expect(full.startsWith(llms.trimEnd())).toBe(true);
    expect(full.length).toBeGreaterThan(llms.length);
  });

  it("holds each public page under the page's own heading and address", () => {
    for (const p of publicPages()) {
      const own = markdownOf(plainPage(p, metaFor(p))).split("\n")[0];
      expect(own, p).toMatch(/^# \S/);
      // a heading that is left out gives its place to the page's address on this site
      const heading = excused(own.slice(2)) ? p : own.slice(2);
      expect(sectionOf(p).startsWith(`# ${heading}\n\nSource: ${metaFor(p).canonical}`), p).toBe(true);
    }
  });

  it("keeps its list of carried pages to pages the site still has", () => {
    // this one fails on purpose when a page on the list moves: give the list in server/llms.ts the page's new address
    expect(CARRIED_PAGES.filter((p) => publicPages().includes(p) === false)).toEqual([]);
  });

  it("holds the words of each page on the list: every long run of plain words, unless it is one the files never carry", () => {
    const missing: string[] = [];
    let checked = 0;
    for (const p of CARRIED_PAGES) {
      const runs = runsToCarry(plainPage(p, metaFor(p)));
      checked += runs.length;
      for (const words of runs) if (sectionOf(p).includes(words) === false) missing.push(`${p}: ${words.slice(0, 70)}`);
    }
    expect(checked).toBeGreaterThan(30);
    expect(missing).toEqual([]);
  });

  it("tells a page that is not on the list by its description alone, however many words the plain pages hold for it", () => {
    for (const p of publicPages().filter((x) => CARRIED_PAGES.includes(x) === false)) {
      const description = oneLine(metaFor(p).description);
      const told = sectionOf(p).split("\n").slice(4).join("\n");
      expect(told, p).toBe(excused(description) ? copy.ONLY_DESCRIPTION : `${description}\n\n${copy.ONLY_DESCRIPTION}`);
    }
  });

  it("names every way to work with Rye that the page which counts them names in a heading", () => {
    // the page says how many ways there are, so a heading that may stand is never dropped for having lost its lines
    const page = plainPage("/work-with-me", metaFor("/work-with-me"));
    const headings = [...page.matchAll(/<h([23])\b[^>]*>([\s\S]*?)<\/h\1>/g)].map((m) => wordsOf(m[2]));
    for (const c of characters) {
      for (const heading of headings.filter((words) => words === oneLine(c.name) || words.startsWith(`${oneLine(c.name)}:`))) {
        if (excused(heading) === false) expect(`${sectionOf("/work-with-me")}\n`, c.id).toMatch(new RegExp(`\\n#{2,3} ${heading.replace(/[.*+?^$()|[\]{}\\]/g, "\\$&")}\\n`));
      }
    }
  });

  it("holds no writing's text: a sentence from the middle of each is not there", () => {
    const found: string[] = [];
    let checked = 0;
    for (const post of blogPosts) {
      const sentence = middleOf(plainSentences(post.content).filter((s) => post.excerpt.includes(s) === false));
      if (sentence === undefined) continue;
      checked += 1;
      for (const [name, text] of BOTH) if (text.includes(sentence)) found.push(`${name}: ${post.slug}: ${sentence.slice(0, 70)}`);
    }
    expect(checked).toBeGreaterThanOrEqual(3);
    expect(found).toEqual([]);
  });

  it("holds no page of the book: the opening of every long paragraph is not there", () => {
    const openings = published.flatMap((e) => e.spreads.flatMap((s) => s.paragraphs.filter((x) => x.length >= 80).map((x) => x.slice(0, 80))));
    expect(openings.length).toBeGreaterThan(50);
    expect(openings.filter((words) => full.includes(words))).toEqual([]);
  });

  it("says, after llms.txt, what the rest holds and where the full text of the writings is", () => {
    const rest = full.slice(llms.trimEnd().length);
    expect(rest).toContain(copy.FULL_INTRO);
    expect(rest).toContain(`the feed at [multiplayer.earth/feed.xml](${SITE}/feed.xml)`);
  });
});

describe("the converter from plain HTML to simple markdown", () => {
  it("writes headings, paragraphs, list items and links, drops every other tag and the list of pages at the end", () => {
    const html =
      `<h1>A &amp; B</h1><p>One <a href="/journey">story</a>, <em>told</em> &lt;plainly&gt;.</p><h2>Two</h2>` +
      `<ul><li><a href="https://amora.cr">amora.cr</a></li><li>second &quot;item&quot;</li></ul><h3>Three</h3><p>Last.</p>` +
      `<nav aria-label="Pages"><ul><li><a href="/">The trail</a></li></ul></nav>`;
    expect(markdownOf(html)).toBe(
      ["# A & B", `One [story](${SITE}/journey), told <plainly>.`, "## Two", `- [amora.cr](https://amora.cr)\n- second "item"`, "### Three", "Last."].join("\n\n"),
    );
  });

  it("keeps two lists that follow each other apart", () => {
    expect(markdownOf("<ul><li>one</li><li>two</li></ul><ul><li>three</li></ul>")).toBe("- one\n- two\n\n- three");
  });

  it("leaves an exclamation mark out: a full stop inside a line, nothing at the end of a title", () => {
    const html = `<p>Wonderful news${EXCLAMATION} Come in.</p><ul><li><a href="/x">A title${EXCLAMATION}</a></li></ul>`;
    expect(markdownOf(html)).toBe(`Wonderful news. Come in.\n\n- [A title](${SITE}/x)`);
  });

  it("writes a link as a link only when its address is a full one", () => {
    expect(markdownOf(`<p><a href="journey">one</a>, <a href="#top">two</a>, <a href="javascript:alert(1)">three</a>, <a href="mailto:a@b.c">four</a></p>`)).toBe("one, two, three, four");
  });
});

describe("what a page's words lose on their way into llms-full.txt", () => {
  const p = (words: string) => `<p>${words}</p>`;

  it("a heading that is left out takes its whole section with it, and the section before it gains nothing", () => {
    expect(carriedWords("<h2>Kept</h2><p>a</p><h2>Health</h2><p>x</p><h3>Child</h3><p>y</p><h2>Next</h2><p>z</p>")).toBe("## Kept\n\na\n\n## Next\n\nz");
    expect(carriedWords("<h2>Kept</h2><h3>Refund guarantee</h3><p>x</p><h3>Sibling</h3><p>y</p>")).toBe("## Kept\n\n### Sibling\n\ny");
  });

  it("a heading that loses everything under it goes too, unless it names a way to work with Rye", () => {
    expect(carriedWords("<h2>A drawer</h2><p>It costs US$5.</p><h2>Next</h2><p>z</p>")).toBe("## Next\n\nz");
    expect(carriedWords("<h2>A shelf</h2><h3>A drawer</h3><p>It costs US$5.</p><h2>Next</h2><p>z</p>")).toBe("## Next\n\nz");
    // a heading that never had a line of its own stays
    expect(carriedWords("<h2>A shelf</h2><h2>Next</h2><p>z</p>")).toBe("## A shelf\n\n## Next\n\nz");
    const way = characters.find((c) => excused(`${c.name}: ${c.calling}`) === false);
    if (way) expect(carriedWords(`<h2>${way.name}: ${way.calling}</h2><p>It costs US$5.</p><h2>Next</h2><p>z</p>`)).toBe(`## ${way.name}: ${way.calling}\n\n## Next\n\nz`);
  });

  it("a line that names a price, a term of a sale, health or a live count is left out", () => {
    const planted = [
      "US$21,000+ · 3 months",
      "The village game costs 21,000 USD.",
      "From USD 15,000 for one year.",
      "It costs twenty-one thousand dollars.",
      "The fund targets 20 million dollars.",
      "A $20M launch.",
      "Not satisfied after the first 3 months? I refund 75%, no questions asked.",
      "You can stop at any mark with a prorated return.",
      "Investors receive 5% equity at a valuation cap.",
      "Investors hold a 5% stake.",
      "The round closed at a higher valuation.",
      "The term sheet is signed.",
      "Each citizen received 1,000 Seeds tokens.",
      "Each citizen received 1,000 Seeds.",
      "Rye is the founder of Amora.",
      "Rye, Amora's founder, lives there.",
      "Amora, the village Rye founded in Costa Rica.",
      "He co-founded the village of Amora.",
      "A raw food detox diet for the gut.",
      "I'm a coach, not a doctor.",
      "Reclaiming your body through the terrain model and natural hygiene",
      "The count on the home page is read live from the civic game board.",
      "12 land projects have joined ReGen Civics.",
      "The count comes straight from the civic game board, live.",
    ];
    expect(planted.filter((line) => barred(line) === false)).toEqual([]);
    expect(planted.filter((line) => carriedWords(p(line)).length > 0)).toEqual([]);
  });

  it("a line of the data that must stay out is left out wherever a page prints it, whatever words it uses", () => {
    // what the plain pages print today is one thing: this is what the files would hold the day a page printed one of these
    const escaped = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const carried = MUST_STAY_OUT.filter(([, s]) => (carriedWords(`<h2>A page</h2><p>Before.</p><p>${escaped(s)}</p><p>After.</p>`) === "## A page\n\nBefore.\n\nAfter.") === false);
    expect(carried.map(([what, s]) => `${what}: ${s.slice(0, 60)}`)).toEqual([]);
    // and a way into a private design keeps its words and loses its address
    for (const way of SPACE.ways) expect(carriedWords(`<p><a href="${escaped(way.href)}">${escaped(way.title)}</a></p>`), way.href).toBe(way.title);
  });

  it("a line that only looks like one of those stays", () => {
    const harmless = [
      "Hypha is a decentralized organization that works like a healthy ecosystem.",
      "Real rewards for people healing their communities and ecosystems.",
      "Hypha alone distributed millions of dollars without ever setting up a bank account or a company.",
      "10,000+ SEEDS citizens",
      "In 2017 SEEDS was named.",
      "100+ hectares, 1,500+ trees, 90% of the forest kept",
      "I'll show you the real architecture, and the failures too.",
      "I count these as the most regenerative years of my life.",
      "Where land projects design their village economies and play them for real.",
      "He co-founded SEEDS and helped build Hypha DAO. Today he builds the Amora Game.",
      "Leading with heart, managing with mind, and knowing with gut.",
      "At the core of the village is the food forest.",
    ];
    expect(harmless.filter((line) => barred(line))).toEqual([]);
    expect(harmless.filter((line) => (carriedWords(p(line)) === line) === false)).toEqual([]);
  });

  it("a link keeps its address only when the address is a public page here, one the data holds, or one of the three", () => {
    const a = (href: string, words: string) => `<p><a href="${href}">${words}</a></p>`;
    // kept: a public page with what follows its address, a writing, an address from the data, one of the three
    expect(carriedWords(a("/journey#seeds", "the story"))).toBe(`[the story](${SITE}/journey#seeds)`);
    expect(carriedWords(a("/contact?path=stage", "write"))).toBe(`[write](${SITE}/contact?path=stage)`);
    expect(carriedWords(a(`/blog/${blogPosts[0].slug}`, "a writing"))).toBe(`[a writing](${SITE}/blog/${blogPosts[0].slug})`);
    const held = games.flatMap((g) => g.links.map((l) => l.href)).find((href) => /^https?:\/\/\S+$/.test(href));
    if (held) expect(carriedWords(a(held, "a game"))).toBe(`[a game](${held})`);
    expect(carriedWords(a(copy.REGEN_CIVICS_LLMS, "its own account"))).toBe(`[its own account](${copy.REGEN_CIVICS_LLMS})`);
    // words alone: an address nobody put in the data, a film by its id, a letter box, a file, a private page
    for (const href of [
      "https://example.org/village-os",
      "https://multiplayer.earth.example.org/x",
      "https://www.youtube.com/watch?v=abcdefghijk",
      "mailto:someone@example.org",
      "/storage/multiplayer/legacy/a-file.pdf",
      "/w/new?way=wedding",
      "/w/AbCdEfGh1234/design",
      "/inbox",
      "/gift",
      "/gift1",
      "/space/s/AbCdEfGhIjKl",
      "/space/settlement/new",
      `/book/${HELD.slug}`,
    ]) {
      expect(carriedWords(a(href, "the words")), href).toBe("the words");
    }
  });
});
