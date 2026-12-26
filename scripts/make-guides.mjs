/*
 * The Toolkit's own files that aren't made by make-pdfs.mjs. It writes client/public/downloads/.
 *
 *   node scripts/make-guides.mjs
 *
 * lays out the Blueprint as Rye wrote it: his words from scripts/pdf/blueprint/blueprint.md, the paintings
 * beside them, and the look of the other files (scripts/pdf/paper.css, with guide.css on top). Run it again
 * whenever the words or a painting change: server/guides.test.ts fails until you do, and says so.
 *
 *   node scripts/make-guides.mjs life-hack <the file as it was> [--cover]
 *   node scripts/make-guides.mjs handbook <the file as it was>
 *
 * take what is out of date out of two older files and leave the rest as it stands (scripts/pdf/trim.mjs). The
 * files as they were aren't in this repository. --cover takes the navy sheet off the painting on the guide's
 * first page.
 */

import { existsSync, readFileSync, writeFileSync } from "fs";
import { createRequire } from "module";
import path from "path";
import { blocks, chapters, everythingIn, FOLDER, lostIn, ORIGINAL, plain, TITLE } from "./pdf/blueprint.mjs";
import { markOf, readPdf, runTogether, signPdf } from "./pdf/file.mjs";
import { linksAstray, linksInPlace } from "./pdf/links.mjs";
import { trimHandbook, trimLifeHack } from "./pdf/trim.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const KIT = path.join(import.meta.dirname, "pdf");
const PUBLIC = path.join(ROOT, "client/public");
const save = (name, pdf) => {
  writeFileSync(path.join(PUBLIC, "downloads", name), pdf);
  console.log(`${name}: ${readPdf(pdf).pages} pages, ${(pdf.length / 1e6).toFixed(1)} MB`);
};

const [which = "blueprint", old, ...more] = process.argv.slice(2);
const MAKE = {
  blueprint,
  "life-hack": () => save("operation-life-hack.pdf", trimLifeHack(readFileSync(old), { cover: more.includes("--cover") })),
  handbook: () => save("hypha-handbook.pdf", trimHandbook(readFileSync(old))),
};
if (!MAKE[which]) throw new Error(`${which}? I can make ${Object.keys(MAKE).join(", ")}`);
await MAKE[which]();

