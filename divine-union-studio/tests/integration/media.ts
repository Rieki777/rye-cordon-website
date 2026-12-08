// Test sources made with ffmpeg's lavfi: a testsrc2 picture and one sine tone
// per "word", so a render can be checked against known word timings. Used by
// the integration tests and acceptance test 17, which skip when ffmpeg is not
// on PATH.
import { spawnSync } from "node:child_process";
import { rmSync } from "node:fs";
import path from "node:path";
import type { Transcript } from "../../shared/transcript.ts";
import type { TimedWord } from "../../stations/04-cut/renderer.ts";

const run = (cmd: string, args: string[]): { ok: boolean; out: string } => {
  const r = spawnSync(cmd, args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, windowsHide: true });
  return { ok: r.status === 0, out: `${r.stdout ?? ""}${r.stderr ?? ""}` };
};

/**
 * Whether ffmpeg and ffprobe run at all, and which optional encoders this
 * build has. With DU_REQUIRE_MEDIA_TOOLS=1 (the image's verify stage) a
 * missing one is an error instead of a skip, so the build can't pass by
 * testing nothing.
 */
export function mediaTools(): { ffmpeg: boolean; x265: boolean } {
  const ffmpeg = run("ffmpeg", ["-hide_banner", "-version"]).ok && run("ffprobe", ["-hide_banner", "-version"]).ok;
  const x265 = ffmpeg && /\blibx265\b/.test(run("ffmpeg", ["-hide_banner", "-encoders"]).out);
  if (process.env.DU_REQUIRE_MEDIA_TOOLS === "1" && !(ffmpeg && x265)) {
    throw new Error(`DU_REQUIRE_MEDIA_TOOLS is set, but ${ffmpeg ? "ffmpeg has no libx265" : "ffmpeg or ffprobe won't run"}`);
  }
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

/**
 * A tone while each word sounds, over a faint noise floor, so the pauses
 * sound like a room. `delay` is where the track starts in the file, so the
 * words still sound at their times in the file.
 */
function voice(s: Speech | undefined, delay = 0): string {
  const said = s ? speech(s.from, s.to) : [];
  const last = said.at(-1);
  if (!s || !last) return NOISE;
  const t = delay ? `(t+${delay})` : "t";
  const phase = `mod(${t}-${s.from},${BLOCK_SEC})`;
  const pitch = BLOCK.map((w, i) => `${TONES[i % TONES.length]}*between(${phase},${w.start},${w.end})`).join("+");
  return `0.3*sin(2*PI*${t}*(${pitch}))*between(${t},${s.from},${last.end})+${NOISE}`;
}

export type SourceSpec = {
  /** The picture as displayed. */
  width: number;
  height: number;
  seconds: number;
  speech?: Speech;
  /**
   * stereo and mono are plain AAC. 4ch is four AAC channels in a layout
   * ffmpeg can't place (its encoder's program config lists the center after
   * the front pair), so it reads back unspecified, as some phone files do.
   * Its speech is on channels 0 and 1, a steady 1 kHz tone on 2, silence on
   * 3: a render that plays anything but channels 0 and 1 hums between words.
   */
  audio?: "stereo" | "mono" | "4ch" | "5.1" | "none";
  /** The audio track starts this many seconds after the picture. */
  audioDelay?: number;
  /**
   * Stored a quarter-turn clockwise with a display matrix that turns it back,
   * as a phone does (true or 90); 270 stores it turned the other way.
   */
  rotate?: boolean | 90 | 270;
  /** Frames per second. Default 30. */
  fps?: number;
  /** 10-bit HEVC tagged BT.2020, as HDR phones record: PQ (true or "pq") or HLG ("hlg", as iPhones do). Needs libx265. */
  hdr?: boolean | "pq" | "hlg" | "untagged";
  /** Full-range 8-bit (yuvj420p, color_range pc), as some phones and webcams write. */
  fullRange?: boolean;
  /**
   * What an iPhone adds besides its picture and AAC (write a .mov): a second,
   * silent, four-channel audio track standing in for its spatial audio, a
   * timecode track standing in for its metadata tracks (ffmpeg can't write
   * mebx), and Core Media's handler names.
   */
  phoneTracks?: boolean;
};

/** Writes a test source to `file` and returns it. */
export function makeSource(file: string, spec: SourceSpec): string {
  const audio = spec.audio ?? "stereo";
  const delay = spec.audioDelay ?? 0;
  const fps = spec.fps ?? 30;
  const inputs = ["-f", "lavfi", "-i", `testsrc2=s=${spec.width}x${spec.height}:r=${fps}:d=${spec.seconds}`];
  const streams = ["-map", "0:v:0"];
  if (audio !== "none") {
    const said = voice(spec.speech, delay);
    const exprs = audio === "4ch" ? `${said}|${said}|0.3*sin(2*PI*1000*t)|0` : audio === "5.1" ? `0.2*(${said})|0.2*(${said})|${said}|0|0.1*(${said})|0.1*(${said})` : said;
    const layout = audio === "5.1" ? ":c=5.1" : "";
    // -itsoffset moves the track's timestamps, so the file starts its audio late.
    inputs.push(...(delay ? ["-itsoffset", String(delay)] : []), "-f", "lavfi", "-i", `aevalsrc=exprs='${exprs}':s=48000${layout}:d=${spec.seconds - delay}`);
    // A program config element for 4.0 is what leaves the layout unspecified on the way back in.
    const channels = audio === "4ch" ? ["-aac_pce:a:0", "1"] : audio === "5.1" ? [] : ["-ac:a:0", audio === "mono" ? "1" : "2"];
    streams.push("-map", "1:a:0", "-c:a:0", "aac", "-b:a:0", "128k", "-ar:a:0", "44100", ...channels);
  }
  if (spec.phoneTracks) {
    inputs.push("-f", "lavfi", "-i", `anullsrc=r=48000:cl=4.0:d=${spec.seconds}`);
    streams.push("-map", `${inputs.filter((a) => a === "-i").length - 1}:a:0`, "-c:a:1", "aac", "-b:a:1", "96k");
  }
  const tracks = spec.phoneTracks
    ? [
        "-timecode", "00:00:00:00", "-metadata", "creation_time=2026-09-29T21:40:03Z",
        "-metadata:s:v:0", "handler_name=Core Media Video", "-metadata:s:a", "handler_name=Core Media Audio",
      ]
    : [];
  // "untagged": HLG pixels in BT.2020 with no transfer tag on the stream, as some apps write.
  const untagged = spec.hdr === "untagged";
  const transfer = spec.hdr === "hlg" || untagged ? "arib-std-b67" : spec.hdr ? "smpte2084" : null;
  const counter = spec.rotate === 270;
  const turn = spec.rotate ? `,transpose=${counter ? "cclock" : "clock"}` : "";
  const picture = transfer
    ? [
        "-vf",
        `zscale=tin=709:pin=709:min=709:t=${transfer}:p=2020:m=2020_ncl:npl=203,format=yuv420p10le${untagged ? ",setparams=color_trc=unknown" : ""}${turn}`,
        "-c:v", "libx265", "-preset", "ultrafast",
        "-x265-params", untagged ? "log-level=error:colorprim=bt2020:colormatrix=bt2020nc" : `log-level=error:colorprim=bt2020:transfer=${transfer}:colormatrix=bt2020nc`,
        "-color_primaries", "bt2020", ...(untagged ? [] : ["-color_trc", transfer]), "-colorspace", "bt2020nc", "-tag:v", "hvc1",
      ]
    : spec.fullRange
      ? // True full-range content: the left half luma 0, the right half 255, written as raw yuvj420p codes.
        ["-vf", `format=yuvj420p,geq=lum='if(lt(X,W/2),0,255)':cb=128:cr=128${turn}`, "-c:v", "libx264", "-preset", "ultrafast", "-crf", "18", "-g", String(fps), "-pix_fmt", "yuvj420p", "-color_range", "pc"]
      : ["-c:v", "libx264", "-preset", "ultrafast", "-crf", "23", "-g", String(fps), "-pix_fmt", "yuv420p", ...(spec.rotate ? ["-vf", turn.slice(1)] : [])];
  if (!spec.rotate) {
    ffmpeg([...inputs, ...streams, ...picture, ...tracks, "-movflags", "+faststart", file]);
    return file;
  }
  // The picture is stored turned, then the display matrix (and any timecode track) is added while copying.
  const turned = `${file}.turned${path.extname(file)}`;
  ffmpeg([...inputs, ...streams, ...picture, turned]);
  try {
    ffmpeg(["-display_rotation:v:0", counter ? "-90" : "90", "-i", turned, "-map", "0", "-c", "copy", ...tracks, "-movflags", "+faststart", file]);
  } catch {
    // ffmpeg before 6.1 has no -display_rotation; the old rotate tag makes the same matrix.
    ffmpeg(["-i", turned, "-map", "0", "-c", "copy", "-metadata:s:v:0", `rotate=${counter ? 90 : 270}`, ...tracks, "-movflags", "+faststart", file]);
  } finally {
    rmSync(turned, { force: true });
  }
  return file;
}

/**
 * When sound starts in a file's first audio stream, in seconds: the end of
 * its leading silence, or 0 when it has none. A file silent throughout ends
 * its silence at its end.
 */
export function firstSound(file: string): number {
  const r = run("ffmpeg", ["-hide_banner", "-nostdin", "-i", file, "-map", "0:a:0", "-af", "silencedetect=noise=-30dB:d=0.1", "-f", "null", "-"]);
  if (!r.ok) throw new Error(`ffmpeg couldn't read the sound of ${file}:\n${r.out.slice(-2000)}`);
  const start = /silence_start: (-?[\d.]+)/.exec(r.out);
  if (!start || Number(start[1]) > 0.02) return 0;
  return Number(/silence_end: ([\d.]+)/.exec(r.out)?.[1] ?? Number.NaN);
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
