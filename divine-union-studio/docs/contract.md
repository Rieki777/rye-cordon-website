# Contract: brief.json

One brief per upload (`source_id`). Stored at `briefs/{source_id}.json` in
R2 and mirrored in the `briefs` table. Every station validates on read and
write using `shared/contract.ts` (zod). Changes to this file require a
schema version bump and a migration note. The pre-v1 edits of 2026-09-25
(B1, B23, B40 in `docs/plans/2026-09-25-v1-decisions.md`) kept version 1.
Version 2 (E11 in `docs/plans/2026-09-28-v2-cut-and-learn.md`) adds each
clip's edit, the long-form's segments, the rendered files, and the story
brain's `approve_odds`. See "Migration from v1" below. Lanes (WP 0.1,
`docs/plans/wp-0.1-lanes.md`) add `lane` and `series` within version 2:
both have defaults, so every stored brief still parses unchanged.

```jsonc
{
  "schema_version": 2,
  "source_id": "01J8X...",             // ulid, matches uploads.source_id
  "origin": "telegram" | "drive",
  "transcript_path": "transcripts/01J8X....json",
  "duration_sec": 742,
  "rye_note": "this is the aura tax bit, cut it hard" | null,
  "lane": "divine-union" | "regen-civics" | "rye",  // shared/lanes.ts; default divine-union; "seeds" (merged 2026-11-17) reads as regen-civics
  "series": "ReGen Ship" | null,       // a series inside the lane; default null

  "arcs_touched": ["aura-tax", "past-life-amnesia"],   // slugs from canon.md

  "gold": [
    {
      "start": 12.4,                    // seconds, from transcript
      "end": 31.9,
      "why": "Divine Father names a price with total calm",
      "laugh_type": "deadpan" | "escalation" | "callback" | "corpse" |
                    "audience_reaction" | "visual" | "silence",
                                        // satire lanes only (Divine Union); omitted elsewhere
      "clip_score": 0.0-1.0,            // story brain's confidence
      "quote": "The aura tax is four hundred. Per aura."
    }
  ],

  "clips": [
    {
      "clip_id": "01J8X...-c01",
      "start": 12.4,
      "end": 31.9,
      "platforms": ["tiktok", "instagram", "youtube_shorts"],
      "hook_line": "There is a tax on your aura.",     // first 3 seconds
      "hook_mode": "spoken" | "overlay",
      "title_options": ["...", "...", "..."],           // exactly 3
      "caption_by_platform": {
        "tiktok": "...",
        "instagram": "...",
        "youtube_shorts": "..."
      },
      "thumbnail_prompt": "...",         // for Nano Banana Pro / OpusClip
      "cta": "none" | "follow" | "longform" | "real_offer",
      "risk_flags": ["money_mention"],   // see kayfabe.md for the enum
      "flag_notes": ["money_mention: 'four hundred' at 14.1s"],
      "edit": {                          // how Station 4 cuts it; the story brain decides
        "pace": "natural" | "tight" | "tighter",
        // natural keeps every pause; tight shortens gaps over 0.7 s to 0.25 s;
        // tighter shortens gaps over 0.45 s to 0.15 s
        "keep_pauses": [{ "start": 16.9, "end": 18.4 }],  // pauses that are the joke; never shortened
        "framing": "auto" | "fit" | "center",
        // auto: a portrait source fills the frame; a landscape one is "fit"
        // fit: the whole picture, full width, on a blurred copy of itself
        // center: center crop to 9:16
        "captions": "karaoke" | "plain" | "none",          // karaoke highlights the spoken word
        "caption_position": "low" | "center" | "high"
      },
      "approve_odds": 0.72,              // 0-1: the story brain's guess that Rye approves it as is
      "render": {                        // written only by Station 4; absent until then
        "path": "cuts/01J8X.../01J8X...-c01-r0.mp4",
        "duration_sec": 17.2,
        "width": 1080,
        "height": 1920,
        "bytes": 4412311,
        "rendered_at": "2026-09-28T20:11:02Z"
      },
      "ext": {}                          // per-station keys, e.g. ext.review
    }
  ],

  "longform": {
    "worth_it": true,                    // false => no long-form from this
    "target_length_sec": 480,
    "title_options": ["...", "...", "..."],
    "description": "...",                // YouTube description, ends with an in-world absurd line
    "thumbnail_concepts": ["...", "...", "..."],
    "edit_notes": "Open on the price. Cut the setup at 0:00-0:40. ...",
    "risk_flags": [],
    "flag_notes": [],
    "segments": [{ "start": 12.4, "end": 58.0 }],   // kept ranges, in playback order
    "approve_odds": 0.6,                 // 0-1, as on clips
    "render": {                          // written only by Station 4; absent until then
      "path": "cuts/01J8X.../01J8X...-longform-r0.mp4",
      "srt_path": "cuts/01J8X.../01J8X...-longform-r0.srt",
      "duration_sec": 481.0,
      "width": 1920,
      "height": 1080,
      "bytes": 90412311,
      "rendered_at": "2026-09-28T20:19:40Z"
    }
  } | null,

  "canon_updates": [
    { "type": "lore" | "catchphrase" | "bit" | "character" | "callback",
      "text": "The aura tax is $400 per aura, payable in 'gratitude units'." }
  ],

  "shoot_gaps": [
    { "arc": "aura-tax",
      "need": "A scene where a client asks what happens if they don't pay.",
      "priority": 1 }
  ],

  "run": {
    "model": "...",                     // resolved STORY_BRAIN_MODEL(_LONG)
    "turns": 7,
    "cost_usd": 0.41,
    "engine_transcribe": "deepgram" | "whisper",
    "validated_at": "2026-09-27T16:04:11Z",
    "retries": 0
  },

  "ext": {}                              // per-station keys
}
```

