import { chromium } from "playwright";
const b = await chromium.launch({ channel: "chrome" });
const ctx = await b.newContext({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
const p = await ctx.newPage();
await p.goto("https://multiplayer.earth/", { waitUntil: "networkidle" });
await p.waitForTimeout(2500); // let hero animation settle
await p.screenshot({ path: "scratch-shots/og-cover.jpg", type: "jpeg", quality: 82 });
await ctx.close(); await b.close();
console.log("og captured");
