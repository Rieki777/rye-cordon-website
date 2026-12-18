// Station 4's arithmetic, pure so it can be tested without ffmpeg: which
// ranges of the source a cut keeps, where each word lands after the cuts, and
// the caption files (ASS burned into shorts, SRT next to the long-form).
// Numbers and layout come from the renderer prototype of 2026-09-28.
import path from "node:path";
import type { Edit, Segment } from "../../shared/contract.ts";
import type { TimedWord } from "./renderer.ts";

/** Every render is 30 fps with 48 kHz audio, so one frame is exactly 1600 samples. */
export const FPS = 30;
export const SAMPLE_RATE = 48_000;
export const SAMPLES_PER_FRAME = SAMPLE_RATE / FPS;

export type Size = { width: number; height: number };
export const SHORT_SIZE: Size = { width: 1080, height: 1920 };
export const LONGFORM_SIZE: Size = { width: 1920, height: 1080 };

/** Gaps longer than maxGap shrink to target, in seconds. "natural" keeps every pause. */
export const PACE_RULES = {
  tight: { maxGap: 0.7, target: 0.25 },
  tighter: { maxGap: 0.45, target: 0.15 },
} as const;

/** Silence kept on each side of a word, so a cut never clips a consonant. */
export const WORD_PAD_SEC = 0.05;
/** A kept range shorter than this is dropped when silent and widened when it holds speech. */
export const MIN_SEGMENT_SEC = 0.08;
/** A cut shorter than this isn't worth a join, so its neighbors merge. */
export const MIN_CUT_SEC = 0.1;

const EPS = 1e-6;
const round6 = (x: number): number => Math.round(x * 1e6) / 1e6;

// ---------------------------------------------------------------------------
// The frame grid
// ---------------------------------------------------------------------------

export type Rounding = "floor" | "ceil" | "round";

/**
 * Whole output frames from `anchor` (where ffmpeg seeks) to `t`. The epsilon
 * keeps float noise such as 7.0 - 6.3 from landing a frame short.
 */
export function framesBetween(anchor: number, t: number, rounding: Rounding = "round"): number {
  const k = (t - anchor) * FPS;
  if (rounding === "floor") return Math.floor(k + EPS);
  if (rounding === "ceil") return Math.ceil(k - EPS);
  return Math.round(k);
}

/**
 * `t` moved onto the 30 fps grid that starts at `anchor`. Cutting only on this
 * grid makes every kept range whole frames and whole samples, so audio and
 * video stay locked however many cuts there are.
 */
export function snapToGrid(anchor: number, t: number, rounding: Rounding = "round"): number {
  return round6(anchor + framesBetween(anchor, t, rounding) / FPS);
}

export const framesToSamples = (frames: number): number => frames * SAMPLES_PER_FRAME;

export const totalDuration = (segments: readonly Segment[]): number =>
  round6(segments.reduce((sum, s) => sum + (s.end - s.start), 0));

// ---------------------------------------------------------------------------
// Kept ranges
// ---------------------------------------------------------------------------

/** `range` minus every range in `holes`. */
export function subtractRanges(range: Segment, holes: readonly Segment[]): Segment[] {
  let parts: Segment[] = [{ ...range }];
  for (const hole of holes) {
    parts = parts.flatMap((p) => {
      if (hole.end <= p.start || hole.start >= p.end) return [p];
      const left = hole.start > p.start ? [{ start: p.start, end: hole.start }] : [];
      const right = hole.end < p.end ? [{ start: hole.end, end: p.end }] : [];
      return [...left, ...right];
    });
  }
  return parts;
}

/**
 * The source ranges a short keeps, in playback order. "natural" keeps the whole
 * window. "tight" and "tighter" shrink every silent gap longer than the pace's
 * limit (lead-in and tail included) to its target by removing the middle.
 * Words, padded by 0.05 s, and keep_pauses are never cut. Every boundary sits
 * on the frame grid anchored at `start`, where ffmpeg seeks. Silent slivers
 * under 0.08 s drop out and neighbors closer than 0.1 s merge. With no words
 * in the window there is nothing to tighten, so the whole window is kept.
 */
