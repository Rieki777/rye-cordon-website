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
import { mkdirSync, readFileSync } from "fs";
import { fileURLToPath } from "url";
import { AsyncLocalStorage } from "async_hooks";
import { listenTo, processMemory, vitalsOf, watchPresses } from "./e2e-vitals.mjs";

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
// one folder per script and per run (named by when it began), so no run's screenshots are lost to the next: a failure
// seen once still has its evidence when it is looked at
const SCRIPT = (process.argv[1] ?? "e2e").split(/[\\/]/).pop().replace(/\.mjs$/, "");
const RUN = new Date().toISOString().replace(/[:.]/g, "-");
export const SHOTS = fileURLToPath(new URL(`../e2e-failures/${SCRIPT}/${RUN}/`, import.meta.url));
const SHOTS_SHOWN = `e2e-failures/${SCRIPT}/${RUN}/`;
export const STAGE_TITLES = {
  story: "Choosing each other", conditions: "Seven questions", place: "Finding the place", design: "The design",
  elders: "The elders", visiting: "The visiting", invitation: "Your invitation", circle: "The circle",
  festivities: "The festivities", words: "Our words", eve: "The eve", day: "The wedding day", print: "Print", living: "The living map", settings: "Settings",
};
export const ALL_STAGES = Object.keys(STAGE_TITLES);
export const COUPLE_STAGES = ["story", "conditions", "place", "design", "elders", "visiting", "circle", "festivities", "words", "eve", "day", "print", "living", "settings"];

/* ---------------------------------------------------------------- results */

export const t0 = Date.now();
export const failed = [];
let passed = 0;
/** checks that could not build the case they test on the layout they were given: neither passed nor failed, and counted */
export const notBuilt = [];
/**
 * Thrown by a check that makes its own case and could not, on this layout: it is said in one line and counted at the end,
 * never a pass and never a quiet nothing (a run where no check ran at all still fails).
 */
export class NoCase extends Error {}
let shotN = 0;
// three lanes run side by side (the weddings, the sample and headers, the phone),
// so each lane carries its own name for the lines it prints
export const scopes = new AsyncLocalStorage();

/**
 * Pages that stopped answering (a main thread that never yields: a goto, a screenshot or an evaluate on it only waits out
 * its timeout), each with the check it stopped in. Every later check on such a page fails at once and says where it
 * stopped, instead of costing a goto's 30 s and a screenshot's 30 s each (CI on PR 79: one a minute until the job's limit).
 */
const stoppedPages = new WeakMap();
const within = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error(`no answer within ${ms / 1000} s`)), ms))]);

/**
 * The page's debugger, switched on while the page still answers: a pause reaches a main thread that is in the middle of a
 * loop, but switching the debugger on waits for that thread, so it is done once, when the page is made.
 */
export async function keepPausable(page) {
  try {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Debugger.enable");
    page.__cdp = cdp;
    await listenTo(page, cdp);
  } catch {
    /* a browser without the DevTools protocol: a stuck page is then said without where */
  }
}

/** Whether the page still runs a script within `ms`. */
async function answers(page, ms = 5000) {
  try {
    await within(page.evaluate(() => 1), ms);
    return true;
  } catch {
    return false;
  }
}

/**
 * Whether the page answers after a failure: a page that is only slow (mid-load on a busy runner) gets a second, longer
 * chance before it is called stuck, so a page silent for 15 s in all is the only one every later check skips.
 */
async function answersAfterFailure(page) {
  return (await answers(page, 5000)) || (await answers(page, 10000));
}

/**
 * Where a page that stopped answering is stuck: its main thread paused through the DevTools protocol (a pause reaches a
 * script in the middle of a loop), and the top frames said. A frame with no source address is code a check sent with
 * page.evaluate, Playwright's own code that runs it, or the page's own inline code: the source of the top such frame is
 * said too, so a loop in a check can be told from a loop in the app.
 */
export async function whereStuck(page) {
  const own = page.__cdp ?? null;
  let cdp = own;
  try {
    if (!cdp) {
      cdp = await within(page.context().newCDPSession(page), 5000);
      await within(cdp.send("Debugger.enable"), 5000);
    }
    const paused = new Promise((yes) => cdp.once("Debugger.paused", yes));
    await within(cdp.send("Debugger.pause"), 5000);
    const ev = await within(paused, 5000);
    const lines = ev.callFrames.slice(0, 8).map((f) => `${f.functionName || "(anonymous)"} at ${f.url || "(no source address)"}:${f.location.lineNumber + 1}:${f.location.columnNumber + 1}`);
    const sent = ev.callFrames.find((f) => !f.url);
    if (sent) {
      const { scriptSource } = await within(cdp.send("Debugger.getScriptSource", { scriptId: sent.location.scriptId }), 5000);
      lines.push(`the code of its top frame with no source address: ${scriptSource.replace(/\s+/g, " ").slice(0, 600)}`);
    }
    await within(cdp.send("Debugger.resume"), 5000).catch(() => {});
    return lines;
  } catch (e) {
    return [`its main thread could not be paused to see where (${String(e?.message ?? e).split("\n")[0]})`];
  } finally {
    if (cdp && cdp !== own) cdp.detach().catch(() => {});
  }
}

