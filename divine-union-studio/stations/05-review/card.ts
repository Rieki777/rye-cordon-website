// What Rye sees on Telegram. Plain text: no markup to escape.
import type { Platform } from "../../shared/config.ts";
import type { Brief, Clip, Longform } from "../../shared/contract.ts";
import { isRedFlag, type Flag } from "../../shared/flags.ts";
import { clipCode } from "../../shared/ids.ts";
import type { Button } from "../../shared/messenger.ts";

export const MAX_REDOS = 3;

export const PLATFORM_LABEL: Record<Platform, string> = {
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

/** Red flags first. Each line is the flag's note, with its timestamp. */
export function flagLines(flags: readonly Flag[], notes: readonly string[]): string[] {
  return [...flags]
    .sort((a, b) => Number(isRedFlag(b)) - Number(isRedFlag(a)))
    .map((flag) => {
      const note = notes.find((n) => n.startsWith(`${flag}:`)) ?? flag;
      return `${isRedFlag(flag) ? "RED FLAG" : "Flag"}: ${note}`;
    });
}

export function renderClipCard(seq: number, n: number, clip: Clip, brief: Brief, redoCount: number): Card {
  const gold = brief.gold.find((g) => g.start < clip.end && g.end > clip.start);
  const lines = [
    `${clipCode(seq, n)}  ${timecode(clip.start)} to ${timecode(clip.end)} (${(clip.end - clip.start).toFixed(1)}s)${gold ? `, ${gold.laugh_type}` : ""}`,
    `Hook (${clip.hook_mode}): ${clip.hook_line}`,
    `Title: ${clip.title_options[0] ?? ""}`,
    ...clip.platforms.map((p) => `${PLATFORM_LABEL[p]}: ${clip.caption_by_platform[p] ?? ""}`),
  ];
  const flags = flagLines(clip.risk_flags, clip.flag_notes);
  if (flags.length) lines.push("", ...flags);
  lines.push("", FRAME_CHECK);
  const buttons: Button[] = [{ text: "Approve", data: `a:${clip.clip_id}` }];
  if (redoCount < MAX_REDOS) buttons.push({ text: "Redo", data: `r:${clip.clip_id}` });
  buttons.push({ text: "Kill", data: `k:${clip.clip_id}` });
  return { text: lines.join("\n"), buttons: [buttons] };
}

export function renderLongformCard(seq: number, clipId: string, lf: Longform): Card {
  const lines = [
    `${clipCode(seq, 0)}  long-form, about ${Math.round(lf.target_length_sec / 60)} min`,
    "Titles:",
    ...lf.title_options.map((t, i) => `${i + 1}. ${t}`),
    `Edit notes: ${lf.edit_notes}`,
  ];
  const flags = flagLines(lf.risk_flags, lf.flag_notes);
  if (flags.length) lines.push("", ...flags);
  lines.push("", FRAME_CHECK);
  return {
    text: lines.join("\n"),
    buttons: [[{ text: "Approve", data: `a:${clipId}` }, { text: "Kill", data: `k:${clipId}` }]],
  };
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
