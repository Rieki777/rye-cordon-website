import { z } from "zod";

export const Word = z.object({ word: z.string(), start: z.number(), end: z.number() });

export const Utterance = z.object({
  start: z.number(),
  end: z.number(),
  speaker: z.number().int(),
  text: z.string(),
  words: z.array(Word),
});

export const Transcript = z.object({
  engine: z.enum(["deepgram", "whisper", "synthetic"]),
  duration_sec: z.number().min(0),
  speakers: z.number().int().min(0),
  utterances: z.array(Utterance),
});
export type Transcript = z.infer<typeof Transcript>;

/** Text-only uploads get one utterance and no timestamps. */
export function syntheticTranscript(text: string): Transcript {
  return {
    engine: "synthetic",
    duration_sec: 0,
    speakers: 1,
    utterances: [{ start: 0, end: 0, speaker: 0, text: text.trim(), words: [] }],
  };
}

export function wordCountOf(t: Transcript): number {
  return t.utterances.reduce(
    (n, u) => n + (u.words.length || u.text.split(/\s+/).filter(Boolean).length),
    0,
  );
}

export function hasWordTimings(t: Transcript): boolean {
  return t.utterances.some((u) => u.words.length > 0);
}
