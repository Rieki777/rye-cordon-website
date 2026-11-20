// Fallback engine: ffmpeg extracts 16 kHz mono audio, whisper.cpp
// transcribes it with one word per segment. No diarization.
import { execFile } from "node:child_process";
import { withMediaSlot } from "../../shared/media-slots.ts";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { Transcript } from "../../shared/transcript.ts";
import type { Transcriber } from "./transcriber.ts";

type WhisperJson = { transcription?: { offsets: { from: number; to: number }; text: string }[] };
type Run = (cmd: string, args: string[]) => Promise<unknown>;

const execFileAsync = promisify(execFile);
const defaultRun: Run = (cmd, args) => execFileAsync(cmd, args, { maxBuffer: 64 * 1024 * 1024, timeout: 60 * 60_000 });

const GAP_SEC = 0.8;

export function normalizeWhisper(json: WhisperJson): Transcript {
  const words = (json.transcription ?? [])
    .map((s) => ({ word: s.text.trim(), start: s.offsets.from / 1000, end: s.offsets.to / 1000 }))
    .filter((w) => w.word.length > 0);
  const utterances: Transcript["utterances"] = [];
  for (const w of words) {
    const current = utterances.at(-1);
    const prev = current?.words.at(-1);
    const startNew = !current || !prev || w.start - prev.end > GAP_SEC || /[.?!]$/.test(prev.word);
    if (startNew) {
      utterances.push({ start: w.start, end: w.end, speaker: 0, text: w.word, words: [w] });
    } else {
      current.words.push(w);
      current.end = w.end;
      current.text = `${current.text} ${w.word}`;
    }
  }
  return Transcript.parse({
    engine: "whisper",
    duration_sec: words.at(-1)?.end ?? 0,
    speakers: utterances.length ? 1 : 0,
    utterances,
  });
}

export class WhisperTranscriber implements Transcriber {
  private readonly bin: string;
  private readonly model: string;
  private readonly run: Run;

  constructor(bin: string, model: string, run: Run = defaultRun) {
    this.bin = bin;
    this.model = model;
    this.run = run;
  }

  async transcribeUrl(url: string): Promise<Transcript> {
    // H7: whisper decodes the whole recording; it takes a media slot like the media jobs.
    return withMediaSlot("whisper", () => this.transcribe(url));
  }

  private async transcribe(url: string): Promise<Transcript> {
    const dir = await mkdtemp(path.join(tmpdir(), "whisper-"));
    try {
      const wav = path.join(dir, "audio.wav");
      const out = path.join(dir, "out");
      await this.run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", url, "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", wav]);
      await this.run(this.bin, ["-m", this.model, "-f", wav, "-oj", "-of", out, "-ml", "1", "-sow", "-np"]);
      return normalizeWhisper(JSON.parse(await readFile(`${out}.json`, "utf8")) as WhisperJson);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }
}
