import { describe, expect, it } from "vitest";

// We test the blog posts data module directly since it's shared client data
// Import from the source to validate structure and content
const blogPostsModule = await import("../client/src/data/blogPosts");
const { blogPosts, getReadingTime, getBlogPostBySlug, getBlogPostsByCategory, categories } = blogPostsModule;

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

describe("getBlogPostsByCategory", () => {
  it("returns posts filtered by category", () => {
    const econPosts = getBlogPostsByCategory("regenerative-economics");
    expect(econPosts.length).toBeGreaterThan(0);
    for (const post of econPosts) {
      expect(post.category).toBe("regenerative-economics");
    }
  });

  it("returns empty array for nonexistent category", () => {
    const posts = getBlogPostsByCategory("nonexistent");
    expect(posts).toEqual([]);
  });
});
