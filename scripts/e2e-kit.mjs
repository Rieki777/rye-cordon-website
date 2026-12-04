/*
 * The shared kit of the Space of Love end to end scripts (wedding-e2e.mjs and
 * space-e2e.mjs): one line per check, a screenshot per failure, a browser with
 * a desktop and an emulated iPhone 13, people (one browser context each), the
 * moves both scripts use (a new wedding, a stage, a gift, the land map) and the
 * two scans every screen gets (axe and the sideways scroll). Each script runs
 * in its own process against its own fresh server, so the counters here are
 * per script.
 *
 * Nothing here edits app code: when a check fails, the app is the suspect.
 */


import { createRequire } from "module";
import { mkdirSync, readFileSync, rmSync } from "fs";
import { fileURLToPath } from "url";
import { AsyncLocalStorage } from "async_hooks";

const require = createRequire(import.meta.url);
const { chromium, devices } = require("playwright");
const AXE = readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");

export const BASE = (process.argv[2] || "http://localhost:3000").replace(/\/$/, "");

/**
 * These scripts make real designs, share some to the public library and list a settlement. Against a server of
 * your own that is the point. Against the live site it leaves test designs where people can see them, so a script
 * that writes refuses any address that is not this computer unless E2E_WRITE=1 says it is meant.
 */
export function refuseLiveWrites() {
  let host = "";
  try {
    host = new URL(BASE).hostname;
  } catch {
    /* an address that is no address fails on its own below */
  }
  const local = host === "localhost" || host === "127.0.0.1" || host === "[::1]" || host === "::1" || host.endsWith(".localhost");
  if (local || process.env.E2E_WRITE === "1") return;
  console.error(`
${SCRIPT} makes and shares real designs, so it does not run against ${BASE}.
Run it against a server on this computer, or set E2E_WRITE=1 if you mean it and will clean up after.
`);
  process.exit(2);
}
// one folder per script, so running both in a row keeps the first one's screenshots
const SCRIPT = (process.argv[1] ?? "e2e").split(/[\\/]/).pop().replace(/\.mjs$/, "");
export const SHOTS = fileURLToPath(new URL(`../e2e-failures/${SCRIPT}/`, import.meta.url));
rmSync(SHOTS, { recursive: true, force: true }); // screenshots of an earlier run would only confuse
export const STAGE_TITLES = {
  story: "Choosing each other", conditions: "The seven conditions", place: "Finding the place", design: "The design",
  elders: "The elders", visiting: "The visiting", invitation: "Your invitation", circle: "The circle",
  festivities: "The festivities", words: "Our words", eve: "The eve", day: "The wedding day", print: "Print", living: "The living map", settings: "Settings",
};
export const ALL_STAGES = Object.keys(STAGE_TITLES);
export const COUPLE_STAGES = ["story", "conditions", "place", "design", "elders", "visiting", "circle", "festivities", "words", "eve", "day", "print", "living", "settings"];

/* ---------------------------------------------------------------- results */

export const t0 = Date.now();
export const failed = [];
let passed = 0;
let shotN = 0;
// three lanes run side by side (the weddings, the sample and headers, the phone),
// so each lane carries its own name for the lines it prints
export const scopes = new AsyncLocalStorage();

export async function check(name, page, fn) {
  const scope = scopes.getStore() ?? "";
  const started = Date.now();
  try {
    await fn();
    passed++;
    console.log(`  ok    [${scope}] ${name} (${((Date.now() - started) / 1000).toFixed(1)}s)`);
    return true;
  } catch (e) {
    const msg = String(e?.message ?? e).split("\n").filter(Boolean).slice(0, 6).join("\n          ");
    let url = "(no page)";
    try { url = page ? page.url() : url; } catch { /* page gone */ }
    failed.push({ scope, name, url, msg });
    console.log(`  FAIL  [${scope}] ${name}\n        at ${url}\n        ${msg}`);
    if (page) {
      try {
        mkdirSync(SHOTS, { recursive: true });
        // no colon in the file name: on Windows it would start an alternate data stream and cut the name short
        const file = `${String(++shotN).padStart(2, "0")}-${scope}-${name}`.replace(/[^A-Za-z0-9_.-]+/g, "-").slice(0, 120);
        await page.screenshot({ path: `${SHOTS}${file}.png` });
      } catch { /* the page may be closed */ }
    }
    return false;
  }
}

export function must(cond, msg) {
  if (!cond) throw new Error(msg);
}

