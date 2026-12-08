# Learning loop research: Divine Union Studio

Researched 2026-09-28 against current docs. Track: analytics APIs, learning from Rye's reviews,
experiments, tooling, and evidence on what predicts short-form performance. Read alongside
`docs/plans/2026-09-28-v2-cut-and-learn.md` (feedback + lessons tables, E9/E10) and PLAN.md Station 8.

---

## 0. Bottom line

1. All three platforms now expose a hook number and a hold number for our own posts, for free:
   YouTube (retention curve, 100 points), Instagram (`reels_skip_rate` = skipped in first 3 s,
   `ig_reels_avg_watch_time`), TikTok Business API (`video_view_retention` per second,
   `average_time_watched`, `full_video_watched_rate`). Everything settles within 24 to 72 hours.
   Studio's "viewed vs swiped away" for Shorts is not in the API.
2. The current lessons design (rewrite the whole set of 12 every 5 reviews) is the exact pattern the
   ACE paper shows collapsing. Switch to delta updates with helpful/harmful counters (ACE, ExpeL).
3. Claude's generic sense of "funny" agrees only modestly with people (Cards Against LLMs, 2026).
   The loop must learn Rye's taste from labels and measure agreement, not assume it.
4. Fine-tuning is out (no Claude fine-tuning on Anthropic's API). The affordable "trained model" is a
   small logistic regression on clip features plus embeddings, trained on Rye's verdicts.
5. Tiny samples: the unit is the clip, not the viewer. Detecting a medium effect needs about 60
   clips per arm; a large one about 25. Use Thompson sampling to allocate, shrinkage to report, fixed
   sample sizes to decide, and native within-video tests where they exist (YouTube Test & Compare for
   long-form, Instagram Trial Reels).
6. Tools: keep MySQL as the feedback store. Worth adding: transformers.js (embeddings on CPU),
   optionally promptfoo (MIT, TS) for prompt comparisons, and Grafana OSS or a local Metabase for
   charts. Skip self-hosted Langfuse/Opik (ClickHouse stacks cost more RAM than the budget).
7. Evidence on features is weak outside platform statements: completion/watch time and shares are
   the signals platforms name. Account-level features dominate raw views, so judge clips by rates
   against our own baseline.

---

## 1. What each platform API gives us (verified 2026-09-28)

### 1.1 YouTube Analytics API (targeted queries, `reports.query`, ids=channel==MINE)

Auth: OAuth, scope `yt-analytics.readonly`. For our own channel an unverified app is fine, but a
consent screen left in "Testing" issues refresh tokens that expire in 7 days (Google OAuth docs), so
publish the consent screen to "In production".

Per-video stats (filter `video==ID`): `engagedViews`, `views`, `estimatedMinutesWatched`,
`averageViewDuration`, `averageViewPercentage`, `likes`, `comments`, `shares`, `subscribersGained`,
`subscribersLost`.

Audience retention report:
- Dimension `elapsedVideoTimeRatio` (required): "The API returns 100 data points for each video with
  ratio values ranging from 0.01 to 1.0." For a 30 s Short that is one point per 0.3 s, fine enough to
  line up with Deepgram word timings.
- Metrics: `audienceWatchRatio` (ratio of views of that segment to total views; can exceed 1 when
  people rewatch), `relativeRetentionPerformance` (0 to 1 vs all YouTube videos of similar length;
  0.5 = median), and since 2024-05-06 `startedWatching`, `stoppedWatching`, `totalSegmentImpressions`
  (per-segment first-seen, last-seen, and total views: direct drop-off and rewatch counts).
- Filter `video` must be a single video id. Optional filters `audienceType` (ORGANIC, AD_INSTREAM,
  AD_INDISPLAY), `subscribedStatus`, `youtubeProduct`.
- Traffic: dimension `insightTrafficSourceType` with filter `video==ID`; value `SHORTS` = Shorts feed.
- `creatorContentType` (SHORTS, VIDEO_ON_DEMAND, LIVE_STREAM, STORY) is an optional dimension in
  time-based and top-videos reports, not in the retention report.

View counting (matters for every denominator):
- Since 2025-03-31, a Shorts view counts every start or replay with no minimum watch time;
  `engagedViews` keeps the old stricter count (in targeted queries from 2025-04-30; bulk reports
  from 2025-06-30, report versions a2 to a3).
- From 2026-08-24 (revision history entry 2026-08-27) all formats count a view the moment playback
  starts; engaged views unchanged and still the basis for YPP earnings.
- The metrics page currently defines `engagedViews` as viewed "past the first frame, or the user
  clicks/taps to play"; the Help Center describes engaged views as the stricter count. Treat the
  exact definition as unsettled and store both.
- `averageViewDuration`/`averageViewPercentage` exclude "looping clips traffic" since 2021-12-13
  (the Clips feature, not Shorts replays).

Not in the API (Studio only): "Viewed vs swiped away" ("How many chose to view") and "Shown in feed".
Proxies: `audienceWatchRatio` at 3 s, and `engagedViews / views`. Calibrate the proxies against the
Studio numbers for 5 to 10 Shorts by hand.

Reporting API (bulk): `channel_basic_a3` (has `engaged_views`); reach reports `channel_reach_basic_a1`
and `channel_reach_combined_a1` (2026-01-15: `video_thumbnail_impressions`, `_ctr`; thumbnail
impressions, not Shorts feed). No retention report in bulk.

Latency and thresholds: "Data processing typically introduces a latency of 48 to 72 hours"; the
response `endDate` is truncated to the last fully processed day (doc update 2026-09-09). YouTube may
"temporarily slow down, freeze, or change your metric count, and discard low-quality playbacks".
Low-traffic data can be withheld; thresholds are not published.

Quota: "Each API request ... counts as one unit"; limits live in the Cloud console Quotas panel.
Our volume (a few queries per Short per pull) is negligible.

Test & Compare (Studio, no API): up to 3 titles and/or thumbnails; winner by watch time share, not
CTR; usually done within 2 weeks; results Winner / Performed Same / Inconclusive; desktop Studio,
advanced features on. Not available for Shorts, scheduled lives, or premieres.

### 1.2 Instagram (Instagram Platform, `GET /{ig-media-id}/insights`)

Access: Standard Access covers our own professional account (app roles, development mode); permission
`instagram_business_manage_insights`.

Reels metrics:
- `views` ("Total number of times IG Media has been played"; in development)
- `reach` (unique accounts; estimated)
- `ig_reels_avg_watch_time` (average time playing the reel; third-party guides say milliseconds:
  verify on first pull)
- `ig_reels_video_view_total_time` (total play time including replays; in development)
- `reels_skip_rate`: "The percentage of views from people who skipped during the first 3 seconds of
  the reel" (estimated, in development). This is our hook number, inverted.
- `shares`, `saved`, `likes`, `comments`, `reposts`, `total_interactions`, `crossposted_views`,
  `facebook_views`; `total_views/likes/comments` need Facebook Login.

Not available for Reels: `follows`, `profile_visits`, `profile_activity` (FEED and STORY only). So no
per-reel follow rate; only account-level `follows_and_unfollows` (daily, `follow_type` breakdown).
`follower_count` needs 100+ followers. No retention curve in the API (the app shows one).

Removed: `plays`, `clips_replays_count`, `ig_reels_aggregated_all_plays_count` (2025),
`impressions` (deprecated for media created after 2024-07-02).

Latency: "Data used to calculate metrics can be delayed up to 48 hours"; stored up to 2 years; an
empty data set (not 0) when unavailable.

Trial reels (native experiment): publish with `trial_params.graduation_strategy` = `MANUAL` or
`SS_PERFORMANCE` ("automatically graduated if the trial reel performs well"). Shown to non-followers
first; metrics about 24 h after posting; auto-share decision on views in the first 72 h. Publishing
limit: 100 API-published posts per 24 h.

### 1.3 TikTok

Display API (Login Kit, `video.list`): counts only (`view_count`, `like_count`, `comment_count`,
`share_count`, `duration`, ...). No watch time, completion, reach or retention.

API for Business, Accounts API, `GET /open_api/v1.3/business/video/list/` (TikTok Business
Account; token from `/tt_user/oauth2/token/`; scopes `video.list` and `video.insights`):
- `reach`, `video_views` ("playback duration >0 and ... the first playback in an impression
  session"), `total_time_watched`, `average_time_watched`, `full_video_watched_rate`,
  `new_followers`, `profile_views` (Business accounts only), `shares` (includes in-app sends),
  `likes`, `comments`, `favorites`, `video_duration`.
- `video_view_retention`: `[{second, percentage}]`, audience still watching at each second.
- `engagement_likes`: `[{second, percentage}]`, where in the timeline viewers liked. For comedy this
  is a laugh-beat map.
- `impression_sources` (For You, Follow, Sound, Personal Profile, Search, Others, Direct Message),
  `audience_types` (NEW_VIEWER, RETURN_VIEWER, FOLLOWER_PERCENT, NON_FOLLOWER_PERCENT), countries,
  cities, genders.
- Latency "T + 24-48 hrs (UTC)"; lifetime aggregates; updates stop 365 days after posting. If a video
  has had no activity for 7+ days, `reach`, `full_video_watched_rate`, times, `impression_sources`
  and countries come back empty until it is active again (then wait 24 to 48 h). Max 20 per page.
- Since 2026-03-20 developers must complete the "Accounts API Access Application Form" before
  getting the TikTok Accounts scope. Content Posting API: "All content posted by unaudited clients
  will be restricted to private viewing mode."
- No organic A/B tool (split testing exists only for ads).

Upload-Post shortcut (already planned for publishing): its per-post analytics endpoint returns the
TikTok fields above, including the per-second retention curve (needs the `profile_analytics`
grant), with no TikTok app review on our side. Instagram per-post there is only likes, comments,
views, reach, impressions, saves, shares (no watch time, no skip rate); YouTube adds watch time, AVD
and APV but no curve. Live per-post calls: 100 requests per 5 minutes. Pricing: Basic $24/month or
$16/month billed annually; analytics on all paid plans; free plan excludes TikTok.

### 1.4 Our four numbers per platform

| Number | YouTube Shorts | Instagram Reels | TikTok |
|---|---|---|---|
| hook (still watching at 3 s) | `audienceWatchRatio` at ratio 3/duration (interpolate between the 100 points) | 1 - `reels_skip_rate` | `video_view_retention` at second 3 |
| hold (avg % viewed) | `averageViewPercentage` | `ig_reels_avg_watch_time` / duration | `average_time_watched` / `video_duration` |
| share rate | `shares` / `engagedViews` | `shares` / `reach` | `shares` / `reach` |
| follow rate | `subscribersGained` / `engagedViews` | not per reel (account-level only) | `new_followers` / `reach` |
| extras worth storing | `relativeRetentionPerformance`, `stoppedWatching`, SHORTS traffic share, `engagedViews/views` | `saved`, `reposts`, total time incl. replays | `full_video_watched_rate`, `engagement_likes`, `impression_sources`, `audience_types` |

View definitions differ by platform, so never pool raw rates across platforms. Standardize within
platform against our own history.

### 1.5 Pull schedule

- T+72 h: first pull (all three platforms have settled their first days by then).
- T+7 d: the canonical outcome used for learning. Compare every clip at the same age; video age is
  one of the strongest confounders in popularity studies (it is a baseline in the 2026 brand-TikTok
  paper).
- T+28 d: long-tail snapshot.
- TikTok: always pull before 7 days of inactivity or the rich fields go blank.
- Store raw JSON plus derived numbers per snapshot, with `pulled_at` and age in hours.

### 1.6 Mapping drop-offs to transcript moments

- Store the output-timeline words (Station 4's `retime` result) with each render. The pace edits
  (tight, tighter) move words, so source timestamps are not enough.
- Per curve: per-segment drop = r[t] - r[t+1]; flag cliffs above about 2x the clip's median drop;
  attach the words spoken in the preceding second.
- YouTube: `stoppedWatching` per segment is the drop-off count; rising `audienceWatchRatio` and
  `totalSegmentImpressions` mark rewatch spikes (usually the punchline).
- TikTok: `engagement_likes` peaks show which beat landed.
- Instagram: no curve; only the 3 s skip rate and average watch time.
- Output: one line per clip for the audience lessons, e.g. "lost 18% during the 4 s setup before the
  first laugh" or "likes peak on the pause at 12 s".

---

## 2. Learning from Rye's feedback

### 2.1 What the literature says

- Rewriting a whole prompt or memory each round degrades it. ACE (Zhang et al., arXiv 2510.04618,
  v3 Mar 2026) names "brevity bias" and "context collapse": in one run the context went from 18,282
  tokens (accuracy 66.7) to 122 tokens (57.1) in a single rewrite, below the 63.7 no-adaptation
  baseline. Fix: itemized bullets with an id plus helpful/harmful counters, small delta updates
  merged by a curator, de-duplication by embeddings ("grow-and-refine"). Caveat from the paper:
  noisy feedback makes a noisy context.
- ExpeL (Zhao et al., AAAI-24): an LLM edits an insight list with ADD / EDIT / UPVOTE / DOWNVOTE from
  success/failure pairs. New insights start at importance 2, +1 on upvote or edit, -1 on downvote,
  removed at 0. At inference it retrieves the top-k most similar past successes as examples.
- Dynamic Cheatsheet (Suzgun et al., arXiv 2504.07952): a persistent, self-curated memory at test
  time gives large gains without labels.
- Retrieval beats random few-shot: semantically similar examples gave +41.9% on ToTTo and +45.5% on
  NQ over random (Liu et al., arXiv 2101.06804).
- Humor is where LLM judgment is weakest: "Cards Against LLMs" (arXiv 2604.08757, Apr 2026; 5
  frontier models, 9,894 rounds) found alignment with human picks "modest" and "models agree with
  each other substantially more often than they agree with humans". Fine-tuning on crowd preferences
  lifted New Yorker caption ranking from 67% to 82.4%, while persona prompts had minimal impact
  (arXiv 2502.20356).
- Criteria drift (EvalGen, arXiv 2404.12272): "grading outputs helps users define criteria". Rye's
  taste will move as they review; decay old evidence and re-check the judge.
- Pairwise preference beats absolute scoring for aligning LLM evaluators with people (PairS, COLM
  2024, arXiv 2403.16950).

### 2.2 Changes to the planned lessons stage

1. The lessons run returns operations, not a whole new set: `ADD {text, scope, evidence_ids}`,
   `EDIT {id, text}`, `CONFIRM {id, evidence_ids}` (helpful +1), `CONTRADICT {id, evidence_ids}`
   (harmful +1), `RETIRE {id, reason}`. The code applies them. The active set is the top 12 by
   helpful - harmful (recency breaks ties). Nothing drops silently; `/lessons` shows the counts.
2. Every lesson cites the review ids behind it. A lesson goes active only with 2+ supporting reviews,
   except Rye's explicit notes ("never cut the pause"), which are stored verbatim as rules.
3. Keep three sources apart: `rye_note` (verbatim rules), `inferred` (from verdicts), and later
   `audience` (from metrics). Audience lessons need 5+ clips and a shrunk effect behind them.
4. Recency weighting: evidence older than about 60 reviews counts half, to track taste drift.
5. Gate: before a changed set goes live, replay the last ~30 held-out reviews through the approval
   judge with the old and the new set; keep the new one only if agreement does not drop. Cheap on
   Haiku 4.5 ($1/$5 per MTok) through the Batches API (50% off).
6. Lessons stay below `docs/kayfabe.md` in the prompt and can never relax a kayfabe rule.

### 2.3 Exemplars

- Replace "last 12 reviews" with: the last 5 reviews (recency) + the 3 approved and 3 killed clips most
  similar to the current material (embedding of each clip's transcript text) + any earlier reviews of
  the same source (Redo chains). Show verdict, note and key snapshot fields.
- Embeddings: transformers.js (`@huggingface/transformers` 4.3.0, Apache-2.0, depends on
  onnxruntime-node) runs a small sentence model on Railway's CPU. Store vectors in MySQL and do
  cosine in memory; a few thousand vectors is trivial.
- Prompt caching: keep the stable parts (canon, voice, kayfabe, lessons) first so the prefix caches;
  retrieved exemplars go after. Cache reads cost about 0.1x input; writes 1.25x (5 min) or 2x (1 h);
  minimum cacheable prefix is 512 tokens on Opus 5, 1024 on Sonnet 5, 4096 on Haiku 4.5.

### 2.4 Preference data and a small reward model

- Labels: approve = 1, kill = 0. Redo is its own outcome: first-pass approval = 0, final approval
  after a Redo = weak positive. Approved vs killed clips from the same upload are pairwise
  preferences that control for source quality (logistic regression on feature differences, which is
  Bradley-Terry).
- Features (all already in the snapshot or cheap to add): length, laugh type, hook mode and length,
  pace, keep_pauses count and total, captions, caption position, framing, source orientation, start
  offset, words per second, longest pause, pause before the punchline, characters, canon tags,
  kayfabe flags, the brain's own rank or confidence; plus 5 to 10 principal components of the
  transcript embedding. Audio matters in engagement prediction (audio-aware models won the ICCV 2025
  SnapUGC challenge), so include pause and laughter features from Deepgram timings.
- Model: L2-regularized logistic regression in TypeScript (40 lines, or mljs `ml-logistic-regression`,
  MIT). Start at about 100 approve/kill labels. Evaluate on a time split: AUC, Brier score,
  calibration. Compare with (a) a Claude judge with retrieved exemplars and (b) the brain's own
  ranking; average them if that helps on held-out data.
- Later options: a SetFit-style classifier (contrastive fine-tune of a small sentence model plus a
  logistic head; strong with few labels) in a Python sidecar; gradient boosting only past about
  1,000 labels. TabPFN 2.5+ is non-commercial; skip.

### 2.5 Automatic prompt optimization

| Tool | Language / license | Claude | Fit for us |
|---|---|---|---|
| DSPy | Python, MIT | via LiteLLM, `dspy.LM('anthropic/...')` | Needs our pipeline re-expressed as DSPy modules. Heavy. |
| GEPA | Python `gepa`, MIT; also `dspy.GEPA` | LiteLLM model strings | Best fit: optimizes any text with an evaluator that returns score + textual feedback (Rye's notes are textual feedback). Paper: beats MIPROv2 by >10%, beats GRPO by 6% avg with up to 35x fewer rollouts. |
| TextGrad | Python (Nature 639:609, 2025) | yes | Textual gradients; overlaps GEPA. |
| OPRO | Python reference (ICLR 2024) | any | LLM proposes prompts from a scored history; our lessons loop is already a form of it. |
| Ax (`@ax-llm/ax` 24.0.24, Apache-2.0) | TypeScript | Anthropic provider | Implements GEPA and ACE (`AxACE`, playbook JSON with `applyOnlineUpdate({example, prediction, feedback})`). Calls the Anthropic API directly, outside the Agent SDK caps, so it needs its own budget guard. |

Verdict: not now. With 200+ reviews and a replay eval, one GEPA run on the approval-judge prompt or
the story brain's taste section, hard-capped (for example `max_metric_calls` 100 on Sonnet 5), at most
monthly. Worth it only if the replay score moves.

### 2.6 Fine-tuning

Not worth it. Anthropic's API has no fine-tuning; the only Claude route was Claude 3 Haiku on Bedrock,
and Claude Haiku 3 was deprecated with retirement on 2026-04-19. Open-weight fine-tuning needs GPUs
(Railway is CPU) and thousands of labels. The small reward model is the fine-tune we can afford.

### 2.7 How to know the loop is improving

Online (weekly, Telegram report):
- First-pass approval rate (Approve without Redo) with a Beta(1+a, 1+n-a) 90% interval; kill rate;
  Redos per approved clip; share of cards approved per upload; time to decision. Break down by laugh
  type.

Agreement (the automation metric):
- Before Rye sees a card, log the system's predicted verdict and P(approve), hidden from Rye.
- Cohen's kappa on approve vs not (weighted kappa for the 3 classes), Brier score, calibration.
  McHugh 2012: below 0.60 inadequate, 0.60 to 0.79 moderate, 0.80 to 0.90 strong.
- Precision: at n = 100 the standard error of an 80% agreement is about 4 points; kappa 0.70 needs
  about 200 items for a lower 95% bound near 0.60 (computed).
- Rye's ceiling: re-show about 5% of old cards blind (test-retest). If Rye agrees with their own earlier verdicts 85% of
  the time, no model will beat that.

Offline replay:
- Freeze a held-out set by time (the last 20% of reviews). Version every run: model id, prompt hash,
  lessons set id, exemplar ids.
- Judge replay: predict verdicts on held-out cards; kappa, AUC, Brier.
- Brain replay: re-run held-out sources; recall of approved windows (temporal IoU >= 0.5) and
  avoidance of killed windows. New picks outside labeled windows are unknown; send a few to Rye as
  fresh cards (active learning).
- Cost: replay one-shot prompts through the Messages API with Batches (50% off, most done within
  1 hour, 24 h max); no Agent SDK needed.

Audience (Stage 2): standardized hook, hold, share, follow per platform at day 7; the correlation
between Rye's verdict features and audience outcomes (does Rye's taste predict the audience?).

---

## 3. Bandits and experiments

### 3.1 What to randomize

- Worth it: captions (karaoke / plain / none), pace (natural / tight), framing for landscape sources
  (fit on blurred copy vs center crop), hook overlay (on / off), length bucket (<=25 s / 25-45 s /
  45-90 s), cold open on the punchline vs setup first.
- Not worth it: posting slots. In the SMP 2025 video-track winner's ablation, removing posting-time
  features changed MAPE from 0.1754 to 0.1758 (no signal). Keep the 11:00 default.
- Long-form titles and thumbnails: use YouTube Test & Compare (native, within-video, far more
  powerful than comparing different videos). Shorts titles: no native test; low value.

### 3.2 Mechanism

- The story brain stays the one decider (E3). For about 1 clip in 3, the bandit assigns an arm as an
  input constraint ("use plain captions"), and the propensity is logged. Logged propensities make
  later offline evaluation unbiased (the replay method of Li et al., WSDM 2011, requires logged
  randomization).
- Beta-Bernoulli Thompson sampling per knob. Stage 1 reward: Rye's first-pass approval. Stage 2
  reward: "beat our own platform median hook rate (or hold) at day 7", a binary that stays robust with
  tiny samples. Separate posteriors per platform.
- Taste and platforms drift: decay posteriors toward the prior (Russo et al. 2018, section 6.3: in a
  nonstationary system "the agent should never stop exploring"). Keep a floor of about 10% per arm.

### 3.3 Native experiment tools

- YouTube Test & Compare: long-form only, up to 3 titles/thumbnails, watch time share, up to 2 weeks.
- Instagram Trial Reels: non-followers first, publishable by API (`trial_params`), auto-graduation
  on 72 h performance (`SS_PERFORMANCE`). Use it for hook variants and borderline clips (with Rye's
  opt-in) without touching followers, and as the first stage of auto-posting.
- TikTok: none for organic.

### 3.4 Not fooling ourselves with small samples

1. The unit is the clip. 50,000 views of one clip is still n = 1 for "does plain captioning work".
2. Decide the sample size before looking. Peeking inflates false positives (Evan Miller: checking
   after every observation gives a 26.1% false-positive rate at a nominal 5%).
3. Compare at a fixed age (day 7).
4. Shrink small-n rates toward our own average (empirical Bayes: fit a beta prior on our history;
   David Robinson's baseball write-up is the practical recipe).
5. Interleave arms in time so follower growth does not masquerade as an effect.
6. Per platform only; engagement levels differ several-fold (Socialinsider 2026, 69M videos:
   TikTok 2.60%, Reels 0.45%, Shorts 0.30% average engagement).
7. Rates, not counts. Account-level features dominate raw views: in the SMP 2025 winner, dropping
   user metadata raised MAPE from 0.175 to 0.301, while dropping video embeddings only raised it to
   0.182.
8. Report "P(B beats A) = 0.84, n = 18 vs 21", never "winner", until the planned n is reached.

Sample sizes (80% power, two-sided alpha 0.05, computed):

| Comparison | Clips per arm |
|---|---|
| Per-clip metric, large effect (d = 0.8) | 25 |
| Medium effect (d = 0.5) | 63 |
| Small-medium (d = 0.35) | 128 |
| Approval 40% vs 60% | 97 |
| Approval 50% vs 70% | 93 |

At about 7 clips per platform per week, a two-arm test on one platform needs about 7 weeks for a
large effect. Pool platforms with a platform term, or use within-clip tests.

---

## 4. Tools

| Tool | License / status (2026-09) | Fit | Verdict |
|---|---|---|---|
| MySQL tables (feedback, lessons + new ones below) | ours | The feedback store and eval dataset | Keep. The core. |
| transformers.js | Apache-2.0, 4.3.0 | CPU embeddings in Node for retrieval and model features | Add. |
| promptfoo | MIT; team joined OpenAI (announced 2026-03-09), MIT kept | TS-native; `anthropic:claude-agent-sdk` provider and custom TS providers; side-by-side prompt/lesson comparisons with a local viewer | Optional. The replay harness can be a plain TS script first. |
| DeepEval | Apache-2.0, Python | Metric library | Skip (Python, overlaps). |
| Langfuse | MIT core (ClickHouse acquired it Jan 2026, MIT kept) | Self-host needs Postgres + ClickHouse + Redis + S3; Cloud Hobby free: 50k units/month, 30-day access, 2 users | Skip self-host. Cloud Hobby only if we want trace UI. |
| Arize Phoenix | Elastic License 2.0 (free to self-host, not OSI) | One container, SQLite by default; npm `@arizeai/openinference-instrumentation-claude-agent-sdk` | Run locally in Docker when debugging prompts. Not on Railway. |
| Opik | Apache-2.0 | Compose stack: MySQL, ClickHouse, ZooKeeper, Redis, MinIO, backends | Skip (too heavy). |
| Helicone | Apache-2.0; acquired by Mintlify 2026-03-03, maintenance mode | Proxy + logs | Skip. |
| Grafana OSS | AGPL-3.0; 512 MB min recommended | MySQL data source built in | Add if Rye wants charts; about $1-5/month on Railway ($10 per GB-RAM-month). |
| Metabase OSS | AGPL; JVM, about 2 GB RAM advised | Friendlier BI | Run locally in Docker against the MySQL public URL; on Railway it would eat the whole budget. |
| Ax | Apache-2.0 | TS GEPA/ACE | Later, only if we automate prompt optimization in TS. |
| gepa | MIT, Python | Prompt evolution | Later, as a one-off sidecar run. |
| Upload-Post analytics | paid plans ($16-24/month) | TikTok retention without our own TikTok app review | Use for TikTok if publishing goes through it anyway. |

Paid total stays at Upload-Post only; YouTube Analytics and Instagram insights are free.

---

## 5. What predicts short-form performance: evidence, not folklore

| Claim | Best evidence found | Strength | What we do |
|---|---|---|---|
| Completion/watch time is the main signal | TikTok newsroom: finishing a longer video is a strong interest signal. Instagram "ranking explained": Reels predict reshare, watching all the way through, like, audio-page visit. Mosseri (Jan 2025, secondary reports): watch time, likes per reach, sends per reach. | Platform statements | Hold and hook are the outcome metrics. |
| Shares/sends matter, especially beyond followers | Instagram ranking page (reshare); Mosseri via secondary reporting. | Platform statements | Share rate is the second outcome. |
| Hook in the first 1-3 s | TikTok ads creative tips: over 63% of highest-CTR auction ads put the key message in the first 3 s. Facebook/Nielsen: up to 47% of ad campaign value delivered in 3 s, 74% in 10 s. | Ads, descriptive | Plausible. Measure directly (IG skip rate, TikTok second-3 retention, YT curve). |
| Viewers skip a lot | TikTok data donations (CHI 2024; 347 users, 9.2M recommendations): 45% of views watched to the end, median attention 82%; shares only about 2% of engagement actions. | Peer-reviewed, viewer-side | Baseline for what "good" completion means. |
| Length sweet spots | Shorts up to 3 min since 2024-10-15; Reels 3 min since Jan 2025; TikTok Creator Rewards needs >1 min. Buffer (1.1M TikToks, Mar 2025): >60 s got +43% reach and +63.8% watch time vs 30-60 s. | Observational, confounded (watch time scales with length; creator selection) | Cut to the laugh, not to a length. Length is a bandit knob; judge by hold per platform. |
| Captions on | Facebook internal tests (2016): captioned video ads +12% view time. Verizon Media/Publicis 2019 survey (n = 5,616): 69% watch without sound in public; 80% more likely to finish with captions. TikTok calls itself sound-on. | Ads and survey | Keep captions on by default; test "none" on TikTok. Comedy-specific hypothesis: a phrase caption that shows the punchline word before it is spoken can step on the joke; time punchline words to their onset. |
| Loops / replays | Platforms count replays in watch time (IG total time incl. replays; Shorts views count replays since 2025-03-31). No controlled evidence that engineered loop endings help. | Mechanics only | Hypothesis; test as a knob. |
| Framing | Instagram limits reach for reels "that are muted or contain borders" (and watermarked, low-res, majority-text, reposted). TikTok ads: vertical-shot videos had 25% higher 6 s watch-through. | Platform statement / ads | Our `fit` framing (picture on a blurred copy) may read as bordered on Instagram. Test center crop vs fit for landscape sources. |
| Content features in general | Brand TikTok study (arXiv 2606.16053, about 10k videos, 77 annotated variables): "Most annotated variables were not associated with platform success". SMP 2025 ablation: account features dominate. Audio-aware models predicted Snapchat Spotlight engagement better (ICCV 2025). | Peer-reviewed / challenge | Expect modest content effects; need many clips; include audio features. |
| Vendor virality scores | OpusClip scores hook, flow, value, trend and publishes no validation; its "data-backed" blog cites 500 videos with no method. | Folklore | Ignore. |

---

## 6. Staged design with gates

Stage 0, now (v2, human feedback only):
- Log a hidden predicted verdict and P(approve) for every card (starts the agreement clock).
- Lessons as ACE-style deltas with counters and evidence ids (section 2.2).
- Exemplars: last 5 + 3 similar approved + 3 similar killed (section 2.3).
- Weekly: first-pass approval, kill rate, Redos per clip, kappa.

Stage 1, after about 100 approve/kill labels (roughly 4-8 weeks):
- Logistic reward model; rank the brain's candidates with it; replay harness; lesson-set gating.
- Thompson sampling on 3-4 edit knobs with logged propensities.

Stage 2, publishing live:
- Pulls at 72 h / 7 d / 28 d; the four numbers per platform; drop-off moments mapped to words;
  audience lessons (5+ clips, shrunk effects); Rye-vs-audience correlation; Trial Reels tests.

Stage 3, automation (gates must all hold, in shadow mode first):
- G1 agreement: 200+ cards with logged predictions over 6+ weeks; kappa >= 0.70 on approve vs not
  (lower 95% bound about 0.60 at that n).
- G2 auto band: a P(approve) threshold X set on held-out data; in shadow, 150+ clips in the band with
  >= 95% approved by Rye (Wilson lower bound about 0.90).
- G3 safety: any kayfabe, health-claim, sincere-believer or money-intent flag, or new canon, always
  goes to Rye. Long-form always human (CLAUDE.md rule 3).
- G4 audience non-inferiority: after 30+ auto-posted clips per platform, standardized hook and hold not
  worse than Rye-approved clips by more than 0.2 SD (shrunk estimates).
- Rollout order: Instagram Trial Reels (non-followers, auto-graduation) first, then YouTube Shorts,
  then TikTok. Rye audits a random 10-20% of auto posts; auto-revert when weekly audit agreement
  drops below 80% or G4 fails two weeks running; one command turns auto-posting off.

## 7. Schema sketch (additions to migration 0003)

```
predictions   clip_id, model, prompt_hash, lessons_version, p_approve, predicted_verdict,
              arms json, propensity, created_at
lessons       + source enum('rye_note','inferred','audience'), helpful int, harmful int,
              evidence_ids json, last_confirmed_at
lesson_events lesson_id, op enum('add','edit','confirm','contradict','retire'), review_ids json, at
render        + words_out json (word, start, end on the output timeline)
post_metrics  post_id, platform, pulled_at, age_hours, raw json, hook, hold, share_rate,
              follow_rate, completion, retention json
bandit_arms   knob, arm, platform, alpha, beta, updated_at
```

## 8. Verify on the first real pull

- Instagram `ig_reels_avg_watch_time` unit (ms?) and `reels_skip_rate` scale (percent or fraction).
- YouTube retention for low-view Shorts (withheld under unpublished thresholds?); whether
  `averageViewPercentage` exceeds 100 for looped Shorts.
- `engagedViews / views` vs Studio "viewed vs swiped away" on 5 to 10 Shorts.
- TikTok account type (Business) and the Upload-Post `profile_analytics` grant.

---

## Sources

YouTube
- https://developers.google.com/youtube/analytics/metrics
- https://developers.google.com/youtube/analytics/dimensions
- https://developers.google.com/youtube/analytics/channel_reports
- https://developers.google.com/youtube/analytics/revision_history
- https://developers.google.com/youtube/analytics/data_model
- https://developers.google.com/youtube/reporting/v1/reports/channel_reports
- https://support.google.com/youtube/answer/2991785
- https://support.google.com/youtube/answer/12942217
- https://support.google.com/youtube/answer/13861714
- https://support.google.com/youtube/answer/15424877
- https://blog.youtube/news-and-events/tall-updates-coming-to-shorts/
- https://developers.google.com/identity/protocols/oauth2#expiration

Instagram
- https://developers.facebook.com/docs/instagram-platform/reference/instagram-media/insights
- https://developers.facebook.com/docs/instagram-platform/api-reference/instagram-user/insights
- https://developers.facebook.com/docs/instagram-platform/content-publishing/
- https://creators.instagram.com/blog/instagram-trial-reels
- https://about.instagram.com/blog/announcements/instagram-ranking-explained
- https://docs.supermetrics.com/docs/instagram-insights-updates
- https://www.dataslayer.ai/blog/instagram-algorithm-2025-complete-guide-for-marketers (secondary, Mosseri)

TikTok and Upload-Post
- https://business-api.tiktok.com/portal/docs?id=1762228421622786
- https://business-api.tiktok.com/portal/docs/accounts-api-guide-api-reference/v1.3
- https://developers.tiktok.com/doc/tiktok-api-v2-video-object
- https://developers.tiktok.com/doc/content-posting-api-get-started
- https://newsroom.tiktok.com/en-us/how-tiktok-recommends-videos-for-you
- https://ads.tiktok.com/business/library/Auction_Ads_Creative_Tips.pdf
- https://docs.upload-post.com/api/get-analytics/
- https://www.upload-post.com/llms-full.txt

Learning from feedback
- https://arxiv.org/abs/2510.04618 (ACE) and https://arxiv.org/html/2510.04618
- https://arxiv.org/abs/2308.10144 (ExpeL)
- https://arxiv.org/abs/2504.07952 (Dynamic Cheatsheet)
- https://arxiv.org/abs/2404.12272 (EvalGen, criteria drift)
- https://arxiv.org/abs/2604.08757 (Cards Against LLMs)
- https://arxiv.org/abs/2502.20356 (humor ranking alignment)
- https://arxiv.org/abs/2403.16950 (PairS)
- https://arxiv.org/abs/2101.06804 (retrieved in-context examples)
- https://arxiv.org/abs/2507.19457 (GEPA) and https://github.com/gepa-ai/gepa
- https://dspy.ai/current/api/optimizers/GEPA/overview/
- https://arxiv.org/abs/2406.07496 and https://www.nature.com/articles/s41586-025-08661-4 (TextGrad)
- https://arxiv.org/abs/2309.03409 (OPRO)
- https://github.com/ax-llm/ax, https://axllm.dev/typescript/api/reference/classaxace/,
  https://axllm.dev/typescript/skills/ax-playbook/
- https://arxiv.org/abs/2209.11055 (SetFit)
- https://pmc.ncbi.nlm.nih.gov/articles/PMC3900052/ (kappa, McHugh 2012)
- https://www.anthropic.com/news/fine-tune-claude-3-haiku

Experiments
- https://arxiv.org/abs/1707.02038 (Thompson sampling tutorial)
- https://arxiv.org/abs/1003.5956 (replay evaluation)
- https://www.evanmiller.org/how-not-to-run-an-ab-test.html
- http://varianceexplained.org/r/empirical_bayes_baseball/

Tools
- https://langfuse.com/self-hosting, https://langfuse.com/pricing
- https://clickhouse.com/blog/clickhouse-acquires-langfuse-open-source-llm-observability
- https://github.com/Arize-ai/phoenix
- https://arize.com/docs/phoenix/self-hosting/deployment-options/docker
- https://www.comet.com/docs/opik/self-host/overview
- https://www.mintlify.com/blog/mintlify-acquires-helicone
- https://www.promptfoo.dev/blog/promptfoo-joining-openai/
- https://www.promptfoo.dev/docs/providers/claude-agent-sdk/
- https://www.promptfoo.dev/docs/providers/custom-api/
- https://railway.com/pricing
- https://grafana.com/docs/grafana/latest/setup-grafana/installation/
- https://www.metabase.com/docs/latest/installation-and-operation/running-metabase-on-docker
- https://www.metabase.com/docs/latest/troubleshooting-guide/running
- https://huggingface.co/docs/transformers.js/index

Features evidence
- https://homes.cs.washington.edu/~franzi/pdf/zannettou-tiktok-chi24.pdf
- https://arxiv.org/abs/2507.00950 and https://arxiv.org/html/2507.00950 (SMP 2025)
- https://arxiv.org/abs/2606.16053 (brand TikTok)
- https://arxiv.org/abs/2508.02516 (SnapUGC engagement)
- https://www.socialinsider.io/blog/tiktok-vs-reels-vs-shorts/
- https://www.marketingdive.com/news/research-tiktok-longer-videos-get-more-reach/743067/
- https://www.facebook.com/business/news/updated-features-for-video-ads
- https://www.3playmedia.com/blog/verizon-media-and-publicis-media-find-viewers-want-captions/
- https://help.opus.pro/docs/article/virality-score
- https://www.opus.pro/blog/tiktok-length-format-retention-data
