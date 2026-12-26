/*
 * Two older files with some of it taken out: Operation Life Hack without the packages it no
 * longer sells, and the Hypha Handbook without the notes to its editors and its empty lists.
 * Nothing is laid out again. A file is taken apart into its objects, a few of them are changed,
 * what nothing leads to any more is left behind, and the rest is written as it was. So no trace
 * of what was taken out stays in the file, and what stays is where it always stood.
 *
 * Used by scripts/make-guides.mjs. It knows how the two programs that wrote these files write
 * (ReportLab, and Google Docs with Skia), and is no use on other people's PDFs.
 */

import { deflateSync, inflateSync } from "zlib";

/* ---------- a file, taken apart and put together ---------- */

/** a page is drawn in plain text, once it is unpacked */
const DRAWN = "latin1";

/** ReportLab writes its pictures and pages out in letters, which makes them a quarter heavier */
function fromLetters(buf) {
  const out = [];
  let group = [];
  const give = (n) => {
    const v = group.reduce((sum, d) => sum * 85 + d, 0);
    for (let i = 0; i < n; i++) out.push(Math.floor(v / 256 ** (3 - i)) & 255);
    group = [];
  };
  for (const c of buf) {
    if (c === 126) break; // "~>" ends it
    if (c === 122 && !group.length) out.push(0, 0, 0, 0);
    else if (c >= 33 && c <= 117 && group.push(c - 33) === 5) give(4);
  }
  if (group.length) {
    const n = group.length - 1;
    while (group.length < 5) group.push(84);
    give(n);
  }
  return Buffer.from(out);
}

export function takeApart(pdf) {
  const s = pdf.toString(DRAWN);
  const at = Number(s.slice(s.lastIndexOf("startxref")).match(/startxref\s+(\d+)/)[1]);
  const count = Number(s.slice(at).match(/^xref\s+0 (\d+)/)[1]);
  const table = s.indexOf("\n", s.indexOf("0 ", at)) + 1;
  const objects = new Map();
  for (let n = 1; n < count; n++) {
    const [from, , kind] = s.slice(table + n * 20, table + n * 20 + 18).split(" ");
    if (kind !== "n") continue;
    const start = s.indexOf("obj", Number(from)) + 3;
    const end = s.indexOf("endobj", start);
    const stream = s.slice(start, end).match(/>>\s*stream\r?\n/);
    if (!stream) {
      objects.set(n, { head: s.slice(start, end).trim() });
      continue;
    }
    const head = s.slice(start, start + stream.index + 2).trim();
    const bytes = start + stream.index + stream[0].length;
    objects.set(n, { head, stream: pdf.subarray(bytes, bytes + Number(head.match(/\/Length (\d+)/)[1])) });
  }
  // a stream in letters is written as it is, and says so
  for (const o of objects.values()) {
    if (!/\/ASCII85Decode/.test(o.head)) continue;
    o.stream = fromLetters(o.stream);
    o.head = o.head.replace(/\/Filter \[ \/ASCII85Decode (\/\w+) \]/, "/Filter $1").replace(/\/Length \d+/, `/Length ${o.stream.length}`);
  }
  const trailer = s.slice(s.lastIndexOf("trailer"));
  const ref = (key, from) => Number(from.match(new RegExp(`/${key} (\\d+) 0 R`))?.[1]);
  const root = ref("Root", trailer);
  const head = (n) => objects.get(n).head;
  const leaves = (n) => {
    const kids = head(n).match(/\/Kids \[([^\]]*)\]/)?.[1];
    return kids ? Array.from(kids.matchAll(/(\d+) 0 R/g), (m) => leaves(Number(m[1]))).flat() : [n];
  };
  let last = count - 1;
  const doc = {
    objects,
    root,
    ref,
    head,
    /** the pages, as the numbers of their objects */
    pages: leaves(ref("Pages", head(root))),
    set: (n, words) => (objects.get(n).head = words),
    add: (words) => (objects.set(++last, { head: words }), last),
    /** what is drawn on a page, and drawing it anew */
    drawing: (page) => inflateSync(objects.get(ref("Contents", head(page))).stream).toString(DRAWN),
    draw(page, words) {
      const o = objects.get(ref("Contents", head(page)));
      o.stream = deflateSync(Buffer.from(words, DRAWN), { level: 9 });
      o.head = `<</Filter /FlateDecode\n/Length ${o.stream.length}>>`;
    },
    /** takes a page out of the file */
    dropPage(page) {
      doc.pages = doc.pages.filter((n) => n !== page);
      for (let up = ref("Parent", head(page)), gone = page; up; gone = 0, up = ref("Parent", head(up)))
        doc.set(up, head(up).replace(new RegExp(` ?\\b${gone} 0 R(?=[^\\]]*\\])`), "").replace(/\/Count (\d+)/, (_, n) => `/Count ${n - 1}`));
    },
  };
  return doc;
}

