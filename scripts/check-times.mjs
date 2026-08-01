import { chromium } from "playwright";
const b = await chromium.launch({ channel: "chrome" });
const ctx = await b.newContext({ viewport:{width:375,height:812}, isMobile:true, hasTouch:true, deviceScaleFactor:2 });
const p = await ctx.newPage();
const errs=[]; p.on("pageerror",e=>errs.push(String(e)));
await p.goto("http://localhost:3210/book/neighborgood", { waitUntil:"networkidle" });
await p.waitForTimeout(900);
await p.click("text=Contents"); await p.waitForTimeout(800);
await p.screenshot({ path:"scratch-shots/m-contents-times.png" });
const items = await p.$$eval("nav ol button", els => els.map(e=>e.textContent.trim()));
console.log("chapters:"); items.forEach(t=>console.log("  "+t));
// jump to the night chapter and confirm the body no longer repeats the clock
await p.click("text=2100");
await p.waitForTimeout(900);
console.log("night chapter h1:", await p.$eval("h1", e=>e.textContent));
console.log("night body opens:", (await p.$eval("article p:last-of-type, article p", e=>e.textContent)).slice(0,60));
await p.screenshot({ path:"scratch-shots/m-night-chapter.png" });
console.log("errors:", errs.length?errs.slice(0,2):"none");
await ctx.close(); await b.close();
