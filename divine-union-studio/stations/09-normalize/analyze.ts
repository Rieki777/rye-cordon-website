// Analyze (WP 1.3, render role): the signals every later station reads, from
// the proxy and the FLAC normalize made. Output signals/{id}/signals.json and
// the source_media row's voice scores and tier.
// - loudness every 100 ms (ebur128 momentary, through ametadata to a file:
//   the per-frame log lines would flood stderr), integrated loudness, silences;
// - scene cuts (select on the scene score);
// - per shot: mean color, luma, center luma, noise, shake (picture-stats.ts);
// - faces at 5 fps (faces.ts: YuNet, or none when the model is missing), with
//   the speaker diarization gives, and each face's luma for exposure;
// - voice scores and the tier they pick (voice-scores.ts).
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { getJson, putJson, type BlobStore } from "../../shared/blob.ts";
import type { Db } from "../../shared/db/client.ts";
import { sourceMedia, transcripts } from "../../shared/db/schema.ts";
import type { Transcript } from "../../shared/transcript.ts";
import { filterPath } from "../04-cut/plan.ts";
import { defaultMediaRecipe, mediaRecipe, recipeKey, thresholdsOf, type Recipe } from "../13-enhance/recipes.ts";
import { NoFaceDetector, loadFaceDetector, withSpeakers, type FaceBox, type FaceDetector } from "./faces.ts";
import { signalsKeyOf } from "./normalize.ts";
import { MOTION_H, MOTION_W, frameStat, motionPlane, phaseShift, shotsOf, type FrameStat, type Shot } from "./picture-stats.ts";
import type { MediaTools } from "./tools.ts";
import { SCORE_RATE, VoiceScorer, chooseTier, type TimedSpan, type VoiceScores } from "./voice-scores.ts";

export const SIGNALS_VERSION = 1;

export type Signals = {
  version: number;
  sourceId: string;
  recipe: string;
  durationSec: number;
  loudness: { stepSec: number; momentary: number[]; integratedLufs: number | null };
  silences: { start: number; end: number }[];
  scenes: number[];
  shots: Shot[];
  /** Global motion between frames at `fps`, in pixels of a plane `width` wide: stabilization measures its crop on it. */
  motion: { fps: number; width: number; height: number; t0: number; dx: number[]; dy: number[] };
  /** Faces at 5 fps, in 0-1 of the frame; [] when the detector found none or there is none (faceDetector "none"). */
  faces: FaceBox[];
  faceDetector: string;
  voice: VoiceScores;
  voiceTier: "A" | "B";
  voiceReasons: string[];
  musicLikely: boolean;
  flags: string[];
};

const STATS_FPS = 2;
const STATS_W = 160;
const STATS_H = 90;
const MOTION_FPS = 10;
const FACE_FPS = 5;

/** ametadata/metadata print files: "frame:N pts:P pts_time:T" then "key=value" lines. */
export function parseMetadataPrint(text: string, key: string): { t: number; value: number }[] {
  const out: { t: number; value: number }[] = [];
  let t = Number.NaN;
  for (const line of text.split(/\r?\n/)) {
    const time = /pts_time:([-\d.]+)/.exec(line);
    if (time) {
      t = Number(time[1]);
      continue;
    }
    const kv = line.split("=");
    if (kv[0]?.trim() === key && Number.isFinite(t)) out.push({ t, value: Number(kv[1]) });
  }
  return out;
}

export function parseSilences(stderr: string): { start: number; end: number }[] {
  const out: { start: number; end: number }[] = [];
  let start: number | null = null;
  for (const line of stderr.split(/\r?\n/)) {
    const s = /silence_start: (-?[\d.]+)/.exec(line);
    if (s) start = Math.max(0, Number(s[1]));
    const e = /silence_end: ([\d.]+)/.exec(line);
    if (e && start !== null) {
      out.push({ start, end: Number(e[1]) });
      start = null;
    }
  }
  return out;
}

