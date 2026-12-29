/*
 * Tap map: play a painted page's forest on a phone, the way a visitor does.
 * It looks up the scroll depths where each kind of land lies open (the cards move
 * with every edit), asks the page there what each point should do (plant, airship
 * or nothing), taps a sample of every kind, and fails when:
 *   - a tap that should plant or launch an airship does nothing,
 *   - a tap that should do neither plants or launches,
 *   - a tap on open water, a tower, a tree, the soil or a floating airship gets no answer
 *     (a ring, a glow, a spore, a dip: every tap on the open painting is answered),
 *   - any plant ends up off the meadow (in the sky, the water or the roots),
 *   - a film airship (not its screen) swallows a tap,
 *   - the canvas is still being redrawn long after the last plant (a phone's battery pays for that),
 *   - with the cards out of the way (see my forest, build a village) any card on any painted page stays on screen,
 *   - the tap that brings the cards back also presses the link that was hidden under it,
 *   - a plant grows anywhere but under the finger once the window's height has changed (a phone's address bar),
 *   - a tap on the open land opens a film, because an airship moved its screen under the finger,
 *   - plants slide over their ground while the page scrolls, or an airship loses its place when the phone is turned,
 *   - a phone is offered a switch that needs a mouse.
 *
 *   node scripts/tapmap.mjs http://localhost:3000 [outDir] [--page=/roles] [--depths=0,1400]
 * With an outDir it also saves a screenshot per depth with the map drawn on.
 * Taps never reach the shared trail: its POSTs are blocked, so a run against
 * the live site leaves no test plants for other travelers to see.
 */

import { createRequire } from "module";
import { scrollRest, tapSays, watchTaps } from "./scroll-rest.mjs";
const require = createRequire(process.cwd() + "/package.json");
const { chromium, devices } = require("playwright");

const args = process.argv.slice(2);
const flag = (name) => args.find((a) => a.startsWith(`--${name}=`))?.split("=")[1];
const [baseArg, OUT] = args.filter((a) => !a.startsWith("--"));
const BASE = (baseArg || "http://localhost:3000").replace(/\/$/, "");
const PAGE = flag("page") || "/";
const STEP = 45;
const PER_KIND = 14;

const browser = await chromium.launch();
const failures = [];
const lines = [];
const fail = (m) => failures.push(m);

/** the depths where the most of each kind of land lies open between the cards: three for the meadow, one for each of the rest */
async function openDepths() {
  const ctx = await browser.newContext({ ...devices["iPhone 13"] });
  await ctx.route("**/api/trail**", (r) => r.abort());
  const page = await ctx.newPage();
  await page.goto(BASE + PAGE, { waitUntil: "load" });
  await page.waitForFunction(() => !!window.__lg && !!document.querySelector("main h1"), null, { timeout: 30000 });
  await page.waitForTimeout(2500);
  const seen = [];
  const end = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  for (let y = 0; y < end + 500; y += 500) {
    const at = Math.min(y, end);
    await page.evaluate((y) => window.scrollTo({ top: y, behavior: "instant" }), at);
    await page.waitForTimeout(450);
    seen.push({ at, ...(await page.evaluate(() => {
      const n = {};
      for (let y = 105; y < innerHeight - 110; y += 15) for (let x = 15; x < innerWidth; x += 15) if (window.__lg.open(x, y)) n[window.__lg.zoneAt(x, y)] = (n[window.__lg.zoneAt(x, y)] ?? 0) + 1;
      return n;
    })) });
  }
  await ctx.close();
  const picked = [];
  for (const kind of ["meadow", "meadow", "meadow", "sky", "soil", "water", "blocked"]) {
    const best = seen.filter((s) => s[kind] && picked.every((p) => Math.abs(p - s.at) >= 700)).sort((a, b) => b[kind] - a[kind])[0];
    // a depth already picked may show this kind too
    if (best && !picked.some((p) => (seen.find((s) => s.at === p)?.[kind] ?? 0) >= best[kind] && kind !== "meadow")) picked.push(best.at);
  }
  if (!seen.some((s) => s.meadow >= 8)) fail(`${PAGE}: no open meadow between the cards at any depth`);
  return picked.sort((a, b) => a - b);
}
const DEPTHS = flag("depths") ? flag("depths").split(",").map(Number) : await openDepths();

