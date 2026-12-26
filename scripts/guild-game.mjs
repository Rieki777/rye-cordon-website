/*
 * Guild Builder, played to its end in both of its places, the way a visitor plays it: by reading the cards.
 *   - /games, on a small phone and on a computer: nothing of the game is fetched before its button is pressed; the press
 *     moves nothing and brings the focus along; the cards alone are enough to find a perfect guild; another tree comes with
 *     another hand; a guild that fails can be tried again; Back puts the game away; a round is found again after a reload,
 *     by itself or behind the button for a reader who has moved on; a press right after the Tab that led to the button counts;
 *     a game that was asked for over a dead line doesn't open over somebody who reads elsewhere when the line is back;
 *     the cross never lies on the board; every tap target is 44 px tall, and axe finds nothing serious in any state
 *   - /gift: the same puzzle for seeds, once: a perfect guild earns two, a reload opens on the harvest and never on another
 *     try, and the wheel has two spins
 *
 *   node scripts/guild-game.mjs http://localhost:3000 [shotsDir]
 * It only reads (GET): it makes nothing on the server it is pointed at.
 */

import { createRequire } from "module";
import { mkdirSync, readFileSync } from "fs";
import path from "path";

const require = createRequire(import.meta.url);
const { chromium, devices } = require("playwright");
const AXE = readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");

const [baseArg, SHOTS] = process.argv.slice(2);
const BASE = (baseArg || "http://localhost:3000").replace(/\/$/, "");
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const PHONE = { ...devices["Pixel 5"], viewport: { width: 360, height: 640 }, screen: { width: 360, height: 640 } };
const DESK = { viewport: { width: 1280, height: 800 } };

const failures = [];
const check = (at, what, yes, more = "") => {
  if (!yes) failures.push(`${at}: ${what}${more === "" ? "" : ` (${more})`}`);
  console.log(`${yes ? "ok  " : "FAIL"} ${at}: ${what}${more === "" ? "" : ` (${more})`}`);
};

const browser = await chromium.launch();
async function open(route, device) {
  const ctx = await browser.newContext({ reducedMotion: "reduce", bypassCSP: true, ...device });
  await ctx.route("**/*", (r) => (r.request().method() === "GET" ? r.continue() : r.abort()));
  const page = await ctx.newPage();
  const seen = { asked: [], errors: [] };
  page.on("request", (r) => seen.asked.push(r.url()));
  page.on("pageerror", (e) => seen.errors.push(String(e.message).slice(0, 200)));
  await page.goto(BASE + route, { waitUntil: "load", timeout: 60000 });
  await page.evaluate(() => document.fonts.ready);
  return { ctx, page, seen, shot: (name) => SHOTS && page.screenshot({ path: path.join(SHOTS, `guild-${name}.png`) }) };
}

/* ---------- a player who only knows what the cards say ---------- */

const JOBS = ["Feeds the soil", "Makes mulch", "Reaches deep", "Hides plants by scent", "Calls the pollinators", "Covers the ground"];
const LAYERS = ["Shrub", "Herb", "Ground cover", "Root"];
/** the land and the hand, as they are written on the page */
const read = (page) =>
  page.evaluate(() => {
    const land = [...(document.querySelector(".gg-land") ?? document.querySelector(".gf-bar-land")).children].map((e) => e.textContent).join(" ");
    const cards = [...document.querySelectorAll(".gf-hand .gf-plant")].map((b, at) => {
      const [first, climates] = [...b.querySelectorAll(".gf-plant-facts")].map((e) => e.textContent);
      const [, layer, from, to] = first.match(/^(.+?), zones (\d+) to (\d+)/);
      return { at, name: b.querySelector(".gf-plant-name").childNodes[0].textContent, layer, from: +from, to: +to, climates: climates.split(", "), does: b.querySelector(".gf-plant-jobs").textContent.split(" · ") };
    });
    return { climate: land.match(/Cold|Temperate|Mediterranean|Subtropical|Tropical|Arid/)[0], zone: +land.match(/zone (\d+)/)[1], cards };
  });
const lives = (c, land) => land.zone >= c.from && land.zone <= c.to && c.climates.includes(land.climate) && LAYERS.includes(c.layer) && c.does.some((j) => JOBS.includes(j)) && !c.does.includes("Spreads fast");
function solve(land) {
  const good = land.cards.filter((c) => lives(c, land));
  const found = (four) => JOBS.every((j) => four.some((c) => c.does.includes(j))) && new Set(four.map((c) => c.layer)).size >= 3;
  for (let a = 0; a < good.length; a++) for (let b = a + 1; b < good.length; b++) for (let c = b + 1; c < good.length; c++) for (let d = c + 1; d < good.length; d++) if (found([good[a], good[b], good[c], good[d]])) return [good[a], good[b], good[c], good[d]];
  return null;
}
const choose = async (page, cards) => {
  for (const c of cards) await page.locator(".gf-hand .gf-plant").nth(c.at).click();
};

