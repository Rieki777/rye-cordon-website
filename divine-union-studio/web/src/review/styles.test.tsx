// The room's stylesheet: one rule per class name that matters, so a rule
// meant for one element never clamps another (QA M4: the critic's contact
// sheet images shared .rr-sheet with every bottom sheet, and clamped them all
// to 220 px). And every tap target on the pages is at least 44 px tall.
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

const css = (name: string): string => readFileSync(new URL(name, import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const rulesFor = (sheet: string, selector: string): string[] =>
  [...sheet.matchAll(/([^{}]+)\{([^}]*)\}/g)].filter((m) => m[1]!.split(",").some((s) => s.trim() === selector)).map((m) => m[2]!);

test("the bottom sheet has one rule, and nothing clamps its height to 220 px", () => {
  const sheet = rulesFor(css("./review.css"), ".rr-sheet");
  expect(sheet).toHaveLength(1);
  expect(sheet[0]).toContain("max-height: 88dvh");
  expect(sheet[0]).not.toContain("220px");
  // The critic's frames keep their own clamp, on their own class.
  expect(rulesFor(css("./review.css"), ".rr-critic-sheet")[0]).toContain("max-height: 220px");
});

test("links on both pages are at least 44 px tall (QA 10)", () => {
  for (const [file, selector] of [
    ["./review.css", ".rr-link"],
    ["../styles/page.css", ".link"],
  ] as const) {
    const rule = rulesFor(css(file), selector).join(";");
    expect([selector, /min-height:\s*44px/.test(rule)]).toEqual([selector, true]);
  }
});

test("the hold-to-record buttons carry the iOS guards (QA 10)", () => {
  for (const [file, selector] of [
    ["./review.css", ".rr-hold"],
    ["../styles/page.css", ".btn-record"],
  ] as const) {
    const rule = rulesFor(css(file), selector).join(";");
    for (const guard of ["-webkit-touch-callout: none", "-webkit-user-select: none", "user-select: none", "touch-action: none"]) {
      expect([selector, guard, rule.includes(guard)]).toEqual([selector, guard, true]);
    }
  }
});
