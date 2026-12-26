/*
 * Accessibility check: loads every page of a running build in Chromium,
 * runs axe-core with reduced motion on, and fails on serious or critical issues.
 *   node scripts/a11y.mjs http://localhost:3000
 *
 * Every route is also checked for its painting (scripts/painting-check.mjs): present, loaded, and not covered.
 *
 * Two widths run side by side. Each makes two designs of its own (four in all, and
 * the server allows five new designs an hour per address, so restart it before a
 * run): a full hectare, and a wedding. The hectare is scanned on its first screen
 * (with the private link card over it), once per tab of the design stage, with the
 * planting day's "What your people will see", a household's "Where your things go"
 * before it has chosen anything, the partners' day page with Share locations open,
 * Living on it and the family grove's own page. The wedding is scanned on the
 * partners' day page and its Share locations sheet, and on the love story with a
 * Human Design and Gene Keys chart showing. The sample wedding's pages (the partners'
 * day, the household's "Where your things go" with its choices) are in the route list.
 */

import { createRequire } from "module";
import { readFileSync } from "fs";
import { checkPainting } from "./painting-check.mjs";

// A new connection for each call this scan makes to the API itself: Node closes a connection left idle 5 s, and a call sent
// on it just then is reset (ECONNRESET). The same as e2e-kit's FRESH; this scan does not load the kit.
const FRESH = { Connection: "close" };

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const AXE = readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");

const BASE = (process.argv[2] || "http://localhost:3000").replace(/\/$/, "");
// The hectare and wedding flows make real designs, and a settlement listed in the
// public library. They run only against a local server (as in CI), never against
// the live site, unless A11Y_WRITE=1 says so on purpose.
const WRITES = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(BASE) || process.env.A11Y_WRITE === "1";
// A11Y_PAINTING_ONLY=1 runs only the painting check (scripts/painting-check.mjs) over the routes
const PAINTING_ONLY = process.env.A11Y_PAINTING_ONLY === "1";
const ROUTES = [
  "/", "/games", "/roles", "/work-with-me", "/couples", "/speaking", "/reel", "/journey", "/blog",
  "/blog/governance-without-hierarchy", "/book", "/book/neighborgood", "/book/long-table", "/resources", "/contact", "/sources", "/anastasia", "/no-such-page",
  "/speaking/one-sheet", "/gift", "/gift1", "/inbox", "/letters",
  // the wedding rite: its public door, creating a wedding, and the sample wedding in each role
  "/games/wedding", "/w/new", "/w",
  // Space of Love: its home, and the two other ways in (a couple already together, a land design)
  "/space", "/w/new?way=land", "/w/new?way=together",
  // the starters (one with a climate chosen), the form when it is told of a design that is not there, and the shared library in each of its four tabs
  "/w/new?way=land&start=pot", "/w/new?way=land&start=yard", "/w/new?way=land&start=hectare", "/w/new?way=land&from=aaaaaaaaaaaa",
  "/space/library", "/space/library?tab=plants", "/space/library?tab=guilds", "/space/library?tab=wild", "/space/library?tab=settlements", "/space/settlement/new", "/space/s", "/space/d/aaaaaaaaaaaa",
  "/games/wedding/sample/story", "/games/wedding/sample/conditions", "/games/wedding/sample/place", "/games/wedding/sample/design",
  "/games/wedding/sample/elders", "/games/wedding/sample/visiting", "/games/wedding/sample/circle", "/games/wedding/sample/festivities", "/games/wedding/sample/words",
  "/games/wedding/sample/eve", "/games/wedding/sample/day", "/games/wedding/sample/print", "/games/wedding/sample/living",
  "/games/wedding/sample/settings", "/games/wedding/sample/invitation?as=household", "/games/wedding/sample/circle?as=household",
  // the partners' calm day page, and a household's own page: "Where your things go", with its choices
  "/games/wedding/sample/day?as=household", "/games/wedding/sample/elders?as=elder",
];

const browser = await chromium.launch();
const failures = [];
const watch = (page, label) => page.on("console", (m) => { if (/Refused to execute/i.test(m.text())) failures.push(`${label}: the console says ${m.text().slice(0, 160)}`); });
const pages = { routes: 0, flows: 0 };