/** what axe calls serious or critical, and tap targets under 44 px */
async function scan(at, page, inside, targets) {
  if (!(await page.evaluate(() => !!window.axe))) await page.addScriptTag({ content: AXE });
  const found = await page.evaluate(async (s) => (await window.axe.run(s, { resultTypes: ["violations"] })).violations.filter((v) => /serious|critical/.test(v.impact)).map((v) => `${v.id}: ${v.nodes[0]?.target?.join(" ")}`), inside);
  check(at, "axe finds nothing serious", !found.length, found.join("; "));
  if (!targets) return;
  const small = await page.evaluate((s) => [...document.querySelectorAll(`${s} :is(button, summary, a)`)].filter((e) => e.getClientRects().length && e.getBoundingClientRect().height < 43.5).map((e) => `${(e.getAttribute("aria-label") ?? e.textContent).trim().slice(0, 30)} ${Math.round(e.getBoundingClientRect().height)}px`), inside);
  check(at, "every tap target is 44 px tall", !small.length, small.join(", "));
}

/* ---------- /games ---------- */

// (the names of the built files and of the painted sheets)
const HEAVY = /GuildRound|GuildBuilder|guildPuzzle|\/gift-|styles\/gift|wedding\/plants|images\/space\/(?:leaf|plants|evergreen)|images\/games\/(?:crown-|guild-grown)/;
for (const [name, device] of [["phone", PHONE], ["computer", DESK]]) {
  const at = `/games on a ${name}`;
  const { ctx, page, seen, shot } = await open("/games", device);
  try {
    const button = page.getByRole("button", { name: "Deal me a tree" });
    await button.waitFor({ timeout: 30000 });
    await page.waitForTimeout(1500);
    await button.evaluate((b) => window.scrollTo({ top: window.scrollY + b.getBoundingClientRect().top - window.innerHeight * 0.6, behavior: "instant" }));
    await page.waitForTimeout(1200);
    check(at, "nothing of the game is fetched before the press", !seen.asked.some((u) => HEAVY.test(u)), seen.asked.filter((u) => HEAVY.test(u)).join(" "));
    await scan(`${at}, closed`, page, "#guild", name === "phone");
    const y = await page.evaluate(() => window.scrollY);
    await button.click();
    await page.locator("#guild .gf-board").waitFor({ timeout: 20000 });
    await page.waitForTimeout(700);
    const now = await page.evaluate(() => ({ y: window.scrollY, focus: document.activeElement?.textContent }));
    check(at, "the press moves nothing", now.y === y, `${y} to ${now.y}`);
    check(at, "the focus comes along", now.focus === "A guild for the apple", now.focus);
    await scan(`${at}, dealt`, page, "#guild", name === "phone");
    await shot(`${name}-dealt`);

    // a perfect guild, from what the cards say
    const first = await read(page);
    const four = solve(first);
    check(at, "the cards are enough to find a perfect guild", !!four, `${first.climate}, zone ${first.zone}, ${first.cards.length} plants`);
    if (four) {
      await choose(page, four);
      // both stay in sight while the hand scrolls by, and at its end they leave together
      const deep = await page.evaluate(async () => {
        const [card, cross, board] = ["#guild", "#guild .gg-close", "#guild .gf-board"].map((s) => document.querySelector(s));
        const middle = (e) => ((r) => [r.left + r.width / 2, r.top + r.height / 2, r.width / 2])(e.getBoundingClientRect());
        const top = window.scrollY + card.getBoundingClientRect().top;
        let deep = 0;
        for (let y = top - 100; y < top + card.offsetHeight; y += 40) {
          window.scrollTo({ top: y, behavior: "instant" });
          await new Promise((next) => requestAnimationFrame(next));
          const [[x1, y1, r1], [x2, y2, r2]] = [middle(cross), middle(board)];
          deep = Math.max(deep, r1 + r2 - Math.hypot(x1 - x2, y1 - y2));
        }
        return Math.round(deep);
      });
      check(at, "the cross never lies on the board, all the way down the hand", deep < 6, `${deep} px`);
      await page.getByRole("button", { name: "Plant the guild" }).click();
      await page.getByRole("heading", { name: "9 of 9" }).waitFor({ timeout: 10000 });
      check(at, "it is called perfect", (await page.locator(".gg-score").textContent()).startsWith("A perfect guild: all six jobs, three layers, and every plant at home on the land."));
      await scan(`${at}, a perfect guild`, page, "#guild", name === "phone");
      await page.waitForTimeout(500);
      await shot(`${name}-perfect`);
      await page.getByRole("button", { name: "Deal me another tree" }).click();
    }
    await page.waitForTimeout(700);
    const title = await page.locator("#guild h3").textContent();
    check(at, "another tree is another tree", /^A guild for the /.test(title) && title !== "A guild for the apple", title);

    // four that can't live there, then another try with the same tree
    const second = await read(page);
    const poor = second.cards.filter((c) => !lives(c, second)).slice(0, 4);
    await choose(page, poor);
    await page.waitForTimeout(300);
    await page.evaluate(() => window.location.reload()).catch(() => {});
    await page.locator("#guild .gf-board").waitFor({ timeout: 30000 });
    await page.waitForTimeout(900);
    const asLeft = async (what) => {
      const kept = await page.evaluate(() => ({ title: document.querySelector("#guild h3").textContent, chosen: [...document.querySelectorAll("#guild .gf-plant.is-on")].map((b) => b.querySelector(".gf-plant-name").childNodes[0].textContent) }));
      check(at, what, kept.title === title && kept.chosen.sort().join() === poor.map((c) => c.name).sort().join(), `${kept.title}: ${kept.chosen.join(", ")}`);
    };
    await asLeft("a reload finds the same tree and the same four");

    // the same over a slow line, for a reader who moves before the game is back
    let come;
    const slow = new Promise((go) => (come = go));
    await page.route(/GuildRound/, async (r) => (await slow, r.continue()));
    await page.evaluate(() => window.location.reload()).catch(() => {});
    await button.waitFor({ timeout: 30000 });
    await page.waitForTimeout(400);
    await page.evaluate(() => window.dispatchEvent(new Event("wheel")));
    come();
    await page.waitForTimeout(1500);
    check(at, "it opens over nobody who has moved on", (await page.locator("#guild .gf-board").count()) === 0);
    await button.click();
    await page.locator("#guild .gf-board").waitFor({ timeout: 20000 });
    await page.waitForTimeout(700);
    await asLeft("and the button still has the same tree and the same four");
    await page.unroute(/GuildRound/);
    await page.getByRole("button", { name: "Plant the guild" }).click();
    await page.getByRole("button", { name: "Try this one again" }).waitFor({ timeout: 10000 });
    check(at, "a guild that fails is told so", /^[0-4] of 9$/.test(await page.locator("#guild h3").textContent()), await page.locator(".gg-score").textContent());
    await scan(`${at}, a poor guild`, page, "#guild", name === "phone");
    await page.waitForTimeout(500);
    await page.getByRole("button", { name: "Try this one again" }).click();
    await page.waitForTimeout(600);
    check(at, "it can be tried again, with the same four", (await page.locator("#guild .gf-plant.is-on").count()) === 4);

    // and away with it
    await page.goBack();
    await button.waitFor({ timeout: 10000 });
    await page.waitForTimeout(400);
    const away = await page.evaluate(() => ({ path: window.location.pathname, focus: document.activeElement?.textContent, top: document.querySelector("#guild").getBoundingClientRect().top, h: window.innerHeight }));
    check(at, "Back puts it away, on the same page, with the card in sight", away.path === "/games" && away.focus === "Deal me a tree" && away.top > 0 && away.top < away.h, JSON.stringify(away));
    check(at, "no errors", !seen.errors.length, seen.errors.join("; "));
  } catch (e) {
    check(at, "could be played to the end", false, String(e.message).split("\n")[0].slice(0, 200));
    await shot(`${name}-failed`);
  }
  await ctx.close();
}

