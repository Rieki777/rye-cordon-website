/*
 * Space of Love, end to end: drives the real screens of a running build the way
 * people do (a couple, a beloved, elders, households, a guest phone at dawn, and
 * one person designing a homestead), on a desktop and on an emulated iPhone 13,
 * and checks the Space of Love home, the land designer (picture, scale, property
 * line, food forest layers, lines of water and ways, the plant list), our words,
 * the print pack, the privacy of the picture, the isolation between designs, the
 * headers, the sample wedding and accessibility.
 *
 *   node scripts/wedding-e2e.mjs http://localhost:3000
 *
 * Start the site with the memory store first, so designs vanish with it:
 *   WEDDING_STORE=memory NODE_ENV=production PORT=3000 node dist/index.js
 * The server allows 5 new designs an hour per address, and this script makes
 * exactly 5 that count: X (a wedding) and Y (a couple already together) on the
 * desktop, Z (a wedding) on the phone, and one land design on the desktop and
 * one on the phone. A sixth form is sent too quickly to be a person: the server
 * answers it and stores nothing, and it is not counted. So run this against a
 * fresh server, and restart the server before every run.
 * Four lanes run side by side (the weddings and their isolation; headers and the
 * sample; the wedding on a phone; the land designer on both sizes). A whole run
 * takes about three minutes.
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
  festivities: "The festivities", words: "Our words", eve: "The eve", day: "The wedding day", print: "Print", living: "The living map", settings: "Settings",
};
const ALL_STAGES = Object.keys(STAGE_TITLES);
const COUPLE_STAGES = ["story", "conditions", "place", "design", "elders", "visiting", "circle", "festivities", "words", "eve", "day", "print", "living", "settings"];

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
        // no colon in the file name: on Windows it would start an alternate data stream and cut the name short
        const file = `${String(++shotN).padStart(2, "0")}-${scope}-${name}`.replace(/[^A-Za-z0-9_.-]+/g, "-").slice(0, 120);
        await page.screenshot({ path: `${SHOTS}${file}.png` });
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
  page.__images = []; // every picture this page fetched: `GET <id> <status>`
  page.on("response", (r) => {
    if (!r.url().includes("/api/w")) return;
    if (r.url().includes("/api/w/image/") && r.request().method() === "GET") page.__images.push(`${r.url().split("/").pop()} ${r.status()}`);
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
 * A full load, so each check starts from what the server holds. Moving by the
 * in-page links has its own check ("moving between stages ..." below): it once
 * showed old data, because the site layout started the wedding over on every
 * address change.
 */
async function goStage(page, id) {
  const u = new URL(page.url());
  const m = u.pathname.match(/^\/w\/([^/]+)/);
  await page.goto(`${u.origin}/w/${m[1]}/${id}${u.hash}`);
  await ready(page);
}

