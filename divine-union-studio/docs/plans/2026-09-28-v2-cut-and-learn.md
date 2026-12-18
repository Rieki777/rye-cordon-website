# v2: Cut, Review With Video, and Learn

**Goal:** Rye sends a raw video (phone, or a Riverside export sent as a file)
and gets back finished vertical cuts for TikTok, Instagram and YouTube Shorts,
plus a rough cut of the YouTube long-form, each as a video review card in
Telegram. Every Approve, Redo and Kill teaches the system, so the next cuts
come out closer to Rye's taste.

**Starts from:** PR #2 at `9835c5b` (v1 plus big-file mode), deployed on
Railway and passing `/check` on 2026-09-28.

**Rye's calls (2026-09-28):**

- Cut in-house with ffmpeg. OpusClip's API needs a Business plan through
  their sales team, so it stays optional for later.
- Long-form: the system makes a rough cut, and nothing goes anywhere
  without Rye's Approve on that cut.
- Publishing stays manual for now: Approve gives the finished video (it is
  already in the chat) and the copy-ready captions.
- Riverside: Rye exports and sends the file to the bot. No API door.

---

## Decisions

| # | Decision | Why |
|---|---|---|
| E1 | Station 4 renders with ffmpeg, which the image already has. | No new vendor or key. Full control over deadpan timing, which a virality model does not understand (PLAN.md, Station 4). |
| E2 | One vertical master per clip serves TikTok, Instagram Reels and YouTube Shorts: 1080x1920, H.264 + AAC, 30 fps, loudness -14 LUFS. | The three platforms take the same file. What differs per platform is the post caption, which the brief already has. |
| E3 | The story brain decides the edit (`clips[].edit`); the renderer only carries it out. | One brain. A Redo note like "keep the pause" or "no captions" changes the edit through the same path as everything else, and lessons can steer it. |
| E4 | Long-form: a 1920x1080 rough cut assembled from `longform.segments`, with an SRT caption file. Approve still gates it (CLAUDE.md rule 3). | Replaces "Long-form always stays human-edited" (PLAN.md, v1) at Rye's request. |
| E5 | A new upload status, `cut`, sits between `briefed` and review. Cards go out only from `cut`. A failed cut retries from `briefed`. | Cards now carry the video, so they wait for it. Status changes still live only in `shared/status.ts`. |
| E6 | The renderer sits behind a `Renderer` interface, like every outside system. Tests use a fake, except the ffmpeg integration tests, which render real files. | The existing tests stay fast and offline. |
| E7 | Cards become video messages: the clip, a short caption (Telegram caps it at 1024 characters) and the three buttons. The per-platform captions move to Approve, which already sends them copy-ready. A render too big for Telegram, or one Telegram refuses, becomes a text card with a 7-day R2 link. | A card Rye can watch in place, one message per clip, and never a card stuck behind a bad file. |
| E8 | Voice notes and audio files have no picture: no render, and text cards as in v1. | Nothing to cut. |
| E9 | Feedback is saved: every Approve, every Redo note, every Kill with an optional one-line reason, and any reply to a card, each with a snapshot of the clip it was about. | The raw material for learning. |
| E10 | Learning runs at two speeds. Fast: the last 8 reviews, plus the 3 most recent approved and killed clips, go into every story-brain and Redo prompt at once. Slow: after every 5 new reviews (or a day after one), one capped Claude run changes the lessons by small operations (add, edit, confirm, contradict, retire), never by rewriting the list. Each lesson keeps counts of the reviews for and against it; Rye's own rules are stored word for word and only Rye retires them. Prompts read the best 12 at runtime. Every clip also carries a hidden `approve_odds`, the story brain's guess that Rye approves it, so `/stats` can show how well it knows Rye's taste. `/lessons` lists the lessons, `/lessons drop 3` removes one, `/lessons refresh` runs now. | Rye's feedback changes the next brief immediately, and patterns stick. Rewriting a whole lesson list collapses it (research, 2026-09-28: the ACE paper, arXiv 2510.04618). Lessons are data, never inlined in code or prompts (the learning-doc rule). |
| E11 | Contract v2 (`schema_version: 2`) adds `clips[].edit`, `longform.segments`, and `render` on clips and on the long-form. Only Station 4 writes `render`. A v1 brief upgrades on read with default edits and no segments. | Station 4 and Station 5 share the rendered file through the contract, not a side channel. |
| E12 | Riverside exports come in through the bot as files. Export at 1080p to stay under Telegram's 2 GB. | Rye's call. The long model already handles recordings over 30 minutes. |
| E13 | Captions use a Debian font package installed in the image. Caption layout is fixed in code: bold sans, thick outline, kept out of the bottom 22% and the right 12% where the apps draw their buttons. | Deterministic renders with no binary blobs in the repo. |

