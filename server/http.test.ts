import { describe, expect, it } from "vitest";
import {
  isRealPage,
  isWeddingPage,
  WEDDING_PAGE_HEADERS,
  weddingHead,
  notFoundHead,
  SECURITY_HEADERS,
  staticCacheControl,
  wwwRedirectTarget,
  caseRedirectTarget,
  isPrivatePage,
  tidyTarget,
} from "./_core/http";
import { readFileSync } from "fs";
import path from "path";
import { atWord, injectMeta, isAppRoute, longTitle, metaFor, OG_IMAGE, publicPages } from "../shared/pageMeta";
import { getBlogPostBySlug, blogPosts } from "../client/src/data/blogPosts";
import { getEdition, editions } from "../client/src/data/books";
import { sitemapXml, feedXml } from "./feeds";
import { jsonLdFor } from "./jsonLd";
import { SOURCES } from "../client/src/data/facts";
import { CHAPTERS, plainWords } from "../client/src/data/story";
import { TALKS } from "../client/src/components/speaking/speakerData";
import { esc, inlineHtml, plainPage, postBody } from "./plain";

const lookups = { blogPost: getBlogPostBySlug, bookEdition: getEdition };

describe("www to apex redirect", () => {
  it("sends www to the apex with path and query", () => {
    expect(wwwRedirectTarget("www.multiplayer.earth", "/blog?x=1")).toBe("https://multiplayer.earth/blog?x=1");
    expect(wwwRedirectTarget("WWW.multiplayer.earth", "/")).toBe("https://multiplayer.earth/");
  });
  it("leaves the apex and other hosts alone", () => {
    expect(wwwRedirectTarget("multiplayer.earth", "/")).toBeNull();
    expect(wwwRedirectTarget("localhost:3000", "/")).toBeNull();
    expect(wwwRedirectTarget(undefined, "/")).toBeNull();
  });
});

describe("static cache lifetimes", () => {
  it("fingerprinted assets are immutable for a year", () => {
    expect(staticCacheControl("/app/dist/public/assets/index-abc123.js")).toBe("public, max-age=31536000, immutable");
    expect(staticCacheControl("C:\\app\\dist\\public\\assets\\index-abc.css")).toContain("immutable");
  });
  it("fonts, and files asked for with a version, are kept for a year too", () => {
    expect(staticCacheControl("/app/dist/public/fonts/newsreader-3.woff2")).toContain("immutable");
    expect(staticCacheControl("/app/dist/public/images/paintings/golden-full.avif", "/images/paintings/golden-full.avif?v=lum1")).toContain("immutable");
    expect(staticCacheControl("/app/dist/public/images/x.webp", "/images/x.webp?view=1")).toBe("public, max-age=604800");
  });
  it("other files keep for a week, HTML always revalidates", () => {
    expect(staticCacheControl("/app/dist/public/images/og-village.jpg")).toBe("public, max-age=604800");
    expect(staticCacheControl("/app/dist/public/index.html")).toBe("no-cache");
  });
});

describe("real pages and soft 404s", () => {
  it("known routes are real", () => {
    for (const p of ["/", "/games", "/space", "/space/", "/blog", "/book", "/roles", "/reel", "/work-with-me", "/speaking/", "/speaking/one-sheet"]) {
      expect(isRealPage(p, lookups), p).toBe(true);
    }
  });
  it("an existing blog post is real, an unknown one is not", () => {
    expect(isRealPage(`/blog/${blogPosts[0].slug}`, lookups)).toBe(true);
    expect(isRealPage(`/book/${editions[0].slug}`, lookups)).toBe(true);
    expect(isRealPage("/blog/nope", lookups)).toBe(false);
    expect(isRealPage("/book/nope", lookups)).toBe(false);
  });
  it("unknown paths are not real", () => {
    expect(isRealPage("/nope", lookups)).toBe(false);
    expect(isRealPage("/blog/a/b", lookups)).toBe(false);
  });
  it("the not-found head has noindex and no canonical", () => {
    const tpl = `<html><head><title>x</title><meta name="description" content="d" /></head></html>`;
    const html = notFoundHead(injectMeta(tpl, metaFor("/__not-found__", lookups)));
    expect(html).toContain(`<meta name="robots" content="noindex" />`);
    expect(html).not.toContain("canonical");
  });
});

