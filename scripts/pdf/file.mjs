/*
 * Just enough of PDF to read what Chromium wrote and to sign it. Chromium
 * leaves everything but pictures, letters and drawing in plain text, so a page
 * count, a bookmark or a named place can be read without a PDF library, and the
 * words on a page and the room between them with a little unpacking. It is no
 * use on other people's PDFs. Used by scripts/make-pdfs.mjs and
 * server/downloads.test.ts.
 */

import { createHash } from "crypto";
import { inflateSync } from "zlib";

/** a short mark of the words a file was made from: other words, another mark */
export const markOf = (words) => createHash("sha256").update(JSON.stringify(words)).digest("hex").slice(0, 16);

/** a text by its letters and marks alone: where a line ends is no word, and a printer's quote marks count as the typewriter's */
export const bare = (s) => s.replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\s+/g, "");

const STRING = String.raw`(\((?:[^\\()]|\\.)*\)|<[0-9A-Fa-f]*>)`;
const utf16 = (hex) => Buffer.from(hex, "hex").swap16().toString("utf16le");
/** a PDF string, in either of the two ways it can be written */
const read = (raw) => {
  if (!raw) return "";
  if (raw[0] === "(") return raw.slice(1, -1).replace(/\\([\\()])/g, "$1");
  return /^<FEFF/i.test(raw) ? utf16(raw.slice(5, -1)) : Buffer.from(raw.slice(1, -1), "hex").toString("latin1");
};
const write = (s) => (/^[\x20-\x7e]*$/.test(s) ? `(${s.replace(/[\\()]/g, "\\$&")})` : `<FEFF${Buffer.from(s, "utf16le").swap16().toString("hex").toUpperCase()}>`);
const field = (key, from) => read(from.match(new RegExp(`/${key} ?${STRING}`))?.[1]);
const ref = (key, from) => Number(from.match(new RegExp(`/${key} (\\d+) 0 R`))?.[1]);

/** the file by its objects */
function open(pdf) {
  const s = pdf.toString("latin1");
  // a later section of the file has the last word on an object
  const starts = new Map(Array.from(s.matchAll(/(?:^|\n)(\d+) 0 obj\n/g), (m) => [Number(m[1]), m.index + m[0].length]));
  const body = (n) => (starts.has(n) ? s.slice(starts.get(n), s.indexOf("\nendobj", starts.get(n))) : "");
  const stream = (n) => {
    const from = s.indexOf("stream\n", starts.get(n)) + 7;
    return inflateSync(pdf.subarray(from, from + Number(body(n).match(/\/Length (\d+)/)[1]))).toString("latin1");
  };
  const trailer = s.slice(s.lastIndexOf("trailer"));
  const catalog = body(ref("Root", trailer));
  const leaves = (n) => {
    const kids = body(n).match(/\/Kids \[([^\]]*)\]/)?.[1];
    return kids ? Array.from(kids.matchAll(/(\d+) 0 R/g), (m) => leaves(Number(m[1]))).flat() : [n];
  };
  return { s, body, stream, trailer, catalog, pages: leaves(ref("Pages", catalog)) };
}