async function blueprint() {
  const require = createRequire(import.meta.url);
  const { chromium } = require("playwright");
  const { outputFiles } = await require("esbuild").build({
    stdin: { contents: `export { typeset } from "./client/src/lib/blogHeadings"; export { BUILDINGS, PLANTS } from "./client/src/components/living/forest";`, resolveDir: ROOT, loader: "ts" },
    bundle: true,
    write: false,
    format: "esm",
    platform: "node",
    logLevel: "error",
  });
  const site = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString("base64")}`);

  /* ---------- typesetting ---------- */

  const W = 432; // the page, in points
  const H = 648;
  const HEAD = 48; // the room above the words of a page, and under them
  const FOOT = 60;
  const SIDE = 43;
  const WIDE = 404; // a painting is a little wider than the words

  const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  /** Printers' quotes, by the site's own rule. A word with a hyphen of its own stays on one line: Chrome's reader takes a hyphen at a line's end for one the printer put there, and a search for the word would miss it. */
  const set = (s) => esc(site.typeset(s)).replace(/[^\s]+-[^\s]+/g, (w) => `<span class="whole">${w}</span>`);
  const words = (parts) => parts.map((p) => (typeof p === "string" ? set(p) : p.is === "a" ? `<a href="${esc(p.href)}">${words(p.parts)}</a>` : `<${p.is}>${words(p.parts)}</${p.is}>`)).join("");
  const json = (v) => esc(JSON.stringify(v));
  const here = (to) => `<a href="https://multiplayer.earth${to}">multiplayer.earth${to}</a>`;

  /* ---------- the paintings ---------- */

  /** What each one shows, for whoever can't see it. The circle of "natural-homes" is a closer look at one house of the village. */
  const PAINTINGS = {
    village: "A village at sunrise: homes of earth and stone with gardens on their roofs, and neighbours tending the beds between them",
    vision: "A long hall under a wildflower roof, with a tall round window, and neighbours swimming in the natural pool in front of it",
    "ten-capitals": "A painted wheel around a golden sun, with eight scenes for eight forms of capital: shared knowledge, a community gathering, a living forest, a workshop, a ceremony, dancing, movement in a meadow, and a market of the harvest",
    "food-forest": "Neighbours and children picking berries, greens and oranges in a food forest beside a pond with a wooden bridge",
    "material-library": "A sunlit library of things: tools, cameras, guitars and bicycles on its walls, neighbours reading in armchairs and children around a globe",
    "natural-homes": "A round house of earth with pumpkins and sunflowers on its roof, a rain barrel at its wall, and two people on the bench of its porch",
    software: "Neighbours of all ages in a circle under a great tree, with a banner that says: participatory democracy, decentralized governance, community self-organization",
    "village-map": "A painted map of a NeighbourGood: homesteads in a ring around a community center, a shared forest, a food forest and a natural pool, with parking and a native forest at the edge",
    contracts: "Neighbours in a garden, each with something to bring: seeds, tools, a laptop, a basket of vegetables, a guitar and rolled up plans. A spiral of light turns on the ground between them",
    "open-gate": "Neighbours hugging a newcomer with a backpack at an open garden gate, under a banner that says: community and inclusion = zero poverty",
    societies: "A valley at sunset with earthen homes, terraces and wind turbines, families on the path and children playing",
    world: "A map of the world with golden threads running between many small villages",
  };
  const at = (name) => `/blueprint/${name}.jpg`;
  const drawn = (name, spec) => `<img alt="${esc(PAINTINGS[name])}" data-hang="${json({ src: at(name), ...spec })}">`;

  /** the light that lies on the page behind a painting or a chapter's first words */
  const LIGHT = {
    dawn: ["#ffd3c2", "#f6d9c8", "#e9cdc6"],
    morning: ["#fff0cf", "#fff4dc", "#fff8e6"],
    meadow: ["#e3edcf", "#eef3dc", "#f8f8ea"],
    golden: ["#ffe2b4", "#ffd6a2", "#f6c08c"],
    dusk: ["#e3cfe6", "#efd6dc", "#f6e2d6"],
  };
  /** The chapters that open a page of their own, with their light, and what grows at the foot of their last page when there is room. The others run on. */
  const OPENS = {
    "Where Are We Going?": { light: "dawn", grown: ["cob", "polebean", "comfrey"] },
    Vision: { light: "meadow", grown: ["bath", "cattail", "lotus"] },
    "A Wealthier Society: Let's Talk About More Than Money": { light: "morning", grown: ["market", "grape", "comfrey"] },
    "Evolving to Better Meet Our Needs": { light: "dawn", grown: ["seeds", "blueberry", "strawberry"] },
    "A More Beautiful Way": { light: "meadow", grown: ["solar", "polebean", "clover"] },
    Hardware: { light: "golden", grown: ["workshop", "comfrey", "nasturtium"] },
    Software: { light: "morning", grown: ["hall", "tulsi", "clover"] },
    How: { light: "meadow", grown: ["greenhouse", "carrot", "strawberry"] },
    "A Shared Vision": { light: "dawn", grown: ["school", "winecap", "clover"] },
    "A Path To Ending Extreme Poverty and Homelessness": { light: "golden", grown: ["cob", "grape", "nasturtium"] },
    "Societies of the Future": { light: "golden", grown: ["tower", "sweetpotato", "comfrey"] },
    "Our NeighbourGood: What's in a name": { light: "dusk", grown: ["hall", "blueberry", "strawberry"] },
  };
  /** how tall each house stands beside the plants, in points */
  const HOUSES = { cob: 118, greenhouse: 138, school: 206, solar: 112, bath: 122, tower: 196, market: 124, workshop: 134, hall: 126, seeds: 136 };
  const grownAs = (id) => {
    const house = site.BUILDINGS.find((b) => b.id === id);
    const { rect, ground, h } = house ?? site.PLANTS.find((p) => p.id === id);
    return { src: `/images/plants/${house ? "village-2" : "food-forest-v3"}.webp`, rect, ground, h: HOUSES[id] ?? h };
  };

  /* ---------- the words, block by block ---------- */

  const idOf = (i) => `b-${i}`;
  /** an end to every block: a draft of the file tells where it stands, so a hole on a page can be seen */
  const end = (i) => `<i class="end" id="e-${i}"></i>`;
  /** what each neighbour brings stands on lines of its own, and what belongs together isn't parted */
  const cell = (parts) =>
    words(parts)
      .split(" / ")
      .map((item, _, all) => (all.length > 1 ? `<span class="item">${item}</span>` : item))
      .join("")
      .replace(/\((?:Valued [^)]*|[A-Z](?:, [A-Z])*|50K USD)\)|\d+ (?:Hrs\/Wk|weeks?)/g, (w) => `<span class="whole">${w}</span>`);
  const looks = { Capital: "capitals", Need: "needs", Name: "people" };

  const write = {
    heading: (b, i) => {
      const chapter = chapters.find((c) => c.at === i);
      const name = plain(b.parts);
      const look = [chapter && !OPENS[chapter.name] && "is-on", chapter && OPENS[chapter.name] && name.length > 34 && "is-long"].filter(Boolean).join(" ");
      return `<h${b.level} id="${chapter ? chapter.id : idOf(i)}"${look && ` class="${look}"`}>${words(b.parts)}</h${b.level}>`;
    },
    para: (b, i) => {
      // a chapter opens with its first line slanted and green, under its painting too
      const before = blocks[i - 1].kind === "painting" ? blocks[i - 2] : blocks[i - 1];
      const look = plain(b.parts) === "and" ? "between" : before.kind === "heading" && before.level === 1 ? "opens" : "";
      return `<p id="${idOf(i)}"${look && ` class="${look}"`}>${words(b.parts)}</p>`;
    },
    strong: (b, i) => {
      const long = plain(b.parts).length;
      return `<p id="${idOf(i)}" class="${long > 215 || long < 12 ? "bold" : "pull"}">${words(b.parts)}</p>`;
    },
    slanted: (b, i) => {
      const before = blocks[i - 1];
      const leads = before.kind === "heading" || (before.kind === "painting" && blocks[i - 2].kind === "heading");
      return before.kind === "table" ? `<p id="${idOf(i)}" class="source">${words(b.parts)}</p>` : `<p id="${idOf(i)}"${leads ? ` class="lead"` : ""}>${leads ? words(b.parts) : `<em>${words(b.parts)}</em>`}</p>`;
    },
    quote: (b, i) => `<blockquote id="${idOf(i)}"${plain(b.parts).length > 500 ? ` class="is-long"` : ""}><p>${words(b.parts)}</p>${b.by ? `<p class="by">${set(b.by)}</p>` : ""}</blockquote>`,
    list: (b, i) =>
      plain(b.items[0]).startsWith("(H)")
        ? `<ul id="${idOf(i)}" class="heart">${b.items.map((l) => `<li>${words(l)}</li>`).join("")}</ul>`
        : `<ul id="${idOf(i)}" class="list">${b.items.map((l) => `<li><span>• </span><span>${words(l)}</span></li>`).join("")}</ul>`,
    table: (b, i) =>
      `<table id="${idOf(i)}" class="${looks[plain(b.head[0])]}"><colgroup>${b.head.map(() => "<col>").join("")}</colgroup><thead><tr>${b.head.map((c) => `<th scope="col">${words(c)}</th>`).join("")}</tr></thead><tbody>${b.rows
        .map(([name, ...cells]) => `<tr><th scope="row">${words(name)}</th>${cells.map((c) => `<td>${cell(c)}</td>`).join("")}</tr>`)
        .join("")}</tbody></table>`,
    painting: (b, i) => {
      const said = b.parts.length ? words(b.parts) : "";
      if (b.name === "natural-homes") return `<div id="${idOf(i)}" class="example"><img class="medal" alt="${esc(PAINTINGS[b.name])}" style="width:176pt;height:176pt" data-hang="${json({ way: "medal", src: at("village"), x: 222, y: 392, r: 222, d: 176, seed: 4 })}"><p>${said}</p></div>`;
      // (a <figure> would be a picture without words in the file's tags, around the one that has them)
      return `<div id="${idOf(i)}" class="inside" data-name="${b.name}"><img alt="${esc(PAINTINGS[b.name])}"></div>${said && `<p class="hand">${said}</p>`}`;
    },
    pause: (_, i) => `<div id="${idOf(i)}" class="break"></div>`,
  };

  // his goodbye stands on the last page, over the painting of the whole world
  const goodbye = blocks.slice(-3);
  const body = blocks.length - goodbye.length;
  chapters.forEach((c, n) => {
    c.id = `c-${n + 1}`;
    c.end = chapters[n + 1]?.at ?? body;
  });
  /** the chapters that open a page, each with the ones that run on after it */
  const flows = chapters.filter((c) => OPENS[c.name]);
  flows.forEach((f, n) => {
    f.flow = `f-${n + 1}`;
    f.end = flows[n + 1]?.at ?? body;
    f.top = blocks[f.at + 1].kind === "painting" ? blocks[f.at + 1].name : null;
  });
  if (flows.length !== Object.keys(OPENS).length) throw new Error("a chapter has another name now: look at OPENS");

  const strong = (i) => blocks[i]?.kind === "strong";
  const inFlow = (f) =>
    blocks
      .slice(f.at, f.end)
      .map((b, k) => [b, f.at + k])
      .filter(([b, i]) => !(f.top && i === f.at + 1 && b.kind === "painting"))
      .map(([b, i]) => {
        const out = `${write[b.kind](b, i)}${b.kind === "heading" ? "" : end(i)}`;
        // several of his bold lines in a row are the questions it all begins with: they stay together
        const [first, last] = [strong(i) && !strong(i - 1) && strong(i + 1) && strong(i + 2), strong(i) && strong(i - 1) && strong(i - 2) && !strong(i + 1)];
        return `${first ? `<div class="questions">` : ""}${out}${last ? "</div>" : ""}`;
      })
      .join("\n    ");

  const emblem = (d, ground) => `<img class="mark" alt="" style="width:${d}pt;height:${d}pt" data-hang="${json({ way: "still", src: "/images/brand/mark-192.webp", w: d, h: d, ground })}">`;
  const [name, about] = TITLE;
  const title = `${name}: ${about}`;
  const [our, good] = name.split(" ");
  const doors = [
    { to: "/book", name: "Spend a day in one", note: "An illustrated day inside a ReGen NeighborGood, to read or to read aloud." },
    { to: "/games", name: "See the games in play", note: "I’m helping build places like this now." },
    { to: "/contact", name: "Write to me" },
  ];
  const html = `
