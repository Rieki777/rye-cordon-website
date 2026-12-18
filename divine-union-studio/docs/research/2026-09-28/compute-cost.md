# Compute, GPU access, and the monthly bill

Research notes for Divine Union Studio, 2026-09-28. Every price below was read
on the vendor's own page on 2026-09-28 unless a different date is given. Where
only a third-party page had the number, it says so.

## 0. Short answer

- Today's stack plus in-house ffmpeg cuts costs about **$16 to $17 a month**
  in cash (range $14 to $21): Railway about $9, Claude about $7, R2 under $1
  at first, Deepgram $0. The $200 signup credit covers about 46,500 minutes,
  over 20 years at 3 h/month.
- Rendering 150 shorts and 4 long-forms on Railway's CPUs is **well under $1 a
  month** of compute (measured: $0.30 to $0.45). Hardware encoding and a
  separate render worker aren't worth it at this volume.
- The heavy ML jobs (active-speaker reframing, Resemble Enhance, Demucs,
  WhisperX) fit in **about 1 to 3 GPU-hours a month**. On Modal that is $1 to
  $3 of usage, inside the $30 of monthly credits. Best fit: Modal, L4 GPU,
  called from Node with the `modal` JS SDK (spawn, then poll).
- Posting: Zernio is $6/month for 3 accounts. Upload-Post Basic is $16 to
  $24. Self-hosted Postiz on Railway costs about $15 to $34 a month in RAM
  and CPU (measured idle usage points to the top of that range), because
  current Postiz needs Temporal and Elasticsearch.
- Self-hosting transcription saves about $0.40/month and loses diarization.
  Keep Deepgram. Self-hosting an LLM on Railway costs about as much per comment
  as Claude Haiku 4.5, plus resident RAM. Use Haiku 4.5 (Batch API) for comment
  classification, or Workers AI's free daily allocation if it must be $0.

## 1. Volume assumptions (used everywhere below)

| Item | Assumption | Source |
|---|---|---|
| Raw recordings | 17/month (4 a week), 180 min total | brief ("3 hours a month") |
| Mix | 16 recordings up to 30 min (avg 7.5 min) + 1 of 60 min | assumption |
| Raw size | ~83 MB/min average (about 11 Mbps: phone 1080p/4K and Riverside 1080p) = ~15 GB/month | assumption |
| Shorts | 150/month, avg 45 s = 112.5 min of 1080x1920 output; +20% redo renders | brief (upper end) |
| Short file | ~40 MB (about 7 Mbps x 45 s) | assumption |
| Long-forms | 4/month, avg 15 min, 1920x1080, ~560 MB each | assumption |
| Rendered bytes | ~9.5 GB/month (6 GB shorts + 1.2 GB redos + 2.25 GB long-form) | derived |
| Claude runs | 17 briefs, ~30 Redo runs, ~30 lessons runs (v2 plan) | v2 plan, assumption |

## 2. Price table

### Railway (railway.com/pricing, docs.railway.com/pricing/plans; seen 2026-09-28)

| Item | Price / limit |
|---|---|
| Hobby | $5/month, includes $5 of usage; bill = $5 + usage above $5 |
| Pro | $20/month, includes $20 of usage |
| Free / Trial | $0 with $1/month credit / $5 one-time for 30 days |
| CPU | $20 per vCPU-month = $0.000463 per vCPU-minute = $0.00000772 per vCPU-second |
| Memory | $10 per GB-month = $0.000231 per GB-minute = $0.00000386 per GB-second |
| Billing basis | actual usage, per second/minute; stopped services cost nothing |
| Volume | $0.15 per GB-month; Hobby max 5 GB per volume, Pro 1 TB |
| Egress | $0.05 per GB (services) |
| Buckets (Railway object storage) | $0.015 per GB-month, free egress and free API ops; but uploads from a Railway service count as service egress |
| Builds | free ("Railway does not charge for build CPU, memory, base-image downloads, image exports, or image storage") |
| Hobby limits | 48 vCPU / 48 GB per service, 6 replicas, 100 GB ephemeral disk, 5 GB volume, 100 GB image, 3 concurrent builds |
| Pro limits | 1,000 vCPU / 1 TB, 42 replicas, 1 TB volume, unlimited image, 10 concurrent builds |
| Build time limit | **Not documented.** A Railway employee said 20 minutes on Hobby, longer on Pro (station.railway.com, 2024-09-20). The botapi compile is 25 to 50 min on 4 jobs. It passed on the first deploy, but a cache miss can bring it back. |
| Private registry pull | Pro only; public images on any plan |
| GPUs | none |
| Hardware | Railway Metal Gen 2 is AMD Zen 5 EPYC (blog, 2026-06-02). A YABS run on 2026-09-26 saw an EPYC 9655, Geekbench 6 single 2652 / multi 4560 on 2 vCPU (vpsbenchmarks.com). |

