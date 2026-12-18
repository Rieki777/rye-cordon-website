# Enhance station: making real footage sound and look studio-grade, automatically

Research date: 2026-11-17. Scope: Rye's real footage (iPhone, often HDR; Riverside tracks; friends' phones), shot outdoors, in an RV and on a homestead, across every Studio lane (Divine Union, SEEDS, Regen Civics, Amora, ReGen Ship, and more). The pipeline is Node 22/TypeScript on Railway (CPU only), R2, and an ffmpeg renderer (production ffmpeg 7.1 on trixie, kept valid on 5.1). The renderer already tone-maps HDR and runs two-pass loudnorm to -14 LUFS. The Studio's total budget is about $450/month.

**Not repeated here:** the mixing graph, loudness targets and DeepFilterNet basics are in [`2026-11-08/audio.md` §5](../2026-11-08/audio.md). Beeble SwitchX/SwitchLight plans, SAM 3 / MatAnyone 2 mattes, `color-matcher` and grain matching are in [`2026-11-08/transform-vfx.md` §2.3 and §3](../2026-11-08/transform-vfx.md). This file only adds what is new or changed.

**How to read the sources:** every fact has a URL and a date. "Accessed 2026-11-17" means I read the live page today and it carries no date of its own. **[UNCONFIRMED]** marks figures that come only from third-party pages, from search snippets I could not open, or where sources disagree. **[TESTED]** marks things I ran today on the dev machine (ffmpeg 8.1, Windows, 16 logical cores) using only options that also exist in 5.1. **[GUIDANCE]** marks practical advice with no source.

---

## 0. TL;DR

