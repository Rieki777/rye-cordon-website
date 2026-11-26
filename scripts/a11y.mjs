/*
 * Accessibility check: loads every page of a running build in Chromium,
 * runs axe-core with reduced motion on, and fails on serious or critical issues.
 *   node scripts/a11y.mjs http://localhost:3000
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

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const AXE = readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");

const BASE = (process.argv[2] || "http://localhost:3000").replace(/\/$/, "");
const ROUTES = [
  "/", "/games", "/roles", "/work-with-me", "/speaking", "/reel", "/journey", "/blog",
  "/blog/governance-without-hierarchy", "/book", "/book/neighborgood", "/resources", "/contact", "/sources", "/no-such-page",
  // the wedding rite: its public door, creating a wedding, and the sample wedding in each role
  "/games/wedding", "/w/new", "/w",
  // Space of Love: its home, and the two other ways in (a couple already together, a land design)
  "/space", "/w/new?way=land", "/w/new?way=together",
  // the starters (one with a climate chosen), the form when it is told of a design that is not there, and the shared library in each of its four tabs
  "/w/new?way=land&start=pot", "/w/new?way=land&start=yard", "/w/new?way=land&start=hectare", "/w/new?way=land&from=aaaaaaaaaaaa",
  "/space/library", "/space/library?tab=plants", "/space/library?tab=guilds", "/space/library?tab=wild", "/space/d/aaaaaaaaaaaa",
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
    await begin(page, "^Begin my design");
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
    await card.getByRole("button", { name: "I have kept it", exact: true }).click();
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
    const view = await (await ctx.request.get(`${BASE}/api/w/me`, { headers: { "X-Wedding": sid } })).json();
    const grove = view.plan.items.find((i) => i.role === "zone" && i.grove);
    if (!grove) throw new Error("the hectare starter has no family grove");
    await page.getByRole("link", { name: "Open the family grove", exact: true }).click();
    await page.waitForURL(new RegExp(`/living/${grove.id}`), { timeout: 10000 });
    await page.getByRole("heading", { name: /family grove/i, level: 1 }).waitFor({ timeout: 15000 });
    await page.waitForTimeout(1000);
    await scan(page, at("the family grove's own page"));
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
    await form.getByRole("button", { name: "Keep my birth details", exact: true }).click();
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
    await scan(page, `${width}px ${route}`);
    pages.routes++;
  }
  // the sample's day page with its Share locations sheet open, the household's page with its choices in the route list above
  await step(`${width}px /games/wedding/sample/day, Share locations open`, async () => {
    await page.goto(`${BASE}/games/wedding/sample/day`, { waitUntil: "load", timeout: 60000 });
    await page.getByRole("button", { name: "Share locations", exact: true }).click();
    await page.locator("[data-share-locations]").waitFor({ timeout: 10000 });
    await page.waitForTimeout(1200);
    await scan(page, `${width}px /games/wedding/sample/day, Share locations open`);
  });
  await ctx.close();
  await hectare(width);
  await wedding(width);
}

await Promise.all([atWidth(1280), atWidth(390)]);
await browser.close();
if (failures.length) {
  console.error(`Accessibility: ${failures.length} serious or critical issue groups\n` + failures.join("\n"));
  process.exit(1);
}
console.log(`Accessibility: ${ROUTES.length} pages at 2 widths, the sample's Share locations sheet, and at each width a hectare (the private link card, each tab of the design stage, what your people will see, a household's Where your things go with nothing chosen, the partners' day page and Share locations, Living on it and the family grove's page) and a wedding (the partners' day page and Share locations, the love story with a chart): ${pages.flows} flow screens, no serious or critical issues.`);
