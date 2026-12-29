/*
 * Space of Love, end to end, part one: drives the real screens of a running build
 * the way people do (a couple, a beloved, elders, households, a guest phone at
 * dawn, and one person designing a homestead), on a desktop and on an emulated
 * iPhone 13, and checks the Space of Love home, the land designer (picture, scale,
 * property line, food forest layers, lines of water and ways, the plant list), our
 * words, the print pack, the privacy of the picture, the isolation between
 * designs, the headers, the sample wedding and accessibility. The day has no live
 * speech: the partners have a calm page with Share locations, each household and
 * guest has "Where your things go" (opened from `/w?to=day#<key>`), and what was
 * planted is marked on the living map after the day. Also here: the love story and
 * its chart, the private link card on a new design's first screen, "Your
 * designs on this device", and "Will you be there?" on a household's invitation
 * (who is coming, read by the couple alone). Part two, the land
 * designer's later rounds (starters, gardens, guilds, the commons, photos and the
 * rest), is scripts/space-e2e.mjs, and the helpers both share are in
 * scripts/e2e-kit.mjs. The checks of the land's line (the fence, the gate and
 * what stands near the edge, after every kind of change) are in
 * scripts/e2e-boundary.mjs and run on wedding X (desktop) and Z (phone).
 *
 *   node scripts/wedding-e2e.mjs http://localhost:3000
 *
 * Start the site with the memory store first, so designs vanish with it:
 *   WEDDING_STORE=memory NODE_ENV=production PORT=3000 node dist/index.js
 * DESIGN COUNT: 5. The server allows 5 new designs an hour per address, and this
 * script makes exactly 5 that count: X (a wedding) and Y (a couple already
 * together) on the desktop, Z (a wedding) on the phone, and one land design on the
 * desktop and one on the phone. A sixth form is sent too quickly to be a person:
 * the server answers it and stores nothing, and it is not counted. So run this
 * against a fresh server, and restart the server before every run (and before
 * space-e2e.mjs, which makes five of its own).
 * Four lanes run side by side (the weddings and their isolation; headers and the
 * sample; the wedding on a phone; the land designer on both sizes). A whole run
 * takes about two and a half minutes.
 * It prints one line per check, saves a screenshot to e2e-failures/wedding-e2e/
 * for every check that fails, and exits 1 when anything failed.
 *
 * Where the script uses the API directly instead of a screen, a comment says
 * so. Nothing here edits app code: when a check fails, the app is the suspect.
 */

import {
  wordOf, replySlip, sayComing,
  FRESH,
  noCspRefusal, ALL_STAGES, BASE, beginReady, restThenBegin, closeDetails, openDetails, openTab, COUPLE_STAGES, DESK, LINK_RE, PHONE, STAGE_TITLES, addHousehold, axeScan, browser, check, claim, createWedding, defer, finish, goStage, lane, landSize, makeJpeg,
  mainText, mapSvg, must, noClippedLabels, fullScreenRoundTrip, slideOnMap, frameState, noSideways, openGift, openLandPanel, opened, paletteGroup, person, press, ready, keepLink, openShare, closeShare, fromMapFit, KNOWN_FIT, showList, sidOf, startFromBooks, sweep, t0, tapMap, text, until,
  viewOf, arrowsReachAll, waitNoText, waitText, pickApple, openGiftFolds, focusedText,
  refuseLiveWrites, detailSheet, codeSettled, stageNav,
} from "./e2e-kit.mjs";
import { checkTools, moreTool, toolOn } from "./e2e-tools.mjs";
import { boundaryChecks } from "./e2e-boundary.mjs";

refuseLiveWrites();

/** The rite on paper, in the books' order: the land is told, one is crowned, everyone is thanked, and only then everyone plants. The last words come after. */
function riteInOrder(rite) {
  const at = ["The land is told", "inspired it", "who shall wear the crown", "Who are you", "lifts a hand, and it grows quiet", "Everyone plants at once.", "inspires my dreams", "Everyone who came is a witness."].map((w) => rite.indexOf(w));
  must(at.every((n) => n >= 0) && at.every((n, i) => !i || n > at[i - 1]), `the rite on paper is not in its order: ${at.join(", ")}`);
}

/* ---------------------------------------------------------------- headers */

