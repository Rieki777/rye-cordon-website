import { readFileSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { blogPosts } from "../client/src/data/blogPosts";
import { blockHeading, headingLevels, postBlocks } from "../client/src/lib/blogHeadings";

describe("a blog post's headings", () => {
  it("never skip a level under the page's h1, in any post", () => {
    for (const post of blogPosts) {
      let prev = 1;
      for (const level of headingLevels(postBlocks(post.content))) {
        if (level === null) continue;
        expect(level, `${post.slug}: an h${prev} followed by an h${level}`).toBeLessThanOrEqual(prev + 1);
        prev = level;
      }
    }
  });

  it("a post with only small headings gets h2s; one with both gets h2s and h3s", () => {
    expect(headingLevels(["Intro text that runs on for a while.", "### Small one", "More text here that is long enough."])).toEqual([null, 2, null]);
    expect(headingLevels(["# Big", "**Bold one**", "## Big again", "### Small"])).toEqual([2, 3, 2, 3]);
    // a small heading before the first big one still sits right under the h1
    expect(headingLevels(["### Small first", "## Big"])).toEqual([2, 2]);
  });

  it("keeps how each heading was written, so its look stays", () => {
    expect(blockHeading("## Big")).toMatchObject({ look: "major", text: "Big" });
    expect(blockHeading("**Bold one**")).toMatchObject({ look: "bold", text: "Bold one" });
    expect(blockHeading("[youtube:abc] A Caption Here")).toBeNull();
    expect(blockHeading('"A Quoted Line"')).toBeNull();
  });

  it("the post page takes its levels from here, and the boxes after the post are h2s with h3 cards", () => {
    const src = readFileSync(path.resolve(import.meta.dirname, "../client/src/pages/BlogPost.tsx"), "utf8");
    expect(src).toMatch(/headingLevels\(/);
    expect(src).not.toMatch(/<h4\b/);
    expect(src).toMatch(/<h2[^>]*>\s*Want More Like This\?/);
    expect(src).toMatch(/<h2[\s\S]{0,200}Related Writings/);
  });
});
