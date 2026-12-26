/*
 * The books and the guide as files to keep, laid out from the site itself: its
 * words, its paintings, its letters, and the light of each hour.
 *
 *   node scripts/make-pdfs.mjs [day] [illustrated] [heart]
 *
 * It needs no running site: the pictures come from client/public. It writes
 * client/public/downloads/. Run it again whenever the words in
 * client/src/data/books.ts or heartGuide.ts change, or the paintings in
 * client/src/lib/bookPages.ts: server/downloads.test.ts fails until you do, and
 * says so.
 *
 * scripts/pdf/ holds what it works with: paper.css (the pages), painter.js (the
 * pictures), file.mjs (reading and signing a PDF) and the fonts.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import { createRequire } from "module";
import path from "path";
import { bare, markOf, readPdf, runTogether, signPdf, wordsOf } from "./pdf/file.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const esbuild = require("esbuild");
const only = process.argv.slice(2);
const ROOT = path.resolve(import.meta.dirname, "..");
const KIT = path.join(import.meta.dirname, "pdf");
const PUBLIC = path.join(ROOT, "client/public");
const OUT = path.join(PUBLIC, "downloads");

/* ---------- the site's own words and helpers ---------- */

const { outputFiles } = await esbuild.build({
  stdin: {
    contents: `export { editions, readingMinutes, TERMS } from "./client/src/data/books";
      export { heartGuide, SIGNS } from "./client/src/data/heartGuide";
      export { at, everythingIn, HEADINGS, hoursOf, INSIDE, linesOf, paintingFor, plainWords, runsOf } from "./client/src/lib/bookPages";
      export { chapterOf } from "./client/src/lib/bookImage";
      export { typeset } from "./client/src/lib/blogHeadings";
      export { daypartForHour } from "./client/src/hooks/useDaypart";
      export { blogPosts } from "./client/src/data/blogPosts";
      export { BUILDINGS, PLANTS } from "./client/src/components/living/forest";`,
    resolveDir: ROOT,
    loader: "ts",
  },
  bundle: true,
  write: false,
  format: "esm",
  platform: "node",
  logLevel: "error",
});
const site = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString("base64")}`);
const edition = (slug) => site.editions.find((e) => e.slug === slug);
const paintingNamed = (src) => site.paintingFor({ id: "", title: "", image: src });

/* ---------- typesetting ---------- */

const W = 432; // the page, in points
const H = 648;
const FOOT = 60; // the foot of a page of reading
const HEAD = 48; // the room above its words
const LINE = 21.5;

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** Printers' quotes, by the site's own rule. A word with a hyphen of its own stays on one line: Chrome's reader takes a hyphen at a line's end for one the printer put there, and a search for the word would miss it. */
const set = (s) => esc(site.typeset(s)).replace(/[^\s]+-[^\s]+/g, (w) => `<span class="whole">${w}</span>`);
const words = (parts) => parts.map((w) => (typeof w === "string" ? set(w) : `<a href="${esc(w.href)}">${set(w.text)}</a>`)).join("");
/** a line that breaks between its clauses and nowhere else */
const clauses = (s) => set(s).split(/(?<=,) /).map((c) => `<span>${c}</span>`).join(" ");
/** the inside of a string in CSS */
const css = (s) => site.typeset(s).replace(/["\\]/g, "\\$&");
const here = (to) => `<a href="https://multiplayer.earth${to}">multiplayer.earth${to}</a>`;
/** what people may do with the book, its first sentence in bold */
const terms = () => site.TERMS.replace(/^(.+?\.) (.+)$/, (_, free, ask) => `<b>${set(free)}</b> ${set(ask)}`);
const json = (v) => esc(JSON.stringify(v));

/** one paragraph of the book: plain, a note that starts with a star, a small heading, or a line and its list */
function para(text, { kind = "", id } = {}) {
  if (site.HEADINGS.has(text)) return `<h2>${set(text)}</h2>`;
  const lines = site.linesOf(text);
  const items = lines.filter((l) => l.mark);
  const list = items[0]?.mark === "•" ? "ul" : "ol";
  // a howl as long as a line may break anywhere, or it would leave the line before it empty
  const look = kind || (text.startsWith("*") ? "note" : /[a-z]{24}/i.test(site.plainWords(text)) ? "howl" : "");
  // the browser evens out the last lines of the others by itself, but not under a first line in other letters
  if (look === "opens") lines[0].words = lines[0].words.map((w, i, all) => (i === all.length - 1 && typeof w === "string" ? w.replace(/ (\S+)$/, "\u00a0$1") : w));
  return (
    lines.filter((l) => !l.mark).map((l) => `<p${look && ` class="${look}"`}${id ? ` id="${id}"` : ""}>${words(l.words)}</p>`).join("") +
    (items.length ? `<${list} class="list">${items.map((l) => `<li><span>${l.mark} </span><span>${words(l.words)}</span></li>`).join("")}</${list}>` : "")
  );
}
/** the paragraphs of a chapter. A speech that runs on for several is set in as one block, with nothing added to it. more: what else is known of a paragraph */
const prose = (paragraphs, more = () => ({})) =>
  site
    .runsOf(paragraphs)
    .map((run) => (run.length > 1 ? `<blockquote>${run.map((p) => para(p)).join("")}</blockquote>` : para(run[0], more(run[0]))))
    .join("\n    ");

/* ---------- the light, and the sun's path ---------- */

/** the light of each part of the day, as the reader lays it over the painted world (.bk-wash in styles/shelf.css), with more sun at midday: this paper is white already */
const LIGHT = {
  dawn: ["#ffd3c2", "#f6d9c8", "#e9cdc6"],
  morning: ["#fff0cf", "#fff4dc", "#fff8e6"],
  midday: ["#fdf3d3", "#fef8e4", "#fffefa"],
  golden: ["#ffe2b4", "#ffd6a2", "#f6c08c"],
  dusk: ["#b08fc6", "#c58fa6", "#8d7399"],
  night: ["#2e3c80", "#40549b", "#2b3a75"],
};

/**
 * The day as the sun walks it: up over the horizon at 7:17 and down behind it at 7:26, as the book has
 * it, with a dot for every chapter that has a clock. now: only the one being read.
 */
function sunPath(chapters, now, w, h) {
  const [rise, sets] = [7 + 17 / 60, 19 + 26 / 60];
  const [from, to] = [5.25, 22.25];
  const land = h * 0.74;
  const top = now ? 5 : 8;
  const x = (t) => (((t - from) / (to - from)) * w).toFixed(1);
  const y = (t) => (land - Math.sin((Math.PI * (t - rise)) / (sets - rise)) * (land - top)).toFixed(1);
  const curve = Array.from({ length: 61 }, (_, i) => from + ((to - from) * i) / 60).map((t, i) => `${i ? "L" : "M"}${x(t)} ${y(t)}`);
  const dots = (now ? [now] : chapters.filter((c) => c.clock)).map((c) => `<circle class="is-${c.part}" cx="${x(c.hour)}" cy="${y(c.hour)}" r="${now ? 3.8 : 4.6}"/>`);
  return `<svg class="sun" aria-hidden="true" width="${w}pt" height="${h}pt" viewBox="0 0 ${w} ${h}"><path d="M0 ${land}H${w}" class="land"/><path d="${curve.join("")}"/>${dots.join("")}</svg>`;
}

/* ---------- the sheets both books share ---------- */

/** the site's painted emblem, d points across */
const emblem = (d, ground) => `<img class="mark" alt="" style="width:${d}pt;height:${d}pt" data-hang="${json({ way: "still", src: "/images/brand/mark-192.webp", w: d, h: d, ground })}">`;

/** the title as the site's own cover letters it */
const lockup = (title) => {
  const [, most, last] = title.match(/^(.*) (\S+)$/);
  return `<i>${esc(most)}</i> <b>${esc(last)}</b>`;
};

const cover = ({ cloth, book, src, focus, alt }) => `
<section class="sheet cover is-${cloth}">
  <div class="label"><p class="edition">${esc(book.subtitle)}</p><h1>${lockup(book.title)}</h1></div>
  <div class="painting"><img alt="${esc(alt)}" data-hang="${json({ src, w: 398, h: 428, focus, bleed: true })}"></div>
  <p class="by">Rieki Cordon</p>
  <span class="cloth"><i></i></span>
