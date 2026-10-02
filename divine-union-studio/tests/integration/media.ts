// Test sources made with ffmpeg's lavfi: a testsrc2 picture and one sine tone
// per "word", so a render can be checked against known word timings. Used by
// the integration tests and acceptance test 17, which skip when ffmpeg is not
// on PATH.
import { spawnSync } from "node:child_process";
import { rmSync } from "node:fs";
import type { Transcript } from "../../shared/transcript.ts";
import type { TimedWord } from "../../stations/04-cut/renderer.ts";

const run = (cmd: string, args: string[]): { ok: boolean; out: string } => {
  const r = spawnSync(cmd, args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, windowsHide: true });
  return { ok: r.status === 0, out: `${r.stdout ?? ""}${r.stderr ?? ""}` };
};

/** Whether ffmpeg and ffprobe run at all, and which optional encoders this build has. */
export function mediaTools(): { ffmpeg: boolean; x265: boolean } {
  const ffmpeg = run("ffmpeg", ["-hide_banner", "-version"]).ok && run("ffprobe", ["-hide_banner", "-version"]).ok;
  const x265 = ffmpeg && /\blibx265\b/.test(run("ffmpeg", ["-hide_banner", "-encoders"]).out);
  return { ffmpeg, x265 };
}

function ffmpeg(args: string[]): void {
  const r = run("ffmpeg", ["-hide_banner", "-nostdin", "-v", "error", "-y", ...args]);
  if (!r.ok) throw new Error(`ffmpeg failed making a test source:\n${r.out.slice(-2000)}`);
}

const round3 = (x: number): number => Math.round(x * 1000) / 1000;
const TONES = [330, 392, 440, 494, 523, 587, 659, 740];
const NOISE = "0.002*(random(0)-0.5)";

/**
 * Speech repeats in 10-second blocks, so the tone expression stays small for
 * a long source. A block has short gaps inside phrases and pauses of 0.55 to
 * 1.4 s between them, so "tight" and "tighter" have gaps to cut.
 */
const BLOCK_SEC = 10;
const BLOCK: readonly TimedWord[] = (() => {
  const vocab = "So here is the thing. Nobody tells you, honestly, about starting. You wait. It never comes.".split(" ");
  const pauses = [0.08, 0.15, 0.1, 0.9, 0.12, 0.2, 1.4, 0.1, 0.55, 0.18, 0.1, 1.1];
  const words: TimedWord[] = [];
  let t = 0;
  for (const [i, word] of vocab.entries()) {
    const length = 0.18 + 0.03 * word.length;
    if (t + length > BLOCK_SEC - 0.3) break;
    words.push({ word, start: round3(t), end: round3(t + length) });
    t += length + (pauses[i % pauses.length] as number);
  }
  return words;
})();

export type Speech = { from: number; to: number };

/** The words a source made with `speech: { from, to }` says, in source time. */
export function speech(from: number, to: number): TimedWord[] {
  const words: TimedWord[] = [];
  for (let block = from; block < to; block += BLOCK_SEC) {
    for (const w of BLOCK) {
      if (block + w.end > to) return words;
      words.push({ word: w.word, start: round3(block + w.start), end: round3(block + w.end) });
    }
  }
  return words;
}

/**
 * What Deepgram would return for a source made with `speech`: the same words
 * at the same times, one utterance per sentence, one speaker.
 */
export function speechTranscript(s: Speech, seconds: number): Transcript {
  const utterances: Transcript["utterances"] = [];
  let sentence: TimedWord[] = [];
  const said = speech(s.from, s.to);
  for (const [i, w] of said.entries()) {
    sentence.push(w);
    if (!/[.!?]$/.test(w.word) && i < said.length - 1) continue;
    const first = sentence[0] as TimedWord;
    utterances.push({ start: first.start, end: w.end, speaker: 0, text: sentence.map((x) => x.word).join(" "), words: sentence });
    sentence = [];
  }
  return { engine: "deepgram", duration_sec: seconds, speakers: 1, utterances };
}

/** A tone while each word sounds, over a faint noise floor, so the pauses sound like a room. */
function voice(s: Speech | undefined): string {
  const said = s ? speech(s.from, s.to) : [];
  const last = said.at(-1);
  if (!s || !last) return NOISE;
  const phase = `mod(t-${s.from},${BLOCK_SEC})`;
  const pitch = BLOCK.map((w, i) => `${TONES[i % TONES.length]}*between(${phase},${w.start},${w.end})`).join("+");
  return `0.3*sin(2*PI*t*(${pitch}))*between(t,${s.from},${last.end})+${NOISE}`;
}

