/*
 * The public pages on a small phone (360 by 640, touch), checked the way the closing review found them wanting:
 *   - the food forest's round button on the home page, at four sizes and every resting place down it: over open
 *     painting or away; its hint is a solid slip of paper on the land; a keyboard that Tabs to the button sees it
 *   - the site bar and the opened menu: opaque, so no page text shows through them
 *   - tap targets: every button, field and standalone link at least 44 px tall
 *     (a link inside a sentence is left to read as part of the sentence)
 *   - /work-with-me: no text under 12 px, and each price tag's number on one line
 *   - every blog post: heading levels that never skip (an h1 straight to an h3)
 *   - /journey: none of the site's own requests fail, it never asks for the full-size picture a video lacks, no console errors
 *   - /contact: the letter reaches its last look while the page is being translated, and no field is under 16 px
 *   - /speaking and /work-with-me, scrolled through so every section has risen in: axe's colour contrast
 *   - from page to page: a double tap on the bar's button, a picture closed after a link into a section, a link to one film
 *     on a page zoomed to 400 %, and a page of Space of Love whose files were lost on the way, on a good line and a dead one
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
  "/", "/games", "/roles", "/work-with-me", "/couples", "/speaking", "/speaking/one-sheet", "/reel", "/journey", "/blog",
  "/blog/governance-without-hierarchy", "/blog/lead-with-heart", "/book", "/book/neighborgood", "/book/long-table", "/resources", "/contact", "/sources", "/anastasia",
];

const browser = await chromium.launch();
const failures = [];
const notes = [];
const fail = (m) => failures.push(m);
const shot = async (page, name) => SHOTS && page.screenshot({ path: path.join(SHOTS, `${name}.png`) });

async function open(route, extra = {}, before = undefined) {
  const ctx = await browser.newContext({ ...PHONE, bypassCSP: true, ...extra });
  // nothing this script does may write: the trail's plants, the newsletter, anything else
  await ctx.route("**/*", (r) => (r.request().method() === "GET" ? r.continue() : r.abort()));
  const page = await ctx.newPage();
  await before?.(page);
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

/**
 * After a scroll the round button steps away, comes back 700 ms after you stop if the spot is open, and looks once
 * more for a card still rising in; then it says it is at rest. Wait for that, and for its fade to be over.
 */
async function settle(page) {
  await page.waitForTimeout(120);
  await page
    .waitForFunction(
      () => {
        if (!document.querySelector(".lg-guide")?.dataset.rest) return false;
        const is = (e, op) => Math.abs(Number(getComputedStyle(e).opacity) - op) < 0.01;
        return [...document.querySelectorAll(".lg-pin")].every((e) => is(e, e.classList.contains("is-away") ? 0 : 1)) && [...document.querySelectorAll(".lg-hint")].every((e) => is(e, e.classList.contains("is-on") ? 1 : 0));
      },
      null,
      { timeout: 8000, polling: 60 },
    )
    .catch(() => {});
}

