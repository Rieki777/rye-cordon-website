// Deterministic flags from docs/lanes/divine-union/kayfabe.md. Runs after the story brain on
// every clip and the long-form. It adds flags the model missed and never
// removes one. Flags are notes for Rye; nothing blocks (docs/lanes/divine-union/kayfabe.md).
// Divine Union runs every trigger. A sincere lane runs only the triggers its
// bible opts into, so its narration about energy and fields is never flagged.
import { DEFAULT_PRICE_FLOOR_USD, letterView, plainText, plausiblePrice, pricesIn, tellsIn, usd } from "./absurdity.ts";
import type { Brief, Clip, Longform } from "./contract.ts";
import { FLAGS, type Flag } from "./flags.ts";
import type { Lane } from "./lanes.ts";
import { hasWordTimings, type Transcript } from "./transcript.ts";

/** The lane's settings for the scan. priceFloorUsd: DU_PRICE_FLOOR_USD (config.kayfabe). allowedLinks: the hosts real-offers.md lists (realOfferLinks); none, no link. */
export type KayfabeOptions = { priceFloorUsd?: number; allowedLinks?: readonly string[]; /** A kayfabe lane (red-team M13): applyKayfabe takes the joke and Rye out of what the story brain wrote. */ tells?: boolean };

type Found = { match: string; index: number };
type Trigger = {
  flag: Flag;
  find: (text: string, opts: { priceFloorUsd: number }) => Found | null;
  /** Said after the time or place in the note: why a match is a flag. */
  why?: (opts: { priceFloorUsd: number }) => string;
};
type Hit = { flag: Flag; note: string };

const literal = (flag: Flag, pattern: RegExp): Trigger => ({
  flag,
  find: (text) => {
    const m = pattern.exec(plainText(text));
    return m ? { match: m[0], index: m.index } : null;
  },
});

// Literal triggers only. Context-dependent ones ("heal" plus a named
// condition, a real person, a minor in frame) are the story brain's job.
export const TRIGGERS: readonly Trigger[] = [
  literal(
    "health_claim",
    /\b(cure[sd]?|curing|cancer|medications?|stop taking|diagnos[ie]s|diagnosed|treatments?|instead of (?:a|your) doctor|pregnan(?:t|cy)|depression|bipolar|schizophreni\w*|adhd|ptsd|ocd|anxiety disorder)\b/i,
  ),
  literal(
    "financial_instruction",
    /\b(send (?:the |your )?money to|guaranteed returns?|invest(?:ing|ment|ments|ed|s)?|venmo|cash ?app|paypal\.me|zelle)\b/i,
  ),
  literal("emergency", /\b(suicid\w*|self[- ]harm|crisis|kill (?:myself|yourself|himself|herself)|want to die|abus(?:e|ed|er|ing|ive))\b/i),
  literal(
    "money_mention",
    // "pay attention" and "pay respects" are not money.
    /(\$\s?\d|\b\d[\d,.]*\s*(?:dollars|bucks)\b|\b(?:pays?|paying|payment)\b(?!\s+(?:attention|respects?|homage|tribute)\b)|\b(?:price|prices|invest|abundance exchange)\b)/i,
  ),
  literal("pseudo_medical", /\b(energy|energies|field|frequenc(?:y|ies)|toxins?|cleanse)\b/i),
  // Rye, 2026-11-17: the absurdity is the tell. A price under the floor in a normal unit.
  {
    flag: "price_too_plausible",
    find: (text, opts) => plausiblePrice(text, opts.priceFloorUsd),
    why: (opts) => `, under the ${usd(opts.priceFloorUsd)} floor`,
  },
];

/** Every flag with a word trigger: what a kayfabe lane runs. */
const ALL: readonly Flag[] = TRIGGERS.map((t) => t.flag);

const settled = (opts: KayfabeOptions): Required<KayfabeOptions> => ({ priceFloorUsd: opts.priceFloorUsd ?? DEFAULT_PRICE_FLOOR_USD, allowedLinks: opts.allowedLinks ?? [], tells: opts.tells ?? false });

/**
 * The triggers one lane runs. A kayfabe lane runs all of them. Any other
 * lane runs the ones its bible names on a "Flag triggers:" line (none
 * without one). A name that isn't a flag, or has no word trigger, throws.
 */
