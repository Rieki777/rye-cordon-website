// The picture and the encode (WP 1.5). Each picture span (one framing piece
// of one segment, from one file) is its own input, read on the piece's fps
// grid from its seek point, trimmed on whole frames, framed and scaled to the
// variant's size; the spans join with concat, take the lane grade, then the
// graphics overlay windows (each with its frame 0 at its start, spike S1's
// setpts form), then the libass fallback captions (last), and finally
// setpts=N/fps/TB, so the encoder sees exact constant timestamps and keeps
// every frame (S1 saw the naive composite drop 4 to 6 of 450).
//
// Everything here is in 5.1 (the list at the bottom of
// stations/04-cut/ffmpeg.ts): sendcmd(f) with crop's x and y commands, crop
// (exact), fps(start_time), tpad(stop, stop_mode=clone), trim(end_frame),
// setpts with N and TB, scale, boxblur, lutyuv, overlay(eof_action, format),
// concat, curves, noise, ass(fontsdir), setparams, format; the encoder flags
// -profile:v, -g, -keyint_min, -sc_threshold, -flags +cgop, -threads,
// -fflags +bitexact, -flags:v and -flags:a +bitexact.
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { filterPath } from "../04-cut/plan.ts";
import type { MediaTools } from "../09-normalize/tools.ts";
import { sendcmdFile, type PicturePiece, type Size } from "./framing.ts";

/** One run of frames from one file, framed one way. */
export type PictureSpan = {
  input: string;
  /** Seconds into the file. */
  seek: number;
  frames: number;
  /** The file's picture as displayed. */
  source: Size;
  /** A chain that makes the file SDR BT.709 at its own size (raw sources), or null when it already is. */
  toSdr: string | null;
  framing: PicturePiece;
};

export type OverlayWindowInput = { input: string; startFrame: number; frames: number };

export type EncodeSettings = { preset: string; crf: number; threads: number; audioKbps: number };
export const DEFAULT_ENCODE: EncodeSettings = { preset: "medium", crf: 18, threads: 8, audioKbps: 192 };

export type AssemblePlan = {
  size: Size;
  fps: number;
  spans: PictureSpan[];
  grade: string | null;
  overlays: OverlayWindowInput[];
  ass: { path: string; fontsDir: string } | null;
  /** The mixed WAV (mix.ts). */
  audio: string;
  out: string;
  encode: EncodeSettings;
};

/**
 * The most frames a span may be padded with its last frame (a source that ends a
 * frame or two early on the grid). A longer shortfall leaves the render short,
 * and the frame count against the plan fails it (station.ts).
 */
export const PAD_FRAMES = 2;
const BT709_FRAMES = "setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv";
export const totalFrames = (spans: readonly PictureSpan[]): number => spans.reduce((n, s) => n + s.frames, 0);

/** The framing chain of one span, from [in] to [out] at the output size. Crop positions come from its sendcmd file. */
export function spanFraming(span: PictureSpan, size: Size, i: number, cmdFile: string | null, input: string, output: string): string {
  const { width: W, height: H } = size;
  const f = span.framing;
  if (f.kind === "crop") {
    const at = f.path[0] ?? { x: 0, y: 0 };
    const cmd = cmdFile ? `sendcmd=f=${filterPath(cmdFile)},` : "";
    return `${input}${cmd}crop@fr${i}=w=${f.crop.width}:h=${f.crop.height}:x=${at.x}:y=${at.y}:exact=1,scale=w=${W}:h=${H}:flags=lanczos,setsar=1${output}`;
  }
  if (f.kind === "center") {
    return (
      `${input}crop=w=2*trunc(min(iw\\,ih*${W}/${H})/2):h=2*trunc(min(ih\\,iw*${H}/${W})/2),` + `scale=w=${W}:h=${H}:flags=lanczos,setsar=1${output}`
    );
  }
  // fit: the whole picture on a blurred, darker copy of itself (the cut renderer's look).
  const bw = Math.round(W / 4);
  const bh = Math.round(H / 4);
  return (
    `${input}split=2[fg${i}][bg${i}];` +
    `[bg${i}]scale=w=${bw}:h=${bh}:force_original_aspect_ratio=increase:flags=bilinear,crop=w=${bw}:h=${bh},` +
    `boxblur=luma_radius=10:luma_power=2,lutyuv=y=val*0.62,scale=w=${W}:h=${H}:flags=bilinear[bgs${i}];` +
    `[fg${i}]scale=w=${W}:h=${H}:force_original_aspect_ratio=decrease:force_divisible_by=2:flags=lanczos[fgs${i}];` +
    `[bgs${i}][fgs${i}]overlay=x=(W-w)/2:y=(H-h)/2,setsar=1${output}`
  );
}