/** Poll `fn` until it returns something truthy, or fail with `what`. */
export async function until(fn, ms, what) {
  const end = Date.now() + ms;
  let last;
  for (;;) {
    try {
      last = await fn();
      if (last) return last;
    } catch (e) {
      last = e;
    }
    if (Date.now() > end) throw new Error(`gave up after ${ms}ms waiting for ${what}${last instanceof Error ? ` (${last.message.split("\n")[0]})` : ""}`);
    await new Promise((r) => setTimeout(r, 150));
  }
}

/** The pages this person has visited logged no "Refused to execute" console error. */
export function noCspRefusal(page, where) {
  must(!page.__csp.length, `${where}: the console says ${page.__csp[0]}`);
}

export const text = (page) => page.locator("body").innerText();
export const mainText = (page) => page.locator("#main-content").innerText();

export async function waitText(page, needle, ms, scopeSel = "body") {
  await page.waitForFunction(([n, sel]) => (document.querySelector(sel)?.innerText ?? "").toLowerCase().includes(n.toLowerCase()), [needle, scopeSel], { timeout: ms, polling: 150 }).catch(() => {
    throw new Error(`"${needle}" did not appear within ${ms}ms`);
  });
}
export async function waitNoText(page, needle, ms) {
  await page.waitForFunction((n) => !document.body.innerText.toLowerCase().includes(n.toLowerCase()), needle, { timeout: ms, polling: 150 }).catch(() => {
    throw new Error(`"${needle}" did not go away within ${ms}ms`);
  });
}

/**
 * A page where the stage's heading has rendered. The quiet "opening" screen has a heading of its own, so it
 * is told apart by the data-opening mark the app puts on it (Shell.tsx, Enter.tsx), never by its words: its
 * words were "Opening your wedding" once and "Opening your Space of Love" since, and a check that goes by
 * them stops waiting the day they change. Two guards stand behind the mark, for the day it goes missing: every
 * loading screen wraps its heading in a role="status" region (a stage's heading never sits in one), and the wording.
 * "The stage has rendered" is the stage's own heading: the shell has none, and each stage draws its own when its
 * code has arrived, so no list of stages is needed.
 */
export async function ready(page) {
  await page.waitForFunction(
    () => {
      if (document.querySelector("[data-opening]")) return false;
      const h = document.querySelector("#main-content h1");
      const t = h?.textContent?.trim() ?? "";
      return !!t && !h.closest("[data-opening], [role=status]") && !/^Opening your /.test(t);
    },
    null,
    { timeout: 15000 },
  );
}

export async function noSideways(page) {
  const w = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
  must(w.sw <= w.iw + 1, `sideways scroll: page is ${w.sw}px wide in a ${w.iw}px window`);
}

export async function axeScan(page, label, width) {
  await page.waitForTimeout(1000); // let a screen that has just opened settle (fades, the reader opening): a fade caught half way fails the contrast check
  await page.addScriptTag({ content: AXE });
  const res = await page.evaluate(async () =>
    // @ts-ignore axe is injected above
    window.axe.run(document, { resultTypes: ["violations"], runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] } }),
  );
  const bad = res.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  must(
    !bad.length,
    bad
      .map((v) => `${width}px ${label}: ${v.id} (${v.impact}) x${v.nodes.length}: ${v.nodes[0]?.target?.join(" ")}\n  ${(v.nodes[0]?.any?.[0]?.message ?? "").slice(0, 160)}\n  ${(v.nodes[0]?.html ?? "").slice(0, 120)}`)
      .join("\n"),
  );
}

/* ------------------------------------------------------------ the browser */

