// /blender <lane> [4k] [8s] [for 14-2 f1] <brief> (docs/plans/wp-blender.md).
// Reads the command; nothing here pays for anything.
import { mergedNote, parseLaneArg, type LaneId } from "../../shared/lanes.ts";
import { parsePieceRef, type PieceRef } from "../18-resolve/refs.ts";
import { MAX_SECONDS, MIN_SECONDS, type Size } from "./cost.ts";

export const BLENDER_USAGE =
  "Usage: /blender du <brief>, like /blender du a jar of THE MOST DIVINE YOGURT on ivory velvet in golden light. Add 4k for 2160x3840, 8s for the length (4 to 10 s), or for 14-2 f1 to aim it at a piece's fill.";

/** The longest brief: a few sentences. */
export const MAX_BRIEF = 600;

export type BlenderArgs = {
  lane: LaneId;
  size: Size;
  /** Asked for; null lets the scene writer pick from 4 to 10 s. */
  seconds: number | null;
  fill: { ref: PieceRef; fillId: string } | null;
  brief: string;
};

/** "du 4k 8s for 14-2 f1 a halo over the chair": the take Rye asked for, or the one line saying what's wrong. */
export function parseBlenderArgs(args: string): BlenderArgs | { error: string } {
  const words = args.trim().split(/\s+/).filter(Boolean);
  const laneWord = words.shift();
  if (!laneWord) return { error: BLENDER_USAGE };
  const lane = parseLaneArg(laneWord);
  if (!lane) return { error: mergedNote(laneWord) ?? `No lane "${laneWord}". Start with du or civics. ${BLENDER_USAGE}` };
  let size: Size = "1080";
  let seconds: number | null = null;
  let fill: BlenderArgs["fill"] = null;
  for (;;) {
    const w = words[0]?.toLowerCase();
    if (w === undefined) break;
    if (w === "4k" || w === "2160" || w === "2160p") {
      size = "4k";
      words.shift();
      continue;
    }
    if (w === "1080" || w === "1080p" || w === "hd") {
      size = "1080";
      words.shift();
      continue;
    }
    const len = /^(\d+(?:[.,]\d+)?)\s*(?:s|sec|secs|seconds?)$/.exec(w);
    if (len) {
      const n = Number(len[1]!.replace(",", "."));
      // Whole seconds only: the scene spec takes nothing else, and a half second would be refused after Claude was paid.
      if (!Number.isInteger(n)) return { error: `A clip is a whole number of seconds, ${MIN_SECONDS} to ${MAX_SECONDS}, not ${len[1]} s.` };
      if (n < MIN_SECONDS || n > MAX_SECONDS) return { error: `A clip is ${MIN_SECONDS} to ${MAX_SECONDS} s, not ${len[1]} s.` };
      seconds = n;
      words.shift();
      continue;
    }
    if (w === "for") {
      // "for a jar on velvet" is the brief; "for 14-2 f1" aims the take at a piece's fill.
      const ref = parsePieceRef(words.slice(1).join(" "));
      if (!ref) break;
      const fillWord = /^f(\d+)$/i.exec(ref.rest.split(/\s+/)[0] ?? "");
      if (!fillWord) return { error: "Aim it at a fill like this: for 14-2 f1 (the piece, then its fill)." };
      fill = { ref: ref.ref, fillId: `f${Number(fillWord[1])}` };
      const rest = ref.rest.split(/\s+/).slice(1);
      words.splice(0, words.length, ...rest);
      continue;
    }
    break;
  }
  const brief = words.join(" ").trim();
  if (!brief && !fill) return { error: BLENDER_USAGE };
  if (brief.length > MAX_BRIEF) return { error: `That brief is ${brief.length} characters; keep it under ${MAX_BRIEF}.` };
  return { lane, size, seconds, fill, brief };
}

/** A card's buttons: bl:<action>:<take id>:<version> (a ulid, well inside Telegram's 64 bytes), so an older card can't act on a newer take. */
export const BLENDER_ACTIONS = ["go", "redo", "drop"] as const;
export type BlenderAction = (typeof BLENDER_ACTIONS)[number];
export const blenderButton = (action: BlenderAction, takeId: string, version: number): string => `bl:${action}:${takeId}:${version}`;
export function parseBlenderButton(data: string): { action: BlenderAction; takeId: string; version: number } | null {
  const m = /^bl:(go|redo|drop):([0-9A-Za-z]{10,40}):(\d{1,2})$/.exec(data);
  return m ? { action: m[1] as BlenderAction, takeId: m[2]!, version: Number(m[3]) } : null;
}
