/*
 * Space of Love, end to end, part two: the land designer's later rounds, driven
 * through the real screens of a running build on a desktop and on an emulated
 * iPhone 13. Part one (the wedding rite, the sample, the picture, the property
 * line) is scripts/wedding-e2e.mjs, and the helpers both share are in
 * scripts/e2e-kit.mjs.
 *
 * What it walks: the starters on /w/new?way=land (one tree in a pot, a small yard,
 * a full hectare); the garden three ways (a mixed polyculture, a young forest
 * garden with its sun window, rows); a guild around a fruit tree; how whole the
 * design is and the order to design in; wild neighbors and their homes; the
 * sun, the wind and the water (windows on a house, scent on the breeze, a
 * windbreak, the first swale and pond); the layers and the names; a corner for a
 * child (made, handed over, two things placed, the long press out); where a plant
 * is now; a planting day for a land design (called, a household, a claim from a
 * second browser, the day reader, the print pack and the keepsake book); sharing
 * (public page with no cookies, the library and its four tabs, starting from
 * someone else's design, making it private); photos on the living map, on a tree's
 * own page and through the years; the year, the kin and who the land is for;
 * and what is private, through the API.
 *
 *   node scripts/space-e2e.mjs http://localhost:3000
 *
 * Start the site with the memory store first, so designs vanish with it:
 *   WEDDING_STORE=memory NODE_ENV=production PORT=3000 node dist/index.js
 * DESIGN COUNT: 5. The server allows 5 new designs an hour per address, and this
 * script makes five that count: a full hectare (desktop), one tree in a pot
 * (desktop), a small yard (phone), one started from the hectare's public
 * copy in the library (desktop), and a hectare begun by a person named Rowan
 * (the starter has rowans). The settlement uses the hectare and the one started
 * from its public copy: it makes no design of its own. Run it against a fresh server, and restart the
 * server before every run (and after scripts/wedding-e2e.mjs, which makes five).
 * Three lanes run side by side (the hectare, the pot, the yard on a phone) and a
 * whole run takes under five minutes.
 * It prints one line per check, saves a screenshot to e2e-failures/space-e2e/ for
 * every check that fails, and exits 1 when anything failed.
 *
 * Where the script uses the API directly instead of a screen, a comment says so.
 * Nothing here edits app code: when a check fails, the app is the suspect.
 */

import {
  sayComing,
  FRESH,
  noCspRefusal, BASE, beginReady, closeShare, fromMapFit, KNOWN_FIT, keepLink, openShare, closeDetails, detailSheet, layersGroup, openDetails, openTab, showTabOf, DESK, PHONE, addHousehold, axeScan, browser, check, claim, defer, finish, goStage, lane, makeJpeg, mainText, mapSvg, must, noSideways, openGift, openLandPanel, opened, paletteGroup,
  person, press, ready, sidOf, tapMap, text, until, viewOf, waitText, waitNoText,
  refuseLiveWrites,
} from "./e2e-kit.mjs";
import { checkTools } from "./e2e-tools.mjs";

refuseLiveWrites();

const ONLY = (process.env.E2E_ONLY ?? "").split(",").filter(Boolean);
const on = (name) => !ONLY.length || ONLY.includes(name);

/* ------------------------------------------------------------ small helpers */

/** The "p" in a polygon, by the usual ray cast. */
function inPoly(poly, p) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Whether a point stands on the land: inside the property line when there is one, else inside the rectangle. */
function onLand(land, p) {
  if (land.boundary?.length >= 3) return inPoly(land.boundary, p);
  return p.x >= 0 && p.y >= 0 && p.x <= land.widthM && p.y <= land.depthM;
}

/** Every point an item stands on: its spot, the end of a row, the points of a line, the corners of an area. */
function pointsOf(it) {
  const pts = [];
  if (it.at) pts.push(it.at);
  if (it.row) pts.push(it.row);
  if (it.path) pts.push(...it.path);
  return pts;
}

/** The land's own words for what is where: the JSON of the whole view, to read its text for a name. */
const raw = async (ctx, sid) => JSON.stringify(await viewOf(ctx, sid));

/** The new-design form for a land design, with a starter chosen by its name on the page. */
async function beginLand(page, { name, nameA, starter }) {
  await page.goto(`${BASE}/w/new?way=land`);
  await page.getByRole("radiogroup", { name: "Where would you like to begin?" }).waitFor();
  await page.getByLabel(/call this land/i).fill(name);
  await page.getByLabel("Your name, if you like", { exact: true }).fill(nameA);
  if (starter) await press(page, page.getByRole("radio", { name: starter }));
  await beginReady(page, /^Begin your design/); // the Begin button rests for 6 seconds (a form sent sooner is treated as a bot)
  await press(page, page.getByRole("button", { name: /^Begin your design/ }));
  await page.waitForURL(/\/w\/[^/]+\/(design|place)/, { timeout: 30000 });
  await ready(page);
  // a new design's first screen carries "This is your private link": only "Done, it is kept" closes it
  must(await keepLink(page, 15000), "the first screen of a new design does not show the private link card");
  return sidOf(page);
}

/** The items of a design, as the server holds them. */
const itemsOf = async (ctx, sid) => (await viewOf(ctx, sid)).plan.items;
const landOf = async (ctx, sid) => (await viewOf(ctx, sid)).plan.land;

/** The details of the selected item: on a phone they rise in a sheet. */

/** Open a folding card by the name of its button. */
async function unfold(page, name, root = page) {
  // the cards live in a tab (Grow or Land): bring it forward first
  // (a card's name is in its heading, not always in the button, so the panel is found by the words, with a leading ^ dropped)
  if (root === page) await showTabOf(page, page.getByText(name instanceof RegExp ? new RegExp(name.source.replace(/^\^/, ""), name.flags) : name));
  const b = root.getByRole("button", { name, exact: false }).first();
  await b.waitFor();
  if ((await b.getAttribute("aria-expanded")) !== "true") await press(page, b);
}

/** axe and the sideways scroll on the screen as it is, with a name for the line. */
async function scan(page, label) {
  const width = page.viewportSize()?.width ?? 390;
  if (page.__phone) await noSideways(page);
  await axeScan(page, label, width);
}

/** A place on the land away from everything on it, as meters: the middle of the biggest gap inside the line. */
function freeSpot(land, items, margin = 5) {
  const poly = land.boundary?.length >= 3 ? land.boundary : [{ x: 0, y: 0 }, { x: land.widthM, y: 0 }, { x: land.widthM, y: land.depthM }, { x: 0, y: land.depthM }];
  const xs = poly.map((p) => p.x);
  const ys = poly.map((p) => p.y);
  const step = Math.max(0.1, Math.max(land.widthM, land.depthM) / 60);
  const marks = items.flatMap((it) => {
    const pts = pointsOf(it);
    if (it.area && it.at) {
      // an area is its middle and its corners, so a place is not set on top of one
      const { w, h } = it.area;
      pts.push({ x: it.at.x - w / 2, y: it.at.y - h / 2 }, { x: it.at.x + w / 2, y: it.at.y - h / 2 }, { x: it.at.x - w / 2, y: it.at.y + h / 2 }, { x: it.at.x + w / 2, y: it.at.y + h / 2 });
    }
    return pts;
  });
  let best = null;
  for (let x = Math.min(...xs); x <= Math.max(...xs); x += step) {
    for (let y = Math.min(...ys); y <= Math.max(...ys); y += step) {
      const p = { x, y };
      if (!inPoly(poly, p)) continue;
      // keep clear of the line itself
      let edge = Infinity;
      for (const q of poly) edge = Math.min(edge, Math.hypot(q.x - x, q.y - y));
      if (edge < margin) continue;
      let near = Infinity;
      for (const m of marks) near = Math.min(near, Math.hypot(m.x - x, m.y - y));
      if (!best || near > best.near) best = { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, near };
    }
  }
  must(best, "there is no free spot on the land to tap");
  return best;
}

/**
 * A place inside the line, in meters, where the map has nothing under a finger: no plant, place or line answers there
 * (a crown or a tap pad that reaches it would take the tap and select the thing instead).
 */
async function bareSpot(page, land, margin = 2) {
  const svg = mapSvg(page);
  await svg.evaluate((e) => e.scrollIntoView({ block: "center" }));
  const poly = land.boundary?.length >= 3 ? land.boundary : [{ x: 0, y: 0 }, { x: land.widthM, y: 0 }, { x: land.widthM, y: land.depthM }, { x: 0, y: land.depthM }];
  const spot = await svg.evaluate(
    (e, { poly, margin }) => {
      const vb = e.viewBox.baseVal;
      const r = e.getBoundingClientRect();
      const inside = (p) => {
        let c = false;
        for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
          if (poly[i].y > p.y !== poly[j].y > p.y && p.x < ((poly[j].x - poly[i].x) * (p.y - poly[i].y)) / (poly[j].y - poly[i].y) + poly[i].x) c = !c;
        }
        return c;
      };
      const edge = (p) => Math.min(...poly.map((q) => Math.hypot(q.x - p.x, q.y - p.y)));
      const xs = poly.map((q) => q.x);
      const ys = poly.map((q) => q.y);
      const step = Math.max(0.2, Math.max(...xs, ...ys) / 80);
      let best = null;
      for (let x = Math.min(...xs); x <= Math.max(...xs); x += step) {
        for (let y = Math.min(...ys); y <= Math.max(...ys); y += step) {
          const p = { x, y };
          if (!inside(p) || edge(p) < margin) continue;
          const cx = r.left + (x / vb.width) * r.width;
          const cy = r.top + (y / vb.height) * r.height;
          // the place must be on the screen (a zoomed map is cut by its frame) and the top thing there must be the map itself
          const top = document.elementFromPoint(cx, cy);
          if (!top || !e.contains(top)) continue;
          // the finger is about 12 px wide: nothing may answer within that
          const bare = [[0, 0], [12, 0], [-12, 0], [0, 12], [0, -12]].every(([dx, dy]) => !document.elementsFromPoint(cx + dx, cy + dy).some((el) => el.closest("[data-hit]")));
          if (bare && (!best || edge(p) > best.e)) best = { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, e: edge(p) };
        }
      }
      return best;
    },
    { poly, margin },
  );
  must(spot, "the map has no bare place left to tap");
  return spot;
}

/** Tap the map at a place in meters. */
async function tapAt(page, mx, my) {
  const svg = mapSvg(page);
  await svg.evaluate((e) => e.scrollIntoView({ block: "center" }));
  const info = await svg.evaluate((e) => {
    const vb = e.viewBox.baseVal;
    const r = e.getBoundingClientRect();
    return { w: vb.width, d: vb.height, rw: r.width, rh: r.height };
  });
  const position = { x: Math.round((mx / info.w) * info.rw), y: Math.round((my / info.d) * info.rh) };
  if (page.__phone) await svg.tap({ position });
  else await svg.click({ position });
  await page.waitForTimeout(150);
}

/** Choose a palette entry by its name, in a group, and tap a free spot to place it. Returns the new item. */
async function placeFromPalette(page, ctx, sid, group, name, { spot, margin } = {}) {
  const before = await itemsOf(ctx, sid);
  const g = await paletteGroup(page, group);
  await press(page, g.getByRole("button", { name }).first());
  const at = spot ?? freeSpot(await landOf(ctx, sid), before, margin);
  await tapAt(page, at.x, at.y);
  const after = await until(async () => {
    const now = await itemsOf(ctx, sid);
    return now.length > before.length ? now : null;
  }, 8000, `${group} / ${name} to be placed`);
  const known = new Set(before.map((i) => i.id));
  return { item: after.find((i) => !known.has(i.id)), at };
}

/* ------------------------------------------------------ the hectare (desktop) */