</section>`;

const contents = (chapters) => `
<nav class="sheet toc${chapters.length > 18 ? " is-long" : ""}" aria-label="Contents">
  <h1>The day, hour by hour</h1>
  <ol>${chapters
    .map((c) => `<li class="is-${c.part}"><a href="#${c.id}"><span class="clock">${c.clock ?? ""}</span> <span class="name">${set(c.name)}</span> <span class="no" data-page="${c.id}">00</span></a></li>`)
    .join("")}</ol>
</nav>`;

const NIGHT = site.at("v1-15-wolf-howl-night");
/** rows that lead back to the site, tall enough for a thumb */
const rows = (doors) =>
  `<ul class="doors">${doors
    .map((d) => `<li><a href="https://multiplayer.earth${d.to}"><b>${esc(d.name)}</b> <small>multiplayer.earth${d.shown ?? d.to}</small>${d.note ? ` <span>${esc(d.note)}</span>` : ""}</a></li>`)
    .join("")}</ul>`;
const goodnight = (doors) => `
<section class="sheet night">
  <div class="art"><img alt="${esc(paintingNamed(NIGHT).alt)}" data-hang="${json({ src: NIGHT, w: W, h: 262, bleed: true })}"></div>
  <div class="farewell">
    <h1>Goodnight, <em>neighbor.</em></h1>
    <p>Thank you for spending the day here. I’m helping build places like this now, and the door is open.</p>
    ${rows(doors)}
  </div>
