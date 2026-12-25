import { readdirSync, readFileSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";

const root = path.resolve(import.meta.dirname, "..");
const files = ["client/src", "shared"].flatMap((dir) =>
  readdirSync(path.join(root, dir), { recursive: true, encoding: "utf8" })
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f))
    .map((f) => path.join(dir, f)),
);

describe("the code a visitor's phone reads", () => {
  // An iPhone before iOS 16.4 can't read a pattern that looks behind itself: it refuses the whole file it stands in,
  // so one of them in shared code leaves every page that needs it shut. A captured group before the match does the same work.
  it("holds no pattern that looks behind itself", () => {
    expect(files.length).toBeGreaterThan(200);
    const found = files.flatMap((f) =>
      readFileSync(path.join(root, f), "utf8")
        .split("\n")
        .map((line, i) => ({ at: `${f}:${i + 1}`, line }))
        .filter(({ line }) => /\(\?<[=!]/.test(line)),
    );
    expect(found).toEqual([]);
  });
});
