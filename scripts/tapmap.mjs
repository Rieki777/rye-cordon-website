/*
 * Tap map: play a painted page's forest on a phone, the way a visitor does.
 * At several scroll depths it asks the page what each point should do
 * (plant, airship or nothing), taps a sample of every kind, and fails when:
 *   - a tap that should plant or launch an airship does nothing,
 *   - a tap that should do nothing plants or launches,
 *   - any plant ends up off the meadow (in the sky, the water or the roots),
 *   - a zeppelin (not its film screen) swallows a tap.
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
  await page.waitForTimeout(3200); // let any zeppelin finish flying in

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
  if (zepHits) fail(`depth ${depth}: ${zepHits} points land on a zeppelin instead of passing through`);

  // tap a sample of each kind and check it did what the page promised
  const pick = (k) => {
    const all = grid.filter((g) => g.would === k && !g.link);
    const step = Math.max(1, Math.floor(all.length / PER_KIND));
    return all.filter((_, i) => i % step === 0).slice(0, PER_KIND);
  };
  const sample = [...pick("plant"), ...pick("ship"), ...pick("none")];
  const results = [];
  for (const g0 of sample) {
    // the zeppelins drift and bob, so ask again right before the tap
    const now = await page.evaluate(([x, y]) => window.__lg.would(x, y), [g0.x, g0.y]);
    const g = { ...g0, would: now };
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
    results.push({ ...g, did });
    const y = await page.evaluate(() => scrollY);
    if (Math.abs(y - depth) > 2) {
      await page.evaluate((d) => window.scrollTo({ top: d, behavior: "instant" }), depth);
      await page.waitForTimeout(400);
    }
  }
  const wrong = results.filter((r) => r.did !== r.would);
  for (const r of wrong.slice(0, 6)) fail(`depth ${depth}: tap at ${r.x},${r.y} should ${r.would} but did ${r.did} (zone ${r.zone})`);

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
      `tapped ${results.length}, ${results.length - wrong.length} did what they should`,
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
await browser.close();

console.log(`${PAGE}\n` + lines.join("\n"));
if (failures.length) {
  console.error(`\nTap map: ${failures.length} problem(s):\n- ` + failures.join("\n- "));
  process.exit(1);
}
console.log("\nTap map: every tap did what it should on a phone.");
