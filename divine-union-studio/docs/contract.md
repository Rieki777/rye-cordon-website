# Contract: brief.json

One brief per upload (`source_id`). Stored at `briefs/{source_id}.json` in
R2 and mirrored in the `briefs` table. Every station validates on read and
write using `shared/contract.ts` (zod). Changes to this file require a
schema version bump and a migration note, once v1 ships. The pre-v1 edits
of 2026-09-25 (B1, B23, B40 in `docs/plans/2026-09-25-v1-decisions.md`)
keep version 1.

```jsonc
{
  "schema_version": 1,
  "source_id": "01J8X...",             // ulid, matches uploads.source_id
  "origin": "telegram" | "drive",
  "transcript_path": "transcripts/01J8X....json",
  "duration_sec": 742,
  "rye_note": "this is the aura tax bit, cut it hard" | null,

  "arcs_touched": ["aura-tax", "past-life-amnesia"],   // slugs from canon.md

  "gold": [
    {
      "start": 12.4,                    // seconds, from transcript
      "end": 31.9,
      "why": "Divine Father names a price with total calm",
      "laugh_type": "deadpan" | "escalation" | "callback" | "corpse" |
                    "audience_reaction" | "visual" | "silence",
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
      "ext": {}                          // per-station keys, e.g. ext.review
    }
  ],

  "longform": {
    "worth_it": true,                    // false => no long-form from this
    "target_length_sec": 480,
    "title_options": ["...", "...", "..."],
    "description": "...",                // YouTube description, ends with the bio tell
    "thumbnail_concepts": ["...", "...", "..."],
    "edit_notes": "Open on the price. Cut the setup at 0:00-0:40. ...",
    "risk_flags": [],
    "flag_notes": []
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
- `risk_flags` values are the enum in `docs/kayfabe.md`. Unknown values fail
  validation.
- Every flag in `risk_flags` has a note in `flag_notes` that starts with
  the flag name. Flags never block anything (see `docs/kayfabe.md`).
- `cta: real_offer` is valid only when `docs/real-offers.md` has a real
  row.
- A text-only upload has `duration_sec: 0`, `gold: []`, `clips: []`, and
  usually non-empty `shoot_gaps`.
- `clips[].platforms` may only contain platforms enabled in config.
- Stations may add keys under `ext.{station}` (top level or per clip) for
  their own use. Nothing outside `ext` is written by any station except
  the story brain, which creates the brief and, on Redo, replaces one
  clip. Pipeline and clip state live in the database, not in the brief.