## Contract v2

`shared/contract.ts` and `docs/contract.md` change together.

```jsonc
// clips[] gains:
"edit": {
  "pace": "natural" | "tight" | "tighter",
  // natural keeps every pause; tight shortens gaps over 0.7 s to 0.25 s;
  // tighter shortens gaps over 0.45 s to 0.15 s
  "keep_pauses": [{ "start": 16.9, "end": 18.4 }],   // pauses that are the joke; never shortened
  "framing": "auto" | "fit" | "center",
  // auto: a portrait source fills the frame; a landscape one is "fit"
  // fit: the whole picture, full width, on a blurred copy of itself
  // center: center crop to 9:16
  "captions": "karaoke" | "plain" | "none",           // karaoke highlights the spoken word
  "caption_position": "low" | "center" | "high"
},
"render": {                                           // written only by Station 4
  "path": "cuts/01J8X.../01J8X...-c01-r0.mp4",
  "duration_sec": 17.2, "width": 1080, "height": 1920, "bytes": 4412311,
  "rendered_at": "2026-09-28T20:11:02Z"
} | absent,

// longform gains:
"segments": [{ "start": 12.4, "end": 58.0 }],        // kept ranges, in playback order
"render": { "path": "...longform-r0.mp4", "srt_path": "...longform-r0.srt",
            "duration_sec": 481.0, "width": 1920, "height": 1080, "bytes": 0,
            "rendered_at": "..." } | absent
```

Rules added to `checkBrief`:

- `keep_pauses` lie inside the clip and each has `start < end`.
- When `longform.worth_it` is true, `segments` is non-empty; segments are in
  order, don't overlap, lie inside the recording, and start and end near a
  word (the same 1 s tolerance as clips). A text-only brief has no segments.
- `render`, when present, has a non-empty path and positive width and height.

Upgrade: a stored brief with `schema_version: 1` parses as version 2 with
every clip's `edit` set to `{ pace: "natural", keep_pauses: [], framing:
"auto", captions: "karaoke", caption_position: "low" }` and `segments: []`
on its long-form. A v1 long-form with `worth_it` and no segments keeps the
v1 text card (edit notes) and gets no rough cut.

The model's JSON schema (`modelOutputJsonSchema`, `modelClipJsonSchema`)
includes `edit` and `segments` and never `render`.

## Pipeline changes

```
receiving -> received -> transcribed -> briefed -> cut -> (cards)
                                           |          ^
                                           +-- failed at cut, /retry --+
