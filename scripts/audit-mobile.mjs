import { chromium } from "playwright";
const b = await chromium.launch({ channel: "chrome" });
const ctx = await b.newContext({
  viewport: { width: 375, height: 812 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
});
const p = await ctx.newPage();
const errs = [];
p.on("pageerror", e => errs.push(String(e)));

async function audit(url, name) {
  await p.goto(url, { waitUntil: "networkidle" });
  await p.waitForTimeout(1200);
  const m = await p.evaluate(() => {
    const de = document.documentElement;
    const overflow = de.scrollWidth - de.clientWidth;
    // find any element wider than viewport
    const wide = [...document.querySelectorAll("*")]
      .filter(el => el.getBoundingClientRect().width > window.innerWidth + 1)
      .slice(0, 5)
      .map(el => `${el.tagName}.${(el.className||"").toString().split(" ").slice(0,3).join(".")} w=${Math.round(el.getBoundingClientRect().width)}`);
    // tap targets under 44px
    const small = [...document.querySelectorAll("a,button")]
      .map(el => ({ el, r: el.getBoundingClientRect() }))
      .filter(({r}) => r.width > 0 && r.height > 0 && (r.height < 44 || r.width < 44))
      .slice(0, 6)
      .map(({el,r}) => `${el.tagName}"${(el.textContent||"").trim().slice(0,22)}" ${Math.round(r.width)}x${Math.round(r.height)}`);
    const body = getComputedStyle(document.body);
    const para = document.querySelector("article p, .prose p, p");
    return {
      overflowPx: overflow,
      wideEls: wide,
      smallTaps: small,
      bodyFont: body.fontSize,
      paraFont: para ? getComputedStyle(para).fontSize : null,
      paraLineHeight: para ? getComputedStyle(para).lineHeight : null,
    };
  });
  console.log(`\n== ${name}`);
  console.log(`  horizontal overflow: ${m.overflowPx}px`);
  if (m.wideEls.length) console.log(`  too wide: ${m.wideEls.join(" | ")}`);
  if (m.smallTaps.length) console.log(`  small taps: ${m.smallTaps.join(" | ")}`);
  console.log(`  paragraph: ${m.paraFont} / ${m.paraLineHeight}`);
  await p.screenshot({ path: `scratch-shots/m-${name}.png`, fullPage: false });
}

await audit("http://localhost:3210/book", "shelf");
await audit("http://localhost:3210/book/neighborgood", "reader");

// contents drawer on mobile
await p.click("text=Contents");
await p.waitForTimeout(800);
await p.screenshot({ path: "scratch-shots/m-contents.png" });
console.log("\ncontents drawer opened");

// deep page with long text
await p.goto("http://localhost:3210/book/neighborgood", { waitUntil: "networkidle" });
for (let i=0;i<4;i++){ await p.click("text=Next"); await p.waitForTimeout(500); }
await p.waitForTimeout(600);
await p.screenshot({ path: "scratch-shots/m-reader-deep.png" });
console.log("errors:", errs.length ? errs.slice(0,3) : "none");
await ctx.close(); await b.close();