</section>`;
const DOORS = {
  online: { to: "/book", name: "Open the book online", note: "Read it in the light of every hour, wander the village, and find the next volume, The Long Table." },
  write: { to: "/contact", name: "Write to me", note: "More days are being written. Want to write one?" },
  space: { to: "/space", name: "Space of Love", note: "Design the land you’ll love for life." },
};

/** "What about The State?" stood in his closing thoughts, in the same letters as "What about Taxes?". It runs on there again, and keeps its line in the contents. */
const RUNS_ON = new Set(["spread-19"]);

/** the chapters after the title page, with all that is known of them before they are laid out */
const chaptersOf = (book) => {
  const hours = site.hoursOf(book);
  return book.spreads.slice(1).map((s, i) => {
    const art = site.paintingFor(s);
    return { ...site.chapterOf(s.title), hour: hours[i + 1], part: site.daypartForHour(hours[i + 1]), id: s.id, paragraphs: s.paragraphs, art, inside: site.INSIDE[s.id] ?? [], on: RUNS_ON.has(s.id) };
  });
};
/** every word of the chapters, in order, the hour as it is set */
const textOf = (chapters) => chapters.flatMap((c) => [c.clock?.toUpperCase() ?? "", c.name, ...c.paragraphs.map(site.plainWords)]).join(" ");
const heading = (c) =>
  c.on
    ? `<h1 class="is-on" id="${c.id}">${set(c.name)}</h1>`
    : `${c.clock ? sunPath([], c, 80, 25) : ""}
    <h1${c.name.length > 34 ? ` class="is-long"` : ""}>${c.clock ? `<span class="hour">${c.clock}</span> ` : ""}${set(c.name)}</h1>`;

/* ---------- the complete day ---------- */

/**
 * The foot of a chapter's short last page: something tall from the village or the forest, and three plants that
 * stand by it, all from the site's own land. They belong to the chapter, and to the hills the story lives in: nothing
 * tropical but the avocado and the lemongrass he picks for the massage. The tall one comes when there is room.
 */
const GROWN = {
  "spread-2": ["cob", "polebean", "comfrey", "clover"],
  "spread-3": ["cob", "comfrey", "strawberry", "polebean"],
  "spread-4": ["seeds", "polebean", "blueberry", "strawberry"],
  "spread-5": ["greenhouse", "grape", "polebean", "comfrey"],
  "spread-6": ["solar", "passionfruit", "comfrey", "clover"],
  "spread-7": ["bath", "cattail", "lotus", "clover"],
  "spread-8": ["tower", "cattail", "comfrey", "winecap"],
  "spread-9": ["school", "shiitake", "strawberry", "winecap"],
  "spread-10": ["avocado", "lemongrass", "tulsi", "comfrey"],
  "spread-11": ["market", "grape", "clover", "comfrey"],
  "spread-12": ["workshop", "sweetpotato", "carrot", "nasturtium"],
  "spread-13": ["hall", "oyster", "shiitake", "winecap"],
  "spread-14": ["cob", "blueberry", "strawberry", "nasturtium"],
  "spread-15": ["market", "blueberry", "grape", "strawberry"],
  "spread-16": ["cob", "grape", "tulsi", "clover"],
  "spread-17": ["cob", "passionfruit", "comfrey", "clover"],
  "spread-18": ["seeds", "polebean", "carrot", "sweetpotato"],
};
/** how tall each house stands beside the plants, in points */
const HOUSES = { cob: 118, greenhouse: 138, school: 206, solar: 112, bath: 122, tower: 196, market: 124, workshop: 134, hall: 126, seeds: 136 };
const grownAs = (id) => {
  const house = site.BUILDINGS.find((b) => b.id === id);
  const { rect, ground, h } = house ?? site.PLANTS.find((p) => p.id === id);
  return { src: house ? "/images/plants/village-2.webp" : "/images/plants/food-forest-v3.webp", rect, ground, h: HOUSES[id] ?? h };
};

/** where to look in a painting inside a chapter, when its middle isn't the place: the share of the way across */
const FOCUS = { "ch3-game-board": 0.62, "ch7-fire-wolf-howl": 0.55 };
const nameOf = (src) => src.match(/([^/]+)\.webp$/)[1];

function day() {
  const book = edition("neighborgood");
  const [first] = book.spreads;
  const chapters = chaptersOf(book);
  /** the chapters that start a page of their own, each with the ones that run on after it */
  const flows = chapters.filter((c) => !c.on);
  for (const c of flows) {
    const i = chapters.indexOf(c);
    const next = chapters.findIndex((d, j) => j > i && !d.on);
    c.all = chapters.slice(i, next < 0 ? undefined : next);
  }
  const [by, lede] = first.paragraphs;
  return {
    file: "a-day-in-the-life-of-a-regen-neighborgood",
    title: `${book.title}: ${book.subtitle.toLowerCase()}`,
    subject: book.description,
    madeFrom: site.everythingIn(book),
    text: textOf(chapters),
    chapters,
    flows,
    css: `@page :left { @bottom-center { content: "${css(book.title)}"; } }
${flows.map((c) => `@page ${c.id}:right { @bottom-center { content: "${css(c.name)}"; } }`).join("\n")}`,
    html: `
${cover({ cloth: "canopy", book, src: first.image, focus: 0.64, alt: "A village at sunrise: a stone tower, homes with living roofs, a family out walking, and neighbors cooking under one big roof" })}
<section class="sheet front is-canopy">
  ${emblem(62)}
  <p class="lockup">${lockup(book.title)}</p>
  <p class="edition">${esc(book.volume)} · ${esc(book.subtitle)}</p>
  <p class="by">${set(by)}</p>
  <p class="lede">${clauses(lede)}</p>
  ${sunPath(chapters, null, 346, 118)}
  <div class="small">
    <p>${terms()} The same book is online, in the light of every hour: ${here("/book/neighborgood")}</p>
  </div>
</section>
${contents(chapters)}
${flows
  .map(
    (c) => `
<section class="ch is-${c.part}" id="${c.id}" style="page:${c.id}">
  <div class="art"><img alt="${c.art ? esc(c.art.alt) : ""}"></div>
  <div class="flow">${c.all
    .map(
      (d) => `${heading(d)}
    ${prose(d.paragraphs, (p) => {
      const k = d.inside.findIndex((a) => p.startsWith(a.before));
      return { kind: d === c && p === c.paragraphs[0] ? "opens" : "", id: k < 0 ? "" : `before-${c.id}-${k}` };
    })}`,
    )
    .join("\n    ")}
    <i class="end" id="end-${c.id}"></i>
  </div>
</section>`,
  )
  .join("")}
