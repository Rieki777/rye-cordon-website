import { chromium } from "playwright";
const b = await chromium.launch({ channel: "chrome" });
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
const p = await ctx.newPage();
await p.goto("http://localhost:3210/", { waitUntil: "networkidle" });
await p.waitForTimeout(1500);
await p.evaluate(() => {
  const el = [...document.querySelectorAll("p")].find((n) => n.textContent?.includes("ReGen Civics is playing"));
  if (el) el.closest("section").scrollIntoView({ block: "center", behavior: "instant" });
});
await p.waitForTimeout(1200);
await p.screenshot({ path: "scratch-shots/home-live-strip.png" });
console.log("strip present:", await p.evaluate(() => !![...document.querySelectorAll("p")].find((n)=>n.textContent?.includes("ReGen Civics is playing"))));
await ctx.close(); await b.close();