```

- `UPLOAD_STATUSES` gains `cut` (migration `0002`). `Stage` gains `cut`
  (label "cut", lease 60 minutes, retry to `briefed`). Only the cut stage
  fails a `briefed` upload.
- The story brain moves `transcribed -> briefed` in one statement that also
  checks Rye's note is still the one the brief was written with
  (`briefUpload`). A note that came in mid-run keeps the upload with the
  story brain, so the cut stage never claims a stale brief.
- A late note on a `briefed` upload (the cut is about to run or running)
  re-runs the story brain once the cut finishes; on a `cut` upload with
  every clip still drafted it re-runs at once; with cards out, Redo applies
  it.
- `killed` can be entered from `cut`.
- The cut stage claims `briefed` uploads. For a video upload with clips or a
  worthwhile long-form, it downloads the source once from R2 to a temp
  folder, renders each clip and then the long-form, uploads each file to
  `cuts/{source_id}/...`, writes `render` into the brief, and moves the
  upload to `cut`. Temp files are always deleted.
- After the cut: the "briefed: N cards. They go out Saturday 9:00, or now
  with /rush N." message moves here (worded "ready"), and a rushed upload's
  cards go out at once. The "not show material" and "no clips" messages stay
  right after the brief.
- `sendCards`, `/rush`, `/reel` and the Saturday batch read uploads in `cut`.
- Redo: the Redo run computes the replacement clip without saving it, the
  Redo worker renders it (lease 45 minutes), and only then is the brief
  saved and the new card sent. A failed render leaves the old card working.

## Renderer (Station 4)

`stations/04-cut/`:

- `plan.ts`, pure and unit-tested: `keepSegments` (clip window + pace +
  keep_pauses + word timings to source ranges; pads each word 0.05 s, merges
  neighbors, drops slivers under 0.08 s), `retime` (words onto the output
  timeline), `phrases` (1 to 4 words, a new phrase at a pause), `buildAss`
  (karaoke or plain, hook overlay at the top for the first 3 s when
  `hook_mode` is `overlay`), `buildSrt` (long-form).
- `ffmpeg.ts`: `probe` (displayed width and height after rotation, duration,
  audio present) and the argv builders for a short and for the long-form.
  Shorts seek the input to just before the clip (`-ss` before `-i`) so a
  clip at minute 25 never decodes minutes 0 to 25. The long-form uses one
  seeked input per segment and the concat filter.
- `renderer.ts`: the `Renderer` interface and `FfmpegRenderer` (spawn with
  an argv array, never a shell string; a timeout; stderr's last lines in the
  error).
- `station.ts`: the cut stage.

Verified numbers and filtergraphs come from the prototype run of
2026-09-28 (see "Prototype" below).

## Feedback and lessons

As built (package 4). Tables (migration `0003_feedback_lessons`):

```
feedback
  id, clip_id, source_id
  verdict       enum('approve','redo','kill','note')
  text          text null        -- Redo note, Kill reason, or a reply to the card
  prompt_message_id int null     -- the "why?" question after a Kill
  clip          json             -- snapshot of the card as Rye saw it: hook,
                                 -- length, laugh type, edit, title, redos
  approve_odds  double null      -- the story brain's hidden guess
  first_pass    boolean          -- no Redo before this verdict
  folded_at     datetime null    -- when a lessons run read it
  created_at

lessons
  id, text
  scope         enum('clips','edit','captions','longform','general')
  source        enum('learned','rye')   -- rye: Rye's own words, kept verbatim
  helpful, harmful  int          -- reviews for and against
  evidence      json             -- the feedback ids behind it
  status        enum('active','retired')
  created_at, updated_at
