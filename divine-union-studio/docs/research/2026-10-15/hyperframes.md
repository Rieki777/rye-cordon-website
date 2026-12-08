# HyperFrames research notes (track: HyperFrames), 2026-10-14/15

Researcher: subagent for the Divine Union Studio upgrade. Everything ran inside this folder.
Versions tested: `hyperframes` CLI 0.8.160 and `@hyperframes/producer` 0.8.160 (both latest on npm at
the time, published 2026-10-15 06:07 UTC), chrome-headless-shell 152.0.7977.30 (the CLI's pinned build),
GSAP 3.15.0 (the version the CLI inlines from jsDelivr), ffmpeg 8.1 (gyan.dev build), Node 25.8 on Windows 11.

## 0. Folder map

| Path | What |
|---|---|
| `scripts/env.sh` | Sandbox: HOME/USERPROFILE/TEMP/npm cache/Puppeteer cache redirected into this folder; telemetry, auto-update, runtime auto-install and skill install switched off |
| `scripts/measure.ps1` | Runs a command, tracks its whole process tree (Toolhelp32 snapshot, keyed by PID+start time so PID reuse can't leak in), records wall, CPU-seconds, peak working set and peak private bytes, system CPU load |
| `scripts/run_render.sh`, `batch1.sh`, `batch2.sh` | HyperFrames CLI renders under the meter |
| `scripts/make_comp.py` | Template + JSON → composition (`solid`, `video`, `overlay` modes). This IS the "parameterized template fed JSON" approach |
| `scripts/line_timings.py` → `word_timings.json` | Word timings for the test video (from the TTS concat list; words spread by character length) |
| `scripts/make_ass.py`, `run_baseline.sh` | ffmpeg + libass equivalent of the same short (baseline) |
| `scripts/run_composite.sh` | Hybrid: ffmpeg composites a HyperFrames transparent overlay over the ffmpeg-cut video |
| `scripts/producer_render.mjs` | Render through the Node API (`@hyperframes/producer`), two renders in one process |
| `scripts/analyze.py` | ffprobe report, audio alignment by cross-correlation, audio continuity, barcode seek check, stills |
| `scripts/compare.py` | Frame-by-frame determinism comparison (streams decoded luma) |
| `media/stamped.mp4` | The test video with a 14-bit frame-number barcode + visible `F<n>` burned in (same GOP layout: keyframes at 0, 5.4, 11.7, 19.2, 27.5 s… so 20 s is NOT a keyframe) |
| `media/stamped_hevc_hlg.mp4` | Same, HEVC Main10, BT.2020/HLG tagged (iPhone-like) |
| `bench/projects/{a-solid,b-video,c-stamped,d-hevc,e-overlay}` | Compositions |
| `renders/`, `runs/`, `analysis/`, `frames/` | Outputs, metrics+logs, reports, stills/contact sheets |
| `raw/docs`, `raw/clean` | Official docs (markdown) as downloaded / with page chrome stripped |
| `raw/src` | Source files read from GitHub (engine, CLI, Dockerfiles) |
| `raw/skills`, `raw/thirdparty` | Official skills and third-party skill files (read only, nothing executed) |

## 1. What HyperFrames is

- "Write HTML. Render video. Built for agents." HeyGen's open-source framework (Apache-2.0) that turns an
  HTML/CSS/JS page into MP4/MOV/WebM/GIF/PNG-sequence/HLS. Repo created 2026-03-10; docs at
  hyperframes.heygen.com (Mintlify, has `llms.txt`), homepage hyperframes.dev.
- **Composition model:** one `index.html` whose root has `data-composition-id`, `data-width/height`,
  `data-duration`; timed elements carry `data-start`/`data-duration` (+ `class="clip"`); media are `<video>`/
  `<audio>` with `data-media-start`, `data-volume`, `data-has-audio`. Motion is a **paused** GSAP timeline
  registered on `window.__timelines[<id>]`; the framework also seeks CSS animations, WAAPI, Anime.js, Lottie,
  Three.js and TypeGPU (frame adapters), so GSAP is optional. Nested compositions (`data-composition-src` +
  `<template>`), variables (`data-composition-variables`, `data-var-text`, `getVariables()`, CLI `--variables`,
  `--batch`).
- **How frames are made (from the source, `packages/engine`):** a local file server serves the compiled page to
  Puppeteer-driven chrome-headless-shell. For each frame `t = frame/fps` (integer math, no wall clock), the
  runtime seeks every timeline, then captures:
  - Linux + chrome-headless-shell: `HeadlessExperimental.beginFrame` with `--deterministic-mode
    --enable-begin-frame-control` (atomic, the "fast path");
  - macOS/Windows, alpha output, low-memory mode: `Page.captureScreenshot` ("screenshot" path);
  - experimental `canvas.drawElementImage` capture ("fast capture", ~2x, only with a GPU and one worker).
  It is not WebCodecs and not a screen recorder.
- **Source video is never decoded by Chrome at render time.** `videoFrameExtractor.ts`: "Pre-extracts video
  frames using FFmpeg for frame-accurate rendering. Videos are replaced with <img> elements during capture."
  ffmpeg extracts only the clip window (`-noaccurate_seek -ss start -t dur`, `fps=…:round=up`), JPEG q≈95 by
  default (PNG for alpha codecs), with HDR→SDR tone mapping via zscale when needed; frames are injected as base64
  data URIs through CDP, with an LRU cache (256 entries/1.5 GB by default, 32/128 MB under 4 GB RAM). Preview,
  `snapshot` and `check` instead use cached H.264 proxies for browser-hostile codecs (HEVC, ProRes, AV1).
- **Audio:** the producer mixes every `<audio>`/audible `<video>` with ffmpeg (`amix normalize=0`, per-clip
  volume/fade envelopes; mono is mapped to both channels with `pan=stereo|FL=FL+FC|FR=FR+FC`), AAC `-b:a 192k`,
  muxed into the MP4 with edit-list priming. Encode: libx264 CRF 16 (`standard`), medium-like settings, no
  B-frames; HDR sources switch output to 10-bit HEVC.
- **Packages:** `hyperframes` (CLI, bundles everything), `@hyperframes/core`, `engine`, `producer` (Node API:
  `createRenderJob` + `executeRenderJob`, a Hono render server, and `producer/distributed` plan/renderChunk/
  assemble), `studio`, `player` (web component), `shader-transitions`, `aws-lambda`, `gcp-cloud-run`, `sdk`, `lint`.
- **CLI:** `init, add, catalog, capture, transcribe (whisper.cpp/Parakeet), tts, remove-background,
  media-treatment, beats, audio, preview (Studio), present/play, publish (hyperframes.dev), lint, check,
  snapshot, keyframes, compare, timeline, history, render, benchmark, doctor, clean, browser, upgrade, skills,
  telemetry, auth, cloud (HeyGen-hosted, billed in HeyGen credits), lambda, cloudrun`.
- **Agent skills (official, 21):** router `/hyperframes`; domain `hyperframes-core/-animation/-keyframes/
  -creative/-cli/-audio/-registry/-studio`, `media-use`, `figma`; workflows `embedded-captions`,
  `talking-head-recut`, `general-video`, `motion-graphics`, `product-launch-video`, `faceless-explainer`,
  `pr-to-video`, `music-to-video`, `slideshow`, `remotion-to-hyperframes`. Claude Code plugin:
  `claude plugin marketplace add heygen-com/hyperframes`. Notable: the official `embedded-captions` workflow
  renders caption layers (rail as VP9-alpha WebM) with HyperFrames and **composites them with ffmpeg**
  (`render-and-composite.sh`), previews stills in ~2 s/frame before paying for a render, and refuses
  multi-speaker clips for its matte-based "embed" style.

### Maturity (GitHub API, 2026-10-15)

- 63,901 stars, 5,735 forks, 171 watchers, 5,584 commits on main, ~102 contributors (anon incl.).
- 511 releases in 7 months; current v0.8.160; 10 releases on 2026-10-13/14 alone; still 0.x.
- Commit activity, last 6 weeks: 107, 228, 250, 354, 264, 130 (partial week).
- Open issues 92, open PRs 194, closed issues 413.
- Top committers: `miguel-heygen` (2,661), Vance Ingalls (1,140), James Russo (948, HeyGen), Ular Kimsanov
  (262, HeyGen), `miga-heygen` (76); bots `heygengenesis[bot]`, `jerrai-bot-heygen`.
- License: root `LICENSE` Apache-2.0; the CLI package declares Apache-2.0 but the scoped `@hyperframes/*` npm
  packages publish no `license` field (license scanners will flag them).

### Third-party skill repos (read only)

- `Sunwood-ai-labs/hyperframes-motion-reel-skill` (MIT, 132 stars, created 2026-09-29): one SKILL.md for
  beat-synced motion reels; loads the official `hyperframes-core/-animation/-keyframes/-creative/-registry/-cli/
  -audio` skills; workflow lint → check (0 findings) → snapshot → render → ffprobe spot checks. Useful gotchas it
  records: properties only on the *from* side of `fromTo` vanish in parallel-worker renders; fonts declared in an
  external stylesheet are not embedded (render falls back); snapshot and final render can differ, so check frames
  pulled from the MP4.
- `nateherkai/hyperframes-student-kit` now redirects to `nateherkai/herk-edit-kit` ("Herk Edit Kit", 1.5k stars,
  license file not SPDX-detected): 15 skills for Claude Code/Codex (cut silences, cut mistakes, storytelling,
  short-form 9:16 edit, 406 motion-graphic cards, validators for caption timing/footage ledger), ElevenLabs Scribe
  for transcripts, HyperFrames for rendering. Its own verification doc says validators "do not prove … correct
  visual cropping, or audible sync" and that rendering QA was done on Windows.

## 2. Hands-on benchmark

### Setup

- Test source: `testvideos/divine-union-test-short.mp4` (95.2 s, 1920x1080 H.264 High, 30 fps CFR, 2 B-frames,
  keyframes ~every 5-8 s, AAC mono 48 kHz, two TTS voices over a moving gradient).
- (a) `a-solid`: 1080x1920, 15 s, solid aubergine background, title "THE MOST DIVINE UNION" with per-letter
  stagger, gold rule, subtitle, word-by-word pop captions (scale 0.35→1 with `back.out(3)`, active word gold)
  for the lines spoken between 20 and 35 s. Fonts: local @font-face TTFs embedded by the compiler.
- (b) `b-video`: same, over the source window 20-35 s (`<video data-media-start="20" data-has-audio="true">`,
  `object-fit: cover` into 9:16, vignette gradient) plus a deadpan punch-in zoom (wrapper scale 1→1.18 at the
  "Per aura." beat, release at 9.6 s).
- (c) `c-stamped`: (b) without zoom, using the barcode-stamped copy, to decode every output frame's source index.
- (d) `d-hevc`: (c) with the HEVC 10-bit HLG copy.
- (e) `e-overlay`: (a) with a transparent background, for the hybrid path.
- Baseline: the same short with ffmpeg + libass (ASS `\t` pop transforms, `zoompan` punch-in, same x264 CRF 16,
  no B-frames, AAC 192k).

**Machine caveat (important):** i7-11800H (8C/16T), 15.8 GB RAM, Windows 11, but the laptop was shared with
several other agent sessions (vitest, tsc, Playwright audits and a parallel Remotion benchmark). System CPU sat at
62-100% during every run and free RAM was 0.05-0.5 GB. Wall times are therefore inflated and noisy (the same
1-worker render took 137 s in one run and 374 s in another). CPU-seconds and the HyperFrames phase timings are the
more trustworthy numbers. Windows also means the screenshot capture path, not Linux BeginFrame. Docker is not
installed here, so the Linux image was not built.

### Results (CPU-only browser rendering, `--no-browser-gpu`, unless noted)

| Run | Config | Wall s | HF pipeline s | CPU-s | Peak private / WS MB | Output |
|---|---|---|---|---|---|---|
| a1 | (a) default: GPU (Intel iGPU via ANGLE), auto = 5 workers | 60.5 | 54.5 | ~89* | 1879 / 2668* | 450 fr, 15.000 s, H.264 High, bt709 |
| a2r | (a) 1 worker | 57.6 | 43.8 | 60.1 | 1366 / 1388 | 450 fr, 15.000 s |
| a3 | (a) 4 workers | 69.8 | 58.4 | ~87* | 1329 / 1970* | identical bytes to a2 |
| a4 | (a) `--low-memory-mode` | 101.6 | 76.9 | ~78* | 1923* | identical bytes to a2 |
| b1 | (b) default: GPU, auto = 4 workers | 111.5 | 87.3 | n/a* | 3150 / 3623* | 450 fr, AAC 48k stereo |
| b2r | (b) 1 worker | 136.9 | 126.4 | 232.5 | 1470 / 1887 | 450 fr, 15.000 s |
| b6 | (b) 2 workers | 89.6 | 81.4 | 205.5 | 1401 / 1615 | identical bytes to b2 |
| b3 | (b) 4 workers (sys CPU 100%) | 358.6 | 164.4 | 291.2 | 1646 / 2640 | identical bytes to b2 |
| b4 | (b) low-memory mode | 307.6 | 277.5 | 302.0 | 1435 / 1746 | identical bytes to b2 |
| b5 | (b) 1 worker, `--quality draft` | 103.6 | 87.4 | 135.5 | 864 / 1248 | PSNR ≥ 43 dB vs standard |
| c1 / c2 | (c) 1 / 4 workers | 373.7 / 188.3 | 281.5 / 151.3 | 291.6 / 294.4 | 1475 / 1293 | identical bytes; 450/450 frames exact |
| d1 | (d) HEVC HLG source, auto | 291.4 | 269.7 | 413.1 | 1665 / 1610 | **HEVC Main10 HLG output, title and captions missing** |
| d2 | (d) `--sdr` | 158.0 | 150.2 | 247.1 | 1414 / 1525 | H.264 SDR, correct, 450/450 frames exact |
| e3 | (e) overlay → PNG sequence, 1 worker | 60.5 | 50.3 | 35.8 | 409 / 581 | 450 RGBA PNGs, 24.5 MB |
| e2 | (e) overlay → ProRes 4444 MOV | 75.1 | 54.0 | 150.7 | 1404 / 1482 | 113 MB |
| e1 | (e) overlay → VP9-alpha WebM via Producer API, cold / warm process | 153.8 / 103.4 | same | 313 (both) | 1341 / 1387 | decoded RGBA identical across runs |
| f3 | hybrid composite: ffmpeg cut+crop+zoom + overlay(PNG seq) + encode | 13.3 | – | 70.6 | 1375 / 1178 | 450 fr, audio lag 0 |
| f1 / f2 | same with MOV / WebM overlay | 12.2 / 11.5 | – | 90.7 / 71.9 | ~1.3-1.5 GB | |
| ff1-3 | ffmpeg + libass baseline of (b) | 9.1-13.7 | – | 52-55 | 1172 / 979 | 450 fr, audio lag 0, unity gain |

`*` measured with the first version of the meter, which let Windows PID reuse pull unrelated processes into the
tree (e.g. a user Chrome and a git/bash process); treat those CPU/memory values as upper bounds. All other rows use
the corrected meter. "HF pipeline" is HyperFrames' own "rendered in" time; wall adds CLI start-up (8-14 s here).

Phase split (b2r): compile 2.9 s, extract 6.6 s, audio 2.9 s, capture+streamed encode 111 s, assemble 2.4 s. CPU by
process (b2r): chrome-headless-shell 129 s, ffmpeg 75 s, node 20 s.

Other timings: `lint` 1.6-2.3 s; `snapshot --at` 4 stills of (a) 13 s incl. browser start (writes a contact sheet
"for AI review"); `snapshot` of the HEVC project 49 s (includes making the H.264 proxy); `check --json` on (b)
131 s (0 errors; 1 layout warning for the intentional zoom overflow; 103 WCAG contrast samples passed).

### Accuracy and sync

- **Frame-accurate seeking: yes.** Decoding the barcode in all 450 frames of c1, c2, d1 and d2 gave source frames
  600…1049 exactly (offset histogram `{0: 450}`, no duplicates, no drops), for 1 and 4 workers, for H.264 and
  HEVC HLG sources, starting at 20 s, which is not a keyframe (previous keyframe 19.2 s). Visual check: output
  frames 0/113/225/337/449 show F600/F713/F825/F937/F1049 (`frames/c/c2_stamps.png`).
- **A/V sync: yes, sample-accurate.** Cross-correlating the output audio with the source audio at 20-35 s gives
  0.0 ms lag in every run; speech onsets 1.70/6.04/9.93/14.44 s match the source exactly. Video and audio streams
  both start at 0 and last 15.000 s; 450 frames at 30/1.
- **Audio continuous: yes.** No dropouts in 10 ms windows (the only flagged window is t = 15.00 s, past the end).
  Notes: mono source becomes identical L/R stereo; level is −1.2 dB vs source (ffmpeg/libass baseline: −0.07 dB);
  AAC at `-b:a 192k` came out at ~73 kb/s for this sparse speech; residual after gain match −23 dB (AAC coding).
- **Determinism: yes in software mode.** SHA-256 of the MP4 identical for a2 = a2r = a3 = a4 (solid), b2 = b2r =
  b6 = b3 = b4 (video, 1/2/4 workers, low-memory), c1 = c2; WebM runs differ only in container bytes (decoded RGBA
  identical). GPU renders (a1, b1) differ from software renders in every frame but only at PSNR 47-53 dB
  (rasterization), so pin `browserGpuMode: software` for reproducibility. The open parallel-worker first-frame bug
  (#4435) did not show up in these renders.
- Right edge check: columns 1072-1079 are correct in 0.8.160 (issue #5551, a black 8 px strip on 1080-wide MP4s
  from 0.8.81 to 0.8.154 with ffmpeg 7.1/8.0, i.e. 2026-09-27 → 2026-10-13, is fixed in 0.8.155).

### HEVC / HDR findings

- Render path: Chrome never decodes the source; ffmpeg does, so HEVC 10-bit works (d1/d2 frame-exact).
- Preview path: `snapshot`/`check`/Studio auto-create an H.264 proxy (`[hyperframes:media-proxy] proxyRequests:1`).
  On a GPU-less Linux box Chromium has no software HEVC decoder anyway, so this proxying is required there.
- **Silent failure reproduced:** an HLG/PQ-tagged source (every iPhone HDR clip) triggers "HDR auto-promotion"
  (10-bit HEVC output) and the "HDR layered composite" path, which drops every element without `data-start`
  under the video: title and captions disappear from the MP4 (`frames/d_sheet.png`, left two panels), while
  `snapshot` of the same project shows them (`frames/snap-d/contact-sheet.jpg`). This is open issue #5102.
  `--sdr` (or `hdrMode: "force-sdr"`) fixes it (right two panels). Also VFR iPhone footage froze on ffmpeg 8 until
  fix #5572 (v0.8.156, 2026-10-14). => Make an H.264 SDR CFR mezzanine with ffmpeg first, and force SDR anyway.

### ffmpeg/libass and hybrid comparison

- The libass baseline reproduced title, rule, subtitle, word pops with gold highlight and the punch-in zoom
  (`frames/ff_sheet.png`) in 9-14 s wall / ~53 CPU-s: about **10x faster wall and 4x less CPU** than the full
  HyperFrames video render on the same machine. libass cannot do real layout (flexbox/wrapping logic), masks,
  gradients/blur/glass, SVG/Lottie/Canvas/WebGL, per-letter physics, shader transitions or image/video cards
  without separate ffmpeg overlays.
- Hybrid (HyperFrames overlay as transparent PNG sequence + one ffmpeg composite): 60 s + 13 s wall, 36 + 71 CPU-s,
  0.4-0.6 GB for the HyperFrames part, pixel-identical look to the full HyperFrames render
  (`frames/f_sheet.png`). Static-frame dedup reused 239 of 243 predicted static frames for the caption overlay.
  Alpha output forces screenshot capture (no BeginFrame) and WebM/VP9-alpha encoding is slow; PNG sequence is the
  cheapest alpha format, ProRes 4444 is fine but 113 MB per 15 s.

## 3. Production fit (Railway: Debian Docker, CPU only, ~8 vCPU, 3 GB cap)

- **Linux/Docker:** official `packages/cli/src/docker/Dockerfile.render` = `node:22-bookworm-slim` + Debian
  `chromium` + GTK/NSS/ATK/GBM libs + fonts-liberation, noto-core/-extra/-cjk/-color-emoji, DejaVu, FreeFont
  + pinned BtbN static ffmpeg 8.0.1 (sha256-checked) + `chrome-headless-shell@stable` via `@puppeteer/browsers` +
  `npm i -g hyperframes`; wrapper sets `PRODUCER_HEADLESS_SHELL_PATH` to enable BeginFrame. Not published to a
  registry ("adopters build it themselves"). `render --docker` builds/uses it. Chrome flags include
  `--no-sandbox --disable-dev-shm-usage --no-zygote`.
- **Image size (estimate, not built here):** Debian installed sizes: chromium 289 MB, fonts-noto-extra 334 MB,
  fonts-noto-cjk 91 MB, fonts-noto-core 43 MB, emoji 11 MB; chrome-headless-shell ~270 MB unpacked (Linux zip
  119 MB); static ffmpeg ~150 MB; `hyperframes` node_modules 120 MB. The official recipe lands around 1.6-2 GB.
  A lean add-on to our existing Node 22/Debian/ffmpeg image (chrome-headless-shell + its ~15 shared libs + the
  npm package + only our brand fonts, skip Debian chromium and noto-extra/cjk) should add roughly 0.5-0.6 GB.
  HeyGen's own Vercel template snapshot is ~1.1 GB.
- **Memory:** measured peak private bytes for one 1080x1920 video render with 1 worker: 1.4-1.5 GB (Windows);
  draft 0.86 GB; overlay-only PNG path 0.41 GB. Source code budgets 1,536 MB per worker
  (`MEMORY_PER_WORKER_MB`; the "~256 MB per worker" in the CLI docs is stale) and reads the cgroup limit (v1/v2),
  so in a 3 GB container: auto = 1 worker, **low-memory mode** (screenshot capture, no calibration, Chrome JS
  heap 256 MB, frame cache 32 entries / 128 MB). That is the slow path ("screenshot + software gpu on Linux is
  the slow path", hyperframes-core skill). It fits in 3 GB for one render at a time, but not next to another
  heavy job; run renders through a queue with concurrency 1, or in a separate Railway service with more RAM.
- **Speed:** CPU-only video render ≈ 200-300 CPU-s per 15 s of 1080x1920 output (about 15-20 CPU-s per output
  second), 60-90 CPU-s for graphics over a solid background, ~36 CPU-s for an overlay-only PNG render. Best wall
  times observed here: 90 s (2 workers) / 137 s (1 worker) for (b). HeyGen's Vercel template quotes "~2 minutes"
  for an ~11 s composition on 4 vCPU with 3 workers, "roughly 2x vs the single-worker default". Plan on ~1.5-2.5
  min per 15 s short and ~5-8 min per 60 s short on the Railway box, versus seconds for ffmpeg/libass.
- **Scaling with cores:** CPU-seconds stay ~constant (≈290 CPU-s for 1 vs 4 workers); wall time improves only
  when cores are free (c2 4 workers 188 s vs c1 1 worker 374 s; b6 2 workers 90 s vs b2r 137 s), not under
  saturation (b3). Auto sizing uses 2.5 cores per worker and `floor(RAM*0.5/1.5 GB)`.
- **Parallel renders:** Producer server `--max-concurrent-renders` default 2; each render brings its own Chrome
  per worker. In 3 GB, run one at a time.
- **Failure modes seen in the tracker (all checked 2026-10-15):** #5102 HDR path drops untimed overlays (open,
  reproduced); #5473 Docker capture stalls with two simultaneous `<video>` clips (open); #4435 parallel worker
  first frame captures pre-seek state (open, intermittent, not reproduced here); #5551 8 px black strip on
  1080-wide MP4s for 16 days (fixed 0.8.155); #5572 VFR video froze on ffmpeg 8 (fixed 0.8.156); #5492 renderer
  memory grew with every injected frame on long renders (fixed 0.8.14x); #5117 Cloud Run image pins Chrome 148 which
  drops `background-clip:text` glyphs (open). Timeouts to know: 60 s page navigation, 45 s player-ready (a
  composition that never registers a timeline waits the full 45 s each render), 300 s CDP call.
- **Defaults to switch off in production:** telemetry to PostHog (`HYPERFRAMES_NO_TELEMETRY=1` or
  `DO_NOT_TRACK=1`); background self-update of owned installs (`HYPERFRAMES_NO_UPDATE_CHECK=1`; silent in non-TTY
  anyway); `init` installing skills into every agent it finds (`HYPERFRAMES_SKIP_SKILLS=1`); runtime npm installs
  of `onnxruntime-node`/`@google/genai` (`HYPERFRAMES_NO_AUTO_INSTALL=1`); compile-time network: CDN `<script>`s are
  downloaded and inlined, and named system fonts are swapped for Google-Fonts look-alikes (here Georgia → EB
  Garamond, Segoe UI → Roboto, cached in `HYPERFRAMES_FONT_CACHE_DIR`); `snapshot --describe` sends frames to
  Gemini when `GEMINI_API_KEY` is set. Vendor GSAP and fonts into the template and pre-warm the font cache in the image.
- **Version policy:** pin `hyperframes@0.8.x` exactly, pin chrome-headless-shell, keep a golden-frame test (our
  `compare.py` approach) and only bump deliberately. Release cadence is ~3/day.

## 4. How an agent should author for it

- **Use parameterized templates, not free-form HTML per clip.** A small library of brand templates (title card,
  lower third, caption styles, intro/outro, "receipt"/price card, quote card) each declaring
  `data-composition-variables`, fed JSON by the story brain (`--variables`/`--variables-file`/`--batch`, or
  `createRenderJob({variables})`). `scripts/make_comp.py` is a working example of template + JSON → composition;
  it passed `lint` with 0 findings on the first try and rendered deterministically. Free-form HTML from Claude is
  the exception (hero moments), always behind `lint` + `check` + stills review.
- **Vision QA before the full render:** `hyperframes snapshot --at t1,t2,… --describe false` gives PNGs plus a
  contact sheet in ~10-15 s; `check --json` adds layout/overflow/contrast/caption-zone gates and optional
  `*.motion.json` assertions (appearsBy, before, staysInFrame, keepsMoving). Then a `--quality draft` render for
  the Telegram review card if needed. After the final render, extract the same timestamps from the MP4 and diff
  against the snapshots: the HDR case above passed snapshots and still shipped without captions.
- Authoring rules worth putting in the system prompt: one paused timeline registered under the composition id;
  no `Date.now`/`Math.random`/rAF/network; fonts as local `@font-face` in an inline `<style>`; animate a wrapper,
  never the `<video>`; never call `play()/currentTime`; don't tween `.clip` visibility; write every `from`
  property on the `to` side too; give overlay elements a `data-start` (or force SDR) so the HDR path can't hide
  them; keep IDs unique.
- **GSAP license:** GSAP 3.13+ is free under Webflow's "Standard 'No Charge' GSAP License" (effective 2025-04-30,
  modified 2025-05-30), file header "Copyright 2026, GreenSock … Subject to the terms at
  gsap.com/standard-license". Permitted: use on any website, web app or digital interface, commercial included.
  Prohibited: using GSAP in "tools that allow users to build visual animations without code" that compete with
  Webflow's visual animation builder; reverse engineering to build competitive products; removing notices. FAQ:
  "AI-generated code is not a 'Prohibited Use'." Webflow may modify the license at any time (you may stay on prior
  versions under prior terms) and may terminate for non-compliance. Our use (internal pipeline, agent-written
  code, no visual builder offered to users) is permitted. If we ever expose a GUI animation editor to others,
  re-check; CSS/WAAPI/Anime.js (MIT) adapters are a fallback.

## 5. Recommendation (short)

Do not replace the ffmpeg/libass renderer with HyperFrames. Add HyperFrames as a pinned, sandboxed graphics
renderer inside a hybrid: ffmpeg keeps decode/cut/crop/zoom/audio/final encode (fast, already proven, frame and
sample accurate); HyperFrames renders only the motion-graphics layer from brand templates, as a transparent PNG
sequence (or full opaque cards for intros/outros), composited by ffmpeg in the same encode we already do. Keep the
libass karaoke path as the fast default and for redo loops. Always feed it an H.264 SDR mezzanine, force SDR, one
render at a time in the 3 GB box (or a separate render worker), QA on frames from the final MP4.

## 6. Raw timings

`timings_summary.csv` / `timings_summary.json` list every measured run (wall, CPU-s, cores, peak private/working
set, system CPU load during the run, HyperFrames' own pipeline time, which meter version). Per-run detail with a
memory/process timeline: `runs/<run>.json`; CLI output: `runs/<run>.log`; reports: `analysis/*.json`.

## 7. Sources

- https://github.com/heygen-com/hyperframes (README, LICENSE, releases, issues #4435 #5102 #5117 #5473 #5492 #5551 #5572, source files under packages/engine, packages/producer, packages/cli)
- https://hyperframes.heygen.com/llms.txt and pages: /introduction, /concepts/determinism, /concepts/compositions, /concepts/variables, /reference/html-schema, /guides/rendering, /guides/hdr, /guides/performance, /guides/troubleshooting, /guides/hyperframes-vs-remotion, /packages/cli, /packages/engine, /packages/producer, /deploy/overview, /deploy/cloud, /deploy/gcp-cloud-run, /deploy/aws-lambda, /developers/harness-tool-context
- https://raw.githubusercontent.com/heygen-com/hyperframes/main/packages/cli/src/docker/Dockerfile.render
- https://raw.githubusercontent.com/heygen-com/hyperframes/main/examples/k8s-jobs/Dockerfile.example
- https://github.com/heygen-com/hyperframes/tree/main/skills (hyperframes-core, embedded-captions incl. scripts/render-and-composite.sh, talking-head-recut)
- https://www.npmjs.com/package/hyperframes and https://www.npmjs.com/package/@hyperframes/producer
- https://vercel.com/templates/ai/hyperframes-on-vercel
- https://gsap.com/standard-license
- https://github.com/Sunwood-ai-labs/hyperframes-motion-reel-skill
- https://github.com/nateherkai/hyperframes-student-kit (redirects to https://github.com/nateherkai/herk-edit-kit)
- https://packages.debian.org/bookworm/ (chromium, fonts-noto-* installed sizes)
- https://googlechromelabs.github.io/chrome-for-testing/ (chrome-headless-shell 152.0.7977.30 downloads)
- https://chromium.googlesource.com/chromium/src/+/HEAD/docs/linux/hw_video_decode.md and https://www.streamingmedia.com/Articles/Editorial/Featured-Articles/Google-Chrome-Plays-HEVC-What-Does-it-Mean-155572.aspx (Chrome HEVC needs a platform/hardware decoder)
- https://www.g2.com/articles/heygen-api-pricing (unverified third-party HyperFrames cloud per-minute pricing)
