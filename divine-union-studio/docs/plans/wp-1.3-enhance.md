# WP 1.3: normalize, sync and the Enhance station

*2026-11-17. Board row 1.3, builder B. Refines package 1.3 of
`docs/plans/m1-drop-and-uplevel.md` (sections 0 to 2, 1.3, and 4 to 9)
without changing its contracts. Sources: `docs/research/2026-11-17/enhance.md`
(the recipe in 6, the tested voice chain in 1.5, sync in 3), the provider
layer from WP 0.6 (`shared/providers/`), and WP 0.8's plan
(`docs/plans/wp-0.8-stations.md`) for recipes and trials.*

## Goal

Every order source gets a fast, tone-mapped, constant-rate copy of its
picture and sound so planning can start; sources filmed at the same moment
are lined up by their sound; and every kept window of every piece comes out
with studio-clean voice and a matched, corrected picture, with the original
one tap away wherever the result is a matter of taste.

```
 source (raw/ or inbox/, read through a presigned link, never downloaded whole)
   |
 normalize (render) --> audio/{id}.flac (48 kHz stereo), proxy/{id}.mp4 (540p SDR CFR 30, GOP 30),
   |                    signals/{id}/still-01..12.jpg + contact.jpg, source_media row
 analyze (render)   --> signals/{id}/signals.json: loudness per 100 ms, silences, scenes,
   |                    per-shot luma, noise and shake, faces (see S5), voice scores -> voice tier
 sync (render, per order) --> GCC-PHAT on 8 kHz mono --> sync_groups, sync_members, order.json sources[].sync
   |
 ... mining (1.4) picks moments ...
   |
 enhance_order (worker, parent) --(windows: union of moments per source, +-2 s, merged)-->
     enhance_picture (render)   WB -> normalize -> exposure x color match -> [vidstab] [hqdn3d] [lanczos]
     enhance_voice (render)     tier A: high-pass -> deep-filter (capped) -> EQ, de-ess, compress -> ambience blend
     enhance_voice_remote (worker) tier B Auphonic, then C ElevenLabs isolator, then D Modal; one AI cleaner, never stacked
   --> enhance_windows rows; enhancedWindowFor() is how render finds them
 mezz (render, priority -10) --> mezz/{id}.mp4 1080p SDR CFR, nobody waits on it
```

## Spikes (day 1)

### S2: the fixture matrix, HDR, and seeking inside a presigned link

Run on the dev machine's ffmpeg 8.1 (gyan.dev full build), using only
filters and options that also exist in 5.1. Docker is not installed on this
machine, so the 7.1 and 5.1 runs happen in the image's verify stage, which
runs `tests/integration/normalize.test.ts` and `enhance.test.ts` with
`DU_REQUIRE_MEDIA_TOOLS=1`.

- **Seeking in an HTTP link works without reading the file.** A 60 s,
  119 MB 1080p file served by a local server with Range support (the way R2
  serves a presigned GET): `ffmpeg -ss 50 -t 2 -i <url>` read 7.5 MB (6.3%)
  in 4 range requests and 157 ms, with the index at the front or at the end
  of the file. Normalize therefore reads raw files straight from presigned
  links. The integration test serves its fixtures the same way and asserts
  the bytes read for a late window stay under a third of the file.
- **Tone mapping.** zscale, tonemap, vidstabdetect, vidstabtransform,
  colorchannelmixer, normalize, hqdn3d, deesser, acompressor, alimiter,
  equalizer, highpass, ebur128, silencedetect, signalstats, afftdn, amerge,
  pan, tile, select all present. A 4 s 3840x2160 60 fps HLG HEVC 10-bit
  clip tone-mapped to a 960x540 30 fps SDR BT.709 proxy in 2.5 s with the
  resize done inside the first zscale (the expensive float math runs at
  540p). That is about 0.6x real time at 4K60, so a 10-minute 4K60 source
  normalizes in about 6 minutes on one render job.
