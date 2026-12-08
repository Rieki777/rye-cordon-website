// What Rye sees on Telegram. Plain text: no markup to escape.
import type { BriefPlatform } from "../../shared/config.ts";
import type { Brief, Clip, Longform, LongformRender } from "../../shared/contract.ts";
import { isRedFlag, type Flag } from "../../shared/flags.ts";
import { MAX_REDOS } from "../../shared/gates.ts";
import { clipCode } from "../../shared/ids.ts";
import { laneLabel, type LaneTag } from "../../shared/lanes.ts";
import { MAX_CAPTION, type Button } from "../../shared/messenger.ts";

export { MAX_REDOS };

/** The three buttons' letters in callback data. */
export type ButtonLetter = "a" | "r" | "k";

/**
 * What a button sends back. With its gate: g:<gateId>:<letter>, 30 bytes,
 * well under Telegram's 64. Without one (a card from before gates): <letter>:<clipId>.
 */
export const buttonData = (letter: ButtonLetter, clipId: string, gateId?: string): string =>
  gateId ? `g:${gateId}:${letter}` : `${letter}:${clipId}`;

export const PLATFORM_LABEL: Record<BriefPlatform, string> = {
  youtube_shorts: "YouTube Shorts",
  tiktok: "TikTok",
  instagram: "Instagram",
  x: "X",
  threads: "Threads",
};

export type Card = { text: string; buttons: Button[][] };

const FRAME_CHECK = "Check the frame: no minors, no audience faces without a release.";

export function timecode(sec: number): string {
  const m = Math.floor(sec / 60);
  return `${m}:${(sec - m * 60).toFixed(1).padStart(4, "0")}`;
}