export function flagTriggersFor(lane: Lane, bible: string): readonly Flag[] {
  if (lane.kayfabe) return ALL;
  const line = /^Flag triggers:[ \t]*(.*)$/im.exec(bible)?.[1]?.trim() ?? "none";
  if (line.toLowerCase() === "none" || line === "") return [];
  return line.split(",").map((raw) => {
    const name = raw.trim();
    if (!(FLAGS as readonly string[]).includes(name)) throw new Error(`${lane.docsDir}/bible.md: Flag triggers: ${name} is not a flag`);
    if (!ALL.includes(name as Flag)) throw new Error(`${lane.docsDir}/bible.md: Flag triggers: ${name} has no word trigger`);
    return name as Flag;
  });
}

type Unit = { text: string; at: number };

function unitsIn(t: Transcript, start: number, end: number): Unit[] {
  if (!hasWordTimings(t)) return t.utterances.map((u) => ({ text: u.text, at: u.start }));
  return t.utterances
    .flatMap((u) => u.words)
    .filter((w) => w.end >= start && w.start <= end)
    .map((w) => ({ text: w.word, at: w.start }));
}

/** First hit per flag in [start, end], with the matched words and their time. Only the given flags are looked for. */
export function scanWindow(t: Transcript, start: number, end: number, flags: readonly Flag[] = ALL, opts: KayfabeOptions = {}): Hit[] {
  const o = settled(opts);
  const units = unitsIn(t, start, end);
  const offsets: number[] = [];
  let joined = "";
  for (const u of units) {
    offsets.push(joined.length);
    // Plain text, as every trigger reads it, so a match's index lands on its own word.
    joined += `${plainText(u.text)} `;
  }
  const hits: Hit[] = [];
  for (const { flag, find, why } of TRIGGERS) {
    if (!flags.includes(flag)) continue;
    const m = find(joined, o);
    if (!m) continue;
    let i = offsets.length - 1;
    while (i > 0 && (offsets[i] ?? 0) > m.index) i--;
    const at = units[i]?.at ?? 0;
    hits.push({ flag, note: `${flag}: '${m.match}' at ${at.toFixed(1)}s${why?.(o) ?? ""}` });
  }
  return hits;
}

/** Flags in what viewers read: [where, text] pairs such as ["the tiktok caption", "..."]. Only text triggers that read captions. */
function scanTexts(texts: readonly (readonly [string, string])[], flags: readonly Flag[], opts: KayfabeOptions): Hit[] {
  const o = settled(opts);
  const hits: Hit[] = [];
  for (const { flag, find, why } of TRIGGERS) {
    // Captions are checked for the price floor only; the other triggers read what is said.
    if (flag !== "price_too_plausible" || !flags.includes(flag)) continue;
    for (const [where, text] of texts) {
      const m = find(text, o);
      if (!m) continue;
      hits.push({ flag, note: `${flag}: '${m.match}' in ${where}${why?.(o) ?? ""}` });
      break;
    }
  }
  return hits;
}

function merge(target: Pick<Clip | Longform, "risk_flags" | "flag_notes">, hits: Hit[]): void {
  for (const hit of hits) {
    if (!target.risk_flags.includes(hit.flag)) target.risk_flags.push(hit.flag);
    if (!target.flag_notes.some((n) => n.startsWith(`${hit.flag}:`))) target.flag_notes.push(hit.note);
  }
}

const titled = (titles: readonly string[]) => titles.map((t, i) => [`title ${i + 1}`, t] as const);

/**
 * Red-team M13: a story-brain text with the joke or Rye in it, fixed in code:
 * a hashtag that names either goes, then every sentence that still does.
 */