- **Dolby Vision 8.4** is treated as its HLG base layer: ffprobe reports
  `arib-std-b67` on the stream and a `DOVI configuration record` in side
  data. `shared/media.ts` records `dolbyVision: true` in the probe and the
  tone map runs on the transfer, as for any HLG clip. No real Dolby Vision
  file was available (no clips from Rye yet); the parser is tested on a
  saved ffprobe JSON shape.
- **The matrix** (`tests/integration/normalize.test.ts`): HEVC 10-bit HLG,
  HEVC 10-bit PQ, VFR, rotated 90 and 270, 4K60, mono, 5.1 and a silent
  source, each read through a local Range server. All 9 give a 540p (or
  smaller, never upscaled) H.264 yuv420p proxy tagged BT.709, 30/1 fps, a
  keyframe at least every second, no rotation left, the source's length
  within 0.15 s; a 48 kHz stereo FLAC within 0.1 s; 12 stills; a contact
  sheet under 1568 px. All pass on 8.1.
- **vidstabdetect's trf file is binary on current libvidstab, and its
  `fileformat` option is newer than 5.1**, so analyze doesn't parse it:
  shake comes from phase correlation of 128x64 gray frames at 10 fps, in
  TypeScript (`stations/09-normalize/picture-stats.ts`). vidstab itself still
  stabilizes, reading its own file.
- **testsrc2's picture moves** (it reads as camera motion), so the
  stabilize fixtures shake a still frame instead.
- **Asked of Rye:** 3 real clips (one HDR iPhone clip, one from a friend's
  phone, one long one) to rerun the matrix on real files. Not received yet.

**Fallbacks kept:** a source whose link can't be seeked (no Range support)
is downloaded first; an ffmpeg without zscale or tonemap gives an untouched
proxy and the source is flagged `hdr_untonemapped`.

### S4: deep-filter (run 2026-11-17, after Rye approved the download)

- **Pinned:** `deep-filter-0.5.6-x86_64-unknown-linux-musl` from the
  DeepFilterNet GitHub release, 36,417,296 bytes, SHA-256
  `70775e251eee44c0f2451a1e833326cf8bcbbe304d3e7cd12851e6fce72ef7da`
  (computed here). A static-pie ELF; run under WSL Ubuntu 24.04.
