# Clip mining for Divine Union Studio: research notes

Date: 2026-09-28. Track: finding the best bits at scale (one 30-60 min raw
video to dozens of shorts plus a long-form cut). Everything below was checked
against live sources today: GitHub metadata via `gh api` (stars, license, last
commit on the default branch, latest release), vendor pricing pages, papers.
Where a number could not be verified it is marked **(estimate)**.

Context that shaped the verdicts (read from the repo, not changed):

- `stations/03-story-brain/prompt.ts` renders every utterance plus every word
  as `word@12.34` for recordings up to 30 min (`LONG_RECORDING_SEC = 1800`);
  longer recordings get utterance lines only, so the model loses word timing
  (and therefore pause information) exactly on the long Riverside files.
- `shared/agent.ts` wraps the Claude Agent SDK `query()` with a custom system
  prompt, `outputFormat: json_schema`, `maxTurns`, `maxBudgetUsd`, a daily
  budget check and a per-run log. Story brain caps: 12 turns, $2.00.
- Deepgram call uses `punctuate, smart_format, utterances, diarize`; not
  `filler_words` (so "uh"/"um" are stripped).
- Dockerfile builds whisper.cpp **v1.7.6** with **base.en** as the fallback
  (current upstream is v1.9.4, 2026-09-11).
- Plan v2 (docs/plans/2026-09-28-v2-cut-and-learn.md) already has
  `keep_pauses`, feedback rows, and a lessons distiller. The mining design
  below plugs into that without contract changes except optional fields.

---

## 0. Ranked recommendations

### Adopt now

| # | What | License | Cost | CPU | Status | Integration note |
|---|---|---|---|---|---|---|
| 1 | **Multi-pass mining** in the story brain: annotated transcript with sentence IDs, chunked candidate generation with overlap, code-side merge/dedupe, batched rubric judge, premise-aware MMR selection, blind "stranger test", code-side boundary snap | ours | ~$0.65 per 60-min recording on Sonnet 5, ~$1.60 on Opus 5 (estimate, see 3.7) | none | n/a | Each pass is one `runAgent` call with its own `purpose`, caps and JSON schema; the brief keeps its current shape |
| 2 | **Timing features from Deepgram words** (pause after a line, partner response latency, speech rate, overlaps), with `filler_words=true` | ours | $0 (filler words are free on Nova-3) | trivial | n/a | Pure TS in `prompt.ts`: replace `word@time` dumps with sentence lines plus inline `<pause 2.1s>` / `<B answers after 1.8s>` markers; cuts prompt tokens ~3x and restores timing for >30 min files |
| 3 | **ffmpeg-only signals**: `ebur128` momentary loudness, `silencedetect`, `scdet` shot changes, `signalstats` YDIF motion energy | LGPL/GPL ffmpeg already in image | $0 | a few CPU-minutes per hour of 1080p (estimate) | ffmpeg 5.1 has all four (scdet since 4.3, freezedetect 4.2, signalstats 2.3) | Spawn with argv, parse `metadata=print:file=-`; per-second arrays stored next to the transcript; used as tie-breakers and to protect pauses, not as the primary picker |
| 4 | **Borrow the patterns (not code) of cutawan and publikclip** | cutawan MIT (TS), publikclip AGPL | $0 | n/a | both active Sept 2026 | cutawan: plain seconds, sentence-snap rules, separate ending/opening refinement prompts, overlap dedupe. publikclip: auditable subscores, judge never sees the evidence it is checked against |
| 5 | **Keep Deepgram Nova-3** as primary ASR | commercial API | $0.0043/min = $0.26/h, diarization included, $200 free credit | none | current | Add `filler_words=true`; optionally `utt_split` tuned |

### Later (after a measured spike)

| # | What | License | Cost | CPU | Status | Integration note |
|---|---|---|---|---|---|---|
| 6 | **Laughter / audio-event channel** via `sherpa-onnx-node` (CED or Zipformer AudioSet tagger on 1-2 s windows) | Apache-2.0 (npm 1.13.8, 2026-09-10) | $0 | RTF ~0.03 per clip on CPU (10 s in ~0.3 s) | very active | Use for corpse flags (kayfabe risk), partner reactions, blooper bin. Do **not** copy publikclip's "no laugh -> discount funniness" rule: with no audience it would punish every deadpan bit |
| 7 | **ElevenLabs Scribe v2** as an A/B against Deepgram | commercial API | $0.22/h batch; AA-WER 2.2% vs Nova-3 5.2% | none | current | Emits `(laughter)` as `audio_event` words plus `spacing` tokens; `source_url` (HTTPS, <2 GB) takes an R2 presigned URL; `use_multi_channel` up to 5 channels |
| 8 | **Gemini Flash-Lite audio+video second opinion** on the top ~30 candidates (or the whole hour) | commercial API | ~$0.02-0.05 per recording for 30 x 30 s snippets; ~$0.06-0.12 per hour of footage at low media resolution | none | current | Only model family here that "hears" delivery and "sees" gags in one call; run as a separate judge whose votes are logged, not trusted blindly |
| 9 | **Claude frames for finalists** (4 frames per clip at 448x252 = 144 visual tokens each) | n/a | ~$0.05 per recording on Sonnet 5 | ffmpeg frame grabs | current | Checks visual payoff, framing, props, corpsing; stays inside the existing Anthropic key |
| 10 | **Learned re-ranker** from Rye's Approve/Redo/Kill rows (logistic regression over rubric subscores + timing features) | ours | $0 | trivial | n/a | After ~150-200 verdicts; before that, verdicts go in as few-shot exemplars (plan E10). Later calibrate to within-account view rank at ~48 h |
| 11 | **Riverside multitrack export** (one speaker per channel) | n/a | $0 | trivial | n/a | Deepgram `multichannel` or Scribe `use_multi_channel`: exact speaker attribution and a clean "partner reacted" signal from the non-speaking track |
| 12 | **Fallback ASR upgrade**: Parakeet TDT 0.6B v2/v3 via sherpa-onnx-node, or whisper.cpp v1.9.4 large-v3-turbo q5_0 with `--vad` | Parakeet CC-BY-4.0; whisper.cpp MIT | $0 | Parakeet ~30x real time on a desktop i7 (RTF 0.033); turbo roughly real time on 8 shared vCPU | active | Replaces base.en; Parakeet keeps the fallback fast enough to be a real backup |

### Never (or not for this show)

- **ClipsAI**: last commit 2024-01-17 (abandoned); TextTiling over RoBERTa
  embeddings finds topic segments of 15-900 s, not jokes.
- **ShortGPT**: faceless-video generator (TTS + stock footage), not a clip
  miner; last commit 2025-02-10.
- **AGPL/GPL clippers as dependencies** (SupoClip, publikclip, podcli,
  clips-studio, hotclip are AGPL-3.0; ViralCutter is GPL-3.0): ideas only.
- **auto-editor for shorts**: loudness/motion silence cutting deletes the
  pauses that are the joke. Our planned `pace` + `keep_pauses` already covers
  dead-air trimming with a deadpan exception.
- **Self-hosted Whisper/WhisperX + pyannote on Railway CPU as the primary**:
  roughly the same money as Deepgram once CPU time is billed, 30-120 min of
  wall time per hour of audio, and Whisper hallucinates more in long silences.