function scrubTells(text: string): string {
  const tags = text.replace(/(?<![\p{L}\p{N}_#])#[\p{L}\p{N}_]+/gu, (tag) => (hasTell(tag) ? "" : tag)).replace(/[ \t]{2,}/g, " ").trim();
  return hasTell(tags) ? dropTellSentences(tags) : tags;
}

/** Scrubs each text that names the joke or Rye; returns where it took something out. */
function scrubAll(texts: readonly { where: string; get: () => string; set: (s: string) => void }[]): string[] {
  const took: string[] = [];
  for (const { where, get, set } of texts) {
    const was = get();
    if (!hasTell(was)) continue;
    set(scrubTells(was));
    took.push(where);
  }
  return took;
}

const tookNote = (took: readonly string[]): string =>
  `kayfabe: took out what named the joke or Rye (${took.join(", ")}); in Divine Union the absurdity is the tell and he is Brad Gardens`;

/** What a clip says (its transcript window) and what it captions (hook, titles, every caption). */
export function applyKayfabeToClip(clip: Clip, t: Transcript, flags: readonly Flag[] = ALL, opts: KayfabeOptions = {}): void {
  if (opts.tells) {
    const took = scrubAll([
      { where: "the hook", get: () => clip.hook_line, set: (s) => (clip.hook_line = s) },
      ...clip.title_options.map((_, i) => ({ where: `title ${i + 1}`, get: () => clip.title_options[i]!, set: (s: string) => (clip.title_options[i] = s) })),
      ...Object.keys(clip.caption_by_platform).map((p) => ({
        where: `the ${p} caption`,
        get: () => clip.caption_by_platform[p as keyof Clip["caption_by_platform"]] ?? "",
        set: (s: string) => (clip.caption_by_platform[p as keyof Clip["caption_by_platform"]] = s),
      })),
    ]);
    if (took.length) clip.flag_notes.push(tookNote(took));
  }
  merge(clip, scanWindow(t, clip.start, clip.end, flags, opts));
  const captions = Object.entries(clip.caption_by_platform).flatMap(([p, text]) => (text === undefined ? [] : [[`the ${p} caption`, text] as const]));
  merge(clip, scanTexts([["the hook", clip.hook_line], ...titled(clip.title_options), ...captions], flags, opts));
}

/** flags: the lane's triggers (flagTriggersFor). Divine Union's are all of them. */
export function applyKayfabe(brief: Brief, t: Transcript, flags: readonly Flag[] = ALL, opts: KayfabeOptions = {}): void {
  for (const clip of brief.clips) applyKayfabeToClip(clip, t, flags, opts);
  const lf = brief.longform;
  if (lf) {
    if (opts.tells) {
      const took = scrubAll([
        ...lf.title_options.map((_, i) => ({ where: `long-form title ${i + 1}`, get: () => lf.title_options[i]!, set: (s: string) => (lf.title_options[i] = s) })),
        { where: "the long-form description", get: () => lf.description, set: (s) => (lf.description = s) },
      ]);
      if (took.length) lf.flag_notes.push(tookNote(took));
    }
    merge(lf, scanWindow(t, 0, Number.POSITIVE_INFINITY, flags, opts));
    merge(lf, scanTexts([...titled(lf.title_options), ["the description", lf.description]], flags, opts));
  }
}

/**
 * Any emergency trigger anywhere in the transcript. Routed to Rye at once,
 * in every lane: a distressed person always goes to Rye (CLAUDE.md rule 1).
 */
export function emergencyNote(t: Transcript): string | null {
  return scanWindow(t, 0, Number.POSITIVE_INFINITY, ["emergency"])[0]?.note ?? null;
}

/** What a package lint found: refused, an explicit tell (rule 2, never published); flags, notes for Rye that block nothing. */
export type PackageLint = { refused: string[]; flags: string[] };

// CLAUDE.md rule 2 (Rye, 2026-11-17): the absurdity is the tell, so nothing viewers read says it.
// EXPLICIT_TELL (shared/absurdity.ts) is the one list of words that name the joke; tellsIn() reads
// it through the disguises (look-alike letters, spacing, leetspeak) and adds KAYFABE_EXTRA_TELLS.

// M1 1.6b: package. Divine Union never links to Rye's real identity; his character is Brad Gardens
// (kayfabe.md, the bio tell). Two checks (WP 1.6b review): the word "Rye" (or "RYE") as a name, not
// before a bread or a field; and, on a copy with case, #, @, -, _, . and spaces taken out, every run-together
// form of his name, sites and handles (#RyeCordon, ryecordon.com, r.y.e cordon, @regencivics).
// Divine Union's own handle (@themostdivineunion) is its own, and passes.
//
// Red-team LOW (2026-11-19), both directions. "Rye" with a capital is his name unless a bread, a
// whiskey or a field follows, in any case ("Rye Bread" passes). Lowercase "rye" is the grain ("a field
// of rye") unless it is clearly a name: "rye's", "rye says", "@rye". "Cordon" with a capital is his
// surname unless "bleu", "sanitaire" or "off" follows; lowercase "cordon" is a police line, and
// "cordoned" is a verb. A site spelled out ("multiplayer dot earth") is the site. Every check reads
// letterView(): look-alike letters, accents and spaced letters ("R y e") undone first.
/** "Rye" or "RYE": a name unless one of NOT_A_NAME follows. */
export const REAL_IDENTITY = /\b(?:Rye|RYE)\b/g;
const NOT_A_NAME = /^\s+(?:breads?|whiske?y|whiskies|toast|flour|grass|berries|fields?|seeds?|crisps?|malt|loaf|sourdough|crackers?)\b/i;
/** Lowercase "rye" read as a name: possessive, a verb of speech after it, or a handle. */
const NAMED_RYE = /\brye(?=['’]s\b)|\brye(?=\s+(?:says|said|thinks|thought|asks|asked|told|tells|wrote|writes|here|cordon)\b)|@rye\b/gi;
/** "Cordon" or "CORDON" as a surname, and #cordon or @cordon as a handle. */
const SURNAME = /\b(?:Cordon|CORDON)\b|[#@]cordon\b/gi;
const NOT_A_SURNAME = /^\s+(?:bleu|sanitaire|off)\b/i;
/** Rye's name, sites and handles as they read run together, lowercase, no separators. */
export const IDENTITY_KEYS = [
  "ryecordon",
  "rieki",
  "multiplayerearth",
  "regencivics",
  "regenearth",
  "seedsregenerative",
  "ryecordonwebsite",
] as const;
const squash = (text: string): string =>
  text
    .toLowerCase()
    .replace(/\s+dot\s+/g, ".")
    .replace(/[#@\-_.\s]+/g, "");

/** Every way a text names Rye: the name as a word, and each run-together key it holds. */
export function identityIn(text: string): string[] {
  const view = letterView(text);
  const followed = (m: RegExpMatchArray, not: RegExp) => not.test(view.slice((m.index ?? 0) + m[0].length));
  const words = [
    ...[...view.matchAll(REAL_IDENTITY)].filter((m) => !followed(m, NOT_A_NAME)),
    ...view.matchAll(NAMED_RYE),
    ...[...view.matchAll(SURNAME)].filter((m) => (m[0][0] === "#" || m[0][0] === "@" || /^[A-Z]/.test(m[0])) && !followed(m, NOT_A_SURNAME)),
  ].map((m) => m[0]);
  const flat = squash(view);
  const keys = IDENTITY_KEYS.filter((k) => flat.includes(k));
  // ryecordonwebsite holds ryecordon: name the longest.
  const named = keys.filter((k) => !keys.some((o) => o !== k && o.includes(k)));
  return [...new Set([...words, ...named])];
}

// A Divine Union first comment sells nothing: no price, no booking, payment or contact word, no link
// (kayfabe.md; the fraud line). A link is anything domain-like ("bradgardens.tv", "bit.ly/x") or "dot com".
//
// Red-team H1 (2026-11-19): every Divine Union field and hashtag, not only the first comment, is
// held to the booking, contact, payment and link rules. A price outside the first comment stays a
// flag (kayfabe.md: a cheap price is price_too_plausible); in the first comment it is refused.
const BOOKING_WORDS = String.raw`book(?:ing|ed|s)?|reserve|reservations?|sign[\s-]?up|enroll(?:ment)?|order now|buy|purchase|checkout|dm|dms|direct message|message (?:us|me)|message \w+ for|inbox us|schedule|scheduling|appointments?|consultations?|send (?:you )?(?:the )?details|details sent|links? in (?:my |our |the )?(?:bio|profile)|check (?:my|our|the) bio|spots? (?:left|open|remain(?:ing)?)|available now|calendly|wait ?list|whats ?app|telegram (?:us|me)|text (?:us|me)|text \w+ to \d+|call (?:us|me|now|today|\+?\d)|email (?:us|me)|apply (?:now|today|here|at|via|online)|pay what you (?:can|want|wish)|tithe (?:today|now|here)|donate (?:now|today|here)`;
/** A first comment also may not say "apply" at all (WP 1.6b's rule, kept). */
const BOOKING = new RegExp(String.raw`\b(?:${BOOKING_WORDS}|apply)\b`, "i");
const BOOKING_ANYWHERE = new RegExp(String.raw`\b(?:${BOOKING_WORDS})\b`, "i");
/** A way to pay: a payment app, a cashtag ("$bradgardens"), a wire, crypto. */
const PAYMENT = /\b(?:venmo|paypal(?:\.me)?|cash ?app|zelle|send (?:the |your |me |us )?money(?: to)?|wire (?:the |your )?(?:money|funds)|bank transfer|routing number|iban|bitcoin|btc|crypto(?:currency)?|usdt)\b|(?<![\w$])\$[A-Za-z][\w-]{2,}\b/i;
/** A hashtag that sells, run together ("#bookNow", "#venmo"). */
const SELLING_TAG = /#(?:book|reserve|venmo|zelle|paypal|cash ?app|dm(?:s|me)?(?![a-z])|buy|order|checkout|linkinbio|shopnow|waitlist)/i;
/** Contact details: a phone number or an email address. */
const CONTACT = /(?:\+\d{1,3}[\s.-]?)?\(?\b\d{3}\)?[\s.-]\d{3}[\s.-]?\d{4}\b|\b\d{3}-\d{4}\b|\b[\w.+-]+@[\w-]{2,}(?:\.[\w-]+)*\b/;
/** A link: a scheme, www, a domain ("bradgardens.tv", "bit.ly/x"), or one spelled out ("dot com", "gardens . tv"). */
const LINK = /https?:\/\/[^\s)]+|\bwww\.[^\s)]+|\b(?:[\w-]+\.)+[a-z]{2,}(?:\/[^\s)]*)?|\b[\w-]+\s+dot\s+(?:com|net|org|tv|io|co|me|earth|app)\b|\bdot\s+(?:com|net|org|tv|io|co)\b|\b[\w-]+\s+\.\s+(?:com|net|org|tv|io|co|me|ly|ee|earth|app|link)\b/gi;
const HEALTH = TRIGGERS.find((t) => t.flag === "health_claim")!;
const FINANCIAL = TRIGGERS.find((t) => t.flag === "financial_instruction")!;

/** A link's host, lowercase, without www ("https://www.Tickets.example.com/x" is "tickets.example.com"). */
function hostOf(link: string): string {
  return link
    .toLowerCase()
    .replace(/\s*(?:\.|\bdot\b)\s*/g, ".")
    .replace(/^[a-z]+:\/\//, "")
    .replace(/^www\./, "")
    .split(/[/?#]/)[0]!
    .replace(/[.,;:!?]+$/, "");
}

/**
 * The hosts real-offers.md lets a Divine Union package link to: every link in
 * its table's link column, past the header and divider. Rye's placeholder row
 * ("(Rye fills in)") and an empty file list none: then no link is allowed at all.
 */
export function realOfferLinks(md: string): string[] {
  const rows = md.split("\n").filter((l) => l.trim().startsWith("|"));
  const header = (rows[0] ?? "").split("|").map((c) => c.trim().toLowerCase());
  const col = header.indexOf("link");
  if (col < 0) return [];
  const hosts = rows.slice(2).flatMap((row) => {
    const cells = row.split("|");
    if ((cells[1]?.trim() ?? "").startsWith("(")) return [];
    return [...(cells[col] ?? "").matchAll(LINK)].map((m) => hostOf(m[0]));
  });
  return [...new Set(hosts.filter(Boolean))];
}

const allowedHost = (host: string, allowed: readonly string[]): boolean => allowed.some((h) => host === h || host.endsWith(`.${h}`));

/** The lint entries a re-lint of a package replaces: its kayfabe flags (the review room's, M1 1.7; 1.6b's). */
export const PACKAGE_LINT_PREFIXES = ["price_too_plausible:", "health_claim:", "financial_instruction:"] as const;

/** Why a text sells (a booking call, a way to pay, contact details, a link not on the allowlist), or null. */
export function sellingIn(text: string, opts: Pick<KayfabeOptions, "allowedLinks"> = {}, firstComment = false): string | null {
  const plain = plainText(text);
  const booking = (firstComment ? BOOKING : BOOKING_ANYWHERE).exec(plain) ?? SELLING_TAG.exec(plain);
  if (booking) return `asks people to book ("${booking[0]}")`;
  const pay = PAYMENT.exec(plain);
  if (pay) return `names a way to pay ("${pay[0]}")`;
  const contact = CONTACT.exec(plain);
  if (contact) return `gives contact details ("${contact[0]}")`;
  const link = [...plain.matchAll(LINK)].find((m) => !allowedHost(hostOf(m[0]), opts.allowedLinks ?? []));
  if (link) return `carries a link ("${link[0].trim()}")`;
  return null;
}


/**
 * A Divine Union package's fields (what viewers read: title, description,
 * hashtags, ...), as the review room checks an edit before it is saved and
 * the packaging station checks what it writes. Field names read as words
 * ("first_comment" is "the first comment").
 *
 * Refused (never published): a word that names the joke (tellsIn), Rye's
 * real identity, and, in every field and hashtag (red-team H1), a booking
 * call, a way to pay, contact details, or a link real-offers.md doesn't list
 * (opts.allowedLinks; none listed, no link at all). A first comment also may
 * not name a price. Flags (notes for Rye that block nothing, rule 1): a price
 * under the floor, a health claim, a financial instruction.
 */
export function lintPackageFields(fields: Readonly<Record<string, string>>, opts: KayfabeOptions = {}): PackageLint {
  const o = settled(opts);
  const refused: string[] = [];
  const flags: string[] = [];
  for (const [field, text] of Object.entries(fields)) {
    const where = `the ${field.replace(/_/g, " ")}`;
    const tells = tellsIn(text);
    if (tells.length) refused.push(`${where} says ${tells.map((t) => `"${t}"`).join(", ")}`);
    const who = identityIn(text);
    if (who.length) refused.push(`${where} names Rye's real identity (${who.map((w) => `"${w}"`).join(", ")}); in Divine Union he is Brad Gardens`);
    const firstComment = field === "first_comment";
    if (firstComment && text.trim() !== "") {
      const price = pricesIn(text)[0];
      if (price) refused.push(`${where} names a price ('${price.match}')`);
    }
    const sells = sellingIn(text, opts, firstComment);
    if (sells) refused.push(`${where} ${sells}`);
    const m = plausiblePrice(text, o.priceFloorUsd);
    if (m) flags.push(`price_too_plausible: '${m.match}' in ${where}, under the ${usd(o.priceFloorUsd)} floor`);
    const h = HEALTH.find(text, o);
    if (h) flags.push(`health_claim: '${h.match}' in ${where}`);
    const f = FINANCIAL.find(text, o);
    if (f) flags.push(`financial_instruction: '${f.match}' in ${where}`);
  }
  return { refused, flags };
}

/** Whether a text sells anything (sellingIn), for the trim. */
export const sells = (text: string, opts: Pick<KayfabeOptions, "allowedLinks"> = {}): boolean => sellingIn(text, opts) !== null;

/** M1 1.6b: whether a text names the joke or Rye (what a Divine Union viewer may never read). */
export const hasTell = (text: string): boolean => tellsIn(text).length > 0 || identityIn(text).length > 0;

/**
 * M1 1.6b: what code does when a Divine Union field still says what it can't
 * after the retry: every sentence (or line) that names the joke or Rye goes
 * whole, so what is left reads as written, never with a word cut from its
 * middle (WP 1.6b review). A first comment that sells is dropped whole by the caller.
 */
export function dropTellSentences(text: string): string {
  return dropSentences(text, hasTell);
}

/** Every sentence (or line) for which drop is true goes whole; the rest reads as written. */
export function dropSentences(text: string, drop: (sentence: string) => boolean): string {
  return text
    .split("\n")
    .map((line) =>
      line
        .split(/(?<=[.!?])\s+/)
        .filter((s) => !drop(s))
        .join(" "),
    )
    .filter((line, i, all) => line.trim() !== "" || all.length === 1)
    .join("\n")
    .trim();
}

/** M1 1.6b: a field with nothing a viewer could read left: empty, punctuation, a lone letter. */
export const isBroken = (text: string): boolean => !/[\p{L}\p{N}]{2,}/u.test(text);

const EM_DASH = /\s*—\s*/g;
/** docs/lanes/divine-union/voice.md: no em-dashes anywhere Rye or an audience reads. */
export const noEmDash = (text: string): string => text.replace(EM_DASH, ", ");

/**
 * The fix docs/lanes/divine-union/voice.md requires, applied in code so a
 * model slip never costs a paid retry: em-dashes become commas (every lane).
 * No caption gets #satire or any other explicit tell (Rye, 2026-11-17).
 */
export function applyRequiredHandlingToClip(clip: Clip): void {
  clip.hook_line = noEmDash(clip.hook_line);
  clip.title_options = clip.title_options.map(noEmDash);
  for (const p of clip.platforms) {
    const caption = clip.caption_by_platform[p];
    if (caption !== undefined) clip.caption_by_platform[p] = noEmDash(caption);
  }
}

export function applyRequiredHandling(brief: Brief): void {
  for (const clip of brief.clips) applyRequiredHandlingToClip(clip);
  if (brief.longform) {
    brief.longform.title_options = brief.longform.title_options.map(noEmDash);
    brief.longform.description = noEmDash(brief.longform.description);
  }
}
