# Contract: brief.json

One brief per upload (`source_id`). Stored at `briefs/{source_id}.json` in
R2 and mirrored in the `briefs` table. Every station validates on read and
write using `shared/contract.ts` (zod). Changes to this file require a
schema version bump and a migration note.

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
      "title_options": ["...", "...", "..."],           // exactly 3
      "caption_by_platform": {
        "tiktok": "...",
        "instagram": "...",
        "youtube_shorts": "..."
      },
      "thumbnail_prompt": "...",         // for Nano Banana Pro / OpusClip
      "cta": "none" | "follow" | "longform" | "real_offer",
      "risk_flags": ["money_mention"],   // see kayfabe.md for the enum
      "hard_block": false,               // true => no Approve button
      "block_reason": null | "health_claim: 'cure' at 18.2s"
    }
  ],

  "longform": {
    "worth_it": true,                    // false => no long-form from this
    "target_length_sec": 480,
    "title_options": ["...", "...", "..."],
    "thumbnail_concepts": ["...", "...", "..."],
    "edit_notes": "Open on the price. Cut the setup at 0:00-0:40. ...",
    "risk_flags": [],
    "hard_block": false,
    "block_reason": null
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

  "status": "drafted" | "cut" | "reviewed" | "scheduled" | "live" | "killed",

  "run": {
    "model": "...",                     // resolved STORY_BRAIN_MODEL(_LONG)
    "turns": 7,
    "cost_usd": 0.41,
    "engine_transcribe": "deepgram" | "whisper",
    "validated_at": "2026-09-27T16:04:11Z",
    "retries": 0
  }
}
```

## Rules

- `title_options` is always exactly 3. Packaging is decided here, before
  any cut exists.
- `hook_line` must be sayable in under 3 seconds and must appear in the
  clip's first utterance or be a caption overlay on it.
- `risk_flags` values are the enum in `docs/kayfabe.md`. Unknown values fail
  validation.
- `hard_block: true` requires a non-null `block_reason`.
- A text-only upload has `duration_sec: 0`, `gold: []`, `clips: []`, and
  usually non-empty `shoot_gaps`.
- `clips[].platforms` may only contain platforms enabled in config.
- Stations may add keys under `ext.{station}` for their own use. Nothing
  outside `ext` is written by any station except the story brain (create)
  and review (status, `ext.review`).
