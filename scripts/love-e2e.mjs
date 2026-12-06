/*
 * The love story's charts, end to end (lane 6a, December 2026).
 *
 * Two partners, each in their own browser (one on a desktop, one on an
 * emulated iPhone 13), each enter an invented birth on their own screen. Then
 * every part of the charts is pressed: the tabs, the bodygraph (a center by
 * tap and by keyboard, then its gates and channels from the buttons beside
 * it, measured on the phone: every target 24px or more, none overlapping),
 * the 26 places in the sky, the cards that turn over, the two of
 * you together with its six lines and its findings, the practical topics and
 * the deck of things to try, and the credits with Sources behind a control.
 * Each screen gets axe and, on the phone, the sideways scroll check. Then the
 * written reading (lane 6b): what would be sent, each partner's own yes, the
 * reading written and read by both, the refusals, a public copy without it,
 * and its removal. Last, one person designing land alone sees their own
 * chart, worded for one, and asks for their own reading.
 *
 * Start the server with READING_FAKE=1 (and the memory store): the reading is
 * then a canned text built from the facts, and no outside service is called.
 *
 *   READING_FAKE=1 WEDDING_STORE=memory node dist/index.js
 *   node scripts/love-e2e.mjs http://localhost:3416
 *
 * Set LOVE_SHOTS to a folder to keep a screenshot of each screen there.
 * Uses the helpers in ./e2e-kit.mjs without changing them.
 */

import { mkdirSync } from "fs";
import path from "path";
import {
  BASE, DESK, PHONE, axeScan, check, createWedding, finish, goStage, keepLink, must, noSideways, person, press, ready, refuseLiveWrites, sidOf, until, viewOf, beginReady,
} from "./e2e-kit.mjs";

refuseLiveWrites();

const SHOTS = process.env.LOVE_SHOTS ? path.resolve(process.env.LOVE_SHOTS) : null;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
async function shot(page, name, loc) {
  if (!SHOTS) return;
  const file = path.join(SHOTS, `${page.__phone ? "phone" : "desktop"}-${name}.png`);
  if (loc) await loc.screenshot({ path: file });
  else await page.screenshot({ path: file, fullPage: false });
}

async function scan(page, label) {
  const width = page.viewportSize()?.width ?? 390;
  if (page.__phone) await noSideways(page);
  await axeScan(page, label, width);
}

/** No hedge and no health or money word anywhere on the charts (Rye, 2026-12-04). */
function cleanWords(said, where) {
  for (const bad of [/is said to/, /In Human Design, /, /not my claim/, /\b(health|healing|prosperity|money|income|wealth)\b/i, /\bgift/i])
    must(!bad.test(said), `${where}: the charts say ${said.match(new RegExp(`.{0,40}${bad.source}.{0,40}`, bad.flags))?.[0]}`);
}

/** What a screen reader hears inside a part of the page: every aria-label in it, and its own. */
async function heard(loc) {
  const own = (await loc.getAttribute("aria-label")) ?? "";
  return [own, ...(await loc.locator("[aria-label]").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label") ?? "")))].join(" | ");
}

/** Press centers until one lists gates to choose; return that center's name, or null. */
async function centerWithGates(page, panel) {
  for (const c of ["Sacral", "Throat", "G", "Spleen", "SolarPlexus", "Root", "Ajna", "Head", "Heart"]) {
    await press(page, panel.locator(`[data-center='${c}']`));
    if (await panel.locator("[data-explain] [data-chip='gate']").count()) return c;
  }
  return null;
}

/** Every tap target in a drawing and its panel, at least 24px each way, and no two overlapping. */
async function targetsFit(panel) {
  const boxes = await panel.locator(".lv-graph-wrap").evaluate((wrap) =>
    Array.from(wrap.querySelectorAll("[role='button'], button, a, summary")).map((el) => {
      const r = el.getBoundingClientRect();
      return { name: el.getAttribute("aria-label") || el.textContent?.trim().slice(0, 30), x: r.left, y: r.top, w: r.width, h: r.height };
    }),
  );
  must(boxes.length >= 10, `only ${boxes.length} targets were measured`);
  for (const b of boxes) must(b.w >= 24 && b.h >= 24, `"${b.name}" is ${b.w.toFixed(1)} by ${b.h.toFixed(1)}px`);
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j];
      const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      must(!(w > 0.5 && h > 0.5), `"${a.name}" and "${b.name}" overlap by ${w.toFixed(1)} by ${h.toFixed(1)}px`);
    }
  return boxes.length;
}

