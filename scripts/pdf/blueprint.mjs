/*
 * Reads the Blueprint's own words (blueprint/blueprint.md), for scripts/make-guides.mjs, which lays them out,
 * and for server/guides.test.ts, which holds the file to them.
 *
 * The words are Rye's, as they stand in his post on Steemit, typing slips too. The text is a loose markdown, close to the
 * one the site's writings are kept in: a blank line between two blocks, "#" for a chapter, "##" and "###"
 * inside it, "- " for a list, "> " for a quotation with its author after " - ", "|" between the cells of a table. A
 * line that is bold from end to end stood centered and bold in his post. "[painting:name] words" is a picture from
 * blueprint/, with the words he had under his own picture there. "\*" is a star, "---" a pause.
 */

import { createHash } from "crypto";
import { readdirSync, readFileSync } from "fs";
import path from "path";
import { bare, wordsOf } from "./file.mjs";

export const FOLDER = path.join(import.meta.dirname, "blueprint");
export const TITLE = ["Our NeighbourGood", "A Blueprint For Co-Creating Societies Designed for the 21st Century and Beyond"];
export const ORIGINAL = "https://steemit.com/permaculture/@rieki/our-neighbourgood-a-blueprint-for-co-creating-societies-designed-for-the-21st-century-and-beyond";

/** in this order: [words](address), **bold**, *slanted* */
const INLINE = /\[((?:[^[\]]|\[[^\]]*\])+)\]\(([^)\s]+)\)|\*\*(.+?)\*\*|\*([^*]+)\*/g;
const STAR = "\ue000";

/** the words of a block: plain strings, and { is: "a" | "strong" | "em", href, parts } */
export function inline(text) {
  const out = [];
  let at = 0;
  const say = (t) => t && out.push(t.replaceAll(STAR, "*"));
  for (const m of text.matchAll(INLINE)) {
    say(text.slice(at, m.index));
    at = m.index + m[0].length;
    if (m[1]) out.push({ is: "a", href: m[2], parts: inline(m[1]) });
    else out.push({ is: m[3] ? "strong" : "em", parts: inline(m[3] ?? m[4]) });
  }
  say(text.slice(at));
  return out;
}
export const plain = (parts) => parts.map((p) => (typeof p === "string" ? p : plain(p.parts))).join("");

const row = (line) => line.split(" | ").map((cell) => inline(cell.trim()));

function block(text) {
  const heading = text.match(/^(#{1,3}) (.+)$/);
  if (heading) return { kind: "heading", level: heading[1].length, parts: inline(heading[2]) };
  const painting = text.match(/^\[painting:([\w-]+)\](?: (.+))?$/);
  if (painting) return { kind: "painting", name: painting[1], parts: inline(painting[2] ?? "") };
  if (text === "---") return { kind: "pause", parts: [] };
  const lines = text.split("\n");
  if (/^[-| ]+$/.test(lines[1] ?? "")) return { kind: "table", head: row(lines[0]), rows: lines.slice(2).map(row) };
  if (lines.every((l) => l.startsWith("- "))) return { kind: "list", items: lines.map((l) => inline(l.slice(2))) };
  if (lines.length > 1) throw new Error(`I can't read this: ${text.slice(0, 80)}`);
  const quote = text.match(/^> (.*?")(\]\(\S+\))?(?: - (.+))?$/);
  if (quote) return { kind: "quote", parts: inline(quote[1] + (quote[2] ?? "")), by: quote[3] };
  const whole = text.match(/^(\*\*?)(?!\*)(.+?)\1$/);
  if (whole && !whole[2].includes(whole[1])) return { kind: whole[1] === "**" ? "strong" : "slanted", parts: inline(whole[2]) };
  return { kind: "para", parts: inline(text) };
}

const file = readFileSync(path.join(FOLDER, "blueprint.md"), "utf8").replaceAll("\r", "");

/** everything in it, from the first chapter to his name */
export const blocks = file.replaceAll("\\*", STAR).trim().split(/\n\n+/).map(block);

/** the words of a block, one string for each line, item or cell (a cell can hold several things, with a slash between them) */
export const wordsIn = (b) =>
  b.kind === "table"
    ? [b.head, ...b.rows].flat().flatMap((c) => plain(c).split(" / "))
    : (b.kind === "list" ? b.items : b.by ? [b.parts, [b.by]] : [b.parts]).map(plain).filter(Boolean);

/** the chapters by name. The last one is called like the eighth, so it goes by what it answers. */
export const chapters = blocks.flatMap((b, i) => {
  if (b.kind !== "heading" || b.level > 1) return [];
  const name = plain(b.parts);
  const twice = blocks.slice(0, i).some((x) => x.kind === "heading" && x.level === 1 && plain(x.parts) === name);
  const next = blocks.slice(i + 1).find((x) => x.kind === "heading");
  return [{ at: i, name: twice ? `${name}: ${plain(next.parts)}` : name }];
});

/** what the file is made from: his words, and the paintings by a mark of their own */
export const everythingIn = [TITLE, file, ...readdirSync(FOLDER).filter((f) => f.endsWith(".jpg")).sort().map((f) => [f, createHash("sha256").update(readFileSync(path.join(FOLDER, f))).digest("hex")])];

/**
 * What is wrong with the words of a file that was made from this, or nothing: every one of them has to be there, in
 * order, with nothing in between but the dots of a list and the head of a table that goes on, and no heading may
 * stand alone at the foot of a page.
 */
export function lostIn(pdf) {
  // (the heads of the tables are set in capitals)
  const flat = (s) => bare(s).toLowerCase();
  const pages = wordsOf(pdf).map(flat);
  const all = pages.join("");
  const between = ["", "•", ...blocks.flatMap((b) => (b.kind === "table" ? [flat(b.head.map(plain).join(""))] : []))];
  // (the cover and the contents name the chapters too: his words begin after them)
  let at = pages.slice(0, 2).join("").length;
  const ends = pages.map((_, n) => pages.slice(0, n + 1).join("").length);
  for (const b of blocks)
    for (const words of wordsIn(b)) {
      const skip = between.find((t) => all.startsWith(t + flat(words), at));
      if (skip === undefined) return `the file doesn't go on with "${words.slice(0, 80)}": "${all.slice(at, at + 80)}" stands there`;
      at += skip.length + flat(words).length;
      if (b.kind === "heading" && ends.includes(at)) return `"${words}" stands alone at the foot of a page`;
    }
}
