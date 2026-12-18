# The social pipeline: what to build next, and with what

*Research, 2026-09-28. Six parallel tracks: finding the best bits, editing
and studio quality, posting, comments, the learning loop, and compute and
cost. Full notes with every source are in `docs/research/2026-09-28/`.
Prices and API rules change often; each note says when it was read.*

## The short version

- **Budget.** Today's stack plus our own ffmpeg cuts costs about $16 to $17 a
  month all in (Railway, R2, Claude). Everything recommended below keeps it
  under about $20: smart reframing and voice cleanup run on our CPU with
  small open models, any heavier model fits in Modal's free $30 monthly
  credit, and TikTok posting fits in Zernio's free tier (first 2 accounts
  free).
- **Studio quality** is mostly free ffmpeg work done right: denoise the voice
  with DeepFilterNet, a proper mastering chain, face-tracked vertical
  framing that follows whoever is talking, color set once per clip, and
  click-free jump cuts.
- **Dozens of clips from one recording** needs a multi-pass story brain,
  not a bigger prompt. No open-source clipper understands deadpan; every one
  of them scores energy and audience laughter, and one multiplies a clip's
  score by 0.55 when nobody laughs. We rank our own clips, and silence counts
  in a clip's favor.
- **Posting** can be automated for free on Instagram and YouTube with our own
  apps (YouTube needs a compliance audit first, or every upload stays
  private). TikTok won't let an app we build post publicly, so TikTok goes
  through Zernio, whose TikTok app is already approved.
- **Comments:** YouTube and Instagram are free through their own APIs.
  TikTok comments need TikTok's Business API (company-only) or a vendor;
  Zernio covers it on the same free tier.
- **Learning:** the system learns from Rye's reviews first, then from
  audience numbers. Full automation is earned through measured gates, not
  switched on by date.
- **What Rye needs to do** is short: a Creator account on Instagram, a
  Google Cloud project with the YouTube audit form filed early, a Zernio
  account for TikTok, and a disclosure line in each bio once replies are
  automated.

## 1. Finding the best bits

**What the research found**

- Open-source "OpusClip-style" tools (AutoClip, FunClip, ClipsAI, ShortGPT,
  SupoClip, ViralCutter and others) find topic segments or energy peaks.
  None handles deadpan, several are abandoned, and the AGPL/GPL ones can't be
  dependencies. We borrow patterns, not code. The best patterns come from
  cutawan (MIT, TypeScript): snap to sentence boundaries, refine a clip's
  opening and ending in separate passes, and check duplicates against the
  footage actually kept.
- Context size isn't the problem: an hour is 15,000 to 25,000 tokens as
  sentence lines. The problems are that one pass asked for "every funny
  moment" misses bits in the middle, the output gets long, and the same pass
  both finds and judges.
- LLMs are weak humor judges: the best models picked stand-up punchlines 51%
  of the time, against 41% for people. So generate many candidates and let
  Rye's verdicts train the ranking.
- A bug in today's prompt: past 30 minutes it drops word timings, so long
  Riverside recordings lose the pauses deadpan depends on.

**What to build (v2.1)**

1. **Multi-pass mining.** Each pass is one capped `runAgent` call.
   1. The transcript becomes sentence lines with ids and inline pause
      markers (about a third of today's tokens, and pauses survive any
      length).
   2. Mine 8 to 10 minute chunks with 90 to 120 seconds of overlap; each
      chunk returns 8 to 15 candidates (sentence ids, a premise slug, laugh
      type, whether it stands alone).
   3. Code merges the chunks and removes duplicates.
   4. A judge scores candidates in shuffled batches of 6 to 8 on a 0 to 4
      deadpan rubric: stranger clarity, hook, payoff, deadpan integrity,
      escalation, quotability. It never sees titles or earlier scores.
   5. Selection spreads the picks out, at most 2 clips per premise.
   6. A blind "stranger test" checks each clip makes sense alone.
   7. Code ends each clip at the punchline plus the silence after it (up to
      1.5 seconds) and writes that span into `keep_pauses`.
   About $0.65 per hour of footage on Sonnet.