## Rules

- `title_options` is always exactly 3. Packaging is decided here, before
  any cut exists.
- `hook_line` must be sayable in under 3 seconds and must appear in the
  clip's first utterance (`hook_mode: spoken`) or be a caption overlay on
  it (`hook_mode: overlay`).
- `lane` is a lane in `shared/lanes.ts`. A brief without one is Divine
  Union's. Every station reads the lane from the brief.
- `gold[].laugh_type` is required in a satire lane (Divine Union) and
  absent from the model's schema in every other lane.
- `risk_flags` values are the enum in `docs/lanes/divine-union/kayfabe.md`. Unknown values fail
  validation. The word triggers run only in a kayfabe lane, or in a lane
  whose `bible.md` opts in (`docs/lanes/README.md`).
- Every flag in `risk_flags` has a note in `flag_notes` that starts with
  the flag name. Flags never block anything (see `docs/lanes/divine-union/kayfabe.md`).
- `cta: real_offer` is valid only when the lane's `real-offers.md`
  (`docs/lanes/<lane>/real-offers.md`) has a real row.
- No caption needs an explicit tell (Rye, 2026-11-17: the absurdity is the
  tell). In a kayfabe lane, a price said or captioned under the absurdity
  floor (`DU_PRICE_FLOOR_USD`, or an absurd unit or duration; see
  `docs/lanes/divine-union/kayfabe.md`) is flagged `price_too_plausible`
  by code. It is a flag like any other, never a validation error. Older
  briefs whose captions carry `#satire` still validate.
- A text-only upload has `duration_sec: 0`, `gold: []`, `clips: []`, and
  usually non-empty `shoot_gaps`.
- `clips[].platforms` may only contain platforms enabled in config.
- Each range in `edit.keep_pauses` starts before it ends and lies inside
  the clip (within 1 s, the same tolerance as word boundaries).
- A worthwhile long-form (`worth_it: true`) from the story brain lists at
  least one segment. Segments are in order, don't overlap, lie inside the
  recording, and start and end near a word (the same 1 s tolerance as
  clips). A text-only brief has no long-form, so no segments.
- `approve_odds`, on every clip and on the long-form, is between 0 and 1:
  the story brain's guess that Rye approves it as is. It never shows on a
  card. Each review saves it next to Rye's verdict, so `/stats` can say
  how often the guess was right. A Redo's clip carries a fresh guess.
- `render` is written only by Station 4, after it cuts the file. When
  present it has a non-empty `path` (and `srt_path` on the long-form), a
  positive `duration_sec`, `width`, and `height`, and a `bytes` count. The
  JSON schema the model gets has `edit`, `segments` and `approve_odds` but
  never `render`. A Redo replaces the clip without its `render`, so it is
  rendered again.
