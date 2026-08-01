/*
 * Re-derive docs/BOOK-MANUSCRIPT.md from the Google Doc, which is the real
 * source: it keeps Rye's paragraph breaks and em-dashes, and it holds three
 * chapters the old PDF extraction lost (Massage, Walk to Community Center,
 * Workout and Build).
 *
 * Input:  .cache/book-doc.md  (Drive export of the doc)
 * Output: docs/BOOK-MANUSCRIPT.md (complete edition rewritten, children's
 *         edition appendix carried over untouched)
 */
import { readFileSync, writeFileSync } from "node:fs";

const doc = readFileSync(".cache/book-doc.md", "utf8");

/* Headings the Drive export glued onto the end of the previous paragraph. */
const GLUED_HEADINGS = [
  "Stepping into the Food Forest",
  "Journey to the Center",
];

/* Front matter and dream stubs: not chapters. */
const SKIP = /^(A Day in The Life|A Day in the Life of a "ReGen|Scene Settings|POV:|Date:|The Dream World|Dream 2)/i;

function clean(text) {
  return text
    .replace(/\\([!_*&#.\-])/g, "$1") // markdown escapes from the export
    .replace(/\*\*/g, "")
    .replace(/^\s*[-•]\s+/gm, "• ")
    .replace(/-{3,}/g, "\n\n") // "-----Free Audiobook" style separators
    .replace(/ /g, " ");
}

/* Split the doc into { title, body } chapters at "## " headings. */
const lines = doc.split("\n");
const raw = [];
let current = null;
for (const line of lines) {
  const h = line.match(/^#{1,3}\s+(.*)$/);
  if (h) {
    const title = clean(h[1]).trim();
    if (!title) continue;
    if (current) raw.push(current);
    current = { title, body: [] };
  } else if (current) {
    current.body.push(line);
  }
}
if (current) raw.push(current);

/* Pull the glued sub-headings back out into their own chapters. */
const chapters = [];
for (const ch of raw) {
  if (SKIP.test(ch.title)) {
    // Keep the Prelude's scene-setting prose attached to the Prelude.
    if (chapters.length && /^(Scene Settings|POV:|Date:)/i.test(ch.title)) {
      chapters[chapters.length - 1].body.push("", ...ch.body);
    }
    continue;
  }
  let cur = { title: ch.title, body: [] };
  for (const line of ch.body) {
    const hit = GLUED_HEADINGS.find((g) => line.includes(g));
    if (hit) {
      const [before, after] = line.split(hit);
      if (before.trim()) cur.body.push(before.trim());
      chapters.push(cur);
      cur = { title: hit, body: after.trim() ? [after.trim()] : [] };
    } else {
      cur.body.push(line);
    }
  }
  chapters.push(cur);
}

/* Turn each chapter body into real paragraphs. */
function paragraphs(body) {
  return clean(body.join("\n"))
    .split(/\n\s*\n/)
    .map((p) => p.replace(/[ \t]+/g, " ").replace(/\n/g, " ").trim())
    .filter((p) => p && p !== "•");
}

/* Times, taken from the heading where present, implied where the manuscript
 * never states one. */
const IMPLIED = {
  "Stepping into the Food Forest": "0630",
  "Journey to the Center": "1100",
};
function hourOf(title) {
  const m = title.match(/^(\d{4})/);
  if (m) return m[1];
  return IMPLIED[title] ?? null;
}

const built = chapters
  .map((ch) => ({ title: ch.title, hour: hourOf(ch.title), paras: paragraphs(ch.body) }))
  .filter((ch) => ch.paras.length);

/* Preserve the children's edition appendix from the existing manuscript. */
const existing = readFileSync("docs/BOOK-MANUSCRIPT.md", "utf8");
const appendixAt = existing.indexOf("# Appendix: Children's Edition");
const appendix = appendixAt === -1 ? "" : existing.slice(appendixAt);

const out = [];
out.push(`# Book Manuscript: A Day in the Life of a ReGen NeighborGood

> Single source of truth for the book and the on-site reader.
> Re-derived from Rye's Google Doc by scripts/derive-manuscript.mjs, which
> preserves his paragraph breaks and em-dashes. The earlier version was
> extracted from the Manus PDFs and had lost both, along with three whole
> chapters (Massage, Walk to Community Center, Workout and Build).
>
> Rye edits here. Re-run scripts/build-book-data.mjs afterwards to update
> the site reader.

---
`);

out.push(`\n## Spread 1: A Day in the Life of a ReGen NeighborGood\n`);
out.push(`<!-- front matter\nhour: n/a\ncolor-script: (title page)\neditions: complete + children's\n-->\n`);
out.push(`**Complete edition**\n`);
out.push(`Written by Rieki Cordon.\n`);

built.forEach((ch, i) => {
  out.push(`\n## Spread ${i + 2}: ${ch.title}\n`);
  out.push(`<!-- front matter`);
  out.push(`hour: ${ch.hour ?? "n/a"}`);
  out.push(`color-script: ${ch.hour ? "(grade to this hour)" : "(interstitial)"}`);
  out.push(`editions: complete`);
  out.push(`-->\n`);
  out.push(`**Complete edition**\n`);
  out.push(ch.paras.join("\n\n"));
  out.push("");
});

out.push(`\n---\n`);
out.push(appendix);

writeFileSync("docs/BOOK-MANUSCRIPT.md", out.join("\n"));

const words = built.reduce((n, c) => n + c.paras.join(" ").split(/\s+/).length, 0);
const paraCount = built.reduce((n, c) => n + c.paras.length, 0);
console.log(`chapters: ${built.length + 1}`);
console.log(`paragraphs: ${paraCount}  (avg ${Math.round(words / paraCount)} words each)`);
console.log(`words: ${words}`);
built.forEach((c, i) =>
  console.log(`  ${String(i + 2).padStart(2)}  ${String(c.hour ?? "-").padEnd(5)} ${c.title.slice(0, 52)}  [${c.paras.length}p]`)
);