<section class="sheet card is-blueprint" id="card">
  <div class="art"><img alt="${esc(PAINTINGS.village)}"></div>
  <p class="edition">The blueprint · Free to read</p>
  <h1><span>${our}</span> <span><em>${good}</em></span></h1>
  <p class="lede">${set(about)}</p>
  <p class="first">First published 2017</p>
  <p class="hand">Rye (Rieki) Cordon</p>
  <p class="from">${emblem(26, "#f8f2e3")} ${here("")}</p>
</section>
<nav class="sheet toc is-blueprint" aria-label="Contents">
  <h1>What’s inside</h1>
  <ol>${chapters.map((c) => `<li><a href="#${c.id}"><span class="name">${set(c.name)}</span> <span class="no" data-page="${c.id}">00</span></a></li>`).join("")}</ol>
</nav>
${flows
  .map(
    (f) => `
<section class="ch blue" id="${f.flow}">
  <div class="art"><img alt="${f.top ? esc(PAINTINGS[f.top]) : ""}"></div>
  <div class="flow">
    ${inFlow(f)}
    <i class="end" id="end-${f.flow}"></i>
  </div>
</section>`,
  )
  .join("")}
<section class="sheet night is-blueprint">
  <div class="art">${drawn("world", { w: W, h: 241, bleed: true })}</div>
  <div class="farewell">
    <p class="grow">${words(goodbye[0].parts)}</p>
    <p class="name">${words(goodbye[1].parts)}</p>
    <p class="trade">${words(goodbye[2].parts)}</p>
    <ul class="doors">${doors.map((d) => `<li><a href="https://multiplayer.earth${d.to}"><b>${esc(d.name)}</b> <small>multiplayer.earth${d.to}</small>${d.note ? ` <span>${esc(d.note)}</span>` : ""}</a></li>`).join("")}</ul>
  </div>
  <p class="small">I first published this on Steemit in July 2017, and last edited it there in June 2018. <a href="${ORIGINAL}">The original</a> has its comments, and a long quotation on Holacracy by Brian Robertson that isn’t here.</p>
