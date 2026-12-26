/*
 * What other machines ask for: the sitemap (every public page, so a new
 * writing can't be forgotten), a feed of the writings for people who read in a
 * feed reader, and two plain accounts of the site for the assistants people
 * ask about it (server/llms.ts).
 */

import type { Express } from "express";
import { writtenBy } from "../client/src/data/blogIndex";
import { blogPosts } from "../client/src/data/blogPosts";
import { editions } from "../client/src/data/books";
import { SITE, publicPages } from "../shared/pageMeta";
import { llmsFullText, llmsText } from "./llms";
import { esc, postBody } from "./plain";

const newestFirst = () => [...blogPosts].sort((a, b) => b.date.localeCompare(a.date));

export function sitemapXml(): string {
  const pages = publicPages().map((p) => ({ loc: `${SITE}${p === "/" ? "/" : p}`, on: undefined as string | undefined }));
  const books = editions.filter((e) => e.status === "published").map((e) => ({ loc: `${SITE}/book/${e.slug}`, on: undefined as string | undefined }));
  const posts = newestFirst().map((b) => ({ loc: `${SITE}/blog/${b.slug}`, on: b.date }));
  // only the writings carry a date: a date that is only sometimes right is worse than none
  const urls = [...pages, ...books, ...posts].map((u) => `  <url><loc>${esc(u.loc)}</loc>${u.on ? `<lastmod>${esc(u.on)}</lastmod>` : ""}</url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`;
}

const cdata = (html: string) => `<![CDATA[${html.replace(/]]>/g, "]]&gt;")}]]>`;

export function feedXml(): string {
  const posts = newestFirst();
  const items = posts.map((b) => {
    const url = `${SITE}/blog/${b.slug}`;
    return `    <item>
      <title>${esc(b.title)}</title>
      <link>${url}</link>
      <guid isPermaLink="true">${url}</guid>
      <dc:creator>${esc(writtenBy(b))}</dc:creator>
      <pubDate>${new Date(b.date).toUTCString()}</pubDate>
      <description>${esc(b.excerpt)}</description>
      <content:encoded>${cdata(postBody(b.slug) ?? "")}</content:encoded>
    </item>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <channel>
    <title>Writings by Rye Cordon</title>
    <link>${SITE}/blog</link>
    <atom:link href="${SITE}/feed.xml" rel="self" type="application/rss+xml" />
    <description>Village economies, governance that works, regenerative money and health, from the field journal at multiplayer.earth.</description>
    <language>en</language>
    <lastBuildDate>${new Date(posts[0].date).toUTCString()}</lastBuildDate>
${items.join("\n")}
  </channel>
</rss>
`;
}

export function registerFeeds(app: Express) {
  let map: string | null = null;
  let feed: string | null = null;
  app.get("/sitemap.xml", (_req, res) => {
    res.set("Cache-Control", "public, max-age=3600").type("application/xml").send((map ??= sitemapXml()));
  });
  app.get("/feed.xml", (_req, res) => {
    res.set("Cache-Control", "public, max-age=3600").type("application/rss+xml").send((feed ??= feedXml()));
  });
  let llms: string | null = null;
  let llmsFull: string | null = null;
  app.get("/llms.txt", (_req, res) => {
    res.set("Cache-Control", "public, max-age=3600").type("text/plain; charset=utf-8").send((llms ??= llmsText()));
  });
  app.get("/llms-full.txt", (_req, res) => {
    res.set("Cache-Control", "public, max-age=3600").type("text/plain; charset=utf-8").send((llmsFull ??= llmsFullText()));
  });
  app.get(["/feed", "/rss", "/rss.xml", "/blog/feed.xml", "/blog/feed"], (_req, res) => res.redirect(301, "/feed.xml"));
}
