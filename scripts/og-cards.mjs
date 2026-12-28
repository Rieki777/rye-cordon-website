/*
 * The picture a link to a page shows in a chat or a feed: one card per page,
 * 1200x630, on the site's own paper over its own painting, in its own fonts.
 *
 *   node scripts/og-cards.mjs http://localhost:3000 [page ...]
 *
 * Point it at a running copy of the site (it reads the fonts and pictures from
 * there). It writes client/public/images/og/page-<name>.jpg. When a page's
 * headline changes, change it here and run it for that page, then raise the
 * ?v= in shared/pageMeta.ts: chat apps keep a picture for as long as its
 * address stays the same.
 */

import { createRequire } from "module";
import { mkdirSync } from "fs";
import path from "path";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const [baseArg, ...only] = process.argv.slice(2);
const BASE = (baseArg || "http://localhost:3000").replace(/\/$/, "");
const OUT = path.resolve(import.meta.dirname, "../client/public/images/og");
mkdirSync(OUT, { recursive: true });

/** the stage photo, cut to the one who is speaking, from the waist up: the fire extinguisher ends where his sleeve begins (672 px across) */
const STAGE = { src: "/images/rye-speaking.webp", box: "right:78px;top:76px;width:380px;height:478px", at: "width:1522px;height:auto;max-width:none;transform:translate(-710px,-206px)" };

/** world: which painting (the one behind the page, components/living/world.ts), and how far down it (0 its sky, 1 its roots). art: pictures laid beside the card, photo: one of him cut to size, face: his portrait in its arch. name: a line over the eyebrow. */
const CARDS = {
  home: { world: "golden", down: 0, eyebrow: "The field journal of Rye Cordon", title: "Earth is a <em>multiplayer game.</em>", line: "I help people design villages, and the games those villages use to share their money, decisions and work.", face: true },
  games: { world: "golden", down: 0.02, eyebrow: "The games in play", title: "Games that grow <em>real villages.</em>", line: "Amora, the ReGen Ship, ReGen Civics and Village OS. And one you can play right now.", art: ["/images/games/amora-sunset-1.webp", "/images/games/regencivics-board.webp"] },
  space: { world: "golden", down: 0.045, eyebrow: "Space of Love", title: "Design the land <em>you'll love for life.</em>", line: "A wedding and land designer, drawn from the books of Anastasia.", art: ["/images/space/sample-land.webp"] },
  library: { world: "golden", down: 0.3, eyebrow: "Space of Love", title: "The <em>shared library.</em>", line: "Plants for every climate, guilds that grow together, and the designs people chose to share.", art: ["/images/space/sample-land.webp"] },
  wedding: { world: "golden", down: 0.045, eyebrow: "Part of Space of Love", title: "The <em>wedding rite.</em>", line: "Design your land together, tree by tree. Everyone you love comes at dawn and plants it with you.", art: ["/images/quest/seeker.webp"] },
  speaking: { world: "redwoods", down: 0.02, name: "Rye Cordon", eyebrow: "Keynotes, workshops, podcasts", title: "Bring me to <em>your stage.</em>", line: "Infinite games, village economies, and governance without hierarchy.", photo: STAGE },
  story: { world: "village", down: 0.02, eyebrow: "The full story · 2014 to now", title: "How the Game <em>found me.</em>", line: "From the Marine Corps to SEEDS, Hypha, fatherhood and Amora.", face: true },
  media: { world: "golden", down: 0.05, eyebrow: "Watch and read", title: "Talks, courses, <em>latest videos.</em>", line: "My latest videos, alongside everything I've written.", photo: STAGE },
  writings: { world: "redwoods", down: 0.05, eyebrow: "Writings · 2017 to now", title: "A decade of <em>thinking in public.</em>", line: "Essays on village economies, governance that works, regenerative money and health.", art: ["/images/book/ch6-assembly-decision-w1280.webp"] },
  book: { world: "valley", down: 0.02, eyebrow: "The free book", title: "A day in a village <em>that works.</em>", line: "An illustrated day in a ReGen NeighborGood, from sunrise to fire.", art: ["/images/book/v1-cover-neighborgood-w1280.webp"] },
  toolkit: { world: "library", down: 0.01, eyebrow: "Toolkit · take what helps", title: "Game manuals <em>and blueprints.</em>", line: "Guides and handbooks from a decade of building regenerative economies.", art: ["/images/book/ch3-game-board-w1280.webp"] },
  work: { world: "golden", down: 0.03, eyebrow: "Work with Rye Cordon", title: "Six ways to work <em>and play with me.</em>", line: "A talk, your village's game, a year of coaching, your wedding, a role in my crew, or your wild idea.", art: ["/images/quest/village.webp", "/images/quest/stage.webp"] },
  couples: { world: "valley", down: 0.02, eyebrow: "For couples, with Maggie Rose Alchemy", title: "Marry each other, <em>and the land.</em>", line: "We design your home land with you, and everyone you love plants it at your wedding.", art: ["/images/quest/couple.webp"] },
  roles: { world: "coastal", down: 0.04, eyebrow: "Open roles", title: "Find the role <em>that's yours.</em>", line: "A village in Costa Rica, a pirate ship in Cascadia, and the games that hold them together.", art: ["/images/quest/crew.webp"] },
  contact: { world: "cascadia", down: 0.05, eyebrow: "Start a conversation", title: "Write to me, <em>or talk.</em>", line: "Type, or leave me a voice note. I listen to every one myself.", art: ["/images/quest/wildcard.webp"] },
  sources: { world: "library", down: 0.01, eyebrow: "Sources", title: "The numbers, <em>and where they live.</em>", line: "SEEDS, Hypha, Amora, ReGen Civics and the NeighborGood Blueprint.", art: ["/images/book/v1-10-community-center-w1280.webp"] },
  anastasia: { world: "redwoods", down: 0.02, eyebrow: "The story behind the games", title: "The story that changed <em>what I thought was possible.</em>", line: "Anastasia, from Vladimir Megré's Ringing Cedars of Russia.", art: ["/images/book/v1-04-food-forest-w1280.webp"] },
  gift: { world: "golden", down: 0.05, eyebrow: "For you", title: "Someone made you <em>a gift.</em>", line: "Play a little game, earn your spins, and see what the wheel has for you.", art: ["/images/book/v1-11-food-circle-w1280.webp"] },
};

