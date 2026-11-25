/*
 * Wedding rite, end to end: drives the real screens of a running build the way
 * people do (a couple, a beloved, elders, households, a guest phone at dawn),
 * on a desktop and on an emulated iPhone 13, and checks the print pack, the
 * isolation between weddings, the headers, the sample wedding and accessibility.
 *
 *   node scripts/wedding-e2e.mjs http://localhost:3000
 *
 * Start the site with the memory store first, so weddings vanish with it:
 *   WEDDING_STORE=memory NODE_ENV=production PORT=3000 node dist/index.js
 * The server allows 5 new weddings an hour per address, and this script makes
 * 4 (X and Y on the desktop, Z on the phone, and one sent too quickly to be a
 * person), so run it against a fresh server.
 * It prints one line per check, saves a screenshot to e2e-failures/ for every
 * check that fails, and exits 1 when anything failed.
 *
 * Where the script uses the API directly instead of a screen, a comment says
 * so. Nothing here edits app code: when a check fails, the app is the suspect.
 */

import { createRequire } from "module";
import { mkdirSync, readFileSync, rmSync } from "fs";
import { fileURLToPath } from "url";
import { AsyncLocalStorage } from "async_hooks";

const require = createRequire(import.meta.url);
const { chromium, devices } = require("playwright");
const AXE = readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");

const BASE = (process.argv[2] || "http://localhost:3000").replace(/\/$/, "");
const SHOTS = fileURLToPath(new URL("../e2e-failures/", import.meta.url));
rmSync(SHOTS, { recursive: true, force: true }); // screenshots of an earlier run would only confuse
const STAGE_TITLES = {
  story: "Choosing each other", conditions: "The seven conditions", place: "Finding the place", design: "The design",
  elders: "The elders", visiting: "The visiting", invitation: "Your invitation", circle: "The circle",
  festivities: "The festivities", eve: "The eve", day: "The wedding day", print: "Print", living: "The living map", settings: "Settings",
};
const ALL_STAGES = Object.keys(STAGE_TITLES);
const COUPLE_STAGES = ["story", "conditions", "place", "design", "elders", "visiting", "circle", "festivities", "eve", "day", "print", "living", "settings"];

/* ---------------------------------------------------------------- results */

const t0 = Date.now();
const failed = [];
let passed = 0;
let shotN = 0;
// three lanes run side by side (the weddings, the sample and headers, the phone),
// so each lane carries its own name for the lines it prints
const scopes = new AsyncLocalStorage();

async function check(name, page, fn) {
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
        await page.screenshot({ path: `${SHOTS}${String(++shotN).padStart(2, "0")}-${scope}-${name}`.replace(/[^A-Za-z0-9_./\\:-]+/g, "-").slice(0, 150) + ".png" });
      } catch { /* the page may be closed */ }
    }
    return false;
  }
}

function must(cond, msg) {
  if (!cond) throw new Error(msg);
}

