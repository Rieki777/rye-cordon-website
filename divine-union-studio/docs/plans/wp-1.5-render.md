# WP 1.5: the render service and variants

*Plan, 2026-11-17, builder B. Refines `docs/plans/m1-drop-and-uplevel.md`
package 1.5 without changing its contracts. Built against the EDL v3
contract (`shared/edl.ts`, cherry-picked from 1.4 at 6de9aa0) and its
fixtures (`tests/helpers/edl.ts`); 1.4 merges first. Spike S1
(`docs/plans/wp-1.5-spike-s1.md` on `claude/spike-s1`) is the evidence for
the graphics layer.*

## 1. What it does

One EDL version of a piece becomes a **master** and every **platform
variant** it needs, each a finished MP4 plus the review room's assets:

```
 piece_advance (worker) -- step render_master --> render_piece(master) --> render_variant(master)
                                                                              |-- graphics (child): HyperFrames -> RGBA PNGs -> FFV1 alpha
                                                                              '-- assemble + mix + composite + encode + review assets
                       ... qc_master, critic (1.8) ...
                       -- step render_variants --> render_piece(variants) --> render_variant x N (each with its graphics child)
```

- **variants.ts**: the matrix from the EDL and the profiles (1.6a). A
  variant is `(aspect, length, hook)` plus what it draws (the version's
  on-screen text and ending, burned captions or not, the loudness target).
  Versions that draw the same thing share one render; `recaption_of`
  versions take the render of the platform they name and never render.
  Hook variants other than the version's own render only on the primary
  aspect (the master's); other aspects use the first hook until Rye picks.
  Key: `9x16-full-h1`; two different overlays on the same cut get the first
  platform's id as a suffix (`9x16-full-h1-tiktok`).
- **assemble.ts**: per output piece of picture, the enhanced picture window
  (`enhancedWindowFor`, 1.3), else the source's mezzanine (SDR CFR), else
  the raw file through 1.3's SDR chain (the render is then
  `enhanced: false`). Each picture piece is trimmed on whole frames, framed
  (framing.ts), scaled to the variant size, and concatenated; then the lane
  grade, the overlay composite, the libass fallback, and `setpts=N/fps/TB`.
- **framing.ts** (pure): the virtual camera. A crop path from the face
  track (analyze's 5 fps faces, 1.3) following the speaker diarization
  names, as a critically damped spring with hysteresis, clamped inside the
  frame; shot sizes change only in word gaps (or at joins), explicit EDL
  `shots` win, and no size is held past the lane ceiling. Modes `fit`
  (blurred copy), `center`, `two_shot`, `speaker`, `auto`. The x and y of
  each crop go to ffmpeg as a `sendcmd` file; a size change starts a new
  picture piece, so `crop` never changes size mid-stream.
- **grade.ts**: the lane's look as ffmpeg filters (Divine Union: a warm,
  low-contrast curve and light seeded grain; Regen Civics and Rye: lighter).
  The grade lives with the lane's template folder, so a new brand kit
  replaces data, not code.
- **mix.ts**: the voice per segment from the enhanced voice window (else
  `audio/{src}.flac`), mapped through the sync offset and drift of
  `audio_from`; each segment leveled to -20 LUFS (measured), joined with the
  EDL's 12 to 40 ms fades, then two-pass loudnorm (linear) to the variant's
  profile target (-14 LUFS, -1.5 dBTP for every social profile today).
  Beds and hits play only when the lane kit has the asset file; otherwise
  the render is flagged `sound_asset_missing` (M1 has no music kit yet).