async function headers() {
  const { ctx } = await person(DESK, "headers");
  const get = (p) => ctx.request.get(BASE + p, { headers: FRESH, maxRedirects: 0 });
  await check("GET /w answers noindex and no-referrer", null, async () => {
    const r = await get("/w");
    must(r.status() === 200, `status ${r.status()}`);
    must(/noindex/i.test(r.headers()["x-robots-tag"] ?? ""), `X-Robots-Tag was "${r.headers()["x-robots-tag"]}"`);
    must((r.headers()["referrer-policy"] ?? "") === "no-referrer", `Referrer-Policy was "${r.headers()["referrer-policy"]}"`);
  });
  await check("GET /w/abc/design answers noindex and no-referrer", null, async () => {
    const r = await get("/w/abc/design");
    must(r.status() === 200, `status ${r.status()}`);
    must(/noindex/i.test(r.headers()["x-robots-tag"] ?? ""), `X-Robots-Tag was "${r.headers()["x-robots-tag"]}"`);
    must((r.headers()["referrer-policy"] ?? "") === "no-referrer", `Referrer-Policy was "${r.headers()["referrer-policy"]}"`);
  });
  await check("GET /api/w/me is Cache-Control no-store", null, async () => {
    const r = await get("/api/w/me");
    must(/no-store/.test(r.headers()["cache-control"] ?? ""), `Cache-Control was "${r.headers()["cache-control"]}" (status ${r.status()})`);
  });
  await check("robots.txt disallows /w", null, async () => {
    const r = await get("/robots.txt");
    const body = await r.text();
    must(/^\s*Disallow:\s*\/w\s*$/m.test(body) || /^\s*Disallow:\s*\/w\/?\s*$/m.test(body), `robots.txt has no Disallow: /w line:\n${body}`);
  });
  await check("the public door /games/wedding is 200 and open to search engines", null, async () => {
    const r = await get("/games/wedding");
    must(r.status() === 200, `status ${r.status()}`);
    must(!/noindex/i.test(r.headers()["x-robots-tag"] ?? ""), `X-Robots-Tag was "${r.headers()["x-robots-tag"]}"`);
    const html = await r.text();
    must(!/<meta[^>]+name=["']robots["'][^>]*noindex/i.test(html), "the page carries a robots noindex meta tag");
  });
  await ctx.close();

  // A form sent within 5 seconds of appearing is treated as a robot: the server
  // answers as if it worked, but nothing is saved, so the link opens nothing.
  // The page no longer lets a person send that early (its Begin button rests for 6 seconds, which createWedding in e2e-kit.mjs and the land begin below both check), so the server's rule is checked by the call.
  const quick = await person(DESK, "headers-bot");
  await check("a new wedding sent within 5 seconds of the form appearing answers kindly but saves nothing", quick.page, async () => {
    const made = await quick.ctx.request.post(`${BASE}/api/w`, { headers: FRESH, data: { a: { word: "Goddess" }, b: { word: "God" }, company: "", startedAt: Date.now() - 100 } });
    must(made.ok(), `the too-quick wedding was answered ${made.status()}, not kindly`);
    const body = await made.json();
    const key = body.links.me.split("#")[1];
    const r = await quick.ctx.request.post(`${BASE}/api/w/open`, { headers: FRESH, data: { key } });
    must(!r.ok(), `the link of a too-quick wedding opened (status ${r.status()})`);
  });
  await quick.ctx.close();
}

/* ------------------------------------------------------ the sample wedding */

/** the land's height on the design, in pixels, once it has stood still for half a second (ME-13) */
async function landTall(page) {
  const frame = page.locator("[data-design-map] .wr-frame").first();
  await frame.waitFor({ timeout: 30000 });
  let was = null;
  let still = 0;
  for (const end = Date.now() + 30000; Date.now() < end; ) {
    const now = await frame.evaluate((el) => Math.round(el.getBoundingClientRect().height));
    still = now === was ? still + 1 : 0;
    if (still >= 5) return now;
    was = now;
    await page.waitForTimeout(100);
  }
  throw new Error("the land never stood still");
}

/** where the design's zoom row ends, in pixels from the window's top */
const zoomEnds = (page) => page.evaluate(() => Math.round(document.querySelector('[data-design-map] [aria-label="Zoom in"]').getBoundingClientRect().bottom));

async function sample(opts, label) {
  const { page } = await person(opts, `sample-${label}`);
  const width = opts.viewport?.width ?? 390;
  const targets = [
    ...ALL_STAGES.map((s) => [`/games/wedding/sample/${s}`, `couple ${s}`]),
    ...["invitation", "circle", "festivities", "day", "living"].map((s) => [`/games/wedding/sample/${s}?as=household`, `household ${s}`]),
    ["/games/wedding/sample/elders?as=elder", "elder elders"],
  ];
  for (const [path, name] of targets) {
    await check(`sample ${name}: heading, no console errors${page.__phone ? ", no sideways scroll" : ""}, axe`, page, async () => {
      page.__errors.length = 0;
      await page.goto(BASE + path);
      await ready(page);
      await page.waitForTimeout(350);
      const h1 = (await page.locator("#main-content h1").first().innerText()).trim();
      must(h1.length > 0 && !/not found|page not found|404/i.test(h1), `heading was "${h1}"`);
      must(!page.__errors.length, `console errors: ${page.__errors.join(" | ").slice(0, 400)}`);
      if (page.__phone) await noSideways(page);
      await axeScan(page, path, width);
    });
  }
  // a guest is an invited household: ?as=guest shows the household's view and says so, never the couple's own (CP-F10, the
  // closing proof: it silently showed the couple's view)
  if (!page.__phone) {
    // (the read of PR 101: the match was case-sensitive, and only guest had a plural)
    await check("sample ?as=guest: shows the household's view, with A household chosen, not the couple's; the view's name is read in any case, one or many", page, async () => {
      const wrong = [];
      for (const [as, want] of [["guest", /household/i], ["Guests", /household/i], ["HOUSEHOLDS", /household/i], ["Elders", /elder/i], ["elder", /elder/i]]) {
        await page.goto(`${BASE}/games/wedding/sample/invitation?as=${as}`);
        await ready(page);
        const seen = page.getByRole("group", { name: "See the sample wedding as" });
        await seen.waitFor({ timeout: 30000 });
        const chosen = (await seen.locator("button[aria-pressed=true]").innerText()).trim();
        if (!want.test(chosen)) wrong.push(`?as=${as} shows "${chosen}"`);
      }
      must(!wrong.length, wrong.join("; "));
    });
  }

  // a tap keeps whose eyes the visitor is looking through: before, the first one turned a household back into the couple and
  // showed it the couple's own editing tools
  await check("sample household: every stage and a gift, by tap, are still seen as the household; an address of the couple's goes home", page, async () => {
    await page.goto(`${BASE}/games/wedding/sample/invitation?as=household`);
    await ready(page);
    const nav = page.getByRole("navigation", { name: "Stages of the rite" });
    const still = async (where) => {
      must(/[?]as=household$/.test(page.url()), `${where}: the address is ${page.url()}`);
      must((await page.getByRole("group", { name: "See the sample wedding as" }).locator("button[aria-pressed=true]").innerText()).trim().toLowerCase() === "a household", `${where}: A household is not the view chosen`);
    };
    for (const [name, id] of [["The circle", "circle"], ["The festivities", "festivities"], ["The living map", "living"], ["Your invitation", "invitation"], ["The circle", "circle"]]) {
      await press(page, nav.getByRole("link", { name, exact: true }));
      await page.waitForURL(new RegExp(`/sample/${id}[?]as=household$`));
      await waitText(page, "You are here for The Lindqvist family", 8000);
      await still(name);
    }
    await press(page, page.getByRole("link", { name: /^the family cedar/i }).first());
    await page.waitForURL(/\/sample\/circle\/[^/?]+[?]as=household$/);
    await page.getByRole("heading", { level: 1, name: /family cedar/i }).waitFor();
    await still("the family cedar");
    must(!/Change this gift|Add someone with no phone/.test(await text(page)), "the household is shown the couple's own tools");
    await page.goto(`${BASE}/games/wedding/sample/design?as=household`);
    await page.waitForURL(/\/sample\/invitation[?]as=household$/);
    await waitText(page, "You are here for The Lindqvist family", 8000);
    await page.goto(`${BASE}/games/wedding/sample/settings?as=elder`);
    await page.waitForURL(/\/sample\/elders[?]as=elder$/);
    await press(page, nav.getByRole("link", { name: "The elders", exact: true }));
    await waitText(page, "You are here as an elder", 8000);
  });
  await check("sample household: the wish is open on the invitation, and taking it is kept from page to page", page, async () => {
    await page.goto(`${BASE}/games/wedding/sample/invitation?as=household`);
    await ready(page);
    await waitText(page, "A wish, if it feels right to you", 8000);
    await press(page, page.getByRole("link", { name: "We will bring it", exact: true }));
    await page.getByLabel("Your name", { exact: true }).fill("Anders Lindqvist");
    await press(page, page.getByRole("button", { name: "I will bring this", exact: true }));
    await page.getByRole("heading", { name: "You are bringing this" }).waitFor();
    await press(page, page.getByRole("navigation", { name: "Stages of the rite" }).getByRole("link", { name: "Your invitation", exact: true }));
    await waitText(page, "Your gift is chosen", 8000);
    // "See it" moves inside the page: a full load here would forget what was just chosen
    await press(page, page.getByRole("link", { name: "See it", exact: true }));
    await page.getByRole("heading", { name: "You are bringing this" }).waitFor();
  });
  await check("sample: a household says how many of them are coming, and the couple reads it beside the household and in the sum", page, async () => {
    await page.goto(`${BASE}/games/wedding/sample/invitation?as=household`);
    await ready(page);
    const slip = replySlip(page);
    must((await slip.getAttribute("data-coming")) === "unsaid", "the sample's household has already answered");
    must((await slip.locator('button[aria-pressed="true"]').count()) === 0, "an answer is chosen before the visitor chose one");
    await sayComing(page, 3);
    must(/We will look for 3 of you at the gate\./.test(await slip.innerText()), `the slip says "${(await slip.innerText()).replace(/\s+/g, " ")}"`);
    if (page.__phone) await noSideways(page);
    await axeScan(page, "/games/wedding/sample/invitation?as=household, answered", width);
    // one more, and to the couple's side at once: what was pressed a moment before is kept too
    await press(page, slip.getByRole("button", { name: "One more", exact: true }));
    // inside the page, as a tap goes: a full load here would forget what was just said
    await page.evaluate(() => history.pushState(null, "", "/games/wedding/sample/visiting"));
    const sum = page.locator("[data-coming-sum]");
    await sum.waitFor({ timeout: 15000 });
    await until(async () => (await page.getByRole("article", { name: "The Lindqvist family" }).locator("[data-coming-beside]").innerText()) === "4 people are coming", 5000, "the couple to read the household's answer beside its name, with the last press in it");
    const beside = await page.locator("[data-coming-beside]").evaluateAll((ps) => ps.map((p) => p.dataset.comingBeside));
    const people = beside.reduce((n, s) => n + (Number(s) || 0), 0);
    must((await sum.getAttribute("data-coming-sum")) === String(people), `the sum says ${await sum.getAttribute("data-coming-sum")}, the households add up to ${people}`);
    const said = (await sum.innerText()).replace(/\s+/g, " ");
    const yes = beside.filter((s) => Number(s) > 0).length;
    must(said.includes(`${people} people from ${yes} households`) && said.includes("1 cannot come") && said.includes(`${beside.filter((s) => s === "unsaid").length} have not said yet`), `the sum says "${said}"`);
    if (page.__phone) await noSideways(page);
  });
  await check("sample couple: the button at the foot of each stage walks the whole path, and the last one begins your own", page, async () => {
    await page.goto(`${BASE}/games/wedding/sample/story`);
    await ready(page);
    const on = page.locator("[data-next-stage] a");
    const walked = [];
    for (const id of ["conditions", "place", "design"]) {
      await press(page, on);
      await page.waitForURL(new RegExp(`/sample/${id}$`));
      walked.push(id);
    }
    must((await on.count()) === 0, "the design, whose map takes the screen, has a next button too");
    await page.goto(`${BASE}/games/wedding/sample/words`);
    await ready(page);
    for (const id of ["eve", "day", "print", "living"]) {
      await press(page, on);
      await page.waitForURL(new RegExp(`/sample/${id}$`));
      walked.push(id);
    }
    must((await on.getAttribute("href")) === "/w/new", `after ${walked.join(", ")} the last button goes to ${await on.getAttribute("href")}`);
  });

  // the button used to be the same one on every page, so the focus stayed at the foot of the page it opened and a second Enter skipped that page
  await check("sample couple: the button at the foot, by keyboard, puts the focus on the new page's name, and a second Enter goes nowhere", page, async () => {
    await page.goto(`${BASE}/games/wedding/sample/story`);
    await ready(page);
    const on = page.locator("[data-next-stage] a");
    for (const [from, id] of [["story", "conditions"], ["conditions", "place"], ["place", "design"], ["words", "eve"], ["eve", "day"], ["day", "print"], ["print", "living"]]) {
      if (!new RegExp(`/sample/${from}$`).test(page.url())) {
        await page.goto(`${BASE}/games/wedding/sample/${from}`);
        await ready(page);
      }
      await on.focus();
      await page.keyboard.press("Enter");
      await page.waitForURL(new RegExp(`/sample/${id}$`));
      await until(async () => /^H1 ./.test(await focusedText(page)), 15000, `the focus to reach the name of ${id}`);
      must((await page.evaluate(() => window.scrollY)) < 5, `${id} does not open at its top`);
      await page.keyboard.press("Enter");
      await page.waitForTimeout(500);
      must(new RegExp(`/sample/${id}$`).test(page.url()), `a second Enter on ${id} went on to ${page.url()}`);
    }
    // a tap on a stage's own name in the row is not this button: it leaves the focus alone
    await press(page, page.getByRole("navigation", { name: "Stages of the rite" }).locator('a[href$="/sample/story"]'));
    await page.waitForURL(/\/sample\/story$/);
    await page.waitForTimeout(500);
    must(!/^H1/.test(await focusedText(page)), "a tap in the row of stages moved the focus to the page's name");
  });
  await check("sample household: a gift opens from the list as it first shows; the fence fold opens by its name and is still open after a stretch and Back, and so is All", page, async () => {
    await page.goto(`${BASE}/games/wedding/sample/circle?as=household`);
    await ready(page);
    const stillOpen = page.getByRole("button", { name: /^Still open · \d+/ });
    await stillOpen.waitFor({ timeout: 15000 });
    must((await stillOpen.getAttribute("aria-pressed")) === "true", "the list does not open on what is still open");
    const first = page.locator('section[aria-label] a[href*="/sample/circle/"]').first();
    const named = (await first.innerText()).split("\n")[0].trim();
    await press(page, first);
    await page.getByRole("heading", { level: 1, name: named }).waitFor();
    await page.goBack();
    const fence = page.locator('details[data-gift-fold="fence"]');
    const row = fence.getByRole("link").nth(3);
    await fence.waitFor();
    must(!(await row.isVisible()), "the fence is open before anyone opened it");
    must(/^\d+ still open$/.test(((await fence.locator("summary > span").innerText()) ?? "").trim()), `the fold on Still open says ${await fence.locator("summary > span").innerText()}`);
    await press(page, fence.locator("summary"));
    await row.waitFor();
    const goAndBack = async (what) => {
      await row.scrollIntoViewIfNeeded();
      await page.waitForTimeout(400);
      await press(page, row);
      await page.waitForURL(/\/sample\/circle\/[^/?]+[?]as=household$/);
      await page.waitForTimeout(400);
      await page.goBack();
      await fence.waitFor();
      must(await fence.evaluate((d) => d.open), `${what}: the fence is shut again after Back`);
      await until(async () => row.evaluate((a) => { const r = a.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight; }), 5000, `${what}: the row they came from to be on the screen`);
    };
    await goAndBack("Still open");
    const all = page.getByRole("button", { name: /^All · \d+/ });
    await press(page, all);
    must(/^\d+ of \d+ still open$/.test((await fence.locator("summary > span").innerText()).trim()), `the fold on All says ${await fence.locator("summary > span").innerText()}`);
    await goAndBack("All");
    must((await all.getAttribute("aria-pressed")) === "true", "All was forgotten after Back");
    // the couple's own view and a fresh visit keep nothing of it
    await page.reload();
    await ready(page);
    must(!(await fence.evaluate((d) => d.open)), "a fresh visit opens with the fence open");
  });
  await check("sample household: Add it to my calendar gives the file and says what to do with it", page, async () => {
    await page.goto(`${BASE}/games/wedding/sample/invitation?as=household`);
    await ready(page);
    const [file] = await Promise.all([page.waitForEvent("download", { timeout: 10000 }), press(page, page.getByRole("button", { name: "Add it to my calendar", exact: true }))]);
    must(file.suggestedFilename() === "invitation.ics", `the file is called ${file.suggestedFilename()}`);
    await waitText(page, "It comes as a small file, invitation.ics. Open it to add the day.", 3000);
  });

  await check("sample eve: Lock the numbers locks them there and then, says so with the focus on it, and the print page no longer asks", page, async () => {
    await page.goto(`${BASE}/games/wedding/sample/eve`);
    await ready(page);
    await waitText(page, "The stake numbers can still change.", 8000);
    await press(page, page.getByRole("button", { name: "Lock the numbers", exact: true }));
    await waitText(page, "The stake numbers are locked, so the cards, the stakes and the map agree.", 4000);
    must(/\/sample\/eve$/.test(page.url()), `Lock the numbers went to ${page.url()}`);
    must((await page.getByRole("button", { name: "Lock the numbers", exact: true }).count()) === 0, "the button stays after the numbers are locked");
    must(/^The stake numbers are locked/.test(await page.evaluate(() => document.activeElement?.textContent ?? "")), "the focus is not on the words that say it is done");
    await press(page, page.getByRole("link", { name: "Open the print page", exact: true }));
    await page.waitForURL(/\/sample\/print$/);
    await page.locator(".wp-part").first().waitFor();
    must((await page.locator("[data-lock-numbers]").count()) === 0, "the print page still asks for the numbers to be locked");
  });

  await check("sample couple: a starting line goes into an empty box once, and changing it does not bring the offer back", page, async () => {
    await page.goto(`${BASE}/games/wedding/sample/words`);
    await ready(page);
    await press(page, page.getByRole("button", { name: /^Write this/ }).first());
    const offer = page.locator("[data-starter]").first();
    const part = await offer.getAttribute("data-starter");
    const card = page.locator("section").filter({ has: page.locator(`[data-starter="${part}"]`) }).last();
    const box = await card.locator("textarea").elementHandle();
    await press(page, offer.getByRole("button", { name: "Begin with this line", exact: true }));
    await until(async () => box.evaluate((b) => b.value.length > 20 && b === document.activeElement), 4000, "the line in the box, with the cursor in it");
    const whole = await box.evaluate((b) => b.value);
    await page.keyboard.press("Backspace");
    must((await box.evaluate((b) => b.value)) === whole.slice(0, -1), "Backspace did not take the last letter of the line");
    must((await page.locator(`[data-starter="${part}"]`).count()) === 0, "one changed letter brings the starting line back under the box");
  });
  await check("sample household: a rhyme is thanked where it was written, the thank you takes the focus, and typing clears it", page, async () => {
    await page.goto(`${BASE}/games/wedding/sample/festivities?as=household`);
    await ready(page);
    await page.getByLabel("Your name", { exact: true }).fill("Anders Lindqvist");
    const box = page.getByLabel("Your rhyme", { exact: true });
    await box.fill("The pear is small, the hole is wide");
    await page.getByRole("button", { name: "Add to the wall", exact: true }).focus();
    await page.keyboard.press("Enter");
    const said = page.locator("[data-rhyme-said]");
    await until(async () => (await said.innerText()).trim() === "It is on the wall. Thank you.", 8000, "the thank you under the button");
    await until(async () => said.evaluate((e) => e === document.activeElement), 4000, "the focus on the thank you");
    must((await box.inputValue()) === "", "the rhyme is still in the box");
    await box.pressSequentially("A");
    await until(async () => (await said.innerText()).trim() === "", 4000, "the thank you to go once typing starts");
  });
  await check("signing in: an address that cannot be one is given back under the field, with the cursor in it, and nothing is sent", page, async () => {
    await page.goto(`${BASE}/w`);
    await ready(page);
    const posts = [];
    const note = (r) => r.method() === "POST" && posts.push(r.url());
    page.on("request", note);
    try {
      const field = page.getByLabel("Your email", { exact: true });
      await field.fill("someone@nowhere");
      await press(page, page.getByRole("button", { name: "Send a sign-in link", exact: true }));
      await waitText(page, "That does not look like an email address. Check it and try again.", 4000);
      await until(async () => field.evaluate((f) => f === document.activeElement && f.getAttribute("aria-invalid") === "true"), 4000, "the cursor in the field, marked as wrong");
      must((await field.evaluate((f) => (f.getAttribute("aria-describedby") ?? "").split(" ").map((id) => document.getElementById(id)?.textContent).join(" "))).includes("That does not look like an email address"), "the field is not tied to its error");
      await page.waitForTimeout(500);
      must(posts.length === 0, `something was sent: ${posts.join(", ")}`);
    } finally {
      page.off("request", note);
    }
  });

  // the List view link in the sentence under the tools is a tap target like any other: 44 px tall, its sentence unmoved
  // (CP-F5, the closing proof: 56 by 20)
  // (the read of PR 101: a 44 px box of its own drew its focus ring across the lines above and below, and on a 390 px
  // phone it lay 4 px over the More tools row; the tap area is wider than the words, the ring is the words)
  await check(`sample design: the List view link under the tools answers a tap over 44 px, on no other control, and its focus ring is its words`, page, async () => {
    await page.goto(`${BASE}/games/wedding/sample/design`);
    await ready(page);
    if (page.__phone) await press(page, page.getByRole("tablist", { name: "The design" }).getByRole("tab", { name: "Plant", exact: true }));
    const link = page.getByRole("button", { name: "List view", exact: true }).first();
    await link.waitFor({ timeout: 30000 });
    await link.scrollIntoViewIfNeeded();
    const m = await link.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      // the band a tap on it answers in, straight up and down through its middle
      let top = y;
      let bottom = y;
      const on = (yy) => { const h = document.elementFromPoint(x, yy); return !!h && (h === el || el.contains(h)); };
      while (top > y - 40 && on(top - 1)) top--;
      while (bottom < y + 40 && on(bottom + 1)) bottom++;
      // the controls around it keep their own taps
      const others = Array.from(document.querySelectorAll("button, a[href], [role=tab]")).filter((o) => o !== el && !o.contains(el) && o.getClientRects().length);
      const covered = others.filter((o) => { const q = o.getBoundingClientRect(); const mx = Math.max(q.left, Math.min(x, q.right - 1)); return q.bottom > top && q.top < bottom && mx >= r.left - 2 && mx <= r.right + 2 && document.elementFromPoint(mx, Math.min(Math.max(q.top + 1, top), q.bottom - 1)) !== o && on(Math.min(Math.max(q.top + 1, top), q.bottom - 1)); }).map((o) => (o.getAttribute("aria-label") || o.textContent || "").trim().slice(0, 30));
      return { band: bottom - top + 1, ring: Math.round(r.height), covered };
    });
    must(m.band >= 44, `the List view link answers a tap over ${m.band} px, under 44`);
    must(!m.covered.length, `the List view link's tap area lies over ${m.covered.join(", ")}`);
    must(m.ring <= 30, `the List view link's own box, where its focus ring is drawn, is ${m.ring} px tall, past its words`);
  });

  // The design's top (ME-13): at 1440 by 900 the land started 510 px down, under the site's bar, the sample switch, two rows of
  // fourteen stage pills, the title and the toolbar, and its zoom row was under the screen's foot. On a wide screen the stages
  // are now one line (where you are, back, next, and the whole list when you open it), with the sample switch on the same line,
  // and the map takes the height that is left. A phone keeps its row of pills.
  await check(`sample design: ${page.__phone ? "a phone keeps its row of stage pills" : "at 1440 by 900 the land starts by 310 px and at 1280 by 800 by 360, its zoom row in view at both"}`, page, async () => {
    const was = page.viewportSize();
    const wrong = [];
    try {
      for (const s of page.__phone ? [null] : [[1440, 900], [1280, 800]]) {
        if (s) await page.setViewportSize({ width: s[0], height: s[1] });
        await page.goto(`${BASE}/games/wedding/sample/design`);
        await ready(page);
        await page.locator("[data-design-map] .wr-frame").first().waitFor({ timeout: 30000 });
        await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
        // the page settles when the frame stops moving for a moment (fonts and the rails arrive late)
        let last = -1;
        await until(async () => { const t = await page.evaluate(() => Math.round(document.querySelector("[data-design-map] .wr-frame").getBoundingClientRect().top)); const still = t === last; last = t; return still; }, 30000, "the design's map to stand still");
        const m = await page.evaluate(() => {
          const frame = document.querySelector("[data-design-map] .wr-frame").getBoundingClientRect();
          const zoom = document.querySelector('[data-design-map] [aria-label="Zoom in"]')?.getBoundingClientRect();
          const nav = document.querySelector('nav[aria-label="Stages of the rite"]');
          const pills = nav ? Array.from(nav.querySelectorAll("a")).filter((a) => a.getClientRects().length).length : 0;
          return { top: Math.round(frame.top), zoom: zoom ? Math.round(zoom.bottom) : null, h: window.innerHeight, pills, line: !!document.querySelector("[data-stage-line]") };
        });
        if (!s) {
          if (m.pills < 10 || m.line) wrong.push(`a phone shows ${m.pills} stage pills${m.line ? " and the wide screen's one line" : ""}`);
          continue;
        }
        // at 1280 the bar of ways to look (765 px on one row) wraps in its 611 px column, one row of 48 px more above the land.
        // It is 297 and 345 px on Windows; the 13 and 15 px left are for another system's letters, a little taller, in the
        // four rows of words above the land. A row that wraps costs 14 px (words) or 48 (buttons) and is caught
        if (m.top > (s[0] >= 1440 ? 310 : 360)) wrong.push(`at ${s[0]} by ${s[1]} the land starts ${m.top} px down`);
        if (m.zoom === null || m.zoom > m.h) wrong.push(`at ${s[0]} by ${s[1]} the zoom row ends at ${m.zoom} px, past the screen's ${m.h}`);
      }
    } finally {
      if (!page.__phone) await page.setViewportSize(was);
    }
    must(!wrong.length, wrong.join("; "));
  });
  if (!page.__phone) {
    await check("sample design: the stages are one line on a wide screen: where you are, back, next, and the whole list, which Escape closes", page, async () => {
      await page.goto(`${BASE}/games/wedding/sample/design`);
      await ready(page);
      const nav = page.getByRole("navigation", { name: "Stages of the rite" });
      await nav.waitFor({ timeout: 30000 });
      const said = (await nav.innerText()).replace(/\s+/g, " ");
      must(/Step 4 of 14: The design/.test(said), `the line says "${said.slice(0, 120)}"`);
      must(((await nav.getByRole("link", { name: /^Back/ }).getAttribute("href")) ?? "").endsWith("/sample/place"), "Back does not go to finding the place");
      must(((await nav.getByRole("link", { name: /^Next/ }).getAttribute("href")) ?? "").endsWith("/sample/elders"), "Next does not go to the elders");
      const all = nav.getByRole("button", { name: "All the stages" });
      must((await all.getAttribute("aria-expanded")) === "false", "the list of stages starts open");
      await press(page, all);
      const listed = nav.getByRole("link").filter({ hasNotText: /^(Back|Next)/ });
      await until(async () => (await all.getAttribute("aria-expanded")) === "true" && (await listed.count()) >= 14, 30000, "the list of stages to open");
      must((await nav.locator('a[aria-current="page"]').innerText()).trim() === "The design", "the list does not mark The design as where you are");
      await page.keyboard.press("Escape");
      await until(async () => (await all.getAttribute("aria-expanded")) === "false", 30000, "Escape to close the list");
      must(/^BUTTON All the stages/.test(await focusedText(page)), `after Escape the focus is on ${await focusedText(page)}`);
      // the stage you are on, pressed in the list, closes it and gives the focus back to its button
      await press(page, all);
      await nav.locator('a[aria-current="page"]').focus();
      await page.keyboard.press("Enter");
      await until(async () => (await all.getAttribute("aria-expanded")) === "false", 30000, "the list to close on the stage you are on");
      must(/^BUTTON All the stages/.test(await focusedText(page)), `after the stage you are on the focus is on ${await focusedText(page)}`);
    });
    // (the read of PR 112: under about 1180 px the switch fell to a row of its own, and the zoom row off the screen. Then CI's
    // Linux drew the letters a little wider than Windows: "Nothing here is saved" took a third line, and at 1024 the line two
    // rows. So each size is looked at twice, as it comes and with the line's letters a tenth larger, and
    // 1024 once more with the whole page's, as someone's own larger text in the browser makes them, and then with a line more
    // above the land: the map that is left there is narrower than the strip under it, whose second row was not counted)
    await check("sample design: the line is one row with the sample switch at its end, nothing over anything, and the zoom row in view, from 1024 px up, with letters a tenth larger too", page, async () => {
      const was = page.viewportSize();
      const wrong = [];
      try {
        for (const [w, h, larger] of [[1024, 768], [1100, 700], [1180, 800], [1279, 800], [1280, 800], [1440, 900]].flatMap(([w, h]) => [[w, h, ""], [w, h, "line"]]).concat([[1024, 768, "page"], [1024, 768, "page, with a line more above the land,"]])) {
          await page.setViewportSize({ width: w, height: h });
          await page.goto(`${BASE}/games/wedding/sample/design`);
          await ready(page);
          // a browser's own scroll bar takes its room out of the page (this one draws none)
          await page.addStyleTag({ content: `#main-content { width: calc(100vw - 16px) }${larger.startsWith("page") ? " html { font-size: 110% }" : ""}${larger.startsWith("page,") ? " [data-stage-line] { margin-bottom: 24px }" : ""}` });
          // a person's own text size is there before the page is: here it comes after, so the page is told to measure again
          await page.evaluate(() => window.dispatchEvent(new Event("resize")));
          if (larger === "line") {
            await page.evaluate(() => {
              const all = Array.from(document.querySelectorAll("[data-stage-line] *, .wr-sample-bar *")).map((el) => [el, parseFloat(getComputedStyle(el).fontSize)]);
              for (const [el, px] of all) el.style.setProperty("font-size", `${px * 1.1}px`, "important");
              window.dispatchEvent(new Event("resize"));
            });
          }
          await landTall(page);
          const m = await page.evaluate(() => {
            const box = (el) => el.getBoundingClientRect();
            const head = document.querySelector("[data-stage-line]");
            const seg = Array.from(document.querySelectorAll("[role=group]")).find((g) => /See the sample wedding as/.test(document.getElementById(g.getAttribute("aria-labelledby") ?? "")?.textContent ?? g.getAttribute("aria-label") ?? g.textContent));
            const parts = [...head.querySelectorAll(".wr-line-who, .wr-stageline-here, .wr-stageline > a, .wr-stageline-all > button"), ...seg.querySelectorAll("button")].map((el) => ({ name: el.textContent.trim().slice(0, 24), l: box(el).left, r: box(el).right, t: box(el).top, b: box(el).bottom }));
            const over = [];
            for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) if (parts[i].l < parts[j].r - 1 && parts[j].l < parts[i].r - 1 && parts[i].t < parts[j].b - 1 && parts[j].t < parts[i].b - 1) over.push(`${parts[i].name} over ${parts[j].name}`);
            const mids = parts.map((p) => (p.t + p.b) / 2);
            return { tall: Math.round(box(head).height), over, spread: Math.round(Math.max(...mids) - Math.min(...mids)), right: Math.round(Math.max(...parts.map((p) => p.r))), zoom: Math.round(box(document.querySelector('[data-design-map] [aria-label="Zoom in"]')).bottom), map: Math.round(box(document.querySelector("[data-design-map] .wr-frame")).width), n: parts.length };
          });
          const at = `at ${w} by ${h}${larger ? ` with larger letters (${larger})` : ""}`;
          if (m.n < 8) wrong.push(`${at} the line holds ${m.n} parts`);
          // 58 px: a row of 44 px buttons, 10 above it and 4 under. Letters grow inside that row; 64 leaves 6 for a system that draws them taller
          if (m.tall > 64) wrong.push(`${at} the line is ${m.tall} px tall`);
          if (m.spread > 6) wrong.push(`${at} the line's parts stand ${m.spread} px apart, on more than one row`);
          if (m.over.length) wrong.push(`${at} ${m.over.join(", ")}`);
          if (m.right > w - 16) wrong.push(`${at} the line runs to ${m.right} px`);
          // with the whole page's text larger, the bar of ways to look and the words above the map take more rows, and the map can
          // come down to its smallest, 320 px: a few pixels of scroll to the zoom buttons are accepted there, and only there
          if (m.zoom > h && !(larger.startsWith("page") && m.map <= 321)) wrong.push(`${at} the zoom row ends at ${m.zoom} px under a map ${m.map} px wide`);
        }
      } finally {
        await page.setViewportSize(was);
      }
      must(!wrong.length, wrong.join("; "));
    });
    await check("sample design: a window made narrower shows the land as a reload does, its zoom row in view", page, async () => {
      const was = page.viewportSize();
      try {
        await page.setViewportSize({ width: 1440, height: 768 });
        await page.goto(`${BASE}/games/wedding/sample/design`);
        await ready(page);
        await landTall(page);
        await page.setViewportSize({ width: 1024, height: 768 });
        const narrowed = await landTall(page);
        const ends = await zoomEnds(page);
        await page.reload();
        await ready(page);
        const reloaded = await landTall(page);
        must(ends <= 768, `once narrowed to 1024 by 768 the zoom row ends at ${ends} px`);
        must(Math.abs(narrowed - reloaded) <= 3, `the land is ${narrowed} px tall once narrowed and ${reloaded} after a reload`);
      } finally {
        await page.setViewportSize(was);
      }
    });
    // (the second read of PR 112: the line of a tool still on was taken for the line at rest, and the land came back 23 px smaller)
    await check("sample design: full screen left with a tool on gives back the land as large as it was, then and after Done", page, async () => {
      await page.goto(`${BASE}/games/wedding/sample/design`);
      await ready(page);
      const before = await landTall(page);
      await moreTool(page, "A line");
      await press(page, page.getByRole("button", { name: "Full screen map", exact: true }));
      const close = page.getByRole("button", { name: "Close full screen map", exact: true });
      await close.waitFor({ timeout: 30000 });
      await press(page, close);
      await close.waitFor({ state: "hidden", timeout: 30000 });
      const back = await landTall(page);
      await press(page, page.getByRole("button", { name: "Done", exact: true }).first());
      const after = await landTall(page);
      must(Math.abs(back - before) <= 3 && Math.abs(after - before) <= 3, `the land was ${before} px tall, ${back} after full screen, and ${after} after Done`);
    });
    // (the read of PR 128: the copy the line is measured by had its sides in pixels and the line in letters, so with larger text
    // the two broke at different words)
    await check("sample design: the line above the land and the copy it is measured by are as tall as each other, with larger text too", page, async () => {
      const was = page.viewportSize();
      const wrong = [];
      try {
        for (const w of [1024, 1100, 1180, 1280, 1366, 1440])
          for (const text of [100, 110, 120, 130, 150]) {
            await page.setViewportSize({ width: w, height: 800 });
            if (w === 1024 && text === 100) {
              await page.goto(`${BASE}/games/wedding/sample/design`);
              await ready(page);
              await landTall(page);
            }
            await page.evaluate((t) => { document.documentElement.style.fontSize = `${t}%`; window.dispatchEvent(new Event("resize")); }, text);
            await page.waitForTimeout(120);
            const m = await page.evaluate(() => {
              const line = document.querySelector("[data-design-status] [role=status]").getBoundingClientRect();
              const copy = document.querySelector("[data-design-rest]").getBoundingClientRect();
              return { line: Math.round(line.height), copy: Math.round(copy.height), wide: Math.round(line.width - copy.width) };
            });
            if (Math.abs(m.line - m.copy) > 1 || Math.abs(m.wide) > 1) wrong.push(`at ${w} px and ${text}% text the line is ${m.line} px tall and its copy ${m.copy}, ${m.wide} px apart in width`);
          }
      } finally {
        await page.evaluate(() => (document.documentElement.style.fontSize = "")).catch(() => {});
        await page.setViewportSize(was);
      }
      must(!wrong.length, wrong.join("; "));
    });
    // (the read of PR 125: the line was read at rest just after something was placed, while it held Undo or a long sentence, and
    // the land stayed 24 px smaller until a reload)
    const plantOne = async () => {
      await press(page, (await paletteGroup(page, "Fruit")).getByRole("button").first());
      await tapMap(page, 0.5, 0.45);
      await page.getByRole("button", { name: /^Undo: / }).first().waitFor({ timeout: 15000 });
    };
    const done = async () => press(page, page.getByRole("button", { name: "Done", exact: true }).first());
    const full = async () => {
      await press(page, page.getByRole("button", { name: "Full screen map", exact: true }));
      await page.getByRole("button", { name: "Close full screen map", exact: true }).waitFor({ timeout: 30000 });
    };
    const leaveFull = async () => {
      const close = page.getByRole("button", { name: "Close full screen map", exact: true });
      await press(page, close);
      await close.waitFor({ state: "hidden", timeout: 30000 });
    };
    for (const [name, way] of Object.entries({
      "a plant placed and Done after full screen was left with Place on": async () => {
        await press(page, (await paletteGroup(page, "Fruit")).getByRole("button").first());
        await full();
        await leaveFull();
        await plantOne();
        await done();
      },
      "a plant placed and Done in full screen, and full screen then left": async () => {
        await press(page, (await paletteGroup(page, "Fruit")).getByRole("button").first());
        await full();
        const map = mapSvg(page);
        const b = await map.boundingBox();
        await map.click({ position: { x: Math.round(b.width / 2), y: Math.round(b.height * 0.45) } });
        await page.getByRole("button", { name: /^Undo: / }).first().waitFor({ timeout: 15000 });
        await done();
        await leaveFull();
      },
      "the window made smaller and back while Undo shows": async () => {
        await plantOne();
        await done();
        const was = page.viewportSize();
        await page.setViewportSize({ width: was.width, height: was.height - 60 });
        await landTall(page);
        await page.setViewportSize(was);
      },
      "a remembrance tree placed from its link": async () => {
        await page.goto(`${BASE}/games/wedding/sample/design?place=remembrance`);
        await ready(page);
        await page.getByRole("button", { name: "Done", exact: true }).first().waitFor({ timeout: 30000 });
        await landTall(page);
        await tapMap(page, 0.5, 0.45);
        await page.getByRole("button", { name: /^Undo: / }).first().waitFor({ timeout: 15000 });
      },
    }))
      await check(`sample design: ${name} leaves the land as large as it was, with Undo there and once it has gone`, page, async () => {
        await page.goto(`${BASE}/games/wedding/sample/design`);
        await ready(page);
        const before = await landTall(page);
        await way();
        const withUndo = await landTall(page);
        await page.getByRole("button", { name: /^Undo: / }).first().waitFor({ state: "hidden", timeout: 30000 });
        const after = await landTall(page);
        must(Math.abs(withUndo - before) <= 3 && Math.abs(after - before) <= 3, `the land was ${before} px tall, ${withUndo} with Undo there, and ${after} once it had gone`);
      });
    await check("sample design: a window made narrower while a tool is on has the land and its zoom row in view once the tool is done", page, async () => {
      const was = page.viewportSize();
      try {
        await page.setViewportSize({ width: 1440, height: 768 });
        await page.goto(`${BASE}/games/wedding/sample/design`);
        await ready(page);
        await landTall(page);
        await moreTool(page, "A line");
        await page.setViewportSize({ width: 1024, height: 768 });
        await landTall(page);
        await press(page, page.getByRole("button", { name: "Done", exact: true }).first());
        await landTall(page);
        const ends = await zoomEnds(page);
        must(ends <= 768, `after Done the zoom row ends at ${ends} px of 768`);
      } finally {
        await page.setViewportSize(was);
      }
    });
    // (the same read: a notice that came during a drag took the map from 600 px to 493 under the hand)
    await check("sample design: what comes above the land during a drag leaves the land's size alone until it is let go", page, async () => {
      await page.goto(`${BASE}/games/wedding/sample/design`);
      await ready(page);
      const before = await landTall(page);
      const box = await mapSvg(page).boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      try {
        await page.mouse.move(box.x + box.width / 2 + 20, box.y + box.height / 2 + 6, { steps: 4 });
        // as tall as a notice with its button
        await page.evaluate(() => {
          const notice = document.createElement("div");
          notice.style.height = "120px";
          document.querySelector(".wr-shell-head").after(notice);
        });
        const during = await landTall(page);
        must(during === before, `the land went from ${before} px to ${during} under the hand`);
      } finally {
        await page.mouse.up();
      }
      const after = await landTall(page);
      must(after < before - 40, `let go, the land is ${after} px tall, ${before} before the notice: it did not make room for it`);
    });
    // (the same read: with the whole frame of the design broken, the switch lay over the last word of the page that says so)
    await check("sample design: when the design breaks, the switch stands clear of the page that says so, and still leads out", page, async () => {
      await page.goto(`${BASE}/games/wedding/sample/elders`);
      await ready(page);
      // the stages' line looks for where it is in the list of stages: that look fails, so the frame itself breaks
      await page.evaluate(() => {
        const real = Array.prototype.findIndex;
        Array.prototype.findIndex = function (...a) {
          if (this[0]?.id === "beginning" || this.some?.((s) => s?.id === "design" && s?.title)) throw new Error("broken for the check");
          return real.apply(this, a);
        };
        window.__mend = () => void (Array.prototype.findIndex = real);
      });
      await press(page, page.getByRole("navigation", { name: "Stages of the rite" }).getByRole("link", { name: "The design", exact: true }));
      await until(async () => (await page.locator(".wr-shell").count()) === 0 && (await page.locator("#main-content h1").count()) > 0, 30000, "the page that says the design broke");
      const over = await page.evaluate(() => {
        const title = document.createRange();
        title.selectNodeContents(document.querySelector("#main-content h1"));
        const t = title.getBoundingClientRect();
        return Array.from(document.querySelectorAll(".wr-sample-bar button")).filter((b) => { const r = b.getBoundingClientRect(); return r.left < t.right && r.right > t.left && r.top < t.bottom && r.bottom > t.top; }).map((b) => b.textContent.trim());
      });
      must(!over.length, `the title lies under ${over.join(", ")}`);
      await page.evaluate(() => window.__mend());
      await press(page, page.getByRole("group", { name: "See the sample wedding as" }).getByRole("button", { name: "A household", exact: true }));
      await page.waitForURL(/invitation\?as=household$/);
      await waitText(page, "You are here for The Lindqvist family", 30000);
      page.__errors.length = 0; // the break was the check's own
    });
    // (the read of PR 112: Enter on Next left the focus on nothing, and the next Tab began the page again)
    await check("sample design: leaving by the line, coming back by the pills and changing eyes by the switch each keep the keyboard's place", page, async () => {
      const nav = page.getByRole("navigation", { name: "Stages of the rite" });
      const lands = async (loc, url, want, what) => {
        await loc.focus();
        await page.keyboard.press("Enter");
        await page.waitForURL(url);
        await until(async () => want.test(await focusedText(page)), 30000, what).catch(async () => { throw new Error(`${what}: it is on ${await focusedText(page)}`); });
      };
      await page.goto(`${BASE}/games/wedding/sample/design`);
      await ready(page);
      await lands(nav.getByRole("link", { name: /^Next/ }), /\/sample\/elders$/, /^H1 /, "after Next the focus is not on the elders' name");
      await lands(nav.getByRole("link", { name: "The design", exact: true }), /\/sample\/design$/, /^H1 The design/, "after the design's pill the focus is not on the design's name");
      await press(page, nav.getByRole("button", { name: "All the stages" }));
      await lands(nav.getByRole("link", { name: "The circle", exact: true }), /\/sample\/circle$/, /^H1 /, "after a stage in the list the focus is not on its name");
      await page.goto(`${BASE}/games/wedding/sample/design`);
      await ready(page);
      const eyes = page.getByRole("group", { name: "See the sample wedding as" });
      await lands(eyes.getByRole("button", { name: "A household", exact: true }), /\/sample\/invitation\?as=household$/, /^BUTTON A household/, "after the switch the focus is not on the switch");
      // it stands outside the view it switches, so a view that breaks leaves it
      must((await page.locator(".wr-shell").getByRole("group", { name: "See the sample wedding as" }).count()) === 0, "the switch is drawn inside the view it switches");
      await lands(eyes.getByRole("button", { name: "The couple", exact: true }), /\/sample\/design$/, /^BUTTON The couple/, "back at the couple the focus is not on the switch");
    });
    // (the read of PR 112: the window made smaller and back while A line was on kept the smaller map, 453 px to 430)
    await check("sample design: the window made smaller and back while a tool is on leaves the land as large as it was", page, async () => {
      const was = page.viewportSize();
      try {
        await page.goto(`${BASE}/games/wedding/sample/design`);
        await ready(page);
        const before = await landTall(page);
        await moreTool(page, "A line");
        const withTool = await landTall(page);
        must(Math.abs(withTool - before) <= 1, `the land went from ${before} px to ${withTool} when a tool was taken up`);
        await page.setViewportSize({ width: was.width, height: was.height - 60 });
        await landTall(page);
        await page.setViewportSize(was);
        const back = await landTall(page);
        await press(page, page.getByRole("button", { name: "Done", exact: true }).first());
        must((await toolOn(page)) === "Select a thing", `after Done the tool on is ${await toolOn(page)}`);
        const after = await landTall(page);
        must(Math.abs(back - before) <= 3 && Math.abs(after - before) <= 3, `the land was ${before} px tall, ${back} once the window was back, and ${after} after Done`);
      } finally {
        await page.setViewportSize(was);
      }
    });
    // the Names box sat 8 px above its row (ME-13, ViewControls)
    await check("sample design: the Names box sits on the middle of its row in the bar above the map", page, async () => {
      await page.goto(`${BASE}/games/wedding/sample/design`);
      await ready(page);
      const bar = page.getByRole("group", { name: "How the map looks" }).first();
      await bar.waitFor({ timeout: 30000 });
      const d = await bar.evaluate((g) => {
        const mid = (el) => { const r = el.getBoundingClientRect(); return r.top + r.height / 2; };
        const box = g.querySelector('input[type="checkbox"]');
        // its row: the buttons beside it on the same line of the bar (the bar wraps on a narrower screen), the nearest first
        const lb = box.closest("label").getBoundingClientRect();
        const mate = Array.from(g.querySelectorAll("button")).filter((b) => { const r = b.getBoundingClientRect(); return r.bottom > lb.top && r.top < lb.bottom; }).sort((p, q) => Math.abs(p.getBoundingClientRect().left - lb.left) - Math.abs(q.getBoundingClientRect().left - lb.left))[0];
        return { box: Math.round(mid(box) - mid(mate)), word: Math.round(mid(box.closest("label").querySelector(".wr-check-text")) - mid(mate)), mate: mate.textContent.trim() };
      });
      must(Math.abs(d.box) <= 2 && Math.abs(d.word) <= 2, `the Names box is ${d.box} px and its word ${d.word} px off the middle of ${d.mate}, beside it`);
    });
  }
  // "Walk through a sample" opens on one screen: what this is, whose it is, and the three ways to look, then the design (R-36)
  await check("sample: the bare address opens on a welcome that names the couple and the three ways to look, and goes on to the design", page, async () => {
    page.__errors.length = 0;
    await page.goto(`${BASE}/games/wedding/sample`);
    await ready(page);
    const h1 = page.locator("#main-content h1").first();
    await h1.waitFor({ timeout: 30000 });
    const said = (await mainText(page)).replace(/\s+/g, " ");
    must(/Sarah/.test(await h1.innerText()) && /John/.test(await h1.innerText()), `the welcome's name is "${await h1.innerText()}"`);
    must(/Nothing (you do )?here is saved|Nothing you do is saved/i.test(said), "the welcome does not say nothing is saved");
    for (const [name, end] of [["Open the design", "/sample/design"], ["See it as a household", "/sample/invitation?as=household"], ["See it as an elder", "/sample/elders?as=elder"]]) {
      const a = page.getByRole("link", { name, exact: true });
      must((await a.count()) === 1, `no link "${name}"`);
      must(((await a.getAttribute("href")) ?? "").endsWith(end), `"${name}" goes to ${await a.getAttribute("href")}`);
    }
    if (page.__phone) await noSideways(page);
    await axeScan(page, "/games/wedding/sample", width);
    await press(page, page.getByRole("link", { name: "Open the design", exact: true }));
    await page.waitForURL(/\/sample\/design$/);
    await page.locator("[data-design-map]").first().waitFor({ timeout: 30000 });
    // a view named in the address still opens on that view's own page, with no welcome in front of it
    await page.goto(`${BASE}/games/wedding/sample?as=household`);
    await ready(page);
    await waitText(page, "You are here for The Lindqvist family", 30000);
    must(!page.__errors.length, `console errors: ${page.__errors.join(" | ").slice(0, 400)}`);
  });

  // a map drawn zoomed to the walk (a window on the land) keeps the keyboard to what it shows. Every thing whose middle is
  // in sight is in the keyboard's order (focused, it becomes the map's one Tab stop), and none wholly outside is; the Tab
  // stop the page starts with, and Home, are things whose middle is in sight; and every stop the arrow keys reach has a
  // part in sight. (CP-F2, the closing proof: "Area, the family grove" took Tab outside the window on the household's day;
  // the read of PR 101: a 30 m swale outside the window, with only the foot of its focus ring in sight, still took Tab and
  // Home, and on a phone, whose day map is wider than its box, an alder and a goumi drawn in the side margins could not be
  // reached)
  for (const path of page.__phone ? ["day?as=household", "invitation?as=household", "living?as=household"] : ["day?as=household", "eve", "elders", "invitation?as=household", "circle?as=household", "living?as=household"]) {
    await check(`sample ${path}: a map's keyboard reaches what it shows and nothing outside it: its Tab stop, Home, the arrow keys and every thing in sight`, page, async () => {
      await page.goto(`${BASE}/games/wedding/sample/${path}`);
      await ready(page);
      const maps = page.locator("svg.wr-map:has(g[data-hit][tabindex='0'])");
      await maps.first().waitFor({ timeout: 30000 });
      // what has focus now: its middle in sight, any part in sight
      const where = () =>
        page.evaluate(() => {
          const a = document.activeElement;
          const svg = a?.closest("svg.wr-map");
          if (!a || !svg) return { off: "focus left the map" };
          const r = a.getBoundingClientRect();
          const w = svg.getBoundingClientRect();
          const x = r.left + r.width / 2;
          const y = r.top + r.height / 2;
          return { name: a.getAttribute("aria-label")?.slice(0, 50) ?? a.tagName, part: r.right > w.left + 1 && r.left < w.right - 1 && r.bottom > w.top + 1 && r.top < w.bottom - 1, middle: x > w.left && x < w.right && y > w.top && y < w.bottom };
        });
      const wrong = [];
      const note = (s) => !wrong.includes(s) && wrong.push(s);
      for (let m = 0; m < (await maps.count()); m++) {
        const map = maps.nth(m);
        await map.scrollIntoViewIfNeeded();
        const stop = map.locator("g[data-hit][tabindex='0']").first();
        await stop.focus();
        const first = await where();
        if (!first.middle) note(`the Tab stop: ${first.name}`);
        await page.keyboard.press("Home");
        const home = await where();
        if (!home.off && !home.middle) note(`Home: ${home.name}`);
        for (const keys of [["ArrowRight", "ArrowDown"], ["ArrowLeft", "ArrowUp"], ["ArrowDown", "ArrowLeft"], ["ArrowUp", "ArrowRight"]]) {
          await stop.focus();
          for (let i = 0; i < 8; i++) {
            await page.keyboard.press(keys[i % 2]);
            const at = await where();
            if (at.off) break;
            if (!at.part) note(`an arrow key: ${at.name}`);
          }
        }
        // each thing on the map, focused: in sight it takes the Tab stop, wholly outside it never does
        const each = await map.evaluate(async (svg) => {
          const tick = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
          const w = svg.getBoundingClientRect();
          const out = [];
          for (const g of Array.from(svg.querySelectorAll("g[data-hit]"))) {
            const r = g.getBoundingClientRect();
            if (!(r.width > 0 && r.height > 0)) continue;
            const x = r.left + r.width / 2;
            const y = r.top + r.height / 2;
            const seen = x > w.left + 2 && x < w.right - 2 && y > w.top + 2 && y < w.bottom - 2;
            const away = !(r.right > w.left && r.left < w.right && r.bottom > w.top && r.top < w.bottom);
            if (!seen && !away) continue;
            g.focus({ preventScroll: true });
            await tick();
            const taken = g.getAttribute("tabindex") === "0";
            if (seen && !taken) out.push(`in sight, out of the keyboard's order: ${g.getAttribute("aria-label")?.slice(0, 50)}`);
            if (away && taken) out.push(`outside the window, in the keyboard's order: ${g.getAttribute("aria-label")?.slice(0, 50)}`);
          }
          return out;
        });
        for (const s of each) note(s);
      }
      must(!wrong.length, wrong.join("; "));
      await arrowsReachAll(page, path);
    });
  }
  await check("sample design: every thing in sight on the design's map is come to with the arrow keys alone, from any other", page, async () => {
    await page.goto(`${BASE}/games/wedding/sample/design`);
    await ready(page);
    await arrowsReachAll(page, "design");
  });

  if (!page.__phone) {
    // Ctrl+P on a page that is not the print pack prints what is read, never the editing chrome (CP-F13, the closing proof:
    // the tools, the fields and a palette cut mid-word were printed)
    for (const path of ["design", "elders?as=elder", "invitation?as=household"]) {
      await check(`sample ${path}: printed, the page shows no button, field or tab, only what is read`, page, async () => {
        // at a printed page's width: Letter, less half an inch each side
        const size = page.viewportSize();
        await page.setViewportSize({ width: 720, height: 900 });
        await page.goto(`${BASE}/games/wedding/sample/${path}`);
        await ready(page);
        await page.emulateMedia({ media: "print" });
        try {
          const shown = await page.evaluate(() =>
            Array.from(document.querySelectorAll("#main-content button, #main-content a.wr-btn, #main-content input, #main-content select, #main-content textarea, #main-content [role=tab]"))
              .filter((el) => !el.closest("svg") && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden")
              .map((el) => (el.getAttribute("aria-label") || el.textContent || el.getAttribute("placeholder") || el.tagName).trim().replace(/\s+/g, " ").slice(0, 30)),
          );
          must(!shown.length, `printed, the page shows ${shown.length}: ${[...new Set(shown)].slice(0, 12).join("; ")}`);
        } finally {
          await page.emulateMedia({ media: "screen" });
          if (size) await page.setViewportSize(size);
        }
      });
    }

    // the print pack on paper, at the narrower page (A4's width) and the shorter one (Letter's height), less the 12 mm
    // margins: each page of cards fits a page and takes as many as fit, the eve checklist is never split, and the line that
    // ends who stands where never heads a page of its own (CP-F11, the closing proof: "8 to a page" printed 4 to 6, the
    // eve checklist split, and "No email address..." headed page 4)
    await check("sample print pack: each page of cards fits a sheet of paper and takes every card that fits, the eve checklist stays whole, and no line is left to head a page", page, async () => {
      const size = page.viewportSize();
      const mm = 96 / 25.4;
      await page.setViewportSize({ width: Math.floor((210 - 24) * mm), height: 900 });
      await page.goto(`${BASE}/games/wedding/sample/print`);
      await ready(page);
      await page.emulateMedia({ media: "print" });
      try {
        await page.locator(".wp-cardpage").first().waitFor({ timeout: 30000 });
        const H = (279.4 - 24) * mm;
        const r = await page.evaluate((H) => {
          const pages = Array.from(document.querySelectorAll(".wp-cardpage"));
          const head = document.getElementById("wp-cards-h");
          const gap = parseFloat(getComputedStyle(pages[0].parentElement).rowGap) || 0;
          const tall = (el) => el.getBoundingClientRect().height;
          const firstRow = (pg) => Math.max(...Array.from(pg.children).slice(0, 2).map(tall));
          const used = pages.map((pg, k) => tall(pg) + (k === 0 && head ? tall(head) + gap : 0));
          const over = used.map((u, k) => (u > H ? `page ${k + 1} of cards is ${Math.round(u)} px, a sheet holds ${Math.round(H)}` : "")).filter(Boolean);
          // a page that is not the last, with room left for the next page's first row
          const room = used.slice(0, -1).map((u, k) => (u + gap + firstRow(pages[k + 1]) <= H && pages[k].children.length < 8 ? `page ${k + 1} of cards has ${pages[k].children.length} cards and room for the next row` : "")).filter(Boolean);
          const eve = document.getElementById("wp-eve-h")?.closest(".wp-part");
          const foot = document.querySelector(".wp-foot");
          return {
            counts: pages.map((pg) => pg.children.length),
            over,
            room,
            eve: eve ? { whole: getComputedStyle(eve).breakInside, tall: Math.round(tall(eve)) } : null,
            foot: foot ? getComputedStyle(foot).breakBefore : null,
            says: head?.textContent ?? "",
          };
        }, H);
        must(!r.over.length && !r.room.length, `cards a page ${r.counts.join(", ")}: ${[...r.over, ...r.room].join("; ")}`);
        must(/up to 8 to a page/i.test(r.says), `the cards' heading promises "${r.says}", but pages hold ${r.counts.join(", ")}`);
        must(r.eve && r.eve.whole === "avoid" && r.eve.tall <= H, `the eve checklist can be split across pages (break-inside ${r.eve?.whole}, ${r.eve?.tall} px tall)`);
        must(r.foot === "avoid", `the line under who stands where can head a page of its own (break-before ${r.foot})`);
      } finally {
        await page.emulateMedia({ media: "screen" });
        if (size) await page.setViewportSize(size);
      }
    });

    // the pack's map: no number sits on the gate or its name, so the way in and every spot can be read (CP-F12, the closing
    // proof: spot 1 lay under the gate's marker and 44 under "The gate")
    await check("sample print pack: on the map no number covers the gate or its name", page, async () => {
      await page.goto(`${BASE}/games/wedding/sample/print`);
      await ready(page);
      const gate = page.locator(".wp-mapbox [data-gate-name]").first();
      await gate.waitFor({ timeout: 30000 });
      const hits = await gate.evaluate((g) => {
        const svg = g.closest("svg");
        const boxes = Array.from(g.children).map((el) => el.getBoundingClientRect());
        const hit = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
        return Array.from(svg.querySelectorAll("g"))
          .filter((d) => !d.closest("[data-gate-name]") && d.children.length === 2 && d.children[0].tagName === "circle" && d.children[1].tagName === "text")
          .filter((d) => boxes.some((b) => hit(d.children[0].getBoundingClientRect(), b)))
          .map((d) => d.children[1].textContent);
      });
      must(!hits.length, `numbers over the gate or its name: ${hits.join(", ")}`);
    });
  }

  // the design stage's code holds the partners' own words, so only a partner's page ever fetches it
  for (const [path, who, ahead] of [
    ["day?as=household", "household", ["FestivitiesStage", "LivingStage"]],
    ["elders?as=elder", "elder", []],
  ]) {
    // the page the check is about is its own, so a failure's screenshot is of that page
    const { page: hh } = await person(opts, `sample-${label}-${who}-code`);
    try {
      await check(`sample ${who}: the page never fetches the design stage's code`, hh, async () => {
        await hh.goto(`${BASE}/games/wedding/sample/${path}`);
        await ready(hh);
        if (ahead.length) {
          // a household's day sits between the festivities and the living map: once both are fetched ahead, the fetching ahead is over
          await codeSettled(hh, ahead);
        } else {
          // an elder has one stage and nothing next to fetch, so nothing fetched can prove that the look ahead ran. The next
          // best: an idle moment asked for after the page's own has come (the app asked for its idle moment first, when the
          // page was up, and idle moments come in the order asked), then nothing on the way. Bounded, and loud if never idle
          const idle = await hh.evaluate(
            () =>
              new Promise((done) => {
                const t = setTimeout(() => done(false), 30000);
                (window.requestIdleCallback ?? setTimeout)(() => {
                  clearTimeout(t);
                  done(true);
                });
              }),
          );
          must(idle, "the elder's page had no idle moment in 30 s, so its look ahead never ran");
          await codeSettled(hh, ["EldersStage"]);
        }
        must(!hh.__code.asked.includes("DesignStage"), `the ${who}'s page fetched the design stage's code (asked: ${[...new Set(hh.__code.asked)].join(", ")})`);
      });
    } finally {
      await hh.context().close().catch(() => {});
    }
  }
  // and a partner's page still fetches it ahead from any stage, so the design opens at once: from the story, which is not
  // next to the design, only the host's own choice of the design fetches it
  {
    const { page: pp } = await person(opts, `sample-${label}-partner-code`);
    try {
      await check("sample partner: a page not next to the design still fetches the design stage's code ahead", pp, async () => {
        await pp.goto(`${BASE}/games/wedding/sample/story`);
        await ready(pp);
        await codeSettled(pp, ["DesignStage"]);
      });
    } finally {
      await pp.context().close().catch(() => {});
    }
  }
  if (page.__phone) {
    await check("a tap on the crowded map shows a name callout", page, async () => {
      await page.goto(`${BASE}/games/wedding/sample/eve`);
      await ready(page);
      const map = page.locator('svg[aria-label^="The land from above"]').first();
      await map.waitFor();
      await map.evaluate((e) => e.scrollIntoView({ block: "center" }));
      const hits = map.locator("[data-hit]:not([data-hit^='pin:'])");
      await hits.first().waitFor({ state: "attached" });
      must((await hits.count()) > 20, `the sample's map holds only ${await hits.count()} things: it is not crowded`);
      const spot = await hits.nth(Math.floor((await hits.count()) / 2)).evaluate((g) => {
        const c = g.querySelector("circle, ellipse, rect, path") ?? g;
        const r = c.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      });
      await page.touchscreen.tap(spot.x, spot.y);
      const callout = map.locator(".wr-callout");
      await callout.waitFor({ timeout: 3000 });
      must((await callout.innerText().catch(() => "")) !== "" || (await callout.locator("text").count()) > 0, "the callout has no words");
      const said = (await callout.locator("text").allTextContents()).join(" ").trim();
      must(said.length > 2, `the callout says "${said}"`);
    });
  }
  await page.context().close();
}