/** E2E_VITALS=1 says after each check what the page and the browser hold, to see whether anything climbs across a lane. */
async function sayVitals(page, scope) {
  try {
    const { metrics } = await within(page.__cdp.send("Performance.enable").then(() => page.__cdp.send("Performance.getMetrics")), 5000);
    const m = Object.fromEntries(metrics.map((x) => [x.name, x.value]));
    const cdp = await browser.newBrowserCDPSession();
    const held = await processMemory(cdp).finally(() => cdp.detach().catch(() => {}));
    console.log(`  vital [${scope}] nodes ${m.Nodes} documents ${m.Documents} listeners ${m.JSEventListeners} heap ${Math.round(m.JSHeapUsedSize / 1048576)} MB; ${held.map((p) => `${p.type} ${p.pid} ${Math.round(p.bytes / 1048576)} MB`).join(", ")}`);
  } catch (e) {
    console.log(`  vital [${scope}] could not be read (${String(e?.message ?? e).split("\n")[0]})`);
  }
}

export async function check(name, page, fn) {
  const scope = scopes.getStore() ?? "";
  const started = Date.now();
  const stoppedIn = page ? stoppedPages.get(page) : undefined;
  if (stoppedIn !== undefined) {
    const msg = `not run: this page stopped answering in "${stoppedIn}"`;
    failed.push({ scope, name, url: "(page stopped)", msg });
    console.log(`  FAIL  [${scope}] ${name}\n        ${msg}`);
    return false;
  }
  try {
    await fn();
    passed++;
    console.log(`  ok    [${scope}] ${name} (${((Date.now() - started) / 1000).toFixed(1)}s)`);
    if (process.env.E2E_VITALS && page?.__cdp) await sayVitals(page, scope);
    return true;
  } catch (e) {
    if (e instanceof NoCase) {
      notBuilt.push({ scope, name, why: e.message });
      console.log(`  CASE  [${scope}] ${name}
        could not be built here: ${e.message}`);
      return true;
    }
    // its beginning and its end: the last steps of a wait are what say how it ended ("element was detached from the DOM" was cut
    // off by the first six lines alone, and a press on a button that had gone read as one that never stood still)
    const said = String(e?.message ?? e).split("\n").filter(Boolean);
    const msg = (said.length > 14 ? [...said.slice(0, 6), `(${said.length - 14} lines left out)`, ...said.slice(-8)] : said).join("\n          ");
    let url = "(no page)";
    try { url = page ? page.url() : url; } catch { /* page gone */ }
    failed.push({ scope, name, url, msg });
    console.log(`  FAIL  [${scope}] ${name}\n        at ${url}\n        ${msg}`);
    if (page && !page.isClosed() && !(await answersAfterFailure(page))) {
      // a page that does not answer would take a screenshot's whole timeout and save nothing: say where it is stuck instead
      stoppedPages.set(page, name);
      console.log(`        the page stopped answering; where its main thread is:\n          ${[...(await whereStuck(page)), ...(await vitalsOf(page, browser))].join("\n          ")}`);
    } else if (page && !page.isClosed()) {
      try {
        mkdirSync(SHOTS, { recursive: true });
        // no colon in the file name: on Windows it would start an alternate data stream and cut the name short
        const file = `${String(++shotN).padStart(2, "0")}-${scope}-${name}`.replace(/[^A-Za-z0-9_.-]+/g, "-").slice(0, 120);
        await page.screenshot({ path: `${SHOTS}${file}.png`, timeout: 10000 });
      } catch { /* the page may be closed */ }
    }
    return false;
  }
}

export function must(cond, msg) {
  if (!cond) throw new Error(msg);
}

/**
 * Poll `fn` until it returns something truthy, or fail with `what`: a string, or a function that builds it when the wait
 * gives up, so what it reports is what was there at the end, not at the start.
 */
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
    if (Date.now() > end) throw new Error(`gave up after ${ms}ms waiting for ${typeof what === "function" ? what() : what}${last instanceof Error ? ` (${last.message.split("\n")[0]})` : ""}`);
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

/** What the clipping check has looked at in this run, so a run that measured nothing cannot pass. */
export const clipStats = { screens: 0, buttons: 0, fewest: Infinity };

/**
 * No button or link has words wider than its own box. `noSideways` only sees the page scroll sideways, which a label
 * cut off inside its own card never makes it do. For each visible button, link and button-like element this compares
 * `scrollWidth` with `clientWidth` (words running past the pill) and the real width of the words with the element's
 * box (so an inline link is measured too). Hidden and zero size elements are skipped, so the number measured is
 * counted, and a screen that shows fewer than 2 fails: a check that looked at nothing proves nothing.
 */