for (const depth of DEPTHS) {
  const ctx = await browser.newContext({ ...devices["iPhone 13"] });
  await watchTaps(ctx);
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
        out.push({ x, y, would: window.__lg.would(x, y), zone: window.__lg.zoneAt(x, y), open: window.__lg.open(x, y), zep, link });
      }
    return out;
  }, STEP);
  const zepHits = grid.filter((g) => g.zep).length;
  if (zepHits) fail(`depth ${depth}: ${zepHits} points land on a film airship instead of passing through`);

  // tap a sample of each kind and check it did what the page promised
  const pick = (k, n = PER_KIND, only = () => true) => {
    const all = grid.filter((g) => g.would === k && !g.link && only(g));
    const step = Math.max(1, Math.floor(all.length / n));
    return all.filter((_, i) => i % step === 0).slice(0, n);
  };
  // where nothing grows: mostly on the open painting (it owes an answer), and a few on the cards (they owe none)
  const sample = [...pick("plant"), ...pick("ship"), ...pick("none", PER_KIND, (g) => g.open), ...pick("none", 5, (g) => !g.open)];
  const results = [];
  for (const g0 of sample) {
    // a tap right after a scroll is taken for a finger that stops a fling, and a slow machine hears of its scrolls late
    await scrollRest(page);
    // the airships drift, and the food forest button comes back between taps, so ask again right before the tap
    const now = await page.evaluate(([x, y]) => {
      const t = document.elementFromPoint(x, y);
      // a phone gives a tap right beside a button to the button (a finger has a width), so the rim of a film's screen is the film's
      const rim = [...document.querySelectorAll(".zep-screen")].some((s) => {
        const r = s.getBoundingClientRect();
        return getComputedStyle(s).pointerEvents !== "none" && x > r.left - 22 && x < r.right + 22 && y > r.top - 22 && y < r.bottom + 22;
      });
      return { would: window.__lg.would(x, y), open: window.__lg.open(x, y), link: rim || !!t?.closest("a,button,input,textarea,select,label,summary,[role=button]") };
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
    // a tap meant for the land must not open a film because its airship was just moving out of the way
    if (await page.evaluate(() => document.documentElement.classList.contains("film-open"))) {
      fail(`depth ${depth}: a tap at ${g.x},${g.y} on the open ${g.zone} opened a film: the airship's screen moved under the finger`);
      await page.keyboard.press("Escape");
      await page.waitForTimeout(700);
      continue;
    }
    const after = await page.evaluate(([x, y]) => ({ ...window.__lg.stats(), would: window.__lg.would(x, y) }), [g.x, g.y]);
    const did = after.plants > before.plants ? "plant" : after.ships > before.ships ? "ship" : "none";
    const says = did === g.would && (did !== "none" || !g.open || after.answers > before.answers) ? "" : `: ${before.plants} plants before and ${after.plants} after, ${await tapSays(page, g.x, g.y)}`;
    results.push({ ...g, did, says, answered: after.answers > before.answers, moved: after.would !== g.would });
    const y = await page.evaluate(() => scrollY);
    if (Math.abs(y - depth) > 2) {
      await page.evaluate((d) => window.scrollTo({ top: d, behavior: "instant" }), depth);
      await page.waitForTimeout(400);
    }
  }
  // Two things can change between the question and the tap. An airship drifts under the finger: then it says its name, and
  // that is an answer too. Or the page moves (a picture arrives further up): then the page itself says something else now.
  const wrong = results.filter((r) => r.did !== r.would && !r.moved && !(r.would === "ship" && r.did === "none" && r.answered));
  for (const r of wrong.slice(0, 6)) fail(`depth ${depth}: tap at ${r.x},${r.y} should ${r.would} but did ${r.did} (zone ${r.zone})${r.says}`);

  // an airship that sailed off or arrived between the question and the tap can turn an answer into a launch, so only "none" twice counts
  const ignored = results.filter((r) => r.would === "none" && r.did === "none" && r.open && !r.answered);
  for (const r of ignored.slice(0, 6)) fail(`depth ${depth}: tap at ${r.x},${r.y} on the open ${r.zone} got no answer${r.says}`);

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

const land = async (options, path, watch) => {
  const ctx = await browser.newContext(options);
  if (watch) await ctx.addInitScript(watch);
  await watchTaps(ctx);
  await ctx.route("**/api/trail**", (r) => (r.request().method() === "GET" ? r.continue() : r.abort()));
  const page = await ctx.newPage();
  await page.goto(BASE + path, { waitUntil: "load" });
  await page.waitForFunction(() => !!window.__lg && !!document.querySelector("main h1") && !document.querySelector(".page-wait"), null, { timeout: 30000 });
  await page.waitForTimeout(2500);
  await scrollRest(page);
  return { ctx, page };
};

// two neighbors are threaded, light runs along the thread, and then the land rests
{
  const { ctx, page } = await land({ ...devices["iPhone 13"] }, "/speaking");
  // down to a screen with two open spots a plant's width apart
  let pair = null;
  for (let y = 600; y < 9000 && !pair; y += 600) {
    await page.evaluate((y) => window.scrollTo({ top: y, behavior: "instant" }), y);
    await scrollRest(page);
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
    if (plants !== 2) fail(`/speaking: two taps on open meadow grew ${plants} plants; of the second, ${await tapSays(page, pair[0] + 80, pair[1])}`);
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
  await scrollRest(page);
  await page.touchscreen.tap(spot[0], spot[1]);
  await page.waitForTimeout(900);
  const back = await page.evaluate(() => ({ at: location.href, y: Math.round(scrollY), aside: document.documentElement.classList.contains("lg-seeing") })).catch(() => ({ at: page.url() }));
  if (back.at !== spot[2] || Math.abs(back.y - spot[3]) > 2) fail(`/speaking: the tap that brings the cards back also pressed the link under it (${back.at}, scroll ${back.y})`);
  else if (back.aside) fail("/speaking: a tap in 'see my forest' does not bring the cards back");
  await ctx.close();
}

// where every plant is really drawn: the point its picture is drawn from is its foot in the soil
const watchFeet = () => {
  window.__feet = [];
  const draw = CanvasRenderingContext2D.prototype.drawImage;
  CanvasRenderingContext2D.prototype.drawImage = function (...a) {
    if (a.length === 9 && a[0] instanceof HTMLImageElement && this.canvas.classList.contains("lg-canvas")) {
      const m = this.getTransform();
      const r = this.canvas.getBoundingClientRect();
      window.__feet.push([r.left + (m.e * r.width) / this.canvas.width, r.top + (m.f * r.height) / this.canvas.height]);
      if (window.__feet.length > 400) window.__feet.splice(0, 200);
    }
    return draw.apply(this, a);
  };
};

// a phone's address bar comes and goes, so the window's height changes long after the page has loaded
{
  const { ctx, page } = await land({ ...devices["iPhone 13"], viewport: { width: 390, height: 664 } }, "/speaking", watchFeet);
  const openLand = () =>
    page.evaluate(() => {
      const out = [];
      for (let y = 130; y < innerHeight - 30; y += 14) for (let x = 20; x < innerWidth - 20; x += 14) if (window.__lg.would(x, y) === "plant") out.push([x, y]);
      return out;
    });
  // a depth where the land lies open in the short window and in the taller ones: the taps come right after the change, with no scroll between
  const openAt = async (height) => {
    await page.setViewportSize({ width: 390, height });
    await page.waitForTimeout(700);
    return (await openLand()).length;
  };
  for (let y = 600, found = false; y < 9000 && !found; y += 400) {
    await page.evaluate((y) => window.scrollTo({ top: y, behavior: "instant" }), y);
    await page.waitForTimeout(800);
    if ((await openLand()).length < 30) continue;
    found = (await openAt(745)) > 11 && (await openAt(844)) > 11;
    await openAt(664);
  }
  const worst = [];
  const tap = async (when) => {
    await scrollRest(page);
    const spots = await openLand();
    // the lowest open spot: a drawing that is stretched or cut goes most wrong there
    const at = spots[spots.length - 1];
    if (!at) return fail(`/speaking, ${when}: no open meadow left to tap`);
    await page.evaluate(() => (window.__feet.length = 0));
    await page.touchscreen.tap(...at);
    await page.waitForTimeout(450);
    const off = await page.evaluate((at) => Math.min(...window.__feet.map((f) => Math.hypot(f[0] - at[0], f[1] - at[1]))), at);
    worst.push(off);
    if (!(off < 1.5)) fail(`/speaking, ${when}: a tap at ${at} grew its plant ${off === Infinity ? "nowhere on the canvas" : `${off.toFixed(1)} px away`}; ${await tapSays(page, ...at)}`);
  };
  for (const height of [664, 745, 664, 844]) {
    await page.setViewportSize({ width: 390, height });
    await page.waitForTimeout(1100);
    await tap(`the window ${height} px tall`);
  }
  // some browsers move the bar without a word: the height is another one and no resize event says so
  await page.evaluate(() => {
    const full = innerHeight;
    Object.defineProperty(window, "innerHeight", { configurable: true, get: () => full - 100 });
  });
  await tap("the address bar back without a resize event");
  lines.push(`plants grow within ${Math.max(...worst).toFixed(1)} px of the finger, whatever the address bar does`);

  // the page glides: every plant moves in the same frame as the ground it stands on
  const slide = await page.evaluate(
    () =>
      new Promise((done) => {
        const plants = JSON.parse(localStorage.getItem("mpe-forest-v1-speaking")).plants;
        const track = document.querySelector(".fj-track");
        const from = scrollY;
        const after = new MessageChannel(); // its message arrives once the frame has been drawn
        let n = 0;
        let worst = 0;
        after.port1.onmessage = () => {
          const t = track.getBoundingClientRect();
          if (n > 2) for (const f of window.__feet) worst = Math.max(worst, Math.min(...plants.map((p) => Math.hypot(t.left + p.u * t.width - f[0], t.top + p.v * t.height - f[1]))));
          window.__feet.length = 0;
          if (++n > 60) done(worst);
          else requestAnimationFrame(tick);
        };
        const tick = () => {
          if (n < 40) window.scrollTo({ top: from - n * 36, behavior: "instant" });
          after.port2.postMessage(0);
        };
        requestAnimationFrame(tick);
      }),
  );
  if (slide > 1) fail(`/speaking: while the page scrolls, plants slide up to ${slide.toFixed(1)} px over their ground`);
  lines.push(`while the page scrolls, plants stay within ${slide.toFixed(1)} px of their ground`);

  // the field guide, from the phone's menu: nothing in it asks for a mouse, even when a script presses with one
  await page.getByRole("button", { name: "Toggle menu" }).click();
  await page.getByRole("button", { name: "Your food forest" }).click();
  await page.waitForTimeout(700);
  const guide = await page.evaluate(() => document.querySelector(".lg-panel")?.innerText ?? "");
  if (!/Your food forest/.test(guide)) fail("/speaking: the menu's row does not open the field guide");
  if (/as I move|\bclick\b/i.test(guide)) fail("/speaking: on a phone the field guide offers what needs a mouse");
  await ctx.close();
}

// a phone turned on its side and back: the painting is another size, and every airship keeps its place on it
{
  const { ctx, page } = await land({ ...devices["iPhone 13"], viewport: { width: 390, height: 844 } }, "/");
  const sky = await page.evaluate(() => {
    for (let y = 100; y < innerHeight - 100; y += 12) for (let x = 60; x < innerWidth - 60; x += 12) if (window.__lg.would(x, y) === "ship") return [x, y];
    return null;
  });
  if (sky) await page.touchscreen.tap(...sky);
  await page.waitForTimeout(700);
  const moored = () =>
    page.evaluate(() => {
      const t = document.querySelector(".fj-track");
      return [...document.querySelectorAll(".lg-ship")].map((s) => Math.max(Math.abs(s.offsetLeft / t.offsetWidth - s.dataset.u), Math.abs(s.offsetTop / t.offsetHeight - s.dataset.v)));
    });
  for (const [width, height] of [[844, 390], [390, 844]]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(1200);
    const off = await moored();
    if (!off.length) fail(`/ at ${width}x${height}: no airship is up`);
    if (off.some((d) => d > 0.005)) fail(`/ at ${width}x${height}: an airship has lost its place on the painting (off by ${(Math.max(...off) * 100).toFixed(1)}%)`);
  }
  await ctx.close();
}

// the cards step aside on every painted page
for (const path of PAGE === "/" ? ["/", "/games", "/journey", "/reel", "/blog", "/blog/lead-with-heart", "/book", "/book/neighborgood", "/book/long-table", "/speaking", "/work-with-me", "/roles", "/contact", "/resources", "/sources", "/anastasia", "/no-such-page"] : [PAGE]) {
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