/* ---------- /games, by somebody quick on the keyboard: the page still glides to the button when Enter comes ---------- */
{
  const at = "/games by keyboard";
  const { ctx, page, seen, shot } = await open("/games", { ...DESK, reducedMotion: "no-preference" });
  try {
    const button = page.getByRole("button", { name: "Deal me a tree" });
    // once at leisure, so that the game's code is here and answers at once
    await button.click({ timeout: 30000 });
    await page.locator("#guild .gf-board").waitFor({ timeout: 20000 });
    await page.waitForTimeout(700);
    await page.goBack();
    await button.waitFor({ timeout: 10000 });
    await page.waitForTimeout(700);
    await button.evaluate((b) => {
      const before = [...document.querySelectorAll("main :is(a, button)")].filter((e) => e.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING).at(-1);
      before.scrollIntoView({ block: "end", behavior: "instant" });
      before.focus({ preventScroll: true });
    });
    await page.waitForTimeout(500);
    await page.keyboard.press("Tab");
    const far = await button.evaluate((b) => b === document.activeElement && b.getBoundingClientRect().top > window.innerHeight);
    await page.keyboard.press("Enter");
    const opened = await page.locator("#guild .gf-board").waitFor({ timeout: 5000 }).then(() => true, () => false);
    check(at, "Tab and Enter in one go open the game", far && opened, far ? "" : "the button was in sight already, so this proved nothing");
    check(at, "no errors", !seen.errors.length, seen.errors.join("; "));
  } catch (e) {
    check(at, "could be opened", false, String(e.message).split("\n")[0].slice(0, 200));
    await shot("keyboard-failed");
  }
  await ctx.close();
}

