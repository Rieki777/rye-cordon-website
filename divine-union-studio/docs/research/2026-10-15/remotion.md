# Remotion for Divine Union Studio: research and benchmark

Research date: 2026-10-14/15. Remotion **4.0.535** (published on npm 2026-10-12).
Everything here was verified against primary sources, the installed package code, or a render run in this folder.
Code that only ran here: `src/`, `scripts/`. Raw data: `results/`. Renders: `out/`. Frame sheets: `frames/`.

---

## 0. Verdict in one paragraph

Remotion is free for Rye's 2-person company, including automated server-side rendering, and it can do everything the
"motion-graphics" upgrade needs: animated captions, titles, lower thirds, zooms, branded intros and variants driven by JSON props.
In the hands-on test, cuts and seeks landed on the exact frame, audio was sample-aligned, and renders without video were
byte-identical at every concurrency setting. Two things count against it. First, video-heavy renders are slow on CPU: about
6–9 fps at 1080x1920 on this (heavily loaded) laptop, which I estimate at roughly 1–1.5 minutes per 30-second short on
8 vCPU. Second, Remotion's own frame extractor (`<OffthreadVideo>`), the only path that decodes HEVC/HDR, failed in every
full-length render here because the host was short of memory. The fit for Railway is a **hybrid**:
- keep ffmpeg for ingest (HEVC/HDR → H.264 SDR mezzanine, cut windows), loudness and packaging;
- use Remotion, through `@remotion/media` `<Video>`, as the compositor for the motion-graphics layer;
- let the agent fill zod-validated JSON props for a small set of tested templates, not write TSX per clip.

---

## 1. Current state (verified 2026-10-14)

### 1.1 Version, cadence, maturity
- npm `remotion` latest **4.0.535** (2026-10-12). 4.0.0 shipped 2023-07-03, so there have been 535 patch releases in about 3.3 years, roughly
  one every 2.2 days. There were 9 releases between Sep 22 and Oct 12. The `alpha` dist-tag `4.1.0-alpha12` is a stale tag from 2023. **Remotion 5.0 is
  not released.** `remotion.dev/docs/5-0-migration` lists the planned breaking changes:
  - headcount now includes contractors;
  - telemetry becomes mandatory for Automators;
  - x264 preset default becomes `veryfast`;
  - BT.709 becomes the default color space;
  - `inputProps` becomes required.
- GitHub (API, 2026-10-15): 64.2k stars, 5.07k forks, 394 listed contributors, license "Other" (source-available).
- Company: Remotion AG (Zurich), small team. It describes itself as profitable. Jonny Burger has ~33k of ~39k commits, so key-person
  concentration is high.
- Packages relevant here, all at 4.0.535:
  - `@remotion/renderer`, `@remotion/bundler`, `@remotion/captions`;
  - `@remotion/media`, the WebCodecs/Mediabunny `<Video>`/`<Audio>`, first published 2025-09 and now the documented default for new code;
  - `@remotion/licensing`, the usage reporting.
- The renderer now depends on `@remotion/licensing`; see 1.2.

### 1.2 License (the verdict for Rye)
- `LICENSE.md` (repo main = npm 4.0.535): free for "an individual", "a for-profit organization with up to 3 employees",
  non-profits, and evaluation. Everyone else needs a Company License. It also says "In Remotion 5.0, the license will slightly change."
- License FAQ (remotion.dev/docs/license/faq, current):
  - "Even if you are incorporated, you can operate under the Free License, as long as your total headcount is 3 or less."
  - Automation is allowed on the free tier: "If you are eligible for the Free License, you can also run an automation."
  - "There is no difference between the Free License and Company License when it comes to commercial usage."
  - Freelancers or agencies operating Remotion on the same project aggregate with your headcount.
- Pricing (remotion.pro/license, current):
  - Free: "For individuals and companies of up to 3 people".
  - Company License, for 4+ people, has two options. **Automators**: "$0.01 per render, $100/mo minimum". **Creators**: "$25/mo per seat".
    Combined minimum $100/month.
  - Enterprise from $500/month.
- Remotion 5.0 terms (remotion.dev/docs/terms, effective on the 5.0 release): headcount = all personnel incl. part-time and
  independent contractors. Free License users may build automations.
- **Verdict:**
  - Rye + partner = 2 people → **free, including the automated Railway pipeline, today and under the announced 5.0 terms.**
  - The threshold is a headcount of 4, and freelancers or contractors who operate Remotion count toward it.
  - At 4+, the minimum is $100/month (Automators), which is 5× the stated paid budget. Hiring a third person keeps them free; a fourth (or a
    freelance editor touching the Remotion project) does not.
