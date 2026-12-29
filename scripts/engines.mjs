/*
 * The main pages in the other browsers' engines: Safari's (WebKit, as an
 * iPhone) and Firefox's (on a desktop). Everything else in the suite runs in
 * Chromium, so a page could break on every iPhone and no check would say so.
 *
 * On each page: it draws, its painting shows, nothing throws, nothing scrolls
 * sideways. Then, once per engine: the phone's menu opens and closes, a tap on
 * the open meadow plants something, and Back lands where you were.
 *
 *   node scripts/engines.mjs http://localhost:3000 [webkit|firefox]
 * It only reads (GET): it makes nothing on the server it is pointed at.
 */

import { createRequire } from "module";
import { scrollRest, tapSays, watchTaps } from "./scroll-rest.mjs";

const require = createRequire(import.meta.url);
const { webkit, firefox, devices } = require("playwright");
const [baseArg, only] = process.argv.slice(2);
const BASE = (baseArg || "http://localhost:3000").replace(/\/$/, "");
const PAGES = ["/", "/games", "/work-with-me", "/couples", "/contact", "/roles", "/speaking", "/journey", "/reel", "/blog", "/blog/governance-without-hierarchy", "/book", "/book/neighborgood", "/book/long-table", "/resources", "/anastasia", "/space", "/games/wedding"];
const failures = [];
/** the page each engine is on, so one that stops answering can be named */
const on = {};

