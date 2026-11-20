// The package lint (WP 1.6b), in code, against the platform's profile
// (shared/platforms.ts) and the lane's rules. One linter for what the
// package run writes and for every edit Rye makes in the review room.
//
//   errors  what a package may not say or exceed: a length (YouTube's
//           description in bytes), a forbidden title character, too many
//           hashtags, an em-dash, the search phrase missing from the first 50
//           characters (search lanes), and Divine Union's refusals
//           (lintPackageFields in shared/kayfabe.ts: a word that names the
//           joke, Rye's real identity, a first comment that sells). The run
//           retries once with them, then trimPackage() fixes them in code.
//   flags   notes for Rye that block nothing (CLAUDE.md rule 1): a plausible
//           price, a health claim, and what the trim changed.
import { DEFAULT_PRICE_FLOOR_USD } from "../../shared/absurdity.ts";
import type { Flag } from "../../shared/flags.ts";
import { TRIGGERS, dropSentences, dropTellSentences, hasTell, isBroken, lintPackageFields, noEmDash, sells } from "../../shared/kayfabe.ts";
import type { Lane } from "../../shared/lanes.ts";
import { PROFILES, textLength, type PlatformId, type PlatformProfile } from "../../shared/platforms.ts";
import { chaptersBlock, type PackageChapter } from "./chapters.ts";

/** What a package says, per platform. title and first_comment are null where the platform has none. */
export type PackageText = {
  title: string | null;
  description: string;
  hashtags: string[];
  first_comment: string | null;
  alt_text: string | null;
};
export const TEXT_FIELDS = ["title", "description", "hashtags", "first_comment", "alt_text"] as const satisfies readonly (keyof PackageText)[];
export type TextField = (typeof TEXT_FIELDS)[number];

/** Lanes whose titles are written for search: the search phrase leads (SEEDS merged into Regen Civics, 2026-11-17). */
export const SEARCH_LANES: readonly string[] = ["regen-civics"];
/** The search phrase sits inside this many characters of the title (or the caption where there is none). */
export const SEARCH_PREFIX_CHARS = 50;
/** The flag triggers a sincere lane's packages are scanned for, when its bible opts into them. */
const SINCERE_TEXT_FLAGS: readonly Flag[] = ["health_claim", "financial_instruction"];

export type LintContext = {
  lane: Lane;
  platform: PlatformId;
  /** The phrase a search lane's piece is found by, or null. */
  searchPhrase: string | null;
  /** The long-form chapters written into the description. */
  chapters?: readonly PackageChapter[];
  priceFloorUsd?: number;
  /** Divine Union: the hosts its real-offers.md lists (realOfferLinks). None: no link anywhere. */
  allowedLinks?: readonly string[];
  /** A sincere lane's flag triggers from its bible (flagTriggersFor). */
  flagTriggers?: readonly Flag[];
};

export type LintCode = "too_long" | "forbidden_char" | "too_many_hashtags" | "bad_hashtag" | "em_dash" | "search_phrase" | "no_field" | "kayfabe";
/** A text field, or the chapters block (linted as its own field: WP 1.6b review). */
export type LintField = TextField | "chapters";
export type LintIssue = { code: LintCode; field: LintField; message: string };
export type LintResult = { errors: LintIssue[]; flags: string[] };

/** The lint entry prefixes a re-lint replaces (the room's and this station's). */
export const LINT_ENTRY_PREFIXES = ["price_too_plausible:", "health_claim:", "financial_instruction:", "lint:"] as const;

const HASHTAG = /^#[\p{L}\p{N}_]+$/u;

/** How many hashtags a platform takes: what it shows (YouTube's 3), else its maximum. */
export const hashtagLimit = (p: PlatformProfile): number | null => p.text.hashtags.shown ?? p.text.hashtags.max;