</section>`;
  const foot = `${name}: A Blueprint`;
  const style = `${readFileSync(path.join(KIT, "paper.css"), "utf8")}\n${readFileSync(path.join(KIT, "guide.css"), "utf8")}\n@page :left { @bottom-center { content: "${foot}"; } }\n@page :right { @bottom-center { content: "${foot}"; } }`;
  const sheet = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${style}</style></head><body>${html}</body></html>`;

  /* ---------- laying it out ---------- */

  const QUALITY = 0.72;
  const TYPES = ['15pt "Newsreader Text"', 'italic 15pt "Newsreader Text"', '500 15pt "Newsreader Title"', 'italic 500 15pt "Newsreader Title"', '600 15pt "Newsreader Title"', '11pt "Work Sans"', '500 11pt "Work Sans"', '500 9pt "IBM Plex Mono"', '600 15pt "Caveat"'];
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    // a site of its own that stands nowhere: one page, its letters, and the pictures from this repository
    await page.route("**/*", (r) => {
      const { pathname } = new URL(r.request().url());
      if (pathname === "/") return r.fulfill({ contentType: "text/html; charset=utf-8", body: sheet });
      const file = pathname.startsWith("/fonts/") ? path.join(KIT, pathname) : pathname.startsWith("/blueprint/") ? path.join(FOLDER, path.basename(pathname)) : path.join(PUBLIC, pathname);
      return existsSync(file) ? r.fulfill({ path: file }) : r.fulfill({ status: 404 });
    });
    await page.goto("http://guide.test/", { waitUntil: "load" });
    await page.emulateMedia({ media: "print" });
    await page.addScriptTag({ content: readFileSync(path.join(KIT, "painter.js"), "utf8") });
    await page.evaluate(async (types) => {
      // asked for by name: the letters of the running foot stand on no element, so nothing else would fetch them
      const got = await Promise.all(types.map((t) => document.fonts.load(t)));
      const none = types.filter((_, i) => !got[i].length);
      if (none.length) throw new Error(`no such font: ${none.join(", ")}`);
    }, TYPES);

    /** Where things stand on paper: their page, and how far up it in points. A draft of the file tells, and it only names the places that something links to. */
    const placesOf = async (ids) => {
      await page.evaluate((ids) => {
        const ask = Object.assign(document.createElement("nav"), { className: "sheet ask", innerHTML: ids.map((id) => `<a href="#${id}">.</a>`).join(" ") });
        document.body.append(ask);
      }, ids);
      const { places } = readPdf(await page.pdf({ preferCSSPageSize: true }));
      await page.evaluate(() => document.querySelector(".ask").remove());
      return places;
    };
    /** paints a picture into the head of a chapter or the cover */
    const light = (id, spec) =>
      page.evaluate(
        async ({ id, spec, q }) => {
          const art = document.querySelector(`#${id} > .art`);
          art.style.height = `${spec.h}pt`;
          await window.painter.hang(art.querySelector("img"), spec, q);
        },
        { id, q: QUALITY, spec: { way: "lit", w: W, ...spec } },
      );

    // the head of each chapter: a painting in its light, or the light alone
    for (const [n, f] of flows.entries()) {
      const tall = f.top ? Math.round(WIDE / (await page.evaluate((src) => window.painter.shape(src), at(f.top)))) : 0;
      const down = f.top ? 16 + tall + 20 : 60;
      await page.evaluate(({ id, down }) => (document.querySelector(`#${id} .flow`).style.marginTop = `${down}pt`), { id: f.flow, down: down - HEAD });
      await light(f.flow, { h: down + 118, fade: [down - 34, down + 96], seed: 60 + n, light: LIGHT[OPENS[f.name].light], painting: f.top && { src: at(f.top), x: 14, y: 16, w: WIDE, h: tall, turn: n % 4 } });
    }
    await light("card", { h: 318, fade: [196, 314], seed: 61, light: LIGHT.golden, ground: "#f8f2e3", painting: { src: at("village"), x: 14, y: 16, w: WIDE, h: 226, turn: 1 } });

    /*
     * How a chapter is set: the room between two paragraphs and two lines, in points. Nobody sees half a point, and it
     * keeps a last page from holding a line or two, and a page from ending half empty.
     */
    const WAYS = [[7.5, 21], [6.5, 21], [7.5, 20.7], [6, 20.6], [8.5, 21], [8.5, 21.3], [9.5, 21.5], [10.5, 21.8]].map(([gap, line]) => ({ gap, line }));
    const pictures = await page.evaluate(() => [...document.querySelectorAll(".inside")].map((e) => ({ id: e.id, name: e.dataset.name, said: e.nextElementSibling?.className === "hand" })));
    for (const p of pictures) {
      p.whole = Math.round(WIDE / (await page.evaluate((src) => window.painter.shape(src), at(p.name))));
      p.flow = flows.findLast((f) => f.at < Number(p.id.slice(2)));
      p.turn = pictures.filter((q) => q.flow === p.flow).indexOf(p);
    }
    const ids = await page.evaluate(() => [...document.querySelectorAll(".blue [id]")].map((e) => e.id));
    const tall = (list) =>
      page.evaluate((list) => {
        for (const { id, h } of list) document.getElementById(id).style.height = `${h}pt`;
      }, list);
    /** sets every chapter its way, gives each painting its height, and tells how it came out */
    const lay = async (wayOf) => {
      await page.evaluate((list) => {
        for (const { id, gap, line } of list) for (const [key, v] of [["--gap", gap], ["--line", line]]) document.getElementById(id).style.setProperty(key, `${v}pt`);
      }, flows.map((f) => ({ id: f.flow, ...wayOf(f) })));
      // a painting is as tall as it is, or a little less when that keeps it on its page
      for (const turn of new Set(pictures.map((p) => p.turn))) {
        const now = pictures.filter((p) => p.turn === turn);
        await tall(now.map((p) => ({ id: p.id, h: 20 })));
        const places = await placesOf(now.map((p) => p.id));
        for (const p of now) {
          const room = Math.floor(places.get(p.id).up - FOOT - (p.said ? 24 : 4));
          p.h = room >= p.whole || room < 168 ? p.whole : room;
        }
        await tall(now);
      }
      const places = await placesOf(ids);
      return new Map(
        flows.map((f) => {
          const { page: last, up } = places.get(`end-${f.flow}`);
          // a page that ends before its foot, because what comes next didn't fit on it
          const holes = [];
          for (let i = f.at; i < f.end - 1; i++) {
            const [a, b] = [places.get(`e-${i}`), places.get(idOf(i + 1)) ?? places.get(chapters.find((c) => c.at === i + 1)?.id)];
            if (a && b && b.page > a.page) holes.push({ page: a.page, room: Math.round(a.up - FOOT) });
          }
          return [f.flow, { places, first: places.get(chapters.find((c) => c.at === f.at).id).page, last, up, lines: (H - HEAD - up) / 21, holes }];
        }),
      );
    };
    const tries = new Map(flows.map((f) => [f.flow, []]));
    for (const way of WAYS)
      for (const [flow, r] of await lay(() => way)) {
        const fewest = tries.get(flow)[0]?.long ?? r.last - r.first;
        const cost = Math.max(0, 7 - r.lines) * 30 + (r.last - r.first - fewest) * 6 + r.holes.reduce((n, h) => n + Math.max(0, h.room - 60) * 0.12, 0) + Math.abs(way.line - 21) * 3 + Math.abs(way.gap - 7.5) * 0.6;
        tries.get(flow).push({ way, cost, long: r.last - r.first });
      }
    const laid = await lay((f) => tries.get(f.flow).reduce((a, b) => (b.cost < a.cost ? b : a)).way);
    for (const p of pictures) await page.evaluate(({ id, spec, q }) => window.painter.hang(document.querySelector(`#${id} img`), spec, q), { id: p.id, q: QUALITY, spec: { src: at(p.name), w: WIDE, h: p.h, turn: p.turn + 1 } });
    for (const f of flows) {
      const { first, last, lines, holes } = laid.get(f.flow);
      const open = holes.filter((h) => h.room > 60);
      console.log(`  ${f.name.slice(0, 34).padEnd(34)} pages ${first} to ${last}, ${Math.round(lines)} lines on the last${open.length ? `; room left on ${open.map((h) => `${h.page} (${h.room} points)`).join(", ")}` : ""}`);
    }

    // what grows on this land stands at the foot of a short last page
    for (const f of flows) {
      const room = Math.round(laid.get(f.flow).up - FOOT - 16);
      if (room < 104) continue;
      const high = room > 190;
      const [house, ...low] = OPENS[f.name].grown;
      const spec = { way: "guild", grown: (high ? [house, ...low] : [...low, "clover"]).map(grownAs), w: W - 2 * SIDE, h: Math.min(room, high ? 220 : 150) };
      await page.evaluate(
        async ({ id, room, spec, q }) => {
          const img = Object.assign(new Image(), { alt: "", className: "guild" });
          img.style.height = `${room}pt`;
          document.getElementById(id).before(img);
          await window.painter.hang(img, spec, q);
        },
        { id: `end-${f.flow}`, room, spec, q: QUALITY },
      );
    }

    // the page numbers
    const { places } = laid.get("f-1");
    await page.evaluate((pages) => {
      for (const el of document.querySelectorAll("[data-page]")) el.textContent = pages[el.dataset.page];
    }, Object.fromEntries(chapters.map((c) => [c.id, places.get(c.id).page])));

    const wrong = await page.evaluate(async (q) => {
      for (const img of document.querySelectorAll("[data-hang]")) await window.painter.hang(img, JSON.parse(img.dataset.hang), q);
      window.painter.done();
      await Promise.all([...document.images].map((i) => i.decode()));
      const over = [...document.querySelectorAll(".sheet, table, td, th")].filter((e) => e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1);
      const flat = [...document.images].filter((i) => i.offsetWidth < 8 || i.offsetHeight < 8);
      return [...over.map((e) => `words run off ${e.className || e.tagName} ${e.id}: ${e.textContent.slice(0, 40)}`), ...flat.map((i) => `a picture has no room: ${i.alt || i.src}`)];
    }, QUALITY);
    if (wrong.length) throw new Error(wrong.join("\n"));

    const headings = await page.evaluate(() => [...document.querySelectorAll("h1, h2, h3")].map((h) => h.textContent.trim().replace(/\s+/g, " ")));
    // the last chapter is called like the eighth: its bookmark says which one it is
    headings[headings.lastIndexOf(name)] = chapters.at(-1).name.replace("'", "’");
    const made = linksInPlace(await page.pdf({ preferCSSPageSize: true, printBackground: true, tagged: true, outline: true }), { room: HEAD, tall: H });
    const pdf = signPdf(made, {
      title,
      author: "Rye (Rieki) Cordon",
      subject: "My original blueprint for co-creating societies designed for the 21st century and beyond, first published in 2017.",
      madeFrom: markOf(everythingIn),
      headings,
    });

    /* ---------- a file that lost a word on the way, or a heading at the foot of a page, is not kept ---------- */
    const lost = lostIn(pdf);
    if (lost) throw new Error(lost);
    const close = runTogether(pdf);
    if (close.length) throw new Error(`words stand so close that Chrome's reader takes them for one: ${close.map(([p, w]) => `"${w}" on page ${p}`).join(", ")}`);
    const astray = linksAstray(pdf);
    if (astray.length) throw new Error(`these links can't be touched where their words are: ${astray.map(([p, to]) => `${to} on page ${p}`).join(", ")}`);
    const { places: now } = readPdf(pdf);
    for (const c of chapters) if (now.get(c.id).page !== places.get(c.id).page) throw new Error(`the contents say page ${places.get(c.id).page} for ${c.name}, and it is on page ${now.get(c.id).page}`);
    save("neighbourgood-blueprint.pdf", pdf);
  } finally {
    await browser.close();
  }
}
