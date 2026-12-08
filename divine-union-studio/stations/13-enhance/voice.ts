// Voice tier A for one kept window (WP 1.3, render role; enhance.md 1.5 and
// 6 step 5): high-pass, a capped denoiser, then the tested 5.1-safe EQ,
// de-ess and compression chain with the lane's preset, and some of the
// original kept under it where the lane keeps ambience. Never a denoiser on
// a music-likely window. The denoiser is DeepFilterNet3's `deep-filter`
// 0.5.6 capped at 12 dB (18 dB on a noisy window) with `--atten-lim-db`
// (spike S4, read from its --help), else ffmpeg's afftdn at the same cap with
// noise tracking, which leaves music alone. The limiter's auto-level is off,
// so it only limits and never raises the level.
// Loudness is not set here: render's two-pass loudnorm does it.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readdir } from "node:fs/promises";
import path from "node:path";
import type { MediaTools } from "../09-normalize/tools.ts";
import type { VoicePreset } from "./recipes.ts";
import type { Window } from "./windows.ts";

export type Denoiser = "deep-filter" | "afftdn" | "none";

export type DeepFilter = {
  /** The binary, when the image has it. */
  bin: string | null;
  /** The attenuation-cap flag: `-a, --atten-lim-db <ATTEN_LIM_DB>` in deep-filter 0.5.6's --help (spike S4). */
  attenFlag: string;
};

/** The binary from DEEP_FILTER_BIN, or /usr/local/bin/deep-filter when it's there. */
export function deepFilterFrom(env: NodeJS.ProcessEnv = process.env): DeepFilter {
  const bin = env.DEEP_FILTER_BIN?.trim() || (existsSync("/usr/local/bin/deep-filter") ? "/usr/local/bin/deep-filter" : null);
  return { bin, attenFlag: env.DEEP_FILTER_ATTEN_FLAG?.trim() || "--atten-lim-db" };
}

/** The EQ, de-ess and compression chain (enhance.md 1.5), from the lane's preset. */
export function voiceChain(p: VoicePreset): string {
  return [
    "equalizer=f=250:t=q:w=1.2:g=" + p.mudDb,
    "equalizer=f=3500:t=q:w=1.0:g=" + p.presenceDb,
    `deesser=i=${p.deess}:m=0.5:f=0.5`,
    "acompressor=threshold=-21dB:ratio=3:attack=8:release=120:knee=4:makeup=3dB",
    // level=disabled: alimiter's auto-level (on by default) would raise the whole take.
    "alimiter=limit=-1.5dB:level=disabled",
  ].join(",");
}

export type VoicePlan = { denoiser: Denoiser; capDb: number; preset: VoicePreset; ambience: number };

/** Which denoiser, at what cap. Music-likely windows get none. */
export function planVoice(opts: { preset: VoicePreset; noisy: boolean; musicLikely: boolean; deepFilter: DeepFilter }): VoicePlan {
  const capDb = opts.noisy ? opts.preset.noisyDenoiseDb : opts.preset.denoiseDb;
  const denoiser: Denoiser = opts.musicLikely ? "none" : opts.deepFilter.bin ? "deep-filter" : "afftdn";
  return { denoiser, capDb, preset: opts.preset, ambience: opts.preset.ambience };
}

/**
 * The graph after the denoiser: [0] is the cleaned voice, [1] the original
 * window. The original is mixed back under at `ambience` by amerge and pan,
 * which every ffmpeg since long before 5.1 has (amix's weights and normalize
 * changed over the versions).
 */
export function finishGraph(plan: VoicePlan, withAfftdn: boolean): string {
  const den = withAfftdn ? `afftdn=nr=${plan.capDb}:nf=-40:tn=1,` : "";
  const clean = `[0:a]aformat=sample_rates=48000:channel_layouts=stereo,${den}${voiceChain(plan.preset)}`;
  if (!(plan.ambience > 0)) return `${clean},aformat=sample_rates=48000:channel_layouts=stereo[aout]`;
  const a = Math.round(plan.ambience * 1000) / 1000;
  const k = Math.round((1 - plan.ambience) * 1000) / 1000;
  return (
    `${clean}[c];[1:a]aformat=sample_rates=48000:channel_layouts=stereo,volume=1[o];` +
    `[c][o]amerge=inputs=2,pan=stereo|c0=${k}*c0+${a}*c2|c1=${k}*c1+${a}*c3,aformat=sample_rates=48000:channel_layouts=stereo[aout]`
  );
}