- Telemetry (from package code, `@remotion/renderer/dist/render-media.js` and `@remotion/licensing`):
  - With no `licenseKey`, nothing is sent; this is the v4 default.
  - With `licenseKey: 'free-license'`, which v5 will ask free users to pass, an anonymous usage event is POSTed to
    `https://www.remotion.pro/api/track/register-usage-point`.
  - The `renderMedia()` promise resolves only after that call settles. It allows up to 4 attempts with a 10 s timeout each plus 1/2/4 s backoff,
    so an outage can add ~7–47 s to a render without failing it. That timing is inferred from the code.

### 1.3 Official agent skills (github.com/remotion-dev/skills)
- 12 skills:
  - best-practices (a router);
  - create, markup, studio, render, captions, saas, interactivity, docs, upgrade, multimedia, maps.
- The repo mirrors `packages/skills` of the monorepo at version 4.0.535. Created 2026-01-19, last commit 2026-10-12, ~5.2k stars.
- There is no LICENSE file. GitHub shows no license, so treat it as covered by the Remotion License; this is unverified.
- Install: `npx skills add remotion-dev/skills`. The skills are also offered when creating a project, and the docs flow is
  `npx create-video --yes --blank` → `npx remotion skills add`.
- What it teaches (read only, nothing executed):
  - Drive every animation from `useCurrentFrame()` + `interpolate()`/`spring()`/`Easing`. "CSS `transition` or `animation` will not render
    correctly." Tailwind animation classes are also out.
  - Assets go in `public/` and are referenced with `staticFile()`.
  - Media components are `<Video>`/`<Audio>` from `@remotion/media`, plus `<CanvasImage>` and `<AnimatedImage>`.
  - Timed items get `premountFor={fps}`.
  - Use Google or local fonts loaded before measuring text (`measureText`/`fitText`).
  - Covers zod schemas, `calculateMetadata`, TransitionSeries, captions as JSON `Caption[]` (with `@remotion/whisper-webgpu` for
    transcription), 3D via `<ThreeCanvas>`, Lottie, and render commands.
  - It tells agents to "Only render if the user is very explicit".
  - The official system prompt (remotion.dev/system-prompt.txt) forbids `Math.random()`; use `random(seed)`.
  - The hosted Remotion MCP is deprecated (shuts down no earlier than 2026-08-31) in favor of skills.
- What it means for us: the skills target a *coding agent in a dev loop with Studio open*. They do not describe an unattended,
  server-side, per-clip authoring loop.
- Remotion's AI docs show two app patterns:
  - `/docs/ai/generate` + `/docs/ai/dynamic-compilation`: an LLM returns one component's code per prompt, compiled at runtime with
    Babel + `Function`. The docs warn that it can access globals and recommend a sandboxed iframe.
  - the *Prompt to Video* template: the LLM writes a `timeline.json` that a fixed composition renders. That is the pattern I recommend.

### 1.4 Captions
- `@remotion/captions`: `Caption = {text, startMs, endMs, timestampMs|null, confidence|null, pageBreakAfter?}`. It provides
  `createTikTokStyleCaptions({captions, combineTokensWithinMilliseconds, breakOnSilenceAfterMilliseconds?})`, `parseSrt`
  and `serializeSrt`. Helpers exist for whisper.cpp (`@remotion/install-whisper-cpp`), the OpenAI Whisper API and ElevenLabs.
  There is none for Deepgram, but mapping is trivial; see `src/lib/captions.ts`, which also remaps words through jump cuts.
- `template-tiktok`:
  - It runs whisper.cpp `medium.en` locally and writes JSON next to each video.
  - It groups words into pages every 1200 ms and renders one `<Sequence>` per page over `<OffthreadVideo>`.
  - The active word is highlighted in green, and text is sized with `fitText` and given a black stroke.
- **Finding from the hands-on (important for deadpan timing):** with only `combineTokensWithinMilliseconds`, a page keeps
  absorbing words until its *span* exceeds the threshold. So after "Per aura." the next line's first word ("Some", 3.3 s
  later) joined the same page and appeared during the pause. Fix: pass `breakOnSilenceAfterMilliseconds` (I used 450)
  and set `pageBreakAfter` on sentence-final words. Both are in the API; see `src/components/PopCaptions.tsx`.
- Caption text needs a leading space per word; the algorithm only breaks pages at tokens that start with a space.

### 1.5 Video tags, bundled FFmpeg, HEVC/HDR, rotation
- Three tags:
  - `<Video>` from `@remotion/media`: WebCodecs/Mediabunny decode inside each Chrome tab. Documented as fastest and frame-perfect, and the
    skills' default.
  - `<OffthreadVideo>`: a Rust compositor extracts frames through the bundled FFmpeg libraries outside the browser.
  - `<Html5Video>` (the old `<Video>`): not frame-accurate.
