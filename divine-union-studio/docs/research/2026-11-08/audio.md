# Audio track: voice, dialogue, lip-sync, music, SFX, mixing

Research date: 2026-11-08. Scope: what Divine Union Studio (Telegram bot, Railway, Node 22/TS, ffmpeg two-pass loudnorm at -14 LUFS, R2, Deepgram, Claude Agent SDK) should use for narration, the time-traveling priestess host, VO over Rye's footage, a possible clone of Rye's voice, scores, ambience/SFX, and the final mix.

How to read the sources: every fact has a URL and a date. "Accessed 2026-11-08" means I read the live page today and it shows no date of its own. **[UNCONFIRMED]** marks figures that come only from third-party or reseller pages, or where sources disagree. Check those before you commit money.

---

## 0. TL;DR

| Need | Lowest-cost pick | Best-quality pick |
|---|---|---|
| Documentary narrator | Gemini 3.8 Flash TTS (about $0.0135/min of audio) | ElevenLabs Eleven v4 (#1 on the Artificial Analysis arena) |
| Priestess host voice | Chatterbox (MIT, zero-shot) or a Gemini prebuilt voice plus a style prompt | ElevenLabs Voice Design (designed on v3, rendered on v4) |
| Rye's own cloned voice | Chatterbox zero-shot clone (MIT, self-hosted) | ElevenLabs Professional Voice Clone (Creator plan and up, own voice only) |
| Lip-sync | Kling Lipsync via fal (about $0.014/s) **[UNCONFIRMED]**, or Sync lipsync-2 at $0.05/s | Sync lipsync-2-pro ($0.083/s) on footage; Kling Avatar 2.0 Pro or OmniHuman for still-to-talking |
| Score | Claude-composed MIDI rendered with FluidSynth/sfizz and CC0/MIT samples, plus Lyria 3 at $0.08/song | Eleven Music v2.5 (composition plans, section edits); terms exclude "film" below Enterprise, see 3.1 |
| Ambience and SFX | Freesound CC0 library cached in R2, plus MMAudio on fal ($0.001/s) | ElevenLabs SFX v3, plus HunyuanVideo-Foley on fal ($0.01/s) for action |
| Mixing | ffmpeg `sidechaincompress` + `amix` + the existing loudnorm, with DeepFilterNet on Rye's footage | Same graph with per-stem R2 storage and a stem-level QA pass |
| **Monthly cost** (30 shorts + 2 ten-minute films) | **about $20–25** | **about $180–200** |

Three things to act on now:
1. **ElevenLabs default voices expire on 2026-12-31.** If any code uses a stock voice ID, it breaks on Jan 1. Move to designed or cloned voices you own ([ElevenLabs voices docs](https://elevenlabs.io/docs/capabilities/voices), accessed 2026-11-08).
2. **Eleven Music's legal terms exclude "film, TV, radio" on every self-serve plan.** That holds even though the product page says "cleared for… film." Online documentaries on YouTube probably fall under "online commercial use," but the terms never define "film." Festival, broadcast or streamer sales need the Enterprise Music tier ([Eleven Music Terms](https://elevenlabs.io/music-terms), last updated 2026-10-09).
3. **Gemini TTS prices double on 2027-01-01**, from $9 to $18 per 1M audio tokens. Even after the increase it is still the cheapest high-quality option ([Gemini API pricing](https://aistudio.google.com/docs/pricing), accessed 2026-11-08).

---

## 1. TTS, voice design and cloning

### 1.1 ElevenLabs (current state)

**Models** ([models docs](https://elevenlabs.io/docs/overview/models), accessed 2026-11-08):

| Model ID | Char limit/request | Notes |
|---|---|---|
| `eleven_v4` | 10,000 | Newest and most emotive. 90+ languages. Stackable inline expression tags. Launched 2026-09-28 ([The Decoder](https://the-decoder.com/elevenlabs-new-v4-speech-model-makes-ai-voices-more-expressive-and-consistent/); OpenRouter lists 2026-10-07) |
| `eleven_v4_turbo` | n/a | About 100 ms latency, for agents |
| `eleven_v3` | 5,000 | 70+ languages, audio tags. A 10-min film script (~8.5k chars) needs **2 chunks** on v3 but fits in one v4 request |
| `eleven_multilingual_v2` | 10,000 | 29 languages |
| `eleven_flash_v2_5` | 40,000 | About 100 ms, half price |

**API prices** ([elevenlabs.io/pricing/api](https://elevenlabs.io/pricing/api), accessed 2026-11-08):
- TTS: v3 and Multilingual v2 at **$0.08/1K chars**; Flash/Turbo at **$0.04/1K chars**. v4 is listed at $80/1M chars ([Artificial Analysis](https://artificialanalysis.ai/text-to-speech/leaderboard), accessed 2026-11-08). A v4 launch promo of $22/1M ended 2026-10-12 ([The Decoder](https://the-decoder.com/elevenlabs-new-v4-speech-model-makes-ai-voices-more-expressive-and-consistent/)).
- Music: **$0.15/min**.
- SFX: **$0.12/min**.

**Plans** ([elevenlabs.io/pricing](https://elevenlabs.io/pricing), accessed 2026-11-08). One credit pool is shared across TTS, music and SFX. Unused credits roll over for up to 2 months.

| Plan | $/mo | Credits | Commercial | Instant clone | Pro clone (PVC) |
|---|---|---|---|---|---|
| Free | 0 | 10k | **No** | No | No |
| Starter | 6 ($1 first month) | 30k | Yes | Yes | No |
| Creator | 22 ($11 first month) | 121k | Yes | Yes | 1 |
| Pro | 99 | 600k | Yes | Yes | 1 |
| Scale | 299 | 1.8M | Yes | Yes | 3 |

**Cloning**
- **Instant Voice Clone (IVC):** under 2 minutes of audio, available from Starter up.
- **Professional Voice Clone (PVC):** extended training audio, Creator plan and up, verified by "voice-captcha" ([voices docs](https://elevenlabs.io/docs/capabilities/voices), accessed 2026-11-08).
- **PVC is own-voice only.** Even with consent you cannot PVC someone else. They must create and verify it on their own account and share it with you ([ElevenLabs help center](https://help.elevenlabs.io/hc/en-us/articles/36842751624209)). Rye recording his own PVC is fine.
- How much audio PVC needs: guides quote "30 min to 3 h" **[UNCONFIRMED]**.

**Voice Design** ([voices docs](https://elevenlabs.io/docs/capabilities/voices), accessed 2026-11-08)
- Input is a text description of 20–1,000 chars plus optional preview text. It returns 3 previews.
- v4 is the recommended model. The docs warn that designed voices "may be less performative on v4," and v3 has the wider emotional range.
- For the priestess: design her on v3, save the voice, then A/B v3 against v4 rendering.
- Designed voices cannot be shared in the Voice Library, which also keeps her unique.

**Quality.** Eleven v4 ranks #1 on the Artificial Analysis Speech Arena (Elo 1339) and v4 Turbo #2 (1335) ([leaderboard](https://artificialanalysis.ai/text-to-speech/leaderboard), accessed 2026-11-08). It is the clear pick for a warm documentary narrator.

### 1.2 OpenAI and Google

| Provider/model | Price | Narrator fit | Source |
|---|---|---|---|
| OpenAI `gpt-4o-mini-tts` | $0.60/1M text-in + $12/1M audio-out tokens. Per-minute not listed (commonly cited ≈$0.015/min **[UNCONFIRMED]**) | Steerable by instructions, decent. Pricing page shows no custom/cloned voices | [OpenAI pricing](https://developers.openai.com/api/docs/pricing), accessed 2026-11-08 |
| OpenAI `tts-1` / `tts-1-hd` | $15 / $30 per 1M chars | Older, flatter | same |
| **Gemini 3.8 Flash TTS** | $0.50 in / **$9 out per 1M tokens** through 2026-12-31, then $1/$18. Audio = 25 tok/s, so **≈$0.0135/min now, $0.027/min from 2027**. Batch tier is half | Elo 1283, #6 overall, above every open-weights model. No cloning; prebuilt voices with natural-language style control | [Gemini pricing](https://aistudio.google.com/docs/pricing); [AA leaderboard](https://artificialanalysis.ai/text-to-speech/leaderboard), both accessed 2026-11-08 |
| Gemini 3.8 Flash-Lite TTS | $6 out/1M (≈$0.009/min), doubling 2027-01-01 | Elo 1260 | same |

### 1.3 Open models

| Model | License (weights) | Cloning | CPU? | Narrator quality | Verdict |
|---|---|---|---|---|---|
| **Kokoro-82M** | Apache-2.0 ([HF card](https://huggingface.co/hexgrad/Kokoro-82M)) | No, fixed voices | **Yes.** Community CPU RTF 0.2–0.5, i.e. 2–5x real time ([benchmark write-up](https://bittide.aicompass.dev/article/213f0a6c-be96-402b-8672-c2d9d3cb6029), 2026) | Clean and pleasant, but less emotive | Best CPU-only narrator. Good for drafts and scratch VO |
| **Chatterbox / Multilingual / Turbo** (Resemble) | MIT ([resemble.ai/chatterbox](https://resemble.ai/chatterbox), accessed 2026-11-08) | Zero-shot from a short clip, with an emotion "exaggeration" control | Slower than real time on CPU, fine for batch ([setup guide](https://localaimaster.com/blog/chatterbox-tts-setup-guide)) **[UNCONFIRMED speed]**. GPU RTF 0.12 on a 4060 Ti ([gigagpu](https://gigagpu.com/tts-latency-benchmarks)) | Good. The best permissive cloner | Free option for Rye's clone and the priestess |
| F5-TTS | **CC-BY-NC** (Emilia data); maintainers say still NC after fine-tune ([README mirror](https://huggingface.co/Jmica/F5TTS/blob/main/README.md)) | Yes | GPU | Good | **Not usable commercially** |
| IndexTTS2 (Bilibili) | Bilibili Model License. Sources conflict: commercial below thresholds vs. registration/authorization required ([ScanCode license DB](https://scancode-licensedb.aboutcode.org/bilibili-model-ula-2025-09-09.html)) | Yes, with emotion and **duration control** (useful for timing VO to footage) | GPU | Very expressive | Only after written clarification from Bilibili **[UNCONFIRMED]** |
| VibeVoice (Microsoft) | 1.5B weights reportedly still MIT on HF, but Microsoft **removed the TTS code on 2025-09-05** over misuse ([byteiota](https://byteiota.com/microsoft-vibevoice-the-voice-ai-microsoft-pulled-back/); [MS repo](https://github.com/microsoft/VibeVoice)) | Yes (community forks) | GPU | Strong long-form multi-speaker | Avoid: provenance and reputational risk |
| Higgs Audio v3 (Boson) | **"Research and Non-Commercial License."** v2 docs moved to README_V2 ([GitHub](https://github.com/boson-ai/higgs-audio), accessed 2026-11-08) | Yes | GPU | Strong | Not usable commercially without a deal |
| Dia 1.6B (Nari) | Apache-2.0, English only, no CPU support ([codersera](https://codersera.com/blog/nari-dia-1-6b-vs-sesame-csm-1b-which-is-the-best-tts)) **[UNCONFIRMED]** | Yes | GPU | Dialogue/nonverbals, not narration | Niche: two-voice scenes |
| Fish Audio Drama 3 | "Fish Audio Community License": free commercial use under US$500k revenue, open-weight not open source ([magica](https://magica.com/news/fish-audio-drama-3-open-weights-commercial-limits); [oflight](https://www.oflight.co.jp/en/columns/fish-audio-drama-3-requirements-license-guide-2026)) **[UNCONFIRMED: label inconsistency]** | Yes | No (35B MoE) | Top open-weights model on the arena (Elo 1275). API at $10/1M chars promo until 2026-11-12, list $50 **[UNCONFIRMED]** | Watch it. Hosted API is an ElevenLabs alternative |

**Narrator-grade ranking for this use:** ElevenLabs v4 > Gemini 3.8 Flash TTS ≈ Fish Drama 3 > Chatterbox > Kokoro > OpenAI mini-tts. That ranking combines arena Elo with my judgment of warmth and long-form stability; listen-test before deciding.
- **CPU-friendly:** only Kokoro (fast) and Chatterbox (slow, batch).
- **Cheapest good cloud option:** Gemini Flash TTS.

---

## 2. Lip-sync and talking characters

Two different jobs:
- **(A) Re-sync existing video.** Rye's footage, or a generated shot of the priestess, gets new VO.
- **(B) Animate a still or reference** into a talking performance.

| Tool | Job | Price | Notes / source |
|---|---|---|---|
| **Sync (sync.so) lipsync-2-pro** | A | **$0.08325/s** (~$5/min) on Hobbyist/Creator; $0.0668/s on Scale | Plans: Hobbyist $5 (1-min max per video), Creator $19 (5-min max), Growth $49, Scale $249 ([sync.so/pricing](https://sync.so/pricing), accessed 2026-11-08) |
| Sync lipsync-2 | A | $0.05/s ($3/min) | same |
| Sync sync-3 / react-1 | A (+ expression) | $0.133/s / $0.167/s (react-1 is "experimental") | same |
| Kling Lipsync (via fal) | A | from **$0.014/s** at 1080p **[UNCONFIRMED]**; WaveSpeed $0.03/s | [costbench](https://costbench.com/software/ai-media-apis/kling-api/), [WaveSpeed](https://wavespeed.ai/es/models/kwaivgi/kling-lipsync/audio-to-video) |
| Kling Avatar 2.0 (fal) | B | Std $0.0562/s, Pro $0.115/s **[UNCONFIRMED]** | [PoYo listing](https://poyo.ai/models/kling-avatar-2-0) |
| OmniHuman 2.0 (fal) / 1.5 (resellers) | B | fal v2 $0.105/s; 1.5 at $0.13–0.25/s; BytePlus $0.12/s (version unstated) **[UNCONFIRMED]** | [llmreference](https://www.llmreference.com/model/omnihuman-2.0/fal-api), [BytePlus](https://www.byteplus.com/product/OmniHuman) |
| Hedra Character-3 | B | API "avatar & lip-sync from 2.5¢/s"; Studio 6 credits/s | [hedra.com/pricing](https://www.hedra.com/pricing), accessed 2026-11-08; per-model rates at hedra.com/develop **[not read]** |
| HeyGen Avatar IV | B | API pay-as-you-go, ≈$3–5/min **[UNCONFIRMED]**. API billing is separate from Studio | [creatify](https://creatify.ai/blog/heygen-pricing-(2026)-plans-and-what-you-ll-actually-pay), [anam](https://anam.ai/blog/heygen-pricing) |
| Veo 3.1 native dialogue | generate | Std $0.40/s, Fast $0.10–0.12/s, audio included | Reviewers rate Veo's mouth-to-dialogue better than Seedance ([fal comparison](https://fal.ai/learn/tools/seedance-2-0-vs-veo-3-1)) |
| Seedance 2.0 native audio | generate | ~$0.07–0.09/s **[UNCONFIRMED]** | same, plus resellers |
| LatentSync 1.6 (open) | A | Self-host. **18 GB VRAM** at 512px; 1.5 runs in ~8 GB | [creeta](https://news.creeta.com/en/open-source-lip-sync-models-2026/). License OpenRAIL++ vs Apache conflict **[UNCONFIRMED]** |
| MuseTalk 1.5 (open) | A | Self-host. ~8 GB, 30 fps on V100, 256×256 face | MIT per one table ([aifilms](https://studio.aifilms.ai/blog/latentsync-1-6-musetalk-1-5-open-source-lip-sync-dubbing)) **[UNCONFIRMED]** |

**Recommendation for the priestess.** Native-dialogue video models (Veo, Seedance) generate their own voice per clip, so she would not sound the same across episodes. That is my assessment; I could not confirm whether Veo 3.1 accepts an audio track as input.
- Lock her voice in TTS.
- Then either generate silent video and run Sync lipsync-2-pro (job A), or animate a reference portrait with Kling Avatar 2.0 Pro or OmniHuman (job B).
- Use Veo/Seedance native audio only for incidental background characters.

---

## 3. Music

### 3.1 Generative music services

| Service | API? | Price | Rights for Rye's use | Source |
|---|---|---|---|---|
| **Eleven Music v2.5** (`music_v2_5`) | Yes, paid plans | $0.15/min API. Plan caps on generation/download min/mo: Starter 17/30, **Creator 62/250**, **Pro 304/500**. Lossless and 192 kbps downloads only on Pro and up | Commercial use on paid plans, no attribution. **Self-serve plans exclude "film, TV, radio, Studio Games."** Prompts may not name real artists or songs. No building music libraries. Streaming-platform distribution from Creator up. The terms say nothing about Content ID | [Music Terms](https://elevenlabs.io/music-terms) (updated 2026-10-09); [Music docs](https://elevenlabs.io/docs/capabilities/music) (3 s–5 min, composition plans, section regeneration, instrumental, MP3/WAV), accessed 2026-11-08 |
| **Suno** | **No official public API.** Interest form opened 2026-07-01 ([Digital Music News](https://www.digitalmusicnews.com/2026/07/03/suno-is-opening-an-api-partner-program/)). Unofficial wrappers break the ToS ([aimlapi](https://aimlapi.com/blog/the-suno-api-reality)) | Pro ~$10, Premier ~$30. Download caps reportedly 20/60 per month since Sept 2026 **[UNCONFIRMED]** | Paid plans grant commercial use; Free is personal only, Suno owns it ([dynamoi](https://dynamoi.com/learn/ai-music-distribution/suno-commercial-rights-explained)). WMG settlement 2025-11-25 ([MBW](https://www.musicbusinessworldwide.com/warner-music-group-settles-with-suno/)). Licensed models reportedly launched Sept 2026 ([ProPakistani, 2026-09-10](https://propakistani.pk/2026/09/10/suno-launches-licensed-ai-music-models-after-warner-copyright-settlement/amp/), not fetchable). UMG talks at an impasse ([DMN 2026-04-09](https://www.digitalmusicnews.com/2026/04/09/suno-universal-music-lawsuit-settlement-impasse/)) | Not automatable. Skip |
| **Udio** | No | n/a | UMG settlement Oct 2025, then WMG. **Downloads disabled since 2025-10-30**; becoming a "walled garden" licensed platform that was still rolling out in stages mid-2026 ([MBW](https://www.musicbusinessworldwide.com/universal-music-settles-udio-lawsuit-strikes-deal-for-licensed-ai-music-platform); [dynamoi](https://dynamoi.com/learn/ai-music-distribution/is-udio-music-still-downloadable)) | **Unusable for export** |
| Stable Audio 2.5 / **3.0** | Yes, Stability API (3.0 Large) | 2.5: about $0.08/call after a 2026-10-23 price cut ([usagepricing](https://www.usagepricing.com/blueprint/activity/stability-ai-2026-10-23-stable-audio-api-price-cut)) **[UNCONFIRMED]** | 3.0 family "trained on fully licensed data." Small, Small SFX and Medium are **open weights**, with outputs commercial under the Community License for orgs under $1M revenue. Small runs on-device, up to 2 min; Medium up to 6:20 ([Stability announcement](https://stability.ai/news-updates/meet-stable-audio-3-the-model-family-built-for-artistic-experimentation-with-open-weight-models), dated "May 20"; year not shown, presumably 2026) | Strong candidate for licensed-data instrumentals and SFX |
| **Google Lyria 3 / 3.5** | Gemini API | **$0.08 per full song**; Lyria 3 Clip $0.04 per 30 s | SynthID watermark ([propakistani 2026-05-13](https://propakistani.pk/2026/05/13/youtubes-new-ai-feature-could-end-a-major-headache-for-youtubers/)). I did not verify Gemini output-rights terms for music **[UNCONFIRMED]** | [Gemini pricing](https://aistudio.google.com/docs/pricing), accessed 2026-11-08 |
| Lyria 2 (Vertex) | Vertex AI | ≈$0.06/30 s **[UNCONFIRMED]** | n/a | aggregators only |
| Lyria RealTime | `lyria-realtime-exp`, v1alpha | No price on Gemini pricing page; still experimental | n/a | [dev.to Google AI guide](https://dev.to/googleai/lyria-realtime-the-developers-guide-to-infinite-music-streaming-4m1h) |
| **ACE-Step 1.5 / 1.5 XL** (open) | Self-host | Free. Under 4 GB VRAM (turbo, offload). XL needs 12–20 GB. <10 s per song on an RTX 3090. 10 s–10 min songs. LoRA from ~8 songs | **MIT** ([GitHub](https://github.com/ace-step/ACE-Step-1.5), accessed 2026-11-08; XL released 2026-04-02). Training-data claim (royalty-free) is the project's own ([AMD blog](https://www.amd.com/en/blogs/2026/commercial-grade-ai-music-generation-on-amd-ryzen-ai-and-radeon-ace-step-1-5.html)) | Best open option. A LoRA could hold the "Divine Union" sound |
| MusicGen (Meta) | Self-host | Free | **Weights CC-BY-NC**, not commercial ([HF discussion](https://huggingface.co/spaces/facebook/MusicGen/discussions/8)) | Skip |
| YuE2 | Self-host | Free | CC-BY-NC ([HF](https://huggingface.co/botp/YuE2-GGUF)) | Skip |

### 3.2 Code-composed music (Claude writes the score)

**The pipeline**
1. Claude (Agent SDK) writes structured music: MIDI via a library such as `@tonejs/midi` or `midi-writer-js`, or ABC notation, or Strudel patterns.
2. A headless renderer produces WAV: **FluidSynth** with `.sf2` files, or sfizz with `.sfz` files.
3. ffmpeg adds reverb, EQ and loudness.

Working examples exist:
- [mediocre-music](https://1clonegithubbyxjn.1934672944.workers.dev/agrathwohl/mediocre): multi-agent, ABC → MIDI → WAV via timidity/fluidsynth.
- [midi-cli-rs](https://software-wrighter-lab.github.io/2026/02/20/midi-cli-rs-music-for-ai-agents) (2026-02-20): calls FluidSynth as a subprocess to avoid LGPL linking.
- Strudel MCP servers that render WAV offline, e.g. [williamzujkowski/strudel-mcp-server](https://glama.ai/mcp/servers/@williamzujkowski/strudel-mcp-server) (MIT). Strudel-derived projects are commonly AGPL ([Filopastry](https://glama.ai/mcp/servers/@youwenshao/filopastry/tree/e0c07e8203cbbae29164daa7bd4a28565aa6f4a7)). I did not verify the upstream Strudel license **[UNCONFIRMED]**. AGPL matters if Strudel runs inside the hosted bot.

**Free sample sources that are safe for headless Linux**
- **VSCO-2 Community Edition**: CC0, orchestral, SFZ/SF2 builds ([Fedora spec](https://copr-be.cloud.fedoraproject.org/results/mon/eldaw/epel-8-x86_64/01332937-chamber-orchestra-2-ce-soundfont/chamber-orchestra-2-ce-soundfont.spec)).
- **MuseScore General / FluidR3**: MIT, keep the notice ([Debian copyright](https://sources.debian.org/copyright/license/musescore-general-soundfont/0.2-3)).
- I did not confirm the Virtual Playing Orchestra license.
- Premium libraries such as Spitfire or BBC SO need a VST host and DAW, so they are not practical on Railway.

**How good can it get** (my assessment, not sourced):
- **Strengths no generator matches:**
  - Exact cue timing: hits land on Deepgram word timestamps and scene cuts.
  - Real leitmotifs: four era themes, each a defined melody and mode reused across films. Example: Phrygian/drone for the ancient-temple era, Dorian modal for medieval, chorale for the Renaissance, minimalist piano and strings for the modern era.
  - Fully deterministic re-renders and zero licensing risk.
- **Weaknesses:**
  - GM soundfonts sound "MIDI-ish."
  - With VSCO-2 CE, velocity/CC11 humanization, layered pads and convolution reverb (ffmpeg `afir` with a CC0 impulse response), the ceiling is "good indie-game or ambient documentary bed," not a cinematic orchestral mix.
- **Where it works best:**
  - Sustained beds, drones, ostinatos and sparse piano. This is most of what sits under narration.
  - Exposed melodic solos and big tutti climaxes expose the samples.

**Hybrid worth testing:** Claude writes the cue sheet and leitmotifs. Then either:
- Eleven Music composition plans render polished versions per section, or
- ACE-Step renders them with a style LoRA.

Code-rendered stems stay as fallback and for exact-sync stingers.

### 3.3 Royalty-free libraries

| Library | API | Price | Notes |
|---|---|---|---|
| Epidemic Sound | Partner API. The free key is for **prototyping only**; production needs a negotiated Partner agreement ([developers.epidemicsound.com](https://developers.epidemicsound.com/); [blog](https://www.epidemicsound.com/blog/free-api/)) | Consumer plans: Creator/Pro/Business. Prices not on page today ([pricing](https://www.epidemicsound.com/pricing/), accessed 2026-11-08); third-party ~$9.99 personal / $19.99 commercial **[UNCONFIRMED]** | "Helps you avoid copyright claims" via channel clearance. A safe fallback, but a manual workflow unless a partner deal is signed |
| Pixabay Music | **No music API.** API covers images and videos only ([Pixabay API docs](https://pixabay.com/api/docs/), accessed 2026-11-08) | Free | Anyone can upload, so some tracks are Content-ID-registered. Keep the license certificate to dispute claims ([thematic](https://hellothematic.com/thematic-vs-pixabay/)) |
| YouTube Audio Library | No API | Free | CC-BY tracks need credit. Standard-license tracks off YouTube are unclear or disputed ([licenseorg](https://licenseorg.com/compare/youtube-audio-library-vs-epidemic-sound); [creatoressentials](https://www.creatoressentials.com/glossary/youtube-audio-library/)) **[UNCONFIRMED]**. Not suitable for TikTok/IG cross-posting |

### 3.4 Platform licensing and Content ID risk

- **Content ID matches audio fingerprints regardless of whether you hold a license** ([soundverse](https://www.soundverse.ai/blog/article/how-ai-music-is-reviewed-by-youtubes-content-id-system-0033)). False and abusive claims are documented, e.g. a Silent Hill case ([pulse.bot](https://www.pulse.bot/gaming/news/youtuber-copyright-struck-after-others-layer-ai-voiceovers-on-video-game-music-ca9c4d2d-f959-4e95-a8d4-895e483f0166/)). In May 2026 YouTube added a tool to resolve claims without re-uploading ([ProPakistani 2026-05-13](https://propakistani.pk/2026/05/13/youtubes-new-ai-feature-could-end-a-major-headache-for-youtubers/)).
- **Biggest AI-music risks:**
  1. Pixabay or Suno tracks that someone else registered.
  2. Third parties who rip your published score and register it.
  3. Registering your own AI score through a distributor, which then claims your own uploads.
- **Mitigations:**
  - Prefer unique generations (Eleven, Lyria, ACE-Step, code-composed) over shared catalogs.
  - Never opt the studio's scores into Content ID unless the channel is allowlisted.
  - Log provenance per cue in R2: model, prompt, seed, timestamp, invoice or plan ID.
- **YouTube monetization:** AI narration is allowed. The July 15, 2025 "inauthentic content" update targets templated, mass-produced videos with little variation ([ThePrint](https://theprint.in/world/youtube-cracks-down-on-inauthentic-content-with-monetisation-policy-update-what-new-guidelines-say/2691562)). With 30 shorts a month, vary structure and keep Rye's authorship visible. Disclose realistic synthetic voices; a cloned voice of a real person needs disclosure.
- **TikTok:** label realistic AIGC with the AIGC toggle. TikTok auto-detects C2PA metadata and watermarks ([billo](https://billo.app/blog/ai-labeling/); [cinerads](https://www.cinerads.com/blog/tiktok-ai-content-policy)). Ads need the "AI Disclosure" tag. I did not confirm Instagram audio-specific AI labels or the TikTok Commercial Music Library rules for business accounts **[UNCONFIRMED]**.

---

## 4. SFX and ambience

| Source | Type | Price | License / notes |
|---|---|---|---|
| **ElevenLabs SFX v3** (`eleven_text_to_sound_v3`) | Text-to-SFX | $0.12/min API (or plan credits) | Paid plans are commercial. ≤30 s per generation, WAV 48 kHz (non-looping) or MP3. v2 is deprecated and removed 2027-03-01 ([models docs](https://elevenlabs.io/docs/overview/models); [SFX docs](https://elevenlabs.io/docs/capabilities/sound-effects)). Whether v3 supports looping is unclear; one copy says `loop` is v2-only **[UNCONFIRMED]**. Limited rollout ([tutkit](https://www.tutkit.com/de/blog/915-elevenlabs-sfx-v3-soundeffekte)) |
| **HunyuanVideo-Foley** | Video-to-audio | fal: **$0.10 per 10 s** of video ([fal](https://fal.ai/models/fal-ai/hunyuan-video-foley), accessed 2026-11-08) | Tencent Hunyuan Community License ([HF NOTICE](https://huggingface.co/tencent/HunyuanVideo-Foley/blob/main/NOTICE)). That license family historically excludes EU/UK/South Korea; check if Rye is outside the US **[UNCONFIRMED]**. fal tags it "commercial use" |
| **MMAudio v2** | Video- or text-to-audio | fal: **$0.001/s**, max 30 s ([fal](https://fal.ai/models/fal-ai/mmaudio-v2), accessed 2026-11-08) | **Conflict:** fal says "commercial use permitted," but upstream weights are **CC-BY-NC 4.0** ([GitHub](https://github.com/hkchengrex/MMAudio)). Ask fal before relying on it commercially **[UNCONFIRMED]**. Default 8 s; ~6 GB VRAM |
| ThinkSound / PrismAudio | Video-to-audio | Self-host only, no API | "**Commercial use is NOT permitted**" despite the Apache tag ([GitHub](https://github.com/FunAudioLLM/ThinkSound)). PrismAudio released 2026-03-24 |
| Stable Audio 3 Small SFX | Text-to-SFX, open weights, on-device | Free | Community License, commercial under $1M revenue ([Stability](https://stability.ai/news-updates/meet-stable-audio-3-the-model-family-built-for-artistic-experimentation-with-open-weight-models)) |
| **Freesound** | Library | Free | Per-sound license ([FAQ](https://freesound.org/help/faq/), accessed 2026-11-08): **CC0** (anything), **CC BY** (commercial with credit: title, user, URL, license), **CC BY-NC** (no monetized use), legacy **Sampling+** (no ads). **API terms:** commercial use of the API "negotiated case by case with UPF"; rate limits unstated ([API ToS](https://freesound.org/help/tos_api/), accessed 2026-11-08) |

**Ambience bed per scene plus accents on the action**
- **Beds** (one per scene, 30–60 s loops, crossfaded):
  - Build a curated R2 library once from Freesound CC0 sounds, downloaded by hand, not through the API at runtime.
  - Add ElevenLabs SFX or Stable Audio 3 Small SFX for era-specific gaps such as "temple courtyard, distant chanting, wind through columns."
  - Tag each loop by era and location in a JSON manifest so Claude can choose.
- **Accents:**
  - Claude reads the shot list and Deepgram timestamps and emits a cue list of the form `{t, sfx_id|prompt, gain_db}`.
  - For generated action shots, run HunyuanVideo-Foley on just those clips, then gate and trim.

---

## 5. Automated mixing

### 5.1 Stems
Keep every film as separate 48 kHz WAV stems in R2:
- `vo`, `dialogue` (host), `music`, `amb`, `sfx`, plus `mix` and `mix_m+e` (music and effects, no voice).

Stems allow re-mixing per platform, later dubbing, and a quick music swap if a Content ID claim lands. For a library track that only exists mixed, [Demucs](https://github.com/facebookresearch/demucs) (MIT) can split it into stems. I did not re-verify its status today.

### 5.2 Ducking with ffmpeg (tested)
`sidechaincompress` options and defaults, checked locally with `ffmpeg -h filter=sidechaincompress` on ffmpeg 8.1: threshold 0.125, ratio 2 (1–20), attack 20 ms, release 250 ms, makeup 1, knee 2.83, link avg|max, detection rms|peak, level_sc 1, mix 1. `amix` has `normalize` (default true), which must be **off** or every stem gets scaled down. Production runs ffmpeg 7.1 (trixie), and these filters predate it.

This graph ran cleanly on synthetic inputs:

```bash
ffmpeg -i vo.wav -i music.wav -i amb.wav -filter_complex "
[0:a]aformat=sample_rates=48000:channel_layouts=stereo,asplit=2[vo][vosc];
[1:a]aformat=sample_rates=48000:channel_layouts=stereo,volume=-6dB[mus];
[mus][vosc]sidechaincompress=threshold=0.03:ratio=8:attack=20:release=400:makeup=1[ducked];
[2:a]aformat=sample_rates=48000:channel_layouts=stereo,volume=-18dB[amb];
[vo][ducked][amb]amix=inputs=3:normalize=0:duration=first[mix];
[mix]loudnorm=I=-14:TP=-1.5:LRA=11[out]" -map "[out]" -ar 48000 mix.wav
```

Tuning notes (practical guidance, not sourced):
- About 8–12 dB of gain reduction under speech.
- 300–600 ms release so music "breathes" back between sentences.
- Feed the sidechain from a DeepFilterNet-cleaned, high-passed VO copy so breaths and room noise don't trigger ducking.
- For scored films, a **keyframed duck** usually beats a compressor: Deepgram word timestamps produce `volume='if(between(t,a,b),0.2,1)':eval=frame` envelopes, which are predictable and avoid pumping. Keep `sidechaincompress` as a safety net.
- Duck ambience less than music, about 4–6 dB.
- Keep the two-pass loudnorm on the final mix only, never per stem.

### 5.3 Loudness targets
No platform publishes an official 2026 spec; these are consensus or measured values.

| Platform | Integrated | True peak | Notes / source |
|---|---|---|---|
| YouTube (long-form and Shorts) | **-14 LUFS** (turns loud content down, doesn't boost) | -1 dBTP | [forasoft 2026-06-05](https://www.forasoft.com/learn/audio-for-video/articles-audio/lufs-targets-per-platform-2026); one guide says -13 |
| TikTok | ~-14 (sources range -16 to -10) | -1 dBTP | [opus.pro](https://opus.pro/blog/best-loudness-normalizers); [soundbridge](https://www.soundbridge.io/mastering-for-streaming-your-2026-platform-guide) **[UNCONFIRMED]** |
| Instagram Reels | ~-14 (some say louder, -12 to -10) | -1 dBTP | same **[UNCONFIRMED]** |
| Broadcast/festival (if ever) | EBU R128 -23 LUFS | -1 dBTP | Standard |

**Recommendation:** keep the current -14 LUFS master with **TP -1.5 dBTP** (headroom for AAC/Opus transcodes).
- Shorts: hold LRA ≤ 7 LU so narration survives phone speakers.
- Films: LRA ≤ 11.
- A "hot" -11 LUFS TikTok/IG variant is optional. Test with a private upload before adopting it.

### 5.4 Dialogue cleanup
- **DeepFilterNet3**: RTF 0.19 single-threaded on an i5-8250U, so comfortably CPU real-time on Railway ([paper](https://arxiv.org/pdf/2305.08227)). MIT/Apache dual license per model cards; confirm the upstream LICENSE ([HF](https://huggingface.co/alshell7/hush-ai)). Apply it only to Rye's real footage. TTS output is already clean, and denoising it adds artifacts.
- Avoid NVIDIA RE-USE: non-commercial.
- ElevenLabs Voice Isolator is a paid fallback for very noisy clips (not price-checked today).

---

## 6. Recommended stacks and monthly cost

**Workload assumptions:**
- **Shorts:** 30 × ~45 s. About 700 chars of VO each, so ~21k chars and ~22.5 min.
- **Films:** 2 × 10 min. About 8.5k chars each, so ~17k chars and ~20 min.
- **Retakes:** ×2.5 on VO, so ~95k chars, ~105 min generated.
- **Music:** ~42 min final, ×2 iterations, so ~85 min generated.
- **SFX accents:** ~38 min generated.
- **Ambience:** ~45 min.
- **Foley video-to-audio:** on ~25% of runtime ×2, so ~1,280 s.
- **On-camera priestess lip-sync:** 10 shorts × 15 s + 2 films × 2 min, ×1.5 retakes, so ~585 s.

### (a) Lowest cost (about $20–25/mo)

| Layer | Choice | Est. $/mo |
|---|---|---|
| Narrator | Gemini 3.8 Flash TTS. 6,300 s × $0.000225/s ≈ **$1.40**; ≈$2.85 from Jan 2027; half on Batch | 1.50–3 |
| Priestess and Rye's clone | Chatterbox (MIT) zero-shot, batch on Railway CPU or a spare GPU. Kokoro for scratch VO | 0–5 (CPU time) |
| Score | Claude → MIDI → FluidSynth/sfizz with VSCO-2 CE and MuseScore General ($0), plus ~60 Lyria 3 songs × $0.08 for beds | ~5 |
| Ambience and SFX | Freesound CC0 library in R2 ($0), Stable Audio 3 Small SFX self-hosted ($0), MMAudio on fal for gaps (~$5, license caveat) | 0–5 |
| Lip-sync | Kling Lipsync via fal ~585 s × $0.014 ≈ $8 **[UNCONFIRMED rate]**. Fallback: Sync Hobbyist $5 + lipsync-2 ≈ $34 | 8 (to 34) |
| Mix | ffmpeg ducking + loudnorm, DeepFilterNet | 0 |
| **Total** | | **≈ $20–25** (up to ~$50 with Sync) |

Trade-offs:
- No cloned narrator of studio quality.
- Code-composed scores sound "indie," not orchestral.
- Two licenses to watch: MMAudio's weights and Lyria's output rights.

### (b) Best quality (about $180–200/mo)

| Layer | Choice | Est. $/mo |
|---|---|---|
| Voice, music, SFX | **ElevenLabs Pro $99.** Eleven v4 narrator, Rye's PVC, the priestess via Voice Design, Eleven Music v2.5 (304 gen-min, lossless downloads), SFX v3. At API rates the workload is only about $30 (TTS ≈$7.60, music ≈$12.75, SFX ≈$4.60, ambience ≈$5.40), so Pro is mostly buying lossless music, music minutes and headroom | 99 |
| Lip-sync | Sync Creator $19 + lipsync-2-pro 585 s × $0.08325 ≈ $49. Kling Avatar 2.0 Pro or OmniHuman for still-to-talking shots | ~70 |
| Foley | HunyuanVideo-Foley on fal, 1,280 s × $0.01 | ~13 |
| Music fallback / Content-ID-safe library | Epidemic Sound personal/commercial (~$10–20) **[UNCONFIRMED]** | 0–20 |
| Score craft | Claude cue sheets and leitmotifs feeding Eleven Music composition plans; code-rendered stingers for exact hits; ACE-Step LoRA as a house-sound experiment | 0 |
| Mix | Same ffmpeg graph with keyframed ducks, stems in R2, DeepFilterNet | 0 |
| **Total** | | **≈ $180–200** |

**Middle path** (likely the sweet spot, ~$45–60):
- ElevenLabs Creator $22: v4, 1 PVC, Voice Design, 62 music gen-min, plus credit overage.
- Sync Hobbyist with lipsync-2.
- The low-tier SFX stack.

Upgrade to Pro when monthly music exceeds about 60 minutes or lossless score downloads matter.

**Before committing, decide or confirm:**
1. Send ElevenLabs a written question: does a YouTube-distributed documentary count as "film" under the Music Terms?
2. Confirm Lyria 3 output commercial rights in the Gemini API terms.
3. Confirm the MMAudio-on-fal commercial license.
4. Migrate any ElevenLabs default voice IDs before 2026-12-31.
5. Listen-test the priestess voice on v3 vs v4, and Gemini vs ElevenLabs for the narrator, on one real 10-minute script.