export type SourceSpec = {
  /** The picture as displayed. */
  width: number;
  height: number;
  seconds: number;
  speech?: Speech;
  audio?: "stereo" | "mono" | "none";
  /** Stored a quarter-turn clockwise with a display matrix that turns it back, as a phone does. */
  rotate?: boolean;
  /** 10-bit HEVC, converted to PQ and tagged BT.2020, as HDR phones record (needs libx265). */
  hdr?: boolean;
};

/** Writes a test source to `file` and returns it. */
export function makeSource(file: string, spec: SourceSpec): string {
  const audio = spec.audio ?? "stereo";
  const inputs = ["-f", "lavfi", "-i", `testsrc2=s=${spec.width}x${spec.height}:r=30:d=${spec.seconds}`];
  if (audio !== "none") inputs.push("-f", "lavfi", "-i", `aevalsrc=exprs='${voice(spec.speech)}':s=48000:d=${spec.seconds}`);
  const sound =
    audio === "none" ? ["-an"] : ["-map", "1:a", "-c:a", "aac", "-b:a", "128k", "-ac", audio === "mono" ? "1" : "2", "-ar", "44100"];
  const picture = spec.hdr
    ? [
        "-vf",
        "zscale=tin=709:pin=709:min=709:t=smpte2084:p=2020:m=2020_ncl:npl=203,format=yuv420p10le",
        "-c:v", "libx265", "-preset", "ultrafast", "-x265-params", "log-level=error:colorprim=bt2020:transfer=smpte2084:colormatrix=bt2020nc",
        "-color_primaries", "bt2020", "-color_trc", "smpte2084", "-colorspace", "bt2020nc", "-tag:v", "hvc1",
      ]
    : ["-c:v", "libx264", "-preset", "ultrafast", "-crf", "23", "-g", "30", "-pix_fmt", "yuv420p", ...(spec.rotate ? ["-vf", "transpose=clock"] : [])];
  if (!spec.rotate) {
    ffmpeg([...inputs, "-map", "0:v", ...picture, ...sound, "-movflags", "+faststart", file]);
    return file;
  }
  // The picture is stored turned, then the display matrix is added while copying.
  const turned = `${file}.turned.mp4`;
  ffmpeg([...inputs, "-map", "0:v", ...picture, ...sound, turned]);
  try {
    ffmpeg(["-display_rotation:v:0", "90", "-i", turned, "-c", "copy", "-movflags", "+faststart", file]);
  } catch {
    // ffmpeg before 6.1 has no -display_rotation; the old rotate tag makes the same matrix.
    ffmpeg(["-i", turned, "-c", "copy", "-metadata:s:v:0", "rotate=270", "-movflags", "+faststart", file]);
  } finally {
    rmSync(turned, { force: true });
  }
  return file;
}

/** ffprobe's view of a rendered file: what the tests assert on. */
export type MediaInfo = {
  width: number;
  height: number;
  videoCodec: string;
  pixFmt: string;
  frameRate: string;
  videoSec: number;
  audioCodec: string | null;
  sampleRate: number | null;
  channels: number | null;
  audioSec: number | null;
  formatSec: number;
  primaries: string | null;
  transfer: string | null;
  matrix: string | null;
  /** A display-matrix rotation left on the output; a render should leave none. */
  rotation: number;
};

type Stream = { [key: string]: unknown; side_data_list?: { rotation?: number }[] };

export function mediaInfo(file: string): MediaInfo {
  const r = spawnSync("ffprobe", ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", file], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`ffprobe failed on ${file}:\n${r.stderr}`);
  const j = JSON.parse(r.stdout) as { streams: Stream[]; format: { duration: string } };
  const v = j.streams.find((s) => s.codec_type === "video");
  if (!v) throw new Error(`${file} has no video`);
  const a = j.streams.find((s) => s.codec_type === "audio");
  const str = (x: unknown): string | null => (x === undefined ? null : String(x));
  return {
    width: Number(v.width),
    height: Number(v.height),
    videoCodec: String(v.codec_name),
    pixFmt: String(v.pix_fmt),
    frameRate: String(v.r_frame_rate),
    videoSec: Number(v.duration),
    audioCodec: a ? String(a.codec_name) : null,
    sampleRate: a ? Number(a.sample_rate) : null,
    channels: a ? Number(a.channels) : null,
    audioSec: a ? Number(a.duration) : null,
    formatSec: Number(j.format.duration),
    primaries: str(v.color_primaries),
    transfer: str(v.color_transfer),
    matrix: str(v.color_space),
    rotation: Number(v.side_data_list?.find((d) => d.rotation !== undefined)?.rotation ?? 0),
  };
}