- **Bundled FFmpeg = n7.1**. I ran `node_modules/@remotion/compositor-win32-x64-msvc/ffmpeg.exe -version`; libavcodec 61 is used by
  `remotion.exe`.
  - Decoders: h264, **hevc**, prores, vp8/vp9 (+libvpx), av1 (libdav1d), mpeg4, mjpeg, png, gif; audio aac, ac3, flac, mp3, opus, vorbis, pcm.
  - Not present: eac3, alac.
  - Filters include zscale and tonemap (used for HDR) and loudnorm. Encoders: libx264, libx265, nvenc, prores_ks, vp8/9, aac, opus, mp3.
- **HEVC:** Chrome Headless Shell cannot decode HEVC. Confirmed here: `@remotion/media` with fallback disallowed failed with
  "Cannot decode /public/hlg_hevc.mov". With fallback allowed it logs "falling back to <OffthreadVideo>". So every iPhone
  HEVC clip goes through OffthreadVideo, the path that proved fragile here (see 2.6).
- **HDR:** output is always SDR. OffthreadVideo tone-maps HLG via zscale → hable (`toneMapped`, default true).
  - Hands-on with a synthetic 10-bit HEVC HLG BT.2020 clip in MOV/hvc1: Remotion's output matched ffmpeg's own hable tone-map.
    Hue was correct but it came out noticeably darker than the SDR original, about 35–40% lower on saturated primaries.
  - `toneMapped={false}` produced the washed-out "HLG read as BT.709" look. See `frames/hdr/hdr-grid.png`.
  - Per the source (`packages/compositor/rust/tone_map.rs`, read by the research subagent and not verified by me), PQ is not
    tone-mapped and there is no Dolby Vision handling (iPhone DV 8.4 has an HLG base layer).
- **Rotation:** an HEVC clip with a 90° display matrix (an iPhone portrait clip) was rendered upright by OffthreadVideo.
  `@remotion/media` could not decode it at all (HEVC).
- VFR: Remotion has no VFR timelines (docs). iPhone footage should be conformed to CFR at ingest.

### 1.6 Audio
- All tag audio is mixed into the output: AAC by default, 320 kbps, 48 kHz.
  - Measured output: AAC stereo, 317 kbps, 48 kHz.
  - A mono source becomes dual-mono stereo, which reads +3 LU in EBU R128: −19.1 LUFS source window → −16.1 LUFS output, with peak unchanged at −0.4 dBFS.
- `volume` accepts a number or a per-frame function. **It is evaluated per video frame, not per sample.** A 1-frame fade at jump
  cuts produced 33 ms dips and its own steps; see 2.5. Ducking music under speech works at frame granularity, which is fine
  for ducking but no substitute for 5–10 ms de-click fades.
- Tracks are merged with `amix … normalize=0`, no limiter (from source, via the subagent).
- **No loudness normalization exists** (no LUFS option in docs or options). Keep an ffmpeg `loudnorm` two-pass to −14 LUFS
  after Remotion.

### 1.7 Linux / Docker (for Railway)
- Docs Dockerfile: `node:22-bookworm-slim` plus libnss3, libdbus-1-3, libatk1.0-0, libgbm-dev, libasound2, libxrandr2,
  libxkbcommon-dev, libxfixes3, libxcomposite1, libxdamage1, libatk-bridge2.0-0, libpango-1.0-0, libcairo2, libcups2. Then
  `npx remotion browser ensure`. Alpine is not supported.
- Fonts: the container has almost none. Ship OFL fonts in `public/` and load them with `@remotion/fonts` or `@remotion/google-fonts`;
  add `fonts-noto-color-emoji` if captions can contain emoji. In `src/lib/fonts.ts` I load fonts via `FontFace` behind
  `delayRender` and `cancelRender` on failure, so a frame can never render in a fallback font.
- Browser:
  - On Linux x64 with glibc ≥ 2.35 (bookworm has 2.36), Remotion downloads its **own** Chromium headless shell
    `157.0.8080.0` from `remotion.media`: 104 MB zip, versus 126 MB for Google's.
  - That build enables **shared-memory capture** (new in 4.0.534): raw frames go straight to FFmpeg, with no JPEG encode/decode per frame.
  - It is not available on Windows or Intel Macs, so all my numbers use the slower screenshot path.
  - Confirmed in `get-chrome-download-url.js` and `open-browser.js`.
- Chrome flags set by Remotion: `--disable-dev-shm-usage`, `--no-sandbox`, etc. Root is fine.
- Size: this project's `node_modules` = 698 MB on Windows, of which 282 MB is the headless shell, 50 MB is `@remotion/*` and 28 MB
  is the compositor. The JS bundle is 29 MB plus public assets. Expect roughly **+0.6–0.8 GB** on the existing image; prune dev deps (TypeScript, Studio) in production.