export async function noClippedLabels(page, where) {
  const r = await page.evaluate(() => {
    const sel = "button, a[href], [role=button], [role=link], [role=tab], [role=menuitem], summary, input[type=button], input[type=submit], .wr-btn";
    let measured = 0;
    const bad = [];
    for (const el of new Set(document.querySelectorAll(sel))) {
      if (el.closest("svg")) continue; // a map's own places are drawn, not set in a pill: text boxes of drawn shapes mean nothing
      const box = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      // not drawn, or there only for a screen reader or on focus (a skip link is 1px until it is focused)
      if (box.width < 3 || box.height < 3 || cs.visibility === "hidden" || cs.display === "none" || cs.opacity === "0") continue;
      const label = (el.innerText || el.getAttribute("aria-label") || "").replace(/\s+/g, " ").trim();
      measured++;
      if (!label) continue;
      // a label cut short with an ellipsis on purpose (a long name in a chip) is the app saying so
      if (cs.textOverflow === "ellipsis") continue;
      // the site bar's links carry a paper tag that hangs under them on hover: it widens scrollWidth and is no part of the
      // label, so there the label's own words are measured against the box (`spill`, below) and nothing else
      const over = el.querySelector(":scope > .bar-note") ? 0 : el.scrollWidth - el.clientWidth;
      // the box the words take: only words that are drawn (text for a screen reader is 1px and does not count)
      let left = Infinity, right = -Infinity;
      const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        if (!n.nodeValue.trim()) continue;
        const p = n.parentElement.getBoundingClientRect();
        if (p.width < 3 || p.height < 3 || ((q) => { for (let a = q.parentElement; a && a !== el; a = a.parentElement) if (/absolute|fixed/.test(getComputedStyle(a).position)) return true; return false; })(n)) continue;
        const rg = document.createRange();
        rg.selectNodeContents(n);
        const rr = rg.getBoundingClientRect();
        left = Math.min(left, rr.left);
        right = Math.max(right, rr.right);
      }
      const text = { width: right - left };
      const spill = right > left ? Math.max(box.left - left, right - box.right) : 0;
      if ((cs.display !== "inline" && over > 1) || spill > 1) {
        bad.push(`"${label.slice(0, 60)}" is ${Math.round(text.width)}px of words in a box ${Math.round(box.width)}px wide (scrollWidth ${el.scrollWidth}, clientWidth ${el.clientWidth}) at ${el.tagName.toLowerCase()}.${String(el.className).split(" ").slice(0, 3).join(".")}`);
      }
    }
    return { measured, bad };
  });
  clipStats.screens++;
  clipStats.buttons += r.measured;
  clipStats.fewest = Math.min(clipStats.fewest, r.measured);
  must(r.measured >= 2, `${where}: the clipping check measured only ${r.measured} buttons, so it proved nothing`);
  must(!r.bad.length, `${where}: a label is wider than its box: ${r.bad.slice(0, 4).join("; ")}${r.bad.length > 4 ? ` (and ${r.bad.length - 4} more)` : ""}`);
}