/** Fill the birth form with an invented birth and keep it; take the first window if asked. */
async function enterBirth(page, { date, time, town, solo = false }) {
  if (solo) {
    // a person designing land alone keeps "Who I hope to meet" in Settings, closed until opened
    await goStage(page, "settings");
    const fold = page.getByRole("button", { name: /Who I hope to meet/ }).first();
    await fold.waitFor();
    if ((await fold.getAttribute("aria-expanded")) !== "true") await press(page, fold);
  } else await goStage(page, "story");
  const charts = page.locator("[data-love-charts]");
  await charts.waitFor();
  const form = charts.locator("[data-birth-form]");
  await form.waitFor({ timeout: 20000 });
  await form.getByLabel("Birth date", { exact: true }).fill(date);
  await form.getByLabel("Birth time", { exact: true }).fill(time);
  const field = form.getByLabel("Birth town or city", { exact: true });
  await until(async () => (await field.getAttribute("placeholder")) === "Start typing, like Boulder", 15000, "the town list to load");
  await field.fill(town);
  const first = form.getByRole("list", { name: "Matching towns" }).getByRole("button").first();
  await first.waitFor({ timeout: 8000 });
  await press(page, first);
  await press(page, form.getByRole("button", { name: "Save your birth details", exact: true }));
  const chart = charts.locator("[data-chart]").first();
  const choose = charts.locator("[data-birth-choose]");
  await chart.or(choose).first().waitFor({ timeout: 20000 });
  if (await choose.count()) await press(page, choose.getByRole("button").first());
  await chart.waitFor({ timeout: 20000 });
  return charts;
}

const tab = (charts, name) => charts.getByRole("tablist", { name: "The charts" }).getByRole("tab", { name, exact: true });