- Default concurrency (code): `round(min(8, max(1, cpus/2)))` = 4 on 8 vCPU. CPU detection = min(`nproc`,
  `os.availableParallelism()`), which may not see a CFS quota, so **set concurrency explicitly**.
- Available memory on the Node side is cgroup-aware (`memory/get-available-memory.js`). The Rust compositor's
  default cache is "half of available memory" from the `sysinfo` crate (`memory.rs`), clamped to 240 MB–20 GB. It also prunes
  aggressively when system-available memory drops below 100 MB. Whether `sysinfo` sees the cgroup limit is unverified, so
  **set `offthreadVideoCacheSizeInBytes` and `mediaCacheSizeInBytes` explicitly**.

### 1.8 Lambda / Cloud Run
- Lambda (remotion.dev/docs/lambda/cost-example, 4.0.381, 2048 MB ARM, us-east-1): 10-min HD ≈ $0.10, 1-min ≈ $0.02, so
  ≈ $0.01–0.02 per output-minute of compute plus S3. Free for ≤3-person teams; 4+ need the Company License as well.
- Cloud Run: "Alpha … not actively being developed", critical fixes only.
- Remotion offers no hosted rendering.
- Not needed at Rye's volume: Railway CPU costs well under $0.01 per short (see 3.2).

---

## 2. Hands-on benchmark

### 2.1 Setup and a big caveat about this machine
- Windows 11, i7-11800H (8C/16T), 16 GB RAM, Node 25.8.0, Remotion 4.0.535, Chrome Headless Shell 157.0.8080.0 (Google build;
  screenshot capture), bundled FFmpeg 7.1.
- `npm install` took 95 s and installed 255 packages. `ensureBrowser()` took 10.4 s on first download.
- **The machine was heavily shared during every run:**
  - Other sessions' Node/Vite/Vitest/Playwright jobs and another agent's HyperFrames renders used **45–85% of all 16 threads**.
  - Free RAM swung between **80 MB and 2.4 GB**, with commit charge at 40–47 of 47.6 GB.
  - Wall times are therefore pessimistic, and memory pressure caused real failures (2.6).
  - The monitor (`scripts/monitor.ps1`) records CPU and private memory of my process tree only, plus the other load. I use
    **CPU-seconds per frame** for the 8-vCPU extrapolation.
- Test material:
  - `divine-union-test-short.mp4`: 95 s, 1920x1080 H.264 High, 30 fps, keyframes every ~5–8 s, B-pyramid, mono AAC.
  - A Deepgram-shaped word transcript (`src/data/transcript.json`), built from the exact TTS line timings with words
    distributed by length.
  - Synthetic sources made with ffmpeg (`scripts/make-test-sources.sh`):
    - `framecounter.mp4`: frame number burned in, white marker every 30th frame, a 50 ms beep at every second whose frequency
      encodes the second (400 + 50·s Hz), and a quiet 100 Hz hum to expose clicks;
    - `hlg_hevc.mov` (10-bit HLG BT.2020, hvc1);
    - `portrait_rot.mov` (HEVC with a 90° display matrix);
    - `src-mezz-g15.mp4`: a short-GOP, no-B-frame mezzanine of the test video.

### 2.2 Compositions built (`src/`)
- (a) **TitleCaptions**:
  - 1080x1920, 15 s, solid background;
  - spring/tracking title that later docks as a header, with an accent rule that draws in;
  - word-by-word pop captions (spring overshoot, active word in gold, TikTok-style pages);
  - a slide-in lower third.
- (b) **SourceShort**:
  - the source window 20–35 s, cover-cropped to 9:16;
  - eased 1.00 → 1.15 punch-in;
  - source audio, title and captions;
  - props validated by a **zod schema** (the JSON an agent would emit); the `videoTag` prop switches OffthreadVideo / `@remotion/media`.
- (c) **JumpCuts**: N non-contiguous source ranges in a `<Series>`, captions remapped through the cuts, and an optional per-cut volume ramp.
  `JumpCutsCounter` is the same composition on the frame-counter source.
- **MediaProbe**: a single tag on a single file, used to probe HEVC, HDR, rotation and seeking.

### 2.3 Results (all 1080x1920 @ 30 fps H.264 unless noted; full data in `results/summary.txt`)

