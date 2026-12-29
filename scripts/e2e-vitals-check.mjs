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
server.close();
await finish("Vital signs");
process.exit(0);
