// Platform profiles: one typed profile per surface a piece can go to
// (WP 1.6a, docs/plans/m1-drop-and-uplevel.md 1.6). Transcribed from
// docs/research/2026-11-17/distribution.md section 2, read 2026-11-17. Every
// number is a hard platform limit unless its name says ideal_ (a heuristic,
// which a lane may override). A profile change is a one-file edit here plus
// its test (tests/unit/platforms.test.ts); profiles are code data, not a
// contract file. Re-verify quarterly.
//
// Ids are the surfaces, not the companies: youtube_short and youtube_long are
// two profiles. The ids before M1 (youtube_shorts, instagram) are aliases, so
// stored feedback_events.platform and lessons.platform rows still resolve.
import type { Format } from "./lanes.ts";

export const PLATFORM_IDS = [
  "youtube_long",
  "youtube_short",
  "tiktok",
  "instagram_reel",
  "instagram_feed",
  "instagram_story",
  "facebook_reel",
  "facebook_video",
  "linkedin",
  "x",
  "threads",
  "pinterest",
  "bluesky",
] as const;
export type PlatformId = (typeof PLATFORM_IDS)[number];

/** Names stored before M1, and the profile each one means now. */
export const PLATFORM_ALIASES = { youtube_shorts: "youtube_short", instagram: "instagram_reel" } as const satisfies Record<string, PlatformId>;
export type PlatformAlias = keyof typeof PLATFORM_ALIASES;

/** Every name a stored row or a model may use: the ids and the aliases. */
export const PLATFORM_NAMES = [...PLATFORM_IDS, ...(Object.keys(PLATFORM_ALIASES) as PlatformAlias[])] as const;
export type PlatformName = PlatformId | PlatformAlias;

export const isPlatformId = (s: string): s is PlatformId => (PLATFORM_IDS as readonly string[]).includes(s);

/** The profile id a stored name means, or null for a name nobody knows. */
export function resolvePlatform(name: string | null | undefined): PlatformId | null {
  if (!name) return null;
  if (isPlatformId(name)) return name;
  return (PLATFORM_ALIASES as Record<string, PlatformId>)[name] ?? null;
}

/**
 * What an old name covered: "instagram" meant every Instagram surface, so an
 * old Instagram lesson steers Reels, the feed and Stories alike. Only for
 * reading stored rows; new rows store one profile id.
 */
export const ALIAS_FAMILIES: Record<PlatformAlias, readonly PlatformId[]> = {
  youtube_shorts: ["youtube_short"],
  instagram: ["instagram_reel", "instagram_feed", "instagram_story"],
};

/** The id and every old name whose family covers it: what a query on stored rows matches. */
export function platformNames(id: PlatformId): PlatformName[] {
  return [id, ...(Object.entries(ALIAS_FAMILIES).filter(([, family]) => family.includes(id)).map(([from]) => from as PlatformAlias))];
}

/** Whether a stored name (an id, or an old name and its family) covers this surface. */
export function platformMatches(stored: string | null | undefined, id: PlatformId): boolean {
  if (!stored) return false;
  if (stored === id) return true;
  return (ALIAS_FAMILIES as Record<string, readonly PlatformId[]>)[stored]?.includes(id) ?? false;
}

export type Aspect = "9:16" | "16:9" | "1:1" | "4:5" | "2:3";
export const ASPECTS: readonly Aspect[] = ["9:16", "16:9", "1:1", "4:5", "2:3"];

/** Pixels to keep text and faces out of, from each edge of the frame. */
export type SafeZone = { top: number; bottom: number; left: number; right: number };

/**
 * sourced: the value comes from the research doc it names. guidance: the
 * Studio's own working value with no platform source yet; the monthly review
 * re-checks every guidance value.
 */
export type Confidence = "sourced" | "guidance";

/** A profile value with no source: its dotted path in the profile, and why it is what it is. */
export type Guidance = { field: string; confidence: "guidance"; note: string };

export type SafeZoneEntry = { width: number; height: number; zone: SafeZone; confidence: Confidence; source?: string; note?: string };

/**
 * 9:16 is the strictest of Meta's and Google's vertical ad specs (no platform
 * publishes an organic safe zone; distribution.md 2). The other aspects have
 * no source: they are guidance until a platform or the review says otherwise.
 */
