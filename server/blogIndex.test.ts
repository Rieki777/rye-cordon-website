import { existsSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { blogPosts, getReadingTime } from "../client/src/data/blogPosts";
import { blogIndex, newestFirst, readNext, topics } from "../client/src/data/blogIndex";
import { cover } from "../client/src/data/covers";

describe("the writings index (what the Writings, Media and home pages import instead of every post's text)", () => {
  it("lists every post, in the same order, with the same title, lead, date, topic, picture, reading time and credit", () => {
    expect(blogIndex).toEqual(
      blogPosts.map((p) => ({ slug: p.slug, title: p.title, excerpt: p.excerpt, date: p.date, category: p.category, source: p.source, image: p.image, minutes: getReadingTime(p.content), ...(p.with ? { with: p.with } : {}) })),
    );
  });
  it("is small: the whole point is to leave the posts' text out", () => {
    expect(JSON.stringify(blogIndex).length).toBeLessThan(20_000);
    expect(JSON.stringify(blogIndex)).not.toContain("content");
  });
  it("every topic has pieces, and every piece a topic", () => {
    for (const t of Object.keys(topics)) expect(blogIndex.some((p) => p.category === t), t).toBe(true);
    for (const p of blogIndex) expect(topics[p.category], p.slug).toBeDefined();
  });
  it("newest first", () => {
    const dates = newestFirst.map((p) => p.date);
    expect(dates).toEqual([...dates].sort().reverse());
  });
});

describe("what to read next", () => {
  it("offers three other pieces after every piece, and every piece somewhere", () => {
    const offered = new Map<string, number>();
    for (const p of blogIndex) {
      const next = readNext(p.slug).map((n) => n.slug);
      expect(new Set(next).size, p.slug).toBe(3);
      expect(next).not.toContain(p.slug);
      for (const n of next) offered.set(n, (offered.get(n) ?? 0) + 1);
    }
    for (const p of blogIndex) expect(offered.get(p.slug) ?? 0, `${p.slug} is never offered`).toBeGreaterThan(0);
    // never the same few pieces everywhere
    expect(Math.max(...offered.values())).toBeLessThanOrEqual(6);
  });
  it("falls back to the nearest in time for a piece without a hand-picked list", () => {
    expect(readNext("not-written-yet")).toHaveLength(3);
  });
});

describe("a piece's cover", () => {
  it("has every file the page may ask for", () => {
    for (const p of blogIndex) {
      if (!p.image) continue;
      const c = cover(p.image);
      const files = [c.src, ...(c.srcSet ?? "").split(", ").map((s) => s.split(" ")[0])].filter(Boolean);
      expect(files.length, p.slug).toBeGreaterThan(1);
      for (const f of files) expect(existsSync(path.join(__dirname, "../client/public", f)), f).toBe(true);
    }
  });
});
