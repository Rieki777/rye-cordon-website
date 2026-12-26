/*
 * What a language model asks for: llms.txt, a short account of the site with
 * a link to every public page, writing and published edition of the book, and
 * llms-full.txt, the same account followed by the public pages as plain text.
 * The lists are built from the data the pages are built from, so a new
 * writing or role can't be left out. The few sentences written for these two
 * files live in shared/llmsCopy.ts. The writings and the books are listed here
 * and never copied in: Rye reserves all rights in the writings, the books may be
 * shared but not changed, and their full text stays on their own pages and in
 * the feed.
 *
 * Whatever server/plain.ts prints for a page on the CARRIED_PAGES list goes
 * into llms-full.txt on its own. "What neither file carries", below, is all
 * that stands in between.
 */

import { writtenBy } from "../client/src/data/blogIndex";
import { blogPosts } from "../client/src/data/blogPosts";
import { editions } from "../client/src/data/books";
import { FACTS, SOURCES } from "../client/src/data/facts";
import { GAMES, ROLES } from "../client/src/data/roles";
import { CHAPTERS } from "../client/src/data/story";
import { games } from "../client/src/components/games/gamesData";
import { characters } from "../client/src/components/quest/questData";
import { LONG_BIO, SHORT_BIO, TALKS } from "../client/src/components/speaking/speakerData";
import * as copy from "../shared/llmsCopy";
import { SITE, metaFor, publicPages } from "../shared/pageMeta";
import { SPACE } from "../shared/wedding/copy";
import { plainPage } from "./plain";

const abs = (href: string) => (href.startsWith("/") ? `${SITE}${href}` : href);
const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();

/** a sentence from shared/llmsCopy.ts, with each word in braces filled in */
const fill = (text: string, words: Record<string, string>) => text.replace(/\{(\w+)\}/g, (whole, key: string) => words[key] ?? whole);

/** the exclamation mark, called by its number so that this file holds none */
const MARK = String.fromCharCode(33);
const MARK_AFTER_A_STOP = new RegExp(`(?<=[?.])${MARK}+`, "g");
const MARK_INSIDE_A_LINE = new RegExp(`${MARK}+(?=\\s+\\S)`, "g");
const UNSAFE_IN_AN_ADDRESS = new RegExp(`[()\\s${MARK}]`, "g");

/** These files carry no exclamation mark: inside a line a full stop takes its place, and at the end of a title it is dropped. */
const calm = (s: string) => s.replace(MARK_AFTER_A_STOP, "").replace(MARK_INSIDE_A_LINE, ".").split(MARK).join("");

/** a markdown link: a bracket in its words or in its address would end it early */
const link = (words: string, url: string) =>
  `[${words.replace(/[[\]]/g, "\\$&")}](${url.replace(UNSAFE_IN_AN_ADDRESS, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)})`;

