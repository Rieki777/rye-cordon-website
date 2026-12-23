/*
 * Tap map: play a painted page's forest on a phone, the way a visitor does.
 * At several scroll depths it asks the page what each point should do
 * (plant, airship or nothing), taps a sample of every kind, and fails when:
 *   - a tap that should plant or launch an airship does nothing,
 *   - a tap that should do neither plants or launches,
 *   - a tap on open water, a tower, a tree, the soil or a floating airship gets no answer
 *     (a ring, a glow, a spore, a dip: every tap on the open painting is answered),
 *   - any plant ends up off the meadow (in the sky, the water or the roots),
 *   - a film airship (not its screen) swallows a tap,
 *   - the canvas is still being redrawn long after the last plant (a phone's battery pays for that),
 *   - with the cards out of the way (see my forest, build a village) any card on any painted page stays on screen,
 *   - the tap that brings the cards back also presses the link that was hidden under it.
 *
 *   node scripts/tapmap.mjs http://localhost:3000 [outDir] [--page=/roles] [--depths=0,1400]
 * With an outDir it also saves a screenshot per depth with the map drawn on.
 * Taps never reach the shared trail: its POSTs are blocked, so a run against
 * the live site leaves no test plants for other travelers to see.
 */

import { createRequire } from "module";
const require = createRequire(process.cwd() + "/package.json");
const { chromium, devices } = require("playwright");

const args = process.argv.slice(2);
const flag = (name) => args.find((a) => a.startsWith(`--${name}=`))?.split("=")[1];
const [baseArg, OUT] = args.filter((a) => !a.startsWith("--"));
const BASE = (baseArg || "http://localhost:3000").replace(/\/$/, "");
const PAGE = flag("page") || "/";
const DEPTHS = flag("depths") ? flag("depths").split(",").map(Number) : [0, 1400, 3000, 5000, 8000];
const STEP = 45;
const PER_KIND = 14;

const browser = await chromium.launch();
const failures = [];
const lines = [];
const fail = (m) => failures.push(m);

