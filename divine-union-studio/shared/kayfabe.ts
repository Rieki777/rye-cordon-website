// Deterministic flags from docs/lanes/divine-union/kayfabe.md. Runs after the story brain on
// every clip and the long-form. It adds flags the model missed and never
// removes one. Flags are notes for Rye; nothing blocks (docs/lanes/divine-union/kayfabe.md).
// Divine Union runs every trigger. A sincere lane runs only the triggers its
// bible opts into, so its narration about energy and fields is never flagged.
import { SATIRE_TELL, type Brief, type Clip, type Longform } from "./contract.ts";
import { FLAGS, type Flag } from "./flags.ts";
import type { Lane } from "./lanes.ts";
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

/** Every flag with a word trigger: what a kayfabe lane runs. */
const ALL: readonly Flag[] = TRIGGERS.map((t) => t.flag);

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
export function scanWindow(t: Transcript, start: number, end: number, flags: readonly Flag[] = ALL): Hit[] {
  const units = unitsIn(t, start, end);
  const offsets: number[] = [];
  let joined = "";
  for (const u of units) {
    offsets.push(joined.length);
    joined += `${u.text} `;
  }
  const hits: Hit[] = [];
  for (const { flag, pattern } of TRIGGERS) {
    if (!flags.includes(flag)) continue;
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

export function applyKayfabeToClip(clip: Clip, t: Transcript, flags: readonly Flag[] = ALL): void {
  merge(clip, scanWindow(t, clip.start, clip.end, flags));
}

/** flags: the lane's triggers (flagTriggersFor). Divine Union's are all of them. */
export function applyKayfabe(brief: Brief, t: Transcript, flags: readonly Flag[] = ALL): void {
  for (const clip of brief.clips) applyKayfabeToClip(clip, t, flags);
  if (brief.longform) merge(brief.longform, scanWindow(t, 0, Number.POSITIVE_INFINITY, flags));
}

/**
 * Any emergency trigger anywhere in the transcript. Routed to Rye at once,
 * in every lane: a distressed person always goes to Rye (CLAUDE.md rule 1).
 */
export function emergencyNote(t: Transcript): string | null {
  return scanWindow(t, 0, Number.POSITIVE_INFINITY, ["emergency"])[0]?.note ?? null;
}

const EM_DASH = /\s*\u2014\s*/g;
/** docs/lanes/divine-union/voice.md: no em-dashes anywhere Rye or an audience reads. */
export const noEmDash = (text: string): string => text.replace(EM_DASH, ", ");

/**
 * The fixes docs/lanes/divine-union/kayfabe.md and docs/lanes/divine-union/voice.md require, applied in code so a
 * model slip never costs a paid retry: money_mention captions get #satire
 * (only in a kayfabe lane: satireTell), and em-dashes become commas (every lane).
 */
export type Handling = { satireTell: boolean };

export function applyRequiredHandlingToClip(clip: Clip, handling: Handling = { satireTell: true }): void {
  clip.hook_line = noEmDash(clip.hook_line);
  clip.title_options = clip.title_options.map(noEmDash);
  const money = handling.satireTell && clip.risk_flags.includes("money_mention");
  for (const p of clip.platforms) {
    const caption = clip.caption_by_platform[p];
    if (caption === undefined) continue;
    const clean = noEmDash(caption);
    clip.caption_by_platform[p] = money && !SATIRE_TELL.test(clean) ? `${clean} #satire` : clean;
  }
}

export function applyRequiredHandling(brief: Brief, handling: Handling = { satireTell: true }): void {
  for (const clip of brief.clips) applyRequiredHandlingToClip(clip, handling);
  if (brief.longform) {
    brief.longform.title_options = brief.longform.title_options.map(noEmDash);
    brief.longform.description = noEmDash(brief.longform.description);
  }
}