- **The flag, from its `--help`:** `-a, --atten-lim-db <ATTEN_LIM_DB>`
  ("Attenuation limit in dB by mixing the enhanced signal with the noisy
  signal ... [default: 100]") and `-o, --output-dir`. enhance.md's
  `--atten-lim` was wrong: it is only the start of the real flag, so a
  substring check would have passed it. The code uses `--atten-lim-db`; the
  check matches whole options; the Dockerfile's build fails if `--help` stops
  listing it.
- **Speed:** 10 minutes of 48 kHz mono in 117.6 s, about 5x real time
  (the benchmark's 22x was on an idle machine; this one was running other
  builds). Tier A on a 2-minute window is about 25 s.
- **The cap holds, and it eats tones:** on a 220 Hz tone with noise, capped
  at 12 dB, the tone came out 12.2 dB down (-13.4 to -25.7 dBFS). DFN treats
  a steady tone as noise, so a music-likely window never gets it (already
  the rule), and the before/after score keeps the original when it gets worse.
  The integration test checks the cap on the image (no more than the cap
  plus the chain's own few dB); the chain's 1 dB test runs on afftdn.

### S5: faces in Node (run 2026-11-17, after Rye approved the downloads)

- **Pinned:** `onnxruntime-node` 1.31.1 (npm; its install script is not
  allowed to run, and the CPU build ships in the package: 294 MB unpacked,
  every platform); `face_detection_yunet_2023mar.onnx` from opencv_zoo,
  232,589 bytes, SHA-256
  `8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4`.
- **The model:** input `1x3x640x640` float32 BGR 0-255; outputs `cls_`,
  `obj_`, `bbox_`, `kps_` at strides 8, 16, 32. Decoded as OpenCV's
  FaceDetectorYN does (score sqrt(cls*obj), center (col + dx) * stride, size
  exp(dw) * stride), then NMS at 0.3 IoU, score at least 0.6.
- **Speed:** 11 ms a frame on the CPU (two threads) at 640x360, so 5 fps is
  18x real time: an hour of footage costs about 3 minutes.
- **Accuracy: not measured yet.** No face footage ships with the repo and
  none of Rye's clips have arrived; on a picture with no faces it finds none.
  The two-person check runs on his first real order.
- **Wired:** analyze runs YuNet at 5 fps on the proxy, stores each face's box
  and luma with the speaker diarization gives, and exposure aims at the
  faces' median luma per shot. Without the model or the runtime, the
  fallback stays (center luma; flagged `exposure_center`).

## Decisions inside the plan's contracts

1. **Where the code lives.** `stations/09-normalize/` (normalize, analyze,
   faces, voice scores, sync per order, mezzanine, the step definitions),
   `stations/13-enhance/` (windows, picture, color match, voice tier A, the
   remote tiers, the bake-off, recipes), `shared/sync.ts` (GCC-PHAT, pure),
   `shared/media.ts` (probe types and HDR detection; `stations/04-cut/ffmpeg.ts`
   imports `isHdr` from it), `app/media-jobs.ts` (the job specs).
2. **One linear color step per shot.** White balance is a gray-world estimate
   per shot applied at 50% with `colorchannelmixer`; exposure (capped at
   +-0.7 stop) and the camera's color match (a 3x4 matrix blended at 60 to
   80%) fold into one second `colorchannelmixer` after `normalize`, so each
   shot is `colorchannelmixer, normalize, colorchannelmixer`. Shots inside a
   window are cut with `trim` and joined with `concat`, the way the cut
   renderer joins ranges, so a shot's correction never leaks into the next.
3. **Color match from distributions** (changed after review, see "Review
   fixes"): per-channel mean and spread of 10 synced 64x36 frames a side,
   diagonal, contrast and brightness kept, flagged fits never applied. Full
   3D LUTs are out of M1, as planned.
4. **Stabilize only when it pays.** `vidstabdetect` motion from analyze
   gives a per-shot shake score; a window is stabilized only when shaky and
   the crop the smoothed path needs is under 10% (`stabilizeCrop`, pure, in
   `picture.ts`). Otherwise it is left alone and the reason is recorded.
5. **Voice scores in TypeScript, streamed.** The FLAC is decoded to 16 kHz
   mono f32 and read in 10 ms frames: energy, energy under 150 Hz (wind),
   clipped samples; word times from the transcript split speech from gaps.
   SNR is speech over gap energy; reverb is the energy 50 to 200 ms after
   each word's end over the word's; music likelihood is the share of gap
   frames that are loud and tonal (spectral flatness under 0.3). The tier
   thresholds are recipe parameters, set by the bake-off.
6. **Tiers.** A always runs first and is the fallback. B (Auphonic), C
   (ElevenLabs isolator) and D (Modal) each run on the original window audio,
   never on another cleaner's output, so two AI cleaners never stack. B only
   when the scores call for it; C only when B ran and still scores badly; D
   only when Modal is set up and C still scores badly. The best result that
   scored better than the original wins; if none did, the original stays and
   the window is flagged `worse_kept_original`. B, C and D results are
   `taste` items.
7. **No Auphonic key** leaves tier A with the flag `no_auphonic`: the layer's
   free no-op hands the input back with `skipped: true`, no ledger row, no
   `provider_calls` row.
8. **Recipes on 0.8** (done at the rebase): `shared/stations.ts` holds the
   defaults; `stations/13-enhance/recipes.ts` reads their flat params; every
   window stamps `recipeKey` (`enhance@1#<12 hex>`, 0.8's fingerprint).
9. **Steps before 1.2 merges.** 1.2 owns `stations/10-plan/flow.ts`. This
   package exports its step definitions in 1.2's shape (`kind`,
   `enqueue(ctx)`, `done(ctx)`) from `stations/09-normalize/steps.ts` and
   `stations/13-enhance/steps.ts`; the `registerStep` lines go into flow.ts
   in an `// M1 1.3` block when both have merged. The job specs schedule
   nothing on their own (the flow enqueues), so merging this package early
   changes nothing in today's pipeline.
10. **order.json before 1.2 merges.** `orderSourcesPatch(db, orderId)`
    returns, per source, `voice_tier`, `proxy_key`, `signals_key` and `sync`
    in `order/1`'s field names, and `applySourcesPatch(order, patch)` merges
    it into any object with a `sources` array keyed by `source_id`. 1.2's
    writer calls these; acceptance test 20 runs them on a minimal sheet.
11. **Uploads without `order_id`.** 0011 is 1.1's; until it merges, the
    `source_media` and `enhance_windows` rows carry `order_id` as a plain
    column with no foreign key, as every table here does.
12. **Modal, tier D.** The adapter calls one deployed app,
    `modal/voice_enhance.py` (Resemble Enhance on an L4), through its web
    endpoint with Modal's proxy auth headers (`Modal-Key`, `Modal-Secret`).
    Modal's deploy token and its proxy auth token are different things, so
    the adapter needs `MODAL_WORKSPACE`, `MODAL_PROXY_TOKEN_ID` and
    `MODAL_PROXY_TOKEN_SECRET` besides the `MODAL_TOKEN_ID` and
    `MODAL_TOKEN_SECRET` that `pnpm modal:deploy` uses. Without all of them
    it refuses before any money moves, as the stub did.

## Data: `drizzle/0014_media.sql`

As in the M1 plan. One addition inside the same tables:
`enhance_windows.flags json` (the reasons a window kept the original, fell
back or was refused, such as `no_auphonic`, `worse_kept_original`,
`stabilize_refused_crop`, `denoiser_afftdn`) and `enhance_windows.kind`
(`voice` or `picture`), so a window's picture and voice settle separately.
The unique key becomes `(source_id, kind, in_sec, out_sec, recipe_key)`.

The migration is generated after 0009 on this branch and named
`0014_media`; at the rebase onto 0010 to 0012 it is regenerated with the
next free number, as 0.4 and 0.7 did.

## Jobs

| Kind | Role | Subject | Key |
|---|---|---|---|
| `normalize` | render | source id | `normalize:{sourceId}:{recipeHash}` |
| `analyze` | render | source id | `analyze:{sourceId}:{recipeHash}` |
| `sync` | render | order id | `sync:{orderId}:{recipeHash}` |
| `color_fit` | render | order id | `color_fit:{orderId}:{recipeHash}` |
| `enhance_picture` | render | window id | `enhance_picture:{windowId}` |
| `enhance_voice` | render | window id | `enhance_voice:{windowId}` |
| `mezz` | render | source id | `mezz:{sourceId}`, priority -10 |
| `enhance_voice_remote` | worker | window id | `enhance_voice_remote:{windowId}`; paid calls `paidCallKey(job, "B"|"C"|"D")` |
| `enhance_order` | worker | order id | `enhance_order:{orderId}:{windowsHash}`, the parent of its windows' jobs |

## Tests

As the M1 plan lists, plus:
- `tests/unit/media-probe.test.ts`: HLG, PQ, Dolby Vision side data,
  rotation, VFR, make and model, creation time.
- `tests/unit/voice-scores.test.ts`: SNR, wind, reverb, clipping and music
  on synthetic signals; tier choice from scores.
- `tests/unit/enhance-windows.test.ts`: padding, merging, clamping,
  `enhancedWindowFor`.
- `tests/unit/picture.test.ts`: the filter chain per shot, the stabilize crop.
- `tests/unit/modal.test.ts`: refuses without keys, submit and poll on a
  fake fetch.
- `tests/unit/bakeoff.test.ts` (fake providers, MySQL): the snippets and the
  trial set manifest.

Also `tests/unit/picture-stats.test.ts` (phase correlation, noise, shots,
the parsers, the faces fallback), `tests/unit/color-match.test.ts`,
`tests/integration/analyze.test.ts`.

## Calibration notes (starting values; the bake-off sets the real ones)

- **The chain's level.** With enhance.md 1.5's compressor (-21 dB, 3:1,
  knee 4, makeup 3 dB) and EQ, a 1 kHz tone comes out at its own level at
  about -13.5 dBFS RMS (measured: -13.47 in, -13.50 out); at -16.5 dBFS it
  comes out 1.9 dB hotter. The integration test's "within 1 dB" tone sits
  there. Render's loudnorm sets the final level anyway.
- **Echo.** The reverb score is the energy 20 to 120 ms after each word,
  above the room's floor, over the word's last 100 ms. A synthetic room
  with a 0.6 s tail at about -3 dB direct-to-reverberant scores 0.058; dry
  speech scores 0. `maxReverb` starts at 0.04.
- **Sync.** Unrelated recordings score about 6 to 8 (peak over the median
  outside 50 ms); matched ones score in the hundreds. `minConfidence` is 15.

## How it plugs in

- `app/media-jobs.ts`: one spec per kind in the table above, appended to
  `SPECS` in an `// M1 1.3` block; they schedule nothing themselves.
- The step definitions: `ORDER_STEPS_1_3` (`normalize`, `analyze`, `sync`)
  in `stations/09-normalize/steps.ts`, `enhanceStep` in
  `stations/13-enhance/steps.ts`.
- Render: `enhancedWindowFor(db, sourceId, inSec, outSec)` in
  `stations/13-enhance/windows.ts`. The review room: `beforeAfterFor` (taste
  windows only) and `chooseWindow` (sets the choice, records taste with stage
  `enhance`, target `window:<id>`).
- `color_fits.camera` holds the source id of the camera being matched (two
  phones of the same model in different light need different matrices);
  `reference_camera` is the group reference's source id.
- `/check` gains a `deep-filter` line.

## Review fixes (2026-11-17): never silently worse

The coordinator's review found ways enhancement could make footage worse
without anyone noticing. The rule now: when in doubt, do less and flag it.

1. **Color match** compares per-channel distributions (mean and spread) of
   the synced frames, not block-paired least squares (which pulled a wide
   shot toward a close-up and cost it contrast). The match is diagonal (a
   gain and an offset per channel), its gains are scaled to a luma-weighted
   mean of 1 and its offsets keep the mean luma, so it never changes contrast
   or brightness. A gain outside 1/1.25 to 1.25, a large color move, flat or
   too few pixels flag the fit, and a flagged fit is never applied.
2. **Picture safety:** exposure is capped by the shot's p99 luma (95%
   headroom, rounded down) so nothing clips; exposure over 0.3 stop, a white
   balance shift over 6% and any stabilization make the window a taste item;
   the review room's before is rendered at the after's size, rate and encode.
3. **Full range:** SDR goes through `scale` with `in_range=pc` (for yuvj420p
   or color_range pc) and `out_range=tv`: converted, not relabeled. Fixture:
   true 0/255 content as yuvj420p comes out at 16 to 235.
4. **zscale** gets the input outright (`tin`, `pin`, `min`, `rin`, and the
   output `p`, `m`), so BT.2020 with no transfer tag tone-maps as HLG.
   Fixture: an HLG file with its transfer tag removed.
5. **Time limits** scale with seconds times pixels (HDR three times); long
   stretches split into back-to-back windows of at most 2 minutes
   (`enhancedWindowFor` returns the pieces in order; a gap means none); a run
   past its limit fails its window to the raw source once, with a flag, and
   is not retried.
6. **Budget stop or a dead remote job:** each scored paid result is saved as
   it lands; the window settles on the best of them (tier B if it was paid
   for and won), done, never failed.
7. **The remote job is queued again** when a voice job reruns after tier A
   was saved; its key makes that a no-op when it exists.
8. **Every remote result is probed:** its length within one frame (1/30 s)
   of the window's or it is rejected and flagged; then 48 kHz stereo FLAC.
9. **Modal:** results carry `x-gpu-seconds` and the ledger settles on them;
   the weights are baked into the image; input links must be https on R2
   (checked in the adapter and in the app); downloads stream with a 200 MB cap.
10. `alimiter` with `level=disabled` (its auto-level raised the take), `afftdn`
    with `tn=1`, the real deep-filter flag, sync placements need 20 s of
    overlap, and the late drift window takes no weak peak.

The tier A test tone moved to -15.8 dBFS RMS: with the limiter's auto-level
off, that is where the chain's compression and makeup cancel.

## Recipes and the bake-off on WP 0.8

- `shared/stations.ts` registers `normalize`, `sync`, `enhance` (the voice)
  and `enhance_picture` as built stations, with flat-param defaults
  (`MEDIA_DEFAULTS`); `mediaRecipe()` returns the adopted recipe or the
  default, and every job key and window carries its fingerprint.
- The bake-off is a trial on `enhance` (sample every 1, cap $2, the order's
  lane): per source, one blind pair of tier A as the lane runs it against
  each of tier A at 18 dB, tier B and the original, each a `trial_samples`
  row with a `compare` gate. Picks go through `decideGate` (stage `enhance`
  in the memory). `suggestedVoiceRecipe` turns the verdicts into the next
  version; `adoptBakeoff` (0.8's `adoptTrial`) applies it on Rye's word only.
  The pairs are made `shown` in one write, so 0.8's trial runner never picks
  them up half made.

## Wired into 1.2's order flow (rebase onto 320500b)

- `stations/10-plan/flow.ts` registers `normalize`, `analyze` and `sync` in
  its `// M1 1.3` block (`mediaOrderSteps()` in
  `stations/09-normalize/steps.ts`). Their jobs hang under the
  `order_advance` driver. A dead normalize or analyze job fails the order
  with the reason; a dead sync only leaves the angles apart. The mezzanine is
  queued outside the flow at priority -10, so no order waits on it. The piece
  step `enhance` registers when 1.4's moments land: it needs them.
- Transcription: an order's source video waits in the transcribe scheduler
  (`shared/queue.ts`) until normalize has made its FLAC, and the stage
  transcribes `audio/{sourceId}.flac` (the hook 1.2 left in
  `stations/02-transcribe/station.ts`). Telegram uploads and an order's voice
  brief go at once, as before.
- `buildOrderSheet` (1.2's `stations/10-plan/plan.ts`) fills each source's
  camera, recorded time, audio, proxy and signals keys, voice tier and sync
  from `orderSourcesPatch`. order/1's sync confidence is 0 to 1: the peak
  ratio r as r / (r + 15), so 0.5 is the threshold. The planner already sends
  `signals/{id}/contact.jpg`, which normalize writes.
- `seedOrder` (the 1.2 test helper) seeds the sources as understood by
  default, so the planning tests need no ffmpeg; acceptance 20 seeds them raw
  and drives `order_advance` from `submitted` to `plan_review`.
- The migration is `0014_media`: package L takes 0013. It is regenerated
  after L lands.

## Decisions for the coordinator

1. S4 and S5 ran after Rye's approval; both downloads are pinned by SHA-256
   in the Dockerfile and the image's build fails on a mismatch.
   `onnxruntime-node` adds about 300 MB to the image (every platform's
   build); trimming it to linux-x64 is a later saving. Face accuracy waits
   for Rye's two-person clip.
2. Modal needs three more variables than section 8 step 16 lists
   (`MODAL_WORKSPACE`, `MODAL_PROXY_TOKEN_ID`, `MODAL_PROXY_TOKEN_SECRET`).
   `modal/voice_enhance.py` has never been deployed or run.
3. Done at the 0.8 rebase (above). The review room's Compare view (1.7)
   shows the bake-off's compare gates; there is no Telegram card for them.
4. 0014 was regenerated after 0010_trials (base 6804512 and later). At the
   1.1 and 1.2 rebases: `order_id` columns stay plain; the steps get
   registered in flow.ts; 0014 is regenerated again; acceptance test 20 drives
   `order_advance` to `planning` instead of the steps directly, and
   `pnpm enhance:bakeoff` takes an order number.
5. A paid tier that errors (refused, failed, timed out) is skipped with a
   flag and the window keeps what it has; a rate limit retries the job; a
   budget stop keeps tier A and tells Rye once a day.
6. The package has no Claude runs, so no lane-wall prompt test applies; the
   lane reaches it only as the voice preset and the budget lane.