export async function axeScan(page, label, width) {
  await page.waitForTimeout(1000); // let a screen that has just opened settle (fades, the reader opening): a fade caught half way fails the contrast check
  await noClippedLabels(page, `${width}px ${label}`);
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
let webkitBrowser = null;
/** WebKit, the engine under every browser on an iPhone, launched the first time a check asks for it (and closed by finish). */
export async function webkit() {
  if (!webkitBrowser) webkitBrowser = await require("playwright").webkit.launch();
  return webkitBrowser;
}
export const DESK = { bypassCSP: true, viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" };
export const PHONE = { ...devices["iPhone 13"], bypassCSP: true, reducedMotion: "reduce" };

/** How long one click, fill or read on a page may take before it fails, unless a check gives it more. */
export const ACT_MS = 10000;

export const opened = [];
export async function person(opts, tag, using = browser) {
  const ctx = await using.newContext({ ...opts, bypassCSP: true });
  ctx.setDefaultTimeout(ACT_MS);
  // a page load on a busy CI machine, with several people's browsers open at once, can take longer than a click should
  ctx.setDefaultNavigationTimeout(30000);
  const page = await ctx.newPage();
  await keepPausable(page);
  if (using === browser) watchPresses(page, browser);
  // E2E_SLOW=4 gives the page a quarter of this computer's speed, as an older phone or a busy CI machine has (Chromium only)
  if (process.env.E2E_SLOW && using === browser) await (await ctx.newCDPSession(page)).send("Emulation.setCPUThrottlingRate", { rate: Number(process.env.E2E_SLOW) });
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
  // every chunk of the app's code this page asked for, by name (DesignStage for assets/DesignStage-<hash>.js), and those still on the way
  page.__code = { asked: [], open: new Set() };
  page.on("request", (r) => {
    const m = r.url().match(/\/assets\/([A-Za-z]+)-[\w-]+\.js$/);
    if (!m) return;
    page.__code.asked.push(m[1]);
    page.__code.open.add(r);
  });
  const codeDone = (r) => page.__code.open.delete(r);
  page.on("requestfinished", codeDone);
  page.on("requestfailed", codeDone);
  page.__tag = tag;
  page.__phone = !!opts.isMobile;
  opened.push(ctx);
  return { ctx, page };
}

/**
 * Wait until this page has asked for the code of each stage in `names` (the
 * ones the app fetches ahead once a stage is up) and none of its code is still
 * on the way, so what it asked for alongside them has been asked for too.
 */
export async function codeSettled(page, names, ms = 30000) {
  await until(() => names.every((n) => page.__code.asked.includes(n)) && page.__code.open.size === 0, ms, () => `the code of ${names.join(" and ")} (asked by then: ${[...new Set(page.__code.asked)].join(", ")}; still on the way: ${[...page.__code.open].map((r) => r.url().split("/").pop()).join(", ") || "nothing"})`);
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

/** One of the two words on the first page of a wedding ("You are", "Your beloved is"): both start empty, so whoever fills in the page chooses each. */
export const wordOf = (page, whose, word) => page.getByRole("group", { name: whose }).getByRole("button", { name: word, exact: true });

/** The new-wedding form: choose both words, give names, wait out the bot timer, submit. `way` is "wedding" or "together". */
export async function createWedding(page, { a, b, nameA, nameB, way = "wedding" }) {
  must(a && b, "a wedding is begun with a word for each of them: neither is chosen for anyone");
  await page.goto(`${BASE}/w/new?way=${way}`);
  // the button rests for its first seconds ("Getting ready"): its Begin name only shows once it works
  const begin = page.getByRole("button", { name: /Begin, and invite your beloved/ });
  await restThenBegin(page, "Getting ready", /^Begin, and invite/, { mustRest: false });
  await press(page, wordOf(page, "You are", a));
  await press(page, wordOf(page, "Your beloved is", b));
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

/**
 * The stages' navigation, with every stage's link in reach: on the design on a wide screen the stages are one line, whose
 * whole list opens under its button (ME-13), so the list is opened first. Elsewhere it is the row of pills, as it was.
 */
export async function stageNav(page, name = "Stages of the rite") {
  const nav = page.getByRole("navigation", { name }).first();
  const all = nav.getByRole("button", { name: /^All the (stages|parts)$/ });
  if ((await all.count()) && (await all.getAttribute("aria-expanded")) === "false") {
    await all.click();
    await nav.locator("ol a").first().waitFor({ timeout: 30000 });
  }
  return nav;
}

/**
 * Walk every map on the page that takes the keyboard with the arrow keys alone, from its Tab stop and on from each thing they
 * come to, and say what they never came to though its middle is in sight. Every thing is walked from, not a few (12 of the
 * sample's 98 were missed for a month beside a check that walked eight steps four ways).
 */
export async function arrowsMiss(page) {
  await page.locator("svg.wr-map:has(g[data-hit][tabindex='0'])").first().waitFor({ timeout: 30000 });
  return page.evaluate(async () => {
    const tick = () => new Promise((r) => setTimeout(r, 0));
    const out = [];
    for (const svg of document.querySelectorAll("svg.wr-map:has(g[data-hit][tabindex='0'])")) {
      svg.scrollIntoView({ block: "center", behavior: "instant" });
      const things = () => Array.from(svg.querySelectorAll("g[data-hit]"));
      const byId = (id) => things().find((g) => g.dataset.hit === id);
      const start = svg.querySelector("g[data-hit][tabindex='0']").dataset.hit;
      const come = new Set([start]);
      for (const id of come)
        for (const key of ["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp"]) {
          byId(id)?.focus({ preventScroll: true });
          byId(id)?.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
          await tick();
          const to = document.activeElement?.closest?.("g[data-hit]")?.dataset.hit;
          if (to) come.add(to);
        }
      const w = svg.getBoundingClientRect();
      const missed = things().filter((g) => {
        const r = g.getBoundingClientRect();
        const x = r.left + r.width / 2;
        const y = r.top + r.height / 2;
        return r.width > 0 && !come.has(g.dataset.hit) && x > w.left + 2 && x < w.right - 2 && y > w.top + 2 && y < w.bottom - 2;
      });
      out.push({ things: things().length, come: come.size, missed: missed.map((g) => g.getAttribute("aria-label")?.slice(0, 40) ?? g.dataset.hit) });
    }
    return out;
  });
}
/** Everything in sight on this page's maps can be come to with the arrow keys alone. */
export async function arrowsReachAll(page, where) {
  const maps = await arrowsMiss(page);
  must(maps.some((m) => m.things > 1), `${where}: no map with things on it to walk`);
  const wrong = maps.filter((m) => m.missed.length).map((m) => `${m.missed.length} of ${m.things} things are never come to: ${m.missed.slice(0, 6).join("; ")}`);
  must(!wrong.length, `${where}: with the arrow keys alone, ${wrong.join(" | ")}`);
}

/** What holds the focus, as its tag and its words: "H1 The place". */
export const focusedText = (page) => page.evaluate(() => `${document.activeElement?.tagName ?? "nothing"} ${(document.activeElement === document.body ? "" : (document.activeElement?.textContent ?? "")).trim().slice(0, 80)}`.trim());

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
  if (await goOn.count()) {
    await press(page, goOn);
    // the form takes the place of what they just read, at the same address: it has to open at its top, with the focus on its name
    await field.waitFor();
    must((await focusedText(page)) === "H1 Add a household", `after "Go on to the first household" the focus is on ${await focusedText(page)}`);
    const box = await field.boundingBox();
    must(box && box.y > 0 && box.y + box.height <= page.viewportSize().height, `the Household field is not on the screen: ${JSON.stringify(box)}, scrolled ${await page.evaluate(() => window.scrollY)}`);
  }
  await page.getByLabel("Household", { exact: true }).fill(name);
  await page.getByLabel(/^What (we|I) admire in what you grow, make or tend$/).fill(praise);
  await press(page, page.getByRole("button", { name: "Save this household" }));
  await until(async () => LINK_RE.test(await mainText(page)), 8000, `the private link of ${name}`).catch(async (e) => {
    const v = await (await page.context().request.get(`${BASE}/api/w/me`, { headers: { "X-Wedding": sidOf(page), ...FRESH } })).json().catch(() => null);
    throw new Error(`${e.message}. The server holds ${v?.circle?.households?.length ?? "?"} households. The page says: ${(await mainText(page)).replace(/\s+/g, " ").slice(0, 700)}\nCalls: ${page.__net.join(" ; ")}`);
  });
  return (await mainText(page)).match(LINK_RE)[0];
}

/**
 * A new design's first screen carries "This is your private link", which only "Done, it is kept" closes.
 * Close it when it is there (it comes a moment after the page: `wait` is how long to look for it).
 * Returns whether there was a card to close.
 */
export async function keepLink(page, wait = 3000) {
  const card = page.locator("[data-first-link]");
  const seen = await card.first().waitFor({ timeout: wait }).then(() => true, () => false);
  if (!seen) return false;
  await press(page, card.getByRole("button", { name: "Done, it is kept", exact: true }));
  await card.first().waitFor({ state: "detached", timeout: 5000 });
  return true;
}

/** The reply slip "Will you be there?" on a household's invitation, or "Are they coming?" on the couple's page of that household. */
export const replySlip = (page) => page.locator("section[data-coming]");

/** Answer the slip on this page: how many of them are coming, or 0 for a no. It is kept as it is pressed, so this waits until it says so. */
export async function sayComing(page, people) {
  const slip = replySlip(page);
  await slip.waitFor({ timeout: 15000 });
  await press(page, slip.getByRole("button", { name: people ? /^Yes/ : /^(Sadly, )?no$/i }));
  if (people) {
    const now = async () => Number(await slip.locator("output").innerText());
    for (let i = 0; i < 40 && (await now()) !== people; i++) await press(page, slip.getByRole("button", { name: (await now()) < people ? "One more" : "One fewer", exact: true }));
  }
  await until(async () => (await slip.getAttribute("data-coming")) === String(people) && /Saved\./.test(await slip.locator("[role=status]").innerText()), 8000, `the answer ${people} to be saved`);
  return slip;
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
 * The whole list of gifts on a household's circle: it opens on "Still open", with the fence and the later seasons folded
 * when there are many, and a link inside a closed fold is not there for anyone to press.
 */
export async function showAllGifts(page) {
  const all = page.getByRole("button", { name: /^All · \d+/ });
  await all.waitFor({ timeout: 15000 });
  if ((await all.getAttribute("aria-pressed")) !== "true") await press(page, all);
  await openGiftFolds(page);
}

/** Open the folds of a household's gift list, whichever of them are there. */
export async function openGiftFolds(page) {
  const shut = page.locator("details[data-gift-fold]:not([open]) > summary");
  while (await shut.count()) await press(page, shut.first());
}

/**
 * Open a gift from the circle: read its link and load it in full, like goStage.
 */
export async function openGift(page, pattern) {
  await showAllGifts(page);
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

/**
 * A new connection for each call the scripts make to the API themselves. Node closes a connection left idle 5 s, and a call
 * sent on it just then is reset (ECONNRESET): after a check spends longer than that on the page, its next call could meet
 * one. Nothing the app does goes through these calls.
 */
export const FRESH = { Connection: "close" };

/** What the server holds for the person on this page (the API, to know the truth under the screen). */
export async function viewOf(ctx, sid) {
  const r = await ctx.request.get(`${BASE}/api/w/me`, { headers: { "X-Wedding": sid, ...FRESH } });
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
  const close = sheet.getByRole("button", { name: "Close", exact: true });
  // the sheet can close by itself just as it is pressed: its thing was taken away (by the check before, through the API, or by
  // someone else) and the page has now heard. A press on the Close that went with it would wait its whole time for a button
  // that never comes (main's run 52453301000), so it is tried in short turns, and a sheet that is gone is a sheet closed
  for (const end = Date.now() + 15000; await sheet.count(); ) {
    try {
      await close.tap({ timeout: 3000 });
      break;
    } catch (e) {
      if (Date.now() > end && (await sheet.count())) throw e;
    }
  }
  await sheet.waitFor({ state: "hidden" });
}

/**
 * The new-design form's button rests for its first seconds (named `resting`, disabled), then takes its Begin name and works.
 * Checks both halves and returns once it works.
 */
export async function restThenBegin(page, resting, beginRe, { mustRest = true } = {}) {
  const rest = page.getByRole("button", { name: resting, exact: true });
  // On a busy machine the page itself may take longer to come than the rest lasts (10 s was measured): then the form is
  // ready when it first shows, and its rest cannot be seen. Wait for either, with the file's 30 s budget; a check of the
  // rest itself (mustRest) still asks to see it, and a form begun only to get a design made (createWedding) does not.
  // the working Begin, found by its accessible name with the pattern's own flags; a race that one side wins stops the other
  const begin = page.getByRole("button", { name: beginRe });
  let done = false;
  const working = async () => {
    for (const end = Date.now() + 30000; !done && Date.now() < end; await page.waitForTimeout(150)) {
      if ((await begin.count()) && (await begin.first().isEnabled().catch(() => false))) return "ready";
    }
    return null;
  };
  const seen = await Promise.race([rest.waitFor({ timeout: 30000 }).then(() => "rest", () => null), working()]);
  done = true;
  must(seen !== null, `neither "${resting}" nor a working Begin button came within 30 s`);
  if (seen === "rest") must(await rest.isDisabled(), `the "${resting}" button is not disabled while it rests`);
  else must(!mustRest, `the "${resting}" button was never seen: the form was already working when it first showed`);
  await beginReady(page, beginRe);
}

/** Wait until a Begin button (named by `name`) is there and works: it rests for its first 6 seconds, which a form sent sooner would be taken for a bot's. */
export async function beginReady(page, name) {
  // the pattern with its own flags (an "i" kept), and a button's accessible name where it has one, its text otherwise
  await page.waitForFunction(
    ({ src, flags }) => [...document.querySelectorAll("button")].some((b) => new RegExp(src, flags).test((b.getAttribute("aria-label") ?? b.textContent ?? "").trim()) && !b.disabled),
    { src: name.source, flags: name.flags },
    { timeout: 30000, polling: 150 },
  );
}

/** Run `fn` as a named lane: the lines it prints carry the name. */
export const lane = (name, fn) => scopes.run(name, fn);

/* ------------------------------------------------------------ the map's full screen */

/** The first map frame on the page as it is drawn: its box, the zoom and place of the picture, and what full screen did to the page. */
export async function frameState(page) {
  return page.evaluate(() => {
    const fr = document.querySelector(".wr-frame");
    if (!fr) return null;
    const r = fr.getBoundingClientRect();
    const m = new DOMMatrix(getComputedStyle(fr.querySelector(".wr-frame-content")).transform);
    return {
      box: { x: r.x, y: r.y, w: r.width, h: r.height },
      vw: innerWidth,
      vh: innerHeight,
      s: m.a,
      tx: m.e,
      ty: m.f,
      full: fr.classList.contains("wr-frame-full"),
      halo: document.querySelector(".wr-sel-halo")?.getAttribute("data-halo") ?? null,
      haloAt: (() => {
        const h = document.querySelector(".wr-sel-halo")?.getBoundingClientRect();
        return h ? { x: h.x + h.width / 2, y: h.y + h.height / 2 } : null;
      })(),
      locked: getComputedStyle(document.documentElement).overflow === "hidden" && getComputedStyle(document.body).overflow === "hidden",
      scrollY: Math.round(scrollY),
      focus: document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.tagName ?? "",
      said: [...fr.querySelectorAll("[role=status]")].map((e) => e.textContent).join(" "),
    };
  });
}

const sameView = (a, b) => a && b && Math.abs(a.s - b.s) < 0.01 && Math.abs(a.tx - b.tx) < 1.5 && Math.abs(a.ty - b.ty) < 1.5 && Math.abs(a.box.w - b.box.w) < 1.5 && Math.abs(a.box.h - b.box.h) < 1.5;
const showView = (v) => `zoom ${v.s.toFixed(2)} at ${Math.round(v.tx)}, ${Math.round(v.ty)} in a ${Math.round(v.box.w)} by ${Math.round(v.box.h)} box`;

/** A hit target of an item that is in sight in the frame's view, other than `not`. */
async function itemInSight(page, not) {
  const hits = page.locator('svg[aria-label^="Map of the land"] [data-hit]');
  const n = await hits.count();
  const view = await page.locator(".wr-frame-view").first().boundingBox();
  for (let i = 0; i < n; i++) {
    const h = hits.nth(i);
    const id = await h.getAttribute("data-hit");
    if (id === not) continue;
    const b = await h.boundingBox();
    if (b && b.width > 8 && b.height > 8 && b.x > view.x + 4 && b.y > view.y + 4 && b.x + b.width < view.x + view.width - 4 && b.y + b.height < view.y + view.height - 4) return { id, loc: h };
  }
  return null;
}
// Waits. SLOW is the wait for any one step: far more than the worst block measured on the full hectare (about 4,500 drawn nodes) at 6 times
// slower than a desktop (2.4 s), so a wait only ever ends in a real hang. How long the page blocks is measured and printed, not asserted
// (see the end of fullScreenRoundTrip).
const SLOW = 30000;
const tapItem = (page, loc) => (page.__phone ? loc.tap({ force: true, timeout: SLOW }) : loc.click({ force: true, timeout: SLOW }));
const go = (page, loc) => (page.__phone ? loc.tap({ timeout: SLOW }) : loc.click({ timeout: SLOW }));

/**
 * A press, a slide and a release at a spot of the map, as a finger on a phone (real touch events, so the page sees pointerType "touch")
 * or as a mouse on a desktop. `fx` and `fy` are fractions of the map's box.
 */
export async function slideOnMap(page, fx, fy, dx, dy, steps = 4) {
  const svg = mapSvg(page);
  await svg.evaluate((e) => e.scrollIntoView({ block: "center" }));
  const b = await svg.boundingBox();
  const x = b.x + b.width * fx;
  const y = b.y + b.height * fy;
  if (page.__phone) {
    const cdp = await page.context().newCDPSession(page);
    const at = (i) => [{ x: x + (dx * i) / steps, y: y + (dy * i) / steps, id: 1 }];
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(0) });
    for (let i = 1; i <= steps; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at(i) });
    // a finger that stops before it lifts: lifted at speed, a synthetic drag starts a fling, and the browser spends the next tap stopping it
    await page.waitForTimeout(250);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await cdp.detach();
  } else {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps });
    await page.mouse.up();
  }
  await page.waitForTimeout(200);
}