- **Non-commercial weights**: CrisperWhisper (Nyra non-commercial license),
  Omine LaughterSegmentation (research-only weights), openSMILE (commercial
  license required), OpenFace 2 (non-commercial, last commit 2021).
- **QVHighlights-style moment retrieval models** (Moment-DETR, UniVTG,
  Lighthouse zoo): query-conditioned, trained on vlog/news footage, no humor
  signal, GPU-oriented features.
- **Local VLMs on Railway CPU** (Qwen3-VL / Qwen3.5 2-4B, SmolVLM2,
  LLaVA-Video): multi-GB image, seconds per frame, weakest humor judgment of
  the options; Gemini Flash-Lite or Claude frames cost cents instead.
- **OpusClip / virality-score SaaS**: API only on the Business plan (sales),
  Pro is $29/mo; generic virality scoring is the failure mode we are avoiding.

---

## 1. Open-source "OpusClip-style" clip finders

Metadata pulled with `gh api` on 2026-09-28. "Last commit" is the newest
commit on the default branch.

| Repo | Stars | License | Last commit / release | Approach | Languages | CPU feasibility | Notes |
|---|---|---|---|---|---|---|---|
| zhouxiaoka/autoclip | 9,018 | MIT | 2026-09-28 / v1.4.0 (2026-09-27) | LLM over SRT: 30-min chunks -> outline (topics) -> timeline (start/end) -> batch scoring per chunk -> titles -> topic clustering into collections -> ffmpeg | Chinese first; EN/JA/KO/ES/PT/RU/FR | Yes (LLM is remote or Ollama; Whisper for ASR) | Entertainment prompt targets **3-8 minute** topic segments ("setup, burst, reaction"), Bilibili-style; not joke-level shorts |
| modelscope/FunClip | 6,352 | MIT (models mostly Apache-2.0) | 2026-09-16 / v2.2.1 (2026-09-01); first versioned release v2.1.0 on 2026-07-24 | ASR (Paraformer, Fun-ASR-Nano, SenseVoice, MOSS diarize) then LLM reads SRT and returns `N. [start-end] text`; CAM++ speaker clipping; optional TwelveLabs Pegasus (paid) for visual | zh first; EN via Fun-ASR-Nano / SenseVoice / EN Paraformer | Yes; GGUF/llama.cpp runtime for CPU ASR | Gradio UI; SenseVoice path gives emotion + laughter/applause tags per segment |
| WyattBlue/auto-editor | 5,379 | Unlicense | 2026-09-19 / 31.6.0 (2026-09-06); now written in Nim | Cuts by audio loudness threshold or motion threshold, with margins; exports Premiere/Resolve/FCP/Kdenlive XML or clip sequences | n/a | Yes | Not a clip finder. Silence removal is harmful for deadpan |
| Anil-matcha/AI-Youtube-Shorts-Generator (formerly SamurAIGPT) | 5,159 | MIT | 2026-09-17 / no releases | Whisper (MuAPI hosted by default, or local faster-whisper) + LLM ranking 0-100 on "hooks, emotional peaks, opinion bombs, revelation moments, conflict, quotable lines, story peaks, practical value"; OpenCV face-tracked crop | EN mainly | Local mode yes | Videos over 30 min auto-chunk into **20-minute overlapping segments**; overlaps >50% collapse to the higher score; default 3 clips; default path depends on paid MuAPI |
| RayVentura/ShortGPT | 7,991 | MIT | **2025-02-10** / v0.3.0 | Content automation: scripts, TTS, stock footage, dubbing | many (EdgeTTS) | Yes | Not clip mining; stale 19 months |
| FujiwaraChoki/supoclip | 1,239 | **AGPL-3.0** | 2026-09-23 | AssemblyAI word timestamps + LLM (default Gemini 3 Flash; Anthropic/OpenAI/Ollama) picks 3-7 segments; hook/engagement/value/shareability scores; face-centered crop | EN | Yes (Docker) | Hosted SaaS exists |
| RafaelGodoyEbert/ViralCutter | 412 | **GPL-3.0** | 2026-09-10 | WhisperX + Gemini/GPT/local GGUF picks hooks and engaging moments; face tracking, split screen | PT/EN | "NVIDIA GPU strongly recommended" | |
| SamurAIGPT/Clip-Anything | 300 | MIT | 2026-07-21 | Frame-level multimodal prompting (GPT-4V + Whisper) | EN | Remote models | README steers to paid Vadoo/muapi API |
| ClipsAI/clipsai | 543 | MIT | **2024-01-17** / none | WhisperX + pyannote; ClipFinder = TextTiling over `all-roberta-large-v1` sentence embeddings, clips 15-900 s; speaker-aware resize | EN | Yes | **Abandoned**; topic segmentation, no humor |
| Blueturboguy07/publikclip | 64 | **AGPL-3.0** | 2026-09-28 / v0.2.3; created 2026-08-12 | Free "interest curve" (1 s grid) as a cost gate, then 15-75 s windows, then 2-3 small LLM calls; laughter = jrgillick + PANNs fusion; auditable subscores; cross-validation multipliers | EN | Yes, all models local | Best documented signal fusion found; see 2.6 |
| JeremySNR/cutawan (formerly clip-forge) | 27 | MIT | 2026-09-25 / v0.13.0; created 2026-07 | **TypeScript/Electron**. LLM picks ~1 clip per source minute (4-40), rubric 0-99, separate ending and opening refinement prompts, overlap dedupe; beta "editorial ranking" with anchored 0-4 rubric and 4 frames per candidate | EN | Yes (local whisper, ONNX YuNet + LR-ASD + Silero VAD in Node) | Closest stack to ours; see 3.4 |
| nmbrthirteen/podcli | 75 | AGPL-3.0 | 2026-09-13 / v2.7.34 | Claude via 26 MCP tools; "audio energy and laughter detection"; knowledge base for show voice; episode DB so it stops re-suggesting published moments | EN | Yes | Good idea to copy: "never re-suggest a moment already published" |
| xixihhhh/hotclip | 264 | AGPL-3.0 | 2026-09-23 / v0.32.0 | TypeScript; livestream clipping using danmaku (chat) heat + LLM golden-line finder | zh | Yes | Chat heat has no analog for us |
| ColinGPT9/clips-studio | 66 | AGPL-3.0 | 2026-09-28 / v1.2.0 | Local stream/video clipper | EN | Yes | |
| fralapo/clippyme | 47 | MIT | 2026-09-28; created 2026-04 | Gemini viral-moment detection, active-speaker reframing | EN | Yes | |
| Shaarav4795/ClippedAI | 211 | NOASSERTION | 2026-09-04 | LLM shorts generator | EN | | Unclear license |
| anju2246/azelia-clips | 3 | MIT | 2026-08-01 / v0.2.0 | Whisper -> Claude multi-agent Finder -> Critic -> Ranker -> MTCNN face tracking | EN | GPU recommended for Whisper | Tiny project; the three-role pattern is the interesting part |
| tryvinci/vinci-clips | 153 | NOASSERTION | 2025-09-17 | TS platform | EN | | Stale 12 months |
| Andreaswt/ai-podcast-clipper-saas | 189 | MIT | 2025-05-22 | TS tutorial SaaS | EN | GPU (Modal) | Stale |
| opus-pro/opus-skills, opusclip-mcp | 17 / 7 | MIT | 2026-09 | Official agent skill / MCP wrapper around the **paid** OpusClip API | | | API needs Business plan |

