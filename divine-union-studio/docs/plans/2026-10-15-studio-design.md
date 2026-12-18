# Studio: the clip system, rebuilt for quality

*Design, 2026-10-15. Research behind it: `docs/research/2026-10-15/`
(HyperFrames and Remotion benchmarked hands-on, the motion-design skill
repos, best-in-class short-form editing) and `docs/research/2026-09-28/`
(clip mining, studio audio and reframing, posting, comments, learning,
cost).*

## The goal

Rye sends one raw video, from a phone or a Riverside export. The system
returns many finished clips for TikTok, Reels and Shorts, plus a YouTube
cut, that look and sound like a serene, expensive guru brand made them. It
learns from every review, and later it posts and answers comments on its
own.

## What we learned

- **The first real video failed, and the failure was ours.** Rye's
  7-minute iPhone video (upload #1, 2026-10-03) was transcribed and briefed,
  then the cut failed on Railway's ffmpeg 5.1 in the loudness pass. Every
  source with sound would have failed there; the tests ran only on ffmpeg
  8.1. Fixed on 2026-10-15: the image moved to Debian trixie (ffmpeg 7.1),
  every source is mapped to stereo by channel index, and every Railway build
  now renders the integration tests on the server's own ffmpeg before it can
  deploy. `/retry 1` cuts that video.
- **Calm beats busy, for this show.** The evidence from 2024 to 2026 argues
  against the fast, decorated editing most tools default to: high cut rates
  shorten watch time, trending sounds go with fewer likes and saves, and
  nothing rigorous shows animated captions beating static ones. What works
  for deadpan: clips that keep each joke whole (setup, line, reaction hold,
  button), a calm hook in the first two seconds, restrained captions that
  never show a punchline before it is spoken, at most one cut every three
  seconds, and a finish that looks exactly like the real guru brands it
  imitates. Our current yellow karaoke captions are the style to drop.
- **Browser-rendered graphics are the right tool for the look, not for the
  footage.** HyperFrames (HeyGen, Apache-2.0) and Remotion both render
  frame-exact, in-sync, deterministic video. Both are 5 to 10 times slower
  than ffmpeg when they carry the footage, and both have trouble with iPhone
  HEVC and HDR. Rendering only the graphics, as a transparent layer that
  ffmpeg lays over the cut, avoids both problems and is the cheapest path
  measured.
- **The craft can be written down.** The best motion-design skill repos
  agree on rules: one soft ease-out, three durations, small moves, stillness
  as the straight face, reading-time formulas, safe zones, and checking
  rendered stills before the full render. We encode those rules in our own
  templates and validators instead of installing any of the skills.
- **Dozens of clips need a different story brain.** One pass over a long
  recording misses the middle and judges its own picks. Mining in chunks,
  then judging candidates blind on a deadpan rubric, is the pattern
  (`docs/research/2026-09-28-social-pipeline.md`, section 1).

## The pipeline

```
Telegram -> 1 Ingest -> 2 Normalize -> 3 Understand -> 4 Mine -> 5 Direct
         -> 6 Check -> 7 Preview -> 8 Critique -> 9 Render -> 10 QC
         -> 11 Review in Telegram -> 12 Learn
         (later: 13 Publish, 14 Engage, 15 Measure)
```

1. **Ingest.** Unchanged: the bot takes video up to 2 GB.
2. **Normalize (new).** ffmpeg makes one clean working copy of every video
   upload: H.264, SDR (HDR tone-mapped once, here), constant 30 fps, a
   keyframe every second, stereo 48 kHz with the voice denoised
   (DeepFilterNet) and its loudness measured. Every later stage reads this
   copy, so no stage meets HEVC, HDR, odd audio layouts or variable frame
   rates again.
3. **Understand.** Deepgram with filler words kept and current diarization.
   The transcript becomes sentence lines with inline pause markers, so long
   recordings keep their timing. Cheap ffmpeg signals (loudness every 100
   ms, silences, scene changes) and, from S3, face positions for framing.
4. **Mine.** Multi-pass: overlapping 8 to 10 minute chunks return
   candidates; code merges and dedupes them; a judge scores them blind in
   shuffled batches on a deadpan rubric (stranger clarity, hook, payoff,
   deadpan integrity, escalation, quotability); selection spreads the picks
   across premises; a stranger test checks each stands alone. Code ends each
   clip at the punchline plus its reaction hold.
5. **Direct (new).** For each chosen clip, a Director run writes the edit
   decision list (EDL, below): the cuts, the framing, the captions and their
   emphasis, the brand beats (hook card, lower third, chapter card, the
   signature move, end card), the sound, and two or three hook variants.
   Every beat is tied to a spoken word, so it lands on the line, never on a
   guess.
6. **Check (new).** Code validates the EDL against the craft rules before
   anything renders: cuts on word or silence boundaries, at most one cut per
   three seconds, reaction holds kept, caption reading speed, no punchline
   caption before its word, everything inside the safe box, one moving thing
   at a time, licensed assets only. Failures go back to the Director once.
7. **Preview (new).** HyperFrames renders stills of every beat (cheap, about
   a second each) into a contact sheet.
8. **Critique (new).** A vision critic in a fresh context, briefed with the
   brand rubric and Rye's lessons, looks at the contact sheet and rejects by
   default: illegible text, text over a mouth, off-brand motion or color,
   anything outside the safe box. At most two fix rounds; then it goes to Rye
   with a note.
9. **Render.** Two layers. ffmpeg renders the base: the cuts with 12 ms
   fades, the framing, a warm low-contrast grade with light grain, and the
   audio (denoised voice, gentle compression and de-essing, the music bed 11
   to 14 dB under the voice, two-pass loudness to -14 LUFS). HyperFrames
   renders the brand graphics as a transparent PNG sequence. ffmpeg lays the
   graphics over the base in the same encode. If the graphics layer fails,
   the clip ships with the current libass captions instead, so a card always
   arrives.
10. **QC (new).** ffmpeg filters on the final file: loudness, black or frozen
    frames, dead air, cut rate.
11. **Review.** Unchanged in shape: one video card per clip, Approve, Redo,
    Kill. New: a card can carry its hook variants, and Approve can pick one.
12. **Learn.** Unchanged: reviews become lessons, and the hidden
    `approve_odds` measures how well the system knows Rye's taste. New: the
    critic gets Rye's reasons as examples too.

## The brand kit

The look is code, not taste per clip: tokens and templates the Director
fills with words.

- **Type:** an editorial serif for display and a quiet sans for small text,
  OFL, shipped in the image. Not Inter, Cinzel, Cormorant or Playfair, which
  read as AI defaults. Scale 35, 56, 90 and 146 px.
- **Color:** warm ivory, near-black ink, one muted accent. No glows.
- **Motion:** one soft ease-out; durations 0.35, 0.7 and 1.4 s; exits about
  60% of the entrance; moves under 24 px; scale only 0.98 to 1.0; one thing
  moves at a time; 40 to 60% of frames held still. No zooms on text, bounces,
  shakes, flashes, emoji or meme sounds.
- **Captions:** calm phrases of 4 to 6 words in sentence case, one at a time
  in a fixed place, fading in at most 2 frames before the first word;
  emphasis is an italic word, not a color; reading time at least the larger
  of 0.7 s and 0.25 s plus one second per 17 characters.
- **Safe box (1080x1920):** text stays inside x 120 to 888, y 288 to 1248.
- **Beats:** a hook card, a small-caps lower third ("Divine Father, 11,111
  lifetimes together"), a chapter card, one signature move used two or three
  times (a halo drawn slowly, or a counter settling on 11,111), and an end
  card with an earnest call to action and "a comedy ministry".
- **Sound:** room tone and soft recorded hits; piano, ambient pad or
  singing-bowl beds; never trending sounds.
- **Footage:** locked-off, symmetrical, slow push-ins; dissolves through
  cream; slow-motion "ritual" B-roll (smoke, water, linen, hands) later.

Two directions, "The Ministry" and "The Retreat", are rendered as style
frames for Rye to choose (decision 1).

## The edit decision list (contract v3)

The Director's output, one per clip, validated by zod and by the Check stage
(sketch; the plan fixes the details):

```jsonc
"plan": {
  "segments": [{ "start": 12.4, "end": 19.8 }],        // source time, on word or silence boundaries
  "framing": { "mode": "auto" | "speaker" | "two_shot" | "fit" | "center" },
  "captions": { "mode": "calm" | "none", "emphasis": [ /* word ids */ ] },
  "beats": [
    { "kind": "hook_card", "text": "There is a tax on your aura.", "at": "w118" },
    { "kind": "lower_third", "who": "father", "at": "w121" },
    { "kind": "signature", "at": "w140" },
    { "kind": "end_card", "cta": "Book a Field Adjacency Session" }
  ],
  "sound": { "bed": "bowl_slow_01", "bed_db": -13, "hits": [{ "id": "bell_soft", "at": "w140" }] },
  "grade": "warm_low_contrast",
  "variants": [{ "hook_card": "Your aura is overdue." }, { "hook_card": "Per aura." }]
}
```

The renderer turns word ids into output times after the cuts, so a Redo that
moves a cut never strands a beat. `edit` from contract v2 becomes the
defaults the Director starts from.

## Variants

One EDL, many renders, all as data: two or three hook variants per clip;
lengths of 15 to 25, 30 to 45 and 60 to 90 seconds; 9:16 first, then 4:5 and
16:9 shorts; translated captions later. Variants are offered on the card and
tested where the platforms allow it (Instagram Trial Reels). No near-
duplicates go to the same account.

## Assets and licenses

- Music and sounds baked into a master must be ours, public domain, CC0, or
  generated with commercial rights. Start with a small curated CC0 kit
  (Freesound, chosen by hand) and owned recordings; optional ElevenLabs
  Starter ($6 a month) for custom beds and hits.
- Stock B-roll (Pexels, Pixabay, Coverr) only without identifiable people;
  their licenses forbid implying endorsement or showing people in a
  misleading way.
- GSAP (inside HyperFrames) is free under Webflow's no-charge license for
  this use. HyperFrames itself is Apache-2.0. Fonts are OFL.

## Engine choice

**HyperFrames, pinned, for the graphics layer only.** Apache-2.0 with no
headcount limit, HTML and GSAP that Claude writes well, frame-exact and
deterministic in the benchmark. Its known bugs are in its video and HDR
paths, which this design never uses. It runs with telemetry, self-update and
remote fetches off, fonts and GSAP vendored, one render at a time.
Remotion is the measured backup: faster with concurrency and more mature,
but free only up to three people (contractors count), then at least $100 a
month.

## Time and cost

- **Render time** for a 30-second clip on the Railway service: about 15 to
  25 s for the ffmpeg base, 1 to 2 minutes for the graphics layer (one
  worker within 3 GB; raising the cap to 6 GB allows two), seconds for
  stills and QC. Cards arrive progressively: the best 6 to 8 clips first,
  the rest on "More clips".
- **Monthly bill** at about 4 raw videos a week: roughly $20 to $30, up from
  about $16. Claude grows most (mining, a Director run and a vision critique
  per clip, about $0.08 to $0.10 per finished clip); Railway CPU grows a few
  dollars. The levers: how many clips get directed and rendered by default,
  Haiku for the critic, and batch pricing for runs that aren't rushed.

## Phases

| Phase | What ships | Rye sees |
|---|---|---|
| **S1: The look** | Normalize; the brand kit (tokens and templates for calm captions, hook card, lower third, end card); the HyperFrames graphics layer composited by ffmpeg; the studio audio chain; the grade and grain; QC; the libass fallback | Clips in the chosen look, with studio sound |
| **S2: Direction** | The Director and its EDL; the Check validator; preview stills and the vision critic; hook variants; chapter cards and the signature move; the curated sound kit | Edits that protect every joke, with variants to choose from |
| **S3: Scale** | Multi-pass mining; pause-marked transcripts; filler words; face-tracked framing (speaker follow, two-shot); progressive delivery | Dozens of clips from one recording |
| **S4: Out** | Posting (the research doc's decisions), more formats, caption translations, analytics | Clips posted for you |

Each phase: TDD, every integration test rendering on the image's own ffmpeg
and HyperFrames in the Railway build, then a live test with Rye's footage.

## Decisions for Rye

1. **The look:** Direction A ("The Ministry") or B ("The Retreat"), from the
   style frames.
2. **The engine:** HyperFrames for the graphics layer (recommended), with
   Remotion as the backup.
3. **Memory:** raise the service's cap from 3 GB to 6 GB, so graphics
   render with two workers. Billing is by actual use, so it costs cents.
4. **Sound:** a free curated kit now; ElevenLabs Starter ($6 a month) later
   if the free kit isn't enough.
5. **Budget:** about $20 to $30 a month at 4 videos a week, with the levers
   above.
6. **The characters:** their on-camera titles (Divine Father and Divine
   Mother?) and the canon and voice docs, which the Director writes from.

## Risks

- **HyperFrames is pre-1.0** and ships daily. Mitigations: pin the version,
  use only the graphics path, run the integration renders in every build,
  keep the libass fallback, and keep Remotion as the measured backup.
- **Render time grows with clip count.** Mitigations: progressive delivery,
  one render at a time, the memory raise.
- **The critic can be wrong.** Code checks run first; the critic gets two
  rounds at most; Rye's review is final and teaches it.
- **LLMs judge humor weakly** (51% at picking punchlines in the best study).
  The system generates more candidates than it shows, and Rye's verdicts
  train the ranking.
