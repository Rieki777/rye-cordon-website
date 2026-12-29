/*
 * What a page was doing when it stopped answering, told from outside it.
 *
 * The wedding phone page has frozen twice in CI (PR 79 and the merge of PR 112). Its debugger was on, and a pause got no
 * answer, so a script in a loop is unlikely, and nothing else was known. A frozen page can tell nothing itself, so:
 *
 * - while it lives, each page sends a pulse once a second: how many elements it holds, its scripts' memory, and its longest
 *   stall since the last one. The last pulses are kept here, outside the page.
 * - when it stops, the browser and the system are asked: is a page's process gone, is one busy or idle, which of its threads
 *   (the main one, the painter's, the compositor's), and how much memory is left on the machine.
 *
 * And when a press waits long for its button to stand still (Playwright calls it still when two frames find it in the same
 * place), it is watched: were frames drawn at all, did the button move, did the page scroll. Twice a phone page has timed
 * out on that wait, once with its scripts still answering.
 *
 * Read together: a process gone is a crash; the main thread busy with the debugger silent is the browser's own work on the
 * page (layout, style, clean-up of memory); a main thread asleep while painters are busy is waiting for them; everything
 * asleep is a wait for something that never comes; and a machine out of memory is said as such.
 */
import { execFileSync } from "child_process";
import { existsSync, readdirSync, readFileSync } from "fs";
import { availableParallelism, freemem, loadavg, totalmem } from "os";

const within = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error(`no answer within ${ms / 1000} s`)), ms))]);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const mb = (bytes) => `${Math.round(bytes / 1048576)} MB`;
const LINUX = process.platform === "linux";
const read = (f) => { try { return readFileSync(f, "utf8"); } catch { return ""; } };

/** Runs in the page: one pulse a second, and the longest stall since the last (a frame cannot tell of its own). */
function pulse() {
  if (window.top !== window || window.__beating) return;
  window.__beating = true;
  let longest = 0;
  try {
    new PerformanceObserver((l) => { for (const e of l.getEntries()) longest = Math.max(longest, e.duration); }).observe({ entryTypes: ["longtask"] });
  } catch { /* an engine that does not tell */ }
  const beat = () => {
    window.__pulse?.(JSON.stringify({ at: location.pathname, elements: document.getElementsByTagName("*").length, heap: performance.memory?.usedJSHeapSize ?? 0, stall: Math.round(longest) }));
    longest = 0;
  };
  setInterval(beat, 1000);
  beat();
}

/** Listen to a page's pulses, over the DevTools session that already has its debugger on. */
export async function listenTo(page, cdp) {
  const beats = [];
  page.__beats = beats;
  page.on("crash", () => (page.__crashed = Date.now()));
  cdp.on("Runtime.bindingCalled", (e) => {
    if (e.name !== "__pulse") return;
    beats.push({ t: Date.now(), ...JSON.parse(e.payload) });
    if (beats.length > 60) beats.shift();
  });
  await cdp.send("Runtime.enable");
  await cdp.send("Runtime.addBinding", { name: "__pulse" });
  await page.addInitScript(pulse);
}