${goodnight([
  DOORS.online,
  { to: "/book/neighborgood-illustrated", shown: "/book", name: "Read it aloud to a child", note: `${site.readingMinutes(edition("neighborgood-illustrated"))} minutes, the same day told simply.` },
  DOORS.write,
  DOORS.space,
])}`,
  };
}

/**
 * Ways to set a chapter so its last page has more on it than a line or two: points of air over its title, a step of air
 * between its letters, and how many lines tall the paintings inside it are. Nobody sees them. The room between two words
 * never shrinks: Chrome's PDF reader takes words that stand close for one.
 */
const WAYS = [[0, 0], [-5, 0], [0, -1], [-5, -1], [0, 1], [11, 0], [21.5, 0], [11, 1], [21.5, 1]].map(([air, step]) => ({ air, step, lines: 11 }));
const WAYS_INSIDE = [11, 10, 12, 9].flatMap((lines) => [0, 11, -5].map((air) => ({ air, step: 0, lines })));

async function layDay(page, doc) {
  const { chapters, flows } = doc;
  for (const c of flows) {
    c.tall = c.art ? (c.art.detail ? 226 : Math.round(404 / (await shapeOf(page, c.art.src)))) : 0;
    c.way = WAYS[0];
  }

  /** Lays out some chapters, and asks a draft of the file where each begins and ends, and each piece in it. */
  const draft = async (shown) => {
    const pieces = await page.evaluate(
      (all) => {
        for (const e of document.querySelectorAll(".sheet, .ch")) e.hidden = !all.some((c) => c.id === e.id) && all.length < document.querySelectorAll(".ch").length;
        for (const { id, down, step } of all) {
          const flow = document.querySelector(`#${id} .flow`);
          flow.style.marginTop = `${down}pt`;
          flow.style.letterSpacing = `${step * 0.05}pt`;
          flow.style.wordSpacing = `${Math.max(0, step) * 0.3}pt`;
        }
        const pieces = [...document.querySelectorAll(".flow > :is(p, h1.is-on, h2, ol, ul, .inside, .end), .flow > blockquote > p")];
        pieces.forEach((b, i) => (b.id ||= `piece-${i}-${Math.round(performance.now())}`));
        const seen = pieces.filter((b) => !b.closest("[hidden]"));
        return seen.map((b) => ({ id: b.id, of: b.closest(".ch").id, is: b.className === "end" ? "end" : b.tagName, said: !!b.closest("blockquote"), space: (parseFloat(getComputedStyle(b).marginTop) * 3) / 4 }));
      },
      shown.map((c) => ({ id: c.id, down: (c.art ? 16 + c.tall + 21 - HEAD : 26) + c.way.air, step: c.way.step })),
    );
    const places = await placesOf(page, [...shown, ...pieces].map((b) => b.id));
    for (const c of shown) {
      c.page = places.get(c.id).page;
      c.last = places.get(`end-${c.id}`).page;
      c.up = places.get(`end-${c.id}`).up;
      for (const d of c.all) d.page = places.get(d.id).page;
    }
    return pieces.map((b) => ({ ...b, ...places.get(b.id) }));
  };

  /**
   * The browser is asked for two lines at least on either side of a page's edge, but it counts them before it evens them
   * out, and now and then a paragraph still leaves its last line alone at the head of a page. A short one moves over
   * whole, a long one is set plainly, so the count is right.
   */
  const settle = async (shown) => {
    for (let n = 0; ; n++) {
      const pieces = await draft(shown);
      // where the next piece begins tells how many lines came over
      const alone = pieces.filter((b, i) => {
        const next = pieces[i + 1];
        return b.is === "P" && next?.of === b.of && next.page !== b.page && Math.round((H - HEAD - next.up - next.space) / LINE) === 1;
      });
      if (!alone.length) return pieces;
      if (n === 8) throw new Error(`a last line stands alone at the head of page ${alone[0].page + 1}`);
      await page.evaluate(
        ({ ids, line }) => {
          for (const id of ids) {
            const p = document.getElementById(id);
            Object.assign(p.style, (p.offsetHeight * 3) / 4 / line < 4.5 ? { breakInside: "avoid" } : { textWrap: "wrap" });
          }
        },
        { ids: alone.map((b) => b.id), line: LINE },
      );
    }
  };

  /**
   * Hangs the paintings inside a chapter, one after the other. Each stands before the paragraph it belongs to, or before
   * one close by when it would leave a hole at the foot of the page there. It takes the rest of the page when only a line
   * or two could follow it.
   */
  const hangInside = async (c) => {
    await page.evaluate((id) => {
      for (const f of document.querySelectorAll(`#${id} .inside`)) f.remove();
      for (const p of document.querySelectorAll(`#${id} p`)) p.removeAttribute("style");
    }, c.id);
    c.hung = [];
    for (const [k, art] of c.inside.entries()) {
      const pieces = await settle([c]);
      const at = pieces.findIndex((b) => b.id === `before-${c.id}-${k}`);
      if (at < 0) throw new Error(`no paragraph starts with "${art.before}"`);
      const spots = [0, 1, -1, 2, -2, 3, -3]
        .map((d) => pieces[at + d])
        .filter((b) => b && !b.said && (b.is === "P" || b.is === "end"))
        .map((b) => ({ ...b, room: Math.floor((b.up - FOOT) / LINE + 0.25), top: b.up > H - HEAD - 3 }));
      const spot = spots.find((b) => b.room >= Math.min(c.way.lines, 10)) ?? spots.find((b) => b.room >= 8);
      if (!spot) throw new Error(`no room near "${art.before}" for its painting`);
      // at the very end of a chapter it can be a little taller, and nothing has to follow it
      const lines = spot.is === "end" ? Math.min(13, spot.room) : c.way.lines;
      const fills = spot.room - lines < 3;
      const over = spot.top ? 0 : 10;
      const h = (fills ? Math.min(spot.room, 13) : lines) * LINE - over - (fills ? 6 : 11.5);
      c.hung.push({ id: `inside-${c.id}-${k}`, page: spot.page - c.page, up: spot.up - over });
      await page.evaluate(
        ({ spot, id, alt, style, hang }) => {
          // (a <figure> would be a picture without words in the file's tags, around the one that has them)
          const f = Object.assign(document.createElement("div"), { className: "inside", id });
          Object.assign(f.style, style);
          const img = Object.assign(new Image(), { alt });
          img.dataset.hang = JSON.stringify(hang);
          f.append(img);
          document.getElementById(spot).before(f);
        },
        { spot: spot.id, id: `inside-${c.id}-${k}`, alt: art.alt, style: { height: `${h}pt`, marginTop: `${over}pt`, marginBottom: fills ? "0" : "11.5pt" }, hang: { src: art.src, w: 404, h, focus: FOCUS[nameOf(art.src)], turn: k } },
      );
    }
  };

  /** the paintings that aren't where they were hung: one that slips to the next page leaves a hole behind it */
  const slipped = (c, pieces) => (c.hung ?? []).filter(({ id, page, up }) => pieces.some((b) => b.id === id && (b.page - c.page !== page || Math.abs(b.up - up) > 3)));

  /** how badly a chapter ends: a last page with little on it looks like a mistake */
  const cost = (c, fewest) => {
    const lines = (H - HEAD - c.up) / LINE;
    const { air, step, lines: tall } = c.way;
    return Math.max(0, 7.5 - lines) * 30 + (c.last - c.page - fewest) * 3 + Math.abs(air) * 0.12 + Math.abs(step) * 2 + Math.abs(tall - 11) * 1.5;
  };
  const plain = flows.filter((c) => !c.inside.length);
  for (const c of flows) c.tries = [];
  const best = (c) => c.tries.reduce((a, b) => (b.cost < a.cost ? b : a));
  for (const way of WAYS) {
    const open = plain.filter((c) => !c.tries.some((t) => t.cost < 9));
    if (!open.length) break;
    for (const c of open) c.way = way;
    await draft(open);
    for (const c of open) c.tries.push({ way, pages: c.last - c.page, cost: cost(c, c.tries[0]?.pages ?? c.last - c.page) });
  }
  for (const c of plain) c.way = best(c).way;
  for (const c of flows.filter((c) => c.inside.length)) {
    const set = async (way) => {
      c.way = way;
      await hangInside(c);
      return slipped(c, await settle([c])).length;
    };
    for (const way of WAYS_INSIDE) {
      const lost = await set(way);
      c.tries.push({ way, pages: c.last - c.page, cost: lost * 1000 + cost(c, c.tries[0]?.pages ?? c.last - c.page) });
      if (c.tries.at(-1).cost < 5) break;
    }
    if (best(c).way !== c.way) await set(best(c).way);
  }
  const pieces = await settle(flows);
  for (const c of flows) for (const f of slipped(c, pieces)) throw new Error(`a painting left its place in ${c.name}: ${f.id}`);

  // what grows on this land stands on what is left of a short last page, unless a painting has it
  const grown = flows
    .filter((c) => !c.hung?.some((f) => c.page + f.page === c.last))
    .map((c) => ({ id: c.id, room: Math.round(c.up - FOOT - 14) }))
    .filter((g) => g.room > 112)
    .map(({ id, room }) => {
      const tall = room > 205;
      const [first, ...low] = GROWN[id];
      return { id, room, spec: { way: "guild", grown: (tall ? [first, ...low.slice(0, 2)] : low).map(grownAs), w: 346, h: Math.min(room, tall ? 236 : 158) } };
    });
  await page.evaluate(
    async ({ grown, q }) => {
      for (const { id, room, spec } of grown) {
        const img = Object.assign(new Image(), { alt: "", className: "guild" });
        img.style.height = `${room}pt`;
        document.getElementById(`end-${id}`).before(img);
        await window.painter.hang(img, spec, q);
      }
    },
    { grown, q: QUALITY },
  );
  await number(page, chapters);
  for (const [i, c] of flows.entries()) {
    const down = c.tall + c.way.air;
    // the hour and the sun's path are dark lines: at night the wash gives way to paper before it reaches them
    const early = c.part === "night" && c.clock ? 26 : 0;
    await light(page, c, { h: down + 132, fade: [down - 20 - early, down + 104 - early], seed: i, painting: c.art && { h: c.tall, turn: i % 4 } });
  }
  for (const c of flows) {
    const { air, step, lines } = c.way;
    const how = [air && `${air} points of air`, step && `letters ${step > 0 ? "wider" : "closer"}`, c.inside.length && `paintings of ${lines} lines`].filter(Boolean).join(", ");
    console.log(`  ${c.id.padEnd(10)} pages ${c.page} to ${c.last}, ${((H - HEAD - c.up) / LINE).toFixed(0)} lines on the last${how && `: ${how}`}`);
  }
}