What they actually do, in one line each:

- **Transcript-only LLM pickers** dominate (AutoClip, AI-Youtube-Shorts,
  SupoClip, ViralCutter, FunClip, cutawan, azelia). Differences are in
  chunking, the rubric, and boundary repair.
- **Signal-gated pickers** (publikclip, podcli) run cheap local detectors
  first (energy, laughter, turns, scenes) and only send the top windows to
  an LLM.
- **Visual-first pickers** (Clip-Anything, FunClip+Pegasus, OpusClip
  ClipAnything) lean on hosted multimodal models.
- None of them models deadpan. Every rubric rewards "high arousal" (cutawan
  cites Berger and Milkman 2012), energy peaks, or audience laughter. For a
  show where the characters never wink and silence is the punchline, those
  priors point the wrong way; our rubric has to be our own.

Quality reports: no independent head-to-head evaluation of these repos
exists. cutawan's own docs say it plainly: "Independent human ratings have
not been collected." publikclip calibrates against Instagram views only
after 20 linked outcomes. Treat every claimed "virality score" as
unvalidated.

Production reference points:

- **OpusClip ClipAnything** (per third-party 2026 reviews, not the vendor
  page): multimodal (visual cues, audio sentiment, facial expressions,
  narrative) with a 0-100 virality score trained on engagement data;
  Starter $15/mo for 150 source minutes, Pro $29/mo; API on Business only
  (matches the repo's plan doc).
- **Riverside Magic Clips** (per third-party 2026 reviews): on every
  Riverside plan (1 set per recording on Free/Starter, 3 on Pro, 5 on
  Business), no credits used. A free manual baseline Rye can compare our
  picks against.
- **Spotify podcast previews** (arXiv 2505.23908, 2025): replaced
  feature-engineered expert models with one Gemini 1.5 Pro call over
  timestamped sentences plus episode metadata, structured reasoning and
  few-shot examples; post-processing trims to the last complete sentence;
  +4.6% engagement with previews and 5x processing efficiency; won 81% of
  human comparisons including ties.

---

## 2. Signals beyond the transcript

### 2.1 What the deadpan format changes

- The show has no audience track on most uploads. Audience-laughter
  detectors (the backbone of StandUp4AI and publikclip) mostly fire on
  **corpsing** (a performer breaking) or off-camera crew. That is still
  valuable: corpse = kayfabe risk flag and blooper-reel material, which the
  prompt already treats as a separate laugh type.
- TIC-TALK (arXiv 2603.21803, March 2026; 90 stand-up specials): pose
  kinetic energy **negatively** predicts laughter rate (r = -0.75, N = 24),
  a "stillness before punchline" pattern; close-ups correlate positively
  (r = +0.28). Motion energy is therefore not a "find the funny" signal for
  a deadpan show; at most it marks deliberate stillness.
- LLMs alone are weak at picking punchlines from text: best models scored
  at most 51% on a stand-up punchline-extraction metric vs humans at 41%
  (arXiv 2504.09049). Humor detection is noisy for everyone; overgenerate
  and let Rye's verdicts teach the ranker.
- v-HUB (arXiv 2509.25773): multimodal LLMs struggle with visual-only
  humor; adding audio helps. Supports the "audio-aware second opinion"
  idea in 4.
- Whisper hallucinates more for speakers with long non-vocal stretches
  (Careless Whisper, arXiv 2402.08021: ~1% of transcriptions had fully
  invented phrases, concentrated in audio with longer pauses). A deadpan
  show is exactly that audio; another reason not to make Whisper primary.

### 2.2 Timing and prosody (cheapest, highest value for deadpan)

From Deepgram word timestamps alone (no new dependency):

- `gap_after`: silence after each sentence's last word (the deadpan beat).
- `response_latency`: time between speaker A's last word and speaker B's
  first word (the partner's reaction beat; a long latency after an absurd
  claim is often the laugh).
- `overlap`: B starts before A ends (interruptions, escalation).
- `rate`: words per second per sentence vs the speaker's median (sudden
  slow-down on a claim).
- `filler_words=true` so "uh/um" remain as timing evidence (Deepgram strips
  them by default; filler words are supported on Nova-3 pre-recorded).
- Deepgram's `utt_split` default is 0.8 s; utterance boundaries already mark
  pauses above that.

From ffmpeg 5.1 (already in the image):

```
# momentary loudness every 100 ms (LUFS) -> energy curve
ffmpeg -i in.mp4 -map 0:a:0 -af ebur128=metadata=1,ametadata=print:key=lavfi.r128.M:file=- -f null -
# silence spans
ffmpeg -i in.mp4 -map 0:a:0 -af silencedetect=noise=-35dB:d=0.6 -f null -
# shot changes (scene score); sc_pass=1 passes only scene-change frames on
ffmpeg -i in.mp4 -map 0:v:0 -vf scdet=threshold=10:sc_pass=1,metadata=print:file=- -f null -
# motion energy proxy: mean luma diff between sampled frames
ffmpeg -i in.mp4 -map 0:v:0 -vf fps=4,scale=160:-2,signalstats,metadata=print:key=lavfi.signalstats.YDIF:file=- -f null -
```

Pitch: not worth adding. Deadpan is monotone by design; the useful prosody
is timing and loudness. Parselmouth is GPL-3.0 (Python) and openSMILE needs
a commercial license, so neither fits.

### 2.3 Laughter and audio events

| Option | License | Last activity | CPU | Node path | Notes |
|---|---|---|---|---|---|
| sherpa-onnx audio tagging (Zipformer small AudioSet, CED mini/tiny) | Apache-2.0 | v1.13.8, 2026-09-10 | Zipformer: 10 s clip in ~0.3 s (RTF ~0.03); int8 model 26 MB | `sherpa-onnx-node` (prebuilt linux-x64); examples `test_audio_tagging_zipformer.js`, `test_audio_tagging_ced.js` | Clip-level top-K tags; run on 1-2 s hops for a timeline. Same package also does VAD, diarization, Parakeet/SenseVoice ASR |
| SenseVoice-Small (via sherpa-onnx or FunASR) | code MIT; weights FunASR model license (commercial OK with terms) | 2026-09 | "15x faster than Whisper-Large" | sherpa-onnx results expose `lang`, `emotion`, `event` | Per-segment laughter/applause/BGM/cough tags + 7 emotions; 5 languages (zh, yue, en, ja, ko) |
| PANNs Cnn14 (DecisionLevelMax, frame-level) | MIT | last commit 2021-07 (frozen) | fine; publikclip chunks 30 s with 1 s overlap | ONNX export + onnxruntime-node | publikclip measured on a 2 h two-host comedy podcast: laughter posterior tops out ~0.30; used enter 0.10 / stay 0.05 |
| EfficientAT (mn10_as 4.9M params, mAP 0.471; mn40_as mAP 0.484) | MIT | 2024-11 | very light | ONNX export | Tagging only, no frame-level SED output |
| YAMNet (MobileNetV1, 521 classes) | Apache-2.0 | tensorflow/models | very light | TF.js | README: needs Keras 2, "incompatible with Keras 3 (TF 2.16 default)" |
| AST | BSD-3 | 2023-05 | heavy | | Stale |
| jrgillick/laughter-detection | MIT | **2021-08** | ok | Python only (PyTorch 1.3, librosa 0.8) | Best specialist for conversational laughter historically; unmaintained |
| Omine LaughterSegmentation (Interspeech 2024) | code MIT, **weights research-only** | 2024-09 | 1.26 GB weights | | Not usable commercially |
| Whisper-AT | BSD-2 | 2024-02 | Whisper cost | Python | Used by TIC-TALK for laughter at 0.8 s resolution; stale |
| MultiLinguahah (arXiv 2605.06309, May 2026) | paper | | | | Unsupervised laughter segmentation (BYOL-A + Isolation Forest); beats SOTA outside English; no code link found |
| ElevenLabs Scribe v2 | commercial | current | hosted | REST | `tag_audio_events` returns `(laughter)` etc. as `audio_event` words with timestamps; $0.22/h |