/** Runs in the page: what `el` and the page do from here on, frame by frame, beside a clock that needs no frames. */
function watch(el) {
  const t0 = performance.now();
  const w = (window.__watched = { frames: 0, gap: 0, ticks: 0, moves: 0, scrolls: 0, tops: [], gone: false, hidden: document.hidden, on: true });
  let last = t0;
  let was = null;
  const look = (now) => {
    if (!w.on) return;
    w.frames++;
    w.gap = Math.max(w.gap, Math.round(now - last));
    last = now;
    if (!el.isConnected) w.gone = true;
    const top = Math.round(el.getBoundingClientRect().top * 10) / 10;
    const y = Math.round(window.scrollY * 10) / 10;
    if (!was || was.top !== top || was.y !== y) {
      if (was && was.top !== top) w.moves++;
      if (was && was.y !== y) w.scrolls++;
      if (w.tops.length < 40) w.tops.push(`${Math.round(now - t0)}ms top ${top} scroll ${y}`);
      was = { top, y };
    }
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
  const tick = setInterval(() => {
    w.ticks++;
    w.ms = Math.round(performance.now() - t0);
    w.gap = Math.max(w.gap, Math.round(performance.now() - last));
    w.hidden ||= document.hidden;
    if (!w.on || w.ms > 60000) clearInterval(tick);
  }, 100);
}

/** How long a press may wait before it is watched, in ms. */
const PATIENCE = 1500;

/**
 * Watch every press on this browser's pages that takes long. A press that then fails says, with its own error, what was seen
 * while it waited: frames, moves and scrolls, and what the browser's processes were doing at the time.
 */
export function watchPresses(page, browser) {
  const locators = Object.getPrototypeOf(page.locator("body"));
  if (locators.__watched) return;
  locators.__watched = true;
  for (const press of ["tap", "click"]) {
    const plain = locators[press];
    locators[press] = async function (...args) {
      const on = this.page();
      let seen = null;
      const slow = setTimeout(() => {
        seen = {
          started: within(this.evaluate(watch, undefined, { timeout: 3000 }), 4000).then(() => true, () => false),
          told: vitalsOf(on, browser).catch(() => []),
        };
      }, PATIENCE);
      try {
        return await plain.apply(this, args);
      } catch (e) {
        clearTimeout(slow);
        if (seen && e instanceof Error) e.message = `${e.message.split("\n")[0]} ${await whatWasSeen(on, seen, this)}\n${e.message.split("\n").slice(1).join("\n")}`;
        throw e;
      } finally {
        clearTimeout(slow);
        if (seen) seen.started.then((ok) => ok && within(on.evaluate(() => void (window.__watched && (window.__watched.on = false))), 3000)).catch(() => {});
      }
    };
  }
}

async function whatWasSeen(page, { started, told }, button) {
  // the page first: what it does after the press has failed is not what the press waited for
  const watched = await started;
  const w = watched ? await within(page.evaluate(() => ({ ...window.__watched })), 5000).catch(() => null) : null;
  const busy = (await told).filter((l) => /renderer|GPU|main thread|the machine/.test(l)).map((l) => l.trim()).join("; ");
  if (!watched) {
    const left = await within(button.count(), 5000).catch(() => null);
    return left === 0 ? `[THE BUTTON WENT AWAY: it is not on the page any more. Meanwhile: ${busy}]` : `[the page could not be watched while it waited${left === null ? ", and it stopped answering" : ""}. Meanwhile: ${busy}]`;
  }
  if (!w) return `[the page stopped answering while it waited. Meanwhile: ${busy}]`;
  const how = w.gone ? "THE BUTTON WENT AWAY" : !w.frames || w.gap > w.ms * 0.6 ? "THE PAGE DREW NO FRAMES" : w.moves > 3 ? "THE BUTTON KEPT MOVING" : "frames were drawn and the button stood still";
  return `[${how}: in ${w.ms} ms its scripts ran ${w.ticks} times, ${w.frames} frames were drawn, the longest gap ${w.gap} ms; the button moved ${w.moves} times and the page scrolled ${w.scrolls} times${w.gone ? "; the button went away" : ""}${w.hidden ? "; the page was hidden" : ""}${w.tops.length > 1 ? `; ${w.tops.slice(0, 12).join(", ")}` : ""}. Meanwhile: ${busy}]`;
}

/** The memory a process holds, in bytes, from the system. */
function heldBy(pid) {
  if (LINUX) return Number(/VmRSS:\s+(\d+)/.exec(read(`/proc/${pid}/status`))?.[1] ?? 0) * 1024;
  if (process.platform !== "win32") return 0;
  try {
    const row = execFileSync("tasklist", ["/FI", `PID eq ${pid}`, "/FO", "CSV", "/NH"], { encoding: "utf8", timeout: 8000 }).trim();
    return Number((row.split('","').pop() ?? "").replace(/[^\d]/g, "")) * 1024;
  } catch { return 0; }
}

/** Each thread of a process: its name, the clock ticks it has used, its state and what it waits on (Linux tells). */
function threadsOf(pid) {
  const dir = `/proc/${pid}/task`;
  if (!LINUX || !existsSync(dir)) return new Map();
  return new Map(readdirSync(dir).map((tid) => {
    const stat = read(`${dir}/${tid}/stat`);
    const rest = stat.slice(stat.lastIndexOf(")") + 2).split(" ");
    return [tid, { name: tid === String(pid) ? "main thread" : read(`${dir}/${tid}/comm`).trim(), ticks: Number(rest[11] ?? 0) + Number(rest[12] ?? 0), state: rest[0], on: read(`${dir}/${tid}/wchan`).trim() }];
  }));
}

const processes = async (cdp) => (await within(cdp.send("SystemInfo.getProcessInfo"), 5000)).processInfo;

/** What the browser's processes hold now: the pages' and the painter's. */
export async function processMemory(browserCdp) {
  const all = await processes(browserCdp);
  return all.filter((p) => p.type === "renderer" || p.type === "GPU").map((p) => ({ type: p.type, pid: p.id, bytes: heldBy(p.id) }));
}

/** Everything that can be told of a page that stopped, as lines to print. */
export async function vitalsOf(page, browser) {
  const lines = [];
  if (page.__crashed) lines.push(`its process crashed ${((Date.now() - page.__crashed) / 1000).toFixed(1)} s ago`);
  const beats = page.__beats ?? [];
  const last = beats.at(-1);
  if (last) {
    lines.push(`its last pulse was ${((Date.now() - last.t) / 1000).toFixed(1)} s ago, at ${last.at}: ${last.elements} elements, scripts holding ${mb(last.heap)}`);
    lines.push(`the pulses before (seconds ago, elements, MB, longest stall in ms): ${beats.slice(-8).map((b) => `${((Date.now() - b.t) / 1000).toFixed(0)}/${b.elements}/${Math.round(b.heap / 1048576)}/${b.stall}`).join(" ")}`);
  } else lines.push("no pulse ever came from it");
  let cdp;
  try {
    cdp = await within(browser.newBrowserCDPSession(), 5000);
    const SECONDS = 2;
    const before = await processes(cdp);
    const threads = new Map(before.filter((p) => p.type === "renderer" || p.type === "GPU").map((p) => [p.id, threadsOf(p.id)]));
    await wait(SECONDS * 1000);
    const after = await processes(cdp);
    lines.push(`over ${SECONDS} s, each process of the browser (${after.filter((p) => p.type === "renderer").length} of them pages):`);
    for (const p of after) {
      const was = before.find((b) => b.id === p.id);
      const busy = was ? Math.max(0, Math.round(((p.cpuTime - was.cpuTime) / SECONDS) * 100)) : 0;
      if (p.type !== "renderer" && p.type !== "GPU" && busy < 5) continue;
      lines.push(`  ${p.type} ${p.id}: ${busy}% busy, holding ${mb(heldBy(p.id))}`);
      const now = threadsOf(p.id);
      const tell = [...now].map(([tid, t]) => ({ ...t, busy: Math.round((t.ticks - (threads.get(p.id)?.get(tid)?.ticks ?? t.ticks)) / SECONDS) })); // 100 ticks a second
      const main = tell.find((t) => t.name === "main thread");
      if (main) lines.push(`    main thread ${main.busy}% busy, state ${main.state}${main.on && main.on !== "0" ? `, waiting in ${main.on}` : ""}${tell.filter((t) => t !== main && t.busy >= 5).map((t) => `; ${t.name} ${t.busy}%`).join("")}`);
    }
    for (const p of before) if (!after.some((a) => a.id === p.id)) lines.push(`  ${p.type} ${p.id} went away meanwhile`);
  } catch (e) {
    lines.push(`the browser itself could not be asked (${String(e?.message ?? e).split("\n")[0]})`);
  } finally {
    cdp?.detach().catch(() => {});
  }
  const available = Number(/MemAvailable:\s+(\d+)/.exec(read("/proc/meminfo"))?.[1] ?? 0) * 1024 || freemem();
  lines.push(`the machine: ${mb(available)} of ${mb(totalmem())} free${LINUX ? `, load ${loadavg()[0].toFixed(1)}` : ""} on ${availableParallelism()} cores`);
  return lines;
}