Railway's own rule of thumb (right-size guide): monthly cost is about
avg RAM GB x $10 + avg vCPU x $20 + egress GB x $0.05. A typical Node service
idles at 100 to 400 MB. A vCPU-minute costs twice a GB-minute.

### Cloudflare R2 (developers.cloudflare.com/r2/pricing; page updated 2026-08-07, seen 2026-09-28)

| Item | Standard | Infrequent Access |
|---|---|---|
| Free tier (Standard only) | 10 GB-month, 1M Class A, 10M Class B per month | none |
| Storage | $0.015 / GB-month | $0.01 / GB-month (30-day minimum) |
| Class A (PUT, List, Copy, CreateMultipartUpload, UploadPart, CompleteMultipartUpload) | $4.50 / million | $9.00 / million |
| Class B (GET, HEAD) | $0.36 / million | $0.90 / million |
| Egress | free | free |
| Retrieval | none | $0.01 / GB |
| Delete, AbortMultipartUpload | free | free |

Lifecycle rules can delete objects after N days by prefix, move them to IA, and
abort incomplete multipart uploads (a move to IA costs one Class A op).

Ops at our volume: a 2 GB upload in 16 MB parts (the app's `partSize`) is about
130 Class A ops. The whole month is a few thousand Class A and a few tens of
thousands of Class B, far inside the free tier. **R2 cost is storage only.**

### Deepgram (deepgram.com/pricing; seen 2026-09-28)

| Item | Pay as you go | Growth ($4K+/year) |
|---|---|---|
| Nova-3 monolingual, pre-recorded | **$0.0043/min** | $0.0036/min |
| Nova-3 multilingual, pre-recorded | $0.0052/min | $0.0043/min |
| Whisper (hosted), pre-recorded | $0.0048/min | $0.0048/min |
| Diarization, smart formatting on pre-recorded | **included** | included |
| Diarization on streaming | $0.0020/min add-on | |
| Signup credit | $200 | |
| Concurrency (REST) | up to 50 | |

The streaming rates on the page are marked "limited-time promotional"; the
pre-recorded rates are not. The pricing page gives no expiry for the $200
credit; third-party pages disagree (some say promotional credits expire one
year after signup). Check the Deepgram console.

At 180 min/month: 180 x $0.0043 = **$0.77/month**, drawn from the credit.

### Anthropic Claude API (platform.claude.com/docs/en/about-claude/pricing and models overview; seen 2026-09-28)

Prices per million tokens (MTok).

| Model (API ID) | Input | 5-min cache write | 1-h cache write | Cache hit | Output | Batch in / out |
|---|---|---|---|---|---|---|
| Claude Sonnet 5.5 (`claude-sonnet-5-5`) | $2 | $2.50 | $4 | $0.20 | $10 | $1 / $5 |
| Claude Opus 5.5 (`claude-opus-5-5`) | $4 | $5 | $8 | $0.20 (0.05x) | $20 | $2 / $10 |
| Claude Haiku 4.5 (`claude-haiku-4-5`) | $1 | $1.25 | $2 | $0.10 | $5 | $0.50 / $2.50 |
| Claude Opus 5 (legacy) | $5 | $6.25 | $10 | $0.50 | $25 | $2.50 / $12.50 |
| Claude Sonnet 5 (legacy) | $2 | $2.50 | $4 | $0.20 | $10 | $1 / $5 |

Notes from the same pages:

- Batch API is 50% off input and output and stacks with caching.
- The full 1M context window is billed at standard rates.
- Claude 4.7 and later use a tokenizer that makes about 30% more tokens for the
  same text.
- `inference_geo: "us"` costs 1.1x.
- Opus 5.5: thinking is always on; default effort is `medium`.
- Haiku 4.5 retirement: "not sooner than October 15, 2026". Recheck before v3.
- Sonnet 5's $2/$10 intro price became the standard price (no increase on
  2026-09-01).

**Per-brief estimate.** Token counts come from
`compute-scripts/prompt-size.mjs`, which mirrors `renderTranscript()` (word
timings are included only up to 30 minutes) and the real prompt files:
system prompt 4,355 chars, learning docs 10,261 chars, schema 3,806 chars, a
20-line digest, and the v2 lessons and recent-review lines. Ratios assumed for
the new tokenizer: prose about 3.2 chars per token, timestamp-heavy lines about
2.4. The Agent SDK run is assumed to take 2 turns: the structured-output call,
then a short closing turn that reads the prompt back from cache.

| Recording | Model | Input tokens | Output tokens (incl. thinking) | Math | Cost |
|---|---|---|---|---|---|
| 10 min (1,500 words, word timings) | Sonnet 5.5 | ~24K (14K transcript + 10K fixed) | ~12K | turn 1: 24K x $2.50 = $0.060 write + 12K x $10 = $0.120; turn 2: 24K x $0.20 + 6.5K x $2.50 = $0.021 | **~$0.20** |
| 30 min, worst case for Sonnet (word timings) | Sonnet 5.5 | ~53K | ~14K | $0.13 + $0.14 + $0.03 | ~$0.30 |
| 60 min (9,000 words, utterance times only) | Opus 5.5 | ~41K (31K transcript + 10K fixed) | ~17K | turn 1: 41K x $5 = $0.205 + 17K x $20 = $0.340; turn 2: 41K x $0.20 + 10K x $5 = $0.058 | **~$0.60** |
| 60 min on Opus 5 instead | Opus 5 | ~41K | ~17K | $0.256 + $0.425 + ~$0.08 | ~$0.76 |

