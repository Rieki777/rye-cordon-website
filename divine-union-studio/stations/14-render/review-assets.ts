// The review room's assets (WP 1.5), all made from the finished file: a
// proxy (CFR, a keyframe each second, 1280 on the long edge, faststart), a
// poster, a sprite sheet with its WebVTT thumbnail track, and for the master
// a phone-size contact sheet (frames at each beat and every 3 s, tiles
// 360x640) and a hook sheet (6 frames from the first 2 s) for the critic
// (1.8), each scaled to at most 1568 px on the long edge for the critic's
// run. Filters, all in 5.1: scale (flags=area), select with n, tile, fps.
import { writeFile } from "node:fs/promises";
import path from "node:path";
import type { MediaTools } from "../09-normalize/tools.ts";

/** Where a render's WebVTT captions live (only for captions it doesn't burn in): next to its cues. */
export const captionsVttKeyOf = (reviewDir: string): string => `${reviewDir}/captions.vtt`;

const vttTime = (s: number): string => {
  const ms = Math.max(0, Math.round(s * 1000));
  const p = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${p(Math.floor(ms / 3_600_000))}:${p(Math.floor((ms % 3_600_000) / 60_000))}:${p(Math.floor((ms % 60_000) / 1000))}.${p(ms % 1000, 3)}`;
};

/** A render's caption cues (output seconds) as WebVTT. */
export function cuesVtt(cues: readonly { text: string; start: number; end: number }[]): string {
  return `WEBVTT\n\n${cues.map((c, i) => `${i + 1}\n${vttTime(c.start)} --> ${vttTime(Math.max(c.end, c.start + 0.001))}\n${c.text.replace(/\*([^*]+)\*/g, "<i>$1</i>").replace(/-->/g, "->")}`).join("\n\n")}\n`;
}

export const SPRITE_COLS = 10;
export const SPRITE_WIDTH = 160;

const even = (x: number) => Math.max(2, 2 * Math.round(x / 2));

/** The proxy's size: long edge 1280, even sides. */
export function proxySize(width: number, height: number, longEdge = 1280): { width: number; height: number } {
  const s = longEdge / Math.max(width, height);
  return { width: even(width * s), height: even(height * s) };
}

/** Seconds between sprite thumbnails: one a second, at most about 100 thumbnails. */
export const spriteStep = (durationSec: number): number => Math.max(1, Math.ceil(durationSec / 100));

/** The WebVTT thumbnail track for a sprite sheet: one cue per thumbnail, pointing at its tile. */
export function spriteVtt(durationSec: number, step: number, tile: { width: number; height: number }, file = "sprite.jpg", cols = SPRITE_COLS): string {
  const n = Math.max(1, Math.ceil(durationSec / step));
  const ts = (s: number) => {
    const ms = Math.round(s * 1000);
    const h = Math.floor(ms / 3_600_000);
    const m = Math.floor((ms % 3_600_000) / 60_000);
    const sec = Math.floor((ms % 60_000) / 1000);
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}.${String(ms % 1000).padStart(3, "0")}`;
  };
  const cues = Array.from({ length: n }, (_, i) => {
    const x = (i % cols) * tile.width;
    const y = Math.floor(i / cols) * tile.height;
    return `${ts(i * step)} --> ${ts(Math.min(durationSec, (i + 1) * step))}\n${file}#xywh=${x},${y},${tile.width},${tile.height}`;
  });
  return `WEBVTT\n\n${cues.join("\n\n")}\n`;
}

/** The most tiles one contact sheet holds: a long-form's sheet stays far under JPEG's 65,500 px limit. */
export const MAX_CONTACT_TILES = 60;
/** JPEG's largest side, in pixels. */
export const JPEG_MAX_SIDE = 65_500;

/**
 * Frame numbers for the contact sheet: each beat's start and a frame every 3 s
 * (spaced wider on a long piece), sorted, unique, inside the file, at most
 * MAX_CONTACT_TILES (beats first, then the even spacing, thinned evenly).
 */
export function contactFrames(beatStarts: readonly number[], durationSec: number, fps: number): number[] {
  const last = Math.max(0, Math.round(durationSec * fps) - 1);
  const frame = (t: number) => Math.min(last, Math.max(0, Math.round(t * fps)));
  const beats = [...new Set(beatStarts.map(frame))].sort((a, b) => a - b);
  const keptBeats = thin(beats, Math.min(beats.length, Math.floor(MAX_CONTACT_TILES / 2)));
  const room = MAX_CONTACT_TILES - keptBeats.length;
  const step = Math.max(3, durationSec / Math.max(1, room - 1));
  const even = Array.from({ length: Math.floor(durationSec / step) + 1 }, (_, i) => frame(i * step));
  const all = [...new Set([...keptBeats, ...even])].sort((a, b) => a - b);
  return thin(all, MAX_CONTACT_TILES);
}

/** n items spread evenly through a sorted list (all of them when it is short enough). */
function thin<T>(xs: readonly T[], n: number): T[] {
  if (xs.length <= n) return [...xs];
  return Array.from({ length: n }, (_, i) => xs[Math.round((i * (xs.length - 1)) / Math.max(1, n - 1))]!);
}

/** The sheet's grid and size: 6 portrait tiles of 360x640 or 4 landscape of 640x360 a row. */
/**
 * M1 1.8: the critic's sheets go to Claude as images of at most 1568 px on
 * the long edge (shared/agent.ts, the M1 plan 2.3). A sheet bigger than that
 * is scaled down to fit, even sides; null when it already fits.
 */