const text = (s) => (/^[\x20-\x7e]*$/.test(s) ? `(${s.replace(/[\\()]/g, "\\$&")})` : `<FEFF${Buffer.from(s, "utf16le").swap16().toString("hex").toUpperCase()}>`);

/** The file again: only what the first object leads to, numbered in the order it is met, under a name and an author. */
export function putTogether({ objects, root, set, add }, { title, author, subject }) {
  const pairs = { Lang: "(en)", ViewerPreferences: "<</Type /ViewerPreferences\n/DisplayDocTitle true>>" };
  let first = objects.get(root).head.replace(/\/Lang \([^)]*\)|\/ViewerPreferences <<[^>]*>>/g, "");
  for (const [key, value] of Object.entries(pairs)) first = first.replace(/>>\s*$/, `\n/${key} ${value}>>`);
  set(root, first.replace(/\n\s*\n/g, "\n"));
  const info = add(`<</Title ${text(title)}\n/Author ${text(author)}\n/Subject ${text(subject)}\n/Creator (multiplayer.earth)>>`);
  const order = [];
  const seen = new Set();
  const visit = (n) => {
    // (a queue: the bookmarks of a long file are a chain too deep to walk down)
    const queue = [n];
    while (queue.length) {
      const m = queue.shift();
      if (seen.has(m) || !objects.has(m)) continue;
      seen.add(m);
      order.push(m);
      queue.push(...Array.from(objects.get(m).head.matchAll(/(\d+) 0 R/g), (r) => Number(r[1])));
    }
  };
  visit(root);
  visit(info);
  const number = new Map(order.map((n, i) => [n, i + 1]));
  // (the zeros tell git, which would straighten the line ends of a text, that this is none)
  const parts = [Buffer.from("%PDF-1.4\n%\xd3\xeb\xe9\xe1\0\0\n", DRAWN)];
  let at = parts[0].length;
  const starts = [];
  for (const n of order) {
    const { head, stream } = objects.get(n);
    const words = head.replace(/\b(\d+) 0 R\b/g, (_, m) => (number.has(Number(m)) ? `${number.get(Number(m))} 0 R` : "null"));
    const object = Buffer.concat([
      Buffer.from(`${number.get(n)} 0 obj\n${words}${stream ? "\nstream\n" : ""}`, DRAWN),
      stream ?? Buffer.alloc(0),
      Buffer.from(`${stream ? "\nendstream" : ""}\nendobj\n`, DRAWN),
    ]);
    starts.push(at);
    at += object.length;
    parts.push(object);
  }
  const index = starts.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("");
  parts.push(Buffer.from(`xref\n0 ${order.length + 1}\n0000000000 65535 f \n${index}trailer\n<</Size ${order.length + 1}\n/Root ${number.get(root)} 0 R\n/Info ${number.get(info)} 0 R>>\nstartxref\n${at}\n%%EOF\n`, DRAWN));
  return Buffer.concat(parts);
}

/** one thing for another, which must be there exactly once */
function swap(words, from, to) {
  if (words.split(from).length !== 2) throw new Error(`"${from.slice(0, 60)}" stands there ${words.split(from).length - 1} times`);
  return words.replace(from, () => to);
}

/* ---------- Operation Life Hack ---------- */

/**
 * The guide's first page as it was painted: a navy sheet lies over the picture, and the words on it were set for that
 * sheet. Without it they stand on the sky above her and on a strip of paper under her feet, where they can be read.
 */
