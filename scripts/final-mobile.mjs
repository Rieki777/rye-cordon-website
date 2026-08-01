import { chromium } from "playwright";
const b = await chromium.launch({ channel: "chrome" });
const ctx = await b.newContext({ viewport:{width:375,height:812}, isMobile:true, hasTouch:true, deviceScaleFactor:2 });
const p = await ctx.newPage();
const errs=[]; p.on("pageerror",e=>errs.push(String(e)));
await p.goto("http://localhost:3210/book/neighborgood", { waitUntil:"networkidle" });
await p.waitForTimeout(900);

// measure header at top and after scrolling
for (const label of ["top","scrolled"]) {
  if (label==="scrolled") { await p.evaluate(()=>window.scrollTo(0,document.body.scrollHeight)); await p.waitForTimeout(700); }
  const r = await p.evaluate(() => {
    const de=document.documentElement;
    const pill=document.querySelector("header .header-cta-glow");
    const q=pill.getBoundingClientRect();
    return { overflow: de.scrollWidth-de.clientWidth, pillRight: Math.round(q.right), vw: window.innerWidth };
  });
  console.log(`${label}: overflow=${r.overflow}px pillRight=${r.pillRight} viewport=${r.vw} ${r.pillRight>r.vw?"<< PILL OFFSCREEN":"ok"}`);
}
// last chapter check
await p.goto("http://localhost:3210/book/neighborgood", { waitUntil:"networkidle" });
await p.click("text=Contents"); await p.waitForTimeout(700);
await p.click("text=Closing Thoughts"); await p.waitForTimeout(900);
console.log("final chapter:", await p.$eval("h1", e=>e.textContent));
await p.screenshot({ path:"scratch-shots/m-final.png" });
console.log("errors:", errs.length?errs.slice(0,2):"none");
await ctx.close(); await b.close();