- **graphics/**: `vars.ts` turns beats (`beatWindows`), cues
  (`captionCues`), the on-screen text and the ending into boxes inside the
  variant's safe zone (`layout.json`) and a variables file; `render.ts` builds
  the lane template project and runs HyperFrames; `libass.ts` is the
  fallback.
- **review-assets.ts**: proxy, poster, sprite sheet and its WebVTT, and for
  the master the contact sheet and the hook sheet.
- **station.ts**: the jobs, the rows, the content address, the steps.

## 2. Rules, and how each is enforced

| Rule | Where |
|---|---|
| Fills with `placeholder: true` are skipped | `vars.ts` never reads `fills`; a non-placeholder fill (M2) is also skipped in M1 and flagged `fill_not_rendered` |
| No text outside the safe zone | `vars.ts` places every box inside `SAFE_ZONES[aspect]` and sizes the type to fit; the template clips to its box (`overflow: hidden`); `layout.json` is the record and a unit test checks every box of every fixture |
| Deterministic and content-addressed | `recipe_hash` is SHA-256 over the render recipe, the variant spec (timeline, cues, beats, texts), the EDL version and every input (window ids, keys and choices; mezz or raw keys). `unique (piece_id, variant_key, recipe_hash)`: the same inputs find the done row and never render again. x264 runs with fixed threads and bitexact flags, the grain is seeded, and HyperFrames' PNGs are byte-identical across runs (S1) |
| One render at a time per worker unless configured | each kind's concurrency defaults to 1 (`JOB_CONCURRENCY`); `docs/deploy-roles.md` gives `render_variant=2,graphics=2` for the 8 vCPU service |
| A piece always renders | a failed, dead or timed-out graphics child makes the variant render with libass: calm captions and every beat's text held still in its box (the disclosure line never dropped), `graphics: libass_fallback`; a missing window uses the mezzanine or raw; a missing face track frames by diarization side or center |
| ffmpeg 5.1 and 7.1 | every filter and option is listed in the notes at the bottom of `stations/04-cut/ffmpeg.ts` |

## 3. Spike S1 findings, as built

1. **Frame drops in the naive composite.** The overlay input gets
   `setpts=N/{fps}/TB` (plus its window start), and the whole output gets
   `setpts=N/{fps}/TB` before the encoder with `-r {fps}`, so the muxer sees
   exact constant timestamps and keeps every frame. S1 also passed
   `-fps_mode passthrough`; `-fps_mode` is not in our 5.1 list (the cut
   renderer's notes exclude it), so the frame-exact timestamps do the work
   instead and every render's frames are counted (packets, ffprobe) against
   the timeline. The integration test asserts the count. If the Docker
   verify stage on 7.1 ever drops a frame, the fix is to add
   `-fps_mode passthrough` behind a capability check.
2. **`--workers` explicitly**, never auto: `HYPERFRAMES_WORKERS` when set, else 1 in the single service and 2 on a render service.
3. **The seven Debian libraries** (`libnspr4 libnss3 libatk1.0-0t64
   libatk-bridge2.0-0t64 libxcomposite1 libxdamage1 libatspi2.0-0t64`) and
   `ldd` on the browser in the Dockerfile.
4. **Never `npx`**: `node node_modules/hyperframes/bin/hyperframes.mjs`.
5. Telemetry, update checks, skills and auto-installs off by environment.

## 4. Graphics in detail

- Templates per lane: `stations/14-render/graphics/templates/<lane>/`
  (`index.html`, `grade.json`, `fonts/` with their OFL files) and
  `templates/shared/` (`engine.js`, GSAP). Divine Union starts from
  Direction A "The Ministry" (provisional: the look is being redesigned;
  the replacement swaps the folder). Regen Civics and Rye start from the
  Field Journal tokens with their own accents. Every template draws the
  beat kinds (hook card, lower third, chapter card, title, signature,
  disclosure, end card) and calm captions, captions on top.
- The engine is the October one, reworked to take **explicit** boxes,
  times and cues instead of grouping captions itself: `captionCues()` is the
  one caption phrasing (Check measures it, the renderer draws it). Divine
  Union's end card never says "comedy" (WP K), so the October `end_tell`
  is gone.
- Overlay **windows**: the active stretches (beats, cues, on-screen text,
  ending), merged across gaps under 2 s. Each window is one HyperFrames
  render of a PNG sequence at the piece's fps, encoded losslessly to FFV1
  `yuva444p` (small on transparency) under `review/{orderId}/{pieceId}/gfx/`.
  Composited with frame 0 shifted to the window start
  (`setpts=N/{fps}/TB+{start}/TB`, rule 4) and `eof_action=pass`. A long-form
  with captions as a file renders only its beats.
- `--strict-variables`, `--no-browser-gpu`, `--workers N`, a time limit
  scaled to the frames; the graphics job never retries past a timeout.

## 5. Outputs per variant

As the M1 plan: `final/{orderId}/{pieceId}/{variantKey}-e{edl}-r{n}.mp4`
(H.264 High, yuv420p, AAC-LC 48 kHz stereo, `+faststart`, closed GOP, CFR);
under `review/{orderId}/{pieceId}/{variantKey}-e{edl}-r{n}/`: `proxy.mp4`
(1280 long edge, keyframe each second), `poster.jpg`, `sprite.jpg` and
`sprite.vtt`, `cues.json`, `timeline.json`, `layout.json`; for the master
also `contact.jpg` (frames at each beat and every 3 s, 360x640 tiles) and
`hooks.jpg` (6 frames from the first 2 s).

## 6. Data: `drizzle/0017_renders.sql`

The M1 plan's `renders` table, plus `platforms` (json, the versions this
render serves, recaptions included), `flags` (json) and `loudness` (json:
measured I, TP, LRA), `tries`, and a unique key on (piece, variant, EDL
version, attempt). Generated after 1.4's 0015 and 1.7's 0016, so its journal
time is the latest (tests/unit/migration-journal.test.ts).

## 7. Jobs and steps

| Kind | Role | Subject | Key |
|---|---|---|---|
| `render_piece` | render | piece id | `render_piece:{pieceId}:e{v}:{master or variants}` |
| `render_variant` | render | render id | `render_variant:{renderId}:a{attempt}` |
| `graphics` | render | render id | `graphics:{renderId}:a{attempt}` |

`render_piece` builds the matrix, makes the rows (queued) and the
`render_variant` children, and waits for them. `render_variant` makes its
`graphics` child once and waits, then renders. Steps: `render_master`
(done when the master's `render_piece` job is done and its row is done),
`render_variants` (the same for the rest). A piece with no EDL yet
(`pieces.edl_version` 0: 1.4 not merged) passes both with a log line, so
1.2's flow tests keep walking.

The station registry gains `render` (and `graphics` becomes built), recipe
`ffmpeg@1` with its settings (x264 preset and CRF, threads, grain seed,
workers, the HyperFrames pin).

## 8. Tests (all from the M1 plan, plus the rules above)

- `tests/unit/variants.test.ts`, `tests/unit/framing.test.ts`,
  `tests/unit/render-vars.test.ts` (safe zone, placeholders skipped, the
  ending and on-screen text), `tests/unit/render-mix.test.ts` (sync mapping,
  fades), `tests/unit/render-idempotency.test.ts` (MySQL, fake renderer),
  `tests/acceptance/22-render-variants.test.ts` (fake renderer).
- `tests/integration/render-edl.test.ts` (real ffmpeg): two synced sources
  with an offset, cuts on the right frames, fades, loudness within 1 LU of
  -14, captions last, the frame count, a second run a byte-identical file.
- `tests/integration/graphics.test.ts` (real HyperFrames and Chrome; skips
  without them, required in the Docker verify stage): a 5 s overlay renders
  transparent and composites with its first frame at its start time; a
  forced failure falls back to libass and still produces a file.

## 9. As built (2026-11-18, after the review)

- **Timings, dev machine (16 threads, ffmpeg 8.1):** the two-phone piece,
  156 frames (5.2 s) of 1080x1920: leveling, the two-pass master, the encode
  at x264 veryfast on 4 threads, the frame count, the loudness measure and
  every review asset in 4.0 s. HyperFrames did not run here: with no pinned
  browser it fell back to the desktop Chrome and hung, so graphics.test.ts
  runs only with `HYPERFRAMES_BROWSER_PATH` set (the image) and S1's numbers
  stand (about 25 s wall for a short's overlay on one worker).
- **-fps_mode is not used** (section 3; the review confirmed exact CFR
  timestamps on 7.1). Every render counts its frames against the plan and a
  mismatch fails it.
- **Short reads fail:** whole sources are read through links with
  `-reconnect`, the encode runs with `-xerror`, enhanced and overlay windows
  are downloaded and size-checked first, overlay windows are counted, and
  padding is at most 2 frames of picture and 50 ms of voice; a longer
  shortfall leaves the render or the mix short, and the counts fail it.
  Per-segment intermediates were not needed for this and were not built.
- **Overlapping enhanced windows** are clipped back to back, and only windows
  of the current enhance recipes are used.
- **Retries:** a failed render is planned again under the next attempt and an
  attempt-suffixed job key, three tries in all; the attempt is taken in one
  transaction under a unique key.
- **The lane wall:** an EDL is refused unless its lane, piece, order and
  version match, and every source is one of the piece's own videos in its
  order. An EDL whose check.ok is false is refused too (1.4's rule).
- **The content address** covers the resolved look (grade, colors, fonts and
  their bytes, captions, layouts, end card), GSAP and the templates, the
  worker count that really runs, and the recipe's `level_lufs` (now wired).
- **Known cost, deferred to M2:** the content address includes the EDL
  version, so a Redo renders every variant of the new version, even one
  whose cut did not change.
- **Kits** are 1.4's `BrandKits` (`docs/lanes/<lane>/brand.json`).

## 10. Railway

Until Rye approves the separate render service, 1.5 runs on the existing
single service (`ROLE` unset, 6 GB). There the defaults are one job at a time
per kind (`render_variant=1`, `graphics=1`) and one HyperFrames worker.
Measured on the dev machine: the composite encode at 1080x1920 (x264 medium,
8 threads, blur fit, overlay, grade, grain) peaks at about 0.96 GB; S1
measured HyperFrames at 0.3 to 0.85 GB on one worker. With the app's Node
processes (about 0.5 GB) and one 1.3 media job beside them (under 1 GB at
1080p), the worst case at once is about 3.5 GB, inside 6 GB.

Later, `studio-render`: 8 GB, 8 vCPU, one replica, `ROLE=render`,
`JOB_CONCURRENCY=render_variant=2,graphics=2` (HyperFrames then takes 2
workers by role). Documentation only: no service is created or resized here.
S1 still to prove on Railway: Chrome's launch under its runtime and the vCPU
speed; `/check`'s graphics line does that, on the role that renders.