export function keepSegments(
  words: readonly TimedWord[],
  start: number,
  end: number,
  edit: { pace: Edit["pace"]; keep_pauses: readonly Segment[] },
): Segment[] {
  const grid = (t: number, rounding: Rounding): number => snapToGrid(start, t, rounding);
  if (!(end > start)) throw new Error(`bad clip window ${start} to ${end}`);
  const winEnd = grid(end, "floor");
  if (winEnd - start < MIN_SEGMENT_SEC - EPS) throw new Error(`clip window ${start} to ${end} is too short to cut`);

  const inWindow = words
    .filter((w) => w.end >= w.start && w.end > start && w.start < winEnd)
    .map((w) => ({ ...w, start: Math.max(w.start, start), end: Math.min(w.end, winEnd) }))
    .sort((a, b) => a.start - b.start);

  let cuts: Segment[] = [];
  const first = inWindow[0];
  if (edit.pace !== "natural" && first) {
    const rule = PACE_RULES[edit.pace];
    // What stays of a shortened gap: half the target on each side, never less than the word pad.
    const side = Math.max(rule.target / 2, WORD_PAD_SEC);
    const tooLong = (gap: number): boolean => gap > rule.maxGap + EPS;
    if (tooLong(first.start - start)) cuts.push({ start, end: first.start - side });
    // A running max, since word timings can overlap.
    let prevEnd = first.end;
    for (const w of inWindow.slice(1)) {
      if (tooLong(w.start - prevEnd)) cuts.push({ start: prevEnd + side, end: w.start - side });
      prevEnd = Math.max(prevEnd, w.end);
    }
    if (tooLong(winEnd - prevEnd)) cuts.push({ start: prevEnd + side, end: winEnd });
  }

  // Rounded outward, so rounding a cut can never eat into a word or a kept pause.
  const guards: Segment[] = [
    ...edit.keep_pauses.filter((p) => p.end > p.start).map((p) => ({ start: grid(p.start, "floor"), end: grid(p.end, "ceil") })),
    ...inWindow.map((w) => ({ start: grid(w.start - WORD_PAD_SEC, "floor"), end: grid(w.end + WORD_PAD_SEC, "ceil") })),
  ];
  cuts = cuts
    .map((c) => ({ start: grid(c.start, "round"), end: grid(c.end, "round") }))
    .flatMap((c) => subtractRanges(c, guards))
    .filter((c) => c.end - c.start >= MIN_CUT_SEC - EPS)
    .sort((a, b) => a.start - b.start);
  return keptRanges(start, winEnd, cuts, [...inWindow, ...guards]);
}

/**
 * What plays of the window from `start` to `end` (both on the grid anchored at
 * `start`) once `cuts` are taken out. A piece under 0.08 s is dropped when it
 * is silent and widened to 0.08 s when it overlaps `speech`; pieces less than
 * 0.1 s apart merge, since a cut that short isn't worth a join.
 */
export function keptRanges(start: number, end: number, cuts: readonly Segment[], speech: readonly Segment[]): Segment[] {
  const grid = (t: number, rounding: Rounding): number => snapToGrid(start, t, rounding);
  const kept: Segment[] = [];
  let cursor = start;
  for (const c of [...cuts].sort((a, b) => a.start - b.start)) {
    if (c.start > cursor + EPS) kept.push({ start: cursor, end: Math.min(c.start, end) });
    cursor = Math.max(cursor, c.end);
  }
  if (end > cursor + EPS) kept.push({ start: cursor, end });

  const holdsSpeech = (s: Segment): boolean => speech.some((w) => w.end > s.start && w.start < s.end);
  const widened = kept.flatMap((s, i) => {
    if (s.end - s.start >= MIN_SEGMENT_SEC - EPS) return [s];
    if (!holdsSpeech(s)) return [];
    const lo = kept[i - 1]?.end ?? start;
    const hi = kept[i + 1]?.start ?? end;
    const need = MIN_SEGMENT_SEC - (s.end - s.start);
    let a = Math.max(lo, s.start - need / 2);
    const b = Math.min(hi, Math.max(s.end + need / 2, a + MIN_SEGMENT_SEC));
    a = Math.max(lo, Math.min(a, b - MIN_SEGMENT_SEC));
    return [{ start: grid(a, "floor"), end: grid(b, "ceil") }];
  });

  const merged: Segment[] = [];
  for (const s of widened.sort((a, b) => a.start - b.start)) {
    const last = merged.at(-1);
    if (last && s.start - last.end < MIN_CUT_SEC - EPS) last.end = Math.max(last.end, s.end);
    else merged.push({ start: round6(s.start), end: round6(s.end) });
  }
  return merged;
}

/**
 * The long-form's segments on the frame grid. Each is seeked on its own, so it
 * starts exactly where the brief says and keeps whole frames. A segment past
 * the end of the source is cut short there; one under a frame drops out.
 */