/* ---------- the illustrated day ---------- */

/**
 * The paintings are wider than their place on a tall page. at: where to look, the share of the way across; or detail: a
 * closer look. alt: what is left to see there, where the painting's own words would name something that is cut away.
 * most: how tall at most, for a painting that loses its point when it is cut.
 */
const CUTS = {
  "v1-01-prelude": { at: 0.62, alt: "A writing desk beside a round window, with an open notebook, a steaming cup and a cat on the sill" },
  "v1-02-wake-up": { at: 0.78 },
  "v1-03-garden-greenhouse": { at: 0.86, alt: "A father holding up a big purple raspberry while his toddler laughs, with neighbors gardening behind them" },
  "v1-04-food-forest": { at: 0.4, alt: "A family walking under an arch of apples, grapes and beans, with squirrels and a crow looking on" },
  "v1-05-sunrise-tower": { at: 0.66 },
  "v1-06-morning-swim": { at: 0.42 },
  "v1-07-play-bear": { at: 0.472, most: 262 },
  "v1-08-massage-pergola": { at: 0.5, most: 232 },
  "v1-09-journey-center": { detail: { x: 0, y: 88, zoom: 1.66 }, alt: "A traveler hugging a llama on the path, with neighbors walking by" },
  "v1-10-community-center": { at: 0.36, most: 262 },
  "v1-11-food-circle": { at: 0.55 },
  "v1-12-play-with-son": { at: 0.5 },
  "v1-13-sunset-climb": { at: 0.66 },
  "v1-14-fire-ceremony": { at: 0.5, most: 236 },
  "v1-15-wolf-howl-night": { at: 0.55 },
  "ch4-earthship-build": { at: 0.51, alt: "Neighbors pounding earth into old tires in front of a home they're building, with a hen and a dog looking on" },
  "ch8-walking-home": { at: 0.42 },
  // all of its right side: the arch with the blue village is what makes it night
  "ch1-dawn-waking": { at: 1, most: 240 },
};