export const SAFE_ZONES: Record<Aspect, SafeZoneEntry> = {
  "9:16": {
    width: 1080,
    height: 1920,
    zone: { top: 270, bottom: 670, left: 65, right: 190 },
    confidence: "sourced",
    source: "docs/research/2026-11-17/distribution.md section 2",
  },
  "16:9": {
    width: 1920,
    height: 1080,
    zone: { top: 54, bottom: 54, left: 96, right: 96 },
    confidence: "guidance",
    note: "the broadcast title-safe 5% margin; no platform publishes a 16:9 organic safe zone",
  },
  "1:1": {
    width: 1080,
    height: 1080,
    zone: { top: 54, bottom: 54, left: 65, right: 65 },
    confidence: "guidance",
    note: "5% top and bottom, the vertical zone's side margins; no published source",
  },
  "4:5": {
    width: 1080,
    height: 1350,
    zone: { top: 68, bottom: 68, left: 65, right: 65 },
    confidence: "guidance",
    note: "5% top and bottom, the vertical zone's side margins; no published source",
  },
  "2:3": {
    width: 1000,
    height: 1500,
    zone: { top: 75, bottom: 150, left: 50, right: 50 },
    confidence: "guidance",
    note: "5% margins with room for Pinterest's bottom overlay; no published source",
  },
};

/** Captions: burned into the picture (the platform has no caption file, or shows none by default), a file beside it, or both. */
export type CaptionStyle = "burned" | "file" | "burned_and_file";

/** A window of local time on given weekdays (0 Sunday to 6 Saturday), "HH:MM" 24-hour. */
export type PostWindow = { days: readonly number[]; from: string; to: string };

const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6] as const;
const WEEKDAYS = [1, 2, 3, 4, 5] as const;
/** Short-form vertical: lunch and evening [heuristic, distribution.md and the Nov 8 research; a lane may override]. */
const SHORT_WINDOWS: readonly PostWindow[] = [
  { days: EVERY_DAY, from: "11:00", to: "13:00" },
  { days: EVERY_DAY, from: "18:00", to: "21:00" },
];

export type PlatformProfile = {
  id: PlatformId;
  /** How Rye reads it on a card. */
  label: string;
  /** The account it posts to: two surfaces of one account share a slot spacing. */
  account: "youtube" | "tiktok" | "instagram" | "facebook" | "linkedin" | "x" | "threads" | "pinterest" | "bluesky";
  /** The aspect the Studio renders for it, then any other it accepts. */
  aspect: Aspect;
  aspectsAccepted: readonly Aspect[];
  resolution: { width: number; height: number };
  fps: { min: number; max: number };
  /** Seconds. max is the API limit the Studio plans to (in-app limits can be longer). */
  durationSec: { min: number; max: number };
  /** Bytes. */
  fileMaxBytes: number;
  /** Integrated loudness the master is mixed to, the true-peak ceiling, and where that target comes from. */
  loudness: { lufs: number; truePeakDb: number; source: string };
  captions: CaptionStyle;
  /** Captions file the platform takes by API, or null. */
  captionsFile: { formats: readonly ("srt" | "vtt")[]; note?: string } | null;
  text: {
    /** Title, in characters, or null when the surface has none. */
    titleMax: number | null;
    /** Description, caption or post text. unit says how it is counted. */
    descriptionMax: number;
    descriptionUnit: "chars" | "bytes" | "utf16" | "graphemes" | "weighted";
    /** Characters a title may never hold. */
    titleForbidden: readonly string[];
    /** Characters a description may never hold (M1 1.6b review), where the platform says so. */
    descriptionForbidden?: readonly string[];
    hashtags: { shown: number | null; max: number | null; note?: string };
    /** All tags together, in characters (YouTube only). */
    tagsTotalChars?: number;
    firstComment: { supported: boolean; pinByApi: boolean; note?: string };
  };
  cover: { kind: "image" | "frame" | "image_or_frame" | "none"; size?: { width: number; height: number }; note?: string };
  /** A grid crop that must still read (the Instagram profile grid). */
  gridCrop: { width: number; height: number } | null;
  chapters: { supported: boolean; first?: string; minCount?: number; minLenSec?: number };
  /** The API field that declares AI-generated content, or null where the platform labels by itself. */
  aiLabelField: string | null;
  /** The API field for "made for kids", or null where there is none. */
  madeForKidsField: string | null;
  /** Flags the posting call must set or may set. */
  extraFlags: readonly string[];
  /** Formats a piece of this surface can be. */
  formats: readonly Format[];
  /** When to post, in the lane's time zone [heuristic, a lane may override]. */
  idealPostWindows: readonly PostWindow[];
  checkedOn: "2026-11-17";
  /** Values with no source: each marked guidance with its note, for the monthly review to re-check. */
  guidance: readonly Guidance[];
  /** Doc conflicts and unconfirmed values, said once. */
  notes: readonly string[];
};