```

- Approve saves `approve`. A Redo note saves `redo` with the note.
- Kill saves `kill`, then asks "Killed #3-2. Why? One line teaches the
  system. Or skip it." (force reply). A reply fills in `text` ("Got it. That
  goes into the lessons."). A run waits up to 10 minutes for that reason.
- Any other reply to a card saves `note` ("Noted for #3-2.").
- Prompts: `buildStoryBrainPrompt` and `buildRedoPrompt` carry "Rye's taste:
  lessons from reviews" (the active set) and "Recent reviews" (the last 8,
  then 3 approved and 3 killed examples). Empty sections say so.
- The lessons stage (`stations/05-review/learn.ts`) runs when 5 or more rows
  are unfolded, a day after the oldest one, or on `/lessons refresh`. It is
  one `runAgent` call with purpose `lessons`, `maxTurns: 4`, `maxBudgetUsd:
  0.5`, the story-brain model and `prompts/lessons.md`, returning
  operations. Applying them is one transaction: add, edit (learned only),
  confirm, contradict, retire (learned only); a `rye` lesson must quote the
  cited review's words, or it is stored as learned. The active set is the
  best 12 by helpful minus harmful. A failed run alerts once and waits 6
  hours. Rye hears only when something changed.
- `/stats`: over the last 30 first calls, the approval and kill rates, Redos
  per clip, and how often `approve_odds` guessed Approve right.

## Acceptance tests added (PLAN.md section 6, v2)

| # | Test | File |
|---|---|---|
| 12 | A landscape video is briefed, then cut: one 1080x1920 file per clip in R2, the upload is `cut`, and `/rush` sends one video card per clip with Approve, Redo and Kill | `tests/acceptance/12-cut.test.ts` |
| 13 | Redo with a note re-renders that clip and sends a new video card | `tests/acceptance/13-redo-render.test.ts` |
| 14 | Kill asks why and saves the reason; five reviews trigger a lessons run; the next story-brain prompt carries the lessons and the recent reviews | `tests/acceptance/14-learning.test.ts` |
| 15 | A worthwhile long-form with segments gets a 1920x1080 rough cut; its card is a video; Approve sends the copy-ready text and the SRT file | `tests/acceptance/15-longform.test.ts` |
| 16 | A voice note gets text cards and no render | `tests/acceptance/16-audio-only.test.ts` |
| 17 | The whole pipeline on a real generated video with real ffmpeg (fakes for Telegram, Deepgram and Claude) | `tests/acceptance/17-real-render.test.ts` |

## Work packages

1. **Foundation.** Contract v2 and its docs; `BlobStore.download(key,
   path)`; status `cut` with migration `0002`; the Windows path fix in
   `shared/config.ts` (`path.posix.join` for the Railway volume).
2. **Renderer.** `stations/04-cut/plan.ts`, `ffmpeg.ts`, `renderer.ts`, a
   `FakeRenderer`, integration tests on generated videos, the font package
   in the Dockerfile. Independent of package 1.
3. **Cut stage and video cards.** The cut stage, the worker loop,
   `sendVideo` and `sendDocument` on the messenger, video cards, the
   long-form card and its SRT on Approve, Redo re-renders. Tests 12, 13, 15,
   16.
4. **Feedback and lessons.** Tables, capture, the lessons stage,
   `/lessons`, the prompt sections, `prompts/lessons.md`, the story-brain
   prompt's edit and segment guidance. Test 14.
5. **Close-out.** Test 17, PLAN.md, CLAUDE.md, HANDOFF.md, `.env.example`,
   the PR description. Then deploy and the live test below.

Every package: TDD, `pnpm test` and `pnpm typecheck` green before the
commit, one commit per logical change.

## Live test (Rye, with Claude Code reading along)

1. `/check`: six PASS lines, including `render` (a real 3-second render on
   Railway's ffmpeg, which proves the filters and the font are there).
2. Send a 1 to 3 minute raw video as a file. Expected: the ack, then
   "#N ready: K cards..." within about 10 minutes.
3. `/rush N`: one video card per clip. Watch each one.
4. Approve one: copy-ready captions arrive.
5. Redo one with a note ("start later", "keep the pause", "no captions"):
   a new video card arrives with the change.
6. Kill one and answer the "why?".
7. Two more reviews, then `/lessons`: lessons listed. `/stats`: the first
   numbers on how well the story brain guesses Rye's calls.
8. Send a longer recording or a Riverside export (1080p, as a file). The
   long-form card is a rough-cut video; Approve sends the titles, the
   description and the SRT file.
9. `/status`: the Claude line matches the Anthropic console.

## Prototype, and the renderer as built

A standalone prototype (2026-09-28, ffmpeg 8.1 on Rye's Windows machine,
generated test sources) settled the design before any repo code, and
package 2 carried it into `stations/04-cut/`:

- **Cuts.** Each input is seeked with `-ss` just before its range, then
  `trim`/`atrim` per kept segment and `concat`. Every cut is rounded to the
  30 fps grid (one frame is 1600 samples at 48 kHz); `aresample` with
  `async=1:first_pts=0`, `apad` and `tpad` keep both streams whole to the
  last frame. `select`/`aselect` was rejected: `aselect` works on whole
  1024-sample frames and drifts. Every cut gets a 12 ms audio fade (576
  samples) so jump cuts don't click, except the very start and end.
- **Framing.** Fit (the full frame over a copy of itself, blurred at
  270x480 and darkened, then scaled up; blurring at full size measured 42 to
  92 s per minute of footage), center (9:16 crop), and portrait (scale and
  pad).
- **Captions.** libass. Karaoke is one Dialogue per word state (the whole
  phrase redrawn with the current word in yellow), not `\k`, which leaves
  spoken words lit. Inter Bold 84, outline 7, shadow 3, side margins 140.
  Low captions sit at MarginV 470, above the apps' bottom UI zone. The hook
  is a boxed title on its own layer for the first 3 seconds, and high
  captions move below it while it shows. Spaces carry extra letter spacing
  so the thick outline doesn't close the gaps. The font is Debian's
  `fonts-inter` (static `Inter-Bold.otf`), loaded with `fontsdir`.
- **Loudness.** Two-pass `loudnorm` to -14 LUFS (pass 1 measures audio only,
  pass 2 is linear).
- **HDR.** An HDR source (PQ or HLG, as iPhones record by default) is
  tone-mapped once after the cuts, at the smallest size the framing needs:
  `zscale` to linear, BT.709 primaries, `tonemap=mobius`, back to yuv420p.
  Mobius measured 3% darker than the SDR original, against 19% for hable.
  Output is tagged BT.709 by the `-color_*` options and by `setparams`.
  Without `zscale` it warns and renders untouched.
- **Long-form.** One seeked input per segment plus `concat`: 4 segments of a
  5-minute source rendered in 4.6 s against 18.3 s through one input.
  Inputs are capped at 32 (about 15 MB each at 1080p); beyond that the
  closest segments share one.
- **Results.** Integration tests on generated sources (landscape with a
  hook, a turned phone clip with mono audio and a kept pause, a silent
  source, 10-bit HEVC HDR, a long-form of 4 far-apart segments): durations
  exact to the frame, 0 ms audio/video drift, 1.4 to 5.7 s per render on
  Rye's machine.
- **ffmpeg 5.1.** Every filter and option was checked against the 5.1
  sources; `-fps_mode`, `-display_rotation` and the `-/filter_complex` file
  syntax are deliberately not used. The first Railway render is the real
  check.

## Research and what comes after v2

`docs/research/2026-09-28-social-pipeline.md` (six research tracks, with the
notes in `docs/research/2026-09-28/`) sets the roadmap after this plan:
multi-pass clip mining for dozens of clips per recording, the studio audio
chain and face-tracked reframing (v2.1), posting (v2.2), comments (v3),
analytics (v3.1), and gated automation (v4).

## Handoff Breakdown: Who Does What

### YOU (Rye)

| # | Task | Where |
|---|---|---|
| 1 | Send the live-test videos, and review the cards | Telegram |
| 2 | Tell me when a cut looks wrong, in plain words (a Redo note or a reply to the card) | Telegram |
| 3 | Merge PR #2 once the live test passes | GitHub |

### CLAUDE CODE

| # | Task |
|---|---|
| 1 | Work packages 1 to 5 |
| 2 | Push, watch the Railway build, run the live test with Rye |
| 3 | Keep PR #2's description current |

### WAITING ON YOU

- The live-test videos once the deploy is up.