| Run | Conc. | Frames | Wall | fps | Peak RAM (tree, private) | Core-s / frame | Other load | Result |
|---|---|---|---|---|---|---|---|---|
| (a) title + pop captions | 1 | 450 | 43.4 s | 10.4 | 1.49 GB | 0.12 | 55% | OK |
| (a) | 2 | 450 | 25.0 s | 18.0 | 1.56 GB | 0.11 | 71% | OK |
| (a) | 4 | 450 | 22.6 s | 19.9 | 1.71 GB | 0.12 | 60% | OK |
| (a) | 8 | 450 | **16.5 s** | **27.3** | 1.97 GB | 0.13 | 45% | OK |
| (a) veryfast, x264 `-threads 6` | 8 | 450 | 33.9 s | 13.3 | **1.17 GB** | n/a | 61% | OK (slower under load) |
| (b) window + zoom, `@remotion/media` | 4 | 450 | 75.2 s | 6.0 | 2.13 GB | 0.55 | 49% | OK |
| (b) `@remotion/media` | 8 | 450 | 77.3 s | 5.8 | 3.15 GB | 0.74 | 50% | OK |
| (b) mezzanine source, media | 4 | 450 | 64.3 s | 7.0 | 2.10 GB | 0.53 | 51% | OK |
| (b) mezzanine, media | 8 | 450 | 75.9 s | 5.9 | 3.19 GB | 0.81 | 29% | OK |
| (b) media, veryfast, `-threads 6`, media cache 300 MB, BT.709 | 4 | 450 | 70.1 s | 6.4 | **1.31 GB** | n/a | 47% | OK |
| (b) **30 s clip**, media, veryfast, BT.709 | 4 | 900 | **102.6 s** | 8.8 | 2.69 GB | 0.39 | 57% | OK |
| (b) `<OffthreadVideo>` (orig, mezz, cache default/512 MB/1 GB) | 1–8 | 450 | n/a | n/a | n/a | n/a | 29–85% | **15/15 failed** (2.6) |
| (c) 4 jump cuts, real video + captions, media | 4 | 237 | 36.9 s | 6.4 | 2.26 GB | 0.40 | 44% | OK |
| (c) 4 jump cuts on frame counter, media | 4 | 258 | 66.5 s | 3.9 | 2.32 GB | 0.46 | 70% | OK |
| HEVC HLG 60 frames, OffthreadVideo | 2 | 60 | 22.2 s | 2.7 | 1.35 GB | 0.85 | 75% | OK |
| `renderStill` QA, 6 frames at 0.5 scale JPEG, shared browser | n/a | 6 | 9.0 s | n/a | 0.32 GB | n/a | 78% | ~0.7–1.6 s each (~20 KB each) |

Fixed costs: `bundle()` took 24–51 s (webpack) and `selectComposition()` 0.75–7 s. A browser launch adds ~2 s.

Memory breakdown (private MB, peak; `scripts/resummarize.mjs`):
- **The x264 encoder was the biggest consumer: ~1.15 GB** with default threads (24 on 16 logical CPUs). A standalone libx264
  1080x1920 test (`results/x264-mem.txt`) gave:

  | Preset | Auto threads | 12 threads | 6 threads |
  |---|---|---|---|
  | medium | 1.13 GB | 0.79 GB | 0.62 GB |
  | veryfast | 0.86 GB | 0.55 GB | 0.39 GB |

- Chrome: about **60–80 MB per tab** for graphics only. When the tab also decodes video (`@remotion/media`), it is **~200 MB per tab**:
  ~160 with `mediaCacheSizeInBytes` = 300 MB, and up to ~360 on the 30 s clip with the default cache. Add ~150 MB base.
- Compositor (OffthreadVideo): 140–640 MB, tracking its frame cache. Node (renderer + harness): 160–280 MB.

### 2.4 Output checks (ffprobe, system ffmpeg 8.1; `scripts/analyze.mjs`)
- (a): exactly 450 frames, 15.000 s, H.264 High.
- (b): 450 frames, 15.000 s, AAC stereo 48 kHz, audio stream 15.019 s (+19 ms of AAC frame padding).
- 30 s clip: 900 frames, 30.000 s, audio 30.016 s.
- **Default tagging is yuvj420p + bt470bg (BT.601, full range).** `colorSpace: 'bt709'` gives yuv420p tv-range bt709/bt709/bt709,
  so set it until v5 makes it the default.
- A/V sync: the output audio correlated with the source window at **0.0 ms offset** (±0.125 ms resolution, r = 0.997–1.0) for (b) and the 30 s clip.

### 2.5 Frame accuracy, jump cuts, audio cleanliness
- **Seeking is frame-accurate** for both tags. `trimBefore=437` on a GOP-60 B-pyramid stream (437 is a B-frame) rendered
  F00437 / F00447 / F00496 at output frames 0 / 10 / 59 (`frames/accuracy/seek-stills-grid.png`).
- **Jump cuts are frame-exact and sample-aligned.** Four ranges starting on non-keyframes (101–160, 437–479, 907–999, 1499–1560):
  - Every boundary frame shows the expected source frame (`frames/accuracy/jc-counter-cuts.png`).
  - The 9 marker frames sit exactly at output frames 19/49/73/126/156/186/197/227/257.
  - Each beep starts at the same instant as its marker frame (±0.1 ms) and has the right source-second frequency (604/646/1146/1958/2000/2042/2896/2958/3000 Hz).
  - On the real video, all 4 segments correlate with their source ranges at 0 ms offset, r = 1.0.