/** A video's length to the second: 481.4 is "8:01". */
export function runningTime(sec: number): string {
  const s = Math.round(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Red flags first. Each line is the flag's note, with its timestamp. */
export function flagLines(flags: readonly Flag[], notes: readonly string[]): string[] {
  return [...flags]
    .sort((a, b) => Number(isRedFlag(b)) - Number(isRedFlag(a)))
    .map((flag) => {
      const note = notes.find((n) => n.startsWith(`${flag}:`)) ?? flag;
      return `${isRedFlag(flag) ? "RED FLAG" : "Flag"}: ${note}`;
    });
}

/**
 * Joins the lines. If the whole is over max characters, the longest lines are
 * cut first, all to one length and ending in "...", so every line keeps its start.
 */
export function fitLines(lines: readonly string[], max: number): string {
  const whole = lines.join("\n");
  if (whole.length <= max) return whole;
  const room = max - (lines.length - 1);
  let cap = Math.max(...lines.map((l) => l.length));
  while (cap > 0 && lines.reduce((sum, l) => sum + Math.min(l.length, cap), 0) > room) cap--;
  return lines.map((l) => (l.length > cap ? `${l.slice(0, Math.max(0, cap - 3))}...` : l)).join("\n");
}

/** "#42-1  Divine Union": every card opens with its code and its lane (and series). */
const codeAndLane = (seq: number, n: number, lane: LaneTag): string => `${clipCode(seq, n)}  ${laneLabel(lane)}`;

/** Code, lane, in and out points, length and laugh type, then the hook and the title. */
function clipHead(seq: number, n: number, clip: Clip, brief: Brief): string[] {
  const gold = brief.gold.find((g) => g.start < clip.end && g.end > clip.start);
  return [
    `${codeAndLane(seq, n, brief)}  ${timecode(clip.start)} to ${timecode(clip.end)} (${(clip.end - clip.start).toFixed(1)}s)${gold?.laugh_type ? `, ${gold.laugh_type}` : ""}`,
    `Hook (${clip.hook_mode}): ${clip.hook_line}`,
    `Title: ${clip.title_options[0] ?? ""}`,
  ];
}

/** Every card ends with its flags in plain language, then the frame check. */
function cardEnd(flags: readonly Flag[], notes: readonly string[]): string[] {
  const lines = flagLines(flags, notes);
  return [...(lines.length ? ["", ...lines] : []), "", FRAME_CHECK];
}

function clipButtons(clipId: string, redoCount: number, gateId?: string): Button[][] {
  const buttons: Button[] = [{ text: "Approve", data: buttonData("a", clipId, gateId) }];
  if (redoCount < MAX_REDOS) buttons.push({ text: "Redo", data: buttonData("r", clipId, gateId) });
  buttons.push({ text: "Kill", data: buttonData("k", clipId, gateId) });
  return [buttons];
}

const longformButtons = (clipId: string, gateId?: string): Button[][] => [
  [
    { text: "Approve", data: buttonData("a", clipId, gateId) },
    { text: "Kill", data: buttonData("k", clipId, gateId) },
  ],
];

const longformBody = (lf: Longform): string[] => [
  "Titles:",
  ...lf.title_options.map((t, i) => `${i + 1}. ${t}`),
  `Edit notes: ${lf.edit_notes}`,
];

export function renderClipCard(seq: number, n: number, clip: Clip, brief: Brief, redoCount: number, gateId?: string): Card {
  const lines = [
    ...clipHead(seq, n, clip, brief),
    ...clip.platforms.map((p) => `${PLATFORM_LABEL[p]}: ${clip.caption_by_platform[p] ?? ""}`),
    ...cardEnd(clip.risk_flags, clip.flag_notes),
  ];
  return { text: lines.join("\n"), buttons: clipButtons(clip.clip_id, redoCount, gateId) };
}

/**
 * The caption on a clip's video card, within Telegram's 1024 characters. It
 * leaves out the per-platform captions; Approve sends those copy-ready.
 */
export function renderClipVideoCard(seq: number, n: number, clip: Clip, brief: Brief, redoCount: number, gateId?: string): Card {
  const lines = [...clipHead(seq, n, clip, brief), ...cardEnd(clip.risk_flags, clip.flag_notes)];
  return { text: fitLines(lines, MAX_CAPTION), buttons: clipButtons(clip.clip_id, redoCount, gateId) };
}

export function renderLongformCard(seq: number, clipId: string, lf: Longform, lane: LaneTag, gateId?: string): Card {
  const lines = [
    `${codeAndLane(seq, 0, lane)}  long-form, about ${Math.round(lf.target_length_sec / 60)} min`,
    ...longformBody(lf),
    ...cardEnd(lf.risk_flags, lf.flag_notes),
  ];
  return { text: lines.join("\n"), buttons: longformButtons(clipId, gateId) };
}

/** The caption on the long-form's rough cut, within Telegram's 1024 characters. */
export function renderLongformVideoCard(seq: number, clipId: string, lf: Longform, render: LongformRender, lane: LaneTag, gateId?: string): Card {
  const lines = [
    `${codeAndLane(seq, 0, lane)}  rough cut, ${runningTime(render.duration_sec)}`,
    ...longformBody(lf),
    ...cardEnd(lf.risk_flags, lf.flag_notes),
  ];
  return { text: fitLines(lines, MAX_CAPTION), buttons: longformButtons(clipId, gateId) };
}

/** One field Rye pastes. Its label goes in the header message, never in the text to copy. */
export type CopyPart = { label: string; text: string };

/** Every field Rye pastes for a clip, in posting order. */
export function copyParts(clip: Clip): CopyPart[] {
  return clip.platforms.flatMap((p) => {
    const caption = { label: `${PLATFORM_LABEL[p]} caption`, text: clip.caption_by_platform[p] ?? "" };
    return p === "youtube_shorts" ? [{ label: "YouTube Shorts title", text: clip.title_options[0] ?? "" }, caption] : [caption];
  });
}

export function longformParts(lf: Longform): CopyPart[] {
  return [...lf.title_options.map((t, i) => ({ label: `title option ${i + 1}`, text: t })), { label: "description", text: lf.description }];
}

/** Sent before the bare messages, so a long-press copies only the field itself. */
export function copyHeader(code: string, parts: readonly CopyPart[]): string {
  return `Approved ${code}. Copy-ready, one message each: ${parts.map((p) => p.label).join(", ")}.`;
}
