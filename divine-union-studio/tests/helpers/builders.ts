import { DEFAULT_EDIT, type Brief, type Longform, type ModelClip, type ModelOutput } from "../../shared/contract.ts";
import type { ClipSnapshot } from "../../shared/feedback.ts";
import type { Transcript } from "../../shared/transcript.ts";

const round = (n: number) => Math.round(n * 100) / 100;

/** A transcript with evenly spaced word timings, 0.3 s per word. */
export function transcriptOf(lines: { at: number; speaker?: number; text: string }[]): Transcript {
  const utterances = lines.map((line) => {
    const words = line.text
      .split(/\s+/)
      .filter(Boolean)
      .map((word, i) => ({ word, start: round(line.at + i * 0.3), end: round(line.at + (i + 1) * 0.3 - 0.05) }));
    return {
      start: words[0]?.start ?? line.at,
      end: words.at(-1)?.end ?? line.at,
      speaker: line.speaker ?? 0,
      text: line.text,
      words,
    };
  });
  return {
    engine: "deepgram",
    duration_sec: Math.ceil((utterances.at(-1)?.end ?? 0) + 1),
    speakers: new Set(utterances.map((u) => u.speaker)).size,
    utterances,
  };
}

/** About 30 seconds of the aura-tax bit. */
export const AURA_TAX = transcriptOf([
  { at: 0.5, speaker: 0, text: "Welcome back to the field." },
  { at: 3.0, speaker: 1, text: "Today we discuss the aura tax." },
  { at: 12.4, speaker: 0, text: "There is a tax on your aura." },
  { at: 15.0, speaker: 1, text: "The aura tax is four hundred. Per aura." },
  { at: 20.0, speaker: 0, text: "We accept gratitude units." },
  { at: 26.0, speaker: 1, text: "Some of you have seven auras. We are so sorry." },
]);

export function modelClip(overrides: Partial<ModelClip> = {}): ModelClip {
  return {
    start: 12.4,
    end: 21.15,
    platforms: ["youtube_shorts", "tiktok", "instagram"],
    hook_line: "There is a tax on your aura.",
    hook_mode: "spoken",
    title_options: ["A Gentle Transmission on the Aura Tax", "The Aura Tax Is Due", "Per Aura"],
    caption_by_platform: {
      youtube_shorts: "The aura tax, explained. a comedy ministry",
      tiktok: "You have been avoiding this video for four lifetimes. #satire",
      instagram: "The aura tax is four hundred.\nPer aura.\n#satire",
    },
    thumbnail_prompt: "soft light, both faces, one calm expression",
    cta: "follow",
    risk_flags: ["money_mention"],
    flag_notes: ["money_mention: 'four hundred' at 15.0s"],
    edit: structuredClone(DEFAULT_EDIT),
    approve_odds: 0.7,
    ...overrides,
  };
}

/** A worthwhile long-form of AURA_TAX: two kept ranges, each starting and ending on a word. */
export function longformOf(overrides: Partial<Longform> = {}): Longform {
  return {
    worth_it: true,
    target_length_sec: 480,
    title_options: ["A", "B", "C"],
    description: "d. a comedy ministry",
    thumbnail_concepts: ["t"],
    edit_notes: "e",
    risk_flags: [],
    flag_notes: [],
    segments: [
      { start: 0.5, end: 1.95 },
      { start: 12.4, end: 28.95 },
    ],
    approve_odds: 0.6,
    ...overrides,
  };
}

export function modelOutput(overrides: Partial<ModelOutput> = {}): ModelOutput {
  return {
    arcs_touched: ["aura-tax"],
    gold: [
      {
        start: 15.0,
        end: 17.35,
        why: "A price named with total calm",
        laugh_type: "deadpan",
        clip_score: 0.8,
        quote: "The aura tax is four hundred. Per aura.",
      },
    ],
    clips: [modelClip()],
    longform: null,
    canon_updates: [{ type: "lore", text: "The aura tax is four hundred per aura." }],
    shoot_gaps: [{ arc: "aura-tax", need: "A client asks what happens if they don't pay.", priority: 1 }],
    ...overrides,
  };
}

/** What the story brain returns for a text-only idea. */
export function ideaOutput(): ModelOutput {
  return modelOutput({
    gold: [],
    clips: [],
    longform: null,
    canon_updates: [],
    shoot_gaps: [{ arc: "aura-tax", need: "Film a client who refuses to pay the aura tax.", priority: 1 }],
  });
}

export function briefOf(sourceId: string, overrides: Partial<Brief> = {}): Brief {
  const out = modelOutput();
  return {
    schema_version: 2,
    source_id: sourceId,
    origin: "telegram",
    transcript_path: `transcripts/${sourceId}.json`,
    duration_sec: AURA_TAX.duration_sec,
    rye_note: null,
    lane: "divine-union",
    series: null,
    ...out,
    clips: out.clips.map((c, i) => ({ ...c, clip_id: `${sourceId}-c0${i + 1}`, ext: {} })),
    run: {
      model: "test-model",
      turns: 2,
      cost_usd: 0.4,
      engine_transcribe: "deepgram",
      validated_at: new Date(0).toISOString(),
      retries: 0,
    },
    ext: {},
    ...overrides,
  };
}

/** The same brief as v1 stored it: no edit or approve_odds on its clips, no segments or approve_odds on its long-form. */
export function v1BriefOf(sourceId: string, overrides: Partial<Brief> = {}): Record<string, unknown> {
  const { clips, longform, ...rest } = briefOf(sourceId, overrides);
  const v1Longform = ({ segments: _segments, approve_odds: _odds, ...lf }: Longform) => lf;
  return {
    ...rest,
    schema_version: 1,
    clips: clips.map(({ edit: _edit, approve_odds: _odds, ...clip }) => clip),
    longform: longform && v1Longform(longform),
  };
}

/** The aura-tax clip as Rye saw it on its card. */
export function snapshotOf(overrides: Partial<ClipSnapshot> = {}): ClipSnapshot {
  return {
    code: "#1-1",
    n: 1,
    hook_line: "There is a tax on your aura.",
    hook_mode: "spoken",
    length_sec: 8.7,
    laugh_type: "deadpan",
    edit: structuredClone(DEFAULT_EDIT),
    title: "A Gentle Transmission on the Aura Tax",
    approve_odds: 0.7,
    rendered: true,
    redos: 0,
    ...overrides,
  };
}