A validation retry repeats the whole run, so a retried brief costs about double.
All of these sit far below the $2 per-run cap and the $10 daily cap.

**Monthly Claude (v2 as planned):**

- Briefs: 16 x ~$0.17 (7.5-min average, Sonnet 5.5) + 1 x $0.60 (60-min, Opus 5.5) = $3.32, plus about 15% retries = **~$3.80**
- Redo runs: ~30 x ~$0.055 (about 10K in, 3K out on Sonnet 5.5) = **~$1.65**
- Lessons runs (every 5 reviews): ~30 x ~$0.06 = **~$1.80**
- **Total: ~$7.25/month** (range $5 to $12 depending on retries, redos and thinking length)

Optional lever: the story brain isn't latency-bound (cards go out Saturday
unless `/rush`). Moving it to the Batch API would halve its cost (about $2 a
month saved), but it means calling the Messages API directly instead of the
Agent SDK. Not worth it yet.

## 3. Rendering on CPU

### 3a. Measured throughput (local proxy, 2026-09-28)

No published per-vCPU x264 numbers for 1080x1920 were found, so I measured on
this machine with `ffmpeg 8.1 -benchmark` (scripts in `compute-scripts/`,
raw rows in `compute-scripts/x264.tsv`). CPU: Intel i7-11800H. The runs were
pinned to 4 physical cores / 8 hyperthreads (like 8 cloud vCPUs), or to one
core / 2 hyperthreads (like 2 vCPUs). Source: synthetic 1080x1920 30 fps
moving test pattern with temporal grain, 20 s = 600 frames, CRF 21. Railway's
vCPUs are Zen 5 EPYC hyperthreads (Geekbench 6 single-core 2652, against
roughly 2,000 to 2,100 for this laptop chip), so treat these as plus or minus
30%, probably pessimistic.

| Encode (1080x1920, 30 fps) | Grain | CPU-s per output second | Wall fps on 8 threads | Output bitrate |
|---|---|---|---|---|
| x264 veryfast | light | **1.55** | 76 | ~7.1 Mbps |
| x264 faster | light | 2.25 | 67 | ~7.9 Mbps |
| x264 fast | light | **2.83** | 53 | ~8.2 Mbps |
| x264 medium | light | 3.36 | 47 | ~8.1 Mbps |
| x264 veryfast | heavy | 2.94 | 47 | ~19 Mbps |
| x264 fast | heavy | 5.77 | 24 | ~20 Mbps |
| x264 medium | heavy | 7.39 | 21 | ~19 Mbps |
| x264 veryfast, 2 vCPU | heavy | 2.67 | **12** | ~19 Mbps |
| loudnorm (single pass) + AAC 160k | n/a | 0.09 | n/a | n/a |

Filter costs from the parallel render-track benchmark (same machine, same
day, 60 s clips, 8 threads):

| Filter | CPU-s per output second |
|---|---|
| decode 1080p H.264 at 16 Mbps | ~0.42 to 0.45 |
| crop + lanczos scale 16:9 to 9:16 | +0.15 |
| hqdn3d denoise | +0.30 |
| `fit` background (downscale to 270x480, blur, upscale) | +0.54 |
| `fit` background with a full-size gblur (sigma 30) | +1.44, and single-threaded: only 0.65x realtime |

The naive full-size blur is the one trap. Blur a downscaled copy.

**Typical short chain** (decode + reframe + captions + x264 + audio): about 3
CPU-s per output second on veryfast, about 4.5 on fast, and up to about 8 for
grainy footage with denoise and the `fit` blur. Wall time for a 45 s short on 8
vCPU: about 20 to 30 s. On 2 vCPU: 1 to 2 minutes.

### Railway compute for a month of renders

Railway bills CPU by actual use. A render that burns N CPU-seconds costs the
same on 2 vCPU or 8 vCPU; only wall time changes.

`cost = CPU-seconds x $0.00000772 + GB-seconds x $0.00000386`

| Work | Output seconds | CPU-s/s | CPU-seconds | Cost |
|---|---|---|---|---|
| 150 shorts x 45 s, +20% redos | 8,100 | 3 (veryfast) / 4.5 (fast) / 8 (worst) | 24,300 / 36,450 / 64,800 | $0.19 / $0.28 / $0.50 |
| 4 long-forms x 15 min, 1920x1080, fast | 3,600 | 3.5 / 6 (worst) | 12,600 / 21,600 | $0.10 / $0.17 |
| ffmpeg RAM (~0.5 GB during ~2 h of renders) | | | 0.5 x 7,200 GB-s | $0.01 |
| **Month** | | | | **~$0.30 to $0.45** (worst ~$0.70) |

