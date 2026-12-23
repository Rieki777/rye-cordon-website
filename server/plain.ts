/*
 * Every public page in plain HTML, for whoever reads without JavaScript:
 * search engines, link previews, reader modes, an old phone. The words come
 * from the same data the app draws from, so the two can't drift apart. The
 * server writes them into the page under the painted first frame
 * (client/index.html), and the app takes their place as soon as it starts.
 */

import { blogPosts } from "../client/src/data/blogPosts";
import { editions, getEdition, readingMinutes } from "../client/src/data/books";
import { SOURCES } from "../client/src/data/facts";
import { GAMES, ROLES } from "../client/src/data/roles";
import { games } from "../client/src/components/games/gamesData";
import { characters } from "../client/src/components/quest/questData";
import { SHORT_BIO, TALKS } from "../client/src/components/speaking/speakerData";
import { blockHeading, headingLevels, postBlocks } from "../client/src/lib/blogHeadings";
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
  ["/book", "The free book"],
  ["/resources", "Toolkit"],
  ["/work-with-me", "Work with me"],
  ["/roles", "Open roles"],
  ["/contact", "Write to me"],
  ["/sources", "Sources"],
  ["/anastasia", "Anastasia"],
];

/** one run of a post's or the book's text: bold, italic and links, everything else as plain words */
export function inlineHtml(text: string): string {
  return esc(text)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[\s(])[*_]([^*_\n]+)[*_](?=[\s).,;:!?]|$)/g, "$1<em>$2</em>")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+|\/[^)\s]*)\)/g, '<a href="$2">$1</a>')
    .replace(/\[([^\]]+)\]\(\s*\)/g, "$1")
    .replace(/\n/g, "<br />");
}

const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { timeZone: "UTC", year: "numeric", month: "long", day: "numeric" });