export const browser = await chromium.launch();
export const DESK = { bypassCSP: true, viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" };
export const PHONE = { ...devices["iPhone 13"], bypassCSP: true, reducedMotion: "reduce" };

export const opened = [];
export async function person(opts, tag) {
  const ctx = await browser.newContext({ ...opts, bypassCSP: true });
  ctx.setDefaultTimeout(10000);
  // a page load on a busy CI machine, with several people's browsers open at once, can take longer than a click should
  ctx.setDefaultNavigationTimeout(30000);
  const page = await ctx.newPage();
  const errors = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.__errors = errors;
  // the last few calls this person's page made to the wedding API, to explain a failure
  page.__net = [];
  page.__images = []; // every picture this page fetched: `GET <id> <status>`
  page.on("response", (r) => {
    if (!r.url().includes("/api/w")) return;
    if (r.url().includes("/api/w/image/") && r.request().method() === "GET") page.__images.push(`${r.url().split("/").pop()} ${r.status()}`);
    page.__net.push(`${((Date.now() - t0) / 1000).toFixed(1)}s ${r.request().method()} ${r.url().replace(BASE, "")} ${r.status()} ${(r.request().postData() ?? "").slice(0, 60)}`);
    if (page.__net.length > 14) page.__net.shift();
  });
  // a Content-Security-Policy refusal is a real break in the app, even with bypassCSP on the context (which only lets axe run)
  page.__csp = [];
  page.on("console", (m) => { if (/Refused to execute/i.test(m.text())) page.__csp.push(m.text().slice(0, 200)); });
  page.__tag = tag;
  page.__phone = !!opts.isMobile;
  opened.push(ctx);
  return { ctx, page };
}

/** click on a desktop, tap on a phone */
export const press = (page, loc) => (page.__phone ? loc.tap() : loc.click());

/**
 * Go to a stage of the wedding this page is in, with a full page load.
 * A full load, so each check starts from what the server holds. Moving by the
 * in-page links has its own check ("moving between stages ..." below): it once
 * showed old data, because the site layout started the wedding over on every
 * address change.
 */
export async function goStage(page, id) {
  const u = new URL(page.url());
  const m = u.pathname.match(/^\/w\/([^/]+)/);
  await page.goto(`${u.origin}/w/${m[1]}/${id}${u.hash}`);
  await ready(page);
}

export const sidOf = (page) => page.url().match(/\/w\/([^/#?]+)/)?.[1];

/* ---------------------------------------------------------- shared moves */

/** The new-wedding form: pick words, give names, wait out the bot timer, submit. `way` is "wedding" or "together". */
export async function createWedding(page, { a, b, nameA, nameB, way = "wedding" }) {
  await page.goto(`${BASE}/w/new?way=${way}`);
  // the button rests for its first seconds ("Getting ready"): its Begin name only shows once it works
  const begin = page.getByRole("button", { name: /Begin, and invite my beloved/ });
  await restThenBegin(page, "Getting ready", /^Begin, and invite/);
  if (a) await press(page, page.getByRole("group", { name: "You are" }).getByRole("button", { name: a, exact: true }));
  if (b) await press(page, page.getByRole("group", { name: "Your beloved is" }).getByRole("button", { name: b, exact: true }));
  await page.getByLabel("Your name, if you like").fill(nameA);
  await page.getByLabel("Their name, if you like").fill(nameB);
  await press(page, begin);
  await page.getByRole("heading", { name: "You have begun." }).waitFor();
  // the page goes to the top and the heading "You have begun" takes the focus
  await until(() => page.evaluate(() => window.scrollY < 5 && /You have begun/.test(document.activeElement?.textContent ?? "")), 4000, "the page to be at the top with the focus on You have begun");
  must(!/page has closed|something went wrong/i.test(await text(page)), "the page after Begin says it has closed or that something went wrong");
  const mine = await page.getByLabel("Your private link", { exact: true }).inputValue();
  const invite = await page.getByLabel("Invitation for your beloved", { exact: true }).inputValue();
  const next = page.getByRole("link", { name: /On to finding the place/ });
  const href = await next.getAttribute("href");
  await press(page, next);
  await page.waitForURL(/\/w\/[^/]+\/place/);
  await ready(page);
  // each link has its own session id: a partner, a household and an elder never share one
  return { mine, invite, sid: href.split("/")[2] };
}

export async function startFromBooks(page) {
  await press(page, page.getByRole("button", { name: "Start from the layout in the books" }));
  await page.getByRole("group", { name: "See the design as" }).waitFor();
}

export async function showList(page) {
  await press(page, page.getByRole("group", { name: "See the design as" }).getByRole("button", { name: "List", exact: true }));
  await page.getByRole("button", { name: /^Edit / }).first().waitFor();
}

/**
 * Bring a tab of the design stage forward: on a phone one of Plant, View, Land or Grow under the map;
 * on a wide screen one of Details, Land or Grow in the right rail. Returns the panel.
 */
export async function openTab(page, name) {
  const tabs = page.getByRole("tablist", { name: page.__phone ? "The design" : "Beside the map" });
  const tab = tabs.getByRole("tab", { name, exact: true });
  await tab.waitFor();
  if ((await tab.getAttribute("aria-selected")) !== "true") await press(page, tab);
  await until(async () => (await tab.getAttribute("aria-selected")) === "true", 4000, `the ${name} tab to open`);
  const panel = page.locator(`[role=tabpanel][aria-labelledby="${await tab.getAttribute("id")}"]`);
  await panel.waitFor();
  return panel;
}

export const LINK_RE = /https?:\/\/[^\s]+\/w#[A-Za-z0-9_-]+/;

/** Visiting stage: add one household with praise, and read the private link it shows. */
export async function addHousehold(page, name, praise, first) {
  // after a save the list shows, with the new household and its link: "Add a household" opens the blank form
  const add = page.getByRole("button", { name: first ? "Add the first household" : "Add a household" }).first();
  const field = page.getByLabel("Household", { exact: true });
  await field.or(add).first().waitFor();
  if (!(await field.count())) await press(page, add);
  // a wedding's first household is asked in after "What your people will see": go on from it
  const goOn = page.getByRole("button", { name: "Go on to the first household", exact: true });
  await field.or(goOn).first().waitFor();
  if (await goOn.count()) await press(page, goOn);
  await page.getByLabel("Household", { exact: true }).fill(name);
  await page.getByLabel(/^What (we|I) admire in what you grow, make or tend$/).fill(praise);
  await press(page, page.getByRole("button", { name: "Save this household" }));
  await until(async () => LINK_RE.test(await mainText(page)), 8000, `the private link of ${name}`).catch(async (e) => {
    const v = await (await page.context().request.get(`${BASE}/api/w/me`, { headers: { "X-Wedding": sidOf(page) } })).json().catch(() => null);
    throw new Error(`${e.message}. The server holds ${v?.circle?.households?.length ?? "?"} households. The page says: ${(await mainText(page)).replace(/\s+/g, " ").slice(0, 700)}\nCalls: ${page.__net.join(" ; ")}`);
  });
  return (await mainText(page)).match(LINK_RE)[0];
}

/**
 * A new design's first screen carries "This is your private link", which only "I have kept it" closes.
 * Close it when it is there (it comes a moment after the page: `wait` is how long to look for it).
 * Returns whether there was a card to close.
 */
export async function keepLink(page, wait = 3000) {
  const card = page.locator("[data-first-link]");
  const seen = await card.first().waitFor({ timeout: wait }).then(() => true, () => false);
  if (!seen) return false;
  await press(page, card.getByRole("button", { name: "I have kept it", exact: true }));
  await card.first().waitFor({ state: "detached", timeout: 5000 });
  return true;
}

/** The Share locations sheet of the partners' day page: open it, and return the sheet. */
export async function openShare(page) {
  await press(page, page.getByRole("button", { name: "Share locations", exact: true }));
  const sheet = page.locator("[data-share-locations]");
  await sheet.waitFor();
  return sheet;
}

/** Put the Share locations sheet away. */
export async function closeShare(page) {
  const dlg = page.getByRole("dialog");
  if (await dlg.count()) await press(page, dlg.getByRole("button", { name: /^Close/ }).first());
  await page.locator("[data-share-locations]").waitFor({ state: "hidden" });
}

/** Where a spot of the map stands on the earth, for a fit as the app keeps it (the same sums as shared/wedding/walk.ts fromMap). */
export function fromMapFit(fit, m) {
  const EARTH_M = 6371008.8;
  const RAD = Math.PI / 180;
  const dx = (m.x - fit.mx) / fit.k;
  const dy = (m.y - fit.my) / fit.k;
  const c = Math.cos(fit.theta);
  const s = Math.sin(fit.theta);
  const zx = c * dx + s * dy;
  const zy = -s * dx + c * dy;
  const lat = fit.lat0 + -zy / EARTH_M / RAD;
  const mid = ((fit.lat0 + lat) / 2) * RAD;
  return { lat, lon: fit.lon0 + zx / (EARTH_M * Math.cos(mid)) / RAD };
}

/** A fit for the sums above: the map in true meters, north up, tied near Lisbon. */
export const KNOWN_FIT = { v: 1, lat0: 38.7, lon0: -9.1, mx: 10, my: 90, k: 1, theta: 0, sepM: 60, accM: 4 };

/**
 * Open a gift from the circle: read its link and load it in full, like goStage.
 */
export async function openGift(page, pattern) {
  const href = await page.getByRole("link", { name: pattern }).first().getAttribute("href");
  const u = new URL(page.url());
  await page.goto(`${u.origin}${href}${u.hash}`);
  await ready(page);
}

/**
 * The name of the first open apple in the circle, as the page spells it ("The apple by the garden", "The apple by the sleeping place":
 * the generated layout decides). A gift is picked this way and never by one exact label.
 */
export async function pickApple(page) {
  const link = page.getByRole("link", { name: /^the apple by the /i }).first();
  await link.waitFor({ timeout: 15000 });
  const label = (await link.getAttribute("aria-label")) ?? (await link.innerText());
  return label.split("\n")[0].replace(/\s+Still open.*$/i, "").replace(/\s+/g, " ").trim();
}

/** Claim a gift as a household: open it from the circle, give a name, take it. */
export async function claim(page, giftPattern, { name, email, many }) {
  await openGift(page, giftPattern);
  await page.getByLabel("Your name", { exact: true }).fill(name);
  if (email) await page.getByLabel(/^Email, if you like/).fill(email);
  if (many && many > 1) for (let i = 1; i < many; i++) await press(page, page.getByRole("button", { name: "One more" }));
  await press(page, page.getByRole("button", { name: many > 1 ? `I will bring ${many}` : "I will bring this", exact: true }));
  await page.getByRole("heading", { name: "You are bringing this" }).waitFor();
}

/** Run axe and the sideways check on every stage in `stages`, as the person on `page`. */
export async function sweep(page, stages, tag, { sideways = false } = {}) {
  const width = page.viewportSize()?.width ?? 0;
  for (const id of stages) {
    await check(`axe${sideways ? " and sideways scroll" : ""}: ${tag} ${id}`, page, async () => {
      await goStage(page, id);
      await page.waitForTimeout(350);
      if (sideways) await noSideways(page);
      await axeScan(page, `${tag} /${id}`, width);
    });
  }
}


/** A promise that is settled from outside, so the two land lanes can hand each other a session. */
export function defer() {
  const d = {};
  d.promise = new Promise((res, rej) => {
    d.resolve = res;
    d.reject = rej;
  });
  d.promise.catch(() => {}); // a lane that never waits for it must not crash the run
  return d;
}
/** A real JPEG, drawn in the page with a canvas, as bytes. */
export async function makeJpeg(page, w, h, hue) {
  const b64 = await page.evaluate(
    async ([w, h, hue]) => {
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      const g = c.getContext("2d");
      g.fillStyle = `hsl(${hue}, 40%, 62%)`;
      g.fillRect(0, 0, w, h);
      g.fillStyle = "#2f6b3a";
      g.fillRect(w * 0.1, h * 0.12, w * 0.45, h * 0.5);
      g.fillStyle = "#3b6ea5";
      g.fillRect(w * 0.6, h * 0.5, w * 0.3, h * 0.38);
      const blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.8));
      let s = "";
      for (const x of new Uint8Array(await blob.arrayBuffer())) s += String.fromCharCode(x);
      return btoa(s);
    },
    [w, h, hue],
  );
  return Buffer.from(b64, "base64");
}

export const mapSvg = (page) => page.locator('svg[aria-label^="Map of the land"]').first();

/** Tap the map at a place given as a fraction of its width and height. */
export async function tapMap(page, fx, fy) {
  const svg = mapSvg(page);
  await svg.evaluate((e) => e.scrollIntoView({ block: "center" }));
  const [w, h] = await svg.evaluate((e) => [e.getBoundingClientRect().width, e.getBoundingClientRect().height]);
  const position = { x: Math.round(w * fx), y: Math.round(h * fy) };
  if (page.__phone) await svg.tap({ position });
  else await svg.click({ position });
  await page.waitForTimeout(120);
}

/** What the server holds for the person on this page (the API, to know the truth under the screen). */
export async function viewOf(ctx, sid) {
  const r = await ctx.request.get(`${BASE}/api/w/me`, { headers: { "X-Wedding": sid } });
  must(r.ok(), `/api/w/me answered ${r.status()}`);
  return r.json();
}

/** Open the "Your land" panel: bring the Land tab forward, and unfold the panel if it is folded. */
export async function openLandPanel(page) {
  // in the Land tab the panel is simply open; a fold button only shows where the panel sits folded
  await openTab(page, "Land");
  const toggle = page.locator("button[aria-controls=land-body]");
  if ((await toggle.count()) && (await toggle.getAttribute("aria-expanded")) !== "true") await press(page, toggle);
  await page.locator("#land-body").waitFor();
}

/** Show a group of the palette: a phone has tabs for them, a desktop lists them all. */
export async function paletteGroup(page, name) {
  if (page.__phone) {
    await closeDetails(page); // the half sheet of what is selected would cover the lower map
    await openTab(page, "Plant");
    const tabs = page.getByRole("group", { name: "Kinds of things to place" });
    await press(page, tabs.getByRole("button", { name, exact: true }));
  }
  const group = page.getByRole("group", { name, exact: true });
  await group.first().waitFor();
  return group.first();
}

/** The numbers in "100 by 75 meters, 0.8 hectares ..." (the land's size line in the panel). */
export async function landSize(page) {
  const t = await (await openTab(page, "Land")).innerText();
  const m = t.match(/(\d+(?:\.\d+)?) by (\d+(?:\.\d+)?) meters/);
  must(m, `the land's size line does not read "W by D meters": "${t}"`);
  return { w: Number(m[1]), d: Number(m[2]), line: t.replace(/\s+/g, " ").trim() };
}

/**
 * Bring forward the tab whose panel holds `inner` (a locator written from the page): every panel stays in the page, only one is shown.
 * Returns false when no panel holds it.
 */
export async function showTabOf(page, inner, prefer = ["grow", "land", "view", "plant", "details"]) {
  // the Plant tab's palette also says "Wild neighbors", so the panels are tried in this order, Grow first
  for (const t of prefer) {
    const panel = page.locator(`[role=tabpanel][id$="-panel-${t}"]`).filter({ has: inner });
    if (await panel.count()) {
      await openTab(page, t[0].toUpperCase() + t.slice(1));
      return true;
    }
  }
  return false;
}

/** The layer buttons: under the View tab on a phone, in the "Layers and key" popover above the map on a wide screen. */
export async function layersGroup(page) {
  const group = page.getByRole("group", { name: "Layers", exact: true });
  if (page.__phone) await openTab(page, "View");
  else if (!(await group.count())) await press(page, page.getByRole("button", { name: /^Layers and key/ }));
  await group.waitFor();
  return group;
}

/** The sheet that rises over a phone's map with what is selected (a region named for the item, with a Close button). */
export const detailSheet = (page) => page.getByRole("region").filter({ has: page.getByRole("button", { name: /^Show (more of the details|the map again)$/ }) });

/**
 * The details of what is selected, in reach: a phone's sheet opens by itself at half height (there is no Details button),
 * a wide screen brings the Details tab forward by itself. Returns the place they are in.
 */
export async function openDetails(page) {
  if (page.__phone) {
    const sheet = detailSheet(page);
    await sheet.waitFor();
    return sheet;
  }
  return openTab(page, "Details");
}
export async function closeDetails(page) {
  if (!page.__phone) return;
  const sheet = detailSheet(page);
  if (await sheet.count()) await press(page, sheet.getByRole("button", { name: "Close", exact: true }));
  await sheet.waitFor({ state: "hidden" });
}

/**
 * The new-design form's button rests for its first seconds (named `resting`, disabled), then takes its Begin name and works.
 * Checks both halves and returns once it works.
 */
export async function restThenBegin(page, resting, beginRe) {
  const rest = page.getByRole("button", { name: resting, exact: true });
  await rest.waitFor({ timeout: 5000 });
  must(await rest.isDisabled(), `the "${resting}" button is not disabled while it rests`);
  await beginReady(page, beginRe);
}

/** Wait until a Begin button (named by `name`) is there and works: it rests for its first 6 seconds, which a form sent sooner would be taken for a bot's. */
export async function beginReady(page, name) {
  await page.waitForFunction(
    (src) => [...document.querySelectorAll("button")].some((b) => new RegExp(src).test((b.textContent ?? "").trim()) && !b.disabled),
    name.source,
    { timeout: 20000, polling: 150 },
  );
}

/** Run `fn` as a named lane: the lines it prints carry the name. */
export const lane = (name, fn) => scopes.run(name, fn);

/** Close every browser context, print the tally and exit 1 when anything failed. Call it once, last. */
export async function finish(title) {
  for (const c of opened) await c.close().catch(() => {});
  await browser.close();
  const secs = ((Date.now() - t0) / 1000).toFixed(0);
  if (failed.length) {
    console.error(`\n${title}: ${failed.length} failed, ${passed} passed, in ${secs}s. Screenshots are in e2e-failures/.`);
    for (const f of failed) console.error(`  - [${f.scope}] ${f.name}\n      ${f.url}\n      ${f.msg.replace(/\n/g, "\n      ")}`);
    process.exit(1);
  }
  console.log(`\n${title}: ${passed} checks passed, in ${secs}s.`);
}