Verdict for us: laughter is a **flag and a bonus**, not the primary signal.
Cheapest path inside our stack is either Scribe v2 (events come with the
transcript) or sherpa-onnx-node tagging over the audio already extracted
for ASR.

### 2.4 Speaker-turn dynamics

Available from Deepgram diarization today: turn rate per window, response
latency, overlap, monologue length, who has the last word. publikclip weights
"turns" at 0.10 of its curve (speaker changes in a 15 s window). For a
couple act, "escalation" often looks like a rising turn rate with flat
loudness; "silence" looks like a long response latency. Riverside
multitrack export would make turns exact and expose the non-speaking
partner's audible reactions on their own channel.

### 2.5 Faces, motion, shots

- **Shot detection**: PySceneDetect (BSD-3, v0.7.1 2026-07, active),
  TransNetV2 (MIT, last commit 2021), ffmpeg `scdet`. A phone single-shot
  has none; a Riverside export has layout switches. Use `scdet` only to
  avoid cutting a clip start 0.2 s before a layout switch.
- **Faces/expressions**: MediaPipe Face Landmarker blendshapes (Apache-2.0,
  v1.0.0 2026-07; Python or browser WASM, awkward in Node), DeepFace (MIT,
  Python), py-feat (license unclear), OpenFace 2 (non-commercial, stale).
  In Node, onnxruntime-node (MIT, v1.30.0) with YuNet face detection is
  proven by cutawan. Only worth it for **corpse detection** (smile during a
  deadpan claim) on finalist windows; later.
- **Motion energy**: `signalstats` YDIF per sampled frame is free. Given
  TIC-TALK's stillness finding, use it to spot physical business (a prop,
  a walk-off) rather than to rank.

### 2.6 How others combine signals with an LLM

1. **Gate, then judge** (publikclip). Weighted interest curve on a 1 s grid:
   heatmap 0.30, energy dynamics 0.25, events 0.18 (laugh/gasp/applause
   with a +-2 s halo), turns 0.10, arousal 0.09, scenes 0.05, lexical 0.03.
   Peaks at least 20 s apart grow into 15-75 s windows (target 42 s),
   snapped to sentence boundaries within 6 s preferring post-pause
   boundaries, IOU dedupe at 0.55, about 35 candidates, then 2-3 small LLM
   calls. Cross-validation multipliers after the LLM: funniness x0.55 if no
   laugh within +-3 s; x1.25 if two detectors confirm; shock x0.6 if
   arousal is flat; bait phrases x0.85 each (floor 0.6). Every adjustment
   is recorded on the clip. Key design rule: "the LLM never sees the
   heatmap or arousal numbers it will later be checked against."
2. **Inline tags** (cutawan). Energy computed per sentence and printed as
   `[delivery: energetic]` / `[delivery: subdued]` on the top/bottom 20% of
   lines; the rubric tells the model how to weigh them.
3. **Transcript with events** (Scribe `(laughter)`, SenseVoice
   `<|Laughter|>`/emotion tags, podcli energy + laughter).
4. **Research pipelines** (TIC-TALK): BERTopic 60 s segments, Whisper-AT
   laughter at 0.8 s, YOLOv8 shot class and pose at 1 fps.

For deadpan, invert the usual priors: corroborate "silence" jokes with
**measured silence** (gap after the claim, partner latency) instead of
laughter, and treat laughter near a claim as a corpse flag.

---

## 3. Dozens of good clips from 60 minutes without blowing context or budget

### 3.1 Is context the problem?

Not for size. A 60-minute, 1-3 speaker recording is roughly 9-15k words;
as sentence lines that is ~15-25k tokens, well inside a 1M-token window.
The current format (`word@12.34` for every word) roughly triples that,
which is why it is switched off above 30 minutes. The real problems are:

- **Recall of exhaustive enumeration**: "find all the funny moments" over a
  long context degrades toward the middle ("Lost in the Middle", arXiv
  2307.03172: performance is highest when relevant information is at the
  start or end and drops in the middle).
- **Output length**: dozens of clips with hooks, captions, titles and flags
  is a long structured output from one call; one malformed field fails the
  whole brief.
- **Judgment quality**: one pass both finds and grades; separating finding
  (recall) from judging (precision) is what every mature pipeline does.

Spotify shows single-call long-context works when you want *one* preview;
for *dozens* of clips, split recall and precision.

### 3.2 Transcript format the model should see

Sentence lines with stable IDs, plain seconds, speaker, and only the timing
markers that matter:

```
S041 [612.4-615.9] A: We have been married eleven thousand one hundred eleven times.  <pause 2.3s>
S042 [618.2-619.0] B: Twelve.  <after 2.3s>
S043 [619.0-621.7] A: She counts the one in Atlantis. It was a long weekend.  <laugh:B 0.6s>
```

- Output uses **sentence IDs** (start_id, punch_id, end_id), not times.
  PodReels and Spotify both map sentence IDs/timestamps back in code;
  cutawan found "5:30"-style stamps get misread on long videos, so plain
  seconds are shown for context but IDs are what the model returns.
- Code resolves IDs to word times, applies pre-roll/post-roll, snaps, and
  converts the pause markers inside the window into `keep_pauses`.

### 3.3 Proposed pipeline (fits `runAgent`, each pass capped)

```
Pass 0  signals (code)      words + ffmpeg (+ optional events) -> annotated sentences
Pass 1  mine (LLM, map)     8-10 min chunks, 90-120 s overlap, cached canon prefix,
                            "episode so far" 5-line summary -> 8-15 candidates/chunk
Pass 2  merge (code)        IDs -> times; overlap-zone duplicates merged (IoU > 0.5);
                            candidates carry a short premise slug from the model
Pass 3  judge (LLM)         batches of 6-8, verbatim window text +-2 sentences context,
                            anchored 0-4 deadpan rubric, titles/prior scores withheld,
                            order shuffled; Rye's recent verdicts as exemplars
Pass 4  select (code)       score + evidence -> MMR (premise or embedding similarity),
                            quotas (<=2 per premise, spread across the recording)
Pass 5  stranger test (LLM) clip text only, no context: "state the joke in one line,
                            list anything that needs outside context" -> extend or drop
Pass 6  boundaries (code)   start on hook sentence; end = punch end + min(gap, 1.5 s)
                            so the deadpan beat stays; keep_pauses from markers
Pass 7  package (LLM)       hooks/captions/titles for the survivors (existing brief)
```

