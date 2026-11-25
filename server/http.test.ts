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
} from "./_core/http";
import { injectMeta, metaFor } from "../shared/pageMeta";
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
    for (const p of ["/", "/games", "/blog", "/book", "/roles", "/reel", "/work-with-me", "/speaking/", "/speaking/one-sheet"]) {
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
    for (const p of ["/games/wedding", "/games/wedding/sample", "/games/wedding/sample/design", "/w", "/w/new", "/w/abc123XY_-/circle", "/w/abc123XY_-/circle/item01"]) {
      expect(isRealPage(p, lookups), p).toBe(true);
    }
    for (const p of ["/games/weddings", "/wedding", "/w/a/b/c/d", "/w/abc/Design"]) expect(isRealPage(p, lookups), p).toBe(false);
  });

  it("keeps private weddings out of search, caches and referrers, and leaves the door indexable", () => {
    expect(isWeddingPage("/w")).toBe(true);
    expect(isWeddingPage("/w/abc/design")).toBe(true);
    expect(isWeddingPage("/games/wedding")).toBe(false);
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
    expect(meta.title).toBe("A private wedding | multiplayer.earth");
    expect(metaFor("/games/wedding/sample/day").title).toContain("Wedding Rite");
  });
});