/** The integrated loudness in ebur128's summary at the end of its log. */
export function parseIntegrated(stderr: string): number | null {
  const at = stderr.lastIndexOf("Integrated loudness:");
  if (at < 0) return null;
  const m = /I:\s+(-?[\d.]+) LUFS/.exec(stderr.slice(at));
  return m ? Number(m[1]) : null;
}

export async function analyzeMedia(
  tools: MediaTools,
  input: {
    sourceId: string;
    proxy: string;
    audio: string;
    durationSec: number;
    words: readonly TimedSpan[] | null;
    utterances?: readonly { start: number; end: number; speaker: number }[];
  },
  opts: { faces?: FaceDetector; recipe?: Recipe; signal?: AbortSignal } = {},
): Promise<Signals> {
  const recipe = opts.recipe ?? defaultMediaRecipe("enhance");
  const dir = await mkdtemp(path.join(tmpdir(), "analyze-"));
  const flags: string[] = [];
  try {
    // Loudness: 100 ms frames so ametadata prints one line per step.
    const lfile = path.join(dir, "loud.txt");
    const loudLog = await tools.ffmpeg(
      ["-i", input.audio, "-af", `asetnsamples=n=4800,ebur128=metadata=1,ametadata=mode=print:key=lavfi.r128.M:file=${filterPath(lfile)}`, "-f", "null", "-"],
      { signal: opts.signal },
    );
    const momentary = parseMetadataPrint(await readFile(lfile, "utf8").catch(() => ""), "lavfi.r128.M").map((m) => Math.round(m.value * 10) / 10);
    const silenceLog = await tools.ffmpeg(["-i", input.audio, "-af", "silencedetect=noise=-35dB:d=0.5", "-f", "null", "-"], { signal: opts.signal });
    // Scene cuts on the proxy.
    const sfile = path.join(dir, "scenes.txt");
    await tools.ffmpeg(["-i", input.proxy, "-an", "-vf", `select=gt(scene\\,0.3),metadata=mode=print:file=${filterPath(sfile)}`, "-f", "null", "-"], {
      signal: opts.signal,
    });
    const scenes = parseMetadataPrint(await readFile(sfile, "utf8").catch(() => ""), "lavfi.scene_score").map((s) => Math.round(s.t * 1000) / 1000);
    // Picture statistics, faces, motion.
    const stats: FrameStat[] = [];
    const detector = opts.faces ?? new NoFaceDetector();
    await tools.frames(input.proxy, { fps: STATS_FPS, width: STATS_W, height: STATS_H, pixFmt: "rgb24", signal: opts.signal }, (f, t) => {
      stats.push(frameStat(f, STATS_W, STATS_H, t));
    });
    let faces: FaceBox[] = [];
    if (detector.name !== "none") {
      const pending: Promise<FaceBox[]>[] = [];
      // One frame at a time through the model; the decode streams ahead of it.
      let chain: Promise<unknown> = Promise.resolve();
      await tools.frames(input.proxy, { fps: FACE_FPS, ...detector.frame, pixFmt: "bgr24", signal: opts.signal }, (f, t) => {
        const p = chain.then(() => detector.detect(f, Math.round(t * 1000) / 1000));
        chain = p.catch(() => undefined);
        pending.push(p);
      });
      faces = withSpeakers((await Promise.all(pending)).flat(), input.utterances ?? []);
    }
    const motions: { t: number; dx: number; dy: number }[] = [];
    let prev: Float64Array | null = null;
    await tools.frames(input.proxy, { fps: MOTION_FPS, width: MOTION_W, height: MOTION_H + 8, pixFmt: "gray", signal: opts.signal }, (f, t) => {
      const plane = motionPlane(f, MOTION_W, MOTION_H + 8);
      if (prev) {
        const s = phaseShift(prev, plane);
        motions.push({ t, dx: s.dx, dy: s.dy });
      }
      prev = plane;
    });
    // Voice.
    const scorer = new VoiceScorer(input.words);
    await tools.pcm(input.audio, { rate: SCORE_RATE, signal: opts.signal }, (c) => scorer.push(c));
    const voice = scorer.result();
    const tier = chooseTier(voice, thresholdsOf(recipe));
    if (!input.words) flags.push("no_transcript");
    return {
      version: SIGNALS_VERSION,
      sourceId: input.sourceId,
      recipe: recipeKey(recipe),
      durationSec: input.durationSec,
      loudness: { stepSec: 0.1, momentary, integratedLufs: parseIntegrated(loudLog) },
      silences: parseSilences(silenceLog),
      scenes,
      shots: shotsOf(input.durationSec, scenes, stats, motions, faces),
      motion: { fps: MOTION_FPS, width: MOTION_W, height: MOTION_H, t0: motions[0]?.t ?? 0, dx: motions.map((m) => m.dx), dy: motions.map((m) => m.dy) },
      faces,
      faceDetector: detector.name,
      voice,
      voiceTier: tier.tier,
      voiceReasons: tier.reasons,
      musicLikely: tier.musicLikely,
      flags,
    };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** The transcript's words as spans, or null when there is none (or it has no timings). */
export async function wordsOf(db: Db, blobs: BlobStore, sourceId: string): Promise<{ words: TimedSpan[] | null; transcript: Transcript | null }> {
  const [row] = await db.select().from(transcripts).where(eq(transcripts.sourceId, sourceId));
  if (!row) return { words: null, transcript: null };
  const t = (await getJson(blobs, row.r2Key)) as Transcript;
  const words = t.utterances.flatMap((u) => u.words.map((w) => ({ start: w.start, end: w.end })));
  return { words: words.length ? words : null, transcript: t };
}

/** Analyzes a normalized source: signals.json to R2, scores and tier on source_media. */
export async function analyzeSource(
  deps: { db: Db; blobs: BlobStore; tools: MediaTools; faces?: FaceDetector },
  sourceId: string,
  opts: { signal?: AbortSignal } = {},
): Promise<Signals> {
  const [media] = await deps.db.select().from(sourceMedia).where(eq(sourceMedia.sourceId, sourceId));
  if (!media?.proxyKey || !media.audioKey) throw new Error(`source ${sourceId} is not normalized yet`);
  const dir = await mkdtemp(path.join(tmpdir(), `an-${sourceId}-`));
  try {
    // The proxy and FLAC are small: read them locally, the analysis decodes each more than once.
    const proxy = path.join(dir, "proxy.mp4");
    const audio = path.join(dir, "audio.flac");
    await deps.blobs.download(media.proxyKey, proxy);
    await deps.blobs.download(media.audioKey, audio);
    const { words, transcript } = await wordsOf(deps.db, deps.blobs, sourceId);
    const durationSec = Number((media.probe as { durationSec?: number }).durationSec ?? 0);
    const recipe = await mediaRecipe(deps.db, "enhance");
    // YuNet when the image has it; the fallback (center luma) otherwise, said in the signals.
    const pw = Number((media.probe as { width?: number }).width ?? 16);
    const ph = Number((media.probe as { height?: number }).height ?? 9);
    const faces = deps.faces ?? (await loadFaceDetector({ width: pw, height: ph })).detector;
    const signals = await analyzeMedia(
      deps.tools,
      { sourceId, proxy, audio, durationSec, words, utterances: transcript?.utterances ?? [] },
      { faces, recipe, signal: opts.signal },
    );
    const key = signalsKeyOf(sourceId);
    await putJson(deps.blobs, key, signals);
    await deps.db
      .update(sourceMedia)
      .set({ signalsKey: key, voiceScores: { ...signals.voice, reasons: signals.voiceReasons, musicLikely: signals.musicLikely }, voiceTier: signals.voiceTier, analyzedAt: new Date() })
      .where(eq(sourceMedia.sourceId, sourceId));
    return signals;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