/** every paragraph of a post, in order (the feed carries it whole) */
export function postBody(slug: string): string | null {
  const it = blogPosts.find((b) => b.slug === slug);
  if (!it) return null;
  const blocks = postBlocks(it.content);
  const levels = headingLevels(blocks);
  return blocks.map((b, i) => {
    const t = b.trim();
    const heading = blockHeading(t, blocks[i + 1]);
    if (heading) return `<h${levels[i] ?? 2}>${inlineHtml(heading.text)}</h${levels[i] ?? 2}>`;
    const film = t.match(/^\[youtube:([\w-]+)\]\s*(.*)$/);
    if (film) return `<p><a href="https://www.youtube.com/watch?v=${esc(film[1])}">${esc(film[2] || "Watch the video")}</a></p>`;
    if (/^[>"]/.test(t)) return `<blockquote>${inlineHtml(t.replace(/^[>"]+\s*/, "").replace(/["\u201d]+$/, ""))}</blockquote>`;
    return `<p>${inlineHtml(t)}</p>`;
  }).join("");
}

/** a whole post: its title, date, lead and words */
function post(slug: string): string | null {
  const it = blogPosts.find((b) => b.slug === slug);
  if (!it) return null;
  return `<article>${h(1, it.title)}<p>By Rye (Rieki) Cordon, <time datetime="${esc(it.date)}">${day(it.date)}</time></p>${p(it.excerpt)}${postBody(slug)}</article>`;
}

/** a whole edition of the book, chapter by chapter */
function book(slug: string): string | null {
  const ed = getEdition(slug);
  if (!ed) return null;
  if (ed.status !== "published") return h(1, ed.title) + p(ed.description) + (ed.withheldNote ? p(ed.withheldNote) : "");
  return `<article>${h(1, ed.title)}<p>${esc(ed.subtitle)}, by Rye (Rieki) Cordon. Free to read.</p>${ed.spreads
    .map((s) => h(2, s.title) + s.paragraphs.map((x) => `<p>${inlineHtml(x)}</p>`).join(""))
    .join("")}</article>`;
}

const gameList = () =>
  games
    .map((g) => h(2, g.name) + p(g.tagline) + p(g.blurb) + ul(g.links.map((l) => a(l.href, l.label))))
    .join("");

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
  "/games": () => h(1, "Villages, ships and the engine underneath.") + p("Economic, governance and financial games that people play for real, to live in a civilization built on love, truth and freedom.") + gameList(),
  "/roles": () =>
    h(1, "Explore open roles") +
    p("Every game I'm building needs players: a village in Costa Rica, a regenerative pirate ship in Cascadia, a civic game played across bioregions, and the open engine underneath them all.") +
    ROLES.map((r) => h(2, r.title) + p(`${GAMES[r.game].name}. ${r.body}`) + `<p>${a(r.href, "See this role")}</p>`).join(""),
  "/speaking": () =>
    h(1, "Bring me to your stage") +
    p(SHORT_BIO) +
    p("I speak about governance, coordination, and how to design infinite Games for whatever beautiful thing you're trying to coordinate humans to do.") +
    h(2, "What I speak about") +
    TALKS.map((t) => h(3, t.title) + p(t.description)).join("") +
    `<p>${a("/contact?path=stage", "Book me to speak")}</p>`,
  "/work-with-me": () =>
    h(1, "Work with me") +
    characters.map((c) => h(2, `${c.name}: ${c.calling}`) + p(c.blurb) + (c.tags.length ? p(c.tags.join(". ")) : "")).join("") +
    `<p>${a("/contact", "Start a conversation")}</p>`,
  "/contact": () =>
    h(1, "Write to me, or talk") +
    p("Pick what it's about and I'll ask you two or three questions, by voice or in writing. I listen to every voice note myself.") +
    ul(characters.map((c) => `${a(`/contact?path=${c.id}`, c.calling)}: ${esc(c.blurb)}`)) +
    `<p>Or write to ${a("mailto:rieki@pm.me", "rieki@pm.me")}.</p>`,
  "/blog": () =>
    h(1, "Writings by Rye Cordon") +
    p("Essays and dispatches on regenerative economics, village design, governance, and health.") +
    ul(
      [...blogPosts]
        .sort((x, y) => y.date.localeCompare(x.date))
        .map((b) => `${a(`/blog/${b.slug}`, b.title)}, <time datetime="${esc(b.date)}">${day(b.date)}</time>. ${esc(b.excerpt)}`),
    ),
  "/book": () =>
    h(1, "A Day in the Life of a ReGen NeighborGood") +
    p("One full day inside a village designed for life. Free to read.") +
    ul(
      editions.map((e) =>
        e.status === "published"
          ? `${a(`/book/${e.slug}`, `${e.title}, ${e.subtitle.toLowerCase()}`)}, ${readingMinutes(e)} minutes. ${esc(e.description)}`
          : `${esc(e.title)}. ${esc(e.description)}`,
      ),
    ),
  "/reel": () =>
    h(1, "Talks, videos and writings") +
    p("My latest videos, alongside everything I've written.") +
    `<p>${a("https://www.youtube.com/watch?v=XkWgO7bLJxA", "Co-Creating a Global Renaissance, my talk at The Conscious Society in Ubud, Bali")}</p>` +
    ul(blogPosts.map((b) => a(`/blog/${b.slug}`, b.title))),
  "/sources": () =>
    h(1, "The numbers, and where they live") +
    SOURCES.map((s) => h(2, s.claim) + p(s.detail) + (s.href ? `<p>${a(s.href, s.where)}</p>` : p(s.where))).join(""),
  "/space": () => h(1, SPACE.title) + p(SPACE.lead) + `<p>${a("/games/wedding", "The wedding rite")}, ${a("/space/library", "the shared library")}</p>`,
  "/games/wedding": () => h(1, DOOR.title) + p(DOOR.lead) + `<p>${a("/space", "Space of Love")}</p>`,
};

/** More pages whose words live in a data module of their own register here (see the end of this file). */
export const morePages = PAGES;

const nav = `<nav aria-label="Pages">${ul(NAV.map(([href, label]) => a(href, label)))}</nav>`;
const kept = new Map<string, string>();

/**
 * The words of one public page, or a short line for a page that has none here.
 * `fallback` is that page's title and description.
 */
export function plainPage(pathname: string, fallback: { title: string; description: string }): string {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  const hit = kept.get(path);
  if (hit) return hit;
  const slug = (re: RegExp) => path.match(re)?.[1];
  const s = slug(/^\/blog\/([^/]+)$/);
  const b = slug(/^\/book\/([^/]+)$/);
  const body = (s && post(decodeURIComponent(s))) || (b && book(decodeURIComponent(b))) || PAGES[path]?.();
  const html = (body ?? h(1, fallback.title.replace(/\s*[|·]\s*(multiplayer\.earth|Space of Love)\s*$/, "")) + p(fallback.description)) + nav;
  // only real pages are remembered: a made-up address must not grow the memory
  if (body) kept.set(path, html);
  return html;
}