- `ext.story_brain.recipe` (WP 0.8) is the recipe the story brain ran
  with: implementation, version, routes, prompt file and its hash, models
  (`shared/stations.ts`). A shadow trial's candidate brief is never stored
  as the brief; it lives under `trials/` in R2.
- Stations may add keys under `ext.{station}` (top level or per clip) for
  their own use. Nothing outside `ext` is written by any station except
  the story brain, which creates the brief and, on Redo, replaces one
  clip, and Station 4, which writes `render`. Pipeline and clip state live
  in the database, not in the brief.

## Migration from v1

A stored brief with `schema_version: 1` still parses. It is read as
version 2 (`upgradeBrief` in `shared/contract.ts`), with:

- every clip's `edit` set to the default: `{ "pace": "natural",
  "keep_pauses": [], "framing": "auto", "captions": "karaoke",
  "caption_position": "low" }`
- `segments: []` on its long-form
- `approve_odds: 0.5` on every clip and on its long-form, where it is
  missing or null (v1 never guessed)

Nothing is rewritten in bulk. The brief is saved as version 2 the next time
a station writes it. A v1 long-form with `worth_it` and no segments keeps
the v1 text card (its edit notes) and gets no rough cut. The rule that a
worthwhile long-form lists segments applies only to new briefs from the
story brain, so an upgraded v1 brief still passes a Redo.

---

# Contract: order.json (`order/1`, M1 1.2)

One per order, at `orders/{orderId}/order.json` in R2, zod in
`shared/order-contract.ts`; `validateOrder()` is the one check every writer
and reader runs (shape, then the rules zod can't say). The drop page (1.1)
writes the sources and the brief; the order planner (1.2) writes `plan`.
Each plan version is also kept at its own key, indexed by the `order_plans`
table (`orders/{orderId}/plans/v{n}.json` from the planner,
`v{n}-{gateId}.json` from a web edit); read a version through
`order_plans.r2_key`, never by guessing the key.

- `schema` `"order/1"`, `order_id`, `seq`, `lane` (the drop page's lane chip).
- `brief`: `text`, `voice_source_id`, `transcript` (the voice brief), `toggles`.
- `sources[]`: `source_id`, `n` (video number, pick order), `filename`,
  `duration_sec`, camera, recorded time, transcript, audio, proxy and signals
  keys, `voice_tier`, `sync` (1.3 fills the media fields).
- `plan`: `version`, `made_by` (planner or rye), `mode` (`pieces`, or
  `director` when there is no footage), `shoot_list[]` (director mode only:
  the live talking parts to film with `say`, `angle`, `phone`, `place`,
  `length_sec` and their `fills`), `notes`, `pieces[]`, `questions` (G4:
  each `{ question, options }`, 0 to 4 choices that go under the plan card
  as buttons; a plan saved before G4 holds plain strings, read as a question
  with no choices),
  `deferred`, `est_usd_total`, `est_ready_minutes`, and `lessons_used`
  (optional: the id and text of each lesson the planner runs loaded, named
  in one line on the plan card).
- Each piece: `piece_id` (`<orderId>-p02`), `n`, `lane`, `series`, `format`,
  `intent`, `count` (rows `p02a`, `p02b`... at G0's Approve), `platforms`
  (profile ids, each taking the format and on the lane's own list),
  `length_sec` (inside the strictest platform), `sources` with `hint_lines`,
  `adds`, `hook_variants`, `post_window`, `est_usd`, `status` (planned or
  dropped), `deferred`, `tier_a_only`, `check` (turn, payoff, one memorable
  moment, a recurring motif), `fills[]`, `protect[]` and `direction` (one
  line on how the piece is cut, from Rye's brief; empty when the brief says
  nothing of the cut; the Director follows it and Check C28 looks).
- A fill (the Studio plan 2b, live spine, AI fills): `anchor` (a word range
  `s{n}:w{k}` of one source; null only in director mode), `kind` (cutaway,
  broll, overlay, transition, illustrated_moment, jumpcut_cover), `show`,
  `why`, `sources` (in the order library > stock > graphic > still_parallax >
  ai_image > ai_video), `est_usd`. Planned and shown in M1; M2 2.5 makes them.
  The planner may cite lines (`s1:L19`) for a fill's or protected range's
  ends; code turns them into the line's first or last word before the checks.
- Rules: no fill covers a `protect` range (punchline, face mid-line,
  reaction hold); a Divine Union piece with fills names its reaction holds;
  director mode has a shoot list and no planned pieces.

# Snapshot: piece.json (`piece/1`)

`orders/{orderId}/pieces/{pieceId}/piece.json`, written by the piece driver
after every step (`shared/pieces.ts`): the row as it stands (`status`,
`step`, `plan_version`, `edl_version`, `redo_count`, `spec`). For people and
agents to read; stations read rows through their owners' functions, never
this file.

# Contract: the EDL (`schema_version: 3`, M1 1.4)

`orders/{orderId}/pieces/{pieceId}/edl-v{n}.json`, zod in `shared/edl.ts`
(`Edl`, `parseEdl`). The Director (`stations/12-direct/director.ts`) writes
v1; a Redo (`reviseEdl`) and the critic's fixes (1.8, `applyCriticFix`)
write later versions as EDL ops (`EdlOp`, applied by `applyEdlOps`). Every
version has an `edls` row (piece, version, R2 key, who made it, the check
result, `approve_odds`), and `pieces.edl_version` is the newest.

- **Word ids, never times or text.** Every anchor is a transcript word id
  `s{n}:w{k}`. A segment's `in` and `out` are filled by code from its words
  and pads. The contract refuses a segment that runs backwards, a source
  missing from `sources`, and words of another source.
- **One timeline for everyone.** `timeline()`, `outputTime()`,
  `beatWindows()` and `captionCues()` turn word ids into output times after
  the cuts, per hook and length variant. The renderer and Check use the same
  functions, so a moved cut never strands a beat.
- **Versions.** One per platform of the piece, each with its own hook,
  on-screen text and ending (`recaption_of` only for Facebook Reels from the
  piece's Instagram Reel). Two versions on one account are never
  near-identical (Check C21).
- **Live spine.** Segments come only from the piece's mined moments, with
  their protected holds; a segment's sound (`audio_from`) is its own source
  or a synced angle of it. `fills` are the plan's fill intents placed on
  words; in M1 every fill has `placeholder: true` and the renderer skips it.
- **Direction** (Ask and Learn G5, optional): `direction`, the Director's one
  line on how the edit follows the plan piece's `direction`. When the piece
  has one and the edit doesn't say, or the edit is a fallback, Check C28
  warns (never an error, so a missing line never swaps in the fallback).
- **Check** (`stations/12-direct/check.ts`, rules C01 to C28, `check@1`)
  writes `check`: errors, warnings and the Divine Union flags. When the
  Director fails Check twice, a fallback EDL (`made_by: fallback`: the
  moments, calm captions, no beats) is saved anyway so the piece shows in
  review with its own check result. A fallback that fails its check is
  saved with `check.ok` false and `check_ok` false on its row. **The
  renderer renders only an EDL whose `check.ok` is true, and refuses every
  other.**

# The Resolve room: bundles and hand-finished finals

No new table or column (`docs/plans/wp-resolve-export.md`).

- **The bundle**, `review/resolve/{orderId}/{pieceId}/e{v}-{ms}.zip` (R2's
  60-day `review/` rule clears it), made by `resolve_export`
  (`stations/18-resolve/bundle.ts`) from a passing EDL only. Its
  `studio.json` is `resolve-bundle/1`: `made_by` (`resolve-export@1`),
  `made_at`, `piece` ("14-2"), `piece_id`, `order_id`, `lane`,
  `edl_version`, `platforms` (each `platform`, `width`, `height`, `fps`,
  `frames`, `fcpxml`, `otio`), `media` (relative paths) and `return` (the
  caption that sends a final back, `#final 14-2`). The last bundle per piece
  is remembered in `app_state` `resolve_bundle:<pieceId>`.
