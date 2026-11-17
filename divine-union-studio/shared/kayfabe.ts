// Deterministic flags from docs/lanes/divine-union/kayfabe.md. Runs after the story brain on
// every clip and the long-form. It adds flags the model missed and never
// removes one. Flags are notes for Rye; nothing blocks (docs/lanes/divine-union/kayfabe.md).
import { SATIRE_TELL, type Brief, type Clip, type Longform } from "./contract.ts";
import type { Flag } from "./flags.ts";
import { hasWordTimings, type Transcript } from "./transcript.ts";

type Trigger = { flag: Flag; pattern: RegExp };
type Hit = { flag: Flag; note: string };

// Literal triggers only. Context-dependent ones ("heal" plus a named
// condition, a real person, a minor in frame) are the story brain's job.
export const TRIGGERS: readonly Trigger[] = [
  {
    flag: "health_claim",
    pattern:
      /\b(cure[sd]?|curing|cancer|medications?|stop taking|diagnos[ie]s|diagnosed|treatments?|instead of (?:a|your) doctor|pregnan(?:t|cy)|depression|bipolar|schizophreni\w*|adhd|ptsd|ocd|anxiety disorder)\b/i,
  },
  {
    flag: "financial_instruction",
    pattern: /\b(send (?:the |your )?money to|guaranteed returns?|invest(?:ing|ment|ments|ed|s)?|venmo|cash ?app|paypal\.me|zelle)\b/i,
  },
  {
    flag: "emergency",
    pattern: /\b(suicid\w*|self[- ]harm|crisis|kill (?:myself|yourself|himself|herself)|want to die|abus(?:e|ed|er|ing|ive))\b/i,
  },
  {
    flag: "money_mention",
    // "pay attention" and "pay respects" are not money.
    pattern:
      /(\$\s?\d|\b\d[\d,.]*\s*(?:dollars|bucks)\b|\b(?:pays?|paying|payment)\b(?!\s+(?:attention|respects?|homage|tribute)\b)|\b(?:price|prices|invest|abundance exchange)\b)/i,
  },
  { flag: "pseudo_medical", pattern: /\b(energy|energies|field|frequenc(?:y|ies)|toxins?|cleanse)\b/i },
];

type Unit = { text: string; at: number };

function unitsIn(t: Transcript, start: number, end: number): Unit[] {
  if (!hasWordTimings(t)) return t.utterances.map((u) => ({ text: u.text, at: u.start }));
  return t.utterances
    .flatMap((u) => u.words)
    .filter((w) => w.end >= start && w.start <= end)
    .map((w) => ({ text: w.word, at: w.start }));
}

/** First hit per flag in [start, end], with the matched words and their time. */
export function scanWindow(t: Transcript, start: number, end: number): Hit[] {
  const units = unitsIn(t, start, end);
  const offsets: number[] = [];
  let joined = "";
  for (const u of units) {
    offsets.push(joined.length);
    joined += `${u.text} `;
  }
  const hits: Hit[] = [];
  for (const { flag, pattern } of TRIGGERS) {
    const m = pattern.exec(joined);
    if (!m) continue;
    let i = offsets.length - 1;
    while (i > 0 && (offsets[i] ?? 0) > m.index) i--;
    const at = units[i]?.at ?? 0;
    hits.push({ flag, note: `${flag}: '${m[0]}' at ${at.toFixed(1)}s` });
  }
  return hits;
}

function merge(target: Pick<Clip | Longform, "risk_flags" | "flag_notes">, hits: Hit[]): void {
  for (const hit of hits) {
    if (!target.risk_flags.includes(hit.flag)) target.risk_flags.push(hit.flag);
    if (!target.flag_notes.some((n) => n.startsWith(`${hit.flag}:`))) target.flag_notes.push(hit.note);
  }
}

export function applyKayfabeToClip(clip: Clip, t: Transcript): void {
  merge(clip, scanWindow(t, clip.start, clip.end));
}

export function applyKayfabe(brief: Brief, t: Transcript): void {
  for (const clip of brief.clips) applyKayfabeToClip(clip, t);
  if (brief.longform) merge(brief.longform, scanWindow(t, 0, Number.POSITIVE_INFINITY));
}

/** Any emergency trigger anywhere in the transcript. Routed to Rye at once. */
export function emergencyNote(t: Transcript): string | null {
  return scanWindow(t, 0, Number.POSITIVE_INFINITY).find((h) => h.flag === "emergency")?.note ?? null;
}

const EM_DASH = /\s*\u2014\s*/g;
/** docs/lanes/divine-union/voice.md: no em-dashes anywhere Rye or an audience reads. */
export const noEmDash = (text: string): string => text.replace(EM_DASH, ", ");

/**
 * The fixes docs/lanes/divine-union/kayfabe.md and docs/lanes/divine-union/voice.md require, applied in code so a
 * model slip never costs a paid retry: money_mention captions get #satire,
 * and em-dashes become commas.
 */
export function applyRequiredHandlingToClip(clip: Clip): void {
  clip.hook_line = noEmDash(clip.hook_line);
  clip.title_options = clip.title_options.map(noEmDash);
  const money = clip.risk_flags.includes("money_mention");
  for (const p of clip.platforms) {
    const caption = clip.caption_by_platform[p];
    if (caption === undefined) continue;
    const clean = noEmDash(caption);
    clip.caption_by_platform[p] = money && !SATIRE_TELL.test(clean) ? `${clean} #satire` : clean;
  }
}

export function applyRequiredHandling(brief: Brief): void {
  for (const clip of brief.clips) applyRequiredHandlingToClip(clip);
  if (brief.longform) {
    brief.longform.title_options = brief.longform.title_options.map(noEmDash);
    brief.longform.description = noEmDash(brief.longform.description);
  }
}