const GB = 1024 ** 3;
const MB = 1024 ** 2;
const VERTICAL = { width: 1080, height: 1920 } as const;
/** The Studio master: -14 LUFS with -1.5 dBTP of headroom for AAC and Opus transcodes (audio.md 5, its recommendation). */
const STREAM_LOUDNESS = { lufs: -14, truePeakDb: -1.5, source: "docs/research/2026-11-08/audio.md section 5" } as const;

const P = (p: Omit<PlatformProfile, "checkedOn" | "guidance"> & { guidance?: readonly Guidance[] }): PlatformProfile => ({
  ...p,
  guidance: p.guidance ?? [],
  checkedOn: "2026-11-17",
});
const guide = (field: string, note: string): Guidance => ({ field, confidence: "guidance", note });

export const PROFILES: Record<PlatformId, PlatformProfile> = {
  youtube_long: P({
    id: "youtube_long",
    label: "YouTube",
    account: "youtube",
    aspect: "16:9",
    aspectsAccepted: ["16:9"],
    resolution: { width: 1920, height: 1080 },
    fps: { min: 24, max: 60 },
    durationSec: { min: 1, max: 15 * 60 },
    fileMaxBytes: 256 * GB,
    loudness: STREAM_LOUDNESS,
    captions: "file",
    captionsFile: { formats: ["srt", "vtt"], note: "captions.insert, 400 quota units" },
    text: {
      titleMax: 100,
      descriptionMax: 5000,
      descriptionUnit: "bytes",
      titleForbidden: ["<", ">"],
      // YouTube Data API, videos resource, snippet.description: "may contain all valid UTF-8
      // characters except < and >" (https://developers.google.com/youtube/v3/docs/videos#snippet.description).
      descriptionForbidden: ["<", ">"],
      hashtags: { shown: 3, max: 60, note: "more than 60 voids them all" },
      tagsTotalChars: 500,
      firstComment: { supported: true, pinByApi: false, note: "comments.insert, 50 units; pin in Studio" },
    },
    cover: { kind: "image", size: { width: 1280, height: 720 }, note: "needs a phone-verified channel; 50 MB by API; Test & Compare B and C by hand" },
    gridCrop: null,
    chapters: { supported: true, first: "00:00", minCount: 3, minLenSec: 10 },
    aiLabelField: "status.containsSyntheticMedia",
    madeForKidsField: "status.selfDeclaredMadeForKids",
    extraFlags: ["paidProductPlacementDetails.hasPaidProductPlacement"],
    formats: ["longform", "explainer", "episode"],
    idealPostWindows: [{ days: EVERY_DAY, from: "15:00", to: "18:00" }],
    notes: ["15 min until the channel is phone verified, then 12 h"],
  }),
  youtube_short: P({
    id: "youtube_short",
    label: "YouTube Shorts",
    account: "youtube",
    aspect: "9:16",
    aspectsAccepted: ["9:16", "1:1"],
    resolution: VERTICAL,
    fps: { min: 24, max: 60 },
    durationSec: { min: 1, max: 180 },
    fileMaxBytes: 256 * GB,
    loudness: STREAM_LOUDNESS,
    captions: "burned_and_file",
    captionsFile: { formats: ["srt", "vtt"], note: "captions.insert, 400 quota units" },
    text: {
      titleMax: 100,
      descriptionMax: 5000,
      descriptionUnit: "bytes",
      titleForbidden: ["<", ">"],
      // YouTube Data API, videos resource, snippet.description: "may contain all valid UTF-8
      // characters except < and >" (https://developers.google.com/youtube/v3/docs/videos#snippet.description).
      descriptionForbidden: ["<", ">"],
      hashtags: { shown: 3, max: 60, note: "more than 60 voids them all" },
      tagsTotalChars: 500,
      firstComment: { supported: true, pinByApi: false },
    },
    cover: { kind: "image", size: VERTICAL, note: "thumbnails.set after processing (since 2026-11-03)" },
    gridCrop: null,
    chapters: { supported: false },
    aiLabelField: "status.containsSyntheticMedia",
    madeForKidsField: "status.selfDeclaredMadeForKids",
    extraFlags: ["paidProductPlacementDetails.hasPaidProductPlacement"],
    formats: ["short"],
    idealPostWindows: SHORT_WINDOWS,
    notes: ["vertical or square and at most 3 min is a Short", "related video link is Studio only"],
  }),
  tiktok: P({
    id: "tiktok",
    label: "TikTok",
    account: "tiktok",
    aspect: "9:16",
    aspectsAccepted: ["9:16"],
    resolution: VERTICAL,
    fps: { min: 23, max: 60 },
    durationSec: { min: 3, max: 600 },
    fileMaxBytes: 4 * GB,
    loudness: STREAM_LOUDNESS,
    captions: "burned",
    captionsFile: null,
    text: {
      titleMax: null,
      descriptionMax: 2200,
      descriptionUnit: "utf16",
      titleForbidden: [],
      hashtags: { shown: null, max: null, note: "inside the caption; 3 to 5 is the habit" },
      firstComment: { supported: true, pinByApi: true, note: "vendor only (Upload-Post); links in comments are not clickable" },
    },
    cover: { kind: "frame", note: "video_cover_timestamp_ms; a custom image only through vendors" },
    gridCrop: null,
    chapters: { supported: false },
    aiLabelField: "is_aigc",
    madeForKidsField: null,
    extraFlags: ["privacy_level", "disable_duet", "disable_stitch", "disable_comment", "brand_content_toggle", "brand_organic_toggle"],
    formats: ["short"],
    idealPostWindows: SHORT_WINDOWS,
    guidance: [guide("text.hashtags.note", "3 to 5 hashtags is a creator habit, not a TikTok rule")],
    notes: ["file max 4 GB per Upload-Post, 1 GB per TikTok Business docs [vendor conflict]", "about 15 posts a day, 6 requests a minute"],
  }),
  instagram_reel: P({
    id: "instagram_reel",
    label: "Instagram Reels",
    account: "instagram",
    aspect: "9:16",
    aspectsAccepted: ["9:16"],
    resolution: VERTICAL,
    fps: { min: 23, max: 60 },
    durationSec: { min: 3, max: 900 },
    fileMaxBytes: 300 * MB,
    loudness: STREAM_LOUDNESS,
    captions: "burned",
    captionsFile: null,
    text: {
      titleMax: null,
      descriptionMax: 2200,
      descriptionUnit: "chars",
      titleForbidden: [],
      hashtags: { shown: null, max: 5, note: "since 2025-12-18 [UNCONFIRMED]" },
      firstComment: { supported: true, pinByApi: false },
    },
    cover: { kind: "image_or_frame", size: VERTICAL, note: "cover_url or thumb_offset; cannot change after publishing" },
    gridCrop: { width: 1080, height: 1440 },
    chapters: { supported: false },
    aiLabelField: "is_ai_generated",
    madeForKidsField: null,
    extraFlags: ["trial_params", "share_to_feed", "collaborators", "user_tags", "audio_name", "location_id"],
    formats: ["short"],
    idealPostWindows: SHORT_WINDOWS,
    notes: ["recommended to non-followers only up to 180 s", "bitrate at most 25 Mbps VBR", "100 API posts a day (the doc also says 50)"],
  }),
  instagram_feed: P({
    id: "instagram_feed",
    label: "Instagram feed",
    account: "instagram",
    aspect: "4:5",
    aspectsAccepted: ["4:5", "1:1"],
    resolution: { width: 1080, height: 1350 },
    fps: { min: 23, max: 60 },
    durationSec: { min: 3, max: 900 },
    fileMaxBytes: 300 * MB,
    loudness: STREAM_LOUDNESS,
    captions: "burned",
    captionsFile: null,
    text: {
      titleMax: null,
      descriptionMax: 2200,
      descriptionUnit: "chars",
      titleForbidden: [],
      hashtags: { shown: null, max: 5 },
      firstComment: { supported: true, pinByApi: false },
    },
    cover: { kind: "image", size: { width: 1080, height: 1350 }, note: "a carousel's first item is its cover" },
    gridCrop: { width: 1080, height: 1440 },
    chapters: { supported: false },
    aiLabelField: "is_ai_generated",
    madeForKidsField: null,
    extraFlags: ["alt_text (images only)"],
    formats: ["short"],
    idealPostWindows: SHORT_WINDOWS,
    guidance: [
      guide("durationSec", "the feed takes video posted as a Reel; Reels limits assumed, no feed-video source"),
      guide("fileMaxBytes", "Reels' 300 MB assumed for feed video; no source"),
    ],
    notes: ["carousel: at most 20 items, JPEG only, 4:5 to 1.91:1", "AI flag on the carousel container only"],
  }),
  instagram_story: P({
    id: "instagram_story",
    label: "Instagram Stories",
    account: "instagram",
    aspect: "9:16",
    aspectsAccepted: ["9:16"],
    resolution: VERTICAL,
    fps: { min: 23, max: 60 },
    durationSec: { min: 1, max: 60 },
    fileMaxBytes: 100 * MB,
    loudness: STREAM_LOUDNESS,
    captions: "burned",
    captionsFile: null,
    text: {
      titleMax: null,
      descriptionMax: 0,
      descriptionUnit: "chars",
      titleForbidden: [],
      hashtags: { shown: 0, max: 0 },
      firstComment: { supported: false, pinByApi: false },
    },
    cover: { kind: "none" },
    gridCrop: null,
    chapters: { supported: false },
    aiLabelField: "is_ai_generated",
    madeForKidsField: null,
    extraFlags: ["media_type=STORIES"],
    formats: ["short"],
    idealPostWindows: SHORT_WINDOWS,
    notes: ["no link sticker by API [UNCONFIRMED]"],
  }),
  facebook_reel: P({
    id: "facebook_reel",
    label: "Facebook Reels",
    account: "facebook",
    aspect: "9:16",
    aspectsAccepted: ["9:16"],
    resolution: VERTICAL,
    fps: { min: 24, max: 60 },
    durationSec: { min: 3, max: 90 },
    fileMaxBytes: 1 * GB,
    loudness: STREAM_LOUDNESS,
    captions: "burned",
    captionsFile: null,
    text: {
      titleMax: null,
      descriptionMax: 63206,
      descriptionUnit: "chars",
      titleForbidden: [],
      hashtags: { shown: null, max: null },
      firstComment: { supported: true, pinByApi: false, note: "where the link goes" },
    },
    cover: { kind: "image", size: VERTICAL, note: "custom thumbnail through the Graph API" },
    gridCrop: null,
    chapters: { supported: false },
    aiLabelField: "is_ai_generated",
    madeForKidsField: null,
    extraFlags: [],
    formats: ["short"],
    idealPostWindows: SHORT_WINDOWS,
    guidance: [guide("fileMaxBytes", "the Reels publishing doc gives no file maximum; 1 GB is the Studio's working cap")],
    notes: ["captions over about 480 characters fold behind See more", "30 API reels a day", "file max not documented; 1 GB assumed"],
  }),
  facebook_video: P({
    id: "facebook_video",
    label: "Facebook video",
    account: "facebook",
    aspect: "16:9",
    aspectsAccepted: ["16:9", "9:16", "1:1", "4:5"],
    resolution: { width: 1920, height: 1080 },
    fps: { min: 24, max: 60 },
    durationSec: { min: 1, max: 240 * 60 },
    fileMaxBytes: 10 * GB,
    loudness: STREAM_LOUDNESS,
    captions: "file",
    captionsFile: { formats: ["srt"], note: "Page videos accept SRT [UNCONFIRMED]" },
    text: {
      titleMax: 255,
      descriptionMax: 63206,
      descriptionUnit: "chars",
      titleForbidden: [],
      hashtags: { shown: null, max: null },
      firstComment: { supported: true, pinByApi: false },
    },
    cover: { kind: "image", size: { width: 1280, height: 720 } },
    gridCrop: null,
    chapters: { supported: false },
    aiLabelField: "is_ai_generated",
    madeForKidsField: null,
    extraFlags: [],
    formats: ["longform", "explainer", "episode"],
    idealPostWindows: [{ days: EVERY_DAY, from: "13:00", to: "16:00" }],
    guidance: [guide("text.titleMax", "the research gives no Facebook video title limit; 255 is the Studio's working cap")],
    notes: ["up to 240 min per Upload-Post [vendor]", "title max not in the research; 255 assumed"],
  }),
  linkedin: P({
    id: "linkedin",
    label: "LinkedIn",
    account: "linkedin",
    aspect: "9:16",
    aspectsAccepted: ["9:16", "16:9", "1:1", "4:5"],
    resolution: VERTICAL,
    fps: { min: 24, max: 60 },
    durationSec: { min: 3, max: 10 * 60 },
    fileMaxBytes: 500 * MB,
    loudness: STREAM_LOUDNESS,
    captions: "burned_and_file",
    captionsFile: { formats: ["srt"], note: "one SRT per video, English only" },
    text: {
      titleMax: null,
      descriptionMax: 3000,
      descriptionUnit: "chars",
      titleForbidden: [],
      hashtags: { shown: null, max: null, note: "3 to 5 is the habit" },
      firstComment: { supported: true, pinByApi: false, note: "the external link lives here: posts with links are suppressed [vendor]" },
    },
    cover: { kind: "image", note: "thumbnail upload" },
    gridCrop: null,
    chapters: { supported: false },
    aiLabelField: null,
    madeForKidsField: null,
    extraFlags: [],
    formats: ["short", "explainer"],
    idealPostWindows: [{ days: WEEKDAYS, from: "08:00", to: "10:00" }],
    guidance: [guide("text.hashtags.note", "3 to 5 hashtags is a creator habit, not a LinkedIn rule")],
    notes: ["30 min for a page, 10 min for a personal profile [vendor]", "C2PA content is labeled by LinkedIn itself", "Marketing API 202601 sunsets 2027-01-15"],
  }),
  x: P({
    id: "x",
    label: "X",
    account: "x",
    aspect: "9:16",
    aspectsAccepted: ["9:16", "16:9", "1:1"],
    resolution: VERTICAL,
    fps: { min: 24, max: 60 },
    durationSec: { min: 1, max: 140 },
    fileMaxBytes: 512 * MB,
    loudness: STREAM_LOUDNESS,
    captions: "burned_and_file",
    captionsFile: { formats: ["srt", "vtt"], note: "POST /2/media/subtitles" },
    text: {
      titleMax: null,
      descriptionMax: 280,
      descriptionUnit: "weighted",
      titleForbidden: [],
      hashtags: { shown: null, max: 2 },
      firstComment: { supported: true, pinByApi: false, note: "a reply to the post; links only here ($0.015 instead of $0.20)" },
    },
    cover: { kind: "none", note: "custom cover for Premium only" },
    gridCrop: null,
    chapters: { supported: false },
    aiLabelField: "made_with_ai",
    madeForKidsField: null,
    extraFlags: [],
    formats: ["short"],
    idealPostWindows: [{ days: WEEKDAYS, from: "09:00", to: "12:00" }],
    guidance: [
      guide("durationSec.max", "140 s is the older documented limit; current docs say 20 min [UNCONFIRMED], so the Studio plans to the strict one"),
      guide("fileMaxBytes", "512 MB is the long-standing upload cap; the 8 GB in distribution.md is unconfirmed"),
      guide("text.hashtags.max", "two hashtags is the Studio's habit for X, not a platform limit"),
    ],
    notes: ["280 free, 25,000 Premium", "standard video 20 min / 8 GB [UNCONFIRMED; older docs 140 s]: planned to 140 s and 512 MB"],
  }),
  threads: P({
    id: "threads",
    label: "Threads",
    account: "threads",
    aspect: "9:16",
    aspectsAccepted: ["9:16", "1:1", "4:5"],
    resolution: VERTICAL,
    fps: { min: 24, max: 60 },
    durationSec: { min: 1, max: 300 },
    fileMaxBytes: 1 * GB,
    loudness: STREAM_LOUDNESS,
    captions: "burned",
    captionsFile: null,
    text: {
      titleMax: null,
      descriptionMax: 500,
      descriptionUnit: "chars",
      titleForbidden: [],
      hashtags: { shown: 1, max: 1, note: "one topic tag" },
      firstComment: { supported: true, pinByApi: false, note: "a reply to the post" },
    },
    cover: { kind: "none" },
    gridCrop: null,
    chapters: { supported: false },
    aiLabelField: "is_made_with_ai",
    madeForKidsField: null,
    extraFlags: [],
    formats: ["short"],
    idealPostWindows: SHORT_WINDOWS,
    notes: ["AI flag from Upload-Post's docs, not Meta's changelog [vendor]", "250 posts and 1,000 replies a day"],
  }),
  pinterest: P({
    id: "pinterest",
    label: "Pinterest",
    account: "pinterest",
    aspect: "9:16",
    aspectsAccepted: ["9:16", "2:3"],
    resolution: VERTICAL,
    fps: { min: 24, max: 60 },
    durationSec: { min: 4, max: 15 * 60 },
    fileMaxBytes: 2 * GB,
    loudness: STREAM_LOUDNESS,
    captions: "burned",
    captionsFile: null,
    text: {
      titleMax: 100,
      descriptionMax: 800,
      descriptionUnit: "chars",
      titleForbidden: [],
      hashtags: { shown: null, max: null, note: "keywords, not hashtags" },
      firstComment: { supported: false, pinByApi: false },
    },
    cover: { kind: "image_or_frame", note: "coverImageUrl or a key-frame time" },
    gridCrop: null,
    chapters: { supported: false },
    aiLabelField: "AI_MODIFIED",
    madeForKidsField: null,
    extraFlags: ["link (destination URL)", "board"],
    formats: ["short"],
    idealPostWindows: [{ days: EVERY_DAY, from: "20:00", to: "23:00" }],
    notes: ["the UI has shown a 500-character description [UNCONFIRMED]", "AI disclosure field per Zernio [vendor]"],
  }),
  bluesky: P({
    id: "bluesky",
    label: "Bluesky",
    account: "bluesky",
    aspect: "9:16",
    aspectsAccepted: ["9:16", "16:9", "1:1", "4:5", "2:3"],
    resolution: VERTICAL,
    fps: { min: 24, max: 60 },
    durationSec: { min: 1, max: 10 * 60 },
    fileMaxBytes: 300 * MB,
    loudness: STREAM_LOUDNESS,
    captions: "burned",
    captionsFile: null,
    text: {
      titleMax: null,
      descriptionMax: 300,
      descriptionUnit: "graphemes",
      titleForbidden: [],
      hashtags: { shown: null, max: null },
      firstComment: { supported: true, pinByApi: false, note: "a reply to the post" },
    },
    cover: { kind: "none" },
    gridCrop: null,
    chapters: { supported: false },
    aiLabelField: null,
    madeForKidsField: null,
    extraFlags: [],
    formats: ["short"],
    idealPostWindows: SHORT_WINDOWS,
    notes: ["10 min / 300 MB per press (Aug 2026), vendor docs still 60 s / 50 MB [vendor conflict]", "VTT captions [UNCONFIRMED]", "25 videos a day"],
  }),
};

