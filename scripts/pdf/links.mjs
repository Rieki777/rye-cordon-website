/*
 * Where the links of a file made by Chromium can be touched. Chromium writes that down wrong for a
 * paragraph that runs on to another page, because every page of a chapter has room of its own at its
 * head (box-decoration-break in paper.css): there a link's area lies lower than its words, by that
 * room, and a link that stayed on the page before leaves a second area, over nothing. Every link in
 * the running text is underlined, so the lines under the words say where the areas belong.
 *
 * Used by scripts/make-guides.mjs, and by server/guides.test.ts to see that it stays right.
 */

import { takeApart } from "./trim.mjs";

/** the thin lines drawn on a page, in points from its lower left corner: from, to, and how far up */
function linesOn(drawing) {
  const lines = [];
  const kept = [];
  let [across, up, x0, y0] = [1, 1, 0, 0]; // how long a step is on paper, and where the count begins
  for (const [token, a, d, e, f, x, y, w, h] of drawing.matchAll(/^(?:q|Q|(\S+) 0 0 (\S+) (\S+) (\S+) cm|(\S+) (\S+) (\S+) (\S+) re\nf)$/gm)) {
    if (token === "q") kept.push([across, up, x0, y0]);
    else if (token === "Q") [across, up, x0, y0] = kept.pop();
    else if (a) [x0, y0, across, up] = [x0 + e * across, y0 + f * up, across * a, up * d];
    else if (Math.abs(h * up) < 1.2) lines.push([x0 + x * across, x0 + (Number(x) + Number(w)) * across, y0 + y * up]);
  }
  return lines;
}

/**
 * The areas of the links that lead out of the file, each with the lines that are as long as it is and begin where it
 * does: how far above its foot they lie. The cover, the contents and the last page are single sheets, and nothing runs
 * on there. (signPdf adds a section of its own to the end of a file, and it is about other things.)
 */
function areasOf(pdf) {
  const { pages, head, drawing } = takeApart(pdf.subarray(0, pdf.indexOf("%%EOF") + 6));
  return pages.slice(2, -1).flatMap((n, i) => {
    const lines = linesOn(drawing(n));
    const links = Array.from((head(n).match(/\/Annots \[([^\]]*)\]/)?.[1] ?? "").matchAll(/(\d+) 0 R/g), (m) => Number(m[1])).filter((link) => /\/URI/.test(head(link)));
    return links.map((link) => {
      const [left, foot, right, top] = head(link).match(/\/Rect \[(\S+) (\S+) (\S+) (\S+)\]/).slice(1).map(Number);
      const own = lines.filter(([from, to]) => Math.abs(from - left) < 1.5 && Math.abs(to - right) < 1.5);
      return { link, page: i + 3, to: head(link).match(/\/URI \((.*)\)/)?.[1], area: [left, foot, right, top], lines: own.map((l) => l[2] - foot) };
    });
  });
}
/** a line lies just above the foot of an area, or would if the area lay this much higher */
const lined = (lines, higher = 0) => lines.some((up) => up - higher > -1 && up - higher < 4);

/** the links that can't be touched where their words are, as [page, address] */
export const linksAstray = (pdf) => areasOf(pdf).filter((a) => !lined(a.lines)).map((a) => [a.page, a.to]);

/**
 * Puts each area over its words, higher by the room at the head of a page, and takes away the ones that lie in that room
 * itself, where there are no words. What is written is as long as what it replaces, so nothing else in the file moves.
 */
export function linksInPlace(pdf, { room, tall }) {
  let s = pdf.toString("latin1");
  const swap = (from, was, now = "") => {
    if (from < 0 || now.length > was.length) throw new Error(`I can't write "${now}" over "${was}"`);
    s = s.slice(0, from) + now.padEnd(was.length) + s.slice(from + was.length);
  };
  for (const { link, area: [left, foot, right, top], lines } of areasOf(pdf)) {
    if (lined(lines)) continue;
    if (lined(lines, room)) {
      const from = s.indexOf("/Rect [", s.indexOf(`\n${link} 0 obj\n`));
      swap(from, s.slice(from, s.indexOf("]", from) + 1), `/Rect [${Math.floor(left)} ${foot + room} ${Math.ceil(right)} ${top + room}]`);
    } else if (foot > tall - room) {
      // two places lead to it: its page, and the tags of the text
      for (const way of [new RegExp(`(?<=/Annots \\[[^\\]]*)\\b${link} 0 R`), new RegExp(`<</Type /OBJR\\s/Obj ${link} 0 R\\s[^>]*>>`)]) swap(s.search(way), s.match(way)?.[0] ?? "a way to it");
    }
  }
  return Buffer.from(s, "latin1");
}