2. **Timing features from Deepgram's words:** the gap after each line, the
   partner's response delay, overlaps, speech rate. Turn on
   `filler_words=true`: Nova-3 strips "uh" and "um" by default, which hides
   both filler to cut and hesitations that are part of the joke.
3. **Free ffmpeg signals** as tie-breakers: `ebur128` loudness every 100 ms,
   `silencedetect`, `scdet` scene changes.

**Later, measured first:** laughter and reaction tagging with sherpa-onnx
(Apache-2.0, 30x real time on CPU), a Gemini Flash-Lite "delivery judge"
that can hear timing (about $0.04 per recording), Claude looking at four
frames of each finalist (about $0.04 per recording), Riverside multitrack
exports for exact speakers, and a learned re-ranker once there are 150 to
200 verdicts. Keep Deepgram: $0.26 per hour with diarization, and the $200
credit covers about 775 hours.

## 2. Editing and studio quality

Measured on Rye's laptop (8 threads, ffmpeg 8.1, 60 s 1080p sources), with
every filter checked against ffmpeg 5.1, the version in our image. "s/min"
is seconds of work per minute of footage.

**Transcript settings.** Turn on Deepgram's `filler_words=true` (otherwise
"uh" and "um" vanish from the transcript but stay in the audio) and move to
its current diarization model.

**Smart reframing, on CPU (no GPU needed)**

- Find faces with OpenCV's YuNet (MIT, under a millisecond per small frame)
  at 5 frames a second through onnxruntime-node, about 8 to 10 s/min in all.
- Work out who is speaking by matching mouth motion on each face to each
  Deepgram speaker's word timings (ClipsAI's idea, without its abandoned
  dependencies).
- Camera behavior: hold still inside a dead zone, ease the moves, hard-cut
  on a speaker change with a minimum shot of about 1.5 s, and let the audio
  lead the picture by 2 to 4 frames.
- Two people: cut between them when turns last more than about 2 seconds;
  stack both (two 1080x960 crops) for fast banter or a setup and a deadpan
  reaction. It costs the same as one crop.
- Drive ffmpeg with `sendcmd` crop commands: a new position every frame
  costs nothing measurable, and punch-in zooms are the same commands.
- Skip AutoFlip (support ended 2023), ClipsAI's resizer (unmaintained),
  YOLO face models (GPL/AGPL), and TalkNet as shipped (too slow).

**Studio audio**

- Denoise once per source with DeepFilterNet3's `deep-filter` binary (MIT or
  Apache-2.0, 36 MB, about 0.19x real time on one core). RNNoise through
  ffmpeg's `arnndn` is the fallback; its "lq" model keeps laughter.
- Then, in every render: `highpass=f=80`, `deesser=i=0.4`,
  `acompressor=threshold=-21dB:ratio=3:attack=10:release=150:knee=4:makeup=1.5`,
  `alimiter=limit=-2dB:level=false`, and the two-pass `loudnorm` we already
  run. Three ffmpeg 5.1 defaults bite: `deesser` defaults to doing nothing,
  `makeup` is a factor, not dB, and `alimiter` pushes the level back up to 0
  dBFS unless `level=false`.
- `afftdn` with default settings barely helps, and one-pass loudnorm flattens
  the speech-to-pause contrast that deadpan needs (15.2 dB down to 11.3).
  Denoise first; keep loudnorm two-pass.
- A 10 to 20 ms fade at every jump cut stops clicks.

**Video polish** (do the pixel work on the crop, then one sharp upscale)

- Color: analyze one frame per second per clip, then apply fixed `eq` and
  `lutyuv` values (about the cost of decoding). Per-frame "auto" filters are
  slow or flicker (`grayworld` 246 s/min).