/** Every check of one person's own chart, on whatever device the page is. */
async function walkMine(page, charts, tag) {
  const panel = charts.locator("[data-panel='you']");
  await check(`${tag}: my chart shows both names for the profile lines, my type, strategy and authority, and a bodygraph of nine centers`, page, async () => {
    await press(page, tab(charts, "You"));
    const said = await panel.innerText();
    must(/Profile \d\/\d/i.test(said), "no profile");
    must(/(Investigator|Hermit|Martyr|Opportunist|Heretic|Role Model) over (Investigator|Hermit|Martyr|Opportunist|Heretic|Role Model)/.test(said), "the profile does not give the Human Design names");
    must(/In the Gene Keys: \w+ over \w+/.test(said), "the profile does not give the Gene Keys names");
    must(/You are an? (Generator|Manifesting Generator|Projector|Manifestor|Reflector)/.test(said), "no type, said to me");
    must(/Strategy/i.test(said) && /Authority/i.test(said), "no strategy or authority");
    must((await panel.locator("[data-center]").count()) === 9, "the bodygraph does not have nine centers");
    const held = await panel.locator("[data-gate]").count();
    must(held >= 8 && held <= 26, `the bodygraph marks ${held} gates`);
    cleanWords(said, tag);
    cleanWords(await heard(panel), `${tag} (what a screen reader hears)`);
    await shot(page, "my-chart", panel);
    await scan(page, `${tag} my chart`);
  });
  await check(`${tag}: tapping a center says what it is and lists its gates and channels; each of those says what it is, for me`, page, async () => {
    const explain = panel.locator("[data-explain]");
    await press(page, panel.locator("[data-center='G']"));
    await until(async () => /^G, (defined|open)/m.test(await explain.innerText()), 4000, "the G center's words");
    must(/(Defined|Open) in you/.test(await explain.innerText()), "the center's words are not said to me");
    const home = await centerWithGates(page, panel);
    must(home, "no center lists a gate to choose");
    const chip = explain.locator("[data-chip='gate']").first();
    const g = await chip.getAttribute("data-chip-of");
    await press(page, chip);
    await until(async () => new RegExp(`^Gate ${g}: `, "m").test(await explain.innerText()), 4000, "a gate's words");
    must(/In your (Head|Ajna|Throat|G|Heart|Spleen|Solar Plexus|Sacral|Root), on the side/.test(await explain.innerText()), "the gate does not say where it sits in me");
    must(/It (is one end of|sits in \d channels:) the channel of/.test(await explain.innerText()), "the gate does not name its channels");
    must((await chip.getAttribute("aria-pressed")) === "true", "the chosen gate's button is not marked as chosen");
    must((await explain.locator("[data-chip='center']").count()) === 1, "no way back to the center from its gate");
    const ch = explain.locator("[data-chip='channel']").first();
    if (await ch.count()) {
      await press(page, ch);
      await until(async () => /^Channel \d+ to \d+: /m.test(await explain.innerText()), 4000, "a channel's words");
    }
    await shot(page, "tapped", panel.locator(".lv-graph-wrap"));
  });
  await check(`${tag}: the bodygraph works by keyboard: Tab reaches a center and Enter explains it`, page, async () => {
    if (page.__phone) return; // a phone has no Tab key; the desktop partner covers it
    const explain = panel.locator("[data-explain]");
    await panel.locator("[data-center='Sacral']").focus();
    await page.keyboard.press("Enter");
    await until(async () => /^Sacral, /m.test(await explain.innerText()), 4000, "the Sacral's words after Enter");
    await page.keyboard.press("Tab");
    const focused = await page.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? "");
    must(/^Root center, (defined|open) in you$/.test(focused), `Tab moved to "${focused}", not the next center`);
    // past the last center, Tab reaches the buttons for the chosen center's gates and channels
    const first = explain.locator("button").first();
    if (await first.count()) {
      const which = `[data-chip='${await first.getAttribute("data-chip")}'][data-chip-of='${await first.getAttribute("data-chip-of")}']`;
      await page.keyboard.press("Tab");
      must(await first.evaluate((el) => el === document.activeElement), "Tab from the last center does not reach the center's buttons");
      await page.keyboard.press("Enter");
      // choosing a gate puts a button back to the center first, so find the chosen one by what it is
      await until(async () => (await explain.locator(which).getAttribute("aria-pressed")) === "true", 3000, "Enter on a gate's button to choose it");
    }
  });
  await check(`${tag}: all 26 places in the sky are listed, and one finds its gate on the drawing`, page, async () => {
    const d = panel.locator("details", { has: page.getByText("All 26 places in the sky") });
    await press(page, d.locator("summary"));
    const acts = d.locator("button.lv-act");
    must((await acts.count()) === 26, `there are ${await acts.count()} places, not 26`);
    await press(page, acts.nth(0));
    must(/^Gate \d+/.test(await panel.locator("[data-explain]").innerText()), "pressing a place does not explain its gate");
  });
  await check(`${tag}: a sphere card turns over, and every line carries both names; Attraction, Core and EQ name a pattern with its kind sentence`, page, async () => {
    const card = panel.locator(".lv-flip").filter({ has: page.locator("[data-sphere='lifesWork']") }).first();
    must((await card.getAttribute("aria-expanded")) === "false", "the card starts turned over");
    await press(page, card);
    await until(async () => (await card.getAttribute("aria-expanded")) === "true", 3000, "the card to turn");
    must(/Gate \d+: /.test(await card.innerText()), "the back of the card does not name its gate");
    const venus = panel.locator("details", { has: page.getByText("Love: the Venus Sequence") });
    await press(page, venus.locator("summary"));
    const said = await venus.innerText();
    for (const s of ["Attraction", "EQ", "Core"]) must(said.includes(s), `the Venus sequence has no ${s}`);
    must((said.match(/Gene Keys names this pattern "/g) ?? []).length === 3, "Attraction, EQ and Core do not each name their pattern");
    must((said.match(/What helps: /g) ?? []).length === 3, "a pattern comes without its kind sentence");
    must((said.match(/Line \d · (Investigator|Hermit|Martyr|Opportunist|Heretic|Role Model)/g) ?? []).length === 5, "a Venus sphere lacks its Human Design line name");
    const pearl = panel.locator("details", { has: page.getByText("What is brought and served") });
    await press(page, pearl.locator("summary"));
    must(/Culture/.test(await pearl.innerText()) && /Pearl/.test(await pearl.innerText()), "the Pearl sequence is not shown");
    cleanWords(said + (await pearl.innerText()), `${tag} spheres`);
    await scan(page, `${tag} spheres open`);
  });
}

async function walkTogether(page, charts, tag, them) {
  const panel = charts.locator("[data-panel='together']");
  await check(`${tag}: the two of you: six lines, each held or open, with both names`, page, async () => {
    await press(page, tab(charts, "Together"));
    await panel.locator("[data-love-pair]").waitFor({ timeout: 15000 });
    must((await panel.locator("[data-line]").count()) === 6, "not six lines");
    const states = await panel.locator("[data-line]").evaluateAll((ls) => ls.map((l) => l.getAttribute("data-state")));
    must(states.every((s) => ["both", "you", "them", "open"].includes(s)), `line states ${states}`);
    const said = await panel.innerText();
    must(/Between you, \d of the 6 lines are held/.test(said), "no count of held lines");
    must((said.match(/Line \d · (Investigator|Hermit|Martyr|Opportunist|Heretic|Role Model)/g) ?? []).length >= 6, "a line lacks its Human Design name");
    must((said.match(/Gene Keys: (Creator|Dancer|Changer|Server|Fixer|Teacher)/g) ?? []).length >= 6, "a line lacks its Gene Keys name");
    const first = panel.locator("[data-line] .lv-flip").first();
    await press(page, first);
    await until(async () => (await first.getAttribute("aria-expanded")) === "true", 3000, "the line to turn over");
    must(/Line \d, \w[\w ]* and \w+: /.test(await first.innerText()), "the back of a line does not say what it brings");
    cleanWords(said, tag);
    await shot(page, "together-lines", panel.locator("section").first());
  });
  await check(`${tag}: the two bodygraphs laid together, and every finding in plain words, each one shown on the drawing`, page, async () => {
    must((await panel.locator("[data-center]").count()) === 9, "the together drawing does not have nine centers");
    const groups = await panel.locator("[data-findings]").count();
    must(groups === 4, `${groups} groups of findings`);
    const said = await panel.innerText();
    must(new RegExp(`${them}`).test(said), `the findings never name ${them}`);
    must(/Where you complete each other/.test(said) && /Still open in both of you/.test(said), "the groups are not named");
    const labels = await panel.locator("[data-center]").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
    for (const l of labels) must(new RegExp(`center, (defined in both of you|defined in you|defined in ${them}|defined only when you are together|open in both of you)$`).test(l ?? ""), `a center's label does not say whose: "${l}"`);
    await press(page, panel.locator("[data-center='Sacral']"));
    must(new RegExp(`^Sacral: (defined in both of you|defined in you|defined in ${them}|defined only when you are together|open in both of you)`, "m").test(await panel.locator("[data-explain]").innerText()), "the chosen center does not say whose it is");
    cleanWords(await heard(panel), `${tag} together (what a screen reader hears)`);
    const show = panel.getByRole("button", { name: "Show me on the drawing" }).first();
    if (await show.count()) {
      await press(page, show);
      await until(async () => (await panel.locator("[data-explain]").innerText()).trim().length > 40, 4000, "the finding to show on the drawing");
    }
    await shot(page, "together-chart", panel.locator("#love-pair-graph"));
    await scan(page, `${tag} together`);
  });
}

async function walkPractice(page, charts, tag, them) {
  const panel = charts.locator("[data-panel='practice']");
  await check(`${tag}: what to do: six topics, each with cards for me, for ${them} and for the two of us, tied to the app`, page, async () => {
    await press(page, tab(charts, "What to do"));
    const topics = panel.getByRole("tablist", { name: "What to do with it" }).getByRole("tab");
    must((await topics.count()) === 6, `${await topics.count()} topics`);
    for (const name of ["A clear yes", "Asking each other", "Deciding about the land", "What you carry", "When tired"]) {
      await press(page, panel.getByRole("tab", { name, exact: true }));
      const cards = panel.locator("[data-practice]");
      await cards.first().waitFor();
      const said = await panel.locator("[role='tabpanel']").innerText();
      must(said.length > 120, `${name}: only "${said}"`);
      cleanWords(said, `${tag} ${name}`);
      if (name === "Deciding about the land") must(/Condition 3, A shared design, asks:/.test(said), "the land topic is not tied to condition 3");
      if (name === "A clear yes") must(said.includes(them), `the clear yes does not speak of ${them}`);
    }
    await shot(page, "practice", panel);
  });
  await check(`${tag}: this week: a card of one thing to try, and Another idea turns the deck`, page, async () => {
    await press(page, panel.getByRole("tab", { name: "This week", exact: true }));
    const deck = panel.locator("[data-practice='try']");
    await deck.waitFor();
    const before = await deck.locator(".lv-deck-text").innerText();
    await press(page, deck.getByRole("button", { name: "Another idea" }));
    await until(async () => (await deck.locator(".lv-deck-text").innerText()) !== before, 3000, "the deck to turn");
    must(/Idea 2 of \d+/i.test(await deck.innerText()), "the deck does not count its ideas");
    await scan(page, `${tag} practice`);
  });
  await check(`${tag}: the topics move with the arrow keys, and Home and End go to the first and the last`, page, async () => {
    if (page.__phone) return;
    await panel.getByRole("tab", { name: "A clear yes", exact: true }).click();
    await page.keyboard.press("ArrowRight");
    must((await panel.getByRole("tab", { name: "Asking each other", exact: true }).getAttribute("aria-selected")) === "true", "ArrowRight did not choose the next topic");
    const topics = panel.getByRole("tablist", { name: "What to do with it" }).getByRole("tab");
    await page.keyboard.press("End");
    must((await topics.last().getAttribute("aria-selected")) === "true", "End did not choose the last topic");
    must(await topics.last().evaluate((el) => el === document.activeElement), "End did not move focus to the last topic");
    await page.keyboard.press("Home");
    must((await topics.first().getAttribute("aria-selected")) === "true", "Home did not choose the first topic");
    // the charts' own tabs, the same way
    const main = charts.getByRole("tablist", { name: "The charts" }).getByRole("tab");
    await main.first().click();
    await page.keyboard.press("End");
    must((await main.last().getAttribute("aria-selected")) === "true", "End did not choose the last of the charts' tabs");
    await page.keyboard.press("Home");
    must((await main.first().getAttribute("aria-selected")) === "true", "Home did not choose the first of the charts' tabs");
    // back where the walk was, for the checks after this one
    await press(page, tab(charts, "What to do"));
  });
  await check(`${tag}: the credits are two short lines with the genekeys.com link, and Sources open on request`, page, async () => {
    const credits = charts.locator("[data-love-credits]");
    const p = credits.locator(":scope > p");
    must((await p.count()) === 2, `${await p.count()} lines of credit`);
    const said = await p.allInnerTexts();
    must(/Richard Rudd/.test(said.join(" ")) && /Ra Uru Hu/.test(said.join(" ")), "the credits miss Richard Rudd or Ra Uru Hu");
    must(/^https:\/\/genekeys\.com\//.test((await credits.getByRole("link").first().getAttribute("href")) ?? ""), "no genekeys.com link");
    const sources = credits.locator("details");
    must((await sources.getAttribute("open")) === null, "Sources start open");
    await press(page, sources.locator("summary"));
    must(/astronomy-engine/.test(await sources.innerText()), "Sources do not open");
  });
}

/* ================================================== the written reading (lane 6b) */

const api = (ctx, page) => ({
  post: (url, data) => ctx.request.post(`${BASE}/api/w${url}`, { headers: { "X-Wedding": sidOf(page), "Content-Type": "application/json" }, data }),
  get: (url) => ctx.request.get(`${BASE}/api/w${url}`, { headers: { "X-Wedding": sidOf(page) } }),
});
const BIRTH_WORDS = ["1988-04-09", "1991-11-23", "10:15", "21:40", "Denver", "Lisbon", "Boulder", "America/", "Europe/"];

async function readingTab(page) {
  await goStage(page, "story");
  const charts = page.locator("[data-love-charts]");
  await charts.locator("[data-chart]").first().waitFor({ timeout: 20000 });
  await press(page, tab(charts, "A reading"));
  const panel = charts.locator("[data-panel='reading']");
  await panel.locator("[data-love-reading]").waitFor();
  return panel;
}

async function walkReading() {
  await check("a reading: before any yes, the tab says what would be sent and to whom, shows all of it, and holds no birth detail", pa, async () => {
    const panel = await readingTab(pa);
    await panel.locator("[data-reading-consent]").waitFor({ timeout: 15000 });
    const said = await panel.innerText();
    must(/What is sent, and to whom/i.test(said), "no heading for what is sent");
    must(/Anthropic, the company that makes Claude/.test(said), "it does not say to whom");
    must(/No birth date, time, town or time zone is written in it/.test(said), "it does not say what is never written in");
    must(/could work out roughly when each of you was born from it/.test(said), "it does not say what a chart can tell, before the yes");
    must(/Your own story is sent as you wrote it, so read it first/.test(said), "it does not say the story is sent as written");
    must(/What is kept: the reading/.test(said), "it does not say what is kept");
    must(/Nothing is sent until both of you have said yes, each with your own link/.test(said), "it does not say both must say yes");
    await press(pa, panel.locator("[data-reading-sent] summary"));
    const sent = await panel.locator("[data-reading-sent]").innerText();
    must(sent.includes("Write the reading for Asha and Ben."), "the message shown is not for Asha and Ben");
    must(/<their_story>/.test(sent), "the message shown has no story block");
    for (const w of BIRTH_WORDS) must(!sent.includes(w), `the message shown holds ${w}`);
    must((await panel.locator("[data-reading-write]").count()) === 0, "a write button before any yes");
    // and the server holds to it: nothing leaves without both yeses
    const r = await api(A.ctx, pa).post("/reading", { charts: {} });
    must(r.status() === 409 && (await r.json()).refused === "needs-yes", `before any yes the server answered ${r.status()}`);
    await press(pa, panel.getByRole("button", { name: "Yes, I agree to send this" }));
    await until(async () => /You have said yes/.test(await panel.innerText()), 8000, "Asha's yes");
    must(/Ben has not said yes yet\. Ben says it with their own link/.test(await panel.innerText()), "it does not say Ben has not said yes");
    const still = await api(A.ctx, pa).post("/reading", { charts: {} });
    must((await still.json()).refused === "needs-yes", "one yes was enough for the server");
    cleanWords(said, "reading consent");
    cleanWords(await heard(panel), "reading consent (what a screen reader hears)");
    await shot(pa, "reading-consent", panel);
    await scan(pa, "desktop reading consent");
  });

  let first = "";
  await check("phone: Ben says yes on his own phone, asks for the reading, and reads it as plain text", pb, async () => {
    const panel = await readingTab(pb);
    await until(async () => /Asha has said yes/.test(await panel.innerText()), 10000, "Asha's yes, seen by Ben");
    await press(pb, panel.getByRole("button", { name: "Yes, I agree to send this" }));
    const write = panel.getByRole("button", { name: "Write our reading" });
    await write.waitFor({ timeout: 10000 });
    await press(pb, write);
    const text = panel.locator("[data-reading-text]");
    await text.waitFor({ timeout: 30000 });
    first = await text.innerText();
    must(/Asha and Ben/.test(first), "the reading does not speak to Asha and Ben");
    must((await text.locator(":scope > *:not(p)").count()) === 0, "the reading is not plain paragraphs");
    must(/asked for by you/.test(first), "the reading does not say who asked");
    for (const w of BIRTH_WORDS) must(!first.includes(w), `the reading holds ${w}`);
    cleanWords(first, "the reading");
    await shot(pb, "reading", panel);
    await scan(pb, "phone reading");
  });

  await check("desktop: Asha reads the same reading, asked for by Ben", pa, async () => {
    const panel = await readingTab(pa);
    const text = panel.locator("[data-reading-text]");
    await text.waitFor({ timeout: 15000 });
    const hers = await text.innerText();
    must(/asked for by Ben/.test(hers), "Asha's copy does not say Ben asked");
    must(hers.split("\n")[0] === first.split("\n")[0], "Asha and Ben read different readings");
  });

  await check("a public copy of the design carries no reading", pa, async () => {
    const v = await viewOf(A.ctx, sidOf(pa));
    const para = v.plan.couple.love.reading.text.split(/\n\s*\n/)[0];
    must(para.length > 40, "no reading kept to look for");
    const shared = await api(A.ctx, pa).post("/share", { title: "A small orchard by the river" });
    must(shared.ok(), `sharing answered ${shared.status()}`);
    const id = (await shared.json()).view.plan.shared.id;
    const pub = await A.ctx.request.get(`${BASE}/api/space/designs/${id}`);
    must(pub.ok(), `the public copy answered ${pub.status()}`);
    const body = await pub.text();
    must(!body.includes(para.slice(0, 40)), "the public copy holds the reading");
    must(!/readingYes|readingAsks|"reading"/.test(body), "the public copy holds a reading field");
    must((await api(A.ctx, pa).post("/share", { off: true })).ok(), "the design did not go private again");
  });

  await check("the reading goes when either partner removes it, or takes back their yes", pa, async () => {
    const panel = await readingTab(pa);
    await press(pa, panel.getByRole("button", { name: "Remove this reading" }));
    await until(async () => (await panel.locator("[data-reading-text]").count()) === 0, 8000, "the reading to go");
    must(/Removed\./.test(await panel.innerText()), "no word that it was removed");
    // Ben asks again, then takes back his yes: the reading goes with it
    const ben = await readingTab(pb);
    await press(pb, ben.getByRole("button", { name: "Write our reading" }));
    await ben.locator("[data-reading-text]").waitFor({ timeout: 30000 });
    await press(pb, ben.getByRole("button", { name: "Take back my yes" }));
    await until(async () => (await ben.locator("[data-reading-text]").count()) === 0, 8000, "the reading to go with Ben's yes");
    const v = await viewOf(B.ctx, sidOf(pb));
    must(!v.plan.couple.love.reading && !v.plan.couple.love.readingYes?.b, "the reading or Ben's yes is still kept");
  });

  await check("a yes covers the words it was given for: when the story changes, it is asked for again", pa, async () => {
    const r = await api(A.ctx, pa).post("/do", { step: "love.set", story: "We met at the apple market, and the rain came before we had fixed the bicycle." });
    must(r.ok(), `editing the story answered ${r.status()}`);
    const panel = await readingTab(pa);
    await until(async () => (await panel.locator("[data-reading-stale]").count()) === 1, 10000, "Asha's yes to be marked as for earlier words");
    must(/Your yes was for earlier words/.test(await panel.innerText()), "it does not say why the yes is asked again");
    await press(pa, panel.locator("[data-reading-sent] summary"));
    must((await panel.locator("[data-reading-sent]").innerText()).includes("before we had fixed the bicycle"), "the words shown are not the new story");
    await press(pa, panel.getByRole("button", { name: "Yes, I agree to send this" }));
    await until(async () => /You have said yes/.test(await panel.innerText()), 8000, "Asha's new yes");
  });

  await check("the refusals are plain sentences: 3 readings a day", pb, async () => {
    const ben = await readingTab(pb);
    await press(pb, ben.getByRole("button", { name: "Yes, I agree to send this" }));
    await press(pb, ben.getByRole("button", { name: "Write our reading" }));
    await ben.locator("[data-reading-text]").waitFor({ timeout: 30000 });
    // the fourth of the day
    await press(pb, ben.getByRole("button", { name: "Write it again" }));
    await until(async () => /That is 3 readings asked for today\. Try again tomorrow\./.test(await ben.locator("[data-reading-said]").innerText()), 15000, "the day's limit, said plainly");
    must((await ben.locator("[data-reading-text]").count()) === 1, "the kept reading went when a fourth was refused");
  });

  await check("the reading goes, for both, when a partner removes their birth details", pb, async () => {
    const r = await api(B.ctx, pb).post("/do", { step: "love.birth", seat: "b", birth: null });
    must(r.ok(), `removing the birth answered ${r.status()}`);
    const v = await viewOf(A.ctx, sidOf(pa));
    must(!v.plan.couple.love?.reading, "the reading outlived Ben's birth details");
    const again = await api(A.ctx, pa).post("/reading", { charts: {} });
    must((await again.json()).refused === "needs-births", "a reading could still be asked for without Ben's birth");
  });
}

/* ================================================== two partners */

const A = await person(DESK, "love-a");
const pa = A.page;
let made;
await check("a couple begins a wedding (desktop)", pa, async () => {
  made = await createWedding(pa, { a: "God", b: "Goddess", nameA: "Asha", nameB: "Ben" });
});
const B = await person(PHONE, "love-b");
const pb = B.page;
await check("the second partner joins from an emulated iPhone", pb, async () => {
  await pb.goto(made.invite);
  await pb.waitForURL(/\/w\/[^/#]+\/story$/);
  await ready(pb);
  // ready() can return while the loading screen still shows: the private link card is on the real screen only
  must(await keepLink(pb, 15000), "the joined partner's first screen never showed (no private link card)");
});

let ca, cb;
await check("before any birth: each partner sees only their own form, and the waiting line for the other", pa, async () => {
  await goStage(pa, "story");
  const charts = pa.locator("[data-love-charts]");
  await charts.locator("[data-birth-form]").waitFor({ timeout: 20000 });
  must(/Ben has not added a birth date/.test(await charts.innerText()), "no line that Ben has not added a birth date");
  must((await charts.locator("[data-birth-form]").count()) === 1, "more than one form");
  await press(pa, tab(charts, "Together"));
  must(/When both of you have added your birth details/.test(await charts.locator("[data-panel='together']").innerText()), "the together tab does not wait for both");
  await scan(pa, "before any birth");
});
await check("the first partner enters an invented birth on the desktop", pa, async () => {
  ca = await enterBirth(pa, { date: "1988-04-09", time: "10:15", town: "Boulder" });
  const v = await viewOf(A.ctx, sidOf(pa));
  must(v.plan.couple.love?.birth?.a?.date === "1988-04-09", "the birth was not kept");
  must(!v.plan.couple.love.birth.b, "the other's birth was set");
});
await check("the second partner enters an invented birth on the phone", pb, async () => {
  cb = await enterBirth(pb, { date: "1991-11-23", time: "21:40", town: "Lisbon" });
});

if (ca && cb) {
  await goStage(pa, "story");
  ca = pa.locator("[data-love-charts]");
  await ca.locator("[data-chart]").first().waitFor({ timeout: 20000 });
  await walkMine(pa, ca, "desktop");
  await check("desktop: Ben's chart is on its own tab, said of Ben, with no form and no remove button", pa, async () => {
    await press(pa, tab(ca, "Ben"));
    const panel = ca.locator("[data-panel='them']");
    await panel.locator("[data-chart]").waitFor();
    const said = await panel.innerText();
    must(/Ben is an? /.test(said), "Ben's chart is not said of Ben");
    must((await panel.locator("[data-birth-form]").count()) === 0, "a form on Ben's side");
    must((await panel.getByRole("button", { name: "Remove your birth details" }).count()) === 0, "a remove button on Ben's side");
    await shot(pa, "their-chart", panel);
    await scan(pa, "desktop their chart");
  });
  await walkTogether(pa, ca, "desktop", "Ben");
  await walkPractice(pa, ca, "desktop", "Ben");

  await goStage(pb, "story");
  cb = pb.locator("[data-love-charts]");
  await cb.locator("[data-chart]").first().waitFor({ timeout: 20000 });
  await walkMine(pb, cb, "phone");
  await check("phone: Asha's chart is on its own tab", pb, async () => {
    await press(pb, tab(cb, "Asha"));
    await cb.locator("[data-panel='them'] [data-chart]").waitFor();
    await shot(pb, "their-chart", cb.locator("[data-panel='them']"));
    await scan(pb, "phone their chart");
  });
  await walkTogether(pb, cb, "phone", "Asha");
  await walkPractice(pb, cb, "phone", "Asha");
  await check("phone: the drawing fills the screen, its numbers are legible, and every tap target is 24px or more with none overlapping", pb, async () => {
    for (const [name, key] of [["You", "you"], ["Asha", "them"], ["Together", "together"]]) {
      await press(pb, tab(cb, name));
      const panel = cb.locator(`[data-panel='${key}']`);
      const box = await panel.locator(".lv-graph-svg").boundingBox();
      must(box && box.width <= 390 && box.width >= 300, `${name}: the drawing is ${box?.width}px wide`);
      // a gate number's rendered size, read from the drawing's own scale
      const px = await panel.locator(".lv-gate-num").first().evaluate((t) => parseFloat(getComputedStyle(t).fontSize) * (t.ownerSVGElement.getBoundingClientRect().width / t.ownerSVGElement.viewBox.baseVal.width));
      must(px >= 10, `${name}: gate numbers are ${px.toFixed(1)}px`);
      must(await centerWithGates(pb, panel), `${name}: no center lists a gate`);
      const n = await targetsFit(panel);
      if (name === "You") await shot(pb, "graph-targets", panel.locator(".lv-graph-wrap"));
      console.log(`    ${name}: ${n} targets, numbers at ${px.toFixed(1)}px, drawing ${box.width.toFixed(0)}px wide`);
    }
  });
  await walkReading();
}

/* ================================================== one person alone */

const L = await person(PHONE, "love-solo");
const pl = L.page;
await check("one person designing land alone reads their own chart, worded for one, with no together tab", pl, async () => {
  await pl.goto(`${BASE}/w/new?way=land`);
  await pl.getByRole("radiogroup", { name: "Where would you like to begin?" }).waitFor();
  await pl.getByLabel(/call this land/i).fill("Hill Field");
  await pl.getByLabel("Your name, if you like", { exact: true }).fill("Cai");
  await beginReady(pl, /^Begin your design/);
  await press(pl, pl.getByRole("button", { name: /^Begin your design/ }));
  await pl.waitForURL(/\/w\/[^/]+\/(design|place)/, { timeout: 30000 });
  await ready(pl);
  must(await keepLink(pl, 15000), "the new design's first screen never showed (no private link card)");
  const charts = await enterBirth(pl, { date: "1979-07-30", time: "06:05", town: "Boulder", solo: true });
  const names = await charts.getByRole("tablist", { name: "The charts" }).getByRole("tab").allInnerTexts();
  must(names.join("|") === "Your chart|What to do|A reading", `the tabs are ${names.join(", ")}`);
  const said = await charts.innerText();
  must(!/\b(we|us|our)\b|the two of you/i.test(said), "the solo chart says we, us, our or the two of you");
  cleanWords(said, "solo");
  await press(pl, tab(charts, "What to do"));
  await press(pl, charts.getByRole("tab", { name: "Deciding about the land", exact: true }));
  must(/pace of your own clarity/.test(await charts.locator("[data-panel='practice']").innerText()), "the solo land topic is not for one");
  await shot(pl, "solo", charts);
  await scan(pl, "solo chart");
});
await check("one person designing alone asks for their own reading with their own yes", pl, async () => {
  const charts = pl.locator("[data-love-charts]");
  await press(pl, tab(charts, "A reading"));
  const panel = charts.locator("[data-panel='reading']");
  await panel.locator("[data-reading-consent]").waitFor({ timeout: 15000 });
  must(/Nothing is sent until you say yes/.test(await panel.innerText()), "the solo consent is not worded for one");
  await press(pl, panel.locator("[data-reading-sent] summary"));
  must((await panel.locator("[data-reading-sent]").innerText()).includes("who is designing land alone"), "the solo message is not for one");
  await press(pl, panel.getByRole("button", { name: "Yes, I agree to send this" }));
  await press(pl, panel.getByRole("button", { name: "Write my reading" }));
  const text = panel.locator("[data-reading-text]");
  await text.waitFor({ timeout: 30000 });
  const said = await text.innerText();
  must(/Cai/.test(said) && !/\b(we|us|our)\b/i.test(said.replace(/asked for by you/, "")), "the solo reading is not for Cai alone");
  cleanWords(said, "solo reading");
  await scan(pl, "solo reading");
});

await finish("Love charts");