Chunking details:

- 8-10 minute chunks keep each call's input small enough for full word-level
  timing detail if wanted, and put every part of the recording near the
  start or end of some context.
- 90-120 s overlap catches setups that cross a boundary. AI-Youtube-Shorts
  uses 20-minute overlapping chunks for >30 min videos; AutoClip uses
  ~30-minute chunks without overlap and merges outlines afterwards.
- Callbacks: give each chunk call a rolling 5-line "bits so far" summary
  (premises and their first sentence IDs) so a callback 40 minutes later can
  cite the setup ID; the merge pass then offers a "setup + callback" pair
  as a compilation clip.

Candidate schema (per chunk, strict JSON):

```json
{ "start_id": "S041", "punch_id": "S043", "end_id": "S043",
  "setup_ids": ["S012"],               // outside the window, if the joke needs it
  "premise": "atlantis-marriage-count",
  "laugh_type": "deadpan|escalation|silence|corpse|callback",
  "why": "one line",
  "standalone": "yes|needs_setup|no",
  "kayfabe_flags": ["health_claim"] }
```

Overgenerate on purpose (target ~1 candidate per 1-2 source minutes before
judging; cutawan targets 1 per minute, capped at 40).

### 3.4 Judge rubric for deadpan (anchored, 0-4 each)

Anchored small scales beat 0-100 vibes (cutawan's editorial beta moved from
0-99 to anchored 0-4 with weights). Proposed dimensions, weights to tune
from Rye's verdicts:

| Dimension | 0 | 4 |
|---|---|---|
| Stranger clarity | needs the episode to make sense | a cold viewer gets it in one watch |
| Hook (first 3 s) | throat-clearing, setup | an absurd claim stated as fact |
| Payoff lands at the end | ends on explanation or mid-thought | ends one beat after the line or the silence |
| Deadpan integrity | performer winks or explains | total sincerity, no break |
| Escalation / surprise | flat | the claim gets bigger with no change in tone |
| Rewatch / quotability | nothing to repeat | a line people will quote |

Hard gates (not scores): kayfabe triggers (existing flags), corpse (route
to blooper bin unless Rye wants it), "needs_setup" with no setup attached.

Judge hygiene, from the evidence:

- Withhold generated titles, previous scores and the discovery route from
  the judge (cutawan) so it does not anchor.
- Keep the judge independent of the evidence it is checked against
  (publikclip): the judge sees the text and pause markers; loudness and
  laughter are applied afterwards as recorded adjustments.
- Position bias: LLM judges favor positions and longer answers (MT-Bench,
  arXiv 2306.05685). Shuffle candidate order per batch; for the top ~10,
  run a second shuffled pass and average; treat order-dependent verdicts
  as ties.
- If a full ordering is needed across many batches, use listwise ranking
  with a sliding window (RankGPT, arXiv 2304.09542) or pairwise comparisons
  (PRP, arXiv 2306.17563) on the finalists only.
- Rubric-based judges favor score options by their position in the rubric
  list, and criterion order shifts scores (arXiv 2602.02219); randomly
  permuting option order reduces it. Keep the rubric short, fixed per run,
  and consider permuting option order between the two judge passes.

### 3.5 Dedupe and diversity

