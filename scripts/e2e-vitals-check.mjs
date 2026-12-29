/*
 * Does the kit tell apart the ways a page can stop answering? Each is made here on purpose, and what e2e-kit.mjs would
 * print about it is read: a script in a loop, the browser's own heavy work, a wait for an answer that never comes, a crash,
 * and (where the system can be told to) a process put to sleep. Run it with no server: node scripts/e2e-vitals-check.mjs
 */
import { createServer } from "http";
import { PHONE, browser, check, finish, must, person, whereStuck } from "./e2e-kit.mjs";
import { vitalsOf } from "./e2e-vitals.mjs";

const PLAIN = "<title>t</title><p>hi";
// answers every page but one: /hang is heard and never answered
const server = createServer((req, res) => {
  if (req.url === "/hang") return;
  res.setHeader("content-type", "text/html");
  res.end(PLAIN);
}).listen(0);
await new Promise((yes) => server.on("listening", yes));
const HERE = `http://localhost:${server.address().port}/`;

/** A page that lives for two pulses and is then stopped by `stop`; what the kit would say of it, as one text. */
async function toldOf(stop) {
  const { page } = await person(PHONE, "stopped");
  await page.goto(HERE);
  await page.waitForTimeout(2200);
  must(page.__beats?.length >= 2, `a living page sent ${page.__beats?.length ?? 0} pulses`);
  await stop(page);
  // not the page's own wait: on Linux a crashed page refuses it at once
  await new Promise((r) => setTimeout(r, 500));
  const told = [...(await whereStuck(page)), ...(await vitalsOf(page, browser))].join("\n");
  if (process.env.E2E_VITALS) console.log(`        ${told.replace(/\n/g, "\n        ")}`);
  must(/its last pulse was [\d.]+ s ago, at \/: \d+ elements/.test(told), `nothing is told of its last pulse:\n${told}`);
  must(/the machine: \d+ MB of \d+ MB free/.test(told), `nothing is told of the machine:\n${told}`);
  return told;
}
const busiestPage = (told) => Math.max(...[...told.matchAll(/renderer \d+: (\d+)% busy/g)].map((m) => Number(m[1])), -1);
const LINUX = process.platform === "linux";

await check("a script in a loop: where it is, and its process busy", null, async () => {
  const told = await toldOf((p) => p.evaluate(() => void setTimeout(() => { for (;;); }, 0)));
  must(told.includes("for (;;)"), `the loop is not named:\n${told}`);
  must(busiestPage(told) >= 50, `its process is not said to be busy:\n${told}`);
  if (LINUX) must(/main thread \d\d+% busy, state R/.test(told), `its main thread is not said to be busy:\n${told}`);
});
// the loop's page would keep its process busy through the next readings: each case has the browser's pages to itself
const alone = async () => {
  for (const c of browser.contexts()) await Promise.race([c.close().catch(() => {}), new Promise((r) => setTimeout(r, 5000))]);
};
await alone();
await check("a wait for an answer that never comes: no answer to the debugger, and its process idle", null, async () => {
  const told = await toldOf((p) => p.evaluate(() => void setTimeout(() => { const x = new XMLHttpRequest(); x.open("GET", "/hang", false); x.send(); }, 0)));
  must(/could not be paused/.test(told), `the debugger answered:\n${told}`);
  must(busiestPage(told) >= 0 && busiestPage(told) < 20, `its process is not said to be idle:\n${told}`);
  if (LINUX) must(/main thread \d% busy, state S/.test(told), `its main thread is not said to be asleep:\n${told}`);
});
server.closeAllConnections();
await alone();
await check("a crash: said as one", null, async () => {
  const told = await toldOf((p) => p.goto("chrome://crash").catch(() => {}));
  must(/its process crashed [\d.]+ s ago/.test(told), `no crash is told:\n${told}`);
});
await alone();
if (LINUX)
  await check("a process put to sleep: its main thread is said to be stopped", null, async () => {
    const cdp = await browser.newBrowserCDPSession();
    let pid = 0;
    const told = await toldOf(async () => {
      pid = (await cdp.send("SystemInfo.getProcessInfo")).processInfo.filter((p) => p.type === "renderer").sort((a, b) => b.cpuTime - a.cpuTime)[0].id;
      process.kill(pid, "SIGSTOP");
    }).finally(() => pid && process.kill(pid, "SIGCONT"));
    must(/main thread 0% busy, state T/.test(told), `it is not said to be stopped:\n${told}`);
  });
// a press that waits for its button to stand still: whether no frame was drawn, or the button kept moving, is told
const button = async (page) => {
  await page.goto(HERE);
  await page.evaluate(() => { document.body.innerHTML = '<button style="position:absolute;top:100px;left:20px;width:90px;height:50px">Go</button>'; });
  return page.getByRole("button", { name: "Go" });
};
const failing = async (press) => {
  try {
    await press();
  } catch (e) {
    return e.message;
  }
  throw new Error("the press went through");
};
await check("a button that keeps moving: said so, with where it went", null, async () => {
  const { page } = await person(PHONE, "moving");
  const go = await button(page);
  await page.evaluate(() => { let up = false; const b = document.querySelector("button"); const step = () => { up = !up; b.style.top = up ? "100px" : "112px"; requestAnimationFrame(step); }; step(); });
  const told = await failing(() => go.tap({ timeout: 5000 }));
  must(/THE BUTTON KEPT MOVING/.test(told) && /top 1\d\d/.test(told), told);
});
await alone();
await check("a button that goes away as it is pressed: said so", null, async () => {
  const { page } = await person(PHONE, "gone");
  const go = await button(page);
  await page.evaluate(() => { const b = document.querySelector("button"); let up = false; const step = () => { up = !up; b.style.top = up ? "100px" : "112px"; if (b.isConnected) requestAnimationFrame(step); }; step(); setTimeout(() => b.remove(), 400); });
  const told = await failing(() => go.tap({ timeout: 5000 }));
  must(/THE BUTTON WENT AWAY/.test(told) && /detached from the DOM/.test(told), told);
});
await alone();
await check("a page that draws no frames while its scripts run: said so", null, async () => {
  const { page } = await person(PHONE, "still");
  const go = await button(page);
  // the browser holds the page's drawing until a view transition's change is done (4 s at most), and this one never is
  await page.evaluate(() => void document.startViewTransition(() => new Promise(() => {})));
  const told = await failing(() => go.tap({ timeout: 3300 }));
  must(/THE PAGE DREW NO FRAMES/.test(told) && /its scripts ran [1-9]\d* times, 0 frames/.test(told), told);
});
server.close();
await finish("Vital signs");
process.exit(0);