- Denoise dark clips only (`hqdn3d` on the crop is nearly free); `nlmeans`
  is unusable. Sharpen with `unsharp`. Stabilize (vid.stab) only shaky clips.
- The blurred background for landscape "fit" framing must be blurred small,
  then scaled up: 12 to 13 s/min, against 42 to 92 at full size.
- iPhone HDR video costs about 65 s/min to tone-map to normal color. The
  renderer handles it, but turning off HDR Video on the phone (Settings,
  Camera, Record Video) makes renders faster and colors more predictable.

**Captions.** Stay on libass. The popular "TikTok style" (1 to 3 words on
screen, one emphasis word that pops) works as one event per word placed from
real font metrics: 336 animated events a minute rendered at 8.9 s/min, next
to 7.3 for decoding alone. libass can't draw color emoji or use variable
fonts, so ship static OFL fonts and overlay emoji as images. For a serene,
deadpan show the calm karaoke style may suit better; it is an `edit` option,
so Rye's reviews decide.

**Cuts.** Drop fillers and restarts (a repeated 1 to 4 word phrase within
about 1.5 s), with Claude confirming each, since the repetition may be the
joke. Shorten ordinary pauses to 0.25 to 0.35 s and keep 0.8 to 1.2 s before
punchlines. Cut at the quietest 10 ms of the gap.

**Thumbnails.** Sample frames at 2 per second, score sharpness
(`blurdetect`), faces and open eyes, and compose the text with
@napi-rs/canvas and sharp. Make 3 variants for YouTube's Test and Compare
(long-form only). Optional AI background plates cost almost nothing on
Cloudflare Workers AI (FLUX schnell, 10,000 free units a day).

**Measured cost of a whole 60 s short:** about 100 s of wall time and 485
CPU-seconds at a slower preset than ours; about 1 GB of memory at the peak,
so a 3 GB service can run two at once.

**Skip:** Resemble Enhance (713 MB model, no CPU numbers), VoiceFixer
(re-synthesizes the voice), Demucs (unmaintained, slow), and programmatic
video tools (Revideo, Motion Canvas, Editly, MoviePy); Remotion is free only
for teams of 3 or fewer and slow to render on CPU.

## 3. Posting

**Per platform**

| Platform | Path | Cost | What Rye does | Watch out for |
|---|---|---|---|---|
| Instagram Reels | Our own Meta app, "Instagram API with Instagram Login" | $0 | Switch to a Creator account; accept the tester invite; the app needs a privacy-policy URL and goes Live | 60-day tokens need a refresh job; the video must be at a public URL (an R2 custom domain, not a presigned link that expires); H.264 or HEVC with AAC, `+faststart`, under 300 MB |
| YouTube Shorts and long-form | Our own Google Cloud project | $0 | Create the project, set the OAuth consent screen to "In production", file the API audit form on day one | Until the audit passes (days to months), every API upload is locked private for good, so use Zernio meanwhile. A Short over 3:00, or any frame wider than square, becomes a regular video |
| TikTok | Zernio (formerly Late) | $0 for the first 2 accounts | Create the account and connect TikTok | TikTok's rules reject apps "for private or personal use"; unaudited apps can only post "only me". About 15 posts a day per account, manual posts included. There is no delete API |
| Threads, X | Optional: own app (Threads), pay per post (X) | $0 / about $0.015 a post | | |

- Self-hosted schedulers (Postiz, Mixpost) remove none of the platform
  approvals and Postiz needs about 1.8 GB of RAM on Railway ($28 to $34 a
  month). Skip them.
- No posting service reads account bios, so the bio guard (CLAUDE.md rule 2)
  stays ours: `GET /me?fields=biography` on Instagram, `channels.list` on
  YouTube, and TikTok's `user.info.profile` (to test; if it can't be read,
  TikTok posting waits for Rye's weekly "bio OK" in Telegram).