/** Runs deep-filter on a 48 kHz WAV into outDir and returns the file it wrote. */
export async function runDeepFilter(df: DeepFilter, input: string, outDir: string, capDb: number, signal?: AbortSignal): Promise<string> {
  if (!df.bin) throw new Error("deep-filter is not installed");
  const bin = df.bin;
  await new Promise<void>((resolve, reject) => {
    const child = spawn(bin, [df.attenFlag, String(capDb), input, "-o", outDir], { stdio: ["ignore", "ignore", "pipe"], windowsHide: true });
    let err = "";
    child.stderr.on("data", (d: Buffer) => (err = (err + d.toString()).slice(-4000)));
    const onAbort = () => child.kill("SIGKILL");
    signal?.addEventListener("abort", onAbort, { once: true });
    child.on("error", (e) => reject(new Error(`deep-filter could not run: ${e.message}`)));
    child.on("close", (code) => {
      signal?.removeEventListener("abort", onAbort);
      if (code === 0) resolve();
      else reject(new Error(`deep-filter exited with code ${code}\n${err}`));
    });
  });
  const written = (await readdir(outDir)).find((f) => f.toLowerCase().endsWith(".wav"));
  if (!written) throw new Error("deep-filter wrote no file");
  return path.join(outDir, written);
}

export type TierAResult = { original: string; enhanced: string; denoiser: Denoiser; capDb: number };

/**
 * Tier A on one window of a source's FLAC (a link or a path). Writes the
 * original window and the enhanced one, both 48 kHz stereo FLAC, into dir.
 */
export async function tierA(
  tools: MediaTools,
  audio: string,
  w: Window,
  plan: VoicePlan,
  dir: string,
  opts: { deepFilter: DeepFilter; signal?: AbortSignal },
): Promise<TierAResult> {
  const span = (w.outSec - w.inSec).toFixed(3);
  const original = path.join(dir, "original.flac");
  await tools.ffmpeg(["-ss", w.inSec.toFixed(3), "-t", span, "-i", audio, "-af", "aformat=sample_rates=48000:channel_layouts=stereo", "-c:a", "flac", original], {
    signal: opts.signal,
  });
  const highpass = `highpass=f=${plan.preset.highpassHz}:poles=2`;
  const enhanced = path.join(dir, "enhanced.flac");
  let denoiser = plan.denoiser;
  let cleanIn = original;
  if (denoiser === "deep-filter") {
    const hp = path.join(dir, "hp.wav");
    await tools.ffmpeg(["-i", original, "-af", `${highpass},aformat=sample_fmts=s16:sample_rates=48000:channel_layouts=stereo`, "-c:a", "pcm_s16le", hp], { signal: opts.signal });
    const outDir = path.join(dir, "df");
    await mkdir(outDir, { recursive: true });
    try {
      cleanIn = await runDeepFilter(opts.deepFilter, hp, outDir, plan.capDb, opts.signal);
    } catch (err) {
      if (opts.signal?.aborted) throw err;
      // The binary failed: the same cap through afftdn, and the window says so.
      denoiser = "afftdn";
      cleanIn = original;
    }
  }
  const graph = finishGraph(plan, denoiser === "afftdn");
  const pre = denoiser === "deep-filter" ? "" : `${highpass},`;
  const fullGraph = graph.replace("[0:a]aformat", `[0:a]${pre}aformat`);
  await tools.ffmpeg(["-i", cleanIn, "-i", original, "-filter_complex", fullGraph, "-map", "[aout]", "-c:a", "flac", "-ar", "48000", enhanced], { signal: opts.signal });
  return { original, enhanced, denoiser, capDb: plan.capDb };
}

/** True when --help lists the flag as a whole option (not as the start of a longer one: --atten-lim is not --atten-lim-db). */
export function helpListsFlag(help: string, flag: string): boolean {
  const esc = flag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[\\s,])${esc}(?=[\\s=<,]|$)`, "m").test(help);
}

/**
 * /check's line for tier A's denoiser (spike S4 on the image): the binary's
 * help, and whether it lists the cap flag. Not installed is not a failure:
 * tier A then uses afftdn, and the line says so.
 */
export function deepFilterCheck(df: DeepFilter): { name: string; run: () => Promise<string> } {
  return {
    name: "deep-filter",
    run: async () => {
      if (!df.bin) return "not installed: tier A denoises with ffmpeg afftdn";
      const bin = df.bin;
      const help = await new Promise<string>((resolve, reject) => {
        const child = spawn(bin, ["--help"], { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
        let out = "";
        child.stdout.on("data", (d: Buffer) => (out += d.toString()));
        child.stderr.on("data", (d: Buffer) => (out += d.toString()));
        child.on("error", (e) => reject(new Error(`deep-filter could not run: ${e.message}`)));
        child.on("close", () => resolve(out));
      });
      if (!helpListsFlag(help, df.attenFlag)) throw new Error(`deep-filter --help doesn't list ${df.attenFlag}: set DEEP_FILTER_ATTEN_FLAG`);
      return `${help.split(/\r?\n/).find((l) => l.trim())?.trim().slice(0, 60) ?? "deep-filter"}; ${df.attenFlag} listed`;
    },
  };
}