/** The profile for an id or an alias. Throws on a name nobody knows. */
export function profileOf(name: string): PlatformProfile {
  const id = resolvePlatform(name);
  if (!id) throw new Error(`Unknown platform ${name}. Platforms: ${PLATFORM_IDS.join(", ")}`);
  return PROFILES[id];
}

/** "TikTok"; an unknown name reads as itself. */
export const platformLabel = (name: string): string => {
  const id = resolvePlatform(name);
  return id ? PROFILES[id].label : name;
};

/** Whether a piece of this format can go to this surface. */
export const allowsFormat = (id: PlatformId, format: Format): boolean => PROFILES[id].formats.includes(format);

/** The surfaces a format can go to, in PLATFORM_IDS order. */
export const platformsFor = (format: Format): PlatformId[] => PLATFORM_IDS.filter((id) => allowsFormat(id, format));

/** The safe zone of a profile's own frame. */
export const safeZoneOf = (id: PlatformId): SafeZone => SAFE_ZONES[PROFILES[id].aspect].zone;

/** The longest a piece of this format may run across these surfaces: the strictest one. */
export function maxLengthSec(platforms: readonly PlatformId[]): number {
  return Math.min(...platforms.map((p) => PROFILES[p].durationSec.max));
}

/** The text length as the platform counts it (YouTube counts description bytes). */
export function textLength(text: string, unit: PlatformProfile["text"]["descriptionUnit"]): number {
  switch (unit) {
    case "bytes":
      return Buffer.byteLength(text, "utf8");
    case "utf16":
      return text.length;
    case "graphemes":
      return [...new Intl.Segmenter("en", { granularity: "grapheme" }).segment(text)].length;
    case "chars":
      return [...text].length;
    case "weighted":
      return xWeightedLength(text);
  }
}