describe("security headers", () => {
  it("covers the basics", () => {
    expect(SECURITY_HEADERS["X-Content-Type-Options"]).toBe("nosniff");
    expect(SECURITY_HEADERS["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
    expect(SECURITY_HEADERS["X-Frame-Options"]).toBe("SAMEORIGIN");
    expect(SECURITY_HEADERS["Strict-Transport-Security"]).toMatch(/max-age=\d+/);
  });
});

describe("the wedding rite's pages", () => {
  const lookups = {};
  it("knows the public door, the sample wedding and private weddings as real pages", () => {
    for (const p of ["/space", "/games/wedding", "/games/wedding/sample", "/games/wedding/sample/design", "/w", "/w/new", "/w/abc123XY_-/circle", "/w/abc123XY_-/circle/item01"]) {
      expect(isRealPage(p, lookups), p).toBe(true);
    }
    for (const p of ["/games/weddings", "/wedding", "/spaces", "/space/love", "/w/a/b/c/d", "/w/abc/Design"]) expect(isRealPage(p, lookups), p).toBe(false);
  });

  it("keeps private weddings out of search, caches and referrers, and leaves the door indexable", () => {
    expect(isWeddingPage("/w")).toBe(true);
    expect(isWeddingPage("/w/abc/design")).toBe(true);
    expect(isWeddingPage("/games/wedding")).toBe(false);
    expect(isWeddingPage("/space")).toBe(false);
    expect(isWeddingPage("/work-with-me")).toBe(false);
    expect(WEDDING_PAGE_HEADERS["X-Robots-Tag"]).toContain("noindex");
    expect(WEDDING_PAGE_HEADERS["Referrer-Policy"]).toBe("no-referrer");
    expect(WEDDING_PAGE_HEADERS["Cache-Control"]).toBe("no-store");
    const html = weddingHead(`<head><title>x</title>\n    <link rel="canonical" href="https://multiplayer.earth/w" /></head>`);
    expect(html).toContain(`<meta name="robots" content="noindex, nofollow, noarchive" />`);
    expect(html).not.toContain("canonical");
  });

  it("says nothing about a couple in a private wedding's page title", () => {
    const meta = metaFor("/w/abc123/design");
    expect(meta.title).toBe("A private Space of Love · multiplayer.earth");
    expect(meta.title).not.toMatch(/wedding/i);
    expect(metaFor("/games/wedding/sample/day").title).toBe("The wedding rite · Space of Love");
  });

  it("gives /space its own title and description, and lists it in the sitemap", () => {
    const meta = metaFor("/space");
    expect(meta.title).toBe("Space of Love: wedding and land designer · multiplayer.earth");
    expect(meta.description).toContain("land you will love for life");
    expect(meta.canonical).toBe("https://multiplayer.earth/space");
    expect(metaFor("/space/").canonical).toBe("https://multiplayer.earth/space");
    expect(isWeddingPage("/space")).toBe(false);
    const sitemap = sitemapXml();
    expect(sitemap).toContain("<loc>https://multiplayer.earth/space</loc>");
  });

  it("keeps a private Space of Love out of search engines and referrers, and says nothing of the design", () => {
    const tpl = `<html><head><title>x</title><meta name="description" content="d" /></head></html>`;
    const html = weddingHead(injectMeta(tpl, metaFor("/w/abc123/place")));
    expect(html).toContain(`<meta name="robots" content="noindex, nofollow, noarchive" />`);
    expect(html).toContain("<title>A private Space of Love · multiplayer.earth</title>");
    expect(html).not.toContain("canonical");
    expect(WEDDING_PAGE_HEADERS["Referrer-Policy"]).toBe("no-referrer");
  });
});

describe("the commons' public pages", () => {
  const lookups = {};
  const id = "Ab3-xY_9kLmN";

  it("knows the library and a shared design as real pages, and nothing near them", () => {
    for (const p of ["/space/library", "/space/library/", `/space/d/${id}`, `/space/d/${id}/`]) expect(isRealPage(p, lookups), p).toBe(true);
    for (const p of ["/space/d", "/space/d/short", `/space/d/${id}x`, `/space/d/${id}/more`, "/space/libraries", "/space/library/x", "/space/love"]) expect(isRealPage(p, lookups), p).toBe(false);
  });

  it("gives the library its own title, and lists it in the sitemap", () => {
    const meta = metaFor("/space/library");
    expect(meta.title).toBe("The shared library · Space of Love");
    expect(meta.canonical).toBe("https://multiplayer.earth/space/library");
    expect(metaFor("/space/library/").canonical).toBe("https://multiplayer.earth/space/library");
    const sitemap = sitemapXml();
    expect(sitemap).toContain("<loc>https://multiplayer.earth/space/library</loc>");
  });

  it("titles a shared design by its own title when it is known, and plainly when it is not", () => {
    const known = metaFor(`/space/d/${id}`, { sharedDesign: () => ({ title: "Hill Farm food forest", about: "Our first year on the hill." }) });
    expect(known.title).toBe("Hill Farm food forest · Space of Love");
    expect(known.description).toContain("Our first year on the hill.");
    expect(known.description).toContain("Space of Love");
    expect(known.canonical).toBe(`https://multiplayer.earth/space/d/${id}`);
    const unknown = metaFor(`/space/d/${id}`);
    expect(unknown.title).toBe("A shared design · Space of Love");
    expect(unknown.canonical).toBe(`https://multiplayer.earth/space/d/${id}`);
  });

  it("treats them as public, indexable pages, never as private wedding pages", () => {
    for (const p of ["/space/library", `/space/d/${id}`]) {
      expect(isWeddingPage(p), p).toBe(false);
    }
    // and the private pages stay private
    expect(isWeddingPage("/w")).toBe(true);
    expect(isWeddingPage("/w/abc123XY_-/design")).toBe(true);
    expect(metaFor("/w/abc123XY_-/design").title).toBe("A private Space of Love · multiplayer.earth");
  });

  it("knows the app's pages, where the site's Back to top button stays away", () => {
    for (const p of ["/w/abc123XY_-/design", "/w/new", "/space", "/space/library", `/space/d/${id}`, "/games/wedding", "/games/wedding/sample/design"]) expect(isAppRoute(p), p).toBe(true);
    for (const p of ["/", "/games", "/spaceship", "/w", "/blog/x", "/games/weddingx"]) expect(isAppRoute(p), p).toBe(false);
  });
});


describe("the page without JavaScript", () => {
  const template = readFileSync(path.resolve(import.meta.dirname, "../client/index.html"), "utf8");
  const served = (p: string) => {
    const meta = metaFor(p, lookups);
    return injectMeta(template, meta, { words: plainPage(p, meta), jsonLd: jsonLdFor(p, meta) });
  };

  it("carries each page's own words, with one h1, and links to the other pages", () => {
    for (const p of ["/", "/games", "/roles", "/speaking", "/work-with-me", "/contact", "/blog", "/book", "/reel", "/sources", "/space", "/games/wedding", "/journey", "/resources", "/anastasia"]) {
      const html = served(p);
      const words = html.slice(html.indexOf('<div class="words">'), html.indexOf("<script type=\"module\""));
      expect(words.match(/<h1>/g)?.length, p).toBe(1);
      expect(words, p).toContain('<a href="/work-with-me">');
    }
    expect(served("/")).toContain("<h1>Earth is a multiplayer game.</h1>");
    // the small game on /games is named there too, in the words its chapter shows
    expect(served("/games")).toContain("<h2>Guild Builder</h2>");
    for (const p of ["/roles", "/work-with-me", "/contact"]) expect(served(p), p).toContain('<a href="https://regencivics.earth/village-os">Village OS by ReGen Civics</a>');
    // the couples' page says its price, that the app is free, and where the inspiration comes from
    for (const s of ["US$33,000", "is free, with or without us", "inspired by the Vedic wedding rites described in the Ringing Cedars books"]) expect(served("/couples")).toContain(s);
  });

  it("names Rye as the author of every page, and what he builds today", () => {
    for (const p of ["/", ...blogPosts.map((b) => `/blog/${b.slug}`)]) expect(served(p), p).toMatch(/<meta name="author" content="Rye Cordon[^"]*" \/>/);
    const rye = JSON.parse(jsonLdFor("/", metaFor("/", lookups))!)["@graph"].find((n: { "@type": string }) => n["@type"] === "Person");
    expect(rye.worksFor.map((o: { name: string }) => o.name)).toEqual(["ReGen Civics", "Amora"]);
    expect(served("/blog/pledge-global-regeneration")).toContain('<meta name="author" content="Rye Cordon and Franz Josef Allmayer" />');
  });

  it("holds every post whole, down to its last words, and every chapter of the book", () => {
    const plain = (s: string) => s.replace(/<[^>]+>/g, " ").replace(/&(?:amp|quot|lt|gt);/g, " ").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    for (const post of blogPosts) {
      const last = plain(inlineHtml(post.content.trim().split("\n\n").at(-1)!.replace(/^#+ /, ""))).split(" ").slice(-6).join(" ");
      expect(plain(served(`/blog/${post.slug}`)), post.slug).toContain(last);
    }
    // the first line of a post that moved into its subtitle is still there, for readers and for the feed
    for (const post of blogPosts.filter((x) => x.subtitle)) {
      expect(plain(served(`/blog/${post.slug}`)), post.slug).toContain(plain(inlineHtml(post.subtitle!)));
      expect(feedXml(), post.slug).toContain(esc(post.subtitle!));
    }
    for (const e of editions.filter((x) => x.status === "published")) {
      const html = served(`/book/${e.slug}`);
      expect((html.match(/<h2>/g) ?? []).length, e.slug).toBe(e.spreads.length);
    }
  });

  it("tells the whole story on /journey, every chapter and paragraph", () => {
    const html = served("/journey");
    for (const c of CHAPTERS) {
      expect(html, c.id).toContain(`<h2>${esc(c.title)}</h2>`);
      for (const x of c.paragraphs) expect(html.replace(/<\/?a[^>]*>/g, ""), c.id).toContain(esc(plainWords(x)));
      // the year beside a piece he wrote is the year it was published
      for (const x of c.posts) expect(blogPosts.find((b) => `/blog/${b.slug}` === x.href)?.date.slice(0, 4), x.href).toBe(x.year);
    }
  });

  it("writes a list as a list, and a quotation with who said it", () => {
    const all = blogPosts.map((x) => postBody(x.slug)).join("");
    expect(all).toMatch(/<ul><li>/);
    expect(all).toMatch(/<ol><li>/);
    expect(all).toMatch(/<blockquote><p>/);
    expect(all).not.toMatch(/<p>\s*(?:- |\d+\. )/);
  });

  it("writes text as text: nothing in a post can open a tag or close the data block", () => {
    expect(inlineHtml('<img src=x onerror="a()"> **bold** [a](https://x.y) [b](javascript:alert(1))')).toBe(
      '&lt;img src=x onerror=&quot;a()&quot;&gt; <strong>bold</strong> <a href="https://x.y">a</a> b)',
    );
    const ld = jsonLdFor(`/blog/${blogPosts[0].slug}`, { ...metaFor(`/blog/${blogPosts[0].slug}`, lookups), title: "</script><b>" })!;
    expect(ld).not.toContain("<");
    expect(JSON.parse(ld)["@graph"].length).toBeGreaterThan(3);
  });

  it("says what each page is: a piece he wrote, a book, his own page, and nothing at all for a missing one", () => {
    const types = (p: string) => JSON.parse(jsonLdFor(p, metaFor(p, lookups)) ?? '{"@graph":[]}')["@graph"].map((n: { "@type": string }) => n["@type"]);
    expect(types(`/blog/${blogPosts[0].slug}`)).toContain("Article");
    expect(types("/book/neighborgood")).toContain("Book");
    expect(types("/journey")).toContain("ProfilePage");
    expect(types("/__not-found__")).toEqual([]);
    expect(served(`/blog/${blogPosts[0].slug}`)).toContain('<meta property="og:type" content="article"');
  });

  it("sends every source to a part of a page that is really there", () => {
    const parts = new Set([...TALKS.map((t) => `/speaking#${t.id}`), "/speaking#long-bio", ...CHAPTERS.map((c) => `/journey#${c.id}`)]);
    const pointed = SOURCES.filter((s) => s.href?.startsWith("/") && s.href.includes("#"));
    expect(pointed.length).toBeGreaterThan(0);
    for (const s of pointed) expect(parts.has(s.href!), s.href).toBe(true);
  });

  it("credits a piece he wrote with somebody to both, everywhere a reader or a search engine looks", () => {
    const shared = blogPosts.filter((b) => b.with);
    expect(shared.map((b) => b.slug)).toEqual(["pledge-global-regeneration"]);
    for (const b of shared) {
      const both = `Rye (Rieki) Cordon and ${b.with}`;
      expect(served(`/blog/${b.slug}`)).toContain(`<p>By ${both}, <time`);
      // two persons, and Rye is the one the whole site means
      const article = JSON.parse(jsonLdFor(`/blog/${b.slug}`, metaFor(`/blog/${b.slug}`, lookups))!)["@graph"].find((n: { "@type": string }) => n["@type"] === "Article");
      expect(article.author).toEqual([{ "@id": "https://multiplayer.earth/#rye-cordon" }, { "@type": "Person", name: b.with }]);
      expect(feedXml()).toContain(`<dc:creator>${both}</dc:creator>`);
      for (const list of ["/blog", "/reel"]) expect(served(list), list).toContain(`<a href="/blog/${b.slug}">${esc(b.title)}</a>, by ${both}`);
    }
    // every other piece is his alone
    const alone = blogPosts.find((b) => !b.with)!;
    expect(served(`/blog/${alone.slug}`)).toContain('"author":{"@id":"https://multiplayer.earth/#rye-cordon"}');
    expect(feedXml().match(/<dc:creator>Rye \(Rieki\) Cordon<\/dc:creator>/g)).toHaveLength(blogPosts.length - shared.length);
  });

  it("sets a line of ours apart from his words, and gives his chart its rows", () => {
    const onc = postBody("onc-new-coin")!;
    expect(onc).toMatch(/<p><small>A table stood here, from <a href="https:\/\/www\.coindesk\.com\/markets\/2014\/05\/25\/[^"]+">an article on CoinDesk<\/a>/);
    expect(onc).toContain('<tr><th scope="row">Living (L)</th><td>Living Resources</td><td>Soil, Plants, Water, Animals, Air, etc</td></tr>');
    // only the two that Medium keeps for its members still say that they stop
    for (const b of blogPosts) expect(postBody(b.slug)!.includes("My copy stops here."), b.slug).toBe(!!b.cut);
    expect(postBody("bitcoin-revolution")).toMatch(/<p>My copy stops here\. <a href="https:\/\/rieki\.medium\.com\/[^"]+">The rest is on Medium<\/a>, for its members\.<\/p>$/);
  });

  it("keeps a dollar sign in a title a dollar sign", () => {
    expect(injectMeta(template, { title: "US$21,000 $& $1", description: "$'", canonical: "https://multiplayer.earth/x" })).toContain("<title>US$21,000 $&amp; $1</title>");
  });
});

describe("the sitemap and the feed", () => {
  it("lists every public page, writing and readable book once, and nothing private", () => {
    const urls = [...sitemapXml().matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
    expect(new Set(urls).size).toBe(urls.length);
    for (const p of ["/", "/journey", "/speaking", "/roles", "/space", "/space/library", ...blogPosts.map((b) => `/blog/${b.slug}`), ...editions.filter((e) => e.status === "published").map((e) => `/book/${e.slug}`)]) expect(urls, p).toContain(p);
    for (const u of urls) {
      expect(isRealPage(u, lookups), u).toBe(true);
      expect(isPrivatePage(u), u).toBe(false);
    }
  });
  it("feeds every writing whole, newest first", () => {
    const xml = feedXml();
    expect(xml.match(/<item>/g)?.length).toBe(blogPosts.length);
    const dates = [...xml.matchAll(/<pubDate>([^<]+)/g)].map((m) => Date.parse(m[1]));
    expect([...dates].sort((x, y) => y - x)).toEqual(dates);
    expect(xml).not.toMatch(/<description>[^<]*&(?!amp;|quot;|lt;|gt;)/);
  });
});

describe("one tidy address for each page", () => {
  const to = (p: string) => tidyTarget(p, lookups);
  it("drops a slash at the end and lowers a capital in one step", () => {
    expect(to("/games/")).toBe("/games");
    expect(to("/Games/")).toBe("/games");
    expect(to("/")).toBeNull();
    expect(to("/games")).toBeNull();
  });
  it("sends a page spelled with codes to its one address, and never to another host", () => {
    expect(to("/book/%6eeighborgood")).toBe("/book/neighborgood");
    expect(to("/%67ames")).toBe("/games");
    expect(to("/sp%61ce/library/")).toBe("/space/library");
    expect(to("/w/%41bCdEfGh1234")).toBeNull();
    for (const odd of ["/%2F%2Fevil.example", "/%5C%5Cevil.example", "/book/%", "/constructor", "/blog/%0d%0aLocation:x"]) expect(to(odd), odd).toBeNull();
  });
  it("knows the names people use for a page", () => {
    expect(to("/story")).toBe("/journey");
    expect(to("/Media/")).toBe("/reel");
    expect(to("/amora")).toBe("/games#amora");
    for (const [, target] of [["/story", "/journey"], ["/press", "/speaking"], ["/wedding", "/games/wedding"], ["/toolkit", "/resources"]]) expect(isRealPage(target, lookups)).toBe(true);
  });
  it("never touches a private address, an unknown one or another host", () => {
    expect(to("/w/AbCdEfGh1234/")).toBeNull();
    expect(to("/nope/")).toBeNull();
    expect(to("//evil.example/")).toBeNull();
    expect(to(`/blog/${blogPosts[0].slug.toUpperCase()}/`)).toBeNull();
  });
});

describe("the words kept in memory", () => {
  it("are one page's, however its address is spelled", () => {
    const about = { title: "A page | multiplayer.earth", description: "About it." };
    expect(plainPage("/book/neighborgood", about).length).toBeGreaterThan(50_000);
    // spelled with codes it is not looked up at all (the server sends such a visit to the page's one address first)
    for (const odd of ["/book/%6eeighborgood", "/blog/%2e%2e", "/constructor", "/__proto__"]) expect(plainPage(odd, about), odd).toContain("<h1>A page</h1>");
  });
});

describe("the script policy", () => {
  it("allows only this site's scripts and the page's own inline code, by hash", async () => {
    const { pagePolicy } = await import("../server/_core/http");
    const { createHash } = await import("crypto");
    const html = `<head><script>document.documentElement.classList.add("x")</script><link rel="preload" onload="this.rel='stylesheet'" /><script type="application/ld+json">{"a":1}</script><script type="module" src="/assets/a.js"></script></head>`;
    const p = pagePolicy(html);
    const h = (s: string) => `'sha256-${createHash("sha256").update(s).digest("base64")}'`;
    expect(p).toContain("script-src 'self'");
    expect(p).toContain(h('document.documentElement.classList.add("x")'));
    expect(p).toContain("'unsafe-hashes'");
    expect(p).toContain(h("this.rel='stylesheet'"));
    expect(p).not.toContain("unsafe-inline");
    expect(p).toContain("object-src 'none'");
  });
});

describe("the script policy and line endings", () => {
  it("hashes an inline script the way the browser reads it (CRLF as LF), and skips src scripts", async () => {
    const { pagePolicy } = await import("../server/_core/http");
    const { createHash } = await import("crypto");
    const p = pagePolicy(`<script>\r\n  a()\r\n</script><script type="module" crossorigin src="/x.js"></script>`);
    const h = (s: string) => `'sha256-${createHash("sha256").update(s).digest("base64")}'`;
    expect(p).toContain(h("\n  a()\n"));
    expect(p).not.toContain(h(""));
  });
});

describe("a capital letter in a fixed route", () => {
  const slug = blogPosts[0].slug;
  const to = (p: string) => caseRedirectTarget(p, lookups);
  it("is sent to the lower-case address, so the head says what the page is", () => {
    expect(to("/Games")).toBe("/games");
    expect(to("/GAMES")).toBe("/games");
    expect(to("/Journey")).toBe("/journey");
    expect(to("/SPACE")).toBe("/space");
    expect(to("/Space/Library")).toBe("/space/library");
    expect(to("/BLOG")).toBe("/blog");
    expect(to(`/Blog/${slug}`)).toBe(`/blog/${slug}`);
    expect(to("/Speaking/One-Sheet")).toBe("/speaking/one-sheet");
    expect(to("/Games/Wedding/Sample/Design")).toBe("/games/wedding/sample/design");
    expect(to("/Games/")).toBe("/games/");
  });
  it("leaves a slug exactly as written: a wrong-case slug is still not a page", () => {
    expect(to(`/blog/${slug.toUpperCase()}`)).toBeNull();
    expect(to(`/Blog/${slug.toUpperCase()}`)).toBeNull();
    expect(to("/book/Neighborgood")).toBeNull();
  });
  it("never rewrites a wedding id or a design or settlement id with capitals in it", () => {
    // these are case-sensitive keys: a lower-cased one would be a different, unknown design
    expect(to("/w/AbCdEfGh1234")).toBeNull();
    expect(to("/w/AbCdEfGh1234/day")).toBeNull();
    expect(to("/space/d/AbCdEfGhIjKl")).toBeNull();
    expect(to("/space/s/AbCdEfGhIjKl")).toBeNull();
    // only the fixed words around an id are lowered; the id itself is untouched
    expect(to("/W/AbCdEfGh1234")).toBe("/w/AbCdEfGh1234");
    expect(to("/Space/D/AbCdEfGhIjKl")).toBe("/space/d/AbCdEfGhIjKl");
    expect(to("/SPACE/S/AbCdEfGhIjKl")).toBe("/space/s/AbCdEfGhIjKl");
    // a private page's stage typed with a capital is left as it is (it was never a page, and stays one that is not)
    expect(to("/W/AbCdEfGh1234/Day")).toBeNull();
    // a wrong-length id is not a design at all, and no case change makes it one
    expect(to("/Space/D/AbC")).toBeNull();
  });
  it("leaves unknown paths, real paths and strange ones alone", () => {
    expect(to("/games")).toBeNull();
    expect(to("/")).toBeNull();
    expect(to("/Nonsense")).toBeNull();
    expect(to("//evil.example")).toBeNull();
    expect(to("/Inbox/../x")).toBeNull();
  });
});

describe("the voice inbox is private like a private Space of Love page", () => {
  it("is marked private, so it carries noindex and no canonical", () => {
    expect(isPrivatePage("/inbox")).toBe(true);
    expect(isPrivatePage("/w/abc")).toBe(true);
    expect(isPrivatePage("/blog")).toBe(false);
    const html = injectMeta(readFileSync(path.resolve(import.meta.dirname, "../client/index.html"), "utf8"), metaFor("/inbox"));
    expect(html).toContain('rel="canonical"');
    const priv = weddingHead(html);
    expect(priv).not.toContain('rel="canonical"');
    expect(priv).toContain("noindex");
  });
});

describe("long titles and descriptions in a link preview", () => {
  const all = [...blogPosts.map((p) => `/blog/${p.slug}`), ...editions.map((e) => `/book/${e.slug}`)];
  it("keep every post's and edition's title within 70 characters and its description within 160", () => {
    for (const p of all) {
      const m = metaFor(p, lookups);
      expect(m.title.length, `${p} title: ${m.title}`).toBeLessThanOrEqual(70);
      expect(m.description.length, `${p} description`).toBeLessThanOrEqual(160);
    }
  });
  it("cut at a word, with an ellipsis, and leave a short one alone", () => {
    expect(atWord("short", 70)).toBe("short");
    const cut = atWord("one two three four five six seven eight nine ten", 20);
    expect(cut.length).toBeLessThanOrEqual(20);
    expect(cut.endsWith("…")).toBe(true);
    expect("one two three four five six seven eight nine ten").toContain(cut.slice(0, -1));
    expect(cut.slice(0, -1).endsWith(" ")).toBe(false);
    expect(longTitle("Sources")).toBe("Sources | multiplayer.earth");
  });
  it("keep a short title with the site's name", () => {
    const short = blogPosts.find((p) => p.title.length + 20 <= 70);
    expect(short).toBeTruthy();
    expect(metaFor(`/blog/${short!.slug}`, lookups).title).toBe(`${short!.title} | multiplayer.earth`);
  });
});

describe("each post and each book edition has its own link-preview picture", () => {
  const root = path.resolve(import.meta.dirname, "../client/public");
  it("names a real 1200x630 file for every post and every edition", () => {
    for (const p of blogPosts) {
      const m = metaFor(`/blog/${p.slug}`, lookups);
      expect(m.image, p.slug).toBe(`https://multiplayer.earth/images/og/blog-${p.slug}.jpg?v=2`);
      expect(() => readFileSync(path.join(root, new URL(m.image!).pathname)), p.slug).not.toThrow();
    }
    for (const e of editions) {
      const m = metaFor(`/book/${e.slug}`, lookups);
      expect(m.image, e.slug).toBe(`https://multiplayer.earth/images/og/book-${e.slug}.jpg`);
      const jpg = readFileSync(path.join(root, new URL(m.image!).pathname));
      expect(jpg[0]).toBe(0xff);
      expect(jpg.length).toBeLessThan(300_000); // chat apps skip a preview picture much larger than this
    }
  });
  it("gives every other public page a card of its own: a real 1200x630 JPEG, small enough for chat apps", () => {
    /** a JPEG's width and height, from its frame header */
    const size = (jpg: Buffer) => {
      for (let i = 2; i < jpg.length; ) {
        const mark = jpg[i + 1];
        if (mark >= 0xc0 && mark <= 0xc2) return [jpg.readUInt16BE(i + 7), jpg.readUInt16BE(i + 5)];
        i += 2 + jpg.readUInt16BE(i + 2);
      }
      return [0, 0];
    };
    const cards = [...publicPages(), "/gift", "/w/abc123/design", "/space/d/Ab3-xY_9kLmN", "/__not-found__"].map((p) => [p, metaFor(p, lookups).image ?? OG_IMAGE] as const);
    for (const [p, image] of cards) {
      const jpg = readFileSync(path.join(root, new URL(image).pathname));
      expect(size(jpg), p).toEqual([1200, 630]);
      expect(jpg.length, p).toBeLessThan(300_000);
    }
    // two pages never share a card, but for the ones that are the same thing
    const own = cards.filter(([p]) => publicPages().includes(p) && p !== "/speaking/one-sheet").map(([, image]) => image);
    expect(new Set(own).size).toBe(own.length);
  });
  it("reaches the head: og:image and twitter:image carry it", () => {
    const html = injectMeta(readFileSync(path.join(root, "../index.html"), "utf8"), metaFor(`/blog/${blogPosts[0].slug}`, lookups));
    expect(html).toContain(`<meta property="og:image" content="https://multiplayer.earth/images/og/blog-${blogPosts[0].slug}.jpg?v=2"`);
    expect(html).toContain(`<meta name="twitter:image" content="https://multiplayer.earth/images/og/blog-${blogPosts[0].slug}.jpg?v=2"`);
  });
  it("shows a mistyped address its shelf's own card", () => {
    expect(metaFor("/blog/nope", lookups).image).toBe(metaFor("/blog").image);
    expect(metaFor("/book/nope", lookups).image).toBe(metaFor("/book").image);
  });
});
