import { chromium } from "playwright";
const b = await chromium.launch({ channel: "chrome" });
const ctx = await b.newContext({ viewport: { width: 1280, height: 950 } });
const p = await ctx.newPage();
const errs = [];
p.on("pageerror", e => errs.push(String(e)));

// withheld card
await p.goto("http://localhost:3210/book", { waitUntil: "networkidle" });
await p.waitForTimeout(1000);
await p.evaluate(() => { const el=[...document.querySelectorAll("h2")].find(h=>h.textContent.includes("Long Table")); if(el) el.scrollIntoView({block:"center",behavior:"instant"}); });
await p.waitForTimeout(600);
await p.screenshot({ path: "scratch-shots/shelf-withheld.png" });
console.log("withheld note:", await p.$eval("body", el => el.textContent.includes("Protopian Fiction Prize")));
console.log("vol2 link clickable?", await p.$$eval("a[href='/book/long-table']", a => a.length));

// kids reader
await p.goto("http://localhost:3210/book/neighborgood-illustrated", { waitUntil: "networkidle" });
await p.waitForTimeout(1000);
await p.keyboard.press("ArrowRight"); await p.waitForTimeout(500);
await p.keyboard.press("ArrowRight"); await p.waitForTimeout(700);
await p.screenshot({ path: "scratch-shots/reader-kids.png" });
console.log("kids page3:", await p.$eval("h1", el => el.textContent));

// blocked reader for withheld edition
await p.goto("http://localhost:3210/book/long-table", { waitUntil: "networkidle" });
await p.waitForTimeout(800);
console.log("withheld reader guarded:", await p.$eval("h1", el => el.textContent));
console.log("errors:", errs.length ? errs.slice(0,2) : "none");
await ctx.close(); await b.close();