- Browser-automation uploaders are free but break on cookies, 2FA and
  CAPTCHAs, fail silently, and risk bans. Never.

**Phase 1 (Rye approves each post):** Approve puts the clip into our own
MySQL queue, which schedules it. Keep every schedule in our queue, never in
a vendor's scheduler or YouTube's `publishAt`, so nothing goes live without
the bio check.

**Phase 2 (automatic):** drop per-post approval on Instagram and YouTube;
TikTok keeps a weekly batch approval because its rules require consent per
upload. Ten minutes before each slot: a fresh bio read, a token check, a
HEAD on the file, caption limits and the daily caps. Every job gets an
idempotency key, and missed jobs catch up after a restart. Auto-pause on a
failed bio check, any spam-risk error, a reconnect flag, or two failures in
a row.

**Cadence to start:** TikTok 1 a day, Reels 5 to 7 a week, Shorts 1 a day,
long-form 1 a week; move TikTok and Shorts to 2 a day once there are about
3 weeks of approved clips waiting, at least 4 hours apart. Buffer's data
(11.4M TikToks) shows 6 to 10 posts a week get 29% more views per post than
one a week; the gain comes from more posts breaking out, not the median.
Upload the clean master everywhere, never a download from another platform.
Posting times matter less than the folklore says; after 4 to 6 weeks, use
each account's own numbers.

## 4. Comments

| Platform | Read | Reply | New-comment push | Approvals |
|---|---|---|---|---|
| YouTube | `commentThreads.list` (1 unit per 100) | `comments.insert` (50 units; about 190 a day) | None; poll | None, but the OAuth app must be "In production" (Testing tokens die in 7 days) |
| Instagram | 50 per page, top level only | Top-level comments only, not hidden ones | Needs Advanced Access; poll | None for our own account |
| TikTok | Business API only (company registration, app review, access form since 2026-03-20), or a vendor | Same | Business API has a webhook | Use Zernio (comments on every account, TikTok since 2026-09-10) |

**Phase 1 (Rye approves every reply)**

1. Sweep posts under 72 hours old every 30 to 60 minutes, older ones every
   6 hours.
2. Free tripwires first: keyword lists plus OpenAI's free moderation
   endpoint (self-harm, sexual content with minors). They can only
   escalate, never clear.
3. Claude classifies each comment with the post's caption and thread
   (Haiku through the plain API with a JSON schema, about $3 a month at 100
   comments a day). Protective classes win; low confidence goes to Rye.
4. Drafts only for `play_along` and `question`, in the voice of
   `docs/voice.md` with the last 20 to 30 approved replies as examples.
5. An output guard: no prices, links, @, hashtags, booking or health words,
   and no near-duplicates of recent replies.
6. Telegram: distress pushes at once; drafts come as a digest with Post,
   Edit and Skip.

**Gate to phase 2 (all of them):** at least 4 weeks and 300 labeled
comments, zero misses on the protective classes, 80% of drafts approved
unedited for 2 weeks, and Rye's written consent (YouTube's policy requires
the account owner's express consent to automated comments).

**Phase 2:** only `play_along` and `question` at high confidence, under 48
hours old, top level; at most 10 an hour and 40 a day per platform, 45 to
180 seconds apart, waking hours, one reply per commenter per post per day.
A random 10% daily audit, `/pause`, and auto-pause if a reply gets hidden, a
distress comment appears, or "is this a bot?" comments spike. Leave 20% of
eligible comments unanswered to measure whether replies help at all.

**Guardrails that are law, not taste**

- EU AI Act Article 50, in force since 2026-08-02, names AI bots on social
  media: disclose unless it is obvious, and "obvious" is read narrowly.
  California, Maine and Utah have disclosure rules too. So: a bio line that
  some replies are automated, a plain tag on each automated reply, and the
  bot never denies being automated.
- `docs/voice.md` rule 6 (answer "Is this real?" sideways) and rule 3
  (specific prices) must not apply to automated replies. Those questions go
  to Rye.