function illustrated() {
  const book = edition("neighborgood-illustrated");
  const [first] = book.spreads;
  /** one scene, one page: a painting inside a scene turns to a new one, and the words from there on stand under it */
  let page = 4;
  const chapters = chaptersOf(book).map((c) => {
    const starts = [0, ...c.inside.map((a) => c.paragraphs.findIndex((p) => p.startsWith(a.before)))];
    const pages = starts.map((from, k) => ({ id: k ? `${c.id}-${k + 1}` : c.id, part: c.part, clock: k ? null : c.clock, art: k ? c.inside[k - 1] : c.art, paragraphs: c.paragraphs.slice(from, starts[k + 1]) }));
    if (starts.includes(-1) || pages.some((p) => !p.art)) throw new Error(`no painting for ${c.id}, ${c.name}: look in client/src/lib/bookPages.ts`);
    page += pages.length;
    return { ...c, page: page - pages.length, pages };
  });
  const village = site.paintingFor(first);
  // his own title page: the title in full, who wrote it, and what it is about
  const [title, by, about] = first.paragraphs;
  // the last two lines of the book: who wrote it, and where the real one is being built
  const signature = chapters.at(-1).paragraphs.slice(-2);
  return {
    file: "a-day-in-the-life-illustrated",
    title: `${book.title}: ${book.subtitle.toLowerCase()}`,
    subject: book.description,
    madeFrom: site.everythingIn(book),
    text: textOf(chapters),
    chapters,
    css: `@page :left { @bottom-center { content: "${css(book.title)}"; } }\n@page :right { @bottom-center { content: "${css(book.title)}"; } }`,
    html: `
${cover({ cloth: "river", book, src: book.cover, focus: 0.82, alt: CUTS["v1-03-garden-greenhouse"].alt })}
<section class="sheet front is-river is-pictured" id="title">
  <div class="art"><img alt="${esc(village.alt)}"></div>
  <p class="lockup">${lockup(title)}</p>
  <p class="edition">${esc(book.volume)} · ${esc(book.subtitle)}</p>
  <p class="by">${set(by)}</p>
  <p class="lede">${set(about)}</p>
  <div class="small">
    <p>${terms()} It’s online too, a page at a time: ${here("/book/neighborgood-illustrated")}</p>
  </div>
</section>
${contents(chapters)}
${chapters
  .flatMap((c) =>
    c.pages.map(
      (p, k) => `
<section class="scene is-${p.part}" id="${p.id}">
  <div class="art"><img alt="${esc((!p.art.detail && CUTS[nameOf(p.art.src)]?.alt) || p.art.alt)}"></div>
  <div class="words">${k ? "" : heading(c)}
    ${prose(p.paragraphs, (t) => ({ kind: signature.includes(t) ? "signed" : "" }))}
  </div>
</section>`,
    ),
  )
  .join("")}
${goodnight([
  { to: "/book/neighborgood", shown: "/book", name: "Read the complete edition", note: `The same day, all ${site.readingMinutes(edition("neighborgood"))} minutes of it.` },
  DOORS.online,
  DOORS.write,
  DOORS.space,
])}`,
  };
}

async function layIllustrated(page, doc) {
  const src = edition("neighborgood-illustrated").spreads[0].image;
  const tall = Math.round(404 / (await shapeOf(page, src)));
  await light(page, { id: "title", part: "dawn", art: { src } }, { h: tall + 90, fade: [tall - 26, tall + 74], seed: 40, painting: { h: tall } });
  await number(page, doc.chapters);
  for (const [i, c] of doc.chapters.flatMap((c) => c.pages).entries()) {
    // the words take what they need, from the foot of the page up; the painting has all the rest
    const room = await page.evaluate((id) => (document.querySelector(`#${id} .words`).offsetTop * 3) / 4 - 36, c.id);
    const cut = CUTS[nameOf(c.art.src)] ?? {};
    const tall = Math.round(Math.min(room, cut.most ?? H));
    const y = 16 + Math.round((room - tall) / 2);
    const early = c.part === "night" && c.clock ? 22 : 0;
    await light(page, c, { h: y + tall + 74, fade: [y + tall - 36 - early, y + tall + 58 - early], seed: 50 + i, painting: { y, h: tall, focus: cut.at, detail: c.art.detail ?? cut.detail, turn: i % 4 } });
    console.log(`  ${c.id.padEnd(10)} painting ${tall} points tall`);
  }
}

/* ---------- the guide ---------- */

/** the three centers, and a painting from the site's writings for each: a round corner of it, as x, y and radius in its pixels */
const CENTERS = {
  brain: { src: "/images/covers/MCXttAQrXWjbrZwu-960.webp", x: 142, y: 268, r: 134 },
  heart: { src: "/images/covers/vrGAIidDzIkJxQyR-960.webp", x: 478, y: 268, r: 132 },
  belly: { src: "/images/covers/gdGzKcqoQSnYsHDQ-960.webp", x: 468, y: 398, r: 112 },
};
/** The same paint for the small signs: a part of it without small things in it, or the painted heart itself. veil: how much of the paper shows through, so the lines on it can be seen */
const PAINT = { brain: { x: 118, y: 236, r: 46, veil: 0.28 }, heart: { x: 477, y: 276, r: 64, veil: 0 }, belly: { x: 452, y: 372, r: 34, veil: 0.28 } };
const described = (src) => esc(site.blogPosts.find((p) => p.image === src).imageAlt);
const signs = Object.keys(site.SIGNS).join("|");
const SIGN = new RegExp(`(${signs})`);
const medal = (name, d, extra = "") => `<img class="medal${extra}" alt="${name}" style="width:${d}pt;height:${d}pt" data-hang="${json(name === "yin and yang" ? { way: "taiji", d } : { way: "medal", ...CENTERS[name], d })}">`;
const sign = (name) => `<img class="sign" alt="${name}" data-hang="${json({ way: "sign", name, src: CENTERS[name].src, ...PAINT[name], h: 19 })}">`;
/** his words, with the little pictures he typed drawn and painted: in a row they stand evenly, however he spaced them */
const signed = (text) =>
  text
    .split(new RegExp(`\\s*((?:(?:${signs})\\s*)+)`))
    .map((t, i, all) => {
      if (!(i % 2)) return set(t);
      const row = t.split(SIGN).filter((s) => site.SIGNS[s]).map((s) => sign(site.SIGNS[s]));
      return ` <span class="signs">${row.join("")}</span>${/^\w/.test(all[i + 1]) ? " " : ""}`;
    })
    .join("");