/** Run axe on the page as it is now and note what is serious or critical. */
async function scan(page, label) {
  await page.addScriptTag({ content: AXE });
  const res = await page.evaluate(async () =>
    // @ts-ignore axe is injected above
    window.axe.run(document, { resultTypes: ["violations"], runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] } }),
  );
  for (const v of res.violations) {
    if (v.impact !== "serious" && v.impact !== "critical") continue;
    failures.push(`${label}: ${v.id} (${v.impact}) x${v.nodes.length}: ${v.nodes[0]?.target?.join(" ")}`);
  }
}

/** One step of a flow: a failure is noted with its name, and the flow goes on where it can. */
async function step(label, fn) {
  try {
    await fn();
    pages.flows++;
    return true;
  } catch (e) {
    failures.push(`${label}: could not be reached (${String(e.message).split("\n")[0].slice(0, 200)})`);
    return false;
  }
}

/** A newly begun design's Begin button rests for its first seconds, and a form sent sooner is taken for a bot's. */
const begin = async (page, name, click = true) => {
  await page.waitForFunction((src) => [...document.querySelectorAll("button")].some((b) => new RegExp(src).test((b.textContent ?? "").trim()) && !b.disabled), name, { timeout: 30000 });
  if (click) await page.getByRole("button", { name: new RegExp(name) }).click();
};
const sidOf = (page) => page.url().match(/\/w\/([^/#?]+)/)?.[1];

/**
 * A full hectare: the design stage keeps its panels behind tabs (a phone: Plant, View, Land, Grow; a wide screen: Details, Land, Grow),
 * and a hidden panel is not scanned, so the page is scanned once per tab. Then the planting day, a household, and the family grove.
 */
async function hectare(width) {
  const phone = width < 1024;
  const at = (s) => `${width}px ${s}`;
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: "reduce", bypassCSP: true });
  const page = await ctx.newPage();
  watch(page, `${width}px`);
  let sid = null;
  const ok = await step(at("/design (a new hectare)"), async () => {
    await page.goto(`${BASE}/w/new?way=land`, { waitUntil: "load", timeout: 60000 });
    await page.getByRole("radio", { name: /A full hectare/ }).click();
    await page.getByLabel(/call this land/i).fill("Accessibility Field");
    await begin(page, "^Begin your design");
    await page.waitForURL(/\/w\/[^/]+\/(place|design)/, { timeout: 30000 });
    sid = sidOf(page);
    await page.goto(`${BASE}/w/${sid}/design`, { waitUntil: "load", timeout: 60000 });
    await page.getByRole("tablist", { name: phone ? "The design" : "Beside the map" }).waitFor({ timeout: 30000 });
  });
  if (!ok) return ctx.close();

  await step(at("/design with the private link card"), async () => {
    const card = page.locator("[data-first-link]");
    await card.waitFor({ timeout: 15000 });
    await page.waitForTimeout(800);
    await scan(page, at("/design, the first-link card (This is your private link)"));
    await card.getByRole("button", { name: "Done, it is kept", exact: true }).click();
    await card.waitFor({ state: "detached", timeout: 5000 });
  });

  const tabs = page.getByRole("tablist", { name: phone ? "The design" : "Beside the map" });
  for (const name of phone ? ["Plant", "View", "Land", "Grow"] : ["Details", "Land", "Grow"]) {
    await step(at(`/design, the ${name} tab`), async () => {
      await tabs.getByRole("tab", { name, exact: true }).click();
      await page.waitForTimeout(800);
      await scan(page, at(`/design, the ${name} tab`));
    });
  }

  // the Today card on the Grow tab: a nudge, resting, and the rest day (today's weekday chosen in Settings)
  await step(at("/design, the Today card (a nudge, resting, the rest day)"), async () => {
    const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
    const growTab = async () => {
      await tabs.getByRole("tab", { name: "Grow", exact: true }).click();
      return page.locator("[data-today]:visible").first();
    };
    let card = await growTab();
    await card.locator("[data-today-nudge]").waitFor({ timeout: 10000 });
    await page.waitForTimeout(600);
    await scan(page, at("/design, the Today card with a nudge"));
    await card.getByRole("button", { name: "Not today", exact: true }).click();
    await card.locator("[data-today-resting]").waitFor({ timeout: 5000 });
    await page.waitForTimeout(400);
    await scan(page, at("/design, the Today card resting"));
    await card.getByRole("button", { name: "Show it anyway", exact: true }).click();
    await card.locator("[data-today-nudge]").waitFor({ timeout: 5000 });
    const clock = (await (await ctx.request.get(`${BASE}/api/w/me`, { headers: { ...FRESH, "X-Wedding": sid } })).json()).clock;
    const now = new Date();
    const day = clock && Number.isFinite(clock.offsetMin) ? new Date(now.getTime() + clock.offsetMin * 60000).getUTCDay() : now.getDay();
    await page.goto(`${BASE}/w/${sid}/settings`, { waitUntil: "load", timeout: 60000 });
    await page.getByLabel("Rest day", { exact: true }).selectOption({ label: WEEKDAYS[day] });
    await page.getByText(`Kept: your rest day is ${WEEKDAYS[day]}.`).waitFor({ timeout: 8000 });
    await page.goto(`${BASE}/w/${sid}/design`, { waitUntil: "load", timeout: 60000 });
    await tabs.waitFor({ timeout: 30000 });
    card = await growTab();
    await card.locator("[data-today-nudge=rest]").waitFor({ timeout: 10000 });
    await page.waitForTimeout(600);
    await scan(page, at("/design, the Today card on the rest day"));
  });

  await step(at("/design, calling a planting day (What your people will see)"), async () => {
    for (const name of phone ? ["Grow", "Land", "View", "Plant"] : ["Grow", "Land", "Details"]) {
      await tabs.getByRole("tab", { name, exact: true }).click();
      if (await page.locator("[data-planting-call]:visible").count()) break;
    }
    const card = page.locator("[data-planting-call]:visible").first();
    await card.getByRole("button", { name: "Call a planting day", exact: true }).click();
    const see = page.locator("[data-see-first]");
    await see.waitFor({ timeout: 8000 });
    await page.waitForTimeout(600);
    await scan(page, at("/design, What your people will see"));
    await see.getByRole("button", { name: "Call a planting day", exact: true }).click();
    await page.locator("[data-planting-call=called]").first().waitFor({ timeout: 10000 });
  });

  let key = null;
  await step(at("/visiting (a household, with its private link)"), async () => {
    await page.goto(`${BASE}/w/${sid}/visiting`, { waitUntil: "load", timeout: 60000 });
    const add = page.getByRole("button", { name: /^Add (the first|a) household$/ }).first();
    const field = page.getByLabel("Household", { exact: true });
    await field.or(add).first().waitFor({ timeout: 15000 });
    if (!(await field.count())) await add.click();
    await field.waitFor();
    await field.fill("The Okoro family");
    await page.getByLabel(/^What (we|I) admire in what you grow, make or tend$/).fill("We admire the pear tree you grafted.");
    await page.getByRole("button", { name: "Save this household" }).click();
    await page.waitForFunction(() => /https?:\/\/[^\s]+\/w#[A-Za-z0-9_-]+/.test(document.querySelector("#main-content")?.innerText ?? ""), null, { timeout: 15000 });
    key = (await page.locator("#main-content").innerText()).match(/\/w#([A-Za-z0-9_-]+)/)[1];
  });
  if (key) {
    await step(at("a household's /day, Where your things go (nothing chosen yet)"), async () => {
      const hctx = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: "reduce", bypassCSP: true });
      const hp = await hctx.newPage();
  watch(hp, `${width}px`);
      await hp.goto(`${BASE}/w?to=day#${key}`, { waitUntil: "load", timeout: 60000 });
      await hp.getByRole("heading", { name: "Where your things go", level: 1 }).waitFor({ timeout: 20000 });
      await hp.waitForTimeout(1200);
      await scan(hp, at("a household's /day, Where your things go (nothing chosen yet)"));
      // the household then chooses one plant (the partners open it as a gift; the claim is sent as the page sends it)
      const hsid = sidOf(hp);
      const view = await (await ctx.request.get(`${BASE}/api/w/me`, { headers: { ...FRESH, "X-Wedding": sid } })).json();
      const plant = view.plan.items.find((i) => i.plantId && i.at) ?? view.plan.items.find((i) => i.at);
      if (!plant) throw new Error("the hectare has no plant to choose");
      const opened = await ctx.request.post(`${BASE}/api/w/do`, { headers: { ...FRESH, "X-Wedding": sid }, data: { step: "item.update", id: plant.id, patch: { gift: { open: true } } } });
      if (!opened.ok()) throw new Error(`the gift could not be opened (status ${opened.status()})`);
      const took = await hctx.request.post(`${BASE}/api/w/do`, { headers: { ...FRESH, "X-Wedding": hsid }, data: { step: "claim.add", itemId: plant.id, qty: 1, name: "The Okoro family" } });
      if (!took.ok()) throw new Error(`the household's choice answered ${took.status()}`);
      await hp.reload({ waitUntil: "load" });
      await hp.locator("[data-where-row]").first().waitFor({ timeout: 20000 });
      await hp.waitForTimeout(1000);
      await scan(hp, at("a household's /day, Where your things go (one spot chosen)"));
      // a landscape phone, 568 by 320: the map must not be pinned there, and at least 45 percent of the height is left for the list
      await hp.setViewportSize({ width: 568, height: 320 });
      await hp.waitForTimeout(800);
      const pin = await hp.evaluate(() => {
        const m = document.querySelector(".wr-where-map");
        if (!m) return null;
        const r = m.getBoundingClientRect();
        return { pinned: m.hasAttribute("data-where-pinned"), sticky: getComputedStyle(m).position === "sticky", bottom: r.bottom, h: window.innerHeight };
      });
      if (!pin) throw new Error("Where your things go has no map block at 568 by 320");
      if (pin.pinned || pin.sticky) throw new Error(`the map is pinned at 568 by 320 (it reaches ${Math.round(pin.bottom)} px of ${pin.h})`);
      await hp.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await hp.waitForTimeout(300);
      await scan(hp, "568px by 320px a household's Where your things go (the map is not pinned)");
      await hctx.close();
    });
  }

  await step(at("/day (a planting day), with Share locations open"), async () => {
    await page.goto(`${BASE}/w/${sid}/day`, { waitUntil: "load", timeout: 60000 });
    await page.getByRole("heading", { name: "What the day holds", exact: true }).waitFor({ timeout: 15000 });
    await page.waitForTimeout(1000);
    await scan(page, at("/day, the partners' page of a planting day"));
    await page.getByRole("button", { name: "Share locations", exact: true }).click();
    await page.locator("[data-share-locations]").waitFor();
    await page.waitForTimeout(800);
    await scan(page, at("/day, Share locations open"));
    await page.getByRole("dialog").getByRole("button", { name: /^Close/ }).first().click();
  });

  await step(at("/living and the family grove's page"), async () => {
    await page.goto(`${BASE}/w/${sid}/living`, { waitUntil: "load", timeout: 60000 });
    await page.locator("[data-grove-link]").waitFor({ timeout: 20000 });
    await page.waitForTimeout(1000);
    await scan(page, at("/living, the family grove card"));
    const view = await (await ctx.request.get(`${BASE}/api/w/me`, { headers: { ...FRESH, "X-Wedding": sid } })).json();
    const grove = view.plan.items.find((i) => i.role === "zone" && i.grove);
    if (!grove) throw new Error("the hectare starter has no family grove");
    await page.getByRole("link", { name: "Open the family grove", exact: true }).click();
    await page.waitForURL(new RegExp(`/living/${grove.id}`), { timeout: 10000 });
    await page.getByRole("heading", { name: /family grove/i, level: 1 }).waitFor({ timeout: 15000 });
    await page.waitForTimeout(1000);
    await scan(page, at("the family grove's own page"));
  });

  // a settlement begun from this design: the begin form and its two links, the keeper's page with its map, the invitation (seen by a browser that knows no design) and the library's Settlements tab
  await step(at("a settlement (begin, the keeper's page with its map, the invitation, the library's Settlements tab)"), async () => {
    await page.goto(`${BASE}/space/settlement/new?from=${sid}`, { waitUntil: "load", timeout: 60000 });
    await page.getByRole("radio", { name: /Accessibility Field/ }).waitFor({ timeout: 20000 });
    await page.getByLabel(/^The settlement's name/).fill(`Access Commons ${width}`);
    await begin(page, "^Begin the settlement", false);
    await scan(page, at("/space/settlement/new (the begin form)"));
    await page.getByRole("button", { name: "Begin the settlement", exact: true }).click();
    await page.getByRole("heading", { level: 1, name: "Your settlement is begun" }).waitFor({ timeout: 20000 });
    const invite = await page.getByLabel("The invitation link", { exact: true }).inputValue();
    await scan(page, at("/space/settlement/new (the two links)"));
    await page.getByRole("link", { name: "Open the settlement", exact: true }).click();
    await page.getByRole("heading", { level: 1, name: `Access Commons ${width}` }).waitFor({ timeout: 20000 });
    // the panel is open already for someone with a design on this device
    const panel = page.locator("details", { has: page.locator("summary", { hasText: "Join with one of my designs" }) });
    await panel.getByRole("radio", { name: /Accessibility Field/ }).waitFor({ timeout: 20000 });
    await panel.getByLabel(/^The name you go by here/).fill("The Fields");
    await panel.getByRole("button", { name: "Join with this design", exact: true }).click();
    await page.getByText("Your design has joined. Your domain is on the map below.").waitFor({ timeout: 20000 });
    await page.getByRole("button", { name: /^The Fields \(yours\): open its land$/ }).waitFor({ timeout: 20000 });
    await page.waitForTimeout(1200);
    await scan(page, at("/space/s (the keeper's page with its map)"));
    // the invitation, in a browser that holds no design
    const octx = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: "reduce", bypassCSP: true });
    const op = await octx.newPage();
    watch(op, `${width}px`);
    await op.goto(invite, { waitUntil: "load", timeout: 60000 });
    await op.getByRole("heading", { level: 1, name: `Access Commons ${width}` }).waitFor({ timeout: 20000 });
    await op.getByText("You are invited").waitFor();
    await op.waitForTimeout(1000);
    await scan(op, at("/space/s (the invitation)"));
    await octx.close();
    // list it, and look at the library's Settlements tab
    await page.getByRole("checkbox", { name: /^List it in the shared library/ }).click();
    await page.getByText("Listed in the shared library.", { exact: true }).waitFor({ timeout: 10000 });
    await page.goto(`${BASE}/space/library?tab=settlements`, { waitUntil: "load", timeout: 60000 });
    await page.getByRole("link", { name: new RegExp(`Access Commons ${width}`) }).waitFor({ timeout: 20000 });
    await page.waitForTimeout(1200);
    await scan(page, at("/space/library?tab=settlements (a listed settlement)"));
  });
  await ctx.close();
}