/** the round button (and the hint beside it) as a visitor sees them: how solid, and what is painted under them */
const chipState = (page) =>
  page.evaluate(() => {
    const guide = document.querySelector(".lg-guide");
    const seen = (e) => {
      let op = 1;
      for (let x = e; x; x = x.parentElement) op *= Number(getComputedStyle(x).opacity);
      return op;
    };
    // what has paper, words or a picture of its own (the page's cards, its buttons, the site bar, the footer)
    const solid = (e) => {
      if (e.closest("a, button, input, textarea, select, p, h1, h2, h3, h4, li, img, video, figure, iframe, .ex-card, .mpe-card, header, nav, footer")) return true;
      for (let x = e; x && x !== document.body; x = x.parentElement) {
        const cs = getComputedStyle(x);
        const c = cs.backgroundColor.match(/[\d.]+/g).map(Number);
        if ((c.length > 3 ? c[3] : 1) >= 0.35 || cs.backgroundImage !== "none") return true;
      }
      return false;
    };
    const under = (r) => {
      const hits = new Set();
      for (let y = r.top + 1; y < r.bottom; y += 7)
        for (let x = r.left + 1; x < r.right; x += 7) {
          const top = document.elementsFromPoint(x, y).find((e) => !guide.contains(e));
          if (!top || solid(top)) hits.add(top ? `${top.tagName.toLowerCase()} "${(top.textContent || "").replace(/\s+/g, " ").trim().slice(0, 32)}"` : "the edge of the screen");
        }
      for (const e of document.querySelectorAll(".zep-craft, .zep-caption, .lg-soil-hint")) {
        const b = e.getBoundingClientRect();
        if (b.width && b.left < r.right && b.right > r.left && b.top < r.bottom && b.bottom > r.top) hits.add(e.className);
      }
      return [...hits];
    };
    const read = (e) => {
      if (!e) return null;
      const r = e.getBoundingClientRect();
      const c = getComputedStyle(e).backgroundColor.match(/[\d.]+/g).map(Number);
      return { op: +seen(e).toFixed(2), alpha: c.length > 3 ? c[3] : 1, w: Math.round(r.width), h: Math.round(r.height), text: (e.textContent || "").trim(), size: parseFloat(getComputedStyle(e).fontSize), under: under(r) };
    };
    return { chip: read(document.querySelector(".lg-chip:not(.lg-build-chip)")), build: read(document.querySelector(".lg-build-chip")), hint: read(document.querySelector(".lg-hint")) };
  });

// ---------- 1. the food forest's round button rests only on open painting, and its hint is a solid slip of paper on the land ----------
const hinted = {};
for (const [width, height] of [[360, 640], [390, 844], [1280, 800], [1440, 900]]) {
  const phone = width < 768;
  const at = `/ at ${width}x${height}`;
  const { ctx, page } = await open("/", { viewport: { width, height }, screen: { width, height }, ...(phone ? {} : { isMobile: false, hasTouch: false, deviceScaleFactor: 1, userAgent: undefined }) });
  await page.waitForFunction(() => !!document.querySelector(".lg-chip") && !!window.__lg, null, { timeout: 15000 });
  await page.waitForTimeout(1500);
  const bottom = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  const step = Math.round(height * 0.7);
  const count = { rests: 0, shown: 0, hints: 0 };
  const stops = [];
  for (let y = 0; y < bottom + step; y += step) stops.push(Math.min(y, bottom));
  // on a phone the button and its hint belong to the open land between two cards. Even steps meet it by luck, so the walk
  // rests in the middle of each stretch too
  const lands = !phone ? [] : await page.evaluate(() => {
    const chip = document.querySelector(".lg-chip:not(.lg-build-chip)").getBoundingClientRect();
    const cards = [...document.querySelectorAll("main .ex-card")].map((e) => e.getBoundingClientRect()).map((r) => [r.top + scrollY, r.bottom + scrollY]).sort((a, b) => a[0] - b[0]);
    const open = [];
    let end = cards[0]?.[1] ?? 0;
    for (const [top, bottom] of cards) {
      if (top - end > chip.height + 40) open.push(Math.round((end + top) / 2 - (chip.top + chip.height / 2)));
      end = Math.max(end, bottom);
    }
    return open;
  });
  for (const top of [...stops, ...lands].sort((a, b) => a - b)) {
    // a hint is given three times a visit; asking again at every depth is the harder test
    await page.evaluate((y) => {
      sessionStorage.removeItem("mpe-hints");
      window.scrollTo({ top: y, behavior: "instant" });
    }, top);
    await settle(page);
    const { chip, hint } = await chipState(page);
    count.rests++;
    if (chip.op > 0.05) {
      count.shown++;
      if (lands.includes(top)) count.lands = (count.lands ?? 0) + 1;
      if (chip.under.length) fail(`${at}, scroll ${top}: the food forest button stands on ${chip.under.join(", ")}`);
      if (chip.op < 0.97 || chip.alpha < 0.995) fail(`${at}, scroll ${top}: the food forest button is see-through (opacity ${chip.op})`);
      if (chip.w < 44 || chip.h < 44) fail(`${at}: the food forest button is ${chip.w}x${chip.h}, under 44 px`);
    }
    if (hint.op > 0.05) {
      if (!count.hints++) { await shot(page, `hint-${width}-${top}`); notes.push(`the first hint at ${width}: "${hint.text}"`); }
      if (hint.under.length) fail(`${at}, scroll ${top}: the hint "${hint.text}" stands on ${hint.under.join(", ")}`);
      if (hint.op < 0.97 || hint.alpha < 0.995) fail(`${at}, scroll ${top}: the hint is see-through (opacity ${hint.op})`);
      if (hint.size < 16) fail(`${at}: the hint is set at ${hint.size}px, too small to read`);
      if (!/^(Tap the sky, then the land|Tap the land to plant|Move your mouse and things grow|Click the land to plant)$/.test(hint.text)) fail(`${at}, scroll ${top}: the hint says "${hint.text}"`);
      if (chip.op < 0.97) fail(`${at}, scroll ${top}: the hint shows without its button`);
    }
  }
  notes.push(`button at ${width}x${height}: ${count.shown} of ${count.rests} resting places${phone ? ` (${count.lands ?? 0} of the ${lands.length} stretches of open land)` : ""}, the hint at ${count.hints}`);
  if (!count.shown) fail(`${at}: the food forest button never showed on the way down`);
  hinted[phone ? "a phone" : "a desktop"] = (hinted[phone ? "a phone" : "a desktop"] ?? 0) + count.hints;
  await ctx.close();
}