function heart() {
  const guide = site.heartGuide;
  const part = (id) => guide.parts.find((p) => p.id === id);
  const p = (t) => `<p>${signed(t)}</p>`;
  const plain = (t) => t.replace(SIGN, "").trim();
  // "For examples:" leads into the three centers, so it stands over the first of them
  const opening = part("opening").paragraphs;
  const [lead] = opening.slice(-1);
  const center = (id, name, { before = "", after = "" } = {}) => `
<section class="ch guide" id="${id}">
  <div class="flow">
    ${before}
    ${medal(name, 112, " is-head")}
    <h1>${set(plain(part(id).title))}</h1>
    ${part(id).paragraphs.map(p).join("\n    ")}
    ${after}
  </div>
</section>`;
  const gut = part("gut").paragraphs;
  const first = gut.findIndex((t) => site.SIGNS[t]);
  return {
    file: "lead-with-heart",
    title: guide.title,
    subject: "Three centers for making sense of the world: heart, mind and gut, and how I use each one to decide.",
    madeFrom: guide,
    text: [...guide.lines, ...guide.parts.flatMap((p) => [p.title ?? "", ...p.paragraphs])].join(" ").replace(new RegExp(SIGN, "g"), ""),
    css: `@page { @bottom-center { content: "${css(guide.title)}"; } }`,
    html: `
<section class="sheet card" id="card">
  <div class="art"><img alt="${described(CENTERS.heart.src)}"></div>
  <p class="edition">A short guide · Free to read</p>
  <h1>${guide.title.split(", ").map((l) => l.replace(/^(.*) (\S+)$/, "<span>$1 <em>$2</em></span>")).join(", ").replace(/<\/span>, /g, ",</span> ")}</h1>
  <p class="lede">Three centers for making sense of the world: heart, mind and gut, and how I use each one to decide. For the days when you feel lost.</p>
  <p class="hand">Rye (Rieki) Cordon</p>
  <p class="from">${emblem(26, "#f8f2e3")} ${here("")}</p>
</section>
<section class="sheet totem">
  ${guide.lines.map((l) => { const [sign] = l.match(SIGN); const [, big, rest] = plain(l).match(/^(\S+) (.*)$/); return `<div>${medal(site.SIGNS[sign], 158)}<p><b>${set(big)}</b> ${set(rest)}</p></div>`; }).join("\n  ")}
</section>
<section class="ch guide" id="opening"><div class="flow">${opening.slice(0, -1).map((t, i) => (i ? p(t) : p(t).replace("<p>", `<p class="opens">`))).join("\n    ")}</div></section>
${center("mind", "brain", { before: `<p class="lead">${set(lead)}</p>`, after: `<i class="end" id="end-mind"></i>` })}
${center("heart", "heart")}
<section class="ch guide" id="gut">
  <div class="flow">
    ${medal("belly", 112, " is-head")}
    <h1>${set(plain(part("gut").title))}</h1>
    ${gut.slice(0, first).map(p).join("\n    ")}
    <div class="in-words">${Array.from({ length: (gut.length - first) / 2 }, (_, i) => `<div>${medal(site.SIGNS[gut[first + i * 2]], 100)}<p>${set(gut[first + i * 2 + 1])}</p></div>`).join("")}</div>
  </div>
</section>
<section class="ch guide" id="whole">
  <div class="flow">
    <h1>${medal("yin and yang", 64)}</h1>
    ${part("whole").paragraphs.map(p).join("\n    ")}
    ${rows([
      { to: "/blog/lead-with-heart", shown: "/blog", name: "Read my first essay on it" },
      { to: "/resources", name: "More from the toolkit" },
      { to: "/contact", name: "Write to me" },
    ])}
  </div>
</section>`,
  };
}

async function layHeart(page) {
  // the painting the mind's corner comes from takes what its last page has left
  const { up } = (await placesOf(page, ["end-mind"])).get("end-mind");
  const h = Math.min(Math.round(up - FOOT - 22), 214);
  if (h > 110)
    await page.evaluate(
      ({ alt, h, hang }) => {
        const img = Object.assign(new Image(), { className: "plate", alt });
        img.style.height = `${h}pt`;
        img.dataset.hang = JSON.stringify(hang);
        document.getElementById("end-mind").before(img);
      },
      { alt: site.blogPosts.find((p) => p.image === CENTERS.brain.src).imageAlt, h, hang: { src: CENTERS.brain.src, w: 404, h, turn: 2 } },
    );
  await light(page, { id: "card", part: "golden", art: { src: CENTERS.heart.src } }, { h: 320, fade: [200, 316], seed: 9, painting: { h: 226, turn: 1 }, ground: "#f8f2e3" });
}

/* ---------- making a file ---------- */