async function hectare() {
  const { ctx, page: pg } = await person(DESK, "hectare");
  let sid = null;
  const items = () => itemsOf(ctx, sid);
  const land = () => landOf(ctx, sid);

  await check("a starter: A full hectare, begun from /w/new?way=land, lays the books' layout and opens the design", pg, async () => {
    sid = await beginLand(pg, { name: "Willow Hectare", nameA: "Asha", starter: /A full hectare/ });
    await until(async () => /\/design$/.test(new URL(pg.url()).pathname), 20000, "the design to open");
    await ready(pg);
    const all = await items();
    must(all.length >= 15, `the hectare starter laid ${all.length} items`);
  });
  if (!sid) return;
  await check("the hectare starter: a soft irregular line, and every item stands inside it", pg, async () => {
    const l = await land();
    must(l.boundary?.length > 4 && l.boundarySoft === true, `the land has ${l.boundary?.length} corners, soft ${l.boundarySoft}`);
    const hectares = (l.widthM * l.depthM) / 10000;
    must(hectares > 0.5 && hectares < 3, `the land's box is ${l.widthM} by ${l.depthM}`);
    const outside = [];
    for (const it of await items()) for (const p of pointsOf(it)) if (!onLand(l, p)) outside.push(`${it.label} (${it.role}) at ${p.x},${p.y}`);
    must(!outside.length, `${outside.length} points stand outside the line: ${outside.slice(0, 5).join("; ")}`);
    await scan(pg, "hectare /design");
  });

  /* ---- Today: one nudge on the Grow tab, Another, Not today, and the rest day ---- */
  const todayCard = () => pg.locator("[data-today]");
  const nudgeWords = async () => (await todayCard().locator("[data-today-nudge] p").first().innerText()).replace(/\s+/g, " ").trim();
  await check("Today: the Grow tab's card shows one nudge; Another changes it; Not today rests it, and Show it anyway brings it back", pg, async () => {
    await openTab(pg, "Grow");
    await todayCard().waitFor({ timeout: 10000 });
    must((await todayCard().count()) === 1, `${await todayCard().count()} Today cards on the Grow tab`);
    await todayCard().locator("[data-today-nudge]").waitFor();
    must((await todayCard().locator("[data-today-nudge]").count()) === 1, "the card shows more than one nudge");
    const first = await nudgeWords();
    must(first.length > 10, `the nudge says "${first}"`);
    await scan(pg, "hectare Today card (a nudge)");
    await press(pg, todayCard().getByRole("button", { name: "Another", exact: true }));
    await until(async () => (await nudgeWords()) !== first, 4000, "Another to show a different nudge");
    await press(pg, todayCard().getByRole("button", { name: "Not today", exact: true }));
    await todayCard().locator("[data-today-resting]").waitFor({ timeout: 4000 });
    must(/Resting until tomorrow/.test(await todayCard().innerText()), "the resting card does not say it rests until tomorrow");
    must((await todayCard().locator("[data-today-nudge]").count()) === 0, "a nudge still shows while the card rests");
    await scan(pg, "hectare Today card (resting)");
    await press(pg, todayCard().getByRole("button", { name: "Show it anyway", exact: true }));
    await todayCard().locator("[data-today-nudge]").waitFor({ timeout: 4000 });
    must((await todayCard().locator("[data-today-resting]").count()) === 0, "the card still rests after Show it anyway");
  });
  await check("Today: choosing today's weekday as the rest day in Settings makes the card say It is your rest day; Simply rest rests it; No rest day puts the nudges back", pg, async () => {
    const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
    // today on the land: its own clock when it has one, else this phone's calendar (the same sums as landToday)
    const clock = (await viewOf(ctx, sid)).clock;
    const now = new Date();
    const day = clock && Number.isFinite(clock.offsetMin) ? new Date(now.getTime() + clock.offsetMin * 60000).getUTCDay() : now.getDay();
    await goStage(pg, "settings");
    await pg.getByLabel("Rest day", { exact: true }).selectOption({ label: WEEKDAYS[day] });
    await pg.getByText(`Kept: your rest day is ${WEEKDAYS[day]}.`).waitFor({ timeout: 8000 });
    await goStage(pg, "design");
    await openTab(pg, "Grow");
    const rest = todayCard().locator("[data-today-nudge=rest]");
    await rest.waitFor({ timeout: 10000 });
    must(/It is your rest day/.test(await rest.innerText()), `the card says "${(await rest.innerText()).replace(/\s+/g, " ").slice(0, 100)}"`);
    await scan(pg, "hectare Today card (the rest day)");
    await press(pg, todayCard().getByRole("button", { name: "Simply rest", exact: true }));
    await todayCard().locator("[data-today-resting]").waitFor({ timeout: 4000 });
    must(/Rest well/.test(await todayCard().innerText()), "the rested card does not say rest well");
    await press(pg, todayCard().getByRole("button", { name: "Show it anyway", exact: true }));
    await todayCard().locator("[data-today-nudge=rest]").waitFor({ timeout: 4000 });
    // back to no rest day, so the rest of the run sees the ordinary nudges
    await goStage(pg, "settings");
    await pg.getByLabel("Rest day", { exact: true }).selectOption({ label: "No rest day" });
    await pg.getByText("Kept: no rest day.").waitFor({ timeout: 8000 });
    await goStage(pg, "design");
    await openTab(pg, "Grow");
    await todayCard().locator("[data-today-nudge]").waitFor({ timeout: 10000 });
    must((await todayCard().locator("[data-today-nudge=rest]").count()) === 0, "the rest day's card stays after No rest day");
  });

  /* ---- the garden three ways ---- */
  let garden = null;
  await check("a garden placed is a mixed polyculture, and What grows here? offers its mix", pg, async () => {
    const placed = await placeFromPalette(pg, ctx, sid, "Shelter and ways", /^Garden/);
    garden = placed.item;
    must(garden.role === "garden", `placed a ${garden.role}`);
    must(!garden.style || garden.style === "polyculture", `a new garden is "${garden.style}", not a mixed polyculture`);
    must(!garden.row, "a new garden is drawn as a row");
    const ask = pg.getByRole("heading", { name: "What grows here?" });
    await ask.waitFor();
    const offer = await ask.locator("xpath=ancestor::section[1]").innerText();
    must(/blended like a meadow/.test(offer), `the offer does not describe a meadow: ${offer.slice(0, 200)}`);
    await scan(pg, "hectare garden offer");
    await press(pg, pg.getByRole("button", { name: "Plant this mix", exact: true }));
    await until(async () => (await items()).find((i) => i.id === garden.id)?.mix?.length >= 8, 8000, "the mix to be kept on the garden");
    garden = (await items()).find((i) => i.id === garden.id);
    must(garden.mix.length <= 40, `the mix holds ${garden.mix.length} kinds`);
    await pg.getByRole("heading", { name: "What grows here?" }).waitFor({ state: "hidden" });
  });
  await check("the garden's panel: How it grows, a mix with annuals and perennials by layer, and what it gives by season", pg, async () => {
    const style = pg.getByRole("group", { name: "How it grows" });
    await style.waitFor();
    const names = (await style.getByRole("radio").evaluateAll((rs) => rs.map((r) => r.closest("label")?.innerText.split("\n")[0].trim()))) ?? [];
    must(JSON.stringify(names) === JSON.stringify(["Mixed polyculture", "Young forest garden", "Rows"]), `the three ways are ${JSON.stringify(names)}`);
    must(await style.getByRole("radio", { name: /Mixed polyculture/ }).isChecked(), "the mixed polyculture is not the chosen style");
    const body = await pg.locator("section[aria-labelledby^='mix-']").innerText();
    must(/Annual/.test(body) && /Perennial/.test(body), `the mix does not hold both annuals and perennials: ${body.slice(0, 300)}`);
    must(/what it gives by season/i.test(await text(pg)), "no seasons for the harvest");
    must(await pg.getByRole("button", { name: "Suggest a mix again" }).isVisible(), "no way to suggest the mix again");
    await scan(pg, "hectare garden panel");
  });
  await check("a young forest garden: it grows between the young trees, and says the sun window", pg, async () => {
    const style = pg.getByRole("group", { name: "How it grows" });
    await press(pg, style.getByRole("radio", { name: /Young forest garden/ }));
    await until(async () => (await items()).find((i) => i.id === garden.id)?.style === "young-forest", 8000, "the style to be kept");
    await pg.getByRole("heading", { name: "The young trees it grows between" }).waitFor();
    // trees near the garden are chosen for you; when none are, tick the first
    const boxes = pg.getByRole("group", { name: "The young trees it grows between" }).getByRole("checkbox");
    if (!(await pg.getByText("The sun between them").count())) {
      must(await boxes.count(), "the hectare has no trees to grow a young forest garden between");
      await boxes.first().check();
    }
    await pg.getByText("The sun between them").first().waitFor();
    const sun = await pg.getByText("The sun between them").first().locator("xpath=ancestor::*[contains(@class,'wr-notice') or self::section or self::div][1]").innerText().catch(() => "");
    must(/mostly sunny for|already shade the ground/.test(await text(pg)), `no sun window in words: ${sun.slice(0, 200)}`);
    await press(pg, pg.getByText("How I worked it out").first());
    await scan(pg, "hectare young forest garden");
  });
  await check("a garden in rows is one tap away, and the stages of a young forest give their mixes", pg, async () => {
    const style = pg.getByRole("group", { name: "How it grows" });
    await press(pg, style.getByRole("radio", { name: /^Rows/ }));
    await until(async () => (await items()).find((i) => i.id === garden.id)?.style === "rows", 8000, "rows to be kept");
    await press(pg, style.getByRole("radio", { name: /Mixed polyculture/ }));
    await until(async () => { const g = (await items()).find((i) => i.id === garden.id); return !g.style || g.style === "polyculture"; }, 8000, "the polyculture to come back");
  });

  /* ---- a guild ---- */
  let tree = null;
  await check("a guild: a fruit tree offers Want the ... guild?, a pick is changed, the helpers are planted", pg, async () => {
    const g = await paletteGroup(pg, "Food forest");
    await press(pg, g.getByRole("button", { name: /^Low tree/ }));
    const at = freeSpot(await land(), await items());
    await tapAt(pg, at.x, at.y);
    await pg.getByRole("heading", { name: "What is it?" }).waitFor();
    const sugg = pg.getByRole("group", { name: "Plants that suit your land" });
    const names = (await sugg.getByRole("button").allInnerTexts()).map((n) => n.trim());
    const pick = names.findIndex((n) => /apple|pear|plum|cherry|peach/i.test(n));
    must(pick >= 0, `no apple, pear, plum, cherry or peach among the low trees: ${names.join(", ")}`);
    await press(pg, sugg.getByRole("button").nth(pick));
    await pg.getByRole("heading", { name: "What is it?" }).waitFor({ state: "hidden" });
    tree = (await items()).find((i) => i.role === "layer-plant" && i.layer === 2 && i.plantId);
    const offer = pg.getByText(/^Want the .* guild\? A ring of helpers for it\.$/);
    await offer.first().waitFor({ timeout: 8000 });
    await press(pg, pg.getByRole("button", { name: "See it", exact: true }));
    const sheet = pg.getByRole("dialog");
    await sheet.getByText(/ guild$/).first().waitFor();
    await scan(pg, "hectare guild sheet");
    // each job has its candidates: choose a different one where there is a choice
    const was = await sheet.locator("button[aria-pressed=true]").count();
    const jobs = sheet.locator("fieldset");
    let changed = false;
    for (let i = 0; i < (await jobs.count()) && !changed; i++) {
      const open = jobs.nth(i).locator("button[aria-pressed=false]").filter({ hasNotText: "Skip this one" });
      if (await open.count()) {
        await press(pg, open.first());
        changed = true;
      }
    }
    must(changed, "no job offered a second plant to choose");
    const plant = sheet.getByRole("button", { name: /^Plant this guild/ });
    const label = await plant.innerText();
    const n = Number(label.match(/(\d+) helper/i)?.[1] ?? 0);
    must(n >= 1, `the plant button says "${label}"`);
    await press(pg, plant);
    await until(async () => (await items()).filter((i) => i.companionOf === tree.id).length === n, 8000, `${n} helpers on the map beside the tree`);
    await pg.getByRole("dialog").waitFor({ state: "hidden" });
    const helpers = (await items()).filter((i) => i.companionOf === tree.id);
    const l = await land();
    const out = helpers.flatMap((h) => pointsOf(h)).filter((p) => !onLand(l, p));
    must(helpers.every((h) => h.plantId), `a helper has no plant: ${JSON.stringify(helpers.map((h) => [h.role, h.label]))}`);
    must(!out.length, `${out.length} helper points stand outside the line`);
    must((await text(pg)).includes(`Planted ${n} ${n === 1 ? "helper" : "helpers"} around`), "the page does not say how many helpers were planted");
  });

  /* ---- how whole is it, and the order to design in ---- */
  const whole = () => pg.locator('section[aria-label="How whole is it?"]');
  // QA4-04: on CI the clipping check once found this fold's button 2 px wider than its box (4 px measured here). It was the
  // arrow, caught as it turned: a 20 px arrow half turned is about 28.3 px across, at the button's right edge. Every frame of
  // opening and closing is looked at, with motion on (the tests ask for reduced motion, under which the arrow does not turn
  // at all, and the room kept for it would go untested)
  await check("How whole is it?'s fold keeps its turning arrow inside its button, opening and closing, with motion on", pg, async () => {
    await unfold(pg, /^How whole is it\?/);
    const btn = pg.getByRole("button", { name: /^How whole is it\?/ }).first();
    const widest = () =>
      btn.evaluate(
        (b) =>
          new Promise((done) => {
            let most = 0;
            const t0 = performance.now();
            const look = () => {
              most = Math.max(most, b.scrollWidth - b.clientWidth);
              if (performance.now() - t0 < 600) requestAnimationFrame(look);
              else done(most);
            };
            requestAnimationFrame(look);
          }),
      );
    await pg.emulateMedia({ reducedMotion: "no-preference" });
    try {
      for (const way of ["closing", "opening"]) {
        const seen = widest();
        await press(pg, btn);
        const over = await seen;
        must(over <= 1, `${way}, with motion on, the fold's button was ${over} px wider than its box at one frame (its arrow, turning, stuck out)`);
      }
    } finally {
      await pg.emulateMedia({ reducedMotion: "reduce" });
    }
  });
  await check("How whole is it? opens to its gauges, each with a small next step, and a next step works", pg, async () => {
    await unfold(pg, /^How whole is it\?/);
    const gauges = whole().locator("ul > li").filter({ has: pg.locator("h3") });
    const n = await gauges.count();
    must(n >= 4, `${n} gauges`);
    must(/not grades/.test(await whole().innerText()), "the gauges do not say they are not grades");
    for (let i = 0; i < n; i++) must(/Next, a small step/.test(await gauges.nth(i).innerText()), `gauge ${i + 1} has no next step`);
    await scan(pg, "hectare gauges");
    // a next step takes the person to the right place in the palette: a choice is made, or the sun panel opens
    const go = whole().locator("ul > li button").first();
    const label = (await go.innerText()).trim();
    await press(pg, go);
    await until(async () => {
      const pressed = await pg.locator("[aria-pressed=true]").evaluateAll((els) => els.filter((e) => e.closest("[aria-labelledby^=pal-], section[aria-labelledby=pal-head]")).length);
      const sun = await pg.getByRole("button", { name: /^Sun, wind and water/ }).getAttribute("aria-expanded");
      return pressed > 0 || sun === "true";
    }, 6000, `"${label}" to take me somewhere`);
  });
  await check("Design in this order lists the scale of permanence, climate first and soil last", pg, async () => {
    await unfold(pg, /^Design in this order/);
    const titles = await whole().locator("ol > li h3").allInnerTexts();
    const want = ["Climate", "The shape of the land", "Water", "Ways in", "Trees", "Buildings", "Fences and divisions", "Soil"];
    must(titles.length === want.length && want.every((t, i) => titles[i].replace(/\s+/g, " ").startsWith(`${i + 1}. ${t}`)), `the order is ${JSON.stringify(titles)}`);
    must(/Keyline scale of permanence/.test(await whole().innerText()), "the order does not name where it comes from");
    await scan(pg, "hectare order of design");
  });

  /* ---- wild neighbors ---- */
  await check("Wild neighbors lists who could come, and Place its home puts a home for wildlife on the map", pg, async () => {
    await unfold(pg, /^Wild neighbors/);
    const panel = pg.locator('section[aria-label="Wild neighbors"]');
    const names = await panel.locator("ul > li h3").allInnerTexts();
    must(names.length >= 3, `${names.length} wild neighbors listed`);
    must(/How it lives:/.test(await panel.innerText()) && /Its home:/.test(await panel.innerText()), "a neighbor does not say how it lives and its home");
    await scan(pg, "hectare wild neighbors");
    const before = await items();
    const place = panel.getByRole("button", { name: /^Place its home:/ }).first();
    await place.waitFor();
    const who = ((await place.getAttribute("aria-label")) ?? "").replace(/^Place its home: /, "");
    await press(pg, place);
    const at = freeSpot(await land(), before);
    await tapAt(pg, at.x, at.y);
    const home = await until(async () => (await items()).find((i) => i.role === "habitat" && !before.some((b) => b.id === i.id)), 8000, "a home for wildlife on the map");
    must(home.label && home.label.length > 3, `the home is called "${home.label}"`);
    await until(async () => (await panel.getByText("Has a home here").count()) > 0, 6000, `"Has a home here" under ${who}`);
  });

  /* ---- sun, wind and water: set the lie of the land by hand first, the test server has no network for the place lookup ---- */
  await check("the place stage: the slope and the wind set by hand (the lookup is never called)", pg, async () => {
    await goStage(pg, "place");
    await pg.getByLabel("The slope faces", { exact: true }).selectOption("S");
    await pg.getByLabel("The wind comes from", { exact: true }).selectOption("W");
    await until(async () => {
      const l = await land();
      return l.slopeFaces === "S" && l.windFrom === "W";
    }, 8000, "the slope and the wind to be kept");
    must(!pg.__net.some((n) => /\/api\/w\/place/.test(n)), "the place lookup was called");
    await goStage(pg, "design");
  });
  let house = null;
  await check("a house with windows: the sides that open are set by tapping them", pg, async () => {
    const placed = await placeFromPalette(pg, ctx, sid, "Shelter and ways", /^House/);
    house = placed.item;
    must(house.role === "house", `placed a ${house.role}`);
    const field = pg.getByRole("group", { name: "Which sides have windows that open?" });
    await field.waitFor();
    for (const side of ["south", "west"]) await press(pg, field.getByRole("button", { name: new RegExp(`^${side} side$`, "i") }));
    await until(async () => {
      const w = (await items()).find((i) => i.id === house.id)?.windows ?? [];
      return w.includes("S") && w.includes("W");
    }, 8000, "the windows to be kept on the house");
    await waitText(pg, "Windows open on the south and west sides", 5000); // the house says which sides have windows
    await scan(pg, "hectare windows");
  });
  await check("a different home look in the house's details changes the painted house on the map at once, with no reload", pg, async () => {
    const sheet = await openDetails(pg);
    const group = sheet.getByRole("group", { name: "What kind of home?" });
    await group.waitFor();
    const painted = () => mapSvg(pg).locator(`[data-item="${house.id}"][data-look]`).first().getAttribute("data-look");
    const was = await until(async () => painted(), 6000, "the house to be painted with a look");
    const other = group.locator('button[data-look][aria-pressed="false"]').first();
    const want = await other.getAttribute("data-look");
    must(want && want !== was, `no other look to choose (painted "${was}", offered "${want}")`);
    const loads = [];
    const onNav = (f) => { if (f === pg.mainFrame()) loads.push(f.url()); };
    pg.on("framenavigated", onNav);
    await press(pg, other);
    await until(async () => (await painted()) === want, 5000, `the painted house to change from "${was}" to "${want}"`);
    pg.off("framenavigated", onNav);
    must(!loads.length, "the page reloaded to show the new look");
    must((await items()).find((i) => i.id === house.id)?.look === want, "the server did not keep the look");
  });
  await check("Sun, wind and water: the sun's path, a windbreak, scent on the breeze, the first swale and a pond", pg, async () => {
    await unfold(pg, /^Sun, wind and water/);
    const panel = pg.locator('section[aria-label="Sun, wind and water"]');
    await panel.getByRole("img", { name: /Where the sun travels at midsummer and at midwinter/ }).waitFor();
    must(/Midsummer/.test(await panel.innerText()) && /Midwinter/.test(await panel.innerText()), "the sun card does not name the solstices");
    const add = async (card, button, role) => {
      await unfold(pg, card, panel);
      const before = await items();
      const b = panel.getByRole("button", { name: button }).first();
      await b.waitFor({ timeout: 6000 }).catch(async () => {
        throw new Error(`no ${String(button)} in the card ${String(card)}. The panel says: ${(await panel.innerText()).replace(/\s+/g, " ").slice(-900)}`);
      });
      await press(pg, b);
      await until(async () => (await items()).length > before.length, 8000, `${String(button)} to put something on the map`);
      const fresh = (await items()).filter((i) => !before.some((b) => b.id === i.id));
      if (role) must(fresh.some((i) => role.test(i.role)), `${String(button)} added ${JSON.stringify(fresh.map((i) => i.role))}`);
      return fresh;
    };
    await add(/^Shelter from the cold wind/, /^Draw this windbreak|^Draw a low hedge instead/, /fence|layer|berry|hedge|path|zone|habitat|building/);
    await add(/^Scent on the breeze/, /^Plant it here/, /layer-plant|berry|fence|great|orchard|groundcover/);
    const swale = await add(/^How the land lies/, /^Draw the first swale/, /swale/);
    must(swale[0].path?.length >= 2, "the swale has no line");
    await add(/^How the land lies/, /^Place a pond where water gathers/, /pond/);
    await scan(pg, "hectare sun wind and water");
  });
  await check("every item still stands inside the line after all that", pg, async () => {
    const l = await land();
    const outside = [];
    for (const it of await items()) for (const p of pointsOf(it)) if (!onLand(l, p)) outside.push(`${it.label} (${it.role})`);
    must(!outside.length, `${outside.length} items stand outside the line: ${outside.slice(0, 6).join("; ")}`);
  });

  /* ---- the nine layers, the layer toggles and the names ---- */
  await check("the nine layers: each has a place in the Food forest group, and each can be placed", pg, async () => {
    const LAYER_NAMES = ["Tall tree", "Low tree", "Shrub", "Herb", "Ground cover", "Root", "Vine", "Mushroom", "Water plant"];
    const g = await paletteGroup(pg, "Food forest");
    const found = await g.getByRole("button").evaluateAll((bs) => bs.map((b) => b.innerText.split("\n")[0].trim()));
    must(JSON.stringify(found) === JSON.stringify(LAYER_NAMES), `the Food forest group holds ${JSON.stringify(found)}`);
    for (let k = 0; k < 9; k++) {
      const before = await items();
      await press(pg, g.getByRole("button", { name: new RegExp(`^${LAYER_NAMES[k]}`) }));
      const at = freeSpot(await land(), before, 4);
      await tapAt(pg, at.x, at.y);
      await pg.getByRole("heading", { name: "What is it?" }).waitFor();
      await press(pg, pg.getByRole("button", { name: "Name it later", exact: true }));
      await pg.getByRole("heading", { name: "What is it?" }).waitFor({ state: "hidden" });
    }
    const layers = new Set((await items()).filter((i) => i.role === "layer-plant").map((i) => i.layer));
    must(layers.size === 9, `the design holds layers ${[...layers].sort().join(",")}`);
  });
  await check("Layers: each layer can be turned off for looking and back on, and Show all brings them all back", pg, async () => {
    const group = await layersGroup(pg);
    const buttons = group.getByRole("button", { name: /^Show .*, \d+ plants?$/ });
    must((await buttons.count()) === 9, `${await buttons.count()} layer buttons`);
    const first = buttons.first();
    await press(pg, first);
    await until(async () => (await first.getAttribute("aria-pressed")) === "false", 4000, "the layer to turn off");
    await group.getByRole("button", { name: "Show all", exact: true }).waitFor();
    await press(pg, first);
    await until(async () => (await first.getAttribute("aria-pressed")) === "true", 4000, "the layer to turn back on");
    await press(pg, buttons.nth(3));
    await press(pg, group.getByRole("button", { name: "Show all", exact: true }));
    await until(async () => (await group.locator("button[aria-pressed=false]").count()) === 0, 4000, "every layer to come back");
  });
  await check("Names: the plants are named on the map, and off again", pg, async () => {
    if (pg.__phone) await openTab(pg, "View");
    const names = pg.getByRole("checkbox", { name: /^Names/ });
    if (!(await names.isChecked())) await names.check();
    const some = (await items()).find((i) => i.role === "layer-plant" && i.plantId)?.label ?? (await items()).find((i) => i.label)?.label;
    const written = () => mapSvg(pg).locator("text").evaluateAll((els) => els.map((e) => e.textContent ?? ""));
    await until(async () => (await written()).filter((t) => t.trim()).length > 3, 6000, "names written on the map");
    must(some, "no item to look for");
    const withNames = (await written()).filter((t) => t.trim()).length;
    await names.uncheck();
    // the scale and the compass stay: what goes is every plant's name
    await until(async () => (await written()).filter((t) => t.trim()).length < withNames - 3, 6000, "the names to go away");
  });

  /* ---- where it is now, and the growing-at-home filter ---- */
  await check("Where it is now: a plant in a pot is marked, and the Growing at home filter shows only it", pg, async () => {
    const mark = (await items()).find((i) => i.role === "layer-plant" && i.layer === 3);
    must(mark, "no shrub to mark");
    await showListOf(pg);
    await press(pg, pg.getByRole("button", { name: new RegExp(`^Edit ${escapeRe(mark.label)}`) }).first());
    await pg.getByLabel("Where it is now", { exact: true }).selectOption({ label: "Growing in a pot at home" });
    await until(async () => (await items()).find((i) => i.id === mark.id)?.growing === "pot", 8000, "the pot to be kept on the plant");
    must((await items()).find((i) => i.id === mark.id).size === "potted", "a plant in a pot does not come potted");
    const total = (await items()).filter((i) => i.role !== "gift").length;
    const filter = pg.getByRole("checkbox", { name: /^Growing at home/ });
    await filter.check();
    const shown = await pg.getByRole("button", { name: /^Edit / }).evaluateAll((bs) => bs.filter((b) => !b.closest("#land-body")).length);
    must(shown === 1, `the filter shows ${shown} of ${total} items, not the one plant`);
    must(/Growing in a pot at home/.test(await text(pg)), "the list does not say where the plant is");
    await scan(pg, "hectare growing at home");
    await filter.uncheck();
    await showMap(pg);
  });

  /* ---- a corner for a child ---- */
  let corner = null;
  await check("A corner for a child: made from a name and a tap on the map", pg, async () => {
    await unfold(pg, /^A corner for a child/);
    await pg.getByLabel("Their name, or a pet name", { exact: true }).fill("Wren");
    await press(pg, pg.getByRole("button", { name: "Draw the corner on the map", exact: true }));
    const before = await items();
    const at = freeSpot(await land(), before, 8);
    await tapAt(pg, at.x, at.y);
    corner = await until(async () => (await items()).find((i) => i.childName === "Wren" && i.area && !before.some((b) => b.id === i.id)), 8000, "the corner on the map");
    must(corner.role === "zone", `the corner is a ${corner.role}`);
    await scan(pg, "hectare corner panel");
  });
  await check("hand the map over: two things are placed by the child, and a short press does not leave", pg, async () => {
    // the panel folds again when the map is tapped (the page puts it in another place), so open it again
    await unfold(pg, /^A corner for a child/);
    await press(pg, pg.getByRole("button", { name: "Hand the map to Wren", exact: true }));
    const dlg = pg.getByRole("dialog");
    await dlg.getByRole("heading", { name: "Wren's corner" }).waitFor();
    const before = (await items()).length;
    const small = dlg.getByRole("group", { name: /corner\. \d+ things in view/ });
    const box = await small.boundingBox();
    const tap = async (fx, fy) => {
      const position = { x: Math.round(box.width * fx), y: Math.round(box.height * fy) };
      if (pg.__phone) await small.tap({ position });
      else await small.click({ position });
      await pg.waitForTimeout(200);
    };
    await press(pg, dlg.getByRole("button", { name: "A tree", exact: true }));
    await tap(0.5, 0.5);
    await until(async () => (await items()).length === before + 1, 6000, "the child's tree");
    await press(pg, dlg.getByRole("button", { name: "Flowers", exact: true }));
    await tap(0.3, 0.7);
    await until(async () => (await items()).length === before + 2, 6000, "the child's flowers");
    const mine = (await items()).filter((i) => i.childName === "Wren" && i.id !== corner.id);
    must(mine.length === 2, `${mine.length} things tagged with the child's name`);
    for (const it of mine) must(it.at.x >= corner.at.x - corner.area.w / 2 && it.at.x <= corner.at.x + corner.area.w / 2 && it.at.y >= corner.at.y - corner.area.h / 2 && it.at.y <= corner.at.y + corner.area.h / 2, `"${it.label}" is outside the corner`);
    await scan(pg, "hectare a child's map");
    // a tap that is not held leaves the child in their corner, and says how to leave
    const leave = dlg.getByRole("button", { name: "I am done", exact: true });
    await leave.click({ delay: 150 });
    await waitText(pg, "Hold it down for two seconds to finish.", 4000);
    must(await dlg.isVisible(), "a short tap on I am done left the child's map");
  });
  await check("the long press out: holding I am done for two seconds hands the map back", pg, async () => {
    const dlg = pg.getByRole("dialog");
    const leave = dlg.getByRole("button", { name: /^(I am done|Keep holding)/ });
    const box = await leave.boundingBox();
    await pg.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await pg.mouse.down();
    await pg.waitForTimeout(2500);
    await pg.mouse.up();
    await dlg.waitFor({ state: "hidden", timeout: 5000 });
    must((await pg.getByRole("button", { name: "Hand the map to Wren", exact: true }).count()) === 1, "the grown-up's page is not back");
  });

  /* ---- a planting day: called, a household, a claim from a second browser, the day reader ---- */
  const HOUSEHOLD = "The Mensah family";
  const PRAISE = "We admire the quince tree you keep for the whole street.";
  let hh = null; // { ctx, page, sid, link }
  let claimed = null;
  await check("designing alone: Living on it never says the two of you", pg, async () => {
    await goStage(pg, "living");
    const t = await mainText(pg);
    must(t.trim().length > 40, "Living on it is empty");
    must(!/the two of you|the two of us|your beloved/i.test(t), `Living on it speaks to two people: ${t.match(/.{30}(the two of (you|us)|your beloved).{30}/is)?.[0]}`);
    await goStage(pg, "design");
    await mapSvg(pg).waitFor();
    await pg.locator("[data-planting-call]").waitFor({ state: "attached" }); // the tabs' panels are drawn: the next check brings one forward
  });
  const SEE_NOTE = "A line I wrote before anyone was asked in.";
  await check("call a planting day: What your people will see comes first, with a switch per note (Just for me); then five more parts open, and nothing in them says wedding", pg, async () => {
    // a note written before anyone is asked in, for the step to list (sent as the notes sheet sends it)
    const wrote = await ctx.request.post(`${BASE}/api/w/do`, { data: { step: "journal.add", text: SEE_NOTE, private: false }, headers: { ...FRESH, "X-Wedding": sid } });
    must(wrote.ok(), `the note could not be written (status ${wrote.status()})`);
    await showTabOf(pg, pg.locator("[data-planting-call]"));
    const card = pg.locator("[data-planting-call]");
    await card.waitFor();
    must((await card.getAttribute("data-planting-call")) === "open", "the planting day is already called");
    await press(pg, card.getByRole("button", { name: "Call a planting day", exact: true }));
    const see = pg.locator("[data-see-first]");
    await see.getByRole("heading", { name: "What your people will see" }).waitFor();
    must(!(await viewOf(ctx, sid)).plan.plantingDay, "the planting day was called before the step was read");
    const note = see.locator("[data-see-note]").filter({ hasText: SEE_NOTE });
    await note.waitFor();
    const justMe = note.getByRole("checkbox", { name: "Just for me" });
    must(!(await justMe.isChecked()), "a note written for the circle starts as just for me");
    await scan(pg, "hectare what your people will see");
    // Not yet puts the step away and calls nothing; then the note is kept just for me and the day is called from the step
    await press(pg, see.getByRole("button", { name: "Not yet", exact: true }));
    await see.waitFor({ state: "detached" });
    must(!(await viewOf(ctx, sid)).plan.plantingDay, "Not yet called the planting day");
    await press(pg, card.getByRole("button", { name: "Call a planting day", exact: true }));
    await see.waitFor();
    await press(pg, justMe); // the box follows the kept note a moment later, so it is clicked, not checked
    await until(async () => (await viewOf(ctx, sid)).after.journal.some((j) => j.text === SEE_NOTE && j.private), 8000, "the note to be kept just for me");
    await press(pg, see.getByRole("button", { name: "Call a planting day", exact: true }));
    await until(async () => (await viewOf(ctx, sid)).plan.plantingDay === true, 8000, "the planting day to be kept");
    await card.locator("[data-planting-call=called]").or(pg.locator("[data-planting-call=called]")).waitFor();
    const nav = pg.getByRole("navigation", { name: "Parts of this design" }).first();
    // the stages' own links, in the row of pills or in the one line's list (ME-13), never its Back and Next
    const titles = (await nav.locator("ol a").allTextContents()).map((t) => t.trim()).filter(Boolean);
    for (const t of ["The land", "The design", "Who I ask", "The circle", "Gatherings", "The planting day", "Living on it", "Other eyes", "Print", "Settings"]) must(titles.includes(t), `"${t}" is not in the parts: ${JSON.stringify(titles)}`);
  });
  await check("Who I ask: a household is added, with its private link", pg, async () => {
    await goStage(pg, "visiting");
    const link = await addHousehold(pg, HOUSEHOLD, PRAISE, true);
    must(/\/w#/.test(link), `the link is ${link}`);
    hh = { link };
    must(!/wedding/i.test(await mainText(pg)), "Who I ask says wedding");
    await scan(pg, "hectare who we ask");
  });
  await check("the household opens its link on a second browser and reads its own praise", pg, async () => {
    const H = await person(DESK, "hectare-household");
    hh = { ...hh, ...H };
    await H.page.goto(hh.link);
    await H.page.waitForURL(/\/w\/[^/]+\/invitation#?/, { timeout: 15000 });
    await ready(H.page);
    hh.sid = sidOf(H.page);
    await waitText(H.page, "quince tree you keep for the whole street", 8000);
    must(!/wedding|bride|groom/i.test(await mainText(H.page)), "the household's invitation says wedding");
    await scan(H.page, "hectare household invitation");
  });
  await check("Today never appears for a household: not on its invitation, the circle or its day page", pg, async () => {
    for (const stage of ["invitation", "circle", "day"]) {
      await goStage(hh.page, stage);
      await hh.page.waitForTimeout(600);
      must((await hh.page.locator("[data-today]").count()) === 0, `a household is shown the Today card on /${stage}`);
      must(!/One thing to consider today/.test(await text(hh.page)), `a household reads "One thing to consider today" on /${stage}`);
    }
  });
  await check("a land note written with no explicit choice is just the writer's: a household's view has no trace of it until the writer shares it", pg, async () => {
    const NOTE = "A note I wrote and made no choice about.";
    const send = (data) => ctx.request.post(`${BASE}/api/w/do`, { headers: { ...FRESH, "X-Wedding": sid }, data });
    const wrote = await send({ step: "journal.add", text: NOTE });
    must(wrote.ok(), `the note could not be written (status ${wrote.status()})`);
    const mineNow = await until(async () => (await viewOf(ctx, sid)).after.journal.find((j) => j.text === NOTE), 6000, "the note to be kept");
    must(mineNow.private === true, "a land note written with no choice is not private by default");
    must(!(await raw(hh.ctx, hh.sid)).includes(NOTE), "a household's view carries a land note written with no explicit choice");
    const shared = await send({ step: "journal.private", id: mineNow.id, private: false });
    must(shared.ok(), `switching the note to shared answered ${shared.status()}`);
    must((await raw(hh.ctx, hh.sid)).includes(NOTE), "the household does not see the note after its writer shared it");
    // a note, and the day's other checks, go on as before
    const gone = await send({ step: "journal.remove", id: mineNow.id });
    must(gone.ok(), `the note could not be removed (status ${gone.status()})`);
  });
  await check("once the planting day is called, a tree placed on the land is offered as a gift (the ones the starter laid before are not)", pg, async () => {
    await goStage(pg, "design");
    const before = await items();
    must(before.every((i) => !i.gift.open), "the starter's trees were offered as gifts before the planting day");
    const placed = await placeFromPalette(pg, ctx, sid, "Fruit", /./);
    must(placed.item.gift.open === true, `a ${placed.item.role} placed after the planting day is not offered as a gift`);
    // the details panel of a land design has no "As a gift" switch of its own
    must((await pg.getByRole("checkbox", { name: "Guests can bring this" }).count()) === 0, "a land design shows the wedding's gift switch");
  });
  await check("lane 5: once the planting day is called, an item has its own Planting day tab with the circle's fields, and Design details has none; called off, the keyboard in that tab goes to Design details", pg, async () => {
    await goStage(pg, "design");
    const it = (await items()).find((i) => i.at && !i.row && i.role !== "zone");
    await showListOf(pg);
    await press(pg, pg.getByRole("button", { name: `Edit ${it.label}`, exact: true }).first());
    const rail = await openTab(pg, "Details");
    const tabs = rail.getByRole("tablist", { name: /^About / });
    const tab = tabs.getByRole("tab", { name: "Planting day", exact: true });
    await tab.waitFor();
    must(!/Open to the circle|A line for whoever brings it|Talk it over first/.test(await rail.locator('[data-item-panel="design"]').innerText()), "a circle field is in Design details");
    await press(pg, tab);
    const panel = rail.locator(`[role=tabpanel][aria-labelledby="${await tab.getAttribute("id")}"]`);
    await panel.getByRole("checkbox", { name: "Open to the circle: a household can bring this", exact: true }).waitFor();
    must((await panel.getByRole("link", { name: "See it in the circle", exact: true }).count()) === 1, "the Planting day tab has no way to the circle");
    must(!/wedding|guest|gift/i.test(await panel.innerText()), "the Planting day tab says wedding, guest or gift");
    await press(pg, tabs.getByRole("tab", { name: "Design details", exact: true }));
    // the review's smaller point: the Planting day tab goes (the day called off) while it holds the keyboard, and the keyboard lands in Design details
    await pg.keyboard.press("ArrowRight");
    must(await tab.evaluate((el) => el === document.activeElement), "the Planting day tab did not take the keyboard");
    const send = (on) => ctx.request.post(`${BASE}/api/w/do`, { headers: { ...FRESH, "X-Wedding": sid }, data: { step: "plan.plantingDay", on } });
    must((await send(false)).ok(), "the planting day could not be called off");
    try {
      await until(async () => (await rail.getByRole("tablist", { name: /^About / }).count()) === 0, 20000, "the item's tabs to go once the day is called off");
      const where = await pg.evaluate(() => {
        const a = document.activeElement;
        return a === document.body || !a ? "the bare page" : a.closest('[data-item-panel="design"]') ? "design" : a.outerHTML.slice(0, 80);
      });
      must(where === "design", `the keyboard went to ${where}`);
    } finally {
      must((await send(true)).ok(), "the planting day could not be called again");
      await until(async () => (await rail.getByRole("tablist", { name: /^About / }).count()) === 1, 20000, "the item's tabs to come back");
    }
    await showMap(pg);
  });
  await check("the household claims a plant from the circle, and the design's circle shows the name", pg, async () => {
    const seen = (await viewOf(hh.ctx, hh.sid)).plan.items.filter((i) => i.gift.open && i.when === "day" && i.at && !i.row && i.role !== "gift" && /^[A-Za-z' ]+$/.test(i.label));
    must(seen.length > 0, "no open plant for a household to bring");
    claimed = seen[0].label;
    await goStage(hh.page, "circle");
    await claim(hh.page, claimed, { name: "Rosa Mensah" });
    await goStage(pg, "circle");
    const card = pg.getByRole("article", { name: new RegExp(escapeRe(claimed), "i") }).first();
    await until(async () => /Rosa Mensah/.test(await card.innerText()), 20000, `Rosa Mensah on "${claimed}"`);
    await scan(pg, "hectare circle");
  });
  let claimedItem = null;
  await check("the planting day's page for the partners is calm, says no wedding word, and Share locations lists the household once, with its one thing", pg, async () => {
    await pg.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(BASE).origin }).catch(() => {});
    await goStage(pg, "day");
    const change = pg.getByRole("button", { name: "Change the day", exact: true });
    if (await change.count()) await press(pg, change);
    await pg.getByLabel("The day", { exact: true }).fill("2027-05-14");
    await press(pg, pg.getByRole("button", { name: "Keep this day", exact: true }));
    await change.waitFor({ timeout: 5000 });
    const before = await mainText(pg);
    must(!/wedding|bride|groom|beloved|\bspeech\b/i.test(before), `the planting day says: ${before.match(/.{20}(wedding|bride|groom|beloved|\bspeech\b).{20}/is)?.[0]}`);
    for (const h of ["When and where", "What the day holds", "Share locations", "After the day"]) await pg.getByRole("heading", { name: h, exact: true }).waitFor({ timeout: 5000 });
    await pg.locator("summary", { hasText: "The order of the naming" }).waitFor();
    must(/Everyone plants at once\./.test(await pg.locator("[data-day-holds]").innerText()), "What the day holds does not end with everyone planting at once");
    for (const gone of ["Begin the naming", "Now we plant", "Mark everything planted", "The land is planted", "Your turn"]) must(!before.includes(gone), `the planting day's page still says "${gone}"`);
    await scan(pg, "hectare planting day page");
    const sheet = await openShare(pg);
    const rows = sheet.locator("[data-person]");
    await rows.first().waitFor();
    const mine = rows.filter({ hasText: HOUSEHOLD });
    must((await mine.count()) === 1 && (await rows.count()) === 1, `Share locations lists ${await rows.count()} people, the household ${await mine.count()} times`);
    must(/\b1 thing\b/.test(await mine.innerText()), `the household that chose one plant says "${(await mine.innerText()).replace(/\s+/g, " ")}"`);
    await press(pg, mine.getByRole("button", { name: "Copy their link", exact: true }));
    await waitText(pg, "Copied. Paste it into a message.", 4000);
    const copied = await pg.evaluate(() => navigator.clipboard.readText());
    must(new RegExp(`/w\\?to=day#${hh.link.split("#")[1]}`).test(copied), `the copied link is "${copied}"`);
    await scan(pg, "hectare share locations");
    await closeShare(pg);
    claimedItem = (await items()).find((i) => i.label === claimed);
  });
  await check("the household is asked whether it will be there on the planting day, in the words of the one who asks, and only she reads the answer", pg, async () => {
    await goStage(hh.page, "invitation");
    const slip = await sayComing(hh.page, 3);
    const said = (await slip.innerText()).replace(/\s+/g, " ");
    must(/I will look for 3 of you at the gate\./.test(said) && /Only I see your answer, and you can change it until the day\./.test(said), `the slip says "${said}"`);
    must(!/wedding|bride|groom|beloved|couple|\b(we|us|our)\b/i.test(said), `the slip speaks for a couple: "${said}"`);
    await scan(hh.page, "hectare household invitation, answered");
    await goStage(pg, "visiting");
    must((await pg.getByRole("article", { name: HOUSEHOLD }).locator("[data-coming-beside]").innerText()) === "3 people are coming", "Who I ask does not say that they are coming");
    must(/3 people from 1 household/.test((await pg.locator("[data-coming-sum]").innerText()).replace(/\s+/g, " ")), "Who I ask does not add it up");
    must(!/wedding/i.test(await mainText(pg)), "Who I ask says wedding");
  });
  await check("the household's own page: ?to=day opens Where your things go with its one spot numbered, the gate named, the walk in landmark words then meters, and no wedding word", pg, async () => {
    await hh.page.goto(hh.link.replace("/w#", "/w?to=day#"));
    await hh.page.waitForURL(/\/w\/[^/]+\/day/, { timeout: 15000 });
    await ready(hh.page);
    await hh.page.getByRole("heading", { name: "Where your things go", level: 1 }).waitFor();
    const rows = hh.page.locator("[data-where-row]");
    await rows.first().waitFor();
    must((await rows.count()) === 1, `the household chose one plant and its page lists ${await rows.count()}`);
    must(/Spot \d+/.test(await rows.first().innerText()), `the row does not say Spot N: "${(await rows.first().innerText()).slice(0, 80)}"`);
    must((await rows.first().locator("[data-walk]").count()) === 1 && /\d+ m\b/.test(await rows.first().locator("[data-meters]").innerText()), "the row has no walk in words and then in meters");
    must((await hh.page.locator("[data-my-spot]").count()) === 1 && (await hh.page.locator("[data-gate-name]").count()) >= 1, "the spot or the gate is not drawn on the map");
    must(!/wedding|bride|groom|beloved|speech/i.test(await mainText(hh.page)), "the household's page says a wedding word");
    must((await hh.page.getByRole("switch", { name: "Show where I am" }).count()) === 0 && (await hh.page.locator("a[data-maps-link]").count()) === 0, "Show where I am or Open in Google Maps is offered before the land's fit is kept");
    await scan(hh.page, "hectare household where your things go");
  });
  await check("the dot: the switch Show each person their own dot keeps the fit, and the household then has Show where I am (a made-up location) and Open in Google Maps with the right latitude and longitude", pg, async () => {
    await goStage(pg, "day");
    let sheet = await openShare(pg);
    const sw = sheet.getByRole("switch", { name: "Show each person their own dot" });
    must(!(await sw.isChecked()), "the switch is on before anything was kept");
    await press(pg, sw);
    await sheet.getByText(/tie the map to the land first/).waitFor();
    must(await sheet.getByRole("link", { name: "Open Walk the land", exact: true }).isVisible(), "no way to Walk the land from the switch");
    must(!(await land()).fit, "turning the switch toward on kept a fit that was never tied");
    // a fit tied in Walk the land would be kept by the button under the switch: the step it sends is sent directly, with a known fit
    const kept = await ctx.request.post(`${BASE}/api/w/do`, { data: { step: "land.fit", fit: KNOWN_FIT }, headers: { ...FRESH, "X-Wedding": sid } });
    must(kept.ok(), `land.fit answered ${kept.status()}: ${(await kept.text()).slice(0, 120)}`);
    must((await land()).fit?.lat0 === KNOWN_FIT.lat0, "the design does not hold the fit that was sent");
    await closeShare(pg);
    await goStage(pg, "day");
    sheet = await openShare(pg);
    await sheet.getByRole("switch", { name: "People can see their own dot" }).waitFor({ timeout: 8000 });
    await closeShare(pg);
    // the household, with a made-up place a few meters from its spot
    const spot = claimedItem?.at;
    must(spot, "the household's plant has no spot");
    const here = fromMapFit(KNOWN_FIT, { x: spot.x + 3, y: spot.y + 2 });
    await hh.ctx.grantPermissions(["geolocation"], { origin: new URL(BASE).origin });
    await hh.ctx.setGeolocation({ latitude: here.lat, longitude: here.lon, accuracy: 6 });
    await hh.page.goto(hh.link.replace("/w#", "/w?to=day#"));
    await hh.page.getByRole("heading", { name: "Where your things go", level: 1 }).waitFor();
    must((await hh.page.locator("[data-my-dot]").count()) === 0, "a dot is drawn before Show where I am is on");
    const show = hh.page.getByRole("switch", { name: "Show where I am" });
    await show.waitFor({ timeout: 15000 });
    await press(hh.page, show);
    await hh.page.locator("[data-my-dot]").waitFor({ timeout: 15000 });
    must(/sure to about \d+ meters?/.test(await mainText(hh.page)), "the page does not say how sure the phone is");
    await hh.page.locator("[data-toward]").first().waitFor({ timeout: 8000 });
    const link = hh.page.locator(`a[data-maps-link="${claimedItem.id}"]`);
    must((await link.innerText()).trim() === "Open in Google Maps", "no Open in Google Maps on the spot");
    must(/^Open spot \d+, .+, in Google Maps \(opens in a new tab\)$/.test((await link.getAttribute("aria-label")) ?? ""), `the Google Maps link is named "${await link.getAttribute("aria-label")}", not "Open spot N, its title, in Google Maps (opens in a new tab)"`);
    const want = fromMapFit(KNOWN_FIT, spot);
    const m = (await link.getAttribute("href")).match(/query=(-?[\d.]+),(-?[\d.]+)/);
    must(m && Number(m[1]).toFixed(4) === want.lat.toFixed(4) && Number(m[2]).toFixed(4) === want.lon.toFixed(4), `the Google Maps link says ${m?.[0]}, not ${want.lat.toFixed(4)},${want.lon.toFixed(4)}`);
    must((await link.getAttribute("target")) === "_blank" && /noopener/.test((await link.getAttribute("rel")) ?? ""), "the Google Maps link opens in this tab or without noopener");
    await scan(hh.page, "hectare household with the dot");
  });
  await check("after the day: the partners close it, and on the living map Mark everything from the day as planted, then unticking one leaves exactly that one unplanted", pg, async () => {
    await goStage(pg, "day");
    await press(pg, pg.getByRole("button", { name: "Close the day", exact: true }));
    await waitText(pg, "The day is closed.", 6000);
    await scan(pg, "hectare the day is closed");
    await press(pg, pg.getByRole("link", { name: "Mark what was planted", exact: true }));
    await pg.waitForURL(/\/living/);
    await ready(pg);
    const mark = pg.locator("[data-mark-planted]");
    await mark.waitFor();
    await press(pg, mark.getByRole("button", { name: "Mark everything from the day as planted", exact: true }));
    await until(async () => /Everything from the day is marked as planted\./.test(await mark.innerText()), 8000, "everything marked as planted");
    const list = mark.locator("details").first();
    if ((await list.getAttribute("open")) === null) await press(pg, list.locator("summary"));
    const ticks = list.locator("ul").first().locator("[data-mark]");
    const total = await ticks.count();
    must(total >= 2, `the list to untick holds ${total} plants`);
    await press(pg, ticks.first());
    await until(async () => new RegExp(`^${total - 1} of ${total} plantings are marked as in the ground[.,]`, "m").test(await mark.innerText()), 8000, `${total - 1} of ${total} plantings marked`);
    const states = await ticks.evaluateAll((bs) => bs.map((b) => b.getAttribute("aria-pressed")));
    must(states.filter((s) => s === "false").length === 1 && states[0] === "false", `unticking one left ${states.filter((s) => s === "false").length} unplanted (${states.join(",")})`);
    await scan(pg, "hectare what went in the ground");
  });
  const REMEMBERED = "Odalys Fennimore";
  const REMEMBERED_WORDS = "She grafted the first pear on this hill.";
  await check("a tree in remembrance stands in the grove: its name and words stay with the partners, and a household's view carries no mark, no name and no words (the gathering's own title is readable by design)", pg, async () => {
    await goStage(pg, "living");
    await press(pg, pg.getByRole("button", { name: /^Remembering those who have gone/ }));
    must((await pg.getByRole("link", { name: "Place a remembrance tree", exact: true }).count()) === 1, "the quiet link Place a remembrance tree is gone");
    const before = await items();
    await press(pg, pg.locator("[data-open-flow=remember]").first());
    const dlg = pg.getByRole("dialog");
    await dlg.getByRole("heading", { name: "A tree in remembrance" }).waitFor();
    await dlg.getByLabel("Their name", { exact: true }).fill(REMEMBERED);
    await dlg.getByLabel("A few words, if you like").fill(REMEMBERED_WORDS);
    await press(pg, dlg.getByRole("button", { name: "Stand the tree", exact: true }));
    await dlg.getByText("The remembrance tree stands in the design.").waitFor();
    const tree = await until(async () => (await items()).find((i) => i.remembrance && !before.some((b) => b.id === i.id)), 8000, "the remembrance tree to be kept");
    const g = (await items()).find((i) => i.role === "zone" && i.grove);
    must(Math.abs(tree.at.x - g.at.x) <= g.area.w / 2 + 0.5 && Math.abs(tree.at.y - g.at.y) <= g.area.h / 2 + 0.5, `the tree stands at ${tree.at.x},${tree.at.y}, outside the grove at ${g.at.x},${g.at.y}`);
    // the gathering the circle can be asked to
    await dlg.getByLabel("Day", { exact: true }).fill("2027-06-12");
    await press(pg, dlg.getByRole("button", { name: "Add the gathering", exact: true }));
    await until(async () => (await viewOf(ctx, sid)).circle.gatherings.some((x) => x.title === "A tree in remembrance"), 8000, "the gathering to be on the calendar");
    await press(pg, dlg.getByRole("button", { name: "Done", exact: true }));
    const mine = JSON.stringify(await viewOf(ctx, sid));
    must(mine.includes('"remembrance":true') && mine.includes(REMEMBERED), "the designer's own view does not know the remembrance tree and its name");
    const theirs = await (await hh.ctx.request.get(`${BASE}/api/w/me`, { headers: { ...FRESH, "X-Wedding": hh.sid } })).text();
    for (const secret of [REMEMBERED, "Fennimore", REMEMBERED_WORDS, '"remembrance":true']) must(!theirs.includes(secret), `the household's view carries "${secret}"`);
    const seen = JSON.parse(theirs);
    must(seen.plan.items.find((i) => i.id === tree.id), "the household's view lacks the tree altogether: it should be there as an ordinary tree");
    must(seen.circle.gatherings.some((x) => x.title === "A tree in remembrance"), "the household cannot read the gathering (it is readable by design)");
    await goStage(hh.page, "circle");
    must(!/Fennimore|first pear on this hill/.test(await hh.page.content()), "the household's page source holds the remembered person's name or words");
  });

  /* ---- the living map: the year, the days after, kin, who the land is for, what is considered ---- */
  const PRIVATE_LINE = "I keep one quiet line under the cedar, only for us.";
  const CHILD_NOTE = "A ribbon on the windowsill, kept for the first welcome.";
  const KIN = "Nneka Okafor";
  const FOR_WHOM = "This land is for the children of our children, and for the bees.";
  /* ---- the family grove ---- */
  const CHILD_TREE = "Linnea";
  const NAMES_OWN = "Bram and Isolde";
  const NAMES_KIDS = "Matthias, Ottilie";
  const COT_NOTE = "Beside the south window, out of the draught.";
  const groveOf = async () => (await items()).find((i) => i.role === "zone" && i.grove);
  const inGroveBox = (g, p) => Math.abs(p.x - g.at.x) <= g.area.w / 2 + 0.5 && Math.abs(p.y - g.at.y) <= g.area.h / 2 + 0.5;
  await check("the family grove: a named place around the family tree on the hectare starter's map and in the List, and a card on Living on it", pg, async () => {
    const g = await groveOf();
    must(g && /family grove/i.test(g.label), `the hectare starter holds no family grove: ${JSON.stringify((await items()).filter((i) => i.role === "zone").map((i) => i.label))}`);
    const tree = (await items()).find((i) => i.role === "family-tree");
    must(tree && inGroveBox(g, tree.at), "the family tree does not stand in the grove");
    await goStage(pg, "design");
    await mapSvg(pg).locator(`[data-hit="${g.id}"]`).waitFor({ state: "attached" });
    await showListOf(pg);
    await pg.getByRole("button", { name: /^Edit the family grove/ }).waitFor();
    await goStage(pg, "living");
    const card = pg.locator("[data-grove-link]");
    await card.getByRole("heading", { name: "The family grove" }).waitFor();
    await card.getByRole("link", { name: "Open the family grove", exact: true }).waitFor();
    for (const b of ["A tree for a birth", "A tree in remembrance"]) await card.getByRole("button", { name: b, exact: true }).waitFor();
    await scan(pg, "hectare living on it, the family grove card");
  });
  await check("A tree for a birth stands a tree in the family grove, and offers its gathering", pg, async () => {
    await goStage(pg, "living");
    const before = await items();
    await press(pg, pg.locator("[data-grove-link]").getByRole("button", { name: "A tree for a birth", exact: true }));
    const dlg = pg.getByRole("dialog");
    await dlg.getByRole("heading", { name: "A tree for a birth" }).waitFor();
    await dlg.getByLabel(/^The child's name, if there is one yet/).fill(CHILD_TREE);
    await scan(pg, "hectare a tree for a birth");
    await press(pg, dlg.getByRole("button", { name: "Stand the tree", exact: true }));
    await dlg.getByText("The tree stands in the design.").waitFor();
    const tree = await until(async () => (await items()).find((i) => i.childName === CHILD_TREE && !before.some((b) => b.id === i.id)), 8000, "the child's tree to be kept");
    must(inGroveBox(await groveOf(), tree.at), `the tree stands at ${tree.at.x},${tree.at.y}, outside the family grove`);
    await dlg.getByLabel("Day", { exact: true }).fill("2027-07-03");
    await press(pg, dlg.getByRole("button", { name: "Add the gathering", exact: true }));
    await until(async () => (await viewOf(ctx, sid)).circle.gatherings.some((x) => x.title === `A tree for ${CHILD_TREE}`), 8000, "the birth gathering to be on the calendar");
    await press(pg, dlg.getByRole("button", { name: "Done", exact: true }));
    await dlg.waitFor({ state: "hidden" });
  });
  await check("the names written at the family tree are kept as a private note, and are in no household's view and no page a household reads", pg, async () => {
    const tree = (await items()).find((i) => i.role === "family-tree");
    await pg.goto(`${BASE}/w/${sid}/living/${tree.id}`);
    await ready(pg);
    const card = pg.locator("[data-names-written]");
    await card.getByRole("heading", { name: "Write the names down, if you wish" }).waitFor();
    await card.getByLabel("My own name", { exact: true }).fill(NAMES_OWN);
    await card.getByLabel("The names of the children I hope for", { exact: true }).fill(NAMES_KIDS);
    await press(pg, card.getByRole("button", { name: "Keep the names here", exact: true }));
    await waitText(pg, "Kept with the family tree. Only you see them.", 6000);
    const note = await until(async () => (await viewOf(ctx, sid)).after.journal.find((j) => j.itemId === tree.id && j.text.includes(NAMES_OWN)), 8000, "the names to be kept");
    must(note.private === true, "the names are not kept as a private note");
    const theirs = await raw(hh.ctx, hh.sid);
    for (const secret of [NAMES_OWN, "Isolde", NAMES_KIDS, "Ottilie"]) must(!theirs.includes(secret), `"${secret}" is in the household's view`);
    await hh.page.goto(`${BASE}/w/${hh.sid}/living/${tree.id}${new URL(hh.link).hash}`).catch(() => {});
    await goStage(hh.page, "circle");
    must(!/Isolde|Ottilie/.test(await hh.page.content()), "a page the household reads holds the names");
    await scan(pg, "hectare the family tree's page");
  });
  await check("the living map of a planting day: its map, its trees, and not one word of wedding", pg, async () => {
    await goStage(pg, "living");
    await waitText(pg, "in the ground", 15000, "#main-content");
    const t = await mainText(pg);
    must(!/wedding/i.test(t), `the living map says: ${t.match(/.{30}wedding.{30}/is)?.[0]}`);
    await scan(pg, "hectare living map");
  });
  await check("the year: the next holiday, its date, and Call a gathering for this puts it on the calendar", pg, async () => {
    const show = pg.getByRole("button", { name: "Show the eight holidays", exact: true });
    const next = pg.getByRole("region", { name: "The next holiday" });
    await show.or(next).first().waitFor();
    if (await show.count()) await press(pg, show);
    await next.waitFor();
    const name = (await next.getByRole("heading", { level: 4 }).innerText()).trim();
    must(name.length > 3, `the next holiday is "${name}"`);
    must(/\b20\d\d\b/.test(await next.innerText()) && /(in \d+ days?|today|tomorrow)/i.test(await next.innerText()), `the next holiday has no date: ${await next.innerText()}`);
    must(/The year's wheel/i.test(await mainText(pg)), "no wheel of the year");
    await scan(pg, "hectare the year");
    // the grove's own gatherings (a birth, a remembrance) are on the calendar already: the holiday is one more
    const had = (await viewOf(ctx, sid)).circle.gatherings.length;
    await press(pg, pg.getByRole("button", { name: `Call a gathering for this: ${name}`, exact: true }));
    const sheet = pg.getByRole("dialog");
    await sheet.getByLabel("What is happening", { exact: true }).waitFor();
    must((await sheet.getByLabel("What is happening", { exact: true }).inputValue()).length > 3, "the gathering is not prefilled with the holiday");
    await press(pg, sheet.getByRole("button", { name: "Add to the calendar", exact: true }));
    await until(async () => (await viewOf(ctx, sid)).circle.gatherings.length === had + 1, 8000, "the gathering on the calendar");
    await waitText(pg, "is on the calendar.", 6000);
    const view = await viewOf(ctx, sid);
    must(view.circle.gatherings.length === had + 1, `${view.circle.gatherings.length} gatherings, not ${had + 1}`);
    // the household sees the gathering too (a gathering is for the circle)
    const theirs = await viewOf(hh.ctx, hh.sid);
    must(theirs.circle.gatherings.length === had + 1, "the household does not see the gathering");
  });
  await check("the days after: cards open, Ripe now lists plants, and one line to someone I love is kept privately", pg, async () => {
    const days = pg.locator("section[aria-labelledby=days-after]");
    await days.waitFor();
    await press(pg, days.getByRole("button", { name: /^An hour of your own/ }));
    await press(pg, days.getByRole("button", { name: /^Ripe now/ }));
    must(/In this season, your design gives food from \d+ plants/.test(await days.innerText()), "Ripe now has no counts");
    await press(pg, days.getByRole("button", { name: /^Seeing / }));
    await days.getByLabel(/^One line to/).fill(PRIVATE_LINE);
    await press(pg, days.getByRole("button", { name: /^Keep it, just for (me|the two of us)$/ }));
    await waitText(pg, "Kept", 6000);
    await until(async () => (await viewOf(ctx, sid)).after.journal.some((j) => j.private && j.text === PRIVATE_LINE), 8000, "the private line kept");
    await scan(pg, "hectare days after");
  });
  await check("kin and who the land is for: written on the living map and kept", pg, async () => {
    const kin = pg.locator("section[aria-labelledby=kin-title]");
    await kin.getByLabel("A name", { exact: true }).fill(KIN);
    await kin.getByLabel(/^Who they were to (us|me)/).fill("my grandmother's mother");
    await press(pg, kin.getByRole("button", { name: /^Add to (our|my) kin$/ }));
    await until(async () => ((await viewOf(ctx, sid)).after.kin ?? []).some((k) => k.name === KIN), 8000, "the kin to be kept");
    await waitText(pg, "Remembered on My Family Day", 6000);
    const who = pg.locator("#forwhom");
    await who.getByLabel("This land is for", { exact: true }).fill(FOR_WHOM);
    await press(pg, who.getByRole("button", { name: "Save", exact: true }));
    await until(async () => (await viewOf(ctx, sid)).plan.settings.forWhom === FOR_WHOM, 8000, "who the land is for to be kept");
    // who the land is for stays with the two partners, and so do the kin
    const theirs = await raw(hh.ctx, hh.sid);
    // the server never sends who the land is for to a household (shared/wedding/view.ts, and its test in ring.test.ts), the partners' own words
    must(!theirs.includes("children of our children"), "the household is sent who the land is for");
    await scan(pg, "hectare kin and who the land is for");
  });
  await check("Welcoming a child stays hidden until its switch is on, then keeps a note only the partners ever see", pg, async () => {
    must((await pg.locator("[data-child-cards]").count()) === 0, "the child cards are showing before they are turned on");
    must(!/The day a child was first welcomed in thought/.test(await text(pg)), "a child card is on the page before the teaching is on");
    const sw = pg.getByRole("checkbox", { name: /^Show the cards for welcoming a child and learning on the land/ });
    await sw.click();
    await until(() => sw.isChecked(), 8000, "the switch to be on");
    await pg.locator("[data-child-cards]").waitFor();
    await press(pg, pg.getByRole("button", { name: /^The day a child was first welcomed in thought/ }));
    const form = pg.locator("[data-card=first-day]");
    await form.getByLabel(/^A line to go with it/).fill(CHILD_NOTE);
    await press(pg, form.getByRole("button", { name: /^Keep a note, just for (me|the two of us)$/ }));
    await waitText(pg, "Kept. Only", 6000);
    await until(async () => (await viewOf(ctx, sid)).after.journal.some((j) => j.text.includes(CHILD_NOTE)), 8000, "the child note kept");
    await scan(pg, "hectare welcoming a child");
  });
  await check("a pin for the cot: Mark the spot on the map is placed by a tap, kept with the note, and absent from a household's view", pg, async () => {
    // the child cards are on (the check before turned them on)
    await press(pg, pg.getByRole("button", { name: /^The child's welcome places/ }));
    const form = pg.locator("[data-card=welcome-places]");
    await form.waitFor();
    await press(pg, form.getByRole("button", { name: "Mark the spot on the map", exact: true }));
    const dlg = pg.getByRole("dialog");
    await dlg.getByRole("heading", { name: "Where the cot will stand" }).waitFor();
    const map = dlg.locator("[data-spot-map] svg").first();
    await map.waitFor();
    const box = await map.boundingBox();
    await pg.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.5);
    await press(pg, dlg.getByRole("button", { name: "Done", exact: true }));
    await dlg.waitFor({ state: "hidden" });
    await form.getByText("Marked on the map").first().waitFor({ timeout: 4000 });
    await form.getByLabel("What I picture there", { exact: true }).fill(COT_NOTE);
    await press(pg, form.getByRole("button", { name: /^Keep a note, just for (me|the two of us)$/ }));
    const pinned = await until(async () => (await viewOf(ctx, sid)).after.journal.find((j) => j.text.includes(COT_NOTE) && j.at), 8000, "the note to be kept with its pin");
    must(pinned.private === true, "the cot's note is not kept private");
    const theirs = await (await hh.ctx.request.get(`${BASE}/api/w/me`, { headers: { ...FRESH, "X-Wedding": hh.sid } })).text();
    must(!theirs.includes(COT_NOTE) && !theirs.includes("Where the cot will stand"), "the household's view carries the cot's note");
    must(JSON.parse(theirs).after.journal.every((j) => !j.at), "a household is sent a pin's place on the map");
    await scan(pg, "hectare the cot's pin");
  });
  await check("a thing to consider: Remembering those who have gone says to check local law, and keeps with our design", pg, async () => {
    const fold = pg.getByRole("button", { name: /^Remembering those who have gone/ });
    await fold.scrollIntoViewIfNeeded();
    if ((await fold.getAttribute("aria-expanded")) !== "true") await press(pg, fold);
    must(/allowed where you live|law/i.test(await mainText(pg)), "no word of what the place allows beside remembrance");
    const keep = pg.getByRole("checkbox", { name: /^Keep this with your design$/ });
    await keep.click();
    await until(() => keep.isChecked(), 8000, "the teaching switch to be on");
    await until(async () => (await viewOf(ctx, sid)).couple?.addons?.remembrance === true, 8000, "the teaching to be kept");
    must(!/first night/i.test(await mainText(pg)), "a land design shows the first night on the land");
  });

  /* ---- photos: the whole land through the years, and a tree's own page ---- */
  let landPhoto = null;
  await check("a note with a photo for the whole land: the photo is made small, kept, and shown through the years", pg, async () => {
    await press(pg, pg.getByRole("button", { name: /^Notes for the whole land/ }));
    const sheet = pg.getByRole("dialog");
    await sheet.getByLabel("Add a note", { exact: true }).fill("The field the week before we planted.");
    // a note written by one person designing alone starts as just for me
    must(await sheet.locator("form").getByRole("checkbox", { name: "Just for me" }).isChecked(), "a note written alone does not start as just for me");
    const jpeg = await makeJpeg(pg, 900, 600, 100);
    await sheet.locator("input[data-photo-library]").setInputFiles({ name: "field.jpg", mimeType: "image/jpeg", buffer: jpeg });
    await sheet.getByRole("img", { name: "The photo you chose" }).waitFor({ timeout: 15000 });
    await press(pg, sheet.getByRole("button", { name: "Add the note", exact: true }));
    const note = await until(async () => (await viewOf(ctx, sid)).after.journal.find((j) => j.photo), 8000, "the note with its photo");
    landPhoto = note.photo;
    must(note.private === true, "a note written alone and left as it started is not kept just for me");
    must(landPhoto.id && landPhoto.w > 0, `the photo is ${JSON.stringify(landPhoto)}`);
    must(landPhoto.w <= 1600 && landPhoto.h <= 1600, `the photo is ${landPhoto.w} by ${landPhoto.h}, not made small`);
    const r = await ctx.request.get(`${BASE}/api/w/photo/${landPhoto.id}`, { headers: { ...FRESH, "X-Wedding": sid } });
    must(r.status() === 200 && /^image\//.test(r.headers()["content-type"] ?? ""), `the photo answers ${r.status()}`);
    await press(pg, sheet.getByRole("button", { name: /^Close/ }).first());
    const years = pg.locator("[data-land-year]");
    await years.first().waitFor();
    await until(async () => (await years.first().locator("figure[data-photo] img").count()) > 0, 10000, "the photo drawn under The land through the years");
    await scan(pg, "hectare the land through the years");
  });

  await check("a tree's own page: who brought it, a photo each year, its notes, and a photo added to it", pg, async () => {
    const tree = (await items()).find((i) => i.label === claimed);

    await pg.goto(`${BASE}/w/${sid}/living/${tree.id}`);
    await ready(pg);
    await pg.getByRole("heading", { name: "Who brought it" }).waitFor();
    must(/Brought by Rosa Mensah/.test(await mainText(pg)), `the tree page says: ${(await mainText(pg)).slice(0, 300)}`);
    must(/A photo each year/.test(await mainText(pg)) && (await pg.getByRole("list", { name: "Photos by year" }).count()) === 1, "no photo each year");
    const form = pg.locator("#tree-add");
    // a note of words alone first (the keepsake book sets these in its journal), then a note with a photo
    await form.getByLabel("Add a note", { exact: true }).fill("The bark is warm on the south side.");
    await press(pg, form.getByRole("button", { name: "Add the note", exact: true }));
    await until(async () => (await viewOf(ctx, sid)).after.journal.some((j) => j.text === "The bark is warm on the south side." && !j.photo), 8000, "a note of words alone to be kept");
    // the form empties itself once the first note is kept: wait for that, or it would wipe what is typed next
    await until(async () => (await form.getByLabel("Add a note", { exact: true }).inputValue()) === "", 6000, "the note's field to empty after the note was kept");
    await form.getByLabel("Add a note", { exact: true }).fill("The first leaves came this week.");
    const jpeg = await makeJpeg(pg, 800, 800, 20);
    await form.locator("input[data-photo-library]").setInputFiles({ name: "leaf.jpg", mimeType: "image/jpeg", buffer: jpeg });
    await form.getByRole("img", { name: "The photo you chose" }).waitFor({ timeout: 15000 });
    await press(pg, form.getByRole("button", { name: "Add the note", exact: true }));
    const year = String(new Date().getFullYear());
    const tile = pg.locator(`li[data-year="${year}"]`);
    // photos load as they come near the screen, so look at the row
    await tile.scrollIntoViewIfNeeded();
    await until(async () => (await tile.locator("figure[data-photo] img").count()) > 0, 10000, `this year's photo on ${tree.label}'s page`).catch(async (e) => {
      const row = await pg.getByRole("list", { name: "Photos by year" }).evaluate((u) => u.innerText.replace(/\s+/g, " ")).catch(() => "(no row)");
      const notes = (await viewOf(ctx, sid)).after.journal.filter((j) => j.itemId === tree.id).map((j) => `${j.createdAt.slice(0, 10)} ${j.photo ? "photo" : "words"}`);
      throw new Error(`${e.message}. The row says "${row}". The tree holds notes: ${notes.join("; ")}. The page's calls: ${pg.__net.slice(-5).join(" ; ")}`);
    });
    await scan(pg, "hectare a tree's page");
  });
  await check("photos are private by note: a household reads a shared note's photo and never a private note's (API)", pg, async () => {
    const jpeg = await makeJpeg(pg, 64, 48, 200);
    const sent = await ctx.request.post(`${BASE}/api/w/photo?w=64&h=48`, { data: jpeg, headers: { ...FRESH, "X-Wedding": sid, "Content-Type": "image/jpeg" } });
    must(sent.ok(), `sending a photo answered ${sent.status()}`);
    const { id } = await sent.json();
    const add = await ctx.request.post(`${BASE}/api/w/do`, { headers: { ...FRESH, "X-Wedding": sid }, data: { step: "journal.add", text: "A private picture, for us only.", private: true, photo: { id, w: 64, h: 48 } } });
    must(add.ok(), `adding the private note answered ${add.status()}: ${(await add.text()).slice(0, 120)}`);
    const mine = await ctx.request.get(`${BASE}/api/w/photo/${id}`, { headers: { ...FRESH, "X-Wedding": sid } });
    must(mine.status() === 200, `the partner cannot read the private photo (${mine.status()})`);
    const theirs = await hh.ctx.request.get(`${BASE}/api/w/photo/${id}`, { headers: { ...FRESH, "X-Wedding": hh.sid } });
    must(theirs.status() === 404, `a household reads a private note's photo (${theirs.status()})`);
    const none = await (await browser.newContext({ bypassCSP: true })).request.get(`${BASE}/api/w/photo/${id}`, { headers: { ...FRESH, "X-Wedding": sid } });
    must(none.status() >= 400, `no session reads the photo (${none.status()})`);
    const seen = JSON.stringify((await viewOf(hh.ctx, hh.sid)).after);
    must(!seen.includes(id) && !seen.includes("A private picture"), "the household's view carries the private note");
    // a note that is not private shows its photo to a household that can see the note
    const view = await viewOf(hh.ctx, hh.sid);
    const open = view.after.journal.find((j) => j.photo && j.photo.id === landPhoto.id);
    const r = await hh.ctx.request.get(`${BASE}/api/w/photo/${landPhoto.id}`, { headers: { ...FRESH, "X-Wedding": hh.sid } });
    must(open ? r.status() === 200 : r.status() === 404, `a ${open ? "visible" : "hidden"} note's photo answers ${r.status()} to the household`);
  });

  /* ---- print: the plant list, the cards with names, and the keepsake book with a section ticked and unticked ---- */
  await check("print: the pack of a planting day has no wedding words, names the household, and the keepsake book ticks and unticks a section", pg, async () => {
    // notes written alone are just for me, and a private note stays out of the book: one note for the circle gives the book its journal
    const shared = await ctx.request.post(`${BASE}/api/w/do`, { data: { step: "journal.add", text: "The pear flowered early this year.", private: false }, headers: { ...FRESH, "X-Wedding": sid } });
    must(shared.ok(), `a note for the circle could not be written (status ${shared.status()})`);
    await goStage(pg, "print");
    await pg.locator(".wp-part").first().waitFor();
    must(!/wedding/i.test(await mainText(pg)), "the print stage says wedding");
    const parts = await pg.getByRole("group", { name: "What to print" }).getByRole("checkbox").count();
    must(parts >= 3, `${parts} parts to print`);
    must(/Mensah/.test(await mainText(pg)) || /Rosa/.test(await mainText(pg)), "the household's name is not in the pack");
    await scan(pg, "hectare print");
    const book = pg.getByRole("checkbox", { name: /^The keepsake book/ });
    must(!(await book.isChecked()), "the keepsake book starts ticked");
    await book.check();
    const opts = pg.locator("[data-keepsake-options]");
    await opts.waitFor();
    await pg.locator("[data-keepsake-part=cover]").waitFor();
    const boxes = await opts.getByRole("checkbox").evaluateAll((bs) => bs.map((b) => b.closest("label")?.innerText.split("\n")[0].trim()));
    must(boxes.length >= 2, `the book offers ${JSON.stringify(boxes)}`);
    const part = (id) => pg.locator(`[data-keepsake-part=${id}]`);
    await until(async () => (await part("journal").count()) > 0, 10000, "the journal in the book");
    const journalBox = opts.getByRole("checkbox", { name: /Notes|journal|Journal/ }).first();
    await journalBox.uncheck();
    await until(async () => (await part("journal").count()) === 0, 6000, "the journal to leave the book");
    must((await part("photos").count()) === 0, "the journal's photos stayed in the book after the journal was unticked");
    must((await part("cover").count()) === 1, "the cover went with the journal");
    await journalBox.check();
    await until(async () => (await part("journal").count()) > 0, 6000, "the journal to come back");
    const book_ = await pg.locator("[data-keepsake-part]").evaluateAll((els) => els.map((e) => e.getAttribute("data-keepsake-part")));
    must(!/Hold my hand|ribbon on the windowsill|Okafor/.test(await text(pg)), `a private line, a child note or a kin name is in the book: ${book_.join(",")}`);
    await scan(pg, "hectare keepsake book");
  });

  /* ---- sharing, the public page, the library, and starting from someone else's design ---- */
  let pub = null; // { id, url }
  await check("share this design from settings: a title, no signature, and a public link appears", pg, async () => {
    await goStage(pg, "settings");
    const form = pg.getByRole("region", { name: "Share this design with everyone" }).or(pg.locator("section[aria-labelledby=share-title]"));
    await form.getByLabel("A title for it", { exact: true }).fill("Willow Hectare food forest");
    await form.getByLabel(/^A few words about it/).fill("A hectare begun in the books' layout, with a young forest garden.");
    must(/Your names, unless you sign with one/.test(await form.innerText()), "the card does not say what never becomes public");
    await scan(pg, "hectare share card");
    await press(pg, form.getByRole("button", { name: "Share this design with everyone", exact: true }));
    await pg.getByRole("heading", { name: "Shared with everyone" }).waitFor({ timeout: 10000 });
    const shared = (await viewOf(ctx, sid)).plan.shared;
    must(shared?.id, "the design holds no shared copy");
    pub = { id: shared.id, url: `${BASE}/space/d/${shared.id}` };
  });
  if (!pub) return;
  let lib = null;
  let second = null; // the design a stranger began from the public copy: { sid }
  await check("the public page opens with no cookies, shows the land, and names no one", pg, async () => {
    lib = await person(DESK, "stranger");
    const p = lib.page;
    await p.goto(pub.url);
    await p.getByRole("heading", { level: 1, name: "Willow Hectare food forest" }).waitFor({ timeout: 15000 });
    must((await lib.ctx.cookies()).length === 0, `a stranger holds cookies: ${(await lib.ctx.cookies()).map((c) => c.name)}`);
    const html = await p.content();
    const apiRes = await lib.ctx.request.get(`${BASE}/api/space/designs/${pub.id}`, { headers: FRESH });
    pub.cache = apiRes.headers()["cache-control"] ?? "(none)";
    const api = await apiRes.text();
    const index = await (await lib.ctx.request.get(`${BASE}/api/space/designs`, { headers: FRESH })).text();
    for (const [where, body] of [["the page", html], ["the API answer", api], ["the library's answer", index]]) {
      for (const secret of ["Asha", "Mensah", "Rosa", "Okafor", "Nneka", "quince", "ribbon", "under the cedar", "children of our children", "Wren", "Linnea", "Odalys", "Fennimore", "first pear", "Isolde", "Ottilie", "Bram and", "south window", "lat0", "lon0", "\"fit\""]) must(!body.includes(secret), `"${secret}" is in ${where}`);
    }
    must(/Start my own from this design/i.test(await text(p)), "no way to start from this design");
    await scan(p, "stranger shared design");
  });
  await check("the library lists it, in five tabs: Designs, Plants, Guilds, Wild neighbors and Settlements", pg, async () => {
    const p = lib.page;
    await p.goto(`${BASE}/space/library`);
    const tabs = p.getByRole("tablist", { name: "The shared library" });
    await tabs.waitFor();
    const names = (await tabs.getByRole("tab").allInnerTexts()).map((t) => t.trim());
    must(JSON.stringify(names) === JSON.stringify(["Designs", "Plants", "Guilds", "Wild neighbors", "Settlements"]), `the tabs are ${JSON.stringify(names)}`);
    await p.getByRole("link", { name: /Willow Hectare food forest/ }).first().waitFor({ timeout: 10000 });
    must((await p.getByRole("link", { name: /Willow Hectare food forest/ }).first().getAttribute("href")) === `/space/d/${pub.id}`, "the card does not link to the public page");
    await scan(p, "library designs");
    for (const [tab, needle] of [["Plants", /plants? /i], ["Guilds", /guild/i], ["Wild neighbors", /The home it needs/i]]) {
      await tabs.getByRole("tab", { name: tab, exact: true }).click();
      await p.getByRole("tabpanel").waitFor();
      await until(async () => needle.test(await p.getByRole("tabpanel").innerText()), 8000, `the ${tab} tab to fill`);
      await scan(p, `library ${tab}`);
    }
  });
  await check("Start my own from this design: a new design begins with its land and plants, and nothing offered as a gift", pg, async () => {
    const p = lib.page;
    await p.goto(pub.url);
    await press(p, p.getByRole("link", { name: "Start my own from this design" }).or(p.getByRole("button", { name: "Start my own from this design" })));
    await p.waitForURL(/\/w\/new\?way=land&from=/, { timeout: 10000 });
    await p.getByText(/Starting from Willow Hectare food forest/).waitFor();
    await p.getByLabel(/call this land/i).fill("My own hectare");
    await beginReady(p, /^Begin your design/);
    await press(p, p.getByRole("button", { name: /^Begin your design/ }));
    await p.waitForURL(/\/w\/[^/]+\/design/, { timeout: 30000 });
    await ready(p);
    const rsid = sidOf(p);
    second = { sid: rsid };
    const mine = await viewOf(lib.ctx, rsid);
    must(mine.plan.items.length >= 15, `the new design holds ${mine.plan.items.length} items`);
    must(mine.plan.items.every((i) => !i.gift.open), "an item of the copy is offered as a gift");
    must(mine.plan.items.every((i) => i.when !== "later"), `the copy puts ${mine.plan.items.filter((i) => i.when === "later").length} items in a later season, so the map does not draw them in full`);
    const drawn = await until(async () => mapSvg(p).locator("[data-hit]").count(), 10000, "the copy's map to be drawn");
    must(drawn >= mine.plan.items.length * 0.8, `the copy's map draws ${drawn} things for ${mine.plan.items.length} items`);
    must(!/Asha|Mensah|Okafor/.test(JSON.stringify(mine)), "a name from the first design came across");
    must(!mine.plan.shared, "the copy is already shared");
  });
  await check("make it private again: the public page and its place in the library are gone", pg, async () => {
    await goStage(pg, "settings");
    await press(pg, pg.getByRole("button", { name: "Make it private again", exact: true }));
    await pg.getByText("Private again", { exact: true }).waitFor({ timeout: 8000 });
    must(!(await viewOf(ctx, sid)).plan.shared, "the design is still marked shared");
    const r = await lib.ctx.request.get(`${BASE}/api/space/designs/${pub.id}`, { headers: FRESH });
    must(r.status() === 404, `the public API still answers ${r.status()}`);
    const list = await (await lib.ctx.request.get(`${BASE}/api/space/designs`, { headers: FRESH })).text();
    must(!list.includes(pub.id), "the library still lists it");
    // a visitor who has never been here finds it gone
    const fresh = await person(DESK, "stranger-fresh");
    await fresh.page.goto(pub.url);
    await fresh.page.getByRole("heading", { name: /This design is not here/i }).waitFor({ timeout: 10000 });
    await scan(fresh.page, "shared design gone");
  });
  await check("make it private again: someone who looked at it a moment ago finds it gone at once, not a minute later", pg, async () => {
    // the stranger who read it before it was withdrawn reloads the page: the public answer must not be kept by their browser
    await lib.page.goto(pub.url);
    const gone = lib.page.getByRole("heading", { name: /This design is not here/i });
    const stale = await gone.waitFor({ timeout: 5000 }).then(() => false, () => true);
    must(!stale, `the design stayed on the page of someone who had looked at it just before it was made private. While shared, its public answer carried Cache-Control "${pub.cache}", so a browser or a cache can keep showing it for that long after "The public copy ... [is] gone".`);
  });

  /* ---- a settlement: begun from this design's Settings, joined by a second design under a typed name ---- */
  // The keeper is this lane's own browser (the hectare); the neighbor is the stranger's browser, which holds the design it began from the public copy.
  const S = { name: "Willow Commons" };
  const GOES_KEEPER = "The Willows";
  const GOES_NEIGHBOR = "The Brooks";
  const JOINED = "Your design has joined. Your domain is on the map below.";
  const settleSheet = (p, name) => p.getByRole("button", { name: new RegExp(`^${escapeRe(name)}( \\(yours\\))?: open its land$`) });
  let neighbor = null;
  let outsider = null;
  await check("a settlement is begun from a design's Settings: the button rests for a few seconds, the design is chosen already, and the two links are shown", pg, async () => {
    must(second?.sid, "no second design to join with");
    await goStage(pg, "settings");
    const card = pg.locator("section[aria-labelledby=settle-card]");
    await card.waitFor();
    await press(pg, card.getByRole("link", { name: "Begin a settlement", exact: true }));
    await pg.waitForURL(/\/space\/settlement\/new\?from=/, { timeout: 10000 });
    const rest = pg.getByRole("button", { name: "Getting ready", exact: true });
    await rest.waitFor({ timeout: 3500 });
    must(await rest.isDisabled(), "the Begin button is not disabled while it rests");
    await pg.getByText("I am getting this ready. The button opens in a few seconds.").waitFor({ timeout: 3000 });
    const mineRadio = pg.getByRole("radio", { name: /Willow Hectare/ });
    await mineRadio.waitFor();
    must(await mineRadio.isChecked(), "the design the settlement is begun from is not chosen already");
    await pg.getByLabel(/^The settlement's name/).fill(S.name);
    await pg.getByLabel(/^A few words about it/).fill("Two hectares of neighbors and one clearing.");
    await beginReady(pg, /^Begin the settlement/);
    await scan(pg, "settlement: begin");
    await press(pg, pg.getByRole("button", { name: "Begin the settlement", exact: true }));
    await pg.getByRole("heading", { level: 1, name: "Your settlement is begun" }).waitFor({ timeout: 15000 });
    S.keeper = await pg.getByLabel("The keepers' link", { exact: true }).inputValue();
    S.invite = await pg.getByLabel("The invitation link", { exact: true }).inputValue();
    // each link says before its key which one it is
    must(/\/space\/s\?keepers#[A-Za-z0-9_-]{24}$/.test(S.keeper) && /\/space\/s\?join#[A-Za-z0-9_-]{24}$/.test(S.invite) && S.keeper.slice(-24) !== S.invite.slice(-24), `the links look wrong: ${S.keeper} ${S.invite}`);
    await scan(pg, "settlement: the two links");
  });
  await check("the keeper opens the settlement, joins with the hectare under a typed name, and the page says the domain is on the map", pg, async () => {
    await press(pg, pg.getByRole("link", { name: "Open the settlement", exact: true }));
    await pg.waitForURL(/\/space\/s\?id=/, { timeout: 10000 });
    S.id = new URL(pg.url()).searchParams.get("id");
    await pg.getByRole("heading", { level: 1, name: S.name }).waitFor({ timeout: 10000 });
    await pg.getByText(/^No domain has joined yet\. You hold/).waitFor();
    const panel = pg.locator("details", { has: pg.locator("summary", { hasText: "Join with one of my designs" }) });
    // open by itself while the keeper's own land is missing
    await panel.getByRole("radio", { name: /Willow Hectare/ }).waitFor();
    must(await panel.getByRole("radio", { name: /Willow Hectare/ }).isChecked(), "the keeper's design is not chosen already in the join form");
    await panel.getByLabel(/^The name you go by here/).fill(GOES_KEEPER);
    await press(pg, panel.getByRole("button", { name: "Join with this design", exact: true }));
    await pg.getByText(JOINED).waitFor({ timeout: 15000 });
    must(await pg.evaluate(() => document.activeElement?.id) === "st-map", "the focus is not on The map after joining");
    await until(async () => /1 domain has joined\./.test(await mainText(pg)), 5000, "the count of domains");
  });
  await check("a neighbor opens the invitation link, sees the name and what is held and never held, joins with its design under a typed name, and both lands are on the map with the common places named", pg, async () => {
    neighbor = lib;
    const p = neighbor.page;
    await p.goto(S.invite);
    await p.getByRole("heading", { level: 1, name: S.name }).waitFor({ timeout: 15000 });
    const body = await mainText(p);
    must(/you are invited/i.test(body) && /1 domain has joined\./.test(body), `the invitation says: ${body.replace(/\s+/g, " ").slice(0, 200)}`);
    must(/the words you wrote, your kin and emails/.test(body), "the invitation does not list what it never holds");
    await scan(p, "settlement: the invitation");
    const radio = p.getByRole("radio", { name: /My own hectare/ });
    await radio.waitFor();
    must(await radio.isChecked(), "the neighbor's only design is not chosen already");
    must((await p.getByRole("button", { name: "Join with this design", exact: true }).isDisabled()), "Join works before a name is typed");
    await p.getByLabel(/^The name you go by here/).fill(GOES_NEIGHBOR);
    await press(p, p.getByRole("button", { name: "Join with this design", exact: true }));
    await p.getByText(JOINED).waitFor({ timeout: 15000 });
    await p.getByRole("heading", { level: 2, name: "The map" }).waitFor();
    await p.getByRole("group", { name: /a painted map of 2 lands around the common clearing, with a common house and a school/ }).waitFor();
    await settleSheet(p, GOES_KEEPER).waitFor();
    await settleSheet(p, GOES_NEIGHBOR).waitFor();
    const names = await p.locator("[data-name]").allInnerTexts();
    for (const place of ["Common house", "School", "Common grove"]) must(names.includes(place), `the map does not name "${place}": ${JSON.stringify(names)}`);
    await scan(p, "settlement: the neighbor's page with both lands");
    // the keeper sees both lands too
    await pg.reload();
    await settleSheet(pg, GOES_NEIGHBOR).waitFor({ timeout: 15000 });
    await settleSheet(pg, GOES_KEEPER).waitFor();
    must(/2 domains have joined\./.test(await mainText(pg)), "the keeper's page does not count two domains");
    await scan(pg, "settlement: the keeper's page with its map");
  });
  await check("a member who reopens the invitation link lands in their joined view, not the join form", pg, async () => {
    const p = neighbor.page;
    await p.goto(S.invite);
    await p.getByRole("heading", { level: 2, name: `Your domain here: ${GOES_NEIGHBOR}` }).waitFor({ timeout: 15000 });
    must((await p.getByRole("heading", { name: "Join with this design" }).count()) === 0 && (await p.getByRole("button", { name: "Join with this design" }).count()) === 0, "a member who reopened the invitation is shown the join form");
    must(new URL(p.url()).searchParams.get("w") === second.sid, `the address does not name the joined design: ${p.url()}`);
    must(!new URL(p.url()).hash, "the key stayed in the address");
  });
  await check("a work party: one domain calls it for the other's land, the other answers it, and both see who is coming", pg, async () => {
    const day = new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);
    await pg.reload();
    await press(pg, pg.getByRole("button", { name: "Call a work party", exact: true }));
    const form = pg.locator("form").filter({ has: pg.getByLabel("Whose land is it for?") });
    await form.getByLabel("Whose land is it for?").selectOption({ label: GOES_NEIGHBOR });
    await form.getByLabel("Day", { exact: true }).fill(day);
    await form.getByLabel("Time, if there is one", { exact: true }).fill("09:30");
    await form.getByLabel(/^A name for it/).fill("Hedge planting");
    await form.getByLabel("Where to meet", { exact: true }).fill("12 Mill Lane, by the common house");
    await form.getByLabel(/^What to bring/).fill("Gloves and a spade");
    await press(pg, form.getByRole("button", { name: "Call a work party", exact: true }));
    const card = pg.locator("li").filter({ has: pg.getByRole("heading", { name: "Hedge planting" }) });
    await card.waitFor({ timeout: 10000 });
    must(/9:30 AM/.test(await card.innerText()), `the work party's time reads "${(await card.innerText()).replace(/\s+/g, " ").slice(0, 160)}"`);
    // the other domain reads it and answers
    const p = neighbor.page;
    await p.reload();
    const theirs = p.locator("li").filter({ has: p.getByRole("heading", { name: "Hedge planting" }) });
    await theirs.waitFor({ timeout: 15000 });
    must(/Gloves and a spade/.test(await theirs.innerText()) && /Where: 12 Mill Lane, by the common house/.test(await theirs.innerText()), "the other domain does not read what to bring and where");
    must(new RegExp(`Called by ${GOES_KEEPER}`).test(await theirs.innerText()) && /you have not said yes to it yet/.test(await theirs.innerText()), "the people of the land are not told who called it and that their yes is awaited");
    must(await theirs.getByRole("button", { name: "Call it off: Hedge planting" }).isVisible(), "the people of the land cannot call it off");
    must(/Since you were last here/.test(await mainText(p)), "the neighbor is not told what is new since the last visit");
    await press(p, theirs.getByRole("button", { name: /^(I am|We are) coming$/ }));
    await until(async () => new RegExp(`${GOES_NEIGHBOR}: \\d+`, "i").test(await theirs.innerText()), 8000, "the answer to show who is coming");
    must(!/you have not said yes to it yet/.test(await theirs.innerText()), "the yes is still awaited after it was given");
    await scan(p, "settlement: a work party answered");
    await pg.reload();
    await until(async () => new RegExp(`${GOES_NEIGHBOR}: \\d+`, "i").test(await pg.locator("li").filter({ has: pg.getByRole("heading", { name: "Hedge planting" }) }).innerText()), 10000, "the caller to see who is coming");
  });
  await check("a domain that changes its design sends it again, and the other domain's page shows the change", pg, async () => {
    const view = await viewOf(neighbor.ctx, second.sid);
    const tree = view.plan.items.find((i) => i.plantId && (i.role === "layer-plant" || i.role === "orchard" || i.role === "fence-tree")) ?? view.plan.items.find((i) => i.plantId);
    must(tree, "the neighbor's design has no plant to change");
    const NEW = "A changed row of currants";
    const upd = await neighbor.ctx.request.post(`${BASE}/api/w/do`, { headers: { ...FRESH, "X-Wedding": second.sid }, data: { step: "item.update", id: tree.id, patch: { label: NEW } } });
    must(upd.ok(), `the change answered ${upd.status()}`);
    const p = neighbor.page;
    await p.reload();
    await press(p, p.getByRole("button", { name: "Send my latest design", exact: true }));
    await p.getByText("Sent. The settlement now holds your latest design.").waitFor({ timeout: 15000 });
    await pg.reload();
    await press(pg, settleSheet(pg, GOES_NEIGHBOR));
    const dlg = pg.getByRole("dialog");
    // the kinds are listed first; what each plant is called on that land is one press away
    await press(pg, dlg.locator("summary", { hasText: "Where each one stands" }));
    await dlg.locator("details[open] li", { hasText: new RegExp(NEW, "i") }).first().waitFor({ timeout: 15000 });
    await scan(pg, "settlement: a neighbor's land opened");
    await press(pg, dlg.getByRole("button", { name: /^Close/ }).first());
    await dlg.waitFor({ state: "hidden" });
  });
  await check("a stranger with no link gets 404 from the settlement's API, and the settlement is not in the library until its keepers list it", pg, async () => {
    outsider = await person(DESK, "settlement-stranger");
    for (const path of [`/api/w/settle/${S.id}`, `/api/w/settle/${S.id}/links`]) {
      const r = await outsider.ctx.request.get(`${BASE}${path}`, { headers: FRESH });
      must(r.status() === 404, `${path} answered ${r.status()} to someone with no link`);
    }
    await outsider.page.goto(`${BASE}/space/library?tab=settlements`);
    await outsider.page.getByRole("heading", { name: "No settlement is listed yet." }).waitFor({ timeout: 10000 });
    must(!(await text(outsider.page)).includes(S.name), "an unlisted settlement is in the library");
  });
  await check("the keeper lists it in the library: the Settlements tab shows its name and a count with no names of the people; unlisting takes it away", pg, async () => {
    const list = pg.getByRole("checkbox", { name: /^List it in the shared library/ });
    await list.scrollIntoViewIfNeeded();
    await press(pg, list);
    await pg.getByText("Listed in the shared library.", { exact: true }).waitFor({ timeout: 8000 });
    const o = outsider.page;
    await o.goto(`${BASE}/space/library?tab=settlements`);
    const card = o.getByRole("link", { name: new RegExp(S.name) });
    await card.waitFor({ timeout: 10000 });
    must(/2 domains, 0 drawn/.test(await card.innerText()), `the card says "${(await card.innerText()).replace(/\s+/g, " ")}"`);
    must(await o.getByRole("tab", { name: "Settlements", exact: true }).getAttribute("aria-selected") === "true", "the Settlements tab is not the one open");
    await scan(o, "library: the Settlements tab");
    await press(o, card);
    await o.getByRole("heading", { level: 1, name: S.name }).waitFor({ timeout: 10000 });
    const seen = (await text(o)) + (await o.content());
    for (const secret of [GOES_KEEPER, GOES_NEIGHBOR, "Willow Hectare", "My own hectare", "Hedge planting", "Gloves", "Mill Lane", "currants"]) must(!seen.includes(secret), `"${secret}" is on the settlement's public page`);
    await scan(o, "library: a listed settlement's public page");
    await press(pg, list);
    await until(async () => (await pg.getByText("Listed in the shared library.", { exact: true }).count()) === 0, 8000, "the listing to be taken back");
    await o.goto(`${BASE}/space/library?tab=settlements`);
    await o.getByRole("heading", { name: "No settlement is listed yet." }).waitFor({ timeout: 10000 });
    await o.goBack();
    await o.getByRole("heading", { name: "This settlement is not listed" }).waitFor({ timeout: 10000 });
  });
  await check("the keeper removes the neighbor and makes a new invitation too: the neighbor is told so, the old link opens nothing, and the new one lets them join again", pg, async () => {
    const p = neighbor.page;
    const focused = (q) => q.evaluate(() => document.activeElement?.textContent?.trim() ?? "");
    await press(pg, pg.getByRole("button", { name: `Remove this domain: ${GOES_NEIGHBOR}`, exact: true }));
    await until(async () => /^Remove it\?.*They can join again with the invitation link they have/.test(await focused(pg)), 5000, "the question to take the focus");
    await press(pg, pg.getByRole("button", { name: "Keep it", exact: true }));
    await until(async () => (await focused(pg)) === `Remove this domain: ${GOES_NEIGHBOR}`, 5000, "the focus to go back to the button");
    await press(pg, pg.getByRole("button", { name: `Remove this domain: ${GOES_NEIGHBOR}`, exact: true }));
    await press(pg, pg.getByRole("checkbox", { name: /^Make a new invitation link too/ }));
    await press(pg, pg.getByRole("button", { name: `Yes, remove ${GOES_NEIGHBOR}`, exact: true }));
    const box = pg.getByLabel("The new invitation link", { exact: true });
    await box.waitFor({ timeout: 10000 });
    const old = S.invite;
    S.invite = await box.inputValue();
    must(/\/space\/s\?join#[A-Za-z0-9_-]{24}$/.test(S.invite) && S.invite !== old, `the new invitation looks wrong: ${S.invite}`);
    must((await settleSheet(pg, GOES_NEIGHBOR).count()) === 0, "the land that was removed is still on the map");
    // the neighbor comes back to their own page
    const told = p.getByRole("heading", { level: 1, name: "Your land is no longer on this map" });
    await p.reload();
    await told.waitFor({ timeout: 15000 });
    must((await focused(p)) === "Your land is no longer on this map" && /^Your land is no longer on this map/.test(await p.title()), "the news has no focus, or the tab does not say it");
    await scan(p, "settlement: a land that was removed");
    await p.goto(old);
    await p.getByRole("heading", { level: 1, name: "This settlement is not open to you" }).waitFor({ timeout: 15000 });
    // pasted over the old one in the same tab, where only what follows the # changes
    await p.goto(S.invite);
    await told.waitFor({ timeout: 15000 });
    await press(p, p.getByRole("button", { name: "Join again", exact: true }));
    await until(async () => (await focused(p)) === S.name, 5000, "the invitation's name to take the focus");
    await p.getByLabel(/^The name you go by here/).fill(GOES_NEIGHBOR);
    await press(p, p.getByRole("button", { name: "Join with this design", exact: true }));
    await p.getByText(JOINED).waitFor({ timeout: 15000 });
    await settleSheet(p, GOES_NEIGHBOR).waitFor();
  });
  await check("a refused gathering's reason goes with its form, a pasted map link is said to be taken out, and the reader's own yes is not counted when it is called off", pg, async () => {
    const p = neighbor.page;
    const call = p.getByRole("button", { name: "Call a work party", exact: true });
    const form = p.locator("form").filter({ has: p.getByLabel("Whose land is it for?") });
    const day = new Date(Date.now() + 12 * 86400000).toISOString().slice(0, 10);
    await press(p, call.first());
    await form.getByLabel("Day", { exact: true }).fill(day);
    // a name only their own design knows: refused, and the form says which word it is
    const child = await neighbor.ctx.request.post(`${BASE}/api/w/do`, { data: { step: "item.add", item: { role: "orchard", label: "a pear", at: { x: 20, y: 20 }, qty: 1, when: "day", gift: { open: false }, childName: "Rosalind" } }, headers: { ...FRESH, "X-Wedding": second.sid } });
    must(child.ok(), `the child's pear answered ${child.status()}`);
    await form.getByLabel("A note", { exact: true }).fill("Come and meet Rosalind");
    await press(p, form.getByRole("button", { name: "Call a work party", exact: true }));
    await form.getByRole("alert").filter({ hasText: 'I found "Rosalind" in your words.' }).waitFor({ timeout: 10000 });
    await press(p, form.getByRole("button", { name: "Cancel", exact: true }));
    await press(p, call.first());
    await form.waitFor();
    must((await form.getByRole("alert").count()) === 0, "a new form opens with the last one's refusal");
    await form.getByLabel("Day", { exact: true }).fill(day);
    await form.getByLabel("Where to meet", { exact: true }).fill("12 Mill Lane https://maps.app.goo.gl/abc123");
    await form.getByText("I take out emails and web addresses, map links too. Write the address in words.").last().waitFor({ timeout: 5000 });
    must(/Where to meet will read: 12 Mill Lane/.test(await form.innerText()), "the form does not show what the neighbors will read");
    await press(p, form.getByRole("button", { name: "Call a work party", exact: true }));
    const card = p.locator("li").filter({ has: p.getByRole("heading", { name: `A work party for ${GOES_NEIGHBOR}` }) });
    await card.waitFor({ timeout: 10000 });
    must(/Where: 12 Mill Lane$/m.test(await card.innerText()), "the card does not say where to meet");
    await press(p, card.getByRole("button", { name: /^(I am|We are) coming$/ }));
    await until(async () => new RegExp(`${GOES_NEIGHBOR}: \\d+`, "i").test(await card.innerText()), 8000, "the answer to show");
    await press(p, card.getByRole("button", { name: /^Call it off/ }));
    await card.getByText("Call this off?", { exact: true }).waitFor({ timeout: 5000 });
    await press(p, card.getByRole("button", { name: "Keep it", exact: true }));
  });
  await check("a domain leaves: its copy is gone, Space of Love lists it no more, the invitation shows the join form again, and no page said Refused to execute", pg, async () => {
    const p = neighbor.page;
    await p.goto(S.invite);
    await p.getByRole("heading", { level: 2, name: `Your domain here: ${GOES_NEIGHBOR}` }).waitFor({ timeout: 15000 });
    await press(p, p.getByRole("button", { name: "Leave the settlement", exact: true }));
    await p.getByText(/The gathering for your land goes too, and I do not tell the others\./).waitFor({ timeout: 5000 });
    await press(p, p.getByRole("button", { name: "Yes, leave", exact: true }));
    await p.getByRole("heading", { level: 1, name: "You have left" }).waitFor({ timeout: 10000 });
    const mine = p.waitForResponse((r) => /\/api\/w\/settle\/mine$/.test(r.url()), { timeout: 15000 });
    await p.goto(`${BASE}/space`);
    await mine;
    must((await p.getByRole("link", { name: new RegExp(S.name) }).count()) === 0, "Space of Love still lists the settlement that was left");
    await pg.reload();
    await until(async () => /1 domain has joined\./.test(await mainText(pg)), 10000, "the keeper's count to drop to one");
    must((await settleSheet(pg, GOES_NEIGHBOR).count()) === 0, "the land that left is still on the map");
    noCspRefusal(pg, "the keeper's settlement pages and Today card");
    noCspRefusal(neighbor.page, "the neighbor's settlement pages");
    noCspRefusal(outsider.page, "the library's Settlements tab and a listed settlement");
  });
  // the checks after this go on from the design's own pages
  await pg.goto(`${BASE}/w/${sid}/settings`).catch(() => {});

  /* ---- what stays private, through the API: a household's, an elder's and a guest's view ---- */
  await check("turning the switch off removes the fit: the design no longer holds where the land is, and the household's view and page lose it", pg, async () => {
    must((await land()).fit?.lat0 === KNOWN_FIT.lat0, "the fit was not kept up to here");
    await goStage(pg, "day");
    const sheet = await openShare(pg);
    await press(pg, sheet.getByRole("switch", { name: "People can see their own dot" }));
    await sheet.getByText("Removed. The design no longer holds where the land is.").waitFor({ timeout: 8000 });
    await until(async () => !(await land()).fit, 8000, "the fit to be taken away");
    const theirs = await raw(hh.ctx, hh.sid);
    must(!theirs.includes('"lat0"') && !theirs.includes('"lon0"') && !(await viewOf(hh.ctx, hh.sid)).plan.land.fit, "the household's view still carries the fit");
    await closeShare(pg);
    await hh.page.goto(hh.link.replace("/w#", "/w?to=day#"));
    await hh.page.getByRole("heading", { name: "Where your things go", level: 1 }).waitFor();
    await hh.page.locator("[data-where-row]").first().waitFor();
    must((await hh.page.getByRole("switch", { name: "Show where I am" }).count()) === 0 && (await hh.page.locator("a[data-maps-link]").count()) === 0, "the household's page still offers the dot or Google Maps");
  });
  await check("no Refused to execute on the day page, Where your things go, the dot, the grove's page and the family tree's page", pg, async () => {
    noCspRefusal(pg, "the partners' pages");
    noCspRefusal(hh.page, "the household's pages");
  });
  await check("Download everything is a zip: the file starts with PK and is more than a few hundred bytes, a household cannot ask for it, and the Settings button gives a .zip", pg, async () => {
    const r = await ctx.request.get(`${BASE}/api/w/download`, { headers: { ...FRESH, "X-Wedding": sid } });
    must(r.ok(), `GET /api/w/download answered ${r.status()}`);
    const body = await r.body();
    must(body.subarray(0, 2).toString("latin1") === "PK", `the download starts with "${body.subarray(0, 4).toString("latin1")}", not PK`);
    must(body.length > 600, `the download is only ${body.length} bytes`);
    must(/zip/i.test(r.headers()["content-type"] ?? "") || /\.zip/i.test(r.headers()["content-disposition"] ?? ""), `the download is typed "${r.headers()["content-type"]}"`);
    const theirs = await hh.ctx.request.get(`${BASE}/api/w/download`, { headers: { ...FRESH, "X-Wedding": hh.sid } });
    must(theirs.status() >= 400 && theirs.status() < 500, `a household's download answered ${theirs.status()}`);
    await goStage(pg, "settings");
    const [file] = await Promise.all([pg.waitForEvent("download", { timeout: 15000 }), press(pg, pg.getByRole("button", { name: "Download everything", exact: true }))]);
    must(/\.zip$/i.test(file.suggestedFilename()), `the button gives "${file.suggestedFilename()}"`);
  });
  await check("privacy: a private line, a child note, the kin and a private photo are in no household's or elder's view, and no open link opens them", pg, async () => {
    const links = await (await ctx.request.get(`${BASE}/api/w/links`, { headers: { ...FRESH, "X-Wedding": sid } })).json();
    must(links.elder, "a land design has no elder link");
    const elder = await person(DESK, "hectare-elder");
    const opened = await elder.ctx.request.post(`${BASE}/api/w/open`, { headers: FRESH, data: { key: links.elder } });
    must(opened.ok(), `the elder link answered ${opened.status()}`);
    const esid = (await opened.json()).sid;
    const views = [
      ["the household", await raw(hh.ctx, hh.sid)],
      ["the elder", await raw(elder.ctx, esid)],
    ];
    // an open guest link, switched on through the API as the settings screen would (a land design does not show that switch)
    const on = await ctx.request.post(`${BASE}/api/w/do`, { headers: { ...FRESH, "X-Wedding": sid }, data: { step: "guestLink.set", on: true } });
    if (on.ok()) {
      const key = (await (await ctx.request.get(`${BASE}/api/w/links`, { headers: { ...FRESH, "X-Wedding": sid } })).json()).guest;
      if (key) {
        const guest = await browser.newContext({ bypassCSP: true });
        opened_(guest);
        const o = await guest.request.post(`${BASE}/api/w/open`, { headers: FRESH, data: { key } });
        if (o.ok()) views.push(["a guest", await raw(guest, (await o.json()).sid)]);
      }
    }
    for (const [who, body] of views) {
      for (const secret of [PRIVATE_LINE, CHILD_NOTE, KIN, "my grandmother's mother", "A private picture", "Hold my hand", "Isolde", "Ottilie", "south window", "Fennimore", "first pear", "before anyone was asked in", "the week before we planted"]) must(!body.includes(secret), `"${secret}" is in ${who}'s view`);
      must(!/"couple"[^}]*"howWeMet"/.test(body) && !body.includes('"vows"') && !body.includes('"rite"'), `${who}'s view carries Our words or how we met`);
      must(!body.includes('"kin"') || !/Okafor/.test(body), `${who}'s view carries the kin`);
    }
    const own = await raw(ctx, sid);
    must(own.includes(PRIVATE_LINE) && own.includes(CHILD_NOTE) && own.includes(KIN), "the partner's own view lost its private notes");
    must(views.length >= 2, "no one to compare");
  });
}

const opened_ = (c) => opened.push(c);

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
async function showListOf(page) {
  await press(page, page.getByRole("group", { name: "See the design as" }).getByRole("button", { name: "List", exact: true }));
  await page.getByRole("button", { name: /^Edit / }).first().waitFor();
}
async function showMap(page) {
  await press(page, page.getByRole("group", { name: "See the design as" }).getByRole("button", { name: "Map", exact: true }));
  await mapSvg(page).waitFor();
}

/* ------------------------------------------------------ one tree in a pot (desktop) */

async function pot() {
  const { ctx, page: pg } = await person(DESK, "pot");
  let sid = null;
  const items = () => itemsOf(ctx, sid);

  await check("the starters on /w/new?way=land: five ways to begin, the smallest first, with the books' line about one tree", pg, async () => {
    await pg.goto(`${BASE}/w/new?way=land`);
    const group = pg.getByRole("radiogroup", { name: "Where would you like to begin?" });
    await group.waitFor();
    const names = await group.getByRole("radio").evaluateAll((rs) => rs.map((r) => r.closest("label")?.querySelector("span.font-semibold, span[class*=font-semibold]")?.textContent?.trim()));
    must(JSON.stringify(names) === JSON.stringify(["One tree in a pot", "A small yard", "A quarter acre", "A full hectare", "Bare land"]), `the starters are ${JSON.stringify(names)}`);
    must(/The books say you can begin at once, even without land: plant the seed of your family tree in a clay pot/.test(await text(pg)), "the page does not say what the books say about beginning small");
    await scan(pg, "/w/new?way=land with its starters");
  });
  await check("a starter: One tree in a pot begins a small map whose items stand inside it", pg, async () => {
    sid = await beginLand(pg, { name: "Balcony", nameA: "Ife", starter: /One tree in a pot/ });
    await until(async () => /\/design$/.test(new URL(pg.url()).pathname), 20000, "the design to open");
    await ready(pg);
    const view = await viewOf(ctx, sid);
    const l = view.plan.land;
    must(l.widthM <= 6 && l.depthM <= 6, `the pot's land is ${l.widthM} by ${l.depthM} meters, not a balcony`);
    const all = view.plan.items;
    must(all.length >= 2 && all.length <= 6, `${all.length} items on a balcony`);
    const outside = [];
    for (const it of all) for (const p of pointsOf(it)) if (!onLand(l, p)) outside.push(`${it.label} at ${p.x},${p.y}`);
    must(!outside.length, `items outside the map: ${outside.join("; ")}`);
    must(all.some((i) => /pot/i.test(i.label)) && all.every((i) => i.size === "potted"), `the plants are ${JSON.stringify(all.map((i) => [i.label, i.size]))}`);
    await scan(pg, "pot /design");
  });
  if (!sid) return;
  await check("a second plant from the palette stays inside the little map, and Where it is now takes a seed", pg, async () => {
    const placed = await placeFromPalette(pg, ctx, sid, "Food forest", /^Herb/, { margin: 0.3 });
    await pg.getByRole("heading", { name: "What is it?" }).waitFor();
    await press(pg, pg.getByRole("button", { name: "Name it later", exact: true }));
    const l = (await viewOf(ctx, sid)).plan.land;
    must(onLand(l, placed.item.at), `the herb at ${placed.item.at.x},${placed.item.at.y} is off a ${l.widthM} by ${l.depthM} map`);
    await pg.getByLabel("Where it is now", { exact: true }).selectOption({ label: "Still a seed" });
    await until(async () => (await items()).find((i) => i.id === placed.item.id)?.growing === "seed", 8000, "the seed to be kept");
    await scan(pg, "pot herb as a seed");
  });

  /* ---- courting the land: a visit, the day I knew, the walk list ---- */
  await check("courting the land: a place, a night under the stars, and the day I knew", pg, async () => {
    await goStage(pg, "place");
    const add = pg.getByLabel("Add a place", { exact: true });
    await add.fill("The south balcony");
    await press(pg, pg.getByRole("button", { name: "Add this place", exact: true }));
    await pg.getByRole("heading", { name: "When you go back" }).waitFor({ timeout: 8000 });
    await press(pg, pg.getByRole("button", { name: "Add a visit", exact: true }));
    await pg.getByLabel("The day", { exact: true }).fill("2026-11-01");
    await pg.getByLabel("What I noticed", { exact: true }).fill("The light came in low and gold.");
    await pg.getByLabel("Slept there under the stars").check();
    await press(pg, pg.getByRole("button", { name: "Save this visit", exact: true }));
    const visits = pg.getByRole("list", { name: "Your visits, oldest first" });
    await visits.waitFor();
    must(/November 1, 2026|1 November 2026|Sunday, November 1/i.test(await visits.innerText()), `the visit says: ${await visits.innerText()}`);
    must(/slept there under the stars/i.test(await visits.innerText()) && /low and gold/.test(await visits.innerText()), "the visit lost its night or its words");
    await press(pg, pg.getByRole("button", { name: "Add the day you knew", exact: true }));
    await pg.getByLabel("The day I knew", { exact: true }).fill("2026-11-08");
    await press(pg, pg.getByRole("button", { name: "Save this day", exact: true }));
    await waitText(pg, "The day I knew: ", 6000);
    const place = (await viewOf(ctx, sid)).plan.land.places[0];
    must(place.visits?.length === 1 && place.visits[0].date === "2026-11-01", `the place holds ${JSON.stringify(place.visits)}`);
    must(place.knewOn === "2026-11-08", `the day I knew is ${place.knewOn}`);
    must(!/we both knew/i.test(await mainText(pg)), "a design for one person says we both knew");
    await scan(pg, "pot courting the land");
  });
  await check("the walk list appears once a place is chosen, and a tick stays after a reload", pg, async () => {
    await press(pg, pg.getByRole("button", { name: "This is the place", exact: true }));
    const walk = pg.locator("section[aria-labelledby=walk-it]");
    await walk.waitFor();
    const boxes = walk.getByRole("checkbox");
    must((await boxes.count()) >= 3, `${await boxes.count()} things to walk`);
    const label = (await walk.locator("label").first().innerText()).trim();
    await boxes.first().check();
    await goStage(pg, "place");
    const again = pg.locator("section[aria-labelledby=walk-it]").getByRole("checkbox").first();
    await again.waitFor();
    must(await again.isChecked(), `"${label}" is not ticked after a reload`);
    await scan(pg, "pot the walk list");
  });
  await check("sharing a design leaves the visits and the place's own words out of the public copy", pg, async () => {
    await goStage(pg, "settings");
    const form = pg.locator("section[aria-labelledby=share-title]");
    await form.getByLabel("A title for it", { exact: true }).fill("One tree on a balcony");
    await press(pg, form.getByRole("button", { name: "Share this design with everyone", exact: true }));
    await pg.getByRole("heading", { name: "Shared with everyone" }).waitFor({ timeout: 10000 });
    const id = (await viewOf(ctx, sid)).plan.shared.id;
    const body = await (await pg.context().request.get(`${BASE}/api/space/designs/${id}`, { headers: FRESH })).text();
    for (const secret of ["balcony visit", "low and gold", "south balcony", "slept", "2026-11-01", "2026-11-08", "Ife"]) must(!body.toLowerCase().includes(secret.toLowerCase()), `"${secret}" is in the public copy`);
    await press(pg, pg.getByRole("button", { name: "Make it private again", exact: true }));
    await pg.getByText("Private again", { exact: true }).waitFor({ timeout: 8000 });
  });
  await check("axe: pot /place, /elders, /print and /settings", pg, async () => {
    for (const id of ["place", "elders", "print", "settings"]) {
      await goStage(pg, id);
      await scan(pg, `pot /${id}`);
    }
  });
}

/* ------------------------------------------------------------ a small yard (phone) */

async function yard() {
  const { ctx, page: pg } = await person(PHONE, "yard");
  let sid = null;
  const items = () => itemsOf(ctx, sid);
  const land = () => landOf(ctx, sid);

  await check("a starter by touch: A small yard begins a design whose items stand inside its soft line", pg, async () => {
    sid = await beginLand(pg, { name: "The Yard", nameA: "Kofi", starter: /A small yard/ });
    await until(async () => /\/design$/.test(new URL(pg.url()).pathname), 20000, "the design to open");
    await ready(pg);
    const l = await land();
    must(l.boundary?.length > 4 && l.boundarySoft === true, "a small yard has no soft line");
    must(l.widthM * l.depthM < 600 && l.widthM * l.depthM > 100, `the yard's box is ${l.widthM} by ${l.depthM}`);
    const all = await items();
    must(all.length >= 5, `${all.length} items`);
    const outside = [];
    for (const it of all) for (const p of pointsOf(it)) if (!onLand(l, p)) outside.push(`${it.label} (${it.role}) at ${p.x},${p.y}`);
    must(!outside.length, `${outside.length} points outside the line: ${outside.slice(0, 5).join("; ")}`);
    await scan(pg, "yard /design");
  });
  if (!sid) return;
  let garden = null;
  await check("a garden by touch: a mixed polyculture, What grows here?, and its style changed in the details sheet", pg, async () => {
    const placed = await placeFromPalette(pg, ctx, sid, "Shelter and ways", /^Garden/);
    garden = placed.item;
    must(!garden.style || garden.style === "polyculture", `a new garden is "${garden.style}"`);
    await pg.getByRole("heading", { name: "What grows here?" }).waitFor();
    await scan(pg, "yard what grows here");
    await press(pg, pg.getByRole("button", { name: "Plant this mix", exact: true }));
    await until(async () => (await items()).find((i) => i.id === garden.id)?.mix?.length >= 8, 8000, "the mix to be kept");
    await openDetails(pg);
    const style = pg.getByRole("group", { name: "How it grows" });
    await style.waitFor();
    await press(pg, style.getByRole("radio", { name: /Young forest garden/ }));
    await until(async () => (await items()).find((i) => i.id === garden.id)?.style === "young-forest", 8000, "the young forest style");
    const boxes = pg.getByRole("group", { name: "The young trees it grows between" }).getByRole("checkbox");
    if (!(await pg.getByText("The sun between them").count()) && (await boxes.count())) await boxes.first().check();
    await pg.getByText("The sun between them").first().waitFor();
    await scan(pg, "yard young forest garden sheet");
    await press(pg, style.getByRole("radio", { name: /^Rows/ }));
    await until(async () => (await items()).find((i) => i.id === garden.id)?.style === "rows", 8000, "the rows style");
    await closeDetails(pg);
  });
  await check("a guild by touch: a low tree, Want the ... guild?, and the helpers planted", pg, async () => {
    const g = await paletteGroup(pg, "Food forest");
    await press(pg, g.getByRole("button", { name: /^Low tree/ }));
    const at = freeSpot(await land(), await items(), 3);
    await tapAt(pg, at.x, at.y);
    await pg.getByRole("heading", { name: "What is it?" }).waitFor();
    const sugg = pg.getByRole("group", { name: "Plants that suit your land" });
    const names = (await sugg.getByRole("button").allInnerTexts()).map((n) => n.trim());
    const pick = names.findIndex((n) => /apple|pear|plum|cherry|peach/i.test(n));
    must(pick >= 0, `no fruit tree among ${names.join(", ")}`);
    await press(pg, sugg.getByRole("button").nth(pick));
    await pg.getByRole("heading", { name: "What is it?" }).waitFor({ state: "hidden" });
    const tree = (await items()).find((i) => i.role === "layer-plant" && i.layer === 2 && i.plantId);
    await pg.getByText(/^Want the .* guild\? A ring of helpers for it\.$/).first().waitFor({ timeout: 8000 });
    await press(pg, pg.getByRole("button", { name: "See it", exact: true }));
    const sheet = pg.getByRole("dialog");
    await sheet.getByText(/ guild$/).first().waitFor();
    await scan(pg, "yard guild sheet");
    const plant = sheet.getByRole("button", { name: /^Plant this guild/ });
    const n = Number((await plant.innerText()).match(/(\d+) helper/i)?.[1] ?? 0);
    must(n >= 1, "no helper picked");
    await press(pg, plant);
    await until(async () => (await items()).filter((i) => i.companionOf === tree.id).length === n, 8000, `${n} helpers`);
    // the server has them a moment before the page does: go on when the page says so, as a person would
    await pg.getByText(new RegExp(`^Planted ${n} helpers? around `)).first().waitFor({ timeout: 8000 });
  });
  await check("a tab half under the tree's sheet takes a tap on the half that shows", pg, async () => {
    // the page moved to show the whole tab as the finger pressed, and the click fell beside it (found on CI, where the
    // line above the tabs is a line shorter than here)
    const grow = pg.getByRole("tab", { name: "Grow", exact: true });
    const where = (scroll) =>
      grow.evaluate((tab, scroll) => {
        const tops = Array.from(document.querySelectorAll("[role=region]"), (s) => s.getBoundingClientRect()).filter((r) => r.height > 120 && r.bottom >= window.innerHeight - 1);
        const top = Math.min(...tops.map((r) => r.top));
        const r = () => tab.getBoundingClientRect();
        if (scroll) window.scrollBy({ top: r().top + r().height / 2 - top, behavior: "instant" });
        return { x: r().x + r().width / 2, y: r().y + r().height / 4, under: Math.round(r().bottom - top) };
      }, scroll);
    await where(true);
    await pg.waitForTimeout(300); // the sheet settles after a scroll
    const at = await where(false);
    must(at.under > 10 && at.under < 40, `the tab is not half under the sheet: ${JSON.stringify(at)}`);
    await pg.touchscreen.tap(at.x, at.y);
    await until(async () => (await grow.getAttribute("aria-selected")) === "true", 3000, "the Grow tab to open from a tap on its upper half");
  });
  await check("How whole is it? and Design in this order open on a phone, and a next step works", pg, async () => {
    await unfold(pg, /^How whole is it\?/);
    const whole = pg.locator('section[aria-label="How whole is it?"]');
    must((await whole.locator("ul > li").count()) >= 4, "too few gauges");
    await scan(pg, "yard gauges");
    await unfold(pg, /^Design in this order/);
    const titles = await whole.locator("ol > li h3").allInnerTexts();
    must(titles.length === 8 && /^1\. Climate/.test(titles[0].replace(/\s+/g, " ")) && /^8\. Soil/.test(titles[7].replace(/\s+/g, " ")), `the order is ${JSON.stringify(titles)}`);
    await scan(pg, "yard order of design");
    await press(pg, whole.locator("ol > li button").nth(2));
    await until(async () => (await pg.locator("[aria-pressed=true]").count()) > 0, 5000, "a next step to choose something");
  });
  await check("a wild neighbor's home by touch: Place its home, then a tap on the map", pg, async () => {
    await closeDetails(pg); // the half sheet of the selected tree covers the lower map: put it away before choosing where
    // the yard is small and crowded, and a tap on a tree's crown selects the tree: look at it as it is Now (young trees are small)
    await openTab(pg, "View");
    await press(pg, pg.getByRole("button", { name: /^Now/ }));
    await unfold(pg, /^Wild neighbors/);
    const panel = pg.locator('section[aria-label="Wild neighbors"]');
    await scan(pg, "yard wild neighbors");
    const before = await items();
    await press(pg, panel.getByRole("button", { name: /^Place its home:/ }).first());
    // a small yard on a phone is covered by the tap areas of what stands on it: zoom in on the map, as a person would, and ask the map itself for a place with nothing under the finger
    for (let k = 0; k < 2; k++) await press(pg, pg.getByRole("button", { name: "Zoom in", exact: true }));
    await pg.waitForTimeout(400);
    const at = await bareSpot(pg, await land(), 2);
    await tapAt(pg, at.x, at.y);
    await until(async () => (await items()).some((i) => i.role === "habitat" && !before.some((b) => b.id === i.id)), 8000, "a home for wild neighbors on the map");
  });
  await check("Layers and Names on a phone, and nothing runs sideways", pg, async () => {
    const group = await layersGroup(pg);
    const buttons = group.getByRole("button", { name: /^Show .*, \d+ plants?$/ });
    must((await buttons.count()) >= 3, `${await buttons.count()} layers`);
    await press(pg, buttons.first());
    await until(async () => (await buttons.first().getAttribute("aria-pressed")) === "false", 4000, "a layer to turn off");
    await press(pg, group.getByRole("button", { name: "Show all", exact: true }));
    await openTab(pg, "View"); // the names are under the View tab on a phone
    const names = pg.getByRole("checkbox", { name: /^Names/ });
    await names.check();
    await noSideways(pg);
    await names.uncheck();
  });
  await check("a corner for a child by touch: made, handed over, two things placed, and the long press out", pg, async () => {
    await unfold(pg, /^A corner for a child/);
    await pg.getByLabel("Their name, or a pet name", { exact: true }).fill("Sol");
    await press(pg, pg.getByRole("button", { name: "Add it without the map", exact: true }));
    const corner = await until(async () => (await items()).find((i) => i.childName === "Sol" && i.area), 8000, "the corner on the map");
    await unfold(pg, /^A corner for a child/);
    await press(pg, pg.getByRole("button", { name: "Hand the map to Sol", exact: true }));
    const dlg = pg.getByRole("dialog");
    await dlg.getByRole("heading", { name: "Sol's corner" }).waitFor();
    const before = (await items()).length;
    const small = dlg.getByRole("group", { name: /corner\. \d+ things in view/ });
    const box = await small.boundingBox();
    const tap = async (fx, fy) => {
      await small.tap({ position: { x: Math.round(box.width * fx), y: Math.round(box.height * fy) } });
      await pg.waitForTimeout(250);
    };
    await press(pg, dlg.getByRole("button", { name: "A berry bush", exact: true }));
    await tap(0.4, 0.4);
    await until(async () => (await items()).length === before + 1, 6000, "the first thing");
    await press(pg, dlg.getByRole("button", { name: "A hiding place", exact: true }));
    await tap(0.65, 0.65);
    await until(async () => (await items()).length === before + 2, 6000, "the second thing");
    for (const it of (await items()).filter((i) => i.childName === "Sol" && i.id !== corner.id)) must(Math.abs(it.at.x - corner.at.x) <= corner.area.w / 2 + 0.5 && Math.abs(it.at.y - corner.at.y) <= corner.area.h / 2 + 0.5, `"${it.label}" is outside the corner`);
    await noSideways(pg);
    await axeScan(pg, "yard a child's map", 390);
    const leave = dlg.getByRole("button", { name: "I am done", exact: true });
    await leave.tap();
    await waitText(pg, "Hold it down for two seconds to finish.", 4000);
    must(await dlg.isVisible(), "a quick tap left the child's map");
    const held = dlg.getByRole("button", { name: /^(I am done|Keep holding)/ });
    const b = await held.boundingBox();
    await pg.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await pg.mouse.down();
    await pg.waitForTimeout(2500);
    await pg.mouse.up();
    await dlg.waitFor({ state: "hidden", timeout: 5000 });
  });
  await check("a corner for a child named Rose (a plant's name) can still be shared, and the public copy says \"a child\", never \"Rose's\"", pg, async () => {
    await unfold(pg, /^A corner for a child/);
    await pg.getByLabel("Their name, or a pet name", { exact: true }).fill("Rose");
    await press(pg, pg.getByRole("button", { name: "Add it without the map", exact: true }));
    const corner = await until(async () => (await items()).find((i) => i.childName === "Rose" && i.area), 8000, "Rose's corner on the map");
    await unfold(pg, /^A corner for a child/);
    await press(pg, pg.getByRole("button", { name: "Hand the map to Rose", exact: true }));
    const dlg = pg.getByRole("dialog");
    await dlg.getByRole("heading", { name: "Rose's corner" }).waitFor();
    const before = (await items()).length;
    const small = dlg.getByRole("group", { name: /corner\. \d+ things in view/ });
    const box = await small.boundingBox();
    await press(pg, dlg.getByRole("button", { name: "A berry bush", exact: true }));
    await small.tap({ position: { x: Math.round(box.width * 0.4), y: Math.round(box.height * 0.4) } });
    await until(async () => (await items()).length === before + 1, 6000, "the child's own thing");
    const own = (await items()).filter((i) => i.childName === "Rose" && i.id !== corner.id);
    must(own.length === 1, `${own.length} things tagged with Rose`);
    const held = dlg.getByRole("button", { name: /^(I am done|Keep holding)/ });
    const b = await held.boundingBox();
    await pg.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await pg.mouse.down();
    await pg.waitForTimeout(2500);
    await pg.mouse.up();
    await dlg.waitFor({ state: "hidden", timeout: 5000 });
    await goStage(pg, "settings");
    const form = pg.locator("section[aria-labelledby=share-title]");
    await form.getByLabel("A title for it", { exact: true }).fill("A yard with a child's corner");
    await press(pg, form.getByRole("button", { name: "Share this design with everyone", exact: true }));
    await pg.getByRole("heading", { name: "Shared with everyone" }).waitFor({ timeout: 10000 });
    const id = (await viewOf(ctx, sid)).plan.shared?.id;
    must(id, "the design could not be shared with a child named Rose");
    const body = await (await pg.context().request.get(`${BASE}/api/space/designs/${id}`, { headers: FRESH })).text();
    must(!/Rose['’]s/i.test(body), `the public copy says Rose's: ${body.match(/.{30}Rose['’]s.{20}/i)?.[0]}`);
    must(body.includes("a child"), "the public copy does not say \"a child\" where the child's own thing was named");
    await press(pg, pg.getByRole("button", { name: "Make it private again", exact: true }));
    await pg.getByText("Private again", { exact: true }).waitFor({ timeout: 8000 });
  });
  await check("the print stage names the garden's style in its key, and a garden in rows is a garden in rows", pg, async () => {
    await goStage(pg, "print");
    await pg.locator(".wp-part").first().waitFor();
    const key = pg.getByRole("list", { name: "What the marks on the map mean" }).first();
    await key.waitFor();
    const words = await key.innerText();
    // the key names each way a garden here is grown, and only those: the yard's own garden is a mixed polyculture, the one placed is in rows
    const styles = new Set((await items()).filter((i) => i.role === "garden").map((i) => i.style ?? "polyculture"));
    const NAME = { polyculture: ["A mixed garden, many plants grown together", "A mixed polyculture: many plants grown together"], "young-forest": "A young forest garden", rows: "A garden in rows" };
    must(styles.has("rows") && styles.has("polyculture"), `the yard's gardens are ${[...styles]}`);
    for (const [style, said] of Object.entries(NAME)) must(styles.has(style) === [said].flat().some((w) => words.includes(w)), `${styles.has(style) ? "the key does not say" : "the key says"} "${said}": ${words.replace(/\s+/g, " ").slice(0, 400)}`);
    await scan(pg, "yard print");
  });
  await check("photos by touch: the living map opens with a planting day, then a note with a photo for the whole land, and a tree's own page", pg, async () => {
    // a design with no planting day has no living map: calling one opens it
    await goStage(pg, "design");
    const card = pg.locator("[data-planting-call]");
    await card.scrollIntoViewIfNeeded();
    await press(pg, card.getByRole("button", { name: "Call a planting day", exact: true }));
    // by touch, the step that says what the people asked will see comes first, and its own button calls the day
    const see = pg.locator("[data-see-first]");
    await see.getByRole("heading", { name: "What your people will see" }).waitFor();
    await scan(pg, "yard what your people will see");
    await press(pg, see.getByRole("button", { name: "Call a planting day", exact: true }));
    await until(async () => (await viewOf(ctx, sid)).plan.plantingDay === true, 8000, "the planting day to be called");
    await goStage(pg, "living");
    await press(pg, pg.getByRole("button", { name: /^Notes for the whole land/ }));
    const sheet = pg.getByRole("dialog");
    await sheet.getByLabel("Add a note", { exact: true }).fill("The yard in the first week.");
    const jpeg = await makeJpeg(pg, 700, 500, 60);
    await sheet.locator("input[data-photo-library]").setInputFiles({ name: "yard.jpg", mimeType: "image/jpeg", buffer: jpeg });
    must((await sheet.getByRole("button", { name: "Take a photo", exact: true }).count()) === 1, "a phone has no Take a photo button");
    await sheet.getByRole("img", { name: "The photo you chose" }).waitFor({ timeout: 15000 });
    await press(pg, sheet.getByRole("button", { name: "Add the note", exact: true }));
    await until(async () => (await viewOf(ctx, sid)).after.journal.some((j) => j.photo), 8000, "the photo note");
    await press(pg, sheet.getByRole("button", { name: /^Close/ }).first());
    await pg.locator("[data-land-year] figure[data-photo] img").first().waitFor({ timeout: 10000 });
    await scan(pg, "yard the land through the years");
    const tree = (await items()).find((i) => i.role === "layer-plant" && i.plantId);
    await pg.goto(`${BASE}/w/${sid}/living/${tree.id}`);
    await ready(pg);
    await pg.getByRole("heading", { name: "Who brought it" }).waitFor();
    await scan(pg, "yard a tree's page");
  });
  await check("the library on a phone: four tabs, nothing runs sideways", pg, async () => {
    await pg.goto(`${BASE}/space/library`);
    const tabs = pg.getByRole("tablist", { name: "The shared library" });
    await tabs.waitFor();
    for (const tab of ["Designs", "Plants", "Guilds", "Wild neighbors", "Settlements"]) {
      await press(pg, tabs.getByRole("tab", { name: tab, exact: true }));
      await pg.getByRole("tabpanel").waitFor();
      await pg.waitForTimeout(400);
      await scan(pg, `library ${tab} on a phone`);
    }
  });
  await check("the design stage on a short screen: the map's buttons are inside a 390 wide phone, and a 568 by 320 landscape phone keeps half its height for content", pg, async () => {
    const pinned = () =>
      pg.evaluate(() => {
        const el = document.querySelector("[data-design-pinned]") ?? document.querySelector("[data-design-tabs-pinned]");
        return el ? el.getBoundingClientRect().bottom : null;
      });
    const buttons = ["Zoom in", "Zoom out", "See the whole land", "Full screen map"];
    const inside = async (width) => {
      for (const name of buttons) {
        const b = await pg.getByRole("button", { name, exact: true }).first().boundingBox();
        must(b, `no "${name}" button at ${width} wide`);
        must(b.x >= 0 && b.x + b.width <= width, `"${name}" spans ${Math.round(b.x)} to ${Math.round(b.x + b.width)}, outside the ${width} px screen`);
      }
    };
    await pg.setViewportSize({ width: 390, height: 664 });
    await pg.goto(`${BASE}/w/${sid}/design`);
    await ready(pg);
    await mapSvg(pg).waitFor();
    await inside(390);
    await pg.setViewportSize({ width: 568, height: 320 });
    await pg.waitForTimeout(500);
    await mapSvg(pg).waitFor();
    await inside(568);
    // scroll into the panels, so that whatever is pinned has settled where it stays
    await pg.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await pg.waitForTimeout(400);
    const bottom = await pinned();
    must(bottom !== null, "nothing is pinned on the design stage of a landscape phone");
    must(320 - bottom >= 160, `the pinned part reaches down to ${Math.round(bottom)} px of a 320 px screen, leaving ${Math.round(320 - bottom)} px (under half) for content`);
    // a landscape phone is the smallest screen the map has to fill: the whole 568 by 320, with the Close button reachable
    await pg.evaluate(() => window.scrollTo(0, 0));
    await pg.getByRole("button", { name: "Full screen map", exact: true }).first().tap();
    await pg.getByRole("button", { name: "Close full screen map", exact: true }).waitFor();
    const fb = await pg.locator(".wr-frame-full").boundingBox();
    must(fb && fb.width * fb.height >= 0.95 * 568 * 320, `full screen on a 568 by 320 phone covers ${fb ? Math.round(fb.width) : 0} by ${fb ? Math.round(fb.height) : 0}`);
    const close = await pg.getByRole("button", { name: "Close full screen map", exact: true }).boundingBox();
    must(close && close.x >= 0 && close.x + close.width <= 568 && close.y >= 0 && close.y + close.height <= 320, "the Close button is not inside a 568 by 320 screen");
    await pg.keyboard.press("Escape");
    await pg.locator(".wr-frame-full").waitFor({ state: "detached" });
    await pg.setViewportSize({ width: 390, height: 664 });
  });
}

/* ------------------------------------------------- a person named Rowan (desktop) */

async function rowan() {
  const { ctx, page: pg } = await person(DESK, "rowan");
  let sid = null;
  await check("a person named Rowan begins the hectare starter (it has rowans) and can share the design to the library: the share was a dead end", pg, async () => {
    sid = await beginLand(pg, { name: "Orchard Rise", nameA: "Rowan", starter: /A full hectare/ });
    const items = (await viewOf(ctx, sid)).plan.items;
    must(items.some((i) => i.plantId === "rowan" || /rowan/i.test(i.label)), "the hectare starter has no rowans");
    await goStage(pg, "settings");
    const form = pg.locator("section[aria-labelledby=share-title]");
    await form.getByLabel("A title for it", { exact: true }).fill("A hectare food forest");
    await form.getByLabel(/^A few words about it/).fill("A hectare begun in the books' layout.");
    await press(pg, form.getByRole("button", { name: "Share this design with everyone", exact: true }));
    await pg.getByRole("heading", { name: "Shared with everyone" }).waitFor({ timeout: 10000 }).catch(async () => {
      throw new Error(`the share did not go through. The page says: ${(await mainText(pg)).replace(/\s+/g, " ").slice(0, 500)}`);
    });
    const shared = (await viewOf(ctx, sid)).plan.shared;
    must(shared?.id, "the design holds no shared copy");
    const r = await ctx.request.get(`${BASE}/api/space/designs/${shared.id}`, { headers: FRESH });
    must(r.ok(), `the public copy answered ${r.status()}`);
    must(/rowan/i.test(await r.text()), "the public copy has lost its rowans");
    await press(pg, pg.getByRole("button", { name: "Make it private again", exact: true }));
    await pg.getByText("Private again", { exact: true }).waitFor({ timeout: 8000 });
    noCspRefusal(pg, "Rowan's pages");
  });
  await checkTools({ ctx, page: pg, sid }, "rowan land");
}

/* ------------------------------------------------------------------ the run */

try {
  // E2E_ONLY=hectare,pot leaves the other lanes out while you work on one
  const settled = await Promise.allSettled([
    lane("hectare desktop", async () => {
      if (on("hectare")) await hectare();
    }),
    lane("pot desktop", async () => {
      if (on("pot")) await pot();
    }),
    lane("yard phone", async () => {
      if (on("yard")) await yard();
    }),
    lane("rowan desktop", async () => {
      if (on("rowan")) await rowan();
    }),
  ]);
  for (const s of settled) if (s.status === "rejected") throw s.reason;
} catch (e) {
  const { failed } = await import("./e2e-kit.mjs");
  failed.push({ scope: "script", name: "the script itself", url: "", msg: String(e?.stack ?? e).split("\n").slice(0, 6).join("\n") });
  console.log(`  FAIL  the script stopped: ${e?.stack ?? e}`);
} finally {
  await finish("Space e2e");
}