/** The hashtags written into a caption ("Planting day #garden"): they count toward the platform's limit too. */
export const hashtagsIn = (text: string): string[] => [...text.matchAll(/(?<![\p{L}\p{N}_#])#[\p{L}\p{N}_]+/gu)].map((m) => m[0]);

/** "#aura #ministry". */
export const hashtagLine = (tags: readonly string[]): string => tags.join(" ");

/** The caption as posted: the description, the chapters, the hashtags, a blank line between. */
export function postText(text: Pick<PackageText, "description" | "hashtags">, chapters: readonly PackageChapter[] = []): string {
  return [text.description.trim(), chaptersBlock(chapters), hashtagLine(text.hashtags)].filter((s) => s !== "").join("\n\n");
}

const where = (f: LintField): string => `the ${f.replace(/_/g, " ")}`;
const lower = (s: string): string => s.toLowerCase().replace(/\s+/g, " ");

/** The fields as viewers read them, by field, for the word checks (hashtags as one line, the chapters as their block). */
export function readable(text: PackageText, chapters: readonly PackageChapter[] = []): Partial<Record<LintField, string>> {
  const out: Partial<Record<LintField, string>> = { description: text.description };
  if (chapters.length) out.chapters = chapters.map((c) => c.title).join("\n");
  if (text.title !== null) out.title = text.title;
  if (text.hashtags.length) out.hashtags = hashtagLine(text.hashtags);
  if (text.first_comment !== null) out.first_comment = text.first_comment;
  if (text.alt_text !== null) out.alt_text = text.alt_text;
  return out;
}

export function lintPackage(text: PackageText, ctx: LintContext): LintResult {
  const p = PROFILES[ctx.platform];
  const errors: LintIssue[] = [];
  const flags: string[] = [];
  const err = (code: LintCode, field: LintField, message: string) => errors.push({ code, field, message });
  const unit = p.text.descriptionUnit;

  // Lengths, as the platform counts them.
  if (text.title !== null) {
    if (p.text.titleMax === null) err("no_field", "title", `${p.label} has no title`);
    // An empty title is a missing one (WP 1.6b review): the run retries, then the trim fills it.
    else if (text.title.trim() === "") err("no_field", "title", "the title is empty");
    else if (textLength(text.title, "chars") > p.text.titleMax) err("too_long", "title", `the title is ${textLength(text.title, "chars")} characters, over ${p.label}'s ${p.text.titleMax}`);
    for (const c of p.text.titleForbidden) if (text.title.includes(c)) err("forbidden_char", "title", `the title has "${c}", which ${p.label} refuses`);
  } else if (p.text.titleMax !== null) {
    err("no_field", "title", `${p.label} needs a title`);
  }
  if (p.text.descriptionMax > 0 && text.description.trim() === "") err("no_field", "description", "the caption is empty");
  for (const c of p.text.descriptionForbidden ?? []) {
    if (text.description.includes(c)) err("forbidden_char", "description", `the caption has "${c}", which ${p.label} refuses`);
    if ((ctx.chapters ?? []).some((ch) => ch.title.includes(c))) err("forbidden_char", "chapters", `a chapter has "${c}", which ${p.label} refuses`);
  }
  const posted = postText(text, ctx.chapters);
  const len = textLength(posted, unit);
  if (len > p.text.descriptionMax) {
    err("too_long", "description", `the caption with its chapters and hashtags is ${len} ${unit === "bytes" ? "bytes" : "characters"}, over ${p.label}'s ${p.text.descriptionMax}`);
  }
  if (text.first_comment !== null) {
    if (!p.text.firstComment.supported) err("no_field", "first_comment", `${p.label} takes no first comment`);
    else if (textLength(text.first_comment, unit) > p.text.descriptionMax) err("too_long", "first_comment", `the first comment is over ${p.label}'s ${p.text.descriptionMax}`);
  }

  // Hashtags.
  const limit = hashtagLimit(p);
  const inline = hashtagsIn(text.description).length;
  const total = text.hashtags.length + inline;
  if (limit !== null && total > limit) {
    err("too_many_hashtags", text.hashtags.length ? "hashtags" : "description", `${total} hashtags${inline ? ` (${inline} in the caption)` : ""}, over ${p.label}'s ${limit}`);
  }
  for (const tag of text.hashtags) if (!HASHTAG.test(tag)) err("bad_hashtag", "hashtags", `"${tag}" isn't a hashtag`);

  // No em-dash anywhere anyone reads (every lane's voice rule).
  for (const [f, s] of Object.entries(readable(text, ctx.chapters)) as [LintField, string][]) if (s.includes("—")) err("em_dash", f, `${where(f)} has an em-dash`);

  // Search lanes: the phrase people search leads the title (or the caption).
  if (SEARCH_LANES.includes(ctx.lane.id)) {
    const field: TextField = p.text.titleMax !== null ? "title" : "description";
    const lead = field === "title" ? (text.title ?? "") : text.description;
    if (!ctx.searchPhrase?.trim()) err("search_phrase", field, "a search lane's package names its search phrase");
    else if (!lower(lead.slice(0, SEARCH_PREFIX_CHARS)).includes(lower(ctx.searchPhrase.trim()))) {
      err("search_phrase", field, `"${ctx.searchPhrase.trim()}" isn't in the first ${SEARCH_PREFIX_CHARS} characters of ${where(field)}`);
    }
  }

  // The lane's word rules: Divine Union's kayfabe in full; a sincere lane's opted-in flags.
  const words = readable(text, ctx.chapters);
  if (ctx.lane.kayfabe) {
    const k = lintPackageFields(words, { priceFloorUsd: ctx.priceFloorUsd ?? DEFAULT_PRICE_FLOOR_USD, allowedLinks: ctx.allowedLinks ?? [] });
    for (const r of k.refused) err("kayfabe", fieldOf(r), r);
    flags.push(...k.flags);
  } else {
    const on = (ctx.flagTriggers ?? []).filter((f) => SINCERE_TEXT_FLAGS.includes(f));
    for (const t of TRIGGERS.filter((x) => on.includes(x.flag))) {
      for (const [f, s] of Object.entries(words) as [LintField, string][]) {
        const m = t.find(s, { priceFloorUsd: ctx.priceFloorUsd ?? DEFAULT_PRICE_FLOOR_USD });
        if (m) {
          flags.push(`${t.flag}: '${m.match}' in ${where(f)}`);
          break;
        }
      }
    }
  }
  return { errors, flags };
}

/** The field a kayfabe refusal is about ("the first comment names a price" is first_comment). */
function fieldOf(refusal: string): LintField {
  return ([...TEXT_FIELDS, "chapters"] as LintField[]).find((f) => refusal.startsWith(`${where(f)} `)) ?? "description";
}

/**
 * The chapters as a package may carry them: em-dashes to commas and the
 * platform's refused characters out; a chapter that names the joke or Rye
 * (Divine Union) can't be fixed in place, so the piece gets no chapters, and
 * a note says so.
 */
export function cleanChapters(chapters: readonly PackageChapter[], lane: Lane, platform: PlatformId): { chapters: PackageChapter[]; note: string | null } {
  if (lane.kayfabe && chapters.some((c) => hasTell(c.title))) return { chapters: [], note: "lint: trimmed the chapters: one named the joke or Rye, so there are none" };
  if (lane.kayfabe && chapters.some((c) => sells(c.title))) return { chapters: [], note: "lint: trimmed the chapters: one sold something, so there are none" };
  const refused = PROFILES[platform].text.descriptionForbidden ?? [];
  let changed = false;
  const out = chapters.map((c) => {
    let title = noEmDash(c.title);
    for (const ch of refused) title = title.split(ch).join("");
    title = title.replace(/\s+/g, " ").trim();
    if (title !== c.title) changed = true;
    return { ...c, title };
  });
  if (out.some((c) => isBroken(c.title))) return { chapters: [], note: "lint: trimmed the chapters: a title had nothing left, so there are none" };
  return { chapters: out, note: changed ? "lint: trimmed the chapters: em-dashes and refused characters" : null };
}

/** The longest run of whole words from the start that fits, as the platform counts. */
export function fitWords(s: string, max: number, unit: PlatformProfile["text"]["descriptionUnit"]): string {
  if (textLength(s, unit) <= max) return s;
  const parts = s.split(/(\s+)/);
  let out = "";
  for (const part of parts) {
    if (textLength(out + part, unit) > max) break;
    out += part;
  }
  out = out.trimEnd().replace(/[,;:\s]+$/, "");
  // One word longer than the whole limit: cut inside it.
  if (out === "") for (const ch of s) {
    if (textLength(out + ch, unit) > max) break;
    out += ch;
  }
  return out;
}

/** The caption's first sentence or line: a title's fallback. */
const firstLine = (description: string): string => description.split(/(?<=[.?!])\s|\n/)[0]?.trim() ?? "";

/** Whether lint entries hold an error code couldn't fix (trim notes and flags aren't errors). */
export const hasLintErrors = (entries: readonly string[]): boolean => entries.some((e) => e.startsWith("lint: ") && !e.startsWith("lint: trimmed "));

const SELLING = /^the first comment (?:names a price|asks people to book|names a way to pay|gives contact details|carries a link)/;

/**
 * The last resort after the retry: fixes every error in code and says what
 * it changed, one "lint: trimmed ..." note each, for the card. Never touches
 * a flag: a plausible price stays as written for Rye to decide.
 */
export function trimPackage(text: PackageText, ctx: LintContext): { text: PackageText; notes: string[] } {
  const p = PROFILES[ctx.platform];
  const unit = p.text.descriptionUnit;
  const t: PackageText = { ...text, hashtags: [...text.hashtags] };
  const notes: string[] = [];
  const note = (s: string) => notes.push(`lint: trimmed ${s}`);
  const first = lintPackage(t, ctx).errors;
  if (first.length === 0) return { text: t, notes };

  // Words the lane can't say come out first, a whole sentence at a time, so the lengths are measured after.
  if (first.some((e) => e.code === "kayfabe")) {
    if (t.first_comment !== null && first.some((e) => SELLING.test(e.message))) {
      t.first_comment = null;
      note("the first comment: it sold something (Divine Union sells nothing)");
    }
    if (hasTell(t.description)) {
      t.description = dropTellSentences(t.description);
      note("the caption: a sentence that named the joke or Rye");
    }
    // Red-team H1: Divine Union sells nothing in any field, so a sentence that books, takes payment or links goes whole.
    const sold = (s: string) => sells(s, { allowedLinks: ctx.allowedLinks ?? [] });
    if (sold(t.description)) {
      t.description = dropSentences(t.description, sold);
      note("the caption: a sentence that sold something (Divine Union sells nothing)");
    }
    if (t.title !== null && (hasTell(t.title) || sold(t.title))) {
      const told = hasTell(t.title);
      const kept = dropSentences(t.title, (s) => hasTell(s) || sold(s));
      // Nothing readable left: the caption's first line, itself clean, is the title.
      t.title = isBroken(kept) ? firstLine(t.description) : kept;
      const why = told ? "named the joke or Rye" : "sold something";
      note(isBroken(kept) ? `the title: it ${why}, so it is the caption's first line` : `the title: a phrase that ${why}`);
    }
    for (const f of ["first_comment", "alt_text"] as const) {
      const v = t[f];
      if (v === null || !(hasTell(v) || sold(v))) continue;
      const told = hasTell(v);
      const kept = dropSentences(v, (s) => hasTell(s) || sold(s));
      t[f] = isBroken(kept) ? null : kept;
      note(`${where(f)}: ${isBroken(kept) ? `nothing left once ${told ? "the joke or Rye was" : "what it sold was"} out` : `a sentence that ${told ? "named the joke or Rye" : "sold something"}`}`);
    }
    const kept = t.hashtags.filter((h) => !hasTell(h) && !sold(h));
    if (kept.length !== t.hashtags.length) {
      t.hashtags = kept;
      note("the hashtags: a tag that names the joke or Rye's real identity, or sold something");
    }
  }
  for (const f of ["title", "description", "first_comment", "alt_text"] as const) {
    const v = t[f];
    if (v !== null && v.includes("—")) {
      t[f] = noEmDash(v) as never;
      note(`${where(f)}: em-dashes to commas`);
    }
  }
  if (p.text.titleMax === null && t.title !== null) {
    t.title = null;
    note(`the title: ${p.label} has none`);
  }
  if (!p.text.firstComment.supported && t.first_comment !== null) {
    t.first_comment = null;
    note(`the first comment: ${p.label} takes none`);
  }
  t.hashtags = t.hashtags.filter((h) => HASHTAG.test(h));
  const limit = hashtagLimit(p);
  const inline = () => hashtagsIn(t.description).length;
  if (limit !== null && t.hashtags.length + inline() > limit) {
    t.hashtags = t.hashtags.slice(0, Math.max(0, limit - inline()));
    // The caption's own tags past the limit become plain words, last first, so the sentence still reads.
    while (inline() > limit) {
      const last = [...t.description.matchAll(/(?<![\p{L}\p{N}_#])#(?=[\p{L}\p{N}_])/gu)].at(-1)!;
      t.description = t.description.slice(0, last.index) + t.description.slice(last.index + 1);
    }
    note(`the hashtags to ${p.label}'s ${limit}, the caption's included`);
  }
  for (const c of p.text.descriptionForbidden ?? []) {
    if (!t.description.includes(c)) continue;
    t.description = t.description.split(c).join("").replace(/[ \t]{2,}/g, " ").trim();
    note(`the caption: characters ${p.label} refuses`);
  }
  if (t.title !== null && t.title.trim() === "" && p.text.titleMax !== null) t.title = null;
  if (t.title !== null) {
    let title = t.title;
    for (const c of p.text.titleForbidden) title = title.split(c).join("");
    if (title !== t.title) note(`the title: characters ${p.label} refuses`);
    // A search lane's title leads with its phrase.
    if (SEARCH_LANES.includes(ctx.lane.id) && ctx.searchPhrase?.trim() && first.some((e) => e.code === "search_phrase" && e.field === "title")) {
      title = `${ctx.searchPhrase.trim()}: ${title}`;
      note("the title: the search phrase put first");
    }
    if (p.text.titleMax !== null && textLength(title, "chars") > p.text.titleMax) {
      title = fitWords(title, p.text.titleMax, "chars");
      note(`the title to ${p.text.titleMax} characters`);
    }
    t.title = title;
  } else if (p.text.titleMax !== null) {
    t.title = fitWords(firstLine(t.description), p.text.titleMax, "chars");
    note("the title: taken from the caption's first line");
  }
  if (SEARCH_LANES.includes(ctx.lane.id) && p.text.titleMax === null && ctx.searchPhrase?.trim() && first.some((e) => e.code === "search_phrase" && e.field === "description")) {
    t.description = `${ctx.searchPhrase.trim()}: ${t.description}`;
    note("the caption: the search phrase put first");
  }
  // The caption fits with its chapters and hashtags; the hashtags go before the words do.
  const extras = (tags: readonly string[]) => textLength(postText({ description: "", hashtags: [...tags] }, ctx.chapters), unit);
  while (t.hashtags.length && extras(t.hashtags) > p.text.descriptionMax) t.hashtags.pop();
  if (textLength(postText(t, ctx.chapters), unit) > p.text.descriptionMax) {
    const room = Math.max(0, p.text.descriptionMax - extras(t.hashtags) - (extras(t.hashtags) > 0 ? textLength("\n\n", unit) : 0));
    t.description = fitWords(t.description, room, unit);
    note(`the caption to ${p.text.descriptionMax} ${unit === "bytes" ? "bytes" : "characters"} with its chapters and hashtags`);
  }
  if (t.first_comment !== null && textLength(t.first_comment, unit) > p.text.descriptionMax) {
    t.first_comment = fitWords(t.first_comment, p.text.descriptionMax, unit);
    note("the first comment to fit");
  }
  const left = lintPackage(t, ctx).errors;
  for (const e of left) notes.push(`lint: ${e.message}`);
  return { text: t, notes };
}

/**
 * The package's lint entries, as stored and shown on the card: the flags,
 * then any error code couldn't fix. Empty is lint-clean.
 */
export function lintEntries(text: PackageText, ctx: LintContext): string[] {
  const r = lintPackage(text, ctx);
  return [...r.flags, ...r.errors.map((e) => `lint: ${e.message}`)];
}
