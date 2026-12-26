/*
 * Does everything the site points at still work? Every outside link, every
 * film, and every file of ours that a page offers, read from the source.
 *
 *   node scripts/links.mjs [https://multiplayer.earth]
 *
 * A link can answer 200 and still be gone: a domain that is up for sale, a live
 * stream that never became a film. So it also reads what came back. Run weekly
 * by .github/workflows/links.yml, never on a push: other people's sites have
 * bad days, and that must not hold up a change to this one. It only reads.
 */

import { readdirSync, readFileSync, statSync } from "fs";
import path from "path";

const SITE = (process.argv[2] || "https://multiplayer.earth").replace(/\/$/, "");
const root = path.resolve(import.meta.dirname, "..");
const UA = { "User-Agent": "Mozilla/5.0 (compatible; link-check)", "Accept-Language": "en" };

/** every source file a page is made from */
const walk = (dir) =>
  readdirSync(dir).flatMap((f) => {
    const p = path.join(dir, f);
    if (statSync(p).isDirectory()) return walk(p);
    return /\.(?:ts|tsx)$/.test(f) && !/\.test\./.test(f) ? [p] : [];
  });
const files = [...walk(path.join(root, "client/src")), ...walk(path.join(root, "shared")), path.join(root, "server/reel.ts")];

const links = new Map();
const films = new Map();
const ours = new Map();
const add = (map, key, file) => map.set(key, (map.get(key) ?? new Set()).add(path.relative(root, file).replace(/\\/g, "/")));
// addresses that are names, templates or pictures, not places a visitor goes
const NOT_A_LINK = /^https?:\/\/(?:schema\.org|www\.w3\.org|example\.com|i\.ytimg\.com|www\.youtube-nocookie\.com|www\.youtube\.com\/(?:embed|watch)|youtu\.be|multiplayer\.earth|localhost|127\.0\.0\.1)|[${}]/;
for (const file of files) {
  // comments out: a note about a dead address is not a link to it
  const text = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  for (const [raw] of text.matchAll(/https?:\/\/[^\s"'`<>\\)\]]+/g)) {
    const url = raw.replace(/[.,;:!?]+$/, "");
    if (!NOT_A_LINK.test(url)) add(links, url, file);
  }
  for (const m of text.matchAll(/(?:youtubeId: |\byt\(|\[youtube:|watch\?v=|youtu\.be\/|<Film\b[^>]*?\bid=|\{ id: )"?([\w-]{11})(?=["\]&\s)])/g))
    if (/[A-Z0-9_]/.test(m[1])) add(films, m[1], file); // eleven small letters is a word, like "pomegranate"
  for (const [p] of text.matchAll(/\/storage\/multiplayer\/[\w./%-]+\.\w{3,4}/g)) add(ours, p, file);
}

// the PDFs' addresses are built from their stored letters: every one of them is in this table
const NAMES = path.join(root, "server/storage.ts");
for (const m of readFileSync(NAMES, "utf8").matchAll(/^ {2}(\w{16}): "/gm)) add(ours, `/storage/multiplayer/legacy/${m[1]}.pdf`, NAMES);

const get = (url, init = {}) => fetch(url, { redirect: "follow", ...init, headers: { ...UA, ...init.headers }, signal: AbortSignal.timeout(25_000) });
const FOR_SALE = /domain (?:name )?(?:is|may be) (?:for sale|available)|buy this domain|this domain is parked|hugedomains|sedoparking|afternic\.com|dan\.com\/buy/i;
const bad = [];
const unsure = [];
const host = (u) => new URL(u).hostname.replace(/^www\./, "");

async function link(url) {
  try {
    const r = await get(url);
    if ([401, 403, 405, 429, 999].includes(r.status)) return void unsure.push(`${url} answers a robot with ${r.status}`);
    if (r.status >= 400) return void bad.push([url, `answers ${r.status}`, links.get(url)]);
    const body = (await r.text()).slice(0, 200_000);
    if (FOR_SALE.test(body)) return void bad.push([url, "is a domain up for sale", links.get(url)]);
    if (body.length < 1500 && /<title><\/title>|window\.location|http-equiv="refresh"/i.test(body) && !/<(?:main|article|p|h1)\b/i.test(body)) return void bad.push([url, "is an empty page that only sends you on", links.get(url)]);
    if (host(r.url) !== host(url) && !host(r.url).endsWith(host(url)) && !host(url).endsWith(host(r.url))) unsure.push(`${url} now leads to ${host(r.url)}`);
  } catch (e) {
    const why = e.cause?.code ?? e.name;
    // open for readers, and hangs up on anything that calls itself a checker
    if (why === "UND_ERR_SOCKET" || why === "ECONNRESET") unsure.push(`${url} hangs up on a robot`);
    else bad.push([url, `does not answer (${why})`, links.get(url)]);
  }
}

async function film(id) {
  const page = `https://www.youtube.com/watch?v=${id}`;
  try {
    const status = (await (await get(page)).text()).match(/"playabilityStatus":\{"status":"([A-Z_]+)"/)?.[1];
    if (status === "OK") return;
    if (status && status !== "LOGIN_REQUIRED") return void bad.push([page, `can't be played (${status})`, films.get(id)]);
    // YouTube asks some machines to sign in: then all we can learn is whether the film is there and may be shown on a page
    const o = await get(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(page)}`);
    if (o.status === 404 || o.status === 401 || o.status === 403) bad.push([page, `is gone or can't be shown here (${o.status})`, films.get(id)]);
    else unsure.push(`${page}: YouTube would not say whether it plays`);
  } catch (e) {
    unsure.push(`${page}: no answer (${e.name})`);
  }
}

async function file(p) {
  try {
    const r = await get(SITE + p, { headers: { Range: "bytes=0-0" } });
    await r.body?.cancel();
    if (!r.ok) bad.push([SITE + p, `answers ${r.status}`, ours.get(p)]);
  } catch (e) {
    bad.push([SITE + p, `does not answer (${e.name})`, ours.get(p)]);
  }
}

const jobs = [...[...links.keys()].map((u) => () => link(u)), ...[...films.keys()].map((id) => () => film(id)), ...[...ours.keys()].map((p) => () => file(p))];
await Promise.all(
  Array.from({ length: 10 }, async () => {
    while (jobs.length) await jobs.shift()();
  }),
);

console.log(`Looked at ${links.size} links, ${films.size} films and ${ours.size} files.`);
if (unsure.length) console.log(`\nWorth a look by hand (${unsure.length}):\n` + unsure.sort().map((u) => `- ${u}`).join("\n"));
if (bad.length) {
  console.log(`\nBroken (${bad.length}):\n` + bad.sort().map(([u, why, where]) => `- ${u} ${why}. Used in ${[...where].join(", ")}`).join("\n"));
  process.exit(1);
}
console.log("\nEverything answers.");
