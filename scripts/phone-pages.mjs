/*
 * The public pages on a small phone (360 by 640, touch), checked the way the closing review found them wanting:
 *   - the home page's floating hint chip: solid, readable, and never over the hello card's "New here?" box
 *     (and on a desktop, at 1280 by 800 and 1440 by 900, never over the middle of a hero button or that box;
 *     and a keyboard that Tabs to it while it has stepped aside sees it where focus is)
 *   - the site bar and the opened menu: opaque, so no page text shows through them
 *   - tap targets: every button, field and standalone link at least 44 px tall
 *     (a link inside a sentence is left to read as part of the sentence)
 *   - /work-with-me: no text under 12 px, and each price tag's number on one line
 *   - every blog post: heading levels that never skip (an h1 straight to an h3)
 *   - /journey: none of the site's own requests fail, it never asks for the full-size picture a video lacks, no console errors
 *   - /contact read in another language: the browser's translation moves the page's words, and every step still works
 *   - /speaking and /work-with-me, scrolled through so every section has risen in: axe's colour contrast
 *
 *   node scripts/phone-pages.mjs http://localhost:3000 [shotsDir]
 * It only reads (GET): it makes nothing on the server it is pointed at.
 */

import { createRequire } from "module";
import { readFileSync, mkdirSync } from "fs";
import path from "path";

const require = createRequire(import.meta.url);
const { chromium, devices } = require("playwright");
const AXE = readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");

const [baseArg, SHOTS] = process.argv.slice(2);
const BASE = (baseArg || "http://localhost:3000").replace(/\/$/, "");
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const PHONE = { ...devices["Pixel 5"], viewport: { width: 360, height: 640 }, screen: { width: 360, height: 640 } };

// the site's own public pages (the wedding and the land designer are checked by their own scripts)
const TAP_ROUTES = [
  "/", "/games", "/roles", "/work-with-me", "/speaking", "/speaking/one-sheet", "/reel", "/journey", "/blog",
  "/blog/governance-without-hierarchy", "/blog/lead-with-heart", "/book", "/book/neighborgood", "/resources", "/contact", "/sources", "/anastasia",
];

const browser = await chromium.launch();
const failures = [];
const notes = [];
const fail = (m) => failures.push(m);
const shot = async (page, name) => SHOTS && page.screenshot({ path: path.join(SHOTS, `${name}.png`) });

async function open(route, extra = {}) {
  const ctx = await browser.newContext({ ...PHONE, bypassCSP: true, ...extra });
  // nothing this script does may write: the trail's plants, the newsletter, anything else
  await ctx.route("**/*", (r) => (r.request().method() === "GET" ? r.continue() : r.abort()));
  const page = await ctx.newPage();
  const log = { errors: [], bad: [], requests: [] };
  // a failed load is judged by its response below (the site's own only), so the console's copy of it is left out here
  page.on("console", (m) => m.type() === "error" && !/^Failed to load resource/.test(m.text()) && log.errors.push(m.text().slice(0, 200)));
  page.on("pageerror", (e) => log.errors.push(String(e.message).slice(0, 200)));
  page.on("request", (r) => log.requests.push(r.url()));
  // only the site's own requests: another host (YouTube's pictures) going down must not fail this check
  page.on("response", (r) => r.status() >= 400 && r.url().startsWith(BASE) && log.bad.push(`${r.status()} ${r.url()}`));
  await page.goto(BASE + route, { waitUntil: "load", timeout: 60000 });
  await page.waitForTimeout(1500);
  return { ctx, page, log };
}

/** scroll down the whole page in screen-sized steps, so every whileInView section has risen in (it stays at the bottom) */
async function scrollThrough(page) {
  const h = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < h; y += 500) {
    await page.evaluate((y) => window.scrollTo({ top: y, behavior: "instant" }), y);
    await page.waitForTimeout(120);
  }
  await page.waitForTimeout(1200);
}

/** after a scroll: the chip tucks while you scroll and comes back 900 ms after you stop, so wait for that, then for no transition still running */
async function settle(page) {
  await page.waitForTimeout(1000);
  await page
    .waitForFunction(
      () => {
        const chip = document.querySelector(".lg-chip:not(.lg-build-chip)");
        if (!chip) return true;
        const moving = [...chip.getAnimations(), ...(chip.parentElement?.getAnimations() ?? [])].filter((a) => a.playState === "running" && a.animationName !== "lg-call");
        return !chip.classList.contains("is-tucked") && moving.length === 0;
      },
      null,
      { timeout: 5000, polling: "raf" },
    )
    .catch(() => {});
}

