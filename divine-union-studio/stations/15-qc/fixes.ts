// The critic's fix ops (WP 1.8): a closed list of six, each compiled into
// 1.4's EDL ops (shared/edl.ts EdlOp) and applied through applyCriticFix
// (applyEdlOps, then Check). The critic names output times, never word ids;
// code maps a time to the word under it with locate(). Technical QC's
// Director-fixable failures (text outside the safe zone, text on a face)
// become the same ops.
//
// None of the six touches a segment, so no fix changes the timing of the
// live spine (Divine Union: code and Rye judge timing, never the critic).
import { z } from "zod";
import { beatAllowed, layoutFor, type BrandKit } from "../../shared/brand.ts";
import { BEAT_KINDS, CAPTION_BANDS, FRAMING_MODES, locate, type CaptionBand, type Edl, type EdlOp, type VersionPick, type WordIndex } from "../../shared/edl.ts";
import { tellsIn } from "../../shared/absurdity.ts";
import { identityIn } from "../../shared/kayfabe.ts";
import { laneOf } from "../../shared/lanes.ts";
import { PLATFORM_IDS } from "../../shared/platforms.ts";
import { beatSpineConflict } from "../12-direct/check.ts";
import type { QcIssue } from "./detectors.ts";

export const CRITIC_FIX_OPS = ["move_beat", "shorten_text", "caption_band", "framing", "swap_template", "drop_beat"] as const;
export type CriticFixOp = (typeof CRITIC_FIX_OPS)[number];

export const SHORTEN_TARGETS = ["beat", "hook", "onscreen"] as const;

export const CriticFix = z.discriminatedUnion("op", [
  /** A beat lands at another output time (code finds the word there). */
  z.object({ op: z.literal("move_beat"), beat: z.string().min(1), to_sec: z.number().min(0) }),
  /** Shorter text for a beat, a hook card (id: the hook variant) or a platform's on-screen text (id: the platform). */
  z.object({ op: z.literal("shorten_text"), target: z.enum(SHORTEN_TARGETS), id: z.string().min(1), text: z.string().min(1) }),
  /** The caption band moves: the kit's box, the upper half, or the floor of the safe zone. */
  z.object({ op: z.literal("caption_band"), band: z.enum(CAPTION_BANDS) }),
  /** A segment's framing (null: the default). */
  z.object({ op: z.literal("framing"), segment: z.string().min(1).nullable(), mode: z.enum(FRAMING_MODES) }),
  /** A beat renders with another of the kit's templates. */
  z.object({ op: z.literal("swap_template"), beat: z.string().min(1), kind: z.enum(BEAT_KINDS) }),
  z.object({ op: z.literal("drop_beat"), beat: z.string().min(1) }),
]);
export type CriticFix = z.infer<typeof CriticFix>;

export type Compiled = { fix: CriticFix; op: EdlOp };
export type Rejected = { fix: CriticFix | unknown; why: string };

const describeFix = (f: CriticFix): string => {
  switch (f.op) {
    case "move_beat":
      return `move beat ${f.beat} to ${f.to_sec.toFixed(2)} s`;
    case "shorten_text":
      return `shorten the ${f.target === "onscreen" ? `${f.id} on-screen text` : `${f.target} ${f.id}`} to "${f.text}"`;
    case "caption_band":
      return `captions to the ${f.band === "kit" ? "kit's band" : `${f.band} band`}`;
    case "framing":
      return `framing ${f.mode} on ${f.segment ?? "every segment"}`;
    case "swap_template":
      return `beat ${f.beat} as a ${f.kind.replace(/_/g, " ")}`;
    case "drop_beat":
      return `drop beat ${f.beat}`;
  }
};
export { describeFix };

/**
 * Each fix against the EDL it would change: compiled to one EDL op, or
 * rejected with the reason. Unknown ops and anything else off the closed
 * list never reach the EDL.
 */
