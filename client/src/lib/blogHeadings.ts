/*
 * Headings inside a blog post's text. The posts are data, written in a loose
 * markdown: "# " and "## " for big headings, "### ", a bold-only line, or a
 * short title-case line for smaller ones. How a heading looks comes from how
 * it was written; its level (h2, h3) comes from its place in the outline, so
 * a page never jumps from the post's h1 straight to an h3.
 */

export type HeadingLook = "major" | "minor" | "bold";
export interface BlockHeading {
  /** 2 for "#" and "##", 3 for everything smaller */
  rank: 2 | 3;
  look: HeadingLook;
  text: string;
}

/** Short lines that don't end with punctuation and are followed by longer content read as headings. */
export function isLikelyHeading(text: string, nextBlock?: string): boolean {
  const stripped = text.replace(/[^a-zA-Z0-9\s]/g, "").trim();
  if (!stripped) return false;
  const noPunctEnd = !/[.!,;:\)\]]$/.test(text.trim());
  const isShort = stripped.length < 80;
  const hasCapitalStart = /^[A-Z]/.test(stripped);
  const isNotSingleWord = stripped.split(/\s+/).length >= 2 || stripped.length > 15;
  const nextIsLonger = nextBlock ? nextBlock.trim().length > text.trim().length * 1.5 : true;
  // title case: most words capitalized
  const words = stripped.split(/\s+/);
  const capWords = words.filter((w) => /^[A-Z]/.test(w)).length;
  const isTitleCase = capWords >= Math.ceil(words.length * 0.5);
  return isShort && noPunctEnd && hasCapitalStart && (isTitleCase || isNotSingleWord) && nextIsLonger;
}

const YOUTUBE = /^\[youtube:([a-zA-Z0-9_-]+)\](?:\s*(.+))?$/;
const isTable = (b: string) => b.includes("\n") && b.split("\n").every((l) => l.includes("|") || l.includes("\t") || l.trim() === "");

/** The heading a block of a post is, if it is one (the same checks, in the same order, the post's renderer makes). */
export function blockHeading(block: string, nextBlock?: string): BlockHeading | null {
  const t = block.trim();
  if (t.startsWith("### ")) return { rank: 3, look: "minor", text: t.replace(/^### /, "") };
  if (t.startsWith("## ")) return { rank: 2, look: "major", text: t.replace(/^## /, "") };
  if (t.startsWith("# ")) return { rank: 2, look: "major", text: t.replace(/^# /, "") };
  if (YOUTUBE.test(t) || t.startsWith(">") || t.startsWith('"')) return null;
  if (/^\*\*[^*]+\*\*$/.test(t)) return { rank: 3, look: "bold", text: t.replace(/\*\*/g, "") };
  if (isTable(t)) return null;
  if (!t.includes("\n") && isLikelyHeading(t, nextBlock)) return { rank: 3, look: "minor", text: t };
  return null;
}

/** A post's text in blocks, as the renderer splits it. */
export const postBlocks = (content: string) => content.split("\n\n").filter((b) => b.trim());

/**
 * The level of each block's heading (null for a block that isn't one), under the page's h1:
 * the ranks a post uses map to h2, h3 in order, and no heading is ever more than one level below the one before.
 */
export function headingLevels(blocks: string[]): Array<2 | 3 | null> {
  const heads = blocks.map((b, i) => blockHeading(b, blocks[i + 1]));
  const ranks = Array.from(new Set(heads.flatMap((h) => (h ? [h.rank] : [])))).sort();
  let prev = 1;
  return heads.map((h) => {
    if (!h) return null;
    const level = Math.min(2 + ranks.indexOf(h.rank), prev + 1) as 2 | 3;
    prev = level;
    return level;
  });
}