/**
 * Full screen on the design map, on whichever device `page` is. Twice: closed with the Close button, and closed with Escape. Each time:
 * opening fills at least 95 percent of the screen, covers the site's bar, locks the page, moves focus in and says so; the map pans and
 * zooms and a tap still selects; a phone's item sheet is above the map; and closing puts back the same zoom, place, size, selection,
 * focus on the button and the page's scroll.
 */
export async function fullScreenRoundTrip(page) {
  const phone = !!page.__phone;
  const opener = page.getByRole("button", { name: "Full screen map", exact: true });
  const view = page.locator(".wr-frame-view").first();
  const whole = page.getByRole("button", { name: "See the whole land", exact: true });
  const zoomIn = page.getByRole("button", { name: "Zoom in", exact: true });
  // the longest block of the page's main thread in a named step: "longtask" entries with their start, matched to the step's time window
  await page.evaluate(() => {
    window.__lt = [];
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) window.__lt.push([e.startTime, e.duration]);
    }).observe({ type: "longtask" });
  });
  const blocks = [];
  const timed = async (name, kind, fn) => {
    const t0 = await page.evaluate(() => performance.now());
    await fn();
    await page.waitForTimeout(700); // the paint that follows the step is part of it
    const t1 = await page.evaluate(() => performance.now());
    const ms = await page.evaluate(([a, b]) => Math.max(0, ...window.__lt.filter(([s, d]) => s + d > a && s < b).map(([, d]) => d)), [t0, t1]);
    blocks.push({ name, kind, ms: Math.round(ms) });
  };

  // the start: the whole land, something selected, then zoomed in twice
  if (await whole.first().isEnabled()) await go(page, whole.first());
  const first = await itemInSight(page, null);
  must(first, "no item of the design is in sight to select");
  await tapItem(page, first.loc);
  await until(async () => (await frameState(page)).halo, 20000, "the selected item to show its halo");
  // the reference: an ordinary zoom in from the whole land and the return to it. Each makes the page work out the whole map's style again
  // (the view's touch-action changes), which is about the same work as opening full screen
  await timed("an ordinary zoom in from the whole land", "reference", () => go(page, zoomIn));
  await go(page, zoomIn);
  await timed("an ordinary return to the whole land", "reference", () => go(page, whole.first()));
  await go(page, zoomIn);
  await go(page, zoomIn);
  await page.waitForTimeout(300);
  const before = await frameState(page);
  must(before.s > 2, `the map did not zoom in before full screen (zoom ${before.s})`);
  must(!before.full && !before.locked, "the page starts out as full screen");
  await opener.waitFor({ timeout: SLOW });

  for (const how of ["the Close button", "Escape"]) {
    const at = `full screen, closed with ${how}`;
    await timed(`open full screen, closed later with ${how}`, "layer", async () => {
      await go(page, opener);
      await until(async () => (await frameState(page)).full, 20000, `${at}: the map to open full screen`);
    });
    const open = await frameState(page);
    const area = (open.box.w * open.box.h) / (open.vw * open.vh);
    must(area >= 0.95, `${at}: the map covers ${(area * 100).toFixed(0)} percent of the screen (${Math.round(open.box.w)} by ${Math.round(open.box.h)} in ${open.vw} by ${open.vh})`);
    must(open.locked, `${at}: the page behind can still scroll`);
    must(open.focus === "Close full screen map", `${at}: the focus is on "${open.focus}", not on the Close button`);
    must(/full screen/i.test(open.said), `${at}: a screen reader is told nothing ("${open.said}")`);
    must(await page.getByRole("region", { name: /, full screen$/ }).count(), `${at}: the full screen map is not a named region`);
    must(await page.getByRole("button", { name: "Close full screen map", exact: true }).isVisible(), `${at}: no visible Close button`);
    // the page behind is out of reach: Tab and Shift+Tab, from wherever focus is, never land on anything of the page under the map
    let inside = 0;
    for (const key of ["Tab", "Shift+Tab"]) {
      for (let i = 0; i < 16; i++) {
        await page.keyboard.press(key);
        const where = await page.evaluate(() => {
          const a = document.activeElement;
          if (!a || a === document.body) return "body";
          if (a.closest(".wr-frame-full, section[role=region].fixed, [data-wr-over-map], dialog")) return "inside";
          return `${a.tagName.toLowerCase()} "${(a.getAttribute("aria-label") || a.textContent || "").trim().slice(0, 40)}"`;
        });
        must(where === "inside" || where === "body", `${at}: ${key} number ${i + 1} reached ${where}, which is under the full screen map`);
        if (where === "inside") inside++;
      }
    }
    must(inside >= 8, `${at}: Tab only reached a control of the map ${inside} times in 32 presses, so the check proved little`);
    // nothing of the page lies over the map: the site's bar at the top, the page's tabs under it
    // (a phone's item sheet is meant to be over the map's lower part, so it counts as the map's own)
    const top = await page.evaluate(() =>
      [[innerWidth / 2, 3], [innerWidth / 2, innerHeight - 3], [3, innerHeight / 2]].map(([x, y]) => !!document.elementFromPoint(x, y)?.closest(".wr-frame-full, section[role=region].fixed")),
    );
    must(top.every(Boolean), `${at}: something of the page lies over the map's edges (${top.join(", ")})`);

    // the view moves: one step out (lighter to paint than further in), then a drag
    const v0 = await frameState(page);
    await timed(`a zoom out inside full screen (${how})`, "inside", () => go(page, page.getByRole("button", { name: "Zoom out", exact: true })));
    const v1 = await frameState(page);
    must(v1.s < v0.s - 0.01, `${at}: zoom out did nothing (${v0.s} then ${v1.s})`);
    const vb = await view.boundingBox();
    await timed(`a drag inside full screen (${how})`, "inside", async () => {
      await page.mouse.move(vb.x + vb.width / 2, vb.y + vb.height / 2);
      await page.mouse.down();
      await page.mouse.move(vb.x + vb.width / 2 - 70, vb.y + vb.height / 2 - 50, { steps: 6 });
      await page.mouse.up();
    });
    const v2 = await frameState(page);
    must(Math.abs(v2.tx - v1.tx) > 5 || Math.abs(v2.ty - v1.ty) > 5, `${at}: a drag did not pan the map (${showView(v1)} then ${showView(v2)})`);
    must(v2.full, `${at}: the drag closed full screen`);

    // a tap still selects (the second time round), and what opens over a phone's map is above it
    if (how === "Escape") {
      await go(page, whole.first());
      await page.waitForTimeout(250);
      const other = await itemInSight(page, first.id);
      must(other, `${at}: no other item is in sight to tap`);
      await tapItem(page, other.loc);
      await page.waitForTimeout(500);
      const picked = await frameState(page);
      must(picked.full, `${at}: a tap on an item closed full screen`);
      must(picked.halo, `${at}: a tap on an item did not select it`);
    }
    if (phone) {
      const over = await page.evaluate(() => {
        const sheet = document.querySelector("section[role=region].fixed");
        if (!sheet) return "no sheet";
        const r = sheet.getBoundingClientRect();
        return sheet.contains(document.elementFromPoint(innerWidth / 2, r.top + 24)) ? "above" : "behind";
      });
      must(over === "above", `${at}: the item's sheet is ${over} the full screen map`);
    }

    await timed(`close full screen with ${how}`, "layer", async () => {
      if (how === "Escape") {
        // a sheet or a name card that is open takes the first Escape; the map takes the next
        for (let i = 0; i < 3 && (await frameState(page)).full; i++) {
          await page.keyboard.press("Escape");
          await page.waitForTimeout(350);
        }
      } else {
        await go(page, page.getByRole("button", { name: "Close full screen map", exact: true }));
      }
      await until(async () => !(await frameState(page)).full, 20000, `${at}: the map to leave full screen`);
    });
    await page.waitForTimeout(400);
    const after = await frameState(page);
    must(!after.locked, `${at}: the page behind is still locked`);
    must(after.focus === "Full screen map", `${at}: the focus is on "${after.focus}", not back on the Full screen button`);
    must(/back in the page/i.test(after.said), `${at}: a screen reader is not told it closed ("${after.said}")`);
    // what was open before comes back as it was: same zoom, place and size
    const back = await frameState(page);
    must(sameView(back, before), `${at}: the view is not as it was: ${showView(before)} before, ${showView(back)} after`);
    must(Math.abs(back.scrollY - before.scrollY) <= 2, `${at}: the page scrolled from ${before.scrollY} to ${back.scrollY}`);
    // the selection of the first round is what is left after it; the second round selected another item, so only the first round is compared
    if (how !== "Escape") {
      must(back.halo === before.halo && back.haloAt && before.haloAt, `${at}: the selection is not as it was (${before.halo} before, ${back.halo} after)`);
      must(Math.abs(back.haloAt.x - before.haloAt.x) < 2 && Math.abs(back.haloAt.y - before.haloAt.y) < 2, `${at}: the selected item's halo moved from ${JSON.stringify(before.haloAt)} to ${JSON.stringify(back.haloAt)}`);
    }
  }
  // A measure, not a gate. The longest main thread block of each step is printed on every run, so the map's weight shows in the CI logs over time.
  // Nothing fails on it: the reference (a whole map style recalculation) and the first zoom inside full screen (canvas work cutting the full size
  // paintings, map/sprites.tsx) slow down by different factors on a runner with no GPU, so any ratio between them would fail for the map's own
  // cost. It belongs to the map weight work, not to this check. Profile: open and close cost about what the first ordinary zoom costs.
  const ref = Math.max(0, ...blocks.filter((b) => b.kind === "reference").map((b) => b.ms));
  const scope = scopes.getStore() ?? "";
  console.log(`        [${scope}] longest main thread block per step, in ms (reference, an ordinary zoom: ${ref}): ${blocks.map((b) => `${b.name}: ${b.ms}`).join("; ")}`);
}