function uncovered(drawing) {
  const [painting] = drawing.match(/\/FormXob\.\w+ Do/);
  const said = Array.from(drawing.matchAll(/\(((?:[^\\()]|\\.)*)\) Tj/g), (m) => m[1]);
  if (said.length !== 6) throw new Error("the guide's first page isn't what it was");
  const [first, second, about, ...who] = said;
  const [pine, bark, ink] = [".122 .227 .165", ".29 .176 .09", ".141 .149 .114"];
  // (each line stands in the middle: x is measured from its letters)
  const lines = [
    ["F2", 46, pine, 81.06, 728, `${first} ${second}`],
    ["F1", 18, bark, 131.94, 698, about],
    ["F2", 14, pine, 266.33, 55, who[0]],
    ["F3", 11.5, ink, 188.09, 37, who[1]],
    ["F1", 11, ink, 273.53, 20, who[2]],
  ];
  return `q\n612 0 0 1096.119 0 -52 cm\n${painting}\nQ\n.9725 .949 .8902 rg\n0 0 612 82 re f\n${lines.map(([font, size, color, x, y, words]) => `${color} rg\nBT /${font} ${size} Tf 1 0 0 1 ${x} ${y} Tm (${words}) Tj ET\n`).join("")}`;
}

/**
 * The year of coaching, without the packages it was once sold in (pages 9 and 10), and without the word that the
 * sessions are weekly and in person. `cover: true` also takes the navy sheet off the painting on its first page.
 */
export function trimLifeHack(old, { cover = false } = {}) {
  const pdf = takeApart(old);
  const sells = pdf.pages.filter((p) => /\((?:Investment Packages|Package \d: )/.test(pdf.drawing(p)));
  if (pdf.pages.length !== 12 || sells.length !== 2) throw new Error("this isn't the guide as it was");
  for (const p of sells) pdf.dropPage(p);
  const sessions = pdf.pages.find((p) => pdf.drawing(p).includes("coaching sessions"));
  pdf.draw(sessions, swap(pdf.drawing(sessions), "Weekly in-person 1-on-1 coaching sessions", "1-on-1 coaching sessions"));
  if (cover) pdf.draw(pdf.pages[0], uncovered(pdf.drawing(pdf.pages[0])));
  return putTogether(pdf, {
    title: "Operation Life Hack: A Holistic Approach to Total Transformation",
    author: "Rye (Rieki) Cordon",
    subject: "The year I take my coaching clients through: whole foods, fasting, breath and daily habits.",
  });
}

/* ---------- the Hypha Handbook ---------- */

/** the ink of this site, dark enough on both colors of the Handbook's tables */
const INK = ".1412 .149 .1137";
/** where a chapter's first words stand on a page, and how much room its heading takes there */
const TOP = 72;
const HEADING = 27.08;
const FOOT = 720;

/** what a font's signs stand for, and how wide each is (in thousandths of its size) */
function fontOf({ objects, head, ref }, n) {
  const letters = new Map();
  const table = inflateSync(objects.get(ref("ToUnicode", head(n))).stream).toString(DRAWN);
  const utf16 = (hex) => Buffer.from(hex, "hex").swap16().toString("utf16le");
  for (const [, part] of table.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) for (const [, sign, is] of part.matchAll(/<(\w+)> <(\w+)>/g)) letters.set(sign.toUpperCase(), utf16(is));
  for (const [, part] of table.matchAll(/beginbfrange([\s\S]*?)endbfrange/g))
    for (const [, from, to, is] of part.matchAll(/<(\w+)> <(\w+)> <(\w+)>/g))
      for (let i = parseInt(from, 16); i <= parseInt(to, 16); i++) letters.set(i.toString(16).padStart(4, "0").toUpperCase(), String.fromCharCode(parseInt(is, 16) + i - parseInt(from, 16)));
  const widths = new Map();
  const list = head(Number(head(n).match(/\/DescendantFonts \[(\d+) 0 R/)[1])).match(/\/W \[([\s\S]*?\])\s*\]/)?.[1] ?? "";
  for (const [, from, some, to, same] of list.matchAll(/(\d+)\s*(?:\[([^\]]*)\]|(\d+)\s+([\d.]+))/g)) {
    if (some) some.trim().split(/\s+/).forEach((w, i) => widths.set(Number(from) + i, Number(w)));
    else for (let i = Number(from); i <= Number(to); i++) widths.set(i, Number(same));
  }
  return { letters, widths };
}