export function compileFixes(edl: Edl, words: WordIndex, kit: BrandKit, fixes: readonly unknown[], pick: VersionPick = {}): { compiled: Compiled[]; rejected: Rejected[] } {
  const compiled: Compiled[] = [];
  const rejected: Rejected[] = [];
  const kayfabe = laneOf(edl.lane).kayfabe;
  for (const raw of fixes) {
    const parsed = CriticFix.safeParse(raw);
    if (!parsed.success) {
      rejected.push({ fix: raw, why: `not one of the six fix ops (${CRITIC_FIX_OPS.join(", ")}): ${parsed.error.issues[0]?.message ?? "bad shape"}` });
      continue;
    }
    const fix = parsed.data;
    const no = (why: string) => void rejected.push({ fix, why });
    const beat = "beat" in fix ? edl.beats.find((b) => b.id === fix.beat) : undefined;
    // The disclosure (Priestess: "Animated with AI tools...") is never moved, shortened, swapped or dropped
    // (Check C24 holds every edit to it); the end card stays while the kit or a version needs it (C25).
    const target = beat ?? (fix.op === "shorten_text" && fix.target === "beat" ? edl.beats.find((b) => b.id === fix.id) : undefined);
    if (target?.kind === "disclosure") {
      no("the disclosure stays as it is");
      continue;
    }
    const cardNeeded = kit.end_card.required || edl.versions.some((v) => v.ending.kind === "end_card");
    if (target?.kind === "end_card" && cardNeeded && (fix.op === "drop_beat" || fix.op === "swap_template")) {
      no("the end card stays: the kit requires one, or a version ends on it");
      continue;
    }
    switch (fix.op) {
      case "move_beat": {
        if (!beat) {
          no(`no beat ${fix.beat}`);
          break;
        }
        const at = locate(edl, words, fix.to_sec, pick);
        if (!at?.word) {
          no(`no word at ${fix.to_sec.toFixed(2)} s`);
          break;
        }
        if (beat.at === at.word) {
          no(`beat ${fix.beat} already lands at ${fix.to_sec.toFixed(2)} s`);
          break;
        }
        // Divine Union: never onto a punchline or over a reaction hold (Check C26 holds every edit to it).
        const conflict = beatSpineConflict(edl, words, { ...beat, at: at.word });
        if (conflict) {
          no(`moving beat ${fix.beat} to ${fix.to_sec.toFixed(2)} s: ${conflict}`);
          break;
        }
        compiled.push({ fix, op: { op: "set_beat", beat: fix.beat, set: { at: at.word } } });
        break;
      }
      case "shorten_text": {
        if (fix.text.includes("—")) {
          no("no em-dash");
          break;
        }
        if (kayfabe && tellsIn(fix.text).length) {
          no("the text names the joke; in Divine Union the absurdity is the tell");
          break;
        }
        if (kayfabe && identityIn(fix.text).length) {
          no("the text names Rye's real identity; in Divine Union he is Brad Gardens");
          break;
        }
        const was =
          fix.target === "beat"
            ? (edl.beats.find((b) => b.id === fix.id)?.text ?? null)
            : fix.target === "hook"
              ? (edl.variants.hooks.find((h) => h.id === fix.id)?.hook_card ?? null)
              : (edl.versions.find((v) => v.platform === fix.id)?.onscreen_text ?? null);
        if (was === null) {
          no(`no ${fix.target} ${fix.id} with text`);
          break;
        }
        if (fix.text.trim().length >= was.trim().length) {
          no(`"${fix.text}" is not shorter than "${was}"`);
          break;
        }
        if (fix.target === "beat") compiled.push({ fix, op: { op: "set_beat", beat: fix.id, set: { text: fix.text.trim() } } });
        else if (fix.target === "hook") {
          const h = edl.variants.hooks.find((x) => x.id === fix.id)!;
          compiled.push({ fix, op: { op: "set_hook", hook: fix.id, hook_card: fix.text.trim(), open_segment: h.open_segment } });
        } else {
          const platform = PLATFORM_IDS.find((p) => p === fix.id)!;
          compiled.push({ fix, op: { op: "set_version", platform, set: { onscreen_text: fix.text.trim() } } });
        }
        break;
      }
      case "caption_band": {
        const now: CaptionBand = edl.captions.band ?? "kit";
        if (edl.captions.mode === "none") {
          no("the piece has no captions");
          break;
        }
        if (now === fix.band) {
          no(`the captions are on the ${fix.band} band already`);
          break;
        }
        compiled.push({ fix, op: { op: "set_captions", set: { band: fix.band } } });
        break;
      }
      case "framing": {
        if (fix.segment !== null && !edl.segments.some((s) => s.id === fix.segment)) {
          no(`no segment ${fix.segment}`);
          break;
        }
        compiled.push({ fix, op: { op: "set_framing", segment: fix.segment, mode: fix.mode } });
        break;
      }
      case "swap_template": {
        if (!beat) {
          no(`no beat ${fix.beat}`);
          break;
        }
        if (beat.kind === "disclosure" || fix.kind === "disclosure") {
          no("the disclosure stays as it is");
          break;
        }
        const aspects = [...new Set([...edl.variants.aspects, ...edl.versions.map((v) => v.aspect)])];
        if (!beatAllowed(kit, fix.kind) || aspects.some((a) => !layoutFor(kit, a).beats[fix.kind])) {
          no(`${fix.kind} is not one of this lane's beats with a box`);
          break;
        }
        compiled.push({ fix, op: { op: "set_beat", beat: fix.beat, set: { kind: fix.kind } } });
        break;
      }
      case "drop_beat": {
        if (!beat) {
          no(`no beat ${fix.beat}`);
          break;
        }
        if (beat.kind === "disclosure") {
          no("the disclosure stays");
          break;
        }
        compiled.push({ fix, op: { op: "remove_beat", beat: fix.beat } });
        break;
      }
    }
  }
  return { compiled, rejected };
}

/**
 * Technical QC's Director-fixable failures as fix ops. A caption below the
 * safe zone or over a face moves its band to the other side, away from it; a beat that does the same
 * is left to the critic, which sees the frame (a beat's fix needs taste).
 */
export function fixesForIssues(issues: readonly QcIssue[], edl: Pick<Edl, "captions">): CriticFix[] {
  const out: CriticFix[] = [];
  const now = edl.captions.band ?? "kit";
  const band = (b: CaptionBand) => {
    if (b !== now && !out.some((f) => f.op === "caption_band")) out.push({ op: "caption_band", band: b });
  };
  for (const i of issues) {
    if (i.class !== "director" || i.target?.kind !== "caption") continue;
    if (i.code === "text_outside_safe" && i.data?.side !== "side") band(i.data?.side === "top" ? "lower" : "upper");
    if (i.code === "text_on_face") band(i.data?.face_side === "bottom" ? "upper" : "lower");
  }
  return out;
}