**Limits that could bite:**

- No run-time limit for a worker process, 100 GB ephemeral disk and 48 GB of
  RAM per service on Hobby, so a 2 GB source plus temp files fits.
- A redeploy sends SIGTERM, then SIGKILL after the draining window
  (`RAILWAY_DEPLOYMENT_DRAINING_SECONDS`), so a render or Claude run in flight
  at deploy time dies. The cut stage's 60-minute lease and retry to `briefed`
  already cover this.
- The Docker build time limit is covered in section 2 and section 8.

### Hardware encoding or a separate worker?

- **No GPUs on Railway**, so NVENC means shipping video to a GPU vendor. An L4
  on Modal is $0.80/h; the whole month of CPU rendering on Railway costs less
  than an hour of that, and NVENC H.264 gives lower quality per bit than x264.
  Not worth it.
- **A separate render service on Railway** doesn't lower the bill (usage
  billing) and adds its own idle RAM (~100 to 150 MB, about $1 to $1.50 a
  month). Its only benefit is isolating CPU spikes from the bot. At this volume,
  run one render at a time in the existing service with `-threads 4` and a
  lower priority (`nice`). Revisit only if cards or uploads lag during renders.
- **Railway serverless (app sleeping)** won't help a worker that holds MySQL
  connections: the docs say open DB connections keep a service awake.

## 4. GPU for the occasional heavy job

### What the jobs need (per month)

| Job | Where it can run | Estimated GPU time on an L4 | Why |
|---|---|---|---|
| WhisperX large-v3 + alignment + pyannote community-1 | GPU | ~20 to 25 min | WhisperX claims 70x realtime (large-v2, batched); pyannote diarization on a GPU is a few percent of real time (not restated on the current model card, so an estimate); plus ~30 s cold start x 17 jobs |
| Active-speaker detection for 16:9 to 9:16 reframing | GPU (or CPU heuristics) | ~15 to 100 min | Depends on whether it runs once per recording at 5 fps face detection with tracking, or per clip window at 25 fps |
| Resemble Enhance on clip audio | GPU | ~15 to 30 min | ~112 min of clip audio at RTF 0.1 to 0.2 |
| Demucs (only when music is under the dialogue) | GPU, or CPU at about realtime | ~5 to 10 min | HDemucs ran 10.7x realtime on a T4 and 1.8x on a Xeon CPU in a published test |
| DeepFilterNet3 | **CPU (Railway)** | 0 | RTF 0.19 on one laptop CPU thread; 112 min of clip audio is ~21 CPU-minutes, about $0.01 |
| Vision frame scoring | **Claude API** | 0 | 150 clips x 4 frames x ~700 tokens (540x960) = 420K tokens, plus ~30K output: Haiku 4.5 ~$0.55, Sonnet 5.5 ~$1.15 per month |

**Total: roughly 55 to 165 GPU-minutes a month.** On Modal an L4 with 4 CPU
cores and 16 GiB costs $0.000222 + 4 x $0.0000131 + 16 x $0.00000222 = $0.000310
per second = **$0.0186 per minute**, so **$1.00 to $3.10 a month**.

### Provider comparison

| Provider | Free allowance | Price for a 24 GB class GPU | Billing | Cold start | From Node | Fit for a few GPU-minutes per video |
|---|---|---|---|---|---|---|
| **Modal** | $30/month on Starter (reportedly $1 at signup, the other $29 once a card is on file); workspace spend limit can cap net charges | L4 $0.000222/s ($0.80/h); T4 $0.59/h; A10 $1.10/h; L40S $1.95/h; A100-80 $2.50/h; H100 $3.95/h; plus CPU $0.0000131/core-s and RAM $0.00000222/GiB-s | per second; idle time before scale-down (default 60 s, 2 s to 20 min) is billed | container boot ~1 s; model load dominates; memory and GPU snapshots cut it to a few seconds | `modal` npm SDK, Node 22+, beta: `modal.functions.fromName(app, fn)`, `.spawn([args])`, `functionCall.get({ timeoutMs })` | **Best.** Free at our volume, per-second, Python-defined jobs, typed Node client |
| RunPod Serverless (flex) | none | 24 GB (L4/A5000/3090) $0.69/h; 4090 $1.10/h; 48 GB $1.22/h; A100 $2.72/h | per second from worker start to stop, incl. cold start and a 5 s default idle | FlashBoot ~2 s typical after the first (~30 s) | REST `/run`, `/runsync`, `/status`, or `runpod-sdk` npm | Good runner-up: ~$0.6 to $2/month, cheapest per second, no free credit |
| Hugging Face ZeroGPU | free account: 5 min/day, may host 2 ZeroGPU Spaces (account over 30 days old); **PRO $9/month**: 40 min/day, 10 Spaces, $2/month credits, overage $1 per 10 min | half an RTX Pro 6000 (48 GB) | daily quota | queue wait; Space may sleep | `@gradio/client` against a Gradio Space | Workable at $0 to $9, but Gradio-only, 60 s default per call, queues, demo-oriented |
| HF Inference Endpoints | none | T4 $0.50/h; L4 $0.80/h; A10G $1.00/h; L40S $1.80/h; A100 $2.50/h | per minute | scale-to-zero returns 503 while it wakes; "a few minutes" | HTTPS | Poor for bursts (minutes-long cold starts) |
| Replicate | none | T4 $0.81/h; L40S $3.51/h; A100-80 $5.04/h | per second; public models bill run time only, private models bill setup + idle | varies by model; a cold public model boots before it runs | `replicate` npm | Easiest for WhisperX (`victor-upmeet/whisperx`, ~$0.046 per typical run on A100); poor for custom models |
| Fal | none | RTX PRO 6000 $2.99/h list; H100 $4.50/h list | per second incl. setup, idle, keep_alive | varies | `@fal-ai/client` | Poor fit: image/video generation focus, no small GPUs, speech prices not published |
| Lightning AI | free credits (sources conflict: 15/month vs a one-time 30) | T4 $0.55/h; L4 $0.79/h | Studio hours | Studio start | not a serverless API | Poor fit |
| Kaggle / Colab | ~30 GPU-h/week (Kaggle); dynamic limits (Colab, 12 h max, interactive use prioritized) | T4 / P100 | n/a | manual | n/a | Prototyping only, not production |

