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
} from "./_core/http";
import { readFileSync } from "fs";
import path from "path";
import { atWord, injectMeta, isAppRoute, isNightRoute, longTitle, metaFor } from "../shared/pageMeta";
import { getBlogPostBySlug, blogPosts } from "../client/src/data/blogPosts";
import { getEdition, editions } from "../client/src/data/books";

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
  it("other files keep for a week, HTML always revalidates", () => {
    expect(staticCacheControl("/app/dist/public/images/og-cover.jpg")).toBe("public, max-age=604800");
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

  it("gives /space its own title and description, in the night world, and lists it in the sitemap", () => {
    const meta = metaFor("/space");
    expect(meta.title).toBe("Space of Love · multiplayer.earth");
    expect(meta.description).toContain("land you will love for life");
    expect(meta.canonical).toBe("https://multiplayer.earth/space");
    expect(metaFor("/space/").canonical).toBe("https://multiplayer.earth/space");
    expect(isNightRoute("/space")).toBe(true);
    expect(isWeddingPage("/space")).toBe(false);
    const sitemap = readFileSync(path.resolve(import.meta.dirname, "../client/public/sitemap.xml"), "utf8");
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
    const sitemap = readFileSync(path.resolve(import.meta.dirname, "../client/public/sitemap.xml"), "utf8");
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

  it("treats them as public, indexable pages in the night world, never as private wedding pages", () => {
    for (const p of ["/space/library", `/space/d/${id}`]) {
      expect(isWeddingPage(p), p).toBe(false);
      expect(isNightRoute(p), p).toBe(true);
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
  it("says what each page is, not the home page's introduction", async () => {
    const { injectMeta, metaFor } = await import("../shared/pageMeta");
    const { readFileSync } = await import("fs");
    const { join } = await import("path");
    const html = readFileSync(join(__dirname, "../client/index.html"), "utf8");
    const roles = injectMeta(html, metaFor("/roles"));
    const ns = roles.slice(roles.indexOf("<main style"), roles.indexOf("</noscript>", roles.indexOf("<main")));
    expect(ns).not.toContain("Earth is a multiplayer game.</h1>");
    expect(ns).toContain(metaFor("/roles").description.slice(0, 40).replace(/&/g, "&amp;"));
    const home = injectMeta(html, metaFor("/"));
    expect(home).toContain("<h1>Earth is a multiplayer game.</h1>");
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
      expect(m.image, p.slug).toBe(`https://multiplayer.earth/images/og/blog-${p.slug}.jpg`);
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
  it("reaches the head: og:image and twitter:image carry it", () => {
    const html = injectMeta(readFileSync(path.join(root, "../index.html"), "utf8"), metaFor(`/blog/${blogPosts[0].slug}`, lookups));
    expect(html).toContain(`<meta property="og:image" content="https://multiplayer.earth/images/og/blog-${blogPosts[0].slug}.jpg"`);
    expect(html).toContain(`<meta name="twitter:image" content="https://multiplayer.earth/images/og/blog-${blogPosts[0].slug}.jpg"`);
  });
  it("leaves a mistyped address on the site's picture", () => {
    expect(metaFor("/blog/nope", lookups).image).toBeUndefined();
    expect(metaFor("/book/nope", lookups).image).toBeUndefined();
  });
});