export const SHEET_MAX_EDGE = 1568;
export function sheetFit(width: number, height: number, max = SHEET_MAX_EDGE): { width: number; height: number } | null {
  const s = max / Math.max(width, height);
  if (s >= 1) return null;
  return { width: Math.min(max, even(width * s)), height: Math.min(max, even(height * s)) };
}
const fitTo = (width: number, height: number): string => {
  const f = sheetFit(width, height);
  return f ? `,scale=w=${f.width}:h=${f.height}:flags=area` : "";
};

export function contactLayout(tiles: number, portrait: boolean): { cols: number; rows: number; width: number; height: number; cell: { w: number; h: number } } {
  const cell = portrait ? { w: 360, h: 640 } : { w: 640, h: 360 };
  const cols = Math.max(1, Math.min(tiles, portrait ? 6 : 4));
  const rows = Math.max(1, Math.ceil(tiles / cols));
  return { cols, rows, width: cols * cell.w, height: rows * cell.h, cell };
}

/** Six frames from the first 2 s. */
export const hookFrames = (fps: number, durationSec: number): number[] => {
  const last = Math.max(0, Math.round(durationSec * fps) - 1);
  return Array.from({ length: 6 }, (_, i) => Math.min(last, Math.round((i * 2 * fps) / 6)));
};

const selectFrames = (frames: readonly number[]) => `select='${frames.map((n) => `eq(n\\,${n})`).join("+")}'`;

export type ReviewFiles = { proxy: string; poster: string; sprite: string; vtt: string; contact: string | null; hooks: string | null };

/** Every review asset of one render into dir. */
export async function makeReviewAssets(
  tools: MediaTools,
  final: string,
  dir: string,
  o: { width: number; height: number; fps: number; durationSec: number; posterSec: number; beatStarts: readonly number[]; master: boolean; proxyLongEdge?: number; proxyCrf?: number; signal?: AbortSignal },
): Promise<ReviewFiles> {
  const run = (args: string[]) => tools.ffmpeg(args, { signal: o.signal, limitMs: Math.round(5 * 60_000 + o.durationSec * 2000) });
  const fps = String(o.fps);
  const p = proxySize(o.width, o.height, o.proxyLongEdge ?? 1280);
  const files: ReviewFiles = {
    proxy: path.join(dir, "proxy.mp4"),
    poster: path.join(dir, "poster.jpg"),
    sprite: path.join(dir, "sprite.jpg"),
    vtt: path.join(dir, "sprite.vtt"),
    contact: null,
    hooks: null,
  };
  await run([
    "-i", final, "-map", "0:v:0", "-map", "0:a:0?",
    "-vf", `scale=w=${p.width}:h=${p.height}:flags=bicubic,setsar=1`,
    "-c:v", "libx264", "-preset", "veryfast", "-crf", String(o.proxyCrf ?? 26), "-pix_fmt", "yuv420p",
    "-r", fps, "-g", fps, "-keyint_min", fps, "-sc_threshold", "0",
    "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", "-map_metadata", "-1", files.proxy,
  ]);
  await run(["-ss", Math.max(0, o.posterSec).toFixed(3), "-i", final, "-frames:v", "1", "-q:v", "3", files.poster]);
  const step = spriteStep(o.durationSec);
  const tile = { width: SPRITE_WIDTH, height: even((SPRITE_WIDTH * o.height) / o.width) };
  const n = Math.max(1, Math.ceil(o.durationSec / step));
  const rows = Math.ceil(n / SPRITE_COLS);
  await run(["-i", final, "-vf", `fps=1/${step},scale=w=${tile.width}:h=${tile.height},tile=${SPRITE_COLS}x${rows}`, "-frames:v", "1", "-q:v", "4", files.sprite]);
  await writeFile(files.vtt, spriteVtt(o.durationSec, step, tile), "utf8");
  if (o.master) {
    const portrait = o.height >= o.width;
    const cf = contactFrames(o.beatStarts, o.durationSec, o.fps);
    const grid = contactLayout(cf.length, portrait);
    if (grid.width > JPEG_MAX_SIDE || grid.height > JPEG_MAX_SIDE) throw new Error(`contact sheet ${grid.width}x${grid.height} is past JPEG's limit`);
    const cell = grid.cell;
    const scale = `scale=w=${cell.w}:h=${cell.h}:force_original_aspect_ratio=decrease,pad=w=${cell.w}:h=${cell.h}:x=(ow-iw)/2:y=(oh-ih)/2`;
    files.contact = path.join(dir, "contact.jpg");
    await run(["-i", final, "-vf", `${selectFrames(cf)},${scale},tile=${grid.cols}x${grid.rows}${fitTo(grid.width, grid.height)}`, "-frames:v", "1", "-q:v", "3", files.contact]);
    const hf = hookFrames(o.fps, o.durationSec);
    files.hooks = path.join(dir, "hooks.jpg");
    const hookGrid = portrait ? { cols: 6, rows: 1 } : { cols: 3, rows: 2 };
    await run(["-i", final, "-vf", `${selectFrames(hf)},${scale},tile=${hookGrid.cols}x${hookGrid.rows}${fitTo(hookGrid.cols * cell.w, hookGrid.rows * cell.h)}`, "-frames:v", "1", "-q:v", "3", files.hooks]);
  }
  return files;
}