/* ---------- /games over a dead line: somebody asks for the game, asks again, and goes on reading meanwhile ---------- */
{
  const at = "/games over a dead line";
  const { ctx, page, seen, shot } = await open("/games", PHONE);
  try {
    let dead = true;
    for (const lost of [/GuildRound/, /\/robots\.txt/]) await page.route(lost, (r) => (dead ? r.abort() : r.continue()));
    const button = page.locator("#guild .gg-deal");
    await button.click({ timeout: 30000 });
    await page.getByText("The garden didn't arrive.").waitFor({ timeout: 20000 });
    await button.click();
    await page.getByText("Still no signal.").waitFor({ timeout: 20000 });
    const reading = () => page.evaluate(() => Math.round(document.querySelector("#how").getBoundingClientRect().top));
    await page.evaluate(() => document.querySelector("#how").scrollIntoView({ behavior: "instant", block: "start" }));
    await page.waitForTimeout(700);
    const before = await reading();
    const fresh = page.waitForEvent("load", { timeout: 30000 });
    dead = false;
    await fresh;
    await button.waitFor({ timeout: 30000 });
    await page.waitForTimeout(2500);
    const after = await reading();
    check(at, "the page comes back where they read, and nothing opens over it", Math.abs(after - before) < 60 && !(await page.locator("#guild .gf-board").count()), `${before} to ${after}`);
    await button.click();
    await page.locator("#guild .gf-board").waitFor({ timeout: 20000 });
    check(at, "the button deals", (await page.locator("#guild h3").textContent()) === "A guild for the apple");
    check(at, "no errors", !seen.errors.length, seen.errors.join("; "));
  } catch (e) {
    check(at, "could be played", false, String(e.message).split("\n")[0].slice(0, 200));
    await shot("dead-line-failed");
  }
  await ctx.close();
}

/* ---------- /gift: the same puzzle for seeds, once ---------- */
{
  const at = "/gift";
  const { ctx, page, seen, shot } = await open("/gift", PHONE);
  try {
    await page.getByRole("button", { name: "Play Guild Builder" }).click({ timeout: 30000 });
    await page.locator(".gf-hand").waitFor({ timeout: 20000 });
    const said = await page.locator(".gf-guild").textContent();
    check(at, "the gift plays for seeds", said.includes("Five points earn one seed, and a perfect nine earns two."));
    const four = solve(await read(page));
    check(at, "its cards are enough to find a perfect guild", !!four);
    if (four) {
      await choose(page, four);
      await page.getByRole("button", { name: "Plant the guild" }).click();
      const gather = page.getByRole("button", { name: "Gather your seeds" });
      await gather.waitFor({ timeout: 10000 });
      check(at, "a perfect guild is worth two seeds", /9\sof\s9\spoints\. +That's two seeds\./.test(await page.locator(".gf-verdict").textContent()));
      check(at, "and offers neither another tree nor another try", (await page.getByRole("button", { name: /another|again/i }).count()) === 0);
      // a reload can't buy another try
      await page.reload({ waitUntil: "load" });
      const wheel = page.getByRole("button", { name: "To the wheel" });
      await wheel.waitFor({ timeout: 30000 });
      check(at, "a reload opens on the harvest", (await page.locator(".gf-harvest").textContent()).includes("two seeds") && (await page.getByRole("button", { name: /^Play / }).count()) === 0);
      const record = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("gift-seeds:")).map((k) => JSON.parse(localStorage.getItem(k))));
      check(at, "it is kept as it always was", record.length === 1 && record[0].seeds === 2 && record[0].played === 1 && record[0].games?.join() === "guild" && record[0].line.startsWith("A perfect guild:"), JSON.stringify(record));
      await wheel.click();
      await page.locator(".gf-stage .gf-seeds").waitFor({ timeout: 10000 });
      check(at, "the wheel has two spins", (await page.locator(".gf-stage .gf-seed.is-won").count()) === 2);
      await shot("gift-wheel");
    }
    check(at, "no errors", !seen.errors.length, seen.errors.join("; "));
  } catch (e) {
    check(at, "could be played to the wheel", false, String(e.message).split("\n")[0].slice(0, 200));
    await shot("gift-failed");
  }
  await ctx.close();
}

await browser.close();
if (failures.length) {
  console.error(`\n${failures.length} failed:\n  ${failures.join("\n  ")}`);
  process.exit(1);
}
console.log("\nGuild Builder plays to its end in both places.");