// ---------- 1. the home page's hint chip ----------
{
  const { ctx, page } = await open("/");
  await page.waitForFunction(() => !!document.querySelector(".lg-chip"), null, { timeout: 15000 });
  let seen = 0;
  for (const y of [0, 300, 650, 900, 1300, 1800, 2400, 3000]) {
    await page.evaluate((y) => window.scrollTo({ top: y, behavior: "instant" }), y);
    await settle(page);
    const m = await page.evaluate(() => {
      const chip = document.querySelector(".lg-chip.is-hint");
      if (!chip) return null;
      const r = chip.getBoundingClientRect();
      // the chip as a visitor sees it: its own opacity times every ancestor's
      let op = 1;
      for (let e = chip; e; e = e.parentElement) op *= Number(getComputedStyle(e).opacity);
      const bg = getComputedStyle(chip).backgroundColor.match(/[\d.]+/g).map(Number);
      const box = document.querySelector(".ex-new-box")?.getBoundingClientRect();
      const over = box && r.top < box.bottom && r.bottom > box.top && r.left < box.right && r.right > box.left;
      return { op: +op.toFixed(2), alpha: bg.length > 3 ? bg[3] : 1, over: !!over, text: chip.textContent.replace(/\s+/g, " ").trim(), top: Math.round(r.top) };
    });
    if (!m || m.op < 0.05) continue;
    seen++;
    await shot(page, `hint-${y}`);
    notes.push(`hint at scroll ${y}: opacity ${m.op}, background alpha ${m.alpha}, over "New here?" ${m.over}, "${m.text}"`);
    if (m.op < 0.97) fail(`/ hint chip at scroll ${y}: shown at opacity ${m.op}, so the page shows through it`);
    if (m.alpha < 0.995) fail(`/ hint chip at scroll ${y}: background alpha ${m.alpha}, so the page shows through it`);
    if (m.over) fail(`/ hint chip at scroll ${y}: sits over the "New here?" box`);
    if (!/plant|airship|forest/i.test(m.text)) fail(`/ hint chip at scroll ${y}: "${m.text}" does not say what a tap does`);
  }
  if (!seen) fail("/ the hint chip never showed while scrolling down the page");
  await ctx.close();
}

// ---------- 1b. on a desktop the hint chip keeps clear of the hello card's buttons and its "New here?" box ----------
for (const [width, height] of [[1280, 800], [1440, 900]]) {
  const { ctx, page } = await open("/", { viewport: { width, height }, screen: { width, height }, isMobile: false, hasTouch: false, deviceScaleFactor: 1 });
  await page.waitForFunction(() => !!document.querySelector(".lg-chip"), null, { timeout: 15000 });
  await page.waitForTimeout(1500); // the hint used to come 1.8 s after load
  let hinted = 0;
  for (const y of [0, 0, 300, 600, 900, 1200, 1500, 1800, 2200]) {
    await page.evaluate((y) => window.scrollTo({ top: y, behavior: "instant" }), y);
    await settle(page);
    const m = await page.evaluate(() => {
      const chip = document.querySelector(".lg-chip:not(.lg-build-chip)");
      if (!chip) return null;
      let op = 1;
      for (let e = chip; e; e = e.parentElement) op *= Number(getComputedStyle(e).opacity);
      const r = chip.getBoundingClientRect();
      const card = document.getElementById("trailhead-title")?.closest(".ex-card");
      const marks = [...(card?.querySelectorAll(".mpe-btn") ?? []), ...document.querySelectorAll(".ex-new-box")];
      const covered = [];
      for (const e of marks) {
        const b = e.getBoundingClientRect();
        const x = b.left + b.width / 2;
        const yy = b.top + b.height / 2;
        if (x > r.left && x < r.right && yy > r.top && yy < r.bottom) covered.push((e.textContent || "").replace(/\s+/g, " ").trim().slice(0, 30));
      }
      return { op, hint: chip.classList.contains("is-hint"), h: Math.round(r.height), covered };
    });
    if (!m || m.op < 0.05) continue;
    if (m.hint) hinted++;
    if (m.hint && hinted === 1) await shot(page, `desktop-${width}-hint-${y}`);
    for (const c of m.covered) fail(`/ at ${width}x${height}, scroll ${y}: the ${m.hint ? "hint " : ""}chip covers the middle of "${c}"`);
    if (m.hint && m.h > 56) fail(`/ at ${width}x${height}: the desktop hint chip is ${m.h}px tall, more than its one line`);
  }
  notes.push(`desktop ${width}x${height}: the hint showed at ${hinted} of the scroll depths`);
  if (!hinted) fail(`/ at ${width}x${height}: the hint chip never showed while scrolling down`);
  await ctx.close();
}