/** A wedding: the partners' day page and Share locations, and the love story with a Human Design and Gene Keys chart showing. */
async function wedding(width) {
  const at = (s) => `${width}px ${s}`;
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: "reduce", bypassCSP: true });
  const page = await ctx.newPage();
  watch(page, `${width}px`);
  let sid = null;
  const ok = await step(at("a new wedding"), async () => {
    await page.goto(`${BASE}/w/new?way=wedding`, { waitUntil: "load", timeout: 60000 });
    await begin(page, "^Begin, and invite", false);
    await page.getByRole("group", { name: "You are" }).getByRole("button", { name: "God", exact: true }).click();
    await page.getByRole("group", { name: "Your beloved is" }).getByRole("button", { name: "Goddess", exact: true }).click();
    await page.getByLabel("Your name, if you like").fill("Asha");
    await page.getByLabel("Their name, if you like").fill("Ben");
    await page.getByRole("button", { name: /^Begin, and invite/ }).click();
    await page.getByRole("heading", { name: "You have begun." }).waitFor({ timeout: 30000 });
    await page.getByRole("link", { name: /On to finding the place/ }).click();
    await page.waitForURL(/\/w\/[^/]+\/place/, { timeout: 30000 });
    sid = sidOf(page);
  });
  if (!ok) return ctx.close();

  await step(at("/day (a wedding), with Share locations open"), async () => {
    await page.goto(`${BASE}/w/${sid}/day`, { waitUntil: "load", timeout: 60000 });
    await page.getByRole("heading", { name: "What the day holds", exact: true }).waitFor({ timeout: 15000 });
    await page.waitForTimeout(1000);
    await scan(page, at("/day, the partners' page"));
    await page.getByRole("button", { name: "Share locations", exact: true }).click();
    await page.locator("[data-share-locations]").waitFor();
    await page.waitForTimeout(800);
    await scan(page, at("/day, Share locations open"));
    await page.getByRole("dialog").getByRole("button", { name: /^Close/ }).first().click();
  });

  await step(at("/story, the love story with a chart"), async () => {
    await page.goto(`${BASE}/w/${sid}/story`, { waitUntil: "load", timeout: 60000 });
    await page.locator("[data-love-story]").waitFor({ timeout: 20000 });
    const form = page.locator("[data-love-charts] [data-birth-form]");
    await form.waitFor({ timeout: 20000 });
    await form.getByLabel("Birth date", { exact: true }).fill("1984-03-12");
    await form.getByLabel("Birth time", { exact: true }).fill("07:30");
    await form.getByRole("button", { name: "Pick the time zone myself", exact: true }).click();
    await form.getByLabel("Time zone", { exact: true }).selectOption("Europe/Lisbon");
    await form.getByRole("button", { name: "Save your birth details", exact: true }).click();
    const chart = page.locator("[data-love-charts] [data-chart]").first();
    const choose = page.locator("[data-birth-choose]");
    await chart.or(choose).first().waitFor({ timeout: 30000 });
    if (await choose.count()) await choose.getByRole("button").first().click();
    await chart.waitFor({ timeout: 30000 });
    await page.waitForTimeout(1200);
    await scan(page, at("/story, the love story with a chart showing"));
  });
  await ctx.close();
}