export function gridSegments(segments: readonly Segment[], sourceEnd: number): Segment[] {
  return segments.flatMap((s) => {
    const start = Math.max(0, s.start);
    const frames = framesBetween(start, sourceEnd > 0 ? Math.min(s.end, sourceEnd) : s.end, "floor");
    return frames > 0 ? [{ start: round6(start), end: round6(start + frames / FPS) }] : [];
  });
}

/**
 * Most inputs one long-form render opens. Each open input keeps its decoder's
 * frames until ffmpeg exits (about 15 MB at 1080p, measured), so a rough cut
 * of many small pieces is capped here instead of growing without bound.
 */
export const MAX_LONGFORM_INPUTS = 32;

/** One seeked input of the long-form and the segments it plays, on the grid anchored at `at`. */
export type InputGroup = { at: number; segments: Segment[] };

/**
 * The inputs that read the long-form's segments (already on their grids).
 * Normally one per segment, so far-apart segments of a long recording never
 * decode what lies between. Past `max`, the two neighbors with the smallest
 * gap share an input until it fits; a segment that joins a group moves onto
 * the group's grid (by under half a frame) and keeps its length.
 */
export function longformInputs(segments: readonly Segment[], max = MAX_LONGFORM_INPUTS): InputGroup[] {
  const groups = segments.map((s) => [s]);
  while (groups.length > Math.max(1, max)) {
    let best = 0;
    let bestGap = Infinity;
    for (let i = 0; i + 1 < groups.length; i++) {
      const gap = (groups[i + 1]?.[0] as Segment).start - (groups[i]?.at(-1) as Segment).end;
      if (gap < bestGap) {
        bestGap = gap;
        best = i;
      }
    }
    groups.splice(best, 2, [...(groups[best] as Segment[]), ...(groups[best + 1] as Segment[])]);
  }
  return groups.map((group) => {
    const at = (group[0] as Segment).start;
    let prevEnd = at;
    const onGrid = group.map((s) => {
      const frames = framesBetween(s.start, s.end);
      const start = Math.max(prevEnd, snapToGrid(at, s.start));
      prevEnd = round6(start + frames / FPS);
      return { start, end: prevEnd };
    });
    return { at, segments: onGrid };
  });
}

// ---------------------------------------------------------------------------
// Words on the output timeline
// ---------------------------------------------------------------------------

/**
 * Words on the output timeline, where the segments play back to back from 0.
 * A word inside a removed gap drops out; one straddling a cut keeps the part
 * that was kept.
 */
