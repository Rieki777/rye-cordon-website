/*
 * Every public page in plain HTML, for whoever reads without JavaScript:
 * search engines, link previews, reader modes, an old phone. The words come
 * from the same data the app draws from, so the two can't drift apart. The
 * server writes them into the page under the painted first frame
 * (client/index.html), and the app takes their place as soon as it starts.
 */

import { BOOKS, READ_THEM, STORY_OF_ANASTASIA, TOLD } from "../client/src/data/anastasia";
import { sourceName, writtenBy } from "../client/src/data/blogIndex";
import { blogPosts } from "../client/src/data/blogPosts";
import { editions, getEdition, readingMinutes, TERMS } from "../client/src/data/books";
import { COUPLES } from "../client/src/data/couples";
import { SOURCES } from "../client/src/data/facts";
import { GAMES, ROLES, VOYAGE } from "../client/src/data/roles";
import { BLUEPRINT, CARDS, PDF, SHELVES, TOOLKIT } from "../client/src/data/toolkit";
import { games } from "../client/src/components/games/gamesData";
import { GUILD } from "../client/src/components/games/guildWords";
import { characters } from "../client/src/components/quest/questData";
import { films, PINNED } from "../client/src/components/reel/films";
import { FORMATS, SHORT_BIO, STAGE_TALK, TALKS } from "../client/src/components/speaking/speakerData";
import { CHAPTERS, SEEDS_FILMS, STORY, STORY_END, type Paragraph } from "../client/src/data/story";
import { inline, readPiece, type Inline, type Piece } from "../client/src/lib/blogHeadings";
import { PAUSE } from "../client/src/lib/bookImage";
import { HEADINGS, sayingIn } from "../client/src/lib/bookPages";
import { VILLAGE_OS_HOME } from "../shared/llmsCopy";
import { DOOR, SPACE } from "../shared/wedding/copy";

export const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const h = (n: 1 | 2 | 3, s: string) => `<h${n}>${esc(s)}</h${n}>`;
const p = (s: string) => `<p>${esc(s)}</p>`;
const a = (href: string, s: string) => `<a href="${esc(href)}">${esc(s)}</a>`;
const ul = (items: string[]) => `<ul>${items.map((i) => `<li>${i}</li>`).join("")}</ul>`;

/** the pages people look for, linked from every page */
const NAV: Array<[string, string]> = [
  ["/", "The trail"],
  ["/games", "Games"],
  ["/space", "Space of Love"],
  ["/speaking", "Speaking"],
  ["/journey", "Story"],
  ["/reel", "Media"],
  ["/blog", "Writings"],
  ["/book", "The Book"],
  ["/resources", "Toolkit"],
  ["/work-with-me", "Work with me"],
  ["/couples", "For couples"],
  ["/roles", "Open roles"],
  ["/contact", "Write to me"],
  ["/sources", "Sources"],
  ["/anastasia", "Anastasia"],
];

const run = (parts: Inline[]): string =>
  parts
    .map((x) => {
      if (x.kind === "text") return esc(x.text);
      if (x.kind === "br") return "<br />";
      if (x.kind === "link") return `<a href="${esc(x.href)}">${run(x.children)}</a>`;
      return `<${x.kind}>${run(x.children)}</${x.kind}>`;
    })
    .join("");

/** a post's or the book's text: bold, slanted and linked words, everything else as plain words */
export const inlineHtml = (text: string): string => run(inline(text));

const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { timeZone: "UTC", year: "numeric", month: "long", day: "numeric" });

/** one piece of a post, the way the page draws it */
function pieceHtml(x: Piece): string {
  switch (x.kind) {
    case "heading":
      return `<h${x.level}>${inlineHtml(x.text)}</h${x.level}>`;
    case "para":
      // a line of ours, where a picture is missing, is small print: never taken for his own words
      return x.opens === "note" ? `<p><small>${inlineHtml(x.text)}</small></p>` : `<p>${inlineHtml(x.text)}</p>`;
    case "quote":
      return `<blockquote>${x.paras.map((q) => `<p>${inlineHtml(q)}</p>`).join("")}${x.by ? `<p>${inlineHtml(x.by)}</p>` : ""}</blockquote>`;
    case "list": {
      const items = x.items.map((i) => `<li>${inlineHtml(i)}</li>`).join("");
      return x.ordered ? `<ol${x.start === 1 ? "" : ` start="${x.start}"`}>${items}</ol>` : `<ul>${items}</ul>`;
    }
    case "table":
      return `<table>${x.rows.map(([name, ...row]) => `<tr><th scope="row">${inlineHtml(name)}</th>${row.map((c) => `<td>${inlineHtml(c)}</td>`).join("")}</tr>`).join("")}</table>`;
    case "film":
      return `<p>${a(`https://www.youtube.com/watch?v=${x.id}`, x.caption || "Watch the video")}</p>`;
    case "pause":
      return "<hr />";
  }
}