async function engine(name, type, options) {
  const phone = !!options.hasTouch;
  const browser = await type.launch();
  const ctx = await browser.newContext({ ...options, bypassCSP: false });
  await watchTaps(ctx);
  // nothing this script does may write, and no other host may decide whether it passes
  await ctx.route("**/*", (r) => (r.request().method() === "GET" && r.request().url().startsWith(BASE) ? r.continue() : r.abort()));
  const fail = (m) => failures.push(`${name}: ${m}`);
  const open = async (route) => {
    on[name] = route;
    const page = await ctx.newPage();
    page.on("pageerror", (e) => fail(`${route} threw: ${String(e.message).slice(0, 200)}`));
    page.on("response", (r) => r.status() >= 400 && r.url().startsWith(BASE) && !/\/api\//.test(r.url()) && fail(`${route} asked for ${r.url().slice(BASE.length)} and got ${r.status()}`));
    await page.goto(BASE + route, { waitUntil: "load", timeout: 60000 });
    await page.waitForSelector("main h1", { state: "attached", timeout: 30000 }).catch(async () => {
      const says = await page.evaluate(() => document.body.innerText.replace(/\s+/g, " ").trim().slice(0, 160)).catch(() => "nothing (the page does not answer)");
      throw new Error(`${route} has no title after 30 s; it shows: ${says}`);
    });
    return page;
  };
  const y = (page) => page.evaluate(() => Math.round(window.scrollY));
  const jump = async (page, to) => {
    await page.evaluate((to) => window.scrollTo({ top: to, behavior: "instant" }), to);
    // the page has heard of the scroll, however late: a tap right after it is taken for a finger that stops a fling
    await scrollRest(page);
  };

  for (const route of PAGES) {
    const page = await open(route);
    await page.waitForTimeout(700);
    const seen = await page.evaluate(() => {
      const painting = document.querySelector("[data-painting]");
      const pictures = painting ? [...painting.querySelectorAll("img")] : [];
      return {
        words: document.querySelector("main")?.innerText.trim().length ?? 0,
        over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        painted: !painting || pictures.length === 0 || pictures.some((i) => i.naturalWidth > 0),
        broken: document.querySelector(".page-wait") ? "is still waiting for its code" : /This page didn't load/.test(document.body.innerText) ? "shows the error page" : "",
      };
    });
    if (seen.words < 60) fail(`${route} has almost no words (${seen.words} characters)`);
    if (seen.over > 1) fail(`${route} scrolls ${seen.over}px sideways`);
    if (!seen.painted) fail(`${route}: its painting never arrived`);
    if (seen.broken) fail(`${route} ${seen.broken}`);
    await page.close();
  }

  if (phone) {
    const page = await open("/speaking");
    const toggle = page.locator("header button[aria-expanded]");
    await toggle.click();
    if (!(await page.locator("#mobile-menu a").first().isVisible())) fail("the menu does not open");
    await toggle.click();
    if (await page.locator("#mobile-menu").count()) fail("the menu does not close");
    await page.close();

    const land = await open("/games");
    await land.waitForFunction(() => !!window.__lg, null, { timeout: 20000 }).catch(() => fail("/games: the living ground never woke"));
    // a spot of open meadow on this screen, looked for from the top of the page down
    let grew = false;
    let why = "no open meadow on any screen of the page";
    for (let top = 0; top < 9000 && !grew; top += 500) {
      await jump(land, top);
      const spot = await land.evaluate(() => {
        for (let sy = 140; sy < innerHeight - 140; sy += 30)
          for (let x = 30; x < innerWidth - 20; x += 40) {
            const el = document.elementFromPoint(x, sy);
            if (el && !el.closest("a, button, header, footer, .ex-card, .zep, [role=dialog]") && window.__lg.would(x, sy) === "plant") return [x, sy];
          }
        return null;
      });
      if (!spot) continue;
      const before = await land.evaluate(() => window.__lg.stats().plants);
      await land.touchscreen.tap(spot[0], spot[1]);
      await land.waitForTimeout(700);
      const after = await land.evaluate(() => window.__lg.stats().plants);
      grew = after > before;
      if (grew) break;
      why = `tapped at ${spot} with the page at ${await y(land)}, ${before} plants before and ${after} after; ${await tapSays(land, ...spot)}`;
      break;
    }
    if (!grew) fail(`/games: a tap on the open meadow plants nothing (${why})`);
    await land.close();
  }

  // Back and Forward keep your place
  const page = await open("/blog");
  await jump(page, 1800);
  const from = await y(page);
  await page.evaluate(() => [...document.querySelectorAll('main a[href^="/blog/"]')].find((a) => a.getBoundingClientRect().top > 100)?.click());
  await page.waitForFunction(() => /^\/blog\/./.test(location.pathname));
  await page.waitForTimeout(1500);
  if ((await y(page)) > 5) fail("a writing opened from the list does not start at its top");
  await page.goBack();
  await page.waitForTimeout(2000);
  if (Math.abs((await y(page)) - from) > 80) fail(`Back to the list of writings lands at ${await y(page)}, not at ${from}`);
  await browser.close();
  console.log(`${name}: looked at ${PAGES.length} pages`);
}

const runs = [
  ["webkit", webkit, { ...devices["iPhone 13"] }],
  ["firefox", firefox, { viewport: { width: 1280, height: 800 } }],
].filter(([n]) => !only || n === only);

/** An engine's walk takes about a minute and a half. One that has not come back in four has stopped answering. */
const HUNG = 4 * 60_000;
const walk = (n, t, o) => {
  let timer;
  const hung = new Promise((_, no) => (timer = setTimeout(() => no(new Error(`stopped answering on ${on[n]}`)), HUNG)));
  return Promise.race([engine(n, t, o), hung]).finally(() => clearTimeout(timer));
};
await Promise.all(
  runs.map(([n, t, o]) =>
    walk(n, t, o)
      .catch((e) => {
        if (!/stopped answering/.test(e.message)) throw e;
        // on a busy machine that happens to a browser; twice in a row, it is the page
        console.log(`${n} ${e.message}: once more, in a fresh browser`);
        return walk(n, t, o);
      })
      .catch((e) => failures.push(`${n}: ${String(e.message).split("\n")[0]}`)),
  ),
);
if (failures.length) {
  console.error(`\nOther engines: ${failures.length} problems\n` + [...new Set(failures)].join("\n"));
  process.exit(1);
}
console.log("\nSafari's and Firefox's engines: every page draws, the menu works, a tap plants, and Back keeps your place.");
process.exit(0); // a browser that hung may still hold the door open