for (const depth of DEPTHS) {
  const ctx = await browser.newContext({ ...devices["iPhone 13"] });
  await ctx.route("**/api/trail**", (r) => (r.request().method() === "GET" ? r.continue() : r.abort()));
  const page = await ctx.newPage();
  const errs = [];
  page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + PAGE, { waitUntil: "load" });
  await page.waitForFunction(() => !!window.__lg, null, { timeout: 15000 });
  await page.waitForTimeout(3500);
  await page.evaluate((d) => window.scrollTo({ top: d, behavior: "instant" }), depth);
  await page.waitForTimeout(3200); // let any airship finish flying in

  // what the page says each point would do, and what sits on top there
  const grid = await page.evaluate((STEP) => {
    const out = [];
    for (let y = 105; y < innerHeight - 110; y += STEP)
      for (let x = 15; x < innerWidth; x += STEP) {
        const t = document.elementFromPoint(x, y);
        const zep = !!t?.closest(".zep") && !t.closest(".zep-screen");
        const link = !!t?.closest("a,button,input,textarea,select,label,summary,[role=button]");
        out.push({ x, y, would: window.__lg.would(x, y), zone: window.__lg.zoneAt(x, y), zep, link });
      }
    return out;
  }, STEP);
  const zepHits = grid.filter((g) => g.zep).length;
  if (zepHits) fail(`depth ${depth}: ${zepHits} points land on a film airship instead of passing through`);

  // tap a sample of each kind and check it did what the page promised
  const pick = (k) => {
    const all = grid.filter((g) => g.would === k && !g.link);
    const step = Math.max(1, Math.floor(all.length / PER_KIND));
    return all.filter((_, i) => i % step === 0).slice(0, PER_KIND);
  };
  const sample = [...pick("plant"), ...pick("ship"), ...pick("none")];
  const results = [];
  for (const g0 of sample) {
    // the airships drift, and the food forest button comes back between taps, so ask again right before the tap
    const now = await page.evaluate(([x, y]) => {
      const t = document.elementFromPoint(x, y);
      return { would: window.__lg.would(x, y), open: window.__lg.open(x, y), link: !!t?.closest("a,button,input,textarea,select,label,summary,[role=button]") };
    }, [g0.x, g0.y]);
    if (now.link) continue;
    const g = { ...g0, ...now };
    const before = await page.evaluate(() => window.__lg.stats());
    await page.touchscreen.tap(g.x, g.y);
    await page.waitForTimeout(240);
    // a card that opens a page is fine; come back and carry on
    if (new URL(page.url()).pathname !== PAGE || !(await page.evaluate(() => !!window.__lg))) {
      await page.goto(BASE + PAGE, { waitUntil: "load" });
      await page.waitForFunction(() => !!window.__lg, null, { timeout: 15000 });
      await page.waitForTimeout(1500);
      await page.evaluate((d) => window.scrollTo({ top: d, behavior: "instant" }), depth);
      await page.waitForTimeout(1300);
      continue;
    }
    const after = await page.evaluate(() => window.__lg.stats());
    const did = after.plants > before.plants ? "plant" : after.ships > before.ships ? "ship" : "none";
    results.push({ ...g, did, answered: after.answers > before.answers });
    const y = await page.evaluate(() => scrollY);
    if (Math.abs(y - depth) > 2) {
      await page.evaluate((d) => window.scrollTo({ top: d, behavior: "instant" }), depth);
      await page.waitForTimeout(400);
    }
  }
  const wrong = results.filter((r) => r.did !== r.would);
  for (const r of wrong.slice(0, 6)) fail(`depth ${depth}: tap at ${r.x},${r.y} should ${r.would} but did ${r.did} (zone ${r.zone})`);

  // an airship that sailed off or arrived between the question and the tap can turn an answer into a launch, so only "none" twice counts
  const ignored = results.filter((r) => r.would === "none" && r.did === "none" && r.open && !r.answered);
  for (const r of ignored.slice(0, 6)) fail(`depth ${depth}: tap at ${r.x},${r.y} on the open ${r.zone} got no answer`);

  // nothing grows off the meadow
  const off = await page.evaluate(() => {
    // every land keeps its own garden: mpe-forest-v1 (home), mpe-forest-v1-golden, ...
    const keys = Object.keys(localStorage).filter((k) => k.startsWith("mpe-forest-v1"));
    const plants = keys.flatMap((k) => JSON.parse(localStorage.getItem(k) || "{}").plants || []);
    return plants.filter((p) => window.__lg.zoneAtWorld(p.u, p.v) !== "meadow").length;
  });
  if (off) fail(`depth ${depth}: ${off} saved plants are off the meadow`);
  if (errs.length) fail(`depth ${depth}: page errors: ${errs.join(" | ")}`);

  const count = (k) => grid.filter((g) => g.would === k).length;
  lines.push(
    `depth ${String(depth).padStart(4)}: open meadow ${count("plant")}, open sky ${count("ship")}, other ${count("none")} of ${grid.length} points; ` +
      `tapped ${results.length}, ${results.length - wrong.length} did what they should, ${results.filter((r) => r.answered).length} answered without growing anything`,
  );

  if (OUT) {
    await page.evaluate(
      ([grid, results]) => {
        const o = document.createElement("div");
        o.style.cssText = "position:fixed;inset:0;z-index:99999;pointer-events:none";
        const color = { plant: "rgba(31,163,31,.55)", ship: "rgba(32,80,255,.55)", none: "rgba(0,0,0,.12)" };
        for (const g of grid) {
          const r = results.find((q) => q.x === g.x && q.y === g.y);
          const s = document.createElement("div");
          const bad = r && r.did !== r.would;
          s.style.cssText = `position:absolute;left:${g.x - 6}px;top:${g.y - 6}px;width:12px;height:12px;border-radius:50%;background:${bad ? "#e00" : color[g.would]};${r ? "border:2px solid #fff;" : ""}`;
          o.appendChild(s);
        }
        document.body.appendChild(o);
      },
      [grid, results],
    );
    const slug = PAGE === "/" ? "home" : PAGE.replace(/\W+/g, "-").replace(/^-|-$/g, "");
    await page.screenshot({ path: `${OUT}/tapmap-${slug}-${depth}.jpg`, type: "jpeg", quality: 60 });
  }
  await ctx.close();
}

const land = async (options, path) => {
  const ctx = await browser.newContext(options);
  await ctx.route("**/api/trail**", (r) => (r.request().method() === "GET" ? r.continue() : r.abort()));
  const page = await ctx.newPage();
  await page.goto(BASE + path, { waitUntil: "load" });
  await page.waitForFunction(() => !!window.__lg, null, { timeout: 15000 });
  await page.waitForTimeout(2500);
  return { ctx, page };
};