- Never take money from a sincere believer; besides kayfabe, New York's
  fortune-telling law only exempts shows "solely for the purpose of
  entertainment".
- Distress: Rye replies out of character with 988, text 741741, and
  findahelpline.com; no jokes on that post for 48 hours.
- Minors: no reply, minimal stored data.

## 5. The learning loop

**Now (Rye's reviews; built in v2)**

- Every Approve, Redo note, Kill reason and card reply is saved with a
  snapshot of the clip.
- Lessons change by small operations (add, edit, confirm, contradict,
  retire) with counts for and against, never by rewriting the whole list.
  Research on agent memory (ACE, arXiv 2510.04618) showed a full rewrite
  shrinking an 18,000-token context to 122 tokens in one step. Rye's own
  rules are kept word for word.
- Every card carries a hidden `approve_odds`, the story brain's guess that
  Rye approves it, so agreement can be measured. `/stats` shows it.

**Next (about 100 verdicts, and posting live)**

- Show the story brain the 3 approved and 3 killed clips most similar to
  the new material, found with embeddings (transformers.js, Apache-2.0, on
  CPU).
- A small reward model: logistic regression in TypeScript on clip features,
  tested on a time split. It re-ranks candidates.
- Thompson sampling on 3 or 4 edit settings (captions, pace, framing, hook
  overlay, length), about 1 clip in 3, with the assignment logged.
- Pull audience numbers at 72 hours, 7 days (the comparison point) and 28
  days. Judge clips against our own baseline, never raw views.

| Platform | Hook | Hold | Also | Lag |
|---|---|---|---|---|
| YouTube Analytics API | `audienceWatchRatio` at 3 s (100-point retention curve) | `averageViewPercentage` | `engagedViews`, shares, subscribers gained, traffic source `SHORTS` | 48 to 72 h |
| Instagram insights | 1 minus `reels_skip_rate` | `ig_reels_avg_watch_time` | views, reach, shares, saves, reposts | up to 48 h |
| TikTok (Business API, or Zernio/Upload-Post analytics) | per-second `video_view_retention` | `average_time_watched`, `full_video_watched_rate` | per-second likes (where the laughs land), new followers | 24 to 48 h |

**Gates to full automation** (start in shadow mode: the system decides, Rye
still reviews)

1. 200 or more logged cards over 6 or more weeks, with agreement (kappa) of
   0.70 or better.
2. In shadow mode, 150 or more clips above the approval threshold, of which
   Rye approves 95% or more.
3. Kayfabe or health flags, sincere believers, money intent, new canon and
   every long-form always go to Rye.
4. After 30 or more automatic posts per platform, hook and hold no worse
   than on Rye-approved clips.

Roll out Instagram Trial Reels first (they show to non-followers first),
then YouTube Shorts, then TikTok. Rye audits a random 10 to 20%. One command
switches it off, and it reverts on its own if audit agreement drops below
80%.

**Tools:** keep MySQL as the store. Promptfoo (MIT) for comparing prompts is
optional. Skip Langfuse and Opik self-hosted (they need ClickHouse, too much
RAM on Railway) and Helicone (maintenance mode). Automatic prompt tuning
(GEPA, Ax) only later, offline, under a hard cap.

## 6. Compute and cost

**Prices read 2026-09-28**

| Item | Price |
|---|---|
| Railway Hobby | $5 a month including $5 of usage; $20 per vCPU-month, $10 per GB of RAM a month, egress $0.05/GB, no GPUs |
| Cloudflare R2 | 10 GB free, then $0.015/GB-month; egress free |
| Deepgram nova-3 | $0.0043 a minute with diarization; $200 signup credit |
| Claude (per million tokens, in/out) | Sonnet-class $2/$10, Opus-class $4/$20, Haiku $1/$5; cached reads and the Batch API are much cheaper |
| Modal | $30 of free credit a month; an L4 GPU is about $0.80 an hour |
| Zernio | first 2 accounts free, then $6 per account a month |

**Monthly bill at about 4 raw videos a week (3 hours of footage, 150
shorts, 4 long-forms)**

| Setup | Monthly |
|---|---|
| Today's stack plus our ffmpeg cuts | about $16 to $17 (Railway about $8.80, Claude about $7.25, R2 about $0.80, Deepgram from the credit) |
| Plus GPU bursts on Modal (reframing, voice cleanup, better transcripts) | about $16.50 to $17.50 (inside Modal's credit) |
| Plus Zernio for TikTok and YouTube | same (2 accounts free); $6 more if a third account goes through it |
| Plus self-hosted Postiz | about $45 to $52. Skip |

**Where each stage runs:** capture, transcription calls, the story brain,
ffmpeg renders, face-tracked reframing (YuNet on CPU) and DeepFilterNet all
stay in the one Railway service (renders cost about $0.40 a month; one job at
a time). Modal is only for optional heavier models later (WhisperX, a
stronger speech enhancer to A/B), handed presigned R2 links in and out, with
Modal's spend limit set so it never bills past the free credit.

**Two risks to fix soon**

- **Railway's build limit.** The Telegram server compile takes 25 to 50
  minutes, and Railway staff have said Hobby builds stop at 20. It worked
  because the layer was cached; a cache miss could break a deploy. Fix:
  build that stage once in GitHub Actions as a public image and copy the
  binary in.
- **R2 growth.** Raw uploads pile up at 2 GB each. Add lifecycle rules:
  delete `inbox/` after 60 days, old renders after 90, and abort incomplete
  uploads after 7.

## 7. Roadmap

| When | What | Rye's part |
|---|---|---|
| **v2 (in progress)** | Cuts rendered in-house, video review cards, long-form rough cut, feedback and lessons, `/stats` | Send test videos; review |
| **v2.1** | Multi-pass mining (dozens of clips per recording), sentence-and-pause transcripts, filler words on, ffmpeg signals, the studio audio chain (DeepFilterNet plus the mastering chain), color and denoise polish, R2 lifecycle rules, prebuilt Telegram server image | Turn off HDR Video on the phone (optional) |
| **v2.1b** | Face-tracked reframing with speaker switching and split-screen, filler and restart removal, thumbnails, a "pop" caption style as an `edit` option | None |
| **v2.2: posting, phase 1** | Our MySQL queue and slots, Instagram and YouTube apps, Zernio for TikTok, the bio guard on all three, pre-flight checks | Creator account; Google Cloud project and audit form; Zernio account; "a comedy ministry" in every bio |
| **v3: comments, phase 1** | Sweeps, tripwires, Claude classification, drafts in voice, Telegram digest | Disclosure wording; helpline list |
| **v3.1: analytics** | Metrics at 72 h, 7 and 28 days; retention mapped to words; audience lessons kept apart from taste lessons | None |
| **v4: automation** | Reward model, bandits, shadow mode, the gates above, then automatic posting and replies for the safe classes | Written consent for automated replies; periodic audits |

## Decisions for Rye

1. **Instagram:** OK to switch the show's account to Creator? (Business
   accounts lose most Reels music.)
2. **YouTube:** OK to create a Google Cloud project for the channel and
   file the API audit form now, since it can take weeks?
3. **TikTok:** Zernio (free for 2 accounts), or pay Upload-Post ($16 a
   month billed yearly)? Zernio is the recommendation.
4. **Disclosure line** for bios once replies are automated, for example
   "Some replies are automated. The ministry is always listening."
5. **GPU:** not needed for the plan above (reframing and voice cleanup run on
   CPU). A Modal account with a spend limit at its free credit only if an
   A/B test shows a heavier model is worth it.
6. **Phone setting:** turn off HDR Video on the phone that records the show?
   It saves about a minute of render time per minute of footage.