- **Clean audio, with a caveat:** there are no gaps, no drift and no doubled audio, but hard cuts are hard. Where the waveform is not near zero at the
  cut, the sample step jumps 50–100× (0.075 and 0.146 against a 0.0015 baseline on the hum). The `volume` ramp is per frame, so a
  1-frame fade replaces the click with a 33 ms dip and its own steps. Mitigations:
  - cut inside pauses, using Deepgram word gaps (natural for this show);
  - or render with `muted` and build the audio in ffmpeg with 5–10 ms `afade`/`acrossfade` at the known cut times.

### 2.6 Failure modes observed
1. **`<OffthreadVideo>` "Compositor error: No frame found at position …"**: 15 of 15 full renders (258–450 frames) failed at
   random positions. That covered concurrency 1–8, the original long-GOP B-pyramid file, a no-B-frame GOP-15 mezzanine, and caches of
   default/512 MB/1 GB. Short renders of 60–150 frames passed (11/11).
   - The verbose log shows the compositor halving its cache "to save memory" when system-available RAM fell (down to 1 frame / 7 MB),
     after which a requested frame had already been evicted.
   - This matches the official troubleshooting page (cache too small → frames evicted) and the source (`memory.rs`: prunes when
     available < 100 MB) and issue #10161 (wrong frame after eviction with small caches).
   - It is host-memory-pressure induced, so it would be rarer on a dedicated box. But it is exactly the path HEVC/HDR footage must take,
     and a 3 GB container is memory-tight.
2. **`@remotion/media` never failed (9/9 full renders, plus stills)**. It cannot decode HEVC; with fallback it silently uses OffthreadVideo.
3. "Timed out after 30000ms while setting up the headless browser": 1 run, under load. That calls for retries.
4. Determinism:
   - (a) outputs were **byte-identical** at concurrency 1/2/4/8.
   - (b) video outputs differed between c4 and c8 in ~55% of frames, at PSNR ≥ 52.5 dB (invisible). Video renders are not bit-reproducible, so compare with perceptual tolerances, not hashes.
5. Cosmetic: the pop-scale overshoot can eat the gap between words ("IT ISFOUR"). Leave margin or scale from the word centre with a wider gap.

---

## 3. Production fit (Railway: Node 22, ~8 vCPU, 3 GB, CPU only)

### 3.1 Memory budget for one render, 1080x1920
| Component | Untuned (measured here) | Tuned |
|---|---|---|
| x264 encoder | 0.9–1.15 GB (auto threads) | 0.39–0.55 GB (veryfast, `-threads 6–12` via `ffmpegOverride`) |
| Chrome (c=4, tabs decode video) | 0.9–1.6 GB | ~0.8 GB (`mediaCacheSizeInBytes` ≈ 300 MB) |
| Compositor (only if OffthreadVideo/HEVC) | 0.15–0.65 GB | set `offthreadVideoCacheSizeInBytes` 400–512 MB |
| Node renderer | 0.16–0.28 GB | same |
| **Total** | 2.1–3.2 GB (over budget at c8) | **~1.3–1.5 GB at c4** (measured 1.31 GB) |

With the bot and other services also in the container, use **concurrency 3–4**, one render at a time (a queue), and the tuned
settings. If possible, raise the cap to 4–6 GB for the render worker. Railway bills RAM by usage, so a higher cap costs nothing unless it is used.

### 3.2 Render time and cost on 8 vCPU (estimate)
- Measured CPU cost: graphics-only ≈ **0.12 core-s/frame**; with a 1080p source video via `@remotion/media` ≈ **0.4–0.55 core-s/frame**
  at c4 (0.74–0.81 at c8, because every tab decodes the source). On a dedicated 8 vCPU keeping ~5–6 cores busy:
  - **30 s graphics-only short (900 frames): ~20–30 s.**
  - **30 s short with source video: ~60–100 s.**
  - Linux shared-memory capture should shave some of the per-frame JPEG cost (not measured here).
  - Add ~3–5 s fixed (browser launch, `selectComposition`). The bundle is prebuilt in the image.
- Remotion publishes no fps-per-core figures. Its Lambda claims (80 s video in 15 s; 2 h in 12 min) rely on up to 200
  parallel Lambdas and are not comparable.
- Cost: 8 vCPU × 1.5 min × $0.000463 + 2 GB × 1.5 min × $0.000231 ≈ **$0.006 per short**. That is about $2/month at 300 renders, inside the
  $5/$20 Railway plan credit.