Pattern for any of them: pass R2 presigned GET URLs in and presigned PUT URLs
out, so video never leaves Railway (no Railway egress) and R2 egress is free.
Store the Modal FunctionCall ID in MySQL and poll it from the worker loop.

## 5. Self-hosting versus paying

### Transcription

| Option | Monthly cost at 180 min | Diarization | Notes |
|---|---|---|---|
| **Deepgram nova-3 pre-recorded** (today) | $0.77, from the $200 credit | included | fast, word timings, already built |
| whisper.cpp large-v3-turbo on Railway CPU | ~$0.38 (see math) | none | estimated RTF 0.3 to 0.6 on 8 vCPU, so a 60-min file takes 20 to 35 min |
| + pyannote on Railway CPU | +$0.10 to $0.30 | yes | adds PyTorch to the image (+1.5 to 2 GB) |
| WhisperX on Modal L4 | ~$0.46 usage, $0 cash | yes | large-v3 quality; 1 to 5 min per file |
| Groq whisper-large-v3-turbo | $0.12 ($0.04 per audio hour, 10 s minimum, 100 MB file limit) | none | new vendor |
| Workers AI whisper-large-v3-turbo | $0.09 ($0.0005/min), likely inside 10K free neurons/day | none | same Cloudflare account as R2 |

CPU math: 180 min x RTF 0.45 x 8 vCPU = 648 vCPU-min = 38,880 vCPU-s x
$0.00000772 = $0.30; RAM 2 GB x 4,860 s x $0.00000386 = $0.04; total ~$0.34
to $0.38. The RTF comes from faster-whisper's own CPU benchmark (small model,
int8, 8 threads on an i7-12700K: 13 min of audio in 1m42s, or 51 s batched)
scaled by about 3.5x for turbo's much larger encoder. No trustworthy published
large-v3-turbo CPU number was found; treat it as an estimate.

**Verdict:** keep Deepgram. Self-hosting saves about $0.40 a month and gives up
diarization and speed. Worth changing: the fallback. base.en is a weak fallback
for comedy timing; large-v3-turbo (q5_0, ~550 MB) in the same whisper.cpp
binary is the free upgrade, if a slow fallback is acceptable.

### Open-weight LLMs versus Claude Haiku for comment classification

Assumptions: 450 posts/month (150 shorts x 3 platforms), 10 to 100 comments
each = 4,500 to 45,000 comments. Per comment: ~80 new input tokens, ~60 tokens
of cached shared prompt (a 1,500-token prompt over 25-comment batches), ~20
output tokens.

| Option | Per comment | 4,500/month | 45,000/month |
|---|---|---|---|
| Claude Haiku 4.5, standard | 80 x $1 + 60 x $0.10 + 20 x $5 per MTok = $0.000186 | $0.84 | $8.37 |
| Claude Haiku 4.5, Batch API | $0.000093 | **$0.42** | **$4.19** |
| Claude Sonnet 5.5, Batch API | $0.000186 | $0.84 | $8.37 |
| DeepInfra Qwen3-32B ($0.08 / $0.28) | $0.0000168 | $0.08 | $0.76 |
| DeepInfra Mistral Small 24B ($0.05 / $0.08) | $0.0000086 | $0.04 | $0.39 |
| Groq gpt-oss-20b ($0.075 / $0.30) | $0.0000165 | $0.07 | $0.74 |
| Workers AI Llama 3.1 8B ($0.045 / $0.384) or gpt-oss-20b ($0.20 / $0.30) | $0.000014 to $0.000034 | $0 (inside the free 10K neurons/day, about $0.11/day) | $0 (about $0.02 to $0.05 a day, still inside the free allocation) |
| Self-hosted Qwen3-4B on Railway CPU (llama.cpp) | ~20 to 30 vCPU-s = $0.00015 to $0.00023, plus ~3 GB RAM while loaded (~$0.10/day if resident 8 h) | ~$1 | ~$8 plus RAM |