/** The whole -filter_complex. Inputs: the spans, then the overlay windows; the audio is the last input. */
export function pictureGraph(plan: Omit<AssemblePlan, "audio" | "out" | "encode">, cmdFiles: readonly (string | null)[]): string {
  const parts: string[] = [];
  const { fps } = plan;
  plan.spans.forEach((s, i) => {
    const sdr = s.toSdr ? `${s.toSdr},` : "";
    parts.push(`[${i}:V:0]${sdr}fps=${fps}:start_time=0,tpad=stop=${PAD_FRAMES}:stop_mode=clone,trim=end_frame=${s.frames},setpts=PTS-STARTPTS,format=yuv420p[t${i}]`);
    parts.push(spanFraming(s, plan.size, i, cmdFiles[i] ?? null, `[t${i}]`, `[p${i}]`));
  });
  const n = plan.spans.length;
  if (n === 0) throw new Error("nothing to render: no picture spans");
  parts.push(n > 1 ? `${plan.spans.map((_, i) => `[p${i}]`).join("")}concat=n=${n}:v=1:a=0[vcat]` : "[p0]null[vcat]");
  let at = "[vcat]";
  if (plan.grade) {
    parts.push(`${at}${plan.grade}[vg]`);
    at = "[vg]";
  }
  plan.overlays.forEach((o, k) => {
    const idx = n + k;
    // Frame 0 of the window lands on its start frame (rule 4), on exact frame times (S1).
    parts.push(`[${idx}:v:0]format=yuva444p,setpts=(N+${o.startFrame})/(${fps}*TB)[ov${k}]`);
    parts.push(`${at}[ov${k}]overlay=x=0:y=0:eof_action=pass:format=auto[vo${k}]`);
    at = `[vo${k}]`;
  });
  const ass = plan.ass ? `ass=filename=${filterPath(plan.ass.path)}:fontsdir=${filterPath(plan.ass.fontsDir)},` : "";
  parts.push(`${at}${ass}setpts=N/(${fps}*TB),format=yuv420p,${BT709_FRAMES}[vout]`);
  return parts.join(";");
}

export function encodeArgs(e: EncodeSettings, fps: number, frames: number): string[] {
  const gop = String(Math.round(fps * 2));
  return [
    "-c:v", "libx264", "-preset", e.preset, "-crf", String(e.crf), "-profile:v", "high", "-pix_fmt", "yuv420p",
    "-r", String(fps), "-g", gop, "-keyint_min", gop, "-sc_threshold", "0", "-flags", "+cgop", "-threads", String(e.threads),
    "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-color_range", "tv",
    "-c:a", "aac", "-b:a", `${e.audioKbps}k`, "-ar", "48000", "-ac", "2",
    "-frames:v", String(frames),
    "-movflags", "+faststart", "-map_metadata", "-1", "-map_chapters", "-1",
    "-fflags", "+bitexact", "-flags:v", "+bitexact", "-flags:a", "+bitexact",
  ];
}

/** A presigned link drops now and then on a long read: reconnect rather than end early (http protocol options, in 5.1). */
export const httpInput = (input: string): string[] => (/^https?:\/\//i.test(input) ? ["-reconnect", "1", "-reconnect_streamed", "1", "-reconnect_delay_max", "10"] : []);

/** The ffmpeg argv for the encode, after writing each crop span's sendcmd file into `workDir`. */
export async function assembleArgs(plan: AssemblePlan, workDir: string): Promise<string[]> {
  const cmdFiles: (string | null)[] = [];
  for (const [i, s] of plan.spans.entries()) {
    if (s.framing.kind !== "crop" || s.framing.path.length < 2) {
      cmdFiles.push(null);
      continue;
    }
    const file = path.join(workDir, `crop-${i}.cmd`);
    await writeFile(file, sendcmdFile(s.framing, plan.fps, `fr${i}`), "utf8");
    cmdFiles.push(file);
  }
  // -xerror: a read error stops the render instead of turning into an early end.
  const args: string[] = ["-xerror"];
  // A quarter frame early, so the first frame kept is the one at `seek` (not a duplicate the fps grid makes of the next).
  for (const s of plan.spans) args.push("-threads", "2", ...httpInput(s.input), "-dn", "-sn", "-an", "-ss", Math.max(0, s.seek - 0.25 / plan.fps).toFixed(6), "-t", ((s.frames + 2) / plan.fps + 0.5).toFixed(6), "-i", s.input);
  for (const o of plan.overlays) args.push("-i", o.input);
  args.push("-i", plan.audio);
  const audioIdx = plan.spans.length + plan.overlays.length;
  const frames = totalFrames(plan.spans);
  return [...args, "-filter_complex", pictureGraph(plan, cmdFiles), "-map", "[vout]", "-map", `${audioIdx}:a:0`, ...encodeArgs(plan.encode, plan.fps, frames), plan.out];
}

/** Runs the encode. The time limit scales with the frames (about 4x real time at 1080x1920, plus a floor). */
export async function assemble(tools: MediaTools, plan: AssemblePlan, workDir: string, signal?: AbortSignal): Promise<void> {
  const frames = totalFrames(plan.spans);
  const pixels = (plan.size.width * plan.size.height) / (1080 * 1920);
  const limitMs = Math.round(10 * 60_000 + (frames / plan.fps) * 4_000 * Math.max(0.5, pixels));
  await tools.ffmpeg(await assembleArgs(plan, workDir), { signal, limitMs });
}