/** Close every browser context, print the tally and exit 1 when anything failed. Call it once, last. */
export async function finish(title) {
  for (const c of opened) await c.close().catch(() => {});
  await browser.close();
  await webkitBrowser?.close().catch(() => {});
  const secs = ((Date.now() - t0) / 1000).toFixed(0);
  if (notBuilt.length) {
    console.log(`${notBuilt.length} ${notBuilt.length === 1 ? "check" : "checks"} could not build ${notBuilt.length === 1 ? "its" : "their"} case on the layout given, and tested nothing there:`);
    for (const n of notBuilt) console.log(`  - [${n.scope}] ${n.name}: ${n.why}`);
  }
  console.log(`The clipping check measured ${clipStats.buttons} buttons and links on ${clipStats.screens} screens (fewest on one screen: ${clipStats.screens ? clipStats.fewest : 0}).`);
  // a run that ran no check at all (a lane that stopped before its first, a filter that matched nothing, a server that
  // never answered) tested nothing: it fails, loud, rather than passing as "0 checks passed"
  if (!failed.length && passed === 0) failed.push({ scope: "script", name: "the run itself", url: "", msg: "no check ran at all" });
  if (failed.length) {
    console.error(`\n${title}: ${failed.length} failed, ${passed} passed, in ${secs}s. Screenshots are in ${SHOTS_SHOWN}`);
    for (const f of failed) console.error(`  - [${f.scope}] ${f.name}\n      ${f.url}\n      ${f.msg.replace(/\n/g, "\n      ")}`);
    process.exit(1);
  }
  console.log(`\n${title}: ${passed} checks passed, in ${secs}s.`);
}