1. **Voice: the default stays free and on CPU.** DeepFilterNet3 with an attenuation cap, then an ffmpeg EQ/de-ess/compress chain, then the existing loudnorm. A September 2026 CPU benchmark scored DeepFilterNet3 best on speech quality (PESQ 3.05 against 2.09–2.46 for ffmpeg `afftdn`/`arnndn`/RNNoise), at 22× real time on one core. At its default setting, though, it **deletes a music bed by about 42 dB**. With a 12 dB cap it made zero clips worse ([creativeainews, 2026-09-30](https://www.creativeainews.com/articles/deepfilternet-vs-rnnoise-vs-ffmpeg-noise-removal-2026/)).
2. **For bad rooms (RV echo, wind, crowds), route clips to a paid service automatically.** Auphonic does denoise, dereverb, leveler, AutoEQ, multitrack and loudness through one API for about $1–1.25 per hour of audio, and multitrack is billed by output length. ElevenLabs Voice Isolator costs **$0.12/min ($7.20/h)** and is the last resort for the worst clips. **Adobe Podcast Enhance has no public API** (partners only). **Dolby.io Media Enhance has been de-listed:** its docs now redirect to Dolby OptiView, which doesn't mention it.
3. **Picture: ffmpeg alone covers most of the job:** white balance (`colorcorrect=analyze=median`, `grayworld`), exposure (`normalize` with temporal smoothing), denoise (`hqdn3d`/`atadenoise`), stabilization (`vidstab`), LUT-based shot matching (`lut3d`), and crop or reframe. Only four things need a model: relighting, eye contact, matting, and real upscaling. None of the four belongs in the automatic path.
4. **Multi-camera sync can be done in Node with no extra dependencies.** A 40-line GCC-PHAT cross-correlation recovered a 2.345 s offset exactly between a 48 kHz source and a band-limited, noisy 44.1 kHz copy **[TESTED]**. BBC `audio-offset-finder` (Apache-2.0) and `syncstart` (MIT) are the Python fallbacks.
5. **DaVinci Resolve Studio on a GPU box is not practical as the automatic engine.** It costs $295 (on sale at $236), and since 21.1 scripting is Studio-only. On Linux it needs an NVIDIA GPU and cannot decode or encode AAC, it has no official container support, and its `-nogui` flag is only documented on community mirrors. Keep it as an optional finishing tool on Rye's desk.
6. **GPU serverless: use Modal for the open models.** Modal's Starter plan includes $30/month in free credits, and an L4 costs $0.80/h. At our volume, that likely covers all the open-model GPU work (matting, Resemble Enhance, FlashVSR on hero shots).
7. **Cost of the recommended station: about $0.05–0.40 per hour of raw footage in the automatic path**, plus per-second costs for hero shots: upscaling $0.008–0.02/s, relighting $0.10–0.30/s. At about 10 raw hours a month, plan on **$25–40/month**, well inside the $450.

---

## 1. Voice

### 1.1 Hosted services

| Service | What it does | API? | Price per hour of audio | Quality evidence | Music / ambience behavior | Source |
|---|---|---|---|---|---|---|
| **ElevenLabs Voice Isolator** | Extracts speech, removes noise, ambience and interference. Accepts video directly (MP4/MOV…). Max 500 MB and 1 h per file | Yes (`/audio-isolation`) | **$0.12/min = $7.20/h** API. Plans include minutes: Creator $22 = 183 min, Pro $99 = 825 min (these share credits with TTS) | No independent blind test found. Roundups call it strongest when voice is mixed with music or crowds **[UNCONFIRMED]** | It is an *isolator*: ambience is gone, so homestead birds, wind and room tone disappear. ElevenLabs says it is "not specifically optimized for isolating vocals from music". Expect a dry, close sound; blend some original back in | [ElevenLabs API pricing](https://elevenlabs.io/pricing/api), accessed 2026-11-17; [Voice Isolator docs](https://elevenlabs.io/docs/capabilities/voice-isolator), accessed 2026-11-17; [dupple roundup](https://dupple.com/learn/best-ai-audio-enhancement-tools) **[UNCONFIRMED]** |
| **Adobe Podcast Enhance Speech (v2)** | Speech rebuild, strong on reverb (per roundups) | **No public API.** An Adobe employee said in Feb 2025 there are no public APIs. Access is limited to B2B partners such as Wistia **[partner list UNCONFIRMED]** | App only: free tier; premium via Firefly Pro $19.99/mo **[UNCONFIRMED]** | Widely rated as the best "rescue" for poor speech, but no measured test | Speech-only rebuild; music under the voice is removed or garbled | [Adobe community thread, 2025-02](https://community.adobe.com/t5/adobe-podcast-discussions/podcast-api-to-clean-audio-using-ai/m-p/15176634); [cleanvoice blog](https://cleanvoice.ai/blog/adobe-podcast-api-review/) (competitor, biased) |
| **Auphonic** | Intelligent Leveler, multitrack mixdown with auto-ducking, AI denoise with separate noise/reverb/breath amounts, "keep or remove music" switch, AutoEQ (de-ess, de-plosive, per-speaker), filler/silence cutting, loudness targets (integrated, true peak, MaxLRA, dialog-norm). **New: Studio Voice (beta, 2026-07-21)**, a voice-rebuild model (`filtermethod=studiovoice`) that repairs clipped, codec-damaged or over-denoised voices and adds bandwidth extension | Yes, on every plan including free. 2026 changelog: full OpenAPI spec, presets by name, per-segment denoise settings, 10 h production limit | Recurring plans: **S 9 h/$11, M 21 h/$24, L 45 h/$49, XL 100 h/$99** per month, i.e. **about $0.99–1.22/h**. This is the official page, but the billing basis is unclear (it may be the annual rate). Third parties list monthly at $13–13.75 for S **[UNCONFIRMED]**. Free: 2 h/mo with a jingle. Minimum charge 3 min per production; re-running with the same inputs is free; **multitrack is billed by output duration** (1 h × 4 tracks = 1 h) | Mature, deterministic finishing. The classifiers treat music segments separately | Best-behaved of the paid options here: the leveler handles music segments "carefully", and the denoiser can keep music. Studio Voice is beta and its page says nothing about music; Auphonic suggests lowering noise/reverb amounts if the result sounds too clean | [Pricing](https://auphonic.com/pricing), accessed 2026-11-17; [Pricing FAQ](https://auphonic.com/help/web/pricing_faq.html), accessed 2026-11-17; [Features](https://auphonic.com/features), accessed 2026-11-17; [Studio Voice beta, 2026-07-21](https://auphonic.com/blog/2026/07/21/studio-voice-beta/); [Changelog](https://auphonic.com/changelog), accessed 2026-11-17 |
| **Dolby.io Media Enhance** | Formerly a speech/music enhance API | **De-listed.** Every `docs.dolby.io/media-apis/...` URL now 301-redirects to `optiview.dolby.com/docs/`, which covers only OptiView streaming and players. `api.dolby.com/media/enhance` still answers 401 (the endpoint exists but needs auth). No deprecation notice found. Communications APIs were sunset on 2024-07-30 | No current price found | n/a | n/a | Redirects checked with curl 2026-11-17; [OptiView docs](https://optiview.dolby.com/docs/), accessed 2026-11-17; [Communications sunset](https://docs.dolby.io/communications-apis) (search snippet) |
| **Cleanvoice** | Filler words, mouth sounds and breaths, noise, silence, "Studio Sound" enhancer, echo/reverb remover | Yes (API playground; "Speech Enhancement SDK"); custom endpoints on the Custom plan | Subscription **$11/10 h, $28/30 h, $90/100 h ($0.90–1.10/h)**; pay-as-you-go $2.20–1.50/h; custom from $0.01/min; startup program up to 200 free API hours | Vendor claims only | Not stated | [Pricing](https://cleanvoice.ai/pricing/), accessed 2026-11-17 |
| **Descript (Studio Sound)** | Studio Sound and other Underlord actions | **API in open beta since 2026-05-14** (import, projects, Underlord actions incl. Studio Sound); MCP endpoint | Plan-based: Creator ~$24–35/mo for ~30 media hours; Studio Sound ~10 AI credits per use **[UNCONFIRMED]** | n/a | Studio Sound is a voice rebuild; behavior on music not documented | [Newsfile release, 2026-05-14](https://www.newsfilecorp.com/release/297461/Descript-Launches-API-in-Open-Beta-with-Editing-and-Workflow-Updates) (search snippet; page empty when fetched); [sonix pricing summary](https://sonix.ai/resources/descript-pricing/) **[UNCONFIRMED]** |

### 1.2 Open models

| Model | License | Sample rate | Speed (CPU / GPU) | Quality evidence | Music / ambience | Verdict | Source |
|---|---|---|---|---|---|---|---|
| **DeepFilterNet3** (`deep-filter` 0.5.6) | MIT or Apache-2.0 | 48 kHz full-band (CLI takes 48 kHz WAV only) | **22× real time on one core** (10-min file in 27 s, 263 MB RAM). More cores do not help. 1 h of audio is about 2.7 core-min, **≈ $0.002 on Railway** | Best PESQ of the CPU options on 824 VoiceBank-DEMAND clips (3.05) and on every creator set. At default it made 14/824 clips worse; with a 12 dB cap, 0 | **At default it removes 41.8 dB of a voice-free music bed;** voice over music scored 1.30, the worst of all tools. With the 12 dB cap: 12 dB removal, and 3.54 on voice-over-music | **Default, but always capped** (12–18 dB) | [creativeainews, 2026-09-30](https://www.creativeainews.com/articles/deepfilternet-vs-rnnoise-vs-ffmpeg-noise-removal-2026/); [GitHub](https://github.com/Rikorose/DeepFilterNet), accessed 2026-11-17 (no 2024+ news; maintenance quiet) |
| **ffmpeg `afftdn` / `arnndn`** | LGPL (ffmpeg) | any | 415× / 234× real time on one core | PESQ 2.09 / 2.15 (barely above untouched 1.97). `arnndn` made 188/824 clips worse. `afftdn` was best for Whisper WER (3.82%) | `afftdn` leaves music alone (0 dB); `arnndn` removes 10 dB | Use `afftdn` only as a gentle hiss fallback | same benchmark |
| **Resemble Enhance** | MIT | Trained on 44.1 kHz | GPU in practice. PyTorch on CPU is ~7.5× slower than an MLX port that does 6.5 s in 1.7 s on an M4 Max, so **≈ 2× slower than real time on CPU**. Replicate runs it on a T4 at ~$0.015/run | Best DNS-MOS in an academic comparison (Hi-ResLDM paper). Generative: spectrograms show harmonic-structure changes | Speech-only generative model. Expect damage to music or ambience **[GUIDANCE]** | GPU rescue for badly damaged speech only, with A/B review | [GitHub](https://github.com/resemble-ai/resemble-enhance), accessed 2026-11-17; [Hi-ResLDM arXiv 2409.11145](https://arxiv.org/html/2409.11145v2); [MLX port](https://huggingface.co/multimodalart/resemble-enhance-mlx); [Replicate](https://replicate.com/lucataco/resemble-enhance), accessed 2026-11-17 |
| **VoiceFixer** | MIT | up to 44.1 kHz | no benchmarks; ~10 GB Docker image | **Lowest** scores in the same academic comparison; penalized for "altering the speaker's pitch and tone" | Speech-only | **Skip.** It changes Rye's voice | [GitHub](https://github.com/haoheliu/voicefixer), accessed 2026-11-17; [arXiv 2409.11145](https://arxiv.org/html/2409.11145v2) |
| **ClearerVoice-Studio** (Alibaba; MossFormer2_SE_48K, FRCRN, MossFormer2_SR_48K super-resolution, target-speaker extraction incl. audio-visual) | Apache-2.0 (code and 48 kHz weights; training data partly private) | 16/48 kHz SE; SR to 48 kHz | No published CPU numbers **[UNCONFIRMED]** | Own SpeechScore tests vs Resemble Enhance and DeepFilterNet (table not retrieved). Third-party: PESQ 3.16 / STOI 0.95 on VoiceBank+DEMAND **[UNCONFIRMED]**. Its SpeechScore toolkit includes **DNSMOS, NISQA and DISTILL_MOS**, which are useful as automatic QC metrics | Speech-only; the SR model expects clean input | **Worth a bake-off against DFN3.** Use SpeechScore for QC | [GitHub](https://github.com/modelscope/ClearerVoice-Studio), accessed 2026-11-17; [HF MossFormer2_SE_48K](https://huggingface.co/alibabasglab/MossFormer2_SE_48K); [PyPI clearvoice](https://pypi.org/project/clearvoice/) |
| **Apollo** | **CC BY-SA 4.0** | 44.1 kHz test | GPU preferred; chunking for long files | Restores **MP3-compressed music** (24–128 kbps) | Music model, not voice | Not needed. Only relevant if a lossy music bed must be repaired; ShareAlike terms need reading | [GitHub](https://github.com/JusperLee/Apollo), accessed 2026-11-17; [arXiv 2409.08514](https://arxiv.org/html/2409.08514v2) |
| **AudioSR** | MIT | to 48 kHz | Diffusion; slow ("optimize inference speed" still a TODO). Replicate L40S ~$0.019/run | Versatile (speech, music, SFX). Fails on unusual cut-offs (e.g. MP3 holes) and on heavy noise or reverb | Works on music | Skip. Auphonic Studio Voice or ClearerVoice SR cover bandwidth extension for speech | [GitHub](https://github.com/haoheliu/versatile_audio_super_resolution), last changelog 2025-06-28 |
| **StuPASE** (Cisco, 2026) | Apache-2.0 | **16 kHz mono only** | 561M params, GPU | Generative denoise **+ dereverb**, "low hallucination" claimed without figures | Speech-only | Research candidate for RV echo. Its 16 kHz output needs bandwidth extension afterwards | [HF model card](https://huggingface.co/cisco-ai/stupase), accessed 2026-11-17 |
| NVIDIA SE dereverb (NeMo), RE-USE | Research / non-commercial | 16 kHz | GPU | - | - | **Excluded** (non-commercial) | [HF se_der_sb_16k_small](https://huggingface.co/nvidia/se_der_sb_16k_small); audio.md §5.4 |

**What the benchmark means for us:** don't feed denoised audio to transcription. In the same test, no tool reduced Whisper's error rate. Transcribe the original and denoise only the copy that gets published ([creativeainews, 2026-09-30](https://www.creativeainews.com/articles/deepfilternet-vs-rnnoise-vs-ffmpeg-noise-removal-2026/)).

### 1.3 RV and room echo (de-reverb)

There is no real dereverb filter in ffmpeg. The options, in automation order:

| Option | How | Cost | Risk |
|---|---|---|---|
| **Auphonic** "Remove Reverb" amount (separate from noise) | API preset per lane | ~$1.1/h | Too much reverb removal sounds robotic; Studio Voice is designed to repair that afterwards ([blog, 2026-07-21](https://auphonic.com/blog/2026/07/21/studio-voice-beta/)) |
| **ElevenLabs Voice Isolator** | API | $7.20/h | Strips all ambience |
| **Adobe Enhance v2** | Rye, by hand in the app or Premiere | Free / Firefly | No automation |
| **StuPASE** | GPU, 16 kHz then bandwidth extension | ~GPU minutes | Research-grade, generative |
| **Capture-side fixes** [GUIDANCE] | Lav or Riverside mic in the RV, soft furnishings off-camera, mic within 30 cm | $0 | Much better than any post fix |

### 1.4 Wind

- **At capture:** on iPhone 16 and later, wind noise reduction is **on by default** for Stereo and Spatial recording (Settings → Camera → Record Sound). It cannot repair audio already recorded. **Audio Mix "Studio"** in Photos reduces noise and echo, but only for Spatial Audio recordings. Since iOS 26 it is available to third-party apps, but it runs on the phone, so it is a manual step ([MacRumors how-to](https://macrumors.com/how-to/iphone-16-edit-spatial-audio-in-video-audio-mix); [Tom's Guide on iOS 26](https://www.tomsguide.com/phones/iphones/ios-26-lets-third-party-apps-access-these-two-big-iphone-camera-features-what-we-know), both via search 2026-11-17 **[UNCONFIRMED detail]**).
- **In post:** a 100–150 Hz high-pass removes most wind rumble [GUIDANCE], then DFN3 (capped). Send severe gusts to Auphonic, then to the ElevenLabs isolator. No open, maintained wind-specific model was found; the diffusion wind model of Lemercier et al. is research code ([arXiv 2306.12867](https://arxiv.org/abs/2306.12867v1)). CrumplePop WindRemover AI is a plugin only, with no API ([fxfactory](https://fxfactory.com/info/windremoverai2/)).

### 1.5 The ffmpeg voice chain (CPU, 5.1-safe) [TESTED]

This ran cleanly on ffmpeg 8.1 using only filters and options that exist in 5.1. A 10 s clip took 0.14 s, about 70× real time. Apply it **after** DFN3 and **before** the existing mix and loudnorm:

```bash
ffmpeg -i vox_dfn.wav -af "\
highpass=f=80:poles=2,\
equalizer=f=250:t=q:w=1.2:g=-2.5,\
equalizer=f=3500:t=q:w=1.0:g=2,\
deesser=i=0.35:m=0.5:f=0.5,\
acompressor=threshold=-21dB:ratio=3:attack=8:release=120:knee=4:makeup=3dB,\
alimiter=limit=-1.5dB" -ar 48000 vox.wav
```

- Starting values (not sourced): cut "mud" at 250 Hz, add presence at 3.5 kHz, gentle 3:1 compression. Raise the high-pass to 120–150 Hz for wind or handling noise.
- Make these values **per-lane presets** (Divine Union satire can be punchier; SEEDS and homestead content keeps more air and ambience).
- `adynamicequalizer` changed its options after 5.1 (my first attempt failed on a threshold range). Keep it out of the 5.1-valid path.
- `dialoguenhance` (5.1+) is for stereo or center-channel upmix, not mono speech cleanup.

**DFN3 call:** `deep-filter --atten-lim <dB> in48k.wav -o outdir/`. The flag name is from memory; confirm with `deep-filter --help` **[UNCONFIRMED]**. Use a 12 dB cap by default and 18 dB for clips flagged as noisy.

---

## 2. Picture

### 2.1 What ffmpeg can do alone, and what needs a model

| Task | ffmpeg-only (CPU, 5.1-valid) | Needs a model / service | Auto-safe? |
|---|---|---|---|
| White balance | `colorcorrect=analyze=median` (gray-world style, since 5.0), `grayworld` (5.0), `colortemperature` (4.4) | AWB research exists for stills only ([Afifi et al., arXiv 2504.05623](https://arxiv.org/abs/2504.05623)) | Yes, at partial strength |
| Exposure | `normalize=smoothing=N:independence=0:strength=0.3–0.6` (temporal smoothing prevents flicker), `eq`, `curves`, `deflicker` | Face-aware target (see 2.3) needs a face detector | Yes, if capped |
| Shot matching across 5–6 cameras | `lut3d` applies a fitted `.cube` | Fit LUTs with `color-matcher` (MKL / hm-mvgd-hm) or `camera_match` (3×3 matrix, RBF 3D LUT, `.cube` export) | Matrix: yes. Full 3D LUT: review |
| Low-light denoise | `hqdn3d`, `atadenoise` (≈3× faster than real time on 2 threads) **[TESTED]**; `nlmeans` is **8× slower than real time** on CPU **[TESTED]**; `bm3d` slower still | Topaz Nyx/precision (API), SeedVR2 restore | Light `hqdn3d`: yes |
| Stabilization | `vidstabdetect` + `vidstabtransform` (libvidstab is in Debian trixie's libavfilter10) | Gyroflow (gyro data) | Only on clips flagged as shaky |
| Upscaling | `scale=...:flags=lanczos` (sharpening only, no new detail) | FlashVSR, SeedVR2, Topaz | Lanczos: yes. Generative: no |
| Relighting | none (only `eq`/`curves` exposure) | Beeble, fal relight models, NVIDIA Relighting, Resolve Relight | **No** |
| Eye contact | none | NVIDIA Maxine, Sieve, Captions/Descript apps | **No** |
| Background blur or replace | `boxblur` + `alphamerge`/`overlay` once a matte exists | RVM, MediaPipe selfie segmentation, SAM 3/MatAnyone 2 | Blur: mostly. Replace: no |
| Auto-reframe | `crop` driven by a `sendcmd` file of smoothed x positions | Face detector (MediaPipe BlazeFace) | Yes, single speaker |
| HDR to SDR | already in the renderer (`zscale`/`tonemap`; `libplacebo` also in trixie) | - | Yes |

Version notes: the `colorcorrect` analyze modes landed in August 2021 (so 5.0+). A NULL-pointer fix for analyze-mode selection landed in FFmpeg master **today, 2026-11-17** ([commit log via GitHub API](https://api.github.com/repos/FFmpeg/FFmpeg/commits?path=libavfilter/vf_colorcorrect.c)). Test `analyze=` on the production 7.1 build with real inputs, and don't switch modes at runtime with `sendcmd`. `grayworld` and `adynamicequalizer` are 5.0; `dialoguenhance` is 5.1; the Whisper filter is 8.0; an ONNX Runtime DNN backend arrives in 9.0, which could later host DFN-style models inside ffmpeg ([FFmpeg Changelog](https://raw.githubusercontent.com/FFmpeg/FFmpeg/master/Changelog), accessed 2026-11-17). Trixie's libavfilter10 links libvidstab 1.1, zimg and libplacebo ([packages.debian.org](https://packages.debian.org/trixie/libavfilter10), accessed 2026-11-17).

**Measured CPU cost [TESTED]:** synthetic noisy 1080p30 clip, 10 s, `-threads 2`, including decode, on the dev machine. Railway vCPUs may be slower.

| Filter | Time for 10 s | × real time |
|---|---|---|
| `hqdn3d=4:3:6:4.5` | 3.3 s | 3.0× faster |
| `atadenoise` | 3.4 s | 2.9× faster |
| `colorcorrect=analyze=median,normalize=smoothing=30:independence=0:strength=0.5` | 3.4 s | 2.9× faster |
| `vidstabdetect` | 3.6 s | 2.8× faster |
| `vidstabtransform` + `unsharp` | 6.4 s | 1.6× faster |
| `nlmeans=s=3:p=7:r=9` | 79.7 s | **8× slower** |

### 2.2 Shot matching across many phones (the synced-frames trick)

The sync step (section 3) gives us **frames from the same moment from every camera**. That is the best possible input for a color transfer, because the scene and light are identical and only the camera differs.

1. Per scene, pick a **hero camera**: the main iPhone, after tone-mapping and the neutral WB and exposure pass.
2. For each other camera, sample 8–12 synced frame pairs, avoiding motion blur.
3. Fit a transform: start with a **3×3 matrix plus per-channel gain**, which overfits less ([`camera_match`](https://pypi.org/project/camera-match/), MIT per PyPI **[license UNCONFIRMED]**), or a distribution transfer (`color-matcher` MKL / `hm-mvgd-hm`, see transform-vfx.md §2.3). Distribution transfer needs no pixel alignment, so different angles are fine, as long as the frames show similar content.
4. Bake the result into a `.cube` once per camera per scene and apply it with `lut3d`. **Never refit per frame**, or the color will flicker.
5. Blend at 60–80% strength by mixing `lut3d` output with the original ([GUIDANCE]). A wide shot full of green grass will pull a close-up of a face green if matched at 100%.
6. Use a quick ColorChecker shot at the start of a multi-phone shoot when it's convenient. `camera_match` and `AB_ColorChecker` can then fit exact per-camera matrices ([camera_match](https://pypi.org/project/camera-match/); [AB_ColorChecker](https://github.com/blakieman/AB_ColorChecker), MIT).

Commercial alternatives (Light Illusion MatchLight, Master Match, Nuke C_ColourMatcher) are desktop tools, not APIs ([search, 2026-11-17](https://lightillusion.com/matchlight_manual.html)).

### 2.3 Face-aware exposure and skin

- **Exposure [GUIDANCE]:** run MediaPipe face detection (CPU) at 2–5 fps. Take the per-shot median face luma and apply one constant gain or gamma per shot (`eq=gamma=` or `curves`), capped at about ±0.7 stop. Then let `normalize` handle the rest at low strength. This keeps faces consistent from the RV interior to the bright homestead.
- **Skin:** no automatic skin retouch. It changes how real people look, and that conflicts with the consent rules in transform-vfx.md §5. Resolve 21 Studio added an AI Face Reshaper and Face Age Transformer ([PetaPixel, 2026-06-03](https://petapixel.com/2026/06/03/davinci-resolve-21-officially-released-with-new-photo-editing-ai-tools/)). Treat these as manual tools only.

### 2.4 AI relighting (hero shots only)

| Tool | Access | Price | Notes | Source |
|---|---|---|---|---|
| **Beeble SwitchLight 3.0** | **Not on the API.** Beeble's developer page says only SwitchX is API-available; SwitchLight is app-only (plans in transform-vfx.md §3) | App plans | Best-known PBR relight | [developer.beeble.ai/pricing](https://developer.beeble.ai/pricing), accessed 2026-11-17 |
| **Beeble SwitchX API** | REST, public beta | **$0.10 / 30 frames at 720p, $0.30 / 30 frames at 1080p** (≈ $0.30/s at 30 fps, **$1,080/h**). Build tier: prepaid, $50 minimum top-up, 5 concurrent jobs, $5,000/mo cap. "Powered by Beeble" attribution for public apps | Keeps the subject's original pixels and relights them into a new scene | same; [Digital Production, 2026-04-10](https://digitalproduction.com/2026/04/10/switchx-api-for-video-transformations-in-your-pipeline/) |
| **fal `id-v2v/relight`** | fal API | **$0.20/s** (search snippet) | Relights from a relit reference frame, "preserving subjects and performance", commercial license | [fal model page](https://fal.ai/models/fal-ai/id-v2v/relight): **404 when fetched 2026-11-17; [UNCONFIRMED], may be withdrawn** |
| **fal `lightx/relight`** | fal API | **$0.10/s** (search snippet) | Relight plus recamera | [fal page](https://fal.ai/models/fal-ai/lightx/relight/api): **404 on 2026-11-17 [UNCONFIRMED]** |
| **MiniMax H3 Max Relight** (fal) | fal API | not found | video + reference image | [fal llms.txt](https://fal.ai/models/minimax/h3-max/relight/llms.txt) (search snippet) **[UNCONFIRMED]** |
| **NVIDIA Relighting** (AI for Media) | Downloadable | NVIDIA AI Enterprise licensing | Relights a person to match a 360 HDRI | [build.nvidia.com model card](https://build.nvidia.com/nvidia/relighting/modelcard) (content not readable when fetched) **[UNCONFIRMED]** |
| **Resolve Studio Relight** | Desktop | in $295 license | 21 made it up to 2× faster | [PetaPixel, 2026-06-03](https://petapixel.com/2026/06/03/davinci-resolve-21-officially-released-with-new-photo-editing-ai-tools/) |
| **TC-Light** (research) | Open paper | - | Temporally consistent video relight from IC-Light | [arXiv 2506.18904](https://arxiv.org/pdf/2506.18904v3) |

Verdict: **not automatic.** At $0.10–0.30 per second, relighting a whole one-hour raw costs $360–1,080. Use it for 5–20 s hero shots that Rye approves.

### 2.5 Low-light denoise and upscaling

**Denoise.** Most current low-light video research works on RAW sensor data (AIM 2025 challenge, Samsung CVPR 2026). iPhone HEVC is already processed, so those models don't apply ([AIM 2025 challenge, arXiv 2508.16830](https://huggingface.co/papers/2508.16830); [CVPR 2026 slides](https://cvpr.thecvf.com/media/cvpr-2026/Slides/37087.pdf)).
- **Default:** light `hqdn3d` on clips flagged as dark and noisy, then grain to taste.
- **Hero shots:** Topaz precision or Nyx through the Topaz API.

| Upscaler | License / access | Price | Cost per hour of 1080p30 output (my arithmetic: 1080p30 for 1 h ≈ 223,950 megapixels) | Quality risk | Source |
|---|---|---|---|---|---|
| **Topaz precision** (Proteus/Iris/Nyx; also denoise, HDR) via Topaz API | Commercial | 2 credits per generated gigapixel; table: 720p→1080p **13 credits/min**, 1080p→4K 29. Developer plan **$50/mo = 500 credits ($0.10/credit)**; Scale $240 = 3,000 | 13 × 60 × $0.10 ≈ **$78/h** | Low hallucination ("precision") | [Topaz video pricing](https://developer.topazlabs.com/getting-started/model-pricing/video-models.md), accessed 2026-11-17; [Topaz API page](https://www.topazlabs.com/api) (search snippet) |
| **Topaz Proteus on fal** | fal | $0.01/s ≤720p, **$0.02/s ≤1080p**, $0.08/s above; 60 fps doubles | **$72/h** | Low | [fal](https://fal.ai/models/fal-ai/topaz/upscale/video), accessed 2026-11-17 |
| **Topaz Starlight** (generative) | Topaz/fal/Runware | ~70 credits/min at 1080p (≈ $7/min) | ~$420/h | Generative; can change faces | Topaz pricing page above; [fal/Runware listings](https://runware.ai/docs/models/topazlabs-starlight-precise-2-5.md) **[UNCONFIRMED]** |
| **FlashVSR v1.1 / FlashVSR+** | Apache-2.0; ~17 fps at 768×1408 on one A100; needs Block-Sparse Attention (A100/H-class; RTX 40/50 untested) | fal `flashvsr-plus` **$0.000125/MP**; fal `flashvsr` $0.0005/MP; `openimaginglab/flashvsr-plus` ≈ $0.13 per 121 frames at 1080p (the pages disagree) | fal plus: **≈ $28/h**; self-host on a Modal A100-80 ($2.50/h): roughly 1.7–3.5 h of GPU, **≈ $4–9/h** [estimate] | One-step diffusion; built for 4×; can invent texture | [GitHub](https://github.com/OpenImagingLab/FlashVSR), accessed 2026-11-17; [fal flashvsr](https://fal.ai/models/fal-ai/flashvsr/upscale/video); [fal flashvsr-plus](https://fal.ai/models/fal-ai/flashvsr-plus) |
| **SeedVR2** (3B/7B) | Apache-2.0 code (weights license not stated separately); 1080p needs 4× H100-80G | fal **$0.001/MP** (121 frames at 1080p = $0.25) | **≈ $224/h** | Over-sharpens lightly degraded input; weak on heavy degradation and large motion | [GitHub](https://github.com/ByteDance-Seed/SeedVR), accessed 2026-11-17; [fal docs](https://fal.ai/docs/model-api-reference/video-generation-api/seedvr-upscale.md) |

Verdict: footage that is already 1080p+ **gets no upscale.** Friend footage below 1080p gets `lanczos` automatically. Upscale with Topaz precision or FlashVSR+ only when Rye flags a shot.

### 2.6 Stabilization: vidstab vs Gyroflow

- **ffmpeg vidstab:** two passes, CPU, about 1–3× faster than real time **[TESTED]**. Works on any file. Risks: warping on fast pans, and a crop or zoom. Use `optzoom=1` and moderate `smoothing` (e.g. 15–30). Apply only when a cheap motion analysis flags a handheld walking shot, because iPhone video already has optical and electronic stabilization (OIS/EIS) [GUIDANCE].
- **Gyroflow:** a headless CLI exists (`--preset`, `-p` output JSON, `--watch` folder, optical-flow motion estimation since 1.7.0, exit codes 0/1/2) ([CLI docs](https://docs.gyroflow.xyz/app/advanced-usage/command-line-cli), accessed 2026-11-17). But **the native iPhone Camera app does not record gyro data that Gyroflow can use.** Its mobile-phone page lists only logging apps for iPhone (Sensor Logger, G-Field Recorder, Gyro, GyLog, GyLog Cam), and no iPhone app that records video plus gyro together ([mobile phones page](https://docs.gyroflow.xyz/app/getting-started/supported-cameras/mobile-phones), accessed 2026-11-17). Its optical-flow mode needs no gyro, but it is GPU-oriented and adds a second toolchain.
- **Verdict:** vidstab in the automatic path; Gyroflow only if Rye adopts a gyro-logging camera app for action shots.

### 2.7 Eye-contact correction

| Option | Status | Price | Source |
|---|---|---|---|
| **NVIDIA Maxine Eye Contact NIM** (v1.5 tag dated 2026-09-30; streaming or transactional file mode) | Free hosted "Try API" on build.nvidia.com for testing. **Production self-hosting needs NVIDIA AI Enterprise: $4,500 per GPU per year** (90-day evaluation available) | $375/mo equivalent, **over budget** | [NIM docs, updated 2026-11-16](https://docs.nvidia.com/nim/maxine/eye-contact/latest/overview.html); [NGC](https://catalog.ngc.nvidia.com/orgs/nim/nvidia/containers/maxine-eye-contact/latest); [AI Enterprise pricing](https://docs.nvidia.com/ai-enterprise/planning-resource/licensing-guide/latest/pricing.html) (via search; reseller prices ~$4,750) |
| **Sieve eye-contact-correction** | Listed at $0.20/min ($12/h), earlier $0.10/min. **Sieve has pivoted to supplying data to AI labs;** its pricing URL now 404s, and one source says the video API "disappeared by July 2026" | $12/h if alive | [Sieve function page](https://sievedata.com/functions/sieve/eye-contact-correction); [Sieve "reintro" blog](https://sieve.ai/blog/reintro); [simplify.jobs](https://simplify.jobs/c/Sieve) **[UNCONFIRMED: API status]** |
| **Captions** | Eye contact in the consumer app only; the API covers captions and the Mirage video model ($0.175/s) | app plan | [Captions API pricing, modified 2026-04-10](https://captions.ai/help/docs/api/pricing) |
| **Descript** | Eye Contact exists in the app; not confirmed among API actions | plan credits | see 1.1 **[UNCONFIRMED]** |

Verdict: **leave it out of the automatic path.** Gaze redirection is a face edit that viewers notice when it fails, and the only robust engine is priced for enterprises. The cheaper fix is at capture: put the script or a prompter right beside the lens [GUIDANCE].

### 2.8 Background blur or replace

- **RobustVideoMatting:** GPL-3.0, no seed mask needed. 172 fps HD on an RTX 3090 for tensor throughput only; real file conversion is "much slower". ONNX runs on CPU and CUDA ([GitHub](https://github.com/PeterL1n/RobustVideoMatting), accessed 2026-11-17). Running it as a server-side tool doesn't distribute it, but have GPL-3.0 reviewed if the Studio code is ever shipped **[GUIDANCE]**.
- **Cost on a Modal L4 ($0.80/h):** at a realistic 30–60 fps, 1 h of 30 fps footage takes 30–60 GPU-minutes, **≈ $0.40–0.80** [estimate]. Matte only the kept segments.
- **Blur** is fairly safe. **Replacement** needs hair-quality mattes (MatAnyone 2, Beeble) and Rye's review (transform-vfx.md §3).

### 2.9 Auto-reframe (16:9 to 9:16) with face tracking

- **Open:** MediaPipe BlazeFace or FaceLandmarker on CPU at about 5 fps. Smooth the x-center (a critically damped spring or a one-euro filter), add hysteresis so the frame doesn't twitch, and write a `sendcmd` file for `crop`. For two-person shots, pick the speaker by **Deepgram diarization timestamps** (already in the pipeline) rather than by guessing from mouth movement. Reference implementations include [pyautoflip](https://pypi.org/project/pyautoflip/) (MIT, AutoFlip rewrite; the original AutoFlip is no longer supported) and OpenShorts / opensource-clipping (MediaPipe + smooth pan) ([search, 2026-11-17](https://mintlify.wiki/mutonby/openshorts/features/ai-cropping)).
- **Hosted:** Sieve autocrop was $6.63/h, with the same API-status caveat as above. Resolve Studio has Smart Reframe ([Blackmagic Studio page](https://www.blackmagicdesign.com/products/davinciresolve/studio), accessed 2026-11-17).

---

## 3. Multi-source sync

Sources: Rye's iPhone, friends' phones, Riverside per-speaker WAVs, and occasionally a separate recorder.

| Tool | Method | License | Notes | Source |
|---|---|---|---|---|
| **In-pipeline GCC-PHAT (Node)** [TESTED] | Decode the first 60 s of each file to 8 kHz mono f32 (`ffmpeg -ac 1 -ar 8000 -af highpass=100,lowpass=3800 -f f32le -`), FFT both, multiply B × conj(A), whiten by magnitude (PHAT), inverse FFT, take the peak | ours | **Recovered a 2.345 s offset exactly** between a 48 kHz master and a high/low-passed, noise-added, 44.1 kHz copy. Pure TS, no dependencies, under 1 s | scratch test 2026-11-17 |
| **BBC audio-offset-finder** | Cross-correlation of standardized MFCCs, ~0.01 s accuracy | Apache-2.0 | CLI `--find-offset-of a.wav --within b.wav`; last push 2024-06-26 | [PyPI](https://pypi.org/project/audio-offset-finder/); [ecosyste.ms](https://awesome.ecosyste.ms/projects/github.com%2Fbbc%2Faudio-offset-finder) |
| **syncstart** | ffmpeg extract + FFT correlation; optional denoise/normalize; `-v` compares video | MIT | `from syncstart import file_offset` | [GitHub](https://github.com/rpuntaie/syncstart/) |

**How it fits the pipeline [GUIDANCE]:**
1. **Pick a reference per scene:** the longest continuous recording with clean speech, usually Riverside or Rye's phone.
2. **Correlate every other source against it.** Use a 60 s window first; if the peak is weak, slide the window (sources may start minutes apart). Confidence = peak ÷ the median of |correlation| outside ±50 ms. Below a threshold, flag the clip for Rye.
3. **Check drift:** correlate a second window near the end of each overlap. If the two offsets differ by more than half a frame (~17 ms at 30 fps), resample that source's audio (`aresample=async=1` or a fixed `atempo`) and retime the video. Phone clocks drift slightly and VFR iPhone files make it worse, so **convert VFR to CFR at ingest**.
4. **Store offsets in the edit plan** (seconds, plus drift ppm), not as re-encoded media. Then the cut station places clips with `-itsoffset` / `adelay` / `trim` in one render.
5. **Pick the audio:** for each speaker, Riverside track > lav > nearest phone. Other phones' audio is used only for sync and room tone.

---

## 4. Headless pro tools

### 4.1 DaVinci Resolve Studio on a GPU box

| Question | Finding | Source |
|---|---|---|
| Price | **$295** perpetual (currently $236 on sale). Version 21 | [Blackmagic Studio page](https://www.blackmagicdesign.com/products/davinciresolve/studio), accessed 2026-11-17 |
| Scripting | Python/Lua plus remote scripting. **Since 21.1, scripting was removed from the free edition** ("moved the ability to script in Python to the Studio version") | [Puget Systems, 2026-09-10](https://www.pugetsystems.com/blog/2026/09/10/how-davinci-resolve-free-v21-1-scripting-changes-affect-puget-bench/); [Resolve 21 readme](https://www.blackmagicdesign.com/support/content/readme/59dd4eef1f4941c29fb8dc48b33f5c87) (search snippet) |
| Headless | `-nogui` launch flag disables the UI while the scripting APIs keep working. This comes from a community mirror of the bundled scripting README (2022). Remote-render mode is `-rr` | [resolvedevdoc mirror](https://resolvedevdoc.readthedocs.io/en/latest/API_intro.html) **[UNCONFIRMED on 21.x Linux]** |
| Linux | Officially supported only with an **NVIDIA** GPU. **No AAC decode or encode on Linux** (silent tracks; MP4 export needs PCM/WAV and an ffmpeg remux). Reports conflict on native H.264/HEVC on Linux | [BMD forum](https://forum.blackmagicdesign.com/viewtopic.php?p=1024570); [CachyOS, 2025-12](https://discuss.cachyos.org/t/no-sound-in-davinci-resolve/20118.md); [MainConcept](https://blog.mainconcept.com/davinci-resolve-studio-project-rendering-linux-macos) |
| Containers | Community only (fat-tire/resolve, davincibox with "limited testing" on Studio) | [fat-tire/resolve](https://www.github.com/fat-tire/resolve); [davincibox](https://github.com/zelikos/davincibox) |
| What it would add | Voice Isolation, Magic Mask, Super Scale, Smart Reframe, Speed Warp, Relight, Face tools, color match | Blackmagic page above; [PetaPixel, 2026-06-03](https://petapixel.com/2026/06/03/davinci-resolve-21-officially-released-with-new-photo-editing-ai-tools/) |

**Verdict: not practical as the automatic engine.**
- **Serverless won't fit:** an always-on GPU VM is needed, because license activation and the GUI stack don't suit serverless.
- **Running cost:** a RunPod L4 pod at $0.44–0.69/h for 2 h/day is about $26–41/mo, plus the $295 license ([RunPod pricing](https://www.runpod.io/pricing), accessed 2026-11-17).
- **Linux AAC gap:** every iPhone file's audio has to be pre-converted.
- **Fragile:** the scripting API changed twice in two years (free-edition removals in 19.1 and 21.1).
- **Where it does make sense:** as **Rye's own finishing tool on his desktop**, for hero grades, Relight and Magic Mask, fed by an exported timeline (FCPXML/EDL) from the Studio.

### 4.2 Alternatives

| Tool | Fit | Note |
|---|---|---|
| **ffmpeg + libplacebo** (already in trixie) | Primary engine | GPU tone-mapping and scaling via Vulkan if a GPU box ever appears |
| **VapourSynth** | Optional CPU/GPU filter host for heavier denoise (BM3D CUDA, etc.) | Scriptable in Python **[UNCONFIRMED: not researched this session]** |
| **MLT / `melt`** (Kdenlive's engine) | Headless timeline render | **[UNCONFIRMED: not researched this session]** |
| **Gyroflow CLI** | Stabilization only | see 2.6 |
| **Auphonic API** | The "headless pro audio tool" | see 1.1 |

---

## 5. GPU serverless for the open models

| Platform | L4 / 24 GB | A100 80 GB | H100 | Free credits | Billing gotchas | Source |
|---|---|---|---|---|---|---|
| **Modal** | **$0.000222/s ≈ $0.80/h** (T4 $0.59/h, A10 $1.10/h, L40S $1.95/h) | $0.000694/s ≈ $2.50/h | $0.001097/s ≈ $3.95/h | **$30/month on Starter ($0 base)** | Per-second; CPU $0.0000131/core/s | [modal.com/pricing](https://modal.com/pricing), accessed 2026-11-17 |
| **RunPod Serverless** | 24 GB (L4/A5000/3090) **$0.75/h**; 16 GB $0.58/h | $2.99/h | $5.89/h | none listed | Flex workers scale to zero; **cold start (model load) and idle timeout (default 5 s) are billed**; image pull is not | [pricing](https://www.runpod.io/pricing); [serverless billing docs](https://docs.runpod.io/serverless/pricing), accessed 2026-11-17 |
| **fal Serverless** (your own app) | not listed (smallest listed is RTX PRO 6000 at $4.00/h list, "as low as" $1.99) | not listed | $4.50/h list ($2.49 "as low as") | - | SETUP, IDLE and keep-alive are billed; failed 5xx not charged. Cheaper to use fal's *hosted endpoints* than to deploy small models here | [fal.ai/pricing](https://fal.ai/pricing), accessed 2026-11-17 |
| **Replicate** | T4 $0.81/h; L40S $3.51/h | $5.04/h | $5.49/h | - | **Deployments bill setup and idle time** | [replicate.com/pricing](https://replicate.com/pricing), accessed 2026-11-17 |
| (reference) **Railway CPU** | $0.00000772/vCPU-s ≈ $20/vCPU-month; RAM $10/GB-month | - | - | - | per-second, stopped services free | [railway.com/pricing](https://railway.com/pricing), accessed 2026-11-17 |

**Rough GPU cost per hour of footage processed** (estimates; only the FlashVSR speed is published):

| Job | GPU | Assumed throughput | Cost per hour of footage |
|---|---|---|---|
| DeepFilterNet3 | **none (Railway CPU)** | 22× real time per core (measured by the benchmark) | ≈ $0.002 |
| Resemble Enhance (rescue clips) | Modal L4 | RTF 0.1–0.3 [estimate] + cold start | $0.10–0.30 |
| ClearerVoice MossFormer2 48k | Modal L4 or CPU | unknown | ≤ $0.30 [estimate] |
| RVM matting, 1080p30 | Modal L4 | 30–60 fps end to end [estimate] | $0.40–0.80 |
| FlashVSR v1.1, 4× to ~1080p | Modal A100-80 | 17 fps at 768×1408 (published); ~2× slower at 1080p [estimate] | $4–9 |
| SeedVR2 7B at 1080p | 4× H100 | unknown | use fal ($224/h), hero only |

The $30/month of Modal credits covers about **37 L4-hours**, which is far more than the matting and audio rescue work at Studio volume. RunPod Serverless is the fallback.

---

## 6. Recommended "Enhance station" recipe

The Enhance station runs **after the cut picks what survives**. Sync, analysis and transcription run on all raw footage; enhancement runs only on kept segments plus 1 s handles. Transcribe the **original** audio. A typical raw hour keeps about 10–15 minutes.

| # | Step | Tool | Runs on | Cost per raw hour | Auto? |
|---|---|---|---|---|---|
| 1 | **Ingest and probe:** ffprobe HDR transfer (HLG/PQ/DV), rotation, VFR, fps, channels. Convert VFR to CFR. Extract 48 kHz WAV per source. Store in R2 | ffmpeg (existing) | Railway CPU | ~$0.01 | auto |
| 2 | **Sync** all sources per scene; store offset + drift in the edit plan; flag low-confidence | Node GCC-PHAT; audio-offset-finder fallback | Railway CPU | <$0.01 | auto, flag if weak |
| 3 | **Analyze** each clip: audio SNR/DNSMOS (ClearerVoice SpeechScore), loudness, wind-band energy, a reverb estimate; video mean and face luma, noise level, shake (vidstabdetect motion), resolution | ffmpeg `ebur128`/`astats`/`signalstats`, MediaPipe, SpeechScore | CPU | ~$0.02 | auto |
| 4 | **Transcribe originals** (Deepgram, existing) → cut (existing) | existing | - | existing | auto |
| 5 | **Voice A (default):** high-pass → DFN3 capped at 12 dB (18 dB if noisy) → EQ/de-ess/compress chain (§1.5) → keep 10–20% of the original under it where ambience matters (homestead, SEEDS) | deep-filter + ffmpeg | Railway CPU | ~$0.002 | auto |
| 6 | **Voice B (routing by step-3 scores):** RV echo, wind or crowd → Auphonic preset per lane (denoise, dereverb, AutoEQ, leveler; optional Studio Voice). Still bad → ElevenLabs Voice Isolator. Still bad → Resemble Enhance on Modal, with an A/B shown to Rye | Auphonic API; ElevenLabs; Modal | hosted | ~$0.10–0.40 (Auphonic on ~25% of kept audio; isolator on ~5%) | auto-route, **Rye hears B/C clips** |
| 7 | **Riverside multitrack:** send per-speaker WAVs as an Auphonic multitrack production (billed by output length) | Auphonic | hosted | included above | auto |
| 8 | **Picture base:** HDR tone-map (existing) → `colorcorrect=analyze=median` at partial strength → `normalize=smoothing=30:independence=0:strength≈0.4` → per-shot face-luma gain (±0.7 stop cap) | ffmpeg + MediaPipe | Railway CPU | ~$0.01 | auto |
| 9 | **Shot match:** per scene, fit a matrix or LUT for each non-hero camera from synced frame pairs → `lut3d` at 60–80% | color-matcher / camera_match + ffmpeg | CPU | <$0.01 | matrix auto; full LUT **flag** |
| 10 | **Conditional fixes:** `vidstab` only if shaky; `hqdn3d` only if dark and noisy; `lanczos` up only if < 1080p | ffmpeg | CPU | ~$0.01 | auto |
| 11 | **Reframe** for Shorts: face track + diarization → smoothed `crop` | MediaPipe + ffmpeg `sendcmd` | CPU | ~$0.01 | auto (single speaker); **flag** multi-speaker |
| 12 | **Optional GPU:** background blur for talking heads (RVM) | Modal L4 | GPU | ~$0.10–0.20 (kept only) | opt-in per lane |
| 13 | **Hero-only, on request:** generative upscale (Topaz $0.02/s, FlashVSR+ ~$0.008/s), relight (fal $0.10–0.20/s, SwitchX $0.30/s), background replace | Topaz/fal/Beeble | hosted | per second | **Rye's eye only** |
| 14 | **Mix and master** (existing): ducking, two-pass loudnorm -14 LUFS / TP -1.5 | ffmpeg | CPU | ~$0 | auto |
| 15 | **QC gate:** DNSMOS after vs before (reject if it got worse), loudness check, `blackdetect`/`freezedetect`, face-luma variance across cuts, flicker check (frame-to-frame luma delta), A/V offset check by re-correlating output audio against the source | ffmpeg + SpeechScore | CPU | ~$0.01 | auto, fail → Rye |

**Cost summary:**
- **Automatic path (steps 1–12, 14–15): ≈ $0.05–0.40 per raw hour.** Nearly all of that is Auphonic and the isolator on bad clips; the CPU work rounds to cents.
- **Monthly at ~10 raw hours:**
  - Auphonic S or M: $11–24.
  - ElevenLabs isolator: comes out of the existing ElevenLabs plan's credits (Creator includes 183 isolator-min, shared with TTS), or about $1–5 at API rates.
  - Modal: $0 (inside the $30 credit).
  - Hero budget: $10–20 (e.g. 60 s of Topaz upscale = $1.20; 30 s of relight = $3–9).
  - **Total ≈ $25–40/month.**
- **Not recommended at this budget:** Maxine self-host ($375/mo equivalent), Resolve render box (~$30–40/mo plus license and upkeep), SeedVR2 at scale ($224/h).

### 6.1 Quality risks

| Risk | Where | Mitigation |
|---|---|---|
| Denoiser eats music, laughter, birds, room tone | DFN3 at default; ElevenLabs isolator; Adobe | Cap DFN3; never denoise music stems; Auphonic "keep music"; blend original under the result; DNSMOS plus a speech/music classifier gate |
| "Robot" or over-processed voice | heavy dereverb; stacking two AI cleaners | One AI cleaner per clip, maximum; Studio Voice as repair; QC rejects any DNSMOS drop |
| Voice identity change | VoiceFixer, Resemble Enhance, Studio Voice (generative) | VoiceFixer excluded; generative tools only on flagged clips, with Rye's A/B |
| Pumping and breathing | compressor plus leveler plus ducking stacked | Compress only in the voice chain; leveler only in Auphonic; ducking only in the mix |
| Color flicker | per-frame fits, `normalize` without smoothing | One LUT per camera per scene; `smoothing≥30`; partial strength |
| Wrong shot match | distribution transfer between different content | Matrix-first; 60–80% strength; flag big deltas |
| Stabilizer warp and crop | vidstab on pans and walking | Only on flagged clips; `optzoom=1`; reject if crop > ~10% |
| Hallucinated detail and faces | Starlight, SeedVR2, FlashVSR | Hero-only; precision models first; never on faces of friends without consent |
| Unsanctioned face edits | eye contact, relight, skin | Off by default; consent rules in transform-vfx.md §5; AI labels where platforms require them |
| Vendor disappears | Sieve (pivoted), Dolby (de-listed), fal relight pages (404) | Keep every paid step optional with a CPU fallback; pin provider and model in the edit plan |
| Sync slips | VFR, clock drift, repeated sounds (music beats) | CFR at ingest; two-window drift check; confidence threshold; PHAT whitening |

### 6.2 Auto-safe defaults vs needs Rye's eye

| **Auto-safe (runs on every clip, no review)** | **Needs Rye's eye (flagged, or on request only)** |
|---|---|
| Ingest, CFR, HDR tone-map | Clips where sync confidence is low or drift was corrected |
| Sync with confidence ≥ threshold | Voice tier B/C results (Auphonic heavy dereverb, isolator, Resemble Enhance), with A/B |
| High-pass + DFN3 (12 dB cap) + EQ/comp chain | Any clip where QC shows DNSMOS got worse, or music/ambience loss > X dB |
| Auphonic leveler/AutoEQ at light settings; Riverside multitrack mixdown | Full 3D LUT shot matches, and matches with large color shifts |
| Two-pass loudnorm -14 LUFS / -1.5 dBTP | vidstab on clips where crop > ~10% or warp is detected |
| WB (`colorcorrect` median) and `normalize` at partial strength, with smoothing | Multi-speaker reframes (diarization disagreements) |
| Per-shot face-luma gain within ±0.7 stop | Background replacement (blur may be auto per lane) |
| Matrix-level shot match | Any generative upscale (Starlight, SeedVR2, FlashVSR) |
| Light `hqdn3d` on dark, noisy clips; `lanczos` upscale of < 1080p | Relighting (Beeble, fal, Resolve) |
| vidstab on clearly shaky clips with small crop | Eye-contact correction (recommend: don't) |
| Single-speaker face-tracked 9:16 reframe | Skin or face edits of any kind |
| QC gate (loudness, black/freeze, flicker, A/V offset) | Final hero grade (optional Resolve on Rye's desktop) |

---

## 7. Open questions and unconfirmed items

1. **Auphonic plan prices:** confirm whether $11/$24/$49/$99 is monthly or annual. Third parties quote $13–13.75 for S monthly.
2. **Adobe Enhance partner access:** ask Adobe whether a small studio can get partner API access. Today the answer is "no public API" (Feb 2025 staff reply).
3. **Dolby Media Enhance:** the endpoint still answers 401, but the docs are gone. Treat it as dead unless Dolby confirms in writing.
4. **fal relight models** (`id-v2v/relight` $0.20/s, `lightx/relight` $0.10/s): both pages returned 404 today. Re-check before building on them.
5. **Sieve's video API:** probably shut down after its pivot. Don't depend on it.
6. **DFN3 CLI attenuation flag name**, and DFN3 behavior on wind: test on Rye's homestead and RV clips.
7. **ClearerVoice vs DFN3 bake-off** on 20 real clips, scored with SpeechScore (DNSMOS/NISQA) plus Rye's listening.
8. **Resemble Enhance GPU real-time factor on an L4:** measure it. My figure is an estimate.
9. **Resolve `-nogui` on 21.x Linux:** documented only on community mirrors; untested.
10. **`camera_match` license:** PyPI says MIT; confirm in the repo.
11. **iOS Audio Mix "Studio" at capture:** worth a 5-minute test by Rye, since it may beat any post fix for wind and echo on iPhone 16+ Spatial recordings.
12. **Descript API:** check whether Eye Contact or Studio Sound are exposed and how many credits they cost.
