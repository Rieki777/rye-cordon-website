/*
 * Accessibility check: loads every page of a running build in Chromium,
 * runs axe-core with reduced motion on, and fails on serious or critical issues.
 *   node scripts/a11y.mjs http://localhost:3000
 */

import { createRequire } from "module";
import { readFileSync } from "fs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const AXE = readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");

const BASE = (process.argv[2] || "http://localhost:3000").replace(/\/$/, "");
const ROUTES = [
  "/", "/games", "/roles", "/work-with-me", "/speaking", "/reel", "/journey", "/blog",
  "/blog/governance-without-hierarchy", "/book", "/book/neighborgood", "/resources", "/contact", "/sources", "/no-such-page",
  // the wedding rite: its public door, creating a wedding, and the sample wedding in each role
  "/games/wedding", "/w/new", "/w",
  // Space of Love: its home, and the two other ways in (a couple already together, a land design)
  "/space", "/w/new?way=land", "/w/new?way=together",
  // the starters (one with a climate chosen), the form when it is told of a design that is not there, and the shared library in each of its four tabs
  "/w/new?way=land&start=pot", "/w/new?way=land&start=yard", "/w/new?way=land&start=hectare", "/w/new?way=land&from=aaaaaaaaaaaa",
  "/space/library", "/space/library?tab=plants", "/space/library?tab=guilds", "/space/library?tab=wild", "/space/d/aaaaaaaaaaaa",
  "/games/wedding/sample/story", "/games/wedding/sample/conditions", "/games/wedding/sample/place", "/games/wedding/sample/design",
  "/games/wedding/sample/elders", "/games/wedding/sample/visiting", "/games/wedding/sample/circle", "/games/wedding/sample/festivities", "/games/wedding/sample/words",
  "/games/wedding/sample/eve", "/games/wedding/sample/day", "/games/wedding/sample/print", "/games/wedding/sample/living",
  "/games/wedding/sample/settings", "/games/wedding/sample/invitation?as=household", "/games/wedding/sample/circle?as=household",
  "/games/wedding/sample/day?as=household", "/games/wedding/sample/elders?as=elder",
];

const browser = await chromium.launch();
const failures = [];
for (const width of [1280, 390]) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
  const page = await ctx.newPage();
  for (const route of ROUTES) {
    await page.goto(BASE + route, { waitUntil: "load", timeout: 60000 });
    await page.waitForTimeout(2200); // let entrance animations finish
    await page.addScriptTag({ content: AXE });
    const res = await page.evaluate(async () =>
      // @ts-ignore axe is injected above
      window.axe.run(document, { resultTypes: ["violations"], runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] } }),
    );
    for (const v of res.violations) {
      if (v.impact !== "serious" && v.impact !== "critical") continue;
      failures.push(`${width}px ${route}: ${v.id} (${v.impact}) x${v.nodes.length}: ${v.nodes[0]?.target?.join(" ")}`);
    }
  }
  await ctx.close();
}
await browser.close();
if (failures.length) {
  console.error(`Accessibility: ${failures.length} serious or critical issue groups\n` + failures.join("\n"));
  process.exit(1);
}
console.log(`Accessibility: ${ROUTES.length} pages at 2 widths, no serious or critical issues.`);
