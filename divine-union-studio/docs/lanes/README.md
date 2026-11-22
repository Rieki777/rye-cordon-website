# Lanes

A lane is one engagement with its own audience: Divine Union and Regen
Civics. Lanes share the engine and nothing the audience sees. SEEDS merged
into Regen Civics on 2026-11-17 ("ReGen Civics is my evolution of SEEDS,"
Rye), and the Rye lane folded in on 2026-11-22 (Regen Civics covers "all
things regeneration including the regen ship, my site, and more"); `seeds/`
and `rye/` hold only a note saying so. The list
of lanes, their tone and their switches (kayfabe, satire) live in
`shared/lanes.ts`. Each lane's bible lives in its own folder here.

**The wall:** every agent run reads exactly one lane's folder, plus only
that lane's lessons, reviews, canon inbox and earlier briefs. A Regen
Civics run never sees Divine Union canon, and the reverse.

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
`#du`, `#civics` or `#regen`, or a lane's full id (`#divine-union`,
`#regen-civics`). `#ship` is Regen Civics, series ReGen Ship; `#priestess` is
Regen Civics, series Priestess (a working name). `#seeds` and `#rye` still
work and mean Regen Civics, as do `seeds` and `rye` in any command
(`/lessons rye` says so). A tag after a slash is part of a link (`site.com/#civics`) and is not a
lane tag. When tags
pick different lanes, the first one wins and the ack says which was ignored.
Without one, the upload goes to `DEFAULT_LANE` (Divine Union unless Rye sets
it). Amora is on hold; Amora material goes through `#civics` for now.