/** A page as its blocks: a paragraph, a cell of a table or a picture is drawn as one, between a q and its Q. */
function blocksOf(drawing, letters) {
  const lines = drawing.replace(/\n$/, "").split("\n");
  const start = lines.shift();
  const blocks = [];
  let deep = 0;
  for (const line of lines) {
    if (!deep) blocks.push([]);
    blocks.at(-1).push(line);
    if (line === "q") deep++;
    if (line === "Q") deep--;
  }
  return {
    start,
    blocks: blocks.map((lines) => {
      let font = "";
      const said = lines.map((l) => ((font = l.match(/^\/(F\d+) [\d.]+ Tf/)?.[1] ?? font), l.match(/<([0-9A-F]+)> Tj/)?.[1].match(/.{4}/g).map((sign) => letters(font).get(sign) ?? "").join("") ?? ""));
      return {
        lines,
        text: said.join("").replace(/\u200b/g, "").trim(),
        /** which parts of the page's tags it opens */
        marks: lines.flatMap((l) => (/BDC$/.test(l) ? Array.from(l.matchAll(/\/MCID (\d+)/g), (m) => Number(m[1])) : [])),
        heading: lines.some((l) => /^\/H\d </.test(l)),
        /** it draws something that isn't a word: the marker behind a heading, the line over a footnote */
        paints: lines.some((l) => /^[fS]$/.test(l)),
        /** it stands inside a table: only there is a block cut to a box of its own (the page's foot has one too) */
        cell: lines[1]?.endsWith(" re") && !["0 0 612 792 re", "0 720 612 72 re"].includes(lines[1]),
        foot: lines[1] === "0 720 612 72 re",
        y: Number(lines.find((l) => /^\.75 0 0 \.75 /.test(l))?.split(" ")[5]),
      };
    }),
  };
}

/** The blocks as a page again. A tag that was opened in a block that is gone isn't closed, and one that was closed there is. */
function drawn({ start, blocks }) {
  let open = 0;
  const lines = [start, ...blocks.flatMap((b) => b.lines)].filter((l) => {
    if (/BDC$/.test(l)) open++;
    if (l !== "EMC") return true;
    if (!open) return false;
    open--;
    return true;
  });
  while (open--) lines.push("EMC");
  return `${lines.join("\n")}\n`;
}

/** the pages of a Google Doc as their blocks, by the numbers of their objects */
function readPages(pdf) {
  const known = new Map();
  const font = (n) => known.get(n) ?? known.set(n, fontOf(pdf, n)).get(n);
  return new Map(
    pdf.pages.map((n) => {
      const fonts = new Map(Array.from(pdf.head(n).match(/\/Font <<([^>]*)>>/)[1].matchAll(/\/(F\d+) (\d+) 0 R/g), (m) => [m[1], Number(m[2])]));
      const fontAt = (f) => font(fonts.get(f));
      return [n, { ...blocksOf(pdf.drawing(n), (f) => fontAt(f).letters), fonts, fontAt, touched: false }];
    }),
  );
}

/** what a Google Doc says, page by page and block by block, the number at the foot last */
export const saidIn = (pdf) => Array.from(readPages(pdf).values(), (p) => p.blocks.map((b) => b.text).filter(Boolean));

/** The words in the tables of a Google Doc that stand out less than 4.5 to 1 from the color of their cell. */
export function tooPale(pdf) {
  const light = (rgb) => rgb.split(" ").map(Number).reduce((sum, v, i) => sum + [0.2126, 0.7152, 0.0722][i] * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), 0);
  return Array.from(readPages(pdf).values()).flatMap(({ blocks }, i) => {
    const grounds = [];
    const found = [];
    for (const { lines, cell } of blocks) {
      let [left, top, color, x, y, box] = [0, 0, "0 0 0", 0, 0, null];
      for (const l of lines) {
        const cm = l.match(/^\.75 0 0 \.75 (\S+) (\S+) cm$/);
        if (cm) [left, top] = [Number(cm[1]), Number(cm[2])];
        color = l.match(/ RG (\S+ \S+ \S+) rg$/)?.[1] ?? color;
        if (/^(\S+ ){4}re$/.test(l)) box = l.split(" ").slice(0, 4).map(Number);
        if (l === "f") grounds.push({ color, x: left + box[0] * 0.75, y: top + box[1] * 0.75, w: box[2] * 0.75, h: box[3] * 0.75 });
        const tm = l.match(/^1 0 0 -1 (\S+) (\S+) Tm$/);
        if (tm) [x, y] = [Number(tm[1]), Number(tm[2])];
        const td = l.match(/^(\S+) (-\S+) Td </);
        if (!td || !cell) continue;
        // a point in the middle of the word's height
        const at = [left + (x + Number(td[1])) * 0.75 + 1, top + (y - Number(td[2]) - 4) * 0.75];
        const ground = grounds.findLast((g) => at[0] >= g.x && at[0] <= g.x + g.w && at[1] >= g.y && at[1] <= g.y + g.h);
        const [a, b] = [light(color), light(ground.color)].sort((p, q) => q - p);
        if ((a + 0.05) / (b + 0.05) < 4.5) found.push(`${color} on ${ground.color}, page ${i + 1}`);
      }
    }
    return found;
  });
}