/** Its pages, its bookmarks in order, the places in it that have a name (which page, and how far up it in points), its outside links, and how it is signed. */
export function readPdf(pdf) {
  const { s, body, trailer, catalog, pages } = open(pdf);
  const pageOf = (n) => pages.indexOf(Number(n)) + 1;
  const bookmarks = [];
  for (let n = ref("First", body(ref("Outlines", catalog))); n; n = ref("Next", body(n))) bookmarks.push({ title: field("Title", body(n)), page: pageOf(body(n).match(/\/Dest \[(\d+) 0 R/)?.[1]) });
  const info = body(ref("Info", trailer));
  return {
    pages: pages.length,
    places: new Map(Array.from(body(ref("Dests", catalog)).matchAll(/\/([\w-]+) \[(\d+) 0 R \/XYZ ([\d.-]+) ([\d.-]+)/g), (m) => [m[1], { page: pageOf(m[2]), up: Number(m[4]) }])),
    bookmarks,
    links: Array.from(s.matchAll(new RegExp(`/URI ${STRING}`, "g")), (m) => read(m[1])),
    language: field("Lang", catalog),
    tagged: /\/Marked true/.test(catalog),
    title: field("Title", info),
    author: field("Author", info),
    madeFrom: field("MadeFrom", info),
  };
}

/**
 * The signs on each page, in the order a screen reader meets them: the letters a sign stands for (one, or two where the
 * font has them in one), its size, its width, and how far on the next one stands when the line goes on. The running foot
 * is no part of the text, and Chromium says so.
 */
function signsOf(pdf) {
  const { body, stream, pages } = open(pdf);
  const kept = new Map();
  const font = (n) => {
    if (!kept.has(n)) {
      const letters = new Map();
      const table = stream(ref("ToUnicode", body(n)));
      for (const [, part] of table.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) for (const [, sign, text] of part.matchAll(/<(\w+)> <(\w+)>/g)) letters.set(parseInt(sign, 16), utf16(text));
      for (const [, part] of table.matchAll(/beginbfrange([\s\S]*?)endbfrange/g))
        for (const [, from, to, text] of part.matchAll(/<(\w+)> <(\w+)> <(\w+)>/g)) for (let i = parseInt(from, 16); i <= parseInt(to, 16); i++) letters.set(i, String.fromCharCode(parseInt(text, 16) + i - parseInt(from, 16)));
      const about = body(Number(body(n).match(/\/DescendantFonts \[(\d+) 0 R/)[1]));
      const widths = new Map();
      // "61 [505 479 0]" gives one width after the other, "69 72 627" the same one to a run of signs
      for (const [, from, list, to, same] of (about.match(/\/W \[([\s\S]*?\])\s*\]/)?.[1] ?? "").matchAll(/(\d+)\s*(?:\[([^\]]*)\]|(\d+)\s+([\d.]+))/g)) {
        if (list) list.trim().split(/\s+/).forEach((w, i) => widths.set(Number(from) + i, Number(w)));
        else for (let i = Number(from); i <= Number(to); i++) widths.set(i, Number(same));
      }
      const other = Number(about.match(/\/DW ([\d.]+)/)?.[1] ?? 1000);
      kept.set(n, (sign) => ({ text: letters.get(sign) ?? "", wide: (widths.get(sign) ?? other) / 1000 }));
    }
    return kept.get(n);
  };
  return pages.map((n) => {
    const page = body(n);
    const fonts = new Map(Array.from((page.match(/\/Font <<([^>]*)>>/)?.[1] ?? "").matchAll(/\/(F\d+) (\d+) 0 R/g), (m) => [m[1], Number(m[2])]));
    const inText = [];
    const found = [];
    let about = null;
    let size = 0;
    let line = false; // is the last sign on the line the next one is on?
    for (const [token, name, points, on, hex, tag, props] of stream(ref("Contents", page)).matchAll(/\/(F\d+) ([\d.]+) Tf|([\d.-]+) 0 Td|<([0-9A-Fa-f]+)> Tj|\/(\w+) (<<[^>]*>>)? ?(?:BDC|BMC)|EMC|ET/g)) {
      if (name) [about, size] = [font(fonts.get(name)), Number(points)];
      else if (on) line && (found.at(-1).on = Number(on) / size);
      else if (tag) inText.push(tag !== "Artifact" && /\/MCID/.test(props ?? ""));
      else if (token === "EMC") inText.pop();
      else if (token === "ET") line = false;
      else {
        const signs = inText.includes(true) ? hex.match(/.{4}/g).map((s) => parseInt(s, 16)) : [];
        for (const sign of signs) found.push({ ...about(sign), size });
        line = signs.length === 1;
      }
    }
    return found;
  });
}

/** the words on each page */
export const wordsOf = (pdf) => signsOf(pdf).map((page) => page.map((s) => s.text).join(""));

/**
 * The words that the PDF reader in Chrome and Edge would run together, as [page, words]. It pays no heed to the space
 * that is written there: it measures the gap between the two letters, and takes it for one when it is wide enough beside
 * them (GenerateSpace in PDFium's cpdf_textpage.cpp). A word that is run together can't be found, and is read aloud wrong.
 */
export function runTogether(pdf) {
  const enough = (wide) => wide / (wide < 0.4 ? 2 : wide < 0.7 ? 4 : wide < 0.8 ? 5 : 6);
  return signsOf(pdf).flatMap((page, i) =>
    page.flatMap((s, j) => {
      const [before, after] = [page[j - 1], page[j + 1]];
      if (s.text !== " " || !s.on || !before?.on || !after) return [];
      const gap = before.on + s.on - before.wide;
      return gap > enough(Math.max(before.wide, after.wide)) ? [] : [[i + 1, page.slice(Math.max(0, j - 12), j + 12).map((x) => x.text).join("")]];
    }),
  );
}

/**
 * Chromium names no author, and where a heading runs over two lines it writes
 * the bookmark without the space between them. A last small section (PDF calls
 * it an incremental update) sets both right, and leaves the mark of the words
 * the file was made from, so a test can tell when the words have moved on.
 */
export function signPdf(pdf, { title, author, subject, madeFrom, headings }) {
  const { body, trailer, catalog } = open(pdf);
  const written = new Map();
  const info = ref("Info", trailer);
  const dates = body(info).match(/\/CreationDate \([^)]*\)\s*\/ModDate \([^)]*\)/)?.[0] ?? "";
  written.set(info, `<</Title ${write(title)}\n/Author ${write(author)}\n/Subject ${write(subject)}\n/Creator (multiplayer.earth)\n/Producer (Chromium)\n${dates}\n/MadeFrom ${write(madeFrom)}>>`);

  // the bookmarks stand in the order of the headings on the pages
  const names = [...headings];
  const rename = (n) => {
    for (; n; n = ref("Next", body(n))) {
      const name = write(names.shift() ?? "");
      written.set(n, body(n).replace(new RegExp(`/Title ${STRING}`), () => `/Title ${name}`));
      rename(ref("First", body(n)));
    }
  };
  rename(ref("First", body(ref("Outlines", catalog))));
  if (names.length) throw new Error(`no bookmark for ${names.join(", ")}`);

  let at = pdf.length;
  let objects = "";
  let index = "xref\n";
  for (const [n, v] of written) {
    const object = `${n} 0 obj\n${v}\nendobj\n`;
    index += `${n} 1\n${String(at).padStart(10, "0")} 00000 n \n`;
    objects += object;
    at += object.length;
  }
  const end = `trailer\n<</Size ${trailer.match(/\/Size (\d+)/)[1]}\n/Root ${ref("Root", trailer)} 0 R\n/Info ${info} 0 R\n/Prev ${trailer.match(/startxref\s+(\d+)/)[1]}>>\nstartxref\n${at}\n%%EOF\n`;
  return Buffer.concat([pdf, Buffer.from(objects + index + end, "latin1")]);
}
