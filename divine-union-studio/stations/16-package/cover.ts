// Covers (WP 1.6b): three cover moments scored on the master, then the
// lane's cover template rendered over the still for each platform that
// takes an image (1080x1920 with the title and the face inside the
// Instagram grid's central 1080x1440; long-form gets three 1280x720
// thumbnails, A, B and C). TikTok takes a frame: cover_timestamp_ms.
//
// Moments are word gaps (never mid-word), named by the word before the gap,
// so the same moment lands on every variant's own timeline however its
// hook and length cut it.
import { existsSync } from "node:fs";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { timeline, wordParts, type Edl, type VersionPick, type WordIndex } from "../../shared/edl.ts";
import type { CoverFrame, CoverInput, CoverRenderer } from "./render-source.ts";

/** stations/14-render/graphics/templates: 1.5's lane looks, and this package's cover/ folder in each. */
export const TEMPLATES_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "14-render", "graphics", "templates");
/** The cover moments a piece gets (A, B, C). */
export const COVER_MOMENTS = 3;
/** At most this many stills are scored per piece. */
export const MAX_CANDIDATES = 24;
/** Two cover moments are at least this far apart on the master. */
export const MIN_MOMENT_GAP_SEC = 2;
/** A gap between words this long (or longer) holds a still that isn't mid-word. */
export const MIN_GAP_SEC = 0.08;

/** A moment between two words: after `afterWord`, at `timeSec` on the timeline it was found on. */
export type Moment = { afterWord: string; timeSec: number };

/** Every word gap a version plays, at its middle, on that version's output timeline. */
export function wordGaps(edl: Pick<Edl, "segments" | "variants">, words: WordIndex, pick: VersionPick = {}): Moment[] {
  const out: Moment[] = [];
  for (const t of timeline(edl, pick)) {
    const own = words.range(t.segment.in_word, t.segment.out_word);
    const at = (sec: number) => t.start + sec - t.segment.in;
    for (const [i, w] of own.entries()) {
      const next = own[i + 1];
      // After the segment's last word, the hold before the cut is a gap too.
      const gapEnd = next ? next.start : Math.min(t.segment.out, w.end + 0.6);
      if (gapEnd - w.end >= MIN_GAP_SEC) out.push({ afterWord: w.id, timeSec: Math.round(at((w.end + gapEnd) / 2) * 1000) / 1000 });
    }
  }
  return out;
}

/** At most `max` moments spread evenly over the list (first and last kept). */
export function spread<T>(list: readonly T[], max = MAX_CANDIDATES): T[] {
  if (list.length <= max) return [...list];
  return Array.from({ length: max }, (_, i) => list[Math.round((i * (list.length - 1)) / (max - 1))]!);
}

/**
 * A still's score, 0 to 1: sharp, a face big enough to read on a phone and
 * not so big it fills the frame, near the middle across, in the upper half
 * of the central 1080x1440 (the Instagram grid crop of a 9:16 frame). No
 * face scores on sharpness alone.
 */
export function scoreFrame(f: Pick<CoverFrame, "sharpness" | "face">, frame: { width: number; height: number }): number {
  const sharp = Math.max(0, Math.min(1, f.sharpness));
  if (!f.face) return 0.4 * sharp;
  const area = f.face.w * f.face.h;
  // Best between 4% and 20% of the frame; falls off either side.
  const size = area < 0.04 ? area / 0.04 : area > 0.2 ? Math.max(0, 1 - (area - 0.2) / 0.3) : 1;
  const cx = f.face.x + f.face.w / 2;
  const cy = f.face.y + f.face.h / 2;
  const across = Math.max(0, 1 - Math.abs(cx - 0.5) * 2.5);
  // The grid crop keeps the middle 3/4 of a vertical frame's height; a face outside it is lost on the grid.
  const tall = frame.height > frame.width;
  const top = tall ? 0.125 : 0;
  const bottom = tall ? 0.875 : 1;
  const inside = f.face.y >= top && f.face.y + f.face.h <= bottom ? 1 : 0.3;
  const height = Math.max(0, 1 - Math.abs(cy - (top + (bottom - top) * 0.4)) * 2);
  return 0.4 * sharp + 0.6 * size * inside * (0.6 * across + 0.4 * height);
}

/** The best `n` moments, at least MIN_MOMENT_GAP_SEC apart, best first. */
export function pickMoments<T extends { moment: Moment; score: number }>(scored: readonly T[], n = COVER_MOMENTS): T[] {
  const picked: T[] = [];
  for (const s of [...scored].sort((a, b) => b.score - a.score || a.moment.timeSec - b.moment.timeSec)) {
    if (picked.every((p) => Math.abs(p.moment.timeSec - s.moment.timeSec) >= MIN_MOMENT_GAP_SEC)) picked.push(s);
    if (picked.length === n) break;
  }
  return picked;
}

/**
 * Where a moment found on one version falls on another's timeline: just
 * after the same word, or null when that version doesn't play it.
 */
export function momentOn(edl: Pick<Edl, "segments" | "variants">, words: WordIndex, moment: Moment, pick: VersionPick): number | null {
  return wordGaps(edl, words, pick).find((g) => g.afterWord === moment.afterWord)?.timeSec ?? null;
}

/**
 * Up to n cover times on one variant's own timeline, never mid-word (WP 1.6b
 * review): the master's picks this variant plays, best first, then word gaps
 * of the variant itself, from its middle out, for any it doesn't play.
 */
