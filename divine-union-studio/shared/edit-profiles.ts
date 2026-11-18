// The editorial rules per platform and lane (docs/plans/2026-11-17-social-
// media-plan.md 3.2, "edit-profiles.yaml"), as data the Director and Check
// load. Hard limits live in shared/platforms.ts; these are the creation
// rules: each version's hook slot, length window, endings, on-screen text,
// and pace. A lane override only narrows a platform default.
//
// Superseded by WP K (Rye, 2026-11-17): the plan's Divine Union
// description_suffix ("A comedy ministry. Satire.") and
// satire_tag_on_money_mention. The absurdity is the tell; neither is used.
import type { Ending } from "./edl.ts";
import type { LaneId } from "./lanes.ts";
import { PROFILES, type PlatformId } from "./platforms.ts";

export type EditProfile = {
  /** The hook variant slot (A TikTok, B Shorts, C Reels, D LinkedIn): versions differ in their first two seconds. */
  slot: "A" | "B" | "C" | "D" | null;
  /** The window a version aims for, seconds [guidance: outside it is a warning]. */
  lengthSec: { min: number; max: number };
  /** Endings this surface takes. Under loopUnderSec a version loops when loop is allowed. */
  endings: readonly Ending[];
  loopUnderSec: number | null;
  /** The surface needs on-screen text in its first frames (a stakes line, LinkedIn's point card). */
  onscreenText: boolean;
  /** At most this many cuts a second. */
  maxCutsPerSec: number | null;
  /** The only platform whose render this one may re-caption (same lane, same owner). */
  recaptionOf: PlatformId | null;
  /** One line the Director reads. */
  note: string;
};

const P = (p: Partial<EditProfile> & Pick<EditProfile, "lengthSec" | "note">): EditProfile => ({
  slot: null,
  endings: ["button", "end_card", "loop"],
  loopUnderSec: null,
  onscreenText: false,
  maxCutsPerSec: null,
  recaptionOf: null,
  ...p,
});

export const EDIT_PROFILES: Record<PlatformId, EditProfile> = {
  tiktok: P({ slot: "A", lengthSec: { min: 21, max: 90 }, endings: ["loop", "button", "end_card"], loopUnderSec: 25, onscreenText: true, maxCutsPerSec: 0.5, note: "a stakes line on screen in the first frame; loop under 25 s, else a button" }),
  youtube_short: P({ slot: "B", lengthSec: { min: 20, max: 60 }, endings: ["point_to_related", "button", "end_card", "loop"], note: "the title is the hook; end pointing to the related long video" }),
  youtube_long: P({ lengthSec: { min: 360, max: 840 }, endings: ["end_card", "point_to_related"], note: "a 30 s cold open that keeps the title's promise, chapters, re-hook every 60 to 120 s, end on the next in the series" }),
  instagram_reel: P({ slot: "C", lengthSec: { min: 15, max: 90 }, endings: ["loop", "send_line", "end_card"], loopUnderSec: 25, note: "the most beautiful shot first; loop under 25 s, else a line people send" }),
  instagram_feed: P({ lengthSec: { min: 15, max: 60 }, endings: ["send_line", "end_card", "button"], note: "4:5; a distinct cut from the Reel on the same account" }),
  instagram_story: P({ lengthSec: { min: 5, max: 60 }, endings: ["button", "end_card"], note: "9:16, under a minute, a distinct cut from the Reel" }),
  facebook_reel: P({ lengthSec: { min: 15, max: 90 }, endings: ["loop", "send_line", "end_card", "button"], recaptionOf: "instagram_reel", note: "the Instagram Reel's render with plain Facebook copy, or its own cut" }),
  facebook_video: P({ lengthSec: { min: 60, max: 1200 }, endings: ["end_card", "button"], note: "16:9, plain" }),
  linkedin: P({ slot: "D", lengthSec: { min: 30, max: 90 }, endings: ["button", "end_card"], onscreenText: true, note: "4:5 or 1:1; a one-line text card stating the point in the first 2 s; large captions" }),
  x: P({ lengthSec: { min: 15, max: 140 }, endings: ["button", "loop", "end_card"], note: "short and plain" }),
  threads: P({ lengthSec: { min: 15, max: 90 }, endings: ["button", "loop", "end_card"], note: "short and plain" }),
  pinterest: P({ lengthSec: { min: 6, max: 60 }, endings: ["button", "end_card", "loop"], note: "keyword text on screen" }),
  bluesky: P({ lengthSec: { min: 15, max: 90 }, endings: ["button", "loop", "end_card"], note: "short and plain" }),
};

export type LaneEdit = {
  /** At most this many cuts a second, every platform (Divine Union protects its reaction holds). */
  maxCutsPerSec: number | null;
  /** The endings this lane uses at all. A platform's list is narrowed to these. */
  endings: readonly Ending[] | null;
  note: string;
};

export const LANE_EDIT: Record<LaneId, LaneEdit> = {
  "divine-union": { maxCutsPerSec: 0.33, endings: ["loop", "end_card", "button", "point_to_related"], note: "an in-world end card on Reels, loop or end card on TikTok, point to the Transmission on Shorts; never a send line that winks" },
  // WP L: SEEDS is part of Regen Civics; its land rules came with it.
  "regen-civics": { maxCutsPerSec: null, endings: null, note: "one idea per piece; at most one call to action; the keyword in the first frame's text; every generated piece ends on the real land" },
  rye: { maxCutsPerSec: null, endings: ["button", "end_card"], note: "his words only; one clear invitation" },
};

/** A platform's rules as one lane uses them: endings narrowed, the stricter pace. */
export function editProfileFor(platform: PlatformId, lane: LaneId): EditProfile {
  const p = EDIT_PROFILES[platform];
  const l = LANE_EDIT[lane];
  const endings = l.endings ? p.endings.filter((e) => l.endings!.includes(e)) : p.endings;
  const paces = [p.maxCutsPerSec, l.maxCutsPerSec].filter((x): x is number => x !== null);
  return { ...p, endings: endings.length ? endings : p.endings, maxCutsPerSec: paces.length ? Math.min(...paces) : null };
}

/** The account a surface posts to: two surfaces of one account must never carry near-identical versions. */
export const accountOf = (platform: PlatformId): string => PROFILES[platform].account;
