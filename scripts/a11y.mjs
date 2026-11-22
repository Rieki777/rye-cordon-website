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