const html = (c) => `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face{font-family:N;src:url(/fonts/newsreader-3.woff2);font-weight:400 600}
@font-face{font-family:N;src:url(/fonts/newsreader-italic-3.woff2);font-weight:400 600;font-style:italic}
@font-face{font-family:W;src:url(/fonts/work-sans-3.woff2);font-weight:400 600}
@font-face{font-family:M;src:url(/fonts/plex-mono-2.woff2);font-weight:400 600}
*{box-sizing:border-box;margin:0}
body{position:relative;width:1200px;height:630px;overflow:hidden;background:#e6d2c0;color:#24261d;font-family:W}
.sky{position:absolute;left:0;top:0;width:1200px}
.card{position:absolute;left:58px;top:50%;width:${c.art?.length || c.face || c.photo ? 640 : 820}px;padding:52px 48px 40px;border:2.5px solid #24261d;border-radius:16px;background:#f8f2e3;box-shadow:12px 15px 0 rgba(201,184,143,.96);transform:translateY(-50%) rotate(-.6deg)}
.tape{position:absolute;left:46px;top:-21px;width:178px;height:38px;background:rgba(232,214,152,.93);transform:rotate(-2.4deg)}
.name{margin:0 0 12px;font:500 40px/1 N;letter-spacing:-.015em}
.eye{font:500 20px/1.2 M;letter-spacing:.1em;text-transform:uppercase;color:#44702f}
h1{margin:16px 0 0;font:500 ${c.title.length > 52 ? 62 : 74}px/1 N;letter-spacing:-.022em;text-wrap:balance}
h1 em{color:#3d6429}
.line{margin-top:20px;font:400 26px/1.42 W;color:#3d3f33;text-wrap:pretty}
.brand{display:flex;align-items:center;gap:14px;margin-top:30px;padding-top:24px;border-top:2px dashed rgba(36,38,29,.28)}
.brand img{width:58px;height:58px;border-radius:50%}
.brand b{font:600 33px/1 N;letter-spacing:-.02em}.brand b i{font-weight:500;color:#3d6429}
.pic{position:absolute;padding:14px 14px 40px;background:#fffdf6;border:2.5px solid #24261d;box-shadow:10px 12px 0 rgba(201,184,143,.96)}
.pic span{display:block;height:100%;overflow:hidden}
.pic img{display:block;width:100%;height:100%;object-fit:cover}
.pic::after{content:"";position:absolute;left:50%;top:-18px;width:130px;height:32px;margin-left:-65px;background:rgba(232,214,152,.93);transform:rotate(1.6deg)}
.arch{position:absolute;right:84px;bottom:64px;width:348px;height:486px;overflow:hidden;border:3px solid #24261d;border-radius:180px 180px 8px 8px;background:#e9dcbf;box-shadow:12px 14px 0 rgba(201,184,143,.96)}
.arch img{width:100%;height:100%;object-fit:cover;object-position:50% 46%}
</style></head><body>
<img class="sky" src="/images/paintings/${c.world}-full.webp" onload="this.style.top=-${c.down}*(this.height-630)+'px'">
${(c.art ?? []).map((src, i, all) => {
  const two = all.length > 1;
  const box = two ? (i ? "right:44px;top:296px;width:430px;height:284px" : "right:92px;top:58px;width:400px;height:268px") : "right:46px;top:130px;width:446px;height:372px";
  return `<div class="pic" style="${box};transform:rotate(${two ? (i ? 2.6 : -2.2) : 2.4}deg)"><span><img src="${src}"></span></div>`;
}).join("")}
${c.photo ? `<div class="pic" style="${c.photo.box};transform:rotate(2.4deg)"><span><img src="${c.photo.src}" style="${c.photo.at}"></span></div>` : ""}
${c.face ? `<div class="arch"><img src="/images/rye-portrait.webp"></div>` : ""}
<div class="card"><span class="tape"></span>${c.name ? `<p class="name">${c.name}</p>` : ""}<p class="eye">${c.eyebrow}</p><h1>${c.title}</h1><p class="line">${c.line}</p>
<div class="brand"><img src="/images/brand/mark-192.webp"><b>multiplayer<i>.earth</i></b></div></div>
</body></html>`;

