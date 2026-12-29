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