const QUALITY = 0.78;
const PDF = { preferCSSPageSize: true, printBackground: true, tagged: true, outline: true };
const STYLE = readFileSync(path.join(KIT, "paper.css"), "utf8");
const PAINTER = readFileSync(path.join(KIT, "painter.js"), "utf8");
const TYPES = ['15pt "Newsreader Text"', 'italic 15pt "Newsreader Text"', '500 15pt "Newsreader Title"', 'italic 500 15pt "Newsreader Title"', '600 15pt "Newsreader Title"', '11pt "Work Sans"', '500 11pt "Work Sans"', '500 9pt "IBM Plex Mono"', '600 15pt "Caveat"'];

/** width over height of a painting, without its white paper */
const shapeOf = (page, src) => page.evaluate((src) => window.painter.shape(src), src);

/** a chapter's painting at the top of its first page, in the light of its hour */
const light = (page, c, { painting, ...spec }) =>
  page.evaluate(
    async ({ id, spec, q }) => {
      const art = document.querySelector(`#${id} > .art`);
      art.style.height = `${spec.h}pt`;
      await window.painter.hang(art.querySelector("img"), spec, q);
    },
    { id: c.id, q: QUALITY, spec: { way: "lit", w: W, light: LIGHT[c.part], stars: c.part === "night", ...spec, painting: painting && { x: 14, y: 16, w: 404, src: c.art.src, detail: c.art.detail, cut: c.part === "dusk" || c.part === "night", ...painting } } },
  );

/** Where things stand on paper: their page, and how far up it in points. A draft of the file tells, and it only names the places that something links to. */
async function placesOf(page, ids) {
  await page.evaluate((ids) => {
    const ask = Object.assign(document.createElement("nav"), { className: "sheet ask", innerHTML: ids.map((id) => `<a href="#${id}">.</a>`).join(" ") });
    document.body.append(ask);
  }, ids);
  const { places } = readPdf(await page.pdf({ preferCSSPageSize: true }));
  await page.evaluate(() => document.querySelector(".ask").remove());
  return places;
}

/** the page numbers in the contents */
const number = (page, chapters) =>
  page.evaluate((pages) => {
    for (const el of document.querySelectorAll("[data-page]")) el.textContent = pages[el.dataset.page];
  }, Object.fromEntries(chapters.map((c) => [c.id, c.page])));

const MAKE = { day: [day, layDay], illustrated: [illustrated, layIllustrated], heart: [heart, layHeart] };
const wanted = only.length ? only : Object.keys(MAKE);
for (const name of wanted) if (!MAKE[name]) throw new Error(`${name}? I can make ${Object.keys(MAKE).join(", ")}`);

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  let sheet = "";
  // a site of its own that stands nowhere: one page, its letters, and the pictures from client/public
  await page.route("**/*", (r) => {
    const { pathname } = new URL(r.request().url());
    if (pathname === "/") return r.fulfill({ contentType: "text/html; charset=utf-8", body: sheet });
    const file = pathname.startsWith("/fonts/") ? path.join(KIT, pathname) : path.join(PUBLIC, pathname);
    return existsSync(file) ? r.fulfill({ path: file }) : r.fulfill({ status: 404 });
  });
  for (const name of wanted) {
    const [write, lay] = MAKE[name];
    const doc = write();
    sheet = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(doc.title)}</title><style>${STYLE}\n${doc.css}</style></head><body>${doc.html}</body></html>`;
    await page.goto("http://book.test/", { waitUntil: "load" });
    await page.emulateMedia({ media: "print" });
    await page.addScriptTag({ content: PAINTER });
    await page.evaluate(async (types) => {
      // asked for by name: the letters of the running foot stand on no element, so nothing else would fetch them
      const got = await Promise.all(types.map((t) => document.fonts.load(t)));
      const none = types.filter((_, i) => !got[i].length);
      if (none.length) throw new Error(`no such font: ${none.join(", ")}`);
    }, TYPES);
    await lay(page, doc);
    const wrong = await page.evaluate(async (q) => {
      for (const img of document.querySelectorAll("[data-hang]")) await window.painter.hang(img, JSON.parse(img.dataset.hang), q);
      window.painter.done();
      await Promise.all([...document.images].map((i) => i.decode()));
      const over = [...document.querySelectorAll(".sheet, .scene, .words")].filter((e) => e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1);
      const flat = [...document.images].filter((i) => i.offsetWidth < 8 || i.offsetHeight < 8);
      return [...over.map((e) => `words run off ${e.className} ${e.id}`), ...flat.map((i) => `a picture has no room: ${i.alt || i.src}`)];
    }, QUALITY);
    if (wrong.length) throw new Error(`${name}: ${wrong.join(", ")}`);
    const headings = await page.evaluate(() => [...document.querySelectorAll("h1, h2")].map((h) => (h.textContent.trim() || h.querySelector("img").alt).replace(/\s+/g, " ").replace(/^./, (c) => c.toUpperCase())));
    const pdf = signPdf(await page.pdf(PDF), { title: doc.title, author: "Rye (Rieki) Cordon", subject: doc.subject, madeFrom: markOf(doc.madeFrom), headings });
    // a file that lost a word on the way is no copy of the book
    if (bare(wordsOf(pdf).join(" ")).split(bare(doc.text)).length !== 2) throw new Error(`${name}: the file does not hold every word once, in order`);
    const close = runTogether(pdf);
    if (close.length) throw new Error(`${name}: words stand so close that Chrome's reader takes them for one: ${close.map(([p, w]) => `"${w}" on page ${p}`).join(", ")}`);
    const { pages, places } = readPdf(pdf);
    for (const c of doc.chapters ?? []) if (places.get(c.id).page !== c.page) throw new Error(`the contents say page ${c.page} for ${c.name}, and it is on page ${places.get(c.id).page}`);
    writeFileSync(path.join(OUT, `${doc.file}.pdf`), pdf);
    console.log(`${doc.file}.pdf: ${pages} pages, ${(pdf.length / 1e6).toFixed(1)} MB`);
  }
} finally {
  await browser.close();
}