**Verdict:** Haiku 4.5 on the Batch API, at $0.40 to $4 a month. Misrouting a
sincere believer, a distressed person or a money-intent comment is a kayfabe
incident, and at this volume the quality gap costs more than the dollars. If
Rye wants $0, use Workers AI's free daily allocation as a first pass and send
only uncertain or flagged comments to Haiku, after checking both against a
hand-labeled set. Never self-host an LLM on Railway: RAM is billed while the
model is loaded, and per-comment CPU costs about the same as Haiku.

## 6. Monthly bills

### Common lines

**Railway usage, setup (a):**

| Line | Math | $/month |
|---|---|---|
| App service RAM (Node app ~200 MB + telegram-bot-api ~50 MB) | 0.25 GB x $10 | 2.50 |
| MySQL RAM (Railway template, performance_schema off; staff: ~250 MB) | 0.35 GB x $10 | 3.50 |
| Idle CPU, app + MySQL | 0.03 vCPU x $20 | 0.60 |
| Volumes (MySQL ~0.5 GB, /data ~0.1 GB) | 0.6 GB x $0.15 | 0.09 |
| Renders (section 3a) | see 3a | ~0.40 |
| Agent SDK CLI runs, ingest, misc | ~60 runs x 2 min x 0.3 GB, ~0.2 vCPU | 0.03 |
| Egress: raw to R2 15 GB + renders to R2 9.5 GB + video cards to Telegram 9.5 GB | 34 GB x $0.05 | 1.70 |
| **Usage** | | **~8.80** |
| **Bill (Hobby)** | $5 fee covers the first $5 of usage | **~$8.80** (range $7 to $13) |

Deepgram (Transcribe) and posting APIs pull from R2 presigned URLs, so they add
no Railway egress.

**R2:** storage only. R2 bills the month's average GB. About 24.5 GB lands each
month (15 GB raw + 9.5 GB renders).

- Month 1: average ~12 GB, so (12 - 10) x $0.015 = **$0.03**.
- Month 6 with no lifecycle rule: average ~135 GB, so **$1.87**.
- Month 12 with no lifecycle rule: ~282 GB, so **$4.08**.
- With lifecycle rules (delete `raw/` after 60 days, shorts after 90 days once
  posted, long-forms after 6 months): steady state ~65 GB, so **~$0.80**.

**Claude:** ~$7.25/month (section 2).

**Deepgram:** $0.77/month of usage, $0 cash while the credit lasts.

### (a) Today's stack plus in-house ffmpeg cuts

| Line | $/month |
|---|---|
| Railway (Hobby) | 8.80 |
| R2 | 0.03 (month 1) to ~0.80 (steady, with lifecycle rules) |
| Deepgram | 0 cash (0.77 of credit) |
| Claude (briefs, Redo, lessons) | 7.25 |
| **Total** | **~$16 to $17** (about $7 to $13 of it Railway) |

### (b) = (a) plus a GPU burst provider (reframing, audio, transcripts)

| Line | Math | $/month |
|---|---|---|
| (a) | | 16 to 17 |
| Modal usage (55 to 165 L4-minutes x $0.0186) | $1.00 to $3.10, inside the $30 credit; set the spend limit to $0 | 0 cash |
| Claude vision frame scoring (Haiku 4.5) | 420K image tokens x $1 + ~30K output x $5 per MTok | ~0.55 |
| DeepFilterNet3 and CPU face detection on Railway | ~30 CPU-minutes | ~0.02 |
| Deepgram, if WhisperX replaces it | -0.77 of credit | 0 cash |
| **Total** | | **~$16.50 to $17.50** |

Alternatives for the GPU line: RunPod flex 24 GB at $0.00019/s gives $0.60 to
$2.00 cash. HF PRO gives a flat $9 (total ~$26). Replicate for WhisperX only
is ~$0.50 (~$0.046 per typical run, more for an hour-long file).

### (c) = (b) plus posting

| Posting option | Math | Posting $/month | Total $/month |
|---|---|---|---|
| **Zernio** (formerly Late): accounts 1-2 free, 3-10 at $6 | YouTube + TikTok + Instagram = 3 accounts = 1 x $6 | **6** | **~$22.50 to $23.50** |
| Upload-Post Basic (5 profiles, unlimited uploads) | $16/mo billed yearly ($192 up front) or $24 monthly | 16 to 24 | ~$32.50 to $41.50 |
| Postiz cloud Standard | $23 yearly-billed or $29 monthly | 23 to 29 | ~$39.50 to $46.50 |
| Postiz self-hosted on Railway (app, 2 x Postgres, Redis, Temporal, Elasticsearch) | measured idle ~1.8 GB RAM x $10 = $18; ~0.5 to 0.8 vCPU idle (Temporal long-polls 32 workers) x $20 = $10 to $16; volumes ~$0.30 | ~28 to 34 (template author says ~15 to 25) | ~$32 to $52 |
| Direct platform APIs (YouTube Data API, Instagram Graph API, TikTok Content Posting API) | $0, but TikTok needs an app audit before public posts | 0 | ~$16.50 to $17.50 |