/** an address the way people say it, linked: no "https://" in front, no slash at the end */
const said = (url: string) => link(url.replace(/^https?:\/\//, "").replace(/\/$/, ""), url);

const newestFirst = () => [...blogPosts].sort((a, b) => b.date.localeCompare(a.date));
const published = () => editions.filter((e) => e.status === "published");
const withheld = () => editions.filter((e) => (e.status === "published") === false);

/* ---------- what neither file carries ---------- */

/*
 * Three guards stand between the site's words and these two files, because a
 * list of words lets through every word it does not know.
 * 1. Words: the patterns below. A note or a line of a page that matches one
 *    is left out. A title stands as a name, health in it or not: only the
 *    words under "nowhere" take a title's place away.
 * 2. Places in the data: heldBack() names the lines that stay out whatever
 *    words they use.
 * 3. Lists: CARRIED_PAGES names the pages whose words are carried, and
 *    mayGive() the addresses a link may point to.
 */

/** an amount of money: a sign or a currency's letters beside a number, a number before a currency, an amount in words */
const MONEY = [
  /[$€£¥₡₿]\s?\d/,
  /\b(?:USD|EUR|GBP|CRC)\s?\d/,
  /\d[\d,.]*\+?\s?(?:k|m|bn|thousand|million|billion)?\s?(?:USD|EUR|GBP|CRC|dollars?|euros?|colones)\b/i,
  /\b(?:hundred|thousand|million|billion)\s+(?:dollars?|euros?)\b/i,
];

/** the terms of a sale or of an investment */
const TERMS = /\b(?:refund\w*|prorated|money[- ]back|term sheet|valuations?|(?:pre|post)-money|convertible note)\b|\d[\d.,]*\s?% (?:equity|stake)\b/i;

/** an amount of tokens: "1,000 tokens", "500 Seeds". A year in front of the name is no amount, and neither is a count of citizens, members or films. */
const TOKENS = /\b\d[\d,.]*\+?\s?(?:k|m|bn|thousand|million|billion)?\s+(?:\S{2,12}\s+)?tokens?\b/i;
const SEEDS_AFTER_A_NUMBER = /\b(\d[\d,.]*)\s+(?:Seeds|SEEDS)\b(?:\s+(\w+))?/g;
const tokenAmount = (s: string) =>
  TOKENS.test(s) ||
  Array.from(s.matchAll(SEEDS_AFTER_A_NUMBER)).some(([, amount, next = ""]) => /^(?:19|20)\d\d$/.test(amount) === false && /^(?:citizens?|members?|films?)$/.test(next) === false);

/** that Rye founded Amora: Rye holds roles there */
const FOUNDER = /\b(?:co-?)?found(?:er|ed)\b[^.\n]{0,40}\bAmora\b|\bAmora\b[^.\n]{0,40}\b(?:co-?)?found(?:er|ed)\b/i;

/** health and medicine. "Healthy" and "heal" stay: on this site they are said of land, of ecosystems and of communities. */
const HEALTH =
  /\b(?:health|healthcare|medical|medicines?|medications?|doctors?|trauma\w*|fasting|diet\w*|detox\w*|sickness|diseases?|illness(?:es)?|diagnos\w*|cure[sd]?|therap\w+|nutrition\w*|symptoms?|hormon\w+|allerg\w+|immun\w+|cancer\w*|wellness|well[- ]?being|terrain model|natural hygiene|blood work|holistic coaching|body,? (?:and )?mind|mind,? (?:and )?body|(?:your|my|our|their) (?:own )?bod(?:y|ies))\b/i;

/** a number that is read live, and a count of land projects */
const LIVE = /\bread live\b|\blive count\b|\bcount(?:ed)?\b[^.]*\blive\b|\b\d[\d,]*\+?\s+land projects?\b/i;

/*
 * Words are weighed on one line, with plain spaces between them: the data
 * keeps a number beside what it counts with a space that does not break.
 */

/** true of words that stay out wherever they stand, a name included */
const nowhere = (words: string) => {
  const s = oneLine(words);
  return MONEY.some((re) => re.test(s)) || TERMS.test(s) || tokenAmount(s) || FOUNDER.test(s);
};
const ofHealth = (words: string) => HEALTH.test(oneLine(words));

/** true of words that stay out of a note and out of a line of a page */
const barred = (words: string) => nowhere(words) || ofHealth(words) || LIVE.test(oneLine(words));

/** the talks, and the sources for a number, whose own words are barred: each goes out whole */
const talksOut = () => TALKS.filter((t) => barred(`${t.title} ${t.subtitle} ${t.description}`));
const sourcesOut = () => SOURCES.filter((s) => barred(`${s.claim} ${s.detail}`));

/**
 * The data's own lines that stay out whatever words they use: a note, or a
 * line of a page, that holds one of them is left out.
 */
function heldBack(): string[] {
  const waysOfHealth = characters.filter((c) => [c.calling, c.blurb, ...c.tags, ...c.prompts].some(ofHealth));
  const titlesInPrint = published().map((e) => e.title);
  return [
    // one bio stands in these files, the short one: the long one stays on its own page
    ...LONG_BIO.split("\n"),
    // the refund behind a way to work with Rye is a term of sale
    ...characters.map((c) => c.promise ?? ""),
    // a way to work that speaks of health is told by its name and calling alone
    ...waysOfHealth.flatMap((c) => [c.blurb, ...c.prompts]),
    ...talksOut().flatMap((t) => [t.subtitle, t.description]),
    ...sourcesOut().map((s) => s.detail),
    // a writing the site files under health is told by its title and date alone
    ...blogPosts.filter((b) => b.category === "health").map((b) => b.excerpt),
    // an edition of the book that is not published
    ...withheld().flatMap((e) => [titlesInPrint.includes(e.title) ? "" : e.title, e.description, ...(e.withheldNote ?? "").split(/(?<=[.?])\s+/)]),
  ]
    .map(oneLine)
    // a line of a few letters would take every line that happens to hold them
    .filter((s) => s.length >= 8);
}

/** true of a note, or of a line of a page, that neither file carries */
const leftOutBy = (held: string[]) => (words: string) => barred(words) || held.some((s) => oneLine(words).includes(s));
const leftOut = (words: string) => leftOutBy(heldBack())(words);

/**
 * The pages whose words llms-full.txt carries. A page joins this list after
 * someone has read its section in the printed file. Any other page is told by
 * its description alone, however many words server/plain.ts holds for it.
 */
export const CARRIED_PAGES = ["/", "/roles", "/anastasia", "/sources", "/reel", "/games", "/space", "/games/wedding", "/journey", "/blog", "/book", "/resources", "/speaking", "/work-with-me", "/couples", "/contact"];

/** every address the data holds whole, as a value of its own */
function addressesHeld(data: unknown, found = new Set<string>(), seen = new Set<unknown>()): Set<string> {
  if (typeof data === "string") {
    if (/^https?:\/\/\S+$/.test(data)) found.add(data);
  } else if (data && typeof data === "object" && seen.has(data) === false) {
    seen.add(data);
    for (const value of Object.values(data)) addressesHeld(value, found, seen);
  }
  return found;
}

/**
 * The addresses a link in a page's words may give: a public page, a writing
 * or a published edition on this site, an address the data holds whole, or
 * one of the three in shared/llmsCopy.ts. A link to anywhere else keeps its
 * words and loses its address: a private page, a file, a letter box, a film
 * whose address server/plain.ts puts together from an id.
 */
function mayGive(): (url: string) => boolean {
  const here = new Set([...publicPages(), ...blogPosts.map((b) => `/blog/${b.slug}`), ...published().map((e) => `/book/${e.slug}`)]);
  const held = addressesHeld([blogPosts, editions, SOURCES, GAMES, ROLES, games, characters, TALKS, SPACE, CHAPTERS]);
  const added = [copy.REGEN_CIVICS, copy.REGEN_CIVICS_LLMS, copy.VILLAGE_OS_HOME];
  return (url) => {
    if (url === SITE || url.startsWith(`${SITE}/`)) return here.has(url.slice(SITE.length).replace(/[?#].*$/, "").replace(/\/+$/, "") || "/");
    return held.has(url) || added.includes(url);
  };
}

/* ---------- llms.txt ---------- */

/** the site's own figures, apart from the ones the short bio gives: llms.txt sends a reader to /sources for them and repeats none */
const figures = () =>
  [...Object.values(FACTS).filter((v) => /[+%]/.test(v)), ...SOURCES.map((s) => s.claim)].map(oneLine).filter((v) => oneLine(SHORT_BIO).includes(v) === false);

/** true of a note that a list does not give: one that is left out, or that repeats one of the site's figures */
const unsaid = (note: string) => note === "" || leftOut(note) || figures().some((f) => oneLine(note).includes(f));

/**
 * One line of a list: a link, then a note. A note that is not given is
 * dropped, and the name stands alone. A name stands as it is, unless it holds
 * words that stay out everywhere: then the address is its name.
 */
const item = (name: string, url: string, note = "") => `- ${nowhere(name) ? said(url) : link(calm(oneLine(name)), url)}${unsaid(note) ? "" : `: ${calm(oneLine(note))}`}`;
const section = (title: string, items: string[]) => `## ${title}\n\n${items.join("\n")}`;

/** the first heading of the home page, the line the site is named after */
const homeLine = () => linesOf(plainPage("/", metaFor("/"))).find((l) => l.mark === "# ")?.text ?? "";

/** a line of the data that a sentence of ours may quote */
const quotable = (words: string) => words.length > 0 && leftOut(words) === false;

/** What this site is not. A line that leans on the data is said only while the data still says it. */
function isNot(): string[] {
  const line = calm(homeLine());
  const tagline = calm(oneLine(games.find((g) => g.id === "village-os")?.tagline ?? ""));
  const yacht = oneLine(games.find((g) => g.id === "ship")?.blurb ?? "").match(/\b(?:solar )?land yacht\b/i)?.[0];
  const amora = games.find((g) => g.id === "amora");
  const amoraAt = (host: string) => amora?.links.find((l) => l.href.replace(/\/$/, "") === `https://${host}`)?.href;
  const own = amoraAt("amora.cr");
  const game = amoraAt("amora.regencivics.earth");
  const lead = calm(oneLine(SPACE.lead));
  return [
    [copy.NOT_A_GAME, ...(/multiplayer/i.test(line) && /earth/i.test(line) && quotable(line) ? [fill(copy.NAME_FROM, { line })] : [])].join(" "),
    fill(copy.NOT_REGEN_CIVICS, { civics: said(copy.REGEN_CIVICS), llms: said(copy.REGEN_CIVICS_LLMS) }),
    [copy.VILLAGE_OS, ...(quotable(tagline) ? [fill(copy.VILLAGE_OS_LINE, { tagline })] : []), fill(copy.VILLAGE_OS_MEANS, { home: said(copy.VILLAGE_OS_HOME) })].join(" "),
    ...(yacht ? [fill(copy.SHIP, { phrase: yacht })] : []),
    [copy.AMORA, ...(own && game ? [fill(copy.AMORA_ADDRESSES, { own: said(own), game: said(game) })] : [])].join(" "),
    [fill(copy.SPACE_OF_LOVE, { home: said(metaFor("/space").canonical) }), ...(quotable(lead) ? [fill(copy.SPACE_OF_LOVE_SAYS, { lead })] : [])].join(" "),
  ];
}

const pageItems = () =>
  publicPages().map((p) => {
    const meta = metaFor(p);
    return item(meta.title, meta.canonical, meta.description);
  });

const gameItems = () => [
  ...games.map((g) => item(g.name, abs(g.links[0]?.href ?? `/games#${g.id}`), g.tagline)),
  item(copy.ALL_GAMES_NAME, `${SITE}/games`, copy.ALL_GAMES_NOTE),
];

/** every writing, newest first. Its title and its date always stand; its excerpt is dropped when a list would not give it. */
const writingItems = () =>
  newestFirst().map((b) => {
    const date = b.date.slice(0, 10);
    const by = b.with ? ` By ${writtenBy(b)}.` : ""; // the one he wrote with somebody
    return item(b.title, `${SITE}/blog/${b.slug}`, unsaid(b.excerpt) ? `${date}.${by}` : `${date}.${by} ${b.excerpt}`);
  });

/** the editions a visitor can read. One that is withheld is not listed. */
const bookItems = () => published().map((e) => item(`${e.title}, ${e.subtitle.toLowerCase()}`, `${SITE}/book/${e.slug}`, e.description));

/** each way to work with Rye by its name and its calling: no price, and the name alone when the calling or a tag speaks of health */
const workItems = () =>
  characters.map((c) => item(c.name, `${SITE}/contact?path=${c.id}`, [c.calling, ...c.tags].some(ofHealth) ? "" : c.calling));

/** the links the data holds beyond each game's first one: the open roles, the games' other doors, the places the numbers come from */
function optionalItems(): string[] {
  const listed = new Set(games.flatMap((g) => g.links.slice(0, 1).map((l) => l.href)));
  const firstTime = (url: string) => (listed.has(url) ? false : Boolean(listed.add(url)));
  const roles = ROLES.map((r) => {
    listed.add(r.href);
    return item(r.title, abs(r.href), `${fill(copy.OPEN_ROLE, { game: GAMES[r.game].name })} ${r.body}`);
  });
  const doors = games.flatMap((g) => g.links.slice(1).filter((l) => firstTime(l.href)).map((l) => item(l.label, abs(l.href), `${g.name}.`)));
  // the shortest name a place goes by is the plainest one
  const places = SOURCES.flatMap((s) => (s.href && /^https?:/.test(s.href) && leftOut(`${s.claim} ${s.detail}`) === false ? [{ name: s.where, href: s.href }] : []))
    .sort((a, b) => a.name.length - b.name.length)
    .filter((s) => firstTime(s.href))
    .map((s) => item(s.name, s.href, copy.A_SOURCE));
  return [...roles, ...doors, ...places];
}

export function llmsText(): string {
  const sources = metaFor("/sources");
  return `${[
    `# ${new URL(SITE).host}`,
    `> ${copy.SUMMARY}`,
    SHORT_BIO,
    copy.WHAT_IS_HERE,
    `${copy.IS_NOT}\n\n${isNot().map((s) => `- ${s}`).join("\n")}`,
    copy.LICENSE,
    section("Pages", pageItems()),
    section("The games", gameItems()),
    section("Writings", writingItems()),
    section("The free books", bookItems()),
    section("Work with Rye", workItems()),
    section("Sources for the numbers", [item(sources.title, sources.canonical, copy.SOURCES_NOTE)]),
    section("Feeds and files for machines", [
      item(copy.SITEMAP_NAME, `${SITE}/sitemap.xml`, copy.SITEMAP_NOTE),
      item(copy.FEED_NAME, `${SITE}/feed.xml`, copy.FEED_NOTE),
      item(copy.FULL_NAME, `${SITE}/llms-full.txt`, copy.FULL_NOTE),
    ]),
    section("Optional", optionalItems()),
  ].join("\n\n")}\n`;
}

/* ---------- llms-full.txt: the public pages as plain text ---------- */

/** a heading ("# ", "## ", "### "), a list item ("+ " for the first of its list, then "- ") or a paragraph (""), and its words */
type Line = { mark: string; text: string };
const isItem = (l: Line) => l.mark === "- " || l.mark === "+ ";
/** how deep a heading sits: 1, 2 or 3, and 0 for a line that is no heading */
const depth = (l: Line) => (l.mark.startsWith("#") ? l.mark.trim().length : 0);

/** the four characters server/plain.ts escapes, written plainly again */
const unescaped = (s: string) => s.replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

/**
 * A page's plain HTML (server/plain.ts), line by line. A link becomes
 * [words](full address) when `may` allows its address, and its words alone
 * when it does not. Every other tag is dropped, and so is the list of pages
 * that ends every page.
 */
function linesOf(html: string, may: (url: string) => boolean = (url) => /^https?:\/\//.test(url)): Line[] {
  const text = html
    .replace(/<nav\b[^>]*>[\s\S]*?<\/nav>\s*$/, "")
    .replace(/<a\s[^>]*?href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g, (_whole, href: string, inner: string) => {
      const words = inner.replace(/<[^>]+>/g, "");
      return may(abs(unescaped(href))) ? link(words, abs(href)) : words;
    })
    .replace(/<h([123])\b[^>]*>/g, (_whole, n: string) => `\n${"#".repeat(Number(n))} `)
    .replace(/<(?:ul|ol)\b[^>]*>\s*<li\b[^>]*>/g, "\n+ ")
    .replace(/<li\b[^>]*>/g, "\n- ")
    .replace(/<br\b[^>]*>/g, " ")
    .replace(/<\/?(?:h[1-6]|p|li|ul|ol|blockquote|table|tr|article|hr)\b[^>]*>/g, "\n")
    .replace(/<[^>]+>/g, "");
  return unescaped(text)
    .split("\n")
    .map(oneLine)
    .filter(Boolean)
    .map((s) => {
      const mark = /^(?:#{1,3} |[-+] )/.exec(s)?.[0] ?? "";
      return { mark, text: s.slice(mark.length) };
    });
}

/** lines as simple markdown: the items of one list sit together, everything else stands apart */
const render = (lines: Line[]) =>
  lines.map((l, i) => `${i === 0 ? "" : l.mark === "- " && isItem(lines[i - 1]) ? "\n" : "\n\n"}${isItem(l) ? "- " : l.mark}${calm(l.text)}`).join("");

/**
 * The converter: plain HTML to simple markdown. h1, h2 and h3 become "#",
 * "##" and "###", a paragraph stands on a line of its own, a list item
 * follows "- ", a link is written [words](full address).
 */
export const markdownOf = (html: string): string => render(linesOf(html));

/** these lines, where they stand one after the other, taken out */
function without(lines: Line[], run: string[]): Line[] {
  const at = lines.findIndex((_l, i) => run.every((text, j) => lines[i + j]?.text === text));
  return at < 0 ? lines : [...lines.slice(0, at), ...lines.slice(at + run.length)];
}

/**
 * The lines of a page that these files may carry.
 * A talk whose own words are barred goes out whole, heading and all. A
 * heading that is left out takes its whole section with it, down to the next
 * heading as high as itself: so does the heading of a source that goes out
 * whole. Any other line that is left out goes alone. A heading that is left
 * with nothing under it goes too, unless it names a way to work with Rye,
 * which llms.txt lists by that name.
 */
function fit(lines: Line[]): Line[] {
  const out = leftOutBy(heldBack());
  const goesWhole = new Set([...talksOut().map((t) => t.title), ...sourcesOut().map((s) => s.claim)].map(oneLine));
  const aWayToWork = (text: string) => characters.some((c) => text === oneLine(c.name) || text.startsWith(`${oneLine(c.name)}:`));

  const kept: Line[] = [];
  /** the headings still open above the line in hand, the nearest last: where each stands in `kept`, and whether something under it was cut */
  const open: Array<{ at: number; depth: number; cut: boolean }> = [];
  const cut = () => {
    if (open.length > 0) open[open.length - 1].cut = true;
  };
  /** close the open headings that sit as deep as `d` or deeper */
  const close = (d: number) => {
    while (open.length > 0 && open[open.length - 1].depth >= d) {
      const heading = open[open.length - 1];
      open.pop();
      if (heading.cut && heading.at === kept.length - 1 && aWayToWork(kept[heading.at].text) === false) {
        kept.pop();
        cut();
      }
    }
  };

  /** inside a section that goes whole: how deep its heading sits */
  let leaving = 0;
  for (const l of talksOut().map((t) => [t.title, t.description].map(oneLine)).reduce(without, lines)) {
    const d = depth(l);
    if (leaving > 0) {
      if (d === 0 || d > leaving) continue;
      leaving = 0;
    }
    if (d > 0) close(d);
    if (out(l.text) || (d > 0 && goesWhole.has(l.text))) {
      cut();
      leaving = d;
      continue;
    }
    kept.push(l);
    if (d > 0) open.push({ at: kept.length - 1, depth: d, cut: false });
  }
  close(1);
  return kept;
}

/** A page's plain HTML as these files carry it: the converter, then everything under "What neither file carries". */
export const carriedWords = (html: string): string => render(fit(linesOf(html, mayGive())));

/** One public page: its own heading, its address, then its words, or its description when its words are not carried. */
function pageSection(path: string, may: (url: string) => boolean): string {
  const meta = metaFor(path);
  const all = linesOf(plainPage(path, meta), may);
  const first = all.findIndex((l) => l.mark === "# ");
  const title = first < 0 ? meta.title : all[first].text;
  const words = CARRIED_PAGES.includes(path) ? fit([...all.slice(0, Math.max(first, 0)), ...all.slice(first + 1)]) : [];
  // a page that has no words in server/plain.ts shows only its description there
  const told = words.length > 1 || (words.length === 1 && (words[0].text === oneLine(meta.description)) === false);
  const description = leftOut(meta.description) ? [] : [{ mark: "", text: oneLine(meta.description) }];
  return render([
    { mark: "# ", text: leftOut(title) ? path : title },
    { mark: "", text: `Source: ${meta.canonical}` },
    ...(told ? words : [...description, { mark: "", text: copy.ONLY_DESCRIPTION }]),
  ]);
}

export function llmsFullText(): string {
  const may = mayGive();
  const about = [`# ${copy.FULL_TITLE}`, copy.FULL_INTRO, fill(copy.FULL_WRITINGS, { feed: said(`${SITE}/feed.xml`) })];
  return `${[llmsText().trimEnd(), ...about, ...publicPages().map((p) => pageSection(p, may))].join("\n\n")}\n`;
}
