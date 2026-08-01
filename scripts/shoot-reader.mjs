import { chromium } from "playwright";
const b = await chromium.launch({ channel: "chrome" });
const ctx = await b.newContext({ viewport: { width: 1280, height: 950 } });
const p = await ctx.newPage();
const errs = [];
p.on("console", m => { if (m.type() === "error") errs.push(m.text()); });
p.on("pageerror", e => errs.push(String(e)));

await p.goto("http://localhost:3210/book", { waitUntil: "networkidle" });
await p.waitForTimeout(1200);
await p.screenshot({ path: "scratch-shots/shelf.png" });
console.log("shelf cards:", await p.$$eval("img[alt*='Day in the Life'], img[alt*='Long Table']", els => els.length));

await p.goto("http://localhost:3210/book/neighborgood", { waitUntil: "networkidle" });
await p.waitForTimeout(1200);
await p.screenshot({ path: "scratch-shots/reader-p1.png" });
const title = await p.$eval("h1", el => el.textContent);
console.log("reader page1 title:", title);

// advance a few pages
for (let i = 0; i < 3; i++) { await p.keyboard.press("ArrowRight"); await p.waitForTimeout(700); }
await p.screenshot({ path: "scratch-shots/reader-p4.png" });
console.log("after 3 turns:", await p.$eval("h1", el => el.textContent));
console.log("console errors:", errs.length ? errs.slice(0,3) : "none");
await ctx.close(); await b.close();
