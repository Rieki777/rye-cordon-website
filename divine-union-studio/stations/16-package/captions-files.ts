// Captions files (WP 1.6b): SRT and VTT from a variant's cues.json, on the
// variant's own output timeline (1.5 writes the cues with captionCues(), the
// one caption phrasing). Only for the platforms whose profile takes a
// captions file; burned-in captions already cover the rest.
import type { Cue } from "../../shared/edl.ts";
import { PROFILES, type PlatformId } from "../../shared/platforms.ts";

/** What 1.5 writes next to each render: `{ schema: "cues/1", fps, cues }`. */
export type CuesJson = { schema: "cues/1"; fps: number; cues: Cue[] };

export type CaptionsFormat = "srt" | "vtt";

/** The captions files a platform takes by API, or none. */
export const captionsFormatsOf = (platform: PlatformId): readonly CaptionsFormat[] => PROFILES[platform].captionsFile?.formats ?? [];

/** Whole milliseconds, never negative. */
const ms = (sec: number): number => Math.max(0, Math.round(sec * 1000));

function clock(sec: number, sep: "," | "."): string {
  const t = ms(sec);
  const h = Math.floor(t / 3_600_000);
  const m = Math.floor((t % 3_600_000) / 60_000);
  const s = Math.floor((t % 60_000) / 1000);
  const rest = t % 1000;
  const p = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${p(h)}:${p(m)}:${p(s)}${sep}${p(rest, 3)}`;
}

/**
 * The cues a file can hold: text trimmed, empty ones dropped, each at least
 * one millisecond long and never overlapping the next (a player shows one
 * line at a time, as the burned captions do).
 */
export function fileCues(cues: readonly Cue[]): { start: number; end: number; text: string }[] {
  const sorted = cues
    .map((c) => ({ start: c.start, end: c.end, text: c.text.replace(/\s+/g, " ").trim() }))
    .filter((c) => c.text !== "")
    .sort((a, b) => a.start - b.start);
  return sorted.map((c, i) => {
    const next = sorted[i + 1];
    const end = next ? Math.min(c.end, next.start) : c.end;
    return { ...c, end: ms(end) > ms(c.start) ? end : c.start + 0.001 };
  });
}

export function toSrt(cues: readonly Cue[]): string {
  return fileCues(cues)
    .map((c, i) => `${i + 1}\n${clock(c.start, ",")} --> ${clock(c.end, ",")}\n${c.text}\n`)
    .join("\n");
}

/** WebVTT cue text is markup: & and < start entities and tags, so they are escaped (and > with them). */
export const vttText = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function toVtt(cues: readonly Cue[]): string {
  const body = fileCues(cues).map((c) => `${clock(c.start, ".")} --> ${clock(c.end, ".")}\n${vttText(c.text)}\n`);
  return ["WEBVTT\n", ...body].join("\n");
}

export const captionsFile = (format: CaptionsFormat, cues: readonly Cue[]): string => (format === "srt" ? toSrt(cues) : toVtt(cues));
