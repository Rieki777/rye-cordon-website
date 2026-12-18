# Editing and studio quality: research notes

Date: 2026-09-28. Track: reframing, audio, video polish, captions, cuts, thumbnails.
Target box: Railway, CPU only, about 8 vCPU, 3 GB RAM cap, Debian bookworm ffmpeg `7:5.1.9-0+deb12u1`.
Budget: free/open source first, anything paid under about $20/month in total.

Everything marked "measured" was run locally in `research/bench/` (scripts and raw TSVs are there).
Everything marked "reported" comes from the linked source and was not reproduced here.

---

## 0. How the measurements were taken (read before trusting a number)

- Machine: i7-11800H laptop (8 cores / 16 threads), ffmpeg 8.1 (gyan.dev build). Every job was pinned
  to 8 logical CPUs (affinity 0xFF = 4 physical cores with HT) to approximate an 8 vCPU box.
  Railway vCPUs are usually hyperthreads of server cores, so treat the numbers as the right order of
  magnitude, not a promise. Expect ffmpeg 5.1 to be the same or slightly slower (older x264/swscale).
- Other agents were running ffmpeg benchmarks on the same laptop at the same time. The harness
  (`bench.ps1`) flags rows "CONTENDED" when another ffmpeg ran during a job. Contended rows can be up to
  3x slower in wall time; CPU seconds (utime) are less affected. Where a job ran twice, both runs are
  shown ("run 1 / run 2"). Rows marked * ran under contention.
- Inputs: `land60.mp4` = 60 s, 1920x1080, 30 fps, H.264 at about 16 Mbps (phone-like bitrate, synthetic
  testsrc2 picture plus grain). `vert60.mp4` = the same content already cropped and scaled to 1080x1920.
  Speed is what these measure. The picture is synthetic, so no quality judgements come from it.
- "s/min" = wall seconds to process one minute of footage on the 8-thread box. Lower is better.
  60 s/min = real time.

(Measured tables are in each section below; raw data in `bench/video_run1_possibly_contended.tsv`,
`bench/video2.tsv`, `bench/misc.tsv`, `bench/extra.tsv`, `bench/audio_results.json`,
`bench/audio_results2.json`; job lists `bench/jobs_*.txt`; harness `bench/bench.ps1`. The bench folder
also holds about 0.9 GB of generated test media and render outputs that can be deleted.)

### Gotchas found along the way (each is detailed below)

1. Deepgram removes "uh"/"um" from the transcript unless `filler_words=true`; `diarize=true` is the legacy v1 route (use `diarize_model=latest`).
2. ffmpeg 5.1 `deesser` default `i=0` does nothing; `acompressor` `makeup` is a linear factor (1-64);
   `alimiter` defaults to `level=true`, which re-normalises output to 0 dBFS.
3. `afftdn` with defaults (`nf=-50`) barely touched our test noise; set `nf` near the real floor or sample the noise from a word gap.
4. Single-pass `loudnorm` and compressors raise the noise floor in pauses by 4-6 dB; denoise first, loudnorm two-pass `linear=true`.
5. ffmpeg expressions failed beyond about 96 piecewise terms; drive crop paths with `sendcmd` instead.
6. RGB filters (lut3d, colorbalance, zscale/tonemap) leave frames in RGB; add `format=yuv420p` before upscaling.
7. Blurred-fit backgrounds blurred at full 1080x1920 cost 42-92 s/min; blur at 108x192-270x480 and upscale (12-13 s/min).
8. `nlmeans` (0.007x real time) and `grayworld` (246 s/min) are unusable on CPU at 1080x1920.
9. vid.stab: both passes must run on the same frames at the same resolution.
10. libass: no colour emoji, no variable-font instances; ship static TTFs, overlay emoji PNGs.
11. iPhone HLG/PQ footage needs tagged `zscale`+`tonemap` (about 65 s/min extra); cheaper to film SDR.

---

## 1. Smart vertical reframing

### 1.1 Candidates (GitHub data pulled 2026-09-28 with `gh api`)

