import { chromium } from "playwright";
const b = await chromium.launch({ channel: "chrome" });
for (const w of [320, 375, 414]) {
  const ctx = await b.newContext({ viewport:{width:w,height:800}, isMobile:true, hasTouch:true, deviceScaleFactor:2 });
  const p = await ctx.newPage();
  await p.goto("http://localhost:3210/book/neighborgood", { waitUntil:"networkidle" });
  await p.waitForTimeout(800);
  const r = await p.evaluate(() => {
    const mark = document.querySelector("header a span");
    const pill = document.querySelector("header .header-cta-glow");
    const m = mark.getBoundingClientRect(), q = pill.getBoundingClientRect();
    return { overlap: Math.max(0, Math.round(m.right - q.left)), overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
  });
  console.log(`w=${w}: wordmark/pill overlap=${r.overlap}px, page overflow=${r.overflow}px`);
  if (w===375) await p.screenshot({ path:"scratch-shots/m-header-fixed.png" });
  await ctx.close();
}
await b.close();
