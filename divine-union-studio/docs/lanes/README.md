# Lanes

A lane is one engagement with its own audience: Divine Union, SEEDS, Regen
Civics, Rye. Lanes share the engine and nothing the audience sees. The list
of lanes, their tone and their switches (kayfabe, satire) live in
`shared/lanes.ts`. Each lane's bible lives in its own folder here.

**The wall:** every agent run reads exactly one lane's folder, plus only
that lane's lessons, reviews, canon inbox and earlier briefs. A SEEDS run
never sees Divine Union canon, and the reverse.

## What a lane folder holds

The story brain reads these at run time, in this order, when they exist.
Never inline their contents in code or prompts.

| File | What it is |
|---|---|
| `bible.md` | Audience, promise, tone, banned moves, voice notes. Its `Flag triggers:` line opts a sincere lane into flag checks. |
| `canon.md` | Lore, arcs, characters, running bits. Approved `/canon` items are added at read time until `pnpm canon:merge`. |
| `voice.md` | How the lane writes captions, titles and hooks, per platform. |
| `what-works.md` | Patterns from the numbers. |
| `kayfabe.md` | Only read in a lane with kayfabe on (Divine Union). |
| `real-offers.md` | The only things the lane actually sells. No file, or no real row, means `cta: real_offer` is never used. |
| `story-brain.md` | Lane rules added to the story brain's own instructions (`prompts/story-brain.md`, `{{lane_rules}}`). |

## Flag triggers

Divine Union runs every kayfabe flag trigger. A sincere lane runs none,
so words like "energy" or "field" in sincere narration never raise a
`pseudo_medical` flag. To opt in, put one line in the lane's `bible.md`:

```
Flag triggers: health_claim, financial_instruction
```

`none` means no triggers. The names come from `shared/flags.ts`; only
`health_claim`, `financial_instruction`, `emergency`, `money_mention` and
`pseudo_medical` have word triggers. The emergency check right after
transcription runs in every lane anyway: a distressed person always goes
to Rye.

## Picking a lane

A hashtag in the Telegram caption, a note, or an idea picks the lane:
`#du`, `#seeds`, `#ship` (SEEDS, series ReGen Ship), `#civics` or `#regen`,
`#rye`, or a lane's full id (`#divine-union`, `#regen-civics`). A tag after a
slash is part of a link (`site.com/#seeds`) and is not a lane tag. When tags
pick different lanes, the first one wins and the ack says which was ignored.
Without one, the upload goes to `DEFAULT_LANE` (Divine Union unless Rye sets
it). Amora is on hold; Amora material goes through `#civics` for now.
