/*
 * Reading a writing's text. The posts are data, in a loose markdown (see
 * data/blogPosts.ts); this turns one into the pieces the page draws: headings,
 * paragraphs, quotations, lists, tables, films and pauses, and the bold, slanted
 * and linked words inside them. It builds plain data, never HTML.
 *
 * A heading's look comes from how it was written; its level (h2, h3) comes from
 * its place in the outline, so a page never jumps from its h1 straight to an h3.
 */

export type HeadingLook = "major" | "minor" | "bold";
export interface BlockHeading {
  /** 2 for "#" and "##", 3 for everything smaller */
  rank: 2 | 3;
  look: HeadingLook;
  text: string;
}

const YOUTUBE = /^\[youtube:([a-zA-Z0-9_-]+)\](?:\s*(.+))?$/;

/** The heading a block of a post is, if it is one. A bold line that ends like a sentence is a bold sentence. */
export function blockHeading(block: string): BlockHeading | null {
  const t = block.trim();
  const hashes = t.match(/^(#{1,3}) (.+)$/);
  if (hashes) return hashes[1].length === 3 ? { rank: 3, look: "minor", text: hashes[2] } : { rank: 2, look: "major", text: hashes[2] };
  const bold = t.match(/^\*\*([^*]+)\*\*$/);
  if (bold && !/[.!?:;,…]$/.test(bold[1])) return { rank: 3, look: "bold", text: bold[1] };
  return null;
}

/** A post's text in blocks: a blank line stands between two. */
export const postBlocks = (content: string) => content.split(/\r?\n(?:[ \t]*\r?\n)+/).map((b) => b.trim()).filter(Boolean);

/**
 * The level of each block's heading (null for a block that isn't one), under the page's h1:
 * the ranks a post uses map to h2, h3 in order, and no heading is ever more than one level below the one before.
 */
export function headingLevels(blocks: string[]): Array<2 | 3 | null> {
  const heads = blocks.map((b) => blockHeading(b));
  const ranks = Array.from(new Set(heads.flatMap((h) => (h ? [h.rank] : [])))).sort();
  let prev = 1;
  return heads.map((h) => {
    if (!h) return null;
    const level = Math.min(2 + ranks.indexOf(h.rank), prev + 1) as 2 | 3;
    prev = level;
    return level;
  });
}

/* ---------- the words inside a block ---------- */

export type Inline =
  | { kind: "text"; text: string }
  | { kind: "br" }
  | { kind: "strong" | "em"; children: Inline[] }
  | { kind: "link"; href: string; children: Inline[] };

/* in this order: [words](address), **bold**, *slanted*, _slanted_, a bare address, a new line */
const INLINE =
  /\[((?:[^[\]]|\[[^\]]*\])+)\]\(([^)\s]*)\)|\*\*(.+?)\*\*|\*(?=[^\s*])([^*\n]*[^\s*])\*|_(?=\S)([\s\S]*?\S)_(?![A-Za-z0-9_])|(https?:\/\/[^\s<>"]+[^\s<>".,;:!?)])|[ \t]*\n/g;