/** every word of a post, in order (the feed carries it whole) */
export function postBody(slug: string): string | null {
  const it = blogPosts.find((b) => b.slug === slug);
  if (!it) return null;
  const more = it.cut ? `<p>My copy stops here. ${a(it.sourceUrl, `The rest is on ${sourceName[it.source]}`)}, for its members.</p>` : "";
  return (it.subtitle ? `<p><em>${esc(it.subtitle)}</em></p>` : "") + readPiece(it.content, it.title).map(pieceHtml).join("") + more;
}

/** a whole post: its title, date, lead and words */
function post(slug: string): string | null {
  const it = blogPosts.find((b) => b.slug === slug);
  if (!it) return null;
  return `<article>${h(1, it.title)}<p>By ${esc(writtenBy(it))}, <time datetime="${esc(it.date)}">${day(it.date)}</time></p>${p(it.excerpt)}${postBody(slug)}</article>`;
}

/** a paragraph of the story, with the links it carries */
const storyWords = (x: Paragraph) => `<p>${typeof x === "string" ? esc(x) : x.map((w) => (typeof w === "string" ? esc(w) : a(w.href, w.text))).join("")}</p>`;

/** the whole story, chapter by chapter */
const story = () =>
  h(1, STORY.title.join(" ")) +
  p(STORY.lede) +
  p(STORY.intro) +
  CHAPTERS.map(
    (c, i) =>
      h(2, c.title) +
      p(`Level ${i + 1}. ${c.era}. ${c.period}.`) +
      c.paragraphs.map(storyWords).join("") +
      (c.id === "seeds" ? ul(SEEDS_FILMS.map((f) => a(`https://www.youtube.com/watch?v=${f.id}`, f.title))) : "") +
      (c.links.length + c.posts.length ? ul([...c.links.map((l) => a(l.href, l.label)), ...c.posts.map((x) => `${esc(x.year)}: ${a(x.href, x.title)}`)]) : ""),
  ).join("") +
  h(2, STORY_END.title.join(" ")) +
  p(STORY_END.line);

/** a paragraph of the book: words, a pause between two scenes, a heading, or a saying at its front */
function bookPara(x: string): string {
  if (x === PAUSE) return "<hr />";
  if (HEADINGS.has(x)) return h(3, x);
  const saying = sayingIn(x);
  return saying ? `<blockquote><p>${inlineHtml(saying)}</p></blockquote>` : `<p>${inlineHtml(x)}</p>`;
}

/** a whole edition of the book, chapter by chapter */
function book(slug: string): string | null {
  const ed = getEdition(slug);
  if (!ed) return null;
  if (ed.status !== "published") return h(1, ed.title) + p(ed.description) + (ed.withheldNote ? p(ed.withheldNote) : "");
  return `<article>${h(1, ed.title)}<p>${esc(ed.subtitle)}, by Rye (Rieki) Cordon. ${esc(TERMS)}</p>${ed.spreads
    .map((s) => h(2, s.title) + s.paragraphs.map(bookPara).join(""))
    .join("")}</article>`;
}

const gameList = () =>
  games
    .map((g) => h(2, g.name) + p(g.tagline) + p(g.blurb) + ul(g.links.map((l) => a(l.href, l.label))))
    .join("");

/** in a list of the writings, the one he wrote with somebody names them both */
const credit = (b: { with?: string }) => (b.with ? `, by ${esc(writtenBy(b))}` : "");