// ---------- 1c. a keyboard reaches the chip while it steps aside, and sees it where focus is ----------
{
  const { ctx, page } = await open("/", { viewport: { width: 1280, height: 800 }, screen: { width: 1280, height: 800 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1 });
  await page.waitForFunction(() => !!document.querySelector(".lg-chip"), null, { timeout: 15000 });
  await page.waitForTimeout(1500);
  // while it has stepped aside (and nothing has focus) the hidden chip must not catch a click either
  const hidden = await page.evaluate(() => {
    const chip = document.querySelector(".lg-chip:not(.lg-build-chip)");
    if (!chip?.closest(".is-aside")) return null;
    const r = chip.getBoundingClientRect();
    const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !!at && chip.contains(at);
  });
  if (hidden === null) fail("/ at 1280x800: at load the chip has not stepped aside from the hello card");
  if (hidden) fail("/ at 1280x800: the chip has stepped aside (unseen) but still catches a click at its middle");
  let reached = false;
  for (let i = 0; i < 80 && !reached; i++) {
    await page.keyboard.press("Tab");
    reached = await page.evaluate(() => document.activeElement?.matches(".lg-chip:not(.lg-build-chip)") ?? false);
  }
  if (!reached) fail("/ at 1280x800: Tab never reaches the field guide's chip");
  else {
    await page.waitForTimeout(600); // the guide's fade is 0.3 s
    const m = await page.evaluate(() => {
      const chip = document.activeElement;
      const r = chip.getBoundingClientRect();
      const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      let op = 1;
      for (let e = chip; e; e = e.parentElement) op *= Number(getComputedStyle(e).opacity);
      return { painted: !!at && chip.contains(at), op: +op.toFixed(2), aside: !!chip.closest(".is-aside"), scroll: Math.round(scrollY) };
    });
    notes.push(`keyboard at 1280x800: the chip has focus at scroll ${m.scroll}, opacity ${m.op}, painted where focus is ${m.painted}`);
    await shot(page, "desktop-1280-chip-focused");
    if (!m.painted || m.op < 0.97) fail(`/ at 1280x800: Tab lands on the chip but it is not shown there (opacity ${m.op}, the point at its middle ${m.painted ? "is" : "is not"} the chip)`);
  }
  await ctx.close();
}

// ---------- 2. the site bar and the open menu ----------
for (const route of ["/", "/speaking"]) {
  const { ctx, page } = await open(route);
  const alpha = (sel) =>
    page.evaluate((sel) => {
      const e = document.querySelector(sel);
      if (!e) return null;
      let op = 1;
      for (let x = e; x; x = x.parentElement) op *= Number(getComputedStyle(x).opacity);
      const bg = getComputedStyle(e).backgroundColor.match(/[\d.]+/g).map(Number);
      return +((bg.length > 3 ? bg[3] : 1) * op).toFixed(2);
    }, sel);
  for (const y of [30, 400]) {
    await page.evaluate((y) => window.scrollTo({ top: y, behavior: "instant" }), y);
    await page.waitForTimeout(700);
    const a = await alpha("header[data-site-bar]");
    notes.push(`${route} site bar at scroll ${y}: alpha ${a}`);
    if (a < 0.995) fail(`${route} site bar at scroll ${y}: alpha ${a}, so the page shows through it`);
  }
  await page.getByRole("button", { name: "Toggle menu" }).click();
  await page.waitForTimeout(600);
  const m = await alpha("#mobile-menu");
  notes.push(`${route} open menu: alpha ${m}`);
  await shot(page, `menu${route.replace(/\//g, "-")}`);
  if (m < 0.995) fail(`${route} open menu: alpha ${m}, so the page shows through it`);
  await ctx.close();
}

// ---------- 3. tap targets ----------
for (const route of TAP_ROUTES) {
  const { ctx, page } = await open(route);
  await scrollThrough(page);
  const small = await page.evaluate(() => {
    const visible = (e) => {
      const r = e.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return false;
      for (let x = e; x; x = x.parentElement) {
        const s = getComputedStyle(x);
        if (s.display === "none" || s.visibility === "hidden" || x.getAttribute("aria-hidden") === "true") return false;
      }
      return true;
    };
    // a link inside a sentence: laid out inline (a flex or grid item never is), with words right beside it
    const inline = (n) => getComputedStyle(n).display.startsWith("inline");
    const words = (n, dir) => {
      for (let s = n[dir]; s; s = s[dir]) {
        if (s.nodeType === 3) {
          if (s.textContent.trim()) return true;
          continue;
        }
        if (s.nodeType !== 1) continue;
        return inline(s) && !!s.textContent.trim();
      }
      return false;
    };
    const inSentence = (a) => {
      for (let x = a; x && inline(x); x = x.parentElement) if (words(x, "previousSibling") || words(x, "nextSibling")) return true;
      return false;
    };
    const out = [];
    for (const e of document.querySelectorAll("a[href], button, input:not([type=hidden]), select, textarea, [role=button]")) {
      // left out: the skip link (off screen until focused), the field guide's open panel, and a zeppelin's film screen,
      // which is drawn to the size of the painted screen it sits in (40 to 43px tall on a phone, and wider than 120px)
      if (!visible(e) || e.closest(".skip-to-content, .lg-panel, .lg-underground, .zep-screen")) continue;
      if (e.tagName === "A" && inSentence(e)) continue;
      const h = e.getBoundingClientRect().height;
      if (h < 43.5) out.push(`"${(e.getAttribute("aria-label") || e.textContent || e.getAttribute("placeholder") || e.tagName).replace(/\s+/g, " ").trim().slice(0, 40)}" ${Math.round(h)}px`);
    }
    return out;
  });
  for (const s of [...new Set(small)]) fail(`${route} tap target under 44 px: ${s}`);
  await ctx.close();
}

// ---------- 4. /work-with-me: no text under 12 px ----------
{
  const { ctx, page } = await open("/work-with-me");
  await scrollThrough(page);
  const tiny = await page.evaluate(() => {
    const out = new Set();
    const walk = document.createTreeWalker(document.querySelector("main"), NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (!n.textContent.trim()) continue;
      const e = n.parentElement;
      const r = e.getBoundingClientRect();
      const s = getComputedStyle(e);
      if (r.width < 2 || s.visibility === "hidden" || e.closest(".sr-only")) continue;
      const px = parseFloat(s.fontSize);
      if (px < 11.95) out.add(`"${n.textContent.trim().slice(0, 30)}" ${px.toFixed(1)}px (${e.className.toString().split(" ")[0] || e.tagName})`);
    }
    return [...out];
  });
  for (const t of tiny) fail(`/work-with-me text under 12 px: ${t}`);
  // tidy at 360: a price tag's number stays on one line
  const broken = await page.evaluate(() =>
    [...document.querySelectorAll(".ww-tag-price")].filter((e) => e.getBoundingClientRect().height > parseFloat(getComputedStyle(e).fontSize) * 1.5).map((e) => e.textContent.trim()),
  );
  for (const b of broken) fail(`/work-with-me price "${b}" breaks across lines`);
  await shot(page, "work-with-me-plates");
  await ctx.close();
}

// ---------- 5. every blog post: heading levels never skip ----------
{
  const { ctx, page } = await open("/blog");
  const slugs = await page.evaluate(() => [...new Set([...document.querySelectorAll('a[href^="/blog/"]')].map((a) => a.getAttribute("href")))]);
  let skipped = 0;
  for (const href of slugs) {
    await page.goto(BASE + href, { waitUntil: "load", timeout: 60000 });
    await page.waitForSelector("main h1", { timeout: 15000 });
    const levels = await page.evaluate(() => [...document.querySelectorAll("main h1, main h2, main h3, main h4, main h5, main h6")].map((h) => Number(h.tagName[1])));
    for (let i = 1; i < levels.length; i++) {
      if (levels[i] > levels[i - 1] + 1) {
        skipped++;
        fail(`${href}: an h${levels[i - 1]} is followed by an h${levels[i]}`);
        break;
      }
    }
  }
  notes.push(`blog: ${slugs.length} posts read, ${skipped} skip a heading level`);
  if (slugs.length < 20) fail(`/blog lists only ${slugs.length} posts`);
  await ctx.close();
}

// ---------- 6. /journey: nothing fails to load ----------
{
  const { ctx, page, log } = await open("/journey");
  await scrollThrough(page);
  await page.waitForTimeout(1500);
  for (const b of log.bad) fail(`/journey request failed: ${b}`);
  // YouTube keeps no full-size picture for this one: asking for it is a 404 in every visitor's console
  for (const u of log.requests.filter((u) => /\/vi\/h2K_f-E4hJM\/maxresdefault/.test(u))) fail(`/journey asks for a picture that does not exist: ${u}`);
  for (const e of log.errors) fail(`/journey console error: ${e}`);
  await ctx.close();
}

// ---------- 7. a translated page keeps working ----------
{
  const { ctx, page, log } = await open("/contact?path=stage");
  // what Google Translate does to a page: every run of text moves into <font> elements of its own, and so does each new one
  await page.evaluate(() => {
    const wrap = (root) => {
      const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      const texts = [];
      while (walk.nextNode()) texts.push(walk.currentNode);
      for (const t of texts) {
        if (!t.nodeValue.trim() || t.parentElement.closest("font, script, style, textarea")) continue;
        const outer = document.createElement("font");
        const inner = document.createElement("font");
        inner.textContent = t.nodeValue;
        outer.append(inner);
        t.replaceWith(outer);
      }
    };
    const root = document.getElementById("root");
    wrap(root);
    new MutationObserver((all) => all.forEach((m) => m.addedNodes.forEach((n) => n.isConnected && n.nodeType === 1 && wrap(n)))).observe(root, { childList: true, subtree: true });
  });
  const main = page.locator("main");
  // name and email, then on to the questions: the step's words and icons change in place there
  const text = main.locator("input:visible:not([type=email]):not([type=url]):not([type=checkbox])");
  await text.first().fill("Lucía");
  await main.locator("input[type=email]:visible").first().fill("reader@example.com");
  const before = await main.innerText();
  await main.locator("button[type=submit]:visible").first().click();
  await page.waitForTimeout(1200);
  const after = await page.locator("body").innerText();
  if (/didn't load/i.test(after)) fail("/contact in another language: the button after name and email ends on the error page");
  else if ((await main.innerText()) === before) fail("/contact in another language: the button after name and email does nothing");
  for (const e of log.errors) fail(`/contact in another language, console error: ${e}`);
  await ctx.close();
}

// ---------- 8. colour contrast once every section has risen in ----------
for (const route of ["/speaking", "/work-with-me"]) {
  for (const width of [360, 390, 1280]) {
    const { ctx, page } = await open(route, width === 1280 ? { ...{}, viewport: { width, height: 900 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1 } : { viewport: { width, height: 700 } });
    await scrollThrough(page);
    await page.addScriptTag({ content: AXE });
    const res = await page.evaluate(() => window.axe.run(document, { runOnly: { type: "rule", values: ["color-contrast"] }, resultTypes: ["violations"] }));
    for (const v of res.violations)
      for (const n of v.nodes) fail(`${route} at ${width}px: ${v.id} ${n.target.join(" ")} :: ${(n.any[0]?.message || "").slice(0, 110)}`);
    await ctx.close();
  }
}

await browser.close();
console.log(notes.join("\n"));
if (failures.length) {
  console.error(`\nPhone pages: ${failures.length} problems\n` + failures.join("\n"));
  process.exit(1);
}
console.log(`\nPhone pages: the hint chip, the site bar and menu, tap targets on ${TAP_ROUTES.length} pages, /work-with-me's type, every blog post's headings, /journey's requests, a translated /contact and two pages' contrast, all as they should be.`);