### 3.3 Recommended architecture (hybrid)
1. **Ingest (ffmpeg, existing):**
   - HEVC/HDR/VFR iPhone MOV → H.264 8-bit SDR BT.709 CFR 30 mezzanine, tone-mapped with tuned settings (not Remotion's fixed hable/npl=100);
   - short GOP (≤1 s), no B-frames;
   - cut each selected window with a few seconds of handles.

   This sends every clip down the reliable `@remotion/media` path, makes seeks cheap, and avoids OffthreadVideo's memory sensitivity.
2. **Story brain → JSON**: an EDL/timeline (source ranges, punch-in keyframes, framing focus), caption words and style,
   title/lower-third text, template id, variant (format/language). Validate it with the composition's zod schema before
   rendering (`sourceShortSchema` in `src/compositions/SourceShort.tsx`).
3. **Remotion render worker:**
   - prebuilt bundle baked into the Docker image (never bundle per job: 24–51 s);
   - `ensureBrowser()` at boot and one `openBrowser()` reused;
   - a single-job queue (the template-render-server pattern);
   - `renderMedia` with:
     - `concurrency: 4`, `x264Preset: 'veryfast'`, `colorSpace: 'bt709'`;
     - x264 threads capped via `ffmpegOverride`;
     - explicit `mediaCacheSizeInBytes` / `offthreadVideoCacheSizeInBytes`, `timeoutInMilliseconds` and `delayRender` retries;
   - one automatic retry on failure, then fall back to the current libass renderer.
4. **Vision QA before the full render**: `renderStill` 4–6 frames at 0.5 scale JPEG (~1 s and ~20 KB each) → Claude checks
   caption overlap, safe zones, cut-off text and framing. The same props render the same frames, since graphics are deterministic.
5. **Post (ffmpeg)**: loudnorm two-pass to −14 LUFS and optional de-click fades at the cut times. Then the Telegram review card.

### 3.4 How the agent should author
- **Default: parameterized compositions fed JSON props.** A handful of branded, tested templates (short with captions, title card,
  intro/outro, lower third, variants by aspect ratio/language) and zod schemas. The agent fills props per clip.
  - It is safe: no code execution.
  - It is testable: snapshot stills, deterministic graphics.
  - It is fast: no rebundle.
  - It gives "one prompt recreates the video for a different use case/format/language": swap props, `calculateMetadata` for duration/size.
- **Agent-written TSX only offline**, to create or extend templates in a dev loop (Claude Code + remotion-dev/skills + Studio), reviewed
  and committed by a human. Per-clip TSX at runtime would require:
  - a rebundle or Babel `Function` compile per clip;
  - sandboxing (Remotion's own docs warn the code can access globals);
  - non-deterministic failure surfaces in an unattended pipeline.

---

## 4. HyperFrames (HeyGen), brief

Not installed; another agent is benchmarking it.
- github.com/heygen-com/hyperframes. **Apache-2.0** (API-verified), so there is **no headcount threshold or per-render fee**. ~64.0k stars
  (Remotion 64.2k). Repo created 2026-03-10; npm 0.1.0 2026-03-23; still pre-1.0 (v0.8.x), shipping several releases a day.
- Authoring:
  - plain HTML + `data-*` timing attributes, with a paused GSAP timeline;
  - frame adapters for CSS/WAAPI/Lottie/Three.js, so CSS animations are allowed because they are seeked;
  - no bundler.
- Rendering:
  - Puppeteer + chrome-headless-shell; every frame is seeked, never played;
  - BeginFrame capture, with a screenshot fallback on Chromium ≥132;
  - FFmpeg for video-frame extraction and the audio mix;
  - bit-exact output only with `--docker`.
- Built for agents: 21 skills, lint/check before render, transcription via Parakeet/Whisper, local Kokoro TTS. Workers are
  "a separate Chrome, roughly 256 MB" each.
- Its own comparison page: "Remotion asks for a React component. HyperFrames asks for an HTML file."; "Remotion is older and
  much more established." It concedes that Remotion's pure function of the frame is simpler to reason about.
- For Rye: HyperFrames removes the license-growth risk and is natively LLM-friendly, but it is 7 months old and moving fast. Remotion is
  mature, typed (zod props), deterministic, and was frame-exact in these tests. Decide using the other agent's benchmark, ideally on the same
  three compositions.

---

## 5. Recommendation

Adopt Remotion now as the motion-graphics compositor, inside the hybrid in 3.3. It is free for 2 people, the API is mature, and
captions, cuts and sync were exact in this test. Keep ffmpeg in charge of ingest normalization (HEVC/HDR → H.264 SDR
mezzanine), loudness and packaging. Use `@remotion/media` `<Video>` only, never OffthreadVideo in production paths. Render
one job at a time with the tuned memory settings. Let the agent emit zod-validated JSON for a small template library and
check `renderStill` frames before the full render. Keep the current libass renderer as the fallback during migration. Watch
two things:
- the Remotion 5.0 terms: contractors count, so a fourth person means at least $100/month;
- render times on the real Railway box: run `npx remotion benchmark` there before committing.

Run a quick bake-off against HyperFrames on the same templates before locking in.

---

## Files
- `package.json` pins Remotion 4.0.535. `src/` holds the compositions; `scripts/bench.mjs` is the harness (bundle once, `renderMedia`/`renderStill`, monitor).
- `scripts/monitor.ps1` samples process-tree CPU/RAM. `scripts/analyze.mjs` does probe, audio xcorr, frame-counter/beep analysis and per-segment sync.
- `scripts/make-test-sources.sh` builds the synthetic sources, `scripts/make-transcript.mjs` builds the Deepgram-shaped transcript, `scripts/x264-mem.ps1` measures encoder memory.
- `plans/*.json` lists every job run. `results/` has `runs.jsonl`, `summary.txt`, logs, monitor samples and PSNR stats; `out/` has renders and stills; `frames/` has contact sheets.
- `node_modules/` (698 MB) can be deleted. Run `npm install` to restore it.

## Sources
- https://www.npmjs.com/package/remotion (versions/dates via `npm view`)
- https://github.com/remotion-dev/remotion and https://api.github.com/repos/remotion-dev/remotion
- https://raw.githubusercontent.com/remotion-dev/remotion/main/LICENSE.md
- https://www.remotion.dev/docs/license/faq
- https://www.remotion.pro/license
- https://www.remotion.dev/docs/terms
- https://github.com/remotion-dev/remotion/pull/3750
- https://www.remotion.dev/docs/licensing/
- https://www.remotion.dev/docs/telemetry
- https://www.remotion.dev/docs/5-0-migration
- https://www.remotion.dev/about
- https://github.com/remotion-dev/skills
- https://raw.githubusercontent.com/remotion-dev/skills/main/README.md
- https://raw.githubusercontent.com/remotion-dev/skills/main/skills/remotion-markup/SKILL.md
- https://www.remotion.dev/docs/ai/skills
- https://www.remotion.dev/docs/ai/coding-agents
- https://www.remotion.dev/docs/ai/mcp
- https://www.remotion.dev/docs/ai/generate
- https://www.remotion.dev/docs/ai/dynamic-compilation
- https://www.remotion.dev/system-prompt.txt
- https://github.com/remotion-dev/template-prompt-to-video
- https://www.remotion.dev/docs/captions/create-tiktok-style-captions
- https://github.com/remotion-dev/template-tiktok
- https://www.remotion.dev/docs/video-tags
- https://www.remotion.dev/docs/offthreadvideo
- https://www.remotion.dev/docs/media/fallback
- https://www.remotion.dev/docs/mediabunny/formats
- https://www.remotion.dev/docs/hdr
- https://www.remotion.dev/docs/options/offthreadvideo-cache-size-in-bytes
- https://www.remotion.dev/docs/troubleshooting/no-frame-found-at-position
- https://raw.githubusercontent.com/remotion-dev/remotion/main/packages/compositor/rust/memory.rs
- https://raw.githubusercontent.com/remotion-dev/remotion/main/packages/compositor/rust/frame_cache_manager.rs
- https://github.com/remotion-dev/remotion/issues/10161
- https://github.com/remotion-dev/remotion/issues/11566
- https://github.com/remotion-dev/remotion/issues/10274
- https://www.remotion.dev/docs/audio/volume
- https://www.remotion.dev/docs/audio/exporting
- https://www.remotion.dev/docs/docker
- https://www.remotion.dev/docs/miscellaneous/linux-dependencies
- https://www.remotion.dev/docs/miscellaneous/chrome-headless-shell
- https://www.remotion.dev/docs/shared-memory-capture
- https://www.remotion.dev/docs/renderer/render-media
- https://www.remotion.dev/docs/terminology/concurrency
- https://www.remotion.dev/docs/performance
- https://www.remotion.dev/docs/parallel-encoding
- https://www.remotion.dev/docs/bundle
- https://github.com/remotion-dev/template-render-server
- https://www.remotion.dev/docs/using-randomness
- https://www.remotion.dev/docs/flickering
- https://www.remotion.dev/docs/dataset-render
- https://www.remotion.dev/docs/lambda/cost-example
- https://www.remotion.dev/lambda
- https://www.remotion.dev/docs/cloudrun
- https://www.remotion.dev/docs/compare-ssr
- https://docs.railway.com/reference/pricing/plans
- https://github.com/heygen-com/hyperframes and https://api.github.com/repos/heygen-com/hyperframes
- https://hyperframes.heygen.com/guides/hyperframes-vs-remotion.md
- https://hyperframes.heygen.com/concepts/determinism.md
- https://hyperframes.heygen.com/packages/cli.md
