# WP 1.6a: Platform profiles as data

*Plan, 2026-11-17, builder C. Refines `docs/plans/m1-drop-and-uplevel.md`
1.6a without changing its contracts. Data only, no table, no job. Merged
before 1.2, which validates plans against these profiles.*

## What it builds

1. **`shared/platforms.ts`**: one typed `PlatformProfile` per surface,
   transcribed from `docs/research/2026-11-17/distribution.md` section 2 with
   `checkedOn: "2026-11-17"`. Thirteen ids: `youtube_long`, `youtube_short`,
   `tiktok`, `instagram_reel`, `instagram_feed`, `instagram_story`,
   `facebook_reel`, `facebook_video`, `linkedin`, `x`, `threads`,
   `pinterest`, `bluesky`. Each has: aspect (and accepted aspects),
   resolution, fps, duration limits, file max, loudness target, caption style
   (burned, file, both), captions-file formats, text limits (title,
   description with its counting unit, `bytes` for YouTube, forbidden title
   characters, hashtags shown and maximum, first comment and pin support),
   cover rules, the Instagram grid crop, chapters rules, AI-label field,
   made-for-kids field, extra flags, the formats it takes, heuristic
   `idealPostWindows`, and notes for each doc conflict or unconfirmed value.
   Safe zones live per aspect (`SAFE_ZONES`), the 9:16 one being the
   research's strictest-of-ad-specs zone.
2. **Helpers 1.2 and 1.6b use:** `resolvePlatform`, `profileOf`,
   `platformLabel`, `allowsFormat`, `platformsFor(format)`,
   `maxLengthSec(platforms)`, `safeZoneOf`, `textLength(text, unit)`,
   `platformNames(id)` (an id and its aliases, for queries on stored rows).
3. **Aliases.** `youtube_shorts` means `youtube_short`; `instagram` means
   `instagram_reel`. `config.PLATFORMS` becomes the thirteen ids.
   `feedback_events.platform` and `lessons.platform` rows that hold an old
   name still resolve: labels go through `platformLabel`, `lessonsFor`
   matches an id and its aliases, and ranking compares resolved ids. Nothing
   rewrites stored rows.
4. **Brief v2 is unchanged** (section 2.1 of the M1 plan). Its clip
   `platforms` keep the old five names, now `BRIEF_PLATFORMS` in
   `shared/config.ts`; `ENABLED_PLATFORMS` still lists those. Only order
   pieces (1.2) use profile ids.
5. **Lane settings in the bibles.** Each lane's `bible.md` gains a
   `Platforms:` line (from distribution.md 6.5, the account map: "Now" rows)
   and `Made for kids: no` (all four lanes until Rye says otherwise: family
   co-viewing is not made for kids). Divine Union gets a short `bible.md` for
   these two lines. `lanePlatformsFrom(bible)` and `madeForKidsFrom(bible)`
   parse them; an unknown platform or an unclear answer throws.

## Decisions

- **Model output uses ids only.** The sorter's and lessons run's zod enums
  become the thirteen ids (their JSON schema must stay transform-free);
  stored old names are read through the aliases.
- **Planned maxima are conservative where the docs conflict:** X video
  140 s and 512 MB, TikTok 4 GB (with the 1 GB Business-doc conflict noted),
  Facebook Reel 1 GB file (undocumented), Facebook video title 255.
- **Loudness:** -14 LUFS integrated, -1.5 dBTP on every surface, the
  master target `docs/research/2026-11-08/audio.md` section 5 recommends
  (headroom for AAC and Opus transcodes); each profile names that source.
- **Sourced or guidance (review, 2026-11-17):** every value without a
  platform source is listed in its profile's `guidance` with
  `confidence: "guidance"` and a note (X's 140 s, 512 MB and two hashtags;
  the Instagram feed's video limits; Facebook's file and title caps; the
  hashtag habits), and the non-9:16 safe zones carry the same mark. The
  monthly review re-checks them. YouTube gains `tagsTotalChars: 500`.
- **Old names in model output:** the sorter and the lessons run accept the
  ids and the old names, and store the id. Reading rows, an old name covers
  its family (`instagram` is Reels, the feed and Stories).
- **Lane platforms** (Now in the account map): Divine Union: YouTube (long
  and Shorts), TikTok, Instagram Reels; SEEDS: the same plus Facebook Reels
  and video and Pinterest; Regen Civics: YouTube, TikTok, Instagram,
  Facebook, LinkedIn, X, Threads, Bluesky (Amora is a series on this lane:
  its own accounts are a 1.6b posting concern); Rye: Instagram Reels,
  Threads, LinkedIn, X.

## Tests (`tests/unit/platforms.test.ts`)

- every profile is complete: every field present, numbers sane, `checkedOn`
  set, the id matches its key, every format covered by some surface;
- aliases resolve; an unknown name is null; `platformNames` round-trips;
- safe zones sit inside the frame and leave room; 9:16 is the research's
  numbers;
- YouTube counts description bytes (an emoji counts 4), Bluesky graphemes;
- `platformsFor("short")` is vertical only, `"longform"` has no TikTok;
- the bibles: every lane has a `Platforms:` line that parses, every
  platform it lists takes one of the lane's default formats, and every lane
  answers made for kids "no"; a typo throws.
- Existing tests keep passing unchanged: old names in stored rows, the
  sorter, the lessons run, `/lessons`, the card labels.
