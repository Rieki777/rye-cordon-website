// ffmpeg and ffprobe for the media stations (WP 1.3): probe a link or a file,
// run a command with a time limit, and stream decoded audio as f32 samples.
// The same 5.1 rule as stations/04-cut/ffmpeg.ts applies: no filter or
// option newer than 5.1 (the notes at the bottom of that file list them).
import { spawn } from "node:child_process";
import { ffmpegFilters, runProcess, stderrTail, type Runner } from "../04-cut/ffmpeg.ts";
import { parseMediaProbe, type MediaProbe, type ProbeJson } from "../../shared/media.ts";

export type MediaToolsOptions = { ffmpeg?: string; ffprobe?: string; run?: Runner };

const MINUTE = 60_000;

export class MediaTools {
  readonly ffmpegPath: string;
  readonly ffprobePath: string;
  private readonly run: Runner;

  constructor(opts: MediaToolsOptions = {}) {
    this.ffmpegPath = opts.ffmpeg ?? "ffmpeg";
    this.ffprobePath = opts.ffprobe ?? "ffprobe";
    this.run = opts.run ?? runProcess;
  }

  async probe(input: string, signal?: AbortSignal): Promise<MediaProbe> {
    const { stdout } = await this.run(this.ffprobePath, ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", input], {
      signal,
      deadline: Date.now() + MINUTE,
      limit: "1-minute",
    });
    return parseMediaProbe(JSON.parse(stdout) as ProbeJson);
  }

  /** Any file's duration and first audio stream, audio-only files included (probe() needs a picture). */
  async audioInfo(input: string, signal?: AbortSignal): Promise<{ durationSec: number; sampleRate: number | null; channels: number | null }> {
    const { stdout } = await this.run(this.ffprobePath, ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", "-select_streams", "a:0", input], {
      signal,
      deadline: Date.now() + MINUTE,
      limit: "1-minute",
    });
    const j = JSON.parse(stdout) as { format?: { duration?: string }; streams?: { duration?: string; sample_rate?: string; channels?: number }[] };
    const s = j.streams?.[0];
    const d = Number(j.format?.duration ?? s?.duration);
    return { durationSec: Number.isFinite(d) ? d : 0, sampleRate: s?.sample_rate ? Number(s.sample_rate) : null, channels: s?.channels ?? null };
  }

  /** Runs ffmpeg with the house flags in front. Returns stderr (filters like ebur128 report there). */
  async ffmpeg(args: readonly string[], opts: { signal?: AbortSignal; limitMs?: number } = {}): Promise<string> {
    const limitMs = opts.limitMs ?? 30 * MINUTE;
    const { stderr } = await this.run(this.ffmpegPath, ["-hide_banner", "-nostdin", "-nostats", "-y", ...args], {
      signal: opts.signal,
      deadline: Date.now() + limitMs,
      limit: `${Math.round(limitMs / MINUTE)}-minute`,
    });
    return stderr;
  }

  filters(): Promise<Set<string>> {
    return ffmpegFilters(this.ffmpegPath);
  }

  /**
   * Decodes the first audio stream (from `at` for `span` seconds, or all of
   * it) to mono f32 at `rate`, handing each chunk of samples to onSamples as
   * it arrives, so an hour of audio never sits in memory. `filters` run
   * before the downmix (a band limit for sync).
   */
  async pcm(
    input: string,
    opts: { rate: number; at?: number; span?: number; filters?: string; signal?: AbortSignal; limitMs?: number },
    onSamples: (chunk: Float32Array) => void,
  ): Promise<number> {
    const args = ["-hide_banner", "-nostdin", "-v", "error", "-dn", "-sn", "-vn"];
    if (opts.at) args.push("-ss", opts.at.toFixed(3));
    if (opts.span) args.push("-t", opts.span.toFixed(3));
    args.push("-i", input, "-map", "0:a:0", "-ac", "1", "-ar", String(opts.rate));
    if (opts.filters) args.push("-af", opts.filters);
    args.push("-f", "f32le", "-");
    const limitMs = opts.limitMs ?? 20 * MINUTE;
    return new Promise((resolve, reject) => {
      const child = spawn(this.ffmpegPath, args, { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
      let carry = Buffer.alloc(0);
      let total = 0;
      let err = "";
      const timer = setTimeout(() => child.kill("SIGKILL"), limitMs);
      const onAbort = () => child.kill("SIGKILL");
      opts.signal?.addEventListener("abort", onAbort, { once: true });
      child.stdout.on("data", (d: Buffer) => {
        const buf = carry.length ? Buffer.concat([carry, d]) : d;
        const usable = buf.length - (buf.length % 4);
        if (usable > 0) {
          // Copy into an aligned buffer: a Float32Array view needs a 4-byte offset.
          const aligned = new Float32Array(usable / 4);
          Buffer.from(aligned.buffer).set(buf.subarray(0, usable));
          total += aligned.length;
          onSamples(aligned);
        }
        carry = Buffer.from(buf.subarray(usable));
      });
      child.stderr.on("data", (d: Buffer) => {
        err = (err + d.toString("utf8")).slice(-16 * 1024);
      });
      child.on("error", (e) => reject(new Error(`ffmpeg could not run: ${e.message}`)));
      child.on("close", (code) => {
        clearTimeout(timer);
        opts.signal?.removeEventListener("abort", onAbort);
        if (opts.signal?.aborted) {
          const e = new Error("ffmpeg was aborted");
          e.name = "AbortError";
          reject(e);
        } else if (code !== 0) reject(new Error(`ffmpeg exited with code ${code}\n${stderrTail(err)}`));
        else resolve(total);
      });
    });
  }

  /**
   * Decodes the picture at `fps`, scaled to w x h, as raw `rgb24` or `gray`
   * frames, one callback per frame (with its time), streamed.
   */
  async frames(
    input: string,
    opts: { fps: number; width: number; height: number; pixFmt: "rgb24" | "bgr24" | "gray"; at?: number; span?: number; signal?: AbortSignal; limitMs?: number },
    onFrame: (frame: Buffer, t: number) => void,
  ): Promise<number> {
    const bytes = opts.width * opts.height * (opts.pixFmt === "gray" ? 1 : 3);
    const args = ["-hide_banner", "-nostdin", "-v", "error", "-dn", "-sn", "-an"];
    if (opts.at) args.push("-ss", opts.at.toFixed(3));
    if (opts.span) args.push("-t", opts.span.toFixed(3));
    args.push("-i", input, "-map", "0:V:0", "-vf", `fps=${opts.fps},scale=w=${opts.width}:h=${opts.height}:flags=area,format=${opts.pixFmt}`);
    args.push("-f", "rawvideo", "-pix_fmt", opts.pixFmt, "-");
    const limitMs = opts.limitMs ?? 30 * MINUTE;
    return new Promise((resolve, reject) => {
      const child = spawn(this.ffmpegPath, args, { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
      let carry: Buffer = Buffer.alloc(0);
      let n = 0;
      let err = "";
      const timer = setTimeout(() => child.kill("SIGKILL"), limitMs);
      const onAbort = () => child.kill("SIGKILL");
      opts.signal?.addEventListener("abort", onAbort, { once: true });
      child.stdout.on("data", (d: Buffer) => {
        carry = carry.length ? Buffer.concat([carry, d]) : d;
        while (carry.length >= bytes) {
          onFrame(Buffer.from(carry.subarray(0, bytes)), (opts.at ?? 0) + n / opts.fps);
          n++;
          carry = carry.subarray(bytes);
        }
      });
      child.stderr.on("data", (d: Buffer) => {
        err = (err + d.toString("utf8")).slice(-16 * 1024);
      });
      child.on("error", (e) => reject(new Error(`ffmpeg could not run: ${e.message}`)));
      child.on("close", (code) => {
        clearTimeout(timer);
        opts.signal?.removeEventListener("abort", onAbort);
        if (opts.signal?.aborted) {
          const e = new Error("ffmpeg was aborted");
          e.name = "AbortError";
          reject(e);
        } else if (code !== 0) reject(new Error(`ffmpeg exited with code ${code}\n${stderrTail(err)}`));
        else resolve(n);
      });
    });
  }

  /** All of the decoded audio in one array: only for short windows (sync windows, enhance windows). */
  async pcmAll(input: string, opts: { rate: number; at?: number; span?: number; filters?: string; signal?: AbortSignal }): Promise<Float32Array> {
    const parts: Float32Array[] = [];
    const n = await this.pcm(input, opts, (c) => parts.push(c));
    const out = new Float32Array(n);
    let at = 0;
    for (const p of parts) {
      out.set(p, at);
      at += p.length;
    }
    return out;
  }
}
