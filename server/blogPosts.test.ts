import { describe, expect, it } from "vitest";

// We test the blog posts data module directly since it's shared client data
// Import from the source to validate structure and content
const blogPostsModule = await import("../client/src/data/blogPosts");
const { blogPosts, getReadingTime, getBlogPostBySlug, categories } = blogPostsModule;

describe("blogPosts data integrity", () => {
  it("has the governance-without-hierarchy post as the first entry", () => {
    const post = blogPosts[0];
    expect(post.slug).toBe("governance-without-hierarchy");
    expect(post.title).toContain("Governance Without Hierarchy");
    expect(post.category).toBe("regenerative-economics");
  });

  it("governance post contains YouTube embed syntax", () => {
    const post = getBlogPostBySlug("governance-without-hierarchy");
    expect(post).toBeDefined();
    expect(post!.content).toContain("[youtube:A4wkSnXnNdU]");
  });

  it("governance post links to Hypha Handbook PDF", () => {
    const post = getBlogPostBySlug("governance-without-hierarchy");
    expect(post).toBeDefined();
    expect(post!.content).toContain("Hypha Handbook");
    expect(post!.content).toContain("iKjnhQwWfucduwbb.pdf");
  });

  it("governance post has a hero image", () => {
    const post = getBlogPostBySlug("governance-without-hierarchy");
    expect(post).toBeDefined();
    expect(post!.image).toBeDefined();
    expect(post!.image!.length).toBeGreaterThan(0);
  });

  it("governance post covers Hypha DAO and DHO governance model", () => {
    const post = getBlogPostBySlug("governance-without-hierarchy");
    expect(post).toBeDefined();
    expect(post!.content).toContain("Hypha");
    expect(post!.content).toContain("DHO");
    expect(post!.content).toContain("Decentralized Holonic Organization");
    expect(post!.content).toContain("ReGen Civics");
  });

  it("all blog posts have required fields", () => {
    for (const post of blogPosts) {
      expect(post.slug).toBeTruthy();
      expect(post.title).toBeTruthy();
      expect(post.excerpt).toBeTruthy();
      expect(post.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(post.content).toBeTruthy();
      expect(Object.keys(categories)).toContain(post.category);
    }
  });

  it("all blog post slugs are unique", () => {
    const slugs = blogPosts.map(p => p.slug);
    const uniqueSlugs = new Set(slugs);
    expect(uniqueSlugs.size).toBe(slugs.length);
  });
});

describe("getReadingTime", () => {
  it("calculates reading time based on word count", () => {
    const shortText = "Hello world this is a test";
    expect(getReadingTime(shortText)).toBe(1);

    // 400 words should be 2 minutes at 200 wpm
    const longText = Array(400).fill("word").join(" ");
    expect(getReadingTime(longText)).toBe(2);
  });

  it("returns at least 1 minute", () => {
    expect(getReadingTime("short")).toBe(1);
  });
});

describe("getBlogPostBySlug", () => {
  it("returns the correct post for a valid slug", () => {
    const post = getBlogPostBySlug("governance-without-hierarchy");
    expect(post).toBeDefined();
    expect(post!.title).toContain("Governance Without Hierarchy");
  });

  it("returns undefined for an invalid slug", () => {
    const post = getBlogPostBySlug("nonexistent-post");
    expect(post).toBeUndefined();
  });
});

describe("the archive is his words, without the leftovers of the import", () => {
  it("no piece opens with a scraped header, and none holds one", () => {
    for (const post of blogPosts) {
      expect(post.content, post.slug).not.toMatch(/^\s*(?:\*\*)?(?:Author|Title|Date|Engagement|Category):/);
      expect(post.content, post.slug).not.toMatch(/\*\*Engagement:|\d+ Reactions, \d+ Comments|\d+ min read[A-Z]/);
      expect(post.content, post.slug).toBe(post.content.trim());
    }
  });

  it("a LinkedIn post carries the day in its own id", () => {
    const linkedin = blogPosts.filter((p) => p.source === "linkedin");
    expect(linkedin).toHaveLength(9);
    for (const post of linkedin) {
      const id = post.sourceUrl.match(/activity-(\d+)-/)?.[1];
      expect(id, post.slug).toBeDefined();
      // the first 41 bits of a LinkedIn id are the milliseconds it was posted at
      expect(post.date, post.slug).toBe(new Date(Number(BigInt(id!) >> 22n)).toISOString().slice(0, 10));
    }
  });

  it("the others carry the day their originals print (Steemit and Medium, read in December 2026)", () => {
    const printed: Record<string, string> = {
      "food-rediscoveries": "2017-06-29",
      "lead-with-heart": "2017-06-29",
      // the first edition; the one it links to is from June 2018
      "neighbourgood-blueprint": "2017-07-14",
      "onc-new-coin": "2017-08-20",
      "greatest-gift": "2017-08-27",
      "overpopulation-myth": "2017-09-08",
      "pledge-global-regeneration": "2020-02-23",
      "bitcoin-revolution": "2020-04-08",
      "financing-regenerative-renaissance": "2021-02-24",
      "decentralizing-economies-gratitude": "2021-06-01",
      "join-hypha-going-long-on-civilization": "2021-10-21",
      "rainbow-seeds": "2021-11-02",
    };
    const elsewhere = blogPosts.filter((p) => p.source === "steemit" || p.source === "medium");
    expect(Object.fromEntries(elsewhere.map((p) => [p.slug, p.date]))).toEqual(printed);
  });

  it("a lead is a line of his own from the piece, all but four", () => {
    const flat = (s: string) => s.replace(/[*_>\\]/g, "").replace(/\s+/g, " ").toLowerCase();
    const others = blogPosts.filter((p) => !flat(p.content).includes(flat(p.excerpt).replace(/\.$/, ""))).map((p) => p.slug);
    expect(others).toEqual(["governance-without-hierarchy", "designing-crypto-regenerative-lens", "neighbourgood-blueprint", "onc-new-coin"]);
  });

  it("a piece its original credits to someone else says who", () => {
    expect(blogPosts.filter((p) => p.by).map((p) => [p.slug, p.by])).toEqual([["pledge-global-regeneration", "Franz Josef Allmayer"]]);
  });

  it("a cover says what it shows, and never only the title again", () => {
    for (const post of blogPosts) {
      expect(post.imageAlt, post.slug).toBeTruthy();
      expect(post.imageAlt).not.toBe(post.title);
    }
  });

  it("only a piece with an original elsewhere is cut short here", () => {
    for (const post of blogPosts) {
      if (post.cut) expect(post.sourceUrl, post.slug).toMatch(/^https:/);
      expect(post.source === "here", post.slug).toBe(!post.sourceUrl);
    }
  });
});