/** Poll `fn` until it returns something truthy, or fail with `what`. */
async function until(fn, ms, what) {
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

const text = (page) => page.locator("body").innerText();
const mainText = (page) => page.locator("#main-content").innerText();

async function waitText(page, needle, ms, scopeSel = "body") {
  await page.waitForFunction(([n, sel]) => (document.querySelector(sel)?.innerText ?? "").toLowerCase().includes(n.toLowerCase()), [needle, scopeSel], { timeout: ms, polling: 150 }).catch(() => {
    throw new Error(`"${needle}" did not appear within ${ms}ms`);
  });
}
async function waitNoText(page, needle, ms) {
  await page.waitForFunction((n) => !document.body.innerText.toLowerCase().includes(n.toLowerCase()), needle, { timeout: ms, polling: 150 }).catch(() => {
    throw new Error(`"${needle}" did not go away within ${ms}ms`);
  });
}

/** A page where the stage's heading has rendered. */
async function ready(page) {
  await page.waitForFunction(
    () => {
      const h = document.querySelector("#main-content h1");
      const t = h?.textContent?.trim() ?? "";
      return t && !/^Opening your wedding$/.test(t);
    },
    null,
    { timeout: 15000 },
  );
}

async function noSideways(page) {
  const w = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
  must(w.sw <= w.iw + 1, `sideways scroll: page is ${w.sw}px wide in a ${w.iw}px window`);
}

async function axeScan(page, label, width) {
  await page.waitForTimeout(500); // let a screen that has just opened settle (fades, the reader opening)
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

const browser = await chromium.launch();
const DESK = { viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" };
const PHONE = { ...devices["iPhone 13"], reducedMotion: "reduce" };

const opened = [];
async function person(opts, tag) {
  const ctx = await browser.newContext(opts);
  ctx.setDefaultTimeout(10000);
  const page = await ctx.newPage();
  const errors = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.__errors = errors;
  // the last few calls this person's page made to the wedding API, to explain a failure
  page.__net = [];
  page.on("response", (r) => {
    if (!r.url().includes("/api/w")) return;
    page.__net.push(`${((Date.now() - t0) / 1000).toFixed(1)}s ${r.request().method()} ${r.url().replace(BASE, "")} ${r.status()} ${(r.request().postData() ?? "").slice(0, 60)}`);
    if (page.__net.length > 14) page.__net.shift();
  });
  page.__tag = tag;
  page.__phone = !!opts.isMobile;
  opened.push(ctx);
  return { ctx, page };
}

/** click on a desktop, tap on a phone */
const press = (page, loc) => (page.__phone ? loc.tap() : loc.click());

/**
 * Go to a stage of the wedding this page is in, with a full page load.
 * BLOCKED BY BUG (see the check "moving between stages ..." below): moving
 * between stages by the in-page links re-seeds the screen from the view the
 * wedding had when it was created or opened, so it shows old data for up to
 * 15 seconds. A full load fetches the current view, so the other checks use it.
 */
async function goStage(page, id) {
  const u = new URL(page.url());
  const m = u.pathname.match(/^\/w\/([^/]+)/);
  await page.goto(`${u.origin}/w/${m[1]}/${id}${u.hash}`);
  await ready(page);
}

const sidOf = (page) => page.url().match(/\/w\/([^/#?]+)/)?.[1];

/* ---------------------------------------------------------- shared moves */

/** The new-wedding form: pick words, give names, wait out the bot timer, submit. */
async function createWedding(page, { a, b, nameA, nameB }) {
  await page.goto(`${BASE}/w/new`);
  const begin = page.getByRole("button", { name: /Begin, and invite my beloved/ });
  await begin.waitFor();
  if (a) await press(page, page.getByRole("group", { name: "You are" }).getByRole("button", { name: a, exact: true }));
  if (b) await press(page, page.getByRole("group", { name: "Your beloved is" }).getByRole("button", { name: b, exact: true }));
  await page.getByLabel("Your name, if you like").fill(nameA);
  await page.getByLabel("Their name, if you like").fill(nameB);
  await page.waitForTimeout(6200); // a wedding sent within 5 seconds of the form appearing is treated as a bot
  await press(page, begin);
  await page.getByRole("heading", { name: "You have begun." }).waitFor();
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

async function startFromBooks(page) {
  await press(page, page.getByRole("button", { name: "Start from the layout in the books" }));
  await page.getByRole("group", { name: "See the plan as" }).waitFor();
}

async function showList(page) {
  await press(page, page.getByRole("group", { name: "See the plan as" }).getByRole("button", { name: "List", exact: true }));
  await page.getByRole("button", { name: /^Edit / }).first().waitFor();
}

const LINK_RE = /https?:\/\/[^\s]+\/w#[A-Za-z0-9_-]+/;

/** Visiting stage: add one household with praise, and read the private link it shows. */
async function addHousehold(page, name, praise, first) {
  // after "On to the next door" the blank form is already open
  const add = page.getByRole("button", { name: first ? "Add the first household" : "Add a household" }).first();
  const field = page.getByLabel("Household", { exact: true });
  await field.or(add).first().waitFor();
  if (!(await field.count())) await press(page, add);
  await page.getByLabel("Household", { exact: true }).fill(name);
  await page.getByLabel("What we admire in what you grow, make or tend").fill(praise);
  await press(page, page.getByRole("button", { name: "Save this household" }));
  await until(async () => LINK_RE.test(await mainText(page)), 8000, `the private link of ${name}`).catch(async (e) => {
    const v = await (await page.context().request.get(`${BASE}/api/w/me`, { headers: { "X-Wedding": sidOf(page) } })).json().catch(() => null);
    throw new Error(`${e.message}. The server holds ${v?.circle?.households?.length ?? "?"} households. The page says: ${(await mainText(page)).replace(/\s+/g, " ").slice(0, 700)}\nCalls: ${page.__net.join(" ; ")}`);
  });
  return (await mainText(page)).match(LINK_RE)[0];
}

/** Step the reader forward until `needle` shows on it. */
async function readerTo(page, needle) {
  const label = page.locator("p", { hasText: /speaks · \d+ of \d+/ }).first();
  for (let i = 0; i < 120; i++) {
    if ((await text(page)).includes(needle)) return;
    const before = await label.innerText();
    await press(page, page.getByRole("button", { name: "Next plant", exact: true }));
    await until(async () => (await label.innerText()) !== before, 6000, "the reader to move on");
  }
  throw new Error(`the reader never reached "${needle}"`);
}

/**
 * Open a gift from the circle. BLOCKED BY BUG (stale seed, see goStage): the
 * in-page link would show old data, so this reads the link and loads it.
 */
async function openGift(page, pattern) {
  const href = await page.getByRole("link", { name: pattern }).first().getAttribute("href");
  const u = new URL(page.url());
  await page.goto(`${u.origin}${href}${u.hash}`);
  await ready(page);
}

/** Claim a gift as a household: open it from the circle, give a name, take it. */
async function claim(page, giftPattern, { name, email, many }) {
  await openGift(page, giftPattern);
  await page.getByLabel("Your name", { exact: true }).fill(name);
  if (email) await page.getByLabel(/^Email, if you like/).fill(email);
  if (many && many > 1) for (let i = 1; i < many; i++) await press(page, page.getByRole("button", { name: "One more" }));
  await press(page, page.getByRole("button", { name: many > 1 ? `I will bring ${many}` : "I will bring this", exact: true }));
  await page.getByRole("heading", { name: "You are bringing this" }).waitFor();
}

/** Run axe and the sideways check on every stage in `stages`, as the person on `page`. */
async function sweep(page, stages, tag, { sideways = false } = {}) {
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

/* ---------------------------------------------------------------- headers */

async function headers() {
  const { ctx } = await person(DESK, "headers");
  const get = (p) => ctx.request.get(BASE + p, { maxRedirects: 0 });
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

  // A form sent within 5 seconds of appearing is treated as a robot: the page
  // answers as if it worked, but nothing is saved, so the link opens nothing.
  const quick = await person(DESK, "headers-bot");
  await check("a new wedding sent within 5 seconds of the form appearing answers kindly but saves nothing", quick.page, async () => {
    const p = quick.page;
    await p.goto(`${BASE}/w/new`);
    const begin = p.getByRole("button", { name: /Begin, and invite my beloved/ });
    await begin.waitFor();
    await begin.click();
    await p.getByRole("heading", { name: "You have begun." }).waitFor();
    const link = await p.getByLabel("Your private link", { exact: true }).inputValue();
    const key = link.split("#")[1];
    const r = await quick.ctx.request.post(`${BASE}/api/w/open`, { data: { key } });
    must(!r.ok(), `the link of a too-quick wedding opened (status ${r.status()})`);
  });
  await quick.ctx.close();
}

/* ------------------------------------------------------ the sample wedding */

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
  await page.context().close();
}

/* ================================================== wedding X (the spine) */

async function weddingX() {
  const A = await person(DESK, "X-a");
  const pa = A.page;
  let made;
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
    await pb.waitForURL(/\/w\/[^/#]+\/design$/);
    await ready(pb);
    await waitText(pb, "You are here as Ben, Goddess", 8000);
    must(!pb.url().includes("#"), "the partner's address kept the key");
    const cookies = await B.ctx.cookies();
    must(cookies.some((c) => c.name === `mpe_w_${sidOf(pb)}`), "no session cookie for this wedding");
  });
  // The first partner is still in the page that made the wedding (never reloaded), moving by the in-page links.
  await check("one partner starts from the books' layout; the other sees the trees within 6 seconds", pa, async () => {
    await pb.getByRole("button", { name: "Start from the layout in the books" }).waitFor();
    await press(pa, pa.getByRole("navigation", { name: "Stages of the rite" }).getByRole("link", { name: "The design", exact: true }));
    await pa.waitForURL(/\/design$/);
    must(!pa.url().includes("#"), "the first partner's address kept the key");
    await startFromBooks(pa);
    await pb.getByRole("group", { name: "See the plan as" }).waitFor({ timeout: 6000 });
    await showList(pb);
    await waitText(pb, "the family cedar", 6000);
  });
  await check("moving between stages by the in-page links keeps what was just done (the design stays started)", pa, async () => {
    const nav = pa.getByRole("navigation", { name: "Stages of the rite" });
    await press(pa, nav.getByRole("link", { name: "The elders", exact: true }));
    await pa.waitForURL(/\/elders$/);
    await ready(pa);
    await press(pa, nav.getByRole("link", { name: "The design", exact: true }));
    await pa.waitForURL(/\/design$/);
    await ready(pa);
    await pa.waitForTimeout(800);
    must((await pa.getByRole("button", { name: "Start from the layout in the books" }).count()) === 0, "back on the design, the screen offers to start from the books' layout again, though the layout is already there");
  });
  await pa.reload(); // a full load clears the stale seed the check above leaves behind
  await ready(pa);
  await check("a rename in the list view shows on the other partner's screen within 6 seconds", pa, async () => {
    await showList(pa);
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
    await press(pa, pa.getByRole("button", { name: "On to the next door" }));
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

  // 5. claims
  await check("claims: household one claims a single tree and part of a fence row", h1, async () => {
    await goStage(h1, "circle");
    await claim(h1, /the apple by the garden/, { name: "Rosa Lindqvist", email: "rosa.lindqvist@example.org", many: 1 });
    await goStage(h1, "circle");
    await claim(h1, /the birches along the north fence, west end/, { name: "Rosa Lindqvist", many: 3 });
    await waitText(h1, "You are bringing this", 3000);
  });
  await check("claims: the couple's circle shows both, with the household's full name", pa, async () => {
    await goStage(pa, "circle");
    // the circle refreshes every 15 seconds
    const apple = pa.getByRole("article", { name: /the apple by the garden/ });
    const birch = pa.getByRole("article", { name: /the birches along the north fence, west end/ });
    await until(async () => /Rosa Lindqvist/.test(await apple.innerText()) && /Rosa Lindqvist/.test(await birch.innerText()), 20000, "Rosa Lindqvist on both gifts");
    must(/brings 3/.test(await birch.innerText()), `the row claim should say "brings 3": ${await birch.innerText()}`);
  });
  await check("claims: household two sees the tree as taken, with at most a first name, and no email anywhere", h2, async () => {
    await h2.goto(h2.url().replace(/\/invitation.*/, "/circle") + new URL(h2.url()).hash);
    await ready(h2);
    await openGift(h2, /the apple by the garden/);
    await h2.getByRole("heading", { name: "Who is bringing this" }).waitFor();
    const t = await text(h2);
    must(/Someone is bringing this one/.test(t), "the tree is not shown as taken");
    must(/Rosa/.test(t), "no first name shown at all");
    must(!/Lindqvist/.test(t), "the full name leaked");
    must(!t.includes("@"), "an at sign (an email address?) is on the page");
    must(!/rosa\.lindqvist/i.test(await h2.content()), "the email is in the page source");
    // the whole API view as household two sees it
    const view = await (await H2.ctx.request.get(`${BASE}/api/w/me`, { headers: { "X-Wedding": sidOf(h2) } })).text();
    must(!/rosa\.lindqvist|@example\.org/i.test(view), "household two's view carries the email");
  });
  await check("claims: the elder's view carries no household names, praise or emails", pe, async () => {
    const view = await (await E.ctx.request.get(`${BASE}/api/w/me`, { headers: { "X-Wedding": sidOf(pe) } })).text();
    must(!/Lindqvist|Marta|walnut|warm bread|rosa\./i.test(view), "the elder's view carries circle data");
  });

  // 6. ceremony
  await check("ceremony: the couple sets a date and begins the speech", pa, async () => {
    await h1.goto(`${BASE}/w/${sidOf(h1)}/day${new URL(links.h1).hash}`);
    await ready(h1);
    await goStage(pa, "day");
    await pa.getByLabel("The day", { exact: true }).fill("2027-05-14");
    await waitText(pa, "May", 4000);
    await press(pa, pa.getByRole("button", { name: "Begin the speech", exact: true }));
    await pa.getByRole("region", { name: "The speech" }).waitFor();
    await check("axe: " + `X /day (the speech)`, pa, () => axeScan(pa, `X /day (the speech)`, 1280));
  });
  await check("ceremony: stepping the reader to household one's gift makes their phone say Your turn within 6 seconds", h1, async () => {
    must((await h1.getByRole("heading", { name: /^Your turn/ }).count()) === 0, "the phone said Your turn before the reader got there");
    await readerTo(pa, "Rosa Lindqvist is walking to spot");
    await h1.getByRole("heading", { name: /^Your turn/ }).waitFor({ timeout: 6000 });
    must(/Walk to spot \d+/i.test(await text(h1)), "the guest page does not say which spot to walk to");
    must((await h2.getByRole("heading", { name: /^Your turn/ }).count()) === 0, "household two was told it was their turn");
    await check("axe: " + "X household /day (your turn)", h1, () => axeScan(h1, "X household /day (your turn)", 1280));
  });
  await check("ceremony: pressing the arrive button shows them as standing on the reader within 6 seconds", h1, async () => {
    await press(h1, h1.getByRole("button", { name: "I am on my spot" }));
    await waitText(pa, "Rosa Lindqvist is standing on the spot.", 6000);
  });
  await check("ceremony: finish the speech, then the words name the chosen God and Goddess", pa, async () => {
    for (let i = 0; i < 120; i++) {
      const b = pa.getByRole("button", { name: "Now our words", exact: true });
      if (await b.count()) {
        await press(pa, b);
        break;
      }
      const label = pa.locator("p", { hasText: /speaks · \d+ of \d+/ }).first();
      const before = await label.innerText();
      await press(pa, pa.getByRole("button", { name: "Next plant", exact: true }));
      await until(async () => (await label.innerText()) !== before, 6000, "the reader to move on");
    }
    await pa.getByRole("heading", { name: "Your words and the crowning" }).waitFor();
    const t = await text(pa);
    must(t.includes("my beloved Goddess, Ben"), `Asha's closing words should name "my beloved Goddess, Ben"`);
    must(t.includes("my beloved God, Asha"), `Ben's closing words should name "my beloved God, Asha"`);
    await check("axe: " + "X /day (the words)", pa, () => axeScan(pa, "X /day (the words)", 1280));
  });
  await check("ceremony: the planting, and the land is planted", pa, async () => {
    await press(pa, pa.getByRole("button", { name: "Everyone plants now", exact: true }));
    await pa.getByRole("heading", { name: /Plant|plant/ }).first().waitFor();
    await check("axe: " + "X /day (the planting)", pa, () => axeScan(pa, "X /day (the planting)", 1280));
    await press(pa, pa.getByRole("button", { name: "Mark everything planted" }));
    await until(async () => /\bPlanted\b/.test(await text(pa)) && !/\bNot yet\b/.test(await text(pa)), 8000, "everything marked planted");
    await press(pa, pa.getByRole("button", { name: "The land is planted" }));
    await pa.getByRole("heading", { name: "The land is planted" }).waitFor();
    await check("axe: " + "X /day (done)", pa, () => axeScan(pa, "X /day (done)", 1280));
  });

  // 7. print
  await check("print: all five parts, no @, no site header or footer, household one's name on a guest card", pa, async () => {
    await goStage(pa, "print");
    await pa.emulateMedia({ media: "print" });
    await pa.waitForTimeout(300);
    const parts = await pa.locator(".wp-part").count();
    must(parts === 5, `expected 5 print parts, found ${parts}`);
    for (const id of ["wp-map-h", "wp-cards-h", "wp-speech-h", "wp-stakes-h", "wp-eve-h"]) {
      must(await pa.locator(`#${id}`).isVisible(), `part ${id} is not visible in print`);
    }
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
    must(/Asha, God/.test(heading) && /Ben, Goddess/.test(heading), `the print heading should carry the chosen words, it says "${heading}"`);
    const cards = await pa.locator("#wp-cards-h").locator("xpath=ancestor::section[1]").innerText();
    must(/Rosa/.test(cards), "household one's name is not on a guest card");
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
    await openGift(h1, /the apple by the garden/);
    await h1.getByRole("heading", { name: "You are bringing this" }).waitFor();
    await axeScan(h1, "X household gift page", 1280);
    await goStage(h1, "day");
    await h1.waitForTimeout(350);
    await axeScan(h1, "X household /day", 1280);
  });
  await check("axe: X elder /elders", pe, async () => {
    await pe.reload();
    await ready(pe);
    await pe.waitForTimeout(350);
    await axeScan(pe, "X elder /elders", 1280);
  });

  return { made, sid, A, B, E, H1, H2, links, apple: null, claimId: null };
}

/* ====================================== wedding Y (Goddess and Goddess) */

async function weddingY() {
  const A = await person(DESK, "Y-a");
  const pa = A.page;
  let made;
  await check("Y setup: both partners are Goddess", pa, async () => {
    made = await createWedding(pa, { a: "Goddess", b: "Goddess", nameA: "Maya", nameB: "Noor" });
  });
  if (!made) return null;
  const FORBID = /\b(bride|groom|husband|wife|brides|grooms|husbands|wives)\b/i;
  await check("Y: the story stage uses Goddess for both partners", pa, async () => {
    await pa.goto(`${BASE}/w/${made.sid}/story`);
    await ready(pa);
    const t = await text(pa);
    must(/You are here as Maya, Goddess/.test(t), "the page does not call Maya a Goddess");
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
  await check("Y: the speech's closing words use Goddess for both, and the print heading too", pa, async () => {
    await goStage(pa, "day");
    await press(pa, pa.getByRole("button", { name: "Begin the speech", exact: true }));
    await press(pa, pa.getByRole("button", { name: "Now our words", exact: true }));
    await pa.getByRole("heading", { name: "Your words and the crowning" }).waitFor();
    const t = await text(pa);
    must(t.includes("my beloved Goddess, Noor") && t.includes("my beloved Goddess, Maya"), "the closing words do not both say Goddess");
    must(!/my beloved God\b(?!dess)/.test(t), "a closing line says God");
    must(!FORBID.test(t), `a forbidden word is on the words page: ${t.match(FORBID)?.[0]}`);
    await pa.goto(`${BASE}/w/${made.sid}/print`);
    await ready(pa);
    await pa.emulateMedia({ media: "print" });
    const heading = await pa.locator("#wp-map-h").innerText();
    must(/Maya, Goddess/.test(heading) && /Noor, Goddess/.test(heading), `the print heading says "${heading}"`);
    must(!FORBID.test(await text(pa)), "a forbidden word is in the print pack");
    await pa.emulateMedia({ media: "screen" });
  });

  // setup for isolation, through the API: not what these steps test
  const api = (ctx) => ({
    get: (p, sid) => ctx.request.get(BASE + p, { headers: sid ? { "X-Wedding": sid } : {} }),
    post: (p, data, sid) => ctx.request.post(BASE + p, { data, headers: sid ? { "X-Wedding": sid } : {} }),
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
  const x = { get: (p, sid) => xa.ctx.request.get(BASE + p, { headers: { "X-Wedding": sid } }), post: (p, data, sid) => xa.ctx.request.post(BASE + p, { data, headers: { "X-Wedding": sid } }) };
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
    const r = await xa.ctx.request.post(`${BASE}/api/w/do`, { data: { step: "item.remove", id: xItem } });
    must(r.status() >= 400 && r.status() < 500, `answered ${r.status()}`);
    const still = (await (await x.get("/api/w/me", xSid)).json()).plan.items.some((i) => i.id === xItem);
    must(still, "the item was removed without the header");
  });
  await check("Y's household key opens only Y's household, and does not turn X's session into anything else", xa.page, async () => {
    const r = await xa.ctx.request.post(`${BASE}/api/w/open`, { data: { key: Y.hhKey } });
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
    const intoX = await xa.ctx.request.get(`${BASE}/api/w/me`, { headers: { "X-Wedding": j.sid } });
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
    const guestCtx = await browser.newContext();
    opened.push(guestCtx);
    const o = await guestCtx.request.post(`${BASE}/api/w/open`, { data: { key: Y.hhKey } });
    const gs = (await o.json()).sid;
    const r = await guestCtx.request.post(`${BASE}/api/w/do`, { data: { step: "claim.release", id: xClaim }, headers: { "X-Wedding": gs } });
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
  await check("Z setup by touch: both partners are God; private and invite links appear; no sideways scroll", pa, async () => {
    made = await createWedding(pa, { a: "God", b: "God", nameA: "Kofi", nameB: "Leo" });
    await noSideways(pa);
  });
  if (!made) return;
  const sid = made.sid;
  await check("Z: start from the books' layout by tap (the map comes first on a phone)", pa, async () => {
    await noSideways(pa);
    await goStage(pa, "design");
    await noSideways(pa);
    await startFromBooks(pa);
    await pa.waitForTimeout(400);
    await noSideways(pa);
  });
  const hlink = {};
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
  await check("Z: the household claims a gift by tap", ph, async () => {
    await goStage(ph, "circle");
    await noSideways(ph);
    await claim(ph, /the apple by the garden/, { name: "Ama Mensah", many: 1 });
    await noSideways(ph);
  });
  await check("Z: the couple begin the speech by tap (date left open)", pa, async () => {
    await ph.goto(`${BASE}/w/${sidOf(ph)}/day${new URL(hlink.h).hash}`);
    await ready(ph);
    await noSideways(ph);
    await goStage(pa, "day");
    await noSideways(pa);
    await press(pa, pa.getByRole("button", { name: "Begin the speech", exact: true }));
    await pa.getByRole("region", { name: "The speech" }).waitFor();
    await noSideways(pa);
    await check("axe: " + "Z /day (the speech)", pa, () => axeScan(pa, "Z /day (the speech)", 390));
  });
  await check("Z: the guest phone reaches Your turn within 6 seconds of the reader getting there", ph, async () => {
    await readerTo(pa, "Ama Mensah is walking to spot");
    await ph.getByRole("heading", { name: /^Your turn/ }).waitFor({ timeout: 6000 });
    await noSideways(ph);
    await check("axe: " + "Z household /day (your turn)", ph, () => axeScan(ph, "Z household /day (your turn)", 390));
  });
  await check("Z: pressing arrive by tap shows them standing on the reader within 6 seconds", ph, async () => {
    await press(ph, ph.getByRole("button", { name: "I am on my spot" }));
    await waitText(pa, "Ama Mensah is standing on the spot.", 6000);
  });
  await check("Z: finish the speech, the words (God and God) and the planting", pa, async () => {
    for (let i = 0; i < 120; i++) {
      const b = pa.getByRole("button", { name: "Now our words", exact: true });
      if (await b.count()) {
        await press(pa, b);
        break;
      }
      const label = pa.locator("p", { hasText: /speaks · \d+ of \d+/ }).first();
      const before = await label.innerText();
      await press(pa, pa.getByRole("button", { name: "Next plant", exact: true }));
      await until(async () => (await label.innerText()) !== before, 6000, "the reader to move on");
    }
    await pa.getByRole("heading", { name: "Your words and the crowning" }).waitFor();
    await noSideways(pa);
    const t = await text(pa);
    must(t.includes("my beloved God, Leo") && t.includes("my beloved God, Kofi"), "the closing words do not name God for both");
    must(!/my beloved Goddess/.test(t), "a closing line says Goddess");
    await check("axe: " + "Z /day (the words)", pa, () => axeScan(pa, "Z /day (the words)", 390));
    await press(pa, pa.getByRole("button", { name: "Everyone plants now", exact: true }));
    await pa.getByRole("button", { name: "Mark everything planted" }).waitFor();
    await noSideways(pa);
    await check("axe: " + "Z /day (the planting)", pa, () => axeScan(pa, "Z /day (the planting)", 390));
    await press(pa, pa.getByRole("button", { name: "Mark everything planted" }));
    await press(pa, pa.getByRole("button", { name: "The land is planted" }));
    await pa.getByRole("heading", { name: "The land is planted" }).waitFor();
    await noSideways(pa);
  });
  await check("Z: the print stage opens by tap, with all five parts, and no sideways scroll", pa, async () => {
    await pa.goto(`${BASE}/w/${sid}/print`);
    await ready(pa);
    await noSideways(pa);
    must((await pa.locator(".wp-part").count()) === 5, "expected 5 print parts");
    must(/Kofi, God/.test(await pa.locator("#wp-map-h").innerText()), "the print heading lacks the chosen words");
  });
  await sweep(pa, COUPLE_STAGES, "Z couple", { sideways: true });
  await check("axe and sideways scroll: Z household /invitation, /circle, a gift page and /day", ph, async () => {
    for (const id of ["invitation", "circle"]) {
      await goStage(ph, id);
      await ph.waitForTimeout(350);
      await noSideways(ph);
      await axeScan(ph, `Z household /${id}`, 390);
    }
    await openGift(ph, /the apple by the garden/);
    await ph.getByRole("heading", { name: "You are bringing this" }).waitFor();
    await noSideways(ph);
    await axeScan(ph, "Z household gift page", 390);
    await goStage(ph, "day");
    await ph.waitForTimeout(350);
    await noSideways(ph);
    await axeScan(ph, "Z household /day", 390);
  });
}

/* ------------------------------------------------------------------- run */

try {
  // E2E_SKIP=headers,sample leaves those parts out while you work on the others
  const skip = (process.env.E2E_SKIP ?? "").split(",");
  const lane = (name, fn) => scopes.run(name, fn);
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
  ]);
  for (const s of settled) if (s.status === "rejected") throw s.reason;
} catch (e) {
  failed.push({ scope: "script", name: "the script itself", url: "", msg: String(e?.stack ?? e).split("\n").slice(0, 6).join("\n") });
  console.log(`  FAIL  the script stopped: ${e?.stack ?? e}`);
} finally {
  for (const c of opened) await c.close().catch(() => {});
  await browser.close();
}

const secs = ((Date.now() - t0) / 1000).toFixed(0);
if (failed.length) {
  console.error(`\nWedding e2e: ${failed.length} failed, ${passed} passed, in ${secs}s. Screenshots are in e2e-failures/.`);
  for (const f of failed) console.error(`  - [${f.scope}] ${f.name}\n      ${f.url}\n      ${f.msg.replace(/\n/g, "\n      ")}`);
  process.exit(1);
}
console.log(`\nWedding e2e: ${passed} checks passed, in ${secs}s.`);