// M1 1.6b review: X counts a post by weight, as twitter-text v3 does (its
// config v3: scale 100, default weight 200, weight 100 for code points in
// 0-4351, 8192-8205, 8208-8223 and 8242-8247; an emoji sequence weighs 200;
// every URL counts as 23 characters, transformedURLLength). The limit is 280.
const X_LIGHT: readonly [number, number][] = [
  [0, 4351],
  [8192, 8205],
  [8208, 8223],
  [8242, 8247],
];
/** A URL as X sees one: a scheme, or a bare domain with a known-looking ending. */
const X_URL = /https?:\/\/\S+|\b(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/\S*)?/gi;
const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u;

/** A post's length as X counts it (weighted; 280 is the limit). */
export function xWeightedLength(text: string): number {
  let units = 0;
  const rest = text.replace(X_URL, () => {
    units += 23;
    return "";
  });
  for (const { segment } of new Intl.Segmenter("en", { granularity: "grapheme" }).segment(rest)) {
    if (EMOJI.test(segment)) {
      units += 2;
      continue;
    }
    for (const ch of segment) {
      const cp = ch.codePointAt(0) ?? 0;
      units += X_LIGHT.some(([lo, hi]) => cp >= lo && cp <= hi) ? 1 : 2;
    }
  }
  return units;
}