const down = (block, by) => {
  block.lines = block.lines.map((l) => l.replace(/^(\.75 0 0 \.75 \S+) (\S+) cm$/, (_, x, y) => `${x} ${+(Number(y) + by).toFixed(5)} cm`));
  block.y += by;
  return block;
};

/**
 * One paragraph with a few of its words gone, and its lines filled again up to the same margin. Its words are set
 * sign by sign as they were, so nothing about the letters changes.
 */
function without(block, words, fontAt, wide) {
  const signs = [];
  let font = "";
  let size = 0;
  let from = [0, 0];
  let x = 0;
  for (const l of block.lines) {
    const [, f, s] = l.match(/^\/(F\d+) ([\d.]+) Tf/) ?? [];
    if (f) [font, size] = [f, Number(s)];
    const tm = l.match(/^1 0 0 -1 (\S+) (\S+) Tm$/);
    if (tm) from = [Number(tm[1]), Number(tm[2])];
    const [, dx, y, hex] = l.match(/^(\S+) (\S+) Td <([0-9A-F]+)> Tj/) ?? [];
    if (!hex) continue;
    if (y !== "0") x = 0;
    x += Number(dx);
    for (const [i, sign] of hex.match(/.{4}/g).entries()) {
      const { letters, widths } = fontAt(font);
      const w = ((widths.get(parseInt(sign, 16)) ?? 0) * size) / 1000;
      const before = signs.at(-1);
      // the room between two letters is their own: a pair that stands closer keeps doing so
      if (!i && before && y === "0" && before.at !== undefined) before.on = x - before.at;
      signs.push({ sign, font, size, is: letters.get(sign), on: w, at: i ? undefined : x, y: Number(y) || signs.at(-1).y, from });
    }
  }
  const all = signs.map((s) => s.is).join("");
  if (all.split(words).length !== 2) throw new Error(`"${words}" isn't in "${all.slice(0, 60)}"`);
  let gone = all.indexOf(words);
  let more = words.length;
  // (a sign can stand for two letters)
  const kept = signs.filter((s) => {
    if (gone > 0) return (gone -= s.is.length), true;
    if (more > 0) return (more -= s.is.length), false;
    return true;
  });
  // the words again, each with the space after it
  const each = [[]];
  for (const s of kept) {
    each.at(-1).push(s);
    if (s.is === " ") each.push([]);
  }
  const heights = Array.from(new Set(signs.map((s) => s.y)));
  const lines = [[]];
  let full = 0;
  for (const word of each.filter((w) => w.length)) {
    const w = word.filter((s) => s.is !== " ").reduce((sum, s) => sum + s.on, 0);
    if (full + w > wide) [full] = [0, lines.push([])];
    lines.at(-1).push(word);
    full += word.reduce((sum, s) => sum + s.on, 0);
  }
  const out = lines.flatMap((words, i) => {
    let x = 0;
    return words.flatMap((word) => {
      const runs = [];
      for (const s of word) {
        if (s.font !== runs.at(-1)?.[0].font || s.is === " ") runs.push([]);
        runs.at(-1).push(s);
      }
      return runs.flatMap((run) => {
        const [{ font, size, from }] = run;
        const begins = x;
        x += run.reduce((sum, s) => sum + s.on, 0);
        return ["BT", `/${font} ${size} Tf`, `1 0 0 -1 ${from[0]} ${from[1]} Tm`, ...run.map((s, j) => `${+(j ? run[j - 1].on : begins).toFixed(4)} ${j ? 0 : heights[i]} Td <${s.sign}> Tj`), "ET"];
      });
    });
  });
  const first = block.lines.indexOf("BT");
  const last = block.lines.lastIndexOf("ET");
  if (block.lines.slice(first, last).some((l) => / RG /.test(l))) throw new Error("that paragraph has more than one color");
  block.lines = [...block.lines.slice(0, first), ...out, ...block.lines.slice(last + 1)];
  // how much shorter it is now, in points
  return (heights.at(-1) - heights[lines.length - 1]) * -0.75;
}

