/*
 * Dev-only visual check. Screenshots a route at several faked local hours so
 * the Day Arc can be eyeballed across dayparts. Not shipped.
 *   node scripts/shoot.mjs <port> <route> <outPrefix> [hours csv]
 */
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";

const port = process.argv[2] ?? "3210";
const route = process.argv[3] ?? "/";
const prefix = process.argv[4] ?? "shot";
const hours = (process.argv[5] ?? "7,13,20,2").split(",").map(Number);

await mkdir("scratch-shots", { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });

for (const h of hours) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  // Freeze the clock at hour h so useDaypart resolves that daypart.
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
    // Keep static methods.
    FakeDate.now = () => {
      const d = new RealDate();
      d.setHours(hour, 0, 0, 0);
      return d.getTime();
    };
    globalThis.Date = FakeDate;
  }, h);

  const page = await ctx.newPage();
  await page.goto(`http://localhost:${port}${route}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1200);
  const out = `scratch-shots/${prefix}-h${String(h).padStart(2, "0")}.png`;
  await page.screenshot({ path: out });
  console.log(out);
  await ctx.close();
}

await browser.close();