| Tool | What it is | License | Status | CPU cost | Fit for us |
|---|---|---|---|---|---|
| Google AutoFlip (MediaPipe) | C++ graph: shot detection, face/object detection, saliency, stationary vs tracking camera | Apache-2.0 | Legacy. Support ended 2023-03-01; Bazel build, needs OpenCV 3 | not published | Skip. Good ideas to copy (dead-zone "stationary" camera, snap to center), bad dependency |
| ClipsAI `resize` | pyannote diarization + MTCNN faces (960 px wide, 13 samples per segment) + MediaPipe FaceMesh mouth-aspect-ratio to pick the speaker, one crop per segment | MIT | Last commit 2024-01-17, 543 stars. Uses legacy `mp.solutions`, which newer mediapipe (0.10.3x / 1.0) no longer ships | PyTorch + pyannote (gated HF model) | Skip as a dependency. Its algorithm (diarization + mouth movement) is the right idea and is what we recommend, rebuilt with our Deepgram speakers |
| OpenCV YuNet | tiny 5-landmark face detector (eyes, nose, mouth corners), ONNX | MIT (model dir in opencv_zoo) | opencv_zoo active (2026-05-28); new `face_detection_yunet_2026may.onnx` has dynamic input shape | reported 0.69 ms per 160x120 frame on i7-12700K (opencv_zoo benchmark) | **Adopt.** Runs from Node via `onnxruntime-node` (MIT, v1.30.0) or from Python `cv2.FaceDetectorYN` |
| YOLO face (akanametov/yolo-face, derronqi/yolov8-face) | YOLOv8/11 retrained on WIDER FACE | GPL-3.0 (and Ultralytics AGPL-3.0 underneath) | active / stale | YOLO11n reported 56 ms per 640 px image on CPU ONNX (Ultralytics docs) | Skip. Better on tiny/profile faces, but copyleft and several times slower than YuNet at the same input size (YuNet at 640x360 estimated about 8 ms by scaling the 160x120 figure); our faces are big |
| TalkNet-ASD | Audio-visual active speaker detection (ACM MM 2021) | MIT | Last commit 2023-10-23 | Demo runs S3FD face detection on every frame; README says preprocessing of its demo set takes "approximately 1.5 hour" | Later at most |
| Light-ASD | Lightweight ASD (CVPR 2023): 1.0M params, 0.6 GFLOPs vs 22.5M / 2.6G for the previous SOTA, 94.1 mAP | MIT | Last commit 2025-03-23; no ONNX; LR-ASD (IJCV 2025) is the follow-up | Model is cheap; the S3FD preprocessing is the bottleneck (issue #4: "preprocessing takes too much time"; issue #9: "3s for 2s of video" after downscaling) | **Later**, only if the heuristic below fails on group shots. Swap S3FD for YuNet first |
| LoCoNet | Long-short context ASD | **no license file** | Last commit 2023-05-01 | heavier than Light-ASD | Skip (no license) |
| Diarization + face-position heuristic | Deepgram per-word `speaker` + YuNet face tracks + mouth-motion correlation | ours | n/a | decode + 5 fps detection: see 1.3 | **Adopt now** |

Deepgram note: `diarize=true` is now the legacy flag and always routes to the v1 diarizer. The docs
recommend `diarize_model=latest` (or `v2`, batch only). Pre-recorded responses carry `speaker` and
`speaker_confidence` per word.

### 1.2 Recommended reframing algorithm (all TypeScript except the detector)

1. **Decide per source whether to reframe at all.** Portrait phone video (after rotation metadata) is
   already 9:16: scale/pad only. Landscape sources go through steps 2 to 6.
2. **Face tracks.** Decode once at 5 fps, 640 px wide (`-vf fps=5,scale=640:-2 -pix_fmt bgr24 -f rawvideo pipe:1`),
   run YuNet on each frame, link detections into tracks by IoU/center distance, bridge gaps up to 1 s.
   Also run `scdet` (or reuse the Riverside layout) to reset tracks at hard cuts.
3. **Who is who.** For each track, compute a mouth-motion signal at 10 fps: mean absolute frame
   difference inside a box around YuNet's two mouth-corner landmarks. For each Deepgram speaker, build an
   activity signal from their word spans. Correlate every speaker with every track over the whole
   source and assign with the Hungarian method. This is ClipsAI's idea (diarization + mouth movement)
   without pyannote or MediaPipe. If the best correlation is weak, fall back to the wide/split layout.
   Riverside with separate tracks: skip all this; per-participant audio energy tells you who talks.
4. **Shot list.** Active speaker per word, merged into turns. Minimum shot length about 1.5 s,
   hysteresis so a one-word interjection does not cause a cut. For the deadpan format, allow deliberate
   reaction shots on the listener when Claude marks a beat as a reaction.
5. **Camera path inside a shot** (AutoFlip-style): keep the crop still while the face stays inside a
   dead zone (about 8-10% of crop width), otherwise ease toward it with a critically damped spring
   (max about 0.5 crop-widths per second). Snap to center when the face is near center. Speaker changes
   are hard cuts, never pans. Let audio lead the picture by 2-4 frames at speaker switches (J-cut).
6. **Emit ffmpeg commands** as a `sendcmd` file (next section).

### 1.3 Driving ffmpeg with the crop path (measured, 60 s of 1080p30 -> 1080x1920)

| Job | s/min | Notes |
|---|---|---|
| decode only (1080p30, 16 Mbps H.264) | 6.6 | floor for anything that reads the source |
| static `crop=608:1080:656:0,scale=1080:1920:flags=lanczos` | 8.6 (bicubic 9.5 in run 2) | |
| `sendcmd=f=pan.cmd,crop@c=...` with a new `x` on **every frame** (1800 commands) | 7.8 / 10.5 | no measurable overhead vs static |
| crop `x` as one piecewise `lerp` expression | fails | ffmpeg's expression parser gave up at about 97 nested `if` levels, and a flat sum of 98+ terms failed the same way (tested 8.1). Keep expressions under about 90 terms or use sendcmd |
| punch-in cuts: `sendcmd` changing crop `w,h,x,y` (5 punch-ins of 1.25x, 2 s each) | 7.1 / 9.7 | works: `showinfo` shows crop output switching 608x1080 -> 486x864 at t=5.0 while `scale` keeps emitting 1080x1920 (vf_crop.c has `process_command` for w/h/x/y in 5.1.6 too) |
| smooth 0.3 s zoom ramps: crop `w,h,x,y` changed on every frame during ramps | 10.9 / 12.2 | scale re-inits on size change; still cheap |
| `zoompan` punch-in | 10.1 / 10.8 | fine, but integer rounding jitter on slow zooms is a known zoompan issue; crop+scale is simpler |
| two-person split: two crops, each scaled to 1080x960, `vstack` | 10.8 / 13.9 | same cost as a single crop |
| blurred "fit" background, `gblur=sigma=30` at 1080x1920 | 42 to 92 | the expensive way |
| blurred "fit" background, blur at 270x480 then upscale | 13.3 | 3-7x cheaper, looks the same once blurred |
| blurred "fit" background, 108x192 `boxblur` then bilinear upscale | 11.8 | cheapest |
| plain `pad` (letterbox) | 8.3 | |

sendcmd file format that worked (one line per frame or per change; `crop@c` names the instance):

```
0.0000 crop@c x 656;
0.0333 crop@c x 660;
5.000 crop@c w 486, crop@c h 864, crop@c x 716, crop@c y 38;
7.000 crop@c w 608, crop@c h 1080, crop@c x 656, crop@c y 0;
```

```
-vf "sendcmd=f=clip.cmd,crop@c=608:1080:656:0,scale=1080:1920:flags=lanczos"
```

Gotchas: sendcmd times are the frame timestamps at that point of the graph, so if you trim first,
reset with `setpts=PTS-STARTPTS` and write times relative to the clip. Keep x/y even for yuv420p.

### 1.4 Two people: split screen or switching?

- **Switch (hard cut to the active speaker)** when turns last longer than about 1.5-2 s. This reads as a
  two-camera edit and keeps faces large, which matters on a phone screen.
- **Split screen (top/bottom stack)** when turns alternate faster than that, when people talk over each
  other, or when the joke needs both faces (setup plus deadpan reaction). It costs the same as a single
  crop (measured above). Each half is 1080x960, so faces are smaller.
- **Riverside side-by-side exports**: tile geometry is fixed, so crop tiles directly. If you can
  download separate tracks (Riverside records a separate audio and video track per participant; the Pro
  plan at $29/month includes 15 hours of separate-track downloads per month), use them: better quality
  and trivial speaker mapping.
- Three people: switch on the active speaker; use a 2-up stack for the two most active in rapid
  exchanges. Avoid 3-way stacks at 9:16 (faces get too small).

## 2. Studio-quality audio on CPU

### 2.1 Denoisers and enhancers

| Tool | License | Status | Speed on CPU | Quality notes | Verdict |
|---|---|---|---|---|---|
| **DeepFilterNet3** (`deep-filter` binary) | MIT or Apache-2.0 (dual) | 4.8k stars; last release v0.5.6 (2023-08-31), last commit 2024-10-17. Static `deep-filter-0.5.6-x86_64-unknown-linux-musl` (36 MB) with the DFN3 model embedded; LADSPA plugin `libdeep_filter_ladspa-0.5.6-x86_64-unknown-linux-gnu.so` (53 MB), labels `deep_filter_mono`/`deep_filter_stereo` | reported RTF 0.19 on one notebook CPU thread (DFN3 paper), i.e. about 11 s per minute of audio per core; DFN2 reported RTF 0.04 | Full-band 48 kHz. Needs 48 kHz WAV input. `-D` compensates STFT/lookahead delay; `-a/--atten-lim` (dB) mixes back some noisy signal, which keeps room feel and laughter; `--pf` post-filter for very noisy parts | **Adopt now** |
| RNNoise via ffmpeg `arnndn` | BSD-3 (xiph); GregorR models declared "not subject to copyright" | xiph/rnnoise v0.2 (2024); ffmpeg's arnndn loads the old `.rnnn` models (GregorR/rnnoise-models 2018, richardpl/arnndn-models archived 2024) | reported about 60x faster than real time on x86 (RNNoise demo page) | Older, more artefacts than DFN3. Model choice matters for comedy: in GregorR's table **"voice" = speech plus non-speech human sounds such as laughter**. Use `lq.rnnn` (general noise, keeps voice incl. laughter) or `bd.rnnn` (recording noise, keeps voice); `sh.rnnn` and the original `std.rnnn` target plain speech and can eat laughs. Use `arnndn=m=lq.rnnn:mix=0.8` | Fallback only |
| ffmpeg `afftdn` | LGPL (ffmpeg) | in 5.1 with the rewritten options (`tn`, `ad`, `nl`, `bm`, `sn`, `gs`) | measured, see 2.2 | Stationary noise only (hiss, HVAC). Best when you feed it a noise sample: `asendcmd=c='T0 afftdn sn start',asendcmd=c='T1 afftdn sn stop',afftdn=nr=..:nf=..` with T0..T1 = a word gap from Deepgram | Fallback / light touch |
| ffmpeg `anlmdn` | LGPL | in 5.1 | measured, see 2.2 | non-local means, can smear speech | Skip |
| **DPDFNet** (Ceva) | Apache-2.0 code and weights | New: repo created 2025-12, v0.6.0 on 2026-07-05, pip `dpdfnet` (Python >= 3.11, onnxruntime, librosa). 48 kHz model `dpdfnet2_48khz_hr`: 2.58M params, 2.42 GMACs, 10 MB ONNX | not published for x86; paper shows real time on an edge NPU | DeepFilterNet2 plus dual-path RNN blocks; paper reports consistent gains over DFN2 | **Later**: A/B against DFN3 on real episodes |
| ClearerVoice-Studio (`clearvoice`) | Apache-2.0 | 4.5k stars, last commit 2025-08-14 | not published; MossFormer2_SE_48K checkpoint is 221 MB (PyTorch) | Their Interspeech 2025 paper, VoiceBank+DEMAND 48 kHz: MossFormer2_SE_48K PESQ 3.15 / SI-SDR 19.36 vs DeepFilterNet 3.03 / 15.71 | Later, offline only; heavy for a 3 GB box |
| Resemble Enhance | MIT | last commit 2024-12-03 | no CPU numbers; enhancer checkpoint 713 MB (DeepSpeed states) | Denoiser + CFM enhancer (bandwidth extension, restoration) at 44.1 kHz; can change voice character | Skip on this box (maybe a GPU rescue job for a ruined recording) |
| VoiceFixer | MIT | last release 2021 (v0.0.12), commits to 2025-02 | not published | Resynthesises speech through a 44.1 kHz neural vocoder: great on badly degraded audio, but alters timbre | Skip |
| Demucs (htdemucs) | MIT | facebookresearch repo archived; adefossez fork maintained but "not actively working on Demucs anymore" | README: on CPU "roughly equal to 1.5 times the duration of the track" | Music/voice separation, not denoising | Skip, except to strip a music bed (`--two-stems=vocals`) |

### 2.2 Measured ffmpeg audio filters

Test signal: 75 s of clean speech from the Windows SAPI voice (48 kHz mono) plus pink noise and a
120/240 Hz hum, mixed at 15 dB and 5 dB SNR (`bench/audio_exp.py`, `bench/audio_exp2.py`). Metrics:
SI-SDR against the clean voice (only meaningful for the denoisers: EQ and dynamics change phase and
envelope, which SI-SDR punishes), and the residual level inside word gaps. DeepFilterNet/RNNoise could
not be run here (no downloads allowed), so this only calibrates the ffmpeg-native options.

| Chain (SNR 15 dB input) | x real time | SI-SDR dB | gap level dBFS | speech dBFS | speech-gap contrast |
|---|---|---|---|---|---|
| none | | 13.1 | -33.7 | -18.5 | 15.2 |
| `afftdn` (defaults nr=12, nf=-50) | 150-180 | 13.4 | -34.0 | -18.5 | 15.5 |
| `afftdn=nr=20:nf=-30:tn=1` | about 100 | 14.5 | -36.6 | -18.6 | 18.0 |
| `afftdn` with noise sampled from a word gap (`asendcmd ... sn start/stop`), nr=20, nf=-30 | 60-240 | 14.6 | -36.8 | -18.6 | 18.2 |
| same with nf=-40 | | 14.1 | -35.0 | -18.6 | 16.4 |
| `anlmdn=s=7` | 5.4 | 14.0 | -35.7 | -18.5 | 17.2 |
| `highpass=f=80` | about 950 | (phase) | -35.7 | -18.9 | 16.8 |
| `speechnorm=e=6.25:r=0.00001:l=1` | about 740 | | -32.2 | -17.9 | 14.3 |
| `dynaudnorm=f=250:g=15:p=0.9` | about 800 | | -34.2 | -19.1 | 15.1 |
| `loudnorm=I=-14:TP=-1.5:LRA=11` single pass (dynamic mode) | about 40 | | -27.7 | -16.4 | **11.3** |
| highpass + afftdn + deesser + acompressor + alimiter | about 90 | | -33.5 | -21.8 | **11.7** |
| same + single-pass loudnorm | about 23 | | -24.2 | -15.1 | **9.1** |

At 5 dB SNR the same afftdn settings moved SI-SDR from 3.1 to 4.2 dB and the gap level by about 1.3 dB.
On pink noise alone (no speech), a sampled afftdn profile with nr=30 took the level from -40.3 to about
-59 dBFS, but with speech present the filter's gain tracking only gives about 3 dB in the short pauses.

What this says:
- ffmpeg-native denoising is a light touch (about +1.5 dB SI-SDR, about 3 dB quieter pauses on this
  noise). It will not make a phone-in-a-room recording sound like a studio. That is DeepFilterNet's job.
- afftdn only works if `nf` is near the real noise level; the default `nf=-50` did almost nothing
  here. Sampling the profile from a Deepgram word gap is the robust way to set it.
- **Dynamics raise the noise floor in pauses**: single-pass loudnorm cut the speech-to-pause contrast
  from 15.2 to 11.3 dB, the compressor chain to 11.7 dB, both together to 9.1 dB. So denoise before
  any compression, and use two-pass linear loudnorm. `dynaudnorm` with a long frame and
  `speechnorm` kept the contrast.
- All of these run at 20x to 900x real time on one core: audio cost is irrelevant next to video.

### 2.3 The chain to run on every clip

Run the denoiser once per **source** (or per Riverside participant track), not per clip, then cut, then
master per clip.

```bash
# 1) denoise the whole source once (48 kHz mono WAV in, same out)
ffmpeg -i src.mp4 -vn -ac 1 -ar 48000 -c:a pcm_s16le src48.wav
deep-filter -D -a 24 -o dfn/ src48.wav          # attenuation limit 18-30 dB; 100 = full suppression

# 2) master inside the render graph (all filters exist in ffmpeg 5.1)
highpass=f=80:poles=2,
equalizer=f=250:t=q:w=1:g=-2,                    # optional mud cut for boxy rooms/phone mics
deesser=i=0.4:m=0.5:f=0.5,                       # default i=0 does nothing; must set i
acompressor=threshold=-21dB:ratio=3:attack=10:release=150:knee=4:makeup=1.5,   # makeup is linear in 5.1
alimiter=limit=-2dB:level=false:latency=true,    # 5.1 default level=true re-normalises to 0 dBFS
loudnorm=I=-14:TP=-1.5:LRA=11:measured_I=..:measured_TP=..:measured_LRA=..:measured_thresh=..:offset=..:linear=true
```

- Two-pass loudnorm: pass 1 `loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json -f null -` on the mastered
  clip audio, pass 2 with the measured values and `linear=true` (single-pass loudnorm runs in dynamic
  mode and can pump). -14 LUFS integrated, -1.5 dBTP suits Shorts and YouTube long-form alike; YouTube
  is widely observed to turn loud masters down but not quiet ones up (not officially documented).
- Multi-speaker leveling: compute each Deepgram speaker's loudness from their word spans and apply a
  per-speaker gain (volume via sendcmd or per-segment `volume=`) before the compressor, or level each
  Riverside track before mixing. This fixes the "one person is much quieter" problem better than a
  harder compressor.
- `speechnorm` (5.1: options p, e, c, t, r, f, h, i, l; the `rms` option is newer than 5.1) is a
  reasonable alternative to the compressor for very uneven phone audio.
- `dialoguenhance` in 5.1 expects stereo in and produces 3.0 surround out; not useful for mono speech.
- Room tone: after DFN3 with an attenuation limit the gaps still carry a little natural ambience, so
  cuts inside pauses stay seamless; crossfade 10-30 ms at every cut (section 5).

## 3. Video polish with ffmpeg

### 3.1 Which filters exist in ffmpeg 5.1 (checked against `libavfilter/allfilters.c` and the Changelog at tag n5.1.6)

Present in 5.1: `eq`, `curves`, `colorbalance`, `colorlevels`, `colorcontrast`, `colorcorrect` (with
`analyze=average|minmax|median`), `colortemperature` (4.4), `exposure` (4.4), `grayworld` (5.0),
`greyedge`, `normalize`, `huesaturation` (5.0), `lut3d`, `haldclut`, `hqdn3d`, `nlmeans`, `atadenoise`,
`bm3d`, `fftdnoiz`, `vaguedenoiser`, `cas`, `unsharp`, `smartblur`, `vidstabdetect`/`vidstabtransform`,
`deshake`, `zoompan`, `xfade`, `blurdetect` (new in 5.1), `siti` (5.1), `scdet`, `thumbnail`, `feedback`
(5.1), `libplacebo` (5.0, but needs Vulkan, so useless on a CPU box), `zscale`/`tonemap`, `ass`,
`subtitles`, `overlay`, `sendcmd`. Not in 5.1: `backgroundkey` (6.1), `arls` (6.1), speechnorm's `rms` option.
Debian's bookworm build enables libvidstab, librubberband, libass, libzimg, frei0r, ladspa, lv2,
libx264, libsvtav1, libdav1d (checked in debian/rules); libplacebo is built but needs Vulkan.

### 3.2 Measured cost on 1080x1920 (60 s, per minute of output; decode alone = 7.3 s)

Input `vert60.mp4` (1080x1920) unless noted; "s/min" includes the 7.3 s of decoding.

| Filter (exact args) | s/min | CPU s | Verdict |
|---|---|---|---|
| `eq=contrast=1.05:saturation=1.1:gamma=1.02` | 6.3 | 29 | free |
| `colorcorrect=analyze=average` (YUV, per-frame auto WB) | 7.1 | 31 | cheap, but per-frame analysis can drift; prefer fixed `rl/bl/rh/bh` from a per-clip analysis |
| `curves=preset=medium_contrast` | 10.5 | 44 | cheap |
| `lut3d=file=clip.cube` (33-point, per-clip correction + look), tetrahedral | 37.8 | 151 | RGB-only filter: yuv->rgb->yuv conversions dominate |
| same, `interp=trilinear` | 32.2 | | |
| landscape: `crop,lut3d,scale=1080:1920` | 36.0 total | 153 | no saving: after lut3d the frames stay RGB, so the upscale and the final RGB->YUV run at 1080x1920 |
| landscape: `crop,lut3d,format=yuv420p,scale=1080:1920` | 70.9 wall** | 86 | CPU drops from 153 to 86 s. (** wall time is meaningless for this row: heavy contention from other sessions at the time) |
| `lutyuv=u='val-3':v='val+2'` (white-balance nudge in YUV) | 6.2 | | free |
| `eq=...,lutyuv=...` | 8.3 | | free: the cheap way to apply per-clip exposure/WB numbers |
| `colortemperature=temperature=5800` (RGB) | 20.8* | 89 | pricey for what it does |
| `normalize=smoothing=60:independence=0.3:strength=0.6` | 26.8 | 53 | pricey, single-threaded |
| `colorbalance=...` (RGB float) | 56.7 | 225 | avoid per frame; bake into the LUT instead |
| `grayworld` (float RGB + LAB) | 246 | 1130 | unusable per frame |
| `hqdn3d` default | 16.5-18.5 | 41 | ok |
| `hqdn3d=2:1.5:3:2.25` at 1080x1920 | 17.1-19.1 | 41 | |
| same, at the 608x1080 crop before upscale (landscape source) | 9.2 total | 43 | **nearly free** (static reframe alone is 8.6-9.5) |
| `atadenoise` | 26.9* | 59 | |
| `nlmeans` default (s=1,p=7,r=15) | about 8,700 (0.0069x) | | unusable |
| `nlmeans=s=2:p=3:r=7` | about 1,860 (0.032x)* | | unusable |
| `unsharp=5:5:0.6:5:5:0` at 1080x1920 | 18.8 | 62 | |
| same at the crop, before upscale | 17.8 total | 48 | adds about 9 s |
| `cas=0.5` at 1080x1920 | 34.6 | 130 | expensive |
| same at the crop, before upscale | 25.3 total | 65 | adds about 16 s |
| `vidstabdetect=shakiness=5:accuracy=15` at 1080x1920 | 39.1 | 87 | |
| `vidstabdetect` at 540x960 | 10.9 | 39 | (only valid if pass 2 also runs at that size) |
| `vidstabtransform=smoothing=15:optzoom=1` at 1080x1920 | 49.3 | 67 | mostly single-threaded |
| `deshake` | about 114 | | slower than two-pass vid.stab here |
| HLG -> SDR: `zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p` at 1080x1920 | 74.9* | 228 | expensive; needs correctly tagged input (untagged input fails with "no path between colorspaces"; `setparams=color_primaries=bt2020:color_trc=arib-std-b67:colorspace=bt2020nc` fixes a mis-tagged file). maxrss 207 MB |
| same on the 608x1080 crop, then upscale | 72.4* | 108 | CPU halves but wall time does not: zscale's float stages look single-threaded here |
| chain at 1080x1920: `hqdn3d=2:1.5:3:2.25,eq,cas=0.4,ass` | 35.4 | 136 | |
| same chain without hqdn3d | 25.4 | 126 | cas dominates |

(* = run while another agent's ffmpeg was active; true figure likely lower.)

Encoding and full renders (60 s, 1080x1920 output):

| Job | s per 60 s | CPU s |
|---|---|---|
| x264 `-preset veryfast -crf 20` (grainy synthetic source, 6.0 Mbps out) | 48.2 | 143 |
| x264 `-preset medium -crf 20` (7.0 Mbps out on the same source) | 63.6 | 333 |
| **end to end, today's style**: sendcmd pan crop + lanczos upscale, then hqdn3d + eq + cas + ASS at 1080x1920, audio chain, x264 medium | 101.7 | 485 |
| same with x264 veryfast | 79.4 | 286 |
| end to end, pixel work at crop res (hqdn3d + lut3d + cas, lut3d left in RGB), one lanczos upscale, animated ASS, x264 medium | 88.4* | 391 |
| same without hqdn3d | 74.5* | |
| **end to end, optimised**: crop res hqdn3d + `lut3d,format=yuv420p` + unsharp, one lanczos upscale, animated ASS, x264 medium | 89.9* | **346** (-29% CPU vs today's style); maxrss 995 MB |
| same with `eq+lutyuv` instead of lut3d | 166** | 443** | (** ran with the whole laptop at 99% CPU from other sessions; discard. Component rows above show eq+lutyuv costs about the same as decoding) |

The optimised rows ran while other sessions loaded the laptop, so compare CPU seconds, not wall time,
and treat even those as upper bounds (hyperthread sharing inflates CPU time too). A clean rerun was
not possible before the deadline: the laptop sat at 99% CPU from other sessions.
Memory: the optimised x264-medium render peaked at about 1 GB RSS, so on a 3 GB box run at most two
renders at once (or use `-threads`/`-filter_complex_threads` to size them).

### 3.3 What to do with those numbers

- **Work at the crop resolution, then upscale once.** A 608x1080 crop from 1080p has 3.2x fewer pixels
  than 1080x1920. Measured: hqdn3d before the upscale is nearly free in wall time (it runs alongside
  decoding); unsharp and cas get cheaper but not 3x. **RGB filters (lut3d, colorbalance, tonemap) leave
  the frames in RGB**, so the lanczos upscale and the final RGB->YUV conversion then run at 1080x1920:
  add `format=yuv420p` right after them (lut3d at the crop: 153 -> 86 CPU-seconds per minute).
- **Colour: analyse per clip, apply fixed values.** The auto filters that analyse every frame either
  flicker or cost a lot (`grayworld` 246 s/min; `normalize` 27 s/min; `colorcorrect` with `analyze` is
  cheap but per-frame). Better: sample 1 frame/s (sharp or `-vf fps=1`), compute exposure (luma
  percentiles, face-box luma from YuNet) and a white-balance cast from near-neutral pixels, then apply
  fixed values with the YUV-domain filters, which are free: `eq=brightness=..:contrast=..:gamma=..:saturation=..`
  plus `lutyuv=u='val+du':v='val+dv'` (or `colorcorrect` with manual `rl/bl/rh/bh`): 8.3 s/min measured,
  i.e. about decode cost. If the show wants a signature look, bake correction + look into one 33-point
  `.cube` (`bench/gen_cube.py` shows the maths) and apply `lut3d=file=clip.cube,format=yuv420p` at the
  crop: it costs 30+ s/min at 1080x1920, so only where the look matters.
- **Open-source "AI auto grading" is not worth it here**: Image-Adaptive-3DLUT (Apache-2.0) was last
  touched in 2022, Deep White Balance has an unclear licence, both are trained on photo-retouch data
  and need PyTorch. The per-clip LUT above gets most of the benefit with no model.
- **Denoise only low-light clips.** `hqdn3d=2:1.5:3:2.25` is the only affordable temporal denoiser
  (hqdn3d in 5.1 slice-threads only 3 jobs, one per plane, so it barely scales with cores). `nlmeans`
  is out: 0.007x real time at defaults (about 2.4 hours per minute of 1080x1920) and 0.03x with
  `s=2:p=3:r=7`. Decide per clip from a noise estimate (e.g. luma variance in flat blocks, or simply
  "average luma < 0.3 and phone source").
- **Sharpen lightly, before the upscale**: `cas=0.4` or `unsharp=5:5:0.5:5:5:0`. At 1080x1920, `cas` is
  surprisingly expensive (35 s/min), `unsharp` 19 s/min.
- **Stabilise only shaky handheld sources.** vid.stab (LGPL-2.1+) is two-pass: `vidstabdetect` then
  `vidstabtransform` (+ `unsharp=5:5:0.8:3:3:0.4` per the vid.stab README). Both passes must see the same
  frames at the same resolution, because the transforms are stored in pixels of what pass 1 saw (README).
  So run it on the crop-resolution stream, not on a downscale. Use `vidstabdetect`'s motion log to decide
  whether a clip needs it at all. `deshake` is single-pass and slower here (about 114 s/min).
- **Phone HDR**: iPhones record HLG/Dolby Vision 10-bit by default. If `color_transfer` is
  `arib-std-b67` (HLG) or `smpte2084` (PQ), tone-map to bt709 before anything else:
  `zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p`
  (needs libzimg, which Debian enables). Without this the output looks washed out. It costs about
  65 s/min on top (table), so the cheaper fix is upstream: ask whoever films to turn off
  Settings > Camera > Record Video > HDR Video on iPhones, and keep the tone-map path as a fallback.
- **Punch-in zooms on emphasis words**: crop `w/h/x/y` via sendcmd (section 1.3). Hard 1.15-1.25x
  punch-ins at the start of the emphasised word are free; 0.2-0.3 s eased zooms cost about 15% more.
  Keep zoom from a 1080-high source crop moderate (1.25x means upscaling 864 px to 1920) and sharpen
  a little when zoomed.

## 4. Captions and motion graphics

### 4.1 Tool comparison

| Tool | License / cost | Status (2026-09-28) | How it renders | Verdict |
|---|---|---|---|---|
| libass via ffmpeg `ass`/`subtitles` (ours) | ISC | libass 0.17.5 (2026-06-24); bookworm ships 0.17.1 | CPU rasteriser inside the ffmpeg graph | **Keep.** Measured cost is close to zero (see 4.3) |
| Remotion | Free for individuals, for-profit orgs with up to 3 employees, non-profits. Otherwise Company License: Creators $25/seat/month, Automators $0.01/render with $100/month minimum, Enterprise from $500/month. Headcount of contractors helping on the project counts toward the 4-person threshold. From terms v5.0, telemetry via `licenseKey` is mandatory for Automators; voluntary for Free License users | v4.0.529 (2026-09-25), very active | headless Chromium screenshots every frame, then ffmpeg | Free for us if the company stays at 3 people or fewer. Too heavy for every clip: a user reported 1080x1920 30 fps with `<OffthreadVideo>` at 11.3 fps on 16 vCPU, 14.2 fps on 32 vCPU (issue #4949), i.e. roughly 2.5-3x slower than real time on a box twice ours, plus Chrome memory against a 3 GB cap. Use later for special graphics only |
| Revideo (now `midrender/revideo`) | MIT | 0.11.0 released 2026-07-10 after a quiet period; last commit 2026-07-15 | Motion Canvas fork, puppeteer + ffmpeg | Same Chromium cost profile as Remotion; skip for captions |
| Motion Canvas | MIT | last release v3.18.0-alpha.0 (2025-02-16) | editor-driven, no first-class headless renderer | Skip |
| Editly | MIT | v0.15.0-rc.1 (2025-01-19), new maintainer after years idle | node-canvas + fabric + headless-gl (`gl` native module) + ffmpeg | Skip: native GL deps on a CPU server, low activity |
| MoviePy 2.x | MIT | v2.2.1 (2025-05-21), commits to 2026-08 | Python, per-frame numpy compositing | Skip: slow for 1080x1920 and adds Python for no gain |

### 4.2 What "Hormozi/TikTok style" captions need, and how to do it in ASS

Common spec (Ascynd write-up, matches Submagic/Flixier guides): heavy geometric sans in ALL CAPS
(Montserrat Black 900, Anton or Bebas Neue), 80-120 px on a 1080x1920 canvas, white fill with an
8-12 px black stroke, 1-3 words on screen, exactly one emphasis word per phrase in yellow (#FFD93D) or
green (#39FF14), placed at about 60-70% of frame height (y about 1150-1350), words timed 200-500 ms,
animation limited to an instant snap plus a small scale-up.

Requirements and the cheapest robust way to meet each on a CPU server:

1. Word timestamps: already have (Deepgram).
2. Paging: group 1-3 words, break on punctuation, on gaps over about 300 ms and on speaker change.
3. Layout that does not reflow: make **each word its own ASS event** with `\pos(x,y)`, x computed from
   real glyph advances (read the TTF with `fontkit` or `opentype.js` in Node). Then the active word can
   change colour and scale without moving its neighbours. Measured prototype: `bench/gen_pop_ass.py`
   (336 events/min) renders correctly (frame check `bench/pop_check.png`).
4. Active-word highlight + pop: a second event on layer 1 over the active word:
   `{\pos(540,1180)\1c&H3DD9FF&\fscx115\fscy115\t(0,90,\fscx100\fscy100)}WORD`
   (ASS colours are &HBBGGRR&, so #FFD93D is `&H3DD9FF&`).
5. Page entrance: `{\fscx80\fscy80\t(0,90,\fscx106\fscy106)\t(90,150,\fscx100\fscy100)}`.
6. Style line: `Style: W,Montserrat Black,104,&H00FFFFFF,&H00FFFFFF,&H00000000,&H96000000,-1,0,0,0,100,100,0,0,1,9,4,5,0,0,0,1`
   with `ScaledBorderAndShadow: yes`, PlayRes 1080x1920, `YCbCr Matrix: TV.709`.
7. Emphasis choice: let Claude tag one emphasis word per phrase and the punchline words (it already
   reads the transcript). For a deadpan show, consider the restrained version: no bounce, colour only,
   and keep the pop for punchline words so the animation lands with the joke instead of on every word.
8. Emoji: see 4.4.

### 4.3 Caption rendering cost (measured, 1080x1920, 60 s)

| Job (decode 1080x1920 H.264 alone = 7.3 s/min) | s/min | CPU s |
|---|---|---|
| current prototype ASS (`render-proto/out/dry.ass`: one event per word, colour override) | 5.6-6.1 | 27 |
| animated per-word ASS (`bench/pop.ass`: 336 events/min, `\pos`, `\t` pops, 9 px outline, shadow) | 8.9 | 31 |

So heavy caption animation costs about 2-3 s per minute over plain decoding. There is no CPU
reason to move captions out of libass. Remotion-class renderers would add minutes per clip.

### 4.4 Fonts and emoji

- **libass does not use variable fonts properly** (libass issue #386, open since 2020; #792 open).
  Google Fonts now ships Montserrat, Inter, League Spartan and Oswald as variable `[wght].ttf` files.
  Ship **static** TTFs in the image and point `fontsdir=` at them:
  Montserrat static files are in the upstream repo `JulietaUla/Montserrat/fonts/ttf/`
  (Montserrat-Black.ttf, Montserrat-ExtraBold.ttf). The prototype already uses a static Inter-Bold.ttf.
- OFL (free for commercial use, embedding/burning fine): Montserrat, Anton, Bebas Neue, Archivo Black,
  Poppins (Black/ExtraBold static files in google/fonts), Barlow Condensed (static), League Spartan,
  Bangers, Lilita One, Titan One, Inter. Apache-2.0: Luckiest Guy.
- "The Bold Font" (Sven Pels) is listed as "100% Free" on dafont, but the free version has no
  lowercase and the licence terms are not an OFL; not needed since captions are uppercase Montserrat/Anton.
  Komika Axis is not in Google Fonts; avoid unless its licence is checked.
- **Emoji: libass cannot render colour emoji** (libass issue #381, open since 2020: it only supports
  vector/greyscale glyphs; Noto Color Emoji does not work). Options:
  1. Overlay PNGs with ffmpeg: `[v][e1]overlay=x=..:y=..:enable='between(t,3.2,4.1)'` using
     **Noto Emoji images (Apache-2.0)** from googlefonts/noto-emoji `png/512/emoji_uXXXX.png`.
     Twemoji graphics are CC-BY 4.0 (needs attribution, e.g. in the description); OpenMoji is CC BY-SA 4.0.
  2. Monochrome `Noto Emoji` (OFL, variable) renders in libass as outlines only; looks cheap. Skip.
  3. Pre-render emoji with `sharp` text input in `rgba` mode (Pango can draw colour emoji) and overlay.
  Keep it to one emoji per phrase at most; pop it in with a 2-frame scale using `overlay` + `scale`
  expressions or a pre-rendered 6-frame PNG sequence.

## 5. Filler words, false starts, jump-cut smoothing

### 5.1 Getting the fillers in the first place

**Deepgram strips "uh" and "um" from the transcript unless `filler_words=true`.** The audio still has
them; you just lose their timestamps. With `filler_words=true` (Nova, Nova-2, Nova-3 English) you get
`uh, um, mhmm, mm-mm, uh-uh, uh-huh, nuh-uh` as words with start/end times. Turn it on.

### 5.2 Rules that work with word timestamps

- Fillers: drop `uh`/`um` tokens (keep `uh-huh`/`mhmm` when it is a reply; for a deadpan show a
  well-timed "um" can be the joke, so let Claude veto per clip).
- False starts and repeats: detect a repeated n-gram (n = 1..4, case/punctuation-normalised) where the
  second copy starts within about 1.5 s of the first copy's end, e.g. "I went, I went to the store",
  "the the". Cut from the first copy's start to the second copy's start. Also catch cut-off words
  (very short duration plus low confidence right before a restart).
- Let Claude confirm: send the candidate spans with word indices; it already decides the clips and can
  say "keep, the repetition is the bit".
- Pauses: shorten ordinary pauses over about 0.45 s to about 0.25-0.35 s, but keep the pause before a
  punchline (Claude marks punchlines) at up to about 0.8-1.2 s. That is the "keeps comedic pauses" rule
  made explicit.

### 5.3 Where to cut and how to hide the cut

- Cut **inside the gap**, at the lowest-energy 10 ms frame between word end and next word start, not
  at the ASR boundaries. Pad speech: start about 60 ms before `word.start`, end about 100 ms after
  `word.end` (ASR boundaries clip soft onsets and breath tails).
- When you remove a filler that sits between two gaps, take the new gap's audio from the two gap
  halves (end of the first gap + start of the second), so room tone continues and the rhythm keeps a
  natural 100-150 ms breath instead of butting words together.
- Audio at every cut: a short equal-power crossfade, 10-30 ms. In ffmpeg 5.1: `acrossfade=d=0.02:c1=qsin:c2=qsin`
  between consecutive segments (it overlaps by default; `o=0` disables overlap), or per-segment
  `afade=t=in:d=0.01` / `afade=t=out:d=0.01` if you want exact durations. Either removes clicks.
- Video at a jump cut: hard cut, alternated with a punch-in (1.0x <-> 1.12-1.2x) on every other cut,
  which is the standard talking-head trick and costs nothing with sendcmd (section 1.3).
- J/L cuts: at speaker switches let the next speaker's audio start 2-4 frames before the picture
  switches (J) or let the previous speaker's audio tail over the new shot (L).
- auto-editor treats this the same way: its `--transition dissolve:DURATION[:MIN-CUT]` skips cuts whose
  removed interval is shorter than 1 s by default because "dissolving across a tiny silence trim reads
  as a stutter", and it links video dissolves with audio crossfades.

### 5.4 Open-source tools

- **auto-editor** (Unlicense, 5.4k stars, v31.6.0 on 2026-09-06, now written in Nim, static binaries
  for linux x86_64/aarch64): loudness/motion cutting with `--margin` (default 0.2 s), exports to
  Premiere/Resolve/FCP/Shotcut/Kdenlive, `whisper` subcommand with whisper.cpp or Parakeet models,
  per-word subtitles (`--split-words`), and content editing such as `--edit "(not word:um)"`.
  Useful as a reference implementation and for exporting a timeline a human can fix in Resolve.
  We do not need it in the render path because we already have better word timestamps.
- Paid tools that do the same (Descript, Recut, TimeBolt, Gling) are outside the budget/automation goal.

## 6. Thumbnails and YouTube packaging

### 6.1 Specs that matter (checked 2026-09-28)

- Custom thumbnails: JPG/PNG, 16:9 for videos (up to 3840x2160, minimum 640 px wide), 9:16 for Shorts
  (up to 2160x3840; Shorts thumbnails can currently only be added in YouTube Studio on desktop). Size
  limit: 2 MB from mobile, 50 MB from desktop; the Data API `thumbnails.set` accepts up to 50 MB
  (`image/jpeg`, `image/png`), about 50 quota units per call. Account must be verified.
- YouTube "Test & compare": up to 3 title/thumbnail variants, desktop Studio only, not for Shorts,
  winner by watch-time share. No API. So: generate 3 variants automatically, a human drops them into
  Test & compare for the long-form cut.

### 6.2 Best-frame selection without paid tools

Candidate pass (cheap, ffmpeg only): sample the clip at 2 fps at 540 px wide and score each frame.

- Sharpness: `blurdetect=block_width=32:block_height=32:block_pct=80,metadata=print:file=blur.txt`
  (filter exists in 5.1). Drop the blurriest half.
- `thumbnail=N` picks the most representative frame per batch of N by histogram; handy as a diverse
  shortlist but it knows nothing about faces.
- Faces: YuNet (same model as reframing): prefer one large, frontal face (eye-nose-mouth landmark
  symmetry) roughly on a third.
- Eyes open and expression: MediaPipe Face Landmarker (Apache-2.0) returns 478 landmarks plus 52
  blendshape scores (`eyeBlinkLeft/Right`, `jawOpen`, `mouthSmileLeft/Right`, `browInnerUp`, ...), in
  Python (mediapipe 1.0.x) or the web package. Reject blinks (eyeBlink > 0.5); for a deadpan show the
  best thumbnail is often a flat stare, so score "eyes open + mouth closed + frontal" rather than smile.
  ONNX alternative for Node: FER+ emotion model (MIT, 64x64 grey input, 8 classes, 34 MB / 19 MB int8)
  via onnxruntime-node.

Measured cost of the candidate pass: see table in 6.5.

### 6.3 Composition

- `@napi-rs/canvas` (MIT, v1.0.9, Skia, prebuilt linux-x64): custom fonts via `GlobalFonts.registerFromPath`,
  thick strokes (`strokeText` with `lineJoin='round'`), shadows, gradients. Best for the big
  outlined-text look.
- `sharp` (Apache-2.0, v0.35.5 on 2026-09-27): resize/crop/composite/encode; its text input takes
  `fontfile` and Pango markup (colours, and colour emoji in `rgba` mode) but has no stroke, so use it for
  layout and encoding, not for outlined text. ImageMagick works too but is a heavier dependency.
- Optional subject cut-out ("sticker" look): `rembg` (MIT, v2.0.85, 2026-09-20) on CPU with
  `birefnet-portrait` (BiRefNet, MIT) or `u2net` (Apache-2.0). Avoid `bria-rmbg` (BRIA's RMBG weights are
  licensed for non-commercial use unless you buy a licence; not re-verified today). imgly
  background-removal-js is AGPL-3.0.
- Template: 1280x720 (or 1920x1080) JPG, 2-4 words max, the show's two brand colours, face on one third,
  text on the other. Render 3 variants (different frame and different text) for Test & compare.

### 6.4 Generated images: CPU vs API

- Local diffusion on the Railway box: not practical. FLUX.1 schnell is a 12B model; SDXL-Turbo needs
  several GB of RAM; the 3 GB cap and no GPU rule both out.
- Cheap APIs if we want a generated background plate or a stylised variant:
  - Cloudflare Workers AI `@cf/black-forest-labs/flux-1-schnell`: $0.0000528 per 512x512 tile plus
    $0.0001056 per step (default 4 steps). A 1024x1024 image is about $0.0006. Free allocation is
    10,000 neurons/day (paid rate $0.011 per 1,000 neurons), so a few thousand thumbnails a month cost
    nothing to about $1. We already use Cloudflare (R2).
  - Gemini API: Gemini 3.1 Flash Image ("Nano Banana 2") $0.067 per 1K image ($0.034 batch); Flash
    Lite Image $0.0336; Gemini 3 Pro Image $0.134. Note Gemini 2.5 Flash Image is deprecated and shuts
    down on 2026-10-02, so do not build on it. No free tier for image models.
  - Be careful editing real people's faces with generative models; keep the real frame for the face and
    generate only backgrounds/props.

### 6.5 Measured analysis passes (60 s source, 8 threads; all are decode-bound)

| Pass | s/min | Output |
|---|---|---|
| `fps=5,scale=640:-2 -pix_fmt bgr24 -f rawvideo` (feed for YuNet, 1080p source) | 5.9 | 300 frames/min; YuNet itself adds an estimated 2-4 s/min (0.69 ms per 160x120 frame reported on an i7-12700K; 640x360 is 12x the pixels, so about 8 ms/frame; run at 320 px wide for big faces to cut that 4x). Not measured here: the model download was out of scope |
| `fps=2,scale=540:-2,blurdetect=block_width=32:block_height=32:block_pct=80,metadata=print` | 5.1 | one `lavfi.blur` value per sampled frame (checked: 120 values) |
| `scale=640:-2,thumbnail=150` | 6.9 | 12 representative frames/min |
| `scale=480:-2,scdet=threshold=10` (landscape source) | 6.6 | shot-change timestamps for track resets |

## 7. Recommended chain, in order

**Once per source file**

1. `ffprobe`: rotation (display matrix), frame-rate mode (phones are often VFR: normalise with
   `fps=30` early), `color_transfer` (HLG `arib-std-b67` / PQ `smpte2084` means tone-map), layout
   (portrait / landscape / Riverside tiles), separate Riverside tracks present or not.
2. Deepgram: `filler_words=true`, `diarize_model=latest`, word timestamps.
3. Audio: `ffmpeg -vn -ac 1 -ar 48000` then `deep-filter -D -a 24` (DFN3). Per Riverside participant
   track if available.
4. Landscape only: `fps=5,scale=640:-2` raw frames into YuNet (about 6 s/min decode + 2-4 s/min
   detection) then tracks, mouth-motion signals, speaker-to-face assignment.
5. Colour analysis: 1 frame/s, exposure and white-balance numbers per clip (optionally a baked .cube).

**Once per clip**

6. Claude picks the clip and returns: punchline word indices, one emphasis word per phrase,
   filler/false-start spans to keep or cut, reaction beats.
7. Edit list (TypeScript): cut fillers and restarts, shorten non-punchline pauses to 0.25-0.35 s,
   cut points at the quietest 10 ms inside gaps, 60 ms / 100 ms speech padding.
8. Shot plan: speaker shots with 1.5 s minimum and hysteresis, split-screen for rapid exchanges,
   punch-in on alternate jump cuts and on emphasis words, 2-4 frame J-cuts on speaker switches.
   Write one `sendcmd` file for crop `x/y/w/h`.
9. One ffmpeg graph per clip:
   - video: `[trim/concat segments] -> (HLG/PQ only: zscale ... tonemap, format=yuv420p) -> sendcmd,crop@c -> hqdn3d=2:1.5:3:2.25 (dark clips only) -> eq=...,lutyuv=... (or lut3d=clip.cube,format=yuv420p for a signature look) -> unsharp=5:5:0.5:5:5:0 (optional) -> scale=1080:1920:flags=lanczos -> ass=clip.ass:fontsdir=/app/fonts -> overlay emoji PNGs -> libx264`
   - split-screen stretches: two crops each scaled to 1080x960, `vstack`
   - portrait phone sources: skip crop; if 4K, `scale=1080:1920` first, then the same filters
   - audio: `[atrim/concat with acrossfade=d=0.02:c1=qsin:c2=qsin] -> highpass -> (eq) -> deesser -> acompressor -> alimiter -> loudnorm (2-pass, linear)`
10. Thumbnail candidates for the long-form cut: blurdetect + YuNet + blendshapes, 3 variants.

Expected cost for a 60 s short on 8 vCPU, from the measurements: analysis about 10 s per source
minute (decode-bound), DFN3 about 11 CPU-seconds per audio minute (reported RTF), render about
80-100 s wall with x264 medium (clean measurement of today's style: 101.7 s; the crop-resolution
version used 29% less CPU in a contended run) or about 60-80 s with veryfast (79.4 s clean for today's
style). Peak RSS about 1 GB per x264-medium render: two renders in parallel fit in 3 GB, three do not.

## 8. Adopt now / later / skip

**Adopt now**
- Deepgram `filler_words=true` and `diarize_model=latest` on every transcript.
- YuNet (MIT) face tracks at 5 fps, 640 px; mouth-motion x diarization correlation for speaker mapping;
  dead-zone camera path; sendcmd crop file; hard cuts on speaker change; split-screen for rapid
  exchanges; Riverside separate tracks when available.
- Low-res blur for the "fit" background (3-7x cheaper than full-res gblur).
- DeepFilterNet3 `deep-filter -D -a 24` per source; the ffmpeg 5.1 mastering chain in 2.3 with
  two-pass loudnorm to -14 LUFS / -1.5 dBTP.
- Cut rules from section 5 with 10-30 ms crossfades and gap-midpoint room tone; punch-in on alternate
  jump cuts and on Claude-marked emphasis words.
- Per-clip analysed colour baked into one `lut3d` .cube; HLG/PQ tone mapping for phone HDR; hqdn3d only
  for dark clips; light sharpening; all at crop resolution before one lanczos upscale.
- ASS captions with per-word `\pos` events, static OFL fonts, PNG emoji overlays (Noto, Apache-2.0).
- Thumbnail candidates via blurdetect + YuNet + MediaPipe blendshapes; composition with
  `@napi-rs/canvas` + `sharp`; 3 variants for YouTube Test & compare.

**Later**
- Light-ASD (MIT) with a YuNet front-end if the heuristic mis-assigns speakers in group shots.
- DPDFNet (Apache-2.0, 2026) and ClearerVoice MossFormer2_SE_48K (Apache-2.0) as A/B candidates
  against DFN3 on real episodes.
- vid.stab for flagged shaky sources (about 25-30 s/min at crop resolution, estimate from the 1080x1920 numbers).
- Remotion (free while the company is 3 people or fewer) for one-off motion graphics (intro, lower
  thirds) rendered once and overlaid, not per clip.
- Workers AI FLUX schnell background plates for thumbnails (under $1/month).
- auto-editor to export an editable timeline (Resolve/Premiere XML) when a human wants to touch up a cut.

**Skip**
- AutoFlip (legacy since 2023), ClipsAI resize (stale, broken with current mediapipe), YOLO-face
  (GPL/AGPL, 50x slower than YuNet for no gain here), LoCoNet (no licence), TalkNet as-is (S3FD on every frame).
- nlmeans, grayworld/colorbalance per frame, deshake, full-res gblur backgrounds.
- Resemble Enhance, VoiceFixer, Demucs in the default chain.
- Revideo, Motion Canvas, Editly, MoviePy for captions.
- Local image generation on the CPU box; Gemini 2.5 Flash Image (shuts down 2026-10-02).

## Sources

GitHub metadata (stars, licence, last commit, latest release) was pulled with `gh api` on 2026-09-28
(`research/repoinfo.sh`). Repos: ClipsAI/clipsai, google-ai-edge/mediapipe, opencv/opencv_zoo,
TaoRuijie/TalkNet-ASD, Junhua-Liao/Light-ASD, Junhua-Liao/LR-ASD, SJTUwxz/LoCoNet_ASD,
akanametov/yolo-face, derronqi/yolov8-face, ultralytics/ultralytics, Rikorose/DeepFilterNet,
GregorR/rnnoise-models, xiph/rnnoise, resemble-ai/resemble-enhance, modelscope/ClearerVoice-Studio,
haoheliu/voicefixer, facebookresearch/demucs, adefossez/demucs, ceva-ip/DPDFNet, WyattBlue/auto-editor,
remotion-dev/remotion, midrender/revideo, motion-canvas/motion-canvas, mifi/editly, Zulko/moviepy,
libass/libass, georgmartius/vid.stab, lovell/sharp, Brooooooklyn/canvas, danielgatis/rembg,
ZhengPeng7/BiRefNet, imgly/background-removal-js, HuiZeng/Image-Adaptive-3DLUT,
mahmoudnafifi/Deep_White_Balance, googlefonts/noto-emoji, jdecked/twemoji, hfg-gmuend/openmoji,
JulietaUla/Montserrat, google/fonts, microsoft/onnxruntime, vladmandic/human.

Reframing
- https://github.com/google-ai-edge/mediapipe/blob/master/docs/solutions/autoflip.md
- https://mediapipe.readthedocs.io/en/latest/solutions/autoflip.html
- https://github.com/ClipsAI/clipsai/blob/main/clipsai/resize/resizer.py
- https://github.com/djbielejeski/a-person-mask-generator/issues/89 (mp.solutions removed from newer mediapipe)
- https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet
- https://github.com/opencv/opencv_zoo/blob/main/benchmark/README.md
- https://docs.ultralytics.com/models/yolo11/
- https://github.com/TaoRuijie/TalkNet-ASD/blob/main/demoTalkNet.py
- https://github.com/Junhua-Liao/Light-ASD (issues #4, #9)
- https://arxiv.org/abs/2303.04439
- https://developers.deepgram.com/docs/diarization
- https://riverside.com/pricing
- https://riverside.com/blog/how-to-record-audio-and-video-separately
- https://registry.npmjs.org/onnxruntime-node/latest
- https://registry.npmjs.org/@mediapipe/tasks-vision/latest

ffmpeg 5.1 / Debian
- https://packages.debian.org/bookworm/ffmpeg
- https://packages.debian.org/bookworm/libass9
- https://salsa.debian.org/multimedia-team/ffmpeg/-/raw/debian/7%255.1.7-0+deb12u1/debian/rules
- https://github.com/FFmpeg/FFmpeg/blob/n5.1.6/libavfilter/allfilters.c
- https://github.com/FFmpeg/FFmpeg/blob/n5.1.6/Changelog
- https://github.com/FFmpeg/FFmpeg/blob/n5.1.6/libavfilter/vf_crop.c
- https://github.com/FFmpeg/FFmpeg/blob/n5.1.6/libavfilter/vf_hqdn3d.c
- https://github.com/FFmpeg/FFmpeg/blob/n5.1.6/libavfilter/vf_colorcorrect.c
- https://github.com/FFmpeg/FFmpeg/blob/n5.1.6/doc/filters.texi
- https://github.com/georgmartius/vid.stab (README: two-pass rules, unsharp recommendation)

Audio
- https://github.com/Rikorose/DeepFilterNet
- https://github.com/Rikorose/DeepFilterNet/releases/tag/v0.5.6
- https://github.com/Rikorose/DeepFilterNet/blob/main/libDF/src/bin/enhance_wav.rs
- https://github.com/Rikorose/DeepFilterNet/blob/main/ladspa/src/lib.rs
- https://arxiv.org/abs/2305.08227 (DFN3, RTF 0.19)
- https://arxiv.org/abs/2205.05474 (DFN2, RTF 0.04)
- https://github.com/GregorR/rnnoise-models
- https://github.com/richardpl/arnndn-models
- https://jmvalin.ca/demo/rnnoise/
- https://github.com/xiph/rnnoise/issues/162
- https://github.com/ceva-ip/DPDFNet
- https://huggingface.co/Ceva-IP/DPDFNet
- https://arxiv.org/abs/2512.16420
- https://pypi.org/project/dpdfnet/
- https://github.com/modelscope/ClearerVoice-Studio
- https://arxiv.org/html/2506.19398v1
- https://huggingface.co/alibabasglab/MossFormer2_SE_48K
- https://github.com/resemble-ai/resemble-enhance
- https://huggingface.co/ResembleAI/resemble-enhance
- https://github.com/haoheliu/voicefixer
- https://github.com/adefossez/demucs

Captions and motion graphics
- https://raw.githubusercontent.com/remotion-dev/remotion/main/LICENSE.md
- https://www.remotion.pro/license
- https://www.remotion.dev/docs/license/faq
- https://www.remotion.dev/docs/license/terms
- https://autoae.online/blog/is-remotion-free
- https://github.com/remotion-dev/remotion/issues/4949
- https://www.remotion.dev/docs/captions/create-tiktok-style-captions
- https://github.com/midrender/revideo
- https://github.com/mifi/editly
- https://github.com/Zulko/moviepy
- https://github.com/libass/libass/issues/381
- https://github.com/libass/libass/issues/386
- https://ascynd.io/en/blog/hormozi-captions
- https://www.submagic.co/blog/how-to-make-alex-hormozi-captions
- https://github.com/nik-devs/ffmpeg-caption-burn-ass
- https://github.com/google/fonts (ofl/, apache/ directories)
- https://github.com/JulietaUla/Montserrat/tree/master/fonts/ttf
- https://www.dafont.com/the-bold-font.font
- https://github.com/googlefonts/noto-emoji
- https://github.com/jdecked/twemoji
- https://github.com/hfg-gmuend/openmoji

Cuts
- https://developers.deepgram.com/docs/filler-words
- https://github.com/WyattBlue/auto-editor (docs/src/docs/transition.md, skills/auto-editor-transcribe/SKILL.md)
- https://basswood.io/blog/using-parakeet-with-auto-editor

Thumbnails and packaging
- https://support.google.com/youtube/answer/72431
- https://developers.google.com/youtube/v3/docs/thumbnails/set
- https://support.google.com/youtube/answer/13861714
- https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker
- https://github.com/onnx/models/tree/main/validated/vision/body_analysis/emotion_ferplus
- https://sharp.pixelplumbing.com/api-constructor/
- https://github.com/danielgatis/rembg
- https://developers.cloudflare.com/workers-ai/platform/pricing/
- https://developers.cloudflare.com/workers-ai/models/flux-1-schnell/
- https://ai.google.dev/gemini-api/docs/pricing