/**
 * The Handbook without what was never meant for its readers: four notes in yellow to its editors, the four roles whose
 * lists were never filled in, and "(insert link if we can find it)". The words in its tables, white on pale colors,
 * turn dark where they stand. Two pages were left nearly empty by that, so what is left on each joins its neighbor.
 */
export function trimHandbook(old) {
  const pdf = takeApart(old);
  const { objects, head, set, ref } = pdf;
  if (pdf.pages.length !== 50) throw new Error("this isn't the Handbook as it was");
  const at = new Map(pdf.pages.map((n, i) => [i + 1, n]));
  const pages = readPages(pdf);
  const page = (n) => {
    const p = pages.get(at.get(n));
    p.touched = true;
    return p;
  };

  /* the tags: which element of the text each marked part of a page belongs to */
  const tree = ref("ParentTree", head(ref("StructTreeRoot", head(pdf.root))));
  const owners = (n) => Number(head(tree).match(new RegExp(`[[ ]${head(at.get(n)).match(/\/StructParents (\d+)/)[1]} (\\d+) 0 R`))[1]);
  const ownersOf = (n) => head(owners(n)).match(/\d+ 0 R|null/g).map((r) => parseInt(r) || 0);
  const setOwners = (n, list) => set(owners(n), `[${list.map((r) => (r ? `${r} 0 R` : "null")).join(" ")}]`);
  const kids = (n) => (head(n).match(/\/K (?:\[([^\]]*)\]|(\d+(?: 0 R)?))/) ?? []).slice(1).find(Boolean)?.match(/\d+ 0 R|\d+/g) ?? [];
  const setKids = (n, list) => set(n, head(n).replace(/\/K (?:\[[^\]]*\]|\d+(?: 0 R)?)/, `/K [${list.join(" ")}]`));
  const untag = (n, marks) => {
    const list = ownersOf(n);
    for (const m of marks) {
      let el = list[m];
      list[m] = 0;
      if (!el) continue;
      setKids(el, kids(el).filter((k) => k !== String(m)));
      // an element with nothing left in it goes too, and the one around it, if that was all it had
      for (let up = ref("P", head(el)); !kids(el).length && up; el = up, up = ref("P", head(el))) setKids(up, kids(up).filter((k) => k !== `${el} 0 R`));
    }
    setOwners(n, list);
  };
  /** takes blocks off a page, with their tags */
  const takeOut = (n, which) => {
    const p = page(n);
    const gone = p.blocks.filter(which);
    p.blocks = p.blocks.filter((b) => !gone.includes(b));
    untag(n, gone.flatMap((b) => b.marks));
    return gone;
  };

  /* the bookmarks, as a list */
  const outline = ref("Outlines", head(pdf.root));
  let marks = [];
  const walk = (n, level) => {
    for (; n; n = ref("Next", head(n))) {
      const [, on, x, y] = head(n).match(/\/Dest \[(\d+) 0 R \/XYZ (\S+) (\S+) 0\]/);
      marks.push({ title: head(n).match(/\/Title (\((?:[^\\()]|\\.)*\)|<[0-9A-F]*>)/)[1], level, on: Number(on), x, y: Number(y), tag: ref("SE", head(n)) });
      walk(ref("First", head(n)), level + 1);
    }
  };
  walk(ref("First", head(outline)), 0);

  // 1. the notes to its editors: capitals on yellow
  const isNote = (b) => b.lines.includes("1 1 0 RG 1 1 0 rg") || /^(COMMENT (ON|ANY)|ANY OTHER HIGH LEVERAGE)/.test(b.text);
  const notes = [42, 43, 46, 47].flatMap((n) => takeOut(n, isNote));
  if (notes.length !== 8) throw new Error("the notes to the editors aren't where they were");

  // 2. the remark on page 27; what follows its paragraph closes up by the line that is saved
  {
    const p = page(27);
    const i = p.blocks.findIndex((b) => b.text.startsWith("We read somewhere"));
    // the text runs 468 points wide, and a page is drawn at three quarters
    const up = without(p.blocks[i], "(insert link if we can \ufb01nd it) ", p.fontAt, 468 / 0.75);
    if (up) {
      const below = p.blocks.slice(i + 1).filter((b) => !b.foot);
      const from = below[0].y;
      for (const b of below) down(b, -up);
      const links = Array.from(head(at.get(27)).match(/\/Annots \[([^\]]*)\]/)[1].matchAll(/(\d+) 0 R/g), (m) => Number(m[1]));
      for (const a of links) set(a, head(a).replace(/\/Rect \[(\S+) (\S+) (\S+) (\S+)\]/, (all, l, b, r, t) => (792 - t > from ? `/Rect [${l} ${+(+b + up).toFixed(5)} ${r} ${+(+t + up).toFixed(5)}]` : all)));
    }
  }

  // 3. the words in the tables, and the lines under some of them. The grid between the cells stays white.
  for (const n of [30, 31, 32, 33, 35, 36, 37])
    for (const b of page(n).blocks.filter((b) => b.cell)) b.lines = b.lines.map((l) => l.replace(/^(\S+ \S+ \S+) RG \1 rg$/, `${INK} RG ${INK} rg`));

  // 4. the roles whose lists were never filled in
  for (const [n, roles] of [[48, ["Researching and Architecting"]], [49, ["Facilitating and Space-Holding", "Catalysing and Connecting", "Storytelling"]]]) {
    let empty = false;
    const gone = takeOut(n, (b) => {
      if (b.heading && b.text) empty = roles.includes(b.text);
      return empty && !b.foot;
    });
    if (gone.map((b) => b.text).join("") !== roles.map((r) => `${r}B1:B2:B3:B4:B5:B6:B7:`).join("")) throw new Error(`the empty lists on page ${n} aren't what they were`);
  }

  // 5. headings without a word, twenty and more of them, stood in the bookmarks as empty lines
  const wordless = (b) => b.heading && !b.text && b.marks.length > 0;
  for (const n of at.keys()) {
    if (!pages.get(at.get(n)).blocks.some(wordless)) continue;
    takeOut(n, (b) => wordless(b) && !b.paints);
    // what such a one draws stays: the marker behind "Focus", and the line over a footnote, which was no heading at all
    for (const b of page(n).blocks.filter(wordless)) {
      if (kids(ownersOf(n)[b.marks[0]]).length > 1) continue;
      untag(n, b.marks);
      b.lines = b.lines.filter((l) => !/BDC$/.test(l));
    }
  }
  const dead = new Set(marks.filter((m) => !kids(m.tag).length));

  /** what is left on a page joins another one, `by` points further down than it stood */
  const join = (from, to, by, first) => {
    const [a, b] = [page(from), page(to)];
    const moved = a.blocks.filter((x) => !x.foot && x.marks.length);
    // its letters come along
    for (const [f, n] of a.fonts) if (!b.fonts.has(f)) set(at.get(to), head(at.get(to)).replace("/Font <<", `/Font <</${f} ${n} 0 R\n`));
    const next = ownersOf(to).length;
    const list = ownersOf(from);
    const now = new Map(moved.flatMap((x) => x.marks).map((m, i) => [m, next + i]));
    for (const [m, is] of now) {
      setKids(list[m], kids(list[m]).map((k) => (k === String(m) ? String(is) : k)));
      set(list[m], head(list[m]).replace(/\/Pg \d+ 0 R/, `/Pg ${at.get(to)} 0 R`));
    }
    setOwners(to, [...ownersOf(to), ...Array.from(now.keys(), (m) => list[m])]);
    for (const x of moved) down(x, by).lines = x.lines.map((l) => l.replace(/\/MCID (\d+)/, (_, m) => `/MCID ${now.get(Number(m))}`));
    const [paper, ...rest] = b.blocks;
    b.blocks = first ? [paper, ...moved, ...rest] : [...b.blocks.filter((x) => !x.foot), ...moved, ...b.blocks.filter((x) => x.foot)];
    for (const m of marks) if (m.on === at.get(from) && !dead.has(m)) [m.on, m.y] = [at.get(to), m.y - by];
  };
  const said = (n) => page(n).blocks.filter((b) => b.text && !b.foot);
  // 6. the one paragraph on page 43 follows the words of the members on page 42
  {
    const above = said(42).at(-1);
    // where the last line of those words ends, and then the room a chapter has above it on page 21
    const lines = above.lines.flatMap((l) => (/ -[\d.]+ Td </.test(l) ? [-Number(l.split(" ")[1])] : []));
    join(43, 42, above.y + Math.max(...lines) * 0.75 + 34 - TOP, false);
  }
  // 7. the example circle has its heading back above it, at the top of page 50
  for (const b of page(50).blocks) if (b.marks.length && !b.foot) down(b, HEADING);
  for (const m of marks) if (m.on === at.get(50)) m.y -= HEADING;
  join(49, 50, TOP - said(49)[0].y, true);
  for (const n of [42, 50]) if (Math.max(...said(n).map((b) => b.y)) > FOOT - 40) throw new Error(`page ${n} is too full`);

  /* what is written of the pages: the numbers at their feet, the places in them that have a name, and the bookmarks */
  const left = [...at.keys()].filter((n) => n !== 43 && n !== 49);
  const feet = new Map([...at.keys()].map((n) => [n, pages.get(at.get(n)).blocks.filter((b) => b.foot)]));
  left.forEach((n, i) => {
    if (n === i + 1) return;
    const p = page(n);
    p.blocks = [...p.blocks.filter((b) => !b.foot), ...feet.get(i + 1)];
  });
  for (const n of [43, 49]) {
    set(tree, head(tree).replace(new RegExp(`(?<=[[ ])${head(at.get(n)).match(/\/StructParents (\d+)/)[1]} \\d+ 0 R ?`), ""));
    pdf.dropPage(at.get(n));
  }
  const names = ref("Dests", head(pdf.root));
  const used = new Set([...objects.values()].flatMap((o) => Array.from(o.head.matchAll(/\/Dest \/([\w.]+)/g), (m) => m[1])));
  set(names, `<<${Array.from(head(names).matchAll(/\/([\w.]+) (\[[^\]]*\])/g)).filter((m) => used.has(m[1])).map((m) => `/${m[1]} ${m[2]}`).join("\n")}>>`);
  for (const [n, p] of pages) if (p.touched && pdf.pages.includes(n)) pdf.draw(n, drawn(p));

  marks = marks.filter((m) => !dead.has(m));
  const own = marks.map(() => pdf.add(""));
  const parents = marks.map((m, i) => marks.slice(0, i).findLastIndex((x) => x.level < m.level));
  const among = (up) => marks.flatMap((_, i) => (parents[i] === up ? [i] : []));
  marks.forEach((m, i) => {
    const [mates, inside] = [among(parents[i]), among(i)];
    const [before, after] = [mates[mates.indexOf(i) - 1], mates[mates.indexOf(i) + 1]];
    const line = (key, j) => (j === undefined ? "" : `\n/${key} ${own[j]} 0 R`);
    set(own[i], `<</Title ${m.title}\n/Dest [${m.on} 0 R /XYZ ${m.x} ${+m.y.toFixed(5)} 0]\n/Parent ${parents[i] < 0 ? outline : own[parents[i]]} 0 R\n/SE ${m.tag} 0 R${line("Prev", before)}${line("Next", after)}${inside.length ? `${line("First", inside[0])}${line("Last", inside.at(-1))}\n/Count ${inside.length}` : ""}>>`);
  });
  const top = among(-1);
  set(outline, `<</Type /Outlines\n/First ${own[top[0]]} 0 R\n/Last ${own[top.at(-1)]} 0 R\n/Count ${marks.length}>>`);

  const faint = tooPale(pdf);
  if (faint.length) throw new Error(`these words in the tables are too pale: ${faint.slice(0, 5).join(", ")}`);
  return putTogether(pdf, { title: "Hypha Handbook V0.3", author: "Hypha", subject: "How we ran Hypha day to day: proposals, roles, pay and decisions, with no bosses." });
}