/** only addresses a reader can follow become links */
const safe = (href: string) => /^(https?:\/\/|\/(?!\/)|mailto:|#)/.test(href);

export function inline(text: string): Inline[] {
  const out: Inline[] = [];
  const say = (t: string) => {
    if (t) out.push({ kind: "text", text: t });
  };
  let at = 0;
  const marks = new RegExp(INLINE);
  for (let m = marks.exec(text); m; m = marks.exec(text)) {
    const [, label, href, bold, slant, under, url] = m;
    // an underscore inside a word opens nothing. Asked here and not in the pattern: an iPhone before iOS 16.4
    // can't read a pattern that looks behind itself, and then every page with writing on it stays shut
    if (under !== undefined && /[A-Za-z0-9_]/.test(text.charAt(m.index - 1))) {
      marks.lastIndex = m.index + 1;
      continue;
    }
    say(text.slice(at, m.index));
    at = m.index + m[0].length;
    if (label !== undefined) {
      // a link whose address was lost in the import is only its words
      if (href && safe(href)) out.push({ kind: "link", href, children: inline(label) });
      else out.push(...inline(label));
    } else if (bold !== undefined) out.push({ kind: "strong", children: inline(bold) });
    else if (slant !== undefined || under !== undefined) out.push({ kind: "em", children: inline(slant ?? under) });
    else if (url) out.push({ kind: "link", href: url, children: [{ kind: "text", text: url }] });
    else out.push({ kind: "br" });
  }
  say(text.slice(at));
  return out;
}

/** the same words with nothing around them */
export const plain = (parts: Inline[]): string =>
  parts.map((p) => (p.kind === "text" ? p.text : p.kind === "br" ? " " : plain(p.children))).join("");

/**
 * Typed marks the way a printer sets them: “so” and ‘so’, don’t and ’14, and a hyphen that stands
 * for a pause never starts a line. For the page only: the data keeps the marks he typed, and
 * some pieces already have the printer's.
 */
export const typeset = (s: string): string =>
  s
    .replace(/ - /g, "\u00a0- ")
    .replace(/'(?=\d\d(?!\d))/g, "\u2019")
    .replace(/(^|[\s([{\u201c"/*_-])'(?=[\p{L}\p{N}[(*_.\u2026])/gu, "$1\u2018")
    .replace(/'/g, "\u2019")
    .replace(/(^|[\s([{\u2018/*_-])"(?=[\p{L}\p{N}[($#~*_.\u2026\u2018])/gu, "$1\u201c")
    .replace(/"/g, "\u201d");

/* ---------- a whole piece ---------- */

export type Piece =
  | { kind: "heading"; level: 2 | 3; look: HeadingLook; id: string; text: string }
  /** "note" is a line of ours about this copy, never his own words */
  | { kind: "para"; text: string; opens?: "cap" | "line" | "note" }
  | { kind: "quote"; paras: string[]; by?: string }
  | { kind: "list"; ordered: boolean; start: number; items: string[] }
  | { kind: "table"; rows: string[][] }
  | { kind: "film"; id: string; caption?: string }
  | { kind: "pause" };

const bare = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** a line that only says the post's title over again (all of it, or how it starts) */
export function repeatsTitle(line: string, title: string) {
  const l = bare(line);
  const t = bare(title);
  if (line.includes("\n") || /(\.\.\.|…)$/.test(line.trim()) || l.split(" ").length < 3) return false;
  return t === l || t.startsWith(`${l} `);
}

/** is a second line under the title mostly new, or is it the title over again? (words of one letter don't count) */
export function saysMore(line: string, title: string) {
  const said = new Set(bare(title).split(" "));
  const words = bare(line).split(" ").filter((w) => w.length > 1);
  return words.filter((w) => !said.has(w)).length > words.length / 2;
}

/** a lead the text opens with, or says in its first lines, would have the reader start twice */
export function opensAlike(lead: string, content: string, words = 5) {
  const start = (s: string) => bare(s).split(" ").slice(0, words).join(" ");
  return start(lead) === start(content.slice(0, 200)) || bare(content.slice(0, 600)).includes(bare(lead));
}

/** a line of ours inside a piece, where our copy lost something: "_[our note] The chart that stood here_" */
const OURS = /^_\[our note\]\s+([\s\S]+)_$/;

/** who said a "> " quotation, when its last line ends with "-Somebody" */
const SAID_BY = /\s-\s?(\p{Lu}[\p{L}.' ]{2,50})$/u;

const isTable = (b: string) => b.includes("\n") && b.split("\n").every((l) => l.includes("|") || l.includes("\t") || !l.trim());
const marks = (s: string) => (s.match(/"/g) ?? []).length;

/** A quotation in straight marks, which may run over several blocks. What follows its closing mark is who said it. */
function quotation(blocks: string[], i: number): { paras: string[]; by?: string; used: number } | null {
  if (!blocks[i].startsWith('"')) return null;
  let used = 1;
  if (marks(blocks[i]) % 2) {
    while (blocks[i + used] !== undefined && marks(blocks[i + used]) % 2 === 0) used++;
    if (blocks[i + used] === undefined) return null;
    used++;
  }
  const whole = blocks.slice(i, i + used).join("\n\n");
  const close = whole.lastIndexOf('"');
  const after = whole.slice(close + 1).trim();
  // a paragraph that merely opens with a quoted word goes on long after it
  if (close < 1 || after.length > 60 || /^[a-z(]/.test(after)) return null;
  const by = after.replace(/^[\s:,\-\u2013\u2014]+/, "");
  return { paras: whole.slice(1, close).split("\n\n"), by: by || undefined, used };
}

/** a block's lines, with its list lines gathered into lists and the rest left as paragraphs */
function linesAndLists(block: string): Piece[] {
  const out: Piece[] = [];
  for (const line of block.split("\n")) {
    const item = line.match(/^\s*(?:(\d+)\.|-)\s+(.+)$/);
    const last = out[out.length - 1];
    if (item) {
      const ordered = item[1] !== undefined;
      if (last?.kind === "list" && last.ordered === ordered) last.items.push(item[2].trim());
      else out.push({ kind: "list", ordered, start: ordered ? Number(item[1]) : 1, items: [item[2].trim()] });
    } else if (last?.kind === "para") last.text += `\n${line}`;
    else out.push({ kind: "para", text: line });
  }
  return out;
}

/** `noted`: the first paragraph is a note about this copy, so the piece itself opens after it */
export function readPiece(content: string, title: string, noted = false): Piece[] {
  // a first line or a heading that is the title again would make the text start over
  const blocks = postBlocks(content).filter((b, i) => !((i === 0 || blockHeading(b)) && repeatsTitle(blockHeading(b)?.text ?? b, title)));
  const levels = headingLevels(blocks);
  const ids = new Set<string>();
  const idFor = (text: string) => {
    const base = bare(plain(inline(text))).split(" ").slice(0, 9).join("-") || "part";
    let id = base;
    for (let n = 2; ids.has(id); n++) id = `${base}-${n}`;
    ids.add(id);
    return id;
  };

  const out: Piece[] = [];
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    const heading = blockHeading(b);
    const film = b.match(YOUTUBE);
    const quote = quotation(blocks, i);
    if (heading) out.push({ kind: "heading", level: levels[i] ?? 2, look: heading.look, id: idFor(heading.text), text: heading.text });
    else if (film) out.push({ kind: "film", id: film[1], caption: film[2] });
    else if (/^(\.\.\.|…|-{3,}|\*{3,})$/.test(b)) out.push({ kind: "pause" });
    else if (quote) {
      out.push({ kind: "quote", paras: quote.paras, by: quote.by });
      i += quote.used - 1;
    } else if (b.startsWith(">")) {
      const said = b.replace(/^>\s?/gm, "");
      const by = said.match(SAID_BY);
      out.push({ kind: "quote", paras: [by ? said.slice(0, by.index) : said], by: by?.[1] });
    } else if (OURS.test(b)) out.push({ kind: "para", text: b.match(OURS)![1], opens: "note" });
    else if (isTable(b)) out.push({ kind: "table", rows: b.split("\n").filter((r) => r.trim()).map((r) => r.split(/[|\t]/).map((c) => c.trim())) });
    else out.push(...linesAndLists(b));
  }

  // a piece opens with a drop cap when its first paragraph is tall enough to hold one, else with a larger
  // first line (a slanted note about the piece itself is not its opening)
  if (noted && out[0]?.kind === "para") out[0].opens = "note";
  const first = out.find((p) => p.kind === "para" && !p.opens && !p.text.startsWith("_"));
  if (first?.kind === "para" && out.indexOf(first) < 3) first.opens = plain(inline(first.text)).length >= 130 ? "cap" : "line";
  return out;
}
