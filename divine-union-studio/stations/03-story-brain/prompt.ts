// Builds the user message for a story-brain run. The system prompt is
// prompts/story-brain.md, read from disk on every run.
import type { BriefPlatform } from "../../shared/config.ts";
import type { Clip } from "../../shared/contract.ts";
import { DATA_RULE, fence } from "../../shared/fence.ts";
import type { LearningDocs } from "../../shared/learning-docs.ts";
import { hasWordTimings, type Transcript } from "../../shared/transcript.ts";

/** Past this, the story brain gets utterance times only and the long model. */
export const LONG_RECORDING_SEC = 1800;

export type TranscriptWindow = { from?: number; to?: number; words?: boolean };

/**
 * One line per utterance, then its words with start times, so clip windows
 * land on real words. Without words (long recordings) the utterance bounds
 * are still word times, so a cut on them passes the contract.
 */
export function renderTranscript(t: Transcript, { from = 0, to = Number.POSITIVE_INFINITY, words = true }: TranscriptWindow = {}): string {
  if (!hasWordTimings(t)) return t.utterances.map((u) => u.text).join("\n");
  return t.utterances
    .filter((u) => u.end >= from && u.start <= to)
    .map((u) => {
      const line = `[${u.start.toFixed(2)}-${u.end.toFixed(2)}] S${u.speaker}: ${u.text}`;
      return words ? `${line}\n  words: ${u.words.map((w) => `${w.word}@${w.start.toFixed(2)}`).join(" ")}` : line;
    })
    .join("\n");
}

/** The lane's bible files, then what Rye's reviews in that lane taught, which never outranks the lane's hard rules. */
function docSections(docs: LearningDocs): string[] {
  return [
    ...docs.sections.flatMap((s) => [s.heading, s.body]),
    // Red-team M13: what Rye's reviews say is his words, so it is fenced as data.
    "# Rye's taste: lessons from reviews",
    fence("lessons", docs.taste),
    "# Recent reviews",
    fence("reviews", docs.reviews),
  ];
}

export type StoryBrainPromptInput = {
  transcript: Transcript;
  docs: LearningDocs;
  digest: string;
  note: string | null;
  kind: "media" | "idea";
  /** A series inside the lane, such as "ReGen Ship" on Regen Civics. */
  series: string | null;
  enabledPlatforms: readonly BriefPlatform[];
};

/** The lane, its tone and default formats, and the series if there is one. */
function laneLines(docs: LearningDocs, series: string | null): string[] {
  const { lane } = docs;
  return [
    `Lane: ${lane.name} (${lane.tone}); makes ${lane.defaultFormats.join(", ")} by default`,
    ...(series ? [`Series: ${series}`] : []),
  ];
}

export function buildStoryBrainPrompt(i: StoryBrainPromptInput): string {
  return [
    DATA_RULE,
    "# This upload",
    ...laneLines(i.docs, i.series),
    `Kind: ${i.kind === "idea" ? "text-only idea (no timestamps)" : "recording"}`,
    `Duration: ${i.transcript.duration_sec.toFixed(1)} seconds`,
    `Speakers: ${i.transcript.speakers}`,
    `Rye's note:${i.note === null ? " (none)" : `\n${fence("note", i.note)}`}`,
    `Enabled platforms: ${i.enabledPlatforms.join(", ")}`,
    `Real offers exist for cta real_offer: ${i.docs.realOffersAvailable ? "yes" : "no, never use real_offer"}`,
    ...docSections(i.docs),
    "# Continuity: digest of the last 20 briefs",
    fence("digest", i.digest),
    "# Transcript",
    fence("transcript", renderTranscript(i.transcript, { words: i.transcript.duration_sec <= LONG_RECORDING_SEC })),
  ].join("\n\n");
}

export type RedoPromptInput = {
  docs: LearningDocs;
  clip: Clip;
  transcript: Transcript;
  from: number;
  to: number;
  note: string;
  series: string | null;
  enabledPlatforms: readonly BriefPlatform[];
};

export function buildRedoPrompt(i: RedoPromptInput): string {
  const { clip_id: _id, ext: _ext, ...current } = i.clip;
  return [
    DATA_RULE,
    "# Redo one clip",
    `Rye pressed Redo on this clip and wrote:\n${fence("note", i.note)}`,
    "Return one replacement clip object, not a whole brief. Follow the note. Keep start and end inside the transcript window below, on real word timestamps.",
    ...laneLines(i.docs, i.series),
    `Enabled platforms: ${i.enabledPlatforms.join(", ")}`,
    `Real offers exist for cta real_offer: ${i.docs.realOffersAvailable ? "yes" : "no, never use real_offer"}`,
    "# Current clip",
    fence("current clip", JSON.stringify(current, null, 2)),
    `# Transcript window (${i.from.toFixed(1)}s to ${i.to.toFixed(1)}s)`,
    fence("transcript", renderTranscript(i.transcript, { from: i.from, to: i.to })),
    ...docSections(i.docs),
  ].join("\n\n");
}