/**
 * The first page of a wedding guesses nobody's word: both start empty, the vow's first line waits for them, and Begin
 * pressed too early sends nothing and goes to the first word that is missing, with its own sentence there. Makes no design.
 */
async function emptyWords(page) {
  let sent = 0;
  const count = (r) => r.method() === "POST" && /\/api\/w$/.test(new URL(r.url()).pathname) && sent++;
  page.on("request", count);
  try {
    await page.goto(`${BASE}/w/new?way=wedding`);
    const you = page.getByRole("group", { name: "You are" });
    const them = page.getByRole("group", { name: "Your beloved is" });
    await you.waitFor();
    for (const row of [you, them]) must((await row.locator('button[aria-pressed="true"]').count()) === 0, `a word is already chosen: ${await row.innerText()}`);
    must((await page.getByText("With you, my beautiful").count()) === 0, "the vow's first line is there before anyone chose a word");
    await page.getByText("Choose a word for each of you, and the first line you will say appears here.").waitFor();
    must(/Any pairing of the two words is at home here/.test(await mainText(page)), "the page no longer says that any pairing is at home here");
    await beginReady(page, /^Begin, and invite/);
    const begin = page.getByRole("button", { name: /^Begin, and invite/ });
    const tooEarly = async (row, says) => {
      await press(page, begin);
      await until(() => row.evaluate((g) => g === document.activeElement), 5000, `the focus on "${says}"`);
      await row.getByText(says, { exact: true }).waitFor();
      const at = await row.evaluate((g) => ({ top: g.getBoundingClientRect().top, bottom: g.getBoundingClientRect().bottom, bar: document.querySelector("header")?.getBoundingClientRect().bottom ?? 0, h: innerHeight }));
      must(at.top >= at.bar && at.bottom <= at.h, `the row that is missing is not in sight: ${JSON.stringify(at)}`);
      // the focus is on the row, not on one of its words: a second Enter chooses nothing
      await page.keyboard.press("Enter");
      must((await row.locator('button[aria-pressed="true"]').count()) === 0, "a second Enter chose a word");
    };
    await tooEarly(you, "Choose the word you are called by.");
    await press(page, wordOf(page, "You are", "Goddess"));
    must((await you.getByText("Choose the word you are called by.").count()) === 0, "the sentence stays after the word was chosen");
    await tooEarly(them, "Choose the word for your beloved.");
    await axeScan(page, "/w/new with a word missing", page.viewportSize().width);
    if (page.__phone) await noSideways(page);
    await press(page, wordOf(page, "Your beloved is", "Goddess"));
    await page.getByText("With you, my beautiful Goddess, I could create a Space of Love to last forever.").waitFor();
    must((await page.locator('[aria-invalid="true"]').count()) === 0, "a word still counts as missing after both were chosen");
    must(sent === 0, `a wedding was sent ${sent} times with a word missing`);
  } finally {
    page.off("request", count);
  }
}

/* ================================================== wedding X (the spine) */