Postiz numbers: GitHub issue gitroomhq/postiz-app #1570 (2026-05-29) measured
postiz ~27% CPU and 672 MiB idle, temporal ~31% CPU, temporal-elasticsearch
330 MiB, postgres ~18% CPU. Another measurement: postiz 927.5 MiB, ES 544.4
MiB, temporal 143.8 MiB, temporal-postgresql 112.4 MiB. The Railway
template's own estimate is "~$15-25/month". Postiz v2.12 and later won't
publish without Temporal.

**New paid spend against Rye's $20 rule:** (b) adds about $0.55 (Claude vision; Modal stays inside its credit); (c) with
Zernio adds $6. Upload-Post monthly, Postiz cloud and self-hosted Postiz all
break the rule once added to the rest, and self-hosted Postiz alone is over it.

## 7. Where each stage should run

| Stage | Run it on | Cost/month | Why |
|---|---|---|---|
| 1 Capture (bot + local Bot API server) | Railway app service | in the ~$9 | as today. Prebuild the botapi and whisper.cpp layers as a public GHCR image in GitHub Actions (public repo: free; private: 2,000 free min/month) and `COPY --from` it, so a Railway build-cache miss never triggers a 25 to 50 min compile |
| Storage | R2 + lifecycle rules | $0.03 to $0.80 | zero egress, ops free at this volume. Delete `raw/` after 60 days, abort incomplete multipart uploads after 7 days |
| 2 Transcribe | Deepgram nova-3 pre-recorded, via presigned URL | $0 cash | diarization included, $200 credit. Fallback: whisper.cpp, upgraded to large-v3-turbo if slow is acceptable |
| 3 Story brain | Claude via Agent SDK: Sonnet 5.5 up to 30 min, Opus 5.5 over | ~$4 | ~$0.20 per 10-min brief, ~$0.60 per 60-min brief |
| 4 Cut and render | ffmpeg on Railway CPU, same service, one at a time | < $1 | x264 veryfast or faster; blur a downscaled copy for `fit` framing |
| 4b Heavy ML (reframe ASD, Resemble Enhance, Demucs, optional WhisperX) | Modal L4, JS SDK spawn and poll, R2 URLs in and out | $0 cash ($1 to $3 of credit) | per-second, $30/month credit, spend limit as a hard cap |
| 4c Noise cleanup | DeepFilterNet3 on Railway CPU | ~$0.01 | real time on one CPU thread |
| 4d Frame scoring | Claude Haiku 4.5 vision | ~$0.55 | no GPU needed |
| 5 Review | Telegram (as today) | in Railway egress | |
| 6 Publish | Zernio API (or the free direct APIs), media pulled from R2 URLs | $6 | cheapest paid option. Self-hosted Postiz costs more than Zernio and adds 5 services to keep alive |
| 7 Community | Claude Haiku 4.5, Batch API | $0.40 to $4 | quality matters for kayfabe routing |
| 8 Analytics | Claude Sonnet 5.5, weekly | ~$0.50 | |
| Plan | stay on Hobby | | Pro ($20) only for longer builds, volumes over 5 GB, or a private registry |

## 8. Risks and gotchas

- **Build time limit.** Undocumented. One staff answer says 20 min on Hobby,
  and the Dockerfile compile is 25 to 50 min on 4 jobs. It has passed once;
  a cache miss can bring it back. Prebuild the layer (section 7).
- **Egress is the second-biggest Railway line.** Every byte the service sends
  to R2, Telegram or a GPU vendor is $0.05/GB. Always hand outside services
  presigned R2 URLs rather than streaming from Railway.
- **MySQL RAM** (~$3 to $4/month) is a fixed cost. Keep the template's
  `--performance_schema=0` and a 128M buffer pool.
- **Railway Buckets aren't cheaper than R2 for us.** Same $0.015/GB-month, no separate
  free tier on Hobby, and uploads from the service still count as egress.
- **Modal credits:** reportedly $1 at signup and the other $29 once a card is
  on file. Set the workspace spend limit so it can never bill beyond credits.
- **Haiku 4.5** is only committed through 2026-10-15. Keep model IDs in env
  vars (already done).
- **Deepgram credit expiry** is unclear. At $0.77/month the paid price is
  trivial anyway.

## Sources (all read 2026-09-28)

Prices and plans:

- Railway pricing: https://railway.com/pricing
- Railway plans and limits: https://docs.railway.com/pricing/plans
- Railway pricing reference (per-minute rates): https://docs.railway.com/reference/pricing
- Railway Buckets billing: https://docs.railway.com/storage-buckets/billing
- Railway right-sizing guide: https://docs.railway.com/guides/right-size-cpu-memory
- Railway serverless (app sleeping): https://docs.railway.com/deployments/serverless
- Railway deployment teardown: https://docs.railway.com/deployments/deployment-teardown
- Railway private registries (Pro only): https://docs.railway.com/guides/private-container-registry
- Railway build timeout, staff answer (2024-09-20): https://station.railway.com/questions/build-time-timeout-7a2e5dfa
- Railway MySQL memory thread: https://station.railway.com/questions/reduce-memory-usage-of-my-sql-db-026c0811
- Railway Metal Gen 2: https://blog.railway.com/p/railway-metal-gen-2
- Railway YABS (2026-09-26): https://www.vpsbenchmarks.com/yabs/railway-2c-1gb-20260925-d37017
- Cloudflare R2 pricing (updated 2026-08-07): https://developers.cloudflare.com/r2/pricing/
- R2 lifecycle rules: https://developers.cloudflare.com/r2/buckets/object-lifecycles/
- Cloudflare Workers AI pricing (updated 2026-09-17): https://developers.cloudflare.com/workers-ai/platform/pricing/
- Deepgram pricing: https://deepgram.com/pricing
- Anthropic pricing: https://platform.claude.com/docs/en/about-claude/pricing
- Anthropic models overview: https://platform.claude.com/docs/en/about-claude/models/overview
- Modal pricing: https://modal.com/pricing
- Modal cold starts: https://modal.com/docs/guide/cold-start
- Modal JS SDK: https://modal.com/docs/sdk/js/latest and https://modal.com/docs/guide/trigger-deployed-functions
- Modal budgets: https://modal.com/docs/guide/budgets
- Modal credit terms (third party): https://aicreditmart.com/ai-credits-providers/modal-free-tier-how-to-get-30-month-in-compute-credits-2026/
- Hugging Face pricing: https://huggingface.co/pricing
- ZeroGPU: https://huggingface.co/docs/hub/spaces-zerogpu
- HF Inference Providers credits: https://huggingface.co/docs/inference-providers/pricing
- HF Inference Endpoints pricing: https://huggingface.co/docs/inference-endpoints/pricing
- HF Inference Endpoints autoscaling: https://huggingface.co/docs/inference-endpoints/en/autoscaling
- Replicate pricing: https://replicate.com/pricing
- Replicate WhisperX: https://replicate.com/victor-upmeet/whisperx
- RunPod pricing: https://www.runpod.io/pricing
- RunPod serverless billing: https://docs.runpod.io/serverless/pricing
- RunPod FlashBoot: https://www.runpod.io/blog/introducing-flashboot-serverless-cold-start
- Fal pricing: https://fal.ai/pricing and https://fal.ai/docs/documentation/serverless/pricing
- Lightning AI pricing (third party, updated 2026-09-21): https://www.usagepricing.com/blueprint/lightning-ai
- Colab FAQ: https://research.google.com/colaboratory/faq.html
- Groq whisper-large-v3-turbo: https://console.groq.com/docs/model/whisper-large-v3-turbo
- Groq prices (third party, updated 2026-08-27): https://www.usagepricing.com/blueprint/groq
- DeepInfra pricing: https://deepinfra.com/pricing
- Zernio pricing: https://zernio.com/pricing and https://docs.zernio.com/pricing
- Upload-Post pricing: https://www.upload-post.com/llms-full.txt
- Postiz cloud pricing: https://postiz.com/pricing
- Postiz docker compose: https://github.com/gitroomhq/postiz-docker-compose
- Postiz idle usage issue #1570: https://github.com/gitroomhq/postiz-app/issues/1570
- Postiz Railway template: https://railway.com/deploy/postiz-self-hosted-social-scheduler-30-platforms--postiz-scheduler
- Ayrshare pricing (third party): https://www.blotato.com/blog/ayrshare-pricing
- GitHub Actions billing: https://docs.github.com/en/billing/concepts/product-billing/github-actions

Speeds:

- faster-whisper benchmarks: https://github.com/SYSTRAN/faster-whisper
- WhisperX: https://github.com/m-bain/whisperX
- pyannote community-1: https://huggingface.co/pyannote/speaker-diarization-community-1
- DeepFilterNet paper (RTF 0.19): https://arxiv.org/abs/2305.08227
- x264 benchmark reference: https://github.com/cmoore1776/x264-benchmark
- Local measurements: `compute-scripts/x264bench.ps1`, `compute-scripts/x264bench-light.ps1`, `compute-scripts/x264.tsv`, `compute-scripts/prompt-size.mjs`

Housekeeping: `compute-scripts/` also holds about 320 MB of benchmark video
(`src_*.mp4`, `o_*.mp4`, `l_*.mp4`) that can be deleted.