const PAGES: Record<string, () => string> = {
  "/": () =>
    h(1, "Earth is a multiplayer game.") +
    p("Let's design one worth playing, built on love, truth and freedom.") +
    p(
      "I'm Rye (Rieki) Cordon. I help people design villages, and the games those villages use to share their money, decisions and work: economic, governance and financial games that real people play to grow real villages.",
    ) +
    h(2, "The games I'm playing right now") +
    gameList() +
    h(2, "Ways to work with me") +
    ul(characters.map((c) => `${a(`/contact?path=${c.id}`, c.name)}: ${esc(c.blurb)}`)),
  "/journey": story,
  "/games": () => h(1, "Villages, ships and the engine underneath.") + p("Economic, governance and financial games that people play for real, to live in a civilization built on love, truth and freedom.") + gameList() + h(2, GUILD.name) + p(`A small game to play right on this page. ${GUILD.line} ${GUILD.about}`),
  "/roles": () =>
    h(1, "Find the role that's yours.") +
    p("Every game I'm building needs players: a village in Costa Rica, a regenerative pirate ship in Cascadia, a civic game played across bioregions, and the open engine underneath them all.") +
    ROLES.map((r) => h(2, r.title) + p(`${GAMES[r.game].name}. ${r.body}`) + `<p>${a(r.href, r.action)}</p>`).join("") +
    h(2, VOYAGE.title) +
    p(VOYAGE.body) +
    `<p>${a(VOYAGE.href, VOYAGE.action)}</p>`,
  "/speaking": () =>
    h(1, "Bring me to your stage.") +
    p(SHORT_BIO) +
    p("I speak about governance, coordination, and how to design infinite Games for whatever beautiful thing you're trying to coordinate humans to do.") +
    h(2, "What I speak about") +
    TALKS.map((t) => h(3, t.title) + p(t.description)).join("") +
    h(2, "Formats") +
    ul(FORMATS.map((f) => `${esc(f.name)}, ${esc(f.time)}. ${esc(f.line)}`)) +
    `<p>${a(`https://www.youtube.com/watch?v=${STAGE_TALK.youtubeId}`, `Watch ${STAGE_TALK.title}, ${STAGE_TALK.place}`)}</p>` +
    `<p>${a("/contact?path=stage", "Book me to speak")}</p>`,
  "/work-with-me": () =>
    h(1, "Six ways to work and play with me") +
    characters.map((c) => h(2, `${c.name}: ${c.calling}`) + p(c.blurb) + (c.tags.length ? p(c.tags.join(". ")) : "")).join("") +
    `<p>${a("/contact", "Start a conversation")}</p>`,
  "/couples": () =>
    h(1, COUPLES.title.join(" ")) +
    p(COUPLES.lede) +
    p(COUPLES.hello) +
    p(COUPLES.source) +
    h(2, COUPLES.getTitle) +
    COUPLES.get.map((g) => h(3, g.title) + p(g.text)).join("") +
    h(2, COUPLES.stepsTitle) +
    p(COUPLES.stepsLead) +
    ul(COUPLES.steps.map((s) => `${esc(s.title)}. ${esc(COUPLES.sides[0])}: ${esc(s.rye)}. ${esc(COUPLES.sides[1])}: ${esc(s.maggie)}.`)) +
    COUPLES.who.map((w) => h(2, w.name) + p(w.text)).join("") +
    p(COUPLES.clergy) +
    h(2, COUPLES.priceTitle) +
    p(`From ${COUPLES.offer.from}, ${COUPLES.offer.length} for each couple.`) +
    p(COUPLES.priceText) +
    p(COUPLES.free) +
    h(2, COUPLES.faqTitle) +
    COUPLES.faq.map((f) => h(3, f.q) + p(f.a)).join("") +
    `<p>${a("/contact?path=couple", COUPLES.ask)}</p>`,
  "/contact": () =>
    h(1, "Write to me, or talk.") +
    p("Pick what it's about and I'll ask you two or three questions, by voice or in writing. I listen to every voice note myself.") +
    ul(characters.map((c) => `${a(`/contact?path=${c.id}`, c.calling)}: ${esc(c.blurb)}`)) +
    `<p>Or write to ${a("mailto:rieki@pm.me", "rieki@pm.me")}.</p>`,
  "/blog": () =>
    h(1, "A decade of thinking in public.") +
    p("Essays and short notes on regenerative economics, village design, governance and health.") +
    ul(
      [...blogPosts]
        .sort((x, y) => y.date.localeCompare(x.date))
        .map((b) => `${a(`/blog/${b.slug}`, b.title)}${credit(b)}, <time datetime="${esc(b.date)}">${day(b.date)}</time>. ${esc(b.excerpt)}`),
    ),
  "/book": () =>
    h(1, "A day in a village that works.") +
    p(`A Day in the Life of a ReGen NeighborGood: one full day, sunrise to fire. ${TERMS}`) +
    ul(
      editions.map((e) =>
        e.status === "published"
          ? `${a(`/book/${e.slug}`, `${e.title}, ${e.subtitle.toLowerCase()}`)}, ${readingMinutes(e)} minutes. ${esc(e.description)}`
          : `${esc(e.title)}. ${esc(e.description)}`,
      ),
    ),
  "/reel": () =>
    h(1, "Media") +
    p("My latest videos, alongside everything I've written.") +
    h(2, "Videos") +
    ul([PINNED, ...films].map((f) => `${a(f.url, f.title)}, ${f.minutes} minutes, <time datetime="${esc(f.publishedAt.slice(0, 10))}">${day(f.publishedAt)}</time>.${f.caption ? ` ${esc(f.caption)}` : ""}`)) +
    h(2, "Writings") +
    ul(blogPosts.map((b) => a(`/blog/${b.slug}`, b.title) + credit(b))),
  "/resources": () =>
    h(1, TOOLKIT.title.join(" ")) +
    p(TOOLKIT.lede) +
    p(TOOLKIT.intro) +
    h(2, BLUEPRINT.title) +
    p(BLUEPRINT.about) +
    `<p>${a("/blog/neighbourgood-blueprint", "Read the short version")}, ${a(`${PDF}/${BLUEPRINT.file}.pdf`, "download the whole Blueprint")}</p>` +
    SHELVES.map(
      (s) =>
        h(2, s.name) +
        p(s.note) +
        CARDS.filter((c) => c.shelf === s.id)
          .map((c) => h(3, c.title) + `<p>${inlineHtml(c.about)}</p>` + `<p>${a(c.href, c.action)}${c.also ? `, ${a(c.also.href, c.also.label)}` : ""}</p>`)
          .join(""),
    ).join(""),
  "/anastasia": () =>
    h(1, TOLD.title.join(" ")) + p(TOLD.lede) + `<p>${inlineHtml(TOLD.intro)}</p>` + readPiece(STORY_OF_ANASTASIA, "").map(pieceHtml).join("") + h(2, "The books, by Vladimir Megré") + `<ol>${BOOKS.map((b) => `<li>${esc(b)}</li>`).join("")}</ol>` + READ_THEM.about.map(p).join("") + `<p>${a(READ_THEM.href, READ_THEM.action)}</p>`,
  "/sources": () =>
    h(1, "The numbers, and where they live.") +
    SOURCES.map((s) => h(2, s.claim) + p(s.detail) + (s.href ? `<p>${a(s.href, s.where)}</p>` : p(s.where))).join(""),
  "/space": () => h(1, SPACE.title) + p(`${SPACE.eyebrow}. ${SPACE.lead}`) + `<p>${a("/games/wedding", "The wedding rite")}, ${a("/space/library", "the shared library")}</p>`,
  "/games/wedding": () => h(1, DOOR.title) + p(DOOR.lead) + `<p>${a("/space", "Space of Love")}</p>`,
};