export function retime(words: readonly TimedWord[], segments: readonly Segment[]): TimedWord[] {
  const offsets: number[] = [];
  let acc = 0;
  for (const s of segments) {
    offsets.push(acc);
    acc += s.end - s.start;
  }
  // A start inside a removed gap moves forward to the next kept frame.
  const forward = (t: number): number | null => {
    for (const [i, s] of segments.entries()) {
      if (t < s.start) return offsets[i] ?? null;
      if (t < s.end) return (offsets[i] ?? 0) + (t - s.start);
    }
    return null;
  };
  // An end inside a removed gap moves back to the last kept frame.
  const back = (t: number): number | null => {
    for (let i = segments.length - 1; i >= 0; i--) {
      const s = segments[i] as Segment;
      const offset = offsets[i] ?? 0;
      if (t > s.end) return offset + (s.end - s.start);
      if (t > s.start) return offset + (t - s.start);
    }
    return null;
  };
  const out: TimedWord[] = [];
  for (const w of [...words].sort((a, b) => a.start - b.start)) {
    const a = forward(w.start);
    const b = back(w.end);
    if (a === null || b === null || b - a < 0.01) continue;
    out.push({ word: w.word, start: round6(a), end: round6(b) });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Caption phrases
// ---------------------------------------------------------------------------

const SENTENCE_END = /[.!?\u2026]["')\]]*$/;
const CLAUSE_END = /[,;:\u2013\u2014]["')\]]*$/;

export type PhraseOptions = { maxWords?: number; maxChars?: number; maxGap?: number };

const textOf = (words: readonly TimedWord[]): string => words.map((w) => w.word).join(" ");

/**
 * Caption phrases: 1 to 4 words, at most 20 characters where the words allow.
 * A pause over 0.35 s or a sentence or clause mark starts a new phrase. A long
 * run splits evenly (5 words make 3 + 2, never 4 + 1), then halves again while
 * it is too long for one line.
 */
export function phrases(words: readonly TimedWord[], opts: PhraseOptions = {}): TimedWord[][] {
  const maxWords = Math.min(4, Math.max(1, opts.maxWords ?? 4));
  const maxChars = opts.maxChars ?? 20;
  const maxGap = opts.maxGap ?? 0.35;
  const runs: TimedWord[][] = [];
  let run: TimedWord[] = [];
  for (const w of words) {
    const prev = run.at(-1);
    if (prev && (w.start - prev.end > maxGap || SENTENCE_END.test(prev.word) || CLAUSE_END.test(prev.word))) {
      runs.push(run);
      run = [];
    }
    run.push(w);
  }
  if (run.length) runs.push(run);

  const splitLong = (ws: TimedWord[]): TimedWord[][] => {
    if (ws.length < 2 || textOf(ws).length <= maxChars) return [ws];
    const half = Math.ceil(ws.length / 2);
    return [...splitLong(ws.slice(0, half)), ...splitLong(ws.slice(half))];
  };
  const out: TimedWord[][] = [];
  for (const r of runs) {
    const count = Math.ceil(r.length / maxWords);
    const base = Math.floor(r.length / count);
    const extra = r.length % count;
    let i = 0;
    for (let j = 0; j < count; j++) {
      const n = base + (j < extra ? 1 : 0);
      out.push(...splitLong(r.slice(i, i + n)));
      i += n;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// ASS: burned-in captions and the hook overlay (E13)
// ---------------------------------------------------------------------------

/**
 * Caption and hook layout in output pixels (the ASS PlayRes is the frame).
 * Text stays inside x 140 to 940, clear of the right 12% where the apps draw
 * their buttons; "low" captions end at y 1450, clear of the bottom 22%.
 */
export const LAYOUT = {
  font: "Inter",
  capFont: 84,
  capOutline: 7,
  capShadow: 3,
  /** Extra pixels on each space, so the thick outline doesn't close the gap between words. */
  wordGap: 10,
  capSide: 140,
  lowMarginV: 470,
  highMarginV: 470,
  hookFont: 64,
  hookTop: 230,
  hookSide: 150,
  /** The hook box's padding: BorderStyle 3 draws the box at the Outline width. */
  hookPad: 20,
  hookSec: 3,
} as const;

const TEXT_COLOR = "#FFFFFF";
const HIGHLIGHT_COLOR = "#FFE500";

/** "#RRGGBB" as an ASS style color, "&HAABBGGRR"; alpha 0 is opaque. */
export function assColor(hex: string, alpha = 0): string {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) throw new Error(`bad color ${hex}`);
  return `&H${alpha.toString(16).padStart(2, "0")}${m[3]}${m[2]}${m[1]}`.toUpperCase();
}

/** The inline form, "&HBBGGRR&", for a \1c override. */
const inlineColor = (hex: string): string => `&H${assColor(hex).slice(4)}&`;

/** Transcript or hook text with ASS syntax defused: no override blocks, no backslash escapes. */
export function assEscape(s: string): string {
  return s.replace(/\\/g, "/").replace(/\{/g, "(").replace(/\}/g, ")").replace(/\s+/g, " ").trim();
}

function assTime(cs: number): string {
  const h = Math.floor(cs / 360_000);
  const m = Math.floor((cs % 360_000) / 6000);
  const s = Math.floor((cs % 6000) / 100);
  const c = cs % 100;
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(c).padStart(2, "0")}`;
}

/**
 * Lines the hook wraps to, estimated from Inter Bold's advances (lowercase
 * 0.59 em, capitals 0.72, space 0.23) and erring about 5% wide. libass treats
 * the ASS font size as the full line height, 1.21 em for Inter.
 */
export function estimateLines(text: string, fontSize: number, maxWidth: number): number {
  const em = (ch: string): number =>
    ch === " " ? 0.25 : /[mwMW@%]/.test(ch) ? 0.95 : /[A-Z0-9&]/.test(ch) ? 0.75 : /[iIljft.,'!|:;]/.test(ch) ? 0.4 : 0.61;
  const px = fontSize / 1.15;
  const width = (word: string): number => [...word].reduce((sum, ch) => sum + em(ch), 0) * px;
  let lines = 0;
  for (const para of text.split(/\n|\\N/)) {
    let lineWidth = 0;
    lines++;
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const w = width(word);
      if (lineWidth > 0 && lineWidth + em(" ") * px + w > maxWidth) {
        lines++;
        lineWidth = w;
      } else {
        lineWidth += (lineWidth > 0 ? em(" ") * px : 0) + w;
      }
    }
  }
  return lines;
}

/** Where the hook's box ends, estimated: libass makes a line exactly the font size tall. */
export function hookBottom(hook: string): number {
  const lines = estimateLines(hook, LAYOUT.hookFont, SHORT_SIZE.width - 2 * LAYOUT.hookSide);
  return Math.round(LAYOUT.hookTop + lines * LAYOUT.hookFont + LAYOUT.hookPad);
}

export type AssOptions = {
  captions: Edit["captions"];
  position: Edit["caption_position"];
  /** The output's length in seconds; nothing shows past it. */
  duration: number;
  /** Only an overlay hook is drawn; a spoken one is already in the audio. */
  hook?: { line: string; mode: "spoken" | "overlay" } | null;
};

/**
 * The ASS file burned into a short, or null when there is nothing to draw.
 * Karaoke is one event per word-state, the whole phrase with the current word
 * in yellow; plain shows the phrase. An overlay hook sits in a white box at
 * the top for the first 3 seconds, on its own layer so libass never moves the
 * captions around it; "high" captions drop below it while it shows.
 */
export function buildAss(words: readonly TimedWord[], opts: AssOptions): string | null {
  const L = LAYOUT;
  const hookText =
    opts.hook?.mode === "overlay"
      ? opts.hook.line
          .split(/\r?\n/)
          .map(assEscape)
          .filter(Boolean)
          .join("\\N")
      : "";
  const captioned = opts.captions !== "none" && words.length > 0;
  if (!captioned && !hookText) return null;

  const durCs = Math.max(1, Math.floor(opts.duration * 100));
  const pos = { low: { align: 2, marginV: L.lowMarginV }, center: { align: 5, marginV: 0 }, high: { align: 8, marginV: L.highMarginV } }[
    opts.position
  ];
  const head = [
    "[Script Info]",
    "ScriptType: v4.00+",
    `PlayResX: ${SHORT_SIZE.width}`,
    `PlayResY: ${SHORT_SIZE.height}`,
    "WrapStyle: 0",
    "ScaledBorderAndShadow: yes",
    "Kerning: yes",
    "YCbCr Matrix: None",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    // Captions: white bold, a thick near-black outline, a soft drop shadow.
    `Style: Cap,${L.font},${L.capFont},${assColor(TEXT_COLOR)},${assColor(HIGHLIGHT_COLOR)},${assColor("#101010")},${assColor("#000000", 0x70)},-1,0,0,0,100,100,0,0,1,${L.capOutline},${L.capShadow},${pos.align},${L.capSide},${L.capSide},${pos.marginV},1`,
    // Hook: BorderStyle 3 draws an opaque box in the outline color, so dark text on white.
    `Style: Hook,${L.font},${L.hookFont},${assColor("#111111")},${assColor("#111111")},${assColor("#FFFFFF")},${assColor("#000000", 0xff)},-1,0,0,0,100,100,0,0,3,${L.hookPad},0,8,${L.hookSide},${L.hookSide},${L.hookTop},1`,
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  ];
  const events: string[] = [];
  const dialogue = (layer: number, from: number, to: number, style: string, marginV: number, text: string): void => {
    if (to > from) events.push(`Dialogue: ${layer},${assTime(from)},${assTime(to)},${style},,0,0,${marginV},,${text}`);
  };

  const hookEnd = hookText ? Math.min(durCs, Math.round(L.hookSec * 100)) : 0;
  if (hookText) dialogue(1, 0, hookEnd, "Hook", 0, `{\\fad(120,200)}${hookText}`);
  // "high" captions under a tall hook move below its box while it shows, 30 px clear.
  const below = hookText && opts.position === "high" ? hookBottom(hookText.replace(/\\N/g, "\n")) + 30 : 0;
  const pushedMarginV = below > pos.marginV ? below : 0;

  if (captioned) {
    const cs = (t: number): number => Math.max(0, Math.min(durCs, Math.round(t * 100)));
    const show = (w: TimedWord): string => assEscape(w.word);
    // Widens only the space (it stays U+0020, so libass still wraps there).
    const gap = `{\\fsp${L.wordGap}} {\\fsp0}`;
    const groups = phrases(words);
    for (const [p, phrase] of groups.entries()) {
      const next = groups[p + 1]?.[0];
      const firstWord = phrase[0] as TimedWord;
      const lastEnd = (phrase.at(-1) as TimedWord).end;
      const from = cs(firstWord.start);
      // Hold 0.3 s after the last word; close a short pause to the next phrase so nothing flickers.
      let endT = lastEnd + 0.3;
      if (next) endT = next.start - lastEnd <= 0.6 ? next.start : Math.min(endT, next.start);
      const to = Math.max(from, cs(endT));
      if (to <= from) continue;
      const marginV = pushedMarginV && from < hookEnd ? pushedMarginV : 0;
      if (opts.captions === "plain") {
        dialogue(0, from, to, "Cap", marginV, phrase.map(show).join(gap));
        continue;
      }
      // Karaoke: one event per word, sharing whole-centisecond bounds so states never overlap.
      const bounds = [from];
      for (let i = 1; i < phrase.length; i++) {
        const w = phrase[i] as TimedWord;
        bounds.push(Math.min(to, Math.max(bounds[i - 1] as number, cs(w.start))));
      }
      bounds.push(to);
      for (let i = 0; i < phrase.length; i++) {
        const text = phrase
          .map((w, j) => (j === i ? `{\\1c${inlineColor(HIGHLIGHT_COLOR)}}${show(w)}{\\1c${inlineColor(TEXT_COLOR)}}` : show(w)))
          .join(gap);
        dialogue(0, bounds[i] as number, bounds[i + 1] as number, "Cap", marginV, text);
      }
    }
  }
  return [...head, ...events, ""].join("\n");
}

// ---------------------------------------------------------------------------
// SRT: the long-form's captions for YouTube (E4)
// ---------------------------------------------------------------------------

export type SrtOptions = { maxChars?: number; maxGap?: number; hold?: number };

function srtTime(sec: number): string {
  const ms = Math.max(0, Math.round(sec * 1000));
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  const pad = (n: number, width = 2): string => String(n).padStart(width, "0");
  return `${pad(h)}:${pad(m)}:${pad(s)},${pad(ms % 1000, 3)}`;
}

/** Words grouped into SRT cues: one line of at most 42 characters, a new cue after a sentence or a 0.6 s pause. */
export function srtCues(words: readonly TimedWord[], opts: SrtOptions = {}): TimedWord[][] {
  const maxChars = opts.maxChars ?? 42;
  const maxGap = opts.maxGap ?? 0.6;
  const cues: TimedWord[][] = [];
  let cue: TimedWord[] = [];
  for (const w of words) {
    const prev = cue.at(-1);
    if (prev && (w.start - prev.end > maxGap || SENTENCE_END.test(prev.word) || textOf([...cue, w]).length > maxChars)) {
      cues.push(cue);
      cue = [];
    }
    cue.push(w);
  }
  if (cue.length) cues.push(cue);
  return cues;
}

/**
 * The SRT for the long-form, from words already on its timeline. Each cue
 * stays up 0.4 s past its last word unless the next cue starts sooner.
 */
export function buildSrt(words: readonly TimedWord[], opts: SrtOptions = {}): string {
  const hold = opts.hold ?? 0.4;
  const cues = srtCues(words, opts);
  return cues
    .map((cue, i) => {
      const first = cue[0] as TimedWord;
      const lastEnd = (cue.at(-1) as TimedWord).end;
      const next = cues[i + 1]?.[0];
      const end = Math.max(lastEnd, Math.min(lastEnd + hold, next ? next.start : Infinity));
      const text = cue.map((w) => w.word.replace(/\s+/g, " ").trim()).join(" ");
      return `${i + 1}\n${srtTime(first.start)} --> ${srtTime(end)}\n${text}\n`;
    })
    .join("\n");
}

// ---------------------------------------------------------------------------
// Paths inside a filtergraph
// ---------------------------------------------------------------------------

/**
 * A value for a filter option inside a -filter_complex string. Level one
 * escapes \ ' : for the option (a Windows drive colon among them); level two
 * escapes \ ' [ ] , ; for the graph. A plain Linux path passes unchanged.
 */
export function escapeFilterValue(value: string): string {
  const option = value.replace(/[\\':]/g, (c) => `\\${c}`);
  return option.replace(/[\\'[\],;]/g, (c) => `\\${c}`);
}

/** A local file as a filter option: absolute, forward slashes (libass takes them on Windows too), then escaped. */
export function filterPath(p: string): string {
  return escapeFilterValue(path.resolve(p).replace(/\\/g, "/"));
}
