import { describe, expect, it } from "vitest";
import { existsSync, readdirSync } from "fs";
import { join } from "path";
import { bookSrcSet } from "../client/src/lib/bookImage";

describe("book image sizes", () => {
  it("offers 640, 1280 and the original for a book painting", () => {
    expect(bookSrcSet("/images/book/v1-04-food-forest.webp")).toBe(
      "/images/book/v1-04-food-forest-w640.webp 640w, /images/book/v1-04-food-forest-w1280.webp 1280w, /images/book/v1-04-food-forest.webp 2816w",
    );
  });
  it("leaves other images and existing small copies alone", () => {
    expect(bookSrcSet("/images/covers/x-960.webp")).toBeUndefined();
    expect(bookSrcSet("/images/book/ch3-game-board-sm.webp")).toBeUndefined();
    expect(bookSrcSet(undefined)).toBeUndefined();
  });
  it("has both smaller files for every book painting", () => {
    const dir = join(__dirname, "../client/public/images/book");
    for (const f of readdirSync(dir).filter((n) => n.endsWith(".webp") && !/-(sm|w\d+)\.webp$/.test(n))) {
      const base = f.slice(0, -5);
      expect(existsSync(join(dir, `${base}-w640.webp`)), `${base}-w640`).toBe(true);
      expect(existsSync(join(dir, `${base}-w1280.webp`)), `${base}-w1280`).toBe(true);
    }
  });
});