async function weddingX() {
  const A = await person(DESK, "X-a");
  const pa = A.page;
  let made;
  await check("a new wedding: both words start empty, the vow waits for them, and Begin too early goes to the first word that is missing and sends nothing", pa, () => emptyWords(pa));
  await check("couple setup: pick God and Goddess, give names, see a private link and an invite link", pa, async () => {
    made = await createWedding(pa, { a: "God", b: "Goddess", nameA: "Asha", nameB: "Ben" });
    must(/\/w#[A-Za-z0-9_-]{20,}$/.test(made.mine), `private link looks wrong: ${made.mine}`);
    must(/\/w#[A-Za-z0-9_-]{20,}$/.test(made.invite), `invite link looks wrong: ${made.invite}`);
    must(made.mine !== made.invite, "the two links are the same");
    must(made.sid && made.sid.length === 10, `sid was "${made.sid}"`);
  });
  if (!made) return null;
  const sid = made.sid;

  // 2. the second partner, from another browser
  const B = await person(DESK, "X-b");
  const pb = B.page;
  await check("the second partner opens the invite link and lands inside the wedding as seat b", pb, async () => {
    await pb.goto(made.invite);
    // the second partner's first visit opens on the story, with a welcome
    await pb.waitForURL(/\/w\/[^/#]+\/story$/);
    await ready(pb);
    await waitText(pb, "You are here as Ben", 8000);
    await waitText(pb, "Ben, you are inside your wedding now.", 4000);
    must(!pb.url().includes("#"), "the partner's address kept the key");
    // a beloved who joined through the invitation was never shown their own link: the first screen offers it, and only Done, it is kept closes it
    must(await keepLink(pb, 15000), "the invited partner is not shown their private link on the first screen");
    const cookies = await B.ctx.cookies();
    must(cookies.some((c) => c.name === `mpe_w_${sidOf(pb)}`), "no session cookie for this wedding");
  });
  // the card that offers the books' layout has the longest label of any pill in a two column card: 34 capital letters
  await check("the Start from the layout in the books card keeps every word inside its pill at desktop, tablet, phone and small phone widths", pb, async () => {
    await goStage(pb, "design");
    const books = pb.getByRole("button", { name: "Start from the layout in the books" });
    await books.waitFor();
    const was = pb.viewportSize();
    try {
      for (const [w, h] of [[1280, 800], [1024, 800], [820, 1000], [768, 1000], [390, 800], [360, 740], [320, 700]]) {
        await pb.setViewportSize({ width: w, height: h });
        await pb.waitForTimeout(250);
        // every pill on the screen, and then this one by name
        await noClippedLabels(pb, `${w}px the books layout card`);
        const m = await books.evaluate((b) => ({ over: b.scrollWidth - b.clientWidth, w: b.getBoundingClientRect().width, h: b.getBoundingClientRect().height }));
        must(m.over <= 1, `at ${w}px the books layout button is ${m.w}px wide and its words run ${m.over}px past it`);
        must(m.h < 120, `at ${w}px the books layout button has grown ${Math.round(m.h)}px tall`);
      }
    } finally {
      await pb.setViewportSize(was);
    }
  });
  // The first partner is still in the page that made the wedding (never reloaded), moving by the in-page links.
  await check("one partner starts from the books' layout; the other sees the trees within 6 seconds", pa, async () => {
    await goStage(pb, "design");
    await pb.getByRole("button", { name: "Start from the layout in the books" }).waitFor();
    await press(pa, (await stageNav(pa)).getByRole("link", { name: "The design", exact: true }));
    await pa.waitForURL(/\/design$/);
    must(!pa.url().includes("#"), "the first partner's address kept the key");
    await startFromBooks(pa);
    await pb.getByRole("group", { name: "See the design as" }).waitFor({ timeout: 6000 });
    await showList(pb);
    await waitText(pb, "the family cedar", 6000);
  });
  let startedAt = null;
  await check("a land just started stands still on the screen", pa, async () => {
    startedAt = await landTall(pa);
  });
  await check("the books' layout: every thing in sight on the design's map is come to with the arrow keys alone, from any other", pa, () => arrowsReachAll(pa, "design"));
  await check("moving between stages by the in-page links keeps what was just done (the design stays started)", pa, async () => {
    // from the design on a wide screen the stages are one line, and its list opens first (ME-13)
    await press(pa, (await stageNav(pa)).getByRole("link", { name: "The elders", exact: true }));
    await pa.waitForURL(/\/elders$/);
    await ready(pa);
    await press(pa, (await stageNav(pa)).getByRole("link", { name: "The design", exact: true }));
    await pa.waitForURL(/\/design$/);
    await ready(pa);
    await pa.waitForTimeout(800);
    must((await pa.getByRole("button", { name: "Start from the layout in the books" }).count()) === 0, "back on the design, the screen offers to start from the books' layout again, though the layout is already there");
  });
  await pa.reload(); // a full load clears the stale seed the check above leaves behind
  await ready(pa);
  await check("a land just started is as large as it is on every later visit: it is measured when it begins, not only when the page opens", pa, async () => {
    const later = await landTall(pa);
    must(Math.abs(startedAt - later) <= 3, `the land was ${startedAt} px tall when it was started and ${later} px after a reload`);
  });
  await check("a rename in the list view shows on the other partner's screen within 6 seconds", pa, async () => {
    // 30 s, not 10: on a starved runner the List button needed up to 10 s to be ready to click after a reload (measured at 6 to 12 times CPU throttle)
    await pa.getByRole("group", { name: "See the design as" }).getByRole("button", { name: "List", exact: true }).click({ timeout: 30000 });
    await pa.getByRole("button", { name: /^Edit / }).first().waitFor({ timeout: 30000 });
    await press(pa, pa.getByRole("button", { name: "Edit the family cedar" }));
    const field = pa.getByLabel("What we call it", { exact: true });
    await field.fill("the grandmother cedar");
    await field.press("Enter");
    await waitText(pb, "the grandmother cedar", 6000);
    must((await pb.getByRole("button", { name: "Edit the family cedar" }).count()) === 0, "the old name is still showing on the other screen");
  });

  // 3. elders
  const E =await person(DESK, "X-elder");
  const pe = E.page;
  let elderLink;
  await check("elders: the couple copies the elder link from the elders stage", pa, async () => {
    await goStage(pa, "elders");
    elderLink = await pa.getByLabel("Link for your elders", { exact: true }).inputValue();
    must(/\/w#[A-Za-z0-9_-]{20,}$/.test(elderLink), `elder link looks wrong: ${elderLink}`);
  });
  await check("elders: a third browser opens it and pins a suggestion with the form", pe, async () => {
    await pe.goto(elderLink);
    await pe.waitForURL(/\/w\/[^/]+\/elders#/);
    await ready(pe);
    await waitText(pe, "ask for your eyes", 8000);
    const option = await pe.locator("select option").evaluateAll((os) => os.map((o) => o.textContent).find((t) => /grandmother cedar/.test(t ?? "")));
    must(option, "the renamed tree is not among the choices");
    await pe.getByLabel("Leave a thought about").selectOption({ label: option });
    await pe.getByLabel("Your name", { exact: true }).fill("Grandfather Tom");
    await pe.getByLabel("Your thought", { exact: true }).fill("Give the cedar more room to grow.");
    await pe.getByRole("button", { name: "Leave this with them" }).click();
    await waitText(pe, "Your thought has been left with them.", 8000);
  });
  await check("elders: the couple sees it, takes it up and marks the design blessed", pa, async () => {
    // elders is a slow-pace stage (every 15 seconds), so allow a full cycle
    await waitText(pa, "Give the cedar more room to grow.", 20000);
    await pa.getByRole("button", { name: "Take it up" }).click();
    await waitText(pa, "Taken up", 5000);
    await pa.getByRole("button", { name: "Our elders have blessed this design" }).click();
    await waitText(pa, "Marked as blessed", 5000);
  });

  // 4. invitations
  const PRAISE1 = "We admire the walnut tree you planted by your gate.";
  const PRAISE2 = "We admire the warm bread you carry to every neighbour.";
  const links = {};
  await check("invitations: the couple adds two households with different praise", pa, async () => {
    await goStage(pa, "visiting");
    links.h1 = await addHousehold(pa, "The Lindqvist family", PRAISE1, true);
    links.h2 = await addHousehold(pa, "Grandma Marta", PRAISE2, false);
    must(links.h1 !== links.h2, "both households got the same link");
  });
  const H1 = await person(DESK, "X-h1");
  const H2 = await person(DESK, "X-h2");
  const h1 = H1.page;
  const h2 = H2.page;
  const open = async (page, link) => {
    await page.goto(link);
    await page.waitForURL(/\/w\/[^/]+\/invitation#/);
    await ready(page);
  };
  await check("invitations: household one sees its own praise and never the other's", h1, async () => {
    await open(h1, links.h1);
    await waitText(h1, "walnut tree you planted by your gate", 8000);
    await waitText(h1, "For The Lindqvist family", 4000);
    await goStage(h1, "circle");
    const all = await text(h1);
    must(!/warm bread|Grandma Marta/.test(all), "the circle shows the other household");
    await goStage(h1, "invitation");
    const inv = await text(h1);
    must(!/warm bread|Grandma Marta/.test(inv), "the invitation shows the other household");
    must((await h1.content()).indexOf("warm bread") < 0, "the other praise is somewhere in the page source");
  });
  {
    // household one's own link in a new browser, on the invitation alone: the circle's code can only come from that page's
    // look ahead (which runs once, at the page's first idle moment), so once it has come, and nothing is on the way,
    // everything the page fetched ahead is in the list. A page loaded again in the same browser is no good for this: its
    // code comes from the browser's cache, and Playwright reported those loads in only 1 of 3 runs measured
    const fresh = await person(DESK, "X-h1-fresh");
    try {
      await check("invitations: household one's invitation page never fetches the design stage's code", fresh.page, async () => {
        await open(fresh.page, links.h1);
        await until(() => fresh.page.__code.asked.includes("CircleStage") && fresh.page.__code.open.size === 0, 30000, () => `the invitation page to fetch the circle ahead (asked by then: ${[...new Set(fresh.page.__code.asked)].join(", ")})`);
        must(!fresh.page.__code.asked.includes("DesignStage"), `household one's page fetched the design stage's code (asked: ${[...new Set(fresh.page.__code.asked)].join(", ")})`);
      });
    } finally {
      await fresh.ctx.close().catch(() => {});
    }
  }
  await check("invitations: household two sees its own praise and never the other's", h2, async () => {
    await open(h2, links.h2);
    await waitText(h2, "warm bread you carry to every neighbour", 8000);
    await waitText(h2, "For Grandma Marta", 4000);
    await goStage(h2, "circle");
    const all = await text(h2);
    must(!/walnut tree|Lindqvist/.test(all), "the circle shows the other household");
    await goStage(h2, "invitation");
    const inv = await text(h2);
    must(!/walnut tree|Lindqvist/.test(inv), "the invitation shows the other household");
    must((await h2.content()).indexOf("walnut tree") < 0, "the other praise is somewhere in the page source");
  });

  // 4b. who is coming: asked once the day has a date, on each household's own invitation, and read by the couple alone
  const soon = new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10);
  const comingOf = async () => (await viewOf(A.ctx, sid)).circle.households.map((h) => h.coming?.people);
  await check("who is coming: before the day has a date nobody is asked, and the couple's list says how the question begins", pa, async () => {
    await goStage(h1, "invitation");
    await waitText(h1, "The day is not set yet.", 8000);
    must((await replySlip(h1).count()) === 0, "a household is asked whether it will be there on a day that has no date");
    await goStage(pa, "visiting");
    const sum = pa.locator('[data-coming-sum="no-date"]');
    await sum.waitFor();
    must(/every invitation asks who is coming/.test(await sum.innerText()), `the couple's list says "${await sum.innerText()}"`);
    must(((await sum.getByRole("link", { name: "Set the day", exact: true }).getAttribute("href")) ?? "").endsWith("/day"), "Set the day does not go to the day");
    const r = await A.ctx.request.post(`${BASE}/api/w/do`, { data: { step: "day.set", date: soon }, headers: { ...FRESH, "X-Wedding": sid } });
    must(r.ok(), `the day could not be set (${r.status()})`);
  });
  await check("who is coming: household one is asked before any gift, answers with no gift chosen, and the answer is there after a reload", h1, async () => {
    await goStage(h1, "invitation");
    const slip = replySlip(h1);
    await slip.waitFor({ timeout: 15000 });
    const order = await h1.evaluate(() => {
      const top = (el) => el.getBoundingClientRect().top;
      const map = document.querySelector('section[aria-label="The land"]');
      return [top(document.querySelector("#main-content h1")), top(document.querySelector("section[data-coming]")), top(map)];
    });
    must(order[0] < order[1] && order[1] < order[2], `the question does not stand between the day and the land: ${order}`);
    must(/Only the two of us see your answer, and you can change it until the day\./.test(await slip.innerText()), "the slip does not say who sees the answer");
    await sayComing(h1, 5);
    must(/We will look for 5 of you at the gate\./.test(await slip.innerText()), "the couple's own line does not name the number");
    must((await comingOf())[0] === 5, `the server holds ${JSON.stringify(await comingOf())}`);
    must((await viewOf(H1.ctx, sidOf(h1))).circle.claims.every((c) => !c.mine), "answering made a gift");
    await goStage(h1, "invitation");
    await until(async () => (await slip.getAttribute("data-coming")) === "5", 8000, "the answer after a reload");
    await axeScan(h1, "X household /invitation, answered", 1280);
  });
  await check("who is coming: a save that fails says so, keeps the answer, and goes through on Try again, by keyboard too", h1, async () => {
    const slip = replySlip(h1);
    const fail = (route) => route.abort("connectionfailed");
    await h1.route("**/api/w/do", fail);
    try {
      await press(h1, slip.getByRole("button", { name: "One fewer", exact: true }));
      await slip.getByRole("alert").getByText("That did not save. The answer is still here.").waitFor({ timeout: 8000 });
      must((await slip.locator("output").innerText()) === "4" && !/Saved\./.test(await slip.innerText()), "the slip says it saved what it could not");
    } finally {
      await h1.unroute("**/api/w/do", fail);
    }
    // the button goes as the save begins: the keyboard that pressed it stands on the answer, and nowhere else
    await slip.getByRole("button", { name: "Try again", exact: true }).press("Enter");
    await until(async () => (await comingOf())[0] === 4, 8000, "the answer to be kept on Try again");
    must((await h1.evaluate(() => document.activeElement?.textContent)) === "Yes, gladly", `after Try again the keyboard stands on "${await h1.evaluate(() => (document.activeElement?.textContent ?? "").slice(0, 40))}"`);
    await waitNoText(h1, "That did not save.", 5000);
  });
  await check("who is coming: household two cannot come, and never learns what household one said; nor does the elder", h2, async () => {
    await goStage(h2, "invitation");
    await sayComing(h2, 0);
    must(/Thank you for telling us\./.test(await replySlip(h2).innerText()), "a no is not thanked for");
    const own = await viewOf(H2.ctx, sidOf(h2));
    must(own.circle.households.length === 1 && own.circle.households[0].coming.people === 0, `household two is sent ${JSON.stringify(own.circle.households)}`);
    must(!JSON.stringify(own).includes('"people":4'), "household two's view carries household one's answer");
    const theirs = await (await E.ctx.request.get(`${BASE}/api/w/me`, { headers: { ...FRESH, "X-Wedding": sidOf(pe) } })).text();
    must(!/"coming"|"people"/.test(theirs), "the elder's view carries an answer");
    // neither may answer for the other household
    const one = (await viewOf(H1.ctx, sidOf(h1))).householdId;
    for (const [ctx, s, who] of [[H2.ctx, sidOf(h2), "household two"], [E.ctx, sidOf(pe), "the elder"]]) {
      const r = await ctx.request.post(`${BASE}/api/w/do`, { data: { step: "household.coming", id: one, people: 1 }, headers: { ...FRESH, "X-Wedding": s } });
      must(r.status() === 403, `${who} answering for household one got ${r.status()}`);
    }
  });
  await check("who is coming: the couple reads each answer beside its household and one line that adds them up, and writes down what household two told them at the door", pa, async () => {
    await goStage(pa, "visiting");
    const beside = (name) => pa.getByRole("article", { name }).locator("[data-coming-beside]").innerText();
    must((await beside("The Lindqvist family")) === "4 people are coming" && (await beside("Grandma Marta")) === "Cannot come", `the list says "${await beside("The Lindqvist family")}" and "${await beside("Grandma Marta")}"`);
    const sum = pa.locator("[data-coming-sum]");
    const line = async () => (await sum.innerText()).replace(/\s+/g, " ");
    must(/4 people from 1 household 1 cannot come\. Every household has answered\./.test(await line()), `the sum says "${await line()}"`);
    await axeScan(pa, "X /visiting with answers", 1280);
    await press(pa, pa.getByRole("button", { name: "Praise, wish and link for Grandma Marta", exact: true }));
    await pa.getByRole("heading", { level: 1, name: "Grandma Marta" }).waitFor();
    await sayComing(pa, 1);
    await press(pa, pa.getByRole("button", { name: "Back to all households", exact: true }));
    await sum.waitFor();
    must(/5 people from 2 households Every household has answered\./.test(await line()), `after the door the sum says "${await line()}"`);
    await goStage(h2, "invitation");
    await until(async () => (await replySlip(h2).getAttribute("data-coming")) === "1", 8000, "household two to read what was written down for it");
  });
  await check("who is coming: whoever moves the day is told the households are asked again, and they are", pa, async () => {
    await goStage(pa, "day");
    await press(pa, pa.getByRole("button", { name: "Change the day", exact: true }));
    await pa.locator("[data-if-moved]").waitFor();
    const later = new Date(Date.now() + 74 * 86400000).toISOString().slice(0, 10);
    await pa.getByLabel("The day", { exact: true }).fill(later);
    await press(pa, pa.getByRole("button", { name: "Keep this day", exact: true }));
    await pa.getByRole("button", { name: "Change the day", exact: true }).waitFor({ timeout: 6000 });
    await goStage(h1, "invitation");
    await waitText(h1, "The day has moved since you answered, so we ask again.", 8000);
    must((await replySlip(h1).getAttribute("data-coming")) === "unsaid", "the earlier answer still stands for another day");
    await goStage(pa, "visiting");
    must(/0 people so far 2 households have not said yet\./.test((await pa.locator("[data-coming-sum]").innerText()).replace(/\s+/g, " ")), "the sum still counts answers for a day that has moved");
    // a yes finds its number again
    await press(h1, replySlip(h1).getByRole("button", { name: "Yes, gladly", exact: true }));
    await until(async () => (await comingOf())[0] === 4, 8000, "a yes to the new day with the number they said before");
  });
  await check("who is coming: a press on a page that still shows the earlier day is never read as a yes to the new one, and the slip asks again", h1, async () => {
    const was = (await viewOf(A.ctx, sid)).day.date;
    const move = async (date) => {
      const r = await A.ctx.request.post(`${BASE}/api/w/do`, { data: { step: "day.set", date }, headers: { ...FRESH, "X-Wedding": sid } });
      must(r.ok(), `the day could not be moved (${r.status()})`);
    };
    // this phone is behind: what it asks for goes unanswered while the day moves
    const behind = (route) => route.abort("connectionfailed");
    await h1.route("**/api/w/me*", behind);
    try {
      await move(new Date(Date.now() + 81 * 86400000).toISOString().slice(0, 10));
      await press(h1, replySlip(h1).getByRole("button", { name: "One more", exact: true }));
      await waitText(h1, "The day has moved since you answered, so we ask again.", 8000);
      must((await replySlip(h1).getAttribute("data-coming")) === "unsaid", "the slip shows an answer to a day this household was never asked about");
      const kept = (await viewOf(A.ctx, sid)).circle.households[0].coming;
      must(kept.people === 5 && kept.day === was, `the couple is sent ${JSON.stringify(kept)}, and the household had read ${was}`);
    } finally {
      await h1.unroute("**/api/w/me*", behind);
      await move(was);
    }
    await until(async () => (await replySlip(h1).getAttribute("data-coming")) === "5", 15000, "what they said to stand again once the day is back");
  });

  // 5. claims
  // a fence row is named by the side of the land it lies on, which changes with every design's shape: find it, and use whatever it is called
  let fenceRow = "the birches along the";
  let apple = "the apple by the garden"; // the circle's first open apple, found by the first claim
  await check("claims: household one claims a single tree and part of a fence row", h1, async () => {
    await goStage(h1, "circle");
    apple = await pickApple(h1);
    await claim(h1, apple, { name: "Rosa Lindqvist", email: "rosa.lindqvist@example.org", many: 1 });
    await goStage(h1, "circle");
    // the circle fills in a moment after the page opens: wait for a row along a fence, whatever it holds and wherever it lies
    await h1.locator('details[data-gift-fold="fence"]').waitFor({ timeout: 15000 });
    await openGiftFolds(h1);
    const rows = h1.getByRole("link", { name: /along the [\w -]+ fence/ });
    await rows.first().waitFor({ timeout: 15000 });
    const names = await rows.evaluateAll((as) => as.map((a) => (a.getAttribute("aria-label") ?? a.textContent ?? "").replace(/\s+/g, " ").trim()));
    must(names.length > 0, "the circle offers no row along a fence");
    // a string matches as a case-insensitive substring: the row's own label, the way the page says it
    fenceRow = names[0].match(/^.*?along the [\w -]+ fence(, \w+ end)?/)?.[0] ?? names[0];
    await claim(h1, fenceRow, { name: "Rosa Lindqvist", many: 3 });
    await waitText(h1, "You are bringing this", 3000);
  });
  await check("claims: the couple's circle shows both, with the household's full name", pa, async () => {
    await goStage(pa, "circle");
    // the gifts sit in folded places: the "Coming" filter opens the places that have something coming
    await press(pa, pa.getByRole("button", { name: /^Coming/ }));
    // a place folds shut when the filter changes after it was drawn: open each place that has something coming
    const places = pa.locator("details[data-place]:not([open]) > summary").filter({ hasText: /[1-9]\d* of \d+ gifts? coming/ });
    while (await places.count()) await press(pa, places.first());
    // the circle refreshes every 15 seconds
    const appleCard = pa.getByRole("article", { name: apple });
    const birch = pa.getByRole("article", { name: fenceRow });
    await until(async () => /Rosa Lindqvist/.test(await appleCard.innerText()) && /Rosa Lindqvist/.test(await birch.innerText()), 20000, "Rosa Lindqvist on both gifts");
    must(/brings 3/.test(await birch.innerText()), `the row claim should say "brings 3": ${await birch.innerText()}`);
  });
  await check("claims: household two sees the tree as taken, with at most a first name, and no email anywhere", h2, async () => {
    await h2.goto(h2.url().replace(/\/invitation.*/, "/circle") + new URL(h2.url()).hash);
    await ready(h2);
    await openGift(h2, apple);
    await h2.getByRole("heading", { name: "Who is bringing this" }).waitFor();
    const t = await text(h2);
    must(/Someone is bringing this one/.test(t), "the tree is not shown as taken");
    must(/Rosa/.test(t), "no first name shown at all");
    must(!/Lindqvist/.test(t), "the full name leaked");
    must(!t.includes("@"), "an at sign (an email address?) is on the page");
    must(!/rosa\.lindqvist/i.test(await h2.content()), "the email is in the page source");
    // the whole API view as household two sees it
    const view = await (await H2.ctx.request.get(`${BASE}/api/w/me`, { headers: { ...FRESH, "X-Wedding": sidOf(h2) } })).text();
    must(!/rosa\.lindqvist|@example\.org/i.test(view), "household two's view carries the email");
  });
  await check("claims: the elder's view carries no household names, praise or emails", pe, async () => {
    const view = await (await E.ctx.request.get(`${BASE}/api/w/me`, { headers: { ...FRESH, "X-Wedding": sidOf(pe) } })).text();
    must(!/Lindqvist|Marta|walnut|warm bread|rosa\./i.test(view), "the elder's view carries circle data");
  });

  // 5b. Our words: two parts each, from two browsers, private to the two partners
  const OUR = {
    a: { you: "Ben, you are the reason the mulberry gets planted at all.", land: "Land, I will walk you in every season and learn the mulberry hours." },
    b: { life: "To the bees and the hens and the mulberry birds: you are welcome here.", god: "However I name you, be with Asha and with this mulberry land." },
  };
  const OUR_TITLE = { you: "To each other", land: "To the land", life: "To the life we will tend here", god: "To God, as we see God" };
  const seatPage = { a: pa, b: pb };
  const seatCtx = { a: A.ctx, b: B.ctx };
  const seatName = { a: "Asha", b: "Ben" };
  for (const seat of ["a", "b"]) {
    await check(`our words: ${seatName[seat]} writes two parts, and they are kept`, seatPage[seat], async () => {
      const pg = seatPage[seat];
      await goStage(pg, "words");
      for (const [part, words] of Object.entries(OUR[seat])) {
        // a part with nothing in it is one line until someone wants to write in it
        const box = pg.getByRole("textbox", { name: OUR_TITLE[part], exact: true });
        if (!(await box.count())) await press(pg, pg.locator(`[data-part="${part}"]`).getByRole("button", { name: /^Write this/ }));
        await box.fill(words);
      }
      await until(
        async () => {
          // each partner's link has its own session id
          const v = await (await seatCtx[seat].request.get(`${BASE}/api/w/me`, { headers: { ...FRESH, "X-Wedding": sidOf(pg) } })).json();
          const kept = v.plan.couple.seats[seat].vows ?? {};
          return Object.entries(OUR[seat]).every(([p, w]) => kept[p] === w);
        },
        8000,
        "the words to be kept on the server when typing rests",
      );
    });
  }
  for (const seat of ["a", "b"]) {
    const them = seat === "a" ? "b" : "a";
    await check(`our words: ${seatName[seat]} reads ${seatName[them]}'s words, and cannot edit them`, seatPage[seat], async () => {
      const pg = seatPage[seat];
      await goStage(pg, "words");
      await pg.getByRole("heading", { name: `${seatName[them]}'s words` }).waitFor();
      const t = await mainText(pg);
      for (const w of Object.values(OUR[them])) must(t.includes(w), `the other partner's words are not shown: "${w}"`);
      const boxes = await pg.getByRole("textbox").evaluateAll((els) => els.map((e) => e.value));
      for (const w of Object.values(OUR[them])) must(!boxes.includes(w), "the other partner's words sit in a box you can type in");
      for (const w of Object.values(OUR[seat])) must(boxes.includes(w), `your own words did not come back after a reload: "${w}"`);
    });
  }
  // the rite: Asha (a) tells the land, Ben (b) sets the crown and may add something that Asha does not know of
  const RITE = { a: "Thank you for walking the mulberry rows with us. Now may it grow.", b: "Yes, I see the mulberry shade already.", asks: "Aunt Mulberry Jones", adds: "A white mulberry by the well, for the birds." };
  const line = (pg, id) => pg.locator(`[data-line="${id}"]`);
  const riteOf = async (seat, of) => (await (await seatCtx[seat].request.get(`${BASE}/api/w/me`, { headers: { ...FRESH, "X-Wedding": sidOf(seatPage[seat]) } })).json()).plan.couple.seats[of].rite ?? {};
  await check("the rite: every line stands ready in the order of the day, and only your own can be said another way", pa, async () => {
    await goStage(pa, "words");
    const ids = await pa.locator("[data-line]").evaluateAll((els) => els.map((e) => e.dataset.line));
    const want = ["a-inspired", "ask-see", "b-see", "ask-like", "b-like", "ask-crown", "b-crown", "ask-who", "a-child", "ask-task", "a-task", "ask-strength", "a-strength", "ask-love", "a-love", "a-thanks", "a-creatures", "a-everyone", "b-mothers", "b-together", "a-dreams"];
    must(ids.join() === want.join(), `the lines stand as ${ids.join(", ")}`);
    const own = await pa.locator("[data-line]:has(button)").evaluateAll((els) => els.map((e) => e.dataset.line));
    must(own.length === 9 && own.every((id) => id.startsWith("a-")), `Asha can change ${own.join(", ")}`);
  });
  await check("the rite: a line said another way is kept when typing rests, Ben reads it, and emptied it is the given line again", pa, async () => {
    const thanks = line(pa, "a-thanks");
    const given = await thanks.locator(".wrt-line").innerText();
    await press(pa, thanks.getByRole("button", { name: /^Say it my way/ }));
    const box = thanks.getByRole("textbox");
    must((await box.inputValue()) === given, "the field does not start with the given line");
    must(await box.evaluate((e) => e === document.activeElement), "the cursor is not in the field");
    await box.fill(RITE.a);
    await until(async () => (await riteOf("a", "a")).lines?.thanks === RITE.a, 8000, "the line to be kept when typing rests");
    await press(pa, thanks.getByRole("button", { name: "Done", exact: true }));
    await until(async () => (await thanks.locator(".wrt-line").innerText()) === RITE.a, 4000, "the line as Asha says it");
    await until(async () => /^BUTTON Change it/.test(await focusedText(pa)), 4000, "the focus back on the line's own button");
    await goStage(pb, "words");
    must((await line(pb, "a-thanks").innerText()).includes(RITE.a), "Ben does not read Asha's line");
    must((await line(pb, "a-thanks").getByRole("button").count()) === 0, "Ben is offered to change Asha's line");
    const wish = line(pa, "a-creatures");
    const was = await wish.locator(".wrt-line").innerText();
    await press(pa, wish.getByRole("button", { name: /^Say it my way/ }));
    await wish.getByRole("textbox").fill("Every bird is welcome.");
    await until(async () => (await riteOf("a", "a")).lines?.creatures === "Every bird is welcome.", 8000, "the second line to be kept");
    await wish.getByRole("textbox").fill("");
    await press(pa, wish.getByRole("button", { name: "Done", exact: true }));
    await until(async () => (await wish.locator(".wrt-line").count()) === 1 && (await wish.locator(".wrt-line").innerText()) === was, 6000, "the given line again");
    must((await riteOf("a", "a")).lines?.creatures === undefined, "an emptied line is still kept on the server");
  });
  await check("the rite: a line typed while the phone has no signal waits, through another page and back, and is sent once the signal is", pa, async () => {
    const child = line(pa, "a-child");
    const OFFLINE = "I am the child of two gardeners.";
    await press(pa, child.getByRole("button", { name: /^Say it my way/ }));
    await A.ctx.setOffline(true);
    try {
      await child.getByRole("textbox").fill(OFFLINE);
      await press(pa, child.getByRole("button", { name: "Done", exact: true }));
      await until(async () => /did not save/.test(await child.innerText()), 8000, "word that the line did not save");
      must((await child.getByRole("textbox").inputValue()) === OFFLINE, "the field lost what was typed");
      // the browser has every page's code by now, so the next page opens without a line too
      await press(pa, pa.getByRole("navigation", { name: "Stages of the rite" }).getByRole("link", { name: "The eve", exact: true }));
      await pa.waitForURL(/\/eve$/);
    } finally {
      await A.ctx.setOffline(false);
    }
    await pa.goBack();
    await until(async () => (await child.getByRole("textbox").inputValue().catch(() => "")) === OFFLINE, 8000, "the words in their field again");
    await until(async () => (await riteOf("a", "a")).lines?.child === OFFLINE, 8000, "the words to be sent once the signal is back");
    await press(pa, child.getByRole("button", { name: "Back to the given line", exact: true }));
    await until(async () => (await riteOf("a", "a")).lines?.child === undefined, 8000, "the given line again");
    // what failed without a line is what this check asked for
    pa.__errors.length = 0;
  });
  await check("the rite: Ben names who asks and adds a surprise; Asha is told only that there is one, on the page, on the paper and from the server", pb, async () => {
    await goStage(pb, "words");
    await press(pb, pb.getByRole("button", { name: "Name who asks", exact: true }));
    await pb.getByRole("textbox", { name: "Who asks for Ben's family?" }).fill(RITE.asks);
    await press(pb, pb.getByRole("button", { name: "Done", exact: true }));
    await waitText(pb, `${RITE.asks} asks you`, 8000);
    const see = line(pb, "b-see");
    await press(pb, see.getByRole("button", { name: /^Say it my way/ }));
    await see.getByRole("textbox").fill(RITE.b);
    await press(pb, see.getByRole("button", { name: "Done", exact: true }));
    await press(pb, pb.getByRole("button", { name: "Add something of my own", exact: true }));
    await pb.getByRole("textbox", { name: "What will you add to the land?" }).fill(RITE.adds);
    await press(pb, pb.locator("[data-surprise]").getByRole("button", { name: "Done", exact: true }));
    await until(async () => (await riteOf("b", "b")).adds === RITE.adds, 8000, "the surprise to be kept");
    await goStage(pa, "words");
    await waitText(pa, "Here Ben adds something to the land. It is a surprise", 8000);
    must((await mainText(pa)).includes(RITE.b), "Asha does not read Ben's line");
    const mine = await riteOf("a", "b");
    must(mine.hasAdds === true && mine.adds === undefined, `Asha is sent ${JSON.stringify(mine)}`);
    for (const p of ["/api/w/me", "/api/w/export", "/api/w/download"]) {
      const body = await (await A.ctx.request.get(`${BASE}${p}`, { headers: { ...FRESH, "X-Wedding": sidOf(pa) } })).body();
      must(!body.includes(RITE.adds), `Asha's ${p} carries the surprise`);
    }
    await goStage(pa, "print");
    await pa.locator("#wp-speech-h").waitFor();
    must(!(await pa.content()).includes(RITE.adds), "Asha's paper carries the surprise");
    must(/Here Ben adds something to the land/.test(await pa.locator("section[aria-labelledby=wp-speech-h]").innerText()), "Asha's paper does not say that there is a surprise");
    await goStage(pb, "print");
    await pb.locator("#wp-speech-h").waitFor();
    must((await pb.locator("section[aria-labelledby=wp-speech-h]").innerText()).includes(RITE.adds), "Ben's own paper does not carry the surprise");
    must(!(await pb.locator("section[aria-labelledby=wp-asks-h]").innerText()).includes(RITE.adds), "a card for the ones who ask gives the surprise away");
  });
  await check("our words: no household or elder page, page source or API view carries any of them", h1, async () => {
    const everything = [...Object.values(OUR).flatMap((o) => Object.values(o)), ...Object.values(RITE)];
    const hit = (str) => everything.find((w) => str.includes(w)) ?? (/mulberry/i.test(str) ? "mulberry" : null);
    for (const [who, pg, c, stage] of [
      ["household one", h1, H1.ctx, "words"],
      ["household one", h1, H1.ctx, "day"],
      ["household two", h2, H2.ctx, "circle"],
      ["the elder", pe, E.ctx, "elders"],
    ]) {
      await goStage(pg, stage);
      const src = await pg.content();
      must(!hit(src), `${who} /${stage}: the page source holds "${hit(src)}"`);
      const shown = await text(pg);
      must(!hit(shown), `${who} /${stage}: the page shows "${hit(shown)}"`);
      for (const p of ["/api/w/me", "/api/w/export", "/api/w/links"]) {
        const body = await (await c.request.get(`${BASE}${p}`, { headers: { ...FRESH, "X-Wedding": sidOf(pg) } })).text();
        must(!hit(body), `${who}: ${p} carries "${hit(body)}"`);
      }
    }
  });

  // 5c. the books' teachings, and what the couple keep for themselves
  const MET = "We met at a seed swap in March, and neither of us let go of the last packet of lilac.";
  const KIN_NAME = "Great-aunt Zofia Brandt";
  const LINE = "I keep one quiet line under the mulberry, only for us.";
  const CHILD_LINE = "A ribbon on the windowsill, kept for the first welcome.";
  const mine = (page) => viewOf(A.ctx, sidOf(page));
  await check("welcoming a child: its cards stay hidden on the living map until the teaching is on", pa, async () => {
    await goStage(pa, "living");
    await pa.getByRole("heading", { name: "Coming around again" }).waitFor();
    must((await pa.locator("[data-child-cards]").count()) === 0, "the child cards show before the teaching is on");
    must(!/The day a child was first welcomed in thought|Welcoming a child/.test(await mainText(pa)), "the living map names welcoming a child before the teaching is on");
  });
  await check("the first night and remembrance, from the conditions page: each opens, tells its two ways, and keeps with the wedding", pa, async () => {
    await goStage(pa, "conditions");
    const more = pa.getByRole("heading", { name: "More from the books, if they call to you" });
    await more.waitFor();
    // the first night on the land: the books' house at dawn, or the app's own shelter that same evening
    const night = pa.getByRole("button", { name: /^The first night on the land/ });
    await press(pa, night);
    const panel = pa.locator("#more-first-night");
    await press(pa, panel.getByRole("button", { name: "A shelter that evening", exact: true }));
    const told = panel.getByRole("status");
    must(/a few friends can raise a simple shelter/.test(await told.innerText()), "the shelter that evening is not told");
    must(!/In the books/.test(await told.innerText()), "the shelter that evening is said to be the books' own");
    await press(pa, panel.getByRole("button", { name: "A house and a table", exact: true }));
    must(/In the books, you have spent two nights apart/.test(await told.innerText()), "the house at dawn is not told");
    const keepNight = pa.locator("#more-first-night").getByRole("checkbox", { name: "Keep this with your wedding" });
    await keepNight.click();
    await until(() => keepNight.isChecked(), 8000, "the first night to be kept");
    // remembrance, with its line about the law
    await press(pa, pa.getByRole("button", { name: /^Remembering those who have gone/ }));
    must(/allowed where you live|law/i.test(await pa.locator("#more-remembrance").innerText()), "remembrance has no word of what the place allows");
    const keepRem = pa.locator("#more-remembrance").getByRole("checkbox", { name: "Keep this with your wedding" });
    await keepRem.click();
    await until(() => keepRem.isChecked(), 8000, "remembrance to be kept");
    await until(async () => {
      const v = await mine(pa);
      return v.couple?.addons?.["first-night"] && v.couple?.addons?.remembrance;
    }, 8000, "both teachings on the server");
    await axeScan(pa, "X conditions with the teachings open", 1280);
  });
  await check("the first night, remembrance and a tree for each child now show on the living map, and the child cards come with the tree", pa, async () => {
    await goStage(pa, "conditions");
    await press(pa, pa.getByRole("button", { name: /^A tree for each child/ }));
    const keepChild = pa.locator("#more-child-tree").getByRole("checkbox", { name: "Keep this with your wedding" });
    await keepChild.click();
    await until(() => keepChild.isChecked(), 8000, "the child tree teaching to be kept");
    await goStage(pa, "living");
    // the first night folds as a details box: its summary is the line to open it
    await pa.locator("summary", { hasText: /^The first night on the land/ }).waitFor();
    await pa.getByRole("button", { name: /^Remembering those who have gone/ }).waitFor();
    await pa.locator("[data-child-cards]").waitFor();
    await axeScan(pa, "X living with the teachings on", 1280);
  });
  await check("story: what is typed is kept as it is typed, and is still there after a reload without ever leaving the field", pa, async () => {
    await goStage(pa, "story");
    const field = pa.getByLabel("In a few lines, if you like", { exact: true });
    const TYPED = "We met where the road bends, and the field was ours before we were.";
    await field.fill(TYPED); // no blur: the cursor stays in the field
    await until(async () => (await mine(pa)).plan.couple.howWeMet === TYPED, 8000, "the story to be kept while the cursor is still in the field");
    await pa.reload();
    await ready(pa);
    await until(async () => (await field.inputValue()) === TYPED, 6000, "the typed story to be in the field after the reload");
  });
  await check("how we met, a child's welcome, one line to my beloved, and the kin: written by the couple and kept", pa, async () => {
    await goStage(pa, "story");
    await pa.getByLabel("In a few lines, if you like", { exact: true }).fill(MET);
    await pa.getByLabel("In a few lines, if you like", { exact: true }).blur();
    await until(async () => (await mine(pa)).plan.couple.howWeMet === MET, 8000, "how we met to be kept");
    await goStage(pa, "living");
    // one line to my beloved, private
    await press(pa, pa.getByRole("button", { name: /^Seeing my beloved/ }));
    await pa.getByLabel(/^One line to my beloved/).fill(LINE);
    await press(pa, pa.getByRole("button", { name: "Keep it, just for the two of us", exact: true }));
    await until(async () => (await mine(pa)).after.journal.some((j) => j.private && j.text === LINE), 8000, "the private line");
    // a note on a child card
    await press(pa, pa.getByRole("button", { name: /^The day a child was first welcomed in thought/ }));
    const form = pa.locator("[data-card=first-day]");
    await form.getByLabel(/^A line to go with it/).fill(CHILD_LINE);
    await press(pa, form.getByRole("button", { name: "Keep a note, just for the two of us", exact: true }));
    await waitText(pa, "Kept. Only the two of you will ever see it.", 6000);
    await until(async () => (await mine(pa)).after.journal.some((j) => j.text.includes(CHILD_LINE)), 8000, "the child note");
    // the kin
    const kin = pa.locator("section[aria-labelledby=kin-title]");
    await kin.getByLabel("A name", { exact: true }).fill(KIN_NAME);
    await press(pa, kin.getByRole("button", { name: "Add to our kin", exact: true }));
    await until(async () => ((await mine(pa)).after.kin ?? []).some((k) => k.name === KIN_NAME), 8000, "the kin");
  });
  // 5d. the love story: "Choosing each other" is now "Our love story", and "Human Design and Gene Keys" is its own card
  const HANDS = { a: "A little spoon carved from cedar, still smelling of the wood.", b: "A pressed bunch of lilac, tied with red thread." };
  await check("the love story: its six parts are there, and a second card holds Human Design and Gene Keys", pa, async () => {
    await goStage(pa, "story");
    const card = pa.locator("[data-love-story]");
    await card.waitFor();
    await card.getByRole("heading", { name: "Our love story", level: 2 }).waitFor();
    for (const h of ["Our story, in time", "How we met", "What our hands made", "Our first days together", "The day we both knew", "Our story in our own words"]) {
      await card.getByRole("heading", { name: h, exact: true }).waitFor({ timeout: 4000 }).catch(() => { throw new Error(`the love story has no heading "${h}"`); });
    }
    must((await card.getByLabel("In a few lines, if you like", { exact: true }).count()) === 1, 'the field "In a few lines, if you like" moved');
    await pa.locator("[data-love-charts]").getByRole("heading", { name: "Human Design and Gene Keys", level: 2 }).waitFor();
  });
  for (const seat of ["a", "b"]) {
    await check(`the love story: ${seatName[seat]} writes what their hands made, and the other partner reads it`, seatPage[seat], async () => {
      const pg = seatPage[seat];
      await goStage(pg, "story");
      await pg.getByLabel("What my hands made for you", { exact: true }).fill(HANDS[seat]);
      await until(async () => (await viewOf(seatCtx[seat], sidOf(pg))).plan.couple.love?.hands?.[seat] === HANDS[seat], 8000, "the line to be kept as it is typed");
    });
  }
  for (const seat of ["a", "b"]) {
    const them = seat === "a" ? "b" : "a";
    await check(`the love story: ${seatName[seat]} reads what ${seatName[them]}'s hands made, and cannot edit it`, seatPage[seat], async () => {
      const pg = seatPage[seat];
      await goStage(pg, "story");
      const card = pg.locator("[data-love-story]");
      await card.waitFor();
      await until(async () => (await card.innerText()).includes(HANDS[them]), 10000, `${HANDS[them]} to show`);
      const boxes = await card.getByRole("textbox").evaluateAll((els) => els.map((e) => e.value));
      must(!boxes.includes(HANDS[them]), "the other partner's line sits in a box you can type in");
      must(boxes.includes(HANDS[seat]), "your own line did not come back after the reload");
      await until(async () => (await card.locator("[data-love-timeline]").innerText()).includes(HANDS[them]) && (await card.locator("[data-love-timeline]").innerText()).includes(HANDS[seat]), 8000, "the timeline to hold both lines");
    });
  }
  await check("the love story: one partner keeps birth details (the bundled town search), and a chart shows; Change and Remove are there", pa, async () => {
    await goStage(pa, "story");
    const charts = pa.locator("[data-love-charts]");
    await charts.waitFor();
    const form = charts.locator("[data-birth-form]");
    await form.waitFor({ timeout: 15000 }); // the chart's own chunk loads on its own
    await form.getByLabel("Birth date", { exact: true }).fill("1984-03-12");
    await form.getByLabel("Birth time", { exact: true }).fill("07:30");
    const town = form.getByLabel("Birth town or city", { exact: true });
    await town.waitFor();
    await until(async () => (await town.getAttribute("placeholder")) === "Start typing, like Boulder", 15000, "the town list to load");
    await town.fill("Boulder");
    const first = form.getByRole("list", { name: "Matching towns" }).getByRole("button").first();
    await first.waitFor({ timeout: 8000 });
    await press(pa, first);
    await press(pa, form.getByRole("button", { name: "Save your birth details", exact: true }));
    // a time close to a change of line asks which window it was: take the first one
    const chart = charts.locator("[data-chart]").first();
    const choose = charts.locator("[data-birth-choose]");
    await chart.or(choose).first().waitFor({ timeout: 20000 });
    if (await choose.count()) await press(pa, choose.getByRole("button").first());
    await chart.waitFor({ timeout: 20000 });
    const said = await charts.innerText();
    must(/Gene Keys/.test(said) && /Human Design/.test(said), "the chart does not name Human Design and the Gene Keys");
    for (const b of ["Change your birth details", "Remove your birth details"]) await charts.getByRole("button", { name: b, exact: true }).waitFor();
    const v = await mine(pa);
    must(v.plan.couple.love?.birth?.a?.date === "1984-03-12" && v.plan.couple.love.birth.a.zone, "the server does not hold the birth details of the first partner");
    must(!v.plan.couple.love.birth.b, "the other partner's birth details were set by the first partner");
  });
  await check("the love story: the first partner is told the beloved has not added a birth date, and the beloved has only a form for their own", pb, async () => {
    await goStage(pa, "story");
    await until(async () => /Ben has not added a birth date/.test(await pa.locator("[data-love-charts]").innerText()), 15000, "the line that Ben has not added a birth date");
    await goStage(pb, "story");
    const charts = pb.locator("[data-love-charts]");
    await charts.waitFor();
    await charts.locator("[data-birth-form]").waitFor({ timeout: 15000 });
    must((await charts.locator("[data-birth-form]").count()) === 1, "the beloved is offered a form for more than their own details");
  });
  await check("the other partner reads the couple's private notes, and a household, a guest and an elder never do (API and pages)", pb, async () => {
    // an open guest link, made as the settings screen does it
    await goStage(pa, "settings");
    const open = pa.getByRole("checkbox", { name: /^An open link for guests/ });
    if (!(await open.isChecked())) {
      await open.click();
      await until(() => open.isChecked(), 8000, "the guest link to be on");
    }
    const links = await (await A.ctx.request.get(`${BASE}/api/w/links`, { headers: { ...FRESH, "X-Wedding": sid } })).json();
    must(links.guest, "no guest link after switching it on");
    const G = await person(DESK, "X-guest");
    const opened_ = await G.ctx.request.post(`${BASE}/api/w/open`, { headers: FRESH, data: { key: links.guest } });
    must(opened_.ok(), `the guest link answered ${opened_.status()}`);
    const gsid = (await opened_.json()).sid;
    const theirs = async (c, s) => (await c.request.get(`${BASE}/api/w/me`, { headers: { ...FRESH, "X-Wedding": s } })).text();
    const bodies = [
      ["household one", await theirs(H1.ctx, sidOf(h1))],
      ["household two", await theirs(H2.ctx, sidOf(h2))],
      ["the elder", await theirs(E.ctx, sidOf(pe))],
      ["a guest", await theirs(G.ctx, gsid)],
    ];
    for (const [who, body] of bodies) {
      for (const secret of [MET, KIN_NAME, "Zofia", LINE, CHILD_LINE, "under the mulberry"]) must(!body.includes(secret), `"${secret}" is in ${who}'s view`);
      must(!/"(howWeMet|vows|rite|kin|love|birth)"\s*:/.test(body), `${who}'s view carries a private field: ${body.match(/.{20}"(howWeMet|vows|rite|kin|love|birth)"\s*:.{20}/)?.[0]}`);
      must(!body.includes('"emails"'), `${who}'s view carries emails`);
    }
    // the other partner sees what is kept for the two of them
    const theirOwn = await (await B.ctx.request.get(`${BASE}/api/w/me`, { headers: { ...FRESH, "X-Wedding": sidOf(pb) } })).text();
    for (const secret of [MET, KIN_NAME, LINE, CHILD_LINE]) must(theirOwn.includes(secret), `the other partner does not see "${secret}"`);
    // the pages a household and a guest can open say none of it either
    for (const [who, pg] of [["household one", h1], ["the elder", pe]]) {
      for (const stage of ["invitation", "circle", "festivities"].filter((s) => who !== "the elder" || s === "circle")) {
        await goStage(pg, stage).catch(() => {});
        const t = (await text(pg)) + (await pg.content());
        for (const secret of [MET, KIN_NAME, LINE, CHILD_LINE]) must(!t.includes(secret), `${who} /${stage}: the page holds "${secret}"`);
      }
    }
    await G.ctx.close();
  });

  await check("a delete that is waiting shows its banner on a stage other than Settings for the other partner, and cancelling takes it away", pb, async () => {
    const step = (s) => A.ctx.request.post(`${BASE}/api/w/do`, { data: s, headers: { ...FRESH, "X-Wedding": sid } });
    const ask = await step({ step: "delete.ask" });
    must(ask.ok(), `delete.ask answered ${ask.status()}`);
    try {
      await goStage(pb, "design");
      const banner = pb.locator("[data-delete-waiting]");
      await banner.waitFor({ timeout: 10000 });
      const said = await banner.innerText();
      must(/asked to delete this wedding/.test(said) && /Only the one who asked can cancel it/.test(said), `the banner says "${said.replace(/\s+/g, " ")}"`);
    } finally {
      must((await step({ step: "delete.cancel" })).ok(), "the delete could not be cancelled");
    }
    await goStage(pb, "design");
    must((await pb.locator("[data-delete-waiting]").count()) === 0, "the banner stays after the delete was cancelled");
  });

  // 6. the day: nobody follows a reader on a phone any more. The partners have a calm page, and each person has "Where your things go".
  await check("the day: the partners set a date, and their page is a calm one (when and where, what the day holds, Share locations, Print the pack, who reads, the order, after the day)", pa, async () => {
    await goStage(pa, "day");
    // with a date already set the fields stay shut until someone means to change them
    const change = pa.getByRole("button", { name: "Change the day", exact: true });
    if (await change.count()) await press(pa, change);
    const before = (await viewOf(A.ctx, sid)).day.date ?? null;
    await pa.getByLabel("The day", { exact: true }).fill("2027-05-14");
    await pa.waitForTimeout(600);
    must(((await viewOf(A.ctx, sid)).day.date ?? null) === before, "the date was sent before Keep this day was pressed");
    await press(pa, pa.getByRole("button", { name: "Keep this day", exact: true }));
    // the fields close once the answer is back, and then the new day stands there in words
    await change.waitFor({ timeout: 6000 });
    must((await pa.getByLabel("The day", { exact: true }).count()) === 0, "the date fields stay open after the day is kept");
    must(/May 14, 2027/.test(await pa.locator("#wd-when-words").innerText()), "the day that was kept is not on the page");
    await until(async () => change.evaluate((b) => b === document.activeElement), 4000, "focus back on Change the day");
    for (const h of ["When and where", "What the day holds", "Share locations", "After the day"]) await pa.getByRole("heading", { name: h, exact: true }).waitFor({ timeout: 5000 });
    must(await pa.getByRole("button", { name: "Share locations", exact: true }).isVisible(), "no Share locations button on the partners' day page");
    must(await pa.getByRole("link", { name: "Print the pack", exact: true }).isVisible(), "no Print the pack link on the partners' day page");
    await pa.locator("summary", { hasText: "The order of the telling" }).waitFor();
    await pa.getByRole("button", { name: "Close the day", exact: true }).waitFor();
    await pa.getByRole("link", { name: "Mark what was planted", exact: true }).waitFor();
    const holds = await pa.locator("[data-day-holds]").innerText();
    must(holds.indexOf("Asha tells the whole land") > 0 && holds.indexOf("Asha tells the whole land") < holds.indexOf("crowns Asha") && holds.indexOf("crowns Asha") < holds.indexOf("everyone plants at once"), "What the day holds is not told, crowned and only then planted");
    const t = await mainText(pa);
    for (const gone of ["Begin the speech", "Now our words", "Everyone plants now", "The land is planted", "Read this round", "Your turn"]) must(!t.includes(gone), `the partners' day page still says "${gone}"`);
    must((await pa.getByRole("region", { name: "The speech" }).count()) === 0, "a speech reader is on the partners' day page");
    await axeScan(pa, "X /day (the partners' page)", 1280);
  });
  await check("the day: while a save is on its way the form cannot be left or typed in, and what is shown is what was sent", pa, async () => {
    await goStage(pa, "day");
    const change = pa.getByRole("button", { name: "Change the day", exact: true });
    const keep = pa.getByRole("button", { name: "Keep this day", exact: true });
    const leave = pa.getByRole("button", { name: "Leave it as it was", exact: true });
    const place = pa.getByLabel("The name of the place", { exact: true });
    let sent = 0;
    const slow = async (route) => {
      sent++;
      await new Promise((r) => setTimeout(r, 1500));
      await route.continue().catch(() => {});
    };
    await press(pa, change);
    await place.fill("The slow meadow");
    await waitText(pa, "Not kept yet.", 3000);
    await pa.route("**/api/w/do", slow);
    try {
      await press(pa, keep);
      await waitText(pa, "Keeping it now.", 1000);
      must(await leave.isDisabled(), "Leave it as it was can be pressed while the day is being saved");
      must(await place.evaluate((e) => e.readOnly), "the place can be typed over while it is being saved");
      must(await keep.evaluate((b) => b === document.activeElement), "Keep this day lost the focus while saving");
      await pa.keyboard.press("Enter");
      await change.waitFor({ timeout: 6000 });
    } finally {
      await pa.unroute("**/api/w/do", slow);
    }
    must(sent === 1, `the day was sent ${sent} times`);
    must(/The slow meadow/.test(await pa.locator("#wd-when-words").innerText()), "the place that was kept is not on the page");
    must((await viewOf(A.ctx, sid)).day.placeName === "The slow meadow", "the place that was kept is not on the server");
  });
  await check("the day: a save that fails keeps what was typed, says so by the button and leaves the focus there; a draft waits while another page is looked at", pa, async () => {
    const date = pa.getByLabel("The day", { exact: true });
    const keep = pa.getByRole("button", { name: "Keep this day", exact: true });
    const before = (await viewOf(A.ctx, sid)).day.date;
    await press(pa, pa.getByRole("button", { name: "Change the day", exact: true }));
    await date.fill("2027-06-20");
    const fail = (route) => route.abort("connectionfailed");
    await pa.route("**/api/w/do", fail);
    try {
      await press(pa, keep);
      await waitText(pa, "That did not save.", 5000);
    } finally {
      await pa.unroute("**/api/w/do", fail);
    }
    must((await date.inputValue()) === "2027-06-20", "the typed date is gone after a save that failed");
    must(await keep.evaluate((b) => b === document.activeElement), "the focus is not on Keep this day after a save that failed");
    // in the page, as a person moves: to the print page and back
    await press(pa, pa.getByRole("link", { name: "Print the pack", exact: true }));
    await pa.waitForURL(/\/print/);
    await ready(pa);
    await pa.goBack();
    await pa.waitForURL(/\/day/);
    await date.waitFor({ timeout: 8000 });
    must((await date.inputValue()) === "2027-06-20", "the date that was typed did not wait for the person to come back");
    await waitText(pa, "Not kept yet.", 3000);
    must((await viewOf(A.ctx, sid)).day.date === before, "a date that was never kept reached the server");
    await press(pa, pa.getByRole("button", { name: "Leave it as it was", exact: true }));
    await pa.locator("#wd-when-words").waitFor();
    must(/May 14, 2027/.test(await pa.locator("#wd-when-words").innerText()), "Leave it as it was did not leave the day alone");
  });
  await check("the day: with no date the form stays open, and a press on Keep says what became of it", pa, async () => {
    const date = pa.getByLabel("The day", { exact: true });
    const time = pa.getByLabel("The time", { exact: true });
    const keep = pa.getByRole("button", { name: "Keep this day", exact: true });
    const said = pa.locator("[data-day-said]");
    await press(pa, pa.getByRole("button", { name: "Change the day", exact: true }));
    await date.fill("");
    await press(pa, keep);
    await until(async () => (await said.innerText()) === "Kept. There is no date now.", 5000, "the words that the date is gone");
    await time.fill("06:10");
    must(/^Not kept yet/.test(await said.innerText()), `after the next change the line says "${await said.innerText()}"`);
    await press(pa, keep);
    await until(async () => (await said.innerText()) === "Kept. Add the day when you know it.", 5000, "the words that the time is kept");
    must(await keep.evaluate((b) => b === document.activeElement), "the focus left Keep this day");
    // the day the checks below know, again
    await date.fill("2027-05-14");
    await press(pa, keep);
    await pa.getByRole("button", { name: "Change the day", exact: true }).waitFor({ timeout: 6000 });
  });
  // an open-link guest chooses one thing, through the API as the circle's own button would: setup for the checks below
  let guestSid = null;
  let G = null;
  const GUEST_NAME = "Ama Openlink";
  await check("an open-link guest chooses a thing, and their own day page shows only that: Where your things go, nobody else's", pa, async () => {
    const links = await (await A.ctx.request.get(`${BASE}/api/w/links`, { headers: { ...FRESH, "X-Wedding": sid } })).json();
    must(links.guest, "no guest link: the earlier check switches it on");
    G = await person(DESK, "X-guest-page");
    await G.page.goto(`${BASE}/w#${links.guest}`);
    await G.page.waitForURL(/\/w\/[^/]+\/[a-z]+/);
    await ready(G.page);
    guestSid = sidOf(G.page);
    const v = await viewOf(G.ctx, guestSid);
    const free = v.plan.items.find((i) => i.gift.open && i.when === "day" && i.at && !i.row && !v.circle.claims.some((c) => c.itemId === i.id));
    must(free, "no open gift is left for the guest to choose");
    const r = await G.ctx.request.post(`${BASE}/api/w/do`, { data: { step: "claim.add", itemId: free.id, qty: 1, name: GUEST_NAME }, headers: { ...FRESH, "X-Wedding": guestSid } });
    must(r.ok(), `the guest's claim answered ${r.status()}`);
    await goStage(G.page, "day");
    await G.page.getByRole("heading", { name: "Where your things go", level: 1 }).waitFor();
    must((await G.page.locator("[data-where-row]").count()) === 1, `the guest's page lists ${await G.page.locator("[data-where-row]").count()} things, not their one`);
    const shown = await text(G.page);
    must(!/Lindqvist|Rosa|Marta/.test(shown), "the guest's page names a household");
    const view = await (await G.ctx.request.get(`${BASE}/api/w/me`, { headers: { ...FRESH, "X-Wedding": guestSid } })).text();
    must(!/rosa\.lindqvist|@example\.org/i.test(view), "the guest's view carries a household's email");
  });
  await check("Share locations: the hosts see each person once, with how many things, a page to send and a link to copy, and the choice to let people see their own dot", pa, async () => {
    await A.ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(BASE).origin }).catch(() => {});
    await goStage(pa, "day");
    const sheet = await openShare(pa);
    const rows = sheet.locator("[data-person]");
    await rows.first().waitFor();
    const names = await rows.evaluateAll((rs) => rs.map((r) => (r.querySelector("p")?.innerText ?? "").split("·")[0].trim()));
    must(new Set(names).size === names.length, `a person is listed twice: ${JSON.stringify(names)}`);
    const lind = rows.filter({ hasText: "The Lindqvist family" });
    must((await lind.count()) === 1, `the Lindqvist family is listed ${await lind.count()} times: ${JSON.stringify(names)}`);
    must(/\b2 things\b/.test(await lind.innerText()), `the household that chose an apple and a row says "${(await lind.innerText()).replace(/\s+/g, " ")}"`);
    must(!names.some((n) => /Marta/.test(n)), "a household that chose nothing is listed");
    must(names.some((n) => n === GUEST_NAME), `the open-link guest is not listed: ${JSON.stringify(names)}`);
    for (const b of ["Send their page", "Copy their link"]) must((await lind.getByRole("button", { name: b, exact: true }).count()) === 1, `"${b}" is missing for the household`);
    await sheet.getByRole("switch", { name: "Show each person their own dot" }).waitFor();
    await press(pa, lind.getByRole("button", { name: "Copy their link", exact: true }));
    await waitText(pa, "Copied. Paste it into a message.", 4000);
    const copied = await pa.evaluate(() => navigator.clipboard.readText());
    const m = copied.match(/https?:\/\/\S+\/w\?to=day#[A-Za-z0-9_-]+/);
    must(m && m[0].split("#")[1] === links.h1.split("#")[1], `the copied link is "${copied}", not the household's own link with ?to=day`);
    await axeScan(pa, "X /day (Share locations open)", 1280);
    await closeShare(pa);
  });
  await check("a household's link with ?to=day opens straight on Where your things go: their spots numbered, the gate named, the walk in landmark words then meters", h1, async () => {
    await h1.goto(links.h1.replace("/w#", "/w?to=day#"));
    await h1.waitForURL(/\/w\/[^/]+\/day/);
    await ready(h1);
    await h1.getByRole("heading", { name: "Where your things go", level: 1 }).waitFor();
    const rows = h1.locator("[data-where-row]");
    await rows.first().waitFor();
    must((await rows.count()) === 2, `the household chose two things and its page lists ${await rows.count()}`);
    for (const r of await rows.all()) {
      const said = await r.innerText();
      must(/^\s*\d+\s*\n?\s*Spot \d+/.test(said) || /Spot \d+/.test(said), `a row does not say "Spot N": "${said.slice(0, 80)}"`);
      must((await r.locator("[data-walk]").count()) === 1 && (await r.locator("[data-meters]").innerText()).length > 3, "a row has no walk in words and then meters");
    }
    must((await h1.locator("[data-my-spot]").count()) >= 1, "no numbered gold spot is drawn on the map");
    must((await h1.locator("[data-gate-name]").count()) >= 1, "the gate is not named on the map");
    must(/Every walk begins at the gate\./.test(await mainText(h1)), "the page does not say that every walk begins at the gate");
    must(!/Grandma Marta|warm bread/.test((await text(h1)) + (await h1.content())), "the other household is on this household's page");
    await axeScan(h1, "X household /day (Where your things go)", 1280);
  });
  await check("a household that chose nothing yet: Where your things go says so, and links to the gifts", h2, async () => {
    await h2.goto(links.h2.replace("/w#", "/w?to=day#"));
    await h2.waitForURL(/\/w\/[^/]+\/day/);
    await ready(h2);
    await h2.getByRole("heading", { name: "Where your things go", level: 1 }).waitFor();
    must(/You have not chosen anything to bring yet/.test(await mainText(h2)), "the empty page does not say nothing is chosen yet");
    must((await h2.getByRole("link", { name: "See the gifts", exact: true }).count()) === 1, "the empty page does not link to the gifts");
    must((await h2.locator("[data-where-row]").count()) === 0, "the empty page lists a thing");
    await axeScan(h2, "X household /day (nothing chosen yet)", 1280);
  });
  await check("after the day: the partners close it, and on the living map Mark everything from the day as planted, then unticking one leaves exactly that one", pa, async () => {
    await goStage(pa, "day");
    await press(pa, pa.getByRole("button", { name: "Close the day", exact: true }));
    await waitText(pa, "The day is closed.", 6000);
    await press(pa, pa.getByRole("link", { name: "Mark what was planted", exact: true }));
    await pa.waitForURL(/\/living/);
    await ready(pa);
    const mark = pa.locator("[data-mark-planted]");
    await mark.waitFor();
    await press(pa, mark.getByRole("button", { name: "Mark everything from the day as planted", exact: true }));
    await until(async () => /Everything from the day is marked as planted\./.test(await mark.innerText()), 8000, "everything marked as planted");
    const list = mark.locator("details");
    if ((await list.first().getAttribute("open")) === null) await press(pa, list.first().locator("summary"));
    const ticks = list.first().locator("ul").first().locator("[data-mark]");
    const total = await ticks.count();
    must(total > 3, `the list to untick holds only ${total} plants`);
    must((await ticks.evaluateAll((bs) => bs.filter((b) => b.getAttribute("aria-pressed") === "true").length)) === total, "not every plant shows as planted after marking all");
    await press(pa, ticks.nth(1));
    await until(async () => new RegExp(`^${total - 1} of ${total} plantings are marked as in the ground[.,]`, "m").test(await mark.innerText()), 8000, `${total - 1} of ${total} plantings marked`);
    const states = await ticks.evaluateAll((bs) => bs.map((b) => b.getAttribute("aria-pressed")));
    must(states.filter((s) => s === "false").length === 1 && states[1] === "false", `unticking one left ${states.filter((s) => s === "false").length} unplanted (${states.join(",")})`);
    await axeScan(pa, "X /living (what went in the ground)", 1280);
  });

  // 7. print
  await check("print: all eight parts (with the plant list, the cards for the two who ask and Our words), no @, no site header or footer, household one's name on a guest card", pa, async () => {
    await goStage(pa, "print");
    await pa.emulateMedia({ media: "print" });
    await pa.locator(".wp-part").first().waitFor();
    await pa.waitForTimeout(300);
    const parts = await pa.locator(".wp-part").count();
    must(!/Print the pack/.test(await pa.locator("#wp-eve-h").locator("xpath=ancestor::section[1]").innerText()), "the printed eve list asks to print the pack");
    must(parts === 8, `expected 8 print parts (map, plant list, cards, the rite, the askers' cards, our words, stakes, eve), found ${parts}`);
    for (const id of ["wp-map-h", "wp-plants-h", "wp-cards-h", "wp-speech-h", "wp-asks-h", "wp-ourwords-h", "wp-stakes-h", "wp-eve-h"]) {
      must(await pa.locator(`#${id}`).isVisible(), `part ${id} is not visible in print`);
    }
    must(/The plant list/.test(await pa.locator("#wp-plants-h").innerText()), "the plant list page does not say so");
    const ours = await pa.locator("#wp-ourwords-h").locator("xpath=ancestor::section[1]").innerText();
    must(/Our words/.test(ours), "the Our words page does not say so");
    for (const w of [...Object.values(OUR.a), ...Object.values(OUR.b)]) must(ours.includes(w), `the Our words page does not hold "${w}"`);
    const t = await text(pa);
    must(!t.includes("@"), `the print text contains an at sign: ...${t.slice(Math.max(0, t.indexOf("@") - 40), t.indexOf("@") + 40)}...`);
    const chrome = await pa.evaluate(() => {
      const seen = [];
      for (const el of document.querySelectorAll("header, footer, nav, [role=banner], [role=contentinfo], a.skip-link, a[href='#main-content']")) {
        if (el.closest(".wp-pack")) continue;
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        if (cs.display !== "none" && cs.visibility !== "hidden" && r.width > 0 && r.height > 0) seen.push(`${el.tagName.toLowerCase()}: ${(el.innerText || "").slice(0, 40).replace(/\s+/g, " ")}`);
      }
      return seen;
    });
    must(!chrome.length, `visible in print: ${chrome.join(" | ")}`);
    const heading = await pa.locator("#wp-map-h").innerText();
    must(/Asha and Ben, Space of Love design/.test(heading), `the print heading should name them and their design, it says "${heading}"`);
    const cards = await pa.locator("#wp-cards-h").locator("xpath=ancestor::section[1]").innerText();
    must(/Rosa/.test(cards), "household one's name is not on a guest card");
    // the rite: no phone follows it, it names the chosen God and Goddess, and everyone plants after the thanks
    const speech = await pa.locator("#wp-speech-h").locator("xpath=ancestor::section[1]").innerText();
    must(speech.includes("my beloved Goddess, Ben") && speech.includes("With you, my Goddess"), "the printed rite does not name the chosen Goddess");
    riteInOrder(speech);
    // the map names the gate
    const mapPart = await pa.locator("#wp-map-h").locator("xpath=ancestor::section[1]").evaluate((e) => e.textContent ?? "");
    must(/\bgate\b/i.test(mapPart), "the printed map does not name the gate");
    await pa.emulateMedia({ media: "screen" });
  });

  // 9. accessibility across the couple's stages, then the household's and the elder's pages
  await sweep(pa, COUPLE_STAGES, "X couple");
  await check("axe: X couple /design as a list", pa, async () => {
    await goStage(pa, "design");
    await showList(pa);
    await axeScan(pa, "X couple /design (list)", 1280);
  });
  await check("axe: X household /invitation, /circle, a gift page and /day", h1, async () => {
    for (const id of ["invitation", "circle"]) {
      await goStage(h1, id);
      await h1.waitForTimeout(350);
      await axeScan(h1, `X household /${id}`, 1280);
    }
    await openGift(h1, apple);
    await h1.getByRole("heading", { name: "You are bringing this" }).waitFor();
    await axeScan(h1, "X household gift page", 1280);
    await goStage(h1, "day");
    await h1.waitForTimeout(350);
    await axeScan(h1, "X household /day", 1280);
  });
  await check("no Refused to execute on the day page, Where your things go, the love story with its chart", pa, async () => {
    noCspRefusal(pa, "the partners' pages");
    noCspRefusal(h1, "the household's pages");
    noCspRefusal(h2, "the household's pages");
  });
  await check("axe: X elder /elders", pe, async () => {
    await pe.reload();
    await ready(pe);
    await pe.waitForTimeout(350);
    await axeScan(pe, "X elder /elders", 1280);
  });
  await check("lane 5: an item's Wedding registry tab holds its gift fields; marked there, the house is on its page in the registry", pa, async () => {
    await goStage(pa, "design");
    await lane5Registry(pa, A.ctx, sid, "the house");
  });
  await check("lane 5: a tall tree with no plant chosen points to its guild; choose its plant and the guild is planted", pa, async () => {
    await goStage(pa, "design");
    await lane5Guild(pa, A.ctx, sid);
  });

  // lane 2: the land's line on a desktop, on a real design whose fence has a row a household promised
  await boundaryChecks(pa, A.ctx, made.sid, "X", { ctx: B.ctx, sid: sidOf(pb) });

  return { made, sid, A, B, E, H1, H2, links, apple: null, claimId: null };
}

/* ====================================== wedding Y (Goddess and Goddess) */

async function weddingY() {
  const A = await person(DESK, "Y-a");
  const pa = A.page;
  let made;
  // Y is the couple who were already together: it begins at /w/new?way=together
  await check("Y setup (already together, way=together): both partners are Goddess", pa, async () => {
    made = await createWedding(pa, { a: "Goddess", b: "Goddess", nameA: "Maya", nameB: "Noor", way: "together" });
  });
  if (!made) return null;
  const FORBID = /\b(bride|groom|husband|wife|brides|grooms|husbands|wives)\b/i;
  await check("Y: the story stage uses Goddess for both partners", pa, async () => {
    await pa.goto(`${BASE}/w/${made.sid}/story`);
    await ready(pa);
    await waitText(pa, "I am ready to help you", 10000); // the words appear once the design has loaded
    const t = await text(pa);
    must(/You are here as Maya/.test(t), "the page does not say who Maya is here as");
    must(/already together/i.test(t) && /Two people who chose each other/.test(t), "the story does not speak to people who are already together");
    must(/How we found each other/.test(t) && !/How we met/.test(t) && !/Who is this union for/.test(t), "the story still asks how a couple met, as if they were new to each other");
    must(t.includes("With you, my beautiful Goddess,") && t.includes("My Goddess, I am ready"), "the opening words do not say Goddess for both");
    const pressedOf = (w) => pa.getByRole("button", { name: w, exact: true }).evaluateAll((bs) => bs.filter((b) => b.getAttribute("aria-pressed") === "true").length);
    must((await pressedOf("Goddess")) === 2, "expected Goddess pressed for both seats");
    must((await pressedOf("God")) === 0, "God is pressed for a seat");
  });
  await check("Y: bride, groom, husband and wife appear nowhere on the couple's stages", pa, async () => {
    const hits = [];
    for (const id of COUPLE_STAGES) {
      await pa.goto(`${BASE}/w/${made.sid}/${id}`);
      await ready(pa);
      await pa.waitForTimeout(250);
      const t = await text(pa);
      const m = t.match(FORBID);
      if (m) hits.push(`/${id}: "${m[0]}" in "...${t.slice(Math.max(0, m.index - 40), m.index + 40).replace(/\s+/g, " ")}..."`);
    }
    must(!hits.length, hits.join("\n"));
  });
  await check("Y: the printed rite says Goddess, speaks of their years together and has everyone planting after the thanks, and the print heading names them too", pa, async () => {
    await pa.goto(`${BASE}/w/${made.sid}/print`);
    await ready(pa);
    await pa.emulateMedia({ media: "print" });
    await pa.locator("#wp-speech-h").waitFor();
    const speech = await pa.locator("#wp-speech-h").locator("xpath=ancestor::section[1]").innerText();
    must(speech.includes("my beloved Goddess, Noor") && speech.includes("With you, my Goddess"), "the rite does not say Goddess");
    must(/as in all our years/.test(speech) && !/wedding/i.test(speech), "the rite does not speak to people who are already together");
    must(!/my beloved God\b(?!dess)|my God\b(?!dess)/.test(speech), "a line of the rite says God");
    must(!FORBID.test(speech), `a forbidden word is in the rite: ${speech.match(FORBID)?.[0]}`);
    riteInOrder(speech);
    const heading = await pa.locator("#wp-map-h").innerText();
    must(/Maya and Noor, Space of Love design/.test(heading), `the print heading says "${heading}"`);
    must(!FORBID.test(await text(pa)), "a forbidden word is in the print pack");
    await pa.emulateMedia({ media: "screen" });
  });

  await check("lane 5: Y (already together) meets the starters on its empty design, begins from A full hectare, is told when a call fails part way (the books and bare land wait meanwhile) and finishes it, and its things are gifts", pa, async () => {
    await goStage(pa, "design");
    const card = await lane5Starters(pa);
    // the hectare: the API setup after this places a tree 40 m in, which a smaller land would not hold
    // lane 5 review: the call that lays its things out fails once, after the land has taken the hectare's size
    let cut = 0;
    const failLaying = async (route) => {
      if (!cut && route.request().postDataJSON()?.step === "items.replace") {
        cut++;
        return route.abort("connectionfailed");
      }
      return route.continue();
    };
    await pa.route("**/api/w/do", failLaying);
    await press(pa, card.getByRole("button", { name: "Begin with A full hectare", exact: true }));
    const stopped = pa.locator("[data-starter-stopped]");
    await stopped.waitFor({ timeout: 15000 });
    await pa.unroute("**/api/w/do", failLaying);
    const said = (await stopped.innerText()).replace(/\s+/g, " ");
    must(/Your land now has the size and shape of A full hectare, but I could not lay out its things yet\./.test(said), `a failed laying out says: ${said}`);
    must(!/nothing is lost/i.test(said), "a failed laying out says nothing is lost after the land changed");
    const half = (await viewOf(A.ctx, made.sid)).plan;
    must(half.land.widthM > 90 && half.items.length === 0, `the design is not the half laid hectare the notice describes: ${half.land.widthM} m, ${half.items.length} things`);
    must((await pa.locator("section[aria-labelledby=start-starters]").count()) === 1, "the starters left the page before the person was told");
    // while it waits stopped, the books' layout and bare land are out of play: pressed anyway, nothing is added and the notice stays
    for (const name of ["Start from the layout in the books", "Start with bare land"]) {
      const b = pa.getByRole("button", { name, exact: true });
      must(await b.isDisabled(), `"${name}" can still be pressed while the starter waits`);
      await b.click({ force: true });
    }
    await pa.waitForTimeout(1500);
    const still = (await viewOf(A.ctx, made.sid)).plan;
    must(still.items.length === 0, `pressing the books' layout or bare land during a stopped run added ${still.items.length} things`);
    must(await stopped.isVisible(), "the stopped notice went away when bare land or the books' layout was pressed");
    must((await pa.locator("[data-start-held]").count()) === 2, "the books' layout and bare land do not say why they wait");
    await press(pa, stopped.getByRole("button", { name: "Finish laying it out", exact: true }));
    await pa.getByRole("group", { name: "See the design as" }).waitFor({ timeout: 15000 });

    const p = (await viewOf(A.ctx, made.sid)).plan;
    must(p.items.length > 5, `the hectare laid out ${p.items.length} things`);
    must(p.land.widthM > 90 && p.items.some((i) => i.role === "feast"), `the land is ${p.land.widthM} m wide, or has no feast: not the hectare laid out for a day with guests`);
    const open = p.items.filter((i) => i.gift.open);
    must(open.length > 0, "nothing the starter laid out is offered to guests");
    must(!p.items.some((i) => /wedding/i.test(`${i.label} ${i.round ?? ""} ${i.gift.note ?? ""}`)), "a thing the starter laid out says wedding");
    const one = open.find((i) => i.at);
    const scope = await lane5Open(pa, one.label);
    const reg = await lane5Tab(pa, scope, "Gift registry");
    must((await reg.getByRole("checkbox", { name: "Guests can bring this", exact: true }).isChecked()), `"${one.label}" is not marked as something guests can bring`);
    must(!/wedding/i.test(await reg.innerText()), "the Gift registry tab says wedding");
    await lane5Tab(pa, scope, "Design details");
  });

  // setup for isolation, through the API: not what these steps test
  const api = (ctx) => ({
    get: (p, sid) => ctx.request.get(BASE + p, { headers: { ...FRESH, ...(sid ? { "X-Wedding": sid } : {}) } }),
    post: (p, data, sid) => ctx.request.post(BASE + p, { data, headers: { ...FRESH, ...(sid ? { "X-Wedding": sid } : {}) } }),
  });
  const ya = api(A.ctx);
  let hhKey = null;
  let yItem = null;
  await check("Y setup (API): one household and one item, so there is something to attack", pa, async () => {
    const r = await ya.post("/api/w/do", { step: "household.add", name: "The Okafor family", praise: "We admire the pepper garden you keep." }, made.sid);
    must(r.ok(), `household.add answered ${r.status()}`);
    const r2 = await ya.post("/api/w/do", { step: "item.add", item: { role: "family-tree", label: "the Y cedar", at: { x: 40, y: 40 }, qty: 1, when: "day", gift: { open: true } } }, made.sid);
    must(r2.ok(), `item.add answered ${r2.status()}`);
    yItem = (await r2.json()).id;
    const l = await (await ya.get("/api/w/links", made.sid)).json();
    hhKey = Object.values(l.households ?? {})[0];
    must(hhKey, "no household key came back");
  });
  return { made, A, ya, hhKey, yItem, api };
}

/* ====================================================== isolation X and Y */

async function isolation(X, Y) {
  const xa = X.A;
  const x = { get: (p, sid) => xa.ctx.request.get(BASE + p, { headers: { ...FRESH, "X-Wedding": sid } }), post: (p, data, sid) => xa.ctx.request.post(BASE + p, { data, headers: { ...FRESH, "X-Wedding": sid } }) };
  const ySid = Y.made.sid;
  const xSid = X.sid;
  const yViewBefore = JSON.stringify(await (await Y.ya.get("/api/w/me", ySid)).json());
  const xView = await (await x.get("/api/w/me", xSid)).json();
  const xClaim = xView.circle.claims[0]?.id;
  const xItem = xView.plan.items[0]?.id;
  must(xClaim && xItem, "wedding X has no claim or item to test with");

  await check("X's cookies with Y's sid: /api/w/me, /links, /export and /do all answer 401", xa.page, async () => {
    for (const [name, r] of [
      ["me", await x.get("/api/w/me", ySid)],
      ["links", await x.get("/api/w/links", ySid)],
      ["export", await x.get("/api/w/export", ySid)],
      ["do", await x.post("/api/w/do", { step: "item.add", item: { role: "family-tree", label: "an intruder", at: { x: 5, y: 5 }, qty: 1, when: "day", gift: { open: false } } }, ySid)],
    ]) {
      must(r.status() === 401, `/api/w/${name} with Y's sid answered ${r.status()}, not 401`);
      must(!/Maya|Noor|Okafor/.test(await r.text()), `/api/w/${name} leaked a name of Y`);
    }
  });
  await check("nothing of Y changed after those attempts", xa.page, async () => {
    const after = JSON.stringify(await (await Y.ya.get("/api/w/me", ySid)).json());
    must(after === yViewBefore, "Y's view is different after X's attempts");
  });
  await check("a changing request with no X-Wedding header is refused", xa.page, async () => {
    const r = await xa.ctx.request.post(`${BASE}/api/w/do`, { headers: FRESH, data: { step: "item.remove", id: xItem } });
    must(r.status() >= 400 && r.status() < 500, `answered ${r.status()}`);
    const still = (await (await x.get("/api/w/me", xSid)).json()).plan.items.some((i) => i.id === xItem);
    must(still, "the item was removed without the header");
  });
  await check("Y's household key opens only Y's household, and does not turn X's session into anything else", xa.page, async () => {
    const r = await xa.ctx.request.post(`${BASE}/api/w/open`, { headers: FRESH, data: { key: Y.hhKey } });
    must(r.ok(), `open answered ${r.status()}`);
    const j = await r.json();
    must(j.sid && j.sid !== xSid, "the key gave X's sid");
    must(j.view.role === "household", `role was ${j.view.role}`);
    must(!/Asha|Ben|Lindqvist/.test(JSON.stringify(j.view)), "Y's household view carries X's names");
    const again = await (await x.get("/api/w/me", xSid)).json();
    must(again.role === "partner" && /Asha|God/.test(JSON.stringify(again.plan.couple)), "X's own session changed after opening Y's key");
    // and Y's household session may not reach into X
    for (const p of ["/api/w/me", "/api/w/links", "/api/w/export"]) {
      const q = await x.get(p, xSid);
      must(q.ok(), `X's own ${p} stopped working: ${q.status()}`);
    }
    const intoX = await xa.ctx.request.get(`${BASE}/api/w/me`, { headers: { ...FRESH, "X-Wedding": j.sid } });
    must(intoX.ok() && !/Asha|Lindqvist/.test(await intoX.text()), "the household session of Y shows X");
  });
  await check("X's item ids and claim ids do nothing in Y (as Y's partner and as Y's household)", Y.A.page, async () => {
    const before = JSON.stringify(await (await Y.ya.get("/api/w/me", ySid)).json());
    for (const step of [
      { step: "item.update", id: xItem, patch: { label: "hijacked" } },
      { step: "item.remove", id: xItem },
      { step: "claim.release", id: xClaim },
      { step: "claim.confirm", id: xClaim, yes: false },
      { step: "day.arrive", claimId: xClaim, here: true },
      { step: "item.planted", itemId: xItem, planted: true },
    ]) {
      const r = await Y.ya.post("/api/w/do", step, ySid);
      must(r.status() >= 400 && r.status() < 500, `${step.step} with an id of X answered ${r.status()}`);
    }
    const guestCtx = await browser.newContext({ bypassCSP: true });
    opened.push(guestCtx);
    const o = await guestCtx.request.post(`${BASE}/api/w/open`, { headers: FRESH, data: { key: Y.hhKey } });
    const gs = (await o.json()).sid;
    const r = await guestCtx.request.post(`${BASE}/api/w/do`, { data: { step: "claim.release", id: xClaim }, headers: { ...FRESH, "X-Wedding": gs } });
    must(r.status() >= 400 && r.status() < 500, `a Y household releasing X's claim answered ${r.status()}`);
    const after = JSON.stringify(await (await Y.ya.get("/api/w/me", ySid)).json());
    must(before === after, "Y changed");
    const xs = await (await x.get("/api/w/me", xSid)).json();
    must(xs.plan.items.some((i) => i.id === xItem) && xs.circle.claims.some((c) => c.id === xClaim), "X lost its item or claim");
    must(!xs.plan.items.some((i) => i.label === "hijacked"), "X's item was renamed");
  });
  await check("visiting /w/<Y sid>/design in X's browser shows the closed page and none of Y's names", xa.page, async () => {
    await xa.page.goto(`${BASE}/w/${ySid}/design`);
    await xa.page.getByRole("heading", { name: "This page has closed" }).waitFor({ timeout: 10000 });
    const t = await text(xa.page);
    must(!/Maya|Noor|Okafor|Y cedar/.test(t), "a name of Y is on the page");
    must(!/Maya|Noor|Okafor/.test(await xa.page.content()), "a name of Y is in the page source");
  });
  await check("the other way round: Y's cookies with X's sid answer 401 and show no name of X", Y.A.page, async () => {
    const r = await Y.ya.get("/api/w/me", xSid);
    must(r.status() === 401, `answered ${r.status()}`);
    must(!/Asha|Ben|Lindqvist|grandmother/.test(await r.text()), "a name of X leaked");
    await Y.A.page.goto(`${BASE}/w/${xSid}/design`);
    await Y.A.page.getByRole("heading", { name: "This page has closed" }).waitFor({ timeout: 10000 });
    must(!/Asha|Ben|Lindqvist/.test(await text(Y.A.page)), "a name of X is on the page");
  });
}

/* ================================================= wedding Z (the phone) */

async function weddingZ() {
  const A = await person(PHONE, "Z-a");
  const pa = A.page;
  let made;
  await check("a new wedding on a phone: both words start empty, and Begin too early goes to the first word that is missing and sends nothing", pa, () => emptyWords(pa));
  await check("Z setup by touch: both partners are God; private and invite links appear; no sideways scroll", pa, async () => {
    made = await createWedding(pa, { a: "God", b: "God", nameA: "Kofi", nameB: "Leo" });
    await noSideways(pa);
  });
  if (!made) return;
  const sid = made.sid;
  await check("lane 5: Z's empty design offers the starters on a phone, beside the books' layout and bare land", pa, async () => {
    await goStage(pa, "design");
    await lane5Starters(pa);
    await noSideways(pa);
  });
  await check("Z: start from the books' layout by tap (the map comes first on a phone)", pa, async () => {
    await noSideways(pa);
    await goStage(pa, "design");
    await noSideways(pa);
    await noClippedLabels(pa, "390px the books layout card, on a phone");
    await startFromBooks(pa);
    await pa.waitForTimeout(400);
    await noSideways(pa);
  });
  const hlink = {};
  let zApple = "the apple by the garden";
  await check("Z: add one household by tap", pa, async () => {
    await goStage(pa, "visiting");
    await noSideways(pa);
    hlink.h = await addHousehold(pa, "The Mensah family", "We admire the mango tree you shade the whole street with.", true);
    await noSideways(pa);
  });
  const H = await person(PHONE, "Z-h");
  const ph = H.page;
  await check("Z: the household opens its link on a second phone", ph, async () => {
    await ph.goto(hlink.h);
    await ph.waitForURL(/\/w\/[^/]+\/invitation#/);
    await ready(ph);
    await waitText(ph, "mango tree you shade the whole street with", 8000);
    await noSideways(ph);
  });
  await check("Z: once the day has a date the household says by thumb how many of them are coming, and the couple's phone adds it up", ph, async () => {
    const date = new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10);
    const r = await A.ctx.request.post(`${BASE}/api/w/do`, { data: { step: "day.set", date }, headers: { ...FRESH, "X-Wedding": sid } });
    must(r.ok(), `the day could not be set (${r.status()})`);
    await goStage(ph, "invitation");
    const slip = await sayComing(ph, 3);
    for (const name of ["Yes, gladly", "Sadly, no", "One fewer", "One more"]) {
      const b = await slip.getByRole("button", { name, exact: true }).boundingBox();
      must(b.width >= 44 && b.height >= 44, `"${name}" is ${Math.round(b.width)} by ${Math.round(b.height)} px, small for a thumb`);
    }
    await noSideways(ph);
    await axeScan(ph, "Z household /invitation, answered", 390);
    await goStage(pa, "visiting");
    must(/3 people from 1 household/.test((await pa.locator("[data-coming-sum]").innerText()).replace(/\s+/g, " ")), "the couple's phone does not add up the answer");
    await noSideways(pa);
  });
  await check("Z: the household claims a gift by tap", ph, async () => {
    await goStage(ph, "circle");
    await noSideways(ph);
    zApple = await pickApple(ph);
    await claim(ph, zApple, { name: "Ama Mensah", many: 1 });
    await noSideways(ph);
  });
  await check("Z: the partners' day page opens by tap, calm, with Share locations, and no sideways scroll", pa, async () => {
    await ph.goto(`${BASE}/w/${sidOf(ph)}/day${new URL(hlink.h).hash}`);
    await ready(ph);
    await goStage(pa, "day");
    await noSideways(pa);
    await pa.getByRole("heading", { name: "What the day holds", exact: true }).waitFor();
    must((await pa.getByRole("button", { name: "Begin the speech", exact: true }).count()) === 0, "the day page still offers to begin the speech");
    const sheet = await openShare(pa);
    await sheet.locator("[data-person]").first().waitFor();
    must((await sheet.locator("[data-person]").filter({ hasText: "The Mensah family" }).count()) === 1, "the household is not listed once in Share locations");
    await noSideways(pa);
    await check("axe: " + "Z /day (Share locations open)", pa, () => axeScan(pa, "Z /day (Share locations open)", 390));
    await closeShare(pa);
  });
  await check("Z: the household's ?to=day link, on a 390 px phone, opens Where your things go: spot numbered, the gate named, the map pinned over the list", ph, async () => {
    await ph.goto(hlink.h.replace("/w#", "/w?to=day#"));
    await ph.waitForURL(/\/w\/[^/]+\/day/);
    await ready(ph);
    await ph.getByRole("heading", { name: "Where your things go", level: 1 }).waitFor();
    const rows = ph.locator("[data-where-row]");
    await rows.first().waitFor();
    must((await rows.count()) === 1, `one thing was chosen and the page lists ${await rows.count()}`);
    must(/Spot \d+/.test(await rows.first().innerText()), `the row does not say Spot N: "${(await rows.first().innerText()).slice(0, 80)}"`);
    must((await ph.locator("[data-my-spot]").count()) === 1, "the one spot is not drawn gold and numbered on the map");
    must((await ph.locator("[data-gate-name]").count()) >= 1 && /Every walk begins at the gate\./.test(await mainText(ph)), "the gate is not named");
    await noSideways(ph);
    // a real tap on the gold spot finds its row in the list
    const spot = await ph.locator("[data-my-spot]").first().evaluate((g) => {
      const r = (g.querySelector("circle, ellipse, rect, path") ?? g).getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
    await ph.touchscreen.tap(spot.x, spot.y);
    await until(async () => (await rows.first().evaluate((e) => e === document.activeElement || e.contains(document.activeElement))) || (await rows.first().locator("button[aria-pressed=true]").count()) > 0, 4000, "the tapped spot to find its row");
    await check("axe: " + "Z household /day (Where your things go)", ph, () => axeScan(ph, "Z household /day (Where your things go)", 390));
  });
  // lane 2: the land's line on a phone, by touch
  await boundaryChecks(pa, A.ctx, sid, "Z");
  await check("Z: after the day, the partners mark everything planted by tap, and untick one", pa, async () => {
    await goStage(pa, "day");
    await press(pa, pa.getByRole("button", { name: "Close the day", exact: true }));
    await waitText(pa, "The day is closed.", 6000);
    await goStage(pa, "living");
    const mark = pa.locator("[data-mark-planted]");
    await mark.waitFor();
    // a phone's button carries the shorter words
    await press(pa, mark.getByRole("button", { name: pa.__phone ? "Mark the day's plants as planted" : "Mark everything from the day as planted", exact: true }));
    await until(async () => /Everything from the day is marked as planted\./.test(await mark.innerText()), 8000, "everything marked as planted");
    const list = mark.locator("details").first();
    if ((await list.getAttribute("open")) === null) await press(pa, list.locator("summary"));
    const ticks = list.locator("ul").first().locator("[data-mark]");
    const total = await ticks.count();
    must(total >= 1, "no plant to untick");
    await press(pa, ticks.first());
    await until(async () => (await ticks.evaluateAll((bs) => bs.filter((b) => b.getAttribute("aria-pressed") === "false").length)) === 1, 8000, "exactly one unplanted");
    await noSideways(pa);
  });
  await check("Z: the print stage opens by tap, with seven parts (the plant list too, and no Our words until some are written), and no sideways scroll", pa, async () => {
    await pa.goto(`${BASE}/w/${sid}/print`);
    await ready(pa);
    await noSideways(pa);
    await pa.locator(".wp-part").first().waitFor(); // the heading shows before the pack has been drawn
    await pa.waitForTimeout(300);
    if (pa.__phone) {
      // on a phone a long part is folded, and its own button opens it
      const map = pa.locator("section[aria-labelledby=wp-map-h]");
      const tall = () => map.evaluate((e) => e.getBoundingClientRect().height);
      const folded = await tall();
      await press(pa, pa.locator(".wp-more:visible button").first());
      await until(async () => (await tall()) > folded + 100, 4000, "the whole map part");
      // a part that grows by itself, as with a late font, gets its button without the page being drawn again
      const eve = pa.locator("section[aria-labelledby=wp-eve-h]");
      const more = eve.locator("xpath=following-sibling::*[1]");
      await eve.evaluate((e) => [...e.children].slice(1).forEach((c) => (c.style.display = "none")));
      await until(async () => !(await more.isVisible()), 4000, "no button under a part that fits");
      await eve.evaluate((e) => [...e.children].slice(1).forEach((c) => ((c.style.display = ""), (c.style.fontSize = "200%"), (c.style.minHeight = "600px"))));
      await until(() => more.isVisible(), 4000, "a button under a part that grew past its fold");
      await eve.evaluate((e) => [...e.children].slice(1).forEach((c) => c.removeAttribute("style")));
    }
    const nParts = await pa.locator(".wp-part").count();
    must(nParts === 7, `expected 7 print parts (no Our words are written in Z), found ${nParts}: ${(await pa.locator(".wp-part h2, .wp-part p.wp-eyebrow").allInnerTexts()).join(" | ")}`);
    must(/The plant list/.test(await pa.locator("#wp-plants-h").innerText()), "the print has no plant list page");
    must((await pa.locator("#wp-ourwords-h").count()) === 0, "an Our words page is printed though nothing is written");
    must(/Kofi/.test(await pa.locator("#wp-map-h").innerText()) && /Space of Love design/.test(await pa.locator("#wp-map-h").innerText()), "the print heading does not name them and their design");
    const speech = await pa.locator("#wp-speech-h").locator("xpath=ancestor::section[1]").evaluate((e) => e.textContent ?? "");
    must(/my beloved God, (Leo|Kofi)/.test(speech) && speech.includes("With you, my God,"), "the rite does not name God");
    must(!/Goddess/.test(speech), "a line of the rite says Goddess");
    riteInOrder(speech);
  });
  await sweep(pa, COUPLE_STAGES, "Z couple", { sideways: true });
  await check("axe and sideways scroll: Z household /invitation, /circle, a gift page and /day", ph, async () => {
    for (const id of ["invitation", "circle"]) {
      await goStage(ph, id);
      await ph.waitForTimeout(350);
      await noSideways(ph);
      await axeScan(ph, `Z household /${id}`, 390);
    }
    await openGift(ph, zApple);
    await ph.getByRole("heading", { name: "You are bringing this" }).waitFor();
    await noSideways(ph);
    await axeScan(ph, "Z household gift page", 390);
    await goStage(ph, "day");
    await ph.waitForTimeout(350);
    await noSideways(ph);
    await axeScan(ph, "Z household /day", 390);
  });
  await check("lane 5 (phone): the house's sheet has Design details and Wedding registry tabs; marked there by thumb, it is on its page in the registry", pa, async () => {
    await goStage(pa, "design");
    await lane5Registry(pa, A.ctx, sid, "the house");
    await noSideways(pa);
  });
  await check("lane 5 (phone): a tall tree with no plant chosen points to its guild in the sheet; its guild is planted by thumb", pa, async () => {
    await goStage(pa, "design");
    await lane5Guild(pa, A.ctx, sid);
  });
  await checkTools({ ctx: A.ctx, page: pa, sid }, "Z wedding");
}

/* ===================================== the land designer (desktop and phone) */

const LAND = { desk: defer(), phone: defer(), privacyDone: defer() };
const LAND_STAGE_IDS = ["place", "design", "elders", "print", "living", "settings"];
const LAND_STAGE_TITLES = ["The land", "The design", "Other eyes", "Print", "Living on it", "Settings"];

async function landDesigner(opts, label) {
  const { ctx, page: pg } = await person(opts, `land-${label}`);
  const phone = !!opts.isMobile;
  const width = opts.viewport?.width ?? 390;
  const me = LAND[label];
  let sid = null;
  let linkKey = null;
  const items = async () => (await viewOf(ctx, sid)).plan.items;
  const landOf = async () => (await viewOf(ctx, sid)).plan.land;

  /* ---- the Space of Love home ---- */
  await check("/space: three ways in, Open your design, a sample, and the Space of Love tab in the nav", pg, async () => {
    await pg.goto(`${BASE}/space`);
    await pg.getByRole("heading", { level: 1, name: "Space of Love" }).waitFor();
    const hrefs = await pg.locator("#ways a").evaluateAll((as) => as.map((a) => a.getAttribute("href")));
    must(JSON.stringify(hrefs) === JSON.stringify(["/w/new?way=wedding", "/w/new?way=together", "/w/new?way=land"]), `the three ways in link to ${JSON.stringify(hrefs)}`);
    must((await pg.getByRole("link", { name: "Open your design", exact: true }).getAttribute("href")) === "/w", "Open your design does not go to /w");
    const sample = await pg.getByRole("link", { name: /sample/i }).first().getAttribute("href");
    must(/^\/games\/wedding\/sample/.test(sample ?? ""), `the sample link goes to ${sample}`);
    must((await pg.locator("a[href='/space']").count()) > 0, "the site nav has no Space of Love tab");
    if (!phone) must((await pg.locator("header a[href='/space']").first().isVisible()), "the Space of Love tab is not visible in the site header");
    must(!/eslint|undefined|\[object/i.test(await text(pg)), "stray code words on the page");
    if (phone) await noSideways(pg);
    await axeScan(pg, "/space", width);
  });
  await check("/space: tapping the third way in opens the short land form", pg, async () => {
    await press(pg, pg.locator("#ways a[href='/w/new?way=land']"));
    await pg.waitForURL(/\/w\/new\?way=land/);
    // the Begin button rests for its first 6 seconds ("Getting your land ready"), then works
    await restThenBegin(pg, "Getting your land ready", /^Begin your design/);
    await pg.getByRole("button", { name: /^Begin your design/ }).waitFor();
    must((await pg.getByRole("group", { name: "You are" }).count()) === 0, "the land form asks God or Goddess, which a land design does not need");
    await axeScan(pg, "/w/new?way=land", width);
  });

  /* ---- begin ---- */
  await check("begin a land design: its name and mine, then straight to the land", pg, async () => {
    await pg.getByLabel(/call this land/i).fill(phone ? "Heron Field" : "Willow Bend");
    await pg.getByLabel("Your name, if you like", { exact: true }).fill(phone ? "Ife" : "Asha");
    await beginReady(pg, /^Begin your design/);
    await press(pg, pg.getByRole("button", { name: /^Begin your design/ }));
    await pg.waitForURL(/\/w\/[^/]+\/place/);
    await ready(pg);
    sid = sidOf(pg);
    me.resolve({ ctx, sid });
    must((await text(pg)).includes(phone ? "Ife" : "Asha"), "the page does not say who is here");
    must((await viewOf(ctx, sid)).plan.name === (phone ? "Heron Field" : "Willow Bend"), "the design does not hold the name it was given");
  }).then((ok) => ok || me.reject(new Error("the land design was not created")));
  if (!sid) return;

  await check("a new design's first screen carries This is your private link, only Done, it is kept closes it, and a reload does not bring it back", pg, async () => {
    const card = pg.locator("[data-first-link]");
    await card.waitFor({ timeout: 15000 });
    // the card's title is a named region, not a heading: it stands above the stage's own h1
    await card.getByRole("region", { name: "This is your private link" }).waitFor();
    const link = await card.locator("input").first().inputValue();
    must(/\/w#[A-Za-z0-9_-]{20,}$/.test(link), `the card's link looks wrong: ${link}`);
    if (phone) await noSideways(pg);
    await axeScan(pg, `land ${label} /place with the private link card`, width);
    await pg.reload(); // a reload alone does not close it
    await ready(pg);
    await card.waitFor({ timeout: 15000 });
    await keepLink(pg);
    await pg.reload();
    await ready(pg);
    await pg.waitForTimeout(1500);
    must((await card.count()) === 0, "the private link card came back after Done, it is kept");
  });
  // (the read of PR 112: the map was sized under the card, and stayed half as tall once the card was gone, until a reload)
  if (!phone)
    await check("a new design opened with its private link card above the map: once the card is gone, the land is as large as after a reload", pg, async () => {
      await pg.goto(`${BASE}/w/${sid}/design`);
      await ready(pg);
      const whole = await landTall(pg);
      // this browser forgets that the link was kept, so the card shows once more, as it does to someone who opens a new design here
      await pg.evaluate(() => window.localStorage.clear());
      await pg.reload();
      await ready(pg);
      await pg.locator("[data-first-link]").waitFor({ timeout: 15000 });
      const under = await landTall(pg);
      must(under < whole - 40, `the land is ${under} px tall under the card and ${whole} without it, so this check tested nothing`);
      await keepLink(pg);
      const after = await landTall(pg);
      must(Math.abs(after - whole) <= 3, `the land is ${after} px tall once the card is gone, and ${whole} after a reload`);
    });

  await check("its stages are exactly The land, The design, Other eyes, Print, Living on it and Settings, and the frame never says wedding", pg, async () => {
    const nav = pg.getByRole("navigation", { name: "Parts of this design" }).first();
    // the stages' own links, in the row of pills or in the one line's list (ME-13), never its Back and Next
    const titles = (await nav.locator("ol a").evaluateAll((as) => as.map((a) => a.textContent.trim()))).filter(Boolean);
    must(JSON.stringify(titles) === JSON.stringify(LAND_STAGE_TITLES), `the stage list is ${JSON.stringify(titles)}`);
    const frame = [await nav.innerText(), ...(await pg.locator("#main-content h1").allInnerTexts()), ...(await pg.locator("#main-content header, #main-content .wr-eyebrow").first().allInnerTexts())].join(" | ");
    must(!/wedding/i.test(frame), `the frame says wedding: ${frame.slice(0, 200)}`);
    if (phone) await noSideways(pg);
  });
  await check("an address for a stage a land design does not have lands on the design", pg, async () => {
    for (const id of ["circle", "words", "day"]) {
      await pg.goto(`${BASE}/w/${sid}/${id}`);
      await ready(pg);
      await until(async () => /\/design$/.test(new URL(pg.url()).pathname), 6000, `/${id} to land on the design`);
      must(/The design/.test(await pg.locator("#main-content h1").innerText()) || (await mapSvg(pg).count()) > 0, `/${id} did not show the design`);
    }
  });

  /* ---- a land design with no planting day has no circle: its household links open nothing ---- */
  if (!phone) {
    await check("no planting day: a household link and a made-up key open the kind closed page; calling a planting day opens the household link", pg, async () => {
      const act = (data) => ctx.request.post(`${BASE}/api/w/do`, { data, headers: { ...FRESH, "X-Wedding": sid } });
      const stranger = await person(DESK, "land-household");
      // open a key in a fresh page load (a change of the # alone would not start the page over): it either lands inside a design or stays on a refusal
      const tryLink = async (key) => {
        await stranger.page.goto("about:blank");
        await stranger.page.goto(`${BASE}/w#${key}`);
        const inside = () => /^\/w\/[^/]+\/[a-z]+/.test(new URL(stranger.page.url()).pathname);
        await until(async () => inside() || /closed|Open your private link/i.test(await text(stranger.page)), 12000, "the link to open or to be refused");
        return { opened: inside(), page: await text(stranger.page) };
      };
      const early = await act({ step: "household.add", name: "The Early family", praise: "We admire the beans you start in March." });
      must(early.status() >= 400 && early.status() < 500, `a household was added to a land design with no planting day (status ${early.status()})`);
      const guest = await act({ step: "guestLink.set", on: true });
      must(guest.status() >= 400 && guest.status() < 500, `the open link was turned on before a planting day (status ${guest.status()})`);
      const madeUp = await tryLink("Zm9yZ290dGVuLWtleS1ub3Qtb25lLW9mLW91cnM");
      must(!madeUp.opened, `a made-up key opened a design: ${madeUp.page.slice(0, 160)}`);
      // call the day, add a household, then call it off: the link made earlier must open nothing
      must((await act({ step: "plan.plantingDay", on: true })).ok(), "the planting day could not be called");
      must((await act({ step: "household.add", name: "The Early family", praise: "We admire the beans you start in March." })).ok(), "a household could not be added once the day was called");
      const key = Object.values((await (await ctx.request.get(`${BASE}/api/w/links`, { headers: { ...FRESH, "X-Wedding": sid } })).json()).households ?? {})[0];
      must(key, "no household link came back");
      const open = await tryLink(key);
      must(open.opened, `the household link did not open once the day was called: ${open.page.slice(0, 160)}`);
      await until(async () => /Early family|beans you start/.test(await text(stranger.page)), 8000, "the household's own words");
      must((await act({ step: "plan.plantingDay", on: false })).ok(), "the planting day could not be called off");
      const after = await tryLink(key);
      must(!after.opened, `a household link made earlier still opened with no planting day: ${after.page.slice(0, 160)}`);
      must(/closed/i.test(after.page) && /go to space of love/i.test(after.page) && (await stranger.page.locator("[data-circle-closed]").count()) > 0 && !/The Early family|beans/.test(after.page), `the closed page is not kind and quiet: ${(await mainText(stranger.page)).replace(/\s+/g, " ").slice(0, 400)}`);
      must((await act({ step: "plan.plantingDay", on: true })).ok(), "the planting day could not be called again");
      must((await tryLink(key)).opened, "the household link did not open again once the day was called again");
      must((await act({ step: "plan.plantingDay", on: false })).ok(), "the planting day could not be called off at the end");
      // put the design back as it was, so its print and the checks after this one see a design with nobody asked
      for (const h of (await viewOf(ctx, sid)).circle.households) must((await act({ step: "household.remove", id: h.id })).ok(), "the household could not be removed");
      await stranger.ctx.close();
    });
  }

  /* ---- bare land and the picture ---- */
  // A new design begins on soft, irregular, oblong land that already has a property line (boundarySoft),
  // about a hectare, never a square. The panel says the land as room ("1 hectare"), not as a box.
  await check("start with bare land: an empty map, a soft irregular property line already there, and the Your land panel", pg, async () => {
    await goStage(pg, "design");
    // a land design opens straight on its map: there is no "Start with bare land" step any more
    must((await pg.getByRole("button", { name: "Start with bare land" }).count()) === 0, "a land design still offers to start with bare land");
    await mapSvg(pg).waitFor({ timeout: 30000 }); // 30 s, not 10: on a starved runner the map took up to 9.7 s to show (measured at 12 times CPU throttle)
    must((await items()).length === 0, "bare land has items");
    const land = await landOf();
    must(land.boundary?.length >= 3, "a new design has no property line to begin with");
    must(land.boundarySoft === true, `the first line is not a dreamed, flowing one (boundarySoft is ${land.boundarySoft})`);
    must(land.boundary.length > 4, `the first line has ${land.boundary.length} corners: that is a box, not a soft shape`);
    // the land's own frame is oblong for every design; the soft line inside it can by chance span a near square (118 by 116 was seen), so the frame is what is measured
    must(land.widthM / land.depthM > 1.15, `the first land is ${land.widthM} by ${land.depthM} meters, close to a square`);
    await openLandPanel(pg);
    const sum = (await (await openTab(pg, "Land")).innerText()).replace(/\s+/g, " ");
    must(/hectare|acre/.test(sum), `the land panel does not say the land's room: "${sum}"`);
    await pg.getByRole("button", { name: "Edit the line", exact: true }).waitFor();
    const how = pg.getByRole("group", { name: "How the line is drawn" });
    must((await how.getByRole("button", { name: "Draw my line as a flowing curve" }).getAttribute("aria-pressed")) === "true", "the flowing curve is not the pressed choice");
    must((await how.getByRole("button", { name: "Draw my line with its true corners" }).getAttribute("aria-pressed")) === "false", "the true corners choice is pressed on a soft line");
  });

  let img1 = null;
  await check("a picture: a real JPEG made in the page goes under the map, and the land's size follows it", pg, async () => {
    const jpeg = await makeJpeg(pg, 400, 300, 95);
    await pg.locator("#land-body input[type=file]").setInputFiles({ name: "aerial.jpg", mimeType: "image/jpeg", buffer: jpeg });
    await waitText(pg, "Your picture is in place", 15000);
    const land = await landOf();
    must(land.image && land.image.id, "the server holds no picture for the land");
    img1 = land.image;
    must(Math.abs(img1.pxW / img1.pxH - 4 / 3) < 0.02, `the picture is ${img1.pxW} by ${img1.pxH}, not 4 to 3`);
    // until the scale is set, the picture is laid across the land's width, and the land keeps its own size
    must(Math.abs(img1.pxW * img1.mPerPx - land.widthM) < 0.5, `the picture is ${(img1.pxW * img1.mPerPx).toFixed(1)} meters wide on a land ${land.widthM} meters wide`);
    must(img1.scaled === false, "a picture nobody has measured is marked as scaled");
    // the app fetches the picture with the design's own header and draws it from memory (a blob address)
    await until(async () => (await pg.locator("svg image[href^='blob:']").count()) > 0, 8000, "the picture drawn under the map");
    must(pg.__images.includes(`${img1.id} 200`), "the page never fetched the picture from the server");
  });
  await check("a file that is not a picture is refused kindly, and the picture stays", pg, async () => {
    const input = pg.locator("#land-body input[type=file]");
    await input.setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("my plans, written down") });
    await waitText(pg, "does not look like a picture", 5000);
    must(/JPEG, PNG or WebP/.test(await text(pg)), "the refusal does not say which pictures work");
    await input.setInputFiles({ name: "fake.jpg", mimeType: "image/jpeg", buffer: Buffer.from("this is not really a jpeg at all, only words") });
    await until(async () => /could not (open|add)/i.test(await text(pg)), 8000, "a kind refusal for a file that says it is a JPEG and is not");
    must((await landOf()).image?.id === img1.id, "the picture changed after a refused file");
  });

  /* ---- the scale ---- */
  await check("set the scale: two taps, the meters, and the land takes the picture's size", pg, async () => {
    await press(pg, pg.getByRole("button", { name: "Set the scale", exact: true }));
    await tapMap(pg, 0.2, 0.5);
    await tapMap(pg, 0.7, 0.5);
    const meters = pg.getByLabel("How far apart are they, in meters?", { exact: true });
    await meters.waitFor();
    const hint = await pg.getByText(/On the map they are [\d.]+ meters apart now/).first().innerText();
    const apart = Number(hint.match(/are ([\d.]+) meters/)[1]);
    must(apart > 10 && apart < 100, `the pins say they are ${apart} meters apart`);
    const typed = Math.round((apart / 2) * 10) / 10;
    await meters.fill(String(typed));
    const before = await landOf();
    await press(pg, pg.getByRole("button", { name: "Use this distance", exact: true }));
    // with a property line the panel says the land as room, not as a box, so the land's own width is read from the server
    await until(async () => (await landOf()).image?.scaled === true, 8000, "the scale to be kept");
    // and the page has had the server's answer too: the server holds the scale before the page hears back, and on a busy
    // machine the answer came after the next check had chosen Edit the line, and its drag was measured on the old land.
    // The scale tool closes only once the answer is in (its words can be replaced at once by what the change did to the edge)
    await pg.getByRole("button", { name: "Use this distance", exact: true }).waitFor({ state: "hidden", timeout: 8000 });
    const after = await landOf();
    const expectW = before.widthM * (typed / apart);
    must(Math.abs(after.widthM - expectW) < 1.5, `half the distance should halve the land: expected about ${expectW.toFixed(1)} meters wide, the land is ${after.widthM} by ${after.depthM}`);
    must(Math.abs(after.widthM / after.depthM - img1.pxW / img1.pxH) < 0.03, `the land is not the picture's shape: ${after.widthM} by ${after.depthM}`);
    const land = await landOf();
    must(land.image.scaled === true, "the picture is not marked as scaled");
    must(Math.abs(land.widthM - land.image.pxW * land.image.mPerPx) < 0.5, "the land is not as wide as the picture");
  });

  /* ---- the property line: the soft line is edited in place, a traced line keeps its corners ---- */
  /**
   * Drag a corner handle of the property line toward the middle of the map by 12 px, and wait until the server holds the move.
   * (It was 25 px: on a phone's map that made 1 soft shape in 170 a curve that crosses itself, which is rightly refused. At
   * 15 px and less none of 20,000 did.) When it waits in vain it says what the server answered and the line itself.
   * A corner near the edge of the map frame cannot be grabbed (its handle is half cut off), so one well inside the frame is chosen.
   */
  const dragACorner = async () => {
    const corners = (await landOf()).boundary;
    const n = corners.length;
    const frame = mapSvg(pg);
    await frame.evaluate((e) => e.scrollIntoView({ block: "center" }));
    // starting the tool scrolls the map into view smoothly: measure only when the page has stopped moving
    let was = null;
    await pg.waitForTimeout(500);
    for (let still = 0, i = 0; still < 4 && i < 40; i++) {
      await pg.waitForTimeout(200);
      const r = await frame.boundingBox();
      still = r && was && Math.abs(r.x - was.x) < 0.5 && Math.abs(r.y - was.y) < 0.5 ? still + 1 : 0;
      was = r;
    }
    const rect = await frame.boundingBox();
    must(rect, "the map has no place on the screen");
    let pick = null;
    for (let k = 1; k <= n && !pick; k++) {
      const handle = pg.getByRole("button", { name: new RegExp(`^Corner ${k} of ${n} of the property line`) });
      const b = await handle.boundingBox();
      if (!b) continue;
      const x = b.x + b.width / 2;
      const y = b.y + b.height / 2;
      if (x > rect.x + 30 && x < rect.x + rect.width - 30 && y > rect.y + 30 && y < rect.y + rect.height - 30) pick = { k, handle, x, y, label: await handle.getAttribute("aria-label") };
    }
    must(pick, `no corner of ${n} stands well inside the map frame to be grabbed`);
    const toX = rect.x + rect.width / 2 > pick.x ? 12 : -12;
    const toY = rect.y + rect.height / 2 > pick.y ? 12 : -12;
    const answers = [];
    const hear = (r) => { if ((r.request().postData() ?? "").includes('"land.set"')) answers.push(r.status()); };
    pg.on("response", hear);
    await pg.mouse.move(pick.x, pick.y);
    await pg.mouse.down();
    await pg.mouse.move(pick.x + toX, pick.y + toY, { steps: 6 });
    await pg.mouse.up();
    let now = null;
    let said = "";
    await until(async () => {
      now = await landOf();
      const c = now.boundary[pick.k - 1];
      if (c.x !== corners[pick.k - 1].x || c.y !== corners[pick.k - 1].y) return true;
      said = (await pg.locator("#main-content [role=status], .wr-notice").allInnerTexts()).join(" / ").replace(/\s+/g, " ").slice(0, 300);
      return false;
    }, 8000, () => `corner ${pick.k} of ${n}, dragged from ${Math.round(pick.x)},${Math.round(pick.y)} by ${toX},${toY} px, to be kept; the server answered ${answers.length ? answers.join(", ") : "nothing, for nothing was sent"}; the page says "${said}"; the map is ${Math.round(rect.width)} px for ${now?.widthM} by ${now?.depthM} m; the line, ${now?.boundarySoft ? "flowing" : "traced"}: ${JSON.stringify(corners)}`).finally(() => pg.off("response", hear));
    must((await pick.handle.getAttribute("aria-label")) !== pick.label, "the corner's label did not follow the drag");
  };
  const howDrawn = () => pg.getByRole("group", { name: "How the line is drawn" });
  await check("edit the soft property line that is already there: drag a corner, and it stays a flowing curve", pg, async () => {
    await openLandPanel(pg);
    const n = (await landOf()).boundary.length;
    await press(pg, pg.getByRole("button", { name: "Edit the line", exact: true }));
    await dragACorner();
    const land = await landOf();
    must(land.boundary.length === n, `the line had ${n} corners and now has ${land.boundary.length}`);
    must(land.boundarySoft === true, "dragging a corner of a flowing line turned it into a traced one");
    await press(pg, pg.getByRole("button", { name: "Done", exact: true }).first());
  });
  await check("trace it corner by corner: clear the line, tap four corners, close it: it keeps its true corners", pg, async () => {
    await openLandPanel(pg);
    await press(pg, pg.getByRole("button", { name: "Edit the line", exact: true }));
    // two buttons say "Clear the line" (the panel's and the tool's under the map): either clears it
    await press(pg, pg.getByRole("button", { name: "Clear the line", exact: true }).last());
    await until(async () => !(await landOf()).boundary, 8000, "the line to be cleared");
    await pg.getByText(/Tap each corner of your land in turn/).first().waitFor();
    for (const [x, y] of [[0.12, 0.15], [0.86, 0.1], [0.9, 0.8], [0.2, 0.9]]) await tapMap(pg, x, y);
    await press(pg, pg.getByRole("button", { name: "Close the line", exact: true }));
    await until(async () => (await landOf()).boundary?.length === 4, 8000, "the traced line to be kept");
    const land = await landOf();
    must(!land.boundarySoft, "a line tapped corner by corner is marked as a flowing one");
    await dragACorner();
    must(!(await landOf()).boundarySoft, "dragging a corner of a traced line made it flowing");
    await press(pg, pg.getByRole("button", { name: "Done", exact: true }).first());
    await openLandPanel(pg);
    await waitText(pg, "inside the line", 5000);
    must((await howDrawn().getByRole("button", { name: "Draw my line with its true corners" }).getAttribute("aria-pressed")) === "true", "the true corners choice is not the pressed one on a traced line");
  });
  await check("the choice: flowing curve or true corners, kept on the server both ways", pg, async () => {
    await openLandPanel(pg);
    const corners = (await landOf()).boundary;
    await press(pg, howDrawn().getByRole("button", { name: "Draw my line as a flowing curve" }));
    await until(async () => (await landOf()).boundarySoft === true, 8000, "the line to become a flowing curve");
    must(JSON.stringify((await landOf()).boundary) === JSON.stringify(corners), "choosing the flowing curve moved the corners");
    await press(pg, howDrawn().getByRole("button", { name: "Draw my line with its true corners" }));
    await until(async () => !(await landOf()).boundarySoft, 8000, "the line to get its true corners back");
    must(JSON.stringify((await landOf()).boundary) === JSON.stringify(corners), "choosing true corners moved the corners");
  });
  await check("start over from a soft shape: clear the line, then Start from a soft shape gives a flowing, irregular line again", pg, async () => {
    await openLandPanel(pg);
    await press(pg, pg.getByRole("button", { name: "Edit the line", exact: true }));
    await press(pg, pg.getByRole("button", { name: "Clear the line", exact: true }).last());
    await until(async () => !(await landOf()).boundary, 8000, "the line to be cleared");
    await press(pg, pg.getByRole("button", { name: "Start from a soft shape", exact: true }));
    await until(async () => (await landOf()).boundary?.length > 4, 8000, "the soft shape to be kept");
    must((await landOf()).boundarySoft === true, "a soft shape is not marked as flowing");
    await press(pg, pg.getByRole("button", { name: "Done", exact: true }).first());
    await openLandPanel(pg);
    await waitText(pg, "inside the line", 5000);
  });


  /* ---- a line only its curve makes cross itself ---- */
  // (CI's run 52488928036: the design looked at a flowing line's corners alone, the rules at its curve, so a corner dragged on a
  // phone went back with "Something in that did not fit" and no reason)
  /** the design with this line on it, opened afresh; `fn` changes it in vain, and the land it had is put back after */
  const refusedLine = (name, line, soft, words, fn) =>
    check(`a line that crosses itself only as a curve: ${name} is not sent, the line stays, and I say why where it is seen`, pg, async () => {
      const had = await landOf();
      const put = async (l) => must((await ctx.request.post(`${BASE}/api/w/do`, { data: { step: "land.set", widthM: l.widthM, depthM: l.depthM, boundary: l.boundary, ...(l.boundarySoft ? { boundarySoft: true } : {}), gate: l.gate }, headers: { "X-Wedding": sid, ...FRESH } })).ok(), "the server did not take the line this check needs");
      const sent = [];
      const hear = (r) => { if ((r.postData() ?? "").includes('"land.set"')) sent.push(r.postData()); };
      try {
        await put({ widthM: 100, depthM: 75, boundary: line, boundarySoft: soft, gate: { x: 50, y: 40 } });
        await pg.goto(`${BASE}/w/${sid}/design`);
        await ready(pg);
        await mapSvg(pg).waitFor({ timeout: 30000 });
        await openLandPanel(pg);
        pg.on("request", hear);
        await fn();
        const said = pg.getByText(words);
        await until(async () => (await said.count()) > 0, 15000, "the words that say why");
        // where the person is looking, under the site's bar and over the screen's foot
        const seen = await said.evaluateAll((els) => els.some((e) => { const r = e.getBoundingClientRect(); const bar = document.querySelector("header")?.getBoundingClientRect().bottom ?? 0; return r.height > 0 && r.top >= bar - 1 && r.bottom <= window.innerHeight + 1; }));
        must(seen, `the words are not on the screen: ${JSON.stringify(await said.evaluateAll((els) => els.map((e) => [Math.round(e.getBoundingClientRect().top), Math.round(e.getBoundingClientRect().bottom), window.innerHeight])))}`);
        must(await said.evaluateAll((els) => els.some((e) => e.closest("[role=status], [role=alert], [aria-live]"))), "the words are not in a place a screen reader speaks from");
        await pg.waitForTimeout(600);
        must(!sent.length, `it was sent all the same: ${sent[0]?.slice(0, 160)}`);
        must(!/Something in that did not fit/.test(await mainText(pg)), "the general words show as well");
        const now = await landOf();
        must(JSON.stringify(now.boundary) === JSON.stringify(line) && !!now.boundarySoft === soft, `the line did not stay as it was: ${JSON.stringify(now.boundary)}`);
      } finally {
        pg.off("request", hear);
        await put(had);
        await pg.goto(`${BASE}/w/${sid}/design`);
        await ready(pg);
      }
    });
  const onScreen = (m) => mapSvg(pg).evaluate((svg, [x, y]) => { const p = new DOMPoint(x, y).matrixTransform(svg.getScreenCTM()); return { x: p.x, y: p.y }; }, [m.x, m.y]);
  const FLOWING = [{ x: 57, y: 30 }, { x: 37, y: 10 }, { x: 16, y: 52 }, { x: 80, y: 51 }];
  const FIVE = [{ x: 45, y: 26 }, { x: 75, y: 37 }, { x: 72, y: 11 }, { x: 84, y: 63 }, { x: 44, y: 43 }];
  const TRACED = [{ x: 35, y: 47 }, { x: 76, y: 17 }, { x: 73, y: 57 }, { x: 19, y: 48 }];
  const editLine = async () => {
    await press(pg, pg.getByRole("button", { name: "Edit the line", exact: true }));
    await pg.getByRole("button", { name: /^Corner 1 of/ }).waitFor();
    await mapSvg(pg).evaluate((e) => e.scrollIntoView({ block: "center", behavior: "instant" }));
    await pg.waitForTimeout(900); // the tool's own scroll has ended
  };
  await refusedLine("a corner dragged", FLOWING, true, /^That line crosses itself/, async () => {
    await editLine();
    const from = await onScreen(FLOWING[0]);
    const to = await onScreen({ x: 83, y: 50 });
    await pg.mouse.move(from.x, from.y);
    await pg.mouse.down();
    await pg.mouse.move(to.x, to.y, { steps: 6 });
    await pg.mouse.up();
  });
  await refusedLine("a corner taken away", FIVE, true, /^That line crosses itself/, async () => {
    await editLine();
    await pg.getByRole("button", { name: /^Corner 1 of 5/ }).focus();
    await press(pg, pg.getByRole("button", { name: "Remove this corner", exact: true }));
  });
  await refusedLine("the choice of a flowing curve", TRACED, false, /^Drawn as a flowing curve, your line crosses itself/, async () => {
    await press(pg, howDrawn().getByRole("button", { name: "Draw my line as a flowing curve" }));
  });

  /* ---- late answers ---- */
  // On a slow phone the server has kept a thing before the page hears so, and the person has gone on to the next tool, or
  // taken the same one up again. A tool that ends when its answer comes must end only itself. Each check holds one answer
  // back until the person has gone on, lets it come, and looks at what they were doing. The design is put back after each
  /** `first` sends the step whose body holds `body`; the server keeps it; `meanwhile` is done; then the page hears */
  const lateAnswer = async (body, first, meanwhile) => {
    let keep;
    let letGo;
    const kept = new Promise((r) => (keep = r));
    const go = new Promise((r) => (letGo = r));
    let answered = null;
    let heard = false;
    const hold = (route) => {
      if (answered || !(route.request().postData() ?? "").includes(body)) return route.fallback();
      answered = (async () => {
        const answer = await route.fetch();
        keep();
        await go;
        await route.fulfill({ response: answer });
        heard = true;
      })();
      // a check that has failed may have left the page: its answer has nowhere to go
      answered.catch(() => {});
      return answered.catch(() => {});
    };
    await pg.route("**/api/w/do", hold);
    try {
      await first();
      await Promise.race([kept, pg.waitForTimeout(30000).then(() => must(false, `no step with ${body} was sent`))]);
      await meanwhile();
      must(!heard, "the page heard before the person went on, so this check tested nothing");
      letGo();
      await until(async () => heard, 30000, "the page to hear the late answer");
      // the page takes the answer in: nothing on it changes afterwards, so there is no sign to wait for but its own next frames
      await pg.waitForTimeout(600);
    } finally {
      letGo();
      await answered?.catch(() => {});
      await pg.unroute("**/api/w/do", hold).catch(() => {});
    }
  };
  const step = async (data) => {
    const r = await ctx.request.post(`${BASE}/api/w/do`, { data, headers: { "X-Wedding": sid, ...FRESH } });
    must(r.ok(), `${data.step} answered ${r.status()}`);
  };
  /** a check with a fresh page, whose things and whose land are put back after it */
  const lateCheck = (name, fn) =>
    check(`late answer: ${name}`, pg, async () => {
      const land = await landOf();
      const had = new Set((await items()).map((i) => i.id));
      try {
        await goStage(pg, "design");
        await mapSvg(pg).waitFor({ timeout: 30000 });
        await closeDetails(pg);
        await fn();
      } finally {
        for (const i of await items()) if (!had.has(i.id)) await step({ step: "item.remove", id: i.id });
        await step({ step: "land.set", widthM: land.widthM, depthM: land.depthM });
        await step({ step: "land.set", boundary: land.boundary ?? null, ...(land.boundary && land.boundarySoft ? { boundarySoft: true } : {}) });
      }
    });
  /** the tool that is on (a phone shows the tools in its Plant tab) */
  const toolsOn = async () => {
    if (phone) await openTab(pg, "Plant");
    return toolOn(pg);
  };
  /** choose A line and tap two points of it, as the person who has gone on does */
  const TWO = [[0.3, 0.45], [0.6, 0.55]];
  const twoPoints = async () => {
    await moreTool(pg, "A line", { again: (await toolsOn()) === "A line" });
    for (const [x, y] of TWO) await tapMap(pg, x, y);
    await pg.getByRole("button", { name: "Finish the line", exact: true }).waitFor();
  };
  /** that line is still being drawn, and both its points are kept when it is finished */
  const lineStands = async (role = "path") => {
    must((await toolsOn()) === "A line", `the late answer put away the line being drawn: the tool on is ${await toolOn(pg)}`);
    const finish = pg.getByRole("button", { name: "Finish the line", exact: true });
    must((await finish.count()) === 1, "the late answer took the points of the line being drawn");
    const had = new Set((await items()).map((i) => i.id));
    await press(pg, finish);
    const line = await until(async () => (await items()).find((i) => i.role === role && !had.has(i.id)), 30000, "the line to be kept");
    // the very points tapped, not two of something else's
    const { widthM, depthM } = await landOf();
    const where = (line.path ?? []).map((p) => [p.x / widthM, p.y / depthM]);
    must(where.length === 2 && where.every(([x, y], i) => Math.abs(x - TWO[i][0]) < 0.05 && Math.abs(y - TWO[i][1]) < 0.05), `the line was kept through ${where.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(" and ")} of the land, tapped at ${TWO.map((t) => t.join(",")).join(" and ")}`);
  };
  const setScale = async () => {
    await openLandPanel(pg);
    await press(pg, pg.getByRole("button", { name: "Set the scale", exact: true }));
    await tapMap(pg, 0.2, 0.5);
    await tapMap(pg, 0.7, 0.5);
    // the distance they are apart already, so the land keeps its size and what is drawn meanwhile stays on it
    const hint = await pg.getByText(/On the map they are [\d.]+ meters apart now/).first().innerText();
    await pg.getByLabel("How far apart are they, in meters?", { exact: true }).fill(hint.match(/are ([\d.]+) meters/)[1]);
    await press(pg, pg.getByRole("button", { name: "Use this distance", exact: true }));
  };
  const traceLine = async (button) => {
    await openLandPanel(pg);
    await press(pg, pg.getByRole("button", { name: "Edit the line", exact: true }));
    await press(pg, pg.getByRole("button", { name: "Clear the line", exact: true }).last());
    await pg.getByText(/Tap each corner of your land in turn/).first().waitFor();
    for (const [x, y] of [[0.12, 0.15], [0.86, 0.12], [0.88, 0.8], [0.2, 0.88]]) await tapMap(pg, x, y);
    await press(pg, pg.getByRole("button", { name: button, exact: true }).first());
  };
  /** the palette's button for what is chosen next: pressed, and still pressed once the late answer is in */
  let next = null;
  const chooseNext = async () => {
    next = (await paletteGroup(pg, "Food forest")).getByRole("button", { name: /^Low tree/ });
    await press(pg, next);
    await until(async () => (await next.getAttribute("aria-pressed")) === "true", 30000, "the low tree to be chosen");
  };
  const nextStands = async () => {
    must((await next.getAttribute("aria-pressed")) === "true", "the late answer took what had been chosen since");
    must((await pg.getByRole("button", { name: "Done", exact: true }).count()) > 0, `the late answer put away the tool taken up since: the tool on is ${await toolOn(pg)}`);
  };
  await lateCheck("Set the scale leaves the line drawn since", async () => {
    await lateAnswer('"land.set"', setScale, twoPoints);
    await lineStands();
  });
  await lateCheck("Set the scale, opened again before the answer, stays open and keeps its new pin", async () => {
    await lateAnswer('"land.set"', setScale, async () => {
      await openLandPanel(pg);
      await press(pg, pg.getByRole("button", { name: "Set the scale", exact: true }));
      await tapMap(pg, 0.3, 0.4);
      await pg.getByText("Now tap the second spot.").first().waitFor();
    });
    must((await pg.getByText("Now tap the second spot.").count()) > 0, "the late answer closed Set the scale, opened again, or took its pin");
  });
  for (const button of ["Close the line", "Done"])
    await lateCheck(`a property line closed with ${button} leaves the line drawn since`, async () => {
      await lateAnswer('"boundary":[', () => traceLine(button), twoPoints);
      await lineStands();
    });
  await lateCheck("a line finished leaves the next line drawn since", async () => {
    await lateAnswer(
      '"item.add"',
      async () => {
        await twoPoints();
        await press(pg, pg.getByRole("button", { name: "Finish the line", exact: true }));
      },
      twoPoints,
    );
    await lineStands();
  });
  await lateCheck("a remembrance tree placed leaves what was chosen since", async () => {
    await pg.goto(`${BASE}/w/${sid}/design?place=remembrance`);
    await ready(pg);
    await mapSvg(pg).waitFor({ timeout: 30000 });
    await pg.getByRole("button", { name: "Done", exact: true }).first().waitFor();
    await lateAnswer('"remembrance":true', () => tapMap(pg, 0.5, 0.5), chooseNext);
    await nextStands();
  });
  await lateCheck("the family grove placed leaves what was chosen since", async () => {
    const grove = (await paletteGroup(pg, "Shelter and ways")).getByRole("button", { name: /^The family grove/ });
    await press(pg, grove);
    await lateAnswer('"grove":true', () => tapMap(pg, 0.5, 0.5), chooseNext);
    await nextStands();
  });
  // (the read of PR 121: Done kept the choice, so Place and a tap stood a second grove, and a second remembrance tree)
  const done = async () => {
    await closeDetails(pg);
    await press(pg, pg.getByRole("button", { name: "Done", exact: true }).first());
    await until(async () => (await toolsOn()) === "Select a thing", 30000, "the tools to go back to Select");
  };
  const placeAgain = async () => {
    await closeDetails(pg);
    if (phone) await openTab(pg, "Plant");
    await press(pg, pg.getByRole("button", { name: "Place a thing", exact: true }));
    await tapMap(pg, 0.35, 0.6);
  };
  const once = {
    "the family grove": {
      body: '"grove":true',
      is: (i) => i.grove === true,
      choose: async () => press(pg, (await paletteGroup(pg, "Shelter and ways")).getByRole("button", { name: /^The family grove/ })),
    },
    "a remembrance tree": {
      body: '"remembrance":true',
      is: (i) => i.remembrance === true,
      choose: async () => {
        await pg.goto(`${BASE}/w/${sid}/design?place=remembrance`);
        await ready(pg);
        await mapSvg(pg).waitFor({ timeout: 30000 });
        await pg.getByRole("button", { name: "Done", exact: true }).first().waitFor();
      },
    },
  };
  /** the answer to the first step whose body holds `body` never comes, though the server keeps it; with `down`, nothing gets through after it */
  const dropAnswer = async (body, down = false) => {
    let keep;
    const kept = new Promise((r) => (keep = r));
    let dropped = false;
    const drop = async (route) => {
      if (dropped || !(route.request().postData() ?? "").includes(body)) return dropped && down ? route.abort("connectionreset") : route.fallback();
      dropped = true;
      await route.fetch();
      keep();
      await route.abort("connectionreset");
    };
    await pg.route("**/api/w/**", drop);
    return { kept: () => Promise.race([kept, pg.waitForTimeout(30000).then(() => must(false, "nothing was sent"))]), end: () => pg.unroute("**/api/w/**", drop).catch(() => {}) };
  };
  /** a thing just placed is the one chosen, its details open, and Undo takes it back */
  const stands = async (it, what) => {
    if (phone) await detailSheet(pg).waitFor({ timeout: 5000 }).catch(() => must(false, `${what} was found, and its details did not open`));
    else must(await pg.locator(`[data-item="${it.id}"][data-selected], [data-hit="${it.id}"][aria-pressed="true"], [data-hit="${it.id}"][data-selected]`).count().then((n) => n > 0, () => false) || !/Nothing chosen yet/.test(await mainText(pg)), `${what} was found, and is not the one chosen`);
    await closeDetails(pg);
    const undo = pg.getByRole("button", { name: /^Undo: / }).first();
    must((await undo.count()) > 0, `${what} was found, and there is no Undo for it`);
    await press(pg, undo);
    await until(async () => !(await items()).some((i) => i.id === it.id), 15000, `Undo to take ${what} back`);
  };
  for (const [what, o] of Object.entries(once))
    for (const when of ["after", "before"])
      await lateCheck(`${what}, then Done, then Place and a tap ${when} the answer comes, stands once`, async () => {
        await o.choose();
        await lateAnswer(o.body, () => tapMap(pg, 0.5, 0.45), async () => {
          await done();
          if (when === "before") await placeAgain();
        });
        if (when === "after") await placeAgain();
        await pg.waitForTimeout(1500); // a second one would be on the server by now: there is no sign to wait for when none is sent
        const many = (await items()).filter(o.is).length;
        must(many === 1, `${what} stands ${many} times`);
      });
  await lateCheck("a food forest plant placed asks nothing over the line drawn since", async () => {
    await press(pg, (await paletteGroup(pg, "Food forest")).getByRole("button", { name: /^Low tree/ }));
    await lateAnswer('"item.add"', () => tapMap(pg, 0.5, 0.35), twoPoints);
    must((await pg.getByRole("heading", { name: "What is it?" }).count()) === 0, "the late answer opened What is it? over the line being drawn");
    await lineStands();
  });
  await lateCheck("a plant placed just before Done still opens its details", async () => {
    await press(pg, (await paletteGroup(pg, "Fruit")).getByRole("button").first());
    await lateAnswer('"item.add"', () => tapMap(pg, 0.5, 0.35), done);
    if (phone) await detailSheet(pg).waitFor({ timeout: 5000 });
    else must((await pg.getByRole("tab", { name: "Details", exact: true }).getAttribute("aria-selected")) === "true", "its details are not open beside the map");
  });
  await lateCheck("a child's tree placed leaves the next child's name", async () => {
    await moreTool(pg, "A child's tree");
    const field = pg.getByLabel("The child's name, if they have one", { exact: true });
    await field.fill("Ana");
    await lateAnswer('"item.add"', () => tapMap(pg, 0.5, 0.4), () => field.fill("Ben"));
    await closeDetails(pg);
    must((await field.inputValue()) === "Ben", `the late answer took the next child's name: the field holds "${await field.inputValue()}"`);
  });
  await lateCheck("a row placed leaves the next row's start", async () => {
    await moreTool(pg, "A row");
    await tapMap(pg, 0.35, 0.4);
    await lateAnswer('"item.add"', () => tapMap(pg, 0.55, 0.4), () => tapMap(pg, 0.35, 0.6));
    const had = new Set((await items()).map((i) => i.id));
    must(!phone || (await detailSheet(pg).count()) === 0, "the late answer lifted the first row's sheet over the second");
    await tapMap(pg, 0.55, 0.6);
    const two = await until(async () => (await items()).find((i) => i.row && !had.has(i.id)), 15000, "the second row to be kept, from the tap made while the first was on its way");
    const depth = (await landOf()).depthM;
    must(Math.abs(two.at.y / depth - 0.6) < 0.05, `the second row starts ${Math.round((two.at.y / depth) * 100)} percent down the land, not at the 60 tapped`);
  });
  await lateCheck("an area placed leaves the next area's oval", async () => {
    await moreTool(pg, "An area");
    await tapMap(pg, 0.4, 0.4);
    const put = pg.getByRole("button", { name: "Place it here", exact: true });
    await lateAnswer('"item.add"', () => press(pg, put.first()), () => tapMap(pg, 0.6, 0.6));
    must((await put.count()) > 0, "the late answer took the next area's oval");
    must(!phone || (await detailSheet(pg).count()) === 0, "the late answer lifted the first area's sheet over the second");
  });
  await lateCheck("a new shape kept with Done lifts no sheet over the line drawn since", async () => {
    await press(pg, (await paletteGroup(pg, "Custom features")).getByRole("button", { name: /^An area of your own shape/ }));
    for (const [x, y] of [[0.4, 0.4], [0.6, 0.4], [0.6, 0.6], [0.4, 0.6]]) await tapMap(pg, x, y);
    await lateAnswer('"item.add"', () => press(pg, pg.getByRole("button", { name: "Done", exact: true }).first()), twoPoints);
    must(!phone || (await detailSheet(pg).count()) === 0, "the late answer lifted the shape's sheet over the line being drawn");
    await lineStands();
  });
  for (const then of ["keeps the corners tapped meanwhile", "never lands in the line drawn since"])
    await lateCheck(`a corner taken where you stand ${then}`, async () => {
      // the map is tied to the land, as Walk the land ties it, and the reading comes when the check says
      const { widthM, depthM } = await landOf();
      const planId = (await viewOf(ctx, sid)).plan.id;
      await pg.evaluate(([id, w, d]) => window.localStorage.setItem(`wr-walk-fit-${id}`, JSON.stringify({ v: 1, lat0: 10, lon0: 20, mx: w / 2, my: d / 2, k: 1, theta: 0 })), [planId, widthM, depthM]);
      await pg.reload();
      await ready(pg);
      await mapSvg(pg).waitFor({ timeout: 30000 });
      const readings = () =>
        pg.evaluate(() => {
          window.__readings = [];
          navigator.geolocation.getCurrentPosition = (ok) => window.__readings.push(() => ok({ coords: { latitude: 10, longitude: 20, accuracy: 4 }, timestamp: Date.now() }));
        });
      const answer = async () => {
        await until(async () => pg.evaluate(() => window.__readings.length > 0), 30000, "a reading to be asked for");
        await pg.evaluate(() => window.__readings.shift()());
        await pg.waitForTimeout(600);
      };
      const spot = pg.getByRole("button", { name: "Add this spot to the property line", exact: true });
      const openLine = async () => {
        await openLandPanel(pg);
        await press(pg, pg.getByRole("button", { name: "Edit the line", exact: true }));
        await press(pg, pg.getByRole("button", { name: "Clear the line", exact: true }).last());
        await pg.getByText(/Tap each corner of your land in turn/).first().waitFor();
      };
      try {
        await readings();
        await openLine();
        await tapMap(pg, 0.12, 0.15);
        await press(pg, spot);
        if (then.startsWith("keeps")) {
          await tapMap(pg, 0.86, 0.12);
          await answer();
          must((await pg.getByText(/^3 corners so far/).count()) > 0, "a corner tapped while I was finding them was lost");
        } else {
          await twoPoints();
          await answer();
          await lineStands();
        }
      } finally {
        await pg.evaluate((id) => window.localStorage.removeItem(`wr-walk-fit-${id}`), planId).catch(() => {});
        await pg.reload();
        await ready(pg);
      }
    });
  await lateCheck("a child's corner placed leaves the line drawn since", async () => {
    await openTab(pg, "Grow");
    const fold = pg.getByRole("button", { name: /^A corner for a child/ });
    if ((await fold.getAttribute("aria-expanded")) !== "true") await press(pg, fold);
    await pg.getByLabel("Their name, or a pet name", { exact: true }).fill("Wren");
    await press(pg, pg.getByRole("button", { name: "Draw the corner on the map", exact: true }));
    await lateAnswer('"item.add"', () => tapMap(pg, 0.5, 0.5), twoPoints);
    await lineStands();
  });
  for (const how of ["closed on its first point", "kept with Done"])
    await lateCheck(`a shape drawn again, ${how}, leaves the line drawn since`, async () => {
      const ring = [[0.4, 0.4], [0.6, 0.4], [0.6, 0.6], [0.4, 0.6]];
      await press(pg, (await paletteGroup(pg, "Custom features")).getByRole("button", { name: /^An area of your own shape/ }));
      const had = new Set((await items()).map((i) => i.id));
      for (const [x, y] of [...ring, ring[0]]) await tapMap(pg, x, y);
      await until(async () => (await items()).find((i) => i.outline && !had.has(i.id)), 30000, "the shape to be kept");
      await press(pg, pg.getByRole("button", { name: "Done", exact: true }).first());
      // the shape just drawn is the one selected, so its details are the ones open
      await press(pg, (await openDetails(pg)).getByRole("button", { name: "Draw it again", exact: true }));
      const again = ring.map(([x, y]) => [x, y + 0.03]);
      for (const [x, y] of again) await tapMap(pg, x, y);
      await lateAnswer('"item.update"', () => (how === "kept with Done" ? press(pg, pg.getByRole("button", { name: "Done", exact: true }).first()) : tapMap(pg, ...again[0])), twoPoints);
      await lineStands();
    });

  // (the read of PR 121: the line dropped after the server had kept the first one, and another tap stood a second)
  for (const [what, o] of Object.entries(once))
    for (const back of ["at once", "only by the next tap"])
      await lateCheck(`${what} whose answer never came, the line back ${back}, stands once after another tap`, async () => {
        await o.choose();
        let keep;
        const kept = new Promise((r) => (keep = r));
        let dropped = false;
        const drop = async (route) => {
          if (dropped || !(route.request().postData() ?? "").includes(o.body)) return dropped && back !== "at once" ? route.abort("connectionreset") : route.fallback();
          dropped = true;
          await route.fetch();
          keep();
          await route.abort("connectionreset");
        };
        await pg.route("**/api/w/**", drop);
        try {
          await tapMap(pg, 0.5, 0.45);
          await Promise.race([kept, pg.waitForTimeout(30000).then(() => must(false, "nothing was sent"))]);
          await pg.waitForTimeout(1500);
        } finally {
          await pg.unroute("**/api/w/**", drop).catch(() => {});
        }
        await placeAgain();
        await pg.waitForTimeout(1500); // a second one would be on the server by now
        const many = (await items()).filter(o.is).length;
        must(many === 1, `${what} stands ${many} times`);
      });
  for (const back of ["at once", "only by the next press"])
    await lateCheck(`an area whose answer never came, the line back ${back}, is one area after Place it here again`, async () => {
      await moreTool(pg, "An area");
      await tapMap(pg, 0.4, 0.4);
      const had = new Set((await items()).map((i) => i.id));
      const put = pg.getByRole("button", { name: "Place it here", exact: true }).first();
      let keep;
      const kept = new Promise((r) => (keep = r));
      let dropped = false;
      const drop = async (route) => {
        if (dropped || !(route.request().postData() ?? "").includes('"item.add"')) return dropped && back !== "at once" ? route.abort("connectionreset") : route.fallback();
        dropped = true;
        await route.fetch();
        keep();
        await route.abort("connectionreset");
      };
      await pg.route("**/api/w/**", drop);
      try {
        await press(pg, put);
        await Promise.race([kept, pg.waitForTimeout(30000).then(() => must(false, "nothing was sent"))]);
        await pg.waitForTimeout(1500);
      } finally {
        await pg.unroute("**/api/w/**", drop).catch(() => {});
      }
      // found at once, its oval is gone and there is nothing to press again; otherwise the person presses again
      if (await put.count()) {
        await closeDetails(pg);
        await press(pg, put);
      }
      await pg.waitForTimeout(1500);
      const stood = (await items()).filter((i) => !had.has(i.id));
      must(stood.length === 1, `${stood.length} areas stand`);
      await stands(stood[0], "the area");
      must((await put.count()) === 0, "the oval is still there after its area was placed");
    });
  // (the read of PR 128: what was found was only said to be placed; and a new area was taken for the lost one, and dropped)
  for (const [what, o] of Object.entries(once))
    await lateCheck(`${what} whose answer never came is chosen once it is found, and Undo takes it back`, async () => {
      await o.choose();
      const drop = await dropAnswer(o.body);
      await tapMap(pg, 0.5, 0.45);
      await drop.kept();
      await pg.waitForTimeout(1500);
      await drop.end();
      const [it, more] = (await items()).filter(o.is);
      must(it && !more, `${what} does not stand once`);
      await stands(it, what);
    });
  const lostArea = async () => {
    await moreTool(pg, "An area");
    await tapMap(pg, 0.4, 0.4);
    const had = new Set((await items()).map((i) => i.id));
    const drop = await dropAnswer('"item.add"', true);
    await press(pg, pg.getByRole("button", { name: "Place it here", exact: true }).first());
    await drop.kept();
    await pg.waitForTimeout(800);
    return { had, end: drop.end };
  };
  await lateCheck("an area made smaller after its answer was lost is placed at its new size", async () => {
    const lost = await lostArea();
    await pg.getByLabel(/^(Width|How wide|Wide)/).first().fill("9");
    await lost.end();
    await press(pg, pg.getByRole("button", { name: "Place it here", exact: true }).first());
    await until(async () => (await items()).some((i) => !lost.had.has(i.id) && i.area?.w === 9), 15000, "the area at the size it was given before the second press");
  });
  await lateCheck("an area placed close by meanwhile is not taken for the one that never arrived", async () => {
    await moreTool(pg, "An area");
    await tapMap(pg, 0.4, 0.4);
    const never = (route) => ((route.request().postData() ?? "").includes('"item.add"') ? route.abort("connectionreset") : route.fallback());
    let asked = null;
    const hear = (r) => { if ((r.postData() ?? "").includes('"item.add"')) asked ??= JSON.parse(r.postData()).item; };
    pg.on("request", hear);
    await pg.route("**/api/w/do", never);
    try {
      await press(pg, pg.getByRole("button", { name: "Place it here", exact: true }).first());
      await until(async () => asked, 15000, "the area to be sent");
      await step({ step: "item.add", item: { ...asked, at: { x: asked.at.x + 0.6, y: asked.at.y } } });
      await pg.waitForTimeout(1200);
    } finally {
      pg.off("request", hear);
      await pg.unroute("**/api/w/do", never).catch(() => {});
    }
    const put = pg.getByRole("button", { name: "Place it here", exact: true }).first();
    must((await put.count()) > 0, "the area close by was taken for this one: the oval is gone");
    await press(pg, put);
    await until(async () => (await items()).some((i) => i.area && i.at && Math.abs(i.at.x - asked.at.x) < 0.01 && Math.abs(i.at.y - asked.at.y) < 0.01), 15000, "the area to stand where it was put");
  });
  await lateCheck("the family grove added from the list while the map's is on its way stands once", async () => {
    await once["the family grove"].choose();
    const quiet = (route) => route.abort("connectionreset"); // the page does not hear of the map's grove by itself meanwhile
    await pg.route("**/api/w/me*", quiet);
    try {
      await lateAnswer('"grove":true', () => tapMap(pg, 0.5, 0.45), async () => {
        await closeDetails(pg);
        await press(pg, pg.getByRole("group", { name: "See the design as" }).getByRole("button", { name: "List", exact: true }));
        await press(pg, pg.getByRole("button", { name: "Add something without the map", exact: true }));
        const form = pg.locator("form").filter({ has: pg.getByRole("heading", { name: "Add something", exact: true }) });
        await form.getByLabel("What is it?").selectOption({ label: "The family grove" });
        await press(pg, form.getByRole("button", { name: "Add to the design", exact: true }));
        // said in the form, in plain words, not only that something is full
        const why = form.getByText(/This design already has a family grove/);
        await why.waitFor({ timeout: 15000 });
        await why.scrollIntoViewIfNeeded();
      });
      const many = (await items()).filter((i) => i.grove).length;
      must(many === 1, `the family grove stands ${many} times`);
    } finally {
      await pg.unroute("**/api/w/me*", quiet).catch(() => {});
      await pg.reload();
      await ready(pg);
      await press(pg, pg.getByRole("group", { name: "See the design as" }).getByRole("button", { name: "Map", exact: true }));
    }
  });
  await lateCheck("a family grove tapped when the other partner has just placed theirs is not placed, and I say the design already has one", async () => {
    await once["the family grove"].choose();
    const { widthM, depthM } = await landOf();
    let deaf = true; // the page has not heard of theirs when the tap is made, and hears once its own is refused
    const quiet = (route) => (deaf ? route.abort("connectionreset") : route.fallback());
    const refused = (r) => r.url().includes("/api/w/do") && (r.request().postData() ?? "").includes('"grove":true') && void (deaf = false);
    await pg.route("**/api/w/me*", quiet);
    pg.on("response", refused);
    // the general notice above the land must not come and go meanwhile: it moved the map 160 px for a tenth of a second
    await pg.evaluate(() => {
      window.__noticed = 0;
      const see = () => { for (const n of document.querySelectorAll(".wr-shell > .wr-shell-col")) if (/already has a family grove/.test(n.textContent)) window.__noticed++; };
      window.__seeing = new MutationObserver(see);
      window.__seeing.observe(document.body, { childList: true, subtree: true, characterData: true });
    });
    try {
      await step({ step: "item.add", item: { role: "zone", grove: true, label: "the family grove", at: { x: widthM * 0.25, y: depthM * 0.7 }, area: { w: 8, h: 8 }, qty: 1, when: "day", gift: { open: false } } });
      await tapMap(pg, 0.65, 0.35);
      const said = () => mainText(pg);
      await until(async () => /This design already has a family grove/.test(await said()), 15000, "the words that the design already has one");
      const line = pg.getByText(/This design already has a family grove/).first();
      const box = await line.boundingBox();
      const h = pg.viewportSize().height;
      must(box && box.y >= 0 && box.y + box.height <= h, `the words are not on the screen: ${JSON.stringify(box)} of ${h}`);
      must(!/Placed the family grove/.test(await said()), "I say the grove was placed, and it was not");
      must((await items()).filter((i) => i.grove).length === 1, "two groves stand");
      const noticed = await pg.evaluate(() => (window.__seeing.disconnect(), window.__noticed));
      must(noticed === 0, "the notice above the land came and went as well");
      must((await toolsOn()) === "Select a thing", `the grove is still in the hand: the tool on is ${await toolOn(pg)}`);
    } finally {
      pg.off("response", refused);
      await pg.unroute("**/api/w/me*", quiet).catch(() => {});
    }
  });
  await lateCheck("Place it here pressed twice before the answer makes one area", async () => {
    await moreTool(pg, "An area");
    await tapMap(pg, 0.4, 0.4);
    const had = new Set((await items()).map((i) => i.id));
    const put = pg.getByRole("button", { name: "Place it here", exact: true }).first();
    await lateAnswer('"item.add"', () => press(pg, put), async () => {
      await press(pg, put);
      await pg.waitForTimeout(800);
    });
    const many = (await items()).filter((i) => !had.has(i.id)).length;
    must(many === 1, `${many} areas were made`);
  });
  // (the second read of PR 112: "Alexandra and Christopher" took three rows, and the zoom row went off the screen)
  if (!phone)
    await check("a design with a long name keeps the stages' line to one row, its zoom row in view", pg, async () => {
      const was = pg.viewportSize();
      const { name, couple } = (await viewOf(ctx, sid)).plan;
      const wrong = [];
      try {
        await step({ step: "plan.name", name: "The long meadow of Alexandra and Christopher" });
        await step({ step: "couple.set", seat: "a", name: "Alexandra Constantinopoulos" });
        for (const [w, h] of [[1024, 768], [1100, 700], [1280, 800]]) {
          await pg.setViewportSize({ width: w, height: h });
          await pg.goto(`${BASE}/w/${sid}/design`);
          await ready(pg);
          await landTall(pg);
          const line = await pg.locator("[data-stage-line]").evaluate((el) => Math.round(el.getBoundingClientRect().height));
          const ends = await zoomEnds(pg);
          if (line > 64) wrong.push(`at ${w} by ${h} the line is ${line} px tall`);
          if (ends > h) wrong.push(`at ${w} by ${h} the zoom row ends at ${ends} px`);
        }
      } finally {
        await pg.setViewportSize(was);
        await step({ step: "plan.name", name });
        await step({ step: "couple.set", seat: "a", name: couple.seats.a.name ?? null });
        await pg.goto(`${BASE}/w/${sid}/design`);
        await ready(pg);
      }
      must(!wrong.length, wrong.join("; "));
    });

  /* ---- plants by layer ---- */
  let first = null;
  await check("place a layer plant from the Food forest group and name it from the land's own suggestions", pg, async () => {
    const group = await paletteGroup(pg, "Food forest");
    await press(pg, group.getByRole("button", { name: /^Low tree/ }));
    await tapMap(pg, 0.35, 0.35);
    await pg.getByRole("heading", { name: "What is it?" }).waitFor();
    const sugg = pg.getByRole("group", { name: "Plants that suit your land" });
    await sugg.waitFor();
    const names = await sugg.getByRole("button").allInnerTexts();
    must(names.length > 0, "no suggestions for a low tree");
    first = names[0].trim();
    await press(pg, sugg.getByRole("button").first());
    await pg.getByRole("heading", { name: "What is it?" }).waitFor({ state: "hidden" });
    const placed = (await items()).filter((i) => i.role === "layer-plant");
    must(placed.length === 1 && placed[0].layer === 2, `expected one low tree, the server holds ${JSON.stringify(placed.map((i) => [i.layer, i.label]))}`);
    must(placed[0].label.toLowerCase().startsWith(first.toLowerCase().slice(0, 8)), `named "${placed[0].label}", not "${first}"`);
    must(placed[0].plantId, "the plant has no plant id after choosing a suggestion");
  });
  const OWN = "Moonberry of the north gate";
  await check("place a second layer plant (a shrub) and name it in your own words", pg, async () => {
    const group = await paletteGroup(pg, "Food forest");
    await press(pg, group.getByRole("button", { name: /^Shrub/ }));
    await tapMap(pg, 0.6, 0.35);
    await pg.getByRole("heading", { name: "What is it?" }).waitFor();
    await pg.getByLabel("Or type its name", { exact: true }).fill(OWN);
    await press(pg, pg.getByRole("button", { name: "Save its name", exact: true }));
    await pg.getByRole("heading", { name: "What is it?" }).waitFor({ state: "hidden" });
    const shrub = (await items()).find((i) => i.role === "layer-plant" && i.layer === 3);
    must(shrub && shrub.label === OWN, `the shrub is called "${shrub?.label}"`);
  });
  await check("Duplicate, and More like this", pg, async () => {
    await openDetails(pg);
    const n0 = (await items()).length;
    await press(pg, pg.getByRole("button", { name: "Duplicate", exact: true }));
    await until(async () => (await items()).length === n0 + 1, 8000, "a duplicate to appear");
    // the copy is the selected one now: its details are the ones in reach
    await openDetails(pg);
    await press(pg, pg.getByRole("button", { name: "More like this", exact: true }));
    await pg.getByText("Tap the land to add another", { exact: false }).first().waitFor();
    await tapMap(pg, 0.5, 0.62);
    await until(async () => (await items()).length === n0 + 2, 8000, "a stamped copy to appear");
    await press(pg, pg.getByRole("button", { name: "Done", exact: true }).first());
    const shrubs = (await items()).filter((i) => i.label === OWN);
    must(shrubs.length === 3, `expected three Moonberries (one placed, one duplicated, one stamped), found ${shrubs.length}`);
  });

  /* ---- a creek ---- */
  await check("draw a creek point by point, and Finish the line", pg, async () => {
    const group = await paletteGroup(pg, "Water");
    await press(pg, group.getByRole("button", { name: /^Creek/ }));
    for (const [x, y] of [[0.1, 0.9], [0.3, 0.78], [0.55, 0.85], [0.85, 0.7]]) await tapMap(pg, x, y);
    await press(pg, pg.getByRole("button", { name: "Finish the line", exact: true }));
    await until(async () => (await items()).some((i) => i.role === "creek"), 8000, "the creek to be kept");
    const creek = (await items()).find((i) => i.role === "creek");
    must(creek.path?.length === 4, `the creek has ${creek.path?.length} points, not 4`);
  });

  /* ---- names, and the list ---- */
  await check("Names on: the plants' names are written on the map", pg, async () => {
    if (phone) await openTab(pg, "View"); // on a phone the display choices are under the View tab; wide, they are in the toolbar above the map
    const names = pg.getByRole("checkbox", { name: /^Names/ });
    await names.waitFor();
    if (!(await names.isChecked())) await names.check();
    // a small map (a phone, or a narrow one) names only its places at whole-land zoom, and the plants from the first step closer
    await press(pg, pg.getByRole("button", { name: "Zoom in", exact: true }));
    const wanted = first.split(/\s+/)[0];
    // an svg text has no innerText, so read its textContent
    const written = () => mapSvg(pg).locator("text").evaluateAll((els) => els.map((e) => e.textContent ?? ""));
    await until(async () => (await written()).some((t) => t.toLowerCase().includes(wanted.toLowerCase())), 6000, `"${wanted}" written on the map (texts: ${(await written()).join(" | ").slice(0, 400)}; items ${(await items()).length}; zoom ${await mapSvg(pg).evaluate((e) => e.getBoundingClientRect().width)})`);
    const texts = (await written()).join(" | ");
    must(/Moonberry/i.test(texts), `the second plant's name is not on the map: ${texts.slice(0, 300)}`);
  });
  await check(`the map opens full screen on a ${phone ? "phone" : "desktop"} and comes back as it was: Close and Escape, pan, zoom, a tap, the sheet above it`, pg, async () => {
    await goStage(pg, "design");
    // the page can still be painting its first map on a slow machine (the loading heading is easy to mistake for the page): give the map a minute
    await mapSvg(pg).waitFor({ timeout: 60000 });
    await closeDetails(pg).catch(() => {});
    await fullScreenRoundTrip(pg);
  });
  /* ---- the design stage's tabs ---- */
  if (phone) {
    await check("the four tabs (Plant, View, Land, Grow) each show their own panel, and the map stays in sight", pg, async () => {
      await goStage(pg, "design");
      await closeDetails(pg); // the page opens with the last thing selected, its half sheet over the tabs: put it away
      // a page that was scrolled before keeps its place on a reload: put the map just under the site's bar, with its tabs below it (one screen),
      // then see whether switching tabs moves the map away
      await mapSvg(pg).evaluate((e) => {
        e.scrollIntoView({ block: "start" });
        window.scrollBy(0, -72);
      });
      await pg.waitForTimeout(400);
      const where = () => mapSvg(pg).evaluate((e) => ({ top: Math.round(e.getBoundingClientRect().top), scrollY: Math.round(window.scrollY), tab: document.querySelector("[role=tab][aria-selected=true]")?.textContent }));
      for (const name of ["Plant", "View", "Land", "Grow"]) {
        const was = JSON.stringify(await where());
        const panel = await openTab(pg, name);
        must(await panel.isVisible(), `the ${name} tab shows no panel`);
        must((await pg.getByRole("tabpanel").evaluateAll((ps) => ps.filter((p) => !p.hidden).length)) === 1, `the ${name} tab does not show exactly one panel`);
        must((await panel.innerText()).trim().length > 20, `the ${name} panel is empty`);
        const box = await mapSvg(pg).evaluate((e) => {
          const r = e.getBoundingClientRect();
          return { top: Math.round(r.top), bottom: Math.round(r.bottom), height: Math.round(r.height), inner: window.innerHeight, scrollY: Math.round(window.scrollY) };
        });
        must(box.height > 100 && box.top < box.inner - 100 && box.bottom > 60, `the map is not in sight under the ${name} tab: ${JSON.stringify(box)} (before opening it: ${was})`);
      }
      await noSideways(pg);
    });
  } else {
    await check("selecting an item on the map brings the Details tab forward, and the Land tab is one click away", pg, async () => {
      await goStage(pg, "design");
      await openTab(pg, "Land");
      const one = (await items()).find((i) => i.label === OWN);
      must(one, "the shrub to select is not on the server");
      // the check before this one zoomed the map in and wrote the names on it: see the whole land again, with no names, so the shrub is in sight and nothing is written over it
      const whole = pg.getByRole("button", { name: "See the whole land", exact: true });
      if ((await whole.count()) && (await whole.first().isEnabled())) await press(pg, whole.first());
      const names = pg.getByRole("checkbox", { name: /^Names/ });
      if ((await names.count()) && (await names.first().isChecked())) await names.first().uncheck();
      await pg.waitForTimeout(400);
      // the shape ring around a small thing on a slow machine can keep the pointer-click check "not stable" for a while: wait for it to stand still, then press it where it is
      const hit = mapSvg(pg).locator(`[data-hit="${one.id}"]`);
      await hit.scrollIntoViewIfNeeded();
      await until(async () => {
        const a = await hit.boundingBox();
        await pg.waitForTimeout(250);
        const b = await hit.boundingBox();
        return !!a && !!b && Math.abs(a.x - b.x) < 0.6 && Math.abs(a.y - b.y) < 0.6 && Math.abs(a.width - b.width) < 0.6;
      }, 5000, "the shrub to stand still on the map").catch(() => {});
      await hit.click({ force: true });
      const details = pg.getByRole("tablist", { name: "Beside the map" }).getByRole("tab", { name: "Details", exact: true });
      await until(async () => (await details.getAttribute("aria-selected")) === "true", 4000, "the Details tab to come forward by itself");
      must(/Moonberry/i.test(await pg.locator('[role=tabpanel]:not([hidden])').first().innerText()), "the Details tab does not show the selected item");
      await openTab(pg, "Land");
      await openTab(pg, "Details");
    });
  }
  await check("the List view has every item, each with an Edit button", pg, async () => {
    const all = await items();
    await showList(pg);
    // the Your land panel has an "Edit the line" button of its own (the property line): it is not an item
    const buttons = await pg.getByRole("button", { name: /^Edit / }).evaluateAll((bs) => bs.filter((b) => !b.closest("#land-body")).map((b) => b.getAttribute("aria-label") ?? b.textContent));
    const again = await items();
    must(buttons.length === all.length, `the list has ${buttons.length} items, the plan has ${all.length} (then ${again.length}: ${JSON.stringify(again.map((i) => [i.role, i.label, i.path?.length]))}): ${JSON.stringify(buttons)}`);
    for (const i of all) must(buttons.some((b) => b.includes(i.label)), `"${i.label}" is not in the list`);
    if (phone) await noSideways(pg);
  });
  await check("lane 5: an open design with no planting day has no registry tab on its items", pg, async () => {
    const p = (await viewOf(ctx, sid)).plan;
    must(!p.plantingDay, "the design has a planting day already");
    const one = p.items.find((i) => i.at) ?? p.items[0];
    const scope = await lane5Open(pg, one.label);
    await scope.getByLabel("Its name", { exact: true }).waitFor();
    must((await scope.getByRole("tablist", { name: /^About / }).count()) === 0, "an item of an open design with no planting day has its own tabs");
    for (const n of ["Planting day", "Wedding registry", "Gift registry"]) must((await scope.getByRole("tab", { name: n, exact: true }).count()) === 0, `the item offers a ${n} tab`);
    must(!/Open to the circle|Guests can bring this/.test(await scope.innerText()), "a gift field shows on an item of an open design with no planting day");
    if (phone) await closeDetails(pg);
  });

  /* ---- the picture is private, and a co-designer sees it (desktop only: it needs the other design's session) ---- */
  if (!phone) {
    let replaced = null;
    await check("a different picture replaces the first one", pg, async () => {
      await goStage(pg, "design");
      await openLandPanel(pg);
      const png = await makeJpeg(pg, 320, 320, 200);
      await pg.locator("#land-body input[type=file]").setInputFiles({ name: "second.jpg", mimeType: "image/jpeg", buffer: png });
      await until(async () => (await landOf()).image?.id !== img1.id, 15000, "the second picture to replace the first");
      replaced = (await landOf()).image;
    });
    await check("the picture is private: refused with another design's session, no session, an old id and a made-up id", pg, async () => {
      const other = await LAND.phone.promise.catch(() => null);
      must(other, "the phone's land design was not made, so there is no other design's session to try");
      const url = (id) => `${BASE}/api/w/image/${id}`;
      const mine = await ctx.request.get(url(replaced.id), { headers: { ...FRESH, "X-Wedding": sid } });
      must(mine.status() === 200, `the designer's own session gets ${mine.status()}`);
      must(/^image\/(jpeg|png|webp)/.test(mine.headers()["content-type"] ?? ""), `content type ${mine.headers()["content-type"]}`);
      must((mine.headers()["x-content-type-options"] ?? "") === "nosniff", "no nosniff on the picture");
      must(/private/.test(mine.headers()["cache-control"] ?? ""), `Cache-Control is "${mine.headers()["cache-control"]}", not private`);
      const noCookie = await browser.newContext({ bypassCSP: true });
      opened.push(noCookie);
      const tries = [
        ["another design's session", await other.ctx.request.get(url(replaced.id), { headers: { ...FRESH, "X-Wedding": other.sid } })],
        ["another design's session naming this design's id in the header", await other.ctx.request.get(url(replaced.id), { headers: { ...FRESH, "X-Wedding": sid } })],
        ["no session at all", await noCookie.request.get(url(replaced.id), { headers: FRESH })],
        ["this design's sid without its cookie", await noCookie.request.get(url(replaced.id), { headers: { ...FRESH, "X-Wedding": sid } })],
        ["an old id (the first picture, replaced)", await ctx.request.get(url(img1.id), { headers: { ...FRESH, "X-Wedding": sid } })],
        ["a made-up id", await ctx.request.get(url(replaced.id.slice(0, -1) + (replaced.id.endsWith("a") ? "b" : "a")), { headers: { ...FRESH, "X-Wedding": sid } })],
        ["a nonsense id", await ctx.request.get(url("not-a-picture"), { headers: { ...FRESH, "X-Wedding": sid } })],
      ];
      for (const [what, r] of tries) {
        must(r.status() >= 400 && r.status() < 500, `${what}: answered ${r.status()}`);
        must(!/^image\//.test(r.headers()["content-type"] ?? ""), `${what}: answered with a picture`);
      }
      // the picture is not an open link: the page of this design is not needed, and the id alone opens nothing
      must((await noCookie.request.get(url(replaced.id), { headers: FRESH })).status() !== 200, "the id alone opens the picture");
    });
    await check("a co-designer who joined through the invitation link sees the picture", pg, async () => {
      const links = await (await ctx.request.get(`${BASE}/api/w/links`, { headers: { ...FRESH, "X-Wedding": sid } })).json();
      must(links.invite, "a land design has no invitation link in its settings");
      const co = await person(DESK, "land-co");
      await co.page.goto(`${BASE}/w#${links.invite}`);
      await co.page.waitForURL(/\/w\/[^/#]+\/design$/);
      await ready(co.page);
      const coSid = sidOf(co.page); // each link has its own session id, so a co-designer's is not the first designer's
      must(coSid && coSid !== sid, "the invitation gave the co-designer the first designer's session");
      const r = await co.ctx.request.get(`${BASE}/api/w/image/${replaced.id}`, { headers: { ...FRESH, "X-Wedding": coSid } });
      must(r.status() === 200 && /^image\//.test(r.headers()["content-type"] ?? ""), `the co-designer gets ${r.status()} for the picture`);
      await until(async () => (await co.page.locator("svg image[href^='blob:']").count()) > 0, 10000, "the picture on the co-designer's map");
      must(co.page.__images.includes(`${replaced.id} 200`), "the co-designer's page never fetched the picture");
      const seen = (await viewOf(co.ctx, coSid)).plan.items.length;
      must(seen === (await items()).length, `the co-designer sees ${seen} items, the designer ${(await items()).length}`);
      await axeScan(co.page, "land co-designer /design", 1280);
    });
    LAND.privacyDone.resolve(true);
  }

  /* ---- print ---- */
  await check("print: the map and the plant list by layer, and nothing says wedding", pg, async () => {
    const all = await items();
    await goStage(pg, "print");
    await pg.locator("#wp-land-h").waitFor();
    const parts = await pg.locator(".wp-part").count();
    must(parts === 2, `a land design prints 2 pages (the map, the plants), found ${parts}`);
    const sheet = await pg.locator("#wp-layers-h").locator("xpath=ancestor::section[1]").innerText();
    must(/The plants, by layer/.test(sheet), "no plant list by layer");
    must(/2\.\s*low tree/i.test(sheet) && /3\.\s*shrub/i.test(sheet), `the layers used are not named: ${sheet.slice(0, 300)}`);
    must(sheet.toLowerCase().includes(OWN.toLowerCase()),"the plant named in your own words is not on the list");
    must(sheet.toLowerCase().includes(first.toLowerCase().slice(0, 8)), `"${first}" is not on the list`);
    const plants = all.filter((i) => i.role === "layer-plant").reduce((n, i) => n + (i.qty ?? 1), 0);
    must(new RegExp(`${plants} plants in all`).test(sheet), `the list should say ${plants} plants in all: ${sheet.slice(0, 200)}`);
    // the site's own menu calls the app a wedding and land designer; the design's pages speak of the land only
    must(!/wedding/i.test(await mainText(pg)), "the print stage says wedding");
    await pg.emulateMedia({ media: "print" });
    await pg.waitForTimeout(250);
    must(!/wedding/i.test(await text(pg)), "the printed page says wedding");
    must((await pg.locator("#wp-speech-h, #wp-cards-h, #wp-stakes-h, #wp-eve-h, #wp-ourwords-h, #wp-plants-h").count()) === 0, "a wedding page is in a land design's print");
    await pg.emulateMedia({ media: "screen" });
    if (phone) await noSideways(pg);
  });

  /* ---- the frame never says wedding, on the stages that are not the editor ---- */
  await check("the land, other eyes and settings never say wedding", pg, async () => {
    const hits = [];
    for (const id of ["place", "elders", "settings"]) {
      await goStage(pg, id);
      const t = await mainText(pg);
      const m = t.match(/wedding/i);
      if (m) hits.push(`/${id}: "...${t.slice(Math.max(0, m.index - 50), m.index + 40).replace(/\s+/g, " ")}..."`);
    }
    must(!hits.length, hits.join("\n"));
  });

  /* ---- accessibility and sideways scroll on each of its stages ---- */
  await check(`the map: a tap that slips 8 px still places, and a real drag pans and places nothing (${label})`, pg, async () => {
    await goStage(pg, "design");
    await mapSvg(pg).waitFor({ timeout: 60000 });
    await closeDetails(pg).catch(() => {});
    const whole = pg.getByRole("button", { name: "See the whole land", exact: true });
    if (await whole.first().isEnabled()) await press(pg, whole.first());
    const pick = async () => {
      const group = await paletteGroup(pg, "Food forest");
      await press(pg, group.getByRole("button", { name: /^Low tree/ }));
    };
    const naming = pg.getByRole("heading", { name: "What is it?" });
    // whole land, a placing tool on, a press that slides 8 px and lets go: nothing to pan there, so it is a tap and places
    await pick();
    const before = (await items()).length;
    await slideOnMap(pg, 0.5, 0.42, 8, 0);
    await naming.waitFor({ timeout: 8000 }).catch(() => {
      throw new Error("a press that slid 8 px on the whole land placed nothing");
    });
    const sugg = pg.getByRole("group", { name: "Plants that suit your land" });
    await sugg.waitFor();
    await press(pg, sugg.getByRole("button").first());
    await naming.waitFor({ state: "hidden" });
    must((await items()).length === before + 1, `the slid tap placed ${(await items()).length - before} things, not 1`);
    // zoomed in, a 40 px drag pans the map and places nothing, and the click that ends it is not a tap
    await pick();
    await press(pg, pg.getByRole("button", { name: "Zoom in", exact: true }));
    await press(pg, pg.getByRole("button", { name: "Zoom in", exact: true }));
    await pg.waitForTimeout(300);
    const v0 = await frameState(pg);
    const n1 = (await items()).length;
    await slideOnMap(pg, 0.55, 0.6, -40, -30, 8);
    const v1 = await frameState(pg);
    must(v1.s > 1.5, `the map was not zoomed in for the drag (zoom ${v1.s})`);
    must(Math.abs(v1.tx - v0.tx) > 15 || Math.abs(v1.ty - v0.ty) > 15, `a 40 px drag did not pan the map (${Math.round(v0.tx)}, ${Math.round(v0.ty)} then ${Math.round(v1.tx)}, ${Math.round(v1.ty)})`);
    await pg.waitForTimeout(600);
    must((await naming.count()) === 0, "a drag that panned the map also placed something");
    must((await items()).length === n1, `a drag that panned the map placed ${(await items()).length - n1} things`);
  });
  await sweep(pg, LAND_STAGE_IDS, `land ${label}`, { sideways: true });
  await check(`axe: land ${label} /design as a list`, pg, async () => {
    await goStage(pg, "design");
    await showList(pg);
    await axeScan(pg, `land ${label} /design (list)`, width);
  });

  /* ---- delete (the phone's design, which has no co-designer, goes at once) ---- */
  if (phone) {
    await LAND.privacyDone.promise.catch(() => {}); // the desktop's checks need this design's session until they are done
    await check("delete the design from settings: it says it is gone, and the session and the private link stop working", pg, async () => {
      const links = await (await ctx.request.get(`${BASE}/api/w/links`, { headers: { ...FRESH, "X-Wedding": sid } })).json();
      linkKey = links.me;
      must(linkKey, "no private link to try afterward");
      await goStage(pg, "settings");
      await pg.getByLabel(/Type "delete everything"/).fill("delete everything");
      await press(pg, pg.getByRole("button", { name: "Delete everything", exact: true }));
      await pg.getByRole("heading", { name: /is gone$|^Goodbye/ }).waitFor({ timeout: 8000 }).catch(async () => {
        throw new Error(`no goodbye after deleting. The page says: ${(await mainText(pg)).replace(/\s+/g, " ").slice(-400)} | calls: ${pg.__net.slice(-4).join(" ; ")}`);
      });
      const open = await ctx.request.post(`${BASE}/api/w/open`, { headers: FRESH, data: { key: linkKey } });
      must(!open.ok(), `the private link still opens (status ${open.status()})`);
      const me = await ctx.request.get(`${BASE}/api/w/me`, { headers: { ...FRESH, "X-Wedding": sid } });
      must(!me.ok(), `the session still works after the delete (status ${me.status()})`);
    });
    // the next poll of the deleted design answers 401: the page should go on saying it is gone, not offer a sign-in link
    await check("after the delete the page keeps saying so for 15 seconds (it does not turn into a closed page that offers a sign-in link)", pg, async () => {
      const closed = await pg.getByRole("heading", { name: "This page has closed" }).waitFor({ timeout: 15000 }).then(() => true, () => false);
      must(!closed, "the page of the deleted design turned into \"This page has closed\", which offers to send a sign-in link");
    });
    await check("the deleted design's private link opens nothing and shows nothing of it", pg, async () => {
      await pg.goto(`${BASE}/w#${linkKey}`);
      await pg.waitForTimeout(2000);
      must(!/\/w\/[^/]+\/(design|place)/.test(pg.url()), `the private link still lands inside the design: ${pg.url()}`);
      must(!/Heron Field/.test(await text(pg)), "the design's name is still on the page after the delete");
    });
  }
  if (!phone) LAND.privacyDone.resolve(true);
  // last, because forgetting a design here makes this browser meet it as new again
  if (!phone) {
    await check("/space lists the design under Your designs in this browser, and Forget in this browser removes it (the design itself stays)", pg, async () => {
      await pg.goto(`${BASE}/space`);
      const sec = pg.locator("[data-on-this-device]");
      await sec.getByRole("heading", { name: "Your designs in this browser" }).waitFor({ timeout: 10000 });
      const mine = sec.locator("[data-device-design]").filter({ hasText: "Willow Bend" });
      must((await mine.count()) === 1, `the list holds ${await mine.count()} entries for Willow Bend`);
      must((await mine.getByRole("link", { name: /^Open Willow Bend/ }).count()) === 1, "the entry has no Open");
      await axeScan(pg, "/space with a design on this device", width);
      const keyBefore = (await (await ctx.request.get(`${BASE}/api/w/links`, { headers: { ...FRESH, "X-Wedding": sid } })).json()).me;
      must(keyBefore, "no private link to try after forgetting");
      await press(pg, mine.getByRole("button", { name: /^Forget in this browser/ }));
      await waitText(pg, "Forgotten in this browser, and it is signed out of it", 4000);
      must((await sec.locator("[data-device-design]").filter({ hasText: "Willow Bend" }).count()) === 0, "the design is still listed after it was forgotten");
      // this browser is signed out of it (going back in its history no longer opens it); the design itself is untouched: its private link still opens it
      must(!(await ctx.request.get(`${BASE}/api/w/me`, { headers: { ...FRESH, "X-Wedding": sid } })).ok(), "this browser is still signed in to the design it forgot");
      const again = await ctx.request.post(`${BASE}/api/w/open`, { headers: FRESH, data: { key: keyBefore } });
      must(again.ok(), `the design's private link no longer opens it after forgetting (status ${again.status()})`);
    });
  }
  await ctx.close();
}

/* ============================== lane 5: an item's own tabs, the guild pointer, starters */

/** Open an item from the List view: the rail's Details tab on a wide screen, the sheet on a phone. Returns where its panel is. */
async function lane5Open(page, label) {
  await showList(page);
  await press(page, page.getByRole("button", { name: `Edit ${label}`, exact: true }).first());
  if (page.__phone) {
    const sheet = detailSheet(page);
    await sheet.waitFor();
    return sheet;
  }
  return openTab(page, "Details");
}
/** Bring one of the item's own tabs forward (Design details, or its registry) and return its panel. */
async function lane5Tab(page, scope, name) {
  const tab = scope.getByRole("tablist", { name: /^About / }).getByRole("tab", { name, exact: true });
  await tab.waitFor();
  if ((await tab.getAttribute("aria-selected")) !== "true") await press(page, tab);
  await until(async () => (await tab.getAttribute("aria-selected")) === "true", 4000, `the item's ${name} tab to open`);
  const panel = scope.locator(`[role=tabpanel][aria-labelledby="${await tab.getAttribute("id")}"]`);
  await panel.waitFor();
  return panel;
}
const LANE5_GIFT_WORDS = /Guests can bring this|Talk with us first|Where to find it|A line for whoever brings it|already being brought/;

/** A closed place of the books' layout is marked as a gift in its Wedding registry tab, and shows on its page in the registry. Then it is put back. */
async function lane5Registry(page, ctx, sid, label) {
  const item = () => viewOf(ctx, sid).then((v) => v.plan.items.find((i) => i.label === label));
  const it = await item();
  must(it, `no "${label}" in the design`);
  must(!it.gift.open, `"${label}" was already offered to guests`);
  let scope = await lane5Open(page, label);
  const design = await lane5Tab(page, scope, "Design details");
  must((await design.getByLabel("What we call it", { exact: true }).count()) === 1, "the Design details tab has no name field");
  must(!LANE5_GIFT_WORDS.test(await design.innerText()), "a gift field is in the Design details tab");
  const reg = await lane5Tab(page, scope, "Wedding registry");
  must(!/What we call it|Which plant|Where it stands/.test(await reg.innerText()), "the Wedding registry tab holds design fields");
  const box = reg.getByRole("checkbox", { name: "Guests can bring this", exact: true });
  await press(page, box);
  await until(async () => (await item())?.gift.open === true, 8000, `"${label}" to be offered to guests`);
  await until(async () => /Nobody is bringing it yet/.test(await reg.innerText()), 4000, "the tab to say nobody is bringing it yet");
  await press(page, reg.getByRole("link", { name: "See it in the registry", exact: true }));
  await page.waitForURL(new RegExp(`/circle/${it.id}$`));
  await page.getByRole("heading", { level: 1, name: new RegExp(`^${label}$`, "i") }).waitFor({ timeout: 10000 });
  must(!/That gift is not here/.test(await text(page)), "the registry does not have it");
  // put it back as it was, so nothing after this sees one more gift
  await goStage(page, "design");
  scope = await lane5Open(page, label);
  const again = await lane5Tab(page, scope, "Wedding registry");
  await press(page, again.getByRole("checkbox", { name: "Guests can bring this", exact: true }));
  await until(async () => (await item())?.gift.open === false, 8000, `"${label}" to be closed again`);
  await lane5Tab(page, scope, "Design details");
  if (page.__phone) await closeDetails(page);
}

/** A tall tree with no plant chosen says where its guild lives; its button leads to Which plant, and the guild is planted. */
async function lane5Guild(page, ctx, sid) {
  const land = (await viewOf(ctx, sid)).plan.land;
  // setup through the API: a tall tree with no plant chosen yet, as Rye's was. The palette that places it is another lane's.
  const r = await ctx.request.post(`${BASE}/api/w/do`, {
    data: { step: "item.add", item: { role: "layer-plant", layer: 1, label: "a tall tree", at: { x: Math.round(land.widthM * 0.3), y: Math.round(land.depthM * 0.4) }, qty: 1, when: "day", gift: { open: true } } },
    headers: { ...FRESH, "X-Wedding": sid },
  });
  must(r.ok(), `item.add answered ${r.status()}`);
  const id = (await r.json()).id;
  const scope = await lane5Open(page, "a tall tree");
  const design = await lane5Tab(page, scope, "Design details");
  await design.getByText("It can be the heart of a guild: a ring of helpers around it, each with a job.", { exact: true }).waitFor();
  await press(page, design.getByRole("button", { name: "Choose which plant", exact: true }));
  const sel = design.getByLabel("Which plant", { exact: true });
  await until(async () => sel.evaluate((el) => el === document.activeElement), 4000, "Which plant to take the focus");
  const values = await sel.locator("option").evaluateAll((os) => os.map((o) => o.value).filter(Boolean));
  must(values.length > 0, "Which plant offers no plants");
  await sel.selectOption(values[0]);
  const want = design.getByRole("button", { name: /^Want the .* guild\?$/ });
  await want.waitFor({ timeout: 8000 });
  must(await want.isVisible(), "the guild offer is not in sight once the plant is chosen");
  await press(page, want);
  const sheet = page.getByRole("dialog");
  const plant = sheet.getByRole("button", { name: /^Plant this guild/ });
  await plant.waitFor();
  const n = Number((await plant.innerText()).match(/(\d+) helper/i)?.[1] ?? 0);
  must(n >= 1, "the guild picked no helper");
  await press(page, plant);
  await until(async () => (await viewOf(ctx, sid)).plan.items.filter((i) => i.companionOf === id).length === n, 8000, `${n} helpers around the tall tree`);
  if (page.__phone) await closeDetails(page);
}

/** The four starters on a wedding's empty design. Returns the card they are in. */
async function lane5Starters(page) {
  const card = page.locator("section[aria-labelledby=start-starters]");
  await card.waitFor();
  for (const name of ["One tree in a pot", "A small yard", "A quarter acre", "A full hectare"]) must((await card.getByRole("button", { name: `Begin with ${name}`, exact: true }).count()) === 1, `the empty design does not offer "${name}"`);
  must((await page.getByRole("button", { name: "Start with bare land", exact: true }).count()) === 1, "bare land is no longer offered");
  return card;
}

/* ------------------------------------------------------------------- run */

try {
  // E2E_SKIP=headers,sample leaves those parts out while you work on the others
  const skip = (process.env.E2E_SKIP ?? "").split(",");
  const settled = await Promise.allSettled([
    // lane 1: the two desktop weddings, then the isolation between them
    lane("X desktop", async () => {
      if (skip.includes("weddings")) return;
      const X = await lane("X desktop", weddingX);
      const Y = await lane("Y desktop", weddingY);
      if (X && Y) await lane("isolation", () => isolation(X, Y));
      else console.log("  (isolation skipped: wedding X or Y could not be made)");
    }),
    // lane 2: headers, then the sample wedding at both sizes
    lane("headers", async () => {
      if (!skip.includes("headers")) await lane("headers", headers);
      if (skip.includes("sample")) return;
      await lane("sample desktop", () => sample(DESK, "desktop"));
      await lane("sample phone", () => sample(PHONE, "phone"));
    }),
    // lane 3: the wedding on a phone
    lane("Z phone", async () => {
      if (!skip.includes("phone")) await weddingZ();
    }),
    // lane 4: the land designer, on a desktop and on a phone, side by side (each makes one design)
    lane("land desktop", async () => {
      if (skip.includes("land")) return;
      await landDesigner(DESK, "desk");
    }),
    lane("land phone", async () => {
      if (skip.includes("land")) return;
      await landDesigner(PHONE, "phone");
    }),
  ]);
  for (const s of settled) if (s.status === "rejected") throw s.reason;
} catch (e) {
  const { failed } = await import("./e2e-kit.mjs");
  failed.push({ scope: "script", name: "the script itself", url: "", msg: String(e?.stack ?? e).split("\n").slice(0, 6).join("\n") });
  console.log(`  FAIL  the script stopped: ${e?.stack ?? e}`);
} finally {
  await finish("Wedding e2e");
}