for (const [on, n] of Object.entries(hinted)) if (!n) fail(`/ on ${on}: the hint never showed on the way down`);

// ---------- 1b. a keyboard reaches the button while it has stepped away, and sees it where focus is; until then it catches no click ----------
{
  const { ctx, page } = await open("/", { viewport: { width: 1280, height: 800 }, screen: { width: 1280, height: 800 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1, userAgent: undefined });
  await page.waitForFunction(() => !!document.querySelector(".lg-chip") && !!window.__lg, null, { timeout: 15000 });
  // while the page moves the button is away, wherever it is
  await page.evaluate(() => window.scrollBy({ top: 40, behavior: "instant" }));
  await page.waitForTimeout(350);
  const away = await page.evaluate(() => {
    const chip = document.querySelector(".lg-chip:not(.lg-build-chip)");
    const r = chip.getBoundingClientRect();
    const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return { away: !!chip.closest(".is-away"), catches: !!at && chip.contains(at) };
  });
  if (!away.away) fail("/ at 1280x800: the food forest button does not step away while the page scrolls");
  if (away.catches) fail("/ at 1280x800: the stepped-away food forest button still catches a click");
  let reached = false;
  for (let i = 0; i < 90 && !reached; i++) {
    await page.keyboard.press("Tab");
    reached = await page.evaluate(() => document.activeElement?.matches(".lg-chip:not(.lg-build-chip)") ?? false);
  }
  if (!reached) fail("/ at 1280x800: Tab never reaches the food forest button");
  else {
    await page.waitForTimeout(350);
    const m = await page.evaluate(() => {
      const chip = document.activeElement;
      const r = chip.getBoundingClientRect();
      const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      let op = 1;
      for (let e = chip; e; e = e.parentElement) op *= Number(getComputedStyle(e).opacity);
      return { painted: !!at && chip.contains(at), op: +op.toFixed(2), scroll: Math.round(scrollY) };
    });
    notes.push(`keyboard at 1280x800: the button has focus at scroll ${m.scroll}, opacity ${m.op}`);
    await shot(page, "desktop-1280-chip-focused");
    if (!m.painted || m.op < 0.97) fail(`/ at 1280x800: Tab lands on the food forest button but it is not shown there (opacity ${m.op}, the point at its middle ${m.painted ? "is" : "is not"} the button)`);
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
  // with the book's own panels open: the note on the village picture, and the reader's contents
  if (route === "/book") await page.locator(".bk-spot").first().click();
  if (route === "/book/neighborgood") await page.locator(".bk-top button").click();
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
      // a small link can still answer over its whole card: press 21 px above and below its middle, and see who answers
      const wide = () => {
        e.scrollIntoView({ block: "center", behavior: "instant" });
        const r = e.getBoundingClientRect();
        return [-21, 21].every((d) => {
          const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2 + d);
          return !!at && (at === e || e.contains(at));
        });
      };
      if (h < 43.5 && !wide()) out.push(`"${(e.getAttribute("aria-label") || e.textContent || e.getAttribute("placeholder") || e.tagName).replace(/\s+/g, " ").trim().slice(0, 40)}" ${Math.round(h)}px`);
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
  // the picture viewer: one tap on Next is one picture
  await page.locator(".sy-print").first().tap();
  await page.locator(".lb-next").tap();
  const count = (await page.locator(".lb-count").innerText()).trim();
  if (count !== "2 / 5") fail(`/journey: one tap on Next in the picture viewer shows ${count}`);
  for (const e of log.errors) fail(`/journey console error: ${e}`);
  await ctx.close();
}

// ---------- 7. colour contrast once every section has risen in ----------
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

// ---------- 8. the letter on /contact, while a browser translates the page ----------
// Google Translate swaps every run of text for elements of its own, and the form once went down to an error screen on its second step
{
  const { ctx, page, log } = await open("/contact?path=village");
  try {
    await page.waitForSelector("#q-name", { timeout: 30000 });
    await page.evaluate(() => {
      const swap = (n) => {
        if (!n.isConnected || !n.nodeValue.trim() || n.parentElement.closest("font, script, style, textarea, svg")) return;
        const font = document.createElement("font");
        font.append(Object.assign(document.createElement("font"), { textContent: `~${n.nodeValue}` }));
        n.replaceWith(font);
      };
      const all = (root) => {
        const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        const found = [];
        while (walk.nextNode()) found.push(walk.currentNode);
        found.forEach(swap);
      };
      all(document.body);
      new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => (n.nodeType === 3 ? swap(n) : n.nodeType === 1 && n.tagName !== "FONT" && all(n))))).observe(document.body, { childList: true, subtree: true });
    });
    const next = () => page.locator(".ct-do .mpe-btn").click();
    await page.fill("#q-name", "Ada");
    await page.fill("#q-email", "ada@example.com");
    await next();
    await page.locator("#q-0 textarea").fill("A river.", { timeout: 10000 });
    // an iPhone zooms the whole page into a field whose words are under 16 px
    const small = await page.evaluate(() => [...document.querySelectorAll("main :is(input:not([type=checkbox]), select, textarea)")].map((e) => parseFloat(getComputedStyle(e).fontSize)).filter((px) => px < 16));
    if (small.length) fail(`/contact: a field's words are ${small[0]}px, so an iPhone zooms into it`);
    await next();
    await page.waitForSelector(".ct-letter", { timeout: 10000 });
  } catch (e) {
    fail(`/contact: the letter does not reach its last look while the page is being translated (${String(e.message).split("\n")[0]})`);
  }
  for (const e of log.errors) fail(`/contact, translated: ${e}`);
  await ctx.close();
}

