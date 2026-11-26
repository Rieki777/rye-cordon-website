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

/** Run axe on the page as it is now and note what is serious or critical. */
async function scan(page, label) {
  await page.addScriptTag({ content: AXE });
  const res = await page.evaluate(async () =>
    // @ts-ignore axe is injected above
    window.axe.run(document, { resultTypes: ["violations"], runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] } }),
  );
  for (const v of res.violations) {
    if (v.impact !== "serious" && v.impact !== "critical") continue;
    failures.push(`${label}: ${v.id} (${v.impact}) x${v.nodes.length}: ${v.nodes[0]?.target?.join(" ")}`);
  }
}

/**
 * The design stage keeps its panels behind tabs (a phone: Plant, View, Land, Grow; a wide screen: Details, Land, Grow),
 * and a hidden panel is not scanned, so a new land design is made and the page is scanned once per tab.
 */
async function designTabs(width) {
  const phone = width < 1024;
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: "reduce", bypassCSP: true });
  const page = await ctx.newPage();
  try {
    await page.goto(`${BASE}/w/new?way=land`, { waitUntil: "load", timeout: 60000 });
    await page.getByLabel(/call this land/i).fill("Accessibility Field");
    // the Begin button rests for its first seconds, and a form sent sooner is taken for a bot's
    await page.waitForFunction(() => [...document.querySelectorAll("button")].some((b) => /^Begin my design/.test(b.textContent ?? "") && !b.disabled), null, { timeout: 30000 });
    await page.getByRole("button", { name: /^Begin my design/ }).click();
    await page.waitForURL(/\/w\/[^/]+\/(place|design)/, { timeout: 30000 });
    await page.goto(page.url().replace(/\/place.*$/, "/design"), { waitUntil: "load", timeout: 60000 });
    const tabs = page.getByRole("tablist", { name: phone ? "The design" : "Beside the map" });
    await tabs.waitFor({ timeout: 30000 });
    for (const name of phone ? ["Plant", "View", "Land", "Grow"] : ["Details", "Land", "Grow"]) {
      await tabs.getByRole("tab", { name, exact: true }).click();
      await page.waitForTimeout(800);
      await scan(page, `${width}px /design, the ${name} tab`);
    }
  } catch (e) {
    failures.push(`${width}px /design tabs: could not reach the design stage (${String(e.message).split("\n")[0]})`);
  }
  await ctx.close();
}

for (const width of [1280, 390]) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: "reduce", bypassCSP: true });
  const page = await ctx.newPage();
  for (const route of ROUTES) {
    await page.goto(BASE + route, { waitUntil: "load", timeout: 60000 });
    await page.waitForTimeout(2200); // let entrance animations finish
    await scan(page, `${width}px ${route}`);
  }
  await ctx.close();
  await designTabs(width);
}
await browser.close();
if (failures.length) {
  console.error(`Accessibility: ${failures.length} serious or critical issue groups\n` + failures.join("\n"));
  process.exit(1);
}
console.log(`Accessibility: ${ROUTES.length} pages at 2 widths, and the design stage once per tab (phone: Plant, View, Land, Grow; wide: Details, Land, Grow), no serious or critical issues.`);
