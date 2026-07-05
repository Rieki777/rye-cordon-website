import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";

const port = process.argv[2] ?? "3210";
await mkdir("scratch-shots", { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
// Freeze at midday so the Day Arc stays neutral and the era wash is what we judge.
await ctx.addInitScript(() => {
  const R = Date;
  class F extends R { constructor(...a){ if(!a.length){super();this.setHours(13,0,0,0);} else super(...a);} getHours(){return 13;} }
  F.now = () => { const d = new R(); d.setHours(13,0,0,0); return d.getTime(); };
  globalThis.Date = F;
});
const page = await ctx.newPage();
await page.goto(`http://localhost:${port}/journey`, { waitUntil: "networkidle" });

for (const era of [0, 2, 3, 5]) {
  await page.evaluate((e) => {
    const el = document.querySelector(`[data-era="${e}"]`);
    if (el) el.scrollIntoView({ block: "center", behavior: "instant" });
  }, era);
  await page.waitForTimeout(1400);
  const out = `scratch-shots/journey-era${era}.png`;
  await page.screenshot({ path: out });
  console.log(out, "active=", await page.evaluate(() => document.querySelector('[data-era]') && document.documentElement.getAttribute("data-daypart")));
}
await ctx.close();
await browser.close();
