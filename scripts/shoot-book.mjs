import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";

const port = process.argv[2] ?? "3210";
await mkdir("scratch-shots", { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 950 } });
const page = await ctx.newPage();
await page.goto(`http://localhost:${port}/book`, { waitUntil: "networkidle" });

// Scroll the map into view.
await page.evaluate(() => {
  const img = document.querySelector("img[alt*='NeighborGood']");
  if (img) img.scrollIntoView({ block: "center", behavior: "instant" });
});
await page.waitForTimeout(1000);
await page.screenshot({ path: "scratch-shots/book-map-idle.png" });
console.log("idle shot done; markers:", await page.$$eval(".ng-marker", (els) => els.length));

// Open a hotspot (the food forest).
await page.evaluate(() => {
  const btns = [...document.querySelectorAll(".ng-marker")];
  const ff = btns.find((b) => b.getAttribute("aria-label")?.startsWith("The Food Forest"));
  (ff ?? btns[2]).click();
});
await page.waitForTimeout(700);
await page.screenshot({ path: "scratch-shots/book-map-open.png" });
console.log("open shot done; panel:", await page.$$eval(".ng-panel", (els) => els.length));

await ctx.close();
await browser.close();