/** More pages whose words live in a data module of their own register here (see the end of this file). */
export const morePages = PAGES;

const nav = `<nav aria-label="Pages">${ul(NAV.map(([href, label]) => a(href, label)))}</nav>`;
const kept = new Map<string, string>();

/** a page that speaks of Village OS says whose it is and leads there, unless its own words already do */
const whoseVillageOs = (body: string) =>
  body.includes("Village OS") && !body.includes("Village OS by ReGen Civics") && !body.includes(`href="${VILLAGE_OS_HOME}"`)
    ? body + `<p>${a(VILLAGE_OS_HOME, "Village OS by ReGen Civics")}</p>`
    : body;

/**
 * The words of one public page, or a short line for a page that has none here.
 * `fallback` is that page's title and description.
 */
export function plainPage(pathname: string, fallback: { title: string; description: string }): string {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  const hit = kept.get(path);
  if (hit) return hit;
  const slug = (re: RegExp) => path.match(re)?.[1];
  const s = slug(/^\/blog\/([\w-]+)$/);
  const b = slug(/^\/book\/([\w-]+)$/);
  const body = (s && post(s)) || (b && book(b)) || (Object.hasOwn(PAGES, path) ? whoseVillageOs(PAGES[path]()) : undefined);
  const html = (body ?? h(1, fallback.title.replace(/\s*[|·]\s*(multiplayer\.earth|Space of Love)\s*$/, "")) + p(fallback.description)) + nav;
  // only real pages are remembered, each under its one address: made-up ones, and one page spelled a thousand ways, must not grow the memory
  if (body) kept.set(path, html);
  return html;
}
