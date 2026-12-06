import { describe, expect, it } from "vitest";
import { blogPosts, getReadingTime } from "../client/src/data/blogPosts";
import { blogIndex } from "../client/src/data/blogIndex";

describe("the writings index (what the Media page and the home page import instead of every post's text)", () => {
  it("lists every post, in the same order, with the same title, lead, date, picture and reading time", () => {
    expect(blogIndex).toEqual(
      blogPosts.map((p) => ({ slug: p.slug, title: p.title, excerpt: p.excerpt, date: p.date, source: p.source, image: p.image, minutes: getReadingTime(p.content) })),
    );
  });
  it("is small: the whole point is to leave the posts' text out", () => {
    expect(JSON.stringify(blogIndex).length).toBeLessThan(20_000);
    expect(JSON.stringify(blogIndex)).not.toContain("content");
  });
});