const sidOf = (page) => page.url().match(/\/w\/([^/#?]+)/)?.[1];

/* ---------------------------------------------------------- shared moves */

/** The new-wedding form: pick words, give names, wait out the bot timer, submit. `way` is "wedding" or "together". */
async function createWedding(page, { a, b, nameA, nameB, way = "wedding" }) {
  await page.goto(`${BASE}/w/new?way=${way}`);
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
 * Open a gift from the circle: read its link and load it in full, like goStage.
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
    await waitText(pb, "You are here as Ben", 8000);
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
        await pg.getByRole("textbox", { name: OUR_TITLE[part], exact: true }).fill(words);
      }
      await until(
        async () => {
          // each partner's link has its own session id
          const v = await (await seatCtx[seat].request.get(`${BASE}/api/w/me`, { headers: { "X-Wedding": sidOf(pg) } })).json();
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
  await check("our words: no household or elder page, page source or API view carries any of them", h1, async () => {
    const everything = Object.values(OUR).flatMap((o) => Object.values(o));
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
        const body = await (await c.request.get(`${BASE}${p}`, { headers: { "X-Wedding": sidOf(pg) } })).text();
        must(!hit(body), `${who}: ${p} carries "${hit(body)}"`);
      }
    }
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
    // Our words: what each partner wrote shows to the couple in the words phase, in order
    must((await pa.locator("[data-own-words]").count()) === 2, "the words phase should show both partners' own words");
    for (const w of [...Object.values(OUR.a), ...Object.values(OUR.b)]) must(t.includes(w), `the words phase does not show "${w}"`);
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
  await check("print: all seven parts (with the plant list and Our words), no @, no site header or footer, household one's name on a guest card", pa, async () => {
    await goStage(pa, "print");
    await pa.emulateMedia({ media: "print" });
    await pa.locator(".wp-part").first().waitFor();
    await pa.waitForTimeout(300);
    const parts = await pa.locator(".wp-part").count();
    must(parts === 7, `expected 7 print parts (map, plant list, cards, speech, our words, stakes, eve), found ${parts}`);
    for (const id of ["wp-map-h", "wp-plants-h", "wp-cards-h", "wp-speech-h", "wp-ourwords-h", "wp-stakes-h", "wp-eve-h"]) {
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
    must(/Maya and Noor, Space of Love design/.test(heading), `the print heading says "${heading}"`);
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
  await check("Z: the print stage opens by tap, with six parts (the plant list too, and no Our words until some are written), and no sideways scroll", pa, async () => {
    await pa.goto(`${BASE}/w/${sid}/print`);
    await ready(pa);
    await noSideways(pa);
    await pa.locator(".wp-part").first().waitFor(); // the heading shows before the pack has been drawn
    await pa.waitForTimeout(300);
    const nParts = await pa.locator(".wp-part").count();
    must(nParts === 6, `expected 6 print parts (no Our words are written in Z), found ${nParts}: ${(await pa.locator(".wp-part h2, .wp-part p.wp-eyebrow").allInnerTexts()).join(" | ")}`);
    must(/The plant list/.test(await pa.locator("#wp-plants-h").innerText()), "the print has no plant list page");
    must((await pa.locator("#wp-ourwords-h").count()) === 0, "an Our words page is printed though nothing is written");
    must(/Kofi/.test(await pa.locator("#wp-map-h").innerText()) && /Space of Love design/.test(await pa.locator("#wp-map-h").innerText()), "the print heading does not name them and their design");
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

/* ===================================== the land designer (desktop and phone) */

/** A promise that is settled from outside, so the two land lanes can hand each other a session. */
function defer() {
  const d = {};
  d.promise = new Promise((res, rej) => {
    d.resolve = res;
    d.reject = rej;
  });
  d.promise.catch(() => {}); // a lane that never waits for it must not crash the run
  return d;
}
const LAND = { desk: defer(), phone: defer(), privacyDone: defer() };
const LAND_STAGE_IDS = ["place", "design", "elders", "print", "settings"];
const LAND_STAGE_TITLES = ["The land", "The design", "Other eyes", "Print", "Settings"];

/** A real JPEG, drawn in the page with a canvas, as bytes. */
async function makeJpeg(page, w, h, hue) {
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

const mapSvg = (page) => page.locator('svg[aria-label^="Map of the land"]').first();

/** Tap the map at a place given as a fraction of its width and height. */
async function tapMap(page, fx, fy) {
  const svg = mapSvg(page);
  await svg.evaluate((e) => e.scrollIntoView({ block: "center" }));
  const [w, h] = await svg.evaluate((e) => [e.getBoundingClientRect().width, e.getBoundingClientRect().height]);
  const position = { x: Math.round(w * fx), y: Math.round(h * fy) };
  if (page.__phone) await svg.tap({ position });
  else await svg.click({ position });
  await page.waitForTimeout(120);
}

/** What the server holds for the person on this page (the API, to know the truth under the screen). */
async function viewOf(ctx, sid) {
  const r = await ctx.request.get(`${BASE}/api/w/me`, { headers: { "X-Wedding": sid } });
  must(r.ok(), `/api/w/me answered ${r.status()}`);
  return r.json();
}

/** Open the "Your land" panel if it is folded (a phone folds it once the land has a picture or a line). */
async function openLandPanel(page) {
  const toggle = page.locator("button[aria-controls=land-body]");
  await toggle.waitFor();
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await press(page, toggle);
  await page.locator("#land-body").waitFor();
}

/** Show a group of the palette: a phone has tabs for them, a desktop lists them all. */
async function paletteGroup(page, name) {
  if (page.__phone) {
    const tabs = page.getByRole("group", { name: "Kinds of things to place" });
    await press(page, tabs.getByRole("button", { name, exact: true }));
  }
  const group = page.getByRole("group", { name, exact: true });
  await group.first().waitFor();
  return group.first();
}

/** The numbers in "100 by 75 meters, 0.8 hectares ..." (the land's size line in the panel). */
async function landSize(page) {
  const t = await page.locator("#land-sum").innerText();
  const m = t.match(/(\d+(?:\.\d+)?) by (\d+(?:\.\d+)?) meters/);
  must(m, `the land's size line does not read "W by D meters": "${t}"`);
  return { w: Number(m[1]), d: Number(m[2]), line: t.replace(/\s+/g, " ").trim() };
}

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
  await check("/space: three ways in, Open my design, a sample, and the Space of Love tab in the nav", pg, async () => {
    await pg.goto(`${BASE}/space`);
    await pg.getByRole("heading", { level: 1, name: "Space of Love" }).waitFor();
    const hrefs = await pg.locator("#ways a").evaluateAll((as) => as.map((a) => a.getAttribute("href")));
    must(JSON.stringify(hrefs) === JSON.stringify(["/w/new?way=wedding", "/w/new?way=together", "/w/new?way=land"]), `the three ways in link to ${JSON.stringify(hrefs)}`);
    must((await pg.getByRole("link", { name: "Open my design", exact: true }).getAttribute("href")) === "/w", "Open my design does not go to /w");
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
    await pg.getByRole("button", { name: /^Begin my design/ }).waitFor();
    must((await pg.getByRole("group", { name: "You are" }).count()) === 0, "the land form asks God or Goddess, which a land design does not need");
    await axeScan(pg, "/w/new?way=land", width);
  });

  /* ---- begin ---- */
  await check("begin a land design: its name and mine, then straight to the land", pg, async () => {
    await pg.getByLabel(/call this land/i).fill(phone ? "Heron Field" : "Willow Bend");
    await pg.getByLabel("Your name, if you like", { exact: true }).fill(phone ? "Ife" : "Asha");
    await pg.waitForTimeout(6200); // a form sent within 5 seconds of appearing is treated as a bot
    await press(pg, pg.getByRole("button", { name: /^Begin my design/ }));
    await pg.waitForURL(/\/w\/[^/]+\/place/);
    await ready(pg);
    sid = sidOf(pg);
    me.resolve({ ctx, sid });
    must((await text(pg)).includes(phone ? "Ife" : "Asha"), "the page does not say who is here");
    must((await viewOf(ctx, sid)).plan.name === (phone ? "Heron Field" : "Willow Bend"), "the design does not hold the name it was given");
  }).then((ok) => ok || me.reject(new Error("the land design was not created")));
  if (!sid) return;

  await check("its stages are exactly The land, The design, Other eyes, Print and Settings, and the frame never says wedding", pg, async () => {
    const nav = pg.getByRole("navigation", { name: "Parts of this design" }).first();
    const titles = (await nav.getByRole("link").evaluateAll((as) => as.map((a) => a.textContent.trim()))).filter(Boolean);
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
      must(/The design/.test(await pg.locator("#main-content h1").innerText()) || (await pg.getByRole("button", { name: "Start with bare land" }).count()) > 0 || (await mapSvg(pg).count()) > 0, `/${id} did not show the design`);
    }
  });

  /* ---- bare land and the picture ---- */
  await check("start with bare land: an empty map, and the Your land panel", pg, async () => {
    await goStage(pg, "design");
    await press(pg, pg.getByRole("button", { name: "Start with bare land" }));
    await mapSvg(pg).waitFor();
    must((await items()).length === 0, "bare land has items");
    await openLandPanel(pg);
    const size = await landSize(pg);
    must(size.w === 100 && size.d === 100, `bare land starts at ${size.line}`);
  });

  let img1 = null;
  let sizeBefore = null;
  await check("a picture: a real JPEG made in the page goes under the map, and the land's size follows it", pg, async () => {
    sizeBefore = await landSize(pg);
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
    const before = await landSize(pg);
    await press(pg, pg.getByRole("button", { name: "Use this distance", exact: true }));
    await until(async () => (await landSize(pg)).line !== before.line, 8000, "the land's size line to change");
    const after = await landSize(pg);
    const expectW = before.w * (typed / apart);
    must(Math.abs(after.w - expectW) < 1.5, `half the distance should halve the land: expected about ${expectW.toFixed(1)} meters wide, the land is ${after.line}`);
    must(Math.abs(after.w / after.d - img1.pxW / img1.pxH) < 0.03, `the land is not the picture's shape: ${after.line}`);
    const land = await landOf();
    must(land.image.scaled === true, "the picture is not marked as scaled");
    must(Math.abs(land.widthM - land.image.pxW * land.image.mPerPx) < 0.5, "the land is not as wide as the picture");
  });

  /* ---- the property line ---- */
  await check(phone ? "the property line from a rectangle, then a corner dragged" : "draw the property line by taps, close it, then drag a corner", pg, async () => {
    await openLandPanel(pg);
    const before = await landSize(pg);
    await press(pg, pg.getByRole("button", { name: "Draw the property line", exact: true }));
    if (phone) {
      await press(pg, pg.getByRole("button", { name: "Start from a rectangle", exact: true }));
    } else {
      for (const [x, y] of [[0.12, 0.15], [0.86, 0.1], [0.9, 0.8], [0.2, 0.9]]) await tapMap(pg, x, y);
      await press(pg, pg.getByRole("button", { name: "Close the line", exact: true }));
    }
    await until(async () => (await landOf()).boundary?.length >= 3, 8000, "the property line to be kept");
    const corners = (await landOf()).boundary;
    const handle = pg.getByRole("button", { name: /^Corner 1 of \d+ of the property line/ });
    await handle.waitFor();
    const was = await handle.getAttribute("aria-label");
    await handle.evaluate((e) => e.scrollIntoView({ block: "center" }));
    const box = await handle.boundingBox();
    must(box, "the first corner has no place on the screen");
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await pg.mouse.move(x, y);
    await pg.mouse.down();
    await pg.mouse.move(x + 30, y + 30, { steps: 6 });
    await pg.mouse.up();
    await until(async () => {
      const c = (await landOf()).boundary[0];
      return c.x !== corners[0].x || c.y !== corners[0].y;
    }, 8000, "the dragged corner to be kept");
    must((await handle.getAttribute("aria-label")) !== was, "the corner's label did not follow the drag");
    await press(pg, pg.getByRole("button", { name: "Done", exact: true }));
    await openLandPanel(pg);
    await waitText(pg, "inside the line", 5000);
    const after = await landSize(pg);
    must(after.line !== before.line, `the land's size line did not change with the property line: "${after.line}"`);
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
  await check("Duplicate, and Place more like this", pg, async () => {
    if (phone) await press(pg, pg.getByRole("button", { name: "Details", exact: true }));
    const n0 = (await items()).length;
    await press(pg, pg.getByRole("button", { name: "Duplicate", exact: true }));
    await until(async () => (await items()).length === n0 + 1, 8000, "a duplicate to appear");
    if (phone) {
      const sheet = pg.getByRole("dialog");
      if (await sheet.count()) await press(pg, sheet.getByRole("button", { name: /^(Close|Done)/ }).first()).catch(() => {});
    }
    // choose the first plant again, so "Place more like this" has a plant to copy
    if (phone) await press(pg, pg.getByRole("button", { name: "Details", exact: true }));
    await press(pg, pg.getByRole("button", { name: "Place more like this", exact: true }));
    await pg.getByText("Tap the land to add another", { exact: false }).first().waitFor();
    await tapMap(pg, 0.5, 0.62);
    await until(async () => (await items()).length === n0 + 2, 8000, "a stamped copy to appear");
    await press(pg, pg.getByRole("button", { name: "Done", exact: true }));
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
    const names = pg.getByRole("checkbox", { name: "Names", exact: true });
    await names.waitFor();
    if (!(await names.isChecked())) await names.check();
    const wanted = first.split(/\s+/)[0];
    // an svg text has no innerText, so read its textContent
    const written = () => mapSvg(pg).locator("text").evaluateAll((els) => els.map((e) => e.textContent ?? ""));
    await until(async () => (await written()).some((t) => t.toLowerCase().includes(wanted.toLowerCase())), 6000, `"${wanted}" written on the map`);
    const texts = (await written()).join(" | ");
    must(/Moonberry/i.test(texts), `the second plant's name is not on the map: ${texts.slice(0, 300)}`);
  });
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
      const mine = await ctx.request.get(url(replaced.id), { headers: { "X-Wedding": sid } });
      must(mine.status() === 200, `the designer's own session gets ${mine.status()}`);
      must(/^image\/(jpeg|png|webp)/.test(mine.headers()["content-type"] ?? ""), `content type ${mine.headers()["content-type"]}`);
      must((mine.headers()["x-content-type-options"] ?? "") === "nosniff", "no nosniff on the picture");
      must(/private/.test(mine.headers()["cache-control"] ?? ""), `Cache-Control is "${mine.headers()["cache-control"]}", not private`);
      const noCookie = await browser.newContext();
      opened.push(noCookie);
      const tries = [
        ["another design's session", await other.ctx.request.get(url(replaced.id), { headers: { "X-Wedding": other.sid } })],
        ["another design's session naming this design's id in the header", await other.ctx.request.get(url(replaced.id), { headers: { "X-Wedding": sid } })],
        ["no session at all", await noCookie.request.get(url(replaced.id))],
        ["this design's sid without its cookie", await noCookie.request.get(url(replaced.id), { headers: { "X-Wedding": sid } })],
        ["an old id (the first picture, replaced)", await ctx.request.get(url(img1.id), { headers: { "X-Wedding": sid } })],
        ["a made-up id", await ctx.request.get(url(replaced.id.slice(0, -1) + (replaced.id.endsWith("a") ? "b" : "a")), { headers: { "X-Wedding": sid } })],
        ["a nonsense id", await ctx.request.get(url("not-a-picture"), { headers: { "X-Wedding": sid } })],
      ];
      for (const [what, r] of tries) {
        must(r.status() >= 400 && r.status() < 500, `${what}: answered ${r.status()}`);
        must(!/^image\//.test(r.headers()["content-type"] ?? ""), `${what}: answered with a picture`);
      }
      // the picture is not an open link: the page of this design is not needed, and the id alone opens nothing
      must((await noCookie.request.get(url(replaced.id))).status() !== 200, "the id alone opens the picture");
    });
    await check("a co-designer who joined through the invitation link sees the picture", pg, async () => {
      const links = await (await ctx.request.get(`${BASE}/api/w/links`, { headers: { "X-Wedding": sid } })).json();
      must(links.invite, "a land design has no invitation link in its settings");
      const co = await person(DESK, "land-co");
      await co.page.goto(`${BASE}/w#${links.invite}`);
      await co.page.waitForURL(/\/w\/[^/#]+\/design$/);
      await ready(co.page);
      const coSid = sidOf(co.page); // each link has its own session id, so a co-designer's is not the first designer's
      must(coSid && coSid !== sid, "the invitation gave the co-designer the first designer's session");
      const r = await co.ctx.request.get(`${BASE}/api/w/image/${replaced.id}`, { headers: { "X-Wedding": coSid } });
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
    must(!/wedding/i.test(await text(pg)), "the print stage says wedding");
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
      const t = await text(pg);
      const m = t.match(/wedding/i);
      if (m) hits.push(`/${id}: "...${t.slice(Math.max(0, m.index - 50), m.index + 40).replace(/\s+/g, " ")}..."`);
    }
    must(!hits.length, hits.join("\n"));
  });

  /* ---- accessibility and sideways scroll on each of its stages ---- */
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
      const links = await (await ctx.request.get(`${BASE}/api/w/links`, { headers: { "X-Wedding": sid } })).json();
      linkKey = links.me;
      must(linkKey, "no private link to try afterward");
      await goStage(pg, "settings");
      await pg.getByLabel(/Type "delete everything"/).fill("delete everything");
      await press(pg, pg.getByRole("button", { name: "Delete everything", exact: true }));
      await pg.getByRole("heading", { name: /is gone$|^Goodbye/ }).waitFor({ timeout: 8000 }).catch(async () => {
        throw new Error(`no goodbye after deleting. The page says: ${(await mainText(pg)).replace(/\s+/g, " ").slice(-400)} | calls: ${pg.__net.slice(-4).join(" ; ")}`);
      });
      const open = await ctx.request.post(`${BASE}/api/w/open`, { data: { key: linkKey } });
      must(!open.ok(), `the private link still opens (status ${open.status()})`);
      const me = await ctx.request.get(`${BASE}/api/w/me`, { headers: { "X-Wedding": sid } });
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
  await ctx.close();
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