export function variantCoverTimes(edl: Pick<Edl, "segments" | "variants">, words: WordIndex, picks: readonly Moment[], pick: VersionPick, n: number): number[] {
  const gaps = wordGaps(edl, words, pick);
  const out: number[] = [];
  for (const m of picks) {
    const t = gaps.find((g) => g.afterWord === m.afterWord)?.timeSec;
    if (t !== undefined && !out.includes(t)) out.push(t);
    if (out.length === n) return out;
  }
  const mid = Math.floor(gaps.length / 2);
  const order = gaps.map((g, i) => ({ g, d: Math.abs(i - mid) })).sort((a, b) => a.d - b.d);
  for (const { g } of order) {
    if (out.length === n) break;
    if (out.every((t) => Math.abs(t - g.timeSec) >= MIN_MOMENT_GAP_SEC)) out.push(g.timeSec);
  }
  return out;
}

/** Whether a word id is one of the EDL's sources' (a moment never names a word the piece doesn't play). */
export const ownWord = (edl: Pick<Edl, "sources">, id: string): boolean => wordParts(id).src in edl.sources;

// ---- The template ---------------------------------------------------------------------

/** The cover template folders: the shared skeleton and the lane's look. A lane with no look of its own can't have a cover. */
export function coverTemplate(lane: string, dir = TEMPLATES_DIR): { skeleton: string; style: string } {
  const skeleton = path.join(dir, "shared", "cover", "index.html");
  const style = path.join(dir, lane, "cover", "style.css");
  if (!existsSync(style)) throw new Error(`no cover template for lane ${lane} (${path.relative(dir, style)})`);
  return { skeleton, style };
}

/** {{NAME}} placeholders, filled exactly as given (a function replacer, as 1.5's stampTemplate). */
export const stamp = (html: string, values: Readonly<Record<string, string>>): string => html.replace(/\{\{([A-Z]+)\}\}/g, (all, name: string) => values[name] ?? all);

/**
 * Builds one cover's HyperFrames project in dir: the skeleton stamped with
 * the size and the lane's look, the still beside it, GSAP from 1.5's shared
 * folder when it is there, and vars.json with the title and the face box.
 */
export async function buildCoverProject(dir: string, input: CoverInput, templates = TEMPLATES_DIR, fonts: readonly CoverFont[] = []): Promise<void> {
  const t = coverTemplate(input.lane, templates);
  await mkdir(path.join(dir, "vendor"), { recursive: true });
  await mkdir(path.join(dir, "fonts"), { recursive: true });
  const gsap = path.join(templates, "shared", "gsap.min.js");
  if (existsSync(gsap)) await copyFile(gsap, path.join(dir, "vendor", "gsap.min.js"));
  // The kit's vendored fonts as local @font-face, as 1.5's overlay projects carry them (nothing is fetched).
  const faces: string[] = [];
  for (const f of fonts) {
    if (!existsSync(f.path)) continue;
    const file = path.basename(f.path);
    await copyFile(f.path, path.join(dir, "fonts", file));
    const italic = /italic/i.test(file);
    faces.push(`  @font-face { font-family: "${f.family.replace(/\s+Italic$/i, "")}"; src: url("fonts/${file}") format("truetype"); font-weight: 100 900; font-style: ${italic ? "italic" : "normal"}; }`);
  }
  await writeFile(path.join(dir, "still.jpg"), input.still);
  const html = stamp(await readFile(t.skeleton, "utf8"), {
    WIDTH: String(input.width),
    HEIGHT: String(input.height),
    LAYOUT: input.height > input.width ? "tall" : "wide",
    FONTS: faces.join("\n"),
    STYLE: await readFile(t.style, "utf8"),
  });
  await writeFile(path.join(dir, "index.html"), html, "utf8");
  await writeFile(path.join(dir, "vars.json"), JSON.stringify({ title: input.title, face: JSON.stringify(input.face) }), "utf8");
}

/** 1.5's GraphicsRenderer, as far as a cover needs it (stations/14-render/graphics/render.ts). */
export type WindowRenderer = { renderWindow(projectDir: string, outDir: string, opts: { frames: number; signal?: AbortSignal }): Promise<string[]> };

/** A font file the cover embeds: a brand kit's font (shared/brand.ts) with its path on disk. */
export type CoverFont = { family: string; path: string };

/**
 * Covers through HyperFrames: one frame of the cover project, as a PNG. The
 * 1.5 merge passes new HyperframesCli() and the kits' fonts (1.5's fontFile).
 */
export function hyperframesCovers(r: WindowRenderer, opts: { templates?: string; fontsFor?: (lane: string) => Promise<CoverFont[]> } = {}): CoverRenderer {
  const templates = opts.templates ?? TEMPLATES_DIR;
  return {
    async renderCover(input, signal) {
      const root = await mkdtemp(path.join(tmpdir(), "cover-"));
      try {
        const project = path.join(root, "project");
        await buildCoverProject(project, input, templates, (await opts.fontsFor?.(input.lane)) ?? []);
        const frames = await r.renderWindow(project, path.join(root, "out"), { frames: 1, ...(signal ? { signal } : {}) });
        if (!frames[0]) throw new Error("the cover render wrote no frame");
        return await readFile(frames[0]);
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    },
  };
}

/** The words a cover shows: the package's title, or its caption's first sentence, at most 60 characters on whole words. */
export function coverTitle(title: string | null, description: string): string {
  const s = (title ?? description.split(/(?<=[.?!])\s/)[0] ?? "").replace(/\s+/g, " ").trim();
  if (s.length <= 60) return s;
  const cut = s.slice(0, 60);
  return cut.slice(0, Math.max(cut.lastIndexOf(" "), 1)).replace(/[,;:]$/, "");
}