// ---- Lane settings from the bibles ------------------------------------------

/**
 * The surfaces a lane posts to, from its bible's "Platforms:" line (ids or
 * aliases, comma separated). No line: none yet. A name nobody knows throws,
 * so a typo in a bible fails a test and the boot, not a post.
 */
export function lanePlatformsFrom(bible: string, where = "bible.md"): PlatformId[] {
  const line = /^Platforms:[ \t]*(.*)$/im.exec(bible)?.[1]?.trim() ?? "";
  if (line === "" || line.toLowerCase() === "none") return [];
  return line.split(",").map((raw) => {
    const name = raw.trim();
    const id = resolvePlatform(name);
    if (!id) throw new Error(`${where}: Platforms: ${name} is not a platform`);
    return id;
  });
}

/**
 * The lane's made-for-kids answer, from its bible's "Made for kids:" line.
 * Only "yes" is yes; a missing line is no. Family co-viewing is not made for
 * kids. A truthful declaration, never flipped to pass a check.
 */
export function madeForKidsFrom(bible: string, where = "bible.md"): boolean {
  const line = /^Made for kids:[ \t]*(.*)$/im.exec(bible)?.[1]?.trim().toLowerCase();
  if (line === undefined || line === "no" || line.startsWith("no ") || line.startsWith("no,") || line.startsWith("no.")) return false;
  if (line === "yes" || line.startsWith("yes")) return true;
  throw new Error(`${where}: Made for kids: say yes or no, not "${line}"`);
}