async function atWidth(width) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: "reduce", bypassCSP: true });
  const page = await ctx.newPage();
  watch(page, `${width}px`);
  for (const route of ROUTES) {
    await page.goto(BASE + route, { waitUntil: "load", timeout: 60000 });
    await page.waitForTimeout(2000); // let entrance animations finish
    if (!PAINTING_ONLY) await scan(page, `${width}px ${route}`);
    await checkPainting(page, route, `${width}px ${route}`, failures);
    pages.routes++;
  }
  if (PAINTING_ONLY) { await ctx.close(); return; }
  // the sample's day page with its Share locations sheet open, the household's page with its choices in the route list above
  await step(`${width}px /games/wedding/sample/day, Share locations open`, async () => {
    await page.goto(`${BASE}/games/wedding/sample/day`, { waitUntil: "load", timeout: 60000 });
    await page.getByRole("button", { name: "Share locations", exact: true }).click();
    await page.locator("[data-share-locations]").waitFor({ timeout: 10000 });
    await page.waitForTimeout(1200);
    await scan(page, `${width}px /games/wedding/sample/day, Share locations open`);
  });
  await ctx.close();
  if (!WRITES) return;
  await hectare(width);
  await wedding(width);
}

await Promise.all([atWidth(1280), atWidth(390)]);
await browser.close();
if (failures.length) {
  console.error(`Accessibility and painting: ${failures.length} problems\n` + failures.join("\n"));
  process.exit(1);
}
if (PAINTING_ONLY) {
  console.log(`Painting: ${ROUTES.length} routes at 2 widths, each painting present, loaded and uncovered (or named as having its own ground).`);
  process.exit(0);
}
if (!WRITES) {
  console.log(`Accessibility: ${ROUTES.length} pages at 2 widths and the sample's Share locations sheet, no serious or critical issues. (The hectare and wedding flows make real designs, so they ran only against a local server; this address was not local.)`);
  process.exit(0);
}
console.log(`Accessibility: ${ROUTES.length} pages at 2 widths, the sample's Share locations sheet, and at each width a hectare (the private link card, each tab of the design stage, what your people will see, a household's Where your things go with nothing chosen, the Today card with a nudge, resting and on the rest day, the partners' day page and Share locations, Living on it and the family grove's page, a settlement's begin form and its two links, its keeper page with the map, the invitation, the library's Settlements tab, and a household's Where your things go with a choice made and at 568 by 320 with the map not pinned) and a wedding (the partners' day page and Share locations, the love story with a chart): ${pages.flows} flow screens, no serious or critical issues.`);