- **A hand-finished final** is a `renders` row: role `variant`,
  `variant_key` `final-<platform>`, `platforms` the packages it serves,
  `recipe_hash` the sha256 of `hand_finished:<pieceId>:tg:<file_unique_id>`
  (the same file twice is refused), `final_key` under `final/` (kept), and
  `flags` `hand_finished` and `final_from:<who>`. Its packages point at it
  through `packages.render_id`, so the post today zip and `posts` reach it;
  `isHandFinished()` in `shared/final-gate.ts` is how a reader tells. Its
  card is a `fine_cut` gate on the row's id. Kept Studio cut: the row is
  `failed` with `error` saying so.

# The Blender station: takes, clips and the Modal job

No new table or column (`docs/plans/wp-blender.md`). Nothing here crosses
into `brief.json` or the EDL yet: a clip is an insert Rye places by hand,
or, aimed at a fill, that fill's candidate.

- **A take** is `app_state` `blender:<takeId>` (a ulid), JSON:
  `id`, `lane`, `brief`, `size` (`1080` or `4k`), `seconds` (Rye's, or
  null), `fill` (`pieceId`, `code`, `fillId`, `kind`, `show`, or null),
  `version` (1, then one per Redo, at most 5), `status` (`writing`,
  `previewed`, `rendering`, `done`, `dropped`, `failed`), `scene` (`spec`,
  the checked scene spec below; `title`, `seconds`, and `texts`, every word
  it draws), `previewKey`, `clipKey`, `stillUsd`, `clipUsd`, `note`,
  `createdAt`. Its jobs are `blender_scene` and `blender_render` on subject
  `blender:<takeId>:v<n>`. Every paid call of the take, across versions,
  carries the take id itself as its `spend_ledger.subject` (and the scene
  runs' `agent_runs.source_id`); `subjectSpendUsd` sums them for the cap.
- **The scene spec**, `scene/1`: JSON data, never code. zod in
  `stations/19-blender/spec.ts`; its JSON Schema export is
  `modal/blender_kit/scene.schema.json` (`pnpm blender:schema`). Fields:
  `schema`, `title`, `seconds` (4 to 10, whole), `room`, `candles`,
  `lighting` (a preset), `camera` (a move preset, target, distance, height,
  lens, f-stop) and `elements` (1 to 16 of glow, ring, halo,
  flower_of_life, motes, shape, pedestal, product, text, counter, light),
  every object strict and every number bounded inside the kit's own ranges
  (a light's `size` up to 10 for AREA, 5 for POINT and SPOT). Beyond the
  schema, both sides hold a spec to 2,000 Blender objects (`objectCount`,
  `object_count`). Samples: `modal/blender_kit/samples/`.
- **The clip**: `blender/{lane}/{takeId}/clip-v{n}-{size}.mp4` (H.264,
  yuv420p, 24 fps, no audio; 1080x1920 or 2160x3840). Kept: no lifecycle
  rule. The preview still stays where the provider layer copied it
  (`providers/{lane}/{callId}/0.png`).
- **A fill's candidate**: `app_state` `blender_fill:<pieceId>:<fillId>`
  (`f1` is the piece's first planned fill, `shared/piece-fills.ts`), JSON
  `takeId`, `version`, `key`, `at`. Nothing reads it yet.
- **The Modal job** (`modal/blender_render.py`, `POST /submit`):
  `{"fn": "still" | "clip", "input": {"job": {...}, "frame": n, "max_usd": x}}`.
  `job`: `spec`, `palette` (up to 24, name to `#RRGGBB`, from the lane's
  `brand.json`), `font` (a file name in `assets/fonts/`), `width` and
  `height` (1080x1920 or 2160x3840), `scale` (10 to 100), `samples` (1 to
  128), `fps` (24), `frames` (the spec's seconds at 24), `seed`. `max_usd`
  is the call's estimate times 1.5; Modal's deadlines come from it. The
  result is the PNG or MP4 with `x-gpu-seconds`, or
  `{"state": "failed", "error", "gpu_seconds"}`; the ledger settles on those
  seconds (the `blender` route, $0.00062992 a second), or at `max_usd` when
  a failure reports none. `POST /cancel/<call_id>` cancels a call.

# Table: posts (the post history, upgrades v2 item 5)

One row per package Rye posted by hand, written by Mark posted on the daily
"post today" list or by `/posted` (`stations/17-handpost/`), read and
written only through `shared/posts.ts`. Until a publisher exists this is
the only record of what went up, and the source of truth for spacing, the
90-day distinctness check and the weekly digest.

| column | type | meaning |
|---|---|---|
| `id` | int, auto | row id |
| `piece_id` | varchar(40) | the piece (`pieces.id`) |
| `package_id` | varchar(26), unique | the package posted (`packages.id`): one platform of one EDL version. A package is posted once |
| `order_id` | varchar(26) | the piece's order |
| `lane` | varchar(32) | the lane (`shared/lanes.ts`) |
| `platform` | varchar(32) | the platform profile id (`shared/platforms.ts`: `tiktok`, `youtube_short`, `instagram_reel`, ...) |
| `account` | varchar(32) | the platform's account (`youtube`, `tiktok`, `instagram`, ...); two surfaces of one account share it |
| `url` | varchar(512), null | the live post. Its host is checked against the platform's account (`checkPostUrl`). Null when Rye skipped it; `/posted <piece> <url>` fills it in |
| `posted_at` | datetime(3), UTC | when Rye said it went up: the Mark posted tap, or the `/posted` that marked it |
| `marked_by` | varchar(64) | who marked it (`rye`) |
| `marked_via` | enum telegram, web, mcp | the surface |
| `created_at`, `updated_at` | datetime(3) | row times; `updated_at` moves when a link is added |

Readers:

- **Spacing.** Packaging's suggested time (`stations/16-package/station.ts`
  `takenSlots`) keeps clear of every post on the lane's account in the last
  week at its real `posted_at`, and of the suggested times of packages not
  yet posted.
- **Distinctness.** Check C21 (`stations/12-direct/check.ts`, loaded by
  `stations/12-direct/posted.ts`) compares every version with each post to
  the same account in the last 90 days (`DISTINCT_DAYS`), from the posted
  package's own EDL version and words.
- **The weekly digest** (item 9) reads rows by `lane`, `platform` and
  `posted_at`, and the `url` for each platform's numbers. Indexes:
  `(lane, account, posted_at)`, `piece_id`, `posted_at`.

- **The weekly numbers digest** (item 9, `stations/08-analytics/`) reads
  the YouTube video id from `url` (`/shorts/`, `/watch?v=`, `/live/`,
  `youtu.be/`; `stations/08-analytics/video-id.ts`).

# Table: post_metrics (the numbers, upgrades v2 item 9)

One row per post and day its numbers were read, written and read only
through `shared/post-metrics.ts`, by the weekly numbers digest
(`stations/08-analytics/station.ts`, Sundays 9:00 in `POST_TODAY_TZ`, and
`/numbers`). Each run reads posts up to 35 days old that have a link.

| column | type | meaning |
|---|---|---|
| `id` | int, auto | row id |
| `post_id` | int | the post (`posts.id`) |
| `lane`, `platform` | varchar(32) | copied from the post |
| `as_of` | varchar(10) | the day read, in Rye's day (`POST_TODAY_TZ`): `2026-11-22`. Unique with `post_id`: a second read that day replaces the row |
| `age_days` | int | whole days from `posted_at` to the read |
| `metrics` | json | `PostMetrics` (zod in `shared/post-metrics.ts`): `views`, `views_7d`, `avg_view_sec`, `avg_view_pct`, `likes`, `comments`, `shares`, `subscribers_gained`, `impressions`, `ctr_pct`. **A missing key is unknown, never zero** |
| `source` | varchar(32) | `youtube_analytics` (the Analytics API, topped up by the Data API) or `youtube_data` (the Data API's counts only) |
| `created_at`, `updated_at` | datetime(3) | row times |

The digest also writes `feedback_events` rows (kind `taste`, `via` and `by`
`metrics`, target `post:<id>`, the platform): one per post at most, once
the post is 10 days old and one of its headline numbers is at least 1.5
times (or at most two thirds of) the median of the lane's other posts of
the same format past their first week, with at least 4 of them having the
number. The lessons run reads these as numbers, never as Rye's words, so
they can't become one of his rules. Nothing writes lessons directly.

The per-lane posting switch (`/posting du on|off`, default Regen Civics on,
Divine Union and Rye off) and the last passing `/bio` per Divine Union
account live in `app_state` (`shared/posting.ts`), not here.