- Time overlap: every project does it. Thresholds seen: >50% overlap keep
  higher (AI-Youtube-Shorts), 40% of the shorter clip (cutawan), IoU 0.55
  (publikclip), IOU spans (AutoClip). Compare **retained footage** after
  tightening, not the outer window (cutawan's lesson).
- Same bit told twice (common in improvised couple scenes): cutawan runs a
  separate "repeated idea" LLM call; cheaper for us is the `premise` slug
  from Pass 1 plus a cap of 2 clips per premise.
- MMR (Carbonell and Goldstein 1998): greedy pick maximizing
  `lambda * score - (1 - lambda) * max_sim(selected)` with lambda ~0.7.
  Similarity can be premise equality, or cosine over local sentence
  embeddings (`@huggingface/transformers` 4.3.0, Apache-2.0, runs in Node on
  CPU). For ~60 candidates the compute is negligible.
- Spread quota: at most N clips from any 10-minute stretch, so one hot
  scene does not eat the week.
- podcli's rule is worth copying: check candidates against already
  published/approved clips (we have the feedback table) and never
  re-suggest a moment already shipped.

### 3.6 Keeping clips self-contained (setup + payoff)

- Prompt rule used by cutawan and Spotify: start and end on complete
  thoughts; "comedy lands on the punchline"; never end on setup.
- Separate refinement calls for endings and openings (cutawan): the model
  picks among tagged sentence end times; bounded moves (end +45/-20 s,
  start +20 s); pre-roll 0.25 s, post-roll 0.6 s; snap radius 2.5 s.
- Deadpan-specific: the end boundary must include the silence after the
  line. Make it code, not model judgment: end = punch end + min(gap_after,
  1.5 s), and put that span in `keep_pauses`.
- Blind stranger test (Pass 5): a cheap call that sees only the clip text
  and must explain the joke in one line and list references it cannot
  resolve ("she", "the Atlantis thing"). Unresolvable reference -> extend the
  start to the setup sentence if within the length cap, else drop or mark
  `needs_setup` for a two-part edit.

### 3.7 Cost math (Claude, current list prices)

Prices from the claude-api skill (cached 2026-06-24): Opus 5 $5/$25 per
MTok, Opus 5.5 $4/$20, Sonnet 5 $2/$10, Haiku 4.5 $1/$5; cache reads ~0.1x;
Batches 50% off. Visual tokens = ceil(w/28) x ceil(h/28).

Per 60-minute recording, **estimate**:

| Pass | Calls | Input (effective) | Output | Sonnet 5 | Opus 5 |
|---|---|---|---|---|---|
| Mine | 7 chunks | ~53k (8k canon prefix: one cache write at 1.25x, six reads at 0.1x; ~5.5k chunk each) | ~17k | ~$0.28 | ~$0.70 |
| Judge | ~8 batches | ~40k | ~8k | ~$0.16 | ~$0.40 |
| Stranger test | ~30 short | ~15k | ~3k | ~$0.06 | ~$0.15 |
| Package (existing brief) | 1 | ~20k | ~10k | ~$0.14 | ~$0.35 |
| **Total** | | | | **~$0.65** | **~$1.60** |

Plus whatever fixed overhead the Agent SDK adds per call (visible in the
per-run cost log). Inside the existing $2.00 story-brain cap if split into
several capped runs.
A reasonable split: Sonnet 5 (or Opus 5.5 at low effort) for Mine and the
stranger test, the strongest model for Judge and Package.

### 3.8 Papers and benchmarks (2024-2026) and what transfers

- **QVHighlights** (Moment-DETR, 2021) and successors (QD-DETR, CG-DETR,
  TR-DETR, UVCOM, TaskWeave, R2-Tuning, VideoLights, CoSTL 2026): per-clip
  saliency + moment spans **given a text query**, on vlog/news YouTube.
  Lighthouse (line/lighthouse, Apache-2.0, commits 2026-09) packages them,
  supports CPU inference with CLIP features and even audio moment retrieval
  (Clotho-Moment). Transferable idea only: predict a saliency curve and
  spans jointly. No humor, no deadpan, so not adopted.
- **Video-LLM temporal grounding** (TimeChat, TimeSuite ICLR 2025,
  TimeLens CVPR 2026, UniTime, VideoTemp-o3): a NeurIPS 2025 grounding paper
  reportedly measures Gemini 2.5 Pro at ~76 R1@0.5 on QVHighlights but ~20
  on long egocentric Ego4D-NLQ (figures from a search summary; the PDF could
  not be parsed here, so treat as unverified). Direction is consistent across
  papers: long-video grounding is still weak, so clip timestamps should come
  from our transcript, not from a video model.
- **Podcast previews at Spotify** (arXiv 2505.23908, 2025): see section 1;
  LLM over timestamped sentences beat expert models in production.
- **PodReels** (arXiv 2311.05867): LLM returns sentence IDs, system maps to
  timestamps; human-AI co-creation of teasers.
- **Lotus** (arXiv 2502.07096): abstractive script then match long-form
  clips; not our use case (we must not write new dialogue).
- **Humor**: StandUp4AI (EMNLP 2025 Findings, arXiv 2505.18903) frames
  humor as word-level sequence labeling with audience laughter as weak
  labels over 330 h in 7 languages; "From Punchlines to Predictions"
  (arXiv 2504.09049) LLMs at most 51% vs humans 41%; TIC-TALK (arXiv
  2603.21803) stillness-before-punchline; v-HUB (arXiv 2509.25773) audio
  helps video-humor understanding; HumorBench (arXiv 2507.21476, New Yorker
  caption explanations) finds reasoning ability transfers to humor
  explanation, which favors using a strong reasoning model as the judge;
  the 2026 survey (arXiv 2607.19011) names non-literal mechanisms, shared
  cultural knowledge and intent as the core difficulty.
- **Virality features**: arXiv 2512.21402 (Dec 2025) rubric-based VLM
  features regressed against YouTube Shorts engagement; publikclip uses it
  to justify channel weights and a within-account rank (Spearman/pairwise)
  evaluation protocol.

### 3.9 Learning loop hooks (ties into plan E9/E10)

- Store per clip: rubric subscores, timing features (gap_after, latency,
  overlap, rate), event flags, laugh_type, length, position, premise, model
  versions. The feedback table snapshot already has most of this.
- Fast loop: last N verdicts in the judge prompt as exemplars (3 approved,
  3 killed with Rye's reason) in addition to lessons.
- Slow loop: once ~150-200 verdicts exist, fit a logistic regression
  (Approve vs Kill) in TS over the features, blend with the LLM score, and
  report pairwise accuracy on held-out verdicts before switching it on.
- Later, when publishing data exists: calibrate against within-account
  view rank at ~48 h (publikclip's protocol: ranks, not magnitudes; refit
  loudly after >=20 outcomes).
- Offline eval before each prompt change: 3 recordings, Rye marks the ~10
  moments they would clip per hour; measure candidate recall@K for Pass 1 and
  precision of the final set.

---

## 4. Multimodal options

### 4.1 Gemini (hosted, hears and sees)

Video tokenization (Gemini API docs): low media resolution ~100 tokens per
second (66 per frame at 1 fps + 32 per second of audio); high ~300 tokens/s
(258 per frame). 1M-context models take up to 3 h of video at low
resolution, 1 h at high. `videoMetadata` supports `start_offset`,
`end_offset` and custom `fps` (e.g. 0.5). File API up to 20 GB on paid tier.
Batch mode is 50% off.

Paid prices per 1M input tokens (ai.google.dev/pricing, today):
Gemini 3.5 Flash-Lite $0.30 (all modalities), output $2.50; Gemini 3.1
Flash-Lite $0.25 text/image/video, $0.50 audio; Gemini 2.5 Flash-Lite
(previous generation) $0.10 / audio $0.30, output $0.40; Gemini 3.8 Flash
$0.75 through 2026-12-31 then $1.50; Gemini 3.5 Flash $1.50; Gemini 3.1 Pro
Preview $2.00 (<=200k) / $4.00 (>200k).

Cost per hour of footage at low resolution, 1 fps (360k tokens; audio
share billed at the audio rate where one exists), **estimate**:

| Model | Per hour | With fps 0.5 |
|---|---|---|
| Gemini 2.5 Flash-Lite | ~$0.06 | ~$0.05 |
| Gemini 3.1 Flash-Lite | ~$0.12 | ~$0.09 |
| Gemini 3.5 Flash-Lite | ~$0.11 | ~$0.07 |
| Gemini 3.8 Flash (promo) | ~$0.27 | ~$0.18 |
| Gemini 3.1 Pro Preview (>200k prompt) | ~$1.41 | ~$0.94 |

Plus a few cents of output. Candidate-only mode (30 snippets x 30 s = 15
minutes) is a quarter of those numbers.

### 4.2 Claude with frames (inside our existing key)

- Visual tokens = ceil(w/28) x ceil(h/28): 448x252 = 144 tokens; 672x378 =
  336; 1920x1080 = 2,691 on high-res models. Up to 600 images per request
  (100 on 200k models); above 20 images, keep each side <= 2000 px.
- 30 finalists x 4 frames at 448x252 = ~17k tokens: ~$0.04 on Sonnet 5,
  ~$0.09 on Opus 5. A whole-hour sweep at one frame per 2 s is ~260k tokens
  (~$0.52 Sonnet 5) and still deaf to delivery: poor value.

### 4.3 Open models (self-hosted)

- Qwen3-VL (2B/4B/8B/32B dense, 30B-A3B and 235B-A22B MoE; Apache-2.0; GGUF
  since 2025-10; Qwen3-VL-Embedding/Reranker 2B/8B Jan 2026) and Qwen3.5
  (natively multimodal, Mar 2026: 2B, 9B, 27B, 35B-A3B, 122B-A10B,
  397B-A17B; Apache-2.0). SmolVLM2 256M/500M/2.2B (Apache-2.0, ONNX and GGUF
  builds). LLaVA-NeXT/LLaVA-Video (Apache-2.0, last commit 2026-06).
  InternVL (MIT, last commit 2025-09).
- On 8 shared vCPUs a 2-4B VLM through llama.cpp is on the order of
  seconds per frame (estimate): 120 frames is 10-30 minutes of CPU, plus a
  multi-GB image layer, and weaker humor judgment than Gemini/Claude. Not
  worth it at a few cents per hour for hosted models.

### 4.4 Worth it for a talking-heads deadpan show?

Mostly no for discovery, yes as a cheap targeted check:

- Visual gags are rare in a two-shot of sincere people; the joke is in the
  words and the silence. Stillness is the norm (TIC-TALK).
- What vision does catch: a prop or costume reveal, a partner's side-eye,
  a corpse (smile), a camera move, a cut-away in Rye's phone videos. Those
  matter for Kill reasons like "the good part is visual".
- The one multimodal thing text cannot do is judge **delivery** (timing,
  tone). Only audio-capable models (Gemini) do that. Recommended experiment
  (later): send the top ~30 candidate snippets with audio to Gemini 3.5
  Flash-Lite at low resolution, ask for a 0-4 "delivery lands" score and
  "visual payoff: yes/no + what", log it as a separate vote, and see if it
  predicts Rye's verdicts before giving it weight.

---

## 5. Transcription alternatives to Deepgram

### 5.1 Accuracy (independent benchmark)

Artificial Analysis AA-WER v2 (non-streaming; datasets: AA-AgentTalk 50%,
VoxPopuli-Cleaned 25%, Earnings22-Cleaned 25%), fetched today:

| Model | AA-WER | $/1000 min |
|---|---|---|
| Microsoft MAI-Transcribe-2 | 2.0% | 1.67 |
| ElevenLabs Scribe v2 | 2.2% | 3.67 |
| Gemini 3.5 Transcribe | 2.6% | 5.00 |
| Mistral Voxtral Small | 2.8% | 4.00 |
| AssemblyAI Universal-3 Pro | 3.1% | 3.50 |
| Whisper Large v3 (fal.ai) | 4.1% | 1.15 |
| NVIDIA Canary Qwen 2.5B | 4.3% | 0.74 |
| Whisper Large v3 Turbo (Groq) | 4.6% | 0.67 |
| Cohere transcribe-03-2026 | 4.6% | 0.00 |
| **Deepgram Nova-3** | **5.2%** | **4.30** |
| NVIDIA Parakeet RNNT 1.1B | 5.4% | 1.91 |
| NVIDIA Parakeet TDT 0.6B v2 | 6.4% | 0 (open) |

None of these datasets is comedic two-person conversation; treat as a
rough ordering. Open ASR Leaderboard: Parakeet TDT 0.6B v2 average WER
6.05% (AMI meetings 11.16%).

### 5.2 Self-hosted options

| Option | License | Status | Word timestamps | Diarization | CPU speed (8 vCPU) |
|---|---|---|---|---|---|
| faster-whisper | MIT | v1.2.1 2025-10-31; last commit 2025-11-19 (slowing) | yes; Silero VAD filter | no | README (i7-12700K, 8 threads, 13 min audio): small int8 1m42s (RTF 0.13), small fp32 2m37s. large-v3-turbo on CPU: no trustworthy published number; several blogs misquote a GPU figure (19.6 s for 13 min on an RTX 2080 Ti) as CPU |
| WhisperX | BSD-2 | 3.8.7rc1 2026-06; active | yes (wav2vec2 alignment; fails on tokens like "2014." or "£13.60") | pyannote community-1 | ASR as faster-whisper; plus pyannote on CPU (RTF ~0.5-1, estimate from community reports) |
| whisper.cpp | MIT | v1.9.4 2026-09-11 | `-ml 1`, `-sow`; built-in Silero VAD (`--vad`); `-tdrz` speaker turns | tinydiarize only | whisper-turbo.c (another C port) measured large-v3-turbo on 8 shared Xeon 6975P-C vCPUs at RTF ~1.01 ASR-only; WhisperApp blog: turbo ~10 min for 10 min audio on a "Core i7" |
| Parakeet TDT 0.6B v2 (EN) / v3 (25 EU langs) | CC-BY-4.0 | v3 updated 2026-08 | token timestamps + durations (TDT) | no | RTF 0.033 (30x real time) INT8 ONNX on i7-12700KF |
| sherpa-onnx-node | Apache-2.0 | 1.13.8 2026-09-10 | per-token timestamps; TDT durations | yes (pyannote segmentation-3.0 + speaker embeddings + clustering) | Node addon, prebuilt linux-x64; same package does VAD and audio tagging |
| pyannote community-1 | code MIT, weights CC-BY-4.0 (gated) | pyannote.audio 4.0.7 2026-06-30 | "exclusive" diarization mode eases alignment with ASR words | DER AMI-IHM 17.0% (vs 18.8% for 3.1; precision-2 hosted 12.9%) | 31 s per hour on an H100; CPU roughly real time (estimate) |
| CrisperWhisper | code MIT, **weights non-commercial** | v2.0.3 2026-09 | ~30-41 ms word boundaries, verbatim fillers | no | Excluded by license |
| stable-ts | MIT | **archived 2026-05-30** | | | Excluded |
| whisper-timestamped | AGPL-3.0 | active | | | Excluded by license |

### 5.3 When does self-hosting beat paying?

Railway: $0.00000772 per vCPU-second (~$0.028 per vCPU-hour), $0.00000386
per GB-second (~$0.014 per GB-hour).

| Path | Wall time for 1 h audio (8 vCPU) | Railway compute per audio hour | Hosted price per audio hour |
|---|---|---|---|
| faster-whisper large-v3-turbo int8 + pyannote | ~60-120 min (estimate) | ~$0.25-0.55 (8-16 vCPU-h plus 3-4 GB RAM) | |
| Parakeet TDT (sherpa-onnx) + sherpa diarization | ~5-15 min (estimate) | ~$0.02-0.06 | |
| Deepgram Nova-3 | ~1 min | | $0.26 (diarization included) |
| ElevenLabs Scribe v2 | ~1-2 min | | $0.22 (diarization, laughter tags) |
| Groq whisper-large-v3-turbo (AA listing) | fast | | $0.04 (no diarization) |
| Cloudflare Workers AI `@cf/openai/whisper-large-v3-turbo` | fast | | $0.03 ($0.0005/min; 46.63 neurons/min, 10,000 free neurons/day = ~214 free audio-min/day); no diarization; same Cloudflare account as R2 |

- Whisper-based self-hosting at best ties Deepgram on Railway once CPU time
  is billed (and usually costs more), and it ties up the worker for an hour
  or two per upload.
- Parakeet self-hosting is ~4-13x cheaper per hour, but at the show's volume
  (say 10-30 hours a month) the saving is $2-7 a month, and the $200
  Deepgram credit covers ~775 hours first. Self-hosting starts to matter
  only at hundreds of hours a month or for offline/privacy reasons.
- Accuracy is not the reason to self-host either: Nova-3 at 5.2% vs Parakeet
  v2 6.4% vs Whisper L-v3 4.1% on AA-WER, and Whisper's silence
  hallucinations are the specific risk for this show.
- Hosted Whisper now undercuts self-hosting outright (Workers AI $0.03/h
  with a daily free allowance, Groq $0.04/h), but neither diarizes, so a
  two-hander would still need a separate diarization step. Useful as a
  cheap emergency fallback, not as the primary.
- Railway's current hardware (per the sibling compute-cost notes: AMD Zen 5
  EPYC, Geekbench 6 single-core 2652) should land faster-whisper turbo near
  the low end of the RTF range; still a measurement to take, not assume.

### 5.4 Recommendation

Keep Deepgram now with `filler_words=true`. Run a 3-recording A/B with
Scribe v2 (laughter tags, better WER, cheaper). Replace the whisper.cpp
base.en fallback with Parakeet via sherpa-onnx-node (fast, CC-BY-4.0) or
at least upgrade to whisper.cpp v1.9.4 with large-v3-turbo and `--vad`.

---

## 6. Open questions and spikes to run

1. Measure on Railway (8 vCPU): sherpa-onnx-node Parakeet + diarization and
   CED tagging on a real 60-min Riverside export (RTF, RAM, image size).
2. Scribe v2 vs Nova-3 on 3 of Rye's recordings: WER on names/canon terms
   (keyterms), speaker errors, how often `(laughter)` fires on corpses.
3. Build the gold set (Rye marks the moments they would clip) before changing
   the prompt, then measure Pass 1 recall and final precision.
4. Check that the Agent SDK wrapper benefits from prompt caching on the
   repeated canon prefix across chunk calls (log cache read tokens per run).
5. Gemini delivery-judge experiment on 30 candidates; keep only if it
   predicts Approve/Kill better than chance.

---

## Sources

Clip finders and code read
- https://github.com/zhouxiaoka/autoclip (backend/pipeline/step1_outline.py, step3_scoring.py, prompt/entertainment/*.txt)
- https://github.com/modelscope/FunClip
- https://github.com/modelscope/FunClip/releases
- https://github.com/WyattBlue/auto-editor
- https://github.com/Anil-matcha/AI-Youtube-Shorts-Generator
- https://github.com/RayVentura/ShortGPT
- https://github.com/FujiwaraChoki/supoclip
- https://github.com/RafaelGodoyEbert/ViralCutter
- https://github.com/SamurAIGPT/Clip-Anything
- https://github.com/ClipsAI/clipsai (clipsai/clip/clipfinder.py, text_embedder.py)
- https://github.com/Blueturboguy07/publikclip (candidates/curve.py, candidates/windows.py, events/panns_channel.py, scoring/rubric.py, insights/calibration.py)
- https://github.com/JeremySNR/cutawan (src/main/pipeline/highlights.ts, docs/editorial-ranking.md)
- https://github.com/nmbrthirteen/podcli
- https://github.com/anju2246/azelia-clips
- https://github.com/xixihhhh/hotclip
- https://github.com/fralapo/clippyme
- https://github.com/topics/opusclip-alternative
- https://github.com/opus-pro/opus-skills

Signals
- https://github.com/k2-fsa/sherpa-onnx
- https://github.com/k2-fsa/sherpa-onnx/blob/master/nodejs-addon-examples/README.md
- https://github.com/k2-fsa/sherpa-onnx/blob/master/nodejs-addon-examples/test_audio_tagging_ced.js
- https://k2-fsa.github.io/sherpa/onnx/audio-tagging/pretrained_models.html
- https://github.com/FunAudioLLM/SenseVoice
- https://huggingface.co/FunAudioLLM/SenseVoiceSmall
- https://github.com/jrgillick/laughter-detection
- https://github.com/omine-me/LaughterSegmentation
- https://arxiv.org/abs/2605.06309
- https://github.com/fschmid56/EfficientAT
- https://github.com/tensorflow/models/tree/master/research/audioset/yamnet
- https://github.com/qiuqiangkong/audioset_tagging_cnn
- https://github.com/YuanGongND/whisper-at
- https://developers.deepgram.com/docs/filler-words
- https://developers.deepgram.com/docs/utterance-split
- https://github.com/FFmpeg/FFmpeg/blob/release/5.1/Changelog
- https://github.com/Breakthrough/PySceneDetect
- https://github.com/soCzech/TransNetV2
- https://github.com/google-ai-edge/mediapipe
- https://arxiv.org/abs/2603.21803 (TIC-TALK)

LLM mining, ranking, papers
- https://arxiv.org/abs/2505.23908 and https://arxiv.org/html/2505.23908 (Spotify previews)
- https://arxiv.org/abs/2311.05867 (PodReels)
- https://arxiv.org/abs/2502.07096 (Lotus)
- https://arxiv.org/abs/2512.21402 (rubric VLM virality)
- https://arxiv.org/abs/2505.18903 (StandUp4AI)
- https://arxiv.org/abs/2504.09049 (Punchlines to Predictions)
- https://arxiv.org/abs/2509.25773 (v-HUB)
- https://arxiv.org/abs/2607.19011 (humor survey)
- https://arxiv.org/abs/2307.03172 (Lost in the Middle)
- https://arxiv.org/abs/2304.09542 (RankGPT)
- https://arxiv.org/abs/2306.17563 (PRP)
- https://arxiv.org/abs/2306.05685 (MT-Bench judge biases)
- https://arxiv.org/html/2602.02219v2 (rubric judge position bias)
- https://github.com/line/lighthouse
- https://arxiv.org/html/2107.09609v1 (QVHighlights)
- https://arxiv.org/pdf/2412.01558 (VideoLights)
- https://arxiv.org/pdf/2606.01149 (CoSTL)
- https://papers.neurips.cc/paper_files/paper/2025/file/5d2e24df9cfaad3189833b819c40b392-Paper-Conference.pdf (Gemini grounding numbers)
- https://github.com/TencentARC/TimeLens

Multimodal and pricing
- https://ai.google.dev/gemini-api/docs/pricing
- https://ai.google.dev/gemini-api/docs/video-understanding
- https://platform.claude.com/docs/en/build-with-claude/vision
- https://huggingface.co/Qwen (Qwen3-VL, Qwen3.5 model cards)
- https://huggingface.co/HuggingFaceTB/SmolVLM2-2.2B-Instruct
- https://www.opus.pro/ and https://theplanettools.ai/tools/opusclip
- https://riverside.com/video-editor/video-editing-glossary/magic-clips and https://www.castmagic.io/blog/riverside-pricing

Transcription
- https://deepgram.com/pricing
- https://elevenlabs.io/pricing/api
- https://elevenlabs.io/docs/api-reference/speech-to-text/convert
- https://artificialanalysis.ai/speech-to-text/non-streaming
- https://github.com/SYSTRAN/faster-whisper
- https://github.com/SYSTRAN/faster-whisper/issues/1030
- https://huggingface.co/deepdml/faster-whisper-large-v3-turbo-ct2/discussions/3
- https://github.com/m-bain/whisperX
- https://github.com/ggml-org/whisper.cpp
- https://github.com/baryhuang/whisper-turbo.c
- https://whisperapp.ara-tech.jp/en/blog/whisper-without-gpu
- https://snailtext.app/blog/do-you-need-a-gpu-for-voice-to-text/
- https://huggingface.co/nvidia/parakeet-tdt-0.6b-v2
- https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3
- https://github.com/pyannote/pyannote-audio
- https://huggingface.co/pyannote/speaker-diarization-community-1
- https://github.com/nyrahealth/CrisperWhisper
- https://arxiv.org/abs/2402.08021 (Careless Whisper)
- https://railway.com/pricing
- https://developers.cloudflare.com/workers-ai/platform/pricing/
- https://github.com/FFmpeg/FFmpeg (doc/filters.texi at release 5.1; scdet, ebur128 metadata, silencedetect, signalstats YDIF)