// the four shorter paintings are full of leaves: at 84 their cards weighed half as much again as the others
const SCROLLS = ["golden", "coastal", "cascadia"];

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, bypassCSP: true });
  await page.route("**/__card", (r) => r.fulfill({ contentType: "text/html", body: page.card }));
  for (const [name, card] of Object.entries(CARDS)) {
    if (only.length && !only.includes(name)) continue;
    page.card = html(card);
    await page.goto(`${BASE}/__card`, { waitUntil: "load" });
    await page.evaluate(() => document.fonts.ready);
    const missing = await page.evaluate(() => [...document.images].filter((i) => !i.naturalWidth).map((i) => i.src));
    if (missing.length) throw new Error(`${name}: no such picture ${missing.join(", ")}`);
    // a font file that is gone would quietly draw the card in Times
    const lost = await page.evaluate(() => [...document.fonts].filter((f) => f.status === "error").map((f) => f.family));
    if (lost.length) throw new Error(`${name}: a font did not load (${lost.join(", ")}): see the file names in this script`);
    await page.screenshot({ path: path.join(OUT, `page-${name}.jpg`), type: "jpeg", quality: SCROLLS.includes(card.world) ? 84 : 76 });
    console.log(`page-${name}.jpg`);
  }
} finally {
  await browser.close();
}
