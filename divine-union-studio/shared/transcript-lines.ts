// Transcript lines: a transcript as the planner (1.2) and the miner (1.4)
// read it. One sentence per line, with its id, start time and speaker, and a
// pause marker inside the line wherever the speaker stops for 0.3 s or more:
//
//   s2:L14 @612.4 S1: So the roof goes on Thursday. [p0.8] Probably.
//
// About a third of the tokens of the word-by-word form the story brain reads,
// with every timing kept at any length (social-pipeline research 1). Ids are
// stable for a given transcript: line k of source n is s{n}:L{k}, word k is
// s{n}:w{k}, both counted from 1, so an agent can cite a line and code can find
// its words again.
import { hasWordTimings, type Transcript } from "./transcript.ts";

/** A gap between two words at least this long is written into the line. */
export const PAUSE_MIN_SEC = 0.3;
/** A line ends after this many words even without a full stop, so a run-on stays citable. */
export const MAX_LINE_WORDS = 40;

export type TranscriptLine = {
  /** s{n}:L{k} */
  id: string;
  k: number;
  start: number;
  end: number;
  speaker: number;
  /** The sentence with its pause markers. */
  text: string;
  /** The ids of its first and last words, s{n}:w{k}; null for a transcript with no word timings. */
  firstWord: string | null;
  lastWord: string | null;
};

export const lineId = (sourceN: number, k: number): string => `s${sourceN}:L${k}`;
export const wordId = (sourceN: number, k: number): string => `s${sourceN}:w${k}`;

const endsSentence = (word: string): boolean => /[.?!]["')\]]*$/.test(word);
const pause = (gap: number): string => `[p${gap.toFixed(1)}]`;

/** The transcript's lines, in order. */
export function transcriptLines(t: Transcript, sourceN: number): TranscriptLine[] {
  const lines: TranscriptLine[] = [];
  if (!hasWordTimings(t)) {
    for (const u of t.utterances) {
      if (!u.text.trim()) continue;
      const k = lines.length + 1;
      lines.push({ id: lineId(sourceN, k), k, start: u.start, end: u.end, speaker: u.speaker, text: u.text.trim(), firstWord: null, lastWord: null });
    }
    return lines;
  }
  let w = 0;
  for (const u of t.utterances) {
    let parts: string[] = [];
    let first = 0;
    let start = 0;
    let count = 0;
    let prevEnd = 0;
    const flush = (lastIndex: number, end: number) => {
      if (count === 0) return;
      const k = lines.length + 1;
      lines.push({
        id: lineId(sourceN, k),
        k,
        start,
        end,
        speaker: u.speaker,
        text: parts.join(" "),
        firstWord: wordId(sourceN, first),
        lastWord: wordId(sourceN, lastIndex),
      });
      parts = [];
      count = 0;
    };
    for (const word of u.words) {
      w++;
      if (count === 0) {
        first = w;
        start = word.start;
      } else if (word.start - prevEnd >= PAUSE_MIN_SEC) {
        parts.push(pause(word.start - prevEnd));
      }
      parts.push(word.word);
      count++;
      prevEnd = word.end;
      if (endsSentence(word.word) || count >= MAX_LINE_WORDS) flush(w, word.end);
    }
    flush(w, prevEnd);
  }
  return lines;
}

/** One line as the prompt shows it. */
export const renderLine = (l: TranscriptLine): string => `${l.id} @${l.start.toFixed(1)} S${l.speaker}: ${l.text}`;

export function renderLines(lines: readonly TranscriptLine[]): string {
  return lines.map(renderLine).join("\n");
}

/** A rough token count (four characters a token), for budgets, not billing. */
export const estimateTokens = (text: string): number => Math.ceil(text.length / 4);

/** Words kept per line by skimLines. */
export const SKIM_WORDS = 12;

/**
 * Lines cut to fit a token budget: every id and time stays, and each line
 * keeps its first SKIM_WORDS words (pause markers dropped). What a source over
 * the planner's budget sends instead of a summary run (WP 1.2 decision).
 */
export function skimLines(lines: readonly TranscriptLine[], budgetTokens: number): string {
  const full = renderLines(lines);
  if (estimateTokens(full) <= budgetTokens) return full;
  return lines
    .map((l) => {
      const words = l.text.split(" ").filter((p) => !/^\[p\d/.test(p));
      const cut = words.length > SKIM_WORDS ? `${words.slice(0, SKIM_WORDS).join(" ")} ...` : words.join(" ");
      return `${l.id} @${l.start.toFixed(1)} S${l.speaker}: ${cut}`;
    })
    .join("\n");
}
