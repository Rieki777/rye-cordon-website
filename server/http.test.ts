import { describe, expect, it } from "vitest";
import {
  isRealPage,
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