// two neighbors are threaded, light runs along the thread, and then the land rests
{
  const { ctx, page } = await land({ ...devices["iPhone 13"] }, "/speaking");
  // down to a screen with two open spots a plant's width apart
  let pair = null;
  for (let y = 600; y < 9000 && !pair; y += 600) {
    await page.evaluate((y) => window.scrollTo({ top: y, behavior: "instant" }), y);
    await page.waitForTimeout(700);
    pair = await page.evaluate(() => {
      for (let y = 140; y < innerHeight - 120; y += 20)
        for (let x = 20; x < innerWidth - 100; x += 20) if ([0, 40, 80].every((d) => window.__lg.would(x + d, y) === "plant")) return [x, y];
      return null;
    });
  }
  if (!pair) fail("/speaking: no open meadow for two neighbors");
  else {
    await page.touchscreen.tap(...pair);
    await page.waitForTimeout(400);
    await page.touchscreen.tap(pair[0] + 80, pair[1]);
    const from = Date.now();
    // a butterfly can still be visiting, so it gets a while: what matters is that it ends
    const rested = await page.waitForFunction(() => !window.__lg.busy(), null, { timeout: 25000, polling: 250 }).then(() => true, () => false);
    const { plants } = await page.evaluate(() => window.__lg.stats());
    if (plants !== 2) fail(`/speaking: two taps on open meadow grew ${plants} plants`);
    if (!rested) fail("/speaking: the canvas is still being redrawn 25 s after the last plant");
    else lines.push(`at rest ${((Date.now() - from) / 1000).toFixed(1)} s after the last plant`);
  }

  // see my forest: the next tap brings the cards back, and does nothing else
  await page.evaluate(() => {
    const link = [...document.querySelectorAll("main a[href]")].find((a) => a.offsetHeight >= 40);
    window.scrollTo({ top: link.getBoundingClientRect().top + scrollY - innerHeight * 0.4, behavior: "instant" });
  });
  await page.waitForTimeout(1500);
  const spot = await page.evaluate(() => {
    const r = [...document.querySelectorAll("main a[href]")].find((a) => a.offsetHeight >= 40).getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2, location.href, Math.round(scrollY)];
  });
  await page.evaluate(() => document.querySelector(".lg-chip").click());
  await page.getByRole("button", { name: "See my forest" }).click();
  await page.waitForTimeout(1100);
  await page.touchscreen.tap(spot[0], spot[1]);
  await page.waitForTimeout(900);
  const back = await page.evaluate(() => ({ at: location.href, y: Math.round(scrollY), aside: document.documentElement.classList.contains("lg-seeing") })).catch(() => ({ at: page.url() }));
  if (back.at !== spot[2] || Math.abs(back.y - spot[3]) > 2) fail(`/speaking: the tap that brings the cards back also pressed the link under it (${back.at}, scroll ${back.y})`);
  else if (back.aside) fail("/speaking: a tap in 'see my forest' does not bring the cards back");
  await ctx.close();
}

// the cards step aside on every painted page
for (const path of PAGE === "/" ? ["/", "/games", "/journey", "/reel", "/blog", "/blog/lead-with-heart", "/book", "/book/neighborgood", "/speaking", "/work-with-me", "/roles", "/contact", "/resources", "/sources", "/anastasia", "/no-such-page"] : [PAGE]) {
  const { ctx, page } = await land({ viewport: { width: 1440, height: 900 } }, path);
  for (const aside of ["lg-seeing", "lg-building"]) {
    const left = await page.evaluate(async (aside) => {
      document.documentElement.classList.add(aside);
      await new Promise((done) => setTimeout(done, 900));
      // anything on the page that still has words, a picture or paper to show
      const seen = [...document.querySelectorAll("main *")].filter((e) => {
        if (e.closest(".zep, .lg-clearing, .ex-plant-hint, .sr-only") || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
        const r = e.getBoundingClientRect();
        if (r.width < 8 || r.height < 8 || r.bottom < 80 || r.top > innerHeight) return false;
        const cs = getComputedStyle(e);
        return e.matches("img, video, iframe, canvas, svg") || cs.backgroundImage !== "none" || !/^rgba\(.*, 0\)$|transparent/.test(cs.backgroundColor) || [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim());
      });
      document.documentElement.classList.remove(aside);
      return seen.slice(0, 3).map((e) => `${e.tagName.toLowerCase()}.${String(e.className.baseVal ?? e.className).split(" ").join(".")} "${(e.textContent || "").trim().slice(0, 30)}"`);
    }, aside);
    if (left.length) fail(`${path}: with ${aside} on, the page still shows ${left.join(", ")}`);
  }
  await ctx.close();
}
await browser.close();

console.log(`${PAGE}\n` + lines.join("\n"));
if (failures.length) {
  console.error(`\nTap map: ${failures.length} problem(s):\n- ` + failures.join("\n- "));
  process.exit(1);
}
console.log("\nTap map: every tap did what it should on a phone.");
