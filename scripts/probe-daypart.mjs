import { chromium } from "playwright";

const port = process.argv[2] ?? "3210";
const browser = await chromium.launch({ channel: "chrome" });

for (const h of [2, 7, 13, 20]) {
  const ctx = await browser.newContext();
  await ctx.addInitScript((hour) => {
    const RealDate = Date;
    class FakeDate extends RealDate {
      constructor(...args) {
        if (args.length === 0) {
          super();
          this.setHours(hour, 0, 0, 0);
        } else {
          super(...args);
        }
      }
      getHours() {
        return hour;
      }
    }
    FakeDate.now = () => Date.parse(new RealDate().toDateString()) + hour * 3600000;
    globalThis.Date = FakeDate;
  }, h);
  const page = await ctx.newPage();
  await page.goto(`http://localhost:${port}/`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(600);
  const dp = await page.evaluate(() => document.documentElement.getAttribute("data-daypart"));
  const grad = await page.evaluate(() => {
    const el = document.querySelector(".day-arc-layer .day-arc-fade");
    return el ? getComputedStyle(el).background.slice(0, 60) : "NONE";
  });
  console.log(`hour ${String(h).padStart(2)} -> daypart=${dp} | ${grad}`);
  await ctx.close();
}
await browser.close();