// ---------- 9. from page to page ----------
{
  const { ctx, page } = await open("/games", { viewport: { width: 390, height: 844 } });
  // the bar's one button says something else on the next page, in the same spot: two quick taps are one wish
  for (const gap of [150, 300]) {
    await page.goto(BASE + "/games", { waitUntil: "load" });
    await page.waitForTimeout(1200);
    const b = await page.locator(".bar-door").boundingBox();
    const spot = [b.x + b.width / 2, b.y + b.height / 2];
    await page.touchscreen.tap(...spot);
    await page.waitForTimeout(gap);
    await page.touchscreen.tap(...spot);
    await page.waitForTimeout(1800);
    const at = new URL(page.url()).pathname;
    if (at !== "/work-with-me") fail(`two taps ${gap} ms apart on "Work with me" end on ${at}`);
  }
  // a link into a section of the story, then a picture opened and closed: you are still at the picture
  await page.goto(BASE + "/sources", { waitUntil: "load" });
  await page.locator('a[href="/journey#hypha"]').first().click();
  const print = page.locator(".sy-print").first();
  await print.waitFor();
  await page.waitForTimeout(1500);
  await print.evaluate((e) => e.scrollIntoView({ block: "center", behavior: "instant" }));
  await page.waitForTimeout(400);
  const before = await page.evaluate(() => window.scrollY);
  await print.click();
  await page.locator(".lb-close").click();
  await page.waitForTimeout(900);
  const moved = Math.round((await page.evaluate(() => window.scrollY)) - before);
  if (Math.abs(moved) > 40) fail(`/journey: closing a picture after a link into a section moves the page ${moved}px`);
  await ctx.close();
}
{
  // a page zoomed to 400 %: Media is laid out down the page, and a link to one film still leads to that film
  const { ctx, page } = await open("/", { viewport: { width: 320, height: 256 } });
  const link = page.locator('a[href^="/reel?item="]').first();
  const piece = (href) => new URL(href, BASE).searchParams.get("item");
  const asked = piece(await link.getAttribute("href"));
  await link.evaluate((a) => a.click());
  await page.locator(".reel-slide h2").first().waitFor();
  await page.waitForTimeout(1800);
  // the address follows the piece on the screen
  if (piece(page.url()) !== asked) fail(`/reel at 400 %: a link to ${asked} shows ${piece(page.url()) ?? "the first piece"}`);
  await ctx.close();
}
{
  // Space of Love: the stylesheet of the page to print is lost the first time it is asked for; the page opens all the same
  let asked = 0;
  const { ctx, page } = await open("/games/wedding/sample/day", {}, (p) => p.route(/PrintStage[^/]*\.css/, (r) => (asked++ ? r.continue() : r.abort())));
  await page.locator('a[href$="/sample/print"]').first().evaluate((a) => a.click());
  const came = await page.getByRole("heading", { level: 1, name: "Print" }).waitFor({ timeout: 15000 }).then(() => true, () => false);
  if (!came) fail(`Space of Love: Print does not open once its stylesheet was lost on the way ("${await page.locator("h1:visible").first().innerText().catch(() => "")}")`);
  if (!asked) fail("Space of Love: the page to print has no stylesheet of its own any more, so this check looks at nothing");

  // a dead spot, where the phone still says that it is online: the design stays open around a page that waits, and the page
  // opens by itself once the line is back (a plain reload would leave the browser's own error page)
  let dead = false;
  await page.route("**/*", (r) => (dead ? r.abort() : r.fallback()));
  await page.goto(BASE + "/games/wedding/sample/day", { waitUntil: "load" });
  await page.waitForTimeout(2500);
  dead = true;
  // (a page that the day does not fetch ahead)
  await page.locator('a[href$="/sample/living"]').first().evaluate((a) => a.click());
  const says = (words) => page.getByRole("heading", { level: 1, name: words }).waitFor({ timeout: 12000 }).then(() => true, () => false);
  if (!(await says(/out of signal/i))) fail("Space of Love on a dead line: no word that the page waits for the signal");
  await page.waitForTimeout(1500);
  if (!(await page.locator('a[href$="/sample/day"]').count().catch(() => 0))) fail("Space of Love on a dead line: the design around the page is gone");
  dead = false;
  const opened = await page.waitForFunction(() => ![...document.querySelectorAll("main h1")].some((h) => /signal|arrived|did not open/i.test(h.textContent)) && document.querySelector("main h1") && !document.querySelector("[data-opening]"), null, { timeout: 15000 }).then(() => true, () => false);
  if (!opened) fail("Space of Love: the page does not open by itself once the line is back");
  await ctx.close();
}

await browser.close();
console.log(notes.join("\n"));
if (failures.length) {
  console.error(`\nPhone pages: ${failures.length} problems\n` + failures.join("\n"));
  process.exit(1);
}
console.log(`\nPhone pages: the hint chip, the site bar and menu, tap targets on ${TAP_ROUTES.length} pages, /work-with-me's type, every blog post's headings, /journey's requests, two pages' contrast and the ways from page to page, all as they should be.`);
