import { chromium } from "playwright";
const b = await chromium.launch({ channel: "chrome" });
const ctx = await b.newContext({ viewport:{width:375,height:812}, isMobile:true, hasTouch:true, deviceScaleFactor:2 });
const p = await ctx.newPage();
const errs=[]; p.on("pageerror",e=>errs.push(String(e)));
await p.goto("http://localhost:3210/book/neighborgood", { waitUntil:"networkidle" });
await p.waitForTimeout(900);
// go to the 0600 chapter
await p.click("text=Contents"); await p.waitForTimeout(600);
await p.click("text=0600"); await p.waitForTimeout(900);
const stats = await p.evaluate(() => {
  const ps=[...document.querySelectorAll("article p")];
  const words=ps.map(el=>el.textContent.trim().split(/\s+/).length);
  return { count:ps.length, longest:Math.max(...words), avg:Math.round(words.reduce((a,c)=>a+c,0)/words.length),
           pageHeight: document.documentElement.scrollHeight, overflow: document.documentElement.scrollWidth-document.documentElement.clientWidth };
});
console.log("0600 chapter:", JSON.stringify(stats));
await p.screenshot({ path:"scratch-shots/m-paras.png" });
console.log("errors:", errs.length?errs.slice(0,2):"none");
await ctx.close(); await b.close();
